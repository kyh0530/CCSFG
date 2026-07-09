"""
할인분류 등록 - DB 함수
discount_minor 테이블 CRUD
"""
import pyodbc
from decimal import Decimal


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

def fetch_list(conn: pyodbc.Connection,
               h_id: str, s_id: str, shop_id: str, live_yn: str):
    """할인분류 목록 조회"""
    sql = """
    SELECT h_id, s_id, shop_id,
        dstmr_id, dstmr_nm, live_yn,
        memo, sort_no,
        cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM discount_minor WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = ?
        AND shop_id = ?
        AND live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END
    ORDER BY sort_no, dstmr_nm, dstmr_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn))
    return _rows_to_dicts(cur)


# ────────────────── 자동 ID 생성 ──────────────────

def _gen_next_id(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """'S' + 5자리 자동 채번 (예: S00001)"""
    sql = """
    SELECT ISNULL(MAX(dstmr_id), 'S00000')
    FROM discount_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND LEFT(dstmr_id, 1) = 'S'
        AND SUBSTRING(dstmr_id, 2, 5) > '0'
        AND SUBSTRING(dstmr_id, 2, 5) < '99999'
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'S00000'
    try:
        num = int(max_id[1:]) + 1
    except (ValueError, IndexError):
        num = 1
    if num >= 99999:
        raise ValueError("할인분류 ID 채번 한도(S99999)를 초과했습니다.")
    return f'S{num:05d}'


# ────────────────── 저장 ──────────────────

def save_discount_minor(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                        rows: list, username: str):
    """할인분류 저장 (upsert: ID 비어있으면 자동채번 INSERT, 있으면 UPDATE)"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        dstmr_id = (r.get('dstmr_id') or '').strip()
        orig_id = (r.get('_orig_dstmr_id') or '').strip()

        if not dstmr_id and not orig_id:
            # 신규: 자동 채번 → INSERT
            dstmr_id = _gen_next_id(conn, h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO discount_minor
                    (h_id, s_id, shop_id, dstmr_id, dstmr_nm, live_yn,
                     memo, sort_no, cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, dstmr_id,
                  r.get('dstmr_nm', ''), r.get('live_yn', 'Y'),
                  r.get('memo', ''), r.get('sort_no') or 0,
                  username, username))
        else:
            # 기존: UPDATE (원본 ID로 WHERE)
            where_id = orig_id if orig_id else dstmr_id
            cur.execute("""
                UPDATE discount_minor
                SET dstmr_nm = ?, live_yn = ?, memo = ?, sort_no = ?,
                    mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND dstmr_id = ?
            """, (r.get('dstmr_nm', ''), r.get('live_yn', 'Y'),
                  r.get('memo', ''), r.get('sort_no') or 0,
                  username,
                  h_id, s_id, shop_id, where_id))
        saved += 1

    conn.commit()
    return {"saved": saved}


# ────────────────── 삭제 ──────────────────

def delete_discount_minor(conn: pyodbc.Connection, h_id: str, s_id: str,
                          shop_id: str, dstmr_id: str):
    """할인분류 삭제"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM discount_minor
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND dstmr_id = ?
    """, (h_id, s_id, shop_id, dstmr_id))
    conn.commit()
    return {"deleted": cur.rowcount}
