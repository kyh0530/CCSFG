"""
재고조정 원인 등록 - DB 함수
stock_adjust(원인) / stock_adjust_minor(분류) CRUD
PB: d_stock_adjust_cret, d_stock_adjust_minor_cret
"""
import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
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

def fetch_adjust_list(conn: pyodbc.Connection,
                      h_id: str, s_id: str, shop_id: str):
    """재고조정 원인 목록 (Tab1 - stock_adjust)"""
    sql = """
    SELECT h_id, s_id, shop_id,
        stka_id, stka_nm, stkamr_id, live_yn,
        sort_no, cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM stock_adjust WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = ?
        AND shop_id = ISNULL(?, 'ALL')
    ORDER BY sort_no, stka_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_adjust_minor_list(conn: pyodbc.Connection,
                            h_id: str, s_id: str, shop_id: str):
    """재고조정 분류 목록 (Tab2 - stock_adjust_minor)"""
    sql = """
    SELECT h_id, s_id, shop_id,
        stkamr_id, stkamr_nm, live_yn,
        sort_no, cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM stock_adjust_minor WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = ?
        AND shop_id = ISNULL(?, 'ALL')
    ORDER BY sort_no, stkamr_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


# ────────────────── 드롭다운 ──────────────────

def fetch_stkamr_options(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str = 'ALL'):
    """분류 드롭다운 (Tab1의 stkamr_id DDDW - d_stock_adjust_minor_dddw_list)"""
    sql = """
    SELECT stkamr_id, stkamr_nm
    FROM stock_adjust_minor WITH(NOLOCK)
    WHERE h_id = ?
        AND s_id = ?
        AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
        AND live_yn = 'Y'
    ORDER BY stkamr_nm
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id)))
    return _rows_to_dicts(cur)


# ────────────────── 자동 ID 생성 ──────────────────

def _gen_next_stka_id(conn: pyodbc.Connection,
                      h_id: str, s_id: str, shop_id: str):
    """원인 ID 자동 채번: SK + 4자리 (SK0001 ~ SK9998)"""
    sql = """
    SELECT ISNULL(MAX(stka_id), 'SK0000')
    FROM stock_adjust WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND LEFT(stka_id, 2) = 'SK'
        AND SUBSTRING(stka_id, 3, 4) > '0'
        AND SUBSTRING(stka_id, 3, 4) < '9999'
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'SK0000'
    try:
        num = int(max_id[2:]) + 1
    except (ValueError, IndexError):
        num = 1
    if num >= 9999:
        raise ValueError("아이디 등록 오류입니다. 업체에 문의바랍니다.")
    return f'SK{num:04d}'


def _gen_next_stkamr_id(conn: pyodbc.Connection,
                        h_id: str, s_id: str, shop_id: str):
    """분류 ID 자동 채번: SKM + 3자리 (SKM001 ~ SKM998)"""
    sql = """
    SELECT ISNULL(MAX(stkamr_id), 'SKM000')
    FROM stock_adjust_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND LEFT(stkamr_id, 3) = 'SKM'
        AND SUBSTRING(stkamr_id, 4, 3) > '0'
        AND SUBSTRING(stkamr_id, 4, 3) < '999'
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'SKM000'
    try:
        num = int(max_id[3:]) + 1
    except (ValueError, IndexError):
        num = 1
    if num >= 999:
        raise ValueError("아이디 등록 오류입니다. 업체에 문의바랍니다.")
    return f'SKM{num:03d}'


# ────────────────── 저장 ──────────────────

def save_adjust(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                rows: list, username: str):
    """원인 배치 저장 (Tab1 - stock_adjust)"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        stka_id = (r.get('stka_id') or '').strip()
        is_new = r.get('_isNew', False)

        if is_new:
            if not stka_id:
                stka_id = _gen_next_stka_id(conn, h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO stock_adjust
                    (h_id, s_id, shop_id, stka_id, stka_nm, stkamr_id,
                     live_yn, sort_no, cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, stka_id,
                  r.get('stka_nm', ''), r.get('stkamr_id', ''),
                  r.get('live_yn', 'Y'), r.get('sort_no', 0),
                  username, username))
        else:
            cur.execute("""
                UPDATE stock_adjust
                SET stka_nm = ?, stkamr_id = ?, live_yn = ?, sort_no = ?,
                    mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stka_id = ?
            """, (r.get('stka_nm', ''), r.get('stkamr_id', ''),
                  r.get('live_yn', 'Y'), r.get('sort_no', 0),
                  username,
                  h_id, s_id, shop_id, stka_id))
        saved += 1

    conn.commit()
    return {"saved": saved}


def save_adjust_minor(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                      rows: list, username: str):
    """분류 배치 저장 (Tab2 - stock_adjust_minor)"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        stkamr_id = (r.get('stkamr_id') or '').strip()
        is_new = r.get('_isNew', False)

        if is_new:
            if not stkamr_id:
                stkamr_id = _gen_next_stkamr_id(conn, h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO stock_adjust_minor
                    (h_id, s_id, shop_id, stkamr_id, stkamr_nm,
                     live_yn, sort_no, cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, stkamr_id,
                  r.get('stkamr_nm', ''),
                  r.get('live_yn', 'Y'), r.get('sort_no', 0),
                  username, username))
        else:
            cur.execute("""
                UPDATE stock_adjust_minor
                SET stkamr_nm = ?, live_yn = ?, sort_no = ?,
                    mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stkamr_id = ?
            """, (r.get('stkamr_nm', ''),
                  r.get('live_yn', 'Y'), r.get('sort_no', 0),
                  username,
                  h_id, s_id, shop_id, stkamr_id))
        saved += 1

    conn.commit()
    return {"saved": saved}


# ────────────────── 삭제 ──────────────────

def delete_adjust(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                  tab_type: str, id_value: str):
    """원인/분류 삭제 (tab_type에 따라 테이블 결정)"""
    cur = conn.cursor()
    table_map = {
        'adjust':       ('stock_adjust',       'stka_id'),
        'adjust_minor': ('stock_adjust_minor', 'stkamr_id'),
    }
    if tab_type not in table_map:
        raise ValueError(f"잘못된 tab_type: {tab_type}")

    table, id_col = table_map[tab_type]
    sql = f"DELETE FROM {table} WHERE h_id = ? AND s_id = ? AND shop_id = ? AND {id_col} = ?"
    cur.execute(sql, (h_id, s_id, shop_id, id_value))
    conn.commit()
    return {"deleted": cur.rowcount}
