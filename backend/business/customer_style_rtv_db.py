"""
customer_style_rtv_db.py  –  방문객 유형 분석 DB 모듈 (영업분석 > 방문객 유형 분석)

PB 원본: w_customer_style_rtv (ccBussiness_Etc.pbl)
  탭1 '방문 유형 분석' : d_customer_style_rtv (h_id, s_id, shop_id, fm_dt, to_dt) — 매장 전체 가능
  탭2 '구매 상품 분석' : d_customer_style_goods_rtv (…, css_id) — 매장 1곳 필수(PB f_msg 401), 방문 유형 선택
       유형 목록: d_customer_style_dddw_list (h_id, s_id, shop_id) — 첫 줄 '!방문 유형 선택!'(값 '')
PB DataWindow SQL 을 그대로 실행한다(pbdw 엔진). 화면은 PbGrid 로 PB 그리드 칸·합계 그대로.

DB 부하
- PB SQL 의 'shop_id = CASE ISNULL(:shop_id,'ALL') …' 는 매장 전체면 원장(BSN_MST·BSN_GD)을 날짜로 바로 못 찾는다
  → pbdw_db.retrieve(seek_shops=매장 목록) 로 IN 목록으로 바꿔 (SHOP_ID, BSN_DT) 탐색 (CLAUDE.md §22, 결과 동일)
"""

import pyodbc

from common_db import shop_ids_for_seek
from pbdw import pbdw_db

DW_STYLE = "d_customer_style_rtv"
DW_GOODS = "d_customer_style_goods_rtv"
DW_LIST = "d_customer_style_dddw_list"


def _report(dw: str, args: dict, rows: list) -> dict:
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}


def fetch_style(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = pbdw_db.retrieve(conn, DW_STYLE, args, seek_shops=shop_ids_for_seek(conn, h_id, s_id, shop_id))
    return _report(DW_STYLE, args, rows)


def fetch_goods(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str, css_id: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt, "css_id": css_id or ""}
    rows = pbdw_db.retrieve(conn, DW_GOODS, args, seek_shops=[shop_id])
    return _report(DW_GOODS, args, rows)


def fetch_style_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> list:
    """방문 유형 목록 (첫 줄 '!방문 유형 선택!' 값 '' — PB 그대로)"""
    return pbdw_db.retrieve(conn, DW_LIST, {"h_id": h_id, "s_id": s_id, "shop_id": shop_id})
