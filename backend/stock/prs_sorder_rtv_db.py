from common_db import build_shop_seek_filter  # [CCSFG 2026-10-22] 매장 ALL → 브랜드 매장 IN
"""prs_sorder_rtv_db.py - 매장 입고 조회"""

from decimal import Decimal


def fetch_sorder_list(conn, h_id, s_id, shop_id, from_dt, to_dt):
    """일자별 세부 조회: SORDER + SO_GOODS"""
    cur = conn.cursor()

    from_dt_str = from_dt.isoformat() if hasattr(from_dt, 'isoformat') else str(from_dt)
    to_dt_str = to_dt.isoformat() if hasattr(to_dt, 'isoformat') else str(to_dt)

    shop_cond, shop_p = build_shop_seek_filter(conn, h_id, s_id, shop_id, "so.shop_id")   # [CCSFG 2026-10-22 성능] 매장 ALL → 브랜드 매장 IN
    params = [h_id, s_id]
    params.extend(shop_p)
    params += [from_dt_str, to_dt_str]

    query = f"""
        SELECT
            ISNULL(sh.shop_nm, so.shop_id) as shop_nm,
            so.so_dt,
            so.so_no, so.so_st,
            sg.gd_id, g.gd_nm, ISNULL(g.gd_barcode, '') as gd_barcode, g.unit_id,
            sg.sog_qty, sg.sog_uc, sg.sog_amt,
            ISNULL(sg.mod_dt, sg.cret_dt) as apl_dt
        FROM sorder so WITH(NOLOCK)
        JOIN so_goods sg WITH(NOLOCK) ON so.h_id = sg.h_id AND so.s_id = sg.s_id
            AND so.shop_id = sg.shop_id AND so.so_dt = sg.so_dt AND so.so_no = sg.so_no
        JOIN goods g WITH(NOLOCK) ON sg.h_id = g.h_id AND sg.s_id = g.s_id
            AND sg.shop_id = g.shop_id AND sg.gd_id = g.gd_id
        LEFT JOIN shop sh WITH(NOLOCK) ON so.h_id = sh.h_id AND so.s_id = sh.s_id
            AND so.shop_id = sh.shop_id
        WHERE so.h_id = ? AND so.s_id = ? {shop_cond}
            AND so.so_dt BETWEEN ? AND ?
            AND sg.live_yn = 'Y'
        ORDER BY so.shop_id, so.so_dt DESC, so.so_no DESC, sg.gd_id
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


def fetch_sorder_summary(conn, h_id, s_id, shop_id, from_dt, to_dt):
    """상품별 합산 조회"""
    cur = conn.cursor()

    from_dt_str = from_dt.isoformat() if hasattr(from_dt, 'isoformat') else str(from_dt)
    to_dt_str = to_dt.isoformat() if hasattr(to_dt, 'isoformat') else str(to_dt)

    shop_cond, shop_p = build_shop_seek_filter(conn, h_id, s_id, shop_id, "so.shop_id")   # [CCSFG 2026-10-22 성능] 매장 ALL → 브랜드 매장 IN
    params = [h_id, s_id]
    params.extend(shop_p)
    params += [from_dt_str, to_dt_str]

    query = f"""
        SELECT
            ISNULL(sh.shop_nm, so.shop_id) as shop_nm,
            sg.gd_id, g.gd_nm, ISNULL(g.gd_barcode, '') as gd_barcode, g.unit_id,
            SUM(sg.sog_qty) as sog_qty,
            CASE WHEN SUM(sg.sog_qty) <> 0
                 THEN CAST(SUM(sg.sog_amt) * 1.0 / SUM(sg.sog_qty) AS INT)
                 ELSE 0 END as avg_uc,
            SUM(sg.sog_amt) as sog_amt,
            COUNT(DISTINCT CONVERT(CHAR(10), so.so_dt, 23)) as dt_cnt
        FROM sorder so WITH(NOLOCK)
        JOIN so_goods sg WITH(NOLOCK) ON so.h_id = sg.h_id AND so.s_id = sg.s_id
            AND so.shop_id = sg.shop_id AND so.so_dt = sg.so_dt AND so.so_no = sg.so_no
        JOIN goods g WITH(NOLOCK) ON sg.h_id = g.h_id AND sg.s_id = g.s_id
            AND sg.shop_id = g.shop_id AND sg.gd_id = g.gd_id
        LEFT JOIN shop sh WITH(NOLOCK) ON so.h_id = sh.h_id AND so.s_id = sh.s_id
            AND so.shop_id = sh.shop_id
        WHERE so.h_id = ? AND so.s_id = ? {shop_cond}
            AND so.so_dt BETWEEN ? AND ?
            AND sg.live_yn = 'Y'
        GROUP BY sh.shop_nm, so.shop_id, sg.gd_id, g.gd_nm, g.gd_barcode, g.unit_id
        ORDER BY so.shop_id, sg.gd_id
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
