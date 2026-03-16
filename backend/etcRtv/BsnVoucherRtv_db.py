"""
상품권 조회 - DB 함수
화면명: BsnVoucherRtv (기타관리 - 상품권 조회)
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


# ─────────────────────────────────────────────
# 탭1: 매장별 회수 내역 (d_bsn_mst_vcr_rtv)
# ─────────────────────────────────────────────
def fetch_voucher_collect_detail(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """상품권 매장별 회수 내역 조회 (상품권으로 결제된 판매 건)"""
    cur = conn.cursor()

    # s_id / shop_id 동적 조건 분기 (ISNULL CASE 제거 → 인덱스 활용)
    s_id_cond = "AND bsn_mst.s_id = ?" if s_id else ""
    shop_cond = "AND bsn_mst.shop_id = ?" if shop_id and shop_id != 'ALL' else ""

    sql = f"""
        SELECT bsn_mst.shop_id,
               bsn_mst.bsn_dt,
               bsn_mst.bsn_no,
               bsn_mst.stb_id,
               bsn_mst.b_crg_dt,
               bsn_mst.b_st,
               bsn_mst.b_amt,
               bsn_mst.b_ccl_amt,
               bsn_mst.b_gd_dst_amt,
               bsn_mst.b_dst_amt,
               bsn_mst.b_real_amt,
               bsn_mst.b_env_amt,
               bsn_mst.b_svc_crg_amt,
               bsn_mst.b_rcb_amt,
               bsn_mst.b_cash_amt,
               bsn_mst.b_crt_amt,
               bsn_mst.b_vcr_amt,
               bsn_mst.b_tick_amt,
               bsn_mst.b_pnt_amt,
               bsn_mst.b_pnt_bsn_amt,
               bsn_mst.b_oln_amt,
               bsn_mst.b_rcv_amt,
               bsn_mst.b_smh_amt,
               bsn_mst.b_cash_rct_yn,
               bsn_mst.b_cash_rct_amt,
               bsn_mst.b_vst_cnt,
               bsn_mst.b_etc_amt,
               bsn_mst.live_yn,
               shop.shop_nm AS shop_shop_nm,
               vcr.vcr_nm,
               bsn_crg.bc_drt_nb AS bsn_crg_bc_drt_nb,
               bsn_crg.bc_qty AS bsn_crg_bc_qty,
               bsn_crg.bc_uc AS bsn_crg_bc_uc
        FROM bsn_mst WITH(NOLOCK)
        JOIN bsn_crg WITH(NOLOCK)
            ON bsn_mst.h_id = bsn_crg.h_id
           AND bsn_mst.s_id = bsn_crg.s_id
           AND bsn_mst.shop_id = bsn_crg.shop_id
           AND bsn_mst.bsn_dt = bsn_crg.bsn_dt
           AND bsn_mst.bsn_no = bsn_crg.bsn_no
           AND bsn_crg.live_yn = 'Y'
           AND bsn_crg.bc_st = 'G'
        JOIN shop WITH(NOLOCK)
            ON bsn_mst.h_id = shop.h_id
           AND bsn_mst.s_id = shop.s_id
           AND bsn_mst.shop_id = shop.shop_id
           AND shop.live_yn = 'Y'
        LEFT JOIN voucher vcr WITH(NOLOCK)
            ON bsn_crg.h_id = vcr.h_id
           AND bsn_crg.s_id = vcr.s_id
           AND bsn_crg.vcr_id = vcr.vcr_id
           AND vcr.shop_id = 'ALL'
        WHERE bsn_mst.h_id = ?
          {s_id_cond}
          {shop_cond}
          AND bsn_mst.bsn_dt BETWEEN ? AND ?
          AND bsn_mst.b_vcr_amt <> 0
          AND bsn_mst.live_yn = 'Y'
        ORDER BY shop.s_id, shop.sort_no, shop.shop_nm, bsn_mst.bsn_dt, bsn_mst.bsn_no
    """
    params = [h_id]
    if s_id:
        params.append(s_id)
    if shop_id and shop_id != 'ALL':
        params.append(shop_id)
    params.extend([fm_dt, to_dt])

    cur.execute(sql, params)
    return _rows_to_list(cur)


# ─────────────────────────────────────────────
# 탭3: 매장별 발행 합계 (VOUCHER_SERIAL 기반)
# ─────────────────────────────────────────────
def fetch_voucher_issue_sum(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """상품권 매장별 발행 합계 조회 (VOUCHER_SERIAL 기준)"""
    cur = conn.cursor()

    s_id_cond = "AND VS.s_id = ?" if s_id else ""
    shop_cond = "AND VS.shop_id = ?" if shop_id and shop_id != 'ALL' else ""

    sql = f"""
        SELECT VS.h_id,
               VS.s_id,
               VS.shop_id,
               shop.shop_nm       AS shop_shop_nm,
               VS.vcr_id,
               V.vcr_nm           AS voucher_vcr_nm,
               V.vcr_amt          AS voucher_vcr_amt,
               COUNT(*)           AS vcrs_cnt,
               SUM(CASE WHEN ISNULL(VS.bsn_use_yn, 'C') = 'Y' THEN 1 ELSE 0 END) AS used_cnt,
               SUM(CASE WHEN ISNULL(VS.bsn_use_yn, 'C') <> 'Y' THEN 1 ELSE 0 END) AS unused_cnt
        FROM voucher_serial VS WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON VS.h_id = shop.h_id
           AND VS.s_id = shop.s_id
           AND VS.shop_id = shop.shop_id
        JOIN voucher V WITH(NOLOCK)
            ON VS.h_id = V.h_id
           AND VS.s_id = V.s_id
           AND VS.vcr_id = V.vcr_id
           AND V.shop_id = 'ALL'
        WHERE VS.h_id = ?
          {s_id_cond}
          {shop_cond}
          AND CAST(VS.cret_dt AS date) BETWEEN ? AND ?
        GROUP BY VS.h_id, VS.s_id, VS.shop_id,
                 shop.s_id, shop.sort_no, shop.shop_nm,
                 VS.vcr_id, V.vcr_nm, V.vcr_amt
        ORDER BY shop.s_id, shop.sort_no, shop.shop_nm, VS.vcr_id
    """
    params = [h_id]
    if s_id:
        params.append(s_id)
    if shop_id and shop_id != 'ALL':
        params.append(shop_id)
    params.extend([fm_dt, to_dt])

    cur.execute(sql, params)
    return _rows_to_list(cur)


# ─────────────────────────────────────────────
# 탭4: 매장별 세부 발행 내역 (VOUCHER_SERIAL 기반)
# ─────────────────────────────────────────────
def fetch_voucher_issue_detail(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """상품권 매장별 세부 발행 내역 조회 (VOUCHER_SERIAL 기준)"""
    cur = conn.cursor()

    s_id_cond = "AND VS.s_id = ?" if s_id else ""
    shop_cond = "AND VS.shop_id = ?" if shop_id and shop_id != 'ALL' else ""

    sql = f"""
        SELECT VS.h_id,
               VS.s_id,
               VS.shop_id,
               shop.shop_nm           AS shop_shop_nm,
               VS.vcr_id,
               V.vcr_nm               AS voucher_vcr_nm,
               V.vcr_amt              AS voucher_vcr_amt,
               VS.vcrs_no,
               VS.vcrs_fm_dt,
               VS.vcrs_to_dt,
               ISNULL(VS.bsn_use_yn, 'C') AS bsn_use_yn,
               VS.bsn_use_dt,
               VS.bsn_shop_id,
               VS.bsn_dt,
               VS.bsn_no,
               VS.live_yn,
               VS.memo,
               VS.info,
               VS.cret_usrid,
               VS.cret_dt,
               VS.mod_usrid,
               VS.mod_dt,
               VS.vcr_fm_shop_id
        FROM voucher_serial VS WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON VS.h_id = shop.h_id
           AND VS.s_id = shop.s_id
           AND VS.shop_id = shop.shop_id
        LEFT JOIN voucher V WITH(NOLOCK)
            ON VS.h_id = V.h_id
           AND VS.s_id = V.s_id
           AND VS.vcr_id = V.vcr_id
           AND V.shop_id = 'ALL'
        WHERE VS.h_id = ?
          {s_id_cond}
          {shop_cond}
          AND CAST(VS.cret_dt AS date) BETWEEN ? AND ?
        ORDER BY VS.s_id, shop.sort_no, shop.shop_nm, VS.cret_dt, VS.vcrs_no
    """
    params = [h_id]
    if s_id:
        params.append(s_id)
    if shop_id and shop_id != 'ALL':
        params.append(shop_id)
    params.extend([fm_dt, to_dt])

    cur.execute(sql, params)
    return _rows_to_list(cur)
