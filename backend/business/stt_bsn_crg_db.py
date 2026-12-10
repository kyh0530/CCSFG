from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
"""
stt_bsn_crg_db.py  –  결제분석 DB 함수
- 5개 탭별 조회 함수
- 모든 SELECT 문에 WITH(NOLOCK) 필수
"""

from decimal import Decimal


def _rows_to_list(cur):
    """커서 결과를 딕셔너리 리스트로 변환 (datetime→isoformat, Decimal→float/int, 컬럼명 소문자 통일)"""
    columns = [desc[0].lower() for desc in cur.description]
    rows = cur.fetchall()
    result = []
    for row in rows:
        item = {}
        for col, val in zip(columns, row):
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            item[col] = val
        result.append(item)
    return result


# ──────────────────────────────────────────────
# 탭1: 결제별 합산 분석 (d_stt_bsn_crg_term)
# ──────────────────────────────────────────────
def fetch_crg_term(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    sql = """
    SELECT SHOP.shop_id,
           SHOP.shop_NM AS shop_shop_nm,
           CASE BC.bc_st
               WHEN 'C' THEN '현금'
               WHEN 'D' THEN '신용카드'
               WHEN 'B' THEN '수표'
               WHEN 'G' THEN '상품권'
               WHEN 'E' THEN '식권'
               WHEN 'P' THEN '간편결제'
               WHEN 'L' THEN '한국선불카드'
               WHEN 'R' THEN '미수'
               WHEN 'T' THEN '적립금'
               WHEN 'S' THEN '선불카드'
               WHEN 'O' THEN '온라인'
               WHEN 'M' THEN '고객포인트'
               WHEN 'K' THEN '카카오페이'
               WHEN 'Y' THEN 'T-Money'
               ELSE bc_st
           END AS sbc_kd_st,
           CASE BC.bc_st
               WHEN 'C' THEN 10  WHEN 'D' THEN 20  WHEN 'B' THEN 30
               WHEN 'G' THEN 40  WHEN 'E' THEN 50  WHEN 'P' THEN 80
               WHEN 'L' THEN 85  WHEN 'R' THEN 70  WHEN 'T' THEN 90
               WHEN 'S' THEN 110 WHEN 'K' THEN 120 WHEN 'M' THEN 60
               WHEN 'Y' THEN 60  ELSE 990
           END AS sbc_kd_st_sort_no,
           COUNT(DISTINCT BC.bsn_dt) AS bsn_dt,
           ISNULL(SUM(CASE WHEN bc.bc_crg_pt IN ('D','L') THEN bc.bc_amt ELSE 0 END), 0) AS sbc_gnr_amt,
           ISNULL(SUM(CASE WHEN bc.bc_crg_pt = 'C' THEN bc.bc_amt ELSE 0 END), 0) AS sbc_ccl_amt,
           ISNULL(SUM(CASE WHEN (bc.live_yn + bc.bc_crg_pt + bm.live_yn) IN ('YLY','YCY','RCY')
                            THEN bc.bc_amt ELSE 0 END), 0) AS sbc_real_amt,
           ISNULL(SUM(CASE WHEN (BC.live_yn + BC.bc_crg_pt + BM.live_yn) IN ('YLY','YCY','RCY')
                            THEN 1 ELSE 0 END), 0) AS sbc_cnt,
           ISNULL(COUNT(DISTINCT CASE WHEN (BC.live_yn + BC.bc_crg_pt + BM.live_yn) IN ('YLY','YCY','RCY')
                                       THEN bc.bsn_no ELSE NULL END), 0) AS sbc_odr_cnt,
           ISNULL(SUM(CASE WHEN bc.bc_crg_pt IN ('D','L')
                            THEN (CASE WHEN (bc.live_yn + bc.bc_crg_pt + bm.live_yn) IN ('YLY','YCY')
                                        AND ISNULL(bc.ba_no, 0) = 0 THEN 1 ELSE 0 END)
                            ELSE 0 END), 0) AS sbc_apv_mkr_cnt,
           ISNULL(SUM(CASE WHEN bc.bc_crg_pt IN ('D','L') AND bc.ba_no > 0 THEN 1 ELSE 0 END), 0) AS sbc_apv_cnt,
           ISNULL(SUM(CASE WHEN bc.bc_crg_pt = 'C' THEN 1 ELSE 0 END), 0) AS sbc_ccl_cnt,
           ISNULL(SUM(CASE WHEN bc.bc_crg_pt IN ('D','L') THEN 1 ELSE 0 END), 0) AS sbc_gnr_cnt
      FROM BSN_MST BM WITH(NOLOCK),
           (SELECT H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, BC_CRG_PT, LIVE_YN, BA_NO, BC_AMT,
                   CASE WHEN BC_ST = 'P' AND ACQ_ID = 'KK' THEN 'K'
                        WHEN BC_ST = 'P' AND BC_OTD_ID = 'PAYPRO' THEN 'D'
                        WHEN BC_ST = 'P' AND ISNULL(bc_otd_id,'') = 'LOOPCARD' THEN 'L'
                        ELSE BC_ST END AS BC_ST
              FROM BSN_CRG WITH(NOLOCK)) AS BC,
           SHOP WITH(NOLOCK)
     WHERE BM.H_ID = BC.H_ID
       AND BM.S_ID = BC.S_ID
       AND BM.SHOP_ID = BC.SHOP_ID
       AND BM.BSN_DT = BC.BSN_DT
       AND BM.BSN_NO = BC.BSN_NO
       AND BC.h_id = SHOP.h_id
       AND BC.s_id = SHOP.s_id
       AND BC.shop_id = SHOP.shop_id
       AND BM.h_id = ?
       AND BM.s_id = CASE WHEN ISNULL(?, '') = '' THEN BM.s_id ELSE ? END
       AND BM.shop_id = CASE WHEN ? = 'ALL' THEN BM.shop_id ELSE ? END
       AND BM.bsn_dt BETWEEN ? AND ?
     GROUP BY SHOP.shop_id, SHOP.shop_NM, bc_st
     ORDER BY sbc_kd_st_sort_no, shop_id, bsn_dt
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭2: 결제별 일자 분석 (d_stt_bsn_crg_day)
# ──────────────────────────────────────────────
def fetch_crg_day(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    sql = """
    SELECT stt_bsn_crg.bsn_dt AS bsn_dt,
           ISNULL(SUM(stt_bsn_crg.sbc_real_amt), 0) AS sbc_real_amt,
           ISNULL(SUM(stt_bsn_crg.sbc_cnt), 0)      AS sbc_cnt,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st = 'C' THEN stt_bsn_crg.sbc_real_amt ELSE 0 END), 0) AS sbc_real_amt_c,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st = 'C' THEN stt_bsn_crg.sbc_cnt ELSE 0 END), 0)      AS sbc_cnt_c,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st = 'D' THEN stt_bsn_crg.sbc_real_amt ELSE 0 END), 0) AS sbc_real_amt_d,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st = 'D' THEN stt_bsn_crg.sbc_cnt ELSE 0 END), 0)      AS sbc_cnt_d,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st = 'G' THEN stt_bsn_crg.sbc_real_amt ELSE 0 END), 0) AS sbc_real_amt_g,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st = 'G' THEN stt_bsn_crg.sbc_cnt ELSE 0 END), 0)      AS sbc_cnt_g,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st = 'E' THEN stt_bsn_crg.sbc_real_amt ELSE 0 END), 0) AS sbc_real_amt_e,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st = 'E' THEN stt_bsn_crg.sbc_cnt ELSE 0 END), 0)      AS sbc_cnt_e,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st = 'R' THEN stt_bsn_crg.sbc_real_amt ELSE 0 END), 0) AS sbc_real_amt_r,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st = 'R' THEN stt_bsn_crg.sbc_cnt ELSE 0 END), 0)      AS sbc_cnt_r,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st = 'P' THEN stt_bsn_crg.sbc_real_amt ELSE 0 END), 0) AS sbc_real_amt_p,   -- PB 포인트 (2026-10-26, 전에는 온라인 'O')
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st = 'P' THEN stt_bsn_crg.sbc_cnt ELSE 0 END), 0)      AS sbc_cnt_p,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st NOT IN ('C','D','G','E','P','R')
                            THEN stt_bsn_crg.sbc_real_amt ELSE 0 END), 0) AS sbc_real_amt_etc,
           ISNULL(SUM(CASE WHEN stt_bsn_crg.sbc_kd_st NOT IN ('C','D','G','E','P','R')
                            THEN stt_bsn_crg.sbc_cnt ELSE 0 END), 0)      AS sbc_cnt_etc
      FROM stt_bsn_crg WITH(NOLOCK)
     WHERE h_id = ?
       AND s_id = ?
       AND shop_id = CASE WHEN ? = 'ALL' THEN shop_id ELSE ? END
       AND stt_bsn_crg.bsn_dt BETWEEN ? AND ?
       AND stt_bsn_crg.sbc_st = 'SD'
     GROUP BY stt_bsn_crg.bsn_dt
     ORDER BY stt_bsn_crg.bsn_dt
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭3: 온라인 결제 분석 (d_bsn_crg_online_dtl)
# ──────────────────────────────────────────────
def fetch_crg_online(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    sql = """
    SELECT shop.shop_nm AS shop_shop_nm,
           shop.sort_no AS shop_sort_no,
           ISNULL(bc_oln_id, '') AS bc_oln_id,
           ISNULL(common.cmn_nm, '') AS cmn_nm,
           ISNULL(common.sort_no, 0) AS cm_sort_no,
           COUNT(bsn_crg.shop_id) AS bc_cnt,
           SUM(bc_amt) AS bc_amt
      FROM shop WITH(NOLOCK),
           bsn_crg WITH(NOLOCK)
           LEFT OUTER JOIN common WITH(NOLOCK)
                ON bsn_crg.h_id = common.h_id
               AND bsn_crg.s_id = common.s_id
               AND common.shop_id = 'ALL'
               AND bsn_crg.bc_oln_id = common.cmn_id
               AND common.cmnm_id = 'B_DLV_CRG_POP_MSG'
     WHERE shop.h_id = bsn_crg.h_id
       AND shop.s_id = bsn_crg.s_id
       AND shop.shop_id = bsn_crg.shop_id
       AND shop.h_id = ?
       AND shop.s_id = CASE WHEN ? = '' THEN shop.s_id ELSE ? END
       AND shop.shop_id = CASE WHEN ? = 'ALL' THEN shop.shop_id ELSE ? END
       AND bsn_dt BETWEEN ? AND ?
       AND bc_st = 'O'
       AND bsn_crg.live_yn = 'Y'
     GROUP BY shop_nm, shop.sort_no, ISNULL(bc_oln_id, ''), ISNULL(common.cmn_nm, ''), ISNULL(common.sort_no, 0)
     ORDER BY shop.sort_no, shop_nm, ISNULL(common.sort_no, 0), ISNULL(common.cmn_nm, ''), ISNULL(bc_oln_id, '')
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭4: 결제별 면과세 분석 (d_stt_bsn_mst_vat)
# ──────────────────────────────────────────────
def fetch_crg_vat(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    sql = """
    SELECT SHOP.SHOP_NM AS shop_shop_nm,
           STT_BSN_MST.BSN_DT AS bsn_dt,
           STT_BSN_MST.SB_RCB_AMT  AS sb_rcb_amt,
           STT_BSN_MST.SB_VOS_AMT  AS sb_vos_amt,
           STT_BSN_MST.SB_TAX_AMT  AS sb_tax_amt,
           STT_BSN_MST.SB_TAXF_AMT AS sb_taxf_amt,
           STT_BSN_MST.SB_CASH_AMT AS sb_cash_amt,
           ROUND(SB_VOS_AMT * (SB_CASH_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0) AS cash_vos,
           ROUND(SB_TAX_AMT * (SB_CASH_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0) AS cash_tax,
           SB_CASH_AMT - (ROUND(SB_VOS_AMT * (SB_CASH_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0)
                        + ROUND(SB_TAX_AMT * (SB_CASH_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0)) AS cash_taxf,
           STT_BSN_MST.SB_CRT_AMT AS sb_crt_amt,
           ROUND(SB_VOS_AMT * (SB_CRT_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0) AS card_vos,
           ROUND(SB_TAX_AMT * (SB_CRT_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0) AS card_tax,
           SB_CRT_AMT - (ROUND(SB_VOS_AMT * (SB_CRT_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0)
                       + ROUND(SB_TAX_AMT * (SB_CRT_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0)) AS card_taxf,
           STT_BSN_MST.SB_CASH_RCT_AMT AS sb_cash_rct_amt,
           ROUND(SB_VOS_AMT * (SB_CASH_RCT_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0) AS crct_vos,
           ROUND(SB_TAX_AMT * (SB_CASH_RCT_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0) AS crct_tax,
           SB_CASH_RCT_AMT - (ROUND(SB_VOS_AMT * (SB_CASH_RCT_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0)
                             + ROUND(SB_TAX_AMT * (SB_CASH_RCT_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0)) AS crct_taxf,
           STT_BSN_MST.SB_OLN_AMT AS sb_oln_amt,
           ROUND(SB_VOS_AMT * (SB_OLN_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0) AS oln_vos,
           ROUND(SB_TAX_AMT * (SB_OLN_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0) AS oln_tax,
           SB_OLN_AMT - (ROUND(SB_VOS_AMT * (SB_OLN_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0)
                        + ROUND(SB_TAX_AMT * (SB_OLN_AMT / CASE WHEN SB_RCB_AMT = 0 THEN 1 ELSE SB_RCB_AMT END), 0)) AS oln_taxf,
           ISNULL(STT_BSN_MST.SB_VCR_AMT, 0) + ISNULL(STT_BSN_MST.SB_PNT_AMT, 0)
             + ISNULL(STT_BSN_MST.SB_TICK_AMT, 0) + ISNULL(STT_BSN_MST.SB_MLT_AMT, 0)
             + ISNULL(STT_BSN_MST.SB_ETC_AMT, 0) + ISNULL(STT_BSN_MST.SB_CS_PNT_AMT, 0) AS cal_etc_amt,
           ISNULL(SUBSIDIARY.SORT_NO, 0) AS subsidiary_sort_no,
           SHOP.S_ID AS shop_s_id,
           ISNULL(SHOP.SORT_NO, 0) AS shop_sort_no,
           STT_BSN_MST.SHOP_ID AS shop_id
      FROM STT_BSN_MST WITH(NOLOCK),
           SHOP WITH(NOLOCK),
           SUBSIDIARY WITH(NOLOCK)
     WHERE STT_BSN_MST.H_ID = SHOP.H_ID
       AND STT_BSN_MST.S_ID = SHOP.S_ID
       AND STT_BSN_MST.SHOP_ID = SHOP.SHOP_ID
       AND SUBSIDIARY.H_ID = SHOP.H_ID
       AND SUBSIDIARY.S_ID = SHOP.S_ID
       AND SHOP.H_ID = ?
       AND SHOP.S_ID = CASE ISNULL(?, '') WHEN '' THEN SHOP.S_ID ELSE ? END
       AND SHOP.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SHOP.SHOP_ID ELSE ? END
       AND STT_BSN_MST.BSN_DT BETWEEN ? AND ?
     ORDER BY subsidiary_sort_no, shop_s_id, shop_sort_no, shop_id, bsn_dt
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# 탭5: 판매유형별 결제내역 (d_bsn_mst_rtv_odr_st_term)
# ──────────────────────────────────────────────
def fetch_crg_odr_st(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    sql = """
    SELECT BSN_DT AS bsn_dt,
           SUM(CASE B_ODR_ST WHEN 'D' THEN 1 ELSE 0 END) AS d_cnt,
           SUM(CASE B_ODR_ST WHEN 'D' THEN B_RCB_AMT ELSE 0 END) AS d_amt,
           SUM(CASE B_ODR_ST WHEN 'P' THEN 1 ELSE 0 END) AS p_cnt,
           SUM(CASE B_ODR_ST WHEN 'P' THEN B_RCB_AMT ELSE 0 END) AS p_amt,
           SUM(CASE B_ODR_ST WHEN 'H' THEN 1 ELSE 0 END) AS h_cnt,
           SUM(CASE B_ODR_ST WHEN 'H' THEN B_RCB_AMT ELSE 0 END) AS h_amt
      FROM BSN_MST WITH(NOLOCK)
     WHERE h_id = ?
       AND s_id = ?
       AND SHOP_ID = ?
       AND BSN_DT BETWEEN ? AND ?
       AND LIVE_YN = 'Y'
     GROUP BY BSN_DT
     ORDER BY BSN_DT
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, fm_dt, to_dt))
    return _rows_to_list(cur)


# ──────────────────────────────────────────────
# [CCSFG 2026-12-10] PB 탭 기간 분석·일별 분석·온라인 결제 분석 - PB 양식 SQL 그대로 (PbGrid)
#   신화푸드 회신: 기간분석 '건당 평균' 소계 없음 -> PB footer avg(sbc_real_amt / sbc_gnr_cnt for all).
#   기간 분석은 웹이 결제 원장(BSN_CRG)을 다시 집계하던 것을 PB 처럼 마감 집계(STT_BSN_CRG)로 (한식사업부 전 매장 한 달 118초 -> 1초 안팎).
#   모바일은 예전 fetch_crg_term 을 그대로 쓴다.
# ──────────────────────────────────────────────
DW_PB = {"term": "d_stt_bsn_crg_term", "day": "d_stt_bsn_crg_day", "online": "d_bsn_crg_online_dtl"}


def fetch_pb(conn, kind, h_id, s_id, shop_id, fm_dt, to_dt):
    from common_db import brand_ids_for_seek
    from pbdw import pbdw_db
    dw = DW_PB[kind]
    rows = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):   # 기간 분석은 PB 처럼 브랜드 없이도 조회 - 브랜드별로 나눠 키로 찾는다(매장별 줄이라 이어 붙여도 같음)
        args = {"h_id": h_id, "s_id": sid, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
        rows += pbdw_db.retrieve(conn, dw, args, seek_shops=pbdw_db.seek_shops_for(conn, dw, h_id, sid, shop_id))
    return {"dw": dw, "args": {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}, "rows": rows, "nested": {}}


# ──────────────────────────────────────────────
# PB 탭 '현금영수증 조회' (d_bsn_crg_cash_rct_rtv) — 2026-10-26, docs/ccsfg-compare-bsn.md #15
#   PB ue_retrieve: 브랜드 필수, Retrieve(h, s, shop, 시작, 끝). PbGrid 로 그대로 그린다.
#   식별번호(bc_card_nb)는 고객 휴대폰·사업자 번호 → 가린다(mask_utils.mask_tel, 고객 화면 cs_cash_rct_nb 와 같은 규칙).
# ──────────────────────────────────────────────
DW_CASH_RCT = "d_bsn_crg_cash_rct_rtv"


def fetch_cash_rct(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    from pbdw import pbdw_db
    from mask_utils import mask_tel
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = pbdw_db.retrieve(conn, DW_CASH_RCT, args, seek_shops=pbdw_db.seek_shops_for(conn, DW_CASH_RCT, h_id, s_id, shop_id))
    keep = pbdw_db.visible_columns(DW_CASH_RCT)
    out = []
    for r in rows:
        d = {k: v for k, v in r.items() if k in keep}
        if "bsn_crg_bc_card_nb" in d:
            d["bsn_crg_bc_card_nb"] = mask_tel(d["bsn_crg_bc_card_nb"])
        out.append(d)
    return {"dw": DW_CASH_RCT, "args": args, "rows": out}
