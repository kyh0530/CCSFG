"""
department_entry_db.py  –  기안 관리 DB 모듈 (경영관리 > 기안 관리)  [CCSFG #42]

PB 원본: w_department_entry_cret (ccBussiness_Etc.pbl) — 탭 5개: 조회 · 기안 요청 · 기안 확정 · 고정비 등록 · 기안 분석
1단계(2026-11-05): 조회 전용 두 탭
  - 조회 > 기안 조회: d_department_entry_rtv (h_id, fm_dt, to_dt) — PB SQL 그대로, 위쪽 조건 칸은 화면에서 거름(PB ue_filter_all)
      결제요청일 체크(cbx_1)면 기간 = 그 날짜 2달 전 1일 ~ 그 달 말일 (PB ue_retrieve)
  - 기안 분석: d_department_month_rtv (h_id, fm_dt, to_dt, cfm_st, cret_st1~6, dpte_cret_usrid) — 기준 월 포함 13개월
고르는 칸 목록: 주관부서(d_department_dddw_list) · 업체(본사 공통 trader) · 기안요청자(d_cc_user_dddw_list, 업체 계정 제외)

DB 부하 (CLAUDE.md §22)
- DEPARTMENT_ENTRY 기본 키 (H_ID, DPTE_DT, DPTE_NO) → 기안 조회는 (본사, 기안일 기간) Seek
- 기안 분석은 PB 와 같이 결제요청일(DPTE_CFM_DT) 13개월로 거름 → 본사 범위 안을 훑는다(PB 동일, 백로그 기록)
"""

import pyodbc

from pbdw.pbdw_db import retrieve

DW_LIST = "d_department_entry_rtv"
DW_MONTH = "d_department_month_rtv"

# 기안 분석 등록 방법 (PB cbx_2~5·10·11 → dpte_cret_st) — 고정비 F · 엑셀 '' · 화면등록 S · 입출금 E · 수발주 O · 임대차 L
CRET_KINDS = ("F", "", "S", "E", "O", "L")


def fetch_codes(conn: pyodbc.Connection, h_id: str) -> dict:
    cur = conn.cursor()
    cur.execute("SELECT dpt_id, dpt_nm FROM department WITH(NOLOCK) WHERE h_id = ? AND live_yn = 'Y' ORDER BY sort_no, dpt_nm", h_id)
    depts = [{"dpt_id": r[0] or "", "dpt_nm": r[1] or ""} for r in cur.fetchall()]
    # PB uo_trader_rtv ue_retrieve(h_id, 'ALL', 'ALL')
    cur.execute("""SELECT trd_id, trd_nm, trd_biz_no FROM trader WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND ISNULL(live_yn, 'Y') = 'Y'
                    ORDER BY sort_no, trd_nm""", h_id)
    traders = [{"trd_id": r[0] or "", "trd_nm": r[1] or "", "trd_biz_no": r[2] or ""} for r in cur.fetchall()]
    # PB d_cc_user_dddw_list(h_id, 'N') — 업체 계정(trd_id 있음) 제외
    cur.execute("""SELECT ccu_id, ISNULL(ccu_nm, '없음') FROM cc_user WITH(NOLOCK)
                    WHERE h_id = ? AND ISNULL(live_yn, 'Y') = 'Y' AND (trd_id IS NULL OR trd_id = '')
                    ORDER BY ccu_nm, ccu_id""", h_id)
    users = [{"ccu_id": r[0] or "", "ccu_nm": r[1] or ""} for r in cur.fetchall()]
    return {"depts": depts, "traders": traders, "users": users}


def _shop_names(conn: pyodbc.Connection, h_id: str) -> dict:
    cur = conn.cursor()
    cur.execute("SELECT shop_id, shop_nm FROM shop WITH(NOLOCK) WHERE h_id = ?", h_id)
    out = {}
    for r in cur.fetchall():
        out.setdefault(str(r[0] or ""), r[1] or "")
    return out


def fetch_list(conn: pyodbc.Connection, h_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = retrieve(conn, DW_LIST, args)
    users = {u["ccu_id"]: u["ccu_nm"] for u in fetch_codes(conn, h_id)["users"]}
    return {"dw": DW_LIST, "args": args, "rows": rows, "nested": {},
            "dddw": {"shop_id": _shop_names(conn, h_id), "dpte_cret_usrid": users}}


def fetch_month(conn: pyodbc.Connection, h_id: str, fm_dt: str, to_dt: str, cfm_st: str, kinds: list, usrid: str) -> dict:
    # PB 는 체크 안 한 방법을 'X'(없는 값)로 넘긴다. 수발주·임대차를 끄면 PB 는 입출금 칸에 'X' 를 넣어(cbx_10·11 의 else 가 ls_cret_st4)
    # 입출금까지 빠졌다 → 체크한 것만 정확히 넘긴다
    st = [k if k in kinds else "X" for k in CRET_KINDS]
    args = {"h_id": h_id, "fm_dt": fm_dt, "to_dt": to_dt, "cfm_st": cfm_st,
            "cret_st1": st[0], "cret_st2": st[1], "cret_st3": st[2], "cret_st4": st[3], "cret_st5": st[4], "cret_st6": st[5],
            "dpte_cret_usrid": usrid or ""}
    rows = retrieve(conn, DW_MONTH, args)
    return {"dw": DW_MONTH, "args": args, "rows": rows, "nested": {}}


# ── 조회 탭 나머지 (5단계 2026-11-10, PB tabpage_1 rb_8~10·14 · pb_prt · w_etax_rtv_pop) ──
# 보기: 기안 조회(rb_8) · 계산서 조회(rb_9) · 증빙 조회(rb_10) · 송금리스트(rb_14) — 모두 (h_id, fm_dt, to_dt)
#   송금리스트는 PB 처럼 결제요청일 하루(fm = to = 결제요청일 칸) — 화면이 그 날짜로 부름
VIEWS = {"list": DW_LIST, "etax": "d_department_etax_rtv", "ftp": "d_ftp_department_entry", "bank": "d_department_entry_bank_rtv"}
# 인쇄(pb_prt): 기안 조회 = 법인별·업체별 체크에 따라 4가지, 계산서 조회 = d_department_etax_prt
PRINTS = {"list": "d_department_entry_prt", "corp": "d_department_entry_prt_grp", "trd": "d_department_entry_prt_grp_trd",
          "all": "d_department_entry_prt_grp_all", "etax": "d_department_etax_prt"}
DW_ETAX_POP = "d_etax_excel_cret"


def fetch_view(conn: pyodbc.Connection, h_id: str, view: str, fm_dt: str, to_dt: str) -> dict:
    dw = VIEWS[view]
    args = {"h_id": h_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = retrieve(conn, dw, args)
    users = {u["ccu_id"]: u["ccu_nm"] for u in fetch_codes(conn, h_id)["users"]}
    return {"dw": dw, "args": args, "rows": rows, "nested": {},
            "dddw": {"shop_id": _shop_names(conn, h_id), "dpte_cret_usrid": users}}


def fetch_print(conn: pyodbc.Connection, h_id: str, form: str, fm_dt: str, to_dt: str) -> dict:
    dw = PRINTS[form]
    args = {"h_id": h_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = retrieve(conn, dw, args)
    users = {u["ccu_id"]: u["ccu_nm"] for u in fetch_codes(conn, h_id)["users"]}
    depts = {d["dpt_id"]: d["dpt_nm"] for d in fetch_codes(conn, h_id)["depts"]}
    return {"dw": dw, "args": args, "rows": rows, "nested": {},
            "dddw": {"shop_id": _shop_names(conn, h_id), "dpte_cret_usrid": users, "dpt_id": depts}}


def fetch_etax(conn: pyodbc.Connection, h_id: str, etax_no: int) -> dict:
    """계산서번호 팝업 (PB w_etax_rtv_pop) — 처음 보이는 것은 그 계산서 한 건(PB ue_filter_all 'etax_no = '). 
    PB 는 그 계산서 작성 월 전체를 불러온 뒤 거른다 → 웹은 그 계산서 날짜 하루만 불러와 거름(결과 같음, 부하 적음)"""
    cur = conn.cursor()
    cur.execute("SELECT TOP 1 etax_dt FROM etax_entry WITH(NOLOCK) WHERE h_id = ? AND etax_no = ?", h_id, etax_no)
    r = cur.fetchone()
    if not r or not r[0]:
        raise ValueError("조회된 계산서가 없습니다.")   # PB 문구
    d = r[0].strftime("%Y-%m-%d")
    args = {"h_id": h_id, "fm_bt": d, "to_dt": d}
    rows = [x for x in retrieve(conn, DW_ETAX_POP, args) if str(x.get("etax_no") or "") == str(etax_no)]
    return {"dw": DW_ETAX_POP, "args": args, "rows": rows, "nested": {}}
