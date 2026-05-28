"""
생산품 마스터 등록 - DB 함수
PRODUCT 테이블 CRUD (반제품 생산 마스터 - goods와 별개)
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

def fetch_product_list(conn: pyodbc.Connection,
                       h_id: str, s_id: str, shop_id: str):
    """생산품 마스터 목록"""
    sql = """
    SELECT h_id, s_id, shop_id,
        prd_id, prd_nm,
        ISNULL(prd_basic_qty, 0) AS prd_basic_qty,
        ISNULL(prd_day_qty,   0) AS prd_day_qty,
        ISNULL(prd_add_crg,   0) AS prd_add_crg,
        ISNULL(live_yn, 'Y') AS live_yn,
        ISNULL(sort_no, 0) AS sort_no,
        memo, info,
        cret_usrid, cret_dt, mod_usrid, mod_dt
    FROM product WITH(NOLOCK)
    WHERE h_id = ?
      AND s_id = ?
      AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
    ORDER BY sort_no, prd_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, shop_id))
    return _rows_to_dicts(cur)


# ────────────────── 자동 ID 생성 ──────────────────

def _gen_next_prd_id(conn: pyodbc.Connection,
                     h_id: str, s_id: str, shop_id: str):
    """생산품 ID 자동 채번: PD + 6자리 (PD000001 ~ PD999998)"""
    sql = """
    SELECT ISNULL(MAX(prd_id), 'PD000000')
    FROM product WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
        AND LEFT(prd_id, 2) = 'PD'
        AND LEN(prd_id) = 8
        AND ISNUMERIC(SUBSTRING(prd_id, 3, 6)) = 1
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    row = cur.fetchone()
    max_id = row[0] if row and row[0] else 'PD000000'
    try:
        num = int(max_id[2:]) + 1
    except (ValueError, IndexError):
        num = 1
    if num >= 999999:
        raise ValueError("생산품 ID 등록 한도 초과입니다. 업체에 문의바랍니다.")
    return f'PD{num:06d}'


# ────────────────── 저장 ──────────────────

def save_products(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                  rows: list, username: str):
    """생산품 마스터 배치 저장"""
    cur = conn.cursor()
    saved = 0
    for r in rows:
        prd_id = (r.get('prd_id') or '').strip()
        is_new = r.get('_isNew', False)

        if is_new:
            if not prd_id:
                prd_id = _gen_next_prd_id(conn, h_id, s_id, shop_id)
            cur.execute("""
                INSERT INTO product
                    (h_id, s_id, shop_id, prd_id, prd_nm,
                     prd_basic_qty, prd_day_qty, prd_add_crg,
                     live_yn, sort_no, memo, info,
                     cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, prd_id,
                  r.get('prd_nm', ''),
                  r.get('prd_basic_qty') or 0,
                  r.get('prd_day_qty') or 0,
                  r.get('prd_add_crg') or 0,
                  r.get('live_yn', 'Y'),
                  r.get('sort_no') or 0,
                  r.get('memo'), r.get('info'),
                  username, username))
        else:
            cur.execute("""
                UPDATE product
                SET prd_nm = ?,
                    prd_basic_qty = ?,
                    prd_day_qty = ?,
                    prd_add_crg = ?,
                    live_yn = ?,
                    sort_no = ?,
                    memo = ?,
                    info = ?,
                    mod_usrid = ?,
                    mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND prd_id = ?
            """, (r.get('prd_nm', ''),
                  r.get('prd_basic_qty') or 0,
                  r.get('prd_day_qty') or 0,
                  r.get('prd_add_crg') or 0,
                  r.get('live_yn', 'Y'),
                  r.get('sort_no') or 0,
                  r.get('memo'), r.get('info'),
                  username,
                  h_id, s_id, shop_id, prd_id))
        saved += 1

    conn.commit()
    return {"saved": saved}


# ────────────────── 삭제 ──────────────────

def delete_product(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                   prd_id: str):
    """생산품 마스터 삭제 (생산내역 있으면 차단)"""
    cur = conn.cursor()

    cur.execute("""
        SELECT COUNT(*) FROM product_entry WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND prd_id = ?
    """, (h_id, s_id, shop_id, prd_id))
    cnt = cur.fetchone()[0]
    if cnt and cnt > 0:
        raise ValueError(f"이미 생산내역이 등록된 생산품은 삭제할 수 없습니다 ({cnt}건).")

    cur.execute("""
        DELETE FROM product
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND prd_id = ?
    """, (h_id, s_id, shop_id, prd_id))
    conn.commit()
    return {"deleted": cur.rowcount}
