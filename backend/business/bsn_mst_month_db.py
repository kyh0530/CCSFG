"""
bsn_mst_month_db.py  –  월별 매출 분석 DB 함수
- 탭1: 월별 달력형 매출 (일별 매출·건수)
- 탭2: 주간 매출 분석 (기간 내 일별 실매출)
"""

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from typing import List, Dict, Any


def fetch_monthly_sales(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    fm_date: str,
    to_date: str,
) -> List[Dict[str, Any]]:
    """
    탭1 – 월별 일자별 매출 조회
    PB의 d_bsn_mst_month 쿼리를 변환한 것.
    shop_id가 빈값이면 전체 매장 합산.
    """
    sql = """
        SELECT stt_bsn_mst.bsn_dt        AS bsn_dt,
               Day(stt_bsn_mst.bsn_dt)    AS sales_dt,
               SUM(stt_bsn_mst.sb_ord_cnt)           AS sb_ord_cnt,
               ISNULL(SUM(stt_bsn_mst.sb_rcb_amt),0) AS sb_rcb_amt,
               SUM(stt_bsn_mst.sb_cash_amt)          AS sb_cash_amt,
               SUM(stt_bsn_mst.sb_crt_amt)           AS sb_crt_amt,
               SUM(stt_bsn_mst.sb_tick_amt)          AS sb_tick_amt,
               SUM(stt_bsn_mst.sb_vst_cnt)           AS sb_vst_cnt,
               ISNULL(SUM(stt_bsn_mst.sb_vcr_amt),0) AS sb_vcr_amt,
               ISNULL(SUM(stt_bsn_mst.sb_pnt_amt),0) AS sb_pnt_amt,
               ISNULL(SUM(stt_bsn_mst.sb_cs_pnt_amt),0) AS sb_cs_pnt_amt
          FROM stt_bsn_mst WITH(NOLOCK)
         INNER JOIN shop WITH(NOLOCK)
            ON stt_bsn_mst.h_id    = shop.h_id
           AND stt_bsn_mst.s_id    = shop.s_id
           AND stt_bsn_mst.shop_id = shop.shop_id
         WHERE stt_bsn_mst.h_id  = ?
           AND stt_bsn_mst.s_id  = ?
           AND stt_bsn_mst.shop_id = CASE ISNULL(?, 'ALL')
                                       WHEN 'ALL' THEN stt_bsn_mst.shop_id
                                       ELSE ? END
           AND stt_bsn_mst.bsn_dt BETWEEN ? AND ?
         GROUP BY stt_bsn_mst.bsn_dt
         ORDER BY stt_bsn_mst.bsn_dt
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [h_id, s_id, shop_id, shop_id, fm_date, to_date]))

    columns = [desc[0] for desc in cur.description]
    rows = []
    for row in cur.fetchall():
        d = {}
        for i, col in enumerate(columns):
            val = row[i]
            # datetime → 문자열 변환
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            # Decimal → float 변환
            if isinstance(val, (int, float)):
                val = val
            elif val is not None:
                try:
                    val = float(val)
                except (ValueError, TypeError):
                    pass
            d[col] = val
        rows.append(d)
    return rows


def fetch_weekly_sales(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    fm_date: str,
    to_date: str,
) -> List[Dict[str, Any]]:
    """
    탭2 – 주간 매출 분석 (기간별 일자 매출)
    PB에서 row-by-row로 조회하던 것을 단일 쿼리로 최적화.
    sb_real_amt - sb_dst_amt = 실매출(할인 차감)
    """
    sql = """
        SELECT bsn_dt,
               DATEPART(WK, bsn_dt) AS wk_no,
               DATEPART(DW, bsn_dt) AS dw_no,
               SUM(sb_real_amt - sb_dst_amt) AS day_amt
          FROM stt_bsn_mst WITH(NOLOCK)
         WHERE h_id = ?
           AND s_id = ?
           AND shop_id = CASE ISNULL(?, 'ALL')
                           WHEN 'ALL' THEN shop_id
                           ELSE ? END
           AND bsn_dt BETWEEN ? AND ?
         GROUP BY bsn_dt
         ORDER BY bsn_dt
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [h_id, s_id, shop_id, shop_id, fm_date, to_date]))

    columns = [desc[0] for desc in cur.description]
    rows = []
    for row in cur.fetchall():
        d = {}
        for i, col in enumerate(columns):
            val = row[i]
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            if isinstance(val, (int, float)):
                val = val
            elif val is not None:
                try:
                    val = float(val)
                except (ValueError, TypeError):
                    pass
            d[col] = val
        rows.append(d)
    return rows
