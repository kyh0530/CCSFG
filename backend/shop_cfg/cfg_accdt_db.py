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
_CC_AUTH_TYPES = {"master", "date_pw", "admin", "bixdev"}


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


def scope_of(session: dict) -> dict:
    """세션에서 매장 조회 범위를 뽑는다.

    - CC 마스터        : 제한 없음
    - 파트너(대리점)    : 자기 p_id 매장만
    - 그 외(본사 관리자): 자기 h_id 매장만

    반환 dict 를 fetch_shop_list 에 그대로 넘긴다.
    """
    session = session or {}
    if is_cc_master(session):
        return {"all": True, "p_id": "", "h_id": "", "kind": "all"}
    if session.get("auth_type") == "partner" or session.get("ccu_st") == "P":
        p_id = (session.get("p_id") or "").strip()
        return {"all": False, "p_id": p_id, "h_id": "",
                "kind": "partner" if p_id else "none"}
    h_id = (session.get("h_id") or "").strip()
    return {"all": False, "p_id": "", "h_id": h_id,
            "kind": "hq" if h_id else "none"}


def scope_notice(scope: dict) -> str:
    """조회 범위를 사람이 읽는 한 문장으로. 결과가 비었을 때 이유를 알려주기 위함.

    범위 때문에 안 보이는 것을 "결과 없음" 으로만 보여주면 원인을 찾을 수 없다.
    """
    kind = (scope or {}).get("kind")
    if kind == "all":
        return ""
    if kind == "partner":
        return f'설치 대리점 {scope["p_id"]} 이(가) 설치한 매장만 보입니다.'
    if kind == "hq":
        return f'본사 {scope["h_id"]} 소속으로 등록된 매장만 보입니다.'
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
    where = ["ISNULL(s.SHOP_ACCDT_ID, '') <> ''"]
    params: list = []

    if include_stopped != "Y":
        where.append("ISNULL(s.LIVE_YN, 'N') = 'Y'")

    # 권한 범위 — 세션 기준이므로 화면 입력보다 우선한다.
    if not scope.get("all"):
        if scope.get("p_id"):
            where.append("s.P_ID = ?")
            params.append(scope["p_id"])
        elif scope.get("h_id"):
            where.append("s.H_ID = ?")
            params.append(scope["h_id"])
        else:
            # 범위를 특정할 수 없는 계정은 아무것도 보지 못한다.
            return []

    biz_no = (biz_no or "").strip()
    if biz_no:
        where.append("s.SHOP_ID LIKE ? + '%'")
        params.append(biz_no)

    shop_nm = (shop_nm or "").strip()
    if shop_nm:
        where.append("s.SHOP_NM LIKE '%' + ? + '%'")
        params.append(shop_nm)

    p_id = (p_id or "").strip()
    if p_id and scope.get("all"):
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
               s.SHOP_KIOSK_YN    AS kiosk_yn,
               s.TABLET_YN        AS tablet_yn,
               s.TOOL_VERSION     AS tool_ver,
               s.LIVE_YN          AS live_yn,
               s.SHOP_STOP_YN     AS stop_yn,
               t.CFG_SEQ          AS cfg_seq,
               t.DN_SEQ           AS dn_seq,
               t.DN_DT            AS dn_dt,
               t.APL_SEQ          AS apl_seq,
               t.APL_DT           AS apl_dt,
               t.READY_KIND_CNT   AS ready_cnt
          FROM SHOP s WITH(NOLOCK)
          LEFT JOIN SHOP_CFG_STATE t WITH(NOLOCK)
                 ON t.SHOP_ACCDT_ID = s.SHOP_ACCDT_ID
         WHERE {' AND '.join(where)}
         ORDER BY s.SHOP_NM, s.SHOP_ID, s.SHOP_ID_SPLIT_NO
    """
    cur = conn.cursor()
    cur.execute(sql, params)
    rows = rows_to_dicts(cur)
    for r in rows:
        r["cfg_st"] = _cfg_state_label(r)
    return rows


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
               SHOP_ACCDT_ID AS accdt_id, SHOP_ID AS biz_no,
               SHOP_ID_SPLIT_NO AS split_no, SHOP_NM AS shop_nm,
               SHOP_ONR_NM AS onr_nm, P_ID AS p_id, H_ID AS h_id, S_ID AS s_id,
               SHOP_BIZ_NO AS shop_biz_no,
               SHOP_KIOSK_YN AS kiosk_yn, TABLET_YN AS tablet_yn,
               TOOL_VERSION AS tool_ver, LIVE_YN AS live_yn, SHOP_STOP_YN AS stop_yn
          FROM SHOP WITH(NOLOCK)
         WHERE SHOP_ACCDT_ID = ?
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
    if scope.get("p_id"):
        if (shop.get("p_id") or "") != scope["p_id"]:
            raise ValueError("이 매장을 볼 수 있는 권한이 없습니다.")
        return shop
    if scope.get("h_id"):
        if (shop.get("h_id") or "") != scope["h_id"]:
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
