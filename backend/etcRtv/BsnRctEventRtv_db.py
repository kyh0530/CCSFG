"""
영수증이벤트 조회 - DB 함수
화면명: BsnRctEventRtv (기타관리 - 영수증이벤트 조회)
PB 원본: d_bsn_rct_event_rtv
"""
import pyodbc
from common_db import build_shop_seek_filter  # [CCSFG 2026-10-22] 매장 ALL → 브랜드 매장 IN
from decimal import Decimal


def _row_to_dict(columns, row):
    """행을 딕셔너리로 변환 (datetime → isoformat, Decimal → int/float)"""
    d = {}
    for col, val in zip(columns, row):
        if val is None:
            d[col] = val
        elif hasattr(val, 'isoformat'):
            d[col] = val.isoformat()
        elif isinstance(val, Decimal):
            d[col] = int(val) if val == int(val) else float(val)
        elif isinstance(val, str):
            d[col] = val.strip()
        else:
            d[col] = val
    return d


def _rows_to_list(cur):
    """커서 결과를 딕셔너리 리스트로 변환"""
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    return [_row_to_dict(columns, row) for row in rows]


def fetch_rct_event_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """영수증이벤트 조회 - bsn_mst.info가 있는 판매건의 상품 상세
    최적화: CTE로 info가 있는 bsn_mst를 먼저 필터링 → bsn_gd/goods JOIN을 최소화
    """
    cur = conn.cursor()

    s_id_cond = "AND m.s_id = ?" if s_id else ""
    shop_cond, shop_p = build_shop_seek_filter(conn, h_id, s_id, shop_id, "m.shop_id")   # [CCSFG 2026-10-22 성능] 매장 ALL → 브랜드 매장 IN

    sql = f"""
        ;WITH evt AS (
            SELECT m.h_id, m.s_id, m.shop_id, m.bsn_dt, m.bsn_no,
                   m.b_rcb_amt, m.b_cash_amt, m.b_crt_amt,
                   m.b_vcr_amt + m.b_tick_amt + m.b_pnt_amt
                       + m.b_pnt_bsn_amt + m.b_oln_amt
                       + m.b_etc_amt + m.b_tick_in_amt AS b_other_amt,
                   m.info
            FROM bsn_mst m WITH(NOLOCK)
            WHERE m.h_id = ?
              {s_id_cond}
              {shop_cond}
              AND m.bsn_dt BETWEEN ? AND ?
              AND DATALENGTH(m.info) > 0
              AND m.live_yn = 'Y'
        )
        SELECT s.shop_id AS shop_shop_id,
               s.sort_no AS shop_sort_no,
               s.shop_nm AS shop_shop_nm,
               g.bsn_dt, g.bsn_no, g.bg_no, g.gd_id, g.bg_odr_st,
               ISNULL(gd.gd_nm, '') AS gd_nm,
               g.bg_st, g.bg_qty, g.bg_uc, g.bg_amt, g.del_id,
               e.b_rcb_amt, e.b_cash_amt, e.b_crt_amt, e.b_other_amt,
               e.info AS bsn_mst_info
        FROM evt e
        JOIN shop s WITH(NOLOCK)
            ON e.h_id = s.h_id AND e.s_id = s.s_id AND e.shop_id = s.shop_id
        JOIN bsn_gd g WITH(NOLOCK)
            ON e.h_id = g.h_id AND e.s_id = g.s_id AND e.shop_id = g.shop_id
           AND e.bsn_dt = g.bsn_dt AND e.bsn_no = g.bsn_no
        LEFT JOIN goods gd WITH(NOLOCK)
            ON g.h_id = gd.h_id AND g.s_id = gd.s_id
           AND gd.shop_id = 'ALL' AND g.gd_id = gd.gd_id
        ORDER BY s.sort_no, s.shop_id, g.bsn_dt, g.bsn_no, g.bg_no
    """
    params = [h_id]
    if s_id:
        params.append(s_id)
    params.extend(shop_p)
    params.extend([fm_dt, to_dt])

    cur.execute(sql, params)
    return _rows_to_list(cur)
