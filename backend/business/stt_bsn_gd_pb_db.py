"""
stt_bsn_gd_pb_db.py  -  상품 분석 PB 양식 탭 DB 모듈 (매출분석 > 상품 분석, 메뉴 m_stt_bsn_gd)  [CCSFG 2026-11-26]

PB 원본: w_stt_bsn_gd (ccBsn_stt.pbl) - DataWindow SQL 을 그대로 실행(pbdw), 화면 PbGrid.
  상품 분석       d_stt_bsn_gd                (h, s, shop, fm, to, gdh, gdmj, gdmr) + PB ue_filter(분류·0원 상품 제외)는 화면에서
  상품 분류 분석  d_stt_bsn_gdh / gdmj / gdmr  (대·중·소분류 단추로 양식을 바꿈)
  상품 시간대 분석 d_stt_bsn_gd_tm            (h, s, shop, shop_st, fm, to) - 매장 1곳(PB f_msg 401).
                   shop_st = 조회 기준상품(매장 등록 상품 → 매장 ID, 본사 등록 상품 → 'ALL') — PB 와 같이 넘기기만 함(PB SQL 이 쓰지 않음)
  매장별 전체 상품 d_stt_bsn_gd_shop / _shop_day (상품별·일자별 단추)
  ABC·일자별 분류 분석·세트상품 분석은 stt_bsn_gd_db.py(/api/stt_bsn_gd) 그대로.
신화푸드 회신(2026-11-24): 상품원단가·주문할인 없음, 분류 분석 할인금액·단품할인·주문할인 없음, CC 기준 정렬, 조회기준상품 없음 → PB 양식 그대로.

DB 부하: 매장 CASE 조건은 pbdw_db.seek_shops_for 로 매장 IN(§22). 시간대 분석은 매장 1곳이라 키로 바로 찾음.
"""

import pyodbc

from pbdw import pbdw_db

DW = {
    "gd": "d_stt_bsn_gd",
    "gdh": "d_stt_bsn_gdh", "gdmj": "d_stt_bsn_gdmj", "gdmr": "d_stt_bsn_gdmr",
    "tm": "d_stt_bsn_gd_tm",
    "shop": "d_stt_bsn_gd_shop", "shop_day": "d_stt_bsn_gd_shop_day",
}


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str,
          gdh_id: str = "", gdmj_id: str = "", gdmr_id: str = "", goods_shop: str = "") -> dict:
    dw = DW[kind]
    if kind == "tm":
        args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "shop_st": goods_shop or shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
        rows = pbdw_db.retrieve(conn, dw, args)
    else:
        args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt,
                "gdh_id": gdh_id or "", "gdmj_id": gdmj_id or "", "gdmr_id": gdmr_id or ""}
        rows = pbdw_db.retrieve(conn, dw, args, seek_shops=pbdw_db.seek_shops_for(conn, dw, h_id, s_id, shop_id))
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}
