"""
bsn_dtl_day_pb_db.py  -  일 매출 상세 현황 DB 모듈 (매출분석 > 일 매출 상세 현황, 메뉴 m_bsn_dtl_day)  [CCSFG 2026-11-26]

PB 원본: w_bsn_dtl_day (ccBussiness.pbl) - PB DataWindow SQL 을 그대로 실행한다(pbdw 엔진), 화면은 PbGrid.
  탭1 상품 d_bg_day (h_id, s_id, shop_id, shop_st, fm_dt, to_dt) - 매장 전체 가능, 기간
  탭2 결제 d_bc_day (h_id, s_id, shop_id, bsn_dt) - 매장 1곳 필수(PB f_msg 401), 시작일 하루
  탭3 할인 d_bd_day (h_id, s_id, shop_id, bsn_dt) - 매장 1곳 필수, 시작일 하루
신화푸드 회신(2026-11-24): 상품 탭 서현궁 기준 조회값 불일치 → 전에는 webCC 쪽 SQL(bsn_day_db)이었다. 이제 PB SQL 그대로
  (상품명은 매장 goods_report_st 가 'S' 면 그 매장 상품, 아니면 본사(ALL) 상품 — PB 조인 그대로).
  shop_st 인자는 PB SQL 에서 쓰지 않는다(PB 도 dw_shop.shop_st 를 넘기기만 함).

DB 부하: 상품 탭의 'bsn_gd.shop_id = CASE WHEN :shop_id = 'ALL' …' 은 seek_shops(브랜드 매장 IN)로 바꿔 (SHOP_ID, BSN_DT) 탐색(§22).
"""

import pyodbc

from common_db import shop_ids_for_seek
from pbdw import pbdw_db

DW = {"goods": "d_bg_day", "charge": "d_bc_day", "dst": "d_bd_day"}


def _report(dw: str, args: dict, rows: list) -> dict:
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}


def fetch_goods(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "shop_st": "", "fm_dt": fm_dt, "to_dt": to_dt}
    rows = pbdw_db.retrieve(conn, DW["goods"], args, seek_shops=shop_ids_for_seek(conn, h_id, s_id, shop_id))
    return _report(DW["goods"], args, rows)


def fetch_day(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, bsn_dt: str) -> dict:
    dw = DW[kind]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "bsn_dt": bsn_dt}
    return _report(dw, args, pbdw_db.retrieve(conn, dw, args))
