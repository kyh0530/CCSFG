"""
suws_pb_db.py  –  근태관리 > 근태 기초정보 등록 (PB 그대로)  [CCSFG 2026-11-10]

PB 원본: w_suws_cret (ccsuser_work.pbl) — 탭 4개
  1 일정 등록         d_suws_cret (h, s, shop, live) → SUSER_WORK_SKD (키 h·s·shop·suws_id)
                      새 줄: h·s·shop = 위쪽 값, 구분 'A'·바탕색 16777215·글씨색 0·사용 'Y'(PB initial)
                      저장: 명칭 필수, ID 비면 'S' + 5자리 (그 매장 'S…' 최대 + 1), 저장된 줄은 삭제 불가(603)
  2 휴무 조견표 등록   조견표 등록(rb_1): d_common_suser_env_cret (h) → COMMON cmnm 'SUSER_ENV' (s·shop 'ALL'), 위쪽 '유형'으로 거름
                         새 줄은 유형 필수 · 출근일수·만근일수·인정휴무 필수·숫자
                      매장 등록(rb_2): d_suser_env_cret (h, s, shop) → SUSER_ENV — [신규] = 아직 없는 매장 줄을 가져옴(d_suser_env_cret_clone)
                         휴무 유형 필수
  3 근태 부가정보 등록 d_common_suser_style_cret (h, attb, live) — 계정유형 SUSER_STYLE · 고용형태 ATTB1 · 직종 ATTB2 · 직책 ATTB3 · 재직 ATTB4
  4 인건비 부가정보    같은 양식, attb 'EXTRA_SALARY' (기타 인건비) — 저장된 줄 삭제 불가(PB ue_delete 에 이 탭 없음 → 603)
  2~4 탭은 관리자 A·대리점 P·근태 관리자(suw_admin_yn)만 (PB open) — "※모든 데이터는 본사 통합입니다."
  PB DataWindow 는 updatekeyinplace=yes — 키 칸(ID·출근일수·ERP ID)을 고치면 그 자리에서 UPDATE (원래 키로 찾음)

웹에서 바꾼 점: 저장·삭제 모두 서버가 다시 확인 (화면 값만 믿지 않음)
"""

from datetime import datetime
from decimal import Decimal, InvalidOperation

import pyodbc

from common_db import check_varchar_bytes
from pbdw.pbdw_db import _conv_arg, retrieve

DW = {"skd": "d_suws_cret", "env": "d_common_suser_env_cret", "store": "d_suser_env_cret", "attb": "d_common_suser_style_cret",
      "extra": "d_common_suser_style_cret"}
DW_CLONE = "d_suser_env_cret_clone"
DW_PATTERN = "d_common_pattern_suser_dddw_list"
ATTB = {"SUSER_STYLE": "계정유형", "SUSER_ATTB1": "고용형태", "SUSER_ATTB2": "직종", "SUSER_ATTB3": "직책", "SUSER_ATTB4": "재직"}
ADMIN_TABS = ("env", "store", "attb", "extra")

# varchar 바이트 (SRD 칸 길이 = writecheck sys.columns 확인) — 화면 maxBytes 와 같게
SKD_BYTES = {"suws_id": (10, "ID"), "suws_nm": (50, "명칭"), "suws_prt_nm": (50, "별칭"), "if_id": (20, "연동ID"), "memo": (200, "Memo")}
CMN_BYTES = {"cmn_id": (20, "ID"), "cmn_nm": (50, "명칭"), "cmn_value1": (20, "값1"), "cmn_value2": (20, "값2"), "memo": (200, "메모")}
ENV_BYTES = {"sue_rest_st": (10, "휴무 유형"), "memo": (200, "메모")}


def _s(v) -> str:
    return "" if v is None else str(v).strip()


def _err(line, msg):
    raise ValueError(f"{line}Line에 {msg}" if line else msg)


def fetch_tab(conn: pyodbc.Connection, tab: str, h_id: str, s_id: str, shop_id: str, live: str, attb: str) -> dict:
    if tab == "skd":
        args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "live_yn": live}
    elif tab == "env":
        args = {"h_id": h_id}
    elif tab == "store":
        args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id}
    else:
        args = {"h_id": h_id, "ls_attb": attb, "ls_live": live}
    rows = retrieve(conn, DW[tab], args)
    out = {"dw": DW[tab], "args": args, "rows": rows, "nested": {}, "dddw": {}}
    if tab in ("env", "store"):
        pats = [r for r in retrieve(conn, DW_PATTERN, {"h_id": h_id}) if _s(r.get("cmnp_id"))]
        out["patterns"] = [{"cmnp_id": _s(r["cmnp_id"]), "cmnp_nm": _s(r.get("cmnp_nm"))} for r in pats]
        names = {p["cmnp_id"]: p["cmnp_nm"] for p in out["patterns"]}
        out["dddw"] = {"cmnp_id": names, "sue_rest_st": names}
    return out


def fetch_missing_shops(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> list:
    """매장 등록 [신규] — 아직 SUSER_ENV 가 없는 사용 매장 (PB: clone 을 불러와 dw_2 에 없는 매장만 RowsCopy)"""
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id}
    have = {(_s(r.get("s_id")), _s(r.get("shop_id"))) for r in retrieve(conn, DW["store"], args)}
    return [r for r in retrieve(conn, DW_CLONE, args) if (_s(r.get("s_id")), _s(r.get("shop_id"))) not in have]


def _time(v, orig):
    """시각 칸 — 화면 'HH:MM' 또는 원래 datetime. 날짜 부분은 원래 값, 없으면 1900-01-01 (PB 시각 입력)"""
    s = _s(v)
    if not s:
        return None
    if len(s) <= 5:
        base = _s(orig)[:10] or "1900-01-01"
        return _conv_arg(f"{base} {s}:00", "datetime")
    return _conv_arg(s[:19].replace("T", " "), "datetime")


def _int(ln, label, v, maxv=2147483647):
    s = _s(v).replace(",", "")
    if not s:
        return None
    try:
        n = int(Decimal(s))
    except InvalidOperation:
        _err(ln, f"{label}은(는) 숫자로 입력하세요.")
    if abs(n) > maxv:
        _err(ln, f"{label} 값이 너무 큽니다.")
    return n


def _yn(v, default="N"):
    s = _s(v)
    return s if s in ("Y", "N") else default


# ── 저장 ──
def _save_skd(cur, h_id, rows, user, now):
    for r in rows:
        if not _s(r.get("suws_nm")):
            _err(r.get("_line"), "이름을 입력하세요!")   # PB 문구
    cur.execute("""SELECT ISNULL(MAX(suws_id), 'S00000') FROM suser_work_skd WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND LEFT(suws_id, 1) = 'S'
                      AND SUBSTRING(suws_id, 3, 5) > '0' AND SUBSTRING(suws_id, 3, 5) < '99999'""",
                h_id, _s(rows[0].get("s_id")), _s(rows[0].get("shop_id")))
    last = _s(cur.fetchone()[0]) or "S00000"
    try:
        nxt = int(last[1:]) + 1
    except ValueError:
        nxt = 1
    ins = upd = 0
    for r in rows:
        ln = r.get("_line")
        v = {"suws_nm": _s(r.get("suws_nm")), "suws_prt_nm": _s(r.get("suws_prt_nm")) or None, "suws_st": _s(r.get("suws_st")) or None,
             "suws_fm_tm": _time(r.get("suws_fm_tm"), r.get("_o_suws_fm_tm")), "suws_to_tm": _time(r.get("suws_to_tm"), r.get("_o_suws_to_tm")),
             "suws_dp_color": _int(ln, "바탕색", r.get("suws_dp_color")), "suws_dp_color_text": _int(ln, "글씨색", r.get("suws_dp_color_text")),
             "live_yn": _yn(r.get("live_yn"), "Y"), "if_id": _s(r.get("if_id")) or None, "memo": _s(r.get("memo")) or None,
             "sort_no": _int(ln, "순서", r.get("sort_no"), 32767), "suws_dp_yn": _yn(r.get("suws_dp_yn")), "suws_time_mod_yn": _yn(r.get("suws_time_mod_yn")),
             "suws_work_day": None, "suws_pay_yn": _yn(r.get("suws_pay_yn"), "Y")}
        wd = _s(r.get("suws_work_day"))
        if wd:
            try:
                v["suws_work_day"] = Decimal(wd).quantize(Decimal("0.1"))
            except InvalidOperation:
                _err(ln, "근무 일수는 숫자로 입력하세요.")
        sid = _s(r.get("suws_id")).upper()
        if r.get("_new") and not sid:
            if nxt >= 99999:
                raise ValueError("아이디 등록 오류입니다. 업체에 문의바랍니다.")   # PB 문구
            sid = "S" + f"{nxt:05d}"
            nxt += 1
        check_varchar_bytes([(f"{ln}Line {lb}", sid if c == "suws_id" else v.get(c), n) for c, (n, lb) in SKD_BYTES.items()])
        s_id, shop_id = _s(r.get("s_id")), _s(r.get("shop_id"))
        if r.get("_new"):
            cols = ["h_id", "s_id", "shop_id", "suws_id"] + list(v) + ["cret_usrid", "cret_dt"]
            cur.execute(f"INSERT INTO suser_work_skd ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})",
                        h_id, s_id, shop_id, sid, *v.values(), user, now)
            ins += 1
        else:
            sets = ", ".join(f"{c} = ?" for c in v)
            cur.execute(f"""UPDATE suser_work_skd SET suws_id = ?, {sets}, mod_usrid = ?, mod_dt = ?
                             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND suws_id = ?""",
                        sid, *v.values(), user, now, h_id, s_id, shop_id, _s(r.get("_o_suws_id")) or sid)
            if cur.rowcount != 1:
                _err(ln, "없는 자료입니다. 다시 조회하세요.")
            upd += 1
    return ins, upd


def _cmn_keys(r):
    return _s(r.get("_o_cmn_id")) or _s(r.get("cmn_id")), _s(r.get("_o_cmnp_id")) or _s(r.get("cmnp_id"))


def _save_common(cur, h_id, tab, rows, user, now, attb):
    cmnm = "SUSER_ENV" if tab == "env" else attb
    ins = upd = 0
    for r in rows:
        ln = r.get("_line")
        if tab == "env":
            for c, lb in (("cmn_id", "출근일수"), ("cmn_value2", "만근일수"), ("cmn_value1", "인정휴무")):
                if not _s(r.get(c)):
                    _err(ln, f"{lb}를 입력하세요!")   # PB 문구
            for c, lb in (("cmn_id", "출근일수"), ("cmn_value1", "인정휴무"), ("cmn_value2", "만근일수")):
                try:
                    Decimal(_s(r.get(c)))
                except InvalidOperation:
                    raise ValueError(f"{lb}는 숫자만 입력 가능합니다.") from None   # PB 문구
            cmnp = _s(r.get("cmnp_id"))
            if not cmnp:
                _err(ln, "조견표 유형을 선택하세요.")
        else:
            if not _s(r.get("cmn_id")):
                _err(ln, "ERP ID를 입력하세요!")   # PB 문구
            if not _s(r.get("cmn_nm")):
                _err(ln, "유형 명칭을 입력하세요!")   # PB 문구
            cmnp = "1"
        v = {"cmn_id": _s(r.get("cmn_id")), "cmnp_id": cmnp, "cmn_nm": _s(r.get("cmn_nm")) or None,
             "cmn_value1": _s(r.get("cmn_value1")) or None, "cmn_value2": _s(r.get("cmn_value2")) or None,
             "memo": _s(r.get("memo")) or None, "sort_no": _int(ln, "순서", r.get("sort_no"), 32767), "live_yn": _yn(r.get("live_yn"), "Y")}
        if tab != "env":
            v["cmn_value1"] = _yn(r.get("cmn_value1"), "Y")   # 리포트 출력 체크
        check_varchar_bytes([(f"{ln}Line {lb}", v.get(c), n) for c, (n, lb) in CMN_BYTES.items()])
        if r.get("_new"):
            cols = ["h_id", "s_id", "shop_id", "cmnm_id", "sys_yn"] + list(v) + ["cret_usrid", "cret_dt"]
            cur.execute(f"INSERT INTO common ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})",
                        h_id, "ALL", "ALL", cmnm, "Y", *v.values(), user, now)
            ins += 1
        else:
            o_id, o_p = _cmn_keys(r)
            sets = ", ".join(f"{c} = ?" for c in v)
            cur.execute(f"""UPDATE common SET {sets}, mod_usrid = ?, mod_dt = ?
                             WHERE h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND cmnm_id = ? AND cmn_id = ? AND cmnp_id = ?""",
                        *v.values(), user, now, h_id, cmnm, o_id, o_p)
            if cur.rowcount != 1:
                _err(ln, "없는 자료입니다. 다시 조회하세요.")
            upd += 1
    return ins, upd


ENV_COPY = ("b_id", "sue_wt_trd_yn", "sue_wk_st", "sue_suser_id_cret_st", "sue_suser_id_cret_bs", "sue_wk_amt_fm_dt", "sue_wk_amt_to_dt",
            "sue_wk_t_in_st", "sue_wk_t_out_st", "sue_wk_d_in_st", "sue_wk_d_out_st", "sue_wk_w_in_st", "sue_wk_w_out_st", "sue_wk_m_in_st",
            "sue_wk_m_out_st", "sue_wk_w_amt_stt_st", "sue_wk_amt_stt_st", "sue_wk_amt_chg_bs", "live_yn", "if_id", "info", "sort_no")


def _save_store(cur, h_id, rows, user, now):
    ins = upd = 0
    for r in rows:
        ln = r.get("_line")
        if not _s(r.get("sue_rest_st")):
            _err(ln, "휴무유형을 입력하세요!")   # PB 문구
        rest, memo = _s(r.get("sue_rest_st")), _s(r.get("memo")) or None
        check_varchar_bytes([(f"{ln}Line 휴무 유형", rest, 10), (f"{ln}Line 메모", memo, 200)])
        s_id, shop_id = _s(r.get("s_id")), _s(r.get("shop_id"))
        if r.get("_new"):   # PB RowsCopy — 가져온 줄 값 그대로 (대부분 빈 값)
            extra = {c: r.get(c) for c in ENV_COPY if r.get(c) not in (None, "")}
            cols = ["h_id", "s_id", "shop_id", "sue_rest_st", "memo"] + list(extra) + ["cret_usrid", "cret_dt"]
            cur.execute(f"INSERT INTO suser_env ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})",
                        h_id, s_id, shop_id, rest, memo, *extra.values(), user, now)
            ins += 1
        else:
            cur.execute("""UPDATE suser_env SET sue_rest_st = ?, memo = ?, mod_usrid = ?, mod_dt = ?
                            WHERE h_id = ? AND s_id = ? AND shop_id = ?""", rest, memo, user, now, h_id, s_id, shop_id)
            if cur.rowcount != 1:
                _err(ln, "없는 자료입니다. 다시 조회하세요.")
            upd += 1
    return ins, upd


def save(conn: pyodbc.Connection, tab: str, h_id: str, rows: list, user: str, attb: str = "") -> dict:
    if not rows:
        raise ValueError("저장할 자료가 없습니다.")
    now = datetime.now().replace(microsecond=0)
    cur = conn.cursor()
    try:
        if tab == "skd":
            ins, upd = _save_skd(cur, h_id, rows, user, now)
        elif tab == "store":
            ins, upd = _save_store(cur, h_id, rows, user, now)
        else:
            ins, upd = _save_common(cur, h_id, tab, rows, user, now, "SUSER_ENV" if tab == "env" else attb)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}


def delete(conn: pyodbc.Connection, tab: str, h_id: str, row: dict, attb: str = "") -> dict:
    """저장된 줄 지우기 — 휴무 조견표(조견표·매장)·근태 부가정보만 (PB ue_delete). 일정 등록·인건비 부가정보는 막음"""
    if tab not in ("env", "store", "attb"):
        raise ValueError("삭제할 수 없습니다.")   # PB f_msg(603)
    cur = conn.cursor()
    try:
        if tab == "store":
            cur.execute("DELETE FROM suser_env WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, _s(row.get("s_id")), _s(row.get("shop_id")))
        else:
            o_id, o_p = _cmn_keys(row)
            cur.execute("DELETE FROM common WHERE h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND cmnm_id = ? AND cmn_id = ? AND cmnp_id = ?",
                        h_id, "SUSER_ENV" if tab == "env" else attb, o_id, o_p)
        n = cur.rowcount
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    if n != 1:
        raise ValueError("없는 자료입니다. 다시 조회하세요.")
    return {"deleted": n}
