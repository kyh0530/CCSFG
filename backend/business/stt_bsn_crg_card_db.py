import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal
from datetime import datetime


def _rows_to_dicts(cur):
    """cursor 결과를 dict 리스트로 변환 (Decimal, datetime 직렬화 포함)"""
    columns = [desc[0].lower() for desc in cur.description]
    result = []
    for row in cur.fetchall():
        d = {}
        for col, val in zip(columns, row):
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            elif isinstance(val, datetime):
                val = val.isoformat()
            d[col] = val
        result.append(d)
    return result


# ─────────────────────────────────────────────
# 탭1: 카드사별 집계/건별
# ─────────────────────────────────────────────

def fetch_tab1_all(conn: pyodbc.Connection, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭1 ① 전체 카드 – d_bsn_crg_card_sum_all (카드매출+미선수금+선불카드 UNION ALL → card_nm GROUP BY)"""
    sql = """
SELECT card_nm,
       MAX(sort_no) AS sort_no,
       MAX(sdc_day) AS sdc_day,
       SUM(sbc_real_amt) AS sbc_real_amt,
       SUM(sbc_cnt) AS sbc_cnt,
       SUM(sbc_apv_mkr_amt) AS sbc_apv_mkr_amt,
       SUM(sbc_apv_mkr_cnt) AS sbc_apv_mkr_cnt,
       SUM(sbc_apv_amt) AS sbc_apv_amt,
       SUM(sbc_apv_cnt) AS sbc_apv_cnt,
       SUM(sbc_gnr_amt) AS sbc_gnr_amt,
       SUM(sbc_ccl_amt) AS sbc_ccl_amt,
       SUM(sbc_ccl_cnt) AS sbc_ccl_cnt
  FROM (
    /* ── 1) 카드매출 (BSN_CRG + BSN_MST) ── */
    SELECT ISNULL(MIN(BC.CARD_NM), '카드단말기') AS card_nm,
           0 AS sort_no,
           COUNT(DISTINCT BC.BSN_DT) AS sdc_day,
           ISNULL(SUM(CASE WHEN (BC.LIVE_YN + BC.BC_CRG_PT + BM.LIVE_YN) IN ('YLY','YCY','RCY') THEN BC.BC_AMT ELSE 0 END), 0) AS sbc_real_amt,
           ISNULL(SUM(CASE WHEN (BC.LIVE_YN + BC.BC_CRG_PT + BM.LIVE_YN) IN ('YLY','YCY','RCY') THEN 1 ELSE 0 END), 0) AS sbc_cnt,
           ISNULL(SUM(CASE WHEN (BC.LIVE_YN + BC.BC_CRG_PT + BM.LIVE_YN) IN ('YLY','YCY') AND (BC.BA_NO IS NULL OR BC.BA_NO = 0) THEN BC.BC_AMT ELSE 0 END), 0) AS sbc_apv_mkr_amt,
           ISNULL(SUM(CASE WHEN (BC.LIVE_YN + BC.BC_CRG_PT + BM.LIVE_YN) IN ('YLY','YCY') AND (BC.BA_NO IS NULL OR BC.BA_NO = 0) THEN 1 ELSE 0 END), 0) AS sbc_apv_mkr_cnt,
           ISNULL(SUM(CASE WHEN BC.BC_CRG_PT IN ('D','L') AND BC.BA_NO > 0 THEN BC.BC_AMT ELSE 0 END), 0) AS sbc_apv_amt,
           ISNULL(SUM(CASE WHEN BC.BC_CRG_PT IN ('D','L') AND BC.BA_NO > 0 THEN 1 ELSE 0 END), 0) AS sbc_apv_cnt,
           ISNULL(SUM(CASE WHEN BC.BC_CRG_PT IN ('D','L') THEN BC.BC_AMT ELSE 0 END), 0) AS sbc_gnr_amt,
           ISNULL(SUM(CASE WHEN BC.BC_CRG_PT = 'C' THEN BC.BC_AMT ELSE 0 END), 0) AS sbc_ccl_amt,
           ISNULL(SUM(CASE WHEN BC.BC_CRG_PT = 'C' THEN 1 ELSE 0 END), 0) AS sbc_ccl_cnt
      FROM SHOP WITH(NOLOCK)
           JOIN BSN_MST AS BM WITH(NOLOCK)
                 ON SHOP.H_ID = BM.H_ID AND SHOP.S_ID = BM.S_ID AND SHOP.SHOP_ID = BM.SHOP_ID
           JOIN (
                SELECT H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, BC_CRG_PT,
                       BSN_CRG.LIVE_YN AS LIVE_YN, BA_NO, BC_AMT, ACQ_ID, BC_VAN_NM,
                       CASE WHEN BC_ST = 'P' AND ACQ_ID = 'KK'     THEN 'K'
                            WHEN BC_ST = 'P' AND BC_OTD_ID = 'PAYPRO' THEN 'D'
                            ELSE BC_ST END AS BC_ST,
                       ISNULL(ACQ_NM, '미확인') AS CARD_NM
                FROM BSN_CRG WITH(NOLOCK)
                WHERE H_ID = ?
                  AND BSN_DT BETWEEN ? AND ?
                  AND (bc_st = 'D' OR (bc_st = 'P' AND bc_kd_st <> ''))
                  AND (BC_KD_ST IS NULL OR BC_KD_ST <> 'X')
           ) AS BC
             ON BC.H_ID = BM.H_ID AND BC.S_ID = BM.S_ID AND BC.SHOP_ID = BM.SHOP_ID
            AND BC.BSN_DT = BM.BSN_DT AND BC.BSN_NO = BM.BSN_NO
     WHERE BM.H_ID = ?
       AND BM.S_ID = CASE ISNULL(?, '') WHEN '' THEN SHOP.S_ID ELSE ? END
       AND BM.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN BM.SHOP_ID ELSE ? END
       AND BM.BSN_DT BETWEEN ? AND ?
     GROUP BY ISNULL(BC.ACQ_ID, 'ZZ')

    UNION ALL

    /* ── 2) 미/선수금 (BSN_CS_TICK) ── */
    SELECT card_nm, 0 AS sort_no, cnt_dt AS sdc_day,
           SUM(bct_amt) AS sbc_real_amt,
           SUM(bc_pos_cnt + bc_tml_cnt + bct_ccl_cnt) AS sbc_cnt,
           SUM(bc_tml_amt) AS sbc_apv_mkr_amt,
           SUM(bc_tml_cnt) AS sbc_apv_mkr_cnt,
           SUM(bc_pos_amt) AS sbc_apv_amt,
           SUM(bc_pos_cnt) AS sbc_apv_cnt,
           SUM(bct_amt + bct_ccl_amt) AS sbc_gnr_amt,
           SUM(bct_ccl_amt) AS sbc_ccl_amt,
           SUM(bct_ccl_cnt) AS sbc_ccl_cnt
      FROM (
        SELECT COUNT(DISTINCT bsn_dt) AS cnt_dt,
               ISNULL(card_nm, '카드단말기') AS card_nm,
               SUM(CASE WHEN bct_ccl_yn = 'L' THEN bct_amt ELSE 0 END) AS bct_amt,
               SUM(CASE WHEN bct_ccl_yn = 'C' THEN bct_amt ELSE 0 END) AS bct_ccl_amt,
               SUM(CASE WHEN bct_ccl_yn = 'L' THEN 1 ELSE 0 END) AS bct_cnt,
               SUM(CASE WHEN bct_ccl_yn = 'C' THEN 1 ELSE 0 END) AS bct_ccl_cnt,
               SUM(CASE WHEN ISNULL(ba_no, 0) <> 0 THEN bct_amt ELSE 0 END) AS bc_pos_amt,
               SUM(CASE WHEN ISNULL(ba_no, 0) <> 0 THEN 1 ELSE 0 END) AS bc_pos_cnt,
               SUM(CASE WHEN ISNULL(ba_no, 0) <> 0 THEN 0 ELSE bct_amt END) AS bc_tml_amt,
               SUM(CASE WHEN ISNULL(ba_no, 0) <> 0 THEN 0 ELSE 1 END) AS bc_tml_cnt
          FROM SHOP WITH(NOLOCK)
               JOIN bsn_cs_tick WITH(NOLOCK)
                    ON SHOP.H_ID = bsn_cs_tick.H_ID AND SHOP.S_ID = bsn_cs_tick.S_ID
                   AND SHOP.SHOP_ID = bsn_cs_tick.SHOP_ID
               LEFT JOIN card_info WITH(NOLOCK)
                    ON bsn_cs_tick.van_id = card_info.van_id
                   AND bsn_cs_tick.bct_acq_id = card_info.isu_id
         WHERE bsn_cs_tick.h_id = ?
           AND bsn_cs_tick.s_id = ?
           AND bsn_cs_tick.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN bsn_cs_tick.shop_id ELSE ? END
           AND bsn_cs_tick.bsn_dt BETWEEN ? AND ?
           AND bct_st = 'I' AND bct_crg_st = 'D'
         GROUP BY ISNULL(card_nm, '카드단말기')
      ) AS BCT
     GROUP BY card_nm, cnt_dt

    UNION ALL

    /* ── 3) 선불카드 (PREPAID_CARD_ENTRY) ── */
    SELECT card_nm, 0 AS sort_no, cnt_dt AS sdc_day,
           SUM(ppce_amt) AS sbc_real_amt,
           SUM(bc_tml_cnt + bc_pos_cnt + ppce_ccl_cnt) AS sbc_cnt,
           SUM(bc_tml_amt) AS sbc_apv_mkr_amt,
           SUM(bc_tml_cnt) AS sbc_apv_mkr_cnt,
           SUM(bc_pos_amt) AS sbc_apv_amt,
           SUM(bc_pos_cnt) AS sbc_apv_cnt,
           SUM(ppce_amt + ppce_ccl_amt) AS sbc_gnr_amt,
           SUM(ppce_ccl_amt) AS sbc_ccl_amt,
           SUM(ppce_ccl_cnt) AS sbc_ccl_cnt
      FROM (
        SELECT COUNT(DISTINCT bsn_dt) AS cnt_dt,
               ISNULL(card_nm, '카드단말기') AS card_nm,
               SUM(CASE WHEN ppce_amt > 0 THEN ppce_amt ELSE 0 END) AS ppce_amt,
               SUM(CASE WHEN ppce_amt < 0 THEN ppce_amt ELSE 0 END) AS ppce_ccl_amt,
               SUM(CASE WHEN ppce_amt > 0 THEN 1 ELSE 0 END) AS bct_cnt,
               SUM(CASE WHEN ppce_amt < 0 THEN 1 ELSE 0 END) AS ppce_ccl_cnt,
               SUM(CASE WHEN ISNULL(ppce_apv_nb, '') <> '' THEN ppce_amt ELSE 0 END) AS bc_pos_amt,
               SUM(CASE WHEN ISNULL(ppce_apv_nb, '') <> '' THEN 0 ELSE ppce_amt END) AS bc_tml_amt,
               SUM(CASE WHEN ISNULL(ppce_apv_nb, '') <> '' THEN 1 ELSE 0 END) AS bc_pos_cnt,
               SUM(CASE WHEN ISNULL(ppce_apv_nb, '') <> '' THEN 0 ELSE 1 END) AS bc_tml_cnt
          FROM SHOP WITH(NOLOCK),
               prepaid_card_entry WITH(NOLOCK)
               LEFT JOIN card_info WITH(NOLOCK)
                    ON prepaid_card_entry.van_id = card_info.van_id
                   AND prepaid_card_entry.acq_id = card_info.isu_id
         WHERE shop.h_id = prepaid_card_entry.h_id
           AND shop.shop_id = prepaid_card_entry.shop_id
           AND shop.h_id = ?
           AND shop.s_id = ?
           AND prepaid_card_entry.s_id = 'ALL'
           AND shop.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop.shop_id ELSE ? END
           AND prepaid_card_entry.bsn_dt BETWEEN ? AND ?
           AND ppce_st = 'S' AND bc_st = 'D'
         GROUP BY ISNULL(card_nm, '카드단말기')
      ) AS BEC
     GROUP BY card_nm, cnt_dt
  ) AS A
GROUP BY card_nm
ORDER BY MAX(sort_no), card_nm
"""
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        h_id, fm_dt, to_dt,                                  # 서브쿼리 필터 (3)
        h_id, s_id, s_id, shop_id, shop_id, fm_dt, to_dt,    # 카드매출 WHERE (7)
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,          # 미선수금 (6)
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,          # 선불카드 (6)
    )))
    return _rows_to_dicts(cur)


def fetch_tab1_acq(conn: pyodbc.Connection, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭1 ② 매출 집계 – d_stt_bsn_crg_acq (stt_bsn_crg 테이블 기반 카드사별 집계)"""
    sql = """
SELECT stt_bsn_crg.sbc_van_nm,
       ISNULL(stt_bsn_crg.isu_id, '') AS sbc_no,
       ISNULL(card_info.card_nm, '카드단말기') AS card_nm,
       ISNULL(card_info.sort_no, 999) AS sort_no,
       COUNT(DISTINCT stt_bsn_crg.bsn_dt) AS sdc_day,
       ISNULL(SUM(stt_bsn_crg.sbc_real_amt), 0) AS sbc_real_amt,
       ISNULL(SUM(stt_bsn_crg.sbc_vos_amt),  0) AS sbc_vos_amt,
       ISNULL(SUM(stt_bsn_crg.sbc_tax_amt),  0) AS sbc_tax_amt,
       ISNULL(SUM(stt_bsn_crg.sbc_taxf_amt), 0) AS sbc_taxf_amt,
       ISNULL(SUM(stt_bsn_crg.sbc_svc_crg_amt), 0) AS sbc_svc_crg_amt,
       ISNULL(SUM(stt_bsn_crg.sbc_cms_amt),  0) AS sbc_cms_amt,
       ISNULL(SUM(stt_bsn_crg.sbc_cnt),      0) AS sbc_cnt,
       ISNULL(SUM(stt_bsn_crg.sbc_apv_mkr_amt), 0) AS sbc_apv_mkr_amt,
       ISNULL(SUM(stt_bsn_crg.sbc_apv_mkr_cnt), 0) AS sbc_apv_mkr_cnt,
       ISNULL(SUM(stt_bsn_crg.sbc_odr_apv_mkr_cnt), 0) AS sbc_odr_apv_mkr_cnt,
       ISNULL(SUM(stt_bsn_crg.sbc_apv_amt),  0) AS sbc_apv_amt,
       ISNULL(SUM(stt_bsn_crg.sbc_apv_cnt),  0) AS sbc_apv_cnt,
       ISNULL(SUM(stt_bsn_crg.sbc_odr_apv_cnt), 0) AS sbc_odr_apv_cnt,
       ISNULL(SUM(stt_bsn_crg.sbc_gnr_amt),  0) AS sbc_gnr_amt,
       ISNULL(SUM(stt_bsn_crg.sbc_gnr_cnt),  0) AS sbc_gnr_cnt,
       ISNULL(SUM(stt_bsn_crg.sbc_odr_gnr_cnt), 0) AS sbc_odr_gnr_cnt,
       ISNULL(SUM(stt_bsn_crg.sbc_ccl_amt),  0) AS sbc_ccl_amt,
       ISNULL(SUM(stt_bsn_crg.sbc_ccl_cnt),  0) AS sbc_ccl_cnt,
       ISNULL(SUM(stt_bsn_crg.sbc_odr_ccl_cnt), 0) AS sbc_odr_ccl_cnt
  FROM shop WITH(NOLOCK),
       stt_bsn_crg WITH(NOLOCK)
       LEFT JOIN card_info WITH(NOLOCK)
              ON stt_bsn_crg.sbc_van_nm = card_info.van_id
             AND stt_bsn_crg.isu_id     = card_info.isu_id
 WHERE shop.h_id    = stt_bsn_crg.h_id
   AND shop.s_id    = stt_bsn_crg.s_id
   AND shop.shop_id = stt_bsn_crg.shop_id
   AND stt_bsn_crg.sbc_st = 'SDB'
   AND stt_bsn_crg.h_id   = ?
   AND stt_bsn_crg.s_id   = ?
   AND stt_bsn_crg.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN stt_bsn_crg.shop_id ELSE ? END
   AND stt_bsn_crg.bsn_dt BETWEEN ? AND ?
 GROUP BY shop.h_id, shop.s_id, stt_bsn_crg.sbc_van_nm,
          ISNULL(stt_bsn_crg.isu_id, ''), card_info.card_nm,
          ISNULL(card_info.sort_no, 999)
 ORDER BY sort_no, card_nm
"""
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_dicts(cur)


def fetch_tab1_ppc(conn: pyodbc.Connection, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭1 ③ 선불카드 – d_bsn_crg_card_acq_ppc"""
    sql = """
SELECT '선불카드' AS flag,
       prepaid_card_entry.bsn_dt, prepaid_card_entry.ppce_no AS bsn_no, prepaid_card_entry.acq_id,
       ISNULL(card_nm, '카드단말기') AS card_nm,
       ppce_crg_card_amt AS bc_amt, NULL AS bc_card_nb,
       prepaid_card_entry.live_yn AS bc_crg_pt,
       ppce_dt AS bc_apv_dt, NULL AS bc_biz_no,
       ppce_apv_nb AS bc_apv_nb, NULL AS bc_apv_ver, NULL AS pos_id
FROM prepaid_card_entry WITH(NOLOCK)
     LEFT JOIN card_info WITH(NOLOCK)
          ON prepaid_card_entry.van_id = card_info.van_id
         AND prepaid_card_entry.acq_id = card_info.isu_id
WHERE prepaid_card_entry.h_id = ?
  AND prepaid_card_entry.s_id = 'ALL'
  AND prepaid_card_entry.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN prepaid_card_entry.shop_id ELSE ? END
  AND prepaid_card_entry.bsn_dt BETWEEN ? AND ?
  AND ppce_st = 'S'
  AND bc_st = 'D'
"""
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_dicts(cur)


def fetch_tab1_bec(conn: pyodbc.Connection, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭1 ④ 상품권 – d_bsn_crg_card_acq_bec"""
    sql = """
SELECT 'C' AS flag,
       bsn_etc_crg.bsn_dt, bsn_etc_crg.bec_no AS bsn_no, bsn_etc_crg.acq_id,
       ISNULL(card_nm, '카드단말기') AS card_nm,
       bec_amt AS bc_amt, NULL AS bc_card_nb,
       bec_ccl_yn AS bc_crg_pt,
       ISNULL(bec_apv_dt, bec_crg_dt) AS bc_apv_dt, NULL AS bc_biz_no,
       bec_tml_no AS bc_apv_nb, NULL AS bc_apv_ver, NULL AS pos_id,
       shop.memo
FROM SHOP WITH(NOLOCK)
     JOIN bsn_etc_crg WITH(NOLOCK)
          ON SHOP.H_ID = bsn_etc_crg.H_ID AND SHOP.S_ID = bsn_etc_crg.S_ID AND SHOP.SHOP_ID = bsn_etc_crg.SHOP_ID
     LEFT JOIN card_info WITH(NOLOCK)
          ON bsn_etc_crg.bec_apv_van = card_info.van_id AND bsn_etc_crg.acq_id = card_info.isu_id
WHERE SHOP.h_id = ?
  AND SHOP.s_id = ?
  AND SHOP.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SHOP.shop_id ELSE ? END
  AND bsn_etc_crg.bsn_dt BETWEEN ? AND ?
  AND bec_st = 'C'
  AND bec_crg_st = 'D'
"""
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_dicts(cur)


def fetch_tab1_bct(conn: pyodbc.Connection, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭1 ⑤ 미선수금 – d_bsn_crg_card_acq_bct"""
    sql = """
SELECT 'B' AS flag,
       bsn_cs_tick.bsn_dt, bsn_cs_tick.bct_no AS bsn_no, bsn_cs_tick.bct_acq_id AS acq_id,
       ISNULL(card_nm, '카드단말기') AS card_nm,
       bct_amt AS bc_amt, bct_card_nb AS bc_card_nb,
       bct_ccl_yn AS bc_crg_pt,
       bct_dt AS bc_apv_dt, NULL AS bc_biz_no,
       bct_crg_no AS bc_apv_nb, NULL AS bc_apv_ver,
       ISNULL(P.pos_nm, bsn_cs_tick.pos_id) AS pos_id,
       shop.memo
FROM SHOP WITH(NOLOCK)
     JOIN bsn_cs_tick WITH(NOLOCK)
          ON SHOP.H_ID = bsn_cs_tick.H_ID AND SHOP.S_ID = bsn_cs_tick.S_ID AND SHOP.SHOP_ID = bsn_cs_tick.SHOP_ID
     LEFT JOIN card_info WITH(NOLOCK)
          ON bsn_cs_tick.van_id = card_info.van_id AND bsn_cs_tick.bct_acq_id = card_info.isu_id
     LEFT JOIN pos P WITH(NOLOCK)
          ON P.h_id = bsn_cs_tick.h_id AND P.s_id = bsn_cs_tick.s_id AND P.shop_id = bsn_cs_tick.shop_id AND P.pos_id = bsn_cs_tick.pos_id
WHERE SHOP.h_id = ?
  AND SHOP.s_id = ?
  AND SHOP.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SHOP.shop_id ELSE ? END
  AND bsn_cs_tick.bsn_dt BETWEEN ? AND ?
  AND bct_st = 'I'
  AND bct_crg_st = 'D'
"""
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_dicts(cur)


# ─────────────────────────────────────────────
# 탭2: 카드사별 세부 내역
# ─────────────────────────────────────────────

def fetch_tab2_all(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭2 ① 전체 – d_bsn_crg_card_acq_all (매출+미선수금+상품권+선불 UNION ALL)"""
    sql = """
SELECT CASE WHEN bc_st='D' THEN '일반결제' WHEN bc_st='P' THEN '간편결제' ELSE '' END AS flag,
       bsn_dt, bsn_no, acq_id,
       RTRIM(ISNULL(card_nm, ISNULL(acq_nm,'카드단말기'))) AS card_nm,
       bc_amt, bc_card_nb, bc_crg_pt, bc_apv_dt, bc_biz_no, bc_apv_nb, bc_apv_ver,
       ISNULL(P.pos_nm, bsn_crg.pos_id) AS pos_id,
       bsn_crg.live_yn
  FROM SHOP WITH(NOLOCK)
       JOIN bsn_crg WITH(NOLOCK) ON SHOP.H_ID=bsn_crg.H_ID AND SHOP.S_ID=bsn_crg.S_ID AND SHOP.SHOP_ID=bsn_crg.SHOP_ID
       LEFT JOIN card_info WITH(NOLOCK) ON bsn_crg.bc_van_nm=card_info.van_id AND bsn_crg.acq_id=card_info.isu_id
       LEFT JOIN pos P WITH(NOLOCK) ON P.h_id=bsn_crg.h_id AND P.s_id=bsn_crg.s_id AND P.shop_id=bsn_crg.shop_id AND P.pos_id=bsn_crg.pos_id
 WHERE SHOP.h_id=? AND SHOP.s_id=?
   AND SHOP.shop_id=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN SHOP.shop_id ELSE ? END
   AND bsn_crg.bsn_dt BETWEEN ? AND ?
   AND (bc_st='D' OR (bc_st='P' AND bc_kd_st<>''))
UNION ALL
SELECT '미선수금' AS flag,
       bsn_dt, bct_no AS bsn_no, bct_acq_id AS acq_id,
       ISNULL(card_nm,'카드단말기') AS card_nm,
       bct_amt AS bc_amt, bct_card_nb AS bc_card_nb, bct_ccl_yn AS bc_crg_pt,
       bct_dt AS bc_apv_dt, NULL AS bc_biz_no, bct_crg_no AS bc_apv_nb, NULL AS bc_apv_ver,
       ISNULL(P.pos_nm, bsn_cs_tick.pos_id) AS pos_id,
       bsn_cs_tick.live_yn
  FROM SHOP WITH(NOLOCK)
       JOIN bsn_cs_tick WITH(NOLOCK) ON SHOP.H_ID=bsn_cs_tick.H_ID AND SHOP.S_ID=bsn_cs_tick.S_ID AND SHOP.SHOP_ID=bsn_cs_tick.SHOP_ID
       LEFT JOIN card_info WITH(NOLOCK) ON bsn_cs_tick.van_id=card_info.van_id AND bsn_cs_tick.bct_acq_id=card_info.isu_id
       LEFT JOIN pos P WITH(NOLOCK) ON P.h_id=bsn_cs_tick.h_id AND P.s_id=bsn_cs_tick.s_id AND P.shop_id=bsn_cs_tick.shop_id AND P.pos_id=bsn_cs_tick.pos_id
 WHERE SHOP.h_id=? AND SHOP.s_id=?
   AND SHOP.shop_id=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN SHOP.shop_id ELSE ? END
   AND bsn_cs_tick.bsn_dt BETWEEN ? AND ?
   AND bct_st='I' AND bct_crg_st='D'
UNION ALL
SELECT '상품권' AS flag,
       bsn_dt, bec_no AS bsn_no, acq_id,
       ISNULL(card_nm,'카드단말기') AS card_nm,
       bec_amt AS bc_amt, NULL AS bc_card_nb, bec_ccl_yn AS bc_crg_pt,
       ISNULL(bec_apv_dt,bec_crg_dt) AS bc_apv_dt, NULL AS bc_biz_no,
       bec_tml_no AS bc_apv_nb, NULL AS bc_apv_ver, NULL AS pos_id,
       bsn_etc_crg.live_yn
  FROM SHOP WITH(NOLOCK)
       JOIN bsn_etc_crg WITH(NOLOCK) ON SHOP.H_ID=bsn_etc_crg.H_ID AND SHOP.S_ID=bsn_etc_crg.S_ID AND SHOP.SHOP_ID=bsn_etc_crg.SHOP_ID
       LEFT JOIN card_info WITH(NOLOCK) ON bsn_etc_crg.bec_apv_van=card_info.van_id AND bsn_etc_crg.acq_id=card_info.isu_id
 WHERE SHOP.h_id=? AND SHOP.s_id=?
   AND SHOP.shop_id=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN SHOP.shop_id ELSE ? END
   AND bsn_etc_crg.bsn_dt BETWEEN ? AND ?
   AND bec_st='C' AND bec_crg_st='D'
UNION ALL
SELECT '선불카드' AS flag,
       bsn_dt, ppce_no AS bsn_no, acq_id,
       ISNULL(card_nm,'카드단말기') AS card_nm,
       ppce_crg_card_amt AS bc_amt, NULL AS bc_card_nb,
       CASE prepaid_card_entry.live_yn WHEN 'Y' THEN 'L' ELSE 'D' END AS bc_crg_pt,
       ppce_dt AS bc_apv_dt, NULL AS bc_biz_no, ppce_apv_nb AS bc_apv_nb, NULL AS bc_apv_ver,
       NULL AS pos_id, prepaid_card_entry.live_yn
  FROM prepaid_card_entry WITH(NOLOCK)
       LEFT JOIN card_info WITH(NOLOCK) ON prepaid_card_entry.van_id=card_info.van_id AND prepaid_card_entry.acq_id=card_info.isu_id
 WHERE prepaid_card_entry.h_id=?
   AND prepaid_card_entry.s_id='ALL'
   AND prepaid_card_entry.shop_id=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN prepaid_card_entry.shop_id ELSE ? END
   AND prepaid_card_entry.bsn_dt BETWEEN ? AND ?
   AND ppce_st='S' AND bc_st='D'
 ORDER BY acq_id, bsn_dt, bsn_no, flag
"""
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,              # 매출 (6)
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,              # 미선수금 (6)
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,              # 상품권 (6)
        h_id, shop_id, shop_id, fm_dt, to_dt,                     # 선불카드 (5)
    )))
    return _rows_to_dicts(cur)


def fetch_tab2_acq(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭2 ② 매출 – d_bsn_crg_card_acq (일반결제+간편결제 건별, live_yn 포함)"""
    sql = """
SELECT CASE WHEN bc_st='D' THEN '일반결제' WHEN bc_st='P' THEN '간편결제' ELSE '' END AS flag,
       bsn_dt, bsn_no, acq_id,
       RTRIM(ISNULL(card_nm, ISNULL(acq_nm,'카드단말기'))) AS card_nm,
       bc_amt, bc_card_nb, bc_crg_pt, bsn_crg.live_yn,
       bc_apv_dt, bc_biz_no, bc_apv_nb, bc_apv_ver,
       ISNULL(P.pos_nm, bsn_crg.pos_id) AS pos_id
  FROM SHOP WITH(NOLOCK)
       JOIN bsn_crg WITH(NOLOCK) ON SHOP.H_ID=bsn_crg.H_ID AND SHOP.S_ID=bsn_crg.S_ID AND SHOP.SHOP_ID=bsn_crg.SHOP_ID
       LEFT JOIN card_info WITH(NOLOCK) ON bsn_crg.bc_van_nm=card_info.van_id AND bsn_crg.acq_id=card_info.isu_id
       LEFT JOIN pos P WITH(NOLOCK) ON P.h_id=bsn_crg.h_id AND P.s_id=bsn_crg.s_id AND P.shop_id=bsn_crg.shop_id AND P.pos_id=bsn_crg.pos_id
 WHERE SHOP.h_id=? AND SHOP.s_id=?
   AND SHOP.shop_id=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN SHOP.shop_id ELSE ? END
   AND bsn_crg.bsn_dt BETWEEN ? AND ?
   AND (bc_st='D' OR (bc_st='P' AND bc_kd_st<>''))
 ORDER BY acq_id, bsn_dt, bsn_no, flag
"""
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_dicts(cur)


# ★ tab2 전용 wrapper – tab1과 동일 SQL이지만 라우터에서 명확하게 분리
def fetch_tab2_bec(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭2 ③ 상품권 판매 (tab1_bec과 동일 SQL)"""
    return fetch_tab1_bec(conn, h_id, s_id, shop_id, fm_dt, to_dt)


def fetch_tab2_bct(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭2 ④ 미/선수금 카드입금 (tab1_bct와 동일 SQL)"""
    return fetch_tab1_bct(conn, h_id, s_id, shop_id, fm_dt, to_dt)


def fetch_tab2_ppc(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭2 ⑤ 선불카드 구매 (tab1_ppc와 동일 SQL)"""
    return fetch_tab1_ppc(conn, h_id, s_id, shop_id, fm_dt, to_dt)


# ─────────────────────────────────────────────
# 탭3: 전체 승인 내역
# PB: 라디오 5개 (매출/전체/상품권/미선수금/선불카드)
#     체크박스 필터 (포스승인/단말기승인)는 클라이언트에서 apv_flag로 처리
# ─────────────────────────────────────────────

def fetch_tab3_card(conn: pyodbc.Connection, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭3 매출 – d_bsn_crg_card (sort: bsn_dt, bsn_no, bc_apv_dt, acq_id, card_nm)"""
    sql = """
SELECT bsn_crg.bsn_dt, bsn_crg.bsn_no, bsn_crg.acq_id,
       RTRIM(ISNULL(card_nm, ISNULL(acq_nm,'카드단말기'))) AS card_nm,
       bsn_crg.bc_amt, bsn_crg.bc_card_nb, bsn_crg.bc_crg_pt,
       bsn_crg.bc_apv_dt, bsn_crg.bc_biz_no, bsn_crg.bc_apv_nb, bsn_crg.bc_apv_ver,
       bsn_crg.live_yn,
       ISNULL(P.pos_nm, bsn_crg.pos_id) AS pos_id,
       shop.shop_nm, shop.memo,
       CASE WHEN (ba_no IS NULL OR ba_no=0) THEN 'N' ELSE 'Y' END AS apv_flag
FROM SHOP WITH(NOLOCK)
     JOIN bsn_crg WITH(NOLOCK) ON SHOP.H_ID=bsn_crg.H_ID AND SHOP.S_ID=bsn_crg.S_ID AND SHOP.SHOP_ID=bsn_crg.SHOP_ID
     LEFT JOIN card_info WITH(NOLOCK) ON bsn_crg.bc_van_nm=card_info.van_id AND bsn_crg.acq_id=card_info.isu_id
     LEFT JOIN pos P WITH(NOLOCK) ON P.h_id=bsn_crg.h_id AND P.s_id=bsn_crg.s_id AND P.shop_id=bsn_crg.shop_id AND P.pos_id=bsn_crg.pos_id
WHERE SHOP.h_id=? AND SHOP.s_id=?
  AND SHOP.shop_id=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN SHOP.shop_id ELSE ? END
  AND bsn_crg.bsn_dt BETWEEN ? AND ?
  AND (bc_st='D' OR (bc_st='P' AND bc_kd_st<>''))
 ORDER BY bsn_crg.bsn_dt, bsn_crg.bsn_no, bsn_crg.bc_apv_dt, bsn_crg.acq_id
"""
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_dicts(cur)


def fetch_tab3_all(conn: pyodbc.Connection, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭3 전체 – d_bsn_crg_card_all (매출+미선수금+상품권+선불 UNION ALL, apv_flag 포함)
    sort: bc_apv_dt, shop_nm, bsn_dt, bsn_no, acq_id, card_nm, flag"""
    sql = """
SELECT 'A' AS flag,
       bsn_crg.bsn_dt, bsn_crg.bsn_no, bsn_crg.acq_id,
       RTRIM(ISNULL(card_nm, ISNULL(acq_nm,'카드단말기'))) AS card_nm,
       bsn_crg.bc_amt, bsn_crg.bc_card_nb, bsn_crg.bc_crg_pt,
       bsn_crg.bc_apv_dt, bsn_crg.bc_biz_no, bsn_crg.bc_apv_nb, bsn_crg.bc_apv_ver,
       ISNULL(P.pos_nm, bsn_crg.pos_id) AS pos_id,
       bsn_crg.live_yn,
       shop.shop_nm, shop.memo,
       CASE WHEN (ba_no IS NULL OR ba_no=0) THEN 'N' ELSE 'Y' END AS apv_flag
  FROM SHOP WITH(NOLOCK)
       JOIN bsn_crg WITH(NOLOCK) ON SHOP.H_ID=bsn_crg.H_ID AND SHOP.S_ID=bsn_crg.S_ID AND SHOP.SHOP_ID=bsn_crg.SHOP_ID
       LEFT JOIN card_info WITH(NOLOCK) ON bsn_crg.bc_van_nm=card_info.van_id AND bsn_crg.acq_id=card_info.isu_id
       LEFT JOIN pos P WITH(NOLOCK) ON P.h_id=bsn_crg.h_id AND P.s_id=bsn_crg.s_id AND P.shop_id=bsn_crg.shop_id AND P.pos_id=bsn_crg.pos_id
 WHERE SHOP.h_id=? AND SHOP.s_id=?
   AND SHOP.shop_id=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN SHOP.shop_id ELSE ? END
   AND bsn_crg.bsn_dt BETWEEN ? AND ?
   AND (bc_st='D' OR (bc_st='P' AND bc_kd_st<>''))
UNION ALL
SELECT 'B' AS flag,
       bsn_cs_tick.bsn_dt, bsn_cs_tick.bct_no AS bsn_no, bsn_cs_tick.bct_acq_id AS acq_id,
       ISNULL(card_nm,'카드단말기') AS card_nm,
       bct_amt AS bc_amt, bct_card_nb AS bc_card_nb, bct_ccl_yn AS bc_crg_pt,
       bct_dt AS bc_apv_dt, NULL AS bc_biz_no, bct_crg_no AS bc_apv_nb, NULL AS bc_apv_ver,
       ISNULL(P.pos_nm, bsn_cs_tick.pos_id) AS pos_id,
       bsn_cs_tick.live_yn,
       shop.shop_nm, shop.memo,
       CASE WHEN (bsn_cs_tick.ba_no IS NULL OR bsn_cs_tick.ba_no=0) THEN 'N' ELSE 'Y' END AS apv_flag
  FROM SHOP WITH(NOLOCK)
       JOIN bsn_cs_tick WITH(NOLOCK) ON SHOP.H_ID=bsn_cs_tick.H_ID AND SHOP.S_ID=bsn_cs_tick.S_ID AND SHOP.SHOP_ID=bsn_cs_tick.SHOP_ID
       LEFT JOIN card_info WITH(NOLOCK) ON bsn_cs_tick.van_id=card_info.van_id AND bsn_cs_tick.bct_acq_id=card_info.isu_id
       LEFT JOIN pos P WITH(NOLOCK) ON P.h_id=bsn_cs_tick.h_id AND P.s_id=bsn_cs_tick.s_id AND P.shop_id=bsn_cs_tick.shop_id AND P.pos_id=bsn_cs_tick.pos_id
 WHERE SHOP.h_id=? AND SHOP.s_id=?
   AND SHOP.shop_id=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN SHOP.shop_id ELSE ? END
   AND bsn_cs_tick.bsn_dt BETWEEN ? AND ?
   AND bct_st='I' AND bct_crg_st='D'
UNION ALL
SELECT 'C' AS flag,
       bsn_etc_crg.bsn_dt, bsn_etc_crg.bec_no AS bsn_no, bsn_etc_crg.acq_id,
       ISNULL(card_nm,'카드단말기') AS card_nm,
       bec_amt AS bc_amt, NULL AS bc_card_nb, bec_ccl_yn AS bc_crg_pt,
       ISNULL(bec_apv_dt,bec_crg_dt) AS bc_apv_dt, NULL AS bc_biz_no,
       bec_tml_no AS bc_apv_nb, NULL AS bc_apv_ver, NULL AS pos_id,
       bsn_etc_crg.live_yn,
       shop.shop_nm, shop.memo,
       CASE WHEN (bsn_etc_crg.ba_no IS NULL OR bsn_etc_crg.ba_no=0) THEN 'N' ELSE 'Y' END AS apv_flag
  FROM SHOP WITH(NOLOCK)
       JOIN bsn_etc_crg WITH(NOLOCK) ON SHOP.H_ID=bsn_etc_crg.H_ID AND SHOP.S_ID=bsn_etc_crg.S_ID AND SHOP.SHOP_ID=bsn_etc_crg.SHOP_ID
       LEFT JOIN card_info WITH(NOLOCK) ON bsn_etc_crg.bec_apv_van=card_info.van_id AND bsn_etc_crg.acq_id=card_info.isu_id
 WHERE SHOP.h_id=? AND SHOP.s_id=?
   AND SHOP.shop_id=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN SHOP.shop_id ELSE ? END
   AND bsn_etc_crg.bsn_dt BETWEEN ? AND ?
   AND bec_st='C' AND bec_crg_st='D'
UNION ALL
SELECT 'D' AS flag,
       prepaid_card_entry.bsn_dt, ppce_no AS bsn_no, prepaid_card_entry.acq_id,
       ISNULL(card_nm,'카드단말기') AS card_nm,
       ppce_crg_card_amt AS bc_amt, NULL AS bc_card_nb,
       CASE prepaid_card_entry.live_yn WHEN 'Y' THEN 'L' ELSE 'D' END AS bc_crg_pt,
       ppce_dt AS bc_apv_dt, NULL AS bc_biz_no, ppce_apv_nb AS bc_apv_nb, NULL AS bc_apv_ver,
       NULL AS pos_id, prepaid_card_entry.live_yn,
       NULL AS shop_nm, NULL AS memo,
       CASE WHEN (prepaid_card_entry.ba_no IS NULL OR prepaid_card_entry.ba_no=0) THEN 'N' ELSE 'Y' END AS apv_flag
  FROM prepaid_card_entry WITH(NOLOCK)
       LEFT JOIN card_info WITH(NOLOCK) ON prepaid_card_entry.van_id=card_info.van_id AND prepaid_card_entry.acq_id=card_info.isu_id
 WHERE prepaid_card_entry.h_id=?
   AND prepaid_card_entry.s_id='ALL'
   AND prepaid_card_entry.shop_id=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN prepaid_card_entry.shop_id ELSE ? END
   AND prepaid_card_entry.bsn_dt BETWEEN ? AND ?
   AND ppce_st='S' AND bc_st='D'
 ORDER BY bc_apv_dt, shop_nm, bsn_dt, bsn_no, acq_id, card_nm, flag
"""
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,              # 매출 (6)
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,              # 미선수금 (6)
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,              # 상품권 (6)
        h_id, shop_id, shop_id, fm_dt, to_dt,                     # 선불카드 (5)
    )))
    return _rows_to_dicts(cur)


def fetch_tab3_bec(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭3 상품권 판매 – d_bsn_crg_card_bec (apv_flag 포함)"""
    return fetch_tab1_bec(conn, h_id, s_id, shop_id, fm_dt, to_dt)


def fetch_tab3_bct(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭3 미/선수금 카드입금 – d_bsn_crg_card_bct (apv_flag 포함)"""
    return fetch_tab1_bct(conn, h_id, s_id, shop_id, fm_dt, to_dt)


def fetch_tab3_ppc(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭3 선불카드 구매 – d_bsn_crg_card_ppc (apv_flag 포함)"""
    return fetch_tab1_ppc(conn, h_id, s_id, shop_id, fm_dt, to_dt)


# ─────────────────────────────────────────────
# 탭4: 단말기승인 내역 (d_bsn_apv_mkr_dtl)
# PB: 프리폼 리포트 – UNION ALL 4개, SF_BSN_GD_LIST UDF, 매장 그루핑
# sort: shop_nm, flag, bsn_dt, bsn_no, card_nm
# group: level=1 by shop_nm (매장별 소계)
# ─────────────────────────────────────────────

def fetch_tab4_mkr_dtl(conn: pyodbc.Connection, h_id, s_id, b_id, shop_id, fm_dt, to_dt):
    """탭4 단말기승인 내역 – d_bsn_apv_mkr_dtl"""
    sql = """
SELECT 'A' AS flag,
       ISNULL(dbo.SF_BSN_GD_LIST(BSN_CRG.h_id, BSN_CRG.s_id, BSN_CRG.shop_id,
              BSN_CRG.bsn_dt, BSN_CRG.bsn_no), '미등록 상품') AS gd_nm,
       BSN_CRG.BSN_DT, BSN_CRG.BSN_NO,
       ISNULL(CARD_NM, BSN_CRG.ACQ_ID) AS card_nm,
       BC_AMT, BC_APV_DT, BC_APV_NB, SHOP_NM
  FROM SHOP WITH(NOLOCK)
       JOIN BSN_CRG WITH(NOLOCK)
            ON SHOP.H_ID=BSN_CRG.H_ID AND SHOP.S_ID=BSN_CRG.S_ID AND SHOP.SHOP_ID=BSN_CRG.SHOP_ID
           AND (BA_NO IS NULL OR BA_NO=0) AND BSN_CRG.LIVE_YN='Y' AND BC_ST='D'
           AND BSN_DT BETWEEN ? AND ?
       LEFT JOIN CARD_INFO WITH(NOLOCK)
            ON BSN_CRG.BC_VAN_NM=CARD_INFO.VAN_ID AND BSN_CRG.ACQ_ID=CARD_INFO.ISU_ID
 WHERE SHOP.H_ID=? AND SHOP.S_ID=?
   AND SHOP.SHOP_ID=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN SHOP.SHOP_ID ELSE ? END
UNION ALL
SELECT 'B' AS flag,
       '선미수입금' AS gd_nm,
       BSN_CS_TICK.BSN_DT, BCT_NO,
       ISNULL(CARD_NM,'카드단말기') AS card_nm,
       BCT_AMT, BCT_DT, BCT_CRG_NO, SHOP_NM
  FROM SHOP WITH(NOLOCK)
       JOIN BSN_CS_TICK WITH(NOLOCK)
            ON SHOP.H_ID=BSN_CS_TICK.H_ID AND SHOP.S_ID=BSN_CS_TICK.S_ID AND SHOP.SHOP_ID=BSN_CS_TICK.SHOP_ID
           AND (BA_NO IS NULL OR BA_NO=0)
       LEFT JOIN CARD_INFO WITH(NOLOCK)
            ON BSN_CS_TICK.VAN_ID=CARD_INFO.VAN_ID AND BSN_CS_TICK.BCT_ACQ_ID=CARD_INFO.ISU_ID
 WHERE SHOP.H_ID=? AND SHOP.S_ID=?
   AND SHOP.SHOP_ID=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN SHOP.SHOP_ID ELSE ? END
   AND BSN_CS_TICK.BSN_DT BETWEEN ? AND ?
   AND BCT_ST='I' AND BCT_CRG_ST='D'
UNION ALL
SELECT 'C' AS flag,
       '상품권판매' AS gd_nm,
       BSN_ETC_CRG.BSN_DT, BEC_NO,
       ISNULL(CARD_NM,'카드단말기') AS card_nm,
       BEC_AMT, ISNULL(BEC_APV_DT,BEC_CRG_DT), BEC_TML_NO, SHOP_NM
  FROM SHOP WITH(NOLOCK)
       JOIN BSN_ETC_CRG WITH(NOLOCK)
            ON SHOP.H_ID=BSN_ETC_CRG.H_ID AND SHOP.S_ID=BSN_ETC_CRG.S_ID AND SHOP.SHOP_ID=BSN_ETC_CRG.SHOP_ID
       LEFT JOIN CARD_INFO WITH(NOLOCK)
            ON BSN_ETC_CRG.BEC_APV_VAN=CARD_INFO.VAN_ID AND BSN_ETC_CRG.ACQ_ID=CARD_INFO.ISU_ID
           AND (BA_NO IS NULL OR BA_NO=0)
 WHERE SHOP.H_ID=? AND SHOP.S_ID=?
   AND SHOP.SHOP_ID=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN SHOP.SHOP_ID ELSE ? END
   AND BSN_ETC_CRG.BSN_DT BETWEEN ? AND ?
   AND BEC_ST='C' AND BEC_CRG_ST='D'
UNION ALL
SELECT 'D' AS flag,
       '선불카드' AS gd_nm,
       PREPAID_CARD_ENTRY.BSN_DT, PPCE_NO,
       ISNULL(CARD_NM,'카드단말기') AS card_nm,
       PPCE_AMT, PPCE_DT, PPCE_APV_NB, SHOP_NM
  FROM SHOP WITH(NOLOCK),
       PREPAID_CARD_ENTRY WITH(NOLOCK)
       LEFT JOIN CARD_INFO WITH(NOLOCK)
            ON PREPAID_CARD_ENTRY.VAN_ID=CARD_INFO.VAN_ID AND PREPAID_CARD_ENTRY.ACQ_ID=CARD_INFO.ISU_ID
 WHERE PREPAID_CARD_ENTRY.H_ID=SHOP.H_ID AND PREPAID_CARD_ENTRY.SHOP_ID=SHOP.SHOP_ID
   AND PREPAID_CARD_ENTRY.H_ID=? AND SHOP.S_ID=?
   AND PREPAID_CARD_ENTRY.S_ID='ALL'
   AND PREPAID_CARD_ENTRY.SHOP_ID=CASE ISNULL(?,'ALL') WHEN 'ALL' THEN PREPAID_CARD_ENTRY.SHOP_ID ELSE ? END
   AND PREPAID_CARD_ENTRY.BSN_DT BETWEEN ? AND ?
   AND PPCE_ST='S' AND BC_ST='D' AND (BA_NO IS NULL OR BA_NO=0)
 ORDER BY shop_nm, flag, bsn_dt, bsn_no, card_nm
"""
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        fm_dt, to_dt, h_id, s_id, shop_id, shop_id,                    # 매출 (6)
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,                    # 미선수금 (6)
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,                    # 상품권 (6)
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,                    # 선불카드 (6)
    )))
    return _rows_to_dicts(cur)


# ─────────────────────────────────────────────
# 탭5: 단말기승인 월별(일별) 금액 (d_bsn_apv_mkr_month)
# 매장별 일자 크로스탭 – 금액은 만원 단위 (/ 10000)
# ─────────────────────────────────────────────

def fetch_tab5_mkr_month(conn: pyodbc.Connection, h_id, s_id, shop_id, fm_dt, to_dt):
    """탭5 단말기승인 월별 금액 – d_bsn_apv_mkr_month (매장별 일자 크로스탭)"""
    day_cols = ",\n".join([
        f"         SUM(CASE WHEN Day(A.bsn_dt) = {d} THEN ROUND(A.bc_amt / 10000, 1) ELSE 0 END) AS suws_dt_{d:02d}"
        for d in range(1, 32)
    ])
    sql = f"""
  SELECT ssSort, shopSort, shop_nm,
         DAY(?) AS max_day,
{day_cols}
    FROM (
        SELECT BSN_DT, BC_AMT,
               SS.sort_no AS ssSort, SHOP.sort_no AS shopSort, SHOP_NM
          FROM subsidiary SS WITH(NOLOCK),
               SHOP WITH(NOLOCK)
               JOIN BSN_CRG WITH(NOLOCK)
                 ON SHOP.H_ID = BSN_CRG.H_ID AND SHOP.S_ID = BSN_CRG.S_ID
                AND SHOP.SHOP_ID = BSN_CRG.SHOP_ID
                AND (BA_NO IS NULL OR BA_NO = 0)
                AND BSN_CRG.LIVE_YN = 'Y'
                AND BC_ST = 'D'
                AND BSN_DT BETWEEN ? AND ?
         WHERE SS.h_id = SHOP.h_id AND SS.s_id = SHOP.s_id
           AND SHOP.H_ID = ? AND SHOP.S_ID = ?
           AND SHOP.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SHOP.SHOP_ID ELSE ? END
        UNION ALL
        SELECT BSN_DT, BCT_AMT,
               SS.sort_no, SHOP.sort_no, SHOP_NM
          FROM subsidiary SS WITH(NOLOCK),
               SHOP WITH(NOLOCK)
               JOIN BSN_CS_TICK WITH(NOLOCK)
                 ON SHOP.H_ID = BSN_CS_TICK.H_ID AND SHOP.S_ID = BSN_CS_TICK.S_ID
                AND SHOP.SHOP_ID = BSN_CS_TICK.SHOP_ID
                AND (BA_NO IS NULL OR BA_NO = 0)
               LEFT JOIN CARD_INFO WITH(NOLOCK)
                 ON BSN_CS_TICK.VAN_ID = CARD_INFO.VAN_ID
                AND BSN_CS_TICK.BCT_ACQ_ID = CARD_INFO.ISU_ID
         WHERE SS.h_id = SHOP.h_id AND SS.s_id = SHOP.s_id
           AND SHOP.H_ID = ? AND SHOP.S_ID = ?
           AND SHOP.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SHOP.SHOP_ID ELSE ? END
           AND BSN_CS_TICK.BSN_DT BETWEEN ? AND ?
           AND BCT_ST = 'I' AND BCT_CRG_ST = 'D'
        UNION ALL
        SELECT BSN_DT, BEC_AMT,
               SS.sort_no, SHOP.sort_no, SHOP_NM
          FROM subsidiary SS WITH(NOLOCK),
               SHOP WITH(NOLOCK)
               JOIN BSN_ETC_CRG WITH(NOLOCK)
                 ON SHOP.H_ID = BSN_ETC_CRG.H_ID AND SHOP.S_ID = BSN_ETC_CRG.S_ID
                AND SHOP.SHOP_ID = BSN_ETC_CRG.SHOP_ID
               LEFT JOIN CARD_INFO WITH(NOLOCK)
                 ON BSN_ETC_CRG.BEC_APV_VAN = CARD_INFO.VAN_ID
                AND BSN_ETC_CRG.ACQ_ID = CARD_INFO.ISU_ID
                AND (BA_NO IS NULL OR BA_NO = 0)
         WHERE SS.h_id = SHOP.h_id AND SS.s_id = SHOP.s_id
           AND SHOP.H_ID = ? AND SHOP.S_ID = ?
           AND SHOP.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SHOP.SHOP_ID ELSE ? END
           AND BSN_ETC_CRG.BSN_DT BETWEEN ? AND ?
           AND BEC_ST = 'C' AND BEC_CRG_ST = 'D'
        UNION ALL
        SELECT BSN_DT, PPCE_AMT,
               SS.sort_no, SHOP.sort_no, SHOP_NM
          FROM subsidiary SS WITH(NOLOCK),
               SHOP WITH(NOLOCK),
               PREPAID_CARD_ENTRY WITH(NOLOCK)
               LEFT JOIN CARD_INFO WITH(NOLOCK)
                 ON PREPAID_CARD_ENTRY.VAN_ID = CARD_INFO.VAN_ID
                AND PREPAID_CARD_ENTRY.ACQ_ID = CARD_INFO.ISU_ID
         WHERE SS.h_id = SHOP.h_id AND SS.s_id = SHOP.s_id
           AND PREPAID_CARD_ENTRY.H_ID = SHOP.H_ID
           AND PREPAID_CARD_ENTRY.SHOP_ID = SHOP.SHOP_ID
           AND PREPAID_CARD_ENTRY.H_ID = ?
           AND SHOP.S_ID = ?
           AND PREPAID_CARD_ENTRY.S_ID = 'ALL'
           AND PREPAID_CARD_ENTRY.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN PREPAID_CARD_ENTRY.SHOP_ID ELSE ? END
           AND PREPAID_CARD_ENTRY.BSN_DT BETWEEN ? AND ?
           AND PPCE_ST = 'S' AND BC_ST = 'D'
           AND (BA_NO IS NULL OR BA_NO = 0)
    ) AS A
   GROUP BY ssSort, shopSort, shop_nm
   ORDER BY ssSort, shopSort, shop_nm
"""
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        to_dt,                                        # DAY(?) max_day
        fm_dt, to_dt, h_id, s_id, shop_id, shop_id,  # 카드매출 (6)
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,  # 미선수금 (6)
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,  # 상품권 (6)
        h_id, s_id, shop_id, shop_id, fm_dt, to_dt,  # 선불카드 (6)
    )))
    return _rows_to_dicts(cur)
