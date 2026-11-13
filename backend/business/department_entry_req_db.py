"""
department_entry_req_db.py  –  기안 관리 > 기안 요청 탭 (조회·검증·저장)  [CCSFG #42 2단계]

PB 원본: w_department_entry_cret tabpage_2
  - 일반(rb_6): d_department_entry_cret (dpte_st='D') / 입출금(미검증)(rb_7): d_department_entry_cret_expense (dpte_st='E', 불러오면 검증 'N')
  - [검증](pb_5): 일반 = ue_confirm, 입출금 = ue_confirm_epse — 검증 안 된 줄만 확인하고 빈 값(업체·부서·브랜드·계정과목 번호 등)을 채운다
  - [저장](ue_save · ue_dw_validation): 검증 안 된 줄이 있으면 막음, 새 줄 = 오늘 날짜 + 그날 본사 최대 번호 + 1
  - 사용 해제(live_yn='N')한 입출금(E)·수발주(O) 기안은 연결된 입출금(EXPENSE_ENTRY)·수발주 입금(SORDER_DEPOSIT)의 기안 번호를 지움 (wf_delete_bill)
  - 저장된 줄 삭제 불가(사용 체크 해제) — 화면에서 새 줄만 지운다 (ue_delete)

웹에서 바꾼 점 (결과 같음)
- 검증·저장 모두 서버가 DB 값으로 다시 확인한다 (화면 값 조작으로 확정된 기안을 고치지 못하게) — 회계·자금 확정 줄은 UPDATE 조건으로도 막음
- 입출금·수발주 연결 해제: PB 는 (본사, 기안 번호) 로 UPDATE → 본사 범위를 잠그며 훑음. 웹은 잠금 없이(NOLOCK) 키를 찾은 뒤 기본 키로만 UPDATE
- 사용 해제(N) 줄은 거래처가 맞지 않아도 그대로 통과 (PB 는 '전표를 삭제 하시겠습니까?' 를 물은 뒤 통과)
"""

from datetime import datetime
from decimal import Decimal, InvalidOperation

import pyodbc

from common_db import check_varchar_bytes
from pbdw.pbdw_db import _conv_arg, retrieve

DW_REQ = {"normal": "d_department_entry_cret", "expense": "d_department_entry_cret_expense"}
CRG_DAYS = ("10", "25", "32", "1")   # 정기결제일 1 비정기 · 10일 · 25일 · 32 말일 (PB ue_confirm)

# DEPARTMENT_ENTRY varchar 바이트 (sys.columns 2026-11-05 확인) — 화면 maxBytes 와 같게
BYTES = {"dpte_nm": 100, "dpte_sub_nm": 100, "dpte_content": 1000, "dpte_crg_st": 50, "memo": 200, "info": 200,
         "trd_crg_dt": 3, "dpte_mst_trd_biz_no": 15, "shop_id": 10, "epse_bank_nm": 50, "epse_anum": 50,
         "epse_bank_onr_nm": 50, "epse_trd_biz_no": 15, "epse_trd_nm": 50}
LABEL = {"dpte_nm": "계정과목", "dpte_sub_nm": "세부계정", "dpte_content": "내용", "dpte_crg_st": "결제방식", "memo": "기안문서번호",
         "info": "정보", "trd_crg_dt": "정기결제", "dpte_mst_trd_biz_no": "거래처ID", "shop_id": "귀속부서(매장)",
         "epse_bank_nm": "입출금 은행명", "epse_anum": "입출금 계좌번호", "epse_bank_onr_nm": "입출금 예금주",
         "epse_trd_biz_no": "입출금 사업자", "epse_trd_nm": "입출금 업체명"}
# 저장 칸 (DataWindow 수정 가능 + 검증이 채우는 칸) — dbname 기준
SAVE_COLS = ("dpte_cfm_dt", "shop_id", "dpte_nm", "dpte_sub_nm", "dpte_mst_trd_biz_no", "dpte_crg_st", "dpte_notice_amt",
             "dpte_content", "memo", "etax_dt", "trd_crg_dt", "dpte_st", "live_yn", "dpt_id", "trd_id", "s_id",
             "dpte_cret_usrid", "dd_no", "epse_bank_nm", "epse_anum", "epse_bank_onr_nm", "epse_trd_biz_no", "epse_trd_nm")
SRC = {"etax_dt": "department_entry_etax_dt"}   # 화면 칸 이름이 다른 것


def _s(v) -> str:
    return "" if v is None else str(v).strip()


def fetch_req(conn: pyodbc.Connection, h_id: str, fm_dt: str, to_dt: str, kind: str) -> dict:
    from business.department_entry_db import fetch_codes, _shop_names
    dw = DW_REQ[kind]
    args = {"h_id": h_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = retrieve(conn, dw, args)
    if kind == "expense":
        for r in rows:
            r["flag"] = "N"   # PB rb_7.clicked — 불러오면 모두 미검증
    users = {u["ccu_id"]: u["ccu_nm"] for u in fetch_codes(conn, h_id)["users"]}
    return {"dw": dw, "args": args, "rows": rows, "nested": {},
            "dddw": {"shop_id": _shop_names(conn, h_id), "dpte_cret_usrid": users}}


class _Lookup:
    """PB 검증이 쓰는 목록 (dw_2_1 업체 · dw_2_2 부서 · dw_2_3 매장 · lds_dd 계정과목) — 한 번만 읽는다"""

    def __init__(self, conn, h_id):
        cur = conn.cursor()
        # d_trader_cret(h_id, 'ALL', 'A') + find("s_id = 'ALL' and trd_biz_no = …") — 사용 여부 상관없이, 같은 번호면 업체ID 작은 것
        cur.execute("""SELECT trd_id, trd_biz_no, trd_nm, trd_bank_nm, trd_anum, trd_bank_onr_nm FROM trader WITH(NOLOCK)
                        WHERE h_id = ? AND s_id = 'ALL' ORDER BY trd_id""", h_id)
        self.trader = {}
        for r in cur.fetchall():
            self.trader.setdefault(_s(r[1]), {"trd_id": _s(r[0]), "trd_biz_no": _s(r[1]), "trd_nm": _s(r[2]),
                                              "trd_bank_nm": _s(r[3]), "trd_anum": _s(r[4]), "trd_bank_onr_nm": _s(r[5])})
        cur.execute("SELECT dpt_id, dpt_nm FROM department WITH(NOLOCK) WHERE h_id = ? ORDER BY dpt_id", h_id)
        self.dept = {}
        for r in cur.fetchall():
            self.dept.setdefault(_s(r[1]), _s(r[0]))
        # d_shop_cret(h_id, '', '', 'ALL', 'Y') — 본사 전체 매장
        cur.execute("SELECT shop_id, s_id FROM shop WITH(NOLOCK) WHERE h_id = ? ORDER BY s_id, shop_id", h_id)
        self.shop = {}
        for r in cur.fetchall():
            self.shop.setdefault(_s(r[0]), _s(r[1]))
        cur.execute("SELECT dd_no, dd_nm FROM department_draft WITH(NOLOCK) WHERE h_id = ? ORDER BY dd_no", h_id)
        self.dd = {}
        for r in cur.fetchall():
            self.dd.setdefault(_s(r[1]), r[0])


def _err(line, msg):
    raise ValueError(f"{line} 라인: {msg}" if line else msg)


def _check_row(lk: _Lookup, kind: str, r: dict, username: str) -> dict:
    """PB ue_confirm / ue_confirm_epse 한 줄 — 채운 값을 넣은 새 dict (flag 'Y'). 틀리면 ValueError"""
    r = dict(r)
    ln = r.get("_line") or ""
    if _s(r.get("dpte_cfm_yn")) == "Y":
        _err(ln, "회계 확정된 내역은 수정할 수 없습니다.")
    if _s(r.get("dpte_crg_yn")) == "Y":
        _err(ln, "자금 확정된 내역은 수정할 수 없습니다.")
    if kind == "expense":
        if _s(r.get("live_yn")) == "N":
            r["flag"] = "Y"
            return r
        if not _s(r.get("dpte_crg_st")):
            _err(ln, "결제방식은 반드시 입력해야 합니다.")
    elif not _s(r.get("dpte_mst_trd_biz_no")):
        _err(ln, "거래처 정보가 없습니다.")
    if not _s(r.get("department_entry_etax_dt")):
        _err(ln, "계산서 발행일을 입력하세요!")
    crg = _s(r.get("trd_crg_dt"))
    if not crg:
        _err(ln, "정기결제일을 입력하세요!")
    if crg not in CRG_DAYS:
        _err(ln, "정기결제일은 1(비정기),10(10일),25(25일),32(말일)로 정기결제를 입력하여 주시기 바랍니다.")
    r["trd_crg_dt"] = crg
    if not _s(r.get("dpte_mst_trd_nm")):
        mst = _s(r.get("dpte_mst_trd_biz_no"))
        if kind == "expense":
            mst = mst.replace("-", "")
        t = lk.trader.get(mst)
        if t:
            r["dpte_mst_trd_nm"] = t["trd_nm"]
        elif kind != "expense":
            if _s(r.get("live_yn")) == "N":   # PB: '전표를 삭제 하시겠습니까?' 후 통과 — 사용 해제 줄
                r["flag"] = "Y"
                return r
            _err(ln, "거래처 정보가 잘못 되었습니다. ID를 확인 하시기 바랍니다.")
    if kind == "expense":
        # 입출금은 송금처 검증 없음 — 입출금 사업자번호로 업체ID (PB 2022-05-17)
        r["trd_id"] = _s(r.get("epse_trd_biz_no")).replace("-", "")[:10]
    else:
        biz = _s(r.get("trader_trd_biz_no")) or _s(r.get("dpte_mst_trd_biz_no"))
        t = lk.trader.get(biz)
        if not t:
            _err(ln, "거래처(송금처) 정보가 잘못 되었습니다. ID를 확인 하시기 바랍니다.")
        r.update({"trd_id": t["trd_id"], "trader_trd_nm": t["trd_nm"], "trader_trd_bank_nm": t["trd_bank_nm"],
                  "trader_trd_anum": t["trd_anum"], "trader_trd_bank_onr_nm": t["trd_bank_onr_nm"], "trader_trd_biz_no": t["trd_biz_no"]})
    if not _s(r.get("dpt_id")):
        d = lk.dept.get(_s(r.get("department_dpt_nm")))
        if not d:
            _err(ln, "부서 정보가 잘못 되었습니다. 부서명을 확인 하시기 바랍니다.")
        r["dpt_id"] = d
    shop = _s(r.get("shop_id")).upper()
    r["shop_id"] = shop
    if shop not in lk.shop:
        _err(ln, "매장 ID가 잘못 되었습니다. 확인 하시기 바랍니다.")
    r["s_id"] = lk.shop[shop]
    if not _s(r.get("dpte_cret_usrid")):
        r["dpte_cret_usrid"] = username
    nm = _s(r.get("dpte_nm"))
    if not nm:
        _err(ln, "계정과목을 입력하세요!")
    if nm not in lk.dd:
        _err(ln, "계정과목이 잘못 되었습니다.")
    r["dd_no"] = lk.dd[nm]
    if not _s(r.get("dpte_cfm_dt")):
        _err(ln, "결제요청일을 입력하세요!")
    r["flag"] = "Y"
    if kind == "expense":
        r["dpte_st"] = "D"
    return r


def verify(conn: pyodbc.Connection, h_id: str, kind: str, rows: list, username: str) -> list:
    """[검증] — 검증 안 된 줄(flag 'Y' 아님)만 확인·채움. 반환: 고친 줄 목록 (_uid 그대로)"""
    lk = _Lookup(conn, h_id)
    return [_check_row(lk, kind, r, username) for r in rows if _s(r.get("flag")) != "Y"]


def _amount(ln, v):
    if v is None or _s(v) == "":
        return None
    try:
        d = Decimal(_s(v).replace(",", ""))
    except InvalidOperation:
        _err(ln, "결제금액은 숫자로 입력하세요.")
    if abs(d) >= Decimal("1e15"):
        _err(ln, "결제금액이 너무 큽니다.")
    return d


def _vals(r: dict) -> dict:
    out = {}
    for c in SAVE_COLS:
        v = r.get(SRC.get(c, c))
        if c in ("dpte_cfm_dt", "etax_dt"):
            v = _conv_arg(_s(v)[:10], "datetime") if _s(v) else None
        elif c == "dpte_notice_amt":
            v = _amount(r.get("_line"), v)
        elif c == "dd_no":
            v = None if v in (None, "") else int(v)
        else:
            v = None if v is None else _s(v)
        out[c] = v
    # 고정비에서 만든 기안(등록 방법 F, PB ue_fix_cret) — 고정비 번호·고정비 줄 구분(복사 줄 0.1 단위). 칸이 온 줄만 (다른 줄 값 지우지 않게)
    for c in ("dptf_no", "dptf_no_dec"):
        if c in r:
            v = _s(r.get(c))
            try:
                out[c] = None if v == "" else (int(Decimal(v)) if c == "dptf_no" else Decimal(v).quantize(Decimal("0.1")))
            except InvalidOperation:
                _err(r.get("_line"), "고정비 번호 값 오류")
    return out


def _unlink(cur, h_id: str, bill_no: str, table: str, dt_col: str, no_col: str):
    """사용 해제한 입출금·수발주 기안 — 연결 쪽 기안 번호 지움 (PB wf_delete_bill). 잠금 없이 키를 찾고 기본 키로만 UPDATE"""
    cur.execute(f"SELECT h_id, s_id, shop_id, {dt_col}, {no_col} FROM {table} WITH(NOLOCK) WHERE h_id = ? AND dpte_bill_no = ?",
                h_id, bill_no)
    for k in cur.fetchall():
        cur.execute(f"UPDATE {table} SET dpte_bill_no = '' WHERE h_id = ? AND s_id = ? AND shop_id = ? AND {dt_col} = ? AND {no_col} = ?",
                    *k)


def save(conn: pyodbc.Connection, h_id: str, kind: str, rows: list, username: str) -> dict:
    """[저장] — rows = 새 줄(_new) + 고친 줄. 모두 검증된 줄이어야 하고(PB ue_dw_validation), 서버가 다시 검증한다"""
    if not rows:
        raise ValueError("저장할 자료가 없습니다.")
    for r in rows:
        if _s(r.get("flag")) != "Y":
            _err(r.get("_line"), "검증 작업을 먼저 하세요.")
    lk = _Lookup(conn, h_id)
    checked = [_check_row(lk, kind, {**r, "flag": "N"}, username) for r in rows]
    for r in checked:
        ln = r.get("_line")
        check_varchar_bytes([(f"{ln} 라인 {LABEL[c]}", r.get(c), n) for c, n in BYTES.items()])
    now = datetime.now().replace(microsecond=0)
    today = datetime(now.year, now.month, now.day)
    cur = conn.cursor()
    ins = upd = 0
    try:
        new_rows = [r for r in checked if r.get("_new")]
        if new_rows:
            cur.execute("SELECT ISNULL(MAX(dpte_no), 0) FROM department_entry WITH(NOLOCK) WHERE h_id = ? AND dpte_dt = ?", h_id, today)
            no = int(cur.fetchone()[0] or 0)
            for r in new_rows:
                no += 1
                v = _vals(r)
                v.update({"live_yn": "Y", "dpte_st": "D"})   # PB 새 줄: live_yn 'Y', dpte_st 'D'
                cols = ["h_id", "dpte_dt", "dpte_no", "cret_usrid", "cret_dt", "dpte_cret_st"] + list(v)
                vals = [h_id, today, no, username, now, _s(r.get("dpte_cret_st"))] + list(v.values())
                cur.execute(f"INSERT INTO department_entry ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})", *vals)
                ins += 1
        for r in (x for x in checked if not x.get("_new")):
            v = _vals(r)
            sets = ", ".join(f"{c} = ?" for c in v)
            cur.execute(f"""UPDATE department_entry SET {sets}, mod_usrid = ?, mod_dt = ?
                             WHERE h_id = ? AND dpte_dt = ? AND dpte_no = ?
                               AND ISNULL(dpte_cfm_yn, 'N') <> 'Y' AND ISNULL(dpte_crg_yn, 'N') <> 'Y'""",
                        *v.values(), username, now, h_id, _conv_arg(_s(r.get("dpte_dt"))[:10], "datetime"), int(r.get("dpte_no")))
            if cur.rowcount != 1:
                _err(r.get("_line"), "회계·자금 확정되었거나 없는 기안이라 고칠 수 없습니다. 다시 조회하세요.")
            upd += 1
            if v["live_yn"] == "N" and _s(r.get("dpte_cret_st")) in ("E", "O"):
                bill = _s(r.get("bill_no"))
                if _s(r.get("dpte_cret_st")) == "E":
                    _unlink(cur, h_id, bill, "expense_entry", "bsn_dt", "eps_no")
                else:
                    _unlink(cur, h_id, bill, "sorder_deposit", "sod_dt", "sod_no")
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}


# ── 기안 확정 탭 (3단계, PB tabpage_3 · d_department_entry_cfm_cret) ──
# 저장 칸 = DataWindow 갱신 칸 그대로: 회계(dpte_cfm_yn)·자금(dpte_crg_yn)·계산서 발행일(etax_dt) + 회계/자금 등록자·시각
# PB itemchanged: 회계·자금 칸을 바꾸면 그 등록자·시각 = 로그인 아이디·지금 / 권한(selectionchanged): 자금 = 기안 관리자, 회계 = 입출금 관리자
DW_CFM = "d_department_entry_cfm_cret"


def fetch_cfm(conn: pyodbc.Connection, h_id: str, fm_dt: str, to_dt: str) -> dict:
    from business.department_entry_db import fetch_codes, _shop_names
    args = {"h_id": h_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = retrieve(conn, DW_CFM, args)
    users = {u["ccu_id"]: u["ccu_nm"] for u in fetch_codes(conn, h_id)["users"]}
    return {"dw": DW_CFM, "args": args, "rows": rows, "nested": {},
            "dddw": {"shop_id": _shop_names(conn, h_id), "dpte_cret_usrid": users}}


def save_cfm(conn: pyodbc.Connection, h_id: str, rows: list, username: str, can_cfm: bool, can_crg: bool) -> dict:
    """rows: [{dpte_dt, dpte_no, dpte_cfm_yn, dpte_crg_yn, department_entry_etax_dt, _line}] — DB 값과 비교해 바뀐 칸만"""
    if not rows:
        raise ValueError("저장할 자료가 없습니다.")
    now = datetime.now().replace(microsecond=0)
    cur = conn.cursor()
    n = 0
    try:
        for r in rows:
            ln = r.get("_line") or ""
            dt = _conv_arg(_s(r.get("dpte_dt"))[:10], "datetime")
            no = int(r.get("dpte_no"))
            cur.execute("""SELECT ISNULL(dpte_cfm_yn, 'N'), ISNULL(dpte_crg_yn, 'N'), etax_dt FROM department_entry WITH(NOLOCK)
                            WHERE h_id = ? AND dpte_dt = ? AND dpte_no = ?""", h_id, dt, no)
            db = cur.fetchone()
            if not db:
                _err(ln, "없는 기안입니다. 다시 조회하세요.")
            sets, vals = [], []
            cfm = _s(r.get("dpte_cfm_yn")) or "N"
            crg = _s(r.get("dpte_crg_yn")) or "N"
            if cfm not in ("Y", "N") or crg not in ("Y", "N"):
                _err(ln, "회계·자금 값 오류")
            if cfm != _s(db[0]):
                if not can_cfm:
                    _err(ln, "회계 확정은 입출금 관리자만 바꿀 수 있습니다.")
                sets += ["dpte_cfm_yn = ?", "dpte_cfm_cret_usrid = ?", "dpte_cfm_cret_dt = ?"]
                vals += [cfm, username, now]
            if crg != _s(db[1]):
                if not can_crg:
                    _err(ln, "자금 확정은 기안 관리자만 바꿀 수 있습니다.")
                sets += ["dpte_crg_yn = ?", "dpte_crg_cret_usrid = ?", "dpte_crg_cret_dt = ?"]
                vals += [crg, username, now]
            ex = _s(r.get("department_entry_etax_dt"))[:10]
            if ex != (db[2].strftime("%Y-%m-%d") if db[2] else ""):
                sets.append("etax_dt = ?")
                vals.append(_conv_arg(ex, "datetime") if ex else None)
            if not sets:
                continue
            cur.execute(f"UPDATE department_entry SET {', '.join(sets)} WHERE h_id = ? AND dpte_dt = ? AND dpte_no = ?",
                        *vals, h_id, dt, no)
            n += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": n}
