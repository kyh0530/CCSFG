"""
suw_rtv_pb_db.py  –  근태 조회 3화면 DB 모듈 (PB 화면 그대로)   [CCSFG 2026-12-17 신화푸드 회신 'CC 기준 통일']

전체 근태현황   PB w_suw_rtv_term_all — d_suw_rtv_suser_term_all / 본사 휴식시간 사용(Headquarters.suser_breaktime_yn='Y')이면 …_in_bk (교차표)
직원별 근태조회 PB w_suw_rtv_term     — 왼쪽 직원 d_suser_rtv + 탭1 '직원별 내역' d_suw_rtv_suser_term · 탭2 '매장별 합산 내역' d_suw_rtv_shop_sum
기간별 근태조회 PB w_suw_rtv_day      — d_suw_rtv_day
라우터: suw_rtv_pb_router.py (/api/suw-rtv) / 화면: SuwRtvTermAll.jsx · SuwRtvTerm.jsx · SuwRtvDay.jsx

전체 근태현황(교차표): 줄 = 근무일자, 칸 묶음 = 직원(이름순) × 출근·퇴근·(휴식)·상태.
  PB 는 이름으로 묶어 같은 이름의 두 사람이 한 칸에 겹친다 → 직원 ID 로 묶고 이름이 같으면 이름 뒤에 ID 를 붙인다.
  PB …_term_all 의 직원 이름 하위 쿼리는 본사·브랜드 조건이 없어 같은 ID 가 여럿이면 오류 → 조건을 붙인 조인으로 (값은 같음)
직원별 내역:
  - 다른 해는 함께 조회 못 함 (PB)
  - 근무 기록이 없는 날 자동 추가(PB ue_insert): 입사일~퇴사일 안, 어제 전날까지 — 근태 코드 S00015(미등록)·상태 'Q'·메모 '직원별 근태조회 자동생성'
    화면에만 더해지고, 근태 관리자가 [저장]하면 INSERT 된다(PB 와 같음 — NewModified 줄도 Update)
  - 저장은 근태 관리자만. 고치는 칸: 근태 코드·이동 매장·메모·상태
기간별 근태조회 저장(근태 관리자만): 근태 코드·출근·퇴근 → 근무(분) 다시 계산, 메모 = '관리자 ID: … 수정 시간: …' (PB 그대로)
직원 목록은 화면에 쓰는 칸만 읽는다 (PB d_suser_rtv 는 비밀번호·주민번호까지 읽음).
부하: SUSER_WORK PK (H,S,SHOP,SUSER_ID,SUW_DT,SUW_NO). 매장 '전체' 는 매장 목록 IN (seek_shops).
"""

import re
from datetime import date, datetime, timedelta

import pyodbc

from common_db import check_varchar_bytes
from pbdw import pbdw_db
from pbdw.srd_parser import load_spec

DW_DAY = "d_suw_rtv_day"
DW_TERM = "d_suw_rtv_suser_term"
DW_SUM = "d_suw_rtv_shop_sum"
NO_REG = "S00015"                       # PB 고정 코드: 미등록

# 기간별 근태조회 조회 순서: SUSER_WORK 기본 키는 (본사, 브랜드, 매장, 직원, 일자) 라 날짜만으로는 매장의 전 기간을 훑는다
#   (매장 '전체' 하루 조회가 200초 넘음) → 매장 → 직원 → 그 직원의 그 기간 순서로 찾게 조인 순서를 고정한다. 조건·결과는 PB 와 같음
_DAY_SQL = load_spec(DW_DAY)["retrieve"]
for _o, _n in (
    ("FROM shop with(nolock), suser with(nolock), suser_work with(nolock)",
     "FROM shop with(nolock)\n"
     " INNER LOOP JOIN suser with(nolock) ON shop.h_id = suser.h_id AND shop.s_id = suser.s_id AND shop.shop_id = suser.shop_id\n"
     " INNER LOOP JOIN suser_work with(nolock) ON suser_work.h_id = suser.h_id AND suser_work.s_id = suser.s_id\n"
     "   AND suser_work.shop_id = suser.shop_id AND suser_work.SUSER_ID = suser.SUSER_ID AND suser_work.suw_dt between :fm_dt and :to_dt"),
    ("AND suser_work.shop_id = case when :shop_id = 'ALL' then suser_work.shop_id else :shop_id end",
     "AND suser_work.shop_id = case when :shop_id = 'ALL' then suser_work.shop_id else :shop_id end\n"
     "   AND shop.h_id = :h_id AND shop.s_id = :s_id AND shop.shop_id = case when :shop_id = 'ALL' then shop.shop_id else :shop_id end"),
):
    _rx = re.compile(r"\s+".join(re.escape(t) for t in _o.split()), re.I)
    assert len(_rx.findall(_DAY_SQL)) == 1, f"{DW_DAY}: PB 원본이 바뀌었는지 확인 ({_o[:40]})"
    _DAY_SQL = _rx.sub(lambda _m, n=_n: n, _DAY_SQL)
pbdw_db.OVERRIDE_SQL[DW_DAY] = _DAY_SQL

AUTO_MEMO = "직원별 근태조회 자동생성"   # PB 문구
ABS_ST = ("W", "N", "H", "Y", "Q")      # 출근·퇴근·휴무·결근·미등 (d_suw_rtv_suser_term suw_abs_yn 값 목록)


def _iso(r: dict) -> dict:
    return {k: (v.isoformat() if hasattr(v, "isoformat") else v) for k, v in r.items()}


def _s(v) -> str:
    return str(v if v is not None else "").strip()


def breaktime_yn(conn: pyodbc.Connection, h_id: str) -> bool:
    cur = conn.cursor()
    cur.execute("SELECT ISNULL(suser_breaktime_yn, 'N') FROM headquarters WITH(NOLOCK) WHERE h_id = ?", h_id)
    r = cur.fetchone()
    return bool(r) and _s(r[0]).upper() == "Y"


def fetch_codes(conn: pyodbc.Connection, h_id: str, s_id: str) -> list:
    """근태 코드 (PB d_suws_dddw_list h, s, shop, 'A' = 화면 숨김 코드까지) + 시간 수정 허용(suws_time_mod_yn)"""
    cur = conn.cursor()
    cur.execute("""SELECT suws_id, ISNULL(suws_nm, suws_id), ISNULL(suws_time_mod_yn, 'N')
                     FROM suser_work_skd WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND ISNULL(live_yn, 'Y') = 'Y'
                    ORDER BY sort_no, suws_nm""", h_id, s_id)
    return [{"value": _s(a), "label": b, "time_mod": c == "Y"} for a, b, c in cur.fetchall()]


def fetch_shops(conn: pyodbc.Connection, h_id: str) -> list:
    """이동 매장 목록 (PB d_shop_dddw_list h, '', '')"""
    return [{"value": _s(r.get("shop_id")), "label": r.get("shop_nm")}
            for r in pbdw_db.retrieve(conn, "d_shop_dddw_list", {"h_id": h_id, "s_id": "", "b_id": ""}) if _s(r.get("shop_id"))]


def _names(items: list) -> dict:
    return {x["value"]: x["label"] for x in items if x["value"]}


# ═════════ 전체 근태현황 ═════════
def fetch_term_all(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    in_bk = breaktime_yn(conn, h_id)
    cur = conn.cursor()
    # 상태 이름: …_term_all = suws_prt_nm 우선 / …_in_bk = suws_nm (PB 그대로)
    nm = "suws_nm" if in_bk else "ISNULL(suws_prt_nm, suws_nm)"
    cur.execute(f"""
        SELECT w.suser_id, ISNULL(u.suser_nm, w.suser_id) AS suser_nm, w.suw_dt,
               ISNULL(w.suw_fm_tm, w.suw_real_fm_tm) AS fm, ISNULL(w.suw_to_tm, w.suw_real_to_tm) AS tt, ISNULL(k.nm, '') AS st
          FROM suser_work w WITH(NOLOCK)
          LEFT OUTER JOIN suser u WITH(NOLOCK)
            ON u.h_id = w.h_id AND u.s_id = w.s_id AND u.shop_id = w.shop_id AND u.suser_id = w.suser_id
          LEFT OUTER JOIN (SELECT suws_id, {nm} AS nm FROM suser_work_skd WITH(NOLOCK) WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL') k
            ON k.suws_id = w.suws_id
         WHERE w.h_id = ? AND w.s_id = ? AND w.shop_id = ? AND w.suw_dt BETWEEN ? AND ?
         ORDER BY w.suw_dt, w.suser_id, w.suw_no
    """, h_id, s_id, h_id, s_id, shop_id, fm_dt, to_dt)
    src = cur.fetchall()
    rest = {}
    if in_bk:
        cur.execute("""SELECT suser_id, suw_dt, SUM(suwa_tm) FROM suser_work_al WITH(NOLOCK)
                        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND suw_dt BETWEEN ? AND ? GROUP BY suser_id, suw_dt""",
                    h_id, s_id, shop_id, fm_dt, to_dt)
        rest = {(_s(a), b.date()): c for a, b, c in cur.fetchall()}
    names = {}
    for r in src:
        names.setdefault(_s(r[0]), _s(r[1]))
    dup = {n for n in names.values() if list(names.values()).count(n) > 1}
    people = [{"id": i, "nm": f"{n}({i})" if n in dup else n} for i, n in sorted(names.items(), key=lambda x: (x[0] == x[1], x[1], x[0]))]   # 직원 명부에 없는 ID(일용직 등)는 뒤로
    idx = {p["id"]: i for i, p in enumerate(people)}
    hm = lambda v: v.strftime("%H:%M") if v else ""   # noqa: E731  (PB 형식 HH:MM)
    days = {}
    for sid, _nm, dt, fm, tt, st in src:
        d = dt.date()
        row = days.setdefault(d, {"suw_dt": d.isoformat()})
        i = idx[_s(sid)]
        if f"c{i}_st" in row:                    # 하루에 두 번 근무한 줄(suw_no 2~) — 첫 출근 ~ 마지막 퇴근
            row[f"c{i}_to"] = hm(tt) or row[f"c{i}_to"]
            continue
        row.update({f"c{i}_fm": hm(fm), f"c{i}_to": hm(tt), f"c{i}_st": st})
        if in_bk:
            row[f"c{i}_rest"] = rest.get((_s(sid), d))
    return {"in_bk": in_bk, "people": people, "rows": [days[k] for k in sorted(days)]}


# ═════════ 직원별 근태조회 ═════════
def fetch_susers(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str) -> list:
    """왼쪽 직원 목록 (PB d_suser_rtv 앞쪽 칸, live_yn 인자 'Y' = 퇴사자까지). 근태분류는 이름으로"""
    cur = conn.cursor()
    cur.execute("""
        SELECT u.suser_id, u.suser_nm, u.live_yn, u.sort_no, ISNULL(m.susermr_nm, u.susermr_emp_id) AS emp_nm, u.if_id
          FROM suser u WITH(NOLOCK)
          LEFT OUTER JOIN suser_minor m WITH(NOLOCK)
            ON m.h_id = u.h_id AND m.s_id = u.s_id AND m.shop_id = 'ALL' AND m.susermr_id = u.susermr_emp_id
         WHERE u.h_id = ? AND u.s_id = ? AND u.shop_id = ?
         ORDER BY u.live_yn DESC, u.sort_no, u.suser_nm
    """, h_id, s_id, shop_id)
    cols = [d[0].lower() for d in cur.description]
    return [{k: (_s(v) if isinstance(v, str) else v) for k, v in zip(cols, r)} for r in cur.fetchall()]


def _auto_days(conn, h_id, s_id, shop_id, suser_id, fm_dt, to_dt, have: set) -> list:
    """PB ue_insert — 근무 기록이 없는 날"""
    cur = conn.cursor()
    cur.execute("""SELECT ISNULL(suser_fm_dt, '2000-01-01'), ISNULL(suser_to_dt, '2099-12-31') FROM suser WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND suser_id = ?""", h_id, s_id, shop_id, suser_id)
    r = cur.fetchone()
    if not r:
        return []
    fm = max(date.fromisoformat(fm_dt), r[0].date())
    to = min(date.fromisoformat(to_dt), r[1].date(), date.today() - timedelta(days=2))   # PB: 어제 이후는 만들지 않음
    # PB 는 달마다 '그 달 1일이 입사일보다 앞이면' 그 달을 건너뛴다 → 입사한 달(1일 입사가 아니면)은 만들지 않음
    if r[0].date().day != 1 and (fm.year, fm.month) == (r[0].year, r[0].month):
        fm = (fm.replace(day=1) + timedelta(days=32)).replace(day=1)
    out = []
    while fm <= to:
        if fm not in have:
            out.append(fm)
        fm += timedelta(days=1)
    return out


def fetch_term(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, suser_id: str, fm_dt: str, to_dt: str, ccu_st: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "suser_id": suser_id, "fm_dt": fm_dt, "to_dt": to_dt, "ccu_st": ccu_st}
    rows = [_iso(r) for r in pbdw_db.retrieve(conn, DW_TERM, args)]
    have = {date.fromisoformat(str(r["suw_dt"])[:10]) for r in rows}
    rows += [{"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "suser_id": suser_id, "suw_dt": f"{d.isoformat()}T00:00:00", "suw_no": 1,
              "suw_abs_yn": "Q", "suws_id": NO_REG, "memo": AUTO_MEMO, "live_yn": "Y", "_auto": True}
             for d in _auto_days(conn, h_id, s_id, shop_id, suser_id, fm_dt, to_dt, have)]
    rows.sort(key=lambda r: (str(r["suw_dt"]), r.get("suw_no") or 0))
    for r in rows:
        r["suws_id"] = _s(r.get("suws_id"))
        r["suw_shop_id"] = _s(r.get("suw_shop_id"))
    codes, shops = fetch_codes(conn, h_id, s_id), fetch_shops(conn, h_id)
    return {"dw": DW_TERM, "args": args, "rows": rows, "nested": {}, "codes": codes, "shops": shops,
            "dddw": {"suws_id": _names(codes), "suw_shop_id": _names(shops)}}


def fetch_shop_sum(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = pbdw_db.retrieve(conn, DW_SUM, args, seek_shops=pbdw_db.seek_shops_for(conn, DW_SUM, h_id, s_id, shop_id))
    return {"dw": DW_SUM, "args": args, "rows": rows, "nested": {}}


_KEY = "h_id = ? AND s_id = ? AND shop_id = ? AND suser_id = ? AND suw_dt = ? AND suw_no = ?"


def save_term(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, suser_id: str, rows: list, user: str) -> dict:
    """직원별 내역 저장. rows: [{suw_dt, suw_no, _auto, suws_id, suw_shop_id, memo, suw_abs_yn, chg:[고친 칸]}] — _auto = 자동으로 더한 날(INSERT)"""
    cur = conn.cursor()
    ins = upd = 0
    try:
        for r in rows:
            d = date.fromisoformat(str(r.get("suw_dt"))[:10])
            no = int(r.get("suw_no") or 1)
            key = (h_id, s_id, shop_id, suser_id, datetime(d.year, d.month, d.day), no)
            memo = _s(r.get("memo")) or None
            check_varchar_bytes([(f"{d} 메모", memo, 200), (f"{d} 근태 코드", _s(r.get("suws_id")), 10), (f"{d} 이동 매장", _s(r.get("suw_shop_id")), 10)])
            abs_yn = _s(r.get("suw_abs_yn"))
            if abs_yn and abs_yn not in ABS_ST:
                raise ValueError(f"{d} 상태 값이 올바르지 않습니다.")
            vals = {"suws_id": _s(r.get("suws_id")) or None, "suw_shop_id": _s(r.get("suw_shop_id")) or None, "memo": memo, "suw_abs_yn": abs_yn or None}
            if r.get("_auto"):
                cur.execute(f"SELECT 1 FROM suser_work WITH(NOLOCK) WHERE {_KEY}", key)
                if cur.fetchone():
                    raise ValueError(f"{d} 근무 기록이 그 사이에 생겼습니다. 다시 조회한 뒤 저장하세요.")
                cur.execute("""INSERT INTO suser_work (h_id, s_id, shop_id, suser_id, suw_dt, suw_no, suws_id, suw_shop_id, memo, suw_abs_yn,
                                                       live_yn, cret_usrid, cret_dt)
                               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Y', ?, GETDATE())""", *key, *vals.values(), user)
                ins += 1
                continue
            chg = [c for c in vals if c in (r.get("chg") or [])]
            if not chg:
                continue
            cur.execute(f"UPDATE suser_work SET {', '.join(f'{c} = ?' for c in chg)}, mod_usrid = ?, mod_dt = GETDATE() WHERE {_KEY}",
                        *[vals[c] for c in chg], user, *key)
            upd += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"inserted": ins, "updated": upd}


# ═════════ 기간별 근태조회 ═════════
def fetch_day(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str, ccu_st: str) -> dict:
    from suser_work.sua_cret_db import fetch_minor
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt, "ccu_st": ccu_st}
    keep = pbdw_db.visible_columns(DW_DAY, extra=("shop_id", "suw_no"))
    rows = [{k: v for k, v in _iso(r).items() if k in keep}
            for r in pbdw_db.retrieve(conn, DW_DAY, args, seek_shops=pbdw_db.seek_shops_for(conn, DW_DAY, h_id, s_id, shop_id))]
    for r in rows:
        for k in ("suws_id", "suw_shop_id", "susermr_emp_id"):
            r[k] = _s(r.get(k))
    codes = fetch_codes(conn, h_id, s_id)
    return {"dw": DW_DAY, "args": args, "rows": rows, "nested": {}, "codes": codes,
            "dddw": {"suws_id": _names(codes), "suw_shop_id": _names(fetch_shops(conn, h_id)),
                     "susermr_emp_id": _names(fetch_minor(conn, h_id, s_id, "ALL"))}}


def _dtm(v):
    s = _s(v)
    return datetime.fromisoformat(s[:19]) if s else None


def save_day(conn: pyodbc.Connection, h_id: str, s_id: str, rows: list, user: str) -> dict:
    """기간별 근태 저장 (근태 관리자). rows: [{shop_id, suser_id, suw_dt, suw_no, suws_id, suw_fm_tm, suw_to_tm, chg:[고친 칸], _line}]"""
    cur = conn.cursor()
    n = 0
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    try:
        for r in rows:
            chg = [c for c in ("suws_id", "suw_fm_tm", "suw_to_tm") if c in (r.get("chg") or [])]
            if not chg:
                continue
            fm, tt = _dtm(r.get("suw_fm_tm")), _dtm(r.get("suw_to_tm"))
            if fm and tt and fm > tt:
                raise ValueError(f"{r.get('_line') or ''} 라인의 퇴근시간은 출근시간보다 작을수 없습니다.")   # PB 문구
            vals = {"suws_id": _s(r.get("suws_id")) or None, "suw_fm_tm": fm, "suw_to_tm": tt}
            tot = int((tt - fm).total_seconds() // 60) if fm and tt else None
            memo = f"관리자 ID: {user} 수정 시간: {now}"
            check_varchar_bytes([("메모", memo, 200), ("근태 코드", vals["suws_id"], 10)])
            d = date.fromisoformat(str(r.get("suw_dt"))[:10])
            cur.execute(f"UPDATE suser_work SET {', '.join(f'{c} = ?' for c in chg)}, suw_tot_tm = ?, memo = ? WHERE {_KEY}",
                        *[vals[c] for c in chg], tot, memo, h_id, s_id, _s(r.get("shop_id")), _s(r.get("suser_id")),
                        datetime(d.year, d.month, d.day), int(r.get("suw_no") or 1))
            n += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return {"updated": n}
