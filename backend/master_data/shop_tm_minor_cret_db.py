"""
시간대 소분류 등록 - DB 함수
shop_tm_minor 테이블 CRUD + 매장 선택 + 다매장 분배
"""
import pyodbc
from decimal import Decimal
from common_db import build_bid_filter, apply_shop_seek_sql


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
    """시간대 소분류 목록 조회"""
    sql = """
    SELECT 'N' AS flag,
        h_id, s_id, shop_id,
        tmmr_id, tmmr_nm, live_yn,
        if_id, memo, info, sort_no,
        cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM shop_tm_minor WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = ?
        AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
        AND live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END
    ORDER BY live_yn DESC, sort_no, tmmr_nm, tmmr_id
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, live_yn)))
    return _rows_to_dicts(cur)


def fetch_shop_sel_list(conn: pyodbc.Connection, h_id: str, s_id: str, b_id: str):
    """매장 선택 패널용 매장 목록"""
    bid_sql, bid_params = build_bid_filter(b_id, "shop.b_id")
    sql = f"""
    SELECT shop.h_id, shop.s_id, shop.b_id, shop.shop_id, shop.shop_nm,
        ISNULL(shop.sort_no, 888) AS sort_no, 'N' AS use_yn
    FROM shop WITH(NOLOCK)
    WHERE shop.h_id = ? AND shop.s_id = ?
        AND shop.live_yn = 'Y'
        {bid_sql}
    ORDER BY shop.s_id, ISNULL(shop.sort_no, 888), shop.shop_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, *bid_params))
    return _rows_to_dicts(cur)


# ────────────────── 자동 ID 생성 ──────────────────

def _gen_next_id(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """3자리 자동 채번 (예: 001~998)"""
    sql = """
    SELECT ISNULL(MAX(tmmr_id), '000')
    FROM shop_tm_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND SUBSTRING(tmmr_id, 1, 3) > '000'
        AND SUBSTRING(tmmr_id, 1, 3) < '999'
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else '000'
    try:
        num = int(max_id[:3]) + 1
    except (ValueError, IndexError):
        num = 1
    if num >= 999:
        raise ValueError("시간대 소분류 ID 채번 한도(998)를 초과했습니다.")
    return f'{num:03d}'


# ────────────────── 저장 ──────────────────

def save_shop_tm_minor(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                       rows: list, username: str):
    """시간대 소분류 저장 (upsert: ID 비어있으면 자동채번 INSERT, 있으면 UPDATE)"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        tmmr_id = (r.get('tmmr_id') or '').strip()
        orig_id = (r.get('_orig_tmmr_id') or '').strip()

        if not tmmr_id and not orig_id:
            # 신규: 자동 채번 → INSERT
            tmmr_id = _gen_next_id(conn, h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO shop_tm_minor
                    (h_id, s_id, shop_id, tmmr_id, tmmr_nm, live_yn,
                     if_id, memo, info, sort_no,
                     cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                        ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, tmmr_id,
                  r.get('tmmr_nm', ''), r.get('live_yn', 'Y'),
                  r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
                  r.get('sort_no') or 0,
                  username, username))
        else:
            # 기존: UPDATE (원본 ID로 WHERE)
            where_id = orig_id if orig_id else tmmr_id
            cur.execute("""
                UPDATE shop_tm_minor
                SET tmmr_nm = ?, live_yn = ?, if_id = ?, memo = ?, info = ?,
                    sort_no = ?, mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND tmmr_id = ?
            """, (r.get('tmmr_nm', ''), r.get('live_yn', 'Y'),
                  r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
                  r.get('sort_no') or 0,
                  username,
                  h_id, s_id, shop_id, where_id))
        saved += 1

    conn.commit()
    return {"saved": saved}


# ────────────────── 다매장 분배 ──────────────────

def distribute_to_shops(conn: pyodbc.Connection, h_id: str, s_id: str,
                        target_shop_ids: list, rows: list, username: str):
    """flag='Y' 행을 선택된 매장들에 INSERT/UPDATE"""
    cur = conn.cursor()
    saved = 0

    flagged_rows = [r for r in rows if r.get('flag') == 'Y']
    if not flagged_rows:
        return {"saved": 0}

    for shop_id in target_shop_ids:
        if shop_id == 'ALL':
            continue
        for r in flagged_rows:
            _upsert(cur, h_id, s_id, shop_id, r, username)
            saved += 1

    conn.commit()
    return {"saved": saved, "shops": len(target_shop_ids), "rows": len(flagged_rows)}


def _upsert(cur, h_id, s_id, shop_id, r, username):
    tmmr_id = r.get('tmmr_id', '')
    cur.execute("""
        SELECT shop_id FROM shop_tm_minor WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND tmmr_id = ?
    """, (h_id, s_id, shop_id, tmmr_id))
    exists = cur.fetchone()

    if exists is None:
        cur.execute("""
            INSERT INTO shop_tm_minor
                (h_id, s_id, shop_id, tmmr_id, tmmr_nm, live_yn,
                 if_id, memo, info, sort_no,
                 cret_usrid, cret_dt, mod_usrid, mod_dt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, GETDATE(), ?, GETDATE())
        """, (h_id, s_id, shop_id, tmmr_id,
              r.get('tmmr_nm', ''), r.get('live_yn', 'Y'),
              r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
              r.get('sort_no') or 0,
              username, username))
    else:
        cur.execute("""
            UPDATE shop_tm_minor
            SET tmmr_nm = ?, live_yn = ?, if_id = ?, memo = ?, info = ?,
                sort_no = ?, mod_usrid = ?, mod_dt = GETDATE()
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND tmmr_id = ?
        """, (r.get('tmmr_nm', ''), r.get('live_yn', 'Y'),
              r.get('if_id', ''), r.get('memo', ''), r.get('info', ''),
              r.get('sort_no') or 0,
              username,
              h_id, s_id, shop_id, tmmr_id))


# ────────────────── 삭제 ──────────────────

def delete_shop_tm_minor(conn: pyodbc.Connection, h_id: str, s_id: str,
                         shop_id: str, tmmr_id: str):
    """시간대 소분류 삭제"""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM shop_tm_minor
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND tmmr_id = ?
    """, (h_id, s_id, shop_id, tmmr_id))
    conn.commit()
    return {"deleted": cur.rowcount}
