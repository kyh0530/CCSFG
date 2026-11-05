"""
bsn_mst_stbmr_db.py  –  테이블 매출분석 DB 모듈 (매출분석 > 테이블 매출분석)

PB 원본: w_bsn_mst_stbmr (ccBussiness.pbl) — 탭4 '분기별 매출'은 PB 에서 숨김 → 전환 안 함
- 탭1 테이블 분류      : d_bsn_mst_stbmr_rpt      → fetch_stbmr
- 탭2 테이블           : d_bsn_mst_stb_rpt        → fetch_stb      (PB: 매장 1곳 필수)
- 탭3 일자별 분류 합계 : d_bsn_mst_stbmr_rpt_day  → fetch_stbmr_day

DB 부하
- 원장 BSN_MST PK = (H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO). 탭1·3 은 PB 조건 'shop_stbmr_st = Y'(테이블 분류 사용 매장)을
  매장 목록 단계(SHOP PK)에서 먼저 걸러 IN (...) 으로 넘긴다 → 원장은 해당 매장의 영업일 범위만 탐색.
- 집계는 PB SQL 그대로(매출금액 = b_real_amt - b_dst_amt).
"""

import pyodbc

from common_db import build_shop_filter, rows_to_dicts

# 탭1·3 공통 합계 컬럼 (PB d_bsn_mst_stbmr_rpt / _day SELECT 그대로)
_SUMS = """
       SUM(CASE WHEN m.live_yn = 'N' THEN 0 ELSE (CASE WHEN m.b_crg_st = 'Y' THEN 1 ELSE 0 END) END) AS odr_cnt,
       SUM(CASE WHEN m.live_yn = 'N' THEN 1 ELSE 0 END) AS odr_ccl_cnt,
       SUM(m.b_amt) AS b_amt,
       SUM(m.b_ccl_amt) AS b_ccl_amt,
       SUM(m.b_dst_amt) AS b_dst_amt,
       SUM(m.b_gd_dst_amt) AS b_gd_dst_amt,
       SUM(m.b_real_amt - m.b_dst_amt) AS b_real_amt,
       SUM(m.b_trd_amt) AS b_trd_amt,
       SUM(m.b_svc_crg_amt) AS b_svc_crg_amt,
       SUM(m.b_rcb_amt) AS b_rcb_amt,
       SUM(m.b_cash_amt) AS b_cash_amt,
       SUM(m.b_crt_amt) AS b_crt_amt,
       SUM(m.b_vcr_amt) AS b_vcr_amt,
       SUM(m.b_tick_amt) AS b_tick_amt,
       SUM(ISNULL(m.b_etc_amt, 0)) AS b_etc_amt,
       SUM(CASE WHEN m.live_yn = 'N' THEN 0 ELSE m.b_vst_cnt END) AS b_vst_cnt
"""


def _stbmr_shops(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """테이블 분류 사용 매장(shop_stbmr_st='Y') 목록 → (IN 프래그먼트, 파라미터). SHOP PK 범위에서만 조회"""
    frag, sp = build_shop_filter(shop_id, "shop_id")
    cur = conn.cursor()
    cur.execute(f"""
        SELECT shop_id FROM shop WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? {frag}
           AND shop_stbmr_st = 'Y'
    """, [h_id, s_id] + sp)
    ids = [r[0] for r in cur.fetchall()]
    if not ids:
        return None, []
    return f"AND m.shop_id IN ({','.join(['?'] * len(ids))})", ids


def _fetch_minor(conn, h_id, s_id, shop_id, fm_dt, to_dt, by_day: bool) -> list:
    shop_frag, shop_par = _stbmr_shops(conn, h_id, s_id, shop_id)
    if shop_frag is None:
        return []
    day_col = "m.bsn_dt," if by_day else ""
    day_grp = ", m.bsn_dt" if by_day else ""
    order = ("m.shop_id, shop.shop_nm, ISNULL(shop.sort_no, 0), m.bsn_dt, m.stbmr_id" if by_day
             else "m.shop_id, m.stbmr_id")      # 탭1: PB 정렬 지정 없음 → GROUP BY 순서
    sql = f"""
    SELECT m.shop_id, shop.shop_nm, ISNULL(shop.sort_no, 0) AS shop_sort_no, {day_col}
           m.stbmr_id, ISNULL(sm.stbmr_nm, '미등록') AS stbmr_nm,
           {_SUMS}
      FROM bsn_mst m WITH(NOLOCK)
      JOIN shop WITH(NOLOCK)
        ON shop.h_id = m.h_id AND shop.s_id = m.s_id AND shop.shop_id = m.shop_id
      LEFT JOIN stable_minor sm WITH(NOLOCK)
        ON sm.h_id = m.h_id AND sm.s_id = m.s_id AND sm.shop_id = m.shop_id AND sm.stbmr_id = m.stbmr_id
     WHERE m.h_id = ? AND m.s_id = ? {shop_frag}
       AND m.bsn_dt BETWEEN ? AND ?
     GROUP BY m.shop_id, shop.shop_nm, ISNULL(shop.sort_no, 0){day_grp}, m.stbmr_id, sm.stbmr_nm
     ORDER BY {order}
    """
    cur = conn.cursor()
    cur.execute(sql, [h_id, s_id] + shop_par + [fm_dt, to_dt])
    return rows_to_dicts(cur)


def fetch_stbmr(conn, h_id, s_id, shop_id, fm_dt, to_dt) -> list:
    """탭1 테이블 분류"""
    return _fetch_minor(conn, h_id, s_id, shop_id, fm_dt, to_dt, by_day=False)


def fetch_stbmr_day(conn, h_id, s_id, shop_id, fm_dt, to_dt) -> list:
    """탭3 일자별 분류 합계"""
    return _fetch_minor(conn, h_id, s_id, shop_id, fm_dt, to_dt, by_day=True)


def fetch_stb(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> list:
    """탭2 테이블 (매장 1곳, 결제 완료 건) — PB d_bsn_mst_stb_rpt"""
    sql = """
    SELECT m.stb_id, st.stb_nm, st.sort_no AS stb_sort_no, sm.sort_no AS stbmr_sort_no,
           SUM(CASE WHEN m.live_yn = 'N' THEN 0 ELSE (CASE WHEN m.b_crg_st = 'Y' THEN 1 ELSE 0 END) END) AS odr_cnt,
           SUM(CASE WHEN m.live_yn = 'N' THEN 1 ELSE 0 END) AS odr_ccl_cnt,
           SUM(m.b_amt) AS b_amt,
           SUM(m.b_ccl_amt) AS b_ccl_amt,
           SUM(m.b_dst_amt) AS b_dst_amt,
           SUM(m.b_gd_dst_amt) AS b_gd_dst_amt,
           SUM(m.b_real_amt - m.b_dst_amt) AS b_real_amt,
           SUM(m.b_trd_amt) AS b_trd_amt,
           SUM(m.b_svc_crg_amt) AS b_svc_crg_amt,
           SUM(m.b_rcb_amt) AS b_rcb_amt,
           SUM(m.b_cash_amt) AS b_cash_amt,
           SUM(m.b_crt_amt) AS b_crt_amt,
           SUM(m.b_vcr_amt) AS b_vcr_amt,
           SUM(m.b_tick_amt) AS b_tick_amt,
           SUM(m.b_etc_amt) AS b_etc_amt,
           SUM(CASE WHEN m.live_yn = 'Y' THEN m.b_vst_cnt ELSE 0 END) AS b_vst_cnt
      FROM bsn_mst m WITH(NOLOCK)
      LEFT JOIN stable st WITH(NOLOCK)
        ON st.h_id = m.h_id AND st.s_id = m.s_id AND st.shop_id = m.shop_id AND st.stb_id = m.stb_id
      LEFT JOIN stable_minor sm WITH(NOLOCK)
        ON sm.h_id = st.h_id AND sm.s_id = st.s_id AND sm.shop_id = st.shop_id AND sm.stbmr_id = st.stbmr_id
     WHERE m.h_id = ? AND m.s_id = ? AND m.shop_id = ?
       AND m.bsn_dt BETWEEN ? AND ?
       AND m.b_crg_st = 'Y'
     GROUP BY m.stb_id, st.stb_nm, st.sort_no, sm.sort_no, sm.stbmr_id, sm.stbmr_nm
     ORDER BY sm.sort_no, st.sort_no
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, fm_dt, to_dt)
    return rows_to_dicts(cur)
