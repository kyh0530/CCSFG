"""
stock_helper_db.py - 재고관리 공통 함수

PB의 f_stock_sorder(), f_stock_adjust_entry()를 Python으로 재구현.
구매/조정 저장 시 STOCK_BOOK에 재고를 자동 반영한다.
"""

from datetime import datetime
from decimal import Decimal


def apply_stock_sorder(conn, h_id, s_id, shop_id, so_dt, username):
    """
    구매 주문서(SO_GOODS)의 수량을 STOCK_BOOK에 반영한다.
    PB의 f_stock_sorder() 로직을 Python으로 재구현.

    Args:
        conn: pyodbc.Connection
        h_id, s_id, shop_id: 본사ID, 브랜드ID, 매장ID
        so_dt: 구매 주문 날짜
        username: 실행자

    Returns:
        0: 성공, -1: DB오류, -2: CC재고관리 미사용
    """
    try:
        cur = conn.cursor()

        # 1. CC_STK_ST 확인 (재고관리 여부)
        cur.execute("""
            SELECT ISNULL(CC_STK_ST, 'N'), ISNULL(shop_cc_stock_force_yn, 'N')
            FROM SHOP WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ?
        """, (h_id, s_id, shop_id))
        row = cur.fetchone()
        if not row:
            return -1

        cc_stk_st, shop_cc_stock_force_yn = row

        # CC재고관리 아닐 때 조기 리턴
        if cc_stk_st == 'N' and shop_cc_stock_force_yn != 'Y':
            return -2

        # 2. 구매 수량 조회 (SO_GOODS)
        # STK_ST='Y'인 상품들의 구매량을 환산율(gd_prs_per)를 적용해 조회
        cur.execute("""
            SELECT GOODS.GD_ID, GOODS.UNIT_ID,
                   ISNULL(SUM(CASE WHEN SO_GOODS.LIVE_YN = 'N' THEN 0 ELSE so_goods.sog_qty END), 0) *
                   CASE WHEN ISNULL(goods.gd_prs_per, 1) = 0 THEN 1 ELSE ISNULL(goods.gd_prs_per, 1) END
            FROM so_goods WITH(NOLOCK)
            JOIN GOODS WITH(NOLOCK) ON so_goods.h_id = GOODS.h_id
                AND so_goods.s_id = GOODS.s_id AND so_goods.shop_id = GOODS.shop_id
                AND so_goods.gd_id = GOODS.gd_id
            WHERE so_goods.h_id = ? AND so_goods.s_id = ? AND so_goods.shop_id = ?
                AND so_goods.so_dt = ? AND GOODS.STK_ST = 'Y'
            GROUP BY GOODS.GD_ID, GOODS.UNIT_ID, goods.gd_prs_per
        """, (h_id, s_id, shop_id, so_dt))
        items = cur.fetchall()

        # 3. 기존 당일 STOCK_BOOK 행 flag
        cur.execute("""
            UPDATE stock_book SET stk_vrf_yn = 'Y'
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND stk_prs_qty <> 0
        """, (h_id, s_id, shop_id, so_dt))

        # 4. 상품별 처리
        for gd_id, unit_id, stk_so_qty in items:
            stk_so_qty = round(float(stk_so_qty or 0), 2)
            if stk_so_qty == 0:
                continue

            # 이전 재고일 찾기
            cur.execute("""
                SELECT MAX(stk_dt) FROM stock_book WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ? AND stk_dt < ?
            """, (h_id, s_id, shop_id, gd_id, so_dt))
            bf_dt_row = cur.fetchone()
            gd_bf_stk_dt = bf_dt_row[0] if bf_dt_row and bf_dt_row[0] else None

            # 기존 당일 STOCK_BOOK 조회
            cur.execute("""
                SELECT ISNULL(stk_prs_qty, 0) FROM stock_book WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
            """, (h_id, s_id, shop_id, so_dt, gd_id))
            existing = cur.fetchone()

            now = datetime.now()

            if existing:
                # UPDATE: 당일 행 있음
                pre_stk_so_qty = round(float(existing[0] or 0), 2)
                stk_stk_so_qty = stk_so_qty - pre_stk_so_qty

                cur.execute("""
                    UPDATE stock_book
                    SET stk_prs_qty = ?,
                        stk_qty = ISNULL(stk_qty, 0) + ?,
                        stk_vrf_yn = 'N',
                        stk_bf_dt = ?,
                        mod_dt = ?,
                        mod_usrid = ?
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                """, (stk_so_qty, stk_stk_so_qty, gd_bf_stk_dt, now, username,
                      h_id, s_id, shop_id, so_dt, gd_id))
            else:
                # INSERT: 당일 행 없음
                stk_stk_so_qty = stk_so_qty
                stk_bf_qty = 0.0

                if gd_bf_stk_dt:
                    cur.execute("""
                        SELECT ISNULL(stk_qty, 0) FROM stock_book WITH(NOLOCK)
                        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                    """, (h_id, s_id, shop_id, gd_bf_stk_dt, gd_id))
                    bf_row = cur.fetchone()
                    stk_bf_qty = round(float(bf_row[0] or 0), 2) if bf_row else 0.0

                cur.execute("""
                    INSERT INTO stock_book (
                        h_id, s_id, shop_id, stk_dt, gd_id, unit_id,
                        stk_bsn_qty, stk_stkae_qty, stk_pdt_qty, stk_calc_qty,
                        stk_bsn_bs_qty, stk_bsn_bs_sub_qty, stk_etc_qty, stk_rst_qty,
                        stk_mtr_qty, stk_bf_qty, stk_bf_dt, stk_qty, stk_apl_dt,
                        stk_live_vrf_qty, memo, cret_usrid, cret_dt, stk_vrf_yn,
                        stk_move_in_qty, stk_prs_qty, live_yn
                    )
                    VALUES (?, ?, ?, ?, ?, ?,
                            0, 0, 0, 0,
                            0, 0, 0, 0,
                            0, ?, ?, ISNULL(?, 0) + ISNULL(?, 0), ?,
                            0, 'stk_so_cret', ?, ?, 'N',
                            0, ?, 'Y')
                """, (h_id, s_id, shop_id, so_dt, gd_id, unit_id,
                      stk_bf_qty, gd_bf_stk_dt, stk_bf_qty, stk_stk_so_qty, now,
                      username, now, stk_so_qty))

            # 5. GOODS 업데이트
            # stk_qty는 당일 변경된 수량만큼 조정
            if existing:
                pre_stk_so_qty = round(float(existing[0] or 0), 2)
                qty_delta = stk_so_qty - pre_stk_so_qty
            else:
                qty_delta = stk_so_qty

            cur.execute("""
                UPDATE GOODS
                SET stk_qty = ISNULL(stk_qty, 0) + ?,
                    stk_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
            """, (qty_delta, now, h_id, s_id, shop_id, gd_id))

            # 6. CASCADE UPDATE: 해당 날짜 이후의 STOCK_BOOK 행들도 조정
            cur.execute("""
                UPDATE stock_book
                SET stk_qty = ISNULL(stk_qty, 0) + ?,
                    stk_bf_qty = ISNULL(stk_bf_qty, 0) + ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt > ? AND gd_id = ?
            """, (qty_delta, qty_delta, h_id, s_id, shop_id, so_dt, gd_id))

        conn.commit()
        return 0

    except Exception as e:
        conn.rollback()
        print(f"[apply_stock_sorder] {e}")
        return -1


def apply_stock_adjust_entry(conn, h_id, s_id, shop_id, stk_dt, username):
    """
    재고 조정(STOCK_ADJUST_ENTRY)의 수량을 STOCK_BOOK에 반영한다.
    PB의 f_stock_adjust_entry() 로직을 Python으로 재구현.

    Args:
        conn: pyodbc.Connection
        h_id, s_id, shop_id: 본사ID, 브랜드ID, 매장ID
        stk_dt: 재고 조정 날짜
        username: 실행자

    Returns:
        0: 성공, -1: DB오류, -2: CC재고관리 미사용
    """
    try:
        cur = conn.cursor()

        # 1. CC_STK_ST 확인
        cur.execute("""
            SELECT ISNULL(CC_STK_ST, 'N'), ISNULL(shop_cc_stock_force_yn, 'N')
            FROM SHOP WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ?
        """, (h_id, s_id, shop_id))
        row = cur.fetchone()
        if not row:
            return -1

        cc_stk_st, shop_cc_stock_force_yn = row

        if cc_stk_st == 'N' and shop_cc_stock_force_yn != 'Y':
            return -2

        # 2. STOCK_ADJUST_ENTRY 조회
        # STK_ST='P'(대표관리)인 경우 GD_STK_GD_ID로 집계
        cur.execute("""
            SELECT goods.gd_id, goods.unit_id,
                   ISNULL(SUM(CASE WHEN stock_adjust_entry.live_yn = 'N' THEN 0
                                    ELSE stock_adjust_entry.stkae_qty END), 0) *
                   ISNULL((SELECT ISNULL(UNIT_BS_PER, 1)
                           FROM unit WITH(NOLOCK)
                           WHERE unit.h_id = ? AND unit.s_id = ? AND unit.shop_id = 'ALL'
                             AND unit.unit_id = ISNULL(goods.gd_bsn_unit_id, goods.unit_id)), 1)
            FROM stock_adjust_entry WITH(NOLOCK)
            JOIN goods AS gd WITH(NOLOCK) ON stock_adjust_entry.h_id = gd.h_id
                AND stock_adjust_entry.s_id = gd.s_id AND stock_adjust_entry.shop_id = gd.shop_id
                AND stock_adjust_entry.gd_id = gd.gd_id
            WHERE stock_adjust_entry.h_id = ? AND stock_adjust_entry.s_id = ?
                AND stock_adjust_entry.shop_id = ? AND stock_adjust_entry.stkae_dt = ?
                AND ISNULL(gd.gd_start_stk_dt, ?) <= ?
            GROUP BY goods.gd_id, goods.unit_id, gd.gd_bsn_unit_id
        """, (h_id, s_id, h_id, s_id, shop_id, stk_dt, stk_dt, stk_dt))
        items = cur.fetchall()

        # 3. 기존 당일 STOCK_BOOK 행 flag
        cur.execute("""
            UPDATE stock_book SET stk_vrf_yn = 'Y'
            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND stk_stkae_qty <> 0
        """, (h_id, s_id, shop_id, stk_dt))

        # 4. 상품별 처리
        for gd_id, unit_id, stkae_qty in items:
            stkae_qty = round(float(stkae_qty or 0), 2)
            if stkae_qty == 0:
                continue

            # 이전 재고일 찾기
            cur.execute("""
                SELECT MAX(stk_dt) FROM stock_book WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ? AND stk_dt < ?
            """, (h_id, s_id, shop_id, gd_id, stk_dt))
            bf_dt_row = cur.fetchone()
            gd_bf_stk_dt = bf_dt_row[0] if bf_dt_row and bf_dt_row[0] else None

            # 기존 당일 STOCK_BOOK 조회
            cur.execute("""
                SELECT ISNULL(stk_stkae_qty, 0) FROM stock_book WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
            """, (h_id, s_id, shop_id, stk_dt, gd_id))
            existing = cur.fetchone()

            now = datetime.now()

            if existing:
                # UPDATE: 당일 행 있음
                pre_stk_stkae_qty = round(float(existing[0] or 0), 2)
                stk_stkae_qty = stkae_qty - pre_stk_stkae_qty

                cur.execute("""
                    UPDATE stock_book
                    SET stk_stkae_qty = ?,
                        stk_qty = ISNULL(stk_qty, 0) + ?,
                        stk_vrf_yn = 'N',
                        stk_bf_dt = ?,
                        mod_dt = ?,
                        mod_usrid = ?
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                """, (stkae_qty, stk_stkae_qty, gd_bf_stk_dt, now, username,
                      h_id, s_id, shop_id, stk_dt, gd_id))
            else:
                # INSERT: 당일 행 없음
                stk_stkae_qty = stkae_qty
                stk_bf_qty = 0.0

                if gd_bf_stk_dt:
                    cur.execute("""
                        SELECT ISNULL(stk_qty, 0) FROM stock_book WITH(NOLOCK)
                        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                    """, (h_id, s_id, shop_id, gd_bf_stk_dt, gd_id))
                    bf_row = cur.fetchone()
                    stk_bf_qty = round(float(bf_row[0] or 0), 2) if bf_row else 0.0

                cur.execute("""
                    INSERT INTO stock_book (
                        h_id, s_id, shop_id, stk_dt, gd_id, unit_id,
                        stk_bsn_qty, stk_stkae_qty, stk_pdt_qty, stk_calc_qty,
                        stk_bsn_bs_qty, stk_bsn_bs_sub_qty, stk_etc_qty, stk_rst_qty,
                        stk_mtr_qty, stk_bf_qty, stk_bf_dt, stk_qty, stk_apl_dt,
                        stk_live_vrf_qty, memo, cret_usrid, cret_dt, stk_vrf_yn, live_yn
                    )
                    VALUES (?, ?, ?, ?, ?, ?,
                            0, ?, 0, 0,
                            0, 0, 0, 0,
                            0, ?, ?, ISNULL(?, 0) + ISNULL(?, 0), ?,
                            0, 'stkae_cret', ?, ?, 'N', 'Y')
                """, (h_id, s_id, shop_id, stk_dt, gd_id, unit_id,
                      stkae_qty, stk_bf_qty, gd_bf_stk_dt, stk_bf_qty, stk_stkae_qty, now,
                      username, now))

            # 5. GOODS 업데이트
            if existing:
                pre_stk_stkae_qty = round(float(existing[0] or 0), 2)
                qty_delta = stkae_qty - pre_stk_stkae_qty
            else:
                qty_delta = stkae_qty

            cur.execute("""
                UPDATE GOODS
                SET stk_qty = ISNULL(stk_qty, 0) + ?,
                    stk_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
            """, (qty_delta, now, h_id, s_id, shop_id, gd_id))

            # 6. CASCADE UPDATE
            cur.execute("""
                UPDATE stock_book
                SET stk_qty = ISNULL(stk_qty, 0) + ?,
                    stk_bf_qty = ISNULL(stk_bf_qty, 0) + ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt > ? AND gd_id = ?
            """, (qty_delta, qty_delta, h_id, s_id, shop_id, stk_dt, gd_id))

        conn.commit()
        return 0

    except Exception as e:
        conn.rollback()
        print(f"[apply_stock_adjust_entry] {e}")
        return -1
