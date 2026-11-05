"""
bsn_ccl_term_analysis_db.py  –  취소/반품 분석 DB 모듈

PB 원본: w_bsn_ccl_term_analysis (6개 탭)
- Tab1 마스터 : d_bsn_ccl_term_analysis        (fetch_ccl_analysis)
- Tab1 상세   : d_bsn_ccl_term_analysis_dtl     (fetch_ccl_analysis_dtl)
- Tab2 상품별 : d_bsn_ccl_term_analysis_goods   (fetch_ccl_goods)
- Tab3 일자별 : d_bsn_ccl_term_analysis_bsn_mst (fetch_ccl_by_date)
- Tab4 영수증 : d_bsn_ccl_term_prt_rtv          (fetch_ccl_prt)
- Tab5 반품별 : d_bsn_rtn_rtv                   (fetch_rtn_rtv)
- Tab6 상품별반품: d_bsn_rtn_gd_rtv             (fetch_rtn_gd_rtv)

모든 함수는 pyodbc.Connection 객체를 직접 받음 (get_db() Depends 패턴)

[수정 사항]
1. _rows_to_list: 컬럼명 .lower() 추가 – JSX key와 대소문자 일치 보장
2. fetch_rtn_gd_rtv (Tab6): FROM 절 콤마+JOIN 혼합 → 명시적 JOIN으로 재작성
"""

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal

# [CCSFG 2026-10-21] bsn_gd 한 줄의 테이블 이름·주문 POS 이름 — 상품취소·상세·상품별 반품이 같이 쓴다 (전에는 SQL 마다 복사)
_STB_NM = """(SELECT stb_nm FROM stable WITH(NOLOCK)
                 WHERE stable.h_id = bsn_gd.h_id
                   AND stable.s_id = bsn_gd.s_id
                   AND stable.shop_id = bsn_gd.shop_id
                   AND stable.stb_id = bsn_gd.stb_id) AS stb_nm"""
_POS_NM = """(SELECT pos_nm FROM pos WITH(NOLOCK)
                 WHERE pos.h_id = bsn_gd.h_id
                   AND pos.s_id = bsn_gd.s_id
                   AND pos.shop_id = bsn_gd.shop_id
                   AND pos.pos_id = bsn_gd.bg_ord_pos_id) AS bg_ord_pos_nm"""


def _rows_to_list(cur) -> list:
    """
    커서 결과를 dict 리스트로 변환 (datetime/Decimal 처리 포함)

    ★ 컬럼명을 .lower()로 통일 – SQL Server 카탈로그 케이스에 의존하지 않음
      (기존 코드에서 alias 없는 컬럼은 DB 원본 케이스로 반환되어
       JSX의 소문자 key와 매칭 실패하는 버그 수정)
    """
    columns = [desc[0].lower() for desc in cur.description]
    rows = []
    for r in cur.fetchall():
        row = {}
        for i, val in enumerate(r):
            if val is None:
                row[columns[i]] = ""
            elif hasattr(val, "isoformat"):
                row[columns[i]] = val.isoformat()
            elif isinstance(val, Decimal):
                row[columns[i]] = int(val) if val == int(val) else float(val)
            elif isinstance(val, str):
                row[columns[i]] = val.strip()
            else:
                row[columns[i]] = val
        rows.append(row)
    return rows


# ──────────────────────────────────────────────
# Tab 1: 취소 분석 마스터 (d_bsn_ccl_term_analysis)
# PB: dw_1.Retrieve(h_id, s_id, shop_id, fm_dt, to_dt)
# ──────────────────────────────────────────────
def fetch_ccl_analysis(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    fm_dt: str,
    to_dt: str,
) -> list:
    sql = """
        SELECT bsn_mst.SHOP_ID,
               bsn_mst.BSN_DT,
               bsn_mst.BSN_NO,
               bsn_mst.B_ODR_DT,
               bsn_mst.B_CRG_DT,
               bsn_mst.B_ODR_ST,
               bsn_mst.B_ST,
               bsn_mst.B_RTN_AMT,
               bsn_mst.B_AMT,
               bsn_mst.B_CCL_AMT,
               bsn_mst.B_GD_DST_AMT,
               bsn_mst.B_DST_AMT,
               bsn_mst.B_REAL_AMT,
               bsn_mst.B_VOS_AMT,
               bsn_mst.B_TAX_AMT,
               bsn_mst.B_TAXF_AMT,
               bsn_mst.B_TRD_AMT,
               bsn_mst.B_SVC_CRG_AMT,
               bsn_mst.B_RCB_AMT,
               bsn_mst.B_CASH_AMT,
               bsn_mst.B_CRT_AMT,
               bsn_mst.B_VCR_AMT,
               bsn_mst.B_TICK_AMT,
               bsn_mst.B_PNT_AMT,
               bsn_mst.B_OLN_AMT,
               bsn_mst.B_RCV_AMT,
               bsn_mst.B_SMH_AMT,
               bsn_mst.B_CASH_RCT_YN,
               bsn_mst.B_CASH_RCT_AMT,
               bsn_mst.B_SUSER_ID,
               bsn_mst.B_CRG_SUSER_ID,
               bsn_mst.B_ODR_POS_ID,
               bsn_mst.B_CRG_POS_ID,
               bsn_mst.B_TRN_YN,
               bsn_mst.B_TRN_DT,
               bsn_mst.LIVE_YN,
               bsn_mst.MEMO,
               bsn_mst.CRET_USRID,
               bsn_mst.CRET_DT,
               bsn_mst.MOD_USRID,
               bsn_mst.MOD_DT
          FROM bsn_mst WITH(NOLOCK)
         WHERE h_id = ?
           AND s_id = ?
           AND shop_id = ?
           AND bsn_dt BETWEEN ? AND ?
           AND (bsn_mst.live_yn = 'N' OR bsn_mst.b_ccl_amt > 0)
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, fm_dt, to_dt)
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# Tab 1: 취소 분석 상세 (d_bsn_ccl_term_analysis_dtl)
# PB: dw_1_1.Retrieve(h_id, s_id, shop_id, shop_st, bsn_dt, bsn_no)
# ──────────────────────────────────────────────
def fetch_ccl_analysis_dtl(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    shop_st: str,
    bsn_dt: str,
    bsn_no: int,
) -> list:
    sql = f"""
        SELECT bsn_gd.GD_ID,
               goods.gd_nm AS gd_nm,
               bsn_gd.BSN_NO,
               bsn_gd.BG_NO,
               (SELECT del_nm FROM del_pps WITH(NOLOCK)
                 WHERE del_pps.del_id = bsn_gd.del_id
                   AND del_pps.h_id = bsn_gd.h_id
                   AND del_pps.s_id = bsn_gd.s_id
                   AND del_pps.shop_id = 'ALL') AS del_nm,
               bsn_gd.BG_ODR_ST,
               bsn_gd.BG_ST,
               bsn_gd.BG_GD_ST,
               bsn_gd.BG_ODR_DT,
               bsn_gd.BG_STT_DT,
               bsn_gd.BG_QTY,
               bsn_gd.BG_UC,
               bsn_gd.BG_AMT,
               bsn_gd.BG_GD_DST_AMT,
               bsn_gd.DST_PER,
               bsn_gd.BG_DST_AMT,
               bsn_gd.BG_REAL_AMT,
               bsn_gd.BG_VOS_AMT,
               bsn_gd.BG_TAX_AMT,
               bsn_gd.BG_TAX_ST,
               {_POS_NM},
               {_STB_NM},
               bsn_gd.MEMO,
               bsn_gd.CRET_USRID,
               bsn_gd.CRET_DT,
               bsn_gd.MOD_USRID,
               bsn_gd.MOD_DT
          FROM bsn_gd WITH(NOLOCK)
          LEFT OUTER JOIN goods WITH(NOLOCK)
            ON bsn_gd.h_id = goods.h_id
           AND bsn_gd.s_id = goods.s_id
           AND goods.shop_id = ?
           AND bsn_gd.gd_id = goods.gd_id
         WHERE bsn_gd.h_id = ?
           AND bsn_gd.s_id = ?
           AND bsn_gd.shop_id = ?
           AND bsn_gd.bsn_dt = ?
           AND bsn_gd.bsn_no = ?
    """
    cur = conn.cursor()
    cur.execute(sql, shop_st, h_id, s_id, shop_id, bsn_dt, bsn_no)
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# Tab 2: 상품별 취소 (d_bsn_ccl_term_analysis_goods)
# PB: dw_2.Retrieve(h_id, s_id, shop_id, shop_st, fm_dt, to_dt)
# 취소 사유 서브쿼리에서 h_id, s_id 사용 주의
# ──────────────────────────────────────────────
def fetch_ccl_goods(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    shop_st: str,
    fm_dt: str,
    to_dt: str,
) -> list:
    sql = f"""
        SELECT bsn_gd.SHOP_ID,
               bsn_gd.BSN_DT,
               bsn_gd.BSN_NO,
               bsn_gd.BG_NO,
               bsn_gd.GD_ID,
               goods.gd_nm AS gd_nm,
               bsn_gd.BG_ST,
               bsn_gd.BG_ODR_ST,
               bsn_gd.BG_GD_ST,
               bsn_gd.BG_ODR_DT,
               bsn_gd.BG_STT_DT,
               bsn_gd.BG_QTY,
               bsn_gd.BG_UC,
               bsn_gd.BG_AMT,
               bsn_gd.BG_GD_DST_AMT,
               bsn_gd.DST_PER,
               bsn_gd.BG_DST_AMT,
               bsn_gd.BG_REAL_AMT,
               bsn_gd.BG_VOS_AMT,
               bsn_gd.BG_TAX_AMT,
               bsn_gd.BG_TAX_ST,
               bsn_gd.BG_APL_VOS_AMT,
               bsn_gd.BG_APL_TAX_AMT,
               {_STB_NM},
               bsn_gd.CS_ID,
               {_POS_NM},
               (SELECT del_nm FROM del_pps WITH(NOLOCK)
                 WHERE del_pps.del_id = bsn_gd.del_id
                   AND del_pps.h_id = ?
                   AND del_pps.s_id = ?
                   AND del_pps.shop_id = 'ALL') AS del_nm,
               bsn_gd.LIVE_YN,
               bsn_gd.MEMO,
               bsn_gd.CRET_USRID,
               bsn_gd.CRET_DT,
               bsn_gd.MOD_USRID,
               bsn_gd.MOD_DT
          FROM bsn_gd WITH(NOLOCK)
          LEFT OUTER JOIN goods WITH(NOLOCK)
            ON bsn_gd.h_id = goods.h_id
           AND bsn_gd.s_id = goods.s_id
           AND goods.shop_id = ?
           AND bsn_gd.gd_id = goods.gd_id
         WHERE bsn_gd.h_id = ?
           AND bsn_gd.s_id = ?
           AND bsn_gd.shop_id = ?
           AND bsn_gd.bsn_dt BETWEEN ? AND ?
           AND (bsn_gd.live_yn = 'N' OR bsn_gd.bg_odr_st = 'D')
    """
    cur = conn.cursor()
    # del_pps 서브쿼리: h_id, s_id  /  goods JOIN: shop_st  /  WHERE: h_id, s_id, shop_id, fm_dt, to_dt
    cur.execute(sql, h_id, s_id, shop_st, h_id, s_id, shop_id, fm_dt, to_dt)
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# Tab 3: 일자별 취소 (d_bsn_ccl_term_analysis_bsn_mst)
# PB: dw_3.Retrieve(h_id, s_id, shop_id, fm_dt, to_dt)
# GROUP BY로 일자별 집계
# ──────────────────────────────────────────────
def fetch_ccl_by_date(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    fm_dt: str,
    to_dt: str,
) -> list:
    sql = """
        SELECT bsn_mst.SHOP_ID,
               bsn_mst.BSN_DT,
               COUNT(bsn_mst.BSN_DT) AS bsn_cancel_cnt,
               SUM(bsn_mst.B_RTN_AMT) AS b_rtn_amt,
               SUM(bsn_mst.B_AMT) AS b_amt,
               SUM(bsn_mst.B_CCL_AMT) AS b_ccl_amt,
               SUM(bsn_mst.B_GD_DST_AMT) AS b_gd_dst_amt,
               SUM(bsn_mst.B_DST_AMT) AS b_dst_amt,
               SUM(bsn_mst.B_REAL_AMT) AS b_real_amt,
               SUM(bsn_mst.B_RCB_AMT) AS b_rcb_amt,
               SUM(bsn_mst.B_CASH_AMT) AS b_cash_amt,
               SUM(bsn_mst.B_CRT_AMT) AS b_crt_amt,
               SUM(bsn_mst.B_RCV_AMT) AS b_rcv_amt,
               SUM(bsn_mst.B_SMH_AMT) AS b_smh_amt,
               SUM(bsn_mst.B_CASH_RCT_AMT) AS b_cash_rct_amt,
               SUM(bsn_mst.B_VST_CNT) AS b_vst_cnt,
               SUM(bsn_mst.B_ODR_CNT) AS b_odr_cnt,
               SUM(bsn_mst.B_ODR_GD_CNT) AS b_odr_gd_cnt,
               bsn_mst.LIVE_YN
          FROM bsn_mst WITH(NOLOCK)
         WHERE h_id = ?
           AND s_id = ?
           AND shop_id = ?
           AND bsn_dt BETWEEN ? AND ?
           AND (bsn_mst.live_yn = 'N' OR bsn_mst.b_ccl_amt > 0)
         GROUP BY bsn_mst.SHOP_ID, bsn_mst.BSN_DT, bsn_mst.LIVE_YN
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, fm_dt, to_dt)
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# Tab 4: 취소 양식 (d_bsn_ccl_term_prt_rtv)
# PB: dw_4.Retrieve(h_id, s_id, shop_id, shop_id, fm_dt, to_dt)
#   → PB에서 4번째 인자(shop_st)에 shop_id를 전달
# shop_id='ALL'일 때 PB는 d_bsn_ccl_term_all_rtv를 사용하지만,
# SQL의 CASE WHEN으로 통합 처리
# ──────────────────────────────────────────────
def fetch_ccl_prt(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    shop_st: str,
    fm_dt: str,
    to_dt: str,
) -> list:
    sql = """
        SELECT shop.SHOP_ID,
               shop.sort_no,
               shop.shop_nm,
               bsn_gd.BSN_DT,
               bsn_gd.BSN_NO,
               bsn_gd.BG_NO,
               bsn_gd.GD_ID,
               goods.gd_nm AS gd_nm,
               bsn_gd.BG_ST,
               bsn_gd.BG_ODR_ST,
               bsn_gd.BG_ODR_DT,
               bsn_gd.BG_STT_DT,
               convert(date, bsn_gd.BG_STT_DT - bsn_gd.BG_ODR_DT) AS cal_date,
               convert(time, bsn_gd.BG_STT_DT - bsn_gd.BG_ODR_DT) AS cal_time,
               bsn_gd.BG_QTY,
               bsn_gd.BG_UC,
               bsn_gd.BG_AMT,
               bsn_gd.DEL_ID,
               (SELECT del_nm FROM del_pps WITH(NOLOCK)
                 WHERE del_pps.del_id = bsn_gd.del_id
                   AND del_pps.h_id = bsn_gd.h_id
                   AND del_pps.s_id = bsn_gd.s_id
                   AND del_pps.shop_id = 'ALL') AS del_nm,
               bsn_mst.b_rcb_amt,
               bsn_mst.b_cash_amt,
               bsn_mst.b_crt_amt,
               bsn_mst.b_vcr_amt + bsn_mst.b_tick_amt + bsn_mst.b_pnt_amt
                 + bsn_mst.b_pnt_bsn_amt + bsn_mst.b_oln_amt
                 + bsn_mst.b_etc_amt + bsn_mst.b_tick_in_amt AS b_other_amt
          FROM shop WITH(NOLOCK)
          JOIN bsn_mst WITH(NOLOCK)
            ON shop.h_id = bsn_mst.h_id
           AND shop.s_id = bsn_mst.s_id
           AND shop.shop_id = bsn_mst.shop_id
          JOIN bsn_gd WITH(NOLOCK)
            ON bsn_mst.h_id = bsn_gd.h_id
           AND bsn_mst.s_id = bsn_gd.s_id
           AND bsn_mst.shop_id = bsn_gd.shop_id
           AND bsn_mst.bsn_dt = bsn_gd.bsn_dt
           AND bsn_mst.bsn_no = bsn_gd.bsn_no
          LEFT OUTER JOIN goods WITH(NOLOCK)
            ON goods.h_id = bsn_gd.h_id
           AND goods.s_id = bsn_gd.s_id
           AND goods.shop_id = ?
           AND bsn_gd.gd_id = goods.gd_id
         WHERE shop.h_id = ?
           AND shop.s_id = ?
           AND shop.shop_id = CASE WHEN ? = 'ALL' THEN shop.shop_id ELSE ? END
           AND bsn_gd.bsn_dt BETWEEN ? AND ?
           AND bsn_gd.bg_odr_st = 'D'
         ORDER BY shop.sort_no, shop.shop_id, bsn_gd.bsn_dt, bsn_gd.bsn_no, bsn_gd.bg_no
    """
    cur = conn.cursor()
    # goods JOIN: shop_st / WHERE: h_id, s_id, shop_id(×2), fm_dt, to_dt
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [shop_st, h_id, s_id, shop_id, shop_id, fm_dt, to_dt]))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# Tab 5: 일별 반품 내역 (d_bsn_rtn_rtv)
# PB: dw_5.Retrieve(h_id, s_id, shop_id, fm_dt, to_dt)
# GROUP BY로 매장/일자별 집계
# ──────────────────────────────────────────────
def fetch_rtn_rtv(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    fm_dt: str,
    to_dt: str,
) -> list:
    sql = """
        SELECT bsn_mst.SHOP_ID,
               bsn_mst.BSN_DT,
               shop.shop_nm,
               COUNT(bsn_mst.BSN_DT) AS bsn_cancel_cnt,
               SUM(bsn_mst.B_RTN_AMT) AS b_rtn_amt,
               SUM(bsn_mst.B_AMT) AS b_amt,
               SUM(bsn_mst.B_GD_DST_AMT) AS b_gd_dst_amt,
               SUM(bsn_mst.B_DST_AMT) AS b_dst_amt,
               SUM(bsn_mst.B_REAL_AMT) AS b_real_amt,
               SUM(bsn_mst.B_RCB_AMT) AS b_rcb_amt,
               SUM(bsn_mst.B_CASH_AMT) AS b_cash_amt,
               SUM(bsn_mst.B_CRT_AMT) AS b_crt_amt,
               SUM(bsn_mst.B_RCV_AMT) AS b_rcv_amt,
               SUM(bsn_mst.B_SMH_AMT) AS b_smh_amt,
               SUM(bsn_mst.B_CASH_RCT_AMT) AS b_cash_rct_amt,
               SUM(bsn_mst.B_VST_CNT) AS b_vst_cnt,
               SUM(bsn_mst.B_ODR_CNT) AS b_odr_cnt,
               SUM(bsn_mst.B_ODR_GD_CNT) AS b_odr_gd_cnt
          FROM bsn_mst WITH(NOLOCK), shop WITH(NOLOCK)
         WHERE bsn_mst.h_id = shop.h_id
           AND bsn_mst.s_id = shop.s_id
           AND bsn_mst.shop_id = shop.shop_id
           AND bsn_mst.h_id = ?
           AND bsn_mst.s_id = ?
           AND bsn_mst.shop_id = CASE WHEN ? = 'ALL' THEN bsn_mst.shop_id ELSE ? END
           AND bsn_mst.bsn_dt BETWEEN ? AND ?
           AND (bsn_mst.b_rtn_st = 'C' OR bsn_mst.b_rtn_amt > 0)
         GROUP BY bsn_mst.SHOP_ID, bsn_mst.BSN_DT, shop.shop_nm
    """
    cur = conn.cursor()
    # shop_id CASE에 2번 바인딩
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [h_id, s_id, shop_id, shop_id, fm_dt, to_dt]))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# Tab 6: 상품별 반품 내역 (d_bsn_rtn_gd_rtv)
# PB: dw_6.Retrieve(h_id, s_id, shop_id, fm_dt, to_dt)
# 반품 조건: bsn_mst.b_rtn_st = 'C' OR bsn_mst.b_rtn_amt > 0
#            AND bg_odr_st = 'C' AND bsn_gd.live_yn = 'Y'
#
# [수정] PB 원본은 FROM bsn_mst, shop JOIN bsn_gd 콤마+명시적 JOIN 혼합 사용.
#        SQL Server에서 콤마가 CROSS JOIN으로 해석되어 중간 결과셋 폭증 가능.
#        → Tab4(d_bsn_ccl_term_prt_rtv)와 동일한 명시적 JOIN 체인으로 재작성.
#        JOIN 순서: shop → bsn_mst → bsn_gd → goods(LEFT)
# ──────────────────────────────────────────────
def fetch_rtn_gd_rtv(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    shop_id: str,
    fm_dt: str,
    to_dt: str,
) -> list:
    sql = f"""
        SELECT bsn_gd.SHOP_ID,
               bsn_gd.BSN_DT,
               bsn_gd.BSN_NO,
               bsn_gd.BG_NO,
               bsn_gd.GD_ID,
               goods.gd_nm AS gd_nm,
               bsn_gd.BG_ST,
               bsn_gd.BG_ODR_ST,
               DATEDIFF(mi, bsn_gd.bg_odr_dt, bsn_gd.cret_dt) AS gap_time,
               bsn_gd.BG_GD_ST,
               bsn_gd.BG_ODR_DT,
               bsn_gd.BG_STT_DT,
               bsn_gd.BG_QTY,
               bsn_gd.BG_UC,
               bsn_gd.BG_AMT,
               bsn_gd.BG_GD_DST_AMT,
               bsn_gd.DST_PER,
               bsn_gd.BG_DST_AMT,
               bsn_gd.BG_REAL_AMT,
               bsn_gd.BG_VOS_AMT,
               bsn_gd.BG_TAX_AMT,
               bsn_gd.BG_TAX_ST,
               bsn_gd.BG_APL_VOS_AMT,
               bsn_gd.BG_APL_TAX_AMT,
               {_STB_NM},
               bsn_gd.CS_ID,
               {_POS_NM},
               bsn_gd.LIVE_YN,
               bsn_gd.MEMO,
               bsn_gd.CRET_USRID,
               bsn_gd.CRET_DT,
               bsn_gd.MOD_USRID,
               bsn_gd.MOD_DT
          FROM shop WITH(NOLOCK)
          JOIN bsn_mst WITH(NOLOCK)
            ON shop.h_id = bsn_mst.h_id
           AND shop.s_id = bsn_mst.s_id
           AND shop.shop_id = bsn_mst.shop_id
          JOIN bsn_gd WITH(NOLOCK)
            ON bsn_mst.h_id = bsn_gd.h_id
           AND bsn_mst.s_id = bsn_gd.s_id
           AND bsn_mst.shop_id = bsn_gd.shop_id
           AND bsn_mst.bsn_dt = bsn_gd.bsn_dt
           AND bsn_mst.bsn_no = bsn_gd.bsn_no
          LEFT OUTER JOIN goods WITH(NOLOCK)
            ON bsn_gd.h_id = goods.h_id
           AND bsn_gd.s_id = goods.s_id
           AND goods.shop_id = (CASE ISNULL(shop.dn_goods, 'S')
                                  WHEN 'S' THEN bsn_gd.shop_id
                                  ELSE 'ALL' END)
           AND bsn_gd.gd_id = goods.gd_id
         WHERE shop.h_id = ?
           AND shop.s_id = ?
           AND shop.shop_id = CASE WHEN ? = 'ALL' THEN shop.shop_id ELSE ? END
           AND bsn_gd.bsn_dt BETWEEN ? AND ?
           AND (bsn_mst.b_rtn_st = 'C' OR bsn_mst.b_rtn_amt > 0)
           AND bsn_gd.bg_odr_st = 'C'
           AND bsn_gd.live_yn = 'Y'
    """
    cur = conn.cursor()
    # shop_id CASE에 2번 바인딩
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [h_id, s_id, shop_id, shop_id, fm_dt, to_dt]))
    return _rows_to_list(cur)
