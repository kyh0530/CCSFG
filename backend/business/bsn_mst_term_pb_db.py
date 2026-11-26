"""
bsn_mst_term_pb_db.py  -  기간별 분석 DB 모듈 (PB 양식)  [CCSFG 2026-11-26]

PB 원본: w_bsn_mst_term (ccBussiness.pbl) - 탭 4개 양식에는 조회 조건이 없고, PB 창이 GROUP BY 앞에 WHERE 를 붙여 실행한다(SetSQLSelect).
  주별 매출 d_bsn_mst_term_week · 요일별 매출 d_bsn_mst_term_weekday · 월별 매출 d_bsn_mst_term_month · 분기별 매출 d_bsn_mst_term_quart
  PB 가 붙이는 조건: sbm.h_id · sbm.s_id · (매장 'ALL' 이 아니면) sbm.shop_id · sbm.bsn_dt BETWEEN — 여기서는 같은 조건을 인자로 붙인다.
신화푸드 회신(2026-11-24): 주간매출 및 모든 탭 공통 - 항목순서 틀림, 항목명(포인트·간편결제) 불일치 → PB 양식 그대로(PbGrid).

DB 부하: 매장 'ALL' 이면 PB 는 매장 조건 없이 브랜드 전 매장을 훑는다 → 브랜드 매장 IN 으로 STT_BSN_MST (H,S,SHOP,BSN_DT) 탐색(§22, 결과 동일).
"""

import re

import pyodbc

from common_db import shop_ids_for_seek
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW = {"week": "d_bsn_mst_term_week", "weekday": "d_bsn_mst_term_weekday",
      "month": "d_bsn_mst_term_month", "quart": "d_bsn_mst_term_quart"}
_GROUP_BY = re.compile(r"\bGROUP\s+BY\b", re.I)


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    dw = DW[kind]
    base = load_spec(dw)["retrieve"]
    shops = shop_ids_for_seek(conn, h_id, s_id, shop_id or "ALL")
    args = {"h_id": h_id, "s_id": s_id, "fm_dt": fm_dt, "to_dt": to_dt}
    types = {"h_id": "string", "s_id": "string", "fm_dt": "datetime", "to_dt": "datetime"}
    names = []
    for i, sh in enumerate(shops):
        args[f"sh{i}"] = sh
        types[f"sh{i}"] = "string"
        names.append(f":sh{i}")
    rows = []
    if names:
        where = (" AND sbm.h_id = :h_id AND sbm.s_id = :s_id AND sbm.shop_id IN (" + ", ".join(names) + ")"
                 " AND sbm.bsn_dt BETWEEN :fm_dt AND :to_dt ")
        m = _GROUP_BY.search(base)   # PB: POSA(Upper(sql), 'GROUP BY') 앞에 붙임
        sql = base[:m.start()] + where + base[m.start():] if m else base + where
        rows = pbdw_db.retrieve(conn, dw, args, sql=sql, arg_types=types)
    out_args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id or "ALL", "fm_dt": fm_dt, "to_dt": to_dt}
    return {"dw": dw, "args": out_args, "rows": rows, "nested": {}}
