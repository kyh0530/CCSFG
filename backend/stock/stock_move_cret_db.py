"""
점간이동 등록 - DB 함수
STOCK_MOVE CRUD (F+Y 즉시완료 모드 위주)
"""
import pyodbc
from datetime import datetime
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


def _to_date_str(d):
    return d.isoformat() if hasattr(d, 'isoformat') else str(d)


# ────────────────── 매장 드롭다운 (입고지) ──────────────────

def fetch_to_shop_list(conn, h_id, s_id, exclude_shop_id):
    """이동 입고지로 선택 가능한 매장 (출고매장 제외)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT shop_id, shop_nm
          FROM shop WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ?
           AND ISNULL(live_yn, 'Y') = 'Y'
           AND shop_id <> ?
        ORDER BY shop_nm
    """, (h_id, s_id, exclude_shop_id))
    return _rows_to_dicts(cur)


# ────────────────── 상품 조회 (재고관리 대상) ──────────────────

def fetch_goods_for_move(conn, h_id, s_id, shop_id):
    """점간이동용 상품 목록 (재고관리 대상 + 단가)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT g.gd_id, g.gd_nm, ISNULL(g.gd_barcode, '') AS gd_barcode,
               g.unit_id, ISNULL(g.gd_unit_std_nm, g.unit_id) AS unit_nm,
               ISNULL(g.gd_uc, 0)     AS gd_uc,
               ISNULL(g.gd_prs_uc, 0) AS gd_prs_uc,
               ISNULL(g.stk_qty, 0)   AS stk_qty,
               ISNULL(g.stk_st, 'N')  AS stk_st
          FROM goods g WITH(NOLOCK)
         WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
           AND ISNULL(g.live_yn, 'Y') = 'Y'
           AND ISNULL(g.stk_st, 'N') IN ('M', 'Y', 'P')
        ORDER BY g.gd_id
    """, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


# ────────────────── 점간이동 조회 ──────────────────

def fetch_move_list(conn, h_id, s_id, shop_id, stkm_dt):
    """해당 매장의 일자 출고 점간이동 목록"""
    cur = conn.cursor()
    cur.execute("""
        SELECT sm.stkm_no, sm.stkm_st, sm.stkm_to_shop_id,
               ts.shop_nm AS to_shop_nm,
               sm.gd_id, sm.gd_nm, sm.unit_id,
               sm.stkm_qty, sm.stkm_uc, sm.stkm_amt,
               ISNULL(sm.memo, '') AS memo,
               ISNULL(sm.live_yn, 'Y') AS live_yn,
               sm.cret_usrid, sm.cret_dt
          FROM stock_move sm WITH(NOLOCK)
          LEFT JOIN shop ts WITH(NOLOCK) ON sm.h_id = ts.h_id AND sm.s_id = ts.s_id
                                        AND sm.stkm_to_shop_id = ts.shop_id
         WHERE sm.h_id = ? AND sm.s_id = ? AND sm.shop_id = ? AND sm.stkm_dt = ?
           AND ISNULL(sm.live_yn, 'Y') = 'Y'
         ORDER BY sm.stkm_no DESC
    """, (h_id, s_id, shop_id, _to_date_str(stkm_dt)))
    return _rows_to_dicts(cur)


# ────────────────── 저장 ──────────────────

def save_move_entries(conn, h_id, s_id, shop_id, stkm_dt,
                      to_shop_id, b_id, rows, username):
    """
    점간이동 저장 (F+Y 즉시완료).
    rows: [{ gd_id, gd_nm, unit_id, stkm_qty, stkm_uc, memo? }, ...]

    동일 일자/매장 기존 stock_move 행을 모두 soft delete 후 새로 INSERT한다.
    STKM_ST='Y' 고정. apply_stock_move() 호출은 라우터에서 수행.
    """
    cur = conn.cursor()
    now = datetime.now()
    dt_str = _to_date_str(stkm_dt)

    # 기존 행 비활성화 (동일 출고매장·일자·입고매장)
    cur.execute("""
        UPDATE stock_move SET live_yn = 'N',
               mod_usrid = ?, mod_dt = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stkm_dt = ?
          AND stkm_to_shop_id = ?
    """, (username, now, h_id, s_id, shop_id, dt_str, to_shop_id))

    cur.execute("""
        SELECT ISNULL(MAX(stkm_no), 0) FROM stock_move WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stkm_dt = ?
    """, (h_id, s_id, shop_id, dt_str))
    next_no = (cur.fetchone()[0] or 0) + 1

    saved = 0
    for r in rows:
        gd_id = (r.get('gd_id') or '').strip()
        qty = float(r.get('stkm_qty') or 0)
        if not gd_id or qty <= 0:
            continue
        uc = float(r.get('stkm_uc') or 0)
        amt = round(qty * uc, 2)
        unit_id = r.get('unit_id') or 'EA'
        gd_nm = r.get('gd_nm') or ''
        memo = r.get('memo') or None

        cur.execute("""
            INSERT INTO stock_move (
                h_id, s_id, b_id, shop_id, stkm_dt, stkm_no,
                stkm_st, stkm_to_shop_id, gd_id, gd_nm,
                stkm_qty, stkm_uc, stkm_amt, unit_id,
                stkm_fm_suser_id, stkm_to_suser_id,
                stkm_fm_dt, stkm_to_dt,
                stkm_fm_yn, stkm_to_yn,
                live_yn, memo, cret_usrid, cret_dt
            ) VALUES (?, ?, ?, ?, ?, ?,
                      'Y', ?, ?, ?,
                      ?, ?, ?, ?,
                      ?, ?,
                      ?, ?,
                      'Y', 'Y',
                      'Y', ?, ?, ?)
        """, (h_id, s_id, b_id, shop_id, dt_str, next_no,
              to_shop_id, gd_id, gd_nm,
              qty, uc, amt, unit_id,
              username, username,
              now, now,
              memo, username, now))
        next_no += 1
        saved += 1

    conn.commit()
    return {"saved": saved}


# ────────────────── 삭제 ──────────────────

def delete_move(conn, h_id, s_id, shop_id, stkm_dt, stkm_no, username):
    """점간이동 1건 soft delete"""
    cur = conn.cursor()
    cur.execute("""
        UPDATE stock_move SET live_yn = 'N',
               mod_usrid = ?, mod_dt = GETDATE()
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND stkm_dt = ? AND stkm_no = ?
    """, (username, h_id, s_id, shop_id, _to_date_str(stkm_dt), stkm_no))
    conn.commit()
    return {"deleted": cur.rowcount}
