"""
bsn_svc_crg_pb_db.py  -  봉사료 분석 PB 양식 DB 모듈  [CCSFG 2026-11-26]

PB 원본: w_bsn_svc_crg_term_rtv (ccBussiness.pbl) - DataWindow SQL 그대로(pbdw)
  봉사료 분석               d_bsn_svc_crg_term_rtv     (h, s, shop, fm, to) — 화면 PbGrid
  봉사료 양식 [매장별]      d_bsn_svc_crg_term_prt_rtv (h, s, shop, fm, to) — PB 인쇄 양식(PbReport)
  봉사료 양식 [직원 월별]   d_bsn_svc_crg_mm_prt_rtv   (h, s, shop, fm_mm 'YYYY-MM') — '봉사료 지급대장', 매장 1곳
  [직원](친필서명 확인서)·봉사료 지급 등록은 예전 그대로(bsn_svc_crg_term_rtv_db.py, /api/bsn-svc-crg).
신화푸드 회신(2026-11-24): 봉사료 양식 직원 월별 봉사료 지급대장 없음 → PB 양식 그대로.

DB 부하: 매장 CASE 는 seek_shops(브랜드 매장 IN, §22). STT_SVC_CRG 는 인덱스가 없어 매장·월 조건이어도 전체를 훑는다
  → db_scripts/ccsfg_perf_index.sql 의 IX_STT_SVC_CRG_SHOP_MM (12월 신규 서버에서 실행).
"""

import pyodbc

from pbdw import pbdw_db

DW = {"list": "d_bsn_svc_crg_term_rtv", "term": "d_bsn_svc_crg_term_prt_rtv", "month": "d_bsn_svc_crg_mm_prt_rtv"}


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, fm_dt: str = "", to_dt: str = "", fm_mm: str = "") -> dict:
    dw = DW[kind]
    if kind == "month":
        args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_mm": fm_mm}
        rows = pbdw_db.retrieve(conn, dw, args)
    else:
        args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
        rows = pbdw_db.retrieve(conn, dw, args, seek_shops=pbdw_db.seek_shops_for(conn, dw, h_id, s_id, shop_id))
    return {"dw": dw, "args": args, "rows": rows, "nested": {}}
