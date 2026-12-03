"""
stock_helper_db.py - 재고관리 공통 함수

PB의 f_stock_sorder(), f_stock_adjust_entry()를 Python으로 재구현.
구매/조정 저장 시 STOCK_BOOK에 재고를 자동 반영한다.
"""

from datetime import datetime
from decimal import Decimal


def update_stock_book_day(cur, h_id, s_id, shop_id, stk_dt, set_sql, where_extra="", where_params=()):
    """
    [CCSFG 2026-12-03 잠금] 하루치 STOCK_BOOK 행을 고친다 - 그 날 대상 상품(gd_id)을 NOLOCK 으로 먼저 찾고 기본 키 전체로 한 줄씩.
    STOCK_BOOK 기본 키 = (H_ID, S_ID, SHOP_ID, GD_ID, STK_DT) 뿐(다른 색인 없음, sys.indexes 2026-12-03) ->
    'WHERE 매장 AND stk_dt = ?' 로 바로 고치면 그 매장의 전 상품/전 기간 행을 U 잠금으로 훑어 잠금 확대(표 잠금) 위험.
    set_sql: "stk_vrf_yn = 'Y'" 처럼 ? 없는 SET 식 / where_extra: " AND stk_prs_qty <> 0" 같은 추가 조건(고칠 때도 다시 확인)
    사용: stock_helper_db(구매/조정/생산/이동), prs_sorder_cret_db, stock_adjust_entry_cret_db, stock_book_day_vrf_cret_db
    """
    cur.execute("SELECT gd_id FROM stock_book WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ?" + where_extra,
                (h_id, s_id, shop_id, stk_dt, *where_params))
    gds = [r[0] for r in cur.fetchall()]
    if gds:
        cur.executemany("UPDATE stock_book SET " + set_sql + " WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ? AND stk_dt = ?" + where_extra,
                        [(h_id, s_id, shop_id, g, stk_dt, *where_params) for g in gds])
    return len(gds)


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
        update_stock_book_day(cur, h_id, s_id, shop_id, so_dt, "stk_vrf_yn = 'Y'", " AND stk_prs_qty <> 0")   # 2026-12-03 잠금: 기본 키로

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

        # 2. STOCK_ADJUST_ENTRY 조회  [2026-12-03] 별칭 gd 인데 goods. 로 불러 컴파일 실패하던 것 바로잡음(조정 수량이 재고에 안 들어갔음)
        # STK_ST='P'(대표관리)인 경우 GD_STK_GD_ID로 집계
        cur.execute("""
            SELECT gd.gd_id, gd.unit_id,
                   ISNULL(SUM(CASE WHEN stock_adjust_entry.live_yn = 'N' THEN 0
                                    ELSE stock_adjust_entry.stkae_qty END), 0) *
                   ISNULL((SELECT ISNULL(UNIT_BS_PER, 1)
                           FROM unit WITH(NOLOCK)
                           WHERE unit.h_id = ? AND unit.s_id = ? AND unit.shop_id = 'ALL'
                             AND unit.unit_id = ISNULL(gd.gd_bsn_unit_id, gd.unit_id)), 1)
            FROM stock_adjust_entry WITH(NOLOCK)
            JOIN goods AS gd WITH(NOLOCK) ON stock_adjust_entry.h_id = gd.h_id
                AND stock_adjust_entry.s_id = gd.s_id AND stock_adjust_entry.shop_id = gd.shop_id
                AND stock_adjust_entry.gd_id = gd.gd_id
            WHERE stock_adjust_entry.h_id = ? AND stock_adjust_entry.s_id = ?
                AND stock_adjust_entry.shop_id = ? AND stock_adjust_entry.stkae_dt = ?
                AND ISNULL(gd.gd_start_stk_dt, ?) <= ?
            GROUP BY gd.gd_id, gd.unit_id, gd.gd_bsn_unit_id
        """, (h_id, s_id, h_id, s_id, shop_id, stk_dt, stk_dt, stk_dt))
        items = cur.fetchall()

        # 3. 기존 당일 STOCK_BOOK 행 flag
        update_stock_book_day(cur, h_id, s_id, shop_id, stk_dt, "stk_vrf_yn = 'Y'", " AND stk_stkae_qty <> 0")   # 2026-12-03 잠금: 기본 키로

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


def apply_stock_pdt_entry(conn, h_id, s_id, shop_id, prd_dt, username):
    """
    생산내역(PRODUCT_ENTRY)의 수량을 STOCK_BOOK에 반영한다.
    PB의 f_stock_pdt_entry() 로직과 동등.

    PRODUCT_ENTRY.PRD_ID 가 가리키는 대상은 두 종류:
      ① PRODUCT 마스터의 반제품 (goods 외부)  - STOCK_BOOK 미반영
      ② goods.GD_PDT_YN='Y' 인 판매상품(GD_ID) - STOCK_BOOK.stk_pdt_qty 반영

    Returns:
        0: 성공, -1: DB오류, -2: CC재고관리 미사용
    """
    try:
        cur = conn.cursor()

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

        # goods.GD_PDT_YN='Y' 인 prd_id 만 STOCK_BOOK에 반영
        # (PRODUCT 마스터 반제품은 재고 컬럼이 없는 별개 자원 — 통계용)
        cur.execute("""
            SELECT g.gd_id, g.unit_id,
                   ISNULL(SUM(CASE WHEN pe.live_yn = 'N' THEN 0 ELSE pe.prd_qty END), 0)
            FROM product_entry pe WITH(NOLOCK)
            JOIN goods g WITH(NOLOCK) ON pe.h_id = g.h_id AND pe.s_id = g.s_id
                AND pe.shop_id = g.shop_id AND pe.prd_id = g.gd_id
            WHERE pe.h_id = ? AND pe.s_id = ? AND pe.shop_id = ? AND pe.prd_dt = ?
              AND ISNULL(g.gd_pdt_yn, 'N') = 'Y'
              AND ISNULL(g.stk_st, 'N') <> 'N'
            GROUP BY g.gd_id, g.unit_id
        """, (h_id, s_id, shop_id, prd_dt))
        items = cur.fetchall()

        update_stock_book_day(cur, h_id, s_id, shop_id, prd_dt, "stk_vrf_yn = 'Y'", " AND stk_pdt_qty <> 0")   # 2026-12-03 잠금: 기본 키로

        for gd_id, unit_id, pdt_qty in items:
            pdt_qty = round(float(pdt_qty or 0), 2)
            if pdt_qty == 0:
                continue

            cur.execute("""
                SELECT MAX(stk_dt) FROM stock_book WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ? AND stk_dt < ?
            """, (h_id, s_id, shop_id, gd_id, prd_dt))
            bf_dt_row = cur.fetchone()
            gd_bf_stk_dt = bf_dt_row[0] if bf_dt_row and bf_dt_row[0] else None

            cur.execute("""
                SELECT ISNULL(stk_pdt_qty, 0) FROM stock_book WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
            """, (h_id, s_id, shop_id, prd_dt, gd_id))
            existing = cur.fetchone()

            now = datetime.now()

            if existing:
                pre_pdt_qty = round(float(existing[0] or 0), 2)
                qty_delta = pdt_qty - pre_pdt_qty
                cur.execute("""
                    UPDATE stock_book
                    SET stk_pdt_qty = ?,
                        stk_qty = ISNULL(stk_qty, 0) + ?,
                        stk_vrf_yn = 'N',
                        stk_bf_dt = ?,
                        mod_dt = ?,
                        mod_usrid = ?
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                """, (pdt_qty, qty_delta, gd_bf_stk_dt, now, username,
                      h_id, s_id, shop_id, prd_dt, gd_id))
            else:
                stk_bf_qty = 0.0
                if gd_bf_stk_dt:
                    cur.execute("""
                        SELECT ISNULL(stk_qty, 0) FROM stock_book WITH(NOLOCK)
                        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                    """, (h_id, s_id, shop_id, gd_bf_stk_dt, gd_id))
                    bf_row = cur.fetchone()
                    stk_bf_qty = round(float(bf_row[0] or 0), 2) if bf_row else 0.0

                qty_delta = pdt_qty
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
                            0, 0, ?, 0,
                            0, 0, 0, 0,
                            0, ?, ?, ISNULL(?, 0) + ?, ?,
                            0, 'pdt_cret', ?, ?, 'N',
                            0, 0, 'Y')
                """, (h_id, s_id, shop_id, prd_dt, gd_id, unit_id,
                      pdt_qty, stk_bf_qty, gd_bf_stk_dt, stk_bf_qty, pdt_qty, now,
                      username, now))

            cur.execute("""
                UPDATE GOODS
                SET stk_qty = ISNULL(stk_qty, 0) + ?,
                    stk_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
            """, (qty_delta, now, h_id, s_id, shop_id, gd_id))

            cur.execute("""
                UPDATE stock_book
                SET stk_qty = ISNULL(stk_qty, 0) + ?,
                    stk_bf_qty = ISNULL(stk_bf_qty, 0) + ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt > ? AND gd_id = ?
            """, (qty_delta, qty_delta, h_id, s_id, shop_id, prd_dt, gd_id))

        conn.commit()
        return 0

    except Exception as e:
        conn.rollback()
        print(f"[apply_stock_pdt_entry] {e}")
        return -1


def apply_stock_move(conn, h_id, s_id, fm_shop_id, to_shop_id, stkm_dt, username):
    """
    점간이동(STOCK_MOVE)을 양쪽 매장 STOCK_BOOK에 반영한다.
      - 출고매장(fm_shop_id): stk_move_out_qty(+) / stk_qty(-)
      - 입고매장(to_shop_id): stk_move_in_qty(+)  / stk_qty(+)
    STKM_ST = 'Y' (즉시완료) 행만 집계.

    Returns:
        0: 성공, -1: DB오류
    """
    try:
        def _update_one_side(shop_id, qty_col, sign):
            cur = conn.cursor()
            cur.execute(f"""
                SELECT gd_id, unit_id,
                       ISNULL(SUM(CASE WHEN live_yn = 'N' THEN 0 ELSE stkm_qty END), 0)
                FROM stock_move WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND stkm_dt = ?
                  AND ISNULL(stkm_st, 'N') = 'Y'
                  AND ( (shop_id = ? AND ? = 'F')
                     OR (stkm_to_shop_id = ? AND ? = 'T') )
                GROUP BY gd_id, unit_id
            """, (h_id, s_id, stkm_dt, shop_id, qty_col, shop_id, qty_col))
            items = cur.fetchall()

            update_stock_book_day(cur, h_id, s_id, shop_id, stkm_dt, "stk_vrf_yn = 'Y'",   # 2026-12-03 잠금: 기본 키로
                                  " AND ( (? = 'F' AND ISNULL(stk_move_out_qty, 0) <> 0) OR (? = 'T' AND ISNULL(stk_move_in_qty,  0) <> 0) )",
                                  (qty_col, qty_col))

            for gd_id, unit_id, mv_qty in items:
                mv_qty = round(float(mv_qty or 0), 2)
                if mv_qty == 0:
                    continue
                signed = mv_qty * sign  # 출고는 -, 입고는 +

                cur.execute("""
                    SELECT MAX(stk_dt) FROM stock_book WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ? AND stk_dt < ?
                """, (h_id, s_id, shop_id, gd_id, stkm_dt))
                bf_dt_row = cur.fetchone()
                gd_bf_stk_dt = bf_dt_row[0] if bf_dt_row and bf_dt_row[0] else None

                if qty_col == 'F':
                    sel_col = 'stk_move_out_qty'
                else:
                    sel_col = 'stk_move_in_qty'

                cur.execute(f"""
                    SELECT ISNULL({sel_col}, 0) FROM stock_book WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                """, (h_id, s_id, shop_id, stkm_dt, gd_id))
                existing = cur.fetchone()

                now = datetime.now()

                if existing:
                    pre_qty = round(float(existing[0] or 0), 2)
                    qty_delta = (mv_qty - pre_qty) * sign  # stk_qty 보정 delta
                    cur.execute(f"""
                        UPDATE stock_book
                        SET {sel_col} = ?,
                            stk_qty = ISNULL(stk_qty, 0) + ?,
                            stk_vrf_yn = 'N',
                            stk_bf_dt = ?,
                            mod_dt = ?,
                            mod_usrid = ?
                        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                    """, (mv_qty, qty_delta, gd_bf_stk_dt, now, username,
                          h_id, s_id, shop_id, stkm_dt, gd_id))
                else:
                    stk_bf_qty = 0.0
                    if gd_bf_stk_dt:
                        cur.execute("""
                            SELECT ISNULL(stk_qty, 0) FROM stock_book WITH(NOLOCK)
                            WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                        """, (h_id, s_id, shop_id, gd_bf_stk_dt, gd_id))
                        bf_row = cur.fetchone()
                        stk_bf_qty = round(float(bf_row[0] or 0), 2) if bf_row else 0.0

                    qty_delta = signed
                    move_in_val  = mv_qty if qty_col == 'T' else 0
                    move_out_val = mv_qty if qty_col == 'F' else 0
                    cur.execute("""
                        INSERT INTO stock_book (
                            h_id, s_id, shop_id, stk_dt, gd_id, unit_id,
                            stk_bsn_qty, stk_stkae_qty, stk_pdt_qty, stk_calc_qty,
                            stk_bsn_bs_qty, stk_bsn_bs_sub_qty, stk_etc_qty, stk_rst_qty,
                            stk_mtr_qty, stk_bf_qty, stk_bf_dt, stk_qty, stk_apl_dt,
                            stk_live_vrf_qty, memo, cret_usrid, cret_dt, stk_vrf_yn,
                            stk_move_in_qty, stk_move_out_qty, stk_prs_qty, live_yn
                        )
                        VALUES (?, ?, ?, ?, ?, ?,
                                0, 0, 0, 0,
                                0, 0, 0, 0,
                                0, ?, ?, ISNULL(?, 0) + ?, ?,
                                0, 'stkm_cret', ?, ?, 'N',
                                ?, ?, 0, 'Y')
                    """, (h_id, s_id, shop_id, stkm_dt, gd_id, unit_id,
                          stk_bf_qty, gd_bf_stk_dt, stk_bf_qty, qty_delta, now,
                          username, now,
                          move_in_val, move_out_val))

                cur.execute("""
                    UPDATE GOODS
                    SET stk_qty = ISNULL(stk_qty, 0) + ?,
                        stk_dt = ?
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
                """, (qty_delta, now, h_id, s_id, shop_id, gd_id))

                cur.execute("""
                    UPDATE stock_book
                    SET stk_qty = ISNULL(stk_qty, 0) + ?,
                        stk_bf_qty = ISNULL(stk_bf_qty, 0) + ?
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt > ? AND gd_id = ?
                """, (qty_delta, qty_delta, h_id, s_id, shop_id, stkm_dt, gd_id))

        _update_one_side(fm_shop_id, 'F', -1)  # 출고매장
        _update_one_side(to_shop_id, 'T', +1)  # 입고매장

        conn.commit()
        return 0

    except Exception as e:
        conn.rollback()
        print(f"[apply_stock_move] {e}")
        return -1


def apply_stock_loss(conn, h_id, s_id, shop_id, stk_dt, loss_map, username):
    """
    빵집 마감 시 폐기 등록 후 산출되는 '로스수량'을 STOCK_BOOK.stk_calc_qty에 기록한다.
      loss_map: { gd_id: loss_qty }  (양수=시스템 남은수량 > 실제 입력 폐기/잔량, 음수=반대)

    stk_calc_qty 컬럼을 '로스 누적'으로 재사용 (기존 INSERT시 0으로만 채워졌던 컬럼).

    Returns:
        0: 성공, -1: DB오류
    """
    try:
        cur = conn.cursor()
        now = datetime.now()
        for gd_id, loss_qty in (loss_map or {}).items():
            qty = round(float(loss_qty or 0), 2)
            cur.execute("""
                SELECT 1 FROM stock_book WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
            """, (h_id, s_id, shop_id, stk_dt, gd_id))
            exists = cur.fetchone()
            if exists:
                cur.execute("""
                    UPDATE stock_book
                    SET stk_calc_qty = ?,
                        mod_dt = ?, mod_usrid = ?
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                """, (qty, now, username, h_id, s_id, shop_id, stk_dt, gd_id))
            # 행이 없으면 stock_adjust/pdt helper가 이미 만들어 줬을 것 — 별도 INSERT 안 함
        conn.commit()
        return 0
    except Exception as e:
        conn.rollback()
        print(f"[apply_stock_loss] {e}")
        return -1


def apply_stock_bsn(conn, h_id, s_id, shop_id, stk_dt, username):
    """
    당일 판매수량(BSN_GD)을 STOCK_BOOK.stk_bsn_qty 에 반영하고 재고(stk_qty)를 차감한다.

    ● 대상: 수동관리(goods.stk_st='M') 상품 전용.
      자동관리(Y)는 POS/레거시가 stk_bsn_qty·재고를 유지하므로 건드리지 않는다.
    ● 트리거: 재고조정/폐기 저장(=일 마감) 시점. 매장 재고관리방식(cc_stk_st)이
      'N'(+force N)이면 skip.
    ● 판매수량 = 당일 BSN_GD SUM(bg_qty), 취소 제외
      (bg_odr_st<>'D', bsn_mst·bsn_gd live_yn<>'N') — 폐기화면 '판매' 배지와 동일 정의.
    ● 멱등: stk_bsn_qty 는 그날 합계로 매번 덮어쓰고(SET=), stk_qty 는 증분(delta)만
      반영하므로 여러 번 저장/POS 취소가 나도 항상 정확.
      (판매 증가분 → 재고 차감, 취소분 → 재고 복원)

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

        # 2. 당일 판매수량 집계 (BSN_GD, 취소 제외) — 수동관리(M) 상품만
        cur.execute("""
            SELECT g.gd_id, g.unit_id,
                   SUM(CASE WHEN ISNULL(bg.bg_odr_st, '') <> 'D'
                             AND ISNULL(bg.live_yn, 'Y') <> 'N'
                             AND ISNULL(bm.live_yn, 'Y') <> 'N'
                            THEN ISNULL(bg.bg_qty, 0) ELSE 0 END) AS bsn_qty
              FROM bsn_gd bg WITH(NOLOCK)
              JOIN bsn_mst bm WITH(NOLOCK)
                ON bm.h_id = bg.h_id AND bm.s_id = bg.s_id AND bm.shop_id = bg.shop_id
               AND bm.bsn_dt = bg.bsn_dt AND bm.bsn_no = bg.bsn_no
              JOIN goods g WITH(NOLOCK)
                ON g.h_id = bg.h_id AND g.s_id = bg.s_id AND g.shop_id = bg.shop_id
               AND g.gd_id = bg.gd_id
             WHERE bg.h_id = ? AND bg.s_id = ? AND bg.shop_id = ?
               AND bg.bsn_dt >= ? AND bg.bsn_dt < DATEADD(day, 1, ?)  -- 시간부 datetime 대비 범위
               AND ISNULL(g.stk_st, 'N') = 'M'
             GROUP BY g.gd_id, g.unit_id
        """, (h_id, s_id, shop_id, stk_dt, stk_dt))
        items = cur.fetchall()

        for gd_id, unit_id, bsn_qty in items:
            bsn_qty = round(float(bsn_qty or 0), 2)

            # 이전 재고일
            cur.execute("""
                SELECT MAX(stk_dt) FROM stock_book WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ? AND stk_dt < ?
            """, (h_id, s_id, shop_id, gd_id, stk_dt))
            bf_dt_row = cur.fetchone()
            gd_bf_stk_dt = bf_dt_row[0] if bf_dt_row and bf_dt_row[0] else None

            # 당일 행 (기존 stk_bsn_qty)
            cur.execute("""
                SELECT ISNULL(stk_bsn_qty, 0) FROM stock_book WITH(NOLOCK)
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
            """, (h_id, s_id, shop_id, stk_dt, gd_id))
            existing = cur.fetchone()

            now = datetime.now()

            if existing:
                pre_bsn_qty = round(float(existing[0] or 0), 2)
                # 판매 증가분만큼 재고 차감 (취소로 줄면 +복원)
                qty_delta = -(bsn_qty - pre_bsn_qty)
                if bsn_qty == pre_bsn_qty:
                    continue  # 변동 없음 → skip (멱등)
                cur.execute("""
                    UPDATE stock_book
                    SET stk_bsn_qty = ?,
                        stk_qty = ISNULL(stk_qty, 0) + ?,
                        stk_vrf_yn = 'N',
                        stk_bf_dt = ?,
                        mod_dt = ?,
                        mod_usrid = ?
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                """, (bsn_qty, qty_delta, gd_bf_stk_dt, now, username,
                      h_id, s_id, shop_id, stk_dt, gd_id))
            else:
                if bsn_qty == 0:
                    continue  # 신규 행인데 판매 0이면 만들 필요 없음
                stk_bf_qty = 0.0
                if gd_bf_stk_dt:
                    cur.execute("""
                        SELECT ISNULL(stk_qty, 0) FROM stock_book WITH(NOLOCK)
                        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND stk_dt = ? AND gd_id = ?
                    """, (h_id, s_id, shop_id, gd_bf_stk_dt, gd_id))
                    bf_row = cur.fetchone()
                    stk_bf_qty = round(float(bf_row[0] or 0), 2) if bf_row else 0.0

                qty_delta = -bsn_qty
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
                            ?, 0, 0, 0,
                            0, 0, 0, 0,
                            0, ?, ?, ISNULL(?, 0) + ?, ?,
                            0, 'bsn_cret', ?, ?, 'N',
                            0, 0, 'Y')
                """, (h_id, s_id, shop_id, stk_dt, gd_id, unit_id,
                      bsn_qty, stk_bf_qty, gd_bf_stk_dt, stk_bf_qty, qty_delta, now,
                      username, now))

            # GOODS 현재고 차감
            cur.execute("""
                UPDATE GOODS
                SET stk_qty = ISNULL(stk_qty, 0) + ?,
                    stk_dt = ?
                WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
            """, (qty_delta, now, h_id, s_id, shop_id, gd_id))

            # 이후 날짜 재고 cascade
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
        print(f"[apply_stock_bsn] {e}")
        return -1
