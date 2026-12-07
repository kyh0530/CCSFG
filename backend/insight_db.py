"""
insight_db.py  -  [CCSFG 2026-12-07 사용자 요청] '오늘 봐야 할 것' 이상 신호 (대시보드 아래 카드, InsightCards.jsx — 매장 계정 제외)

PB 에 없는 새 기능. 마감 집계 STT_BSN_MST 만 읽는다(원장 BSN_* 은 읽지 않음).
  fetch_anomalies(conn, h_id, s_id, shop_id, base_dt)
    - 기준일과 같은 요일 앞 4주(기준일 -7·-14·-21·-28) 다섯 날을 매장·영업일 단위로 한 번에 읽고(SELECT 1번)
    - 매장마다 기준일을 '평소'(앞 4주 중 영업한 날 평균)와 비교해 튀는 것만 카드로 돌려준다 (계산은 파이썬)
  판정 기준(_RULES 아래 상수) — 숫자를 바꾸면 카드 수가 바뀐다. AI 를 쓰지 않는다.
매장 조건: common_db.build_hq_shop_seek_filter (브랜드·매장 IN) + OPTION (RECOMPILE) — 대시보드와 같은 방식(§22)
"""

from datetime import datetime, timedelta
from decimal import Decimal

import pyodbc

from common_db import build_hq_shop_seek_filter

# ── 판정 기준 ──
MIN_BASE_NET = 300_000        # 평소 매출이 이보다 작은 매장은 매출 증감을 보지 않는다 (작은 금액은 흔들림이 큼)
SALES_DROP = -0.40            # 평소보다 40% 넘게 줄면
SALES_JUMP = 0.60             # 평소보다 60% 넘게 늘면
CCL_RATIO = 2.0               # 취소 금액이 평소의 2배 넘고
CCL_MIN = 200_000             #   20만원 넘으면 (10만원이면 한 본사 73매장 중 9곳이 걸려 너무 많았다, 2026-12-07 확인)
RTN_RATIO = 2.0               # 반품도 같은 기준
RTN_MIN = 200_000
DST_PT = 0.05                 # 할인율이 평소보다 5%p 넘게 높고
DST_MIN = 50_000              #   할인 금액 5만원 넘으면
STAFF_CCL_MIN = 100_000       # [매장 체크] 그날 취소 금액이 이보다 큰 매장만 원장(BSN_MST)을 열어 담당자별로 본다
STAFF_SHARE = 0.70            #   한 결제 담당자가 그 매장 취소 금액의 70% 이상이고
STAFF_CNT = 3                 #   취소 3건 이상이며
STAFF_MIN_PEOPLE = 2          #   그날 결제한 담당자가 2명 이상일 때 (혼자 일한 날은 몰림이 아님)
STAFF_MAX_SHOPS = 20          #   원장을 여는 매장 수 상한 (취소 금액 큰 순) — 부하 제한
MAX_CARDS = 12               # 처음 보이는 카드 수 (나머지는 [모두 보기])
PER_KIND = 4                  # 한 종류(취소 등)가 카드를 다 차지하지 않게 종류마다 최대 4장

MENU_DAY = "m_54"                         # 일 매출 현황
MENU_CCL = "m_bsn_ccl_term_analysis"      # 취소 분석
MENU_DST = "m_bsn_dst_term"               # 할인 분석


def _num(v):
    if v is None:
        return 0
    if isinstance(v, Decimal):
        return float(v)
    return v


def _staff_cancel(cur, h_id: str, s_id: str, shop_id: str, bsn_dt: str):
    """한 매장·하루 영수증(BSN_MST, 기본 키 H·S·SHOP·BSN_DT 로 Seek)을 결제 담당자별로 묶어 취소가 한 명에게 몰렸는지.
    취소 = 취소 분석 화면(d_bsn_ccl_term_analysis)과 같은 조건: live_yn = 'N'(주문 통째 취소) 또는 b_ccl_amt > 0(상품 취소)
    담당자 = 결제 담당자(b_crg_suser_id), 비면 판매 담당자(b_suser_id) — 취소 분석 화면의 같은 칸. 이름은 SUSER.if_id(POS 담당자 ID)"""
    cur.execute("""
        SELECT ISNULL(NULLIF(b_crg_suser_id, ''), ISNULL(b_suser_id, '')) AS staff,
               COUNT(*) AS ord_cnt,
               SUM(CASE WHEN live_yn = 'N' OR b_ccl_amt > 0 THEN 1 ELSE 0 END) AS ccl_cnt,
               SUM(CASE WHEN live_yn = 'N' THEN CASE WHEN b_ccl_amt > 0 THEN b_ccl_amt ELSE b_amt END
                        WHEN b_ccl_amt > 0 THEN b_ccl_amt ELSE 0 END) AS ccl_amt
          FROM bsn_mst WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ? AND bsn_dt = ?
         GROUP BY ISNULL(NULLIF(b_crg_suser_id, ''), ISNULL(b_suser_id, ''))""", h_id, s_id, shop_id, bsn_dt)
    rows = [(r[0], int(r[1] or 0), int(r[2] or 0), _num(r[3])) for r in cur.fetchall()]
    people = [r for r in rows if r[0] and r[1] - r[2] > 0]          # 그날 정상 결제가 있었던 담당자
    all_amt = sum(r[3] for r in rows)
    all_cnt = sum(r[2] for r in rows)
    if len(people) < STAFF_MIN_PEOPLE or all_amt <= 0:
        return None
    top = max(rows, key=lambda r: r[3])
    if not top[0] or top[2] < STAFF_CNT or top[3] / all_amt < STAFF_SHARE:
        return None
    cur.execute("""SELECT TOP 1 suser_nm FROM suser WITH(NOLOCK)
                    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND (suser_id = ? OR if_id = ?)
                    ORDER BY CASE WHEN suser_id = ? THEN 0 ELSE 1 END""", h_id, s_id, shop_id, top[0], top[0], top[0])
    r = cur.fetchone()
    nm = (r[0] if r and r[0] else "") or top[0]
    return {"nm": nm, "cnt": top[2], "amt": top[3], "all_cnt": all_cnt, "all_amt": all_amt, "share": top[3] / all_amt}


def fetch_anomalies(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, base_dt: str) -> dict:
    base = datetime.strptime(base_dt, "%Y-%m-%d")
    days = [(base - timedelta(days=7 * i)).strftime("%Y-%m-%d") for i in range(5)]   # 기준일 + 같은 요일 앞 4주
    cur = conn.cursor()

    if shop_id and shop_id != "ALL":
        cond, cparams = "AND s_id = ? AND shop_id = ?", [s_id, shop_id]
    else:
        cond, cparams = build_hq_shop_seek_filter(conn, h_id, s_id)

    cur.execute(f"""
        SELECT s_id, shop_id, CONVERT(CHAR(10), bsn_dt, 23) AS dt,
               SUM(sb_amt) AS tot, SUM(sb_real_amt - sb_dst_amt) AS net,
               SUM(sb_ccl_amt) AS ccl, SUM(sb_ccl_cnt) AS ccl_cnt,
               SUM(sb_rtn_amt) AS rtn, SUM(sb_gd_dst_amt + sb_dst_amt) AS dst,
               SUM(sb_ord_cnt) AS ord_cnt
          FROM stt_bsn_mst WITH(NOLOCK)
         WHERE h_id = ? {cond} AND bsn_dt IN (?, ?, ?, ?, ?) AND live_yn = 'Y'
         GROUP BY s_id, shop_id, bsn_dt
        OPTION (RECOMPILE)""", h_id, *cparams, *days)
    by_shop = {}
    for r in cur.fetchall():
        k = (r[0], r[1])
        by_shop.setdefault(k, {})[r[2]] = {
            "tot": _num(r[3]), "net": _num(r[4]), "ccl": _num(r[5]), "ccl_cnt": _num(r[6]),
            "rtn": _num(r[7]), "dst": _num(r[8]), "ord": _num(r[9]),
        }

    names = {}
    if by_shop:
        if s_id:
            cur.execute("SELECT s_id, shop_id, shop_nm FROM shop WITH(NOLOCK) WHERE h_id = ? AND s_id = ?", h_id, s_id)
        else:
            cur.execute("SELECT s_id, shop_id, shop_nm FROM shop WITH(NOLOCK) WHERE h_id = ?", h_id)
        names = {(r[0], r[1]): (r[2] or r[1]) for r in cur.fetchall()}

    cards = []
    for k, dd in by_shop.items():
        past = [dd[d] for d in days[1:] if d in dd and dd[d]["tot"] > 0]
        if not past:
            continue                                   # 비교할 평소가 없음 (새 매장 등)
        n = len(past)
        avg = {f: sum(p[f] for p in past) / n for f in ("tot", "net", "ccl", "ccl_cnt", "rtn", "dst", "ord")}
        avg_dst_rate = (sum(p["dst"] for p in past) / sum(p["tot"] for p in past)) if sum(p["tot"] for p in past) else 0
        t = dd.get(days[0])
        shop = {"s_id": k[0], "shop_id": k[1], "shop_nm": names.get(k, k[1]), "base_days": n}

        def add(kind, level, title, value, usual, menu, score):
            cards.append({**shop, "kind": kind, "level": level, "title": title,
                          "value": round(value), "usual": round(usual), "menu_id": menu, "score": score})

        if not t or t["tot"] <= 0:
            if avg["net"] >= MIN_BASE_NET:
                add("closed", "info", "마감 자료가 없습니다 (쉬는 날이 아니면 마감 확인)", 0, avg["net"], MENU_DAY, 1.0)
            continue
        if avg["net"] >= MIN_BASE_NET:
            ch = (t["net"] - avg["net"]) / avg["net"]
            if ch <= SALES_DROP:
                add("sales_down", "warn", f"매출이 평소보다 {abs(ch) * 100:.0f}% 적습니다", t["net"], avg["net"], MENU_DAY, 2 + abs(ch))
            elif ch >= SALES_JUMP:
                add("sales_up", "good", f"매출이 평소보다 {ch * 100:.0f}% 많습니다", t["net"], avg["net"], MENU_DAY, 1 + ch / 2)
        if t["ccl"] >= CCL_MIN and t["ccl"] >= CCL_RATIO * max(avg["ccl"], 1):
            x = t["ccl"] / max(avg["ccl"], 1)
            cnt = f" (주문취소 {int(t['ccl_cnt'])}건)" if t["ccl_cnt"] else ""      # SB_CCL_CNT 는 주문 통째 취소만 센다(상품취소는 0)
            add("cancel", "bad", (f"취소 금액이 평소의 {x:.1f}배입니다" if avg["ccl"] >= 1 else "평소 없던 취소가 있습니다") + cnt,
                t["ccl"], avg["ccl"], MENU_CCL, 3 + min(x, 10) / 2)
        if t["rtn"] >= RTN_MIN and t["rtn"] >= RTN_RATIO * max(avg["rtn"], 1):
            x = t["rtn"] / max(avg["rtn"], 1)
            add("return", "bad", f"반품 금액이 평소의 {x:.1f}배입니다" if avg["rtn"] >= 1 else "평소 없던 반품이 있습니다",
                t["rtn"], avg["rtn"], MENU_CCL, 3 + min(x, 10) / 2)
        rate = t["dst"] / t["tot"] if t["tot"] else 0
        if t["dst"] >= DST_MIN and rate - avg_dst_rate >= DST_PT:
            add("discount", "warn", f"할인율 {rate * 100:.1f}% (평소 {avg_dst_rate * 100:.1f}%)", t["dst"], avg["dst"], MENU_DST,
                2 + (rate - avg_dst_rate) * 10)

    # [매장 체크] 결제 담당자 한 명에게 취소가 몰림 — 그날 취소가 큰 매장만(최대 STAFF_MAX_SHOPS) 원장을 매장·영업일 키로 연다
    hot = sorted(((k, dd[days[0]]["ccl"]) for k, dd in by_shop.items()
                  if days[0] in dd and dd[days[0]]["ccl"] >= STAFF_CCL_MIN), key=lambda x: -x[1])[:STAFF_MAX_SHOPS]
    for k, _ in hot:
        st = _staff_cancel(cur, h_id, k[0], k[1], base_dt)
        if st:
            cards.append({"s_id": k[0], "shop_id": k[1], "shop_nm": names.get(k, k[1]), "base_days": 0,
                          "kind": "ccl_staff", "level": "bad",
                          "title": f"취소 {st['all_cnt']}건 중 {st['cnt']}건이 결제 담당자 {st['nm']} 한 명에게서 나왔습니다",
                          "value": round(st["amt"]), "usual": round(st["all_amt"]), "usual_label": "매장 전체 취소",
                          "menu_id": MENU_CCL, "score": 3.5 + st["share"]})

    cards.sort(key=lambda c: -c["score"])
    picked, per = [], {}
    for c in cards:
        if len(picked) >= MAX_CARDS:
            break
        if per.get(c["kind"], 0) >= PER_KIND:
            continue
        per[c["kind"]] = per.get(c["kind"], 0) + 1
        picked.append(c)
    # 처음 보이는 12장(종류별 4장까지, 골고루) 다음에 나머지를 점수 순으로 붙여 전부 보낸다 — 화면 [모두 보기] 로 펼침
    rest = [c for c in cards if c not in picked]
    return {"base_dt": base_dt, "compare_days": days[1:], "shop_cnt": len(by_shop),
            "cards": picked + rest, "first": len(picked), "more": len(rest)}
