"""
bm_bg_bc_bd_day_pb_db.py  -  일 매출 통합 현황 DB 모듈 (매출분석 > 일 매출 통합 현황, 메뉴 m_bm_bg_bc_bd_day)  [CCSFG 2026-11-26]

PB 원본: w_bm_bg_bc_bd_day (ccBussiness.pbl) - d_bm_bg_bc_bd_day (h_id, s_id, shop_id, fm_dt, to_dt) 를 그대로 실행(pbdw), 화면 PbGrid.
  매장 전체 가능 · 기간. 슈퍼바이저(ccu_st V)는 담당 매장만(PB open 의 f_supervisor_merge → common_db.supervisor_shop_filter).
  줄 더블클릭 → 주문 상세 정보(상품·결제·할인) — 일 매출 현황과 같은 창·API(/api/bsn-mst-day/detail).
신화푸드 회신(2026-11-24): 팝업 너무 단순·리포트 저장 안 됨·메뉴 위치를 일 매출 상세 현황 아래로.

DB 부하: 'bsn_mst.shop_id = case when :shop_id = 'ALL' …' 는 seek_shops(브랜드 매장 IN)로 (SHOP_ID, BSN_DT) 탐색(§22).
"""

import pyodbc

from common_db import shop_ids_for_seek, supervisor_shop_filter
from pbdw import pbdw_db

DW = "d_bm_bg_bc_bd_day"


def fetch_list(conn: pyodbc.Connection, session: dict, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    shops = supervisor_shop_filter(conn, session, h_id, shop_ids_for_seek(conn, h_id, s_id, shop_id))
    rows = pbdw_db.retrieve(conn, DW, args, seek_shops=shops) if shops else []
    return {"dw": DW, "args": args, "rows": rows, "nested": {}}
