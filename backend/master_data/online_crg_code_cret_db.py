"""
온라인결제 세부항목 관리 - DB 함수
COMMON 테이블(CMNM_ID='B_DLV_CRG_POP_MSG') CRUD

배경: bsn_crg.BC_OLN_ID(온라인입금 결제 시 선택하는 세부코드)가 참조하는 코드그룹.
      원래 배달앱(배민/배달통/요기요) 표시용으로 만들어졌으나, 온라인입금(BC_ST='O')
      결제 세부항목으로도 재사용 중 (POS 쪽 GET /api/pos/common?cmnm_id=B_DLV_CRG_POP_MSG).
      SHOP_ID는 화면에서 'ALL'(전체 매장 공통) 또는 특정 매장코드로 선택 가능.
"""
import pyodbc
from decimal import Decimal

CMNM_ID = 'B_DLV_CRG_POP_MSG'


def _convert_value(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows_to_dicts(cur):
    columns = [desc[0] for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


# ────────────────── 조회 ──────────────────

def fetch_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, live_yn: str):
    """온라인결제 세부항목 목록 조회"""
    sql = """
    SELECT h_id, s_id, shop_id,
        cmn_id, cmn_nm, live_yn,
        memo, sort_no, sys_yn,
        cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM common WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = ?
        AND shop_id = ?
        AND cmnm_id = ?
        AND live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END
    ORDER BY sort_no, cmn_nm, cmn_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, CMNM_ID, live_yn))
    return _rows_to_dicts(cur)


# ────────────────── 자동 ID 생성 ──────────────────

def _gen_next_id(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> str:
    """'ONL' + 3자리 자동 채번 (예: ONL001) — ID 미입력 시 사용"""
    sql = """
    SELECT ISNULL(MAX(cmn_id), 'ONL000')
    FROM common WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND cmnm_id = ?
        AND LEN(cmn_id) = 6 AND LEFT(cmn_id, 3) = 'ONL'
        AND SUBSTRING(cmn_id, 4, 3) NOT LIKE '%[^0-9]%'
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, CMNM_ID))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'ONL000'
    try:
        num = int(max_id[3:]) + 1
    except (ValueError, IndexError):
        num = 1
    if num >= 999:
        raise ValueError("자동 ID 채번 한도(ONL999)를 초과했습니다. ID를 직접 입력해주세요.")
    new_id = f'ONL{num:03d}'

    cur.execute("""
        SELECT COUNT(*) FROM common WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND cmnm_id = ? AND cmn_id = ?
    """, (h_id, s_id, shop_id, CMNM_ID, new_id))
    if cur.fetchone()[0] > 0:
        raise ValueError(f"자동 채번된 ID가 이미 존재합니다: {new_id}. 다시 저장해주세요.")
    return new_id


# ────────────────── 저장 ──────────────────

def save_online_crg_code(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                         rows: list, username: str):
    """온라인결제 세부항목 저장 (신규: ID 미입력 시 자동채번 INSERT / 기존: UPDATE)"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        cmn_id = (r.get('cmn_id') or '').strip()
        orig_id = (r.get('_orig_cmn_id') or '').strip()

        if not orig_id:
            # 신규: ID 미입력 시 자동채번, 입력했으면 중복 사전 체크
            if not cmn_id:
                cmn_id = _gen_next_id(conn, h_id, s_id, shop_id)
            else:
                cur.execute("""
                    SELECT COUNT(*) FROM common WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND cmnm_id = ? AND cmn_id = ?
                """, (h_id, s_id, shop_id, CMNM_ID, cmn_id))
                if cur.fetchone()[0] > 0:
                    raise ValueError(f"이미 존재하는 ID입니다: {cmn_id}")

            cur.execute("""
                INSERT INTO common
                    (h_id, s_id, shop_id, cmnm_id, cmn_id, cmnp_id, cmn_nm,
                     sys_yn, memo, sort_no, live_yn,
                     cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, '', ?, 'N', ?, ?, ?, ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, CMNM_ID, cmn_id,
                  r.get('cmn_nm', ''), r.get('memo', ''),
                  r.get('sort_no') or 0, r.get('live_yn', 'Y'),
                  username, username))
        else:
            # 기존 UPDATE (원본 ID로 WHERE)
            if not cmn_id:
                raise ValueError("기존 항목의 ID는 비울 수 없습니다.")
            cur.execute("""
                UPDATE common
                SET cmn_id = ?, cmn_nm = ?, live_yn = ?, memo = ?, sort_no = ?,
                    mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND cmnm_id = ? AND cmn_id = ?
            """, (cmn_id, r.get('cmn_nm', ''), r.get('live_yn', 'Y'),
                  r.get('memo', ''), r.get('sort_no') or 0,
                  username,
                  h_id, s_id, shop_id, CMNM_ID, orig_id))
        saved += 1

    conn.commit()
    return {"saved": saved}


# ────────────────── 삭제 ──────────────────

def delete_online_crg_code(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, cmn_id: str):
    """온라인결제 세부항목 삭제 (시스템 기본코드 SYS_YN='Y'는 보호)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT ISNULL(sys_yn, 'N') FROM common WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND cmnm_id = ? AND cmn_id = ?
    """, (h_id, s_id, shop_id, CMNM_ID, cmn_id))
    row = cur.fetchone()
    if row and row[0] == 'Y':
        raise ValueError("시스템 기본 코드는 삭제할 수 없습니다. 사용여부를 'N'으로 변경해주세요.")

    cur.execute("""
        DELETE FROM common
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND cmnm_id = ? AND cmn_id = ?
    """, (h_id, s_id, shop_id, CMNM_ID, cmn_id))
    conn.commit()
    return {"deleted": cur.rowcount}
