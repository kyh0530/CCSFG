"""
bsn_ccl_term_pb_db.py  -  취소 분석 DB 모듈 (PB 양식)  [CCSFG 2026-11-26]

PB 원본: w_bsn_ccl_term_analysis (ccBussiness.pbl) - DataWindow SQL 그대로(pbdw)
  취소 분석 d_bsn_ccl_term_analysis (h, s, shop, fm, to) + 줄 고르면 아래 d_bsn_ccl_term_analysis_dtl (h, s, shop, shop_st, bsn_dt, bsn_no)
  상품취소  d_bsn_ccl_term_analysis_goods (h, s, shop, shop_st, fm, to)
  주문취소  d_bsn_ccl_term_analysis_bsn_mst (h, s, shop, fm, to)
    → 위 셋은 매장 1곳(PB f_msg 401)
  취소 양식 매장 1곳: d_bsn_ccl_term_prt_cret (h, s, shop, shop_st = 매장, fm, to) / 매장 전체: d_bsn_ccl_term_prt_all_rtv (h, s, b, shop, shop_st, fm, to)
    PB 는 shop_st 자리에 매장 ID 를 넘긴다(dw_shop.shop_id 두 번) — 그대로.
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


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, b_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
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
        args["shop_st"] = shop_id
    return _rep(dw, args, pbdw_db.retrieve(conn, dw, args))


def fetch_dtl(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, bsn_dt: str, bsn_no: int) -> dict:
    dw = DW["dtl"]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "shop_st": shop_id, "bsn_dt": bsn_dt, "bsn_no": bsn_no}
    return _rep(dw, args, pbdw_db.retrieve(conn, dw, args))
