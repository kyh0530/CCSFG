"""
테이블 등록 - DB 함수
stable 테이블 CRUD + stable_minor 드롭다운 + 매장 분배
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


def fetch_list(conn: pyodbc.Connection,
               h_id: str, s_id: str, shop_id: str,
               live_yn: str, stbmr_id: str):
    """테이블 목록 조회"""
    sql = """
    SELECT 'N' AS flag,
        h_id, s_id, shop_id, stb_id, stb_nm, stbmr_id,
        sort_no, live_yn, if_id, memo, info,
        cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM stable WITH(NOLOCK)
    WHERE h_id = ?
      AND s_id = ?
      AND shop_id = ?
      AND live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END
      AND stbmr_id = CASE ISNULL(?, '') WHEN '' THEN stbmr_id ELSE ? END
    ORDER BY sort_no, stb_nm, stb_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn, stbmr_id, stbmr_id))
    return _rows_to_dicts(cur)


def fetch_stbmr_options(conn: pyodbc.Connection,
                        h_id: str, s_id: str, shop_id: str):
    """stable_minor 분류 드롭다운"""
    sql = """
    SELECT stbmr_id, stbmr_nm, sort_no
    FROM stable_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
      AND ISNULL(live_yn, 'Y') = 'Y'
    UNION ALL
    SELECT '', '!분류없음!', 0
    ORDER BY sort_no, stbmr_nm, stbmr_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_shop_sel_list(conn: pyodbc.Connection,
                        h_id: str, s_id: str, b_id: str):
    """매장 선택 패널용 매장 목록"""
    sql = """
    SELECT shop.h_id, shop.s_id, shop.b_id, shop.shop_id, shop.shop_nm,
        ISNULL(shop.sort_no, 888) AS sort_no, 'N' AS use_yn
    FROM shop WITH(NOLOCK)
    WHERE shop.h_id = ? AND shop.s_id = ?
      AND shop.live_yn = 'Y'
      AND shop.b_id = CASE ISNULL(?, '') WHEN '' THEN shop.b_id ELSE ? END
    ORDER BY shop.s_id, ISNULL(shop.sort_no, 888), shop.shop_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, b_id, b_id))
    return _rows_to_dicts(cur)


def _gen_next_stb_id(conn: pyodbc.Connection,
                     h_id: str, s_id: str, shop_id: str) -> str:
    """CC + 3자리 자동 채번 (CC001~CC999, 초과 시 CC1000 ...)"""
    sql = """
    SELECT ISNULL(MAX(stb_id), 'CC000')
    FROM stable WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
      AND stb_id LIKE 'CC%'
      AND SUBSTRING(stb_id, 3, 5) > '0'
      AND SUBSTRING(stb_id, 3, 5) < '99999'
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'CC000'
    try:
        num = int(max_id[2:]) + 1
    except (ValueError, IndexError):
        num = 1
    if num >= 99999:
        raise ValueError("테이블 ID가 최대값(99999)에 도달했습니다. 관리자에게 문의하세요.")
    return f'CC{num:03d}' if num < 1000 else f'CC{num}'


def save_list(conn: pyodbc.Connection,
              h_id: str, s_id: str, shop_id: str,
              rows: list, username: str):
    """테이블 저장 (신규=INSERT / 기존=UPDATE)"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        stb_id = (r.get('stb_id') or '').strip()
        is_new = not stb_id

        if is_new:
            stb_id = _gen_next_stb_id(conn, h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO stable (h_id, s_id, shop_id, stb_id,
                    stb_nm, stbmr_id, sort_no, live_yn, if_id, memo, info,
                    cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, stb_id,
                  r.get('stb_nm', ''), r.get('stbmr_id', ''),
                  r.get('sort_no', 0), r.get('live_yn', 'Y'),
                  r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
                  username, username))
        else:
            cur.execute("""
                UPDATE stable
                SET stb_nm = ?, stbmr_id = ?, sort_no = ?,
                    live_yn = ?, if_id = ?, memo = ?, info = ?,
                    mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stb_id = ?
            """, (r.get('stb_nm', ''), r.get('stbmr_id', ''),
                  r.get('sort_no', 0), r.get('live_yn', 'Y'),
                  r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
                  username,
                  h_id, s_id, shop_id, stb_id))
        saved += 1

    conn.commit()
    return {"saved": saved}


def delete_stable(conn: pyodbc.Connection,
                  h_id: str, s_id: str, shop_id: str, stb_id: str):
    """테이블 삭제"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM stable
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stb_id = ?
    """, (h_id, s_id, shop_id, stb_id))
    conn.commit()
    return {"deleted": cur.rowcount}


def distribute_to_shops(conn: pyodbc.Connection,
                        h_id: str, s_id: str,
                        target_shop_ids: list, rows: list, username: str):
    """flag='Y' 행을 선택된 매장들에 분배 (upsert)"""
    cur = conn.cursor()
    saved = 0
    flagged_rows = [r for r in rows if r.get('flag') == 'Y']
    if not flagged_rows:
        return {"saved": 0}

    for shop_id in target_shop_ids:
        if shop_id == 'ALL':
            continue
        for r in flagged_rows:
            stb_id = r.get('stb_id', '')
            cur.execute("""
                SELECT stb_id FROM stable WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stb_id = ?
            """, (h_id, s_id, shop_id, stb_id))
            exists = cur.fetchone()

            if exists is None:
                cur.execute("""
                    INSERT INTO stable (h_id, s_id, shop_id, stb_id,
                        stb_nm, stbmr_id, sort_no, live_yn, if_id, memo, info,
                        cret_usrid, cret_dt, mod_usrid, mod_dt)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                        ?, GETDATE(), ?, GETDATE())
                """, (h_id, s_id, shop_id, stb_id,
                      r.get('stb_nm', ''), r.get('stbmr_id', ''),
                      r.get('sort_no', 0), r.get('live_yn', 'Y'),
                      r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
                      username, username))
            else:
                cur.execute("""
                    UPDATE stable
                    SET stb_nm = ?, stbmr_id = ?, sort_no = ?,
                        live_yn = ?, if_id = ?, memo = ?, info = ?,
                        mod_usrid = ?, mod_dt = GETDATE()
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stb_id = ?
                """, (r.get('stb_nm', ''), r.get('stbmr_id', ''),
                      r.get('sort_no', 0), r.get('live_yn', 'Y'),
                      r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
                      username,
                      h_id, s_id, shop_id, stb_id))
            saved += 1

    conn.commit()
    return {"saved": saved, "shops": len(target_shop_ids), "rows": len(flagged_rows)}
