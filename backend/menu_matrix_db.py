"""
menu_matrix_db.py  -  [CCSFG 2026-12-07 사용자 요청] 메뉴 성적표 (메뉴 엔지니어링 4분면) — 상품 분석 화면 마지막 탭 (MenuMatrix.jsx)

PB 에 없는 새 기능. 마감 집계 STT_BSN_GD 만 읽는다.
  fetch_matrix(conn, h_id, s_id, shop_id, fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id)
    ① STT_BSN_GD 를 상품별로 먼저 줄인다 (매장 'ALL' → 브랜드 매장 IN, §22) — 판매 수량·공급가(부가세 뺀 매출)·원가
       원가 = 그날 정산된 원가(SBG_PCOST, [상품 원가 등록]의 매출정산)가 있으면 그것, 없으면 상품의 표준 원가(GOODS.GD_PCOST)
    ② 상품 이름·분류는 GOODS (common_db.goods_report_shop 규칙 — 매장 'ALL' 이면 본사 상품) 를 상품 ID 로 찾는다
    ③ 파이썬에서 4칸으로 나눈다 (메뉴 엔지니어링 표준 방식)
       인기 기준  = 판매 비중이 (1 ÷ 상품 수) × 70% 이상이면 '잘 팔림'
       수익 기준  = 1개당 남는 돈(공급가 단가 − 원가)이 판매 수량 가중 평균 이상이면 '많이 남음'
       ⭐ 효자 = 잘 팔림·많이 남음 / 🐴 박리다매 = 잘 팔림·적게 남음 / 🧩 숨은 보석 = 덜 팔림·많이 남음 / 🔍 다시 보기 = 둘 다 낮음
       원가가 없는 상품은 4칸에서 빼고 '원가 없음' 으로 따로 센다 (원가 등록률을 같이 보여 줌)
    ④ 판매가 기준(quad_p) 도 같이 — 원가를 등록하지 않은 본사(2026-12-07 신화푸드 전 브랜드 원가 0건)도 쓸 수 있게
       '많이 남음' 대신 '1개 판매가(공급가)가 판매 수량 가중 평균 이상' 으로 나눈다. 모든 상품이 들어간다
"""

from decimal import Decimal

import pyodbc

from common_db import build_shop_seek_filter, goods_report_shop

POP_FACTOR = 0.70


def _f(v):
    if v is None:
        return 0.0
    return float(v) if isinstance(v, Decimal) else float(v)


def fetch_matrix(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str,
                 gdh_id: str = "", gdmj_id: str = "", gdmr_id: str = "") -> dict:
    cur = conn.cursor()
    shop_frag, shop_params = build_shop_seek_filter(conn, h_id, s_id, shop_id or "ALL", "shop_id")
    cur.execute(f"""
        SELECT gd_id,
               SUM(sbg_real_qty) AS qty,
               SUM(sbg_apl_vos_amt) AS vos,
               SUM(sbg_real_amt - sbg_dst_amt) AS amt,
               SUM(CASE WHEN sbg_pcost > 0 THEN sbg_real_qty * sbg_pcost ELSE 0 END) AS cost_amt,
               SUM(CASE WHEN sbg_pcost > 0 THEN sbg_real_qty ELSE 0 END) AS cost_qty
          FROM stt_bsn_gd WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? {shop_frag}
           AND bsn_dt BETWEEN ? AND ?
         GROUP BY gd_id
        HAVING SUM(sbg_real_qty) > 0""", h_id, s_id, *shop_params, fm_dt, to_dt)
    sales = {r[0]: {"qty": _f(r[1]), "vos": _f(r[2]), "amt": _f(r[3]), "cost_amt": _f(r[4]), "cost_qty": _f(r[5])}
             for r in cur.fetchall()}
    if not sales:
        return {"rows": [], "summary": {"total": 0}}

    gshop = goods_report_shop(conn, h_id, s_id, shop_id or "ALL")
    goods = {}
    ids = list(sales)
    for i in range(0, len(ids), 900):
        part = ids[i:i + 900]
        cur.execute(f"""
            SELECT g.gd_id, g.gd_nm, g.gd_pcost, g.gdmr_id, ISNULL(mr.gdmr_nm, '') AS gdmr_nm,
                   ISNULL(mr.gdmj_id, '') AS gdmj_id, ISNULL(mj.gdh_id, '') AS gdh_id
              FROM goods g WITH(NOLOCK)
              LEFT JOIN goods_minor mr WITH(NOLOCK)
                ON mr.h_id = g.h_id AND mr.s_id = g.s_id AND mr.shop_id = g.shop_id AND mr.gdmr_id = g.gdmr_id
              LEFT JOIN goods_major mj WITH(NOLOCK)
                ON mj.h_id = mr.h_id AND mj.s_id = mr.s_id AND mj.shop_id = mr.shop_id AND mj.gdmj_id = mr.gdmj_id
             WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
               AND g.gd_id IN ({','.join(['?'] * len(part))})""", h_id, s_id, gshop, *part)
        for r in cur.fetchall():
            goods[r[0]] = {"gd_nm": r[1] or r[0], "gd_pcost": _f(r[2]), "gdmr_id": r[3] or "", "gdmr_nm": r[4],
                           "gdmj_id": r[5], "gdh_id": r[6]}

    def keep(g):
        return ((not gdmr_id or g.get("gdmr_id") == gdmr_id) and (not gdmj_id or g.get("gdmj_id") == gdmj_id)
                and (not gdh_id or g.get("gdh_id") == gdh_id))

    rows = []
    for gd_id, s in sales.items():
        g = goods.get(gd_id, {"gd_nm": "미등록 상품", "gd_pcost": 0.0, "gdmr_id": "", "gdmr_nm": "", "gdmj_id": "", "gdh_id": ""})
        if not keep(g):
            continue
        price = s["vos"] / s["qty"] if s["qty"] else 0                       # 1개당 공급가(부가세 뺀 판매가)
        if s["cost_qty"] > 0:
            cost, cost_src = s["cost_amt"] / s["cost_qty"], "정산"
        elif g["gd_pcost"] > 0:
            cost, cost_src = g["gd_pcost"], "표준"
        else:
            cost, cost_src = None, ""
        rows.append({
            "gd_id": gd_id, "gd_nm": g["gd_nm"], "gdmr_nm": g["gdmr_nm"],
            "qty": round(s["qty"]), "amt": round(s["amt"]), "vos": round(s["vos"]),
            "price": round(price), "cost": None if cost is None else round(cost), "cost_src": cost_src,
            "margin": None if cost is None else round(price - cost),
            "margin_rate": None if cost is None or not price else round((price - cost) / price * 100, 1),
        })

    costed = [r for r in rows if r["margin"] is not None]
    tot_qty = sum(r["qty"] for r in costed)
    n = len(costed)
    pop_line = (1 / n) * POP_FACTOR if n else 0
    avg_margin = (sum(r["margin"] * r["qty"] for r in costed) / tot_qty) if tot_qty else 0
    for r in rows:
        if r["margin"] is None:
            r["quad"] = "none"
            r["mix"] = None
            continue
        r["mix"] = round(r["qty"] / tot_qty * 100, 2) if tot_qty else 0
        hi_pop = tot_qty and r["qty"] / tot_qty >= pop_line
        hi_mg = r["margin"] >= avg_margin
        r["quad"] = "star" if hi_pop and hi_mg else "horse" if hi_pop else "puzzle" if hi_mg else "dog"
    # 판매가 기준 — 전 상품
    all_qty = sum(r["qty"] for r in rows)
    pop_line_p = (1 / len(rows)) * POP_FACTOR if rows else 0
    avg_price = (sum(r["price"] * r["qty"] for r in rows) / all_qty) if all_qty else 0
    for r in rows:
        r["mix_p"] = round(r["qty"] / all_qty * 100, 2) if all_qty else 0
        hi_pop = all_qty and r["qty"] / all_qty >= pop_line_p
        hi_pr = r["price"] >= avg_price
        r["quad_p"] = "star" if hi_pop and hi_pr else "horse" if hi_pop else "puzzle" if hi_pr else "dog"
    rows.sort(key=lambda r: -r["amt"])
    cnt = {q: sum(1 for r in rows if r["quad"] == q) for q in ("star", "horse", "puzzle", "dog", "none")}
    cnt_p = {f"p_{q}": sum(1 for r in rows if r["quad_p"] == q) for q in ("star", "horse", "puzzle", "dog")}
    return {
        "rows": rows,
        "summary": {
            "total": len(rows), "costed": n, "cost_rate": round(n / len(rows) * 100, 1) if rows else 0,
            "pop_line": round(pop_line * 100, 2), "avg_margin": round(avg_margin), **cnt,
            "pop_line_p": round(pop_line_p * 100, 2), "avg_price": round(avg_price), **cnt_p,
        },
    }
