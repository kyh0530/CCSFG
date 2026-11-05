"""
customer_use_style_rtv_db.py  –  고객 이벤트 내역 DB 모듈 (고객관리 > 고객 이벤트 내역)

PB 원본: w_customer_use_style_rtv (ccCustomer.pbl) — 보이는 탭 '이벤트 적립 내역' 1개 (탭2 방문 세부 내역·탭3 매장별 방문 내역은 PB 에서 숨김)
DataWindow: d_customer_use_style_rtv (h_id, s_id, shop_id, fm_dt, to_dt) — PB SQL 그대로 실행(pbdw), 화면은 PbGrid
  기간 동안 고객 적립 내역(customer_entry, 사용 유형 customer_use_style 의 이름)과 매장·고객·전화·적립·사용

개인정보 (가입 고객 분석·구매 내역 분석과 같은 규칙)
  - 화면에 보이는 칸만 응답 (PB SQL 이 읽는 카드번호·결제 금액 등 숨은 칸 제외)
  - 고객명·전화번호는 기본으로 가림 — 칸 이름이 customer_cs_nm 처럼 앞에 테이블 이름이 붙어 mask_utils.mask_customer_cols 를 쓴다
  - 원본은 권한자 요청 때만 (라우터)
DB 부하: SQL 의 매장 조건이 'ELSE isnull(:shop_id, …)' 형태라 매장 목록 IN 으로 바꾸지 않음 — SHOWPLAN 으로 CUSTOMER·CUSTOMER_ENTRY Seek 확인
"""

import pyodbc

from mask_utils import mask_customer_cols
from pbdw import pbdw_db

DW = "d_customer_use_style_rtv"


def fetch_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str, unmask: bool) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    keep = pbdw_db.visible_columns(DW)
    rows = []
    for r in pbdw_db.retrieve(conn, DW, args, seek_shops=pbdw_db.seek_shops_for(conn, DW, h_id, s_id, shop_id)):   # [2026-10-21] 고객 원장 매장 목록 IN
        rows.append(mask_customer_cols({k: v for k, v in r.items() if k in keep}, unmask=unmask))
    return {"dw": DW, "args": args, "rows": rows, "nested": {}}
