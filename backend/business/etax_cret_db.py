"""
etax_cret_db.py  –  전자계산서 관리 (경영관리 > 전자계산서 관리, 1차 #43)  [CCSFG 2026-11-16]
화면: frontend/src/EtaxCret.jsx · 라우터: etax_cret_router.py

PB 원본: w_etax_cret (ccBussiness_Etc.pbl) — 보이는 탭 둘(탭2 '매칭 등록' 복사본·탭4 '소모품 분석'은 PB 에서 숨김 → 옮기지 않음)
  공통: 본사 필수, 작성일자(월) dp_1 → 그달 1일 ~ 말일, 표 d_etax_excel_cret (ETAX_ENTRY, 키 h_id·etax_no)
  탭1 '매칭 등록' (dw_1)
    - [매칭정산](pb_1 · ue_settle): 화면에 보이는 계산서 줄(거르기 적용 후)과 그달 계산서 발행일이 있는 기안(d_etax_match_dept)을 짝짓는다
        0) 본사 거래처(TRADER s_id 'ALL')에서 계산서 사용 중지(etax_trd_yn 'N') 업체(사업자번호)의 계산서 → 사용 'N'
        ·  사용 'N' 이거나 사용자가 고친 줄인데 기안 전표번호가 빈 줄 → 전표번호·건수 지우고, 그 계산서에 붙어 있던 기안의 계산서 번호 0
        1) 1대1 귀속부서: 금액 = 결제금액 · 등록 매장명 = 매장 전자계산서 매장명 · 사업자번호 · 작성일자 = 계산서 발행일
        2) 1대1 매장정보: 위와 같고 매장명 대신 매장 메모(shop.memo)
        3) 다대1 귀속부서: 아직 안 붙은 기안을 (전자계산서 매장명, 사업자번호, 발행일) 로 합친 금액 = 계산서 금액
        4) 다대1 매장정보: (매장 메모, 사업자번호, 발행일) 로 합친 금액
        계산서에는 마지막 기안 전표번호(yyyymmdd+번호3자리)와 건수, 기안에는 계산서 번호(etax_no)
    - [저장](ue_save case 1): 매칭정산을 먼저 해야 함 — 고친 계산서(ETAX_ENTRY) + 바뀐 기안 계산서 번호(DEPARTMENT_ENTRY.etax_no)
  탭3 '계산서 등록' (dw_3, 입출금 관리자만 — PB open: sct.epse_admin_yn <> 'Y' 이면 탭 끔)
    - [엑셀등록](wf_excel_insert_all): 그달 자료를 다시 읽고, 엑셀(d_etax_excel 칸 순서) 한 줄씩 — 그달 자료만, 사업자번호·사업장명·등록 매장명 필수,
      결제유형 '면세'→F 그 밖→V, 증빙종류 '계산서'→C 그 밖→T, 승인번호가 같은 줄이 있으면 고침(기안 전표번호가 있는 줄은 건너뜀) 없으면 새 줄
    - [저장](ue_dw_validation case 3): 새 줄 = 본사 계산서 번호 최대 + 1 부터, 사용 'Y'
    - [삭제](ue_delete): 사용 'N' 줄 → 기안 전표번호가 없을 때만 지움(DELETE) / 사용 'Y' 줄 → 사용 'N' 으로 저장

웹에서 바꾼 점 (개발 이력 dev_history_data.py)
  - 다대1 매장정보(4): PB 는 그룹 번호 칸 하나를 두 번 써서, 앞 단계(3)에서 붙은 기안이 같은 번호를 갖고 있으면 다른 계산서로 다시 붙었다 → 단계별 번호를 따로 둠
  - 짝짓는 칸이 비어 있는 기안(매장 메모 없음 등)은 합치지 않고 건너뜀 (PB 는 거기서 정산이 멈춤)
  - 저장은 서버가 다시 확인: 계산서는 본사·그달 줄만, 기안 계산서 번호는 0 이거나 그 본사 계산서만
"""

import calendar
from datetime import datetime
from decimal import Decimal, InvalidOperation

import pyodbc

from common_db import check_varchar_bytes
from pbdw.pbdw_db import _conv_arg, retrieve

DW_LIST = "d_etax_excel_cret"
DW_DEPT = "d_etax_match_dept"

# ETAX_ENTRY varchar 바이트 (sys.columns 2026-11-16 확인) — 화면 maxBytes 와 같게
BYTES = {"etax_shop_nm": 100, "etax_cc_shop_nm": 100, "etax_minor_nm": 50, "etax_crg_nm": 10, "etax_apv_no": 50,
         "etax_contents": 100, "etax_mail": 50, "etax_input_st": 20, "etax_code": 20, "etax_trd_nm": 50, "etax_jnz_st": 20,
         "etax_cfm_no": 50, "etax_cfm_st": 10, "etax_cret_nm": 50, "dpte_bill_no": 15, "etax_trd_id": 10}
LABEL = {"etax_shop_nm": "사업장명", "etax_cc_shop_nm": "등록 매장명", "etax_minor_nm": "분류", "etax_crg_nm": "구분(영수/청구)",
         "etax_apv_no": "승인번호", "etax_contents": "품목", "etax_mail": "공급자 이메일", "etax_input_st": "입력 방법",
         "etax_code": "코드", "etax_trd_nm": "공급자명", "etax_jnz_st": "분개유형", "etax_cfm_no": "전표번호",
         "etax_cfm_st": "전표상태", "etax_cret_nm": "작성자", "dpte_bill_no": "기안 전표번호", "etax_trd_id": "사업자번호"}
# 표에서 고칠 수 있는 칸 (d_etax_excel_cret tabsequence)
EDIT_COLS = ("dpte_bill_no", "etax_cc_shop_nm", "etax_trd_id", "etax_apv_no", "etax_contents", "live_yn")
# 엑셀이 채우는 칸 (wf_excel_insert_all SetItem 순서)
EXCEL_TXT = ("etax_shop_nm", "etax_cc_shop_nm", "etax_evc_st", "etax_minor_nm", "etax_tax_st", "etax_crg_nm", "etax_apv_no",
             "etax_contents", "etax_mail", "etax_input_st", "etax_code", "etax_trd_nm", "etax_jnz_st", "etax_cfm_no",
             "etax_cfm_st", "etax_cret_nm", "etax_trd_id")
EXCEL_DT = ("etax_dt", "etax_isu_dt", "etax_trn_dt", "etax_cfm_dt")
EXCEL_AMT = ("etax_vos_amt", "etax_tax_amt", "etax_amt")
AMT_LABEL = {"etax_vos_amt": "공급가액", "etax_tax_amt": "부가세", "etax_amt": "합계"}


def _s(v) -> str:
    return "" if v is None else str(v).strip()


def _d10(v) -> str:
    return _s(v)[:10]


def _amt(v, label: str = "금액", line: str = ""):
    if v is None or _s(v) == "":
        return None
    try:
        return Decimal(_s(v).replace(",", ""))
    except InvalidOperation as e:
        raise ValueError(f"{line}{label}은(는) 숫자만 입력할 수 있습니다. ({v})") from e


def month_range(month: str) -> tuple:
    y, m = int(month[:4]), int(month[5:7])
    return f"{month}-01", f"{month}-{calendar.monthrange(y, m)[1]:02d}"


def fetch_list(conn: pyodbc.Connection, h_id: str, month: str) -> dict:
    """PB ue_retrieve — 그달 계산서 (본사 키 Seek, PB SQL 그대로)"""
    fm, to = month_range(month)
    args = {"h_id": h_id, "fm_bt": fm, "to_dt": to}
    return {"dw": DW_LIST, "args": args, "rows": retrieve(conn, DW_LIST, args), "nested": {}}


# ── 탭1 매칭정산 (PB ue_settle) ──────────────────────────────────────────
def settle(conn: pyodbc.Connection, h_id: str, month: str, rows: list) -> dict:
    """rows: 화면에 보이는 계산서 줄 [{etax_no, etax_amt, etax_cc_shop_nm, etax_trd_id, etax_dt, live_yn, dpte_bill_no, etax_dpte_cnt, _dirty}]
    → {changes: {etax_no: {dpte_bill_no, etax_dpte_cnt, live_yn}}, dept: [{dpte_dt, dpte_no, etax_no}]}  (저장은 하지 않음)"""
    if not rows:
        raise ValueError("전자 계산서 자료가 없습니다")             # PB f_msg(201)
    fm, to = month_range(month)
    d_rows = retrieve(conn, DW_DEPT, {"h_id": h_id, "fm_dt": fm, "to_dt": to})
    if not d_rows:
        raise ValueError("기안 확정 자료가 없습니다.")
    cur = conn.cursor()
    cur.execute("""SELECT trd_biz_no FROM trader WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = 'ALL' AND etax_trd_yn = 'N' AND trd_biz_no IS NOT NULL""", h_id)
    stop_biz = {_s(r[0]) for r in cur.fetchall()}            # PB dw_1_trd.find("etax_trd_yn = 'N' and trd_biz_no = …")

    E = []
    for r in rows:
        E.append({"no": int(r.get("etax_no")), "amt": _amt(r.get("etax_amt")), "shop": _s(r.get("etax_cc_shop_nm")),
                  "biz": _s(r.get("etax_trd_id")), "dt": _d10(r.get("etax_dt")), "live": _s(r.get("live_yn")),
                  "bill": _s(r.get("dpte_bill_no")), "cnt": int(r.get("etax_dpte_cnt") or 0), "dirty": bool(r.get("_dirty"))})
    orig = {e["no"]: (e["bill"], e["cnt"], e["live"]) for e in E}
    D = []
    for d in d_rows:
        D.append({"dt": _d10(d.get("dpte_dt")), "no": int(d.get("dpte_no")), "bill": _s(d.get("bill_no")),
                  "amt": _amt(d.get("dpte_notice_amt")), "eshop": _s(d.get("etax_shop_nm")), "memo": _s(d.get("shop_memo")),
                  "biz": _s(d.get("trd_biz_no")), "edt": _s(d.get("ls_etax_dt")), "etax": int(d.get("etax_no") or 0),
                  "dead": False, "g1": 0, "g2": 0})
    d_orig = {(d["dt"], d["no"]): d["etax"] for d in D}

    # 0)·1)·2) 사용 중지 업체 · 지우기 · 1대1
    for e in E:
        if e["biz"] in stop_biz:
            e["live"] = "N"
            continue
        if e["live"] == "N" or (e["dirty"] and e["bill"] == ""):
            e["bill"], e["cnt"] = "", 0
            for d in D:
                if d["etax"] == e["no"]:
                    d["etax"], d["dead"] = 0, True
        if e["live"] != "Y":
            continue
        for key in ("eshop", "memo"):                         # 귀속부서 → 매장정보
            if key == "memo" and e["bill"] != "":
                break
            hit = next((d for d in D if d["amt"] == e["amt"] and d[key] == e["shop"] and d["biz"] == e["biz"] and d["edt"] == e["dt"]), None)
            if hit:
                e["bill"], e["cnt"] = hit["bill"], 1
                hit["etax"] = e["no"]

    # 3)·4) 다대1 — 안 붙은 기안을 묶어 합친 금액으로
    for key, g in (("eshop", "g1"), ("memo", "g2")):
        groups, sums = {}, []
        for d in D:
            if d["etax"] != 0 or not d["edt"] or d["dead"] or not d[key] or not d["biz"]:
                continue
            k = (d[key], d["biz"], d["edt"])
            if k not in groups:
                groups[k] = len(sums) + 1
                sums.append(Decimal(0))
            sums[groups[k] - 1] += d["amt"] or Decimal(0)
            d[g] = groups[k]
        for e in E:
            if e["bill"] != "" or e["live"] == "N":
                continue
            gno = groups.get((e["shop"], e["biz"], e["dt"]))
            if not gno or e["amt"] is None or sums[gno - 1] != e["amt"]:
                continue
            n = 0
            for d in D:
                if d[g] != gno:
                    continue
                d["etax"] = e["no"]
                e["bill"] = d["bill"]
                n += 1
                e["cnt"] = n

    changes = {str(e["no"]): {"dpte_bill_no": e["bill"], "etax_dpte_cnt": e["cnt"], "live_yn": e["live"]}
               for e in E if orig[e["no"]] != (e["bill"], e["cnt"], e["live"])}
    dept = [{"dpte_dt": d["dt"], "dpte_no": d["no"], "etax_no": d["etax"]} for d in D if d_orig[(d["dt"], d["no"])] != d["etax"]]
    return {"changes": changes, "dept": dept}


def _err(line, msg):
    raise ValueError(f"{line}{msg}" if line else msg)


def save_match(conn: pyodbc.Connection, h_id: str, month: str, rows: list, dept: list, username: str) -> dict:
    """탭1 [저장] — rows: 고친 계산서 [{etax_no, dpte_bill_no, etax_dpte_cnt, live_yn, etax_cc_shop_nm, etax_trd_id, etax_apv_no, etax_contents, _line}]
    dept: [{dpte_dt, dpte_no, etax_no}] (매칭정산 결과)"""
    if not rows and not dept:
        raise ValueError("저장할 자료가 없습니다.")                # PB f_msg(207)
    fm, to = month_range(month)
    fm_d, to_d = _conv_arg(fm, "datetime"), _conv_arg(to, "datetime")
    now = datetime.now().replace(microsecond=0)
    for r in rows:
        ln = r.get("_line") or ""
        check_varchar_bytes([(f"{ln}{LABEL[c]}", _s(r.get(c)), BYTES[c]) for c in EDIT_COLS if c in BYTES])
        if _s(r.get("live_yn")) not in ("Y", "N"):
            _err(ln, "사용 값 오류")
        if not _s(r.get("etax_cc_shop_nm")):
            _err(ln, "등록 매장명을 입력하시기 바랍니다.")
    cur = conn.cursor()
    n_e = n_d = 0
    try:
        for r in rows:
            ln = r.get("_line") or ""
            cur.execute("""UPDATE etax_entry SET dpte_bill_no = ?, etax_dpte_cnt = ?, live_yn = ?, etax_cc_shop_nm = ?, etax_trd_id = ?,
                                  etax_apv_no = ?, etax_contents = ?, mod_usrid = ?, mod_dt = ?
                            WHERE h_id = ? AND etax_no = ? AND etax_dt BETWEEN ? AND ?""",
                        _s(r.get("dpte_bill_no")), int(r.get("etax_dpte_cnt") or 0), _s(r.get("live_yn")), _s(r.get("etax_cc_shop_nm")),
                        _s(r.get("etax_trd_id")) or None, _s(r.get("etax_apv_no")) or None, _s(r.get("etax_contents")),
                        username, now, h_id, int(r.get("etax_no")), fm_d, to_d)
            if cur.rowcount != 1:
                _err(ln, "없는 계산서입니다. 다시 조회하세요.")
            n_e += 1
        for d in dept:
            etax_no = int(d.get("etax_no") or 0)
            if etax_no:
                cur.execute("SELECT 1 FROM etax_entry WITH(NOLOCK) WHERE h_id = ? AND etax_no = ?", h_id, etax_no)
                if not cur.fetchone():
                    raise ValueError(f"없는 계산서 번호입니다. ({etax_no}) 매칭정산을 다시 하세요.")
            cur.execute("UPDATE department_entry SET etax_no = ? WHERE h_id = ? AND dpte_dt = ? AND dpte_no = ?",
                        etax_no, h_id, _conv_arg(_d10(d.get("dpte_dt")), "datetime"), int(d.get("dpte_no")))
            if cur.rowcount != 1:
                raise ValueError(f"없는 기안입니다. ({_d10(d.get('dpte_dt'))} {d.get('dpte_no')}) 다시 조회하세요.")
            n_d += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"etax": n_e, "dept": n_d}


# ── 탭3 계산서 등록 ─────────────────────────────────────────────────────
def excel_apply(conn: pyodbc.Connection, h_id: str, month: str, xrows: list) -> dict:
    """PB wf_excel_insert_all — 그달 자료를 다시 읽고 엑셀 줄을 고침/새 줄로 반영한 표를 돌려준다 (저장은 [저장])
    xrows: [{d_etax_excel 칸…, _line}] (날짜는 화면이 'YYYY-MM-DD' 로)"""
    base = fetch_list(conn, h_id, month)
    rows = base["rows"]
    n = 0
    for x in xrows:
        n += 1
        ln = f"{x.get('_line') or n}라인"
        v = {c: _s(x.get(c)) for c in EXCEL_TXT}
        v["etax_trd_id"] = v["etax_trd_id"].replace("-", "").strip()
        for c in EXCEL_DT:
            v[c] = _d10(x.get(c)) or None
        for c in EXCEL_AMT:
            v[c] = _amt(x.get(c), AMT_LABEL[c], f"{ln}의 ")
            v[c] = float(v[c]) if v[c] is not None else None
        if (v["etax_dt"] or "")[:7] != month:
            raise ValueError(f"{month}월의 자료만 등록 가능합니다.({ln} {(v['etax_dt'] or '')[:7]})")
        if not v["etax_trd_id"]:
            raise ValueError(f"{ln}의 사업자번호를 입력하시기 바랍니다. 사업자번호 필수값 입니다.")
        if not v["etax_shop_nm"]:
            raise ValueError(f"{ln}의 사업장명을 입력하시기 바랍니다. 사업장명은 필수값 입니다.")
        if not v["etax_cc_shop_nm"]:
            raise ValueError(f"{ln}의 사업장명을 입력하시기 바랍니다. 사업장명은 필수값 입니다.")   # PB 문구 그대로(등록 매장명 칸)
        v["etax_tax_st"] = "F" if v["etax_tax_st"] == "면세" else "V"
        v["etax_evc_st"] = "C" if v["etax_evc_st"] == "계산서" else "T"
        v["s_id"], v["shop_id"] = "ALL", "ALL"
        hit = next((r for r in rows if _s(r.get("etax_apv_no")) == v["etax_apv_no"]), None)
        if hit:
            if _s(hit.get("dpte_bill_no")):
                continue                                       # 매칭된 계산서는 고치지 않음
            if any(_s(hit.get(k)) != _s(val) and not (k in EXCEL_DT and _d10(hit.get(k)) == _s(val))
                   and not (k in EXCEL_AMT and hit.get(k) is not None and val is not None and float(hit.get(k)) == val)
                   for k, val in v.items()):
                hit.update(v)
                hit["_dirty"] = True
                hit["_excel"] = True                           # 엑셀이 고친 줄 — 저장 때 엑셀 칸 전부
        else:
            rows.append({**v, "h_id": h_id, "etax_no": None, "live_yn": "Y", "dpte_bill_no": "", "etax_dpte_cnt": 0, "_new": True})
    return {**base, "rows": rows, "count": n}


def _reg_values(r: dict, ln: str) -> dict:
    v = {c: _s(r.get(c)) for c in EXCEL_TXT}
    check_varchar_bytes([(f"{ln}{LABEL[c]}", v[c], BYTES[c]) for c in EXCEL_TXT if c in BYTES])
    for c in EXCEL_DT:
        s = _d10(r.get(c))
        v[c] = _conv_arg(s, "datetime") if s else None
    for c in EXCEL_AMT:
        v[c] = _amt(r.get(c), AMT_LABEL[c], ln)
    if not v["etax_dt"]:
        _err(ln, "작성일자가 없습니다.")
    if not v["etax_shop_nm"] or not v["etax_cc_shop_nm"]:
        _err(ln, "사업장명을 입력하시기 바랍니다. 사업장명은 필수값 입니다.")
    if (v["etax_tax_st"] and v["etax_tax_st"] not in ("F", "V")) or (v["etax_evc_st"] and v["etax_evc_st"] not in ("C", "T")):
        _err(ln, "결제유형·증빙종류 값 오류")              # 예전 계산서는 비어 있을 수 있다(칸 NULL 허용)
    live = _s(r.get("live_yn")) or "Y"
    if live not in ("Y", "N"):
        _err(ln, "사용 값 오류")
    v["live_yn"] = live
    for c in ("etax_minor_nm", "etax_crg_nm", "etax_apv_no", "etax_mail", "etax_input_st", "etax_code", "etax_trd_nm",
              "etax_jnz_st", "etax_cfm_no", "etax_cfm_st", "etax_cret_nm", "etax_trd_id", "etax_tax_st", "etax_evc_st"):
        v[c] = v[c] or None                                     # 빈 칸은 NULL (PB 와 같게)
    return v


USER_COLS = ("etax_cc_shop_nm", "etax_trd_id", "etax_apv_no", "etax_contents", "live_yn")   # 계산서 등록 탭에서 표로 고치는 칸


def _user_values(r: dict, ln: str) -> dict:
    v = {c: _s(r.get(c)) for c in USER_COLS}
    check_varchar_bytes([(f"{ln}{LABEL[c]}", v[c], BYTES[c]) for c in USER_COLS if c in BYTES])
    if not v["etax_cc_shop_nm"]:
        _err(ln, "등록 매장명을 입력하시기 바랍니다.")
    if v["live_yn"] not in ("Y", "N"):
        _err(ln, "사용 값 오류")
    v["etax_trd_id"] = v["etax_trd_id"] or None
    v["etax_apv_no"] = v["etax_apv_no"] or None
    return v


def save_reg(conn: pyodbc.Connection, h_id: str, month: str, rows: list, username: str) -> dict:
    """탭3 [저장] — rows: 새 줄(_new) · 엑셀이 고친 줄(_excel) · 표에서 고친 줄. 새 줄 번호 = 본사 최대 + 1 부터 (PB ue_dw_validation)
    [2026-11-16 통합 점검] 표에서만 고친 줄은 고칠 수 있는 칸만 UPDATE — 엑셀 칸을 화면 값으로 다시 쓰면 날짜의 시각이 잘리고
    예전 계산서(결제유형·증빙종류 빈 줄)가 저장되지 않았다"""
    if not rows:
        raise ValueError("저장할 자료가 없습니다.")
    fm, to = month_range(month)
    fm_d, to_d = _conv_arg(fm, "datetime"), _conv_arg(to, "datetime")
    now = datetime.now().replace(microsecond=0)
    vals = []
    for i, r in enumerate(rows, 1):
        ln = f"{r.get('_line') or i}라인 "
        if r.get("_new") or r.get("_excel"):
            v = _reg_values(r, ln)
            if not (fm_d <= v["etax_dt"] <= to_d):
                _err(ln, f"{month}월의 자료만 등록 가능합니다.")
        else:
            v = _user_values(r, ln)
        vals.append((r, v, ln))
    cur = conn.cursor()
    cur.execute("SELECT ISNULL(MAX(etax_no), 0) + 1 FROM etax_entry WITH(NOLOCK) WHERE h_id = ?", h_id)
    next_no = int(cur.fetchone()[0])
    ins = upd = 0
    cols = ("etax_dt",) + EXCEL_DT[1:] + EXCEL_AMT + EXCEL_TXT
    try:
        for r, v, ln in vals:
            if r.get("_new"):
                cur.execute(f"""INSERT INTO etax_entry (h_id, s_id, shop_id, etax_no, {', '.join(cols)}, live_yn, cret_usrid, cret_dt)
                                VALUES (?, 'ALL', 'ALL', ?, {', '.join('?' * len(cols))}, ?, ?, ?)""",
                            h_id, next_no, *[v[c] for c in cols], v["live_yn"], username, now)
                next_no += 1
                ins += 1
            elif not r.get("_excel"):
                cur.execute(f"""UPDATE etax_entry SET {', '.join(f'{c} = ?' for c in USER_COLS)}, mod_usrid = ?, mod_dt = ?
                                 WHERE h_id = ? AND etax_no = ? AND etax_dt BETWEEN ? AND ?""",
                            *[v[c] for c in USER_COLS], username, now, h_id, int(r.get("etax_no")), fm_d, to_d)
                if cur.rowcount != 1:
                    _err(ln, "없는 계산서입니다. 다시 조회하세요.")
                upd += 1
            else:
                cur.execute(f"""UPDATE etax_entry SET s_id = 'ALL', shop_id = 'ALL', {', '.join(f'{c} = ?' for c in cols)},
                                       live_yn = ?, mod_usrid = ?, mod_dt = ?
                                 WHERE h_id = ? AND etax_no = ? AND etax_dt BETWEEN ? AND ?""",
                            *[v[c] for c in cols], v["live_yn"], username, now, h_id, int(r.get("etax_no")), fm_d, to_d)
                if cur.rowcount != 1:
                    _err(ln, "없는 계산서입니다. 다시 조회하세요.")
                upd += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}


def delete_reg(conn: pyodbc.Connection, h_id: str, etax_no: int, live_now: str, username: str) -> dict:
    """탭3 [삭제] (PB ue_delete) — 지금 사용 'N' 인 줄은 기안 전표번호(DB 값)가 없을 때만 지우고, 사용 'Y' 줄은 사용 'N' 으로"""
    cur = conn.cursor()
    cur.execute("SELECT ISNULL(dpte_bill_no, '') FROM etax_entry WITH(NOLOCK) WHERE h_id = ? AND etax_no = ?", h_id, etax_no)
    row = cur.fetchone()
    if not row:
        raise ValueError("없는 계산서입니다. 다시 조회하세요.")
    try:
        if live_now == "N":
            if _s(row[0]):
                raise ValueError("기안 전표번호가 존재하면 계산서 삭제가 불가합니다.\n(기안 미 매칭 자료만 삭제 가능)")
            cur.execute("DELETE FROM etax_entry WHERE h_id = ? AND etax_no = ?", h_id, etax_no)
            kind = "deleted"
        else:
            cur.execute("UPDATE etax_entry SET live_yn = 'N', mod_usrid = ?, mod_dt = ? WHERE h_id = ? AND etax_no = ?",
                        username, datetime.now().replace(microsecond=0), h_id, etax_no)
            kind = "unused"
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"result": kind}
