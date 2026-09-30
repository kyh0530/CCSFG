"""AI 공통 기반 - AI 사용 허용 판정

판정 순서
  1. 기능 긴급 차단 (ai_feature.use_yn='N') → 모두 불가
  2. CC 마스터 → 허용
  3. 예외 목록 ai_grant: DENY → 불가 / ALLOW → 허용 (인증 DB 로 매칭이 안 되는 매장 구제용)
  4. ai_feature.allow_kd = 'NONE' → 허용
  5. allow_kd = 'SHOP_AI' → 인증 DB CUBE_ACCDT.SHOP.SHOP_AI_YN = 'Y' 인 매장만
       매칭: 센터 shop.shop_biz_no(사업자번호) → 인증 DB SHOP.SHOP_ID(사업자번호) 를 숫자만 비교
             (숫자만 저장된 행은 정확 일치, 대시 섞인 옛 행은 앞 3자리 범위 안에서 — _shop_ai_on 참고)
       shop_id='ALL'(브랜드 공통 상품)은 브랜드 산하에 켜진 매장이 1곳 이상이면 허용
       같은 사업자번호의 분할 매장(SHOP_ID_SPLIT_NO) 중 하나라도 켜져 있으면 허용

5번 결과는 메모리 캐시 (허용 10분 / 불가 2분). 설정을 바꾸는 화면이 invalidate_all() 을 부른다.
인증 DB 조회 실패(컬럼 미생성 등)는 캐시하지 않고 AiDenied(503).
"""
import threading
import time

from ai.core import ai_common_db
from ai.core.ai_errors import AiDenied
from ai.core.ai_scope import is_cc_master

_TTL_OK = 600
_TTL_NO = 120
_IN_CHUNK = 500
_lock = threading.Lock()
_cache: dict = {}   # (cc_id, h_id, s_id, shop_id) → (expire_ts, allowed: bool)


def invalidate_all():
    with _lock:
        _cache.clear()


def _digits(v) -> str:
    return "".join(ch for ch in str(v or "") if ch.isdigit())


def _biz_nos(center_conn, h_id: str, s_id: str, shop_id: str) -> list:
    cur = center_conn.cursor()
    if shop_id == "ALL":
        cur.execute(
            "SELECT shop_biz_no FROM shop WITH(NOLOCK) "
            " WHERE h_id = ? AND s_id = ? AND shop_id <> 'ALL' AND live_yn = 'Y' "
            "   AND shop_biz_no IS NOT NULL AND shop_biz_no <> ''",
            (h_id, s_id),
        )
    else:
        cur.execute(
            "SELECT TOP 1 shop_biz_no FROM shop WITH(NOLOCK) "
            " WHERE h_id = ? AND s_id = ? AND shop_id = ?",
            (h_id, s_id, shop_id),
        )
    nos = []
    for row in cur.fetchall():
        d = _digits(row[0])
        if 1 <= len(d) <= 10 and d not in nos:   # 인증 DB SHOP_ID 는 varchar(10)
            nos.append(d)
    return nos


_AI_ON_SQL = ("SHOP_AI_YN = 'Y' AND LIVE_YN = 'Y' "
              "AND (SHOP_STOP_YN IS NULL OR SHOP_STOP_YN <> 'Y')")
_PREFIX_MAX = 200     # 2단계 범위 조회 상한 (브랜드 매장이 아주 많아도 조회 수가 끝없이 늘지 않게)


def _shop_ai_on(biz_nos: list) -> bool:
    """사업자번호 목록 중 AI 기능 사용이 켜진 인증 매장이 하나라도 있는지.

    인증 DB SHOP_ID 에는 숫자만 있는 행과, 예전에 대시·공백·점이 섞여 저장된 행이 함께 있다
    (2026-09-30 확인. 새 인증은 accdt/auth_list.php 가 숫자만 저장). 기존 webCC 비교 규칙
    (cfg_accdt_db._BIZ_SCOPE_SQL: 기호를 빼고 숫자만 비교)과 같게 판정하되, 전체를 훑지 않도록 두 단계로 찾는다.
      1단계: 숫자만 저장된 행 — PK 선두 컬럼 정확 일치 (인덱스 탐색)
      2단계: 1단계에서 못 찾았을 때만 — 앞 3자리(세무서 코드)로 범위를 좁힌 뒤(LIKE '123%' → 인덱스 범위 탐색)
             그 안에서 기호가 섞인 행만 기호를 빼고 비교
    앞자리가 잘려 저장된 옛 행(varchar(10) 에 대시까지 넣다 잘린 값)은 숫자가 모자라 어느 쪽으로도 맞출 수 없다
    → AI 관리 > 예외·한도에서 개별 허용.
    """
    from shop_cfg.cfg_accdt_db import accdt_conn   # 인증 DB 연결 (기존 공용 함수)
    conn = accdt_conn()
    try:
        cur = conn.cursor()
        for i in range(0, len(biz_nos), _IN_CHUNK):
            chunk = biz_nos[i:i + _IN_CHUNK]
            cur.execute(
                "SELECT TOP 1 1 FROM SHOP WITH(NOLOCK) "
                f" WHERE SHOP_ID IN ({', '.join(['?'] * len(chunk))}) AND {_AI_ON_SQL}",
                chunk,
            )
            if cur.fetchone() is not None:
                return True

        groups: dict = {}
        for d in biz_nos:
            if len(d) >= 3:
                groups.setdefault(d[:3], []).append(d)
        for n, (prefix, nos) in enumerate(groups.items()):
            if n >= _PREFIX_MAX:
                break
            for i in range(0, len(nos), _IN_CHUNK):
                chunk = nos[i:i + _IN_CHUNK]
                cur.execute(
                    "SELECT TOP 1 1 FROM SHOP WITH(NOLOCK) "
                    " WHERE SHOP_ID LIKE ? AND SHOP_ID LIKE '%[^0-9]%' "
                    "   AND REPLACE(REPLACE(REPLACE(SHOP_ID, '-', ''), ' ', ''), '.', '') "
                    f"       IN ({', '.join(['?'] * len(chunk))}) AND {_AI_ON_SQL}",
                    [prefix + "%", *chunk],
                )
                if cur.fetchone() is not None:
                    return True
        return False
    finally:
        conn.close()


def dealer_info(center_conn, h_id: str, s_id: str, shop_id: str) -> dict:
    """설치 대리점 {p_id, p_nm, p_tel} — "사용하려면 설치 대리점에 연락하세요" 안내용.

    매장은 인증 DB SHOP.P_ID(설치 대리점), 없거나 ALL 이면 센터 HEADQUARTERS.P_ID(담당 대리점).
    이름·전화는 인증 DB partner (p_tool_nm 이 있으면 그 이름 — accdt/partner_mod.php 와 같은 표시).
    조회에 실패하면 빈 값 (안내 문구에서 대리점 이름만 빠진다).
    """
    out = {"p_id": "", "p_nm": "", "p_tel": ""}
    try:
        p_id = ""
        nos = _biz_nos(center_conn, h_id, s_id, shop_id) if shop_id != "ALL" else []
        from shop_cfg.cfg_accdt_db import accdt_conn
        conn = accdt_conn()
        try:
            cur = conn.cursor()
            if nos:
                cur.execute("SELECT TOP 1 P_ID FROM SHOP WITH(NOLOCK) WHERE SHOP_ID = ? AND LIVE_YN = 'Y'",
                            (nos[0],))
                row = cur.fetchone()
                p_id = ((row[0] or "") if row else "").strip()
            if not p_id:
                c2 = center_conn.cursor()
                c2.execute("SELECT TOP 1 P_ID FROM HEADQUARTERS WITH(NOLOCK) WHERE H_ID = ?", (h_id,))
                row = c2.fetchone()
                p_id = ((row[0] or "") if row else "").strip()
            if p_id:
                cur.execute("SELECT TOP 1 ISNULL(p_tool_nm, p_nm), ISNULL(p_tel, '') "
                            "  FROM partner WITH(NOLOCK) WHERE p_id = ?", (p_id,))
                row = cur.fetchone()
                out = {"p_id": p_id, "p_nm": (row[0] or "") if row else "", "p_tel": (row[1] or "") if row else ""}
        finally:
            conn.close()
    except Exception:
        pass
    return out


def contact_message(dealer: dict) -> str:
    nm = (dealer or {}).get("p_nm") or ""
    tel = (dealer or {}).get("p_tel") or ""
    who = f"설치 대리점({nm}{', ' + tel if tel else ''})" if nm else "설치 대리점"
    return f"사용하려면 {who}에 연락하세요."


def check(session: dict, feature: dict, cc_id: str, h_id: str, s_id: str, shop_id: str,
          center_conn) -> dict:
    """→ {allowed, reason, source, limit_override}. 조회 장애는 AiDenied(503)."""
    if (feature.get("use_yn") or "N") != "Y":
        return {"allowed": False, "reason": "이 AI 기능은 잠시 중지되었습니다.", "source": "FEATURE"}
    if is_cc_master(session):
        return {"allowed": True, "reason": "", "source": "CC"}

    grants = ai_common_db.find_grants(feature["feature_cd"], cc_id, h_id, s_id, shop_id)
    grant = grants[0] if grants else None
    limit_override = grant.get("monthly_limit") if grant else None
    if grant and grant["grant_kd"] == "DENY":
        return {"allowed": False, "reason": "이 매장은 AI 기능 사용이 차단되어 있습니다. 본사에 문의하세요.",
                "source": "GRANT"}
    if grant and grant["grant_kd"] == "ALLOW":
        return {"allowed": True, "reason": "", "source": "GRANT", "limit_override": limit_override}
    if (feature.get("allow_kd") or "SHOP_AI") == "NONE":
        return {"allowed": True, "reason": "", "source": "NONE", "limit_override": limit_override}

    key = (cc_id, h_id, s_id, shop_id)
    now = time.time()
    with _lock:
        hit = _cache.get(key)
    if hit and hit[0] > now:
        allowed = hit[1]
    else:
        try:
            nos = _biz_nos(center_conn, h_id, s_id, shop_id)
            allowed = bool(nos) and _shop_ai_on(nos)
        except Exception as e:
            raise AiDenied(f"AI 사용 허용 여부를 확인하지 못했습니다 ({type(e).__name__}). "
                           "잠시 후 다시 시도하거나 본사에 문의하세요.", 503, "F") from e
        with _lock:
            _cache[key] = (now + (_TTL_OK if allowed else _TTL_NO), allowed)
    if allowed:
        return {"allowed": True, "reason": "", "source": "SHOP_AI", "limit_override": limit_override}
    reason = ("이 매장은 AI 기능 사용이 꺼져 있습니다. 대리점 또는 본사에 문의하세요."
              if shop_id != "ALL" else
              "이 브랜드에는 AI 기능 사용이 켜진 매장이 없습니다. 대리점 또는 본사에 문의하세요.")
    return {"allowed": False, "reason": reason, "source": "SHOP_AI"}
