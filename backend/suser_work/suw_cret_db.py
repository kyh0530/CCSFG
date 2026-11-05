"""
suw_cret_db.py  –  근태 일정 등록 DB 모듈 (근태관리 > 근태 일정 등록)  [CCSFG 2026-10-26]

PB 원본: w_suw_cret (ccsuser_work.pbl) — 탭 4개
  1 일자별 근태 등록  d_suw_day_cret (본사 erp_if_yn = 'Y') / d_suw_day_cret_new (그 밖) (h, s, shop, 일자, ccu_st) — 매장 필수
                     저장(1단계): 근태 코드·지각·이동 매장 (+ _new 양식은 출퇴근 시각)
  2 월별 근태 등록    d_suw_cret (h, s, shop, 월 1일, 월 말일) — 근태 코드·메모 입력·근무표 생성·삭제 (2단계, 2026-10-27, 파일 끝)
  3 직원별 근태횟수  d_suws_cnt_rtv_cross (h, s, shop, 시작, 끝) — 교차표 → 펼쳐서 보냄
  4 계정유형별 근태횟수 d_suw_style_rtv (h, s, shop, 월 1일, 월 말일)
PB ue_retrieve 는 본사·브랜드 필수(f_msg 403·402).

일자별 근태 등록 조회 뒤 PB 처리(ue_retrieve):
  - cal_work_tot_cnt = 근태 코드의 suws_st 가 A·D 가 아니면 1
  - 근태 코드가 비었으면: 출근·퇴근 중 하나라도 없으면 'S00014', 둘 다 없으면 'S00015' (PB 주석: 미등록 표시 — 저장하면 그대로 들어감)
일자별 근태 등록 저장(PB ue_save tabpage_1) — PB 는 화면의 모든 줄(거른 뒤)을 돈다:
  - 미래 일자 금지, 매장 필수, 근태 관리자가 아니면 마감(f_bsn_close 'C','SUW') 확인
  - 근태 코드 suws_st = 'D'(매장 이동)면 이동 매장 필수
  - cret_usrid 없는 줄 = INSERT (suw_no 1, suw_abs_yn 'N', live_yn 'Y') — 웹 보강: 같은 키 줄이 이미 있으면 UPDATE 로
  - d_suw_day_cret: UPDATE 근태 코드·지각·이동 매장 (suw_no = 1)
  - d_suw_day_cret_new: 근태 코드가 시간 수정 허용(suws_time_mod_yn)이 아닌데 시각이 실제 기록과 다르면 막음 →
    UPDATE + 출퇴근 시각·근무 분(suw_tot_tm), 퇴근 < 출근이면 퇴근 +1일 (PB 그대로 suw_no 조건 없음)
"""

import calendar
import re
from datetime import date, datetime, timedelta

import pyodbc

from business.bsn_freeform_db import close_check
from pbdw import pbdw_db
from suser_work.sua_cret_db import _txt, fetch_minor

DW_DAY_ERP = "d_suw_day_cret"
DW_DAY_NEW = "d_suw_day_cret_new"
DW = {"month": "d_suw_cret", "cnt": "d_suws_cnt_rtv_cross", "style": "d_suw_style_rtv"}
_D = re.compile(r"\d{4}-\d{2}-\d{2}")


def _iso(r: dict) -> dict:
    for k, v in r.items():
        if hasattr(v, "isoformat"):
            r[k] = v.isoformat()
    return r


def erp_if_yn(conn: pyodbc.Connection, h_id: str) -> str:
    """PB sct.erp_if_yn = Headquarters.erp_if_yn (w_login) — 'Y' 면 일자별 탭 양식 d_suw_day_cret"""
    cur = conn.cursor()
    cur.execute("SELECT ISNULL(erp_if_yn, 'N') FROM headquarters WITH(NOLOCK) WHERE h_id = ?", h_id)
    r = cur.fetchone()
    return "Y" if r and str(r[0]).upper() == "Y" else "N"


def day_dw(conn, h_id: str) -> str:
    return DW_DAY_ERP if erp_if_yn(conn, h_id) == "Y" else DW_DAY_NEW


def suws_list(conn: pyodbc.Connection, h_id: str, s_id: str) -> list:
    """근태 코드 목록 (PB idwc_suws_id1.Retrieve(h, s, 'ALL', 'Y') = d_suws_dddw_list) — 이름·상태·색·시간 수정 허용"""
    cur = conn.cursor()
    cur.execute("""SELECT suws_id, ISNULL(suws_nm, suws_id), ISNULL(suws_prt_nm, suws_nm), ISNULL(suws_st, ''),
                          suws_dp_color, suws_dp_color_text, ISNULL(suws_time_mod_yn, 'N')
                     FROM suser_work_skd WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND ISNULL(live_yn, 'Y') = 'Y'
                      AND ISNULL(suws_dp_yn, 'Y') = 'Y'
                    ORDER BY sort_no, suws_nm""", h_id, s_id)
    return [{"suws_id": str(a).strip(), "suws_nm": b, "suws_prt_nm": c, "suws_st": d,
             "suws_dp_color": None if e is None else int(e), "suws_dp_color_text": None if f is None else int(f), "suws_time_mod_yn": g}
            for a, b, c, d, e, f, g in cur.fetchall()]


def suws_dt_dddw(conn: pyodbc.Connection, h_id: str, s_id: str) -> dict:
    """월별 근태 표 suws_dt_01~31 의 표시 이름 (PB dw_2.ue_suw_dddw_list: suws_prt_nm 우선, 빈 코드 = '@')
    사용: 이 화면 월별 탭 · business/bsn_freeform_db.py(영업일보 '근태 현황')"""
    cur = conn.cursor()
    cur.execute("""SELECT suws_id, ISNULL(suws_prt_nm, suws_nm) FROM suser_work_skd WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND live_yn = 'Y'
                   UNION ALL SELECT '', '@'""", h_id, s_id)
    m = {str(k).strip(): v for k, v in cur.fetchall()}
    return {f"suws_dt_{i:02d}": m for i in range(1, 32)}


def _month(ym: str):
    d = datetime.strptime(ym[:7] + "-01", "%Y-%m-%d").date()
    return d.isoformat(), d.replace(day=calendar.monthrange(d.year, d.month)[1]).isoformat()


def fetch_tab(conn: pyodbc.Connection, tab: str, h_id: str, s_id: str, shop_id: str, day: str = "",
              fm_dt: str = "", to_dt: str = "", ccu_st: str = "") -> dict:
    if tab == "day":
        dw = day_dw(conn, h_id)
        codes = suws_list(conn, h_id, s_id)
        st = {c["suws_id"]: c["suws_st"] for c in codes}
        rows = []
        for r in pbdw_db.retrieve(conn, dw, {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "suw_dt": day, "ccu_st": ccu_st}):
            r = _iso(dict(r))
            sid = str(r.get("suws_id") or "").strip()
            r["cal_work_tot_cnt"] = 0 if st.get(sid, "") in ("A", "D") else 1      # PB: 코드 상태 A·D 가 아니면 1
            if len(sid) <= 1:                                                          # PB: 코드가 없으면 미등록 표시
                fm, to = r.get("suw_fm_tm"), r.get("suw_to_tm")
                if not fm or not to:
                    r["suws_id"], r["_auto"] = "S00014", True
                if not fm and not to:
                    r["suws_id"], r["_auto"] = "S00015", True
            rows.append(r)
        shops = pbdw_db.retrieve(conn, "d_shop_dddw_list", {"h_id": h_id, "s_id": "", "b_id": ""})
        return {"dw": dw, "args": {"suw_dt": day}, "rows": rows, "nested": {}, "erp_if_yn": "Y" if dw == DW_DAY_ERP else "N",
                "codes": codes,
                "shops": [{"value": str(s.get("shop_id") or "").strip(), "label": s.get("shop_nm")} for s in shops if s.get("shop_id")],
                "minors": fetch_minor(conn, h_id, s_id, "ALL"),   # PB dw_susermr_ts (h, s, 'ALL', 'E')
                "dddw": {"suws_id": {c["suws_id"]: c["suws_nm"] for c in codes},
                         "suw_shop_id": {str(s.get("shop_id") or "").strip(): s.get("shop_nm") for s in shops}}}
    dw = DW[tab]
    if tab in ("month", "style"):
        fm_dt, to_dt = _month(fm_dt)
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    seek = pbdw_db.seek_shops_for(conn, dw, h_id, s_id, shop_id) if shop_id == "ALL" else None
    if tab == "cnt":   # 교차표 → 매장·ID·이름 × 근태 이름 (PB sum(cnt_suws for crosstab))
        src = pbdw_db.retrieve(conn, dw, args, seek_shops=seek, by_name=True)
        ct = pbdw_db.crosstab(src, ["shop_nm", "suser_id", "suser_nm"], ["suws_nm"], "cnt_suws")
        return {"dw": dw, "args": args, **ct}
    rows = [_iso(dict(r)) for r in pbdw_db.retrieve(conn, dw, args, seek_shops=seek)]
    out = {"dw": dw, "args": args, "rows": rows, "nested": {}}
    if tab == "month":
        out["dddw"] = suws_dt_dddw(conn, h_id, s_id)
        out["codes"] = suws_list(conn, h_id, s_id)          # 월별 근태 코드 찍기용 목록(이름·색) — PB dw_2_ts
    return out


# ═════════ 일자별 근태 등록 저장 ═════════
def _hms(day: str, v):
    """화면 시각('HH:MM' · 'HH:MM:SS' · ISO 일시) → 그날 일시 (PB datetime(dp_2, time(값))). 비면 None"""
    s = str(v or "").strip()
    if not s:
        return None
    m = re.search(r"(\d{1,2}):(\d{2})(?::(\d{2}))?$", s[11:] if len(s) > 10 and s[10] in "T " else s)
    if not m:
        raise ValueError(f"시각 형식 오류 ('{v}')")
    h, mi, se = int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)
    if h > 23 or mi > 59 or se > 59:
        raise ValueError(f"시각 형식 오류 ('{v}')")
    return datetime.strptime(day, "%Y-%m-%d").replace(hour=h, minute=mi, second=se)


def _dtv(v):
    if not v:
        return None
    if isinstance(v, datetime):
        return v
    try:
        return datetime.fromisoformat(str(v).replace("Z", "")[:19])
    except ValueError:
        return None


def save_day(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, day: str, user_id: str, rows: list,
             suw_admin: bool) -> dict:
    """rows: 화면에 보이는 줄 전부 [{_line, suser_suser_id, suws_id, suw_lte_yn, suw_shop_id, cret_usrid, suw_fm_tm, suw_to_tm,
    suw_real_fm_tm, suw_real_to_tm}] — PB 처럼 모든 줄을 저장"""
    if not _D.fullmatch(day or ""):
        raise ValueError("일자 형식 오류 (YYYY-MM-DD)")
    if day > date.today().isoformat():
        raise ValueError("미래 날짜의 근태는 등록할 수 없습니다.")                     # PB 문구
    if not shop_id or shop_id == "ALL":
        raise ValueError("매장을 선택하세요.")                                          # PB f_msg(401)
    if not suw_admin and close_check(conn, h_id, s_id, shop_id, day, "SUW") != 0:
        raise ValueError("마감이 완료되었습니다. 저장을 할 수 없습니다.\n자료를 저장 하려면 본사담당자에게 문의 하시기 바랍니다.")   # PB 문구
    erp = day_dw(conn, h_id) == DW_DAY_ERP
    codes = {c["suws_id"]: c for c in suws_list(conn, h_id, s_id)}
    dday = datetime.strptime(day, "%Y-%m-%d")
    cur = conn.cursor()
    ins = upd = 0
    try:
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            suser_id = str(r.get("suser_suser_id") or "").strip()
            if not suser_id:
                raise ValueError(f"{ln}Line 직원 ID 가 없습니다. 다시 조회해 주세요.")
            sid = str(r.get("suws_id") or "").strip()
            c = codes.get(sid)
            if c is None and sid:   # 사용 안 함·표시 안 함 코드도 PB 는 상태를 읽음
                cur.execute("SELECT ISNULL(suws_st, 'X'), ISNULL(suws_time_mod_yn, 'N') FROM suser_work_skd WITH(NOLOCK) "
                            "WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND suws_id = ?", h_id, s_id, sid)
                x = cur.fetchone()
                c = {"suws_st": x[0], "suws_time_mod_yn": x[1]} if x else None
            st = (c or {}).get("suws_st") or "X"
            mov = str(r.get("suw_shop_id") or "").strip()
            if st == "D" and not mov:
                raise ValueError("매장 이동이 있는 경우 반드시 이동 매장을 선택 하시기 바랍니다.")   # PB 문구
            lte = "Y" if str(r.get("suw_lte_yn") or "").upper() == "Y" else ("N" if r.get("suw_lte_yn") else None)
            key = (h_id, s_id, shop_id, suser_id, dday)
            new = not str(r.get("cret_usrid") or "").strip()
            if new:
                cur.execute("SELECT COUNT(*) FROM suser_work WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ? "
                            "AND suser_id = ? AND suw_dt = ? AND suw_no = 1", *key)
                new = not cur.fetchone()[0]          # 웹 보강: 이미 있으면 고침
            if new:
                cur.execute("INSERT INTO suser_work (h_id, s_id, shop_id, suw_dt, suser_id, suw_no, suws_id, suw_shop_id, suw_lte_yn, "
                            "suw_abs_yn, live_yn, cret_usrid, cret_dt) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, 'N', 'Y', ?, GETDATE())",
                            h_id, s_id, shop_id, dday, suser_id, sid or None, mov, lte, user_id)
                ins += 1
                continue
            if erp:
                cur.execute("UPDATE suser_work SET suws_id = ?, suw_lte_yn = ?, suw_shop_id = ?, mod_usrid = ?, mod_dt = GETDATE() "
                            "WHERE h_id = ? AND s_id = ? AND shop_id = ? AND suser_id = ? AND suw_dt = ? AND suw_no = 1",
                            sid or None, lte, mov, user_id, *key)
            else:
                fm, to = _hms(day, r.get("suw_fm_tm")), _hms(day, r.get("suw_to_tm"))
                rfm = _dtv(r.get("suw_real_fm_tm")) or dday
                rto = _dtv(r.get("suw_real_to_tm")) or dday
                if fm and to and fm > to:
                    to = to + timedelta(days=1)                                      # PB: 퇴근 < 출근이면 다음 날
                if ((c or {}).get("suws_time_mod_yn") or "N") != "Y" and ((fm and fm != rfm) or (to and to != rto)):
                    raise ValueError(f"{ln}Line 시간 수정이 있는 경우 반드시 근태코드를 선택  하시기 바랍니다.")   # PB 문구
                tot = int((to - fm).total_seconds() // 60) if fm and to else None   # suw_tot_tm decimal(5) — PB 는 글자로 CAST
                cur.execute("UPDATE suser_work SET suws_id = ?, suw_lte_yn = ?, suw_shop_id = ?, suw_fm_tm = ?, suw_to_tm = ?, "
                            "suw_tot_tm = ?, mod_usrid = ?, mod_dt = GETDATE() "
                            "WHERE h_id = ? AND s_id = ? AND shop_id = ? AND suser_id = ? AND suw_dt = ?",
                            sid or None, lte, mov, fm, to, tot, user_id, *key)
            upd += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}


# ═════════ 2단계 (2026-10-27) — 월별 근태 등록 저장·메모·근무표 생성·삭제, 근태 자료 수신, ERP 전송 ═════════
_WKEY = "h_id = ? AND s_id = ? AND shop_id = ? AND suser_id = ? AND suw_dt = ? AND suw_no = ?"
SP_HQ_RECEIVE = ("SHINHWA", "CC18005")   # PB pb_1: 이 두 본사만 근태 자료 수신
SP_HQ_ERP = ("SHINHWA",)                 # PB p_erp_if: 신화만 ERP 전송


def _day(ym: str, dd) -> date:
    fm, _ = _month(ym)
    d0 = date.fromisoformat(fm)
    return d0.replace(day=int(dd))


def _code(v) -> str:
    """월별 표의 칸 값: 빈 코드 줄은 '@'(PB SQL), 줄 없음은 '' — 저장 비교는 둘 다 빈 코드로"""
    s = str(v or "").strip()
    return "" if s == "@" else s


def save_month(conn: pyodbc.Connection, h_id: str, ym: str, user_id: str, rows: list, suw_admin: bool, scope_check=None) -> dict:
    """[저장] 탭 '월별 근태 등록' (PB ue_save tabpage_2) — 근태 관리자만(PB 문구).
    rows: [{_line, s_id, shop_id, suser_id, suw_no, max_day, days: {"01": {"suws_id", "orig_suws_id", "memo", "orig_memo"}}}] — 바뀐 날만
    날마다: 그날 근무 줄이 없으면 만들고(suw_abs_yn 'N', cret), 코드가 비면 코드 '' + 메모, 있으면 근태 코드·근무 시각(근태 기초정보)·메모 + mod.
    PB 는 줄이 없을 때 예전 표(emp_skd·employee)에도 넣었다 — 그 표가 센터 DB 에 없어 웹은 suser_work 만."""
    if not suw_admin:
        raise ValueError("근태관리자만 내역 수정이 가능합니다.")                 # PB 문구
    cur = conn.cursor()
    ins = upd = 0
    try:
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            s_id, shop_id, suser_id = (str(r.get(k) or "").strip() for k in ("s_id", "shop_id", "suser_id"))
            if not (s_id and shop_id and suser_id):
                raise ValueError(f"{ln}Line 키가 없습니다. 다시 조회해 주세요.")
            if scope_check:
                scope_check(h_id, s_id, shop_id)
            try:
                suw_no = int(r.get("suw_no") or 0)
                max_day = int(r.get("max_day") or 31)
            except (TypeError, ValueError):
                raise ValueError(f"{ln}Line 키가 없습니다. 다시 조회해 주세요.") from None
            for dd, v in sorted((r.get("days") or {}).items()):
                if int(dd) > max_day:
                    continue                                                  # PB: max_day 넘는 날은 건너뜀
                code, pre = _code(v.get("suws_id")), _code(v.get("orig_suws_id"))
                memo, pre_memo = v.get("memo"), v.get("orig_memo")
                if code == pre and (memo or None) == (pre_memo or None):
                    continue
                memo = _txt(f"{ln}Line {int(dd)}일 메모", memo, 200)
                key = (h_id, s_id, shop_id, suser_id, _day(ym, dd), suw_no)
                cur.execute(f"SELECT COUNT(*) FROM suser_work WITH(NOLOCK) WHERE {_WKEY}", *key)
                if not cur.fetchone()[0]:
                    cur.execute("INSERT INTO suser_work (h_id, s_id, shop_id, suw_dt, suser_id, suw_no, memo, suw_abs_yn, cret_usrid, cret_dt) "
                                "VALUES (?, ?, ?, ?, ?, ?, ?, 'N', ?, GETDATE())",
                                h_id, s_id, shop_id, key[4], suser_id, suw_no, memo, user_id)
                    ins += 1
                if not code:
                    cur.execute(f"UPDATE suser_work SET suws_id = '', memo = ? WHERE {_WKEY}", memo, *key)   # PB 그대로(수정자 없음)
                else:
                    cur.execute("UPDATE suser_work SET suws_id = ?, suws_fm_tm = suser_work_skd.suws_fm_tm, suws_to_tm = suser_work_skd.suws_to_tm, "
                                "mod_dt = GETDATE(), mod_usrid = ?, memo = ? "
                                "FROM suser_work_skd WITH(NOLOCK) "
                                "WHERE suser_work.h_id = ? AND suser_work.s_id = ? AND suser_work.shop_id = ? AND suser_work.suser_id = ? "
                                "AND suser_work.suw_dt = ? AND suser_work.suw_no = ? "
                                "AND suser_work_skd.h_id = suser_work.h_id AND suser_work_skd.s_id = suser_work.s_id "
                                "AND suser_work_skd.h_id = ? AND suser_work_skd.s_id = ? "     # 같은 값 — 근태 코드 표를 키로 찾게(Seek)
                                "AND suser_work_skd.shop_id = 'ALL' AND suser_work_skd.suws_id = ?",
                                code, user_id, memo, *key, h_id, s_id, code)
                upd += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}


def save_month_memo(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, suser_id: str, suw_no, suw_dt: str, memo: str) -> dict:
    """[메모 등록] 월별 표에서 칸을 눌러 쓴 메모를 바로 저장 (PB dw_2.clicked rb_4) — PB 는 권한 검사·수정자 기록이 없다.
    그날 근무 줄이 없으면 바뀌는 것이 없다(PB 그대로)."""
    if not _D.fullmatch(suw_dt or ""):
        raise ValueError("날짜 형식 오류 (YYYY-MM-DD)")
    memo = _txt("메모", memo, 200)
    cur = conn.cursor()
    try:
        cur.execute(f"UPDATE suser_work SET memo = ? WHERE {_WKEY}", memo, h_id, s_id, shop_id, suser_id, suw_dt, int(suw_no or 0))
        n = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": n}


def make_month(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, ym: str, user_id: str) -> dict:
    """[신규] 월간 근무표 생성 (PB ue_new tabpage_2 → wf_suw_auto_cret) — 매장 필수.
    ① 근무 스케줄(suser_schedule)이 없는 재직 직원에게 기본 스케줄 1줄(sud_no 1, 'H', 시각 '0000', 'YYYYYYY', memo '[AC]', cret_dt 2000-01-01 — PB 값 그대로)
    ② 재직 직원 × 사용 중 스케줄 × 그 달 날짜(sys_number 1~말일)마다 근무 줄이 없으면 만듦(suw_abs_yn 'N', live_yn 'Y')"""
    if not shop_id or shop_id == "ALL":
        raise ValueError("매장을 선택하세요.")                                   # PB f_msg(401)
    fm, to = _month(ym)
    last = date.fromisoformat(to).day
    cur = conn.cursor()
    try:
        cur.execute("""
            INSERT INTO suser_schedule (h_id, s_id, shop_id, suser_id, sud_no, sud_wk_st, sud_fm_tm, sud_to_tm,
                   sud_fm_dp_tm_fm, sud_fm_dp_tm_to, sud_to_dp_tm_fm, sud_to_dp_tm_to, sud_fm_bs, sud_to_bs, live_yn, sort_no,
                   sud_st, sud_wk_plan, sud_time_amt, sud_day_amt, sud_tot_amt, sud_week_amt, sud_month_amt, memo, cret_usrid, cret_dt)
            SELECT SU.h_id, SU.s_id, SU.shop_id, SU.suser_id, 1, 'H', '0000', '0000', '0000', '0000', '0000', '0000', '0', '0', 'Y', 0,
                   'A', 'YYYYYYY', 0, 0, 0, 0, 0, '[AC]', ?, '2000-01-01'
              FROM suser AS SU WITH(NOLOCK)
             WHERE SU.h_id = ? AND SU.s_id = ? AND SU.shop_id = ? AND ISNULL(SU.live_yn, 'Y') = 'Y'
               AND NOT EXISTS (SELECT 'X' FROM suser_schedule WITH(NOLOCK)
                                WHERE suser_schedule.h_id = SU.h_id AND suser_schedule.s_id = SU.s_id
                                  AND suser_schedule.shop_id = SU.shop_id AND suser_schedule.suser_id = SU.suser_id)""",
                    user_id, h_id, s_id, shop_id)
        sch = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        cur.execute("""
            INSERT INTO suser_work (h_id, s_id, shop_id, suw_dt, suser_id, suw_no, suw_abs_yn, live_yn, cret_usrid, cret_dt)
            SELECT SU.h_id, SU.s_id, SU.shop_id, DATEADD(day, sys_number.num - 1, ?), SU.suser_id, SUD.sud_no, 'N', 'Y', ?, GETDATE()
              FROM suser AS SU WITH(NOLOCK), sys_number WITH(NOLOCK), suser_schedule AS SUD WITH(NOLOCK)
             WHERE SU.h_id = ? AND SU.s_id = ? AND SU.shop_id = ?
               AND SU.h_id = SUD.h_id AND SU.s_id = SUD.s_id AND SU.shop_id = SUD.shop_id AND SU.suser_id = SUD.suser_id
               AND ISNULL(SUD.live_yn, 'Y') = 'Y' AND ISNULL(SU.live_yn, 'Y') = 'Y'
               AND sys_number.num > 0 AND sys_number.num <= ?
               AND NOT EXISTS (SELECT 'X' FROM suser_work WITH(NOLOCK)
                                WHERE suser_work.h_id = SU.h_id AND suser_work.s_id = SU.s_id AND suser_work.shop_id = SU.shop_id
                                  AND suser_work.suser_id = SU.suser_id AND suser_work.suw_no = SUD.sud_no
                                  AND suser_work.suw_dt = DATEADD(day, sys_number.num - 1, ?))""",
                    fm, user_id, h_id, s_id, shop_id, last, fm)
        wk = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"schedule": sch, "work": wk}


def delete_month_person(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, ym: str, suser_id: str, suw_no, suser_nm: str) -> dict:
    """[삭제] 고른 직원의 그 달 근무표 (PB ue_delete tabpage_2) — 매장 필수. 출근 기록(suw_fm_tm)이 있는 날이 있으면 막고(PB 문구),
    없으면 그 달의 출근 기록 없는 근무 줄을 지운다."""
    if not shop_id or shop_id == "ALL":
        raise ValueError("매장을 선택하세요.")
    fm, to = _month(ym)
    key = (h_id, s_id, shop_id, suser_id, int(suw_no or 0))
    cur = conn.cursor()
    cur.execute("SELECT MIN(suw_dt), COUNT(suw_dt) FROM suser_work WITH(NOLOCK) "
                "WHERE h_id = ? AND s_id = ? AND shop_id = ? AND suser_id = ? AND suw_no = ? AND suw_dt BETWEEN ? AND ? "
                "AND suw_fm_tm IS NOT NULL", *key, fm, to)
    r = cur.fetchone()
    if r and r[1]:
        d0 = r[0].date().isoformat() if hasattr(r[0], "date") else str(r[0])[:10]
        raise ValueError(f"{suser_nm}님의 근무 내역이 {d0}일자 포함 {r[1]}건 있습니다.")   # PB 문구
    try:
        cur.execute("DELETE suser_work WHERE h_id = ? AND s_id = ? AND shop_id = ? AND suser_id = ? AND suw_no = ? "
                    "AND suw_dt BETWEEN ? AND ? AND suw_fm_tm IS NULL", *key, fm, to)
        n = cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"deleted": n}


def receive_caps(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, day: str) -> dict:
    """[근태 자료 수신] 탭 '일자별 근태 등록' (PB pb_1) — 브랜드 필수, 신화 두 본사만 SP_SHINHWA_MANUAL_SUSER_WORK_BY_CAPS(h, s, 매장, 일자)"""
    if h_id not in SP_HQ_RECEIVE:
        raise ValueError("이 본사는 근태 자료 수신 대상이 아닙니다.")
    if not s_id:
        raise ValueError("브랜드를 선택하세요.")                                  # PB f_msg(402)
    from common_db import exec_long_sp
    exec_long_sp(conn, "EXEC dbo.SP_SHINHWA_MANUAL_SUSER_WORK_BY_CAPS ?, ?, ?, ?", h_id, s_id, shop_id or "ALL", day)
    return {"ok": True}


def erp_send(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, day: str, user_id: str) -> dict:
    """[ERP 전송] 탭 '일자별 근태 등록' (PB p_erp_if) — 신화만 SP_SHINHWA_MANUAL_SUSER_WORK_UP(h, s, 매장, 일자, 사용자),
    끝나면 그날 근태 마감 표시(f_bsn_close 'F','SUW' — 본사 마감 사용일 때 기존 마감 줄만)"""
    if h_id not in SP_HQ_ERP:
        raise ValueError("이 본사는 ERP 전송 대상이 아닙니다.")
    from business.bsn_freeform_db import close_do
    from common_db import exec_long_sp
    exec_long_sp(conn, "EXEC dbo.SP_SHINHWA_MANUAL_SUSER_WORK_UP ?, ?, ?, ?, ?", h_id, s_id or "", shop_id or "ALL", day, user_id)
    close_do(conn, h_id, s_id or "", shop_id or "ALL", day, user_id, "SUW")
    return {"ok": True}
