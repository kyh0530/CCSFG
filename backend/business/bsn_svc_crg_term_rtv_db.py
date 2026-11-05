"""
bsn_svc_crg_term_rtv_db.py  –  봉사료 분석 DB 모듈 (매출분석 > 봉사료 분석)

PB 원본: w_bsn_svc_crg_term_rtv (ccBussiness.pbl)
- 탭1 봉사료 분석     : d_bsn_svc_crg_term_rtv      → fetch_svc_list
- 탭2 봉사료 양식     : 매장별 d_bsn_svc_crg_term_prt_rtv → fetch_svc_prt_term
                        직원 월별 d_bsn_svc_crg_mm_prt_rtv → fetch_svc_prt_month
                        직원(친필서명 확인서) d_bsn_svc_sign_freeform — 빈 양식, DB 없음
- 탭3 봉사료 지급 등록 : d_stt_svc_crg_cret (UPDATE stt_svc_crg, auto_pk identity) → fetch_svc_pay / save_svc_pay
                        봉사료 합계: w_bsn_svc_crg_term_rtv.ue_svc_amt_rtv → fetch_svc_month_total
- 탭4는 PB 에서 숨김(visible=false) → 전환 안 함

봉사료 상품 = goods.shop_id='ALL' AND goods.gd_ref_id='SVC_CRG'
금액 = 상품 구분(gd_st)이 'S'(일반)면 bg_svc_crg_amt, 아니면 bg_real_amt  (PB SQL 그대로)
"""

from datetime import datetime

import pyodbc

from common_db import build_shop_filter, build_shop_seek_filter, rows_to_dicts


# PB SQL 공통 FROM/WHERE (탭1·탭2 매장별) — 봉사료 상품의 판매 내역
def _svc_from_where(conn, h_id: str, s_id: str, shop_id: str):
    # 매장 'ALL' 은 브랜드 매장 목록으로 바꿔 원장 PK(h,s,shop,bsn_dt) 탐색 (common_db.build_shop_seek_filter)
    frag, sp = build_shop_seek_filter(conn, h_id, s_id, shop_id, "bsn_gd.shop_id")
    sql = f"""
      FROM bsn_gd   WITH(NOLOCK)
      JOIN bsn_mst  WITH(NOLOCK)
        ON bsn_mst.h_id = bsn_gd.h_id AND bsn_mst.s_id = bsn_gd.s_id AND bsn_mst.shop_id = bsn_gd.shop_id
       AND bsn_mst.bsn_dt = bsn_gd.bsn_dt AND bsn_mst.bsn_no = bsn_gd.bsn_no
      JOIN shop     WITH(NOLOCK)
        ON shop.h_id = bsn_mst.h_id AND shop.s_id = bsn_mst.s_id AND shop.shop_id = bsn_mst.shop_id
      JOIN goods    WITH(NOLOCK)
        ON goods.h_id = bsn_gd.h_id AND goods.s_id = bsn_gd.s_id AND goods.gd_id = bsn_gd.gd_id
       AND goods.shop_id = 'ALL' AND goods.gd_ref_id = 'SVC_CRG'
     WHERE bsn_gd.h_id = ?
       AND bsn_gd.s_id = ?
       {frag}
       AND bsn_gd.bsn_dt BETWEEN ? AND ?
       AND bsn_gd.live_yn = 'Y'
       AND bsn_gd.bg_odr_st <> 'D'
       AND bsn_mst.live_yn = 'Y'
    """
    return sql, sp


def fetch_svc_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> list:
    """탭1 봉사료 분석 — PB d_bsn_svc_crg_term_rtv 의 화면 표시 컬럼만 조회"""
    fw, sp = _svc_from_where(conn, h_id, s_id, shop_id)
    sql = f"""
    SELECT shop.shop_nm, shop.sort_no AS shop_sort_no,
           bsn_mst.shop_id, bsn_mst.bsn_dt, bsn_mst.bsn_no,
           (SELECT TOP 1 c.cmn_nm FROM common c WITH(NOLOCK)
             WHERE c.h_id = bsn_gd.h_id AND c.s_id = 'ALL' AND c.shop_id = 'ALL'
               AND c.cmnp_id = '1' AND c.cmnm_id = 'SVC_CRG' AND c.cmn_id = bsn_gd.bg_otd_val_3) AS bg_otd_val_3,
           goods.gd_nm, goods.gd_st,
           CASE WHEN goods.gd_st = 'S' THEN bsn_gd.bg_svc_crg_amt ELSE bsn_gd.bg_real_amt END AS svc_crg_amt,
           bsn_gd.bg_odr_dt, bsn_mst.b_crg_dt,
           bsn_mst.b_amt, bsn_mst.b_rtn_amt, bsn_mst.b_ccl_amt, bsn_mst.b_gd_dst_amt, bsn_mst.b_dst_amt,
           bsn_mst.b_real_amt, bsn_mst.b_vos_amt, bsn_mst.b_tax_amt, bsn_mst.b_taxf_amt, bsn_mst.b_trd_amt,
           bsn_mst.b_rcb_amt, bsn_mst.b_cash_amt, bsn_mst.b_crt_amt, bsn_mst.b_vcr_amt, bsn_mst.b_tick_amt,
           bsn_mst.b_pnt_amt, bsn_mst.b_oln_amt, bsn_mst.b_etc_amt, bsn_mst.b_rcv_amt, bsn_mst.b_smh_amt,
           bsn_mst.b_cash_rct_amt, bsn_mst.b_svc_crg_amt,
           bsn_mst.cs_id,
           (SELECT TOP 1 cs.cs_nm FROM customer cs WITH(NOLOCK)
             WHERE cs.h_id = bsn_mst.h_id AND cs.cs_id = bsn_mst.cs_id) AS cs_nm,
           bsn_mst.b_odr_st, bsn_mst.b_odr_pos_id, bsn_mst.b_crg_pos_id,
           bsn_mst.cret_usrid, bsn_mst.cret_dt, bsn_mst.mod_usrid, bsn_mst.mod_dt
    {fw}
     ORDER BY shop.sort_no, shop.shop_nm, bsn_mst.bsn_dt, bsn_mst.bsn_no
    """
    cur = conn.cursor()
    cur.execute(sql, [h_id, s_id] + sp + [fm_dt, to_dt])
    return rows_to_dicts(cur)


def fetch_svc_prt_term(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> list:
    """탭2 봉사료 양식 — 매장별 (PB d_bsn_svc_crg_term_prt_rtv)"""
    fw, sp = _svc_from_where(conn, h_id, s_id, shop_id)
    sql = f"""
    SELECT shop.shop_id, shop.sort_no AS shop_sort_no, shop.shop_nm,
           bsn_gd.bsn_dt, bsn_gd.bsn_no, bsn_gd.bg_no,
           goods.gd_nm, goods.gd_st,
           bsn_gd.bg_odr_dt, bsn_gd.bg_stt_dt, bsn_gd.bg_qty,
           CASE WHEN goods.gd_st = 'S' THEN bsn_gd.bg_svc_crg_amt ELSE bsn_gd.bg_real_amt END AS bg_amt,
           bsn_mst.b_rcb_amt, bsn_mst.b_cash_amt, bsn_mst.b_crt_amt
    {fw}
     ORDER BY shop.sort_no, shop.shop_id, bsn_gd.bsn_dt, bsn_gd.bsn_no, bsn_gd.bg_no
    """
    cur = conn.cursor()
    cur.execute(sql, [h_id, s_id] + sp + [fm_dt, to_dt])
    return rows_to_dicts(cur)


def fetch_svc_prt_month(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, ssc_mm: str) -> dict:
    """탭2 봉사료 양식 — 직원 월별 '봉사료 지급대장' (PB d_bsn_svc_crg_mm_prt_rtv). 매장 1곳 필수"""
    cur = conn.cursor()
    cur.execute("""
        SELECT shop.shop_nm, shop.shop_onr_nm, shop.shop_biz_no, shop.shop_ads_info
          FROM shop WITH(NOLOCK)
         WHERE shop.h_id = ? AND shop.s_id = ? AND shop.shop_id = ?
    """, h_id, s_id, shop_id)
    head = rows_to_dicts(cur)
    cur.execute("""
        SELECT s.ssc_to_dt, s.ssc_amt,
               (SELECT u.suser_nm FROM suser u WITH(NOLOCK)
                 WHERE u.h_id = s.h_id AND u.s_id = s.s_id AND u.shop_id = s.shop_id AND u.suser_id = s.suser_id) AS suser_nm
          FROM stt_svc_crg s WITH(NOLOCK)
         WHERE s.h_id = ? AND s.s_id = ? AND s.shop_id = ? AND s.ssc_mm = ?
         ORDER BY s.auto_pk
    """, h_id, s_id, shop_id, ssc_mm)
    return {"shop": head[0] if head else None, "rows": rows_to_dicts(cur)}


def fetch_svc_month_total(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, ssc_mm: str) -> float:
    """해당 월 봉사료 합계 (PB ue_svc_amt_rtv: stt_bsn_mst.sb_svc_crg_amt 합)"""
    fm = datetime.strptime(ssc_mm + "-01", "%Y-%m-%d")
    to = (fm.replace(year=fm.year + 1, month=1) if fm.month == 12 else fm.replace(month=fm.month + 1))
    frag, sp = build_shop_seek_filter(conn, h_id, s_id, shop_id, "shop_id")
    s_frag, s_par = ("AND s_id = ?", [s_id]) if s_id else ("", [])
    cur = conn.cursor()
    cur.execute(f"""
        SELECT SUM(ISNULL(sb_svc_crg_amt, 0))
          FROM stt_bsn_mst WITH(NOLOCK)
         WHERE h_id = ? {s_frag} {frag}
           AND bsn_dt >= ? AND bsn_dt < ?
    """, [h_id] + s_par + sp + [fm, to])
    row = cur.fetchone()
    return float((row[0] if row else 0) or 0)


def fetch_svc_pay(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, ssc_mm: str) -> list:
    """탭3 봉사료 지급 등록 목록 (PB d_stt_svc_crg_cret)"""
    frag, sp = build_shop_filter(shop_id, "s.shop_id")
    s_frag, s_par = ("AND s.s_id = ?", [s_id]) if s_id else ("", [])
    cur = conn.cursor()
    cur.execute(f"""
        SELECT s.auto_pk, s.h_id, s.s_id, s.shop_id, s.ssc_mm, s.ssc_fm_dt, s.ssc_to_dt,
               s.suser_id, s.ssc_amt, s.live_yn, s.memo,
               s.cret_usrid, s.cret_dt, s.mod_usrid, s.mod_dt,
               shop.shop_nm, u.suser_nm, u.if_id
          FROM stt_svc_crg s WITH(NOLOCK)
          JOIN shop  WITH(NOLOCK) ON shop.h_id = s.h_id AND shop.s_id = s.s_id AND shop.shop_id = s.shop_id
          JOIN suser u WITH(NOLOCK) ON u.h_id = s.h_id AND u.s_id = s.s_id AND u.shop_id = s.shop_id AND u.suser_id = s.suser_id
         WHERE s.h_id = ? {s_frag} {frag}
           AND s.ssc_mm = ?
         ORDER BY s.auto_pk
    """, [h_id] + s_par + sp + [ssc_mm])
    return rows_to_dicts(cur)


def save_svc_pay(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, ssc_mm: str,
                 rows: list, deleted: list, username: str) -> dict:
    """
    탭3 저장 — PB ue_save / ue_dw_validation 대응
    - 매장 1곳 필수(PB: shop_id='ALL' 이면 401 메시지), 금액 0/빈값 금지
    - 신규: cret_usrid/cret_dt, 수정: mod_usrid/mod_dt (PB ue_dw_validation)
    - 같은 월·직원 중복 등록 방지 (PB 는 화면 안에서만 막음 → 서버에서도 확인)
    """
    if not shop_id or shop_id == "ALL" or "," in shop_id:
        raise ValueError("매장을 하나 선택하세요.")
    now = datetime.now()
    fm = datetime.strptime(ssc_mm + "-01", "%Y-%m-%d")
    nxt = (fm.replace(year=fm.year + 1, month=1) if fm.month == 12 else fm.replace(month=fm.month + 1))
    to = datetime.fromordinal(nxt.toordinal() - 1)

    for i, r in enumerate(rows, 1):
        try:
            amt = float(r.get("ssc_amt") or 0)
        except (TypeError, ValueError):
            amt = 0
        if amt == 0:
            raise ValueError(f"{i}번째 줄({r.get('suser_nm') or r.get('suser_id')})의 금액을 입력하세요.")

    cur = conn.cursor()
    ins = upd = dele = 0
    try:
        for pk in deleted:
            cur.execute("DELETE FROM stt_svc_crg WHERE auto_pk = ? AND h_id = ? AND shop_id = ?", int(pk), h_id, shop_id)
            dele += cur.rowcount
        for r in rows:
            live = "N" if (r.get("live_yn") or "Y") == "N" else "Y"
            if r.get("auto_pk"):
                cur.execute("""
                    UPDATE stt_svc_crg
                       SET ssc_amt = ?, live_yn = ?, memo = ?, mod_usrid = ?, mod_dt = ?
                     WHERE auto_pk = ? AND h_id = ? AND shop_id = ?
                """, r.get("ssc_amt"), live, r.get("memo"), username, now, int(r["auto_pk"]), h_id, shop_id)
                upd += cur.rowcount
            else:
                cur.execute("""
                    SELECT COUNT(*) FROM stt_svc_crg WITH(NOLOCK)
                     WHERE h_id = ? AND s_id = ? AND shop_id = ? AND ssc_mm = ? AND suser_id = ?
                """, h_id, s_id, shop_id, ssc_mm, r.get("suser_id"))
                if cur.fetchone()[0]:
                    raise ValueError(f"{r.get('suser_nm') or r.get('suser_id')} 님은 {ssc_mm}월에 이미 등록된 직원입니다.")
                cur.execute("""
                    INSERT INTO stt_svc_crg
                           (h_id, s_id, shop_id, ssc_mm, ssc_fm_dt, ssc_to_dt, suser_id, ssc_amt, live_yn, memo, cret_usrid, cret_dt)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, h_id, s_id, shop_id, ssc_mm, fm, to, r.get("suser_id"), r.get("ssc_amt"), live, r.get("memo"), username, now)
                ins += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd, "deleted": dele}
