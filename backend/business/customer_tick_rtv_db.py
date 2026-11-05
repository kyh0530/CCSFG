"""
customer_tick_rtv_db.py  –  고객 선/미수 현황 DB 모듈 (고객관리 > 고객 선/미수 현황)

PB 원본: w_customer_tick_rtv (ccCustomer.pbl) — 조회 전용 (ue_save 없음)
  왼쪽 고객 목록·탭2 '구매 상품 합계' → 공통 (business/customer_rtv_common.py, /api/customer-pick)
  탭1 '일자별 미수/선수 내역' d_customer_1row_rtv (h, cs_id) 고객 한 줄
                             + d_customer_bct_term_list_rtv (h, s, shop, cs_id, fm, to) 기간 동안 미수·선수 입출 (BSN_CS_TICK)
    PB dw_cs rowfocuschanged: dw_1_1.Retrieve(h_id, '', dw_shop.shop_id, cs_id, fm, to) — 브랜드는 빈값(모든 브랜드), 매장 인자는 SQL 에서 안 씀
  기간은 화면 위쪽(두 탭 공통) — PB em_fm/em_to
PB SQL 그대로 실행(pbdw), 화면은 PbGrid (frontend/src/CustomerPickRtv.jsx).
개인정보: 보이는 칸만 + mask_customer_cols (구매 내역 분석과 같음).
DB 부하: BSN_CS_TICK·CUSTOMER Seek (docs/tools/pbdw_check.py).
"""

import pyodbc

from business.customer_rtv_common import fetch_dw

DW_ONE = "d_customer_1row_rtv"
DW_TICK = "d_customer_bct_term_list_rtv"


def fetch_entries(conn: pyodbc.Connection, h_id: str, shop_id: str, cs_id: str, fm_dt: str, to_dt: str, unmask: bool) -> dict:
    return {"one": fetch_dw(conn, DW_ONE, {"h_id": h_id, "cs_id": cs_id}, unmask),
            "entry": fetch_dw(conn, DW_TICK, {"h_id": h_id, "s_id": "", "shop_id": shop_id, "cs_id": cs_id,
                                              "fm_dt": fm_dt, "to_dt": to_dt}, unmask)}
