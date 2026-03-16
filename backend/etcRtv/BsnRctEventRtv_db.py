"""
영수증이벤트 조회 - DB 함수
화면명: BsnRctEventRtv (기타관리 - 영수증이벤트 조회)
PB 원본: d_bsn_rct_event_rtv
"""
import pyodbc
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
    최적화: bsn_mst 드라이빙(h_id+날짜 인덱스), DATALENGTH로 ntext 비교
    """
    cur = conn.cursor()

    s_id_cond = "AND bsn_mst.s_id = ?" if s_id else ""
    shop_cond = "AND bsn_mst.shop_id = ?" if shop_id and shop_id != 'ALL' else ""

    sql = f"""
        SELECT shop.shop_id AS shop_shop_id,
               shop.sort_no AS shop_sort_no,
               shop.shop_nm AS shop_shop_nm,
               bsn_gd.bsn_dt,
               bsn_gd.bsn_no,
               bsn_gd.bg_no,
               bsn_gd.gd_id,
               bsn_gd.bg_odr_st,
               ISNULL(goods.gd_nm, '') AS gd_nm,
               bsn_gd.bg_st,
               bsn_gd.bg_qty,
               bsn_gd.bg_uc,
               bsn_gd.bg_amt,
               bsn_gd.del_id,
               bsn_mst.b_rcb_amt,
               bsn_mst.b_cash_amt,
               bsn_mst.b_crt_amt,
               bsn_mst.b_vcr_amt + bsn_mst.b_tick_amt + bsn_mst.b_pnt_amt
                   + bsn_mst.b_pnt_bsn_amt + bsn_mst.b_oln_amt
                   + bsn_mst.b_etc_amt + bsn_mst.b_tick_in_amt AS b_other_amt,
               bsn_mst.info AS bsn_mst_info
        FROM bsn_mst WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON bsn_mst.h_id = shop.h_id
           AND bsn_mst.s_id = shop.s_id
           AND bsn_mst.shop_id = shop.shop_id
        JOIN bsn_gd WITH(NOLOCK)
            ON bsn_mst.h_id = bsn_gd.h_id
           AND bsn_mst.s_id = bsn_gd.s_id
           AND bsn_mst.shop_id = bsn_gd.shop_id
           AND bsn_mst.bsn_dt = bsn_gd.bsn_dt
           AND bsn_mst.bsn_no = bsn_gd.bsn_no
        LEFT JOIN goods WITH(NOLOCK)
            ON goods.h_id = bsn_gd.h_id
           AND goods.s_id = bsn_gd.s_id
           AND goods.shop_id = 'ALL'
           AND bsn_gd.gd_id = goods.gd_id
        WHERE bsn_mst.h_id = ?
          {s_id_cond}
          {shop_cond}
          AND bsn_mst.bsn_dt BETWEEN ? AND ?
          AND DATALENGTH(bsn_mst.info) > 0
          AND bsn_mst.live_yn = 'Y'
        ORDER BY shop.sort_no, shop.shop_id, bsn_gd.bsn_dt, bsn_gd.bsn_no, bsn_gd.bg_no
    """
    params = [h_id]
    if s_id:
        params.append(s_id)
    if shop_id and shop_id != 'ALL':
        params.append(shop_id)
    params.extend([fm_dt, to_dt])

    cur.execute(sql, params)
    return _rows_to_list(cur)
