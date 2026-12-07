"""
bi_price_db.py  -  [CCSFG 2026-12-07 사용자 요청] 가격 바꾼 효과 (비즈니스 인사이트 — BiPriceEffect.jsx, 주인 계정만)

PB 에 없는 새 기능.
  ① 가격 변경: GOODS_HIST (상품 변경 이력 — [상품 검증] 변경이력 탭과 같은 표) 에서 기간 안에 gh_bf_uc(바꾸기 전 가격) ≠ gh_uc(바꾼 가격)
     상품을 찾을 매장 = common_db.goods_report_shop (매장 'ALL' 이면 본사 상품) — 기본 키 (H, S, SHOP, GD_ID, GH_DT) 앞부분 Seek
  ② 판매: STT_BSN_GD 를 바뀐 상품 ID 로 (H, S, GD_ID, BSN_DT) 인덱스 — 바꾸기 전 28일 / 바꾼 날부터 28일(어제까지)
     매장 'ALL' 이면 매장 조건 없이(bi_newgd_db.gd_shop_cond — 매장 IN 이면 기간 안 모든 상품 줄을 읽어 느림)
     하루 평균으로 비교한다(바꾼 뒤 날짜가 짧아도 비교 가능, 7일 미만이면 '아직 일러요' 표시)
  같은 상품을 여러 번 바꿨으면 바꾼 때마다 한 줄. 같은 날 여러 번이면 마지막 값.
"""

from datetime import date, datetime, timedelta
from decimal import Decimal

import pyodbc

from common_db import goods_report_shop

WIN = 28
MIN_AFTER = 7


def _f(v):
    return float(v) if isinstance(v, Decimal) else float(v or 0)


def fetch_price_effect(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    cur = conn.cursor()
    gshop = goods_report_shop(conn, h_id, s_id, shop_id or "ALL")
    cur.execute("""
        SELECT h.gd_id, CONVERT(CHAR(10), h.gh_dt, 23) AS dt, h.gh_dt, h.gh_bf_uc, h.gh_uc, g.gd_nm, ISNULL(mr.gdmr_nm, '') AS gdmr_nm
          FROM goods_hist h WITH(NOLOCK)
          LEFT JOIN goods g WITH(NOLOCK)
            ON g.h_id = h.h_id AND g.s_id = h.s_id AND g.shop_id = h.shop_id AND g.gd_id = h.gd_id
          LEFT JOIN goods_minor mr WITH(NOLOCK)
            ON mr.h_id = g.h_id AND mr.s_id = g.s_id AND mr.shop_id = g.shop_id AND mr.gdmr_id = g.gdmr_id
         WHERE h.h_id = ? AND h.s_id = ? AND h.shop_id = ?
           AND h.gh_dt >= ? AND h.gh_dt < DATEADD(day, 1, CAST(? AS date))
           AND h.gh_bf_uc IS NOT NULL AND h.gh_uc IS NOT NULL AND h.gh_bf_uc <> h.gh_uc
           AND h.gh_bf_uc > 0 AND h.gh_uc > 0""", h_id, s_id, gshop, fm_dt, to_dt)
    by = {}                                          # (상품, 날짜) → 같은 날 여러 번이면 처음 전 가격 → 마지막 가격
    for gd_id, dt, ts, bf, af, nm, mr in cur.fetchall():
        k = (gd_id, dt)
        c = by.get(k)
        if c is None:
            by[k] = {"gd_id": gd_id, "dt": dt, "t0": ts, "t1": ts, "bf": _f(bf), "af": _f(af), "gd_nm": nm or gd_id, "gdmr_nm": mr}
            continue
        if ts < c["t0"]:
            c["t0"], c["bf"] = ts, _f(bf)
        if ts > c["t1"]:
            c["t1"], c["af"] = ts, _f(af)
    changes = list(by.values())
    if not changes:
        return {"rows": [], "fm_dt": fm_dt, "to_dt": to_dt}

    yday = date.today() - timedelta(days=1)
    d0 = min(datetime.strptime(c["dt"], "%Y-%m-%d").date() for c in changes) - timedelta(days=WIN)
    d1 = min(yday, max(datetime.strptime(c["dt"], "%Y-%m-%d").date() for c in changes) + timedelta(days=WIN - 1))
    from bi_newgd_db import gd_shop_cond
    shop_frag, shop_params = gd_shop_cond(shop_id)
    ids = sorted({c["gd_id"] for c in changes})
    daily = {}                                       # gd_id → {date: (qty, amt)}
    for i in range(0, len(ids), 900):
        part = ids[i:i + 900]
        cur.execute(f"""
            SELECT gd_id, CONVERT(CHAR(10), bsn_dt, 23), SUM(sbg_real_qty), SUM(sbg_real_amt - sbg_dst_amt)
              FROM stt_bsn_gd WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? {shop_frag}
               AND gd_id IN ({','.join(['?'] * len(part))})
               AND bsn_dt BETWEEN ? AND ?
             GROUP BY gd_id, bsn_dt
            OPTION (RECOMPILE)""", h_id, s_id, *shop_params, *part, d0.isoformat(), d1.isoformat())
        for gd, d, q, a in cur.fetchall():
            daily.setdefault(gd, {})[d] = (_f(q), _f(a))

    rows = []
    for c in sorted(changes, key=lambda x: (x["dt"], x["gd_nm"]), reverse=True):
        cd = datetime.strptime(c["dt"], "%Y-%m-%d").date()
        b_days = [cd - timedelta(days=i) for i in range(1, WIN + 1)]
        a_days = [cd + timedelta(days=i) for i in range(WIN) if cd + timedelta(days=i) <= yday]
        dd = daily.get(c["gd_id"], {})

        def avg(days, j):
            return sum(dd.get(d.isoformat(), (0, 0))[j] for d in days) / len(days) if days else None
        bq, ba = avg(b_days, 0), avg(b_days, 1)
        aq, aa = avg(a_days, 0), avg(a_days, 1)

        def ch(a, b):
            return None if a is None or not b else round((a - b) / b * 100, 1)
        verdict = ""
        if len(a_days) < MIN_AFTER:
            verdict = "⏳ 아직 일러요"
        elif not ba and not aa:
            verdict = "➖ 판매 없음"
        elif not ba:
            verdict = "🆕 바꾼 뒤 팔림"
        elif aa is not None:
            if aa >= ba * 1.03:
                verdict = "👍 매출 늘어남"
            elif aa <= ba * 0.97:
                verdict = "👎 매출 줄어듦"
            else:
                verdict = "➖ 비슷함"
        rows.append({
            "gd_id": c["gd_id"], "gd_nm": c["gd_nm"], "gdmr_nm": c["gdmr_nm"], "ch_dt": c["dt"],
            "bf_uc": round(c["bf"]), "af_uc": round(c["af"]), "uc_rate": ch(c["af"], c["bf"]),
            "bf_qty": round(bq, 1), "af_qty": None if aq is None else round(aq, 1), "qty_rate": ch(aq, bq),
            "bf_amt": round(ba), "af_amt": None if aa is None else round(aa), "amt_rate": ch(aa, ba),
            "after_days": len(a_days), "verdict": verdict,
        })
    return {"rows": rows, "fm_dt": fm_dt, "to_dt": to_dt, "win": WIN}
