"""
매장 손익계산서 - DB 함수
  매출액    : stt_bsn_mst 순매출 = sb_real_amt - sb_dst_amt (모바일 AI 매출비서 설계와 같은 정의)
              공급가 기준 = 순매출 - sb_tax_amt(부가세액)
  비용·수익 : expense_entry(live_yn='Y') 를 계정 → 분류의 손익 구분(EXPENSE_MINOR.EPSMR_TTL_ST)으로 집계
              C=매출원가 S=판관비 I=영업외수익 E=영업외비용 X=손익 제외 (비어 있으면 지출=S, 입금=X)
              금액: 부가세 포함 = epse_real_amt, 공급가 기준 = epse_amt
              부호: 비용 항목(C·S·E)은 지출 +/입금 −, 수익·제외 항목(I·X)은 입금 +/지출 −
  귀속월    : 경상비 입력 일자(BSN_DT)의 달
  매출원가  : 지금은 경상비의 '매출원가' 분류만. 입고 등록(SORDER) 등 다른 원천은 COGS_PROVIDERS 에 추가
  기간      : 기준월 포함 최근 6개월 + 전년 동월 (쿼리는 두 구간으로 나눠 인덱스 범위만 읽음)
"""
from datetime import datetime
from decimal import Decimal

import pyodbc

from expense.expense_cret_db import resolve_pnl_st

MONTHS = 6
PNL_ORDER = {'C': 0, 'S': 1, 'I': 2, 'E': 3, 'X': 4}
COST_PNL = ('C', 'S', 'E')


def _num(v) -> float:
    if v is None:
        return 0
    if isinstance(v, Decimal):
        return int(v) if v == int(v) else float(v)
    return v


def ym_add(ym: str, n: int) -> str:
    y, m = int(ym[:4]), int(ym[4:6])
    idx = y * 12 + (m - 1) + n
    return f"{idx // 12:04d}{idx % 12 + 1:02d}"


def _ym_first(ym: str) -> datetime:
    return datetime(int(ym[:4]), int(ym[4:6]), 1)


def _shop_cond(alias: str, h_id: str, s_id: str, shop_id: str, b_id: str):
    """매장 지정이면 매장만, 전체 + 지사 지정이면 그 지사 매장만"""
    if shop_id and shop_id != 'ALL':
        return f" AND {alias}.shop_id = ?", [shop_id]
    if b_id and b_id != 'ALL':
        return (f""" AND {alias}.shop_id IN (SELECT shop_id FROM shop WITH(NOLOCK)
                                              WHERE h_id = ? AND s_id = ? AND b_id = ?)""",
                [h_id, s_id, b_id])
    return "", []


def _fetch_revenue(cur, h_id, s_id, shop_id, b_id, fm: datetime, to: datetime) -> dict:
    cond, cparams = _shop_cond('m', h_id, s_id, shop_id, b_id)
    cur.execute(f"""
        SELECT CONVERT(CHAR(6), m.bsn_dt, 112) AS ym,
               SUM(ISNULL(m.sb_real_amt, 0) - ISNULL(m.sb_dst_amt, 0)) AS net_amt,
               SUM(ISNULL(m.sb_tax_amt, 0)) AS tax_amt
          FROM stt_bsn_mst m WITH(NOLOCK)
         WHERE m.h_id = ? AND m.s_id = ?{cond}
           AND m.bsn_dt >= ? AND m.bsn_dt < ?
         GROUP BY CONVERT(CHAR(6), m.bsn_dt, 112)
    """, [h_id, s_id, *cparams, fm, to])
    out = {}
    for ym, net, tax in cur.fetchall():
        net, tax = _num(net), _num(tax)
        out[ym.strip()] = {"vat": net, "sup": net - tax}
    return out


def _fetch_expense(cur, h_id, s_id, shop_id, b_id, fm: datetime, to: datetime) -> list:
    """월·매장·계정·입출금으로 먼저 묶고(CTE), 계정·분류는 매장 전용 우선/브랜드 공통 순으로 찾아
    월·손익구분·분류명·계정명 단위로 다시 합친다. 결과 행 수 = 월 × 손익 항목 수."""
    cond, cparams = _shop_cond('e', h_id, s_id, shop_id, b_id)
    cur.execute(f"""
        WITH g AS (
            SELECT CONVERT(CHAR(6), e.bsn_dt, 112) AS ym, e.shop_id, e.eps_id,
                   ISNULL(e.epse_dps_yn, 'N') AS dps_yn,
                   SUM(e.epse_real_amt) AS vat_amt,
                   SUM(e.epse_amt)      AS sup_amt,
                   COUNT(*)             AS cnt
              FROM expense_entry e WITH(NOLOCK)
             WHERE e.h_id = ? AND e.s_id = ?{cond}
               AND e.bsn_dt >= ? AND e.bsn_dt < ?
               AND e.live_yn = 'Y'
             GROUP BY CONVERT(CHAR(6), e.bsn_dt, 112), e.shop_id, e.eps_id, ISNULL(e.epse_dps_yn, 'N')
        ), r AS (
            SELECT g.ym, g.dps_yn, g.vat_amt, g.sup_amt, g.cnt,
                   ISNULL(ep.eps_nm, g.eps_id)       AS eps_nm,
                   ISNULL(ep.sort_no, 999)           AS eps_sort,
                   ISNULL(mr.epsmr_nm, '미분류')     AS epsmr_nm,
                   ISNULL(mr.sort_no, 999)           AS mr_sort,
                   ISNULL(mr.epsmr_ttl_st, '')       AS ttl_st
              FROM g
             OUTER APPLY (SELECT TOP 1 x.eps_nm, x.epsmr_id, x.sort_no
                            FROM expense x WITH(NOLOCK)
                           WHERE x.h_id = ? AND x.s_id = ? AND x.eps_id = g.eps_id
                             AND x.shop_id IN (g.shop_id, 'ALL')
                           ORDER BY CASE WHEN x.shop_id = 'ALL' THEN 1 ELSE 0 END) ep
             OUTER APPLY (SELECT TOP 1 m.epsmr_nm, m.sort_no, m.epsmr_ttl_st
                            FROM expense_minor m WITH(NOLOCK)
                           WHERE m.h_id = ? AND m.s_id = ? AND m.epsmr_id = ep.epsmr_id
                             AND m.shop_id IN (g.shop_id, 'ALL')
                           ORDER BY CASE WHEN m.shop_id = 'ALL' THEN 1 ELSE 0 END) mr
        )
        SELECT ym, dps_yn, ttl_st, epsmr_nm, eps_nm,
               MIN(mr_sort) AS mr_sort, MIN(eps_sort) AS eps_sort,
               SUM(vat_amt) AS vat_amt, SUM(sup_amt) AS sup_amt, SUM(cnt) AS cnt
          FROM r
         GROUP BY ym, dps_yn, ttl_st, epsmr_nm, eps_nm
    """, [h_id, s_id, *cparams, fm, to, h_id, s_id, h_id, s_id])
    cols = [d[0].lower() for d in cur.description]
    rows = []
    for row in cur.fetchall():
        d = dict(zip(cols, row))
        for k in ('vat_amt', 'sup_amt', 'cnt', 'mr_sort', 'eps_sort'):
            d[k] = _num(d[k])
        for k in ('ym', 'dps_yn', 'ttl_st', 'epsmr_nm', 'eps_nm'):
            d[k] = (d[k] or '').strip()
        rows.append(d)
    return rows


# ── 매출원가 추가 원천 ──
# 각 함수: fn(cur, h_id, s_id, shop_id, b_id, fm, to) -> [{"ym", "group", "name", "vat", "sup", "sort"}]
# 입고 등록을 붙일 때 SORDER 월별 합계(부가세 포함 so_real_amt / 공급가 so_vos_amt)를 돌려주는
# 함수를 만들어 여기에 추가하면 손익계산서 '매출원가'에 한 줄로 들어간다.
COGS_PROVIDERS = []


def fetch_pnl(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, b_id: str, ym: str):
    if not (len(ym) == 6 and ym.isdigit() and 1 <= int(ym[4:]) <= 12):
        raise ValueError("기준월 형식이 올바르지 않습니다. (YYYYMM)")

    cols = [ym_add(ym, -i) for i in range(MONTHS - 1, -1, -1)]    # 오래된 달 → 기준월
    yoy = ym_add(ym, -12)
    ranges = [
        (_ym_first(cols[0]), _ym_first(ym_add(ym, 1))),
        (_ym_first(yoy), _ym_first(ym_add(yoy, 1))),
    ]

    cur = conn.cursor()
    revenue = {}
    lines = {}

    def _line(pnl, group, name, g_sort, sort):
        key = (pnl, group, name)
        if key not in lines:
            lines[key] = {"pnl_st": pnl, "group": group, "name": name,
                          "g_sort": g_sort, "sort": sort, "vat": {}, "sup": {}, "cnt": {}}
        ln = lines[key]
        ln["g_sort"] = min(ln["g_sort"], g_sort)
        ln["sort"] = min(ln["sort"], sort)
        return ln

    for fm, to in ranges:
        revenue.update(_fetch_revenue(cur, h_id, s_id, shop_id, b_id, fm, to))

        for r in _fetch_expense(cur, h_id, s_id, shop_id, b_id, fm, to):
            pnl = resolve_pnl_st(r['ttl_st'], r['dps_yn'])
            sign = 1 if (r['dps_yn'] != 'Y') == (pnl in COST_PNL) else -1
            ln = _line(pnl, r['epsmr_nm'], r['eps_nm'], r['mr_sort'], r['eps_sort'])
            ym_key = r['ym']
            ln["vat"][ym_key] = ln["vat"].get(ym_key, 0) + sign * r['vat_amt']
            ln["sup"][ym_key] = ln["sup"].get(ym_key, 0) + sign * r['sup_amt']
            ln["cnt"][ym_key] = ln["cnt"].get(ym_key, 0) + r['cnt']

        for provider in COGS_PROVIDERS:
            for p in provider(cur, h_id, s_id, shop_id, b_id, fm, to):
                ln = _line('C', p['group'], p['name'], p.get('sort', 0), p.get('sort', 0))
                ln["vat"][p['ym']] = ln["vat"].get(p['ym'], 0) + p['vat']
                ln["sup"][p['ym']] = ln["sup"].get(p['ym'], 0) + p['sup']

    ordered = sorted(lines.values(), key=lambda x: (
        PNL_ORDER.get(x['pnl_st'], 9), x['g_sort'], x['group'], x['sort'], x['name']))
    return {
        "cols": cols,
        "yoy": yoy,
        "revenue": revenue,
        "lines": ordered,
        "cogs_sources": ["경상비"] + [getattr(p, "label", p.__name__) for p in COGS_PROVIDERS],
    }
