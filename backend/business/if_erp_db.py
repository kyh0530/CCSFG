"""
if_erp_db.py  –  ERP 연동 자료 조회 (UNIERP I/F · DUZON I/F)  [CCSFG 2026-11-16]
화면: frontend/src/IfErpRtv.jsx (메뉴 둘이 같은 화면, sys 값으로 구분) · 라우터: if_erp_router.py

PB 원본 (ccBussiness_Etc.pbl) — 두 창 모두 조회 전용, 인자 (h, s, shop, fm_dt, to_dt), 본사만 필수(브랜드 검사는 주석)
  w_if_unierp  탭1 '매출현황(결제)' d_unierp_if_no1 · 탭2 '근태관리' d_unierp_if_no2 · 탭3 '영업일보' d_unierp_if_no3
               (PB ue_retrieve 의 case 3 은 dw_1 을 다시 조회하는 오타 — 탭3 표 d_unierp_if_no3 가 비어 있게 됨 → 웹은 탭3 표를 조회)
  w_if_duzon   탭1 '출고현황(헤더)' d_duzon_if_no1 · 탭2 '출고현황(디테일)' d_duzon_if_no2_j153  (탭3 은 PB 에서 주석 처리)
  기간: 처음 7일 전 ~ 오늘 (PB em_fm·em_to constructor)
DB 부하 (CLAUDE.md §22): 브랜드가 비면 브랜드별로 나눠 조회(brand_ids_for_seek → simplify_case 로 브랜드 같음 조건).
  PB 매장 CASE 가 공용 모양(pbdw_db._SHOP_CASE)인 양식은 매장 목록 IN 으로(seek_shops).
"""
import pyodbc

from common_db import brand_ids_for_seek, shop_ids_for_seek
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW = {
    "unierp1": "d_unierp_if_no1", "unierp2": "d_unierp_if_no2", "unierp3": "d_unierp_if_no3",
    "duzon1": "d_duzon_if_no1", "duzon2": "d_duzon_if_no2_j153",
}
_SEEKABLE = {k: bool(pbdw_db._SHOP_CASE.search(load_spec(dw)["retrieve"] or "")) for k, dw in DW.items()}


def fetch(conn: pyodbc.Connection, kind: str, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    dw = DW[kind]
    rows = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):
        args = {"h_id": h_id, "s_id": sid, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
        if _SEEKABLE[kind]:
            ids = shop_ids_for_seek(conn, h_id, sid, shop_id)
            if not ids:
                continue
            rows += pbdw_db.retrieve(conn, dw, args, seek_shops=ids)
        else:
            rows += pbdw_db.retrieve(conn, dw, args)
    return {"dw": dw, "args": {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}, "rows": rows, "nested": {}}
