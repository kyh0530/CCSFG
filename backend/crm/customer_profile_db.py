"""
customer_profile_db.py  –  고객 360 프로필 DB 함수 (PB 이관: 고객별 매출·방문·구매)

PB 원본: d_customer_entry_rtv, d_customer_entry_goods_rtv,
         d_customer_goods_rtv, d_customer_shop_day_rtv

선택 고객 1명의 360도 뷰:
  · profile   — customer 마스터 + 롤업 (라우터에서 mask_customer 적용)
  · summary   — 기간 내 방문/구매/포인트 집계
  · entries   — 포인트/거래 원장 (customer_entry, 최근순)
  · goods_top — 구매 상품 TOP (bsn_gd → goods)
  · category  — 상품 대분류 믹스

스코프:
  · profile   — (h_id, s_id, shop_id, cs_id) 마스터 PK Seek (등록매장 1행)
  · entries/goods — (h_id, s_id, cs_id) 만으로 조회. cs_id 는 h_id 단위 유일이고
    customer_entry/bsn_mst 의 shop_id 는 '거래(방문) 매장'이라 등록매장과 다를 수 있으므로
    shop_id 로 제한하면 타매장 방문 내역이 누락됨 → 고객 전체(다매장) 이력을 보여줌.
    (fetch_360_detail 의 shop_id 인자는 시그니처 호환용으로 유지, 필터에는 미사용)
"""

import pyodbc
from collections import defaultdict
from crm._crm_common import conv, rows_to_dicts


# ────────────────── 마스터 프로필 (마스킹 전 원본) ──────────────────

def fetch_profile(conn: pyodbc.Connection, h_id: str, s_id: str,
                  shop_id: str, cs_id: str) -> dict:
    """customer 마스터 1행 (라우터에서 mask_customer 처리)."""
    sql = """
    SELECT c.h_id, c.s_id, c.shop_id, c.cs_id, c.cs_nm, c.csmr_id,
           ISNULL(cm.csmr_nm,'') AS csmr_nm,
           c.cs_card_nb, c.cs_mst_tel, c.cs_1st_tel,
           ISNULL(c.cs_mail_id,'')
             + CASE WHEN ISNULL(c.cs_mail_com,'')<>'' THEN '@'+c.cs_mail_com ELSE '' END AS cs_mail_id,
           c.cs_sex, c.cs_bir_yr, c.cs_bir_md, c.cs_mry_yn,
           c.cs_1st_anr_yr, c.cs_1st_anr_md,
           c.cs_postcode, c.cs_1st_ads_info, c.cs_etc_ads_info,
           c.cs_sms_rcv_yn, c.cs_mail_rcv_yn, c.cs_info_rcv_yn,
           c.cs_note, c.memo,
           ISNULL(c.cs_bsn_amt,0)       AS cs_bsn_amt,
           ISNULL(c.cs_vst_cnt,0)       AS cs_vst_cnt,
           c.cs_vst_dt,
           ISNULL(c.cs_add_pnt,0)       AS cs_add_pnt,
           ISNULL(c.cs_use_pnt,0)       AS cs_use_pnt,
           ISNULL(c.cs_avb_pnt,0)       AS cs_avb_pnt,
           ISNULL(c.cs_shop_tick_amt,0) AS cs_shop_tick_amt,
           c.cs_bsn_fm_dt, c.live_yn
    FROM customer c WITH(NOLOCK)
    LEFT JOIN customer_minor cm WITH(NOLOCK)
           ON cm.h_id = c.h_id AND cm.s_id = c.s_id AND cm.csmr_id = c.csmr_id
    WHERE c.h_id = ? AND c.s_id = ? AND c.shop_id = ? AND c.cs_id = ?
    """
    cur = conn.cursor()
    cur.execute(sql, [h_id, s_id, shop_id, cs_id])
    columns = [d[0] for d in cur.description]
    row = cur.fetchone()
    if not row:
        return None
    return {c: conv(v) for c, v in zip(columns, row)}


# ────────────────── 360 상세 (기간 집계 + 원장 + 상품) ──────────────────

def fetch_360_detail(conn: pyodbc.Connection, h_id: str, s_id: str,
                     shop_id: str, cs_id: str, fm_dt: str, to_dt: str,
                     entry_limit: int = 300) -> dict:
    cur = conn.cursor()

    # ── 거래/포인트 원장 (customer_entry, 최근순) ──
    # cs_id 는 h_id 단위 유일 → shop_id(등록매장)로 제한하지 않고 고객 전체 거래를 조회.
    #   customer_entry.shop_id 는 '거래(방문) 매장'이라 등록매장과 다를 수 있음(다매장 방문 누락 방지).
    # 날짜: cse_bsn_dt 는 'POS 영수증 일시'라 판매(O) 건에만 채워짐.
    #   수동 적립(M)·일괄적립 등 브랜드단위 조정분은 영수증이 없어 cse_bsn_dt 가 NULL →
    #   cse_bsn_dt 만으로 필터/정렬하면 수동 적립 내역이 통째로 누락됨.
    #   → 항상 채워지는 거래일 bsn_dt 를 폴백(COALESCE)으로 사용해 필터·정렬·표시 통일.
    #   (종료일 당일 포함 위해 반열림구간 >= fm, < to+1일. cs_id seek 후 소량이라 성능 무해)
    sql_entry = f"""
    SELECT TOP ({entry_limit})
           COALESCE(ce.cse_bsn_dt, ce.bsn_dt) AS cse_bsn_dt,
           ISNULL(ce.cse_dt, COALESCE(ce.cse_bsn_dt, ce.bsn_dt)) AS cse_dt, ce.cse_bsn_no, ce.cse_input_st,
           ISNULL(ce.cse_amt,0)     AS cse_amt,
           ISNULL(ce.cse_add_pnt,0) AS cse_add_pnt,
           ISNULL(ce.cse_use_pnt,0) AS cse_use_pnt,
           ISNULL(ce.cse_avb_pnt,0) AS cse_avb_pnt,
           ce.memo,
           ce.cse_shop_id,
           ISNULL(s.shop_nm, ISNULL(ce.cse_shop_id, ce.shop_id)) AS cse_shop_nm
    FROM customer_entry ce WITH(NOLOCK)
    LEFT JOIN shop s WITH(NOLOCK)
           ON s.h_id = ce.h_id AND s.s_id = ce.s_id AND s.shop_id = ce.cse_shop_id
    WHERE ce.h_id = ? AND ce.s_id = ? AND ce.cs_id = ?
      AND COALESCE(ce.cse_bsn_dt, ce.bsn_dt) >= ?
      AND COALESCE(ce.cse_bsn_dt, ce.bsn_dt) < DATEADD(DAY, 1, ?)
      AND ce.cse_input_st IN ('O','M')
      AND ISNULL(ce.live_yn,'Y') = 'Y'
    ORDER BY COALESCE(ce.cse_bsn_dt, ce.bsn_dt) DESC, ce.cse_no DESC
    """
    cur.execute(sql_entry, [h_id, s_id, cs_id, fm_dt, to_dt])
    entries = rows_to_dicts(cur)

    # ── 구매 상품 TOP (bsn_gd → goods) ──
    # 상품 매출 = bg_real_amt - bg_dst_amt (순매출, bg_real_amt 에는 주문할인 미차감)
    sql_goods = """
    SELECT TOP (30)
           d.gd_id,
           ISNULL(g.gd_nm, d.gd_id)      AS gd_nm,
           ISNULL(gh.gdh_nm, '(미분류)') AS cat_nm,
           ISNULL(SUM(d.bg_qty),0)       AS qty,
           ISNULL(SUM(ISNULL(d.bg_real_amt,0) - ISNULL(d.bg_dst_amt,0)),0) AS amt
    FROM bsn_gd d WITH(NOLOCK)
    JOIN bsn_mst m WITH(NOLOCK)
          ON m.h_id=d.h_id AND m.s_id=d.s_id AND m.shop_id=d.shop_id
         AND m.bsn_dt=d.bsn_dt AND m.bsn_no=d.bsn_no
    LEFT JOIN goods g WITH(NOLOCK)
          ON g.h_id=d.h_id AND g.s_id=d.s_id AND g.shop_id=d.shop_id AND g.gd_id=d.gd_id
    LEFT JOIN goods_minor gmr WITH(NOLOCK)
          ON gmr.h_id=g.h_id AND gmr.s_id=g.s_id AND gmr.shop_id=g.shop_id AND gmr.gdmr_id=g.gdmr_id
    LEFT JOIN goods_major gmj WITH(NOLOCK)
          ON gmj.h_id=gmr.h_id AND gmj.s_id=gmr.s_id AND gmj.shop_id=gmr.shop_id AND gmj.gdmj_id=gmr.gdmj_id
    LEFT JOIN goods_higher gh WITH(NOLOCK)
          ON gh.h_id=gmj.h_id AND gh.s_id=gmj.s_id AND gh.shop_id=gmj.shop_id AND gh.gdh_id=gmj.gdh_id
    WHERE m.h_id=? AND m.s_id=? AND m.cs_id=?
      AND m.bsn_dt BETWEEN ? AND ?
    GROUP BY d.gd_id, g.gd_nm, gh.gdh_nm
    ORDER BY amt DESC
    """
    cur.execute(sql_goods, [h_id, s_id, cs_id, fm_dt, to_dt])
    goods_top = rows_to_dicts(cur)

    # ── 기간 집계 + 카테고리 믹스 (Python) ──
    period_amt = sum(float(r['cse_amt'] or 0) for r in entries)
    period_add = sum(float(r['cse_add_pnt'] or 0) for r in entries)
    period_use = sum(float(r['cse_use_pnt'] or 0) for r in entries)
    # 방문일수: 실제 구매(구매액≠0) 건만 카운트 → 수동 적립(구매액 0)은 방문으로 세지 않음
    visit_days = len(set((r['cse_bsn_dt'] or '')[:10] for r in entries
                         if r.get('cse_bsn_dt') and float(r.get('cse_amt') or 0) != 0))

    cat_agg = defaultdict(float)
    for g in goods_top:
        cat_agg[g.get('cat_nm') or '(미분류)'] += float(g['amt'] or 0)
    category = [{'cat_nm': k, 'amt': round(v)} for k, v in
                sorted(cat_agg.items(), key=lambda x: x[1], reverse=True)]

    summary = {
        'period_amt':   round(period_amt),
        'period_add':   round(period_add),
        'period_use':   round(period_use),
        'visit_days':   visit_days,
        'entry_cnt':    len(entries),
        'avg_ticket':   round(period_amt / visit_days) if visit_days else 0,
    }

    return {
        'summary':   summary,
        'entries':   entries,
        'goods_top': goods_top,
        'category':  category,
    }
