"""
bsn_mst_custom_bill_rtv_db.py  –  육류빌/식사빌 현황 DB 모듈 (영업분석 > 육류빌/식사빌 현황)

PB 원본: w_bsn_mst_custom_bill_rtv (ccBussiness_Etc.pbl)
DataWindow: d_bsn_mst_custom_bill_rtv (h_id, s_id, shop_id, fm_dt, to_dt) — PB SQL 그대로 실행(pbdw), 화면은 PbGrid
  매장·판매일자별 전체빌·전체매출금액(BSN_MST: 결제 완료 b_crg_st='Y', b_st<>'P', 취소·결제변경 제외 매출 = 실매출-할인-거래처)
  육류빌수·육류매출금액(BSN_GD: 상품 분류 연동 ID(goods_minor.if_id) 가 'MAIN' 인 상품이 든 영수증), 식사 = 전체 - 육류
  → 신화 전용 화면: 분류 연동 ID 'MAIN' 으로 육류 분류를 표시해 둔 것을 기준으로 한다.
PB 창 동작
  - 슈퍼바이저 계정(ccu_st 'V')은 담당 매장만 (f_supervisor_merge) → common_db.supervisor_shop_filter
  - 유통(sct_rtv_st 'R')이면 일부 칸 숨김 — 신화 계정은 모두 'F'(2026-10-13 확인)라 해당 없음
  - 두 번 클릭 → 영수증 상세(w_bsn_dtl_bsn_mst): 이 DataWindow 에 영수증 번호(bsn_no) 칸이 없어 PB 에서도 빈 번호로 열림 → 옮기지 않음
DB 부하: PB 매장 CASE 조건 2곳을 매장 목록 IN 으로 바꿔 실행(pbdw seek_shops) — BSN_MST·BSN_GD (SHOP_ID, BSN_DT) Seek
"""

import pyodbc

from common_db import shop_ids_for_seek, supervisor_shop_filter
from pbdw import pbdw_db

DW = "d_bsn_mst_custom_bill_rtv"


def fetch_list(conn: pyodbc.Connection, session: dict, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    ids = supervisor_shop_filter(conn, session, h_id, shop_ids_for_seek(conn, h_id, s_id, shop_id))
    rows = pbdw_db.retrieve(conn, DW, args, seek_shops=ids) if ids else []
    return {"dw": DW, "args": args, "rows": rows, "nested": {}}
