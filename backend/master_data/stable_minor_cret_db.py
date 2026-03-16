"""
테이블분류 등록 - DB 함수
stable_minor 테이블 CRUD
ID 자동채번: TBM + 2자리 (TBM01~TBM99)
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
    """테이블분류 목록 조회"""
    sql = """
    SELECT
        h_id, s_id, shop_id,
        stbmr_id, stbmr_nm, stbmr_st,
        sort_no, live_yn,
        stbmr_pkg_yn, stbmr_dlr_yn, stbmr_dp_yn,
        stbmr_hgt_row, stbmr_wdt_row,
        stbmr_psr, stbmr_dp_color, stbmr_dp_color_fcs,
        stbmr_dp_color_text, stbmr_text_size,
        if_id, memo, info,
        cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM stable_minor WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = ?
        AND shop_id = ?
        AND (? = '' OR live_yn = ?)
    ORDER BY sort_no, stbmr_nm, stbmr_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn, live_yn))
    return _rows_to_dicts(cur)


# ────────────────── 자동 ID 생성 ──────────────────

def _gen_next_id(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """'TBM' + 2자리 자동 채번 (예: TBM01)"""
    sql = """
    SELECT ISNULL(MAX(stbmr_id), 'TBM00')
    FROM stable_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND LEFT(stbmr_id, 3) = 'TBM'
        AND ISNUMERIC(SUBSTRING(stbmr_id, 4, 2)) = 1
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'TBM00'
    try:
        num = int(max_id[3:]) + 1
    except (ValueError, IndexError):
        num = 1
    if num > 99:
        raise ValueError("테이블분류 ID 채번 한도(TBM99)를 초과했습니다.")
    return f'TBM{num:02d}'


# ────────────────── 저장 ──────────────────

def save_stable_minor(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                      rows: list, username: str):
    """테이블분류 저장 (신규=자동채번 INSERT, 기존=UPDATE)"""
    cur = conn.cursor()
    saved = 0

    for r in rows:
        stbmr_id  = (r.get('stbmr_id') or '').strip()
        orig_id   = (r.get('_orig_stbmr_id') or '').strip()

        if not stbmr_id and not orig_id:
            # 신규: 자동 채번 → INSERT
            stbmr_id = _gen_next_id(conn, h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO stable_minor (
                    h_id, s_id, shop_id, stbmr_id, stbmr_nm, stbmr_st,
                    sort_no, live_yn,
                    stbmr_pkg_yn, stbmr_dlr_yn, stbmr_dp_yn,
                    stbmr_hgt_row, stbmr_wdt_row,
                    stbmr_psr, stbmr_dp_color, stbmr_dp_color_fcs,
                    stbmr_dp_color_text, stbmr_text_size,
                    if_id, memo, info,
                    cret_usrid, cret_dt, mod_usrid, mod_dt
                ) VALUES (
                    ?, ?, ?, ?, ?, ?,
                    ?, ?,
                    ?, ?, ?,
                    ?, ?,
                    ?, ?, ?,
                    ?, ?,
                    ?, ?, ?,
                    ?, GETDATE(), ?, GETDATE()
                )
            """, (
                h_id, s_id, shop_id, stbmr_id,
                r.get('stbmr_nm', ''), r.get('stbmr_st', 'H'),
                r.get('sort_no') or 0, r.get('live_yn', 'Y'),
                r.get('stbmr_pkg_yn', 'N'), r.get('stbmr_dlr_yn', 'N'), r.get('stbmr_dp_yn', 'Y'),
                r.get('stbmr_hgt_row') or 0, r.get('stbmr_wdt_row') or 0,
                r.get('stbmr_psr', ''), r.get('stbmr_dp_color', ''), r.get('stbmr_dp_color_fcs', ''),
                r.get('stbmr_dp_color_text', ''), r.get('stbmr_text_size', ''),
                r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
                username, username,
            ))
        else:
            # 기존: UPDATE (원본 ID로 WHERE)
            where_id = orig_id if orig_id else stbmr_id
            cur.execute("""
                UPDATE stable_minor
                SET stbmr_nm = ?, stbmr_st = ?,
                    sort_no = ?, live_yn = ?,
                    stbmr_pkg_yn = ?, stbmr_dlr_yn = ?, stbmr_dp_yn = ?,
                    stbmr_hgt_row = ?, stbmr_wdt_row = ?,
                    stbmr_psr = ?, stbmr_dp_color = ?, stbmr_dp_color_fcs = ?,
                    stbmr_dp_color_text = ?, stbmr_text_size = ?,
                    if_id = ?, memo = ?, info = ?,
                    mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stbmr_id = ?
            """, (
                r.get('stbmr_nm', ''), r.get('stbmr_st', 'H'),
                r.get('sort_no') or 0, r.get('live_yn', 'Y'),
                r.get('stbmr_pkg_yn', 'N'), r.get('stbmr_dlr_yn', 'N'), r.get('stbmr_dp_yn', 'Y'),
                r.get('stbmr_hgt_row') or 0, r.get('stbmr_wdt_row') or 0,
                r.get('stbmr_psr', ''), r.get('stbmr_dp_color', ''), r.get('stbmr_dp_color_fcs', ''),
                r.get('stbmr_dp_color_text', ''), r.get('stbmr_text_size', ''),
                r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
                username,
                h_id, s_id, shop_id, where_id,
            ))
        saved += 1

    conn.commit()
    return {"saved": saved}


# ────────────────── 삭제 ──────────────────

def delete_stable_minor(conn: pyodbc.Connection, h_id: str, s_id: str,
                        shop_id: str, stbmr_id: str):
    """테이블분류 삭제"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM stable_minor
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stbmr_id = ?
    """, (h_id, s_id, shop_id, stbmr_id))
    conn.commit()
    return {"deleted": cur.rowcount}
