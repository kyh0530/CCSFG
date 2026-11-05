"""
commoncd_cret_db.py  –  공통코드 등록 DB 모듈 (환경관리 > 공통코드 등록)  [CCSFG 2026-11-04]

PB 원본: w_commoncd_cret (ccenvmng.pbl) / 메뉴 m_commoncd_cret — 보이는 탭 2개 (분류 등록·객체 버튼 등록 탭은 PB 숨김)
  1 공통코드등록      d_common_cret(h_id, s_id) — COMMON, 모든 칸(키 포함) 입력 가능, Cmnm_id 칸으로 거르기(LIKE, 대문자)
  2 공통코드 유형 등록 d_common_pattern_cret(h_id) — COMMON_PATTERN, 모든 칸 입력 가능
저장 (PB ue_new · ue_dw_validation · ue_save · ue_delete):
  - 새 줄: h = 고른 본사, s_id 브랜드가 비면 'ALL'(PB — 브랜드를 고르면 빈 값이 되는 PB 버그 → 웹은 그 브랜드), shop 'ALL', live Y, sys Y(공통코드)
  - 공통코드 명칭(cmn_nm) 필수 'PB: 코드명칭을 입력하세요!', 새 줄 cret / 고친 줄 mod
  - 삭제는 공통코드 탭만, sys_yn 'Y' 이면 '시스템으로 설정되어 있어 삭제 할수 없습니다.'
  - 키 칸을 고치면 원래 키로 찾아 고친다 (PB DataWindow Update 와 같음) — 저장은 공용 table_cret_common.save_rows
  - 웹 보강: 칸 한도(sys.columns varchar 바이트)·순서 smallint, 키 빈 값·중복(같은 화면 두 번·이미 있음) 막기(PB 는 저장 오류),
    본사는 고른 본사로 고정 (PB 는 본사 칸도 입력 가능 — 다른 본사 자료를 만들 수 있었음)
"""

import pyodbc

from master_data.table_cret_common import save_rows
from pbdw import pbdw_db

DW_CODE, DW_PATTERN = "d_common_cret", "d_common_pattern_cret"

# 칸: (화면 이름, 바이트 한도) — sys.columns (2026-11-04 확인). 'int' = smallint, 'yn' = Y/N
CODE = {
    "table": "common",
    "h_key": True,
    "keys": ["s_id", "shop_id", "cmnm_id", "cmn_id", "cmnp_id"],   # + h_id
    "cols": {"s_id": ("S Id", 10), "b_id": ("B Id", 10), "shop_id": ("Shop Id", 10), "cmnm_id": ("Cmnm Id", 20), "cmn_id": ("Cmn Id", 20),
             "cmnp_id": ("Cmnp Id", 20), "cmn_nm": ("코드명칭", 50), "cmn_value1": ("Cmn Value1", 20), "cmn_value2": ("Cmn Value2", 20),
             "cmn_value3": ("Cmn Value3", 20), "cmn_value4": ("Cmn Value4", 20), "cmn_value5": ("Cmn Value5", 20), "sys_yn": ("Sys Yn", "yn"),
             "rlv_tb": ("Rlv Tb", 20), "rlv_tb_cl": ("Rlv Tb Cl", 20), "memo": ("Memo", 200), "info": ("Info", 200),
             "sort_no": ("Sort No", "int"), "live_yn": ("Live Yn", "yn")},
    "empty_ok": {"cmnp_id"},   # NOT NULL 이지만 '' 를 쓰는 키
    "required": {"cmn_nm": "코드명칭을 입력하세요!"},
    "del_block": ("sys_yn", "Y", "시스템으로 설정되어 있어 삭제 할수 없습니다."),   # PB 문구
}
PATTERN = {
    "table": "common_pattern",
    "h_key": True,
    "keys": ["s_id", "shop_id", "cmnp_id"],
    "cols": {"s_id": ("S Id", 10), "b_id": ("B Id", 10), "shop_id": ("Shop Id", 10), "cmnp_id": ("Cmnp Id", 20), "cmnp_nm": ("Cmnp Nm", 50),
             "cmnm_id": ("Cmnm Id", 20), "live_yn": ("Live Yn", "yn"), "if_id": ("If Id", 20), "memo": ("Memo", 200), "info": ("Info", 200),
             "sort_no": ("Sort No", "int")},
    "empty_ok": set(),
    "required": {"cmnp_nm": "{ln}Line Cmnp Nm 을 입력하세요!", "cmnm_id": "{ln}Line Cmnm Id 를 입력하세요!"},   # NOT NULL
}


def _iso(r: dict) -> dict:
    for k, v in r.items():
        if hasattr(v, "isoformat"):
            r[k] = v.isoformat()
    return r


def fetch_codes(conn: pyodbc.Connection, h_id: str, s_id: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id or ""}
    return {"dw": DW_CODE, "args": args, "rows": [_iso(dict(r)) for r in pbdw_db.retrieve(conn, DW_CODE, args)], "nested": {}}


def fetch_patterns(conn: pyodbc.Connection, h_id: str) -> dict:
    args = {"h_id": h_id}
    return {"dw": DW_PATTERN, "args": args, "rows": [_iso(dict(r)) for r in pbdw_db.retrieve(conn, DW_PATTERN, args)], "nested": {}}



def save(conn: pyodbc.Connection, cfg: dict, h_id: str, user_id: str, rows: list, deletes: list) -> dict:
    return save_rows(conn, cfg, h_id, user_id, rows, deletes)
