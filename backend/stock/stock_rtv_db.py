"""
stock_rtv_db.py - 재고현황 조회 (m_stock_rtv)
특정 날짜 기준 상품별 최신 STOCK_BOOK 조회
"""

from decimal import Decimal


def fetch_stock_list(conn, h_id, s_id, shop_id):
    """
    현재 재고 조회 (GOODS 테이블 기준)
    stock_book 최신행은 상품별 MAX(stk_dt) 1건만 조인
    """
    cur = conn.cursor()

    # ⚠️ SELECT * 금지, WITH(NOLOCK) 필수
    query = """
        SELECT
            g.gd_id,
            g.gd_nm,
            g.unit_id,
            ISNULL(g.gd_barcode, '') as gd_barcode,
            ISNULL(g.gd_uc, 0) as gd_uc,
            ISNULL(g.gd_safety_stk_qty, 0) as gd_safety_stk_qty,
            ISNULL(g.stk_qty, 0) as stk_qty,
            g.stk_dt as goods_stk_dt,
            ISNULL(sb.stk_bf_qty, 0) as stk_bf_qty,
            ISNULL(sb.stk_bsn_qty, 0) as stk_bsn_qty,
            ISNULL(sb.stk_prs_qty, 0) as stk_prs_qty,
            ISNULL(sb.stk_pdt_qty, 0) as stk_pdt_qty,
            ISNULL(sb.stk_stkae_qty, 0) as stk_stkae_qty,
            ISNULL(sb.stk_live_vrf_qty, 0) as stk_live_vrf_qty,
            ISNULL(sb.stk_live_vrf_diff, 0) as stk_live_vrf_diff
        FROM goods g WITH(NOLOCK)
        OUTER APPLY (
            SELECT TOP 1 stk_bf_qty, stk_bsn_qty, stk_prs_qty, stk_pdt_qty, stk_stkae_qty,
                         stk_live_vrf_qty, stk_live_vrf_diff
            FROM stock_book WITH(NOLOCK)
            WHERE h_id = g.h_id AND s_id = g.s_id AND shop_id = g.shop_id
              AND gd_id = g.gd_id
            ORDER BY stk_dt DESC
        ) sb
        WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
          AND g.live_yn = 'Y'
          AND ISNULL(g.stk_st, 'N') <> 'N'
          AND g.stk_dt IS NOT NULL
        ORDER BY g.gd_id
    """

    cur.execute(query, (h_id, s_id, shop_id))
    columns = [desc[0] for desc in cur.description]
    rows = []

    for row in cur.fetchall():
        d = {}
        for i, val in enumerate(row):
            # Decimal → float/int 변환
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            # datetime → ISO string 변환
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            d[columns[i]] = val
        rows.append(d)

    return rows


def fetch_stock_history(conn, h_id, s_id, shop_id, gd_id, from_dt, to_dt):
    """
    특정 상품의 기간별 STOCK_BOOK 일자별 전체 내역

    Args:
        conn: pyodbc.Connection
        h_id, s_id, shop_id, gd_id: 필수
        from_dt, to_dt: 조회 기간 (문자열 YYYY-MM-DD)

    Returns:
        [{'stk_dt': ..., 'stk_qty': ..., ...}, ...]
    """
    cur = conn.cursor()

    from_dt_str = from_dt.isoformat() if hasattr(from_dt, 'isoformat') else str(from_dt)
    to_dt_str = to_dt.isoformat() if hasattr(to_dt, 'isoformat') else str(to_dt)

    # ⚠️ WITH(NOLOCK) 필수, SELECT * 금지
    cur.execute("""
        SELECT
            sb.stk_dt,
            sb.stk_qty,
            sb.stk_bf_qty,
            sb.stk_bsn_qty,
            sb.stk_prs_qty,
            ISNULL(sb.stk_pdt_qty, 0) as stk_pdt_qty,
            sb.stk_stkae_qty,
            ISNULL(sb.stk_live_vrf_qty, 0) as stk_live_vrf_qty,
            ISNULL(sb.stk_live_vrf_diff, 0) as stk_live_vrf_diff,
            sb.stk_live_vrf_dt,
            sb.stk_apl_dt
        FROM stock_book sb WITH(NOLOCK)
        WHERE sb.h_id = ? AND sb.s_id = ? AND sb.shop_id = ?
          AND sb.gd_id = ?
          AND sb.stk_dt BETWEEN ? AND ?
        ORDER BY sb.stk_dt DESC
    """, (h_id, s_id, shop_id, gd_id, from_dt_str, to_dt_str))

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
