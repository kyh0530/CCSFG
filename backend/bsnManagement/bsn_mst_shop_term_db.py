"""
bsn_mst_shop_term_db.py  –  본사 기간매출 조회 DB 함수
- 4개 탭: 매장별 매출(기간), 본사 매출[브랜드], 매장별 매출(일), 일별 합산 매출[브랜드]
- Depends(get_db) 패턴으로 conn 객체를 받음
- 모든 SELECT에 WITH(NOLOCK) 필수
"""

import pyodbc
from decimal import Decimal


def _rows_to_list(cur):
    """커서 결과를 dict 리스트로 변환 (datetime → isoformat, Decimal → float/int)"""
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    result = []
    for row in rows:
        d = {}
        for col, val in zip(columns, row):
            if val is None:
                d[col] = None
            elif hasattr(val, 'isoformat'):
                d[col] = val.isoformat()
            elif isinstance(val, Decimal):
                d[col] = int(val) if val == int(val) else float(val)
            else:
                d[col] = val
        result.append(d)
    return result


# ──────────────────────────────────────────────
# 탭1: 매장별 매출(기간)  –  d_bsn_mst_shop_term
# ──────────────────────────────────────────────
def fetch_shop_term(conn: pyodbc.Connection,
                    h_id: str, s_id: str, b_id: str, shop_id: str,
                    fm_dt: str, to_dt: str) -> list:
    """매장별 기간 합계 매출 조회 (GROUP BY shop_id)"""

    sql = """
    SELECT  SBD.s_nm           AS s_nm,
            SBD.sort_no        AS sbd_sort_no,
            sbm.h_id, sbm.s_id, sbm.shop_id,
            shop.SORT_NO       AS shop_sort_no,
            shop.shop_nm,
            ISNULL(shop.memo, '') AS shop_memo,
            COUNT(DISTINCT sbm.bsn_dt)   AS day_cnt,
            MIN(sbm.bsn_dt)              AS day_min,
            MAX(sbm.bsn_dt)              AS day_max,
            SUM(sbm.sb_rtn_amt)          AS sb_rtn_amt,
            SUM(sbm.sb_amt)              AS sb_amt,
            SUM(sbm.sb_ccl_amt)          AS sb_ccl_amt,
            SUM(sbm.sb_gd_dst_amt)       AS sb_gd_dst_amt,
            SUM(sbm.sb_dst_amt)          AS sb_dst_amt,
            SUM(sbm.sb_real_amt)         AS sb_real_amt,
            SUM(sbm.sb_vos_amt)          AS sb_vos_amt,
            SUM(sbm.sb_tax_amt)          AS sb_tax_amt,
            SUM(sbm.sb_taxf_amt)         AS sb_taxf_amt,
            SUM(sbm.sb_trd_amt)          AS sb_trd_amt,
            SUM(sbm.sb_env_amt)          AS sb_env_amt,
            SUM(sbm.sb_svc_crg_amt)      AS sb_svc_crg_amt,
            SUM(sbm.sb_rcb_amt)          AS sb_rcb_amt,
            SUM(sbm.sb_cash_amt)         AS sb_cash_amt,
            SUM(sbm.sb_crt_amt)          AS sb_crt_amt,
            SUM(sbm.sb_vcr_amt)          AS sb_vcr_amt,
            SUM(sbm.sb_tick_amt)         AS sb_tick_amt,
            SUM(sbm.sb_pnt_amt)          AS sb_pnt_amt,
            SUM(sbm.sb_cs_pnt_amt)       AS sb_cs_pnt_amt,
            SUM(sbm.sb_oln_amt)          AS sb_oln_amt,
            SUM(sbm.sb_ccl_cnt)          AS sb_ccl_cnt,
            SUM(sbm.sb_rtn_cnt)          AS sb_rtn_cnt,
            SUM(sbm.sb_ord_cnt)          AS sb_ord_cnt,
            SUM(sbm.sb_shop_cnt)         AS sb_shop_cnt,
            SUM(sbm.sb_pkg_cnt)          AS sb_pkg_cnt,
            SUM(sbm.sb_dlr_cnt)          AS sb_dlr_cnt,
            SUM(sbm.sb_cash_rct_cnt)     AS sb_cash_rct_cnt,
            SUM(sbm.sb_epse_amt)         AS sb_epse_amt,
            SUM(sbm.sb_reapl_amt)        AS sb_reapl_amt,
            SUM(sbm.sb_tick_in_amt)      AS sb_tick_in_amt,
            SUM(sbm.sb_cash_rct_amt)     AS sb_cash_rct_amt,
            SUM(sbm.sb_cash_blc_amt)     AS sb_cash_blc_amt,
            SUM(sbm.sb_etc_amt)          AS sb_etc_amt,
            SUM(sbm.sb_ivt_amt)          AS sb_ivt_amt,
            SUM(sbm.sb_vst_cnt)          AS sb_vst_cnt,
            AVG(ISNULL(sbm.sb_tb_trv_per, 0)) AS sb_tb_trv_per,
            SUM(sbm.sb_vcr_in_amt)       AS sb_vcr_in_amt,
            SUM(sbc.sbc_apv_amt + sbc.sbc_ccl_amt) AS sbc_real_amt,
            SUM(sbm.sb_mlt_amt)          AS sb_mlt_amt,
            SUM(sbm.sb_etc_in_amt)       AS sb_etc_in_amt,
            SUM(sbm.SB_TO_CASH_AMT)     AS sb_to_cash_amt
      FROM stt_bsn_mst AS sbm WITH(NOLOCK)
      LEFT OUTER JOIN stt_bsn_crg AS sbc WITH(NOLOCK)
        ON sbm.h_id = sbc.h_id
       AND sbm.s_id = sbc.s_id
       AND sbm.shop_id = sbc.shop_id
       AND sbm.bsn_dt  = sbc.bsn_dt
       AND sbc.sbc_st    = 'SD'
       AND sbc.sbc_kd_st = 'D'
     , shop WITH(NOLOCK)
     , subsidiary AS SBD WITH(NOLOCK)
     WHERE sbm.h_id   = shop.h_id
       AND sbm.s_id   = shop.s_id
       AND sbm.shop_id = shop.shop_id
       AND shop.h_id   = SBD.h_id
       AND shop.s_id   = SBD.s_id
       AND shop.live_yn = 'Y'
       AND sbm.h_id  = ?
       AND sbm.s_id  = CASE WHEN ISNULL(?, '') = '' THEN sbm.s_id ELSE ? END
       AND ISNULL(shop.B_ID, '') = CASE WHEN ISNULL(?, '') = '' THEN ISNULL(shop.B_ID, '') ELSE ? END
       AND sbm.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN sbm.shop_id ELSE ? END
       AND sbm.bsn_dt BETWEEN ? AND ?
     GROUP BY SBD.s_nm, SBD.sort_no,
              sbm.h_id, sbm.s_id, sbm.shop_id,
              shop.SORT_NO, shop.shop_nm, ISNULL(shop.memo, '')
     ORDER BY SBD.sort_no, SBD.s_nm, shop.SORT_NO, shop.shop_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, s_id, b_id, b_id, shop_id, shop_id, fm_dt, to_dt))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭2: 본사 매출[브랜드]  –  d_bsn_mst_s_term
# ──────────────────────────────────────────────
def fetch_brand_term(conn: pyodbc.Connection,
                     h_id: str, s_id: str, b_id: str,
                     fm_dt: str, to_dt: str) -> list:
    """브랜드별 기간 합계 매출 조회 (GROUP BY s_id)"""

    sql = """
    SELECT  SBD.s_nm           AS s_nm,
            SBD.sort_no        AS sbd_sort_no,
            sbm.s_id,
            COUNT(DISTINCT sbm.bsn_dt)   AS day_cnt,
            COUNT(DISTINCT sbm.shop_id)  AS shop_cnt,
            MIN(sbm.bsn_dt)              AS day_min,
            MAX(sbm.bsn_dt)              AS day_max,
            SUM(sbm.sb_rtn_amt)          AS sb_rtn_amt,
            SUM(sbm.sb_amt)              AS sb_amt,
            SUM(sbm.sb_ccl_amt)          AS sb_ccl_amt,
            SUM(sbm.sb_gd_dst_amt)       AS sb_gd_dst_amt,
            SUM(sbm.sb_dst_amt)          AS sb_dst_amt,
            SUM(sbm.sb_real_amt)         AS sb_real_amt,
            SUM(sbm.sb_vos_amt)          AS sb_vos_amt,
            SUM(sbm.sb_tax_amt)          AS sb_tax_amt,
            SUM(sbm.sb_taxf_amt)         AS sb_taxf_amt,
            SUM(sbm.sb_trd_amt)          AS sb_trd_amt,
            SUM(sbm.sb_env_amt)          AS sb_env_amt,
            SUM(sbm.sb_svc_crg_amt)      AS sb_svc_crg_amt,
            SUM(sbm.sb_rcb_amt)          AS sb_rcb_amt,
            SUM(sbm.sb_cash_amt)         AS sb_cash_amt,
            SUM(sbm.sb_crt_amt)          AS sb_crt_amt,
            SUM(sbm.sb_vcr_amt)          AS sb_vcr_amt,
            SUM(sbm.sb_tick_amt)         AS sb_tick_amt,
            SUM(sbm.sb_pnt_amt)          AS sb_pnt_amt,
            SUM(sbm.sb_cs_pnt_amt)       AS sb_cs_pnt_amt,
            SUM(sbm.sb_oln_amt)          AS sb_oln_amt,
            SUM(sbm.sb_ccl_cnt)          AS sb_ccl_cnt,
            SUM(sbm.sb_rtn_cnt)          AS sb_rtn_cnt,
            SUM(sbm.sb_ord_cnt)          AS sb_ord_cnt,
            SUM(sbm.sb_shop_cnt)         AS sb_shop_cnt,
            SUM(sbm.sb_pkg_cnt)          AS sb_pkg_cnt,
            SUM(sbm.sb_dlr_cnt)          AS sb_dlr_cnt,
            SUM(sbm.sb_cash_rct_cnt)     AS sb_cash_rct_cnt,
            SUM(sbm.sb_epse_amt)         AS sb_epse_amt,
            SUM(sbm.sb_reapl_amt)        AS sb_reapl_amt,
            SUM(sbm.sb_tick_in_amt)      AS sb_tick_in_amt,
            SUM(sbm.sb_cash_rct_amt)     AS sb_cash_rct_amt,
            SUM(sbm.sb_cash_blc_amt)     AS sb_cash_blc_amt,
            SUM(sbm.sb_etc_amt)          AS sb_etc_amt,
            SUM(sbm.sb_ivt_amt)          AS sb_ivt_amt,
            SUM(sbm.sb_vst_cnt)          AS sb_vst_cnt,
            AVG(ISNULL(sbm.sb_tb_trv_per, 0)) AS sb_tb_trv_per
      FROM stt_bsn_mst AS sbm WITH(NOLOCK)
         , shop WITH(NOLOCK)
         , subsidiary AS SBD WITH(NOLOCK)
     WHERE sbm.h_id   = shop.h_id
       AND sbm.s_id   = shop.s_id
       AND sbm.shop_id = shop.shop_id
       AND sbm.h_id   = SBD.h_id
       AND sbm.s_id   = SBD.s_id
       AND shop.live_yn = 'Y'
       AND sbm.h_id = ?
       AND sbm.s_id = CASE WHEN ISNULL(?, '') = '' THEN sbm.s_id ELSE ? END
       AND ISNULL(shop.B_ID, '') = CASE WHEN ISNULL(?, '') = '' THEN ISNULL(shop.B_ID, '') ELSE ? END
       AND sbm.bsn_dt BETWEEN ? AND ?
     GROUP BY SBD.s_nm, SBD.sort_no, sbm.s_id
     ORDER BY SBD.sort_no, SBD.s_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, s_id, b_id, b_id, fm_dt, to_dt))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭3: 매장별 매출(일)  –  d_bsn_mst_shop
# ──────────────────────────────────────────────
def fetch_shop_daily(conn: pyodbc.Connection,
                     h_id: str, s_id: str,
                     fm_dt: str) -> list:
    """특정 일자의 매장별 매출 조회 (일 단위, GROUP BY 없음)"""

    sql = """
    SELECT  SBD.s_nm           AS s_nm,
            SBD.sort_no        AS sbd_sort_no,
            sbm.h_id, sbm.s_id, sbm.shop_id,
            shop.shop_nm,
            ISNULL(shop.memo, '') AS shop_memo,
            sbm.sb_rtn_amt,   sbm.sb_amt,      sbm.sb_ccl_amt,
            sbm.sb_gd_dst_amt, sbm.sb_dst_amt,  sbm.sb_real_amt,
            sbm.sb_vos_amt,   sbm.sb_tax_amt,   sbm.sb_taxf_amt,
            sbm.sb_trd_amt,   sbm.sb_env_amt,   sbm.sb_svc_crg_amt,
            sbm.sb_rcb_amt,   sbm.sb_cash_amt,  sbm.sb_crt_amt,
            sbm.sb_vcr_amt,   sbm.sb_tick_amt,  sbm.sb_pnt_amt,
            sbm.sb_cs_pnt_amt, sbm.sb_oln_amt,
            sbm.sb_ccl_cnt,   sbm.sb_rtn_cnt,   sbm.sb_ord_cnt,
            sbm.sb_shop_cnt,  sbm.sb_pkg_cnt,   sbm.sb_dlr_cnt,
            sbm.sb_cash_rct_cnt,
            sbm.sb_epse_amt,  sbm.sb_reapl_amt, sbm.sb_tick_in_amt,
            sbm.sb_cash_rct_amt, sbm.sb_cash_blc_amt,
            sbm.sb_etc_amt,   sbm.sb_ivt_amt,   sbm.sb_vst_cnt,
            ISNULL(sbm.sb_tb_trv_per, 0) AS sb_tb_trv_per,
            sbm.sb_vcr_in_amt,
            sbc.sbc_apv_amt + sbc.sbc_ccl_amt AS sbc_real_amt,
            sbm.sb_mlt_amt,
            sbm.sb_etc_in_amt,
            sbm.SB_TO_CASH_AMT AS sb_to_cash_amt,
            sbm.info
      FROM stt_bsn_mst AS sbm WITH(NOLOCK)
         , stt_bsn_crg AS sbc WITH(NOLOCK)
         , shop WITH(NOLOCK)
         , subsidiary AS SBD WITH(NOLOCK)
     WHERE sbm.h_id    = sbc.h_id
       AND sbm.s_id    = sbc.s_id
       AND sbm.shop_id = sbc.shop_id
       AND sbm.bsn_dt  = sbc.bsn_dt
       AND sbc.h_id    = shop.h_id
       AND sbc.s_id    = shop.s_id
       AND sbc.shop_id = shop.shop_id
       AND shop.h_id   = SBD.h_id
       AND shop.s_id   = SBD.s_id
       AND sbc.sbc_st    = 'SD'
       AND sbc.sbc_kd_st = 'D'
       AND shop.live_yn  = 'Y'
       AND shop.h_id = ?
       AND sbm.s_id  = CASE WHEN ISNULL(?, '') = '' THEN sbm.s_id ELSE ? END
       AND sbm.bsn_dt = ?
     ORDER BY SBD.sort_no, SBD.s_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, s_id, fm_dt))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭4: 일별 합산 매출[브랜드]  –  d_bsn_mst_sum_term
# ──────────────────────────────────────────────
def fetch_daily_sum(conn: pyodbc.Connection,
                    h_id: str, s_id: str, memo: str,
                    fm_dt: str, to_dt: str) -> list:
    """일별 합산 매출 (GROUP BY bsn_dt) — 매장메모 검색 지원"""

    sql = """
    SELECT  sbm.bsn_dt         AS bsn_dt,
            SUM(sbm.sb_rtn_amt)          AS sb_rtn_amt,
            SUM(sbm.sb_amt)              AS sb_amt,
            SUM(sbm.sb_ccl_amt)          AS sb_ccl_amt,
            SUM(sbm.sb_gd_dst_amt)       AS sb_gd_dst_amt,
            SUM(sbm.sb_dst_amt)          AS sb_dst_amt,
            SUM(sbm.sb_real_amt)         AS sb_real_amt,
            SUM(sbm.sb_vos_amt)          AS sb_vos_amt,
            SUM(sbm.sb_tax_amt)          AS sb_tax_amt,
            SUM(sbm.sb_taxf_amt)         AS sb_taxf_amt,
            SUM(sbm.sb_trd_amt)          AS sb_trd_amt,
            SUM(sbm.sb_env_amt)          AS sb_env_amt,
            SUM(sbm.sb_svc_crg_amt)      AS sb_svc_crg_amt,
            SUM(sbm.sb_rcb_amt)          AS sb_rcb_amt,
            SUM(sbm.sb_cash_amt)         AS sb_cash_amt,
            SUM(sbm.sb_crt_amt)          AS sb_crt_amt,
            SUM(sbm.sb_vcr_amt)          AS sb_vcr_amt,
            SUM(sbm.sb_tick_amt)         AS sb_tick_amt,
            SUM(sbm.sb_pnt_amt)          AS sb_pnt_amt,
            SUM(sbm.sb_cs_pnt_amt)       AS sb_cs_pnt_amt,
            SUM(sbm.sb_oln_amt)          AS sb_oln_amt,
            SUM(sbm.sb_ccl_cnt)          AS sb_ccl_cnt,
            SUM(sbm.sb_rtn_cnt)          AS sb_rtn_cnt,
            SUM(sbm.sb_ord_cnt)          AS sb_ord_cnt,
            SUM(sbm.sb_shop_cnt)         AS sb_shop_cnt,
            SUM(sbm.sb_pkg_cnt)          AS sb_pkg_cnt,
            SUM(sbm.sb_dlr_cnt)          AS sb_dlr_cnt,
            SUM(sbm.sb_cash_rct_cnt)     AS sb_cash_rct_cnt,
            SUM(sbm.sb_epse_amt)         AS sb_epse_amt,
            SUM(sbm.sb_reapl_amt)        AS sb_reapl_amt,
            SUM(sbm.sb_tick_in_amt)      AS sb_tick_in_amt,
            SUM(sbm.sb_cash_rct_amt)     AS sb_cash_rct_amt,
            SUM(sbm.sb_cash_blc_amt)     AS sb_cash_blc_amt,
            SUM(sbm.sb_etc_amt)          AS sb_etc_amt,
            SUM(sbm.sb_ivt_amt)          AS sb_ivt_amt,
            SUM(sbm.sb_vst_cnt)          AS sb_vst_cnt,
            AVG(ISNULL(sbm.sb_tb_trv_per, 0)) AS sb_tb_trv_per,
            SUM(sbm.sb_vcr_in_amt)       AS sb_vcr_in_amt,
            SUM(sbc.sbc_apv_amt + sbc.sbc_ccl_amt) AS sbc_real_amt,
            SUM(sbm.sb_mlt_amt)          AS sb_mlt_amt,
            SUM(sbm.sb_etc_in_amt)       AS sb_etc_in_amt,
            SUM(sbm.SB_TO_CASH_AMT)     AS sb_to_cash_amt
      FROM stt_bsn_mst AS sbm WITH(NOLOCK)
      LEFT OUTER JOIN stt_bsn_crg AS sbc WITH(NOLOCK)
        ON sbm.h_id = sbc.h_id
       AND sbm.s_id = sbc.s_id
       AND sbm.shop_id = sbc.shop_id
       AND sbm.bsn_dt  = sbc.bsn_dt
       AND sbc.sbc_st    = 'SD'
       AND sbc.sbc_kd_st = 'D'
     , shop WITH(NOLOCK)
     , subsidiary AS SBD WITH(NOLOCK)
     WHERE sbm.h_id   = shop.h_id
       AND sbm.s_id   = shop.s_id
       AND sbm.shop_id = shop.shop_id
       AND shop.h_id   = SBD.h_id
       AND shop.s_id   = SBD.s_id
       AND shop.live_yn = 'Y'
       AND shop.h_id = ?
       AND shop.s_id = CASE WHEN ISNULL(?, '') = '' THEN shop.s_id ELSE ? END
       AND ISNULL(shop.memo, '') LIKE ?
       AND sbm.bsn_dt BETWEEN ? AND ?
     GROUP BY sbm.bsn_dt
     ORDER BY sbm.bsn_dt
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, s_id, memo, fm_dt, to_dt))
    return _rows_to_list(cur)
