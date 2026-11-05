"""
unit_cret_db.py  –  단위 등록 DB 모듈 (상품관리 > 단위 등록)  [CCSFG 2026-10-28]

PB 원본: w_unit_cret (ccgoods.pbl) / 메뉴 m_unit_cret — 표 하나 d_unit_cret (h, s, shop, live_yn)
  브랜드 필수(PB f_msg 402). 매장은 위쪽 매장 그대로(PB dw_shop.shop_id — 'ALL' 이면 브랜드 공통 단위).
  기본 단위(unit_bs_yn = 'Y')만 보임, '전체조회'(cbx_live) 체크 = 사용 안 함 포함. PB 는 창을 열면 바로 조회.
저장 (PB ue_save · ue_dw_validation · itemchanged) — 공통 절차 master_data/code_cret_common.py:
  - 이름(unit_nm) 필수, 새 줄 ID 비면 'A' + 5자리 채번(PB SQL: SUBSTRING(unit_id, 3, 5) 그대로)
  - 새 줄 기본값 = SRD initial: unit_bs_yn 'Y' · unit_bs_per 1 · live_yn 'Y' + cret, 고친 줄 mod
  - 입력: 이름·사용·기본(unit_mst_yn)·재고(unit_bsn_yn)·발주(unit_prs_yn)·메모. '기본'은 한 줄만 Y (PB itemchanged 가 다른 줄을 N) —
    화면이 바꾼 줄도 함께 보낸다
  - 삭제 없음 (PB 부모 창 ue_delete = f_msg 603)
  - 웹 보강: 칸 한도(sys.columns UNIT_ID 10 · UNIT_NM 30 · MEMO 200 바이트), 새 줄 ID 직접 입력 시 중복 확인(PB 는 키 중복 오류)
"""

import pyodbc

from master_data.code_cret_common import save_code_rows
from pbdw import pbdw_db

DW = "d_unit_cret"
CFG = {
    "table": "unit", "id_col": "unit_id", "id_bytes": 10, "prefix": "A", "seq_from": 3, "name_col": "unit_nm",
    "cols": {"unit_nm": ("단위 명칭", ("txt", 30)), "unit_mst_yn": ("기본", "yn"), "unit_bsn_yn": ("재고", "yn"),
             "unit_prs_yn": ("발주", "yn"), "memo": ("메모", ("txt", 200)), "live_yn": ("사용", "yn")},
    "defaults": {"live_yn": "Y", "unit_bs_yn": "Y", "unit_bs_per": 1},
}


def fetch(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, live_all: bool) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id or "ALL", "live_yn": "Y" if live_all else "N"}
    return {"dw": DW, "args": args, "rows": [dict(r) for r in pbdw_db.retrieve(conn, DW, args)], "nested": {}}


def save(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, user_id: str, rows: list) -> dict:
    """rows: [{_line, _new, unit_id, unit_nm, live_yn, unit_mst_yn, unit_bsn_yn, unit_prs_yn, memo}]"""
    return save_code_rows(conn, CFG, h_id, s_id, shop_id or "ALL", user_id, rows)
