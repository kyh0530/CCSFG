"""
bi_goal_db.py  -  [CCSFG 2026-12-07 사용자 요청] 이달 목표 달성 예상 (비즈니스 인사이트 — BiGoalForecast.jsx, 주인 계정만)

PB 에 없는 새 기능. 읽는 것
  - 목표: BSN_TARGET (bt_st 'M', bt_no 'YYYYMM', live_yn 'Y') 의 bt_bsn_amt — [영업 목표 분석] 의 '목표매출' 과 같은 칸
          기본 키 (H, S, SHOP, BT_ST, BT_NO) — 브랜드 매장 IN 으로 Seek
  - 매출: STT_BSN_MST 순매출(sb_real_amt − sb_dst_amt, CCSFG 매출 공식) — 이달 1일 ~ 어제, 그리고 요일 평균용 어제 기준 앞 28일
          매장 조건 common_db.build_shop_seek_filter (매장 'ALL' → 브랜드 매장 IN, §22)
예상 = 어제까지 실적 + 남은 날(오늘~말일)마다 '그 요일의 최근 4주 평균' 을 더한 값 (쉬는 요일은 0)
지난 달을 고르면 남은 날이 없어 예상 = 실적. 목표가 없는 매장(2026-12 신화 전 매장)도 볼 수 있게 지난달 실적·지난달 대비를 같이 준다.
"""

import calendar
from datetime import date, datetime, timedelta
from decimal import Decimal

import pyodbc

from common_db import build_shop_seek_filter


def _f(v):
    return float(v) if isinstance(v, Decimal) else float(v or 0)


def fetch_goal(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, ym: str, today: date | None = None) -> dict:
    today = today or date.today()
    y, m = int(ym[:4]), int(ym[5:7])
    m_first = date(y, m, 1)
    m_last = date(y, m, calendar.monthrange(y, m)[1])
    yday = today - timedelta(days=1)
    act_to = min(m_last, yday)                       # 실적은 어제까지(마감된 날)
    hist_to = min(yday, m_last)                      # 요일 평균은 실적 끝 기준 앞 28일
    hist_fm = hist_to - timedelta(days=27)
    p_last = m_first - timedelta(days=1)            # 지난달 (목표가 없어도 비교할 수 있게)
    p_first = p_last.replace(day=1)
    read_fm = min(p_first, hist_fm)
    cur = conn.cursor()

    shop_frag, shop_params = build_shop_seek_filter(conn, h_id, s_id, shop_id or "ALL", "shop_id")
    sales = {}                                       # shop_id → {date: net}
    if act_to >= read_fm:
        cur.execute(f"""
            SELECT shop_id, CONVERT(CHAR(10), bsn_dt, 23), SUM(sb_real_amt - sb_dst_amt)
              FROM stt_bsn_mst WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? {shop_frag}
               AND bsn_dt BETWEEN ? AND ? AND live_yn = 'Y'
             GROUP BY shop_id, bsn_dt""", h_id, s_id, *shop_params, read_fm.isoformat(), max(act_to, hist_to).isoformat())
        for sh, d, v in cur.fetchall():
            sales.setdefault(sh, {})[d] = _f(v)

    t_frag, t_params = build_shop_seek_filter(conn, h_id, s_id, shop_id or "ALL", "shop_id")
    cur.execute(f"""
        SELECT shop_id, SUM(ISNULL(bt_bsn_amt, 0))
          FROM bsn_target WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? {t_frag} AND bt_st = 'M' AND bt_no = ? AND live_yn = 'Y'
         GROUP BY shop_id""", h_id, s_id, *t_params, f"{y:04d}{m:02d}")
    target = {r[0]: _f(r[1]) for r in cur.fetchall()}

    cur.execute("SELECT shop_id, shop_nm, ISNULL(sort_no, 9999) FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ?", h_id, s_id)
    shops = {r[0]: (r[1] or r[0], r[2]) for r in cur.fetchall()}

    remain = [m_first + timedelta(days=i) for i in range((m_last - m_first).days + 1)]
    remain = [d for d in remain if d > act_to]
    hist_days = [hist_fm + timedelta(days=i) for i in range(28)]

    rows = []
    for sh in sorted(set(sales) | set(target), key=lambda s: (shops.get(s, ("", 9999))[1], s)):
        if shop_id and shop_id != "ALL" and sh != shop_id:
            continue
        sd = sales.get(sh, {})
        actual = sum(v for d, v in sd.items() if m_first.isoformat() <= d <= act_to.isoformat())
        prev = sum(v for d, v in sd.items() if p_first.isoformat() <= d <= p_last.isoformat())
        by_wd = {}
        for d in hist_days:
            by_wd.setdefault(d.weekday(), []).append(sd.get(d.isoformat(), 0.0))
        wd_avg = {k: sum(v) / len(v) for k, v in by_wd.items()}
        rest = sum(wd_avg.get(d.weekday(), 0.0) for d in remain)
        forecast = actual + rest
        tgt = target.get(sh, 0.0)
        need = (tgt - actual) / len(remain) if remain and tgt > actual else 0
        usual_day = sum(wd_avg.values()) / 7 if wd_avg else 0
        rows.append({
            "shop_id": sh, "shop_nm": shops.get(sh, (sh,))[0],
            "target": round(tgt), "actual": round(actual), "forecast": round(forecast),
            "act_rate": round(actual / tgt * 100, 1) if tgt else None,
            "fc_rate": round(forecast / tgt * 100, 1) if tgt else None,
            "gap": round(forecast - tgt) if tgt else None,
            "need_day": round(need), "usual_day": round(usual_day),
            "prev": round(prev), "vs_prev": round(forecast / prev * 100, 1) if prev else None,
        })
    tot = {k: sum(r[k] for r in rows) for k in ("target", "actual", "forecast", "prev")}
    tot["vs_prev"] = round(tot["forecast"] / tot["prev"] * 100, 1) if tot["prev"] else None
    tot["act_rate"] = round(tot["actual"] / tot["target"] * 100, 1) if tot["target"] else None
    tot["fc_rate"] = round(tot["forecast"] / tot["target"] * 100, 1) if tot["target"] else None
    return {
        "ym": f"{y:04d}-{m:02d}", "act_to": act_to.isoformat() if act_to >= m_first else None,
        "days_total": (m_last - m_first).days + 1, "days_left": len(remain),
        "prev_ym": p_first.strftime("%Y-%m"), "hist_fm": hist_fm.isoformat(), "hist_to": hist_to.isoformat(),
        "rows": rows, "total": tot, "no_target": sum(1 for r in rows if not r["target"]),
        "generated": datetime.now().isoformat(timespec="seconds"),
    }
