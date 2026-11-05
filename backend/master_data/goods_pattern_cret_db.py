"""
goods_pattern_cret_db.py  –  상품 유형 등록 DB 모듈 (상품관리 > 상품 유형 등록)  [CCSFG 2026-10-28]

PB 원본: w_goods_pattern_cret (ccgoods.pbl) / 메뉴 m_goods_pattern_cret — 표 하나 d_goods_pattern_cret (h, s, shop, live_yn)
  브랜드 필수(PB f_msg 402), 매장은 위쪽 매장 그대로, 생산 유형(gdspt_pdt_yn 'Y' 또는 비어 있음)만, '전체조회' = 사용 안 함 포함.
  PB 는 창을 열면 바로 조회.
저장 — 공통 절차 master_data/code_cret_common.py (단위 등록과 같음):
  - 이름(gdspt_nm) 필수, 새 줄 ID 비면 'S' + 5자리 채번(PB SQL: SUBSTRING(gdspt_id, 2, 5) 그대로)
  - 새 줄 기본값 = SRD initial: 판매 N · 생산 Y · 구매 N · 재료 N · 사용 Y + cret, 고친 줄 mod
  - 입력(PB tabsequence): 명칭·사용·순서·생산·Memo·Info·If Id (판매·구매·재료는 PB 에서 읽기 전용)
  - 삭제(PB ue_delete): 확인 후 바로 DELETE (새 줄은 화면에서만) — PB 그대로, 그 유형을 쓰는 상품은 건드리지 않음
  - 웹 보강: 칸 한도(sys.columns GDSPT_ID 10 · GDSPT_NM 50 · MEMO·INFO 200 · IF_ID 20 바이트, SORT_NO smallint), ID 중복 확인
"""

import pyodbc

from master_data.code_cret_common import delete_code_row, save_code_rows
from pbdw import pbdw_db

DW = "d_goods_pattern_cret"
CFG = {
    "table": "goods_pattern", "id_col": "gdspt_id", "id_bytes": 10, "prefix": "S", "seq_from": 2, "name_col": "gdspt_nm",
    "cols": {"gdspt_nm": ("명칭", ("txt", 50)), "live_yn": ("사용", "yn"), "sort_no": ("순서", ("int", 32767)),
             "gdspt_pdt_yn": ("생산", "yn"), "memo": ("메모", ("txt", 200)), "info": ("Info", ("txt", 200)), "if_id": ("If Id", ("txt", 20))},
    "defaults": {"live_yn": "Y", "gdspt_pdt_yn": "Y", "gdspt_bsn_yn": "N", "gdspt_prs_yn": "N", "gdspt_mtr_yn": "N"},
}


def fetch(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, live_all: bool) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id or "ALL", "live_yn": "Y" if live_all else "N"}
    return {"dw": DW, "args": args, "rows": [dict(r) for r in pbdw_db.retrieve(conn, DW, args)], "nested": {}}


def save(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, user_id: str, rows: list) -> dict:
    return save_code_rows(conn, CFG, h_id, s_id, shop_id or "ALL", user_id, rows)


def delete(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, gdspt_id: str) -> int:
    return delete_code_row(conn, CFG, h_id, s_id, shop_id or "ALL", gdspt_id)
