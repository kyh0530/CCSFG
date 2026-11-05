"""
sys_master_cret_db.py  –  공용 기준표 등록 DB 모듈 (환경관리 > VAN 등록 · 카드사 등록)  [CCSFG 2026-11-04]

본사 구분 없이 센터 전체가 같이 쓰는 기준표 — PB 는 관리자 계정(A)만 연다.
  VAN 등록   PB w_van_cret       d_van_cret(live_yn)       VAN       키 (van_id, van_ver)            이름(van_nm) 필수
  카드사 등록 PB w_card_info_cret d_card_info_cret(live_yn) CARD_INFO 키 (van_id, isu_id, card_ver)   PB 는 VAN(van_id)이 비면 'NLine에 이름을 입력하세요!'
조회 인자 live_yn: 'Y'(전체조회 켜짐, 처음 값) = 전체 / 'N' = 사용 중만 (PB CASE 식 그대로)
저장: 공용 table_cret_common.save_rows — 키 칸도 고칠 수 있고 원래 키로 찾아 고침(PB DataWindow Update), 새 줄 cret / 고친 줄 mod
  PB ue_delete: 확인 후 바로 저장
웹 보강: 칸 한도(sys.columns varchar 바이트)·숫자(순서 smallint·수수료 decimal(5,2)), 키 빈 값·중복 막기, 카드사명(NOT NULL) 빈 칸 안내
"""

import pyodbc

from master_data.table_cret_common import save_rows
from pbdw import pbdw_db

VAN = {
    "dw": "d_van_cret",
    "table": "van",
    "keys": ["van_id", "van_ver"],
    "cols": {"van_id": ("ID", 10), "van_ver": ("Van Ver", 10), "van_nm": ("VAN사 명칭", 50), "van_eng_nm": ("VAN 영문 명칭", 50),
             "live_yn": ("사용", "yn"), "if_id": ("If Id", 20), "memo": ("Memo", 200), "info": ("Info", 200), "sort_no": ("순서", "int")},
    "required": {"van_nm": "{ln}Line에 이름을 입력하세요!"},   # PB 문구
}
CARD = {
    "dw": "d_card_info_cret",
    "table": "card_info",
    "keys": ["van_id", "isu_id", "card_ver"],
    "cols": {"van_id": ("VAN 명칭", 10), "isu_id": ("매입사 ID", 10), "card_ver": ("Ver", 10), "card_nm": ("카드사명", 50),
             "card_sys_id": ("SYS ID", 10), "card_per": ("수수료", ("dec", 999.99, 2)), "card_acq_yn": ("매입 사용", "yn"),
             "card_bs_yn": ("기본", 1), "live_yn": ("사용", "yn"), "if_id": ("If Id", 20), "sort_no": ("순서", "int")},
    "required": {"van_id": "{ln}Line에 이름을 입력하세요!",   # PB 문구 (VAN 이 비었을 때)
                 "card_nm": "{ln}Line에 카드사명을 입력하세요!"},   # 웹 보강 — CARD_NM NOT NULL
}
CFGS = {"van": VAN, "card": CARD}


def _iso(r: dict) -> dict:
    for k, v in r.items():
        if hasattr(v, "isoformat"):
            r[k] = v.isoformat()
    return r


def fetch(conn: pyodbc.Connection, kind: str, live_all: bool) -> dict:
    cfg = CFGS[kind]
    args = {"live_yn": "Y" if live_all else "N"}
    d = {"dw": cfg["dw"], "args": args, "rows": [_iso(dict(r)) for r in pbdw_db.retrieve(conn, cfg["dw"], args)], "nested": {}}
    if kind == "card":   # PB van_id 드롭다운 d_van_dddw_list (VAN 이름)
        cur = conn.cursor()
        cur.execute("SELECT van_id, MAX(van_nm) FROM van WITH(NOLOCK) GROUP BY van_id ORDER BY van_id")
        d["dddw"] = {"van_id": {str(r[0]).strip(): str(r[1] or "").strip() for r in cur.fetchall()}}
    return d


def save(conn: pyodbc.Connection, kind: str, user_id: str, rows: list, deletes: list) -> dict:
    return save_rows(conn, CFGS[kind], "", user_id, rows, deletes)
