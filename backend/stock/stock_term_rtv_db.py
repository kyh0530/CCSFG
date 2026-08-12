"""
stock_term_rtv_db.py - 기간별 재고 조회 (PB d_stock_term_rtv 기준)
상품별 1행: 기초수량, 구매, 생산, 출고, 조정, 기말수량
"""

from decimal import Decimal


def fetch_stock_term_list(conn, h_id, s_id, shop_id, from_dt, to_dt, gd_id=''):
    """기간별 재고 조회 (상품별 합산)"""
    cur = conn.cursor()

    from_dt_str = from_dt.isoformat() if hasattr(from_dt, 'isoformat') else str(from_dt)
    to_dt_str = to_dt.isoformat() if hasattr(to_dt, 'isoformat') else str(to_dt)

    gd_condition = ""
    params = [
        h_id, s_id, shop_id, h_id, s_id, shop_id, from_dt_str,  # A: 기초수량
        h_id, s_id, shop_id, from_dt_str, to_dt_str,              # B: 기간 합계
        h_id, s_id, shop_id, h_id, s_id, shop_id, to_dt_str,     # C: 기말수량
        h_id, s_id, shop_id,                                       # WHERE
    ]
    if gd_id.strip():
        gd_condition = " AND GOODS.GD_ID = ?"
        params.append(gd_id)

    query = f"""
        SELECT
            GOODS.GD_ID as gd_id,
            GOODS.GD_NM as gd_nm,
            ISNULL(GOODS.GD_BARCODE, '') as gd_barcode,
            GOODS.UNIT_ID as unit_id,
            ISNULL(GOODS.GD_UC, 0) as gd_uc,
            GOODS.STK_QTY as stk_qty,
            GOODS.STK_DT as goods_stk_dt,
            ISNULL(A.STK_QTY, 0) AS base_qty,
            ISNULL(B.stk_prs_qty, 0) AS prs_qty,
            ISNULL(B.stk_pdt_qty, 0) AS pdt_qty,
            ISNULL(B.stk_bsn_qty, 0) AS bsn_qty,
            ISNULL(B.stk_stkae_qty, 0) AS stkae_qty,
            ISNULL(C.STK_QTY, 0) AS last_qty
        FROM GOODS WITH(NOLOCK)
        LEFT OUTER JOIN (
            SELECT GD_ID, STK_QTY
            FROM STOCK_BOOK AA WITH(NOLOCK)
            WHERE AA.H_ID = ? AND AA.S_ID = ? AND AA.SHOP_ID = ?
              AND AA.STK_DT = (
                  SELECT MAX(STK_DT)
                  FROM STOCK_BOOK WITH(NOLOCK)
                  WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
                    AND GD_ID = AA.GD_ID
                    AND STK_DT < ?
              )
        ) AS A ON A.GD_ID = GOODS.GD_ID
        LEFT OUTER JOIN (
            SELECT GD_ID,
                   SUM(STK_PRS_QTY) AS stk_prs_qty,
                   SUM(STK_PDT_QTY) AS stk_pdt_qty,
                   SUM(STK_BSN_QTY) AS stk_bsn_qty,
                   SUM(STK_STKAE_QTY) AS stk_stkae_qty
            FROM STOCK_BOOK WITH(NOLOCK)
            WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
              AND STK_DT BETWEEN ? AND ?
            GROUP BY GD_ID
        ) AS B ON B.GD_ID = GOODS.GD_ID
        LEFT OUTER JOIN (
            SELECT GD_ID, STK_QTY
            FROM STOCK_BOOK CC WITH(NOLOCK)
            WHERE CC.H_ID = ? AND CC.S_ID = ? AND CC.SHOP_ID = ?
              AND CC.STK_DT = (
                  SELECT MAX(STK_DT)
                  FROM STOCK_BOOK WITH(NOLOCK)
                  WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
                    AND GD_ID = CC.GD_ID
                    AND STK_DT <= ?
              )
        ) AS C ON C.GD_ID = GOODS.GD_ID
        WHERE GOODS.H_ID = ? AND GOODS.S_ID = ? AND GOODS.SHOP_ID = ?
          AND GOODS.LIVE_YN = 'Y'
          AND ISNULL(GOODS.STK_ST, 'N') <> 'N'
          AND GOODS.STK_DT IS NOT NULL{gd_condition}
        ORDER BY GOODS.GD_ID
    """

    cur.execute(query, params)
    columns = [desc[0] for desc in cur.description]
    rows = []

    for row in cur.fetchall():
        d = {}
        for i, val in enumerate(row):
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            d[columns[i]] = val
        rows.append(d)

    return rows
