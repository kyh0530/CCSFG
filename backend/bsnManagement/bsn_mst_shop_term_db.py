"""
bsn_mst_shop_term_db.py  –  본사 기간매출 조회 DB 함수
- 4개 탭: 매장별 매출(기간), 본사 매출[브랜드], 매장별 매출(일), 일별 합산 매출[브랜드]
- Depends(get_db) 패턴으로 conn 객체를 받음
- 모든 SELECT에 WITH(NOLOCK) 필수
"""

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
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

def _ledger_seek(conn: pyodbc.Connection, h_id: str, s_id: str, alias: str = "sbm"):
    """[CCSFG 2026-11-12 조회 최적화] STT_BSN_MST 키(H, S, SHOP, BSN_DT) 로 바로 찾게 — 브랜드·매장을 목록(IN)으로
    PB 식 'S_ID = CASE WHEN ISNULL(?, '') = '' THEN S_ID ELSE ? END' 는 값을 인자로 보내면 본사까지만 찾고 브랜드·매장·날짜를 한 줄씩 거른다
    (docs/perf-audit.md HALF-SEEK). 매장 표에 있는 브랜드·매장만 넣으므로 결과는 같다(뒤에서 shop 과 다시 연결)."""
    cur = conn.cursor()
    if s_id:
        cur.execute("SELECT s_id, shop_id FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ?", h_id, s_id)
    else:
        cur.execute("SELECT s_id, shop_id FROM shop WITH(NOLOCK) WHERE h_id = ?", h_id)
    rows = cur.fetchall()
    if not rows:
        return " AND 1 = 0", []
    brands = sorted({str(r[0]) for r in rows})
    shops = sorted({str(r[1]) for r in rows})
    q = lambda xs: ", ".join("?" * len(xs))   # noqa: E731
    return f" AND {alias}.s_id IN ({q(brands)}) AND {alias}.shop_id IN ({q(shops)})", brands + shops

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
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, s_id, b_id, b_id, shop_id, shop_id, fm_dt, to_dt)))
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
       AND sbm.h_id = ? /*SEEK*/
       AND ISNULL(shop.B_ID, '') = CASE WHEN ISNULL(?, '') = '' THEN ISNULL(shop.B_ID, '') ELSE ? END
       AND sbm.bsn_dt BETWEEN ? AND ?
     GROUP BY SBD.s_nm, SBD.sort_no, sbm.s_id
     ORDER BY SBD.sort_no, SBD.s_nm
    """
    cur = conn.cursor()
    seek, sp = _ledger_seek(conn, h_id, s_id)
    cur.execute(sql.replace("/*SEEK*/", seek), (h_id, *sp, b_id, b_id, fm_dt, to_dt))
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
       AND sbm.h_id = shop.h_id /*SEEK*/
       AND sbm.bsn_dt = ?
     ORDER BY SBD.sort_no, SBD.s_nm
    """
    cur = conn.cursor()
    seek, sp = _ledger_seek(conn, h_id, s_id)
    cur.execute(sql.replace("/*SEEK*/", seek), (h_id, *sp, fm_dt))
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
       AND shop.h_id = ? /*SEEK*/
       AND ISNULL(shop.memo, '') LIKE ?
       AND sbm.bsn_dt BETWEEN ? AND ?
     GROUP BY sbm.bsn_dt
     ORDER BY sbm.bsn_dt
    """
    cur = conn.cursor()
    seek, sp = _ledger_seek(conn, h_id, s_id)
    cur.execute(sql.replace("/*SEEK*/", seek), (h_id, *sp, memo, fm_dt, to_dt))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# PB 탭 '매장별 시간대 매출' 복원 (2026-10-26, docs/ccsfg-compare-bsn.md #17)
#   PB w_bsn_mst_shop_term tabpage_3: d_bsn_mst_shop_tm_term(기간합계) / _day(일자별), 인자 (h, s, shop, sbt_st, 시작, 끝)
#   sbt_st: 결제시간 'STS'(PB 기본) / 주문시간 'STO'. 교차표(열 = 시간대 분류 tmmr_nm, 값 10개) → pbdw_db.crosstab
#   브랜드가 비면 PB 처럼 본사 전체 — 원장(STT_BSN_TM)을 매장으로 찾게 브랜드별로 나눠 조회(common_db.brand_ids_for_seek)
# ──────────────────────────────────────────────
DW_TM = {"sum": "d_bsn_mst_shop_tm_term", "day": "d_bsn_mst_shop_tm_term_day"}
TM_VALUES = ["sbt_real_amt", "sbt_ord_cnt", "sbt_vst_cnt", "sbt_ccl_cnt", "sbt_rcb_amt",
             "sbt_cash_amt", "sbt_crt_amt", "sbt_etc_amt", "sbt_ccl_amt", "dst_amt"]   # PB values 순서


def fetch_shop_tm(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, sbt_st: str, fm_dt: str, to_dt: str, kind: str) -> dict:
    from common_db import brand_ids_for_seek, shop_ids_for_seek
    from pbdw import pbdw_db
    dw = DW_TM[kind]
    src = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):
        ids = shop_ids_for_seek(conn, h_id, sid, shop_id)
        if not ids:
            continue
        args = {"h_id": h_id, "s_id": sid, "shop_id": shop_id, "sbt_st": sbt_st, "fm_dt": fm_dt, "to_dt": to_dt}
        src += pbdw_db.retrieve(conn, dw, args, seek_shops=ids if shop_id == "ALL" else None, by_name=True)
    for r in src:
        if hasattr(r.get("bsn_dt"), "isoformat"):
            r["bsn_dt"] = r["bsn_dt"].isoformat()[:10]
        if r.get("tmmr_nm") is None:
            r["tmmr_nm"] = ""
    rows = ["shop_nm", "bsn_dt"] if kind == "day" else ["shop_nm"]   # PB rows = shop_shop_nm(, stt_bsn_tm_bsn_dt)
    return pbdw_db.crosstab(src, rows, ["tmmr_nm"], TM_VALUES)
