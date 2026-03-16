"""직원분류 등록 - DB 함수"""
from decimal import Decimal
import pyodbc


def _convert_value(val):
    if val is None:
        return None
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


def fetch_suser_minor_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                            shop_id: str, live_yn: str, susermr_st: str):
    """직원분류 목록 조회"""
    cur = conn.cursor()
    cur.execute("""
        SELECT susermr_id,
               ISNULL(susermr_nm, '')   AS susermr_nm,
               ISNULL(susermr_st, 'B')  AS susermr_st,
               ISNULL(live_yn,    'Y')  AS live_yn,
               ISNULL(sort_no,    0)    AS sort_no,
               ISNULL(cret_usrid, '')   AS cret_usrid,
               cret_dt,
               ISNULL(mod_usrid,  '')   AS mod_usrid,
               mod_dt,
               ISNULL(if_id, '')        AS if_id,
               ISNULL(memo,  '')        AS memo
          FROM suser_minor WITH(NOLOCK)
         WHERE h_id    = ?
           AND s_id    = ?
           AND shop_id = ?
           AND SUSERMR_ST = CASE ? WHEN 'A' THEN susermr_st
                                   WHEN 'B' THEN 'B'
                                   WHEN 'E' THEN 'E' END
           AND live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END
         ORDER BY sort_no, susermr_st, susermr_id
    """, (h_id, s_id, shop_id, susermr_st, live_yn))
    return _rows_to_dicts(cur)


def get_next_susermr_id(conn: pyodbc.Connection, h_id: str, s_id: str,
                         shop_id: str) -> str:
    """다음 직원분류 ID 채번 (S00001 ~ S99999)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT MAX(susermr_id)
          FROM suser_minor WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND susermr_id LIKE 'S[0-9][0-9][0-9][0-9][0-9]'
    """, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'S00000'
    try:
        num = int(max_id[1:]) + 1
    except (ValueError, IndexError):
        num = 1
    if num > 99999:
        raise ValueError("직원분류 ID가 최대값(S99999)을 초과했습니다.")
    return f'S{num:05d}'


def save_suser_minor(conn: pyodbc.Connection, h_id: str, s_id: str,
                      shop_id: str, rows: list, username: str) -> int:
    """직원분류 저장 (신규: INSERT / 기존: UPDATE)"""
    cur = conn.cursor()
    saved = 0
    for row in rows:
        susermr_id = (row.get('susermr_id') or '').strip()
        is_new = not susermr_id or row.get('_isNew')

        if is_new:
            susermr_id = get_next_susermr_id(conn, h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO suser_minor
                    (h_id, s_id, shop_id, susermr_id,
                     susermr_nm, susermr_st, live_yn,
                     if_id, memo, sort_no,
                     cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?,
                        ?, GETDATE(), ?, GETDATE())
            """, (
                h_id, s_id, shop_id, susermr_id,
                row.get('susermr_nm', ''),
                row.get('susermr_st', 'B'),
                row.get('live_yn', 'Y'),
                row.get('if_id') or '',
                row.get('memo') or '',
                row.get('sort_no') or 0,
                username, username,
            ))
        else:
            cur.execute("""
                UPDATE suser_minor
                   SET susermr_nm = ?,
                       susermr_st = ?,
                       live_yn    = ?,
                       if_id      = ?,
                       memo       = ?,
                       sort_no    = ?,
                       mod_usrid  = ?,
                       mod_dt     = GETDATE()
                 WHERE h_id    = ?
                   AND s_id    = ?
                   AND shop_id = ?
                   AND susermr_id = ?
            """, (
                row.get('susermr_nm', ''),
                row.get('susermr_st', 'B'),
                row.get('live_yn', 'Y'),
                row.get('if_id') or '',
                row.get('memo') or '',
                row.get('sort_no') or 0,
                username,
                h_id, s_id, shop_id, susermr_id,
            ))
        saved += 1

    conn.commit()
    return saved
