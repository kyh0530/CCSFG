"""
business/bsn_day_db.py  –  일매출 관련 DB 함수
- fetch_day_bsn      : 일 매출현황      (m_day_bsn_rtv)
- fetch_dtl_goods    : 일 매출상세 상품  (m_bsn_dtl_day Tab1)
- fetch_dtl_discount : 일 매출상세 할인  (m_bsn_dtl_day Tab2)
- fetch_dtl_charge   : 일 매출상세 결제  (m_bsn_dtl_day Tab3)
"""

import pyodbc
from datetime import date
from typing import Any, Dict, List

from common_db import build_shop_filter  # 매장 멀티선택('ALL'/'S001'/'S001,S002') → IN 절


def _rows_to_dict(cursor: pyodbc.Cursor) -> List[Dict[str, Any]]:
    cols = [c[0].lower() for c in cursor.description]
    return [dict(zip(cols, row)) for row in cursor.fetchall()]


# ── 일 매출현황 (m_day_bsn_rtv) ──
def fetch_day_bsn(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str, bsn_dt: str,
) -> List[Dict[str, Any]]:
    """
    일 매출현황 조회 (bsn_mst 기준)
    - PB: w_bsn_mst_day → dw_1.Retrieve(h_id, s_id, shop_id, bsn_dt)
    - shop_id='ALL' 허용
    - live_yn='N' 이면 취소 행 (프론트 cancelField)
    """
    # 매장 필터: 'ALL'/단일/멀티(콤마) 모두 처리 (build_shop_filter → IN 절)
    shop_cond, shop_params = build_shop_filter(shop_id)
    params = [h_id, s_id] + shop_params + [bsn_dt]

    sql = f"""
        SELECT
            bsn_mst.bsn_no,
            CONVERT(VARCHAR(10), bsn_mst.bsn_dt, 120)    AS bsn_dt,
            CONVERT(VARCHAR(19), bsn_mst.b_odr_dt, 120)  AS b_odr_dt,
            CONVERT(VARCHAR(19), bsn_mst.b_crg_dt, 120)  AS b_crg_dt,
            bsn_mst.b_odr_st,
            bsn_mst.b_st,
            bsn_mst.shop_id,
            ISNULL(bsn_mst.b_amt, 0)          AS b_amt,
            ISNULL(bsn_mst.b_ccl_amt, 0)      AS b_ccl_amt,
            ISNULL(bsn_mst.b_rtn_amt, 0)      AS b_rtn_amt,
            ISNULL(bsn_mst.b_gd_dst_amt, 0)   AS b_gd_dst_amt,
            ISNULL(bsn_mst.b_dst_amt, 0)       AS b_dst_amt,
            ISNULL(bsn_mst.b_real_amt, 0)      AS b_real_amt,
            ISNULL(bsn_mst.b_cash_amt, 0)      AS b_cash_amt,
            ISNULL(bsn_mst.b_crt_amt, 0)       AS b_crt_amt,
            ISNULL(bsn_mst.b_vcr_amt, 0)       AS b_vcr_amt,
            ISNULL(bsn_mst.b_tick_amt, 0)      AS b_tick_amt,
            ISNULL(bsn_mst.b_pnt_amt, 0)       AS b_pnt_amt,
            ISNULL(bsn_mst.b_oln_amt, 0)       AS b_oln_amt,
            ISNULL(bsn_mst.b_etc_amt, 0)       AS b_etc_amt,
            ISNULL(bsn_mst.b_pnt_bsn_amt, 0)   AS b_pnt_bsn_amt,
            ISNULL(bsn_mst.b_pbs_tax_amt, 0)   AS b_pbs_tax_amt,
            ISNULL(bsn_mst.b_rcv_amt, 0)       AS b_rcv_amt,
            ISNULL(bsn_mst.b_smh_amt, 0)       AS b_smh_amt,
            ISNULL(bsn_mst.b_vst_cnt, 0)       AS b_vst_cnt,
            ISNULL(bsn_mst.b_odr_cnt, 0)       AS b_odr_cnt,
            ISNULL(bsn_mst.b_odr_gd_cnt, 0)    AS b_odr_gd_cnt,
            ISNULL(bsn_mst.b_tax_amt, 0)       AS b_tax_amt,
            ISNULL((
                SELECT pos_nm FROM pos WITH(NOLOCK)
                WHERE  pos.h_id    = bsn_mst.h_id
                  AND  pos.s_id    = bsn_mst.s_id
                  AND  pos.shop_id = bsn_mst.shop_id
                  AND  pos.pos_id  = bsn_mst.b_crg_pos_id
            ), bsn_mst.b_crg_pos_id)           AS b_crg_pos_id,
            bsn_mst.live_yn,
            NULLIF(RTRIM(bsn_mst.stb_id), '')  AS stb_id
        FROM bsn_mst WITH(NOLOCK)
        WHERE h_id = ?
          AND s_id = ?
          {shop_cond}
          AND bsn_dt = ?
        ORDER BY bsn_no
    """
    cur = conn.cursor()
    cur.execute(sql, *params)
    return _rows_to_dict(cur)


# ── 일 매출상세 Tab1 상품 (m_bsn_dtl_day / d_bg_day) ──
def fetch_dtl_goods(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: date, to_dt: date, shop_st: str = "",
) -> List[Dict[str, Any]]:
    """
    상품 상세 조회
    - shop_id='ALL' 허용
    - 취소 행: live_yn <> 'Y' OR bg_odr_st = 'D' → 프론트에서 _cancelled 플래그로 처리
    - 계산 컬럼: cal_apl_amt = bg_apl_vos_amt + bg_apl_tax_amt
    """
    sql = """
    SELECT
        bsn_gd.SHOP_ID,
        shop.shop_nm                                        AS shop_shop_nm,
        shop.sort_no                                        AS shop_sort_no,
        ISNULL((
            SELECT b_vst_cnt FROM bsn_mst WITH(NOLOCK)
            WHERE  bsn_mst.h_id    = bsn_gd.h_id
              AND  bsn_mst.s_id    = bsn_gd.s_id
              AND  bsn_mst.shop_id = bsn_gd.shop_id
              AND  bsn_mst.bsn_dt  = bsn_gd.bsn_dt
              AND  bsn_mst.bsn_no  = bsn_gd.bsn_no
        ), 0)                                               AS b_vst_cnt,
        CONVERT(varchar(10), bsn_gd.BSN_DT, 120)           AS bsn_dt,
        bsn_gd.BSN_NO,
        bsn_gd.BG_NO,
        bsn_gd.GD_ID,
        ISNULL(goods.gd_nm, '미등록')                        AS goods_gd_nm,
        bsn_gd.BG_ST,
        bsn_gd.BG_ODR_ST,
        bsn_gd.BG_GD_ST,
        CONVERT(varchar(16), bsn_gd.BG_ODR_DT, 120)        AS bg_odr_dt,
        CONVERT(varchar(16), bsn_gd.BG_STT_DT, 120)        AS bg_stt_dt,
        bsn_gd.BG_QTY,
        bsn_gd.BG_UC,
        bsn_gd.BG_AMT,
        bsn_gd.BG_GD_DST_AMT,
        bsn_gd.BG_DST_AMT,
        bsn_gd.BG_REAL_AMT - bsn_gd.BG_DST_AMT            AS bg_real_amt,
        bsn_gd.BG_VOS_AMT,
        bsn_gd.BG_TAX_AMT,
        bsn_gd.BG_TAX_ST,
        bsn_gd.BG_APL_VOS_AMT,
        bsn_gd.BG_APL_TAX_AMT,
        bsn_gd.BG_APL_VOS_AMT + bsn_gd.BG_APL_TAX_AMT     AS cal_apl_amt,
        bsn_gd.BG_SVC_CRG_AMT,
        ISNULL((
            SELECT stb_nm FROM stable WITH(NOLOCK)
            WHERE  stable.h_id    = bsn_gd.h_id
              AND  stable.s_id    = bsn_gd.s_id
              AND  stable.shop_id = bsn_gd.shop_id
              AND  stable.STB_ID  = bsn_gd.STB_ID
        ), bsn_gd.stb_id)                                  AS stb_id,
        ISNULL((
            SELECT pos_nm FROM pos WITH(NOLOCK)
            WHERE  pos.h_id    = bsn_gd.h_id
              AND  pos.s_id    = bsn_gd.s_id
              AND  pos.shop_id = bsn_gd.shop_id
              AND  pos.POS_ID  = bsn_gd.BG_ORD_POS_ID
        ), bsn_gd.BG_ORD_POS_ID)                          AS bg_ord_pos_id,
        ISNULL((
            SELECT pos_nm FROM pos WITH(NOLOCK)
            WHERE  pos.h_id    = bsn_gd.h_id
              AND  pos.s_id    = bsn_gd.s_id
              AND  pos.shop_id = bsn_gd.shop_id
              AND  pos.POS_ID  = bsn_gd.BG_MOD_POS_ID
        ), bsn_gd.BG_MOD_POS_ID)                          AS bg_mod_pos_id,
        ISNULL((
            SELECT del_nm FROM del_pps WITH(NOLOCK)
            WHERE  del_pps.h_id    = bsn_gd.h_id
              AND  del_pps.s_id    = bsn_gd.s_id
              AND  del_pps.shop_id = 'ALL'
              AND  del_pps.DEL_ID  = bsn_gd.DEL_ID
        ), bsn_gd.DEL_ID)                                  AS del_id,
        ISNULL((
            SELECT dst_nm FROM discount WITH(NOLOCK)
            WHERE  discount.h_id    = bsn_gd.h_id
              AND  discount.s_id    = bsn_gd.s_id
              AND  discount.shop_id = 'ALL'
              AND  discount.DST_ID  = bsn_gd.DST_ID
        ), bsn_gd.DST_ID)                                  AS dst_id,
        bsn_gd.BG_BILL_MSG,
        bsn_gd.LIVE_YN,
        bsn_gd.CRET_USRID,
        CONVERT(varchar(19), bsn_gd.CRET_DT, 120)          AS cret_dt,
        bsn_gd.MOD_USRID,
        CONVERT(varchar(19), bsn_gd.MOD_DT, 120)           AS mod_dt
    FROM shop WITH(NOLOCK)
    JOIN bsn_gd WITH(NOLOCK)
        ON  shop.h_id    = bsn_gd.h_id
        AND shop.s_id    = bsn_gd.s_id
        AND shop.shop_id = bsn_gd.shop_id
    LEFT OUTER JOIN goods WITH(NOLOCK)
        ON  goods.h_id    = bsn_gd.h_id
        AND goods.s_id    = bsn_gd.s_id
        AND goods.shop_id = (
                CASE ISNULL(goods_report_st, 'S')
                    WHEN 'S' THEN ?
                    ELSE 'ALL'
                END)
        AND bsn_gd.gd_id  = goods.gd_id
    WHERE bsn_gd.h_id    = ?
      AND bsn_gd.s_id    = ?
      AND bsn_gd.shop_id = CASE WHEN ? = 'ALL' THEN bsn_gd.shop_id ELSE ? END
      AND bsn_gd.bsn_dt  BETWEEN ? AND ?
    ORDER BY shop.sort_no, bsn_gd.shop_id,
             bsn_gd.bsn_dt, bsn_gd.bsn_no, bsn_gd.bg_no
    """
    cur = conn.cursor()
    cur.execute(
        sql,
        shop_id,                                          # goods.shop_id CASE용
        h_id, s_id, shop_id, shop_id,                   # WHERE 조건
        f"{fm_dt} 00:00:00", f"{to_dt} 23:59:59",
    )
    return _rows_to_dict(cur)


# ── 일 매출상세 Tab2 할인 (m_bsn_dtl_day / d_bd_day) ──
def fetch_dtl_discount(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: date, to_dt: date,
) -> List[Dict[str, Any]]:
    """
    할인 상세 조회
    - shop_id 반드시 단일 매장 (ALL 불가 → 라우터에서 검증)
    - 취소 행: live_yn = 'N'
    """
    sql = """
    SELECT
        bsn_dst.SHOP_ID,
        CONVERT(varchar(10), bsn_dst.BSN_DT, 120)          AS bsn_dt,
        bsn_dst.BSN_NO,
        bsn_dst.BD_NO,
        (
            SELECT dst_nm FROM discount WITH(NOLOCK)
            WHERE  discount.h_id    = bsn_dst.h_id
              AND  discount.s_id    = bsn_dst.s_id
              AND  discount.shop_id = ?
              AND  discount.dst_id  = bsn_dst.DST_ID
        )                                                   AS dst_id,
        bsn_dst.BG_NO,
        (
            SELECT pos_nm FROM pos WITH(NOLOCK)
            WHERE  pos.h_id    = bsn_dst.h_id
              AND  pos.s_id    = bsn_dst.s_id
              AND  pos.shop_id = bsn_dst.shop_id
              AND  pos.pos_id  = bsn_dst.pos_id
        )                                                   AS pos_id,
        bsn_dst.BD_ST,
        bsn_dst.BD_AMT,
        bsn_dst.BD_PER,
        bsn_dst.BD_QTY,
        bsn_dst.BD_UC,
        bsn_dst.BD_CCL_YN,
        bsn_dst.BD_APV_YN,
        bsn_dst.BD_BS_AMT,
        bsn_dst.LIVE_YN,
        bsn_dst.MEMO,
        bsn_dst.CRET_USRID,
        CONVERT(varchar(19), bsn_dst.CRET_DT, 120)         AS cret_dt,
        bsn_dst.MOD_USRID,
        CONVERT(varchar(19), bsn_dst.MOD_DT, 120)          AS mod_dt
    FROM bsn_dst WITH(NOLOCK)
    WHERE bsn_dst.h_id    = ?
      AND bsn_dst.s_id    = ?
      AND bsn_dst.shop_id = ?
      AND bsn_dst.bsn_dt  BETWEEN ? AND ?
    ORDER BY bsn_dst.bsn_dt, bsn_dst.bsn_no, bsn_dst.bd_no
    """
    cur = conn.cursor()
    cur.execute(
        sql,
        shop_id,                           # discount 서브쿼리용
        h_id, s_id, shop_id,             # WHERE 조건
        f"{fm_dt} 00:00:00", f"{to_dt} 23:59:59",
    )
    return _rows_to_dict(cur)


# ── 일 매출상세 Tab3 결제 (m_bsn_dtl_day / d_bc_day) ──
def fetch_dtl_charge(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: date, to_dt: date,
) -> List[Dict[str, Any]]:
    """
    결제 상세 조회
    - shop_id='ALL' 허용
    - bc_st: C=현금 D=카드 G=상품권 E=식권 P=포인트 R=미수 B=수표
             T=적립금 M=고객포인트 S=PP카드 O=온라인 A=간편결제
    - bc_crg_pt: L=정상승인 D=삭제 C=취소승인
    """
    sql = """
    SELECT
        shop.shop_nm                                        AS shop_shop_nm,
        shop.sort_no                                        AS shop_sort_no,
        bsn_crg.SHOP_ID,
        CONVERT(varchar(10), bsn_crg.BSN_DT, 120)          AS bsn_dt,
        bsn_crg.BSN_NO,
        bsn_crg.BC_NO,
        ISNULL((
            SELECT pos_nm FROM pos WITH(NOLOCK)
            WHERE  pos.h_id    = bsn_crg.h_id
              AND  pos.s_id    = bsn_crg.s_id
              AND  pos.shop_id = bsn_crg.shop_id
              AND  pos.pos_id  = bsn_crg.pos_id
        ), bsn_crg.pos_id)                                 AS pos_id,
        CONVERT(varchar(19), bsn_crg.BC_DT, 120)           AS bc_dt,
        bsn_crg.BC_ST,
        bsn_crg.BC_KD_ST,
        bsn_crg.BC_CRG_PT,
        bsn_crg.BC_AMT,
        bsn_crg.BC_VOS_AMT,
        bsn_crg.BC_TAX_AMT,
        bsn_crg.BC_TAXF_AMT,
        bsn_crg.BC_SVC_CRG_AMT,
        bsn_crg.BC_PNT_AMT,
        bsn_crg.ACQ_NM,
        bsn_crg.ISU_NM,
        bsn_crg.BC_CARD_NB,
        CONVERT(varchar(19), bsn_crg.BC_APV_DT, 120)       AS bc_apv_dt,
        bsn_crg.BC_APV_NB,
        bsn_crg.BC_APV_ST,
        bsn_crg.BC_QTY,
        bsn_crg.BC_UC,
        bsn_crg.BC_DST_AMT,
        bsn_crg.BC_VAN_NM,
         isnull((select cmn_nm 
           from common with(nolock)
         where h_id = shop.h_id
            and s_id = shop.s_id
            and cmnm_id = 'B_DLV_CRG_POP_MSG'
            and cmn_id = bsn_crg.BC_OLN_ID) , '') as onl_nm,   
        bsn_crg.BC_BIZ_NO,
        bsn_crg.BC_BILL_NO
    FROM shop WITH(NOLOCK)
    JOIN bsn_crg WITH(NOLOCK)
        ON  shop.h_id    = bsn_crg.h_id
        AND shop.s_id    = bsn_crg.s_id
        AND shop.shop_id = bsn_crg.shop_id
    WHERE bsn_crg.h_id    = ?
      AND bsn_crg.s_id    = ?
      AND bsn_crg.shop_id = CASE WHEN ? = 'ALL' THEN bsn_crg.shop_id ELSE ? END
      AND bsn_crg.bsn_dt  BETWEEN ? AND ?
    ORDER BY shop.sort_no, bsn_crg.shop_id,
             bsn_crg.bsn_dt, bsn_crg.bsn_no, bsn_crg.bc_no
    """
    cur = conn.cursor()
    cur.execute(
        sql,
        h_id, s_id, shop_id, shop_id,
        f"{fm_dt} 00:00:00", f"{to_dt} 23:59:59",
    )
    return _rows_to_dict(cur)


# ── 단건 매출 상세 (모바일 바텀시트용) ──
def fetch_bsn_detail(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    bsn_dt: str, bsn_no: str,
) -> Dict[str, Any]:
    """
    단건 매출 상세 조회 (상품 + 할인 + 결제)
    - bsn_no 단위로 3개 테이블을 조회하여 한 번에 반환
    """
    cur = conn.cursor()

    # ── 상품 ──
    cur.execute("""
        SELECT
            bsn_gd.bg_no,
            bsn_gd.gd_id,
            ISNULL((
                SELECT TOP 1 gd_nm FROM goods WITH(NOLOCK)
                WHERE  goods.h_id  = bsn_gd.h_id
                  AND  goods.s_id  = bsn_gd.s_id
                  AND  goods.gd_id = bsn_gd.gd_id
                  AND  goods.shop_id = (
                      CASE ISNULL(shop.GOODS_REPORT_ST, 'S')
                          WHEN 'S' THEN bsn_gd.shop_id
                          ELSE 'ALL'
                      END)
            ), '미등록') AS gd_nm,
            bsn_gd.bg_qty,
            bsn_gd.bg_uc,
            bsn_gd.bg_amt,
            ISNULL(bsn_gd.bg_gd_dst_amt, 0) AS bg_gd_dst_amt,
            bsn_gd.bg_real_amt - bsn_gd.bg_dst_amt AS bg_real_amt,
            bsn_gd.bg_odr_st,
            bsn_gd.live_yn
        FROM bsn_gd WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON  shop.h_id    = bsn_gd.h_id
            AND shop.s_id    = bsn_gd.s_id
            AND shop.shop_id = bsn_gd.shop_id
        WHERE bsn_gd.h_id    = ?
          AND bsn_gd.s_id    = ?
          AND bsn_gd.shop_id = ?
          AND bsn_gd.bsn_dt  = ?
          AND bsn_gd.bsn_no  = ?
        ORDER BY bsn_gd.bg_no
    """, h_id, s_id, shop_id, bsn_dt, bsn_no)
    goods_list = _rows_to_dict(cur)

    # ── 할인 ──
    cur.execute("""
        SELECT
            bsn_dst.bd_no,
            ISNULL((
                SELECT dst_nm FROM discount WITH(NOLOCK)
                WHERE  discount.h_id    = bsn_dst.h_id
                  AND  discount.s_id    = bsn_dst.s_id
                  AND  discount.shop_id = ?
                  AND  discount.dst_id  = bsn_dst.dst_id
            ), bsn_dst.dst_id) AS dst_nm,
            bsn_dst.bd_amt,
            bsn_dst.live_yn
        FROM bsn_dst WITH(NOLOCK)
        WHERE bsn_dst.h_id    = ?
          AND bsn_dst.s_id    = ?
          AND bsn_dst.shop_id = ?
          AND bsn_dst.bsn_dt  = ?
          AND bsn_dst.bsn_no  = ?
        ORDER BY bsn_dst.bd_no
    """, shop_id, h_id, s_id, shop_id, bsn_dt, bsn_no)
    discount_list = _rows_to_dict(cur)

    # ── 결제 ──
    cur.execute("""
        SELECT
            bsn_crg.bc_no,
            bsn_crg.bc_st,
            bsn_crg.bc_amt,
            bsn_crg.acq_nm,
            bsn_crg.bc_card_nb,
            bsn_crg.bc_apv_nb
        FROM bsn_crg WITH(NOLOCK)
        WHERE bsn_crg.h_id    = ?
          AND bsn_crg.s_id    = ?
          AND bsn_crg.shop_id = ?
          AND bsn_crg.bsn_dt  = ?
          AND bsn_crg.bsn_no  = ?
        ORDER BY bsn_crg.bc_no
    """, h_id, s_id, shop_id, bsn_dt, bsn_no)
    charge_list = _rows_to_dict(cur)

    return {
        "goods": goods_list,
        "discounts": discount_list,
        "charges": charge_list,
    }
