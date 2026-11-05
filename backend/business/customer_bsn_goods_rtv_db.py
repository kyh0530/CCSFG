"""
customer_bsn_goods_rtv_db.py  –  구매 내역 분석 DB 모듈 (고객관리 > 구매 내역 분석)

PB 원본: w_customer_bsn_goods_rtv (ccCustomer.pbl) — 조회 전용
  왼쪽 고객 목록·탭2 '구매 상품 합계' → 공통 (business/customer_rtv_common.py, /api/customer-pick)
  탭1 '일자별 구매 내역' d_customer_1row_rtv (h, cs_id) 고객 한 줄 + d_customer_entry_rtv (h, s, shop, cs_id) 방문·적립·사용 내역
PB SQL 그대로 실행(pbdw), 화면은 PbGrid (frontend/src/CustomerPickRtv.jsx).

개인정보: 화면에 보이는 칸만 응답(주민·계좌·주소 등 제외) + mask_customer_cols(권한자 원본 요청 시만 원본) — 가입 고객 분석과 같음.
"""

import pyodbc

from business.customer_rtv_common import fetch_dw

DW_ONE = "d_customer_1row_rtv"
DW_ENTRY = "d_customer_entry_rtv"


def fetch_entries(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, cs_id: str, unmask: bool) -> dict:
    return {"one": fetch_dw(conn, DW_ONE, {"h_id": h_id, "cs_id": cs_id}, unmask),
            "entry": fetch_dw(conn, DW_ENTRY, {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "cs_id": cs_id}, unmask)}
