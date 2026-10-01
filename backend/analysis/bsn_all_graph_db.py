"""
bsn_all_graph_db.py  –  통합영업분석 DB 함수
- analysis/ 패키지 (m_analisis 대메뉴)
- Depends(get_db) 패턴으로 pyodbc.Connection 객체를 직접 받음
- 모든 SELECT에 WITH(NOLOCK) 필수
- Decimal / datetime JSON 직렬화 처리 포함
-
- 상품 분류 계층:
-   goods_higher (대분류, GDH_ID/GDH_NM)
-   → goods_major (중분류, GDMJ_ID/GDMJ_NM, FK: GDH_ID)
-   → goods_minor (소분류, GDMR_ID/GDMR_NM, FK: GDMJ_ID)
-   → goods       (상품,   GD_ID/GD_NM,   FK: GDMR_ID)
"""

import pyodbc
from decimal import Decimal


def _serialize_row(columns: list, row) -> dict:
    """행 데이터를 JSON 직렬화 가능한 dict로 변환"""
    result = {}
    for col, val in zip(columns, row):
        if val is None:
            result[col] = val
        elif hasattr(val, 'isoformat'):
            result[col] = val.isoformat()
        elif isinstance(val, Decimal):
            result[col] = int(val) if val == int(val) else float(val)
        else:
            result[col] = val
    return result


def _fetch_all(cur) -> list:
    """커서에서 전체 행을 JSON 직렬화 가능한 dict 리스트로 변환"""
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    return [_serialize_row(columns, row) for row in rows]


# ──────────────────────────────────────────────
# 통합영업분석 – Tab 1: 월별 매출
# ──────────────────────────────────────────────
def fetch_bsn_all_month(conn: pyodbc.Connection, h_id: str, s_id: str,
                         shop_id: str, year: int) -> list:
    """월별 매출 분석 (1~12월) – PB: d_bsn_all_graph_month.srd
    - 매출 = sb_real_amt - sb_dst_amt (순매출. 탭2·탭3 의 cal_real_amt 와 같은 기준)
      별칭 sbm_real_amt / pre_amt 는 프론트(BsnAllGraphRtv) 호환을 위해 유지
    """
    sql = """
        SELECT
            ISNULL(sys_number.num, 0)    AS mom_id,
            ISNULL(SBM.sbm_cnt, 0)      AS sbm_cnt,
            ISNULL(SBM.sbm_amt, 0)      AS sbm_real_amt,
            CASE WHEN ISNULL(SBM.sbm_cnt, 0) = 0
                 THEN 0
                 ELSE ISNULL(PRE.sb_real_amt, 0)
            END                          AS pre_amt
        FROM sys_number WITH(NOLOCK)
        LEFT OUTER JOIN (
            SELECT DATEPART(month, bsn_dt) AS MON,
                   COUNT(sb_ord_cnt)       AS sbm_cnt,
                   SUM(sb_real_amt - sb_dst_amt) AS sbm_amt
              FROM stt_bsn_mst WITH(NOLOCK)
             WHERE h_id = ?
               AND s_id = ?
               AND shop_id = ?
               AND bsn_dt BETWEEN ? AND ?
               AND sb_real_amt - sb_dst_amt > 0
               AND DATEPART(Year, bsn_dt) * 100 + DATEPART(month, bsn_dt)
                   <= DATEPART(Year, GETDATE()) * 100 + DATEPART(month, GETDATE())
             GROUP BY DATEPART(month, bsn_dt)
        ) AS SBM ON sys_number.num = SBM.MON
        LEFT OUTER JOIN (
            SELECT DATEPART(month, bsn_dt) AS PRE_MON,
                   SUM(sb_real_amt - sb_dst_amt) AS sb_real_amt
              FROM stt_bsn_mst WITH(NOLOCK)
             WHERE h_id = ?
               AND s_id = ?
               AND shop_id = ?
               AND bsn_dt BETWEEN DATEADD(yy, -1, ?) AND DATEADD(yy, -1, ?)
               AND sb_real_amt - sb_dst_amt > 0
             GROUP BY DATEPART(month, bsn_dt)
        ) AS PRE ON sys_number.num = PRE.PRE_MON
        WHERE sys_number.num <= 12
        ORDER BY sys_number.num
    """
    yr_fm = f"{year}-01-01"
    yr_to = f"{year}-12-31"
    cur = conn.cursor()
    cur.execute(sql,
                h_id, s_id, shop_id, yr_fm, yr_to,
                h_id, s_id, shop_id, yr_fm, yr_to)
    return _fetch_all(cur)


# ──────────────────────────────────────────────
# 통합영업분석 – Tab 2: 시간대별 매출
# ──────────────────────────────────────────────
def fetch_bsn_all_tm(conn: pyodbc.Connection, h_id: str, s_id: str,
                      shop_id: str, fm_dt: str, to_dt: str) -> list:
    """시간대별 매출 분석 – PB: d_bsn_all_graph_tm.srd"""
    sql = """
        SELECT stt_bsn_tm.TM_ID                        AS tm_id,
               COUNT(stt_bsn_tm.BSN_DT)                AS bsn_dt,
               SUM(stt_bsn_tm.SBT_AMT)                 AS sbt_amt,
               SUM(stt_bsn_tm.SBT_REAL_AMT)            AS sbt_real_amt,
               SUM(stt_bsn_tm.SBT_DST_AMT)             AS sbt_dst_amt,
               SUM(stt_bsn_tm.SBT_REAL_AMT) - SUM(stt_bsn_tm.SBT_DST_AMT) AS cal_real_amt,
               SUM(stt_bsn_tm.SBT_ORD_CNT)             AS sbt_ord_cnt,
               SUM(stt_bsn_tm.SBT_CCL_CNT)             AS sbt_ccl_cnt,
               SUM(stt_bsn_tm.SBT_ORD_CNT) - SUM(stt_bsn_tm.SBT_CCL_CNT) AS real_cnt,
               SUM(stt_bsn_tm.SBT_RCB_AMT)             AS sbt_rcb_amt,
               SUM(stt_bsn_tm.SBT_CASH_AMT)            AS sbt_cash_amt,
               SUM(stt_bsn_tm.SBT_CRT_AMT)             AS sbt_crt_amt,
               SUM(stt_bsn_tm.SBT_VCR_AMT)             AS sbt_vcr_amt,
               SUM(stt_bsn_tm.SBT_PNT_AMT)             AS sbt_pnt_amt,
               SUM(stt_bsn_tm.SBT_OLN_AMT)             AS sbt_oln_amt,
               SUM(stt_bsn_tm.SBT_VST_CNT)             AS sbt_vst_cnt
          FROM stt_bsn_tm WITH(NOLOCK)
         WHERE h_id = ?
           AND s_id = ?
           AND shop_id = ?
           AND sbt_st = 'STS'
           AND bsn_dt BETWEEN ? AND ?
         GROUP BY stt_bsn_tm.TM_ID
         ORDER BY stt_bsn_tm.TM_ID
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, fm_dt, to_dt)
    return _fetch_all(cur)


# ──────────────────────────────────────────────
# 통합영업분석 – Tab 3: 상품분류별 매출
# PB: d_bsn_all_graph_gdmr.srd
# 원본은 goods_major(=중분류), goods_minor(=소분류)만 조인
# → goods_higher(대분류) 추가하여 3단계 분류 모두 조회
# ──────────────────────────────────────────────
def fetch_bsn_all_gdmr(conn: pyodbc.Connection, h_id: str, s_id: str,
                         shop_id: str, fm_dt: str, to_dt: str,
                         gdmj_id: str = '', gdmr_id: str = '') -> list:
    """
    상품분류별 매출 분석 (대/중/소 3단계)
    - gdmj_id: 중분류 필터 (빈 값이면 전체)
    - gdmr_id: 소분류 필터 (빈 값이면 전체)
    - cal_real_amt = sbg_real_amt - sbg_dst_amt (PB compute)
    """
    sql = """
        SELECT ISNULL(goods_higher.gdh_nm, '')   AS gdh_nm,
               ISNULL(goods_major.gdmj_nm, '')   AS gdmj_nm,
               ISNULL(goods_minor.gdmr_nm, '')   AS gdmr_nm,
               COUNT(bsn_dt)                      AS bsn_cnt_dt,
               SUM(stt_bsn_gd.SBG_ODR_QTY)       AS sbg_odr_qty,
               SUM(stt_bsn_gd.SBG_ODR_NUM)       AS sbg_odr_num,
               SUM(stt_bsn_gd.SBG_REAL_QTY)      AS sbg_real_qty,
               AVG(stt_bsn_gd.SBG_REAL_UC)       AS sbg_real_uc,
               SUM(stt_bsn_gd.SBG_AMT)           AS sbg_amt,
               SUM(stt_bsn_gd.SBG_DST_AMT)       AS sbg_dst_amt,
               SUM(stt_bsn_gd.SBG_REAL_AMT)      AS sbg_real_amt,
               SUM(stt_bsn_gd.SBG_VOS_AMT)       AS sbg_vos_amt,
               SUM(stt_bsn_gd.SBG_TAX_AMT)       AS sbg_tax_amt,
               SUM(stt_bsn_gd.SBG_REAL_AMT) - SUM(stt_bsn_gd.SBG_DST_AMT) AS cal_real_amt
          FROM stt_bsn_gd WITH(NOLOCK)
     LEFT JOIN goods WITH(NOLOCK)
            ON goods.h_id = ?
           AND goods.s_id = ?
           AND goods.shop_id = ?
           AND stt_bsn_gd.gd_id = goods.gd_id
     LEFT JOIN goods_minor WITH(NOLOCK)
            ON goods_minor.h_id = goods.h_id
           AND goods_minor.s_id = goods.s_id
           AND goods_minor.shop_id = goods.shop_id
           AND goods_minor.gdmr_id = goods.gdmr_id
     LEFT JOIN goods_major WITH(NOLOCK)
            ON goods_major.h_id = goods_minor.h_id
           AND goods_major.s_id = goods_minor.s_id
           AND goods_major.shop_id = goods_minor.shop_id
           AND goods_major.gdmj_id = goods_minor.gdmj_id
     LEFT JOIN goods_higher WITH(NOLOCK)
            ON goods_higher.h_id = goods_major.h_id
           AND goods_higher.s_id = goods_major.s_id
           AND goods_higher.shop_id = goods_major.shop_id
           AND goods_higher.gdh_id = goods_major.gdh_id
         WHERE stt_bsn_gd.h_id = ?
           AND stt_bsn_gd.s_id = ?
           AND stt_bsn_gd.shop_id = ?
           AND stt_bsn_gd.bsn_dt BETWEEN ? AND ?
           AND goods_major.gdmj_id = CASE ISNULL(?, '') WHEN '' THEN goods_major.gdmj_id ELSE ? END
           AND ISNULL(goods.gdmr_id, '') = CASE ISNULL(?, '') WHEN '' THEN ISNULL(goods.gdmr_id, '') ELSE ? END
         GROUP BY ISNULL(goods_higher.gdh_nm, ''),
                  ISNULL(goods_major.gdmj_nm, ''),
                  ISNULL(goods_minor.gdmr_nm, '')
         ORDER BY ISNULL(goods_higher.gdh_nm, ''),
                  ISNULL(goods_major.gdmj_nm, ''),
                  ISNULL(goods_minor.gdmr_nm, '')
    """
    cur = conn.cursor()
    cur.execute(sql,
                h_id, s_id, shop_id,
                h_id, s_id, shop_id, fm_dt, to_dt,
                gdmj_id, gdmj_id,
                gdmr_id, gdmr_id)
    return _fetch_all(cur)
