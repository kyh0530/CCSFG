"""
bsn_mst_stbmr_pb_db.py  -  테이블 매출분석 DB 모듈 (PB 양식)  [CCSFG 2026-11-26]

PB 원본: w_bsn_mst_stbmr (ccBussiness.pbl) - PB DataWindow SQL 그대로(pbdw), 화면 PbGrid. 탭4 '분기별 매출'은 PB 에서 숨김.
  테이블 분류      d_bsn_mst_stbmr_rpt     (h, s, shop, fm, to) - 매장 전체 가능, 테이블 분류 사용 매장(shop_stbmr_st Y)
  테이블           d_bsn_mst_stb_rpt       - 매장 1곳(bm.shop_id = :shop_id), 결제 완료 건
  일자별 분류 합계 d_bsn_mst_stbmr_rpt_day
신화푸드 회신(2026-11-24): 테이블 탭 객수 합 누락 → PB 양식 합계 그대로(객수 포함).
예전 webCC SQL 모듈(bsn_mst_stbmr_db.py, /api/bsn-mst-stbmr)은 남겨 둔다(다른 화면이 쓰지 않으면 정리 대상).

DB 부하: 매장 CASE 는 seek_shops(브랜드 매장 IN)로 BSN_MST (H,S,SHOP,BSN_DT) 탐색(§22). 테이블 탭은 매장 1곳이라 키로 바로.
"""

import pyodbc

from pbdw import pbdw_db

DW = {"minor": "d_bsn_mst_stbmr_rpt", "table": "d_bsn_mst_stb_rpt", "day": "d_bsn_mst_stbmr_rpt_day"}


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    dw = DW[kind]
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    seek = pbdw_db.seek_shops_for(conn, dw, h_id, s_id, shop_id) if kind != "table" else None
    rows = pbdw_db.retrieve(conn, dw, args, seek_shops=seek)
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}
