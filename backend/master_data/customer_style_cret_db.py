"""
customer_style_cret_db.py  –  방문객 유형 등록 DB 모듈 (환경관리 > 방문객 유형 등록)  [CCSFG 2026-11-04]

PB 원본: w_customer_style_cret (ccCustomer.pbl) / 메뉴 m_customer_style_cret — 표 하나 d_customer_style_cret (h, s, live_yn)
  본사·브랜드 필수(PB f_msg 403·402), 매장은 항상 'ALL'(브랜드 공통 — PB ue_new·채번 SQL), '전체조회'(처음 켜짐) = 사용 안 함 포함.
  방문객 유형 분석(CustomerStyleRtv)·POS 가 쓰는 유형 목록.
저장 — 공통 절차 master_data/code_cret_common.py (단위·상품 유형·매장 유형 등록과 같음):
  - 이름(css_nm) 필수, 새 줄 ID 비면 'C' + 5자리 채번(PB SQL: SUBSTRING(css_id, 3, 5) 그대로)
  - 새 줄 사용 Y(SRD initial) + cret, 고친 줄 mod
  - 삭제(PB ue_delete): 확인 후 바로 DELETE (새 줄은 화면에서만)
  - 웹 보강: 칸 한도(sys.columns CSS_ID 10 · CSS_NM 50 · MEMO·INFO 200 · IF_ID 20 바이트, SORT_NO smallint), ID 중복 확인,
    ID 는 새 줄만 입력(PB 는 저장된 줄의 ID 도 입력 칸 — 고치면 키가 바뀜)
"""

import pyodbc

from master_data.code_cret_common import delete_code_row, save_code_rows
from pbdw import pbdw_db

DW = "d_customer_style_cret"
CFG = {
    "table": "customer_style", "id_col": "css_id", "id_bytes": 10, "prefix": "C", "seq_from": 3, "name_col": "css_nm",
    "cols": {"css_nm": ("방문 유형 명칭", ("txt", 50)), "live_yn": ("사용", "yn"), "sort_no": ("순서", ("int", 32767)),
             "if_id": ("연동 ID", ("txt", 20)), "memo": ("Memo", ("txt", 200)), "info": ("Info", ("txt", 200))},
    "defaults": {"live_yn": "Y"},
}


def fetch(conn: pyodbc.Connection, h_id: str, s_id: str, live_all: bool) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "live_yn": "Y" if live_all else "N"}
    return {"dw": DW, "args": args, "rows": [dict(r) for r in pbdw_db.retrieve(conn, DW, args)], "nested": {}}


def save(conn: pyodbc.Connection, h_id: str, s_id: str, user_id: str, rows: list) -> dict:
    return save_code_rows(conn, CFG, h_id, s_id, "ALL", user_id, rows)


def delete(conn: pyodbc.Connection, h_id: str, s_id: str, css_id: str) -> int:
    return delete_code_row(conn, CFG, h_id, s_id, "ALL", css_id)
