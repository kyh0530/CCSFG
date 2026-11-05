"""
shoppt_cret_db.py  –  매장 유형 등록 DB 모듈 (환경관리 > 매장 유형 등록)  [CCSFG 2026-10-29]

PB 원본: w_shoppt_cret (ccshop.pbl) / 메뉴 m_shoppt_cret — 보이는 탭 '매장 유형 등록'(d_shoppt_cret) 하나 (부서·지사 탭은 PB 숨김)
  조회 = 본사(h) 전체, '전체조회'(cbx_live) 를 끄면 사용 중만(PB ue_filter — 화면 거르기라 서버에서 같은 조건으로)
  PB open: 관리자·대리점·본사 계정(ccu_st A·P·H)만 — 아니면 '사용 권한이 없습니다.'
저장 — 공통 절차 master_data/code_cret_common.py (hq_key — SHOP_PATTERN 키가 (H_ID, SHOPPT_ID)):
  - 이름(shoppt_nm) 필수, 새 줄 ID 비면 'P' + 5자리(같은 본사 최대 + 1 — PB SQL), 새 줄 s_id·shop_id 'ALL'(PB)
  - 새 줄 기본값(PB ue_new): 사용·판매·발주 Y + cret, 고친 줄 mod
  - 입력: 명칭·판매·발주·사용·순서·Memo·연동 ID
  - 삭제(PB ue_delete): 확인 후 바로 DELETE — PB 그대로, 그 유형을 쓰는 매장은 건드리지 않음
  - 웹 보강: 칸 한도(sys.columns SHOPPT_ID 10 · SHOPPT_NM 50 · MEMO 200 · IF_ID 20 바이트, SORT_NO smallint), ID 중복 확인
"""

import pyodbc

from master_data.code_cret_common import delete_code_row, save_code_rows
from pbdw import pbdw_db

DW = "d_shoppt_cret"
CFG = {
    "table": "shop_pattern", "id_col": "shoppt_id", "id_bytes": 10, "prefix": "P", "seq_from": 2, "name_col": "shoppt_nm", "hq_key": True,
    "cols": {"shoppt_nm": ("명칭", ("txt", 50)), "shoppt_bsn_yn": ("판매", "yn"), "shoppt_so_yn": ("발주", "yn"), "live_yn": ("사용", "yn"),
             "sort_no": ("순서", ("int", 32767)), "memo": ("메모", ("txt", 200)), "if_id": ("연동 ID", ("txt", 20))},
    "defaults": {"live_yn": "Y", "shoppt_bsn_yn": "Y", "shoppt_so_yn": "Y"},
}


def fetch(conn: pyodbc.Connection, h_id: str, live_all: bool) -> dict:
    args = {"h_id": h_id}
    rows = [dict(r) for r in pbdw_db.retrieve(conn, DW, args)]
    if not live_all:   # PB dw_1.ue_filter — '전체조회' 끄면 사용 중만
        rows = [r for r in rows if str(r.get("live_yn") or "").strip() == "Y"]
    return {"dw": DW, "args": {**args, "s_id": "ALL", "shop_id": "ALL"}, "rows": rows, "nested": {}}


def save(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list) -> dict:
    return save_code_rows(conn, CFG, h_id, "ALL", "ALL", user_id, rows)


def delete(conn: pyodbc.Connection, h_id: str, shoppt_id: str) -> int:
    return delete_code_row(conn, CFG, h_id, "ALL", "ALL", shoppt_id)
