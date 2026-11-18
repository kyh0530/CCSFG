"""
sys_master_cret_db.py  –  공용 기준표 등록 DB 모듈 (환경관리 > VAN 등록 · 카드사 등록)  [CCSFG 2026-11-04]

본사 구분 없이 센터 전체가 같이 쓰는 기준표 — PB 는 관리자 계정(A)만 연다.
  VAN 등록   PB w_van_cret       d_van_cret(live_yn)       VAN       키 (van_id, van_ver)            이름(van_nm) 필수
  카드사 등록 PB w_card_info_cret d_card_info_cret(live_yn) CARD_INFO 키 (van_id, isu_id, card_ver)   PB 는 VAN(van_id)이 비면 'NLine에 이름을 입력하세요!'
조회 인자 live_yn: 'Y'(전체조회 켜짐, 처음 값) = 전체 / 'N' = 사용 중만 (PB CASE 식 그대로)
저장: 공용 table_cret_common.save_rows — 키 칸도 고칠 수 있고 원래 키로 찾아 고침(PB DataWindow Update), 새 줄 cret / 고친 줄 mod
  PB ue_delete: 확인 후 바로 저장
웹 보강: 칸 한도(sys.columns varchar 바이트)·숫자(순서 smallint·수수료 decimal(5,2)), 키 빈 값·중복 막기, 카드사명(NOT NULL) 빈 칸 안내

[2026-11-18] 프린터 장치 등록(PB w_printer_cret d_printer_cret) · MSR 장치 등록(PB w_cardreader_cret d_cardreader_cret)
  PB 양식은 장치 ID 만 키인 센터 공용 표로 짜여 있으나 운영 DB PRINTER·CARDREADER 는 (H_ID, S_ID, SHOP_ID, ID) 가 키·NOT NULL 이라
  PB 로는 저장이 안 되던 구조(두 표 0행) → 사용자 결정(2026-11-18): 본사 공용 — (h_id, s_id 'ALL', shop_id 'ALL') 로 저장(장치 등록은 매장이 필요 없음)
  조회: PB 칸 그대로 + (본사, 'ALL', 'ALL') 조건(PK Seek). 저장: 이름 필수(PB 문구), 빈 ID 는 그 본사 'A'+5자리 최대+1(PB 규칙, PB 는 센터 전체 최대)
  칸 한도 = sys.columns (PRINTER *_VAL varchar(30), CARDREADER CDD_SEC decimal(3,1))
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
_PRT_VALS = ["prt_bs_val", "prt_nml_val", "prt_dbl_val", "prt_wdt_val", "prt_hgt_val", "prt_cut_val", "prt_aln_l_val",
             "prt_aln_c_val", "prt_aln_r_val", "prt_logo_val", "prt_line_u_val", "prt_beep_on_val", "prt_beep_off_val", "prt_csx_val"]
_PRT_LABELS = ["초기화", "출력 기본", "전체 확대", "가로 확대", "세로확대", "출력 커팅", "왼쪽 정렬", "중앙 정렬", "오른쪽 정렬",
               "로고 출력", "언더라인 출력", "Beep ON", "Beep Off", "돈통열기"]   # PB 머리글
PRINTER = {
    "dw": "d_printer_cret",
    "table": "printer",
    "shop_key": True,
    "keys": ["prt_id"],
    "auto_id": ("prt_id", "A", 5),
    "cols": {"prt_id": ("ID", 10), "prt_nm": ("프린터 명칭", 50), "prt_row_cp": ("한줄 총 자릿수", "int"), "prt_spc_cp": ("공백 자릿수", "int"),
             **{c: (lb, 30) for c, lb in zip(_PRT_VALS, _PRT_LABELS)},
             "live_yn": ("사용", "yn"), "if_id": ("If Id", 20), "memo": ("Memo", 200), "info": ("Info", 200), "sort_no": ("순서", "int")},
    "required": {"prt_nm": "{ln}Line에 이름을 입력하세요!"},   # PB 문구
}
CARDREADER = {
    "dw": "d_cardreader_cret",
    "table": "cardreader",
    "shop_key": True,
    "keys": ["cdd_id"],
    "auto_id": ("cdd_id", "A", 5),
    "cols": {"cdd_id": ("ID", 10), "cdd_nm": ("카드리더기 명칭", 50), "cdd_mkr_st": ("제조사", 1), "cdd_st": ("연결방식", 1),
             "cdd_track_st": ("track Val", 1), "cdd_fm_val": ("시작값", 10), "cdd_to_val": ("마지막값", 10), "cdd_nl_yn": ("줄바꿈", "yn"),
             "cdd_sec": ("대기시간", ("dec", 99.9, 1)), "live_yn": ("사용", "yn"), "if_id": ("연동 Id", 20), "memo": ("Memo", 200),
             "info": ("Info", 200), "sort_no": ("순서", "int")},
    "required": {"cdd_nm": "{ln}Line에 이름을 입력하세요!"},   # PB 문구
}
CFGS = {"van": VAN, "card": CARD, "printer": PRINTER, "cardreader": CARDREADER}
SHOP_KINDS = ("printer", "cardreader")   # 본사 공용 장치 표 — 키 (h_id, 'ALL', 'ALL', ID) (관리자 제한 없음, 자기 본사만)


def _iso(r: dict) -> dict:
    for k, v in r.items():
        if hasattr(v, "isoformat"):
            r[k] = v.isoformat()
    return r


def _fetch_shop(conn: pyodbc.Connection, cfg: dict, live_all: bool, scope: dict) -> dict:
    """PB 양식 칸 그대로 + 고른 매장 조건 (PB SQL 은 매장 조건이 없어 그대로 쓰면 다른 매장 장치까지 나온다)"""
    spec = pbdw_db.load_spec(cfg["dw"])
    names = [c["name"] for c in spec["columns"]]
    sql = (f"SELECT {', '.join(names)} FROM {cfg['table']} WITH(NOLOCK)"
           " WHERE h_id = ? AND s_id = ? AND shop_id = ?"
           + ("" if live_all else " AND live_yn = 'Y'")          # PB: live_yn = CASE :live_yn WHEN 'Y' THEN live_yn ELSE 'Y' END
           + f" ORDER BY {cfg['keys'][0]}, sort_no")
    cur = conn.cursor()
    cur.execute(sql, scope["h_id"], scope["s_id"], scope["shop_id"])
    rows = [_iso(dict(zip(names, r))) for r in cur.fetchall()]
    return {"dw": cfg["dw"], "args": {"live_yn": "Y" if live_all else "N"}, "rows": rows, "nested": {}}


def hq_scope(h_id: str) -> dict:
    """본사 공용 장치 표의 키 범위 — 브랜드·매장 'ALL', 지사 ''(CARDREADER B_ID NOT NULL)"""
    return {"h_id": h_id, "s_id": "ALL", "shop_id": "ALL", "b_id": ""}


def fetch(conn: pyodbc.Connection, kind: str, live_all: bool, scope: dict = None) -> dict:
    cfg = CFGS[kind]
    if cfg.get("shop_key"):
        return _fetch_shop(conn, cfg, live_all, scope)
    args = {"live_yn": "Y" if live_all else "N"}
    d = {"dw": cfg["dw"], "args": args, "rows": [_iso(dict(r)) for r in pbdw_db.retrieve(conn, cfg["dw"], args)], "nested": {}}
    if kind == "card":   # PB van_id 드롭다운 d_van_dddw_list (VAN 이름)
        cur = conn.cursor()
        cur.execute("SELECT van_id, MAX(van_nm) FROM van WITH(NOLOCK) GROUP BY van_id ORDER BY van_id")
        d["dddw"] = {"van_id": {str(r[0]).strip(): str(r[1] or "").strip() for r in cur.fetchall()}}
    return d


def save(conn: pyodbc.Connection, kind: str, user_id: str, rows: list, deletes: list, scope: dict = None) -> dict:
    return save_rows(conn, CFGS[kind], "", user_id, rows, deletes, scope=scope)
