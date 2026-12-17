"""
customer_pnt_rtv_db.py  –  고객 포인트 현황 DB 모듈 (고객관리 > 고객 포인트 현황)

PB 원본: w_customer_pnt_rtv (ccCustomer.pbl) — 조회 전용 (ue_save 없음)
  왼쪽 고객 목록(+ 고객ID 검색·전체/가입/탈퇴)·탭2 '구매 상품 합계' → 공통 (business/customer_rtv_common.py, /api/customer-pick)
  탭1 '일자별 포인트 입출 내역' d_customer_1row_pnt_rtv (h, cs_id) 고객 한 줄(포인트 칸 앞쪽)
                               + d_customer_cse_term_list_rtv (h, s, shop, cs_id) 그 고객의 포인트 적립·사용 전체 (기간 없음)
    PB dw_cs rowfocuschanged: dw_1_1.Retrieve(h_id, '', 고객의 가입 매장, cs_id) — 브랜드는 빈값(모든 브랜드), 매장 인자는 SQL 에서 안 씀
  기간은 '구매 상품 합계' 탭에만 (PB tabpage_2 em_fm/em_to)
PB SQL 그대로 실행(pbdw), 화면은 PbGrid (frontend/src/CustomerPickRtv.jsx).
개인정보: 보이는 칸만 + mask_customer_cols (구매 내역 분석과 같음).
DB 부하: CUSTOMER_ENTRY·CUSTOMER Seek (docs/tools/pbdw_check.py).
"""

import pyodbc

from business.customer_rtv_common import customer_shop, fetch_dw

DW_ONE = "d_customer_1row_pnt_rtv"
DW_ENTRY = "d_customer_cse_term_list_rtv"


def fetch_entries(conn: pyodbc.Connection, h_id: str, cs_id: str, unmask: bool) -> dict:
    _s, shop = customer_shop(conn, h_id, cs_id)
    return {"one": fetch_dw(conn, DW_ONE, {"h_id": h_id, "cs_id": cs_id}, unmask),
            "entry": fetch_dw(conn, DW_ENTRY, {"h_id": h_id, "s_id": "", "shop_id": shop, "cs_id": cs_id}, unmask,
                              open_cols=("memo",))}   # [2026-12-17 신화푸드 회신] 포인트 내역의 Memo 는 적립·사용 사유(customer_entry.memo)라 가리지 않음
