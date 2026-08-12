"""
stock_adjust_entry_cret_db.py - 재고조정/폐기 등록
- STOCK_ADJUST_ENTRY CRUD
- 재고 반영: stock_book + goods.stk_qty (f_stock_adjust_entry 로직)
"""

from decimal import Decimal
from datetime import datetime


def _row_to_dict(cur, rows_or_one, single=False):
    columns = [desc[0] for desc in cur.description]
    def convert(row):
        d = {}
        for i, val in enumerate(row):
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            d[columns[i]] = val
        return d
    if single:
        return convert(rows_or_one) if rows_or_one else None
    return [convert(r) for r in rows_or_one]


def fetch_adjust_list(conn, h_id, s_id, shop_id, stkae_dt):
    """조정일 기준 stock_adjust_entry 목록"""
    cur = conn.cursor()
    dt_str = stkae_dt.isoformat() if hasattr(stkae_dt, 'isoformat') else str(stkae_dt)
    cur.execute("""
        SELECT sae.stkae_no, sae.stkae_mr_no, sae.gd_id, g.gd_nm,
               ISNULL(g.gd_barcode, '') as gd_barcode,
               g.unit_id, ISNULL(g.gd_unit_std_nm, g.unit_id) as unit_nm,
               ISNULL(g.gd_uc, 0) as gd_uc,
               ISNULL(g.stk_qty, 0) as stk_qty,
               sae.stka_id, ISNULL(sa.stka_nm, '') as stka_nm,
               sae.stkae_qty, sae.stkae_uc, sae.stkae_amt,
               ISNULL(sae.memo, '') as memo,
               ISNULL(sae.cret_usrid, '') as cret_usrid, sae.cret_dt,
               ISNULL(sae.mod_usrid, '') as mod_usrid, sae.mod_dt
        FROM stock_adjust_entry sae WITH(NOLOCK)
        JOIN goods g WITH(NOLOCK) ON sae.h_id = g.h_id AND sae.s_id = g.s_id
            AND sae.shop_id = g.shop_id AND sae.gd_id = g.gd_id
        LEFT JOIN stock_adjust sa WITH(NOLOCK) ON sae.h_id = sa.h_id
            AND sae.s_id = sa.s_id AND sae.stka_id = sa.stka_id
            AND sa.shop_id = 'ALL'
        WHERE sae.h_id = ? AND sae.s_id = ? AND sae.shop_id = ?
            AND sae.stkae_dt = ? AND sae.live_yn = 'Y'
        ORDER BY sae.stkae_no DESC
    """, (h_id, s_id, shop_id, dt_str))
    return _row_to_dict(cur, cur.fetchall())


def fetch_stka_list(conn, h_id, s_id, shop_id='ALL'):
    """조정원인 목록 (드롭다운용) - ALL 공통 + 해당 매장 데이터 함께 조회"""
    cur = conn.cursor()
    cur.execute("""
        SELECT stka_id, stka_nm FROM stock_adjust WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
          AND shop_id IN ('ALL', ?)
          AND live_yn = 'Y'
        ORDER BY stka_id
    """, (h_id, s_id, shop_id))
    return _row_to_dict(cur, cur.fetchall())


def fetch_goods_for_adjust_by_barcode(conn, h_id, s_id, shop_id, gd_barcode):
    """바코드로 조정용 상품 1건 조회 (없으면 None)."""
    if not (gd_barcode or '').strip():
        return None
    cur = conn.cursor()
    cur.execute("""
        SELECT TOP 1
               gd_id, gd_nm, ISNULL(gd_barcode, '') as gd_barcode,
               unit_id, ISNULL(gd_unit_std_nm, unit_id) as unit_nm,
               ISNULL(gd_prs_uc, 0) as gd_prs_uc,
               ISNULL(gd_uc, 0) as gd_uc,
               ISNULL(stk_qty, 0) as stk_qty,
               ISNULL(stk_st, 'N') as stk_st
        FROM goods WITH(NOLOCK)
        WHERE h_id = ?
          AND s_id = ?
          AND shop_id = ?
          AND gd_barcode IS NOT NULL
          AND gd_barcode <> ''
          AND gd_barcode = ?
          AND live_yn = 'Y'
          AND ISNULL(stk_st, 'N') <> 'N'
    """, (h_id, s_id, shop_id, gd_barcode.strip()))
    return _row_to_dict(cur, cur.fetchone(), single=True)


def fetch_goods_for_adjust(conn, h_id, s_id, shop_id):
    """조정용 상품 목록 (재고관리 대상)"""
    cur = conn.cursor()
    cur.execute("""
        SELECT gd_id, gd_nm, ISNULL(gd_barcode, '') as gd_barcode,
               unit_id, ISNULL(gd_unit_std_nm, unit_id) as unit_nm,
               ISNULL(gd_prs_uc, 0) as gd_prs_uc,
               ISNULL(stk_qty, 0) as stk_qty,
               ISNULL(stk_st, 'N') as stk_st
        FROM goods WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ?
          AND live_yn = 'Y'
          AND ISNULL(stk_st, 'N') <> 'N'
        ORDER BY gd_id
    """, (h_id, s_id, shop_id))
    return _row_to_dict(cur, cur.fetchall())


def save_adjust_entries(conn, h_id, s_id, shop_id, stkae_dt, detail_list, username):
    """재고조정 저장 (기존 UPDATE + 신규 INSERT + 삭제 soft delete)"""
    cur = conn.cursor()
    now = datetime.now()
    dt_str = stkae_dt.isoformat() if hasattr(stkae_dt, 'isoformat') else str(stkae_dt)

    # 기존 행 맵 (gd_id → stkae_no)
    cur.execute("""
        SELECT stkae_no, gd_id FROM stock_adjust_entry WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stkae_dt = ? AND live_yn = 'Y'
    """, (h_id, s_id, shop_id, dt_str))
    existing_map = {row[1]: row[0] for row in cur.fetchall()}

    # next stkae_no
    cur.execute("""
        SELECT ISNULL(MAX(stkae_no), 0) FROM stock_adjust_entry WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stkae_dt = ?
    """, (h_id, s_id, shop_id, dt_str))
    next_no = cur.fetchone()[0] + 1

    for item in detail_list:
        gd_id = str(item.get('gd_id', '')).strip()
        if not gd_id:
            continue
        stkae_qty = float(item.get('stkae_qty', 0) or 0)
        stkae_uc = float(item.get('stkae_uc', 0) or 0)
        stkae_amt = stkae_qty * stkae_uc
        stka_id = str(item.get('stka_id', '')).strip()
        memo = str(item.get('memo', '') or '')

        if gd_id in existing_map:
            # UPDATE
            cur.execute("""
                UPDATE stock_adjust_entry SET
                    stkae_qty = ?, stkae_uc = ?, stkae_amt = ?,
                    stka_id = ?, memo = ?, live_yn = 'Y',
                    mod_usrid = ?, mod_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stkae_dt = ?
                    AND stkae_no = ?
            """, (stkae_qty, stkae_uc, stkae_amt,
                  stka_id or None, memo, username, now,
                  h_id, s_id, shop_id, dt_str, existing_map[gd_id]))
        else:
            # INSERT
            cur.execute("""
                INSERT INTO stock_adjust_entry (
                    h_id, s_id, shop_id, stkae_dt, stkae_mr_no, stkae_no,
                    gd_id, stka_id, stkae_qty, stkae_uc, unit_id, stkae_amt,
                    memo, live_yn, cret_usrid, cret_dt
                ) VALUES (?, ?, ?, ?, 1, ?,
                          ?, ?, ?, ?, ?, ?,
                          ?, 'Y', ?, ?)
            """, (h_id, s_id, shop_id, dt_str, next_no,
                  gd_id, stka_id or None, stkae_qty, stkae_uc,
                  item.get('unit_id', 'EA'), stkae_amt,
                  memo, username, now))
            next_no += 1

    conn.commit()
    return {"code": 0, "message": "저장 완료"}


def apply_stock_adjust_entry(conn, h_id, s_id, shop_id, stkae_dt, username):
    """
    재고 반영 (f_stock_adjust_entry 로직)
    stock_adjust_entry 기준으로 stock_book.stk_stkae_qty + goods.stk_qty 갱신
    """
    cur = conn.cursor()
    now = datetime.now()
    dt_str = stkae_dt.isoformat() if hasattr(stkae_dt, 'isoformat') else str(stkae_dt)

    # 1단계: 기존 마킹
    cur.execute("""
        UPDATE stock_book SET stk_vrf_yn = 'Y'
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND stk_stkae_qty <> 0
    """, (h_id, s_id, shop_id, dt_str))

    # 2단계: 당일 조정 상품별 합산 (재고관리 대상)
    cur.execute("""
        SELECT sae.gd_id, g.unit_id,
               ISNULL(SUM(CASE WHEN sae.live_yn = 'N' THEN 0 ELSE sae.stkae_qty END), 0) as qty
        FROM stock_adjust_entry sae WITH(NOLOCK)
        JOIN goods g WITH(NOLOCK) ON sae.h_id = g.h_id AND sae.s_id = g.s_id
            AND sae.shop_id = g.shop_id AND sae.gd_id = g.gd_id
        WHERE sae.h_id = ? AND sae.s_id = ? AND sae.shop_id = ? AND sae.stkae_dt = ?
          AND ISNULL(g.stk_st, 'N') IN ('Y', 'M')   -- 자동(Y)+수동(M) 재고관리 반영 (모바일 빵집화면과 동일)
        GROUP BY sae.gd_id, g.unit_id
    """, (h_id, s_id, shop_id, dt_str))

    items = []
    cols = [desc[0] for desc in cur.description]
    for row in cur.fetchall():
        items.append({cols[i]: row[i] for i in range(len(cols))})

    for item in items:
        gd_id = item['gd_id']
        unit_id = item['unit_id']
        stk_adj_qty = round(float(item['qty'] or 0), 2)

        # 전일 stock_book 날짜
        cur.execute("""
            SELECT MAX(stk_dt) FROM stock_book WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ? AND stk_dt < ?
        """, (h_id, s_id, shop_id, gd_id, dt_str))
        bf_row = cur.fetchone()
        gd_bf_stk_dt = bf_row[0] if bf_row and bf_row[0] else None

        # 당일 stock_book 존재 확인
        cur.execute("""
            SELECT ISNULL(stk_stkae_qty, 0) FROM stock_book WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
        """, (h_id, s_id, shop_id, dt_str, gd_id))
        existing = cur.fetchone()

        if existing:
            pre_qty = round(float(existing[0] or 0), 2)
            stk_diff = stk_adj_qty - pre_qty
            cur.execute("""
                UPDATE stock_book SET
                    stk_stkae_qty = ?, stk_qty = ISNULL(stk_qty, 0) + ?,
                    stk_apl_dt = ?, stk_vrf_yn = 'N', stk_bf_dt = ?,
                    mod_dt = GETDATE(), mod_usrid = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
            """, (stk_adj_qty, stk_diff, now, gd_bf_stk_dt,
                  username, h_id, s_id, shop_id, dt_str, gd_id))
        else:
            stk_diff = stk_adj_qty
            stk_bf_qty = 0
            if gd_bf_stk_dt:
                cur.execute("""
                    SELECT ISNULL(stk_qty, 0) FROM stock_book WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                """, (h_id, s_id, shop_id, gd_bf_stk_dt, gd_id))
                bf_qty_row = cur.fetchone()
                stk_bf_qty = round(float(bf_qty_row[0] or 0), 2) if bf_qty_row else 0

            bf_dt_str = gd_bf_stk_dt.isoformat() if hasattr(gd_bf_stk_dt, 'isoformat') else '2015-01-01' if not gd_bf_stk_dt else str(gd_bf_stk_dt)

            cur.execute("""
                INSERT INTO stock_book (
                    h_id, s_id, shop_id, stk_dt, gd_id, unit_id,
                    stk_bsn_qty, stk_prs_qty, stk_pdt_qty, stk_move_out_qty,
                    stk_calc_qty, stk_bsn_bs_qty, stk_bsn_bs_sub_qty,
                    stk_etc_qty, stk_rst_qty, stk_mtr_qty,
                    stk_bf_qty, stk_bf_dt, stk_qty, stk_apl_dt,
                    stk_live_vrf_qty, memo, cret_usrid, cret_dt,
                    stk_vrf_yn, stk_move_in_qty, stk_stkae_qty, live_yn
                ) VALUES (
                    ?, ?, ?, ?, ?, ?,
                    0, 0, 0, 0, 0, 0, 0,
                    0, 0, 0,
                    ?, ?, ?, ?,
                    0, 'stk_adj_cret', ?, GETDATE(),
                    'N', 0, ?, 'Y'
                )
            """, (h_id, s_id, shop_id, dt_str, gd_id, unit_id,
                  stk_bf_qty, bf_dt_str,
                  round(stk_bf_qty + stk_diff, 2), now,
                  username, stk_adj_qty))

        # goods.stk_qty 갱신
        cur.execute("""
            UPDATE goods SET stk_qty = ISNULL(stk_qty, 0) + ?, stk_dt = ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
        """, (stk_diff, now, h_id, s_id, shop_id, gd_id))

        # 미래 stock_book 보정
        cur.execute("""
            UPDATE stock_book SET
                stk_qty = ISNULL(stk_qty, 0) + ?,
                stk_bf_qty = ISNULL(stk_bf_qty, 0) + ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt > ? AND gd_id = ?
        """, (stk_diff, stk_diff, h_id, s_id, shop_id, dt_str, gd_id))

    # 3단계: 삭제된 항목 처리
    cur.execute("""
        SELECT gd_id, unit_id, stk_stkae_qty FROM stock_book WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ?
          AND stk_stkae_qty <> 0 AND stk_vrf_yn = 'Y'
    """, (h_id, s_id, shop_id, dt_str))

    del_items = []
    for row in cur.fetchall():
        del_items.append({'gd_id': row[0], 'unit_id': row[1], 'old_qty': round(float(row[2] or 0), 2)})

    for item in del_items:
        gd_id = item['gd_id']
        old_qty = item['old_qty']

        cur.execute("""
            UPDATE stock_book SET
                stk_stkae_qty = 0, stk_qty = ISNULL(stk_qty, 0) - ?,
                stk_apl_dt = ?, stk_vrf_yn = 'N', mod_usrid = ?, mod_dt = GETDATE()
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
        """, (old_qty, now, username, h_id, s_id, shop_id, dt_str, gd_id))

        cur.execute("""
            UPDATE goods SET stk_qty = ISNULL(stk_qty, 0) - ?, stk_dt = ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
        """, (old_qty, now, h_id, s_id, shop_id, gd_id))

        cur.execute("""
            UPDATE stock_book SET
                stk_qty = ISNULL(stk_qty, 0) - ?,
                stk_bf_qty = ISNULL(stk_bf_qty, 0) - ?
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt > ? AND gd_id = ?
        """, (old_qty, old_qty, h_id, s_id, shop_id, dt_str, gd_id))

    conn.commit()
    return 0


def delete_adjust_entry(conn, h_id, s_id, shop_id, stkae_dt, stkae_no, username):
    """개별 항목 soft delete"""
    cur = conn.cursor()
    now = datetime.now()
    dt_str = stkae_dt.isoformat() if hasattr(stkae_dt, 'isoformat') else str(stkae_dt)
    cur.execute("""
        UPDATE stock_adjust_entry SET live_yn = 'N', mod_usrid = ?, mod_dt = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stkae_dt = ? AND stkae_no = ?
    """, (username, now, h_id, s_id, shop_id, dt_str, stkae_no))
    conn.commit()
    return {"code": 0, "message": "삭제 완료"}
