"""
bsn_ccl_term_pb_db.py  -  취소 분석 DB 모듈 (PB 양식)  [CCSFG 2026-11-26]

PB 원본: w_bsn_ccl_term_analysis (ccBussiness.pbl) - DataWindow SQL 그대로(pbdw)
  취소 분석 d_bsn_ccl_term_analysis (h, s, shop, fm, to) + 줄 고르면 아래 d_bsn_ccl_term_analysis_dtl (h, s, shop, shop_st, bsn_dt, bsn_no)
  상품취소  d_bsn_ccl_term_analysis_goods (h, s, shop, shop_st, fm, to)
  주문취소  d_bsn_ccl_term_analysis_bsn_mst (h, s, shop, fm, to)
    → 위 셋은 매장 1곳(PB f_msg 401)
  취소 양식 매장 1곳: d_bsn_ccl_term_prt_cret (h, s, shop, shop_st = 매장, fm, to) / 매장 전체: d_bsn_ccl_term_prt_all_rtv (h, s, b, shop, shop_st, fm, to)
    PB 는 취소 양식만 shop_st 자리에 매장 ID 를 넘긴다(dw_shop.shop_id 두 번) — 그대로.
  상품취소·상세는 PB 가 dw_shop.shop_st(= 상품을 찾을 매장, 본사 계정은 'ALL') 를 넘긴다 → common_db.pb_shop_st (2026-11-27,
    전에는 매장 ID 를 넘겨 본사 공통 상품만 있는 매장에서 상품 정보가 빠질 수 있었다).
신화푸드 회신(2026-11-24): 취소 분석·상품취소·주문취소 항목 순서·명칭, 취소 양식 항목·데이터 전체적으로 틀림 → PB 양식 그대로.
  예전 webCC SQL(bsn_ccl_term_analysis_db.py)은 webCC 추가 탭 '일별 반품 내역'·'상품별 반품 내역'이 계속 쓴다.

DB 부하: 매장 1곳 탭은 BSN_MST·BSN_GD 키(H,S,SHOP,BSN_DT)로 바로. 취소 양식 매장 전체는 매장 CASE → seek_shops(§22).
"""

import pyodbc

from pbdw import pbdw_db

DW = {
    "analysis": "d_bsn_ccl_term_analysis", "dtl": "d_bsn_ccl_term_analysis_dtl",
    "goods": "d_bsn_ccl_term_analysis_goods", "bsn_mst": "d_bsn_ccl_term_analysis_bsn_mst",
    "prt": "d_bsn_ccl_term_prt_cret", "prt_all": "d_bsn_ccl_term_prt_all_rtv",
}


def _rep(dw, args, rows):
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, b_id: str, shop_id: str, fm_dt: str, to_dt: str,
          shop_st: str = "ALL") -> dict:
    if kind == "prt":   # 취소 양식 — 매장 전체면 _all_rtv
        if shop_id == "ALL":
            dw = DW["prt_all"]
            args = {"h_id": h_id, "s_id": s_id, "b_id": b_id or "", "shop_id": "ALL", "shop_st": "ALL", "fm_dt": fm_dt, "to_dt": to_dt}
            return _rep(dw, args, pbdw_db.retrieve(conn, dw, args, seek_shops=pbdw_db.seek_shops_for(conn, dw, h_id, s_id, "ALL")))
        dw = DW["prt"]
        args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "shop_st": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
        return _rep(dw, args, pbdw_db.retrieve(conn, dw, args))
    dw = DW[kind]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    if kind == "goods":
        args["shop_st"] = shop_st   # PB dw_shop.shop_st
    return _rep(dw, args, pbdw_db.retrieve(conn, dw, args))


def fetch_dtl(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, bsn_dt: str, bsn_no: int, shop_st: str = "ALL") -> dict:
    dw = DW["dtl"]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "shop_st": shop_st, "bsn_dt": bsn_dt, "bsn_no": bsn_no}   # PB dw_shop.shop_st
    return _rep(dw, args, pbdw_db.retrieve(conn, dw, args))


# ── 취소 양식 '취소 상세사유' 저장 (PB w_bsn_ccl_term_analysis dw_4 clicked → w_memo_cret → dw_4_memo d_bsn_gd_cook_cret.Update) ──
# BSN_GD_COOK PK (H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO, BG_NO, GDKMJ_ID, GDKMR_ID). PB: (…, BG_NO) 로 찾아 있으면 그 줄 MEMO·MOD 고침,
# 없으면 GDKMJ_ID = 상품 ID, GDKMR_ID = '', LIVE_YN 'Y', CRET 로 새 줄. 빈 사유는 저장하지 않음(PB: ls_memo_title <> '').
# MEMO varchar(200) — sys.columns 확인(2026-11-26). B_ID 는 PB 도 넣지 않음(NULL).
MEMO_BYTES = 200


def save_cook_memo(conn: pyodbc.Connection, user_id: str, h_id: str, s_id: str, shop_id: str, bsn_dt: str,
                   bsn_no: int, bg_no: int, gd_id: str, memo: str) -> dict:
    from common_db import check_varchar_bytes
    memo = (memo or "").strip()
    if not memo:
        raise ValueError("취소 상세사유를 입력하세요.")
    check_varchar_bytes([("취소 상세사유", memo, MEMO_BYTES)])
    cur = conn.cursor()
    try:
        cur.execute("SELECT TOP 1 gdkmj_id, gdkmr_id FROM bsn_gd_cook WITH(NOLOCK)"
                    " WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND bsn_no = ? AND bg_no = ?",
                    h_id, s_id, shop_id, bsn_dt, bsn_no, bg_no)
        r = cur.fetchone()
        if r and len(r) >= 2:
            cur.execute("UPDATE bsn_gd_cook SET memo = ?, mod_usrid = ?, mod_dt = GETDATE()"
                        " WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ? AND bsn_no = ? AND bg_no = ?"
                        " AND gdkmj_id = ? AND gdkmr_id = ?",
                        memo, user_id, h_id, s_id, shop_id, bsn_dt, bsn_no, bg_no, r[0], r[1])
            mode = "updated"
        else:
            gd = (gd_id or "").strip()
            if not gd:
                raise ValueError("상품 ID 가 없어 저장할 수 없습니다.")
            cur.execute("INSERT INTO bsn_gd_cook (h_id, s_id, shop_id, bsn_dt, bsn_no, bg_no, gdkmj_id, gdkmr_id, memo, live_yn, cret_usrid, cret_dt)"
                        " VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, 'Y', ?, GETDATE())",
                        h_id, s_id, shop_id, bsn_dt, bsn_no, bg_no, gd, memo, user_id)
            mode = "inserted"
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"result": mode}
