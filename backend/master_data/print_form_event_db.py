"""
print_form_event_db.py  –  영수증 이벤트 관리 DB 모듈 (환경관리 > 영수증 이벤트 관리)  [CCSFG 2026-11-05]

PB 원본: w_print_form_cret (ccprintform.pbl) / 메뉴 m_63 — 표 PRINT_FORM (PK h·s·shop·prtf_id·prtf_no, 6백여 행)
  위쪽 d_print_form_event(외부 자료) — '영수증 이벤트 사용'·'영수증 이벤트 기간': PRINT_FORM 의 (prtf_id 'B2', prtf_no -433) 한 줄 (PB ue_confirm)
  아래 d_print_form_mng(h, s, shop, live_yn, prtf_id 'BE') — 영수증에 찍는 이벤트 문구 줄
      입력: 내역(prtf_nm)·사용·순서·난수발생(새 줄만 — prtf_no 를 -101 로)·줄바꿈·확대·가로 확대·세로 확대(셋 중 하나만 — PB ue_change)
  브랜드 필수(PB 402), 매장은 위쪽 매장 그대로('전체'면 ALL), '전체조회'(처음 꺼짐 — 사용 중만)
저장 (PB ue_save · ue_dw_validation · ue_new · ue_delete):
  - 새 줄: prtf_no 가 비면 그 매장 'BE' 의 양수 번호 최대 + 1, 난수발생이면 -101 / 기본값 매장·포장·배달 Y · 줄 수 1 · 왼쪽 정렬 · cret
  - 고친 줄 mod, 위쪽 B2/-433 줄: 있으면 UPDATE(사용·기간·mod), 없으면 INSERT(이름 '', 순서 500, memo '영수증 이벤트', cret)
  - 삭제: 확인 후 바로 (PB ue_delete → ue_save('D'))
웹 보강: 칸 한도(PRTF_NM varchar(100) 바이트)·순서 smallint, 기간 앞뒤 확인, 키 중복(난수발생 -101 은 매장에 하나), 난수발생은 새 줄만(PB 는 저장된 줄도 바꿀 수 있어 키가 바뀜),
  위쪽 사용·기간과 문구 줄 저장을 한 번에 (PB 는 위쪽만 먼저 commit)
같이 쓰는 곳: print_form_amt_db.py (영수증 금액 이벤트 — fetch · save_rows · header_vals · upsert_header)
"""

from datetime import datetime

import pyodbc

from common_db import check_varchar_bytes
from pbdw import pbdw_db

DW = "d_print_form_mng"
_KEY = "h_id = ? AND s_id = ? AND shop_id = ? AND prtf_id = ? AND prtf_no = ?"
RND_NO = -101   # PB '난수발생' 체크 on 값
_YN = ("live_yn", "prtf_nl_yn", "prtf_dbl_yn", "prtf_wdt_yn", "prtf_hgt_yn")


def _iso(r: dict) -> dict:
    for k, v in r.items():
        if hasattr(v, "isoformat"):
            r[k] = v.isoformat()
    return r


def _iso_v(v):
    """값 하나 (날짜면 문자열) — 위쪽 사용·기간 줄용. [2026-11-09] 전에는 _iso(줄 전체용)에 날짜를 넘겨 기간이 저장된 브랜드에서 오류"""
    return v.isoformat() if hasattr(v, "isoformat") else v


def fetch(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, live_all: bool, prtf_id: str, hdr_no: int) -> dict:
    """문구 줄 + 위쪽 사용·기간 (B2 / hdr_no)"""
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id or "ALL", "live_yn": "Y" if live_all else "N", "prtf_id": prtf_id}
    rows = [_iso(dict(r)) for r in pbdw_db.retrieve(conn, DW, args)]
    cur = conn.cursor()
    cur.execute(f"SELECT live_yn, prtf_fm_dt, prtf_to_dt, info, cret_dt, cret_usrid, mod_dt, mod_usrid FROM print_form WITH(NOLOCK) WHERE {_KEY}",
                h_id, s_id, shop_id or "ALL", "B2", hdr_no)
    r = cur.fetchone()
    hdr = None
    if r:
        hdr = {"live_yn": r[0], "prtf_fm_dt": _iso_v(r[1]), "prtf_to_dt": _iso_v(r[2]), "info": r[3], "cret_dt": _iso_v(r[4]), "cret_id": r[5],
               "mod_dt": _iso_v(r[6]), "mod_id": r[7]}
    return {"dw": DW, "args": args, "rows": rows, "header": hdr, "nested": {}}


def _date(label, v):
    try:
        return datetime.strptime(str(v or "")[:10], "%Y-%m-%d")
    except ValueError:
        raise ValueError(f"{label}을(를) 확인하세요.") from None


def header_vals(header: dict, end_of_day: bool = False):
    """위쪽 사용·기간 → (live_yn, fm, to) — end_of_day: 끝 날짜를 23:59:59 로 (PB 금액 이벤트)"""
    live = "Y" if str((header or {}).get("live_yn") or "N").upper() == "Y" else "N"
    fm = _date("이벤트 시작일", (header or {}).get("prtf_fm_dt"))
    to = _date("이벤트 종료일", (header or {}).get("prtf_to_dt"))
    if to < fm:
        raise ValueError("이벤트 기간의 끝 날짜가 시작 날짜보다 앞입니다.")
    if end_of_day:
        to = to.replace(hour=23, minute=59, second=59)
    return live, fm, to


def upsert_header(cur, h_id: str, s_id: str, shop_id: str, hdr_no: int, user_id: str, live: str, fm, to, memo: str, info=None,
                  set_info: bool = False, sort_no: int = 500) -> None:
    """B2 / hdr_no 줄 — 있으면 UPDATE, 없으면 INSERT (PB ue_dw_validation)
    set_info: UPDATE 때 info 도 (금액 이벤트 '결제 금액' — PB w_print_form_amt_cret), sort_no: 새 줄 순서(문구 이벤트 500 · 금액 이벤트 600)"""
    cur.execute(f"SELECT COUNT(*) FROM print_form WITH(NOLOCK) WHERE {_KEY}", h_id, s_id, shop_id, "B2", hdr_no)
    if cur.fetchone()[0]:
        extra, p = (", info = ?", [info]) if set_info else ("", [])
        cur.execute(f"UPDATE print_form SET live_yn = ?, prtf_fm_dt = ?, prtf_to_dt = ?{extra}, mod_dt = GETDATE(), mod_usrid = ? WHERE {_KEY}",
                    live, fm, to, *p, user_id, h_id, s_id, shop_id, "B2", hdr_no)
    else:
        cur.execute("INSERT INTO print_form (h_id, s_id, shop_id, prtf_id, prtf_no, prtf_nm, prtf_fm_dt, prtf_to_dt, live_yn, sort_no, "
                    "cret_usrid, cret_dt, memo, info) VALUES (?, ?, ?, 'B2', ?, '', ?, ?, ?, ?, ?, GETDATE(), ?, ?)",
                    h_id, s_id, shop_id, hdr_no, fm, to, live, sort_no, user_id, memo, info)


def _row_vals(ln, r):
    nm = str(r.get("prtf_nm") or "").strip()
    if nm:
        check_varchar_bytes([(f"{ln}Line 내역", nm, 100)])   # PRINT_FORM.PRTF_NM varchar(100), NOT NULL → 비면 ''
    srt = r.get("sort_no")
    if srt in (None, ""):
        srt = None
    else:
        try:
            srt = int(float(str(srt).replace(",", "")))
        except ValueError:
            raise ValueError(f"{ln}Line 순서는 숫자로 입력하세요.") from None
        if not -32768 <= srt <= 32767:
            raise ValueError(f"{ln}Line 순서가 너무 큽니다.")
    yn = {k: ("Y" if str(r.get(k) or "N").upper() == "Y" else "N") for k in _YN}
    if sum(yn[k] == "Y" for k in ("prtf_dbl_yn", "prtf_wdt_yn", "prtf_hgt_yn")) > 1:   # PB ue_change — 셋 중 하나만
        raise ValueError(f"{ln}Line 확대·가로 확대·세로 확대는 하나만 고를 수 있습니다.")
    return nm, srt, yn


def save_rows(cur, h_id: str, s_id: str, shop_id: str, prtf_id: str, user_id: str, rows: list, deletes: list):
    """문구 줄 추가·수정·삭제 (commit 은 부르는 쪽) → (ins, upd, dele)"""
    ins = upd = dele = 0
    for no in deletes or []:
        cur.execute(f"DELETE print_form WHERE {_KEY}", h_id, s_id, shop_id, prtf_id, int(no))
        dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
    next_no = None
    for i, r in enumerate(rows or [], 1):
        ln = r.get("_line") or i
        nm, srt, yn = _row_vals(ln, r)
        if r.get("_new"):
            if str(r.get("prtf_no") or "") == str(RND_NO):
                no = RND_NO
                cur.execute(f"SELECT COUNT(*) FROM print_form WITH(NOLOCK) WHERE {_KEY}", h_id, s_id, shop_id, prtf_id, no)
                if cur.fetchone()[0]:
                    raise ValueError(f"{ln}Line 난수발생 줄은 이 매장에 이미 있습니다.")
            else:
                if next_no is None:   # PB: 그 매장 같은 출력 유형의 양수 번호 최대 + 1
                    cur.execute("SELECT ISNULL(MAX(prtf_no), 0) FROM print_form WITH(NOLOCK) "
                                "WHERE h_id = ? AND s_id = ? AND shop_id = ? AND prtf_id = ? AND prtf_no > 0", h_id, s_id, shop_id, prtf_id)
                    m = cur.fetchone()
                    next_no = int(m[0] or 0) + 1 if m else 1
                if next_no > 32767:
                    raise ValueError("아이디 등록 오류입니다. 업체에 문의바랍니다.")
                no = next_no
                next_no += 1
            cur.execute("INSERT INTO print_form (h_id, s_id, shop_id, prtf_id, prtf_no, prtf_nm, live_yn, sort_no, prtf_nl_yn, prtf_dbl_yn, "
                        "prtf_wdt_yn, prtf_hgt_yn, prtf_shop_yn, prtf_pkg_yn, prtf_dlr_yn, prtf_nl_cnt, prtf_aln_st, cret_usrid, cret_dt) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Y', 'Y', 'Y', 1, 'L', ?, GETDATE())",
                        h_id, s_id, shop_id, prtf_id, no, nm, yn["live_yn"], srt, yn["prtf_nl_yn"], yn["prtf_dbl_yn"], yn["prtf_wdt_yn"],
                        yn["prtf_hgt_yn"], user_id)
            ins += 1
        else:
            try:
                no = int(r.get("prtf_no"))
            except (TypeError, ValueError):
                raise ValueError(f"{ln}Line 번호를 알 수 없습니다. 다시 조회하세요.") from None
            cur.execute(f"UPDATE print_form SET prtf_nm = ?, live_yn = ?, sort_no = ?, prtf_nl_yn = ?, prtf_dbl_yn = ?, prtf_wdt_yn = ?, "
                        f"prtf_hgt_yn = ?, mod_usrid = ?, mod_dt = GETDATE() WHERE {_KEY}",
                        nm, yn["live_yn"], srt, yn["prtf_nl_yn"], yn["prtf_dbl_yn"], yn["prtf_wdt_yn"], yn["prtf_hgt_yn"], user_id,
                        h_id, s_id, shop_id, prtf_id, no)
            upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
    return ins, upd, dele


def save(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, user_id: str, rows: list, deletes: list, header: dict) -> dict:
    """영수증 이벤트(문구 'BE' + 위쪽 B2/-433) — 한 트랜잭션"""
    shop_id = shop_id or "ALL"
    cur = conn.cursor()
    try:
        ins, upd, dele = save_rows(cur, h_id, s_id, shop_id, "BE", user_id, rows, deletes)
        if header is not None:
            live, fm, to = header_vals(header)
            upsert_header(cur, h_id, s_id, shop_id, -433, user_id, live, fm, to, "영수증 이벤트")
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd, "deleted": dele}
