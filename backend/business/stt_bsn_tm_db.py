"""
stt_bsn_tm_db.py – 시간대별 분석 DB 함수
- 탭1: 시간대별 매출 분석 (d_stt_bsn_tm_crg)
- 탭2: 시간대별 요일 건수 분석 (d_stt_bsn_tm_bill_cnt)
"""

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal
from typing import List, Dict, Any


def _row_to_dict(columns: list, row) -> Dict[str, Any]:
    """커서 행을 딕셔너리로 변환 (Decimal/datetime 처리)"""
    d = {}
    for col, val in zip(columns, row):
        if isinstance(val, Decimal):
            d[col] = int(val) if val == int(val) else float(val)
        elif hasattr(val, 'isoformat'):
            d[col] = val.isoformat()
        else:
            d[col] = val
    return d


def fetch_stt_bsn_tm_crg(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    sbt_st: str,
    fm_dt: str,
    to_dt: str,
) -> List[Dict[str, Any]]:
    """
    탭1: 시간대별 매출 분석
    - PB DataWindow: d_stt_bsn_tm_crg
    - GROUP BY tm_id, tmmr_nm
    - shop_memo 필터 제거 (매장 검색 조건 삭제)
    """
    sql = """
    SELECT COUNT(stt_bsn_tm.BSN_DT) AS bsn_dt,
           stt_bsn_tm.TM_ID AS tm_id,
           shop_tm_minor.tmmr_nm AS tmmr_nm,
           ISNULL(shop_tm_minor.sort_no, 9999) AS tmmr_sort_no,
           ISNULL(shop_tm.sort_no, 9999) AS tm_sort_no,
           SUM(stt_bsn_tm.SBT_AMT)         AS sbt_amt,
           SUM(stt_bsn_tm.SBT_RTN_AMT)     AS sbt_rtn_amt,
           SUM(stt_bsn_tm.SBT_CCL_AMT)     AS sbt_ccl_amt,
           SUM(stt_bsn_tm.SBT_DST_AMT)     AS sbt_dst_amt,
           SUM(stt_bsn_tm.SBT_REAL_AMT)    AS sbt_real_amt,
           SUM(stt_bsn_tm.SBT_GD_DST_AMT)  AS sbt_gd_dst_amt,
           SUM(stt_bsn_tm.SBT_SVC_CRG_AMT) AS sbt_svc_crg_amt,
           SUM(stt_bsn_tm.SBT_TRD_AMT)     AS sbt_trd_amt,
           SUM(stt_bsn_tm.SBT_TAX_AMT)     AS sbt_tax_amt,
           SUM(stt_bsn_tm.SBT_VOS_AMT)     AS sbt_vos_amt,
           SUM(stt_bsn_tm.SBT_TAXF_AMT)    AS sbt_taxf_amt,
           SUM(stt_bsn_tm.SBT_RCB_AMT)     AS sbt_rcb_amt,
           SUM(stt_bsn_tm.SBT_CASH_AMT)    AS sbt_cash_amt,
           SUM(stt_bsn_tm.SBT_CRT_AMT)     AS sbt_crt_amt,
           SUM(stt_bsn_tm.SBT_VCR_AMT)     AS sbt_vcr_amt,
           SUM(stt_bsn_tm.SBT_TICK_AMT)    AS sbt_tick_amt,
           SUM(stt_bsn_tm.SBT_PNT_AMT)     AS sbt_pnt_amt,
           SUM(stt_bsn_tm.SBT_ORD_CNT)     AS sbt_ord_cnt,
           SUM(stt_bsn_tm.SBT_CCL_CNT)     AS sbt_ccl_cnt,
           SUM(stt_bsn_tm.SBT_RTN_CNT)     AS sbt_rtn_cnt,
           SUM(stt_bsn_tm.SBT_PKG_CNT)     AS sbt_pkg_cnt,
           SUM(stt_bsn_tm.SBT_DLR_CNT)     AS sbt_dlr_cnt,
           SUM(stt_bsn_tm.SBT_SHOP_CNT)    AS sbt_shop_cnt,
           SUM(stt_bsn_tm.SBT_VST_CNT)     AS sbt_vst_cnt,
           SUM(stt_bsn_tm.SBT_VST_1ST_CNT) AS sbt_vst_1st_cnt,
           SUM(stt_bsn_tm.SBT_VST_2ND_CNT) AS sbt_vst_2nd_cnt
      FROM shop WITH(NOLOCK),
           stt_bsn_tm WITH(NOLOCK)
           LEFT OUTER JOIN shop_tm WITH(NOLOCK)
                ON stt_bsn_tm.h_id   = shop_tm.h_id
               AND stt_bsn_tm.s_id   = shop_tm.s_id
               AND stt_bsn_tm.tm_id  = shop_tm.tm_id
               AND shop_tm.shop_id   = 'ALL'
           LEFT OUTER JOIN shop_tm_minor WITH(NOLOCK)
                ON shop_tm.h_id      = shop_tm_minor.h_id
               AND shop_tm.s_id      = shop_tm_minor.s_id
               AND shop_tm.shop_id   = shop_tm_minor.shop_id
               AND shop_tm.tmmr_id   = shop_tm_minor.tmmr_id
     WHERE shop.h_id    = stt_bsn_tm.h_id
       AND shop.s_id    = stt_bsn_tm.s_id
       AND shop.shop_id = stt_bsn_tm.shop_id
       AND stt_bsn_tm.h_id   = ?
       AND stt_bsn_tm.s_id   = ?
       AND stt_bsn_tm.shop_id = CASE ISNULL(?, 'ALL')
                                     WHEN 'ALL' THEN stt_bsn_tm.shop_id
                                     ELSE ? END
       AND sbt_st = ?
       AND stt_bsn_tm.bsn_dt BETWEEN ? AND ?
     GROUP BY stt_bsn_tm.TM_ID,
              shop_tm_minor.tmmr_nm,
              shop_tm_minor.sort_no,
              shop_tm.sort_no
     ORDER BY ISNULL(shop_tm_minor.sort_no, 9999),
              shop_tm_minor.tmmr_nm,
              ISNULL(shop_tm.sort_no, 9999),
              stt_bsn_tm.TM_ID
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [h_id, s_id, shop_id, shop_id, sbt_st, fm_dt, to_dt]))
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    return [_row_to_dict(columns, row) for row in rows]


def fetch_stt_bsn_tm_bill_cnt(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    fm_dt: str,
    to_dt: str,
) -> List[Dict[str, Any]]:
    """
    탭2: 시간대별 요일 건수 분석
    - PB DataWindow: d_stt_bsn_tm_bill_cnt
    - 특정 매장만 조회 가능 (shop_id ≠ 'ALL')
    - sbt_st 고정 = 'STS'
    """
    sql = """
    SELECT stt_bsn_tm.TM_ID AS tm_id,
           tmmr_nm,
           SUM(CASE WHEN DATEPART(WEEKDAY, bsn_dt) = 2 THEN stt_bsn_tm.SBT_ORD_CNT ELSE 0 END) AS mon,
           SUM(CASE WHEN DATEPART(WEEKDAY, bsn_dt) = 3 THEN stt_bsn_tm.SBT_ORD_CNT ELSE 0 END) AS tue,
           SUM(CASE WHEN DATEPART(WEEKDAY, bsn_dt) = 4 THEN stt_bsn_tm.SBT_ORD_CNT ELSE 0 END) AS wed,
           SUM(CASE WHEN DATEPART(WEEKDAY, bsn_dt) = 5 THEN stt_bsn_tm.SBT_ORD_CNT ELSE 0 END) AS thu,
           SUM(CASE WHEN DATEPART(WEEKDAY, bsn_dt) = 6 THEN stt_bsn_tm.SBT_ORD_CNT ELSE 0 END) AS fri,
           SUM(CASE WHEN DATEPART(WEEKDAY, bsn_dt) = 7 THEN stt_bsn_tm.SBT_ORD_CNT ELSE 0 END) AS sat,
           SUM(CASE WHEN DATEPART(WEEKDAY, bsn_dt) = 1 THEN stt_bsn_tm.SBT_ORD_CNT ELSE 0 END) AS sun
      FROM stt_bsn_tm WITH(NOLOCK)
           LEFT OUTER JOIN shop_tm WITH(NOLOCK)
                ON stt_bsn_tm.h_id  = shop_tm.h_id
               AND stt_bsn_tm.s_id  = shop_tm.s_id
               AND stt_bsn_tm.tm_id = shop_tm.tm_id
               AND shop_tm.shop_id  = 'ALL'
           LEFT OUTER JOIN shop_tm_minor WITH(NOLOCK)
                ON shop_tm.h_id     = shop_tm_minor.h_id
               AND shop_tm.s_id     = shop_tm_minor.s_id
               AND shop_tm.shop_id  = shop_tm_minor.shop_id
               AND shop_tm.tmmr_id  = shop_tm_minor.tmmr_id
     WHERE stt_bsn_tm.h_id   = ?
       AND stt_bsn_tm.s_id   = ?
       AND stt_bsn_tm.shop_id = ?
       AND stt_bsn_tm.bsn_dt BETWEEN ? AND ?
       AND stt_bsn_tm.sbt_st = 'STS'
     GROUP BY stt_bsn_tm.tm_id, tmmr_nm
     ORDER BY stt_bsn_tm.tm_id
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, fm_dt, to_dt)
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    return [_row_to_dict(columns, row) for row in rows]
