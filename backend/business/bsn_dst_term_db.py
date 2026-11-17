"""
할인 분석 (bsn_dst_term) DB 모듈
- PB: w_bsn_dst_term 화면의 DataWindow 쿼리 변환
- 탭1: 할인 분석 (매장별 / 전체합산)
- 탭2: 일간 할인 분석
- 탭3: 직원할인
- 탭4: 할인 상품 분석
- 탭5: 할인 주문 분석
- 팝업: 할인 상세 (d_dst_term_pop)
"""

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal


def _rows_to_list(cur) -> list:
    """커서 결과를 dict 리스트로 변환 (datetime/Decimal 처리 포함)"""
    columns = [desc[0] for desc in cur.description]
    rows = []
    for r in cur.fetchall():
        row = {}
        for i, v in enumerate(r):
            if v is None:
                row[columns[i]] = ""
            elif hasattr(v, "isoformat"):
                row[columns[i]] = v.isoformat()
            elif isinstance(v, Decimal):
                row[columns[i]] = int(v) if v == int(v) else float(v)
            elif isinstance(v, str):
                row[columns[i]] = v.strip()
            else:
                row[columns[i]] = v
        rows.append(row)
    return rows


# ──────────────────────────────────────────────
# 탭1: 할인 분석 - 매장별 (PB: d_bsn_dst_term_shop)
# ──────────────────────────────────────────────
def fetch_dst_term_shop(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    sbd_st: str, fm_dt: str, to_dt: str,
) -> list:
    """
    매장별 할인 분석 (탭1 - 매장별 라디오)
    PB: d_bsn_dst_term_shop.Retrieve(h_id, s_id, shop_id, sbd_st, fm_dt, to_dt)

    PB 원본: BSN_GD(상품할인) UNION ALL BSN_MST+BSN_DST(주문할인) → SHOP JOIN → GROUP BY
    ※ stt_bsn_dst 집계 테이블이 아닌 원본 트랜잭션 테이블에서 직접 조회
    """
    sql = """
        SELECT AA.DST_ID   AS dst_id,
               ISNULL(DSC.SORT_NO, 0) AS dsc_sort_no,
               ISNULL(DSC.DST_NM, AA.DST_ID) AS dsc_dst_nm,
               SHOP.H_ID   AS shop_h_id,
               SHOP.S_ID   AS shop_s_id,
               SHOP.SHOP_ID AS shop_shop_id,
               SHOP.SHOP_NM AS shop_shop_nm,
               SHOP.SORT_NO AS shop_shopsort,
               SUM(AA.BG_QTY) AS sbd_cnt,
               SUM(AA.BG_GD_DST_AMT) AS sbd_amt
          FROM SHOP WITH(NOLOCK)
               JOIN (
                   /* 상품할인 (BSN_GD에서 DST_ID가 있고 상품할인액이 있는 건) */
                   SELECT BSN_GD.H_ID, BSN_GD.S_ID, BSN_GD.SHOP_ID,
                          BSN_GD.DST_ID, BSN_GD.BG_QTY, BSN_GD.BG_GD_DST_AMT
                     FROM BSN_GD WITH(NOLOCK)
                    WHERE BSN_GD.H_ID = ?
                      AND BSN_GD.S_ID = ?
                      AND BSN_GD.SHOP_ID = CASE WHEN ? = 'ALL'
                                                THEN BSN_GD.SHOP_ID ELSE ? END
                      AND BSN_GD.BSN_DT BETWEEN ? AND ?
                      AND BSN_GD.DST_ID IS NOT NULL AND BSN_GD.DST_ID <> ''
                      AND BSN_GD.BG_GD_DST_AMT <> 0
                      AND BG_AMT = CASE WHEN ? = 'A'
                                        THEN BG_AMT ELSE BG_GD_DST_AMT END

                   UNION ALL

                   /* 주문할인 (BSN_DST에서 할인 적용된 주문) */
                   SELECT BSN_MST.H_ID, BSN_MST.S_ID, BSN_MST.SHOP_ID,
                          BSN_DST.DST_ID,
                          COUNT(BSN_MST.H_ID),
                          SUM(BD_AMT)
                     FROM BSN_MST WITH(NOLOCK),
                          BSN_DST WITH(NOLOCK)
                    WHERE BSN_MST.H_ID    = BSN_DST.H_ID
                      AND BSN_MST.S_ID    = BSN_DST.S_ID
                      AND BSN_MST.SHOP_ID = BSN_DST.SHOP_ID
                      AND BSN_MST.BSN_DT  = BSN_DST.BSN_DT
                      AND BSN_MST.BSN_NO  = BSN_DST.BSN_NO
                      AND BSN_DST.BD_AMT <> 0
                      AND BSN_DST.BD_PER = CASE WHEN ? = 'A'
                                                THEN BSN_DST.BD_PER ELSE 100 END
                      AND BSN_MST.H_ID = ?
                      AND BSN_MST.S_ID = ?
                      AND BSN_MST.SHOP_ID = CASE WHEN ? = 'ALL'
                                                  THEN BSN_MST.SHOP_ID ELSE ? END
                      AND BSN_MST.BSN_DT BETWEEN ? AND ?
                      /* [CCSFG 2026-10-26 성능] 할인 표에도 같은 매장·기간 - 조인 키와 같은 값이라 결과 같음, BSN_DST (매장, 일자) Seek */
                      AND BSN_DST.H_ID = ? AND BSN_DST.S_ID = ?
                      AND BSN_DST.SHOP_ID = CASE WHEN ? = 'ALL'
                                                 THEN BSN_DST.SHOP_ID ELSE ? END
                      AND BSN_DST.BSN_DT BETWEEN ? AND ?
                    GROUP BY BSN_MST.H_ID, BSN_MST.S_ID, BSN_MST.SHOP_ID,
                             BSN_DST.DST_ID
               ) AS AA
                 ON SHOP.H_ID    = AA.H_ID
                AND SHOP.S_ID    = AA.S_ID
                AND SHOP.SHOP_ID = AA.SHOP_ID
               LEFT OUTER JOIN DISCOUNT DSC WITH(NOLOCK)
                 ON AA.H_ID    = DSC.H_ID
                AND AA.S_ID    = DSC.S_ID
                AND AA.DST_ID  = DSC.DST_ID
                AND DSC.SHOP_ID = CASE ISNULL(DN_DISCOUNT, 'S')
                                       WHEN 'S' THEN AA.SHOP_ID ELSE 'ALL' END
         GROUP BY AA.DST_ID,
                  ISNULL(DSC.SORT_NO, 0),
                  ISNULL(DSC.DST_NM, AA.DST_ID),
                  SHOP.H_ID, SHOP.S_ID, SHOP.SHOP_ID, SHOP.SHOP_NM, SHOP.SORT_NO
         ORDER BY ISNULL(DSC.SORT_NO, 0), ISNULL(DSC.DST_NM, AA.DST_ID),
                  SHOP.SORT_NO, SHOP.SHOP_NM
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        # UNION 상단 (상품할인): h_id, s_id, shop_id×2, fm_dt, to_dt, sbd_st
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt, sbd_st,
        # UNION 하단 (주문할인): sbd_st, h_id, s_id, shop_id×2, fm_dt, to_dt + 할인 표 같은 조건
        sbd_st, h_id, s_id, shop_id, shop_id, fm_dt, to_dt,
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,
    )))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭1: 할인 분석 - 전체 합산 (PB: d_bsn_dst_term)
# ──────────────────────────────────────────────
def fetch_dst_term_total(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    sbd_st: str, fm_dt: str, to_dt: str,
) -> list:
    """
    전체 합산 할인 분석 (탭1 - 전체합산 라디오)
    PB: d_bsn_dst_term.Retrieve(h_id, s_id, shop_id, sbd_st, fm_dt, to_dt)

    PB 원본 SQL 그대로 변환:
      - shop JOIN 필수 (dn_discount 참조)
      - discount JOIN 조건: shop.dn_discount에 따라 shop_id 또는 'ALL'
      - GROUP BY: SBD_ST, dst_id, dst_nm, sort_no
      - sbd_st 필터: '전체조회(A)' → 전체, '서비스만(S)' → sbd_st='S'
    """
    sql = """
        SELECT SDD.SBD_ST,
               SDD.dst_id,
               ISNULL(DSC.dst_nm, SDD.dst_id) AS dst_nm,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'A' THEN 1 ELSE 0 END) AS dsc_sort_no,

               SUM(CASE WHEN SDD.SBD_KD_ST = 'G' THEN SDD.sbd_cnt ELSE 0 END)      AS sdd_ea_cnt,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'G' THEN SDD.sbd_qty ELSE 0 END)      AS sdd_ea_qty,
               AVG(CASE WHEN SDD.SBD_KD_ST = 'G' THEN SDD.sbd_per  ELSE 0 END)     AS sdd_ea_rt,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'G' THEN SDD.sbd_real_amt ELSE 0 END)  AS sdd_ea_amt_ttl,

               SUM(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_amt  ELSE 0 END)     AS sdd_tt_amount,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_cnt  ELSE 0 END)     AS sdd_tt_cnt,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_qty  ELSE 0 END)     AS sdd_tt_qty,
               AVG(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_per  ELSE 0 END)     AS sdd_tt_rt,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_real_amt ELSE 0 END)  AS sdd_tt_amt_ttl,

               SUM(SDD.sbd_cnt)      AS sbd_cnt,
               AVG(SDD.sbd_per)      AS sbd_per,
               SUM(SDD.sbd_real_amt) AS sbd_real_amt,
               SUM(SDD.sbd_amt)      AS sbd_amt
          FROM shop WITH(NOLOCK)
               JOIN stt_bsn_dst AS SDD WITH(NOLOCK)
                 ON shop.h_id    = SDD.h_id
                AND shop.s_id    = SDD.s_id
                AND shop.shop_id = SDD.shop_id
               LEFT OUTER JOIN discount AS DSC WITH(NOLOCK)
                 ON DSC.h_id    = SDD.h_id
                AND DSC.s_id    = SDD.s_id
                AND DSC.dst_id  = SDD.dst_id
                AND DSC.shop_id = CASE ISNULL(shop.dn_discount, 'B')
                                       WHEN 'S' THEN ? ELSE 'ALL' END
         WHERE SDD.h_id    = ?
           AND SDD.s_id    = ?
           AND SDD.shop_id = CASE WHEN ? = 'ALL' THEN SDD.shop_id ELSE ? END
           AND SDD.sbd_st  = ?
           AND SDD.bsn_dt BETWEEN ? AND ?
         GROUP BY SDD.SBD_ST, SDD.dst_id, DSC.dst_nm, DSC.sort_no
         ORDER BY DSC.sort_no, DSC.dst_nm
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        shop_id,                              # discount JOIN 조건
        h_id, s_id, shop_id, shop_id,         # WHERE h_id, s_id, shop_id CASE
        sbd_st,                        # WHERE sbd_st CASE (WHEN 'A' THEN ... ELSE ?)
        fm_dt, to_dt,                         # WHERE bsn_dt
    )))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭2: 일간 할인 분석 (PB: d_bsn_dst_term_day)
# PB에서는 SetSQLSelect로 동적 WHERE를 넣지만,
# 여기서는 파라미터 바인딩으로 안전하게 처리
# ──────────────────────────────────────────────
def fetch_dst_term_day(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    sbd_st: str, fm_dt: str, to_dt: str,
) -> list:
    """
    일간 할인 분석
    PB: d_bsn_dst_term_day (동적 SQL → 파라미터 바인딩으로 변환)
    """
    sql = """
        SELECT SDD.bsn_dt,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'G' THEN SDD.sbd_cnt ELSE 0 END)      AS sdd_ea_cnt,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'G' THEN SDD.sbd_qty ELSE 0 END)      AS sdd_ea_qty,
               AVG(CASE WHEN SDD.SBD_KD_ST = 'G' THEN SDD.sbd_per  ELSE 0 END)     AS sdd_ea_rt,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'G' THEN SDD.sbd_real_amt ELSE 0 END)  AS sdd_ea_amt_ttl,

               SUM(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_amt  ELSE 0 END)     AS sdd_tt_amount,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_cnt  ELSE 0 END)     AS sdd_tt_cnt,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_qty  ELSE 0 END)     AS sdd_tt_qty,
               AVG(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_per  ELSE 0 END)     AS sdd_tt_rt,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_real_amt ELSE 0 END)  AS sdd_tt_amt_ttl,

               SUM(SDD.sbd_cnt)      AS sbd_cnt,
               AVG(SDD.sbd_per)      AS sbd_per,
               SUM(SDD.sbd_real_amt) AS sbd_real_amt
          FROM stt_bsn_dst AS SDD WITH(NOLOCK)
               LEFT OUTER JOIN discount AS DSC WITH(NOLOCK)
                 ON SDD.h_id = DSC.h_id
                AND SDD.s_id = DSC.s_id
                AND DSC.shop_id = 'ALL'
                AND SDD.dst_id = DSC.dst_id
         WHERE SDD.sbd_st <> 'C'
           AND SDD.h_id  = ?
           AND SDD.s_id  = ?
           AND SDD.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SDD.shop_id ELSE ? END
           AND SDD.bsn_dt BETWEEN ? AND ?
           AND SDD.sbd_st = ?
         GROUP BY SDD.bsn_dt
         ORDER BY SDD.bsn_dt
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt, sbd_st)))
    return _rows_to_list(cur)


def fetch_dst_term_dstmr(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    sbd_st: str, fm_dt: str, to_dt: str,
) -> list:
    """
    [CCSFG 2026-10-21] 분류별 할인 분석 — PB d_bsn_dst_term_dstmr (탭 '분류별 할인 분석')
    PB 는 SQL 끝(GROUP BY 앞)에 SDD 의 본사·브랜드·매장(ALL 이면 생략)·기간·sbd_st 조건을 붙여 실행(동적 SQL) → 파라미터 바인딩.
    상품 할인 = SBD_KD_ST 'C' (PB 원본 그대로 — 일간 할인 분석은 'G'), 주문 할인 = 'A'. 할인 분류(discount_minor)별 합계.
    """
    sql = """
        SELECT ISNULL(DSCG.dstmr_id, '') AS dst_id,
               ISNULL(DSCG.dstmr_nm, '') AS dst_nm,
               ISNULL(DSCG.sort_no, '')  AS sort_no,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'C' THEN SDD.sbd_cnt ELSE 0 END)      AS sdd_ea_cnt,
               AVG(CASE WHEN SDD.SBD_KD_ST = 'C' THEN SDD.sbd_per ELSE 0 END)      AS sdd_ea_rt,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'C' THEN SDD.sbd_real_amt ELSE 0 END) AS sdd_ea_amt_ttl,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_cnt ELSE 0 END)      AS sdd_tt_cnt,
               AVG(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_per ELSE 0 END)      AS sdd_tt_rt,
               SUM(CASE WHEN SDD.SBD_KD_ST = 'A' THEN SDD.sbd_real_amt ELSE 0 END) AS sdd_tt_amt_ttl,
               SUM(SDD.sbd_cnt)      AS sbd_cnt,
               AVG(SDD.sbd_per)      AS sbd_per,
               SUM(SDD.sbd_real_amt) AS sbd_real_amt
          FROM stt_bsn_dst AS SDD WITH(NOLOCK)
               JOIN discount AS DSC WITH(NOLOCK)
                 ON DSC.h_id = SDD.h_id
                AND DSC.s_id = SDD.s_id
                AND DSC.shop_id = 'ALL'
                AND DSC.dst_id = SDD.dst_id
               LEFT OUTER JOIN discount_minor AS DSCG WITH(NOLOCK)
                 ON DSC.h_id = DSCG.h_id
                AND DSC.s_id = DSCG.s_id
                AND DSC.shop_id = DSCG.shop_id
                AND DSC.dstmr_id = DSCG.dstmr_id
         WHERE SDD.h_id  = ?
           AND SDD.s_id  = ?
           AND SDD.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SDD.shop_id ELSE ? END
           AND SDD.bsn_dt BETWEEN ? AND ?
           AND SDD.sbd_st = ?
         GROUP BY SDD.SBD_ST, ISNULL(DSCG.dstmr_id, ''), ISNULL(DSCG.dstmr_nm, ''), ISNULL(DSCG.sort_no, '')
         ORDER BY ISNULL(DSCG.sort_no, ''), ISNULL(DSCG.dstmr_nm, '')
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt, sbd_st)))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭3: 직원할인 (PB: d_bsn_dst_term_day_emp)
# ──────────────────────────────────────────────
def fetch_dst_term_employee(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: str, to_dt: str,
) -> list:
    """
    직원할인 내역
    PB: d_bsn_dst_term_day_emp.Retrieve(h_id, s_id, shop_id, fm_dt, to_dt)
    """
    sql = """
        SELECT DSC.dst_id  AS dsc_dst_id,
               DSC.dst_nm  AS dsc_dst_nm,
               SDD.bsn_dt  AS sdd_bsn_dt,
               SDD.bsn_no  AS sdd_bsn_no,
               SDD.pos_id  AS sdd_pos_id,
               SDD.bd_per  AS sdd_bd_per,
               SDD.bd_bs_amt AS sdd_bd_bs_amt,
               SDD.bd_amt  AS sdd_bd_amt,
               SDD.memo    AS sdd_memo,
               SDD.bd_suser_id AS sdd_bd_suser_id,
               ISNULL((SELECT suser_nm FROM suser WITH(NOLOCK)
                        WHERE h_id = shop.h_id
                          AND if_id = SDD.bd_suser_id
                          AND live_yn = 'Y'
                        GROUP BY suser_nm), '') AS suser_nm,
               SDD.cret_dt AS sdd_cret_dt,
               shop.shop_nm AS shop_shop_nm
          FROM shop WITH(NOLOCK),
               discount AS DSC WITH(NOLOCK),
               BSN_DST AS SDD WITH(NOLOCK)
         WHERE shop.h_id = SDD.h_id
           AND shop.s_id = SDD.s_id
           AND shop.shop_id = SDD.shop_id
           AND SDD.h_id = DSC.h_id
           AND SDD.s_id = DSC.s_id
           AND DSC.shop_id = CASE WHEN SHOP.dn_discount = 'S' THEN shop.shop_id ELSE 'ALL' END
           AND SDD.dst_id = DSC.dst_id
           AND DSC.dst_otd_st = 'SUSER'
           AND shop.h_id = ?
           AND shop.s_id = ?
           AND shop.shop_id = CASE ? WHEN 'ALL' THEN shop.shop_id ELSE ? END
           AND SDD.bsn_dt BETWEEN ? AND ?

        UNION ALL

        SELECT BG.dst_id,
               (SELECT dst_nm FROM discount WITH(NOLOCK)
                 WHERE discount.h_id = BG.h_id
                   AND discount.s_id = BG.s_id
                   AND discount.shop_id = CASE WHEN SHOP.dn_discount = 'S' THEN SHOP.shop_id ELSE 'ALL' END
                   AND discount.dst_id = BG.dst_id),
               BM.bsn_dt,
               BM.bsn_no,
               '',
               CASE WHEN (BM.b_amt - BM.b_ccl_amt) <> 0
                    THEN BM.b_gd_dst_amt / (BM.b_amt - BM.b_ccl_amt) * 100
                    ELSE 0 END,
               BM.b_real_amt + BM.B_GD_DST_AMT,
               BM.B_GD_DST_AMT,
               BM.memo,
               BM.b_otd_fct,
               ISNULL((SELECT suser_nm FROM suser WITH(NOLOCK)
                        WHERE h_id = shop.h_id
                          AND if_id = BM.b_otd_fct
                          AND live_yn = 'Y'
                        GROUP BY suser_nm), ''),
               BM.cret_dt,
               shop.shop_nm
          FROM shop WITH(NOLOCK),
               bsn_mst AS BM WITH(NOLOCK)
               LEFT OUTER JOIN
               (SELECT H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, dst_id
                  FROM BSN_GD WITH(NOLOCK)
                 WHERE DST_ID IS NOT NULL AND DST_ID <> ''
                 GROUP BY H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, dst_id
               ) BG
                 ON BG.h_id = BM.h_id
                AND BG.s_id = BM.s_id
                AND BG.shop_id = BM.shop_id
                AND BG.bsn_dt = BM.bsn_dt
                AND BG.bsn_no = BM.bsn_no
         WHERE shop.h_id = BM.h_id
           AND shop.s_id = BM.s_id
           AND shop.shop_id = BM.shop_id
           AND BM.b_otd_fct IS NOT NULL AND BM.b_otd_fct <> ''
           AND BG.DST_ID IS NOT NULL AND BG.DST_ID <> ''
           AND shop.h_id = ?
           AND shop.s_id = ?
           AND shop.shop_id = CASE ? WHEN 'ALL' THEN shop.shop_id ELSE ? END
           AND BM.bsn_dt BETWEEN ? AND ?
         ORDER BY sdd_bd_suser_id, sdd_cret_dt, shop_shop_nm
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,
    )))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭4: 할인 상품 분석 (PB: d_bsn_dst_goods_term)
# ──────────────────────────────────────────────
def fetch_dst_goods_term(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: str, to_dt: str,
) -> list:
    """
    할인 상품 분석
    PB: d_bsn_dst_goods_term.Retrieve(h_id, s_id, shop_id, fm_dt, to_dt)
    """
    sql = """
        SELECT '주문할인' AS dst_st,
               DSC.DST_ID AS dsc_dst_id,
               DSC.DST_NM AS dsc_dst_nm,
               SHOP.SHOP_NM AS shop_shop_nm,
               GD_NM AS goods_gd_nm,
               COUNT(SDD.DST_ID) AS dst_cnt,
               AVG(CASE WHEN BG_REAL_AMT <> 0
                        THEN ROUND((BG_DST_AMT / BG_REAL_AMT) * 100, 1)
                        ELSE 0 END) AS sdd_bd_per,
               SUM(BSN_GD.BG_REAL_AMT) AS bg_real_amt,
               SUM(BSN_GD.BG_DST_AMT)  AS bg_dst_amt,
               ISNULL(dst_memo, '')     AS bg_bill_msg
          FROM SHOP WITH(NOLOCK)
               JOIN BSN_GD WITH(NOLOCK)
                 ON SHOP.H_ID = BSN_GD.H_ID
                AND SHOP.S_ID = BSN_GD.S_ID
                AND SHOP.SHOP_ID = BSN_GD.SHOP_ID
                AND BSN_GD.BG_REAL_AMT <> 0
                AND BSN_GD.BG_ODR_ST <> 'D'
                AND BSN_GD.LIVE_YN = 'Y'
               JOIN GOODS WITH(NOLOCK)
                 ON BSN_GD.H_ID = GOODS.H_ID
                AND BSN_GD.S_ID = GOODS.S_ID
                AND GOODS.SHOP_ID = CASE WHEN ISNULL(SHOP.DN_GOODS, 'S') = 'S' THEN ? ELSE 'ALL' END
                AND BSN_GD.GD_ID = GOODS.GD_ID
               JOIN (SELECT H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO,
                            MIN(DST_ID) DST_ID, ISNULL(memo, '') AS dst_memo
                       FROM BSN_DST WITH(NOLOCK)
                      WHERE LIVE_YN = 'Y'
                      GROUP BY H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, memo) SDD
                 ON BSN_GD.H_ID = SDD.H_ID
                AND BSN_GD.S_ID = SDD.S_ID
                AND BSN_GD.SHOP_ID = SDD.SHOP_ID
                AND BSN_GD.BSN_DT = SDD.BSN_DT
                AND BSN_GD.BSN_NO = SDD.BSN_NO
               LEFT OUTER JOIN DISCOUNT AS DSC WITH(NOLOCK)
                 ON SDD.H_ID = DSC.H_ID
                AND SDD.S_ID = DSC.S_ID
                AND DSC.SHOP_ID = CASE WHEN ISNULL(SHOP.DN_DISCOUNT, 'S') = 'S' THEN ? ELSE 'ALL' END
                AND SDD.DST_ID = DSC.DST_ID
         WHERE SHOP.H_ID = ?
           AND SHOP.S_ID = ?
           AND SHOP.SHOP_ID = CASE ? WHEN 'ALL' THEN SHOP.SHOP_ID ELSE ? END
           AND SDD.BSN_DT BETWEEN ? AND ?
         GROUP BY DSC.DST_ID, DSC.DST_NM, SHOP.SHOP_NM, GD_NM, ISNULL(dst_memo, '')

        UNION ALL

        SELECT '상품할인' AS dst_st,
               BSN_GD.DST_ID AS dsc_dst_id,
               DSC.DST_NM AS dsc_dst_nm,
               SHOP.SHOP_NM AS shop_shop_nm,
               GD_NM AS goods_gd_nm,
               COUNT(BSN_GD.DST_ID) AS dst_cnt,
               AVG(CASE WHEN BG_AMT <> 0
                        THEN ROUND((BG_GD_DST_AMT / BG_AMT) * 100, 1)
                        ELSE 0 END) AS sdd_bd_per,
               SUM(BSN_GD.BG_AMT) AS bg_real_amt,
               SUM(BSN_GD.BG_GD_DST_AMT) AS bg_dst_amt,
               ISNULL(bg_bill_msg, '') AS bg_bill_msg
          FROM SHOP WITH(NOLOCK)
               JOIN BSN_GD WITH(NOLOCK)
                 ON SHOP.H_ID = BSN_GD.H_ID
                AND SHOP.S_ID = BSN_GD.S_ID
                AND SHOP.SHOP_ID = BSN_GD.SHOP_ID
                AND BSN_GD.BG_GD_DST_AMT <> 0
                AND BSN_GD.BG_AMT <> 0
                AND BSN_GD.BG_ODR_ST <> 'D'
                AND BSN_GD.LIVE_YN = 'Y'
               JOIN GOODS WITH(NOLOCK)
                 ON BSN_GD.H_ID = GOODS.H_ID
                AND BSN_GD.S_ID = GOODS.S_ID
                AND GOODS.SHOP_ID = CASE WHEN ISNULL(SHOP.DN_GOODS, 'S') = 'S' THEN ? ELSE 'ALL' END
                AND BSN_GD.GD_ID = GOODS.GD_ID
               LEFT OUTER JOIN DISCOUNT AS DSC WITH(NOLOCK)
                 ON BSN_GD.H_ID = DSC.H_ID
                AND BSN_GD.S_ID = DSC.S_ID
                AND DSC.SHOP_ID = CASE WHEN ISNULL(SHOP.DN_DISCOUNT, 'S') = 'S' THEN ? ELSE 'ALL' END
                AND BSN_GD.DST_ID = DSC.DST_ID
         WHERE SHOP.H_ID = ?
           AND SHOP.S_ID = ?
           AND SHOP.SHOP_ID = CASE ? WHEN 'ALL' THEN SHOP.SHOP_ID ELSE ? END
           AND BSN_GD.BSN_DT BETWEEN ? AND ?
         GROUP BY BSN_GD.DST_ID, DSC.DST_NM, SHOP.SHOP_NM, GD_NM,
                  ISNULL(bg_bill_msg, '')
         ORDER BY shop_shop_nm, dsc_dst_nm
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        shop_id, shop_id, h_id, s_id, shop_id, shop_id, fm_dt, to_dt,
        shop_id, shop_id, h_id, s_id, shop_id, shop_id, fm_dt, to_dt,
    )))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭5: 할인 주문 분석 (PB: d_dst_bm_rtv)
# ──────────────────────────────────────────────
def fetch_dst_bm_rtv(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: str, to_dt: str,
) -> list:
    """
    할인 주문 분석 (할인이 적용된 주문 상세)
    PB: d_dst_bm_rtv.Retrieve(h_id, s_id, shop_id, fm_dt, to_dt)

    UNION ALL 2파트:
      Part1: BSN_DST 기반 (주문할인 있는 건)
      Part2: BSN_MST.B_GD_DST_AMT <> 0 (상품할인만 있는 건)
    """
    sql = """
        /* Part1: 주문할인이 있는 건 (BSN_DST JOIN) */
        SELECT SHOP.SHOP_ID  AS shop_shop_id,
               SHOP_NM       AS shop_nm,
               SHOP.SORT_NO  AS shop_sort_no,
               (SELECT CS_NM FROM CUSTOMER WITH(NOLOCK)
                 WHERE CUSTOMER.H_ID = BSN_MST.H_ID
                   AND CS_ID = BSN_MST.CS_ID) AS cs_nm,
               DST_NM AS dst_nm,
               ISNULL((SELECT SUSER_NM FROM SUSER WITH(NOLOCK)
                        WHERE H_ID = SHOP.H_ID
                          AND IF_ID = SDD.BD_SUSER_ID
                        GROUP BY SUSER_NM),
                      SDD.BD_SUSER_ID) AS suser_nm,
               BSN_MST.BSN_DT   AS bsn_mst_bsn_dt,
               BSN_MST.BSN_NO   AS bsn_no,
               BSN_MST.CS_ID    AS bsn_mst_cs_id,
               BSN_MST.B_GD_DST_AMT AS b_gd_dst_amt,
               BSN_MST.B_DST_AMT    AS b_dst_amt,
               BSN_MST.B_REAL_AMT   AS b_real_amt,
               BSN_MST.B_RCB_AMT    AS b_rcb_amt,
               BSN_MST.B_CASH_AMT   AS b_cash_amt,
               BSN_MST.B_CASH_RCT_YN AS b_cash_rct_yn,
               BSN_MST.B_CRT_AMT    AS b_crt_amt,
               BSN_MST.B_VCR_AMT    AS b_vcr_amt,
               BSN_MST.B_TICK_AMT   AS b_tick_amt,
               BSN_MST.B_PNT_AMT    AS b_pnt_amt,
               BSN_MST.B_OLN_AMT    AS b_oln_amt,
               BSN_MST.B_ETC_AMT    AS b_etc_amt,
               BSN_MST.B_SVC_CRG_AMT AS b_svc_crg_amt,   -- [CCSFG] PB d_dst_bm_rtv '봉사료'
               BSN_MST.CRET_USRID   AS cret_usrid,
               BSN_MST.CRET_DT      AS cret_dt,
               BSN_MST.MOD_USRID    AS mod_usrid,
               BSN_MST.MOD_DT       AS mod_dt,
               '' AS dst_gd_nm,
               SDD.memo             AS sdd_memo
          FROM SHOP WITH(NOLOCK)
               JOIN BSN_MST WITH(NOLOCK)
                 ON SHOP.H_ID = BSN_MST.H_ID
                AND SHOP.S_ID = BSN_MST.S_ID
                AND SHOP.SHOP_ID = BSN_MST.SHOP_ID
               JOIN (
                   SELECT BSN_DST.H_ID, BSN_DST.S_ID, BSN_DST.SHOP_ID,
                          BSN_DST.BSN_DT, BSN_DST.BSN_NO,
                          ISNULL(DST_NM, BSN_DST.DST_ID) AS DST_NM,
                          BD_SUSER_ID, BSN_DST.memo
                     FROM SHOP S2 WITH(NOLOCK)
                          JOIN BSN_DST WITH(NOLOCK)
                            ON BSN_DST.H_ID = S2.H_ID
                           AND BSN_DST.S_ID = S2.S_ID
                           AND BSN_DST.SHOP_ID = S2.SHOP_ID
                          LEFT OUTER JOIN DISCOUNT AS DSC WITH(NOLOCK)
                            ON BSN_DST.H_ID = DSC.H_ID
                           AND BSN_DST.S_ID = DSC.S_ID
                           AND DSC.SHOP_ID = CASE WHEN S2.dn_discount = 'S'
                                                  THEN BSN_DST.shop_id ELSE 'ALL' END
                           AND BSN_DST.DST_ID = DSC.DST_ID
               ) AS SDD
                 ON SDD.H_ID = BSN_MST.H_ID
                AND SDD.S_ID = BSN_MST.S_ID
                AND SDD.SHOP_ID = BSN_MST.SHOP_ID
                AND SDD.BSN_DT = BSN_MST.BSN_DT
                AND SDD.BSN_NO = BSN_MST.BSN_NO
         WHERE SHOP.H_ID = ?
           AND SHOP.S_ID = ?
           AND SHOP.SHOP_ID = CASE ? WHEN 'ALL' THEN SHOP.SHOP_ID ELSE ? END
           AND BSN_MST.BSN_DT BETWEEN ? AND ?

        UNION ALL

        /* Part2: 상품할인만 있는 건 (B_GD_DST_AMT <> 0, 주문할인 없는 건) */
        SELECT SHOP.SHOP_ID,
               SHOP_NM,
               SHOP.SORT_NO,
               (SELECT CS_NM FROM CUSTOMER WITH(NOLOCK)
                 WHERE CUSTOMER.H_ID = BSN_MST.H_ID
                   AND CS_ID = BSN_MST.CS_ID) AS CS_NM,
               '' AS dst_nm,
               ISNULL((SELECT SUSER_NM FROM SUSER WITH(NOLOCK)
                        WHERE H_ID = SHOP.H_ID
                          AND IF_ID = BSN_MST.B_OTD_FCT
                        GROUP BY SUSER_NM),
                      BSN_MST.B_OTD_FCT) AS SUSER_NM,
               BSN_MST.BSN_DT,
               BSN_MST.BSN_NO,
               BSN_MST.CS_ID,
               BSN_MST.B_GD_DST_AMT,
               BSN_MST.B_DST_AMT,
               BSN_MST.B_REAL_AMT,
               BSN_MST.B_RCB_AMT,
               BSN_MST.B_CASH_AMT,
               BSN_MST.B_CASH_RCT_YN,
               BSN_MST.B_CRT_AMT,
               BSN_MST.B_VCR_AMT,
               BSN_MST.B_TICK_AMT,
               BSN_MST.B_PNT_AMT,
               BSN_MST.B_OLN_AMT,
               BSN_MST.B_ETC_AMT,
               BSN_MST.B_SVC_CRG_AMT,
               BSN_MST.CRET_USRID,
               BSN_MST.CRET_DT,
               BSN_MST.MOD_USRID,
               BSN_MST.MOD_DT,
               (SELECT TOP 1 ISNULL(DST_NM, BG.DST_ID)
                  FROM DISCOUNT WITH(NOLOCK), BSN_GD BG WITH(NOLOCK)
                 WHERE DISCOUNT.H_ID = BG.H_ID
                   AND DISCOUNT.S_ID = BG.S_ID
                   AND DISCOUNT.SHOP_ID = CASE WHEN SHOP.dn_discount = 'S'
                                               THEN BG.shop_id ELSE 'ALL' END
                   AND DISCOUNT.DST_ID = BG.DST_ID
                   AND BG.H_ID = BSN_MST.H_ID
                   AND BG.S_ID = BSN_MST.S_ID
                   AND BG.SHOP_ID = BSN_MST.SHOP_ID
                   AND BG.BSN_DT = BSN_MST.BSN_DT
                   AND BG.BSN_NO = BSN_MST.BSN_NO
                   AND BG.DST_ID IS NOT NULL AND BG.DST_ID <> ''
               ) AS dst_gd_nm,
               '' AS sdd_memo
          FROM SHOP WITH(NOLOCK),
               BSN_MST WITH(NOLOCK)
         WHERE SHOP.H_ID = BSN_MST.H_ID
           AND SHOP.S_ID = BSN_MST.S_ID
           AND SHOP.SHOP_ID = BSN_MST.SHOP_ID
           AND BSN_MST.B_GD_DST_AMT <> 0
           AND SHOP.H_ID = ?
           AND SHOP.S_ID = ?
           AND SHOP.SHOP_ID = CASE ? WHEN 'ALL' THEN SHOP.SHOP_ID ELSE ? END
           AND BSN_MST.BSN_DT BETWEEN ? AND ?

         ORDER BY shop_sort_no, shop_shop_id, bsn_mst_bsn_dt, bsn_no
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        # Part1: h_id, s_id, shop_id×2, fm_dt, to_dt
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,
        # Part2: h_id, s_id, shop_id×2, fm_dt, to_dt
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,
    )))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 팝업: 할인 상세 (PB: d_dst_term_pop / w_dst_term_pop)
# 탭1 매장별 더블클릭 → 해당 매장/할인의 상품 내역
# ──────────────────────────────────────────────
def fetch_dst_term_detail(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: str, to_dt: str, dst_id: str,
) -> list:
    """
    할인 상세 팝업 (매장별 할인 상세 내역)
    PB: d_dst_term_pop.Retrieve(h_id, s_id, shop_id, fm_dt, to_dt, dst_id)
    """
    sql = """
        SELECT bsn_gd.DST_ID    AS dst_id,
               bsn_gd.BSN_DT    AS bsn_dt,
               bsn_gd.BSN_NO    AS bsn_no,
               bsn_gd.GD_ID     AS gd_id,
               ISNULL(goods.gd_nm, '매장전용상품') AS goods_gd_nm,
               bsn_gd.BG_STT_DT AS bg_stt_dt,
               bsn_gd.BG_QTY    AS bg_qty,
               bsn_gd.BG_UC     AS bg_uc,
               bsn_gd.BG_AMT    AS bg_amt,
               bsn_gd.BG_GD_DST_AMT AS bg_gd_dst_amt,
               0                 AS bg_dst_amt,
               bsn_gd.BG_GD_DST_AMT + 0 AS cal_dst_amt,
               bsn_gd.live_yn,
               bsn_gd.bg_odr_st
          FROM shop WITH(NOLOCK)
               JOIN bsn_gd WITH(NOLOCK)
                 ON shop.h_id = bsn_gd.h_id
                AND shop.s_id = bsn_gd.s_id
                AND shop.shop_id = bsn_gd.shop_id
               LEFT OUTER JOIN goods WITH(NOLOCK)
                 ON goods.h_id = bsn_gd.h_id
                AND goods.s_id = bsn_gd.s_id
                AND goods.shop_id = CASE ISNULL(dn_goods, 'S') WHEN 'S' THEN ? ELSE 'ALL' END
                AND bsn_gd.gd_id = goods.gd_id
         WHERE bsn_gd.h_id = ?
           AND bsn_gd.s_id = ?
           AND bsn_gd.shop_id = ?
           AND bsn_gd.bsn_dt BETWEEN ? AND ?
           AND bsn_gd.dst_id = ?
           AND bsn_gd.BG_GD_DST_AMT <> 0

        UNION ALL

        SELECT A.DST_ID,
               bsn_gd.BSN_DT,
               bsn_gd.BSN_NO,
               bsn_gd.GD_ID,
               ISNULL(goods.gd_nm, '매장전용상품'),
               bsn_gd.BG_STT_DT,
               bsn_gd.BG_QTY,
               bsn_gd.BG_UC,
               bsn_gd.BG_AMT,
               0,
               bsn_gd.BG_DST_AMT,
               0 + bsn_gd.BG_DST_AMT AS cal_dst_amt,
               bsn_gd.live_yn,
               bsn_gd.bg_odr_st
          FROM shop WITH(NOLOCK)
               JOIN bsn_gd WITH(NOLOCK)
                 ON shop.h_id = bsn_gd.h_id
                AND shop.s_id = bsn_gd.s_id
                AND shop.shop_id = bsn_gd.shop_id
               JOIN (
                   SELECT bsn_mst.h_id, bsn_mst.s_id, bsn_mst.shop_id,
                          bsn_mst.bsn_dt, bsn_mst.bsn_no, bsn_dst.dst_id
                     FROM bsn_mst WITH(NOLOCK), bsn_dst WITH(NOLOCK)
                    WHERE bsn_mst.h_id = bsn_dst.h_id
                      AND bsn_mst.s_id = bsn_dst.s_id
                      AND bsn_mst.shop_id = bsn_dst.shop_id
                      AND bsn_mst.bsn_dt = bsn_dst.bsn_dt
                      AND bsn_mst.bsn_no = bsn_dst.bsn_no
                      AND bsn_dst.dst_id = ?
                    GROUP BY bsn_mst.h_id, bsn_mst.s_id, bsn_mst.shop_id,
                             bsn_mst.bsn_dt, bsn_mst.bsn_no, bsn_dst.dst_id
               ) A
                 ON bsn_gd.h_id = A.h_id
                AND bsn_gd.s_id = A.s_id
                AND bsn_gd.shop_id = A.shop_id
                AND bsn_gd.bsn_dt = A.bsn_dt
                AND bsn_gd.bsn_no = A.bsn_no
               LEFT OUTER JOIN goods WITH(NOLOCK)
                 ON goods.h_id = bsn_gd.h_id
                AND goods.s_id = bsn_gd.s_id
                AND goods.shop_id = CASE ISNULL(dn_goods, 'S') WHEN 'S' THEN ? ELSE 'ALL' END
                AND bsn_gd.gd_id = goods.gd_id
         WHERE bsn_gd.h_id = ?
           AND bsn_gd.s_id = ?
           AND bsn_gd.shop_id = ?
           AND bsn_gd.bsn_dt BETWEEN ? AND ?
           AND bsn_gd.BG_DST_AMT <> 0
         ORDER BY bsn_dt, bsn_no, gd_id
    """
    cur = conn.cursor()
    cur.execute(sql, (
        shop_id, h_id, s_id, shop_id, fm_dt, to_dt, dst_id,
        dst_id,
        shop_id, h_id, s_id, shop_id, fm_dt, to_dt,
    ))
    return _rows_to_list(cur)
