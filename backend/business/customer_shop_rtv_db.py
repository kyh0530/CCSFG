"""
customer_shop_rtv_db.py  –  고객 방문 분석 DB 모듈 (고객관리 > 고객 방문 분석)

PB 원본: w_customer_shop_rtv (ccCustomer.pbl) — 조회 전용 4탭 (2026-10-20 사용자 결정: webCC CustomerVisit 대신 PB 그대로, docs/ccsfg-compare-customer.md)
  탭1 '고객별 방문 내역' d_customer_shop_cs_rtv   — 고객별 방문 기록 수·구매·적립·사용 (+ 카드 번호)
  탭2 '방문 세부 내역'   d_customer_shop_list_rtv — 방문 기록 한 줄씩
  탭3 '매장별 방문 내역' d_customer_shop_shop_rtv — 매장별 고객수(기록 수)·구매와 %
  탭4 '일자별 합산 내역' d_customer_shop_day_rtv  — 일자 × 매장 합계
  인자 (h_id, s_id, shop_id, fm_dt, to_dt) — PB SQL 그대로(pbdw), 화면은 PbGrid
  ※ PB '방문일수'·'고객수' 는 방문 기록 줄 수(count) — PB 그대로 (webCC CustomerVisit 은 중복 뺀 수라 숫자가 다름)

개인정보 (가입 고객 분석과 같은 규칙): 보이는 칸만 응답, 이름·전화 가림(mask_utils.mask_customer_cols), 원본은 권한자 요청 때만(라우터).
  카드 번호는 mask_utils 규칙상 노출 대상(멤버십 카드번호)이라 그대로.
"""

import pyodbc

from mask_utils import mask_customer_cols
from pbdw import pbdw_db

DW = {1: "d_customer_shop_cs_rtv", 2: "d_customer_shop_list_rtv", 3: "d_customer_shop_shop_rtv", 4: "d_customer_shop_day_rtv"}


def fetch_tab(conn: pyodbc.Connection, tab: int, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str, unmask: bool) -> dict:
    dw = DW[tab]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    keep = pbdw_db.visible_columns(dw)
    rows = [mask_customer_cols({k: v for k, v in r.items() if k in keep}, unmask=unmask)
            for r in pbdw_db.retrieve(conn, dw, args, seek_shops=pbdw_db.seek_shops_for(conn, dw, h_id, s_id, shop_id))]   # [2026-10-21] 고객 원장 매장 목록 IN
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}
