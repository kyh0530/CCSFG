"""
매장 POS 설정 배포 - CUBE_ACCDT 접속 및 매장 목록 조회

이 패키지가 다루는 데이터는 센터 업무 DB(CUBECENTER)가 아니라 전 매장 공용
인증 DB(CUBE_ACCDT)에 있다. ASP(중앙 매출연동)를 쓰지 않는 매장은 센터 DB의
SHOP 에 아예 없기 때문에, 전 매장을 한 곳에서 다루려면 인증 DB여야 한다.

접속 방식은 ddl_change_mng_db.py:33-38 / bm_template_config_router.py:23-30 의
선례를 그대로 따른다 (WEBCC_AUTH_DB_CONN_STR + common_db.get_conn).

⚠ CUBE_ACCDT.dbo.SHOP 의 SHOP_ID 컬럼은 매장코드가 아니라 사업자번호다.
   CubeStation 이 (SHOP_ACCDT_ID, SHOP_ID) = (로컬 cube_accdt.accdt_id, biz_no)
   로 조회한다 (auto_update.py:171, tablet_license.py:131 등).
   그래서 이 패키지의 매장 키는 SHOP_ACCDT_ID 하나다.
"""
import os
from decimal import Decimal

import pyodbc

from common_db import get_conn

# 조건 없이 전 매장이 나오지 않도록 상한 (CLAUDE.md 절대금지 §1 풀스캔 방지)
SHOP_LIST_LIMIT = 300

# CC 마스터 계정 판정 (PageToolbar.jsx:69 와 동일 목록)
from common_db import CC_AUTH_TYPES as _CC_AUTH_TYPES  # [CCSFG] CC 계정 종류 공통 (common_db)

# 특정 파트너 전용 서버 계정 — CC 마스터여도 자기 서버 매장만 본다 (로그인 아이디 → 서버 코드).
# 서버 코드는 인증 등록 때 고르는 큐브센터(SHOP.SVR_KD) 값이다
#   (accdt/includes/webcc.php ACCDT_SVR_KD_LIST: CC1/CC2/CCG/CCHM).
# CC·CC2 등은 여기 없으므로 기존처럼 전 매장을 본다.
_SERVER_SCOPED_IDS = {"CCG": "CCG"}

# 서버 범위 판정 (? 에 서버 코드를 2번 바인딩)
#   SVR_KD     : 인증 등록 때 고른 큐브센터
#   SHOP_CC_ID : ASP 자동등록된 센터 (SVR_KD 가 비어 있는 옛 매장 보완)
_SVR_SCOPE_SQL = "(s.SVR_KD = ? OR s.SHOP_CC_ID = ?)"

# 매장이 올린 매장본 SHOP 스냅샷. 소속(H_ID/S_ID)을 인증 등록 대신 여기서도 본다.
#
# 인증 등록(CUBE_ACCDT.dbo.SHOP)의 H_ID/S_ID/SHOP_CC_ID 는 "소속" 이 아니라
# **ASP 자동등록의 결과** 를 담는 자리다. 인증 발급 INSERT 에는 이 컬럼들이 아예 없고
# (accdt/auth_list.php INSERT shop), ASP 등록에 성공했을 때만 채워진다
# (같은 파일 Phase C: UPDATE shop SET h_id, s_id, shop_cc_id, shop_asp_cret_dt).
# 그래서 ASP 없이 인증받은 매장은 비어 있는 것이 정상이고, 우리가 채워 넣어서도 안 된다
# - accdt/auth_detail.php 는 SHOP_CC_ID 가 차 있으면 "이미 ASP 등록됨" 으로 보고
#   ASP 등록 경로를 막는다.
#
# 매장이 실제로 쓰는 소속은 매장본 스냅샷 쪽에 있다. 우리 테이블이므로 안전하다.
_SNAP_JOIN = """
          LEFT JOIN SHOP_CFG_SNAPSHOT snap WITH(NOLOCK)
                 ON snap.SHOP_ACCDT_ID = s.SHOP_ACCDT_ID
                AND snap.BACKUP_KIND = 'SHOP' AND snap.SRC_ST = 'SHOP'
"""

# 인증 등록에 소속이 없으면 매장이 올린 값으로 판정한다 (? 에 h_id 를 2번 바인딩)
_HQ_SCOPE_SQL = "(s.H_ID = ? OR ((s.H_ID IS NULL OR s.H_ID = '') AND snap.H_ID = ?))"
# 브랜드도 같은 규칙 (? 에 s_id 를 2번 바인딩)
_BRAND_SCOPE_SQL = "(s.S_ID = ? OR ((s.S_ID IS NULL OR s.S_ID = '') AND snap.S_ID = ?))"
# 인증 DB 의 매장 키는 사업자번호(SHOP.SHOP_ID). 구분자를 빼고 숫자만 비교한다
# (master_data/accdt_snapshot_db._find_accdt_candidates 와 같은 비교).
_BIZ_SCOPE_SQL = "REPLACE(REPLACE(REPLACE(ISNULL(s.SHOP_ID, ''), '-', ''), ' ', ''), '.', '') = ?"

# 계정 종류별 잠금 — 화면 PageToolbar.jsx 의 locked 와 같은 규칙
#   B(브랜드)·R(지사) : 자기 브랜드 매장만 (인증 DB 에 지사 정보가 없어 지사 계정도 브랜드까지)
#   S(매장)·U(업로드) : 자기 매장만 (사업자번호가 같은 매장 — 분할번호가 다른 같은 사업자 매장 포함)
_BRAND_LOCKED_ST = ("B", "R")
_SHOP_LOCKED_ST = ("S", "U")


def accdt_conn() -> pyodbc.Connection:
    """CUBE_ACCDT 연결. 호출부가 반드시 close 한다."""
    conn_str = os.getenv("WEBCC_AUTH_DB_CONN_STR", "")
    if not conn_str:
        raise RuntimeError("DB 설정 필요: WEBCC_AUTH_DB_CONN_STR")
    conn = get_conn(conn_str)
    try:
        conn.timeout = 120
    except Exception:
        pass
    return conn


def convert_value(val):
    """pyodbc 값 → JSON 직렬화 가능한 값"""
    if val is None:
        return None
    if hasattr(val, "isoformat"):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def rows_to_dicts(cur) -> list:
    """cur.description 을 fetchall 전에 잡아둔다 (CLAUDE.md §3)"""
    columns = [desc[0] for desc in cur.description]
    return [
        {col: convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


# ── 권한 ────────────────────────────────────────────

def is_cc_master(session: dict) -> bool:
    return (session or {}).get("auth_type") in _CC_AUTH_TYPES


def _digits(v) -> str:
    return "".join(ch for ch in str(v or "") if ch.isdigit())


def _login_shop_biz(session: dict) -> str:
    """매장 계정이 로그인한 매장의 사업자번호(숫자만). 못 찾으면 ''.

    세션에는 센터 매장코드만 있고 인증 DB 는 사업자번호로 매장을 가리키므로,
    로그인한 센터 DB 의 매장 등록(shop)에서 한 번 읽어 세션에 담아 둔다.
    읽기에 실패하면 담지 않는다 (다음 요청에서 다시 읽는다).
    """
    if "_shop_cfg_biz" in session:
        return session["_shop_cfg_biz"]
    h_id = (session.get("h_id") or "").strip()
    s_id = (session.get("s_id") or "").strip()
    shop_id = (session.get("shop_id") or "").strip()
    if not (h_id and s_id and shop_id) or shop_id == "ALL":
        return ""
    try:
        from common_db import get_pool_conn   # 센터 DB (세션 cc_id 기준 풀)
        with get_pool_conn(session.get("cc_id") or "") as center:
            cur = center.cursor()
            cur.execute(
                "SELECT TOP 1 shop_biz_no FROM shop WITH(NOLOCK) "
                " WHERE h_id = ? AND s_id = ? AND shop_id = ?",
                (h_id, s_id, shop_id),
            )
            row = cur.fetchone()
    except Exception:
        return ""
    biz = _digits(row[0]) if row else ""
    session["_shop_cfg_biz"] = biz
    return biz


def scope_of(session: dict) -> dict:
    """세션에서 매장 조회 범위를 뽑는다.

    - CC 마스터        : 제한 없음 (CC, CC2 등)
      · 단, 파트너 전용 서버 계정(CCG)은 자기 서버 매장만 (_SERVER_SCOPED_IDS)
    - 파트너(대리점)    : 로그인 때 선택한 서버에 자기 p_id 로 설치한 매장만
      · 서버 선택 전(cc_id='PARTNER'/빈값)이면 p_id 만으로 제한
    - 매장 계정(S·U)    : 자기 h_id·s_id 이면서 로그인 매장과 사업자번호가 같은 매장만
    - 브랜드·지사(B·R)  : 자기 h_id·s_id 매장만
    - 그 외(본사 관리자): 자기 h_id 매장만

    반환 dict 를 fetch_shop_list 에 그대로 넘긴다.
    """
    session = session or {}
    if is_cc_master(session):
        svr_kd = _SERVER_SCOPED_IDS.get((session.get("username") or "").strip().upper(), "")
        if svr_kd:
            return {"all": False, "p_id": "", "h_id": "", "svr_kd": svr_kd, "kind": "server"}
        return {"all": True, "p_id": "", "h_id": "", "kind": "all"}
    if session.get("auth_type") == "partner" or session.get("ccu_st") == "P":
        p_id = (session.get("p_id") or "").strip()
        # 파트너가 고른 서버 코드(CC1/CC2/CCG/CCHM)는 인증 등록의 큐브센터(SVR_KD)와 같은 값
        # (accdt/config_webcc.php ACCDT_SVR_KD_LIST 주석 "WEBCC_CENTER_IDS 와 일치")
        cc_id = (session.get("cc_id") or "").strip().upper()
        svr_kd = cc_id if cc_id and cc_id != "PARTNER" else ""
        return {"all": False, "p_id": p_id, "h_id": "", "svr_kd": svr_kd,
                "kind": "partner" if p_id else "none"}
    h_id = (session.get("h_id") or "").strip()
    s_id = (session.get("s_id") or "").strip()
    ccu_st = (session.get("ccu_st") or "").strip().upper()
    if ccu_st in _SHOP_LOCKED_ST:
        biz = _login_shop_biz(session)
        if not (h_id and s_id):
            kind = "none"
        elif not biz:
            kind = "shop_nobiz"          # 로그인 매장에 사업자번호가 없어 찾을 수 없음
        else:
            kind = "shop"
        return {"all": False, "p_id": "", "h_id": h_id, "s_id": s_id, "biz": biz, "kind": kind}
    if ccu_st in _BRAND_LOCKED_ST:
        return {"all": False, "p_id": "", "h_id": h_id, "s_id": s_id,
                "kind": "brand" if (h_id and s_id) else "none"}
    return {"all": False, "p_id": "", "h_id": h_id,
            "kind": "hq" if h_id else "none"}


def scope_notice(scope: dict) -> str:
    """조회 범위를 사람이 읽는 한 문장으로. 결과가 비었을 때 이유를 알려주기 위함.

    범위 때문에 안 보이는 것을 "결과 없음" 으로만 보여주면 원인을 찾을 수 없다.
    """
    kind = (scope or {}).get("kind")
    if kind == "all":
        return ""
    if kind == "server":
        return f'{scope["svr_kd"]} 서버에 등록된 매장만 보입니다.'
    if kind == "partner":
        if scope.get("svr_kd"):
            return f'{scope["svr_kd"]} 서버에 설치 대리점 {scope["p_id"]} 이(가) 설치한 매장만 보입니다.'
        return f'설치 대리점 {scope["p_id"]} 이(가) 설치한 매장만 보입니다.'
    if kind == "hq":
        return f'본사 {scope["h_id"]} 소속으로 등록된 매장만 보입니다.'
    if kind == "brand":
        return f'브랜드 {scope["s_id"]} 소속으로 등록된 매장만 보입니다.'
    if kind == "shop":
        return "로그인한 매장(사업자번호가 같은 매장)만 보입니다."
    if kind == "shop_nobiz":
        return ("로그인한 매장의 사업자번호가 매장 등록에 없어 매장을 찾을 수 없습니다. "
                "본사에 매장 사업자번호 등록을 요청하세요.")
    return ("이 계정에는 조회 범위가 지정되어 있지 않아 매장이 보이지 않습니다. "
            "본사 또는 설치 대리점 정보가 있는 계정으로 로그인하세요.")


# ── 매장 목록 ───────────────────────────────────────

def fetch_shop_list(conn: pyodbc.Connection, scope: dict,
                    biz_no: str = "", shop_nm: str = "", p_id: str = "",
                    include_stopped: str = "N") -> list:
    """인증 DB 매장 목록 + 설정 배포 상태.

    설정 상태(CFG_SEQ/DN_SEQ/APL_SEQ)를 함께 내려 좌측 목록에서
    "배포했는데 아직 안 내려갔다" 를 바로 보이게 한다.
    """
    where = ["s.SHOP_ACCDT_ID IS NOT NULL AND s.SHOP_ACCDT_ID <> ''"]
    params: list = []

    if include_stopped != "Y":
        where.append("ISNULL(s.LIVE_YN, 'N') = 'Y'")

    # 권한 범위 — 세션 기준이므로 화면 입력보다 우선한다.
    #   서버(svr_kd)와 대리점(p_id)은 함께 걸릴 수 있다 (파트너 = 선택 서버 AND 자기 p_id)
    if not scope.get("all"):
        if (scope.get("kind") in ("none", "shop_nobiz")
                or not (scope.get("svr_kd") or scope.get("p_id") or scope.get("h_id"))):
            # 범위를 특정할 수 없는 계정은 아무것도 보지 못한다.
            return []
        if scope.get("svr_kd"):
            where.append(_SVR_SCOPE_SQL)
            params.append(scope["svr_kd"])
            params.append(scope["svr_kd"])
        if scope.get("p_id"):
            where.append("s.P_ID = ?")
            params.append(scope["p_id"])
        elif scope.get("h_id"):
            where.append(_HQ_SCOPE_SQL)
            params.append(scope["h_id"])
            params.append(scope["h_id"])
            if scope.get("s_id"):              # 브랜드·매장 계정
                where.append(_BRAND_SCOPE_SQL)
                params.append(scope["s_id"])
                params.append(scope["s_id"])
            if scope.get("kind") == "shop":    # 매장 계정 — 로그인 매장과 같은 사업자번호
                where.append(_BIZ_SCOPE_SQL)
                params.append(scope["biz"])

    biz_no = (biz_no or "").strip()
    if biz_no:
        where.append("s.SHOP_ID LIKE ? + '%'")
        params.append(biz_no)

    shop_nm = (shop_nm or "").strip()
    if shop_nm:
        where.append("s.SHOP_NM LIKE '%' + ? + '%'")
        params.append(shop_nm)

    # 설치 대리점 필터 — CC 마스터(전용 서버 계정은 자기 서버 안에서)만 지정 가능
    p_id = (p_id or "").strip()
    if p_id and (scope.get("all") or scope.get("kind") == "server"):
        where.append("s.P_ID = ?")
        params.append(p_id)

    sql = f"""
        SELECT TOP {SHOP_LIST_LIMIT}
               s.SHOP_ACCDT_ID    AS accdt_id,
               s.SHOP_ID          AS biz_no,
               s.SHOP_ID_SPLIT_NO AS split_no,
               s.SHOP_NM          AS shop_nm,
               s.SHOP_ONR_NM      AS onr_nm,
               s.P_ID             AS p_id,
               s.H_ID             AS h_id,
               s.S_ID             AS s_id,
               snap.H_ID          AS snap_h_id,
               -- 매장 POS 가 설정(매장본)을 올렸는지 - 가져오기 원본 후보 판정용
               CASE WHEN snap.SHOP_ACCDT_ID IS NULL THEN 'N' ELSE 'Y' END AS has_snap,
               s.SHOP_KIOSK_YN    AS kiosk_yn,
               s.TABLET_YN        AS tablet_yn,
               -- AI 기능 사용 (webCC AI 전 기능 공통 스위치, db_scripts/cube_accdt_shop_ai_yn_alter.sql)
               ISNULL(s.SHOP_AI_YN, 'N') AS ai_yn,
               s.TOOL_VERSION     AS tool_ver,
               s.LIVE_YN          AS live_yn,
               s.SHOP_STOP_YN     AS stop_yn,
               s.SHOP_ACCDT_CRET_DT AS accdt_cret_dt,
               t.CFG_SEQ          AS cfg_seq,
               t.DN_SEQ           AS dn_seq,
               t.DN_DT            AS dn_dt,
               t.APL_SEQ          AS apl_seq,
               t.APL_DT           AS apl_dt,
               t.READY_KIND_CNT   AS ready_cnt
          FROM SHOP s WITH(NOLOCK)
          LEFT JOIN SHOP_CFG_STATE t WITH(NOLOCK)
                 ON t.SHOP_ACCDT_ID = s.SHOP_ACCDT_ID
          {_SNAP_JOIN}
         WHERE {' AND '.join(where)}
         -- 인증 등록일(인증 사이트에서 등록한 시각, accdt/auth_list.php INSERT 의 GETDATE()) 최신순
         ORDER BY s.SHOP_ACCDT_CRET_DT DESC, s.SHOP_NM, s.SHOP_ID, s.SHOP_ID_SPLIT_NO
    """
    cur = conn.cursor()
    cur.execute(sql, params)
    rows = rows_to_dicts(cur)
    for r in rows:
        r["cfg_st"] = _cfg_state_label(r)
    return rows


def count_unassigned(conn: pyodbc.Connection, biz_no: str = "", shop_nm: str = "",
                     include_stopped: str = "N") -> int:
    """아직 소속을 알 수 없어 본사 계정 조회에서 빠진 매장 수.

    인증 등록에 소속이 비어 있는 것은 ASP 자동등록을 쓰지 않은 매장에선 정상이다
    (_SNAP_JOIN 주석 참고). 그런 매장은 POS 가 설정을 한 번 올려야 소속을 알 수 있다.
    둘 다 비어 있는 경우만 센다 - 매장이 올린 소속이 다른 본사면 안 보이는 게 맞다.

    건수만 센다. 목록은 내려주지 않는다 (다른 본사 매장이 섞여 있을 수 있다).
    검색 조건이 하나도 없으면 전 매장을 세게 되므로 아예 세지 않는다.
    """
    biz_no = (biz_no or "").strip()
    shop_nm = (shop_nm or "").strip()
    if not biz_no and not shop_nm:
        return 0

    where = ["s.SHOP_ACCDT_ID IS NOT NULL AND s.SHOP_ACCDT_ID <> ''",
             "(s.H_ID IS NULL OR s.H_ID = '')", "(snap.H_ID IS NULL OR snap.H_ID = '')"]
    params: list = []

    if include_stopped != "Y":
        where.append("ISNULL(s.LIVE_YN, 'N') = 'Y'")
    if biz_no:
        where.append("s.SHOP_ID LIKE ? + '%'")
        params.append(biz_no)
    if shop_nm:
        where.append("s.SHOP_NM LIKE '%' + ? + '%'")
        params.append(shop_nm)

    cur = conn.cursor()
    cur.execute(
        f"""SELECT COUNT(*)
              FROM SHOP s WITH(NOLOCK)
              {_SNAP_JOIN}
             WHERE {' AND '.join(where)}""",
        params,
    )
    row = cur.fetchone()
    return int(row[0] or 0) if row else 0


def _cfg_state_label(row: dict) -> str:
    """좌측 목록에 뿌릴 설정 상태 한 글자.

    NONE=미등록 / DRAFT=초안 / PUB=배포됨(아직 안 내려감) / DONE=매장 적용완료
    """
    cfg = row.get("cfg_seq") or 0
    apl = row.get("apl_seq") or 0
    ready = row.get("ready_cnt") or 0
    if not cfg:
        return "NONE"
    if apl >= cfg:
        return "DONE"
    if ready:
        return "PUB"
    return "DRAFT"


def fetch_shop_one(conn: pyodbc.Connection, accdt_id: str) -> dict:
    """인증 아이디로 매장 1건. 권한 확인은 호출부(라우터)에서 한다."""
    cur = conn.cursor()
    cur.execute(
        """
        SELECT TOP 1
               s.SHOP_ACCDT_ID AS accdt_id, s.SHOP_ID AS biz_no,
               s.SHOP_ID_SPLIT_NO AS split_no, s.SHOP_NM AS shop_nm,
               s.SHOP_ONR_NM AS onr_nm, s.P_ID AS p_id, s.H_ID AS h_id, s.S_ID AS s_id,
               s.SHOP_BIZ_NO AS shop_biz_no,
               s.SHOP_KIOSK_YN AS kiosk_yn, s.TABLET_YN AS tablet_yn,
               ISNULL(s.SHOP_AI_YN, 'N') AS ai_yn,
               s.TOOL_VERSION AS tool_ver, s.LIVE_YN AS live_yn, s.SHOP_STOP_YN AS stop_yn,
               -- 서버 범위(전용 서버 계정) 권한 판정용
               s.SVR_KD AS svr_kd, s.SHOP_CC_ID AS shop_cc_id,
               -- 매장이 올린 소속. 인증 등록이 비어 있을 때 권한 판정에 쓴다.
               snap.H_ID AS snap_h_id, snap.S_ID AS snap_s_id
          FROM SHOP s WITH(NOLOCK)
          """ + _SNAP_JOIN + """
         WHERE s.SHOP_ACCDT_ID = ?
        """,
        accdt_id,
    )
    rows = rows_to_dicts(cur)
    return rows[0] if rows else {}


def assert_shop_allowed(conn: pyodbc.Connection, session: dict, accdt_id: str) -> dict:
    """세션이 그 매장을 다룰 수 있는지 확인하고 매장 정보를 돌려준다.

    권한이 없으면 ValueError. 라우터가 403 으로 바꾼다.
    """
    shop = fetch_shop_one(conn, accdt_id)
    if not shop:
        raise ValueError("등록되지 않은 매장입니다.")

    scope = scope_of(session)
    if scope.get("all"):
        return shop
    if scope.get("kind") in ("none", "shop_nobiz"):
        raise ValueError("이 매장을 볼 수 있는 권한이 없습니다.")
    if scope.get("svr_kd"):
        # fetch_shop_list 의 _SVR_SCOPE_SQL 과 같은 규칙 (어긋나면 목록엔 보이는데 저장이 막힌다)
        svr = scope["svr_kd"]
        if (shop.get("svr_kd") or "").strip() != svr and (shop.get("shop_cc_id") or "").strip() != svr:
            raise ValueError("이 매장을 볼 수 있는 권한이 없습니다.")
        if not scope.get("p_id"):
            return shop          # 전용 서버 계정(CCG) — 서버만 맞으면 됨
    if scope.get("p_id"):
        # 파트너는 위 서버 조건까지 통과한 뒤 자기 p_id 인지 확인
        if (shop.get("p_id") or "") != scope["p_id"]:
            raise ValueError("이 매장을 볼 수 있는 권한이 없습니다.")
        return shop
    if scope.get("h_id"):
        # 인증 등록에 소속이 없으면 매장이 올린 값으로 본다 (fetch_shop_list 와 같은 규칙).
        # 두 판정이 어긋나면 목록에는 보이는데 저장이 막힌다.
        owner = (shop.get("h_id") or "") or (shop.get("snap_h_id") or "")
        if owner != scope["h_id"]:
            raise ValueError("이 매장을 볼 수 있는 권한이 없습니다.")
        # 브랜드·매장 계정 — fetch_shop_list 의 _BRAND_SCOPE_SQL / _BIZ_SCOPE_SQL 과 같은 규칙
        if scope.get("s_id"):
            brand = (shop.get("s_id") or "") or (shop.get("snap_s_id") or "")
            if brand != scope["s_id"]:
                raise ValueError("이 매장을 볼 수 있는 권한이 없습니다.")
        if scope.get("kind") == "shop" and _digits(shop.get("biz_no")) != scope.get("biz"):
            raise ValueError("이 매장을 볼 수 있는 권한이 없습니다.")
        return shop
    raise ValueError("이 매장을 볼 수 있는 권한이 없습니다.")

# ── 다운로드 토큰 ───────────────────────────────────

def fetch_token_state(conn: pyodbc.Connection, accdt_id: str) -> dict:
    """토큰 발급 여부와 발급 시각. 토큰 값 자체는 절대 돌려주지 않는다."""
    cur = conn.cursor()
    cur.execute(
        "SELECT CASE WHEN ISNULL(SHOP_CFG_TOKEN, '') <> '' THEN 'Y' ELSE 'N' END AS issued, "
        "       SHOP_CFG_TOKEN_DT AS issued_dt "
        "  FROM SHOP WITH(NOLOCK) WHERE SHOP_ACCDT_ID = ?",
        accdt_id,
    )
    rows = rows_to_dicts(cur)
    return rows[0] if rows else {"issued": "N", "issued_dt": None}


def reissue_token(conn: pyodbc.Connection, accdt_id: str) -> dict:
    """토큰을 새로 발급한다. 기존 토큰은 즉시 못 쓴다.

    값은 화면에 돌려주지 않는다 — CubeStation 이 인증 DB에서 직접 읽어간다.
    매장이 다음 확인 때 새 토큰으로 붙는다.
    """
    cur = conn.cursor()
    cur.execute(
        "UPDATE SHOP "
        "   SET SHOP_CFG_TOKEN = LOWER(REPLACE(CONVERT(varchar(36), NEWID()), '-', '')), "
        "       SHOP_CFG_TOKEN_DT = GETDATE() "
        " WHERE SHOP_ACCDT_ID = ?",
        accdt_id,
    )
    n = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
    conn.commit()
    return {"changed": n}


def revoke_token(conn: pyodbc.Connection, accdt_id: str) -> dict:
    """토큰을 회수한다. 매장이 설정을 더는 받아가지 못한다."""
    cur = conn.cursor()
    cur.execute(
        "UPDATE SHOP SET SHOP_CFG_TOKEN = NULL, SHOP_CFG_TOKEN_DT = NULL "
        " WHERE SHOP_ACCDT_ID = ?",
        accdt_id,
    )
    n = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
    conn.commit()
    return {"changed": n}


# ── AI 기능 사용 (SHOP_AI_YN) ──────────────────────────
# webCC AI 기능(상품 다국어 번역 등) 전체의 매장별 공통 스위치.
# 인증 사이트(accdt/auth_detail.php) 와 여기 두 곳에서 켜고 끈다. 둘 다 본사(CC 마스터) 전용.

def fetch_ai_yn(conn: pyodbc.Connection, accdt_id: str) -> dict:
    """현재 AI 기능 사용 여부. 화면이 들고 있는 매장 행은 오래됐을 수 있어 매번 새로 읽는다."""
    cur = conn.cursor()
    cur.execute(
        "SELECT TOP 1 ISNULL(SHOP_AI_YN, 'N') AS ai_yn FROM SHOP WITH(NOLOCK) "
        " WHERE SHOP_ACCDT_ID = ?",
        accdt_id,
    )
    rows = rows_to_dicts(cur)
    return rows[0] if rows else {"ai_yn": "N"}


def set_ai_yn(conn: pyodbc.Connection, accdt_id: str, ai_yn: str, username: str) -> dict:
    """AI 기능 사용을 켜거나 끈다. 누가 바꿨는지 설정 이력(SHOP_CFG_LOG)에 남긴다.

    MOD_USRID/MOD_DT 는 건드리지 않는다 — 인증 정보 수정 시각과 섞이지 않게
    (reissue_token 과 같은 원칙).
    """
    from shop_cfg.cfg_store import write_log   # 순환 참조 방지
    yn = "Y" if ai_yn == "Y" else "N"
    cur = conn.cursor()
    cur.execute(
        "UPDATE SHOP SET SHOP_AI_YN = ? WHERE SHOP_ACCDT_ID = ?",
        (yn, accdt_id),
    )
    n = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
    if n:
        write_log(cur, accdt_id, "AI", "AI", username=username,
                  msg="AI 기능 사용 켬" if yn == "Y" else "AI 기능 사용 끔")
    conn.commit()
    return {"changed": n, "ai_yn": yn}
