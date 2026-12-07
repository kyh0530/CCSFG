"""
bi_newgd_db.py  -  [CCSFG 2026-12-07 사용자 요청] 신메뉴 성적 (비즈니스 인사이트 — BiNewGoods.jsx, 주인 계정만)

PB 에 없는 새 기능.
  ① 새 상품: GOODS 중 등록일(cret_dt)이 고른 기간 안 — 상품을 찾을 매장 = common_db.goods_report_shop (매장 'ALL' 이면 본사 상품)
     기본 키 (H, S, SHOP, GD_ID) 앞부분 Seek 후 등록일로 거름
  ② 판매: STT_BSN_GD 를 새 상품 ID 로 (H, S, GD_ID, BSN_DT) 인덱스 — 매장 'ALL' 이면 매장 조건 없이(gd_shop_cond), 첫 판매일부터 1주씩 8주
  ③ 비교: 같은 소분류의 다른 상품(새 상품 제외)이 최근 28일 하루에 몇 개 팔렸는지(팔린 상품 평균)
     새 상품의 최근 14일(첫 판매가 그보다 늦으면 첫 판매 뒤) 하루 판매를 그것과 견준다
  판정: 소분류 평균의 100% 이상 '⭐ 자리 잡음' · 50% 이상 '🙂 보통' · 그 아래 '💤 부진'
        4주 넘게 팔았고 최근 2주가 처음 2주의 60% 아래면 '📉 꺾임' 을 덧붙임 · 판매 7일 미만은 '⏳ 아직 일러요'
"""

from datetime import date, datetime, timedelta
from decimal import Decimal

import pyodbc

from common_db import build_shop_seek_filter, goods_report_shop

WEEKS = 8


def _f(v):
    return float(v) if isinstance(v, Decimal) else float(v or 0)


def gd_shop_cond(shop_id: str):
    """상품 ID 로 STT_BSN_GD 를 찾을 때의 매장 조건 — 매장 'ALL' 이면 조건 없음((H, S, GD_ID, BSN_DT) 인덱스로 상품·날짜만 찾음.
    브랜드 매장 IN 을 붙이면 매장마다 그 기간의 모든 상품 줄을 읽어 2026-12-07 로컬 측정 130초), 한 매장이면 shop_id = ?
    사용: bi_newgd_db · bi_price_db"""
    if shop_id and shop_id != "ALL":
        return "AND shop_id = ?", [shop_id]
    return "", []


def _daily(cur, h_id, s_id, shop_frag, shop_params, ids, fm, to):
    out = {}
    for i in range(0, len(ids), 900):
        part = ids[i:i + 900]
        cur.execute(f"""
            SELECT gd_id, CONVERT(CHAR(10), bsn_dt, 23), SUM(sbg_real_qty), SUM(sbg_real_amt - sbg_dst_amt)
              FROM stt_bsn_gd WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? {shop_frag}
               AND gd_id IN ({','.join(['?'] * len(part))})
               AND bsn_dt BETWEEN ? AND ?
             GROUP BY gd_id, bsn_dt
            OPTION (RECOMPILE)""", h_id, s_id, *shop_params, *part, fm, to)
        for gd, d, q, a in cur.fetchall():
            out.setdefault(gd, {})[d] = (_f(q), _f(a))
    return out


def fetch_new_goods(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    cur = conn.cursor()
    gshop = goods_report_shop(conn, h_id, s_id, shop_id or "ALL")
    cur.execute("""
        SELECT g.gd_id, g.gd_nm, CONVERT(CHAR(10), g.cret_dt, 23), ISNULL(g.gd_uc, 0), ISNULL(g.gdmr_id, ''), ISNULL(mr.gdmr_nm, '')
          FROM goods g WITH(NOLOCK)
          LEFT JOIN goods_minor mr WITH(NOLOCK)
            ON mr.h_id = g.h_id AND mr.s_id = g.s_id AND mr.shop_id = g.shop_id AND mr.gdmr_id = g.gdmr_id
         WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
           AND g.cret_dt >= ? AND g.cret_dt < DATEADD(day, 1, CAST(? AS date))""", h_id, s_id, gshop, fm_dt, to_dt)
    new = {r[0]: {"gd_nm": r[1] or r[0], "cret": r[2], "uc": _f(r[3]), "gdmr_id": r[4], "gdmr_nm": r[5]} for r in cur.fetchall()}
    if not new:
        return {"rows": [], "summary": {"total": 0}}

    yday = date.today() - timedelta(days=1)
    shop_frag, shop_params = gd_shop_cond(shop_id)
    sales = _daily(cur, h_id, s_id, shop_frag, shop_params, sorted(new), fm_dt, yday.isoformat())

    # 소분류 기준 — 같은 소분류의 기존 상품 최근 28일 하루 판매(팔린 상품 평균)
    minors = sorted({g["gdmr_id"] for g in new.values() if g["gdmr_id"]})
    bench = {}
    if minors:
        cur.execute(f"""
            SELECT gd_id, gdmr_id FROM goods WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gdmr_id IN ({','.join(['?'] * len(minors))})""",
                    h_id, s_id, gshop, *minors)
        old = {r[0]: r[1] for r in cur.fetchall() if r[0] not in new}
        b_fm = (yday - timedelta(days=27)).isoformat()
        # 상품별 28일 합계 한 번 — 매장 'ALL' 이면 브랜드 매장 IN (기본 키 (H, S, SHOP, BSN_DT) 범위, 금액까지 키 안에서 읽음).
        # 상품 ID IN(3천여 개)으로 찾으면 상품 인덱스에 금액이 없어 줄마다 원본을 다시 읽어 39초(2026-12-07 측정)
        bf, bp = build_shop_seek_filter(conn, h_id, s_id, shop_id or "ALL", "shop_id")
        cur.execute(f"""
            SELECT gd_id, SUM(sbg_real_qty)
              FROM stt_bsn_gd WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? {bf} AND bsn_dt BETWEEN ? AND ?
             GROUP BY gd_id
            HAVING SUM(sbg_real_qty) > 0
            OPTION (RECOMPILE)""", h_id, s_id, *bp, b_fm, yday.isoformat())
        per = {}
        for gd, q in cur.fetchall():
            if gd in old:
                per.setdefault(old[gd], []).append(_f(q) / 28)
        bench = {m: sum(v) / len(v) for m, v in per.items()}

    rows = []
    for gd, g in new.items():
        dd = sales.get(gd, {})
        sold = sorted(d for d, v in dd.items() if v[0] > 0)
        row = {"gd_id": gd, "gd_nm": g["gd_nm"], "gdmr_nm": g["gdmr_nm"], "cret_dt": g["cret"], "gd_uc": round(g["uc"]),
               "first_dt": sold[0] if sold else None, "qty": round(sum(v[0] for v in dd.values())),
               "amt": round(sum(v[1] for v in dd.values())), "bench": None, "recent": None, "ratio": None, "verdict": "판매 없음"}
        if sold:
            f0 = datetime.strptime(sold[0], "%Y-%m-%d").date()
            days = (yday - f0).days + 1
            for w in range(WEEKS):
                ds = [f0 + timedelta(days=w * 7 + i) for i in range(7)]
                row[f"w{w + 1}"] = None if ds[0] > yday else round(sum(dd.get(d.isoformat(), (0, 0))[0] for d in ds if d <= yday))
            rd = [yday - timedelta(days=i) for i in range(min(14, days))]
            recent = sum(dd.get(d.isoformat(), (0, 0))[0] for d in rd) / len(rd)
            b = bench.get(g["gdmr_id"])
            row.update({"days": days, "recent": round(recent, 1), "bench": None if b is None else round(b, 1),
                        "ratio": None if not b else round(recent / b * 100)})
            if days < 7:
                row["verdict"] = "⏳ 아직 일러요"
            elif not b:
                row["verdict"] = "➖ 비교 상품 없음"
            else:
                r = recent / b
                row["verdict"] = "⭐ 자리 잡음" if r >= 1 else "🙂 보통" if r >= 0.5 else "💤 부진"
                if days >= 28:
                    first2 = sum(dd.get((f0 + timedelta(days=i)).isoformat(), (0, 0))[0] for i in range(14)) / 14
                    last2 = sum(dd.get((yday - timedelta(days=i)).isoformat(), (0, 0))[0] for i in range(14)) / 14
                    if first2 and last2 < first2 * 0.6:
                        row["verdict"] += " · 📉 꺾임"
        rows.append(row)
    rows.sort(key=lambda r: (r["first_dt"] is None, -(r["amt"] or 0)))
    cnt = {}
    for r in rows:
        k = r["verdict"].split(" · ")[0]
        cnt[k] = cnt.get(k, 0) + 1
    return {"rows": rows, "summary": {"total": len(rows), **cnt}, "weeks": WEEKS}
