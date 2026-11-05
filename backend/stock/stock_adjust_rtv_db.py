from common_db import build_shop_seek_filter  # [CCSFG 2026-10-22] 매장 ALL → 브랜드 매장 IN
"""stock_adjust_rtv_db.py - 재고조정/폐기 조회"""

from decimal import Decimal


def fetch_adjust_list(conn, h_id, s_id, shop_id, from_dt, to_dt):
    """STOCK_ADJUST_ENTRY + STOCK_ADJUST + STOCK_ADJUST_MINOR 조회"""
    cur = conn.cursor()

    from_dt_str = from_dt.isoformat() if hasattr(from_dt, 'isoformat') else str(from_dt)
    to_dt_str = to_dt.isoformat() if hasattr(to_dt, 'isoformat') else str(to_dt)

    shop_cond, shop_p = build_shop_seek_filter(conn, h_id, s_id, shop_id, "sae.shop_id")   # [CCSFG 2026-10-22 성능] 매장 ALL → 브랜드 매장 IN
    params = [h_id, s_id]
    params.extend(shop_p)
    params += [from_dt_str, to_dt_str]

    query = f"""
        SELECT
            ISNULL(sh.shop_nm, sae.shop_id) as shop_nm,
            sae.stkae_dt, sa.stka_id, sa.stka_nm,
            ISNULL(sam.stkamr_nm, '') as stkamr_nm,
            sae.gd_id, g.gd_nm, g.unit_id,
            sae.stkae_qty, sae.stkae_uc, sae.stkae_amt,
            ISNULL(sae.cret_usrid, '') as cret_usrid, sae.cret_dt,
            ISNULL(sae.mod_usrid, '') as mod_usrid, sae.mod_dt
        FROM stock_adjust_entry sae WITH(NOLOCK)
        LEFT JOIN stock_adjust sa WITH(NOLOCK) ON sae.h_id = sa.h_id
            AND sae.s_id = sa.s_id AND sae.stka_id = sa.stka_id
            AND sa.shop_id = 'ALL'
        LEFT JOIN stock_adjust_minor sam WITH(NOLOCK) ON sa.h_id = sam.h_id
            AND sa.s_id = sam.s_id AND sa.stkamr_id = sam.stkamr_id
            AND sam.shop_id = 'ALL'
        JOIN goods g WITH(NOLOCK) ON sae.h_id = g.h_id AND sae.s_id = g.s_id
            AND sae.shop_id = g.shop_id AND sae.gd_id = g.gd_id
        LEFT JOIN shop sh WITH(NOLOCK) ON sae.h_id = sh.h_id AND sae.s_id = sh.s_id
            AND sae.shop_id = sh.shop_id
        WHERE sae.h_id = ? AND sae.s_id = ? {shop_cond}
            AND sae.stkae_dt BETWEEN ? AND ?
            AND sae.live_yn = 'Y'
        ORDER BY sae.shop_id, sae.stkae_dt DESC, sae.stkae_no DESC, sae.gd_id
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
