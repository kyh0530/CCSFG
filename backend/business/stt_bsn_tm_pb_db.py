"""
stt_bsn_tm_pb_db.py  -  시간대별 분석 DB 모듈 (PB 양식)  [CCSFG 2026-11-26]

PB 원본: w_stt_bsn_tm (ccBsn_stt.pbl) - 탭 '결제 시간 분석' d_stt_bsn_tm_crg (h_id, s_id, shop_id, sbt_st, fm_dt, to_dt)
  sbt_st: [결제시간](처음) 'STS' / [주문시간] 'STO'. 시간대 분류(오전·오후 등 shop_tm_minor)마다 소계 줄(PB group trailer).
  PB 의 '상품 분류 븐석'·'상품 중분류 분석' 탭은 양식이 비어 있다(PB 에서도 쓰지 않음) → 만들지 않는다.
  매장 조건이 'stt_bsn_tm.shop_id = :shop_id' 라 매장 1곳이어야 자료가 나온다.
신화푸드 회신(2026-11-24): 조회옵션 없음(주문시간·결제시간), 소계 없음(오전·오후) → PB 양식 그대로.

DB 부하: STT_BSN_TM (H,S,SHOP,BSN_DT,…) 키로 바로 찾는다(매장 1곳·기간).
"""

import pyodbc

from pbdw import pbdw_db

DW = "d_stt_bsn_tm_crg"


def fetch(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, sbt_st: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "sbt_st": sbt_st, "fm_dt": fm_dt, "to_dt": to_dt}
    return {"dw": DW, "args": args, "rows": pbdw_db.retrieve(conn, DW, args), "nested": {}}
