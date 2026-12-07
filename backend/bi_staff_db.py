"""
bi_staff_db.py  -  [CCSFG 2026-12-07 사용자 요청] 시간대 인력 점검 (비즈니스 인사이트 — BiStaffHour.jsx, 주인 계정만)

PB 에 없는 새 기능. 한 매장·기간(최대 62일)
  ① 시간대 매출: STT_BSN_TM (sbt_st 'STS' — VAT 포함 줄만, 대시보드·데이파트와 같음) 순매출(sbt_real_amt − sbt_dst_amt)·주문 수
     tm_id − 1 = 시각 (데이파트 분석과 같음). 기본 키 (H, S, SHOP, BSN_DT, …) Seek
  ② 일한 사람: SUSER_WORK 의 실제 출근·퇴근(SUW_FM_TM·SUW_TO_TM, 둘 다 있는 줄, live_yn 'Y') — 한 시간 안에 30분 이상 있었으면 그 시간 1명
     근무 날짜(SUW_DT)를 영업일로 본다(자정 넘는 근무는 같은 영업일의 0~5시로)
     기본 키 (H, S, SHOP, SUSER_ID, SUW_DT, SUW_NO) — 매장까지 Seek 후 날짜로 거름(매장 근무 기록 전체를 훑음 → 기간 62일 제한)
  ③ 평일(월~금)·주말(토·일)로 나눠 시간마다 하루 평균 매출·평균 인원·1명당 매출
"""

from datetime import date, datetime, timedelta
from decimal import Decimal

import pyodbc


def _f(v):
    return float(v) if isinstance(v, Decimal) else float(v or 0)


def _dt(v):
    if v is None:
        return None
    if isinstance(v, datetime):
        return v
    try:
        return datetime.fromisoformat(str(v))
    except ValueError:
        return None


def fetch_staff_hour(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    cur = conn.cursor()
    cur.execute("""
        SELECT CONVERT(CHAR(10), bsn_dt, 23), tm_id, SUM(sbt_real_amt) - ISNULL(SUM(sbt_dst_amt), 0), SUM(sbt_ord_cnt)
          FROM stt_bsn_tm WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt BETWEEN ? AND ? AND sbt_st = 'STS'
         GROUP BY bsn_dt, tm_id""", h_id, s_id, shop_id, fm_dt, to_dt)
    sales = {}                                   # (date, hour) → [amt, cnt]
    open_days = set()
    for d, tm, amt, cnt in cur.fetchall():
        try:
            hr = int(tm) - 1
        except (TypeError, ValueError):
            continue
        if not 0 <= hr <= 23:
            continue
        sales[(d, hr)] = [_f(amt), _f(cnt)]
        if _f(amt):
            open_days.add(d)

    cur.execute("""
        SELECT suser_id, CONVERT(CHAR(10), suw_dt, 23), suw_fm_tm, suw_to_tm
          FROM suser_work WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ? AND suw_dt BETWEEN ? AND ?
           AND ISNULL(live_yn, 'Y') = 'Y' AND suw_fm_tm IS NOT NULL AND suw_to_tm IS NOT NULL""",
                h_id, s_id, shop_id, fm_dt, to_dt)
    staff = {}                                   # (date, hour) → set(사람)
    people = set()
    for sid, d, fm, to in cur.fetchall():
        fm, to = _dt(fm), _dt(to)
        if not fm or not to or to <= fm or (to - fm) > timedelta(hours=20):
            continue
        people.add(sid)
        t = fm.replace(minute=0, second=0, microsecond=0)
        while t < to:
            nxt = t + timedelta(hours=1)
            inside = (min(nxt, to) - max(t, fm)).total_seconds()
            if inside >= 1800:
                staff.setdefault((d, t.hour), set()).add(sid)
            t = nxt

    days = sorted(open_days)
    out = {}
    for kind, pick in (("weekday", lambda d: d.weekday() < 5), ("weekend", lambda d: d.weekday() >= 5)):
        ds = [d for d in days if pick(date.fromisoformat(d))]
        rows = []
        for hr in range(24):
            amt = sum(sales.get((d, hr), [0, 0])[0] for d in ds)
            cnt = sum(sales.get((d, hr), [0, 0])[1] for d in ds)
            ppl = sum(len(staff.get((d, hr), ())) for d in ds)
            if not amt and not ppl:
                continue
            n = len(ds) or 1
            avg_amt, avg_ppl = amt / n, ppl / n
            rows.append({"hour": hr, "hour_nm": f"{hr:02d}시", "amt": round(avg_amt), "ord_cnt": round(cnt / n, 1),
                         "staff": round(avg_ppl, 1), "per_staff": round(avg_amt / avg_ppl) if avg_ppl >= 0.5 else None})
        valid = [r["per_staff"] for r in rows if r["per_staff"] is not None and r["amt"] > 0]
        tot_staff = sum(r["staff"] for r in rows)
        avg_ps = sum(r["amt"] for r in rows) / tot_staff if tot_staff >= 0.5 else 0   # 근태 기록이 없으면 0(화면에서 '-')
        for r in rows:
            ps = r["per_staff"]
            r["flag"] = ("" if ps is None or not valid else
                         "🔻 사람 대비 매출 적음" if ps < avg_ps * 0.6 else
                         "🔺 사람 대비 매출 많음" if ps > avg_ps * 1.5 else "")
            if r["staff"] < 0.5 and r["amt"] > 0:
                r["flag"] = "❔ 근태 기록 없음"
        out[kind] = {"days": len(ds), "rows": rows, "avg_per_staff": round(avg_ps)}
    return {"shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt, "people": len(people),
            "work_rows": sum(len(v) for v in staff.values()), **out}
