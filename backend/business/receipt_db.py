"""
business/receipt_db.py  –  영수증 DB 조회 함수
PB: f_make_receipt.srf 로직 기반 변환

반환 구조:
{
  "shop"     : { shop_nm, shop_onr_nm, shop_key_tel, shop_ads_info, shop_biz_no },
  "mst"      : { bsn_no, b_crg_dt, b_odr_dt, live_yn, b_real_amt, b_dst_amt,
                 b_trd_amt, b_vos_amt, b_tax_amt, b_rcb_amt,
                 b_rtn_st, b_rtn_bsn_dt, b_rtn_bsn_no },
  "goods"    : [ { gd_nm, gd_barcode, bg_uc, bg_qty, bg_real_amt,
                   bg_gd_dst_amt, dst_nm } ],
  "discounts": [ { dst_nm, bd_per, bd_amt } ],    # bsn_dst 소계할인
  "payments" : [ { label, bc_amt, detail: [] } ], # 결제수단
  "customer" : { cs_nm, cs_mst_tel, cse_add_pnt, cse_use_pnt, cs_avb_pnt,
                 cpe_amt, cpe_avb_amt } | None
}
"""

import pyodbc
from datetime import date
from typing import Any, Dict, List, Optional


def _one(cursor: pyodbc.Cursor) -> Optional[Dict[str, Any]]:
    """단건 SELECT → dict (없으면 None)"""
    cols = [c[0].lower() for c in cursor.description]
    row  = cursor.fetchone()
    return dict(zip(cols, row)) if row else None


def _all(cursor: pyodbc.Cursor) -> List[Dict[str, Any]]:
    """다건 SELECT → list[dict]"""
    cols = [c[0].lower() for c in cursor.description]
    return [dict(zip(cols, r)) for r in cursor.fetchall()]


def _s(v) -> str:
    return '' if v is None else str(v).strip()


def _d(v) -> float:
    return 0.0 if v is None else float(v)


# ── 매장 정보 ──
def _fetch_shop(conn, h_id, s_id, shop_id) -> dict:
    cur = conn.cursor()
    cur.execute("""
        SELECT shop_nm,
               ISNULL(shop_onr_nm, '')  AS shop_onr_nm,
               ISNULL(shop_key_tel, '') AS shop_key_tel,
               ISNULL(shop_ads_info,'') AS shop_ads_info,
               ISNULL(shop_biz_no, '')  AS shop_biz_no
          FROM shop WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, h_id, s_id, shop_id)
    return _one(cur) or {}


# ── 매출 마스터 ──
def _fetch_mst(conn, h_id, s_id, shop_id, bsn_dt, bsn_no) -> dict:
    cur = conn.cursor()
    cur.execute("""
        SELECT bsn_no,
               CONVERT(VARCHAR(19), b_crg_dt, 120)        AS b_crg_dt,
               CONVERT(VARCHAR(16), b_odr_dt, 120)        AS b_odr_dt,
               live_yn,
               ISNULL(b_real_amt, 0)  AS b_real_amt,
               ISNULL(b_dst_amt,  0)  AS b_dst_amt,
               ISNULL(b_trd_amt,  0)  AS b_trd_amt,
               ISNULL(b_vos_amt,  0)  AS b_vos_amt,
               ISNULL(b_tax_amt,  0)  AS b_tax_amt,
               ISNULL(b_rcb_amt,  0)  AS b_rcb_amt,
               ISNULL(b_rtn_st,   '')  AS b_rtn_st,
               CONVERT(VARCHAR(10), b_rtn_bsn_dt, 120)    AS b_rtn_bsn_dt,
               ISNULL(b_rtn_bsn_no, 0)                   AS b_rtn_bsn_no,
               ISNULL(b_bill_msg, '')  AS b_bill_msg
          FROM bsn_mst WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND bsn_dt = ? AND bsn_no = ?
    """, h_id, s_id, shop_id, str(bsn_dt), bsn_no)
    return _one(cur) or {}


# ── 상품 목록 (cur_bsn_gd_list) ──
def _fetch_goods(conn, h_id, s_id, shop_id, bsn_dt, bsn_no) -> list:
    cur = conn.cursor()
    # [CCSFG 2026-11-12 조회 최적화] 상품·할인을 매장 것으로 볼지('S') 본사 공통('ALL')으로 볼지 먼저 한 번 정한다.
    # 예전에는 'goods.shop_id = CASE WHEN shop.dn_goods='S' …' 로 줄마다 계산해 상품을 키로 바로 찾지 못하고 브랜드 상품을 훑었다(결과 같음)
    cur.execute("SELECT ISNULL(dn_goods, ''), ISNULL(dn_discount, '') FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?",
                h_id, s_id, shop_id)
    r = cur.fetchone()
    g_shop = shop_id if r and str(r[0]).strip() == 'S' else 'ALL'
    d_shop = shop_id if r and str(r[1]).strip() == 'S' else 'ALL'
    cur.execute("""
        SELECT
            CASE WHEN LEN(ISNULL(bsn_gd.bg_new_gd_nm,'')) < 1
                 THEN goods.gd_nm ELSE ISNULL(bsn_gd.bg_new_gd_nm,'') END  AS gd_nm,
            ISNULL(goods.gd_barcode, '')                                    AS gd_barcode,
            bsn_gd.bg_uc,
            SUM(bsn_gd.bg_qty)                                             AS bg_qty,
            SUM(bsn_gd.bg_real_amt)                                        AS bg_real_amt,
            ISNULL(SUM(bsn_gd.bg_gd_dst_amt), 0)                          AS bg_gd_dst_amt,
            ISNULL((
                SELECT dst_nm FROM discount WITH(NOLOCK)
                 WHERE h_id    = bsn_gd.h_id
                   AND s_id    = bsn_gd.s_id
                   AND shop_id = ?
                   AND dst_id  = ISNULL(bsn_gd.dst_id, '')
            ), bsn_gd.dst_id)                                              AS dst_nm,
            ISNULL((
                SELECT CASE WHEN dst_st='X' THEN 1 ELSE dst_per END
                  FROM discount WITH(NOLOCK)
                 WHERE h_id    = bsn_gd.h_id
                   AND s_id    = bsn_gd.s_id
                   AND shop_id = ?
                   AND dst_st  IN ('R','X')
                   AND dst_id  = ISNULL(bsn_gd.dst_id,'')
            ), 0)                                                           AS dst_per,
            CASE WHEN ISNULL(goods.GD_BILL_SORT_NO,0)>0
                 THEN goods.GD_BILL_SORT_NO ELSE goods.sort_no END         AS gd_sort_no
        FROM bsn_gd  WITH(NOLOCK)
        JOIN goods   WITH(NOLOCK)
          ON  bsn_gd.h_id    = goods.h_id
          AND bsn_gd.s_id    = goods.s_id
          AND bsn_gd.gd_id   = goods.gd_id
          AND goods.shop_id  = ?
        JOIN shop    WITH(NOLOCK)
          ON  bsn_gd.h_id    = shop.h_id
          AND bsn_gd.s_id    = shop.s_id
          AND bsn_gd.shop_id = shop.shop_id
        WHERE bsn_gd.h_id    = ?
          AND bsn_gd.s_id    = ?
          AND bsn_gd.shop_id = ?
          AND bsn_gd.bsn_dt  = ?
          AND bsn_gd.bsn_no  = ?
          AND bsn_gd.bg_odr_st <> 'D'
          AND ISNULL(goods.gd_st,'N') = 'N'
        GROUP BY
            bsn_gd.h_id, bsn_gd.s_id, bsn_gd.shop_id, shop.dn_discount, bsn_gd.dst_id,
            goods.gd_id,
            CASE WHEN LEN(ISNULL(bsn_gd.bg_new_gd_nm,''))<1 THEN goods.gd_nm ELSE ISNULL(bsn_gd.bg_new_gd_nm,'') END,
            ISNULL(goods.gd_eng_nm,''), ISNULL(goods.gd_prt_nm, goods.gd_nm),
            goods.sort_no, goods.GD_BILL_SORT_NO,
            bsn_gd.bg_uc, bsn_gd.bg_st,
            ISNULL(goods.gd_tax_st,'N'), ISNULL(bsn_gd.bg_gd_st,'N'),
            ISNULL(bsn_gd.dst_id,''), ISNULL(goods.gd_barcode,''),
            ISNULL(goods.gd_cs_uc,0), ISNULL(goods.gd_uc,0), ISNULL(goods.gd_spl_st,'N')
        ORDER BY gd_sort_no
    """, d_shop, d_shop, g_shop, h_id, s_id, shop_id, str(bsn_dt), bsn_no)
    return _all(cur)


# ── 소계할인 (bsn_dst) ──
def _fetch_discounts(conn, h_id, s_id, shop_id, bsn_dt, bsn_no, b_dst_amt) -> list:
    if not b_dst_amt or b_dst_amt == 0:
        return []
    cur = conn.cursor()
    cur.execute("""
        SELECT bsn_dst.dst_id, discount.dst_nm,
               ISNULL(bsn_dst.bd_per, 0)    AS bd_per,
               ISNULL(bsn_dst.bd_amt, 0)    AS bd_amt,
               ISNULL(bsn_dst.live_yn,'Y')  AS live_yn,
               ISNULL(bsn_dst.bd_ccl_yn,'L') AS bd_ccl_yn
          FROM discount WITH(NOLOCK)
          JOIN bsn_dst  WITH(NOLOCK)
            ON  bsn_dst.h_id    = discount.h_id
           AND  bsn_dst.s_id    = discount.s_id
           AND  discount.shop_id = 'ALL'
           AND  bsn_dst.dst_id  = discount.dst_id
         WHERE bsn_dst.h_id    = ?
           AND bsn_dst.s_id    = ?
           AND bsn_dst.shop_id = ?
           AND bsn_dst.bsn_dt  = ?
           AND bsn_dst.bsn_no  = ?
           AND ISNULL(bsn_dst.live_yn,'Y') =
               CASE bsn_dst.DST_ID WHEN 'PPC001'
                    THEN ISNULL(bsn_dst.live_yn,'Y') ELSE 'Y' END
         ORDER BY bsn_dst.bd_no
    """, h_id, s_id, shop_id, str(bsn_dt), bsn_no)
    return _all(cur)


# ── 결제 수단 (cur_bsn_crg_list_s2) ──
_BC_LABEL_MAP = {
    'CARD':     '카드',
    'CASH':     '현금',
    'POINT':    '포인트',
    'VOUCHER':  '상품권',
    'TICKET':   '티켓',
    'PREPAID':  '충전포인트',
    'LOOPCARD': '한국선불카드',
}

def _fetch_payments(conn, h_id, s_id, shop_id, bsn_dt, bsn_no) -> list:
    cur = conn.cursor()
    cur.execute("""
        SELECT
            bsn_crg.bc_st,
            bsn_crg.bc_kd_st,
            ISNULL(bsn_crg.bc_amt,  0)      AS bc_amt,
            ISNULL(bsn_crg.bc_apv_nb,'')    AS bc_apv_nb,
            ISNULL(bsn_crg.bc_card_nb,'')   AS bc_card_nb,
            ISNULL(bsn_crg.bc_drt_nb,'')    AS bc_drt_nb,
            ISNULL(bsn_crg.bc_otd_id,'')    AS bc_otd_id,
            ISNULL(bsn_crg.bc_otd_use_amt,0) AS bc_otd_use_amt,
            ISNULL(bsn_crg.bc_otd_amt,0)    AS bc_otd_amt,
            ISNULL(v.vcr_nm,'')             AS vcr_nm,
            CONVERT(VARCHAR(19), bsn_crg.bc_dt, 120) AS bc_dt,
            CONVERT(VARCHAR(19), bsn_crg.bc_apv_dt, 120) AS bc_apv_dt,
            ISNULL(bsn_crg.acq_nm,'')           AS acq_nm,
            ISNULL(bsn_crg.isu_nm,'')           AS isu_nm,
            ISNULL(bsn_crg.bc_apv_info,'')  AS bc_apv_info,
            ISNULL(bsn_crg.bc_otd_nm,'')    AS bc_otd_nm
          FROM bsn_crg WITH(NOLOCK)
          LEFT JOIN voucher AS v WITH(NOLOCK)
            ON  bsn_crg.h_id   = v.h_id
           AND  bsn_crg.s_id   = v.s_id
           AND  bsn_crg.bc_drt_nb = v.vcr_id
         WHERE bsn_crg.h_id    = ?
           AND bsn_crg.s_id    = ?
           AND bsn_crg.shop_id = ?
           AND bsn_crg.bsn_dt  = ?
           AND bsn_crg.bsn_no  = ?
           AND bsn_crg.bc_amt <> 0
         ORDER BY bsn_crg.bc_no
    """, h_id, s_id, shop_id, str(bsn_dt), bsn_no)
    rows   = _all(cur)
    result = []
    for r in rows:
        bc_st  = _s(r.get('bc_st', ''))
        kd_st  = _s(r.get('bc_kd_st', ''))
        bc_amt = _d(r.get('bc_amt', 0))
        detail = []

        if bc_st == 'D':    # 카드
            label = _s(r.get('acq_nm')) or '카드'
            apv   = _s(r.get('bc_apv_nb'))
            card  = _s(r.get('bc_card_nb'))
            if apv:  detail.append(f'승인번호: {apv}')
            if card: detail.append(f'카드번호: {card[:4]}-{card[4:6]}**-****-{card[-4:]}')
        elif bc_st == 'C':  # 현금
            label = '현금'
        elif bc_st == 'V':  # 상품권/쿠폰
            label = _s(r.get('vcr_nm')) or '상품권'
        elif bc_st == 'P':  # 간편결제 (bsn_crg.bc_st='P' → 간편결제)
            nm = _s(r.get('acq_nm')) or _s(r.get('isu_nm')) or _s(r.get('bc_otd_nm'))
            label = f'간편결제({nm})' if nm else '간편결제'
            apv  = _s(r.get('bc_apv_nb'))
            card = _s(r.get('bc_card_nb'))
            if apv:  detail.append(f'승인번호: {apv}')
            if card and len(card) >= 8:
                detail.append(f'카드번호: {card[:4]}-{card[4:6]}**-****-{card[-4:]}')
        elif bc_st == 'M':  # 고객포인트 사용 (PB f_make_receipt: bc_st='M')
            label = '고객포인트 사용'
        else:
            label = '기타'

        result.append({'label': label, 'bc_amt': bc_amt, 'detail': detail})
    return result


# ── 고객 정보 / 포인트 ──
def _fetch_customer(conn, h_id, s_id, shop_id, bsn_dt, bsn_no) -> Optional[dict]:
    cur = conn.cursor()
    cur.execute("""
        SELECT TOP 1
            ISNULL(m.cs_nm,'')                                    AS cs_nm,
            dbo.sf_tel_dash(ISNULL(m.cs_mst_tel,''))             AS cs_mst_tel,
            ISNULL(customer_entry.cse_add_pnt,0)                 AS cse_add_pnt,
            ISNULL(customer_entry.cse_use_pnt,0)                 AS cse_use_pnt,
            ISNULL(customer_entry.cse_avb_pnt,0)                 AS cs_avb_pnt,
            m.cs_id,
            bsn_mst.live_yn                                       AS mst_live_yn
          FROM customer_entry WITH(NOLOCK)
          JOIN customer AS m WITH(NOLOCK) ON customer_entry.h_id = m.h_id AND customer_entry.cs_id = m.cs_id
          JOIN bsn_mst  WITH(NOLOCK)
            ON  bsn_mst.h_id    = customer_entry.h_id
           AND  bsn_mst.s_id    = customer_entry.s_id
           AND  bsn_mst.shop_id = customer_entry.shop_id
           AND  bsn_mst.bsn_dt  = CONVERT(date, customer_entry.CSE_bsn_dt)
           AND  bsn_mst.bsn_no  = customer_entry.cse_bsn_no
           AND  bsn_mst.cs_id   = customer_entry.cs_id
         WHERE customer_entry.h_id    = ?
           AND customer_entry.s_id    = ?
           AND customer_entry.shop_id = ?
           AND CONVERT(date, customer_entry.CSE_bsn_dt) = ?
           AND customer_entry.cse_bsn_no = ?
           AND customer_entry.cse_input_st IN ('M','O')
         ORDER BY m.cs_id, customer_entry.cse_no
    """, h_id, s_id, shop_id, str(bsn_dt), bsn_no)
    cs = _one(cur)
    if not cs:
        return None

    # 충전포인트 조회
    cs_id = cs.get('cs_id', '')
    cpe_amt = 0.0; cpe_avb = 0.0
    cur2 = conn.cursor()
    cur2.execute("""
        SELECT SUM(ISNULL(CPE_AMT,0)), SUM(ISNULL(CPE_AVB_AMT,0))
          FROM customer_pay_entry WITH(NOLOCK)
          JOIN bsn_mst WITH(NOLOCK)
            ON  bsn_mst.h_id    = customer_pay_entry.h_id
           AND  bsn_mst.s_id    = ?
           AND  bsn_mst.shop_id = customer_pay_entry.shop_id
           AND  bsn_mst.bsn_dt  = customer_pay_entry.bsn_dt
           AND  bsn_mst.bsn_no  = customer_pay_entry.bsn_no
           AND  bsn_mst.cs_id   = customer_pay_entry.cs_id
         WHERE customer_pay_entry.h_id     = ?
           AND customer_pay_entry.s_id     = 'ALL'
           AND customer_pay_entry.shop_id  = ?
           AND customer_pay_entry.bsn_dt   = ?
           AND customer_pay_entry.bsn_no   = ?
           AND customer_pay_entry.cs_id    = ?
           AND customer_pay_entry.cpe_st   IN ('U')
    """, s_id, h_id, shop_id, str(bsn_dt), bsn_no, cs_id)
    row2 = cur2.fetchone()
    if row2 and row2[0] is not None:
        cpe_amt = float(row2[0]); cpe_avb = float(row2[1] or 0)
    else:
        # 최근 충전포인트 잔액
        cur3 = conn.cursor()
        cur3.execute("""
            SELECT cpe_avb_amt
              FROM customer_pay_entry WITH(NOLOCK)
             WHERE h_id   = ? AND s_id = 'ALL' AND cs_id = ?
               AND cpe_no = (
                   SELECT MAX(cpe_no) FROM customer_pay_entry CPE WITH(NOLOCK)
                    WHERE CPE.h_id = ? AND CPE.s_id = 'ALL'
                      AND CPE.bsn_dt <= ? AND CPE.cs_id = ?
               )
        """, h_id, cs_id, h_id, str(bsn_dt), cs_id)
        row3 = cur3.fetchone()
        cpe_avb = float(row3[0]) if row3 and row3[0] is not None else 0.0

    cs['cpe_amt']     = cpe_amt
    cs['cpe_avb_amt'] = cpe_avb
    return cs


# ── 통합 조회 ──
def fetch_receipt(conn, h_id, s_id, shop_id, bsn_dt: date, bsn_no: int) -> dict:
    shop      = _fetch_shop(conn, h_id, s_id, shop_id)
    mst       = _fetch_mst(conn, h_id, s_id, shop_id, bsn_dt, bsn_no)
    goods     = _fetch_goods(conn, h_id, s_id, shop_id, bsn_dt, bsn_no)
    discounts = _fetch_discounts(conn, h_id, s_id, shop_id, bsn_dt, bsn_no,
                                 mst.get('b_dst_amt', 0))
    payments  = _fetch_payments(conn, h_id, s_id, shop_id, bsn_dt, bsn_no)
    customer  = _fetch_customer(conn, h_id, s_id, shop_id, bsn_dt, bsn_no)

    return {
        "shop":      shop,
        "mst":       mst,
        "goods":     goods,
        "discounts": discounts,
        "payments":  payments,
        "customer":  customer,
    }
