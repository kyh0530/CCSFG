"""
suser_salary_analysis_db.py  –  인건비 관리 DB 모듈 (근태관리 > 인건비 관리)  [CCSFG 2026-10-27]

PB 원본: w_suser_salary_analysis (ccsuser_work.pbl) / 메뉴 m_인건비관리 — 탭 6개
  1 인건비 분석      d_suser_salary_main   (h, s, b, shop, 시작, 끝) — 매장별 매출·인건비(급여·일용직·추가 비용·파견)·비율
  2 일별 급여 내역   d_suser_salary_day_rtv (h, s, shop, 월 1일, 월 말일) — 직원별 1~말일 일급(책정 급여 ÷ 일수 × 근무일 환산)
  3 파견 내역        d_suw_move_rtv        (h, s, b, shop, 월 1일, 월 말일) + 이동 매장 이름 거르기(PB sle_3, 같은 이름)
  4 추가 비용 내역   d_ifd_extra_salary_cret (h, s, shop, 월 1일) — 매장별 추가 비용 4칸 고치기·엑셀 등록·전체 삭제 (2026-12-17 신화푸드 회신)
  5 인건비 등록      d_suser_salary_cret     (h, 월 1일) — 책정 급여(SUSER_SALARY s/shop 'ALL' · sus_no 100) 고치기·엑셀 등록 (2단계 2026-10-27)
  6 인건비 제외 직원 d_common_suser_except_cret (h) — COMMON(cmnm_id 'SALARY_EXCEPT_SUSER') 등록·수정·삭제 (1단계 저장)
PB ue_retrieve 는 본사만 필수(f_msg 403). PB open 의 계정 권한 검사는 주석 처리됨(메뉴 권한만) → 웹도 계정 범위(check_session_scope)만.

인건비 제외 직원 저장 (PB ue_new·ue_save·ue_delete tabpage_6):
  - 새 줄 = h, s 'ALL', shop 'ALL', cmnm_id 'SALARY_EXCEPT_SUSER', cmnp_id '1', cmn_value1 'Y', sys_yn 'Y', live_yn 'Y'
  - 입력: 사번(cmn_id)·이름(cmn_nm)·사용(live_yn)·메모 — 새 줄 cret, 고친 줄 mod (PB ue_save)
  - 삭제: 고른 줄(새 줄은 화면에서만 지움) — PB f_msg(104) 확인 후 DELETE
  - 웹 보강: 사번 필수(PB 는 검사 없이 키가 비어 저장 오류), 같은 사번 중복 안내, 칸 한도(sys.columns) — 사번 20·이름 50·메모 200 바이트

인건비 등록 저장 (PB tabpage_5 dw_5 · dw_5_excel.ue_excel · ue_save(5)):
  - 화면 입력 = 책정급여(sus_stt_amt)·비고(info) — PB editchanged 로 flag 'M'
  - 엑셀(A 사번 · B 책정급여, 2행부터) = 사번을 본사 직원(SUSER.IF_ID)에서 확인 → 그 달 줄이 있으면 고치고 없으면 새 줄
    (s/shop 'ALL', sus_no 100, live_yn 'Y'). 둘 다 sus_stt_amt = sus_amt = 엑셀 금액, sus_sum/bs/add/com_amt 0, info 'excel 입력'
    — 화면이 엑셀을 표에 채우고(PB 처럼 바뀐 줄만 보임) [저장] 때 excel=True 로 보낸다
  - PB 는 신규·삭제 없음(f_msg 603). 웹 보강: 고친 줄에도 mod_usrid·mod_dt (PB 는 화면 입력 줄엔 안 남김),
    새 줄인데 이미 그 달 줄이 있으면(재직 조건으로 표에 안 보이던 사람) 고침(PB 는 키 중복 오류), 칸 한도·금액 형식 검사

추가 비용 내역 저장 (PB tabpage_4 dw_4 · dw_4_excel.ue_excel · ue_save(4) · ue_delete):
  - INTERFACE_DATA ifd_no 'SALARY_ETC', ifd_dt = 그 달 1일, 매장별 ifd_amt1~4 (칸 이름 = COMMON 'EXTRA_SALARY' cmn_nm 순서대로)
  - 엑셀(A 매장ID · B~E 금액, 2행부터) = 본사 매장에서 매장 ID 확인 → 있으면 고치고 없으면 새 줄(live_yn 'Y'). 새 줄 cret, 고친 줄 mod
  - 삭제 = 화면에 보이는 줄 전부 (PB '화면에 표시된 자료를 전부 삭제하시겠습니까?')
부하 (CLAUDE.md §22): d_suser_salary_main 의 하위 쿼리(매출·전일 매출·급여·추가 비용·파견·일용직)는 본사 조건 없이 날짜만으로
STT_BSN_MST·SUSER_WORK·INTERFACE_DATA 를 읽는다(전 본사 훑음) → OVERRIDE_SQL 로 같은 본사·브랜드·매장 조건을 하위 쿼리에도 넣는다.
바깥 SHOP 이 같은 범위로 거르고 하위 쿼리는 (본사, 브랜드, 매장) 으로 조인되므로 결과는 같다(파견은 받은 매장 = SHOP 이라 본사만).
브랜드가 비면 브랜드별로 나눠 조회(common_db.brand_ids_for_seek) — 브랜드 CASE 는 simplify_case, 매장 CASE 는 seek_shops 로 풀린다.
"""

import calendar
from datetime import date

import pyodbc

from common_db import brand_ids_for_seek, check_varchar_bytes
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW = {"main": "d_suser_salary_main", "day": "d_suser_salary_day_rtv", "move": "d_suw_move_rtv",
      "except": "d_common_suser_except_cret", "salary": "d_suser_salary_cret", "extra": "d_ifd_extra_salary_cret"}
EXTRA_NO = "SALARY_ETC"
EXCEPT_ID = "SALARY_EXCEPT_SUSER"

_S = "{t}.S_ID = CASE WHEN ISNULL(:S_ID, '') = '' THEN {t}.S_ID ELSE :S_ID END"
_SHOP = "{t}.SHOP_ID = CASE WHEN :SHOP_ID = 'ALL' THEN {t}.SHOP_ID ELSE :SHOP_ID END"
_STT = "STT_BSN_MST.H_ID = :H_ID AND " + _S.format(t="STT_BSN_MST") + " AND " + _SHOP.format(t="STT_BSN_MST") + " AND "
_SW = "SUSER_WORK.H_ID = :H_ID AND " + _S.format(t="SUSER_WORK") + " AND " + _SHOP.format(t="SUSER_WORK") + " AND "
_ADD = [   # (PB 원본 위치, 바꿀 글) — 위치가 정확히 한 번 있어야 한다
    ("WHERE STT_BSN_MST.BSN_DT BETWEEN :FM_DT AND :TO_DT", "WHERE " + _STT + "STT_BSN_MST.BSN_DT BETWEEN :FM_DT AND :TO_DT"),
    ("WHERE STT_BSN_MST.BSN_DT = CASE WHEN CONVERT(TIME", "WHERE " + _STT + "STT_BSN_MST.BSN_DT = CASE WHEN CONVERT(TIME"),
    ("WHERE SUSER.H_ID = :H_ID", "WHERE " + _SW + "SUSER.H_ID = :H_ID"),
    ("FROM SUSER_WORK_SKD WITH(NOLOCK)) AS SWS", "FROM SUSER_WORK_SKD WITH(NOLOCK) WHERE H_ID = :H_ID AND SHOP_ID = 'ALL') AS SWS"),
    ("WHERE IFD_DT = DATEADD(DD, -DAY(:FM_DT) +1, :FM_DT)",
     "WHERE H_ID = :H_ID AND S_ID = CASE WHEN ISNULL(:S_ID, '') = '' THEN S_ID ELSE :S_ID END AND IFD_DT = DATEADD(DD, -DAY(:FM_DT) +1, :FM_DT)"),
    ("AND SUSER_WORK_SKD.SUWS_ST = 'D'", "AND SUSER_WORK_SKD.SUWS_ST = 'D' AND SUSER_WORK.H_ID = :H_ID"),   # 파견 — 받은 매장 = 바깥 SHOP 이라 본사만
    ("WHERE SUSER_WORK.H_ID = SUSER_ARBEIT.H_ID", "WHERE " + _SW + "SUSER_WORK.H_ID = SUSER_ARBEIT.H_ID"),
]
_sql = load_spec(DW["main"])["retrieve"]
for _a, _b in _ADD:
    assert _sql.count(_a) == 1, f"{DW['main']}: '{_a[:40]}' 을 찾지 못함 — PB 원본이 바뀌었는지 확인"
    _sql = _sql.replace(_a, _b)
pbdw_db.OVERRIDE_SQL[DW["main"]] = _sql


def _iso(r: dict) -> dict:
    for k, v in r.items():
        if hasattr(v, "isoformat"):
            r[k] = v.isoformat()
    return r


def _month(ym: str):
    d = date(int(ym[:4]), int(ym[5:7]), 1)
    return d.isoformat(), d.replace(day=calendar.monthrange(d.year, d.month)[1]).isoformat()


def fetch_tab(conn: pyodbc.Connection, tab: str, h_id: str, s_id: str, b_id: str, shop_id: str,
              fm_dt: str = "", to_dt: str = "", ym: str = "") -> dict:
    dw = DW[tab]
    b_id = "" if b_id == "ALL" else b_id                  # PB: 지사·브랜드 빈 값 = 전체
    if tab in ("except", "salary"):
        args = {"h_id": h_id} if tab == "except" else {"h_id": h_id, "fm_dt": _month(ym)[0]}
        return {"dw": dw, "args": args, "rows": [_iso(dict(r)) for r in pbdw_db.retrieve(conn, dw, args)], "nested": {}}
    if tab == "main":
        args = {"h_id": h_id, "s_id": s_id, "b_id": b_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    else:
        fm, to = _month(ym)
        args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm, "to_dt": to}
        if tab == "move":
            args["b_id"] = b_id
    rows = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):     # 브랜드가 비면 브랜드별로 (원장 Seek)
        a = dict(args, s_id=sid)
        seek = pbdw_db.seek_shops_for(conn, dw, h_id, sid, shop_id)
        rows += [_iso(dict(r)) for r in pbdw_db.retrieve(conn, dw, a, seek_shops=seek)]
    out = {"dw": dw, "args": args, "rows": rows, "nested": {}}
    if tab == "extra":
        out["labels"] = extra_labels(conn, h_id)
    return out


def _txt(label: str, v, n: int):
    s = None if v is None else str(v).strip()
    if s == "":
        s = None
    if s is not None:
        check_varchar_bytes([(label, s, n)])
    return s


def save_except(conn: pyodbc.Connection, h_id: str, user_id: str, rows: list, deletes: list) -> dict:
    """인건비 제외 직원 — rows: [{_new, _line, cmn_id, orig_cmn_id, cmn_nm, live_yn, memo}], deletes: [cmn_id…] (저장된 줄)"""
    cur = conn.cursor()
    ins = upd = dele = 0
    key = "h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND cmnm_id = ? AND cmnp_id = '1' AND cmn_id = ?"
    try:
        for cid in deletes or []:
            cur.execute(f"DELETE common WHERE {key}", h_id, EXCEPT_ID, str(cid))
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        seen = set()
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            cid = _txt(f"{ln}Line 사번", r.get("cmn_id"), 20)
            if not cid:
                raise ValueError(f"{ln}Line 에 사번을 입력하세요.")
            if cid in seen:
                raise ValueError(f"{ln}Line 사번 {cid} 이(가) 두 번 있습니다.")
            seen.add(cid)
            nm = _txt(f"{ln}Line 이름", r.get("cmn_nm"), 50)
            memo = _txt(f"{ln}Line 메모", r.get("memo"), 200)
            live = "N" if str(r.get("live_yn") or "Y").upper() == "N" else "Y"
            if r.get("_new"):
                cur.execute(f"SELECT COUNT(*) FROM common WITH(NOLOCK) WHERE {key}", h_id, EXCEPT_ID, cid)
                if cur.fetchone()[0]:
                    raise ValueError(f"{ln}Line 사번 {cid} 은(는) 이미 등록되어 있습니다.")
                cur.execute("INSERT INTO common (h_id, s_id, shop_id, cmnm_id, cmn_id, cmnp_id, cmn_nm, cmn_value1, sys_yn, memo, live_yn, "
                            "cret_usrid, cret_dt) VALUES (?, 'ALL', 'ALL', ?, ?, '1', ?, 'Y', 'Y', ?, ?, ?, GETDATE())",
                            h_id, EXCEPT_ID, cid, nm, memo, live, user_id)
                ins += 1
            else:
                orig = str(r.get("orig_cmn_id") or cid)
                cur.execute(f"UPDATE common SET cmn_id = ?, cmn_nm = ?, memo = ?, live_yn = ?, mod_usrid = ?, mod_dt = GETDATE() WHERE {key}",
                            cid, nm, memo, live, user_id, h_id, EXCEPT_ID, orig)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd, "deleted": dele}


def excel_names(conn: pyodbc.Connection, h_id: str, ids: list) -> dict:
    """엑셀 사번 확인 (PB Ds_suser — suser.if_id 로 이름) → {사번: 이름}. 본사 직원에 없는 사번은 빠진다. (H_ID, IF_ID) 인덱스"""
    ids = sorted({str(x).strip() for x in ids or [] if str(x or "").strip()})
    out = {}
    cur = conn.cursor()
    for i in range(0, len(ids), 500):
        part = ids[i:i + 500]
        cur.execute("SELECT if_id, MAX(suser_nm) FROM suser WITH(NOLOCK) WHERE h_id = ? AND if_id IN ("
                    + ",".join("?" * len(part)) + ") GROUP BY if_id", h_id, *part)
        out.update({str(r[0]).strip(): r[1] for r in cur.fetchall()})
    return out


_AMT_MAX = 9999999999.99   # SUSER_SALARY 금액 decimal(12,2) (sys.columns)


def _amt(ln, v, label: str = "책정급여"):
    try:
        x = float(str(v if v is not None else 0).replace(",", "").strip() or 0)
    except ValueError:
        raise ValueError(f"{ln}Line {label}은(는) 숫자로 입력하세요.") from None
    if abs(x) > _AMT_MAX:
        raise ValueError(f"{ln}Line {label}이(가) 너무 큽니다.")
    return round(x, 2)


def save_salary(conn: pyodbc.Connection, h_id: str, ym: str, user_id: str, rows: list) -> dict:
    """인건비 등록 — rows: [{_line, _new, excel, suser_id, sus_stt_amt, info}] (사번 SUSER_SALARY.SUSER_ID 10 · 비고 INFO 200 바이트)"""
    sus_dt = _month(ym)[0]
    cur = conn.cursor()
    ins = upd = 0
    key = "h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND sus_dt = ? AND suser_id = ? AND sus_no = 100"
    try:
        news = [str(r.get("suser_id") or "").strip() for r in rows or [] if r.get("_new")]
        names = excel_names(conn, h_id, news) if news else {}
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            sid = _txt(f"{ln}Line 사번", r.get("suser_id"), 10)
            if not sid:
                raise ValueError(f"{ln}라인의 사번을 입력하시기 바랍니다. 사번은 필수값 입니다.")   # PB 문구
            amt = _amt(ln, r.get("sus_stt_amt"))
            info = _txt(f"{ln}Line 비고", r.get("info"), 200)
            new = bool(r.get("_new"))
            if new:
                if sid not in names:
                    raise ValueError(f"{ln}라인의 사번이 잘못 되었습니다. 확인 하시기 바랍니다.({sid})")   # PB 문구
                cur.execute(f"SELECT COUNT(*) FROM suser_salary WITH(NOLOCK) WHERE {key}", h_id, sus_dt, sid)
                new = not cur.fetchone()[0]
            if new:
                cur.execute("INSERT INTO suser_salary (h_id, s_id, shop_id, sus_dt, suser_id, sus_no, sus_stt_amt, sus_amt, sus_sum_amt, "
                            "sus_bs_amt, sus_add_amt, sus_com_amt, live_yn, info, cret_usrid, cret_dt) "
                            "VALUES (?, 'ALL', 'ALL', ?, ?, 100, ?, ?, 0, 0, 0, 0, 'Y', ?, ?, GETDATE())",
                            h_id, sus_dt, sid, amt, amt, info, user_id)
                ins += 1
            elif r.get("excel"):
                cur.execute("UPDATE suser_salary SET sus_stt_amt = ?, sus_amt = ?, sus_sum_amt = 0, sus_bs_amt = 0, sus_add_amt = 0, "
                            f"sus_com_amt = 0, info = ?, mod_usrid = ?, mod_dt = GETDATE() WHERE {key}",
                            amt, amt, info, user_id, h_id, sus_dt, sid)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
            else:
                cur.execute(f"UPDATE suser_salary SET sus_stt_amt = ?, info = ?, mod_usrid = ?, mod_dt = GETDATE() WHERE {key}",
                            amt, info, user_id, h_id, sus_dt, sid)
                upd += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}


# ═════════ 추가 비용 내역 ═════════
def extra_labels(conn: pyodbc.Connection, h_id: str) -> list:
    """금액 칸 이름 (PB dw_4.ue_retrieve — COMMON 'EXTRA_SALARY' 를 앞에서부터 ifd_amt1, 2 …)"""
    cur = conn.cursor()
    cur.execute("""SELECT TOP 4 cmn_nm FROM common WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = 'ALL' AND shop_id = 'ALL' AND cmnm_id = 'EXTRA_SALARY' ORDER BY cmn_id, cmnp_id""", h_id)
    return [str(r[0] or "").strip() for r in cur.fetchall()]


def extra_shops(conn: pyodbc.Connection, h_id: str) -> list:
    """엑셀 매장 ID 확인·[매장 ID 다운로드] 용 본사 매장 목록"""
    cur = conn.cursor()
    cur.execute("SELECT shop_id, shop_nm, s_id FROM shop WITH(NOLOCK) WHERE h_id = ? ORDER BY s_id, shop_id", h_id)
    return [{"shop_id": str(a).strip(), "shop_nm": b, "s_id": str(c).strip()} for a, b, c in cur.fetchall()]


def save_extra(conn: pyodbc.Connection, h_id: str, ym: str, user_id: str, rows: list, deletes: list) -> dict:
    """rows: [{_line, s_id, shop_id, ifd_amt1~4}] 고친 줄·엑셀 줄(있으면 UPDATE, 없으면 INSERT) / deletes: [{s_id, shop_id}]"""
    ifd_dt = _month(ym)[0]
    key = "h_id = ? AND s_id = ? AND shop_id = ? AND ifd_dt = ? AND ifd_no = ?"
    cur = conn.cursor()
    ins = upd = dele = 0
    try:
        for r in deletes or []:
            cur.execute(f"DELETE interface_data WHERE {key}", h_id, str(r.get("s_id")).strip(), str(r.get("shop_id")).strip(), ifd_dt, EXTRA_NO)
            dele += cur.rowcount if cur.rowcount and cur.rowcount > 0 else 0
        for i, r in enumerate(rows or [], 1):
            ln = r.get("_line") or i
            sid, shop = str(r.get("s_id") or "").strip(), str(r.get("shop_id") or "").strip()
            if not shop or not sid:
                raise ValueError(f"{ln}라인의 매장 ID를 입력하시기 바랍니다. 매장 ID는 필수값 입니다.")   # PB 문구
            amts = [_amt(ln, r.get(f"ifd_amt{n}"), "금액") for n in range(1, 5)]
            k = (h_id, sid, shop, ifd_dt, EXTRA_NO)
            cur.execute(f"SELECT COUNT(*) FROM interface_data WITH(NOLOCK) WHERE {key}", *k)
            if cur.fetchone()[0]:
                cur.execute("UPDATE interface_data SET ifd_amt1 = ?, ifd_amt2 = ?, ifd_amt3 = ?, ifd_amt4 = ?, mod_usrid = ?, mod_dt = GETDATE() "
                            f"WHERE {key}", *amts, user_id, *k)
                upd += 1
            else:
                cur.execute("SELECT COUNT(*) FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = ?", h_id, sid, shop)
                if not cur.fetchone()[0]:
                    raise ValueError(f"{ln}라인의 매장 ID가 잘못 되었습니다. 확인 하시기 바랍니다.({shop})")   # PB 문구
                cur.execute("INSERT INTO interface_data (h_id, s_id, shop_id, ifd_dt, ifd_no, ifd_amt1, ifd_amt2, ifd_amt3, ifd_amt4, live_yn, "
                            "cret_usrid, cret_dt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Y', ?, GETDATE())", *k, *amts, user_id)
                ins += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd, "deleted": dele}
