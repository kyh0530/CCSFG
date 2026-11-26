"""
bsn_dst_term_pb_db.py  -  할인 분석 DB 모듈 (PB 양식)  [CCSFG 2026-11-26]

PB 원본: w_bsn_dst_term (ccBussiness.pbl) - 위쪽 [전체 조회](처음)/[서비스만 조회] → sbd_st 'A'/'S', 기간 처음 7일 전 ~ 오늘
  할인 분석       d_bsn_dst_term (h, s, shop, sbd_st, fm, to)
  일간 할인 분석  d_bsn_dst_term_day    ┐ 양식에 조건이 없고 PB 창이 GROUP BY 앞에 WHERE 를 붙인다
  분류별 할인 분석 d_bsn_dst_term_dstmr ┘ (SDD.h_id·s_id·(매장 ALL 아니면) shop_id·bsn_dt BETWEEN·sbd_st) — 같은 조건을 인자로
  직원할인        d_bsn_dst_term_day_emp (h, s, shop, fm, to) + 직원명 검색(화면)
  할인 상품 분석  d_bsn_dst_goods_term (h, s, shop, fm, to)
  할인 주문 분석  d_dst_bm_rtv (h, s, shop, fm, to) + 직원명·고객명·고객ID 검색(화면)
신화푸드 회신(2026-11-24): 직원할인 항목명·순서 → PB 양식 그대로(모든 탭).

DB 부하: 매장 CASE 는 seek_shops(브랜드 매장 IN), 일간·분류별은 PB 가 매장 조건 없이 훑던 것을 브랜드 매장 IN 으로(§22, 결과 동일).
"""

import re

import pyodbc

from common_db import shop_ids_for_seek
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW = {"dst": "d_bsn_dst_term", "day": "d_bsn_dst_term_day", "dstmr": "d_bsn_dst_term_dstmr",
      "emp": "d_bsn_dst_term_day_emp", "goods": "d_bsn_dst_goods_term", "bm": "d_dst_bm_rtv"}
_GROUP_BY = re.compile(r"\bGROUP\s+BY\b", re.I)


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, sbd_st: str, fm_dt: str, to_dt: str) -> dict:
    dw = DW[kind]
    out = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "sbd_st": sbd_st, "fm_dt": fm_dt, "to_dt": to_dt}
    if kind in ("day", "dstmr"):
        shops = shop_ids_for_seek(conn, h_id, s_id, shop_id)
        if not shops:
            return {"dw": dw, "args": out, "rows": [], "nested": {}}
        args = {"h_id": h_id, "s_id": s_id, "sbd_st": sbd_st, "fm_dt": fm_dt, "to_dt": to_dt}
        types = {"h_id": "string", "s_id": "string", "sbd_st": "string", "fm_dt": "datetime", "to_dt": "datetime"}
        names = []
        for i, sh in enumerate(shops):
            args[f"sh{i}"] = sh
            types[f"sh{i}"] = "string"
            names.append(f":sh{i}")
        where = (" AND SDD.h_id = :h_id AND SDD.s_id = :s_id AND SDD.shop_id IN (" + ", ".join(names) + ")"
                 " AND SDD.bsn_dt BETWEEN :fm_dt AND :to_dt AND SDD.sbd_st = :sbd_st ")
        base = load_spec(dw)["retrieve"]
        m = _GROUP_BY.search(base)
        sql = base[:m.start()] + where + base[m.start():] if m else base + where
        rows = pbdw_db.retrieve(conn, dw, args, sql=sql, arg_types=types)
    else:
        args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
        if kind == "dst":
            args["sbd_st"] = sbd_st
        rows = pbdw_db.retrieve(conn, dw, args, seek_shops=pbdw_db.seek_shops_for(conn, dw, h_id, s_id, shop_id))
    return {"dw": dw, "args": out, "rows": rows, "nested": {}}
