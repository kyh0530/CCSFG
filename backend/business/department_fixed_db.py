"""
department_fixed_db.py  –  기안 관리 > 고정비 등록 탭  [CCSFG #42 4단계, 2026-11-10]

PB 원본: w_department_entry_cret tabpage_4 (rb_4 고정비등록 · rb_5 기안요청) · 고르기 창 w_department_entry_fix_rtv_pop
  - 고정비등록(rb_4): d_department_fixed_cret (h_id) — DEPARTMENT_FIXED 전체 칸 수정 가능, 확정(dptf_usable_yn)은 기안 관리자만(selectionchanged)
      [신규](ue_new): 위쪽 업체를 골라야 함 → trd_id·trd_biz_no = 업체ID, 거래처명, live_yn 'Y'
      [고정비 등록검증](pb_2): 검증 안 된 줄만 — 사용 해제 줄은 그냥 통과, 주관부서명 → 부서ID, 거래처코드 → 업체ID(본사 공통 업체),
          매장ID 대문자 → 브랜드, 기안요청자 비면 로그인 아이디, 계정과목·정기 결제일·계산서 발행일 확인
      [저장](ue_dw_validation): 검증 안 된 줄이 있으면 막음, 새 줄 dptf_no = 본사 MAX + 1, cret / 고친 줄 mod
      [삭제](ue_delete): 저장 안 된 새 줄만 (화면)
      엑셀 업로드(cf_importfile → importfile 2행부터, 양식 칸 순서) · 엑셀형식 다운로드(pb_8)는 화면이 처리
  - 기안요청(rb_5): d_department_entry_cret — 고르기 창(d_department_entry_fixed_cret: 사용·확정된 고정비)에서 고른 줄로
      기안 줄을 만든다(ue_fix_cret, 화면) → [검증]·[저장]은 기안 요청 탭과 같은 department_entry_req_db (등록 방법 F)

웹에서 바꾼 점 (결과 같음)
- 검증·저장 모두 서버가 다시 확인 (화면 값만 믿지 않음). 확정 칸은 기안 관리자가 아니면 DB 값을 그대로 둔다
- 엑셀로 넣은 줄은 사용 'Y' 로 넣는다 (PB 는 비어 있어 기안요청 고르기 창에 안 나옴)
"""

from datetime import datetime
from decimal import Decimal, InvalidOperation

import pyodbc

from common_db import check_varchar_bytes
from pbdw.pbdw_db import _conv_arg, retrieve

DW_FIXED = "d_department_fixed_cret"
DW_PICK = "d_department_entry_fixed_cret"

# DEPARTMENT_FIXED varchar 바이트 (SRD 칸 길이 = writecheck sys.columns 2026-11-10 확인) — 화면 maxBytes 와 같게
BYTES = {"dptf_nm": 50, "dptf_sub_nm": 100, "trd_biz_no": 20, "shop_id": 10, "dptf_content": 200, "memo": 200,
         "dptf_crg_st": 50, "info": 200}
LABEL = {"dptf_nm": "계정과목", "dptf_sub_nm": "세부계정", "trd_biz_no": "거래처코드", "shop_id": "매장ID", "dptf_content": "내용",
         "memo": "특이사항", "dptf_crg_st": "결제방식", "info": "비고"}
# 저장 칸 (DataWindow 갱신 칸 — 키·등록/수정 정보 제외)
TEXT_COLS = ("dptf_nm", "dptf_sub_nm", "trd_biz_no", "shop_id", "dptf_content", "memo", "dptf_crg_st", "info",
             "dptf_cret_usrid", "trd_id", "dpt_id", "live_yn", "s_id")
INT_COLS = ("dptf_cfm_day", "dptf_etax_day", "sort_no")
DATE_COLS = ("dptf_fm_dt", "dptf_to_dt")


def _s(v) -> str:
    return "" if v is None else str(v).strip()


def _err(line, msg):
    raise ValueError(f"{line} 라인: {msg}" if line else msg)


def _dddw(conn, h_id):
    from business.department_entry_db import fetch_codes, _shop_names
    c = fetch_codes(conn, h_id)
    return {"shop_id": _shop_names(conn, h_id), "dptf_cret_usrid": {u["ccu_id"]: u["ccu_nm"] for u in c["users"]},
            "trd_id": {t["trd_id"]: t["trd_nm"] for t in c["traders"]}}


def fetch_fixed(conn: pyodbc.Connection, h_id: str) -> dict:
    args = {"h_id": h_id}
    return {"dw": DW_FIXED, "args": args, "rows": retrieve(conn, DW_FIXED, args), "nested": {}, "dddw": _dddw(conn, h_id)}


def fetch_pick(conn: pyodbc.Connection, h_id: str) -> dict:
    """기안요청 고르기 창 — 사용·확정된 고정비 (PB w_department_entry_fix_rtv_pop)"""
    args = {"h_id": h_id}
    return {"dw": DW_PICK, "args": args, "rows": retrieve(conn, DW_PICK, args), "nested": {}, "dddw": _dddw(conn, h_id)}


def _int(ln, label, v):
    if v is None or _s(v) == "":
        return None
    try:
        return int(Decimal(_s(v).replace(",", "")))
    except (InvalidOperation, ValueError):
        _err(ln, f"{label}은(는) 숫자로 입력하세요.")


def _check_row(lk, r: dict, username: str) -> dict:
    """PB pb_2 (고정비 등록검증) 한 줄 — 채운 값을 넣은 새 dict (flag 'Y')"""
    r = dict(r)
    ln = r.get("_line") or ""
    if _s(r.get("live_yn")) != "Y":
        r["flag"] = "Y"
        return r
    d = lk.dept.get(_s(r.get("department_dpt_nm")))
    if not d:
        _err(ln, "부서 정보가 잘못 되었습니다. 부서명을 확인 하시기 바랍니다.")
    r["dpt_id"] = d
    t = lk.trader.get(_s(r.get("trd_biz_no")))
    if not t:
        _err(ln, "거래처 정보가 잘못 되었습니다. 사업자번호를 확인 하시기 바랍니다.")
    r["trd_id"] = t["trd_id"]
    r["trader_trd_nm"] = t["trd_nm"]
    shop = _s(r.get("shop_id")).upper()
    r["shop_id"] = shop
    if shop not in lk.shop:
        _err(ln, "매장 ID가 잘못 되었습니다. 확인 하시기 바랍니다.")
    r["s_id"] = lk.shop[shop]
    if not _s(r.get("dptf_cret_usrid")):
        r["dptf_cret_usrid"] = username
    if not _s(r.get("dptf_nm")):
        _err(ln, "계정과목을 입력하세요!")
    cfm = _int(ln, "정기 결제일", r.get("dptf_cfm_day"))
    if not cfm or cfm < 1:
        _err(ln, "결제요청일 값이 잘못되었습니다.")
    etax = _int(ln, "계산서 발행일", r.get("dptf_etax_day"))
    if not etax or etax < 1:
        _err(ln, "계산서발행일 값이 잘못되었습니다.")
    r["flag"] = "Y"
    return r


def verify(conn: pyodbc.Connection, h_id: str, rows: list, username: str) -> list:
    from business.department_entry_req_db import _Lookup
    lk = _Lookup(conn, h_id)
    return [_check_row(lk, r, username) for r in rows if _s(r.get("flag")) != "Y"]


def _vals(r: dict) -> dict:
    ln = r.get("_line")
    out = {c: (_s(r.get(c)) or None) for c in TEXT_COLS}
    for c, lb in zip(INT_COLS, ("정기 결제일", "계산서 발행일", "순서")):
        out[c] = _int(ln, lb, r.get(c))
        if out[c] is not None and not -32768 <= out[c] <= 32767:   # smallint (sys.columns)
            _err(ln, f"{lb} 값이 너무 큽니다.")
    for c in DATE_COLS:
        v = _s(r.get(c))[:10]
        out[c] = _conv_arg(v, "datetime") if v else None
    a = _s(r.get("dptf_amt")).replace(",", "")
    if a:
        try:
            out["dptf_amt"] = Decimal(a)
        except InvalidOperation:
            _err(ln, "금액은 숫자로 입력하세요.")
        if abs(out["dptf_amt"]) >= Decimal("1e15"):
            _err(ln, "금액이 너무 큽니다.")
    else:
        out["dptf_amt"] = None
    return out


def save(conn: pyodbc.Connection, h_id: str, rows: list, username: str, is_admin: bool) -> dict:
    """[저장] — rows = 새 줄(_new) + 고친 줄. 모두 검증된 줄이어야 함(PB ue_dw_validation), 서버가 다시 검증"""
    if not rows:
        raise ValueError("저장할 자료가 없습니다.")
    for r in rows:
        if _s(r.get("flag")) != "Y":
            _err(r.get("_line"), "검증 작업을 먼저 하세요.")
    from business.department_entry_req_db import _Lookup
    lk = _Lookup(conn, h_id)
    checked = [_check_row(lk, {**r, "flag": "N"}, username) for r in rows]
    for r in checked:
        check_varchar_bytes([(f"{r.get('_line')} 라인 {LABEL[c]}", r.get(c), n) for c, n in BYTES.items()])
    now = datetime.now().replace(microsecond=0)
    cur = conn.cursor()
    ins = upd = 0
    try:
        new_rows = [r for r in checked if r.get("_new")]
        if new_rows:
            cur.execute("SELECT ISNULL(MAX(dptf_no), 0) FROM department_fixed WITH(NOLOCK) WHERE h_id = ?", h_id)
            no = int(cur.fetchone()[0] or 0)
            for r in new_rows:
                no += 1
                v = _vals(r)
                v["dptf_usable_yn"] = ("Y" if _s(r.get("dptf_usable_yn")) == "Y" else "N") if is_admin else None
                cols = ["h_id", "dptf_no", "cret_usrid", "cret_dt"] + list(v)
                cur.execute(f"INSERT INTO department_fixed ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})",
                            h_id, no, username, now, *v.values())
                ins += 1
        for r in (x for x in checked if not x.get("_new")):
            v = _vals(r)
            if is_admin:   # 확정 칸 — 기안 관리자만 (PB dptf_usable_yn.protect)
                v["dptf_usable_yn"] = "Y" if _s(r.get("dptf_usable_yn")) == "Y" else "N"
            try:
                no = int(r.get("dptf_no"))
            except (TypeError, ValueError):
                _err(r.get("_line"), "고정비 번호 값 오류 — 다시 조회하세요.")
            sets = ", ".join(f"{c} = ?" for c in v)
            cur.execute(f"UPDATE department_fixed SET {sets}, mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND dptf_no = ?",
                        *v.values(), username, now, h_id, no)
            if cur.rowcount != 1:
                _err(r.get("_line"), "없는 고정비입니다. 다시 조회하세요.")
            upd += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}
