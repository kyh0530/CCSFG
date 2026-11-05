"""
stt_bsn_gd_db.py  –  상품 분석 DB 함수
- 공통: 대/중/소 분류 드롭다운 조회
- 탭1~5 쿼리
"""

import pyodbc
from decimal import Decimal

from common_db import build_shop_filter, build_shop_seek_filter  # 매장 멀티선택('ALL'/'S001'/'S001,S002') → IN 절 / [CCSFG 2026-10-21] 원장은 매장 ALL → 브랜드 매장 IN (Seek)


def _row_to_dict(columns, row):
    d = {}
    for col, val in zip(columns, row):
        if hasattr(val, 'isoformat'):
            val = val.isoformat()
        if isinstance(val, Decimal):
            val = int(val) if val == int(val) else float(val)
        d[col] = val
    return d


def _fetch_all(cur):
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    return [_row_to_dict(columns, row) for row in rows]


# ═══ 공통: 분류 드롭다운 ═══
def fetch_goods_higher(conn, h_id, s_id, shop_id):
    sql = """
    SELECT gdh_id, gdh_nm, sort_no
    FROM goods_higher WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ?
      AND shop_id = ISNULL(?, 'ALL')
      AND ISNULL(live_yn, 'Y') = 'Y'
    ORDER BY sort_no, gdh_nm, gdh_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _fetch_all(cur)


def fetch_goods_major(conn, h_id, s_id, shop_id, gdh_id):
    sql = """
    SELECT gdmj_id, gdmj_nm, sort_no
    FROM goods_major WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ?
      AND shop_id = ISNULL(?, 'ALL')
      AND gdh_id = CASE ISNULL(?, '') WHEN '' THEN gdh_id ELSE ? END
      AND ISNULL(live_yn, 'Y') = 'Y'
    ORDER BY sort_no, gdmj_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, gdh_id, gdh_id))
    return _fetch_all(cur)


def fetch_goods_minor(conn, h_id, s_id, shop_id, gdmj_id):
    sql = """
    SELECT gdmr_id, gdmr_nm, sort_no
    FROM goods_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
      AND gdmj_id = CASE ISNULL(?, '') WHEN '' THEN gdmj_id ELSE ? END
      AND ISNULL(live_yn, 'Y') = 'Y'
      AND ISNULL(gdmr_bsn_yn, 'Y') = 'Y'
    ORDER BY sort_no, gdmr_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, gdmj_id, gdmj_id))
    return _fetch_all(cur)


# ═══ 탭1: 상품 분석 ═══
def fetch_tab1_gd(conn, h_id, s_id, shop_id, fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id):
    shop_frag, shop_params = build_shop_seek_filter(conn, h_id, s_id, shop_id, "stt_bsn_gd.shop_id")
    sql = f"""
    SELECT
        stt_bsn_gd.GD_ID AS gd_id,
        ISNULL(goods.gdmr_id, '') AS gdmr_id,
        ISNULL(goods_minor.gdmj_id, '') AS gdmj_id,
        ISNULL(goods_major.gdh_id, '') AS gdh_id,
        ISNULL(goods_minor.gdmr_nm, '') AS gdmr_nm,
        ISNULL(goods_minor.sort_no, '') AS gdmr_sort_no,
        ISNULL(goods.gd_nm, '미등록 상품') AS gd_nm,
        ISNULL(goods.gd_uc, 0) AS gd_uc,
        ISNULL(goods.gd_barcode, '') AS gd_barcode,
        ISNULL(goods.gd_kr_nm,'') AS goods_gd_kr_nm, ISNULL(goods.gd_unit_nm,'') AS goods_gd_unit_nm, ISNULL(goods.gd_keep_desc,'') AS goods_gd_keep_desc, ISNULL(goods.gd_origin_nm,'') AS goods_gd_origin_nm, ISNULL(goods.gd_region_nm,'') AS goods_gd_region_nm, ISNULL(goods.gd_region_dtl_nm,'') AS goods_gd_region_dtl_nm,   -- PB 칸 (2026-10-26)
        COUNT(bsn_dt) AS bsn_cnt_dt,
        (SUM(stt_bsn_gd.SBG_REAL_AMT) - SUM(stt_bsn_gd.SBG_DST_AMT)) AS cal_sbg_real_amt,
        SUM(stt_bsn_gd.SBG_ODR_NUM) AS sbg_odr_num,
        SUM(stt_bsn_gd.SBG_CCL_NUM) AS sbg_ccl_num,
        SUM(stt_bsn_gd.SBG_REAL_QTY) AS sbg_real_qty,
        AVG(stt_bsn_gd.SBG_REAL_UC) AS sbg_real_uc,
        SUM(stt_bsn_gd.SBG_AMT) AS sbg_amt,
        SUM(stt_bsn_gd.SBG_CCL_AMT) AS sbg_ccl_amt,
        SUM(stt_bsn_gd.SBG_GD_DST_AMT) AS sbg_gd_dst_amt,
        SUM(stt_bsn_gd.SBG_DST_AMT) AS sbg_dst_amt,
        SUM(stt_bsn_gd.SBG_REAL_AMT) AS sbg_real_amt,
        SUM(stt_bsn_gd.SBG_APL_VOS_AMT) AS sbg_apl_vos_amt,
        SUM(stt_bsn_gd.SBG_APL_TAX_AMT) AS sbg_apl_tax_amt,
        SUM(stt_bsn_gd.SBG_SHOP_AMT) AS sbg_shop_amt,
        SUM(stt_bsn_gd.SBG_PKG_AMT) AS sbg_pkg_amt,
        SUM(stt_bsn_gd.SBG_SHOP_QTY) AS sbg_shop_qty,
        SUM(stt_bsn_gd.SBG_PKG_QTY) AS sbg_pkg_qty,
        SUM(stt_bsn_gd.SBG_CRT_AMT) AS sbg_crt_amt,
        SUM(stt_bsn_gd.SBG_CASH_AMT) AS sbg_cash_amt,
        SUM(stt_bsn_gd.SBG_RTN_QTY) AS sbg_rtn_qty,
        SUM(stt_bsn_gd.SBG_RTN_AMT) AS sbg_rtn_amt,
        SUM(stt_bsn_gd.SBG_BGG_QTY) AS sbg_bgg_qty,
        SUM(stt_bsn_gd.SBG_BGG_AMT) AS sbg_bgg_amt
    FROM stt_bsn_gd WITH(NOLOCK)
    JOIN shop WITH(NOLOCK)
        ON stt_bsn_gd.h_id = shop.h_id AND stt_bsn_gd.s_id = shop.s_id
        AND stt_bsn_gd.shop_id = shop.shop_id
    LEFT OUTER JOIN goods WITH(NOLOCK)
        ON goods.h_id = shop.h_id AND goods.s_id = shop.s_id
        AND goods.shop_id = (CASE ISNULL(GOODS_REPORT_ST,'S') WHEN 'S' THEN stt_bsn_gd.shop_id ELSE 'ALL' END)
        AND stt_bsn_gd.gd_id = goods.gd_id
        AND ISNULL(goods.gdmr_id,'') = CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods.gdmr_id,'') ELSE ? END
    LEFT OUTER JOIN goods_minor WITH(NOLOCK)
        ON goods_minor.h_id = goods.h_id AND goods_minor.s_id = goods.s_id
        AND goods_minor.shop_id = goods.shop_id AND goods_minor.gdmr_id = goods.gdmr_id
        AND ISNULL(goods_minor.gdmj_id,'') = CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods_minor.gdmj_id,'') ELSE ? END
    LEFT OUTER JOIN goods_major WITH(NOLOCK)
        ON goods_major.h_id = goods_minor.h_id AND goods_major.s_id = goods_minor.s_id
        AND goods_major.shop_id = goods_minor.shop_id AND goods_major.gdmj_id = goods_minor.gdmj_id
        AND ISNULL(goods_major.gdh_id,'') = CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods_major.gdh_id,'') ELSE ? END
    WHERE stt_bsn_gd.h_id = ? AND stt_bsn_gd.s_id = ?
      {shop_frag}
      AND stt_bsn_gd.bsn_dt BETWEEN ? AND ?
    GROUP BY stt_bsn_gd.GD_ID, ISNULL(goods.gdmr_id,''), ISNULL(goods_minor.gdmj_id,''),
        ISNULL(goods_major.gdh_id,''), ISNULL(goods_minor.gdmr_nm,''), ISNULL(goods_minor.sort_no,''),
        ISNULL(goods.gd_nm,'미등록 상품'), ISNULL(goods.gd_uc,0), ISNULL(goods.gd_barcode,''),
        ISNULL(goods.gd_kr_nm,''), ISNULL(goods.gd_unit_nm,''), ISNULL(goods.gd_keep_desc,''), ISNULL(goods.gd_origin_nm,''), ISNULL(goods.gd_region_nm,''), ISNULL(goods.gd_region_dtl_nm,'')
    ORDER BY gdmr_nm, gdmr_sort_no, gd_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (gdmr_id, gdmr_id, gdmj_id, gdmj_id, gdh_id, gdh_id,
                      h_id, s_id, *shop_params, fm_dt, to_dt))
    return _fetch_all(cur)


# ═══ 탭2: 소분류 ═══
def fetch_tab2_gdmr(conn, h_id, s_id, shop_id, fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id):
    shop_frag, shop_params = build_shop_seek_filter(conn, h_id, s_id, shop_id, "stt_bsn_gd.shop_id")
    sql = f"""
    SELECT
        ISNULL(goods_minor.gdmr_id,'') AS gdmr_id, ISNULL(goods_minor.gdmr_nm,'') AS gdmr_nm,
        ISNULL(goods_minor.sort_no,'') AS gdmr_sort_no,
        ISNULL(goods_major.gdmj_nm,'') AS gdmj_nm, ISNULL(goods_major.gdmj_id,'') AS gdmj_id,
        ISNULL(goods_major.sort_no,'') AS gdmj_sort_no,
        COUNT(bsn_dt) AS bsn_cnt_dt,
        SUM(stt_bsn_gd.SBG_ODR_NUM) AS sbg_odr_num, SUM(stt_bsn_gd.SBG_CCL_NUM) AS sbg_ccl_num,
        SUM(stt_bsn_gd.SBG_REAL_QTY) AS sbg_real_qty, AVG(stt_bsn_gd.SBG_REAL_UC) AS sbg_real_uc,
        SUM(stt_bsn_gd.SBG_AMT) AS sbg_amt, SUM(stt_bsn_gd.SBG_CCL_AMT) AS sbg_ccl_amt,
        SUM(stt_bsn_gd.SBG_GD_DST_AMT) AS sbg_gd_dst_amt, SUM(stt_bsn_gd.SBG_DST_AMT) AS sbg_dst_amt,
        SUM(stt_bsn_gd.SBG_REAL_AMT) AS sbg_real_amt,
        SUM(stt_bsn_gd.SBG_APL_VOS_AMT) AS sbg_apl_vos_amt, SUM(stt_bsn_gd.SBG_APL_TAX_AMT) AS sbg_apl_tax_amt,
        (SUM(stt_bsn_gd.SBG_REAL_AMT) - SUM(stt_bsn_gd.SBG_DST_AMT)) AS cal_real_amt
    FROM stt_bsn_gd WITH(NOLOCK)
    JOIN shop WITH(NOLOCK) ON stt_bsn_gd.h_id=shop.h_id AND stt_bsn_gd.s_id=shop.s_id AND stt_bsn_gd.shop_id=shop.shop_id
    LEFT OUTER JOIN goods WITH(NOLOCK) ON goods.h_id=? AND goods.s_id=?
        AND goods.shop_id=(CASE ISNULL(dn_goods_minor,'S') WHEN 'S' THEN stt_bsn_gd.shop_id ELSE 'ALL' END)
        AND stt_bsn_gd.gd_id=goods.gd_id
        AND ISNULL(goods.gdmr_id,'')=CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods.gdmr_id,'') ELSE ? END
    LEFT OUTER JOIN goods_minor WITH(NOLOCK) ON goods_minor.h_id=goods.h_id AND goods_minor.s_id=goods.s_id
        AND goods_minor.shop_id=goods.shop_id AND goods_minor.gdmr_id=goods.gdmr_id
        AND ISNULL(goods_minor.gdmj_id,'')=CASE ISNULL(?,'') WHEN '' THEN goods_minor.gdmj_id ELSE ? END
    LEFT OUTER JOIN goods_major WITH(NOLOCK) ON goods_major.h_id=goods_minor.h_id AND goods_major.s_id=goods_minor.s_id
        AND goods_major.shop_id=goods_minor.shop_id AND goods_major.gdmj_id=goods_minor.gdmj_id
        AND ISNULL(goods_major.gdh_id,'')=CASE ISNULL(?,'') WHEN '' THEN goods_major.gdh_id ELSE ? END
    WHERE stt_bsn_gd.h_id=? AND stt_bsn_gd.s_id=?
      {shop_frag}
      AND stt_bsn_gd.bsn_dt BETWEEN ? AND ?
    GROUP BY ISNULL(goods_minor.gdmr_id,''), ISNULL(goods_minor.gdmr_nm,''), ISNULL(goods_minor.sort_no,''),
        ISNULL(goods_major.gdmj_nm,''), ISNULL(goods_major.gdmj_id,''), ISNULL(goods_major.sort_no,'')
    ORDER BY gdmj_sort_no, gdmj_nm, gdmr_sort_no, gdmr_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, gdmr_id, gdmr_id, gdmj_id, gdmj_id, gdh_id, gdh_id,
                      h_id, s_id, *shop_params, fm_dt, to_dt))
    return _fetch_all(cur)


# ═══ 탭2: 중분류 ═══
def fetch_tab2_gdmj(conn, h_id, s_id, shop_id, fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id):
    shop_frag, shop_params = build_shop_seek_filter(conn, h_id, s_id, shop_id, "stt_bsn_gd.shop_id")
    sql = f"""
    SELECT ISNULL(goods_major.gdmj_id,'') AS gdmj_id, ISNULL(goods_major.gdmj_nm,'') AS gdmj_nm,
        ISNULL(goods_major.sort_no,'') AS sort_no, COUNT(bsn_dt) AS bsn_cnt_dt,
        SUM(stt_bsn_gd.SBG_ODR_NUM) AS sbg_odr_num, SUM(stt_bsn_gd.SBG_CCL_NUM) AS sbg_ccl_num,
        SUM(stt_bsn_gd.SBG_REAL_QTY) AS sbg_real_qty, AVG(stt_bsn_gd.SBG_REAL_UC) AS sbg_real_uc,
        SUM(stt_bsn_gd.SBG_AMT) AS sbg_amt, SUM(stt_bsn_gd.SBG_CCL_AMT) AS sbg_ccl_amt,
        SUM(stt_bsn_gd.SBG_GD_DST_AMT) AS sbg_gd_dst_amt, SUM(stt_bsn_gd.SBG_DST_AMT) AS sbg_dst_amt,
        SUM(stt_bsn_gd.SBG_REAL_AMT) AS sbg_real_amt,
        SUM(stt_bsn_gd.SBG_APL_VOS_AMT) AS sbg_apl_vos_amt, SUM(stt_bsn_gd.SBG_APL_TAX_AMT) AS sbg_apl_tax_amt,
        (SUM(stt_bsn_gd.SBG_REAL_AMT)-SUM(stt_bsn_gd.SBG_DST_AMT)) AS cal_real_amt
    FROM stt_bsn_gd WITH(NOLOCK)
    JOIN shop WITH(NOLOCK) ON stt_bsn_gd.h_id=shop.h_id AND stt_bsn_gd.s_id=shop.s_id AND stt_bsn_gd.shop_id=shop.shop_id
    LEFT OUTER JOIN goods WITH(NOLOCK) ON goods.h_id=? AND goods.s_id=?
        AND goods.shop_id=(CASE ISNULL(GOODS_REPORT_ST,'S') WHEN 'S' THEN stt_bsn_gd.shop_id ELSE 'ALL' END)
        AND stt_bsn_gd.gd_id=goods.gd_id
        AND ISNULL(goods.gdmr_id,'')=CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods.gdmr_id,'') ELSE ? END
    LEFT OUTER JOIN goods_minor WITH(NOLOCK) ON goods_minor.h_id=goods.h_id AND goods_minor.s_id=goods.s_id
        AND goods_minor.shop_id=goods.shop_id AND goods_minor.gdmr_id=goods.gdmr_id
        AND ISNULL(goods_minor.gdmj_id,'')=CASE ISNULL(?,'') WHEN '' THEN goods_minor.gdmj_id ELSE ? END
    LEFT OUTER JOIN goods_major WITH(NOLOCK) ON goods_major.h_id=goods_minor.h_id AND goods_major.s_id=goods_minor.s_id
        AND goods_major.shop_id=goods_minor.shop_id AND goods_major.gdmj_id=goods_minor.gdmj_id
        AND ISNULL(goods_major.gdh_id,'')=CASE ISNULL(?,'') WHEN '' THEN goods_major.gdh_id ELSE ? END
    WHERE stt_bsn_gd.h_id=? AND stt_bsn_gd.s_id=?
      {shop_frag}
      AND stt_bsn_gd.bsn_dt BETWEEN ? AND ?
    GROUP BY ISNULL(goods_major.gdmj_id,''), ISNULL(goods_major.gdmj_nm,''), ISNULL(goods_major.sort_no,'')
    ORDER BY sort_no, gdmj_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, gdmr_id, gdmr_id, gdmj_id, gdmj_id, gdh_id, gdh_id,
                      h_id, s_id, *shop_params, fm_dt, to_dt))
    return _fetch_all(cur)


# ═══ 탭2: 대분류 ═══
def fetch_tab2_gdh(conn, h_id, s_id, shop_id, fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id):
    shop_frag, shop_params = build_shop_seek_filter(conn, h_id, s_id, shop_id, "stt_bsn_gd.shop_id")
    sql = f"""
    SELECT ISNULL(goods_higher.gdh_id,'') AS gdh_id, ISNULL(goods_higher.gdh_nm,'') AS gdh_nm,
        ISNULL(goods_higher.sort_no,'') AS sort_no, COUNT(bsn_dt) AS bsn_cnt_dt,
        SUM(stt_bsn_gd.SBG_ODR_NUM) AS sbg_odr_num, SUM(stt_bsn_gd.SBG_CCL_NUM) AS sbg_ccl_num,
        SUM(stt_bsn_gd.SBG_REAL_QTY) AS sbg_real_qty, AVG(stt_bsn_gd.SBG_REAL_UC) AS sbg_real_uc,
        SUM(stt_bsn_gd.SBG_AMT) AS sbg_amt, SUM(stt_bsn_gd.SBG_CCL_AMT) AS sbg_ccl_amt,
        SUM(stt_bsn_gd.SBG_GD_DST_AMT) AS sbg_gd_dst_amt, SUM(stt_bsn_gd.SBG_DST_AMT) AS sbg_dst_amt,
        SUM(stt_bsn_gd.SBG_REAL_AMT) AS sbg_real_amt,
        SUM(stt_bsn_gd.SBG_APL_VOS_AMT) AS sbg_apl_vos_amt, SUM(stt_bsn_gd.SBG_APL_TAX_AMT) AS sbg_apl_tax_amt,
        (SUM(stt_bsn_gd.SBG_REAL_AMT)-SUM(stt_bsn_gd.SBG_DST_AMT)) AS cal_real_amt
    FROM stt_bsn_gd WITH(NOLOCK)
    JOIN shop WITH(NOLOCK) ON stt_bsn_gd.h_id=shop.h_id AND stt_bsn_gd.s_id=shop.s_id AND stt_bsn_gd.shop_id=shop.shop_id
    LEFT OUTER JOIN goods WITH(NOLOCK) ON goods.h_id=? AND goods.s_id=?
        AND goods.shop_id=(CASE ISNULL(GOODS_REPORT_ST,'S') WHEN 'S' THEN stt_bsn_gd.shop_id ELSE 'ALL' END)
        AND stt_bsn_gd.gd_id=goods.gd_id
        AND ISNULL(goods.gdmr_id,'')=CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods.gdmr_id,'') ELSE ? END
    LEFT OUTER JOIN goods_minor WITH(NOLOCK) ON goods_minor.h_id=goods.h_id AND goods_minor.s_id=goods.s_id
        AND goods_minor.shop_id=goods.shop_id AND goods_minor.gdmr_id=goods.gdmr_id
        AND ISNULL(goods_minor.gdmj_id,'')=CASE ISNULL(?,'') WHEN '' THEN goods_minor.gdmj_id ELSE ? END
    LEFT OUTER JOIN goods_major WITH(NOLOCK) ON goods_major.h_id=goods_minor.h_id AND goods_major.s_id=goods_minor.s_id
        AND goods_major.shop_id=goods_minor.shop_id AND goods_major.gdmj_id=goods_minor.gdmj_id
        AND ISNULL(goods_major.gdh_id,'')=CASE ISNULL(?,'') WHEN '' THEN goods_major.gdh_id ELSE ? END
    LEFT OUTER JOIN goods_higher WITH(NOLOCK) ON goods_major.h_id=goods_higher.h_id AND goods_major.s_id=goods_higher.s_id
        AND goods_major.shop_id=goods_higher.shop_id AND goods_major.gdh_id=goods_higher.gdh_id
    WHERE stt_bsn_gd.h_id=? AND stt_bsn_gd.s_id=?
      {shop_frag}
      AND stt_bsn_gd.bsn_dt BETWEEN ? AND ?
    GROUP BY ISNULL(goods_higher.gdh_id,''), ISNULL(goods_higher.gdh_nm,''), ISNULL(goods_higher.sort_no,'')
    ORDER BY sort_no, gdh_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, gdmr_id, gdmr_id, gdmj_id, gdmj_id, gdh_id, gdh_id,
                      h_id, s_id, *shop_params, fm_dt, to_dt))
    return _fetch_all(cur)


# ═══ 탭2: 매장별 ═══
def fetch_tab2_gdmr_shop(conn, h_id, s_id, shop_id, fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id):
    shop_frag, shop_params = build_shop_seek_filter(conn, h_id, s_id, shop_id, "stt_bsn_gd.shop_id")
    sql = f"""
    SELECT shop_nm AS shop_shop_nm, ISNULL(shop.sort_no,0) AS shop_sort_no,
        ISNULL(goods_major.gdmj_nm,'') AS gdmj_nm, ISNULL(goods_major.gdmj_id,'') AS gdmj_id,
        ISNULL(goods_major.sort_no,'') AS gdmj_sort_no,
        ISNULL(goods_higher.gdh_nm,'') AS gdh_nm, ISNULL(goods_higher.gdh_id,'') AS gdh_id,
        ISNULL(goods_higher.sort_no,'') AS gdh_sort_no,
        COUNT(bsn_dt) AS bsn_cnt_dt,
        SUM(stt_bsn_gd.SBG_ODR_NUM) AS sbg_odr_num, SUM(stt_bsn_gd.SBG_CCL_NUM) AS sbg_ccl_num,
        SUM(stt_bsn_gd.SBG_REAL_QTY) AS sbg_real_qty, AVG(stt_bsn_gd.SBG_REAL_UC) AS sbg_real_uc,
        SUM(stt_bsn_gd.SBG_AMT) AS sbg_amt, SUM(stt_bsn_gd.SBG_CCL_AMT) AS sbg_ccl_amt,
        SUM(stt_bsn_gd.SBG_GD_DST_AMT) AS sbg_gd_dst_amt, SUM(stt_bsn_gd.SBG_DST_AMT) AS sbg_dst_amt,
        SUM(stt_bsn_gd.SBG_REAL_AMT) AS sbg_real_amt,
        SUM(stt_bsn_gd.SBG_APL_VOS_AMT) AS sbg_apl_vos_amt, SUM(stt_bsn_gd.SBG_APL_TAX_AMT) AS sbg_apl_tax_amt,
        (SUM(stt_bsn_gd.SBG_REAL_AMT)-SUM(stt_bsn_gd.SBG_DST_AMT)) AS cal_real_amt
    FROM stt_bsn_gd WITH(NOLOCK)
    JOIN shop WITH(NOLOCK) ON stt_bsn_gd.h_id=shop.h_id AND stt_bsn_gd.s_id=shop.s_id AND stt_bsn_gd.shop_id=shop.shop_id
    LEFT OUTER JOIN goods WITH(NOLOCK) ON goods.h_id=? AND goods.s_id=?
        AND goods.shop_id=(CASE ISNULL(GOODS_REPORT_ST,'S') WHEN 'S' THEN stt_bsn_gd.shop_id ELSE 'ALL' END)
        AND stt_bsn_gd.gd_id=goods.gd_id
    LEFT OUTER JOIN goods_minor WITH(NOLOCK) ON goods_minor.h_id=goods.h_id AND goods_minor.s_id=goods.s_id
        AND goods_minor.shop_id=goods.shop_id AND goods_minor.gdmr_id=goods.gdmr_id
    LEFT OUTER JOIN goods_major WITH(NOLOCK) ON goods_major.h_id=goods_minor.h_id AND goods_major.s_id=goods_minor.s_id
        AND goods_major.shop_id=goods_minor.shop_id AND goods_major.gdmj_id=goods_minor.gdmj_id
    LEFT OUTER JOIN goods_higher WITH(NOLOCK) ON goods_major.h_id=goods_higher.h_id AND goods_major.s_id=goods_higher.s_id
        AND goods_major.shop_id=goods_higher.shop_id AND goods_major.gdh_id=goods_higher.gdh_id
    WHERE stt_bsn_gd.h_id=? AND stt_bsn_gd.s_id=?
      {shop_frag}
      AND stt_bsn_gd.bsn_dt BETWEEN ? AND ?
      AND ISNULL(goods.gdmr_id,'')=CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods.gdmr_id,'') ELSE ? END
      AND ISNULL(goods_minor.gdmj_id,'')=CASE ISNULL(?,'') WHEN '' THEN goods_minor.gdmj_id ELSE ? END
      AND ISNULL(goods_major.gdh_id,'')=CASE ISNULL(?,'') WHEN '' THEN goods_major.gdh_id ELSE ? END
    GROUP BY shop_nm, ISNULL(shop.sort_no,0),
        ISNULL(goods_major.gdmj_nm,''), ISNULL(goods_major.gdmj_id,''), ISNULL(goods_major.sort_no,''),
        ISNULL(goods_higher.gdh_nm,''), ISNULL(goods_higher.gdh_id,''), ISNULL(goods_higher.sort_no,'')
    ORDER BY shop_sort_no, shop_shop_nm, gdh_sort_no, gdh_nm, gdmj_sort_no, gdmj_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, h_id, s_id, *shop_params, fm_dt, to_dt,
                      gdmr_id, gdmr_id, gdmj_id, gdmj_id, gdh_id, gdh_id))
    return _fetch_all(cur)


# ═══ 탭3: 시간대 ═══
def fetch_tab3_tm(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    shop_frag, shop_params = build_shop_seek_filter(conn, h_id, s_id, shop_id, "bsn_gd.shop_id")
    sql = f"""
    SELECT LEFT(CONVERT(VARCHAR(20),bg_stt_dt,108),2) AS tm,
        bsn_gd.GD_ID AS gd_id, ISNULL(goods.gd_ref_id,'') AS gd_ref_id,
        ISNULL(goods.gdmr_id,'') AS gdmr_id, ISNULL(goods_minor.gdmj_id,'') AS gdmj_id,
        ISNULL(goods_minor.gdmr_nm,'') AS gdmr_nm, ISNULL(goods.gd_nm,'미등록 상품') AS gd_nm,
        SUM(bsn_gd.BG_QTY) AS bg_qty, SUM(bsn_gd.BG_UC) AS bg_uc,
        SUM(bsn_gd.BG_AMT) AS bg_amt, SUM(bsn_gd.BG_GD_DST_AMT) AS bg_gd_dst_amt,
        SUM(bsn_gd.BG_DST_AMT) AS bg_dst_amt, SUM(bsn_gd.BG_REAL_AMT) AS bg_real_amt,
        SUM(bsn_gd.BG_APL_VOS_AMT) AS bg_apl_vos_amt, SUM(bsn_gd.BG_APL_TAX_AMT) AS bg_apl_tax_amt
    FROM shop WITH(NOLOCK)
    JOIN bsn_gd WITH(NOLOCK) ON shop.h_id=bsn_gd.h_id AND shop.s_id=bsn_gd.s_id AND shop.shop_id=bsn_gd.shop_id
    LEFT OUTER JOIN goods WITH(NOLOCK) ON goods.h_id=? AND goods.s_id=?
        AND goods.shop_id=(CASE ISNULL(goods_report_st,'S') WHEN 'S' THEN shop.shop_id ELSE 'ALL' END)   -- PB d_stt_bsn_gd_tm (2026-10-26, 전에는 dn_goods)
        AND bsn_gd.gd_id=goods.gd_id
    LEFT OUTER JOIN goods_minor WITH(NOLOCK) ON goods_minor.h_id=goods.h_id AND goods_minor.s_id=goods.s_id
        AND goods_minor.shop_id=goods.shop_id AND goods_minor.gdmr_id=goods.gdmr_id
    WHERE bsn_gd.h_id=? AND bsn_gd.s_id=? {shop_frag}
      AND bsn_gd.bsn_dt BETWEEN ? AND ?
      AND bsn_gd.LIVE_YN='Y' AND bsn_gd.bg_odr_st<>'D' AND bsn_gd.bg_amt<>0
    GROUP BY LEFT(CONVERT(VARCHAR(20),bg_stt_dt,108),2), bsn_gd.GD_ID, ISNULL(goods.gd_ref_id,''),
        ISNULL(goods.gdmr_id,''), ISNULL(goods_minor.gdmj_id,''), ISNULL(goods_minor.gdmr_nm,''),
        ISNULL(goods.gd_nm,'미등록 상품')
    ORDER BY tm, bg_real_amt DESC
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, h_id, s_id, *shop_params, fm_dt, to_dt))
    return _fetch_all(cur)


# ═══ 탭4: 매장별 상품별 ═══
def fetch_tab4_shop(conn, h_id, s_id, shop_id, fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id):
    shop_frag, shop_params = build_shop_seek_filter(conn, h_id, s_id, shop_id, "stt_bsn_gd.shop_id")
    sql = f"""
    SELECT shop.shop_id AS shop_shop_id, shop.shop_nm AS shop_shop_nm, shop.sort_no AS shop_sort_no,
        stt_bsn_gd.GD_ID AS gd_id, ISNULL(goods.gdmr_id,'') AS gdmr_id,
        ISNULL(goods_minor.gdmr_nm,'') AS gdmr_nm, ISNULL(goods_minor.sort_no,'') AS gdmr_sort_no,
        ISNULL(goods.gd_nm,'미등록 상품') AS gd_nm, COUNT(bsn_dt) AS bsn_cnt_dt,
        ISNULL(goods.gd_kr_nm,'') AS goods_gd_kr_nm, ISNULL(goods.gd_unit_nm,'') AS goods_gd_unit_nm, ISNULL(goods.gd_keep_desc,'') AS goods_gd_keep_desc, ISNULL(goods.gd_origin_nm,'') AS goods_gd_origin_nm, ISNULL(goods.gd_region_nm,'') AS goods_gd_region_nm, ISNULL(goods.gd_region_dtl_nm,'') AS goods_gd_region_dtl_nm,
        SUM(stt_bsn_gd.SBG_ODR_NUM) AS sbg_odr_num, SUM(stt_bsn_gd.SBG_CCL_NUM) AS sbg_ccl_num,
        SUM(stt_bsn_gd.SBG_REAL_QTY) AS sbg_real_qty, AVG(stt_bsn_gd.SBG_REAL_UC) AS sbg_real_uc,
        SUM(stt_bsn_gd.SBG_AMT) AS sbg_amt, SUM(stt_bsn_gd.SBG_CCL_AMT) AS sbg_ccl_amt,
        SUM(stt_bsn_gd.SBG_GD_DST_AMT) AS sbg_gd_dst_amt, SUM(stt_bsn_gd.SBG_DST_AMT) AS sbg_dst_amt,
        SUM(stt_bsn_gd.SBG_REAL_AMT) AS sbg_real_amt,
        SUM(stt_bsn_gd.SBG_APL_VOS_AMT) AS sbg_apl_vos_amt, SUM(stt_bsn_gd.SBG_APL_TAX_AMT) AS sbg_apl_tax_amt,
        SUM(stt_bsn_gd.SBG_SHOP_AMT) AS sbg_shop_amt, SUM(stt_bsn_gd.SBG_PKG_AMT) AS sbg_pkg_amt,
        SUM(stt_bsn_gd.SBG_DLR_AMT) AS sbg_dlr_amt,
        SUM(stt_bsn_gd.SBG_SHOP_QTY) AS sbg_shop_qty, SUM(stt_bsn_gd.SBG_PKG_QTY) AS sbg_pkg_qty,
        SUM(stt_bsn_gd.SBG_DLR_QTY) AS sbg_dlr_qty,
        SUM(stt_bsn_gd.SBG_RTN_QTY) AS sbg_rtn_qty, SUM(stt_bsn_gd.SBG_RTN_AMT) AS sbg_rtn_amt,
        (SUM(stt_bsn_gd.SBG_REAL_AMT)-SUM(stt_bsn_gd.SBG_DST_AMT)) AS cal_real_amt
    FROM stt_bsn_gd WITH(NOLOCK)
    JOIN shop WITH(NOLOCK) ON stt_bsn_gd.h_id=shop.h_id AND stt_bsn_gd.s_id=shop.s_id AND stt_bsn_gd.shop_id=shop.shop_id
    LEFT OUTER JOIN goods WITH(NOLOCK) ON goods.h_id=shop.h_id AND goods.s_id=shop.s_id
        AND goods.shop_id=(CASE ISNULL(GOODS_REPORT_ST,'S') WHEN 'S' THEN shop.shop_id ELSE 'ALL' END)
        AND stt_bsn_gd.gd_id=goods.gd_id
    LEFT OUTER JOIN goods_minor WITH(NOLOCK) ON goods_minor.h_id=shop.h_id AND goods_minor.s_id=shop.s_id
        AND goods_minor.shop_id=shop.shop_id AND goods_minor.gdmr_id=goods.gdmr_id
    LEFT OUTER JOIN goods_major WITH(NOLOCK) ON goods_major.h_id=shop.h_id AND goods_major.s_id=shop.s_id
        AND goods_major.shop_id=shop.shop_id AND goods_major.gdmj_id=goods_minor.gdmj_id
    WHERE stt_bsn_gd.h_id=? AND stt_bsn_gd.s_id=?
      {shop_frag}
      AND stt_bsn_gd.bsn_dt BETWEEN ? AND ?
      AND ISNULL(goods_major.gdh_id,'')=CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods_major.gdh_id,'') ELSE ? END
      AND ISNULL(goods_minor.gdmj_id,'')=CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods_minor.gdmj_id,'') ELSE ? END
      AND ISNULL(goods.gdmr_id,'')=CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods.gdmr_id,'') ELSE ? END
    GROUP BY shop.shop_id, shop.shop_nm, shop.sort_no, stt_bsn_gd.GD_ID,
        ISNULL(goods.gdmr_id,''), ISNULL(goods_minor.gdmr_nm,''), ISNULL(goods_minor.sort_no,''),
        ISNULL(goods.gd_nm,'미등록 상품'), ISNULL(goods.gd_kr_nm,''), ISNULL(goods.gd_unit_nm,''), ISNULL(goods.gd_keep_desc,''), ISNULL(goods.gd_origin_nm,''), ISNULL(goods.gd_region_nm,''), ISNULL(goods.gd_region_dtl_nm,'')
    ORDER BY shop_sort_no, shop_shop_nm, gdmr_sort_no, gdmr_nm, gd_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, *shop_params, fm_dt, to_dt,
                      gdh_id, gdh_id, gdmj_id, gdmj_id, gdmr_id, gdmr_id))
    return _fetch_all(cur)


# ═══ 탭4: 매장별 일자별 ═══
def fetch_tab4_shop_day(conn, h_id, s_id, shop_id, fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id):
    shop_frag, shop_params = build_shop_seek_filter(conn, h_id, s_id, shop_id, "stt_bsn_gd.shop_id")
    sql = f"""
    SELECT shop.shop_id AS shop_shop_id, shop.shop_nm AS shop_shop_nm, shop.sort_no AS shop_sort_no,
        stt_bsn_gd.GD_ID AS gd_id, ISNULL(goods.gdmr_id,'') AS gdmr_id,
        ISNULL(goods_minor.gdmr_nm,'') AS gdmr_nm, ISNULL(goods_minor.sort_no,'') AS gdmr_sort_no,
        ISNULL(goods.gd_nm,'미등록 상품') AS gd_nm, bsn_dt,
        ISNULL(goods.gd_kr_nm,'') AS goods_gd_kr_nm, ISNULL(goods.gd_unit_nm,'') AS goods_gd_unit_nm, ISNULL(goods.gd_keep_desc,'') AS goods_gd_keep_desc, ISNULL(goods.gd_origin_nm,'') AS goods_gd_origin_nm, ISNULL(goods.gd_region_nm,'') AS goods_gd_region_nm, ISNULL(goods.gd_region_dtl_nm,'') AS goods_gd_region_dtl_nm,
        SUM(stt_bsn_gd.SBG_ODR_NUM) AS sbg_odr_num, SUM(stt_bsn_gd.SBG_CCL_NUM) AS sbg_ccl_num,
        SUM(stt_bsn_gd.SBG_REAL_QTY) AS sbg_real_qty, AVG(stt_bsn_gd.SBG_REAL_UC) AS sbg_real_uc,
        SUM(stt_bsn_gd.SBG_AMT) AS sbg_amt, SUM(stt_bsn_gd.SBG_CCL_AMT) AS sbg_ccl_amt,
        SUM(stt_bsn_gd.SBG_GD_DST_AMT) AS sbg_gd_dst_amt, SUM(stt_bsn_gd.SBG_DST_AMT) AS sbg_dst_amt,
        SUM(stt_bsn_gd.SBG_REAL_AMT) AS sbg_real_amt,
        SUM(stt_bsn_gd.SBG_APL_VOS_AMT) AS sbg_apl_vos_amt, SUM(stt_bsn_gd.SBG_APL_TAX_AMT) AS sbg_apl_tax_amt,
        SUM(stt_bsn_gd.SBG_SHOP_AMT) AS sbg_shop_amt, SUM(stt_bsn_gd.SBG_PKG_AMT) AS sbg_pkg_amt,
        SUM(stt_bsn_gd.SBG_SHOP_QTY) AS sbg_shop_qty, SUM(stt_bsn_gd.SBG_PKG_QTY) AS sbg_pkg_qty,
        SUM(stt_bsn_gd.SBG_RTN_QTY) AS sbg_rtn_qty, SUM(stt_bsn_gd.SBG_RTN_AMT) AS sbg_rtn_amt,
        (SUM(stt_bsn_gd.SBG_REAL_AMT)-SUM(stt_bsn_gd.SBG_DST_AMT)) AS cal_real_amt
    FROM stt_bsn_gd WITH(NOLOCK)
    JOIN shop WITH(NOLOCK) ON stt_bsn_gd.h_id=shop.h_id AND stt_bsn_gd.s_id=shop.s_id AND stt_bsn_gd.shop_id=shop.shop_id
    LEFT OUTER JOIN goods WITH(NOLOCK) ON goods.h_id=shop.h_id AND goods.s_id=shop.s_id
        AND goods.shop_id=(CASE ISNULL(GOODS_REPORT_ST,'S') WHEN 'S' THEN shop.shop_id ELSE 'ALL' END)
        AND stt_bsn_gd.gd_id=goods.gd_id
    LEFT OUTER JOIN goods_minor WITH(NOLOCK) ON goods_minor.h_id=shop.h_id AND goods_minor.s_id=shop.s_id
        AND goods_minor.shop_id=shop.shop_id AND goods_minor.gdmr_id=goods.gdmr_id
    LEFT OUTER JOIN goods_major WITH(NOLOCK) ON goods_major.h_id=shop.h_id AND goods_major.s_id=shop.s_id
        AND goods_major.shop_id=shop.shop_id AND goods_major.gdmj_id=goods_minor.gdmj_id
    WHERE stt_bsn_gd.h_id=? AND stt_bsn_gd.s_id=?
      {shop_frag}
      AND stt_bsn_gd.bsn_dt BETWEEN ? AND ?
      AND ISNULL(goods_major.gdh_id,'')=CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods_major.gdh_id,'') ELSE ? END
      AND ISNULL(goods_minor.gdmj_id,'')=CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods_minor.gdmj_id,'') ELSE ? END
      AND ISNULL(goods.gdmr_id,'')=CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods.gdmr_id,'') ELSE ? END
    GROUP BY bsn_dt, shop.shop_id, shop.shop_nm, shop.sort_no, stt_bsn_gd.GD_ID,
        ISNULL(goods.gdmr_id,''), ISNULL(goods_minor.gdmr_nm,''), ISNULL(goods_minor.sort_no,''),
        ISNULL(goods.gd_nm,'미등록 상품'), ISNULL(goods.gd_kr_nm,''), ISNULL(goods.gd_unit_nm,''), ISNULL(goods.gd_keep_desc,''), ISNULL(goods.gd_origin_nm,''), ISNULL(goods.gd_region_nm,''), ISNULL(goods.gd_region_dtl_nm,'')
    ORDER BY bsn_dt, shop_sort_no, shop_shop_nm, gdmr_sort_no, gdmr_nm, gd_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, *shop_params, fm_dt, to_dt,
                      gdh_id, gdh_id, gdmj_id, gdmj_id, gdmr_id, gdmr_id))
    return _fetch_all(cur)


# ═══ 탭5: 세트상품 (정렬: gdh_id→gdmj_id→gdmr_sort_no→gdmr_nm→gd_nm→gds_id) ═══
def fetch_tab5_gds(conn, h_id, s_id, shop_id, fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id):
    shop_frag_a, shop_params = build_shop_seek_filter(conn, h_id, s_id, shop_id, "stt_bsn_gd.shop_id")
    shop_frag_b, _ = build_shop_seek_filter(conn, h_id, s_id, shop_id, "BGG.shop_id")
    sql = f"""
    SELECT * FROM (
        SELECT stt_bsn_gd.h_id, stt_bsn_gd.s_id,
            stt_bsn_gd.GD_ID AS gd_id, ISNULL(goods.gdmr_id,'') AS gdmr_id,
            ISNULL(goods_minor.gdmj_id,'') AS gdmj_id, ISNULL(goods_major.gdh_id,'') AS gdh_id,
            ISNULL(goods_minor.gdmr_nm,'') AS gdmr_nm, ISNULL(goods_minor.sort_no,'') AS gdmr_sort_no,
            ISNULL(goods.gd_nm,'미등록 상품') AS gd_nm, ISNULL(goods.gd_uc,0) AS gd_uc,
            COUNT(stt_bsn_gd.bsn_dt) AS bsn_cnt_dt,
            (SUM(stt_bsn_gd.SBG_REAL_AMT)-SUM(stt_bsn_gd.SBG_DST_AMT)) AS cal_sbg_real_amt,
            SUM(stt_bsn_gd.SBG_REAL_QTY) AS sbg_real_qty,
            SUM(stt_bsn_gd.SBG_AMT) AS sbg_amt, SUM(stt_bsn_gd.SBG_CCL_AMT) AS sbg_ccl_amt,
            SUM(stt_bsn_gd.SBG_GD_DST_AMT) AS sbg_gd_dst_amt, SUM(stt_bsn_gd.SBG_DST_AMT) AS sbg_dst_amt,
            SUM(stt_bsn_gd.SBG_REAL_AMT) AS sbg_real_amt,
            SUM(stt_bsn_gd.SBG_BGG_QTY) AS sbg_bgg_qty, SUM(stt_bsn_gd.SBG_BGG_AMT) AS sbg_bgg_amt,
            SUM(stt_bsn_gd.SBG_RTN_QTY) AS sbg_rtn_qty, SUM(stt_bsn_gd.SBG_RTN_AMT) AS sbg_rtn_amt
        FROM stt_bsn_gd WITH(NOLOCK)
        JOIN shop WITH(NOLOCK) ON stt_bsn_gd.h_id=shop.h_id AND stt_bsn_gd.s_id=shop.s_id AND stt_bsn_gd.shop_id=shop.shop_id
        LEFT OUTER JOIN goods WITH(NOLOCK) ON goods.h_id=? AND goods.s_id=?
            AND goods.shop_id=(CASE ISNULL(GOODS_REPORT_ST,'S') WHEN 'S' THEN stt_bsn_gd.shop_id ELSE 'ALL' END)
            AND stt_bsn_gd.gd_id=goods.gd_id
        LEFT OUTER JOIN goods_minor WITH(NOLOCK) ON goods_minor.h_id=goods.h_id AND goods_minor.s_id=goods.s_id
            AND goods_minor.shop_id=goods.shop_id AND goods_minor.gdmr_id=goods.gdmr_id
        LEFT OUTER JOIN goods_major WITH(NOLOCK) ON goods_major.h_id=goods_minor.h_id AND goods_major.s_id=goods_minor.s_id
            AND goods_major.shop_id=goods_minor.shop_id AND goods_major.gdmj_id=goods_minor.gdmj_id
        LEFT OUTER JOIN goods_higher WITH(NOLOCK) ON goods_major.h_id=goods_higher.h_id AND goods_major.s_id=goods_higher.s_id
            AND goods_major.shop_id=goods_higher.shop_id AND goods_major.gdh_id=goods_higher.gdh_id
        WHERE stt_bsn_gd.h_id=? AND stt_bsn_gd.s_id=?
          {shop_frag_a}
          AND stt_bsn_gd.bsn_dt BETWEEN ? AND ?
          AND ISNULL(goods.gdmr_id,'')=CASE ISNULL(?,'') WHEN '' THEN ISNULL(goods.gdmr_id,'') ELSE ? END
          AND ISNULL(goods_minor.gdmj_id,'')=CASE ISNULL(?,'') WHEN '' THEN goods_minor.gdmj_id ELSE ? END
          AND ISNULL(goods_major.gdh_id,'')=CASE ISNULL(?,'') WHEN '' THEN goods_major.gdh_id ELSE ? END
        GROUP BY stt_bsn_gd.h_id, stt_bsn_gd.s_id, stt_bsn_gd.GD_ID,
            ISNULL(goods.gdmr_id,''), ISNULL(goods_minor.gdmj_id,''), ISNULL(goods_major.gdh_id,''),
            ISNULL(goods_minor.gdmr_nm,''), ISNULL(goods_minor.sort_no,''),
            ISNULL(goods.gd_nm,'미등록 상품'), ISNULL(goods.gd_uc,0), ISNULL(goods.gd_barcode,'')
        -- 옵션류 상품(HOT/ICED/샷추가 등)은 다른 상품의 옵션으로만 쓰여도 stt_bsn_gd에
        -- 자기 행이 생기지만 직접 판매수량(SBG_REAL_QTY)은 0 → 세트상품 분석에선 제외
        HAVING SUM(stt_bsn_gd.SBG_REAL_QTY) <> 0
    ) AS A
    LEFT OUTER JOIN (
        -- BSN_GD_GDS: GD_ID=기본(부모)품목 코드, GDS_ID=옵션(구성)상품 코드
        -- (bsn_mst_hq_rtv_db.py::_fetch_goods_list_merged 주석과 동일 전제)
        SELECT BGG.h_id, BGG.s_id, BGG.gd_id AS bgg_id,
            gds_id, ISNULL(gd_nm,BGG.gds_id) AS gds_nm, SUM(bgg_qty) AS bgg_qty, SUM(bgg_uc) AS bgg_uc
        FROM shop WITH(NOLOCK)
        JOIN bsn_gd_gds BGG WITH(NOLOCK) ON shop.h_id=BGG.h_id AND shop.s_id=BGG.s_id AND shop.shop_id=BGG.shop_id
        LEFT OUTER JOIN goods WITH(NOLOCK) ON goods.h_id=BGG.h_id AND goods.s_id=BGG.s_id
            AND goods.shop_id=(CASE ISNULL(GOODS_REPORT_ST,'S') WHEN 'S' THEN BGG.shop_id ELSE 'ALL' END)
            AND goods.gd_id=BGG.gds_id
        WHERE BGG.h_id=? AND BGG.s_id=?
          {shop_frag_b}
          AND BGG.bsn_dt BETWEEN ? AND ?
        GROUP BY BGG.h_id, BGG.s_id, BGG.gd_id, gds_id, ISNULL(gd_nm,BGG.gds_id)
    ) AS B ON A.h_id=B.h_id AND A.s_id=B.s_id AND A.gd_id=B.bgg_id
    ORDER BY A.gdh_id, A.gdmj_id, A.gdmr_sort_no, A.gdmr_nm, A.gd_nm, B.gds_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, h_id, s_id, *shop_params, fm_dt, to_dt,
                      gdmr_id, gdmr_id, gdmj_id, gdmj_id, gdh_id, gdh_id,
                      h_id, s_id, *shop_params, fm_dt, to_dt))
    return _fetch_all(cur)


# ───────── PB 탭 '상품 ABC 분석'·'일자별 분류 분석' (2026-10-26, docs/ccsfg-compare-bsn.md #5) ─────────
# PB w_stt_bsn_gd tabpage_3 d_stt_bsn_gd_abc_tp1 (A·B 그룹 기준 % 인자) → PbGrid 그대로(등급 식 cumulativeSum·dec(A)·dec(B))
# PB tabpage_6 d_stt_bsn_gdmr_day_cross(일자별)·_cross_shop(합계) — 교차표(소분류가 열) → 칸 이름으로 읽어 pbdw_db.crosstab 으로 펼침
# 매장 CASE 는 매장 목록 IN(seek_shops, CLAUDE.md §23)
from pbdw import pbdw_db as _pbdw

DW_ABC = "d_stt_bsn_gd_abc_tp1"
DW_CROSS = {"day": "d_stt_bsn_gdmr_day_cross", "sum": "d_stt_bsn_gdmr_day_cross_shop"}


def fetch_tab_abc(conn, h_id, s_id, shop_id, fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id, a, b):
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt,
            "gdh_id": gdh_id, "gdmj_id": gdmj_id, "gdmr_id": gdmr_id, "a": a, "b": b}
    rows = _pbdw.retrieve(conn, DW_ABC, args, seek_shops=_pbdw.seek_shops_for(conn, DW_ABC, h_id, s_id, shop_id))
    return {"dw": DW_ABC, "args": args, "rows": rows}


def fetch_tab_cross(conn, h_id, s_id, shop_id, fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id, kind):
    dw = DW_CROSS[kind]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt,
            "gdh_id": gdh_id, "gdmj_id": gdmj_id, "gdmr_id": gdmr_id}
    src = _pbdw.retrieve(conn, dw, args, seek_shops=_pbdw.seek_shops_for(conn, dw, h_id, s_id, shop_id), by_name=True)
    for r in src:
        if hasattr(r.get("bsn_dt"), "isoformat"):
            r["bsn_dt"] = r["bsn_dt"].isoformat()[:10]
    rows = ["shop_nm", "bsn_dt"] if kind == "day" else ["shop_nm"]   # PB rows = "shop_nm, bsn_dt" / "shop_shop_nm"
    return _pbdw.crosstab(src, rows, ["gdmr_sort_no", "gdmr_nm"], "sbg_real_amt")   # PB columns = "gdmr_sort_no, gdmr_nm"
