"""
customer_visit_db.py  –  고객 방문분석 DB 함수 (PB w_customer_shop_rtv 포팅)

회원 방문 = customer_entry 거래(bsn_dt). 4축 집계:
  · by_customer : 고객별 방문일수/구매/포인트 (PB 탭1 d_customer_shop_cs_rtv)
  · by_shop     : 매장별 고객수/방문수/매출/비중 (PB 탭3 d_customer_shop_shop_rtv)
  · by_day      : 일자별 고객수/방문수/매출 (PB 탭4 d_customer_shop_day_rtv)
  · detail      : 방문 세부 거래내역 (PB 탭2 d_customer_shop_list_rtv) — 별도 함수, 상한

방문일수 = COUNT(DISTINCT bsn_dt), 방문수 = COUNT(*), 고객수 = COUNT(DISTINCT cs_id).
cs_id 는 h_id 단위 유일 → customer LEFT JOIN(h_id,cs_id) 중복 없음(RFM 동일 가정).
PII(cs_nm/cs_mst_tel)는 라우터에서 마스킹.

[CCSFG 2026-10-26 성능] 매장 'ALL' 은 브랜드 매장 목록 IN(build_shop_seek_filter) — 이력 PK(H,S,SHOP,BSN_DT) 탐색.
  고객 표(130만 행)는 이력을 고객별로 먼저 줄인 뒤 조인하고, 매장별·일자별 집계는 고객 등급으로 거를 때만 조인한다.
"""

import pyodbc
from common_db import build_shop_seek_filter
from crm._crm_common import rows_to_dicts

DETAIL_MAX = 3000


def _grade_name_map(cur, h_id, s_id):
    cur.execute("""
        SELECT csmr_id, csmr_nm FROM customer_minor WITH(NOLOCK)
        WHERE h_id=? AND s_id=? AND ISNULL(live_yn,'Y')='Y'
    """, h_id, s_id)
    m = {}
    for r in cur.fetchall():
        m.setdefault(r[0], r[1])
    return m


def _where(conn, h_id, s_id, shop_id, fm_dt, to_dt, csmr_id):
    """
    공통 WHERE + 파라미터. shop_id 'ALL'=전체, csmr_id 빈값=전체.
    실제 매장 방문만 집계:
      · ce.shop_id <> 'ALL'  → 브랜드단위 조정분(포인트 소멸/일괄적립 등, 매장명 'ALL')을 제외
      · 거래금액·적립·사용이 모두 0인 빈 항목 제외(노이즈)
    """
    where = ["ce.h_id = ?", "ce.s_id = ?", "ce.bsn_dt BETWEEN ? AND ?",
             "ISNULL(ce.live_yn,'Y') = 'Y'", "ce.cs_id IS NOT NULL", "ce.cs_id <> ''",
             "ISNULL(ce.shop_id,'') NOT IN ('', 'ALL')",
             "(ISNULL(ce.cse_amt,0) <> 0 OR ISNULL(ce.cse_add_pnt,0) <> 0 OR ISNULL(ce.cse_use_pnt,0) <> 0)"]
    params = [h_id, s_id, fm_dt, to_dt]
    frag, sp = build_shop_seek_filter(conn, h_id, s_id, shop_id, "ce.shop_id")
    if frag:
        where.append(frag[4:]); params += sp          # 'AND ' 떼고
    if csmr_id:
        where.append("ISNULL(c.csmr_id,'') = ?"); params.append(csmr_id)
    return " AND ".join(where), params


def _join_c(csmr_id) -> str:
    """고객 등급으로 거를 때만 이력 줄에 고객 표를 붙인다"""
    return "LEFT JOIN customer c WITH(NOLOCK) ON c.h_id=ce.h_id AND c.cs_id=ce.cs_id" if csmr_id else ""


def fetch_visit_all(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                    fm_dt: str, to_dt: str, csmr_id: str = '') -> dict:
    cur = conn.cursor()
    w, p = _where(conn, h_id, s_id, shop_id, fm_dt, to_dt, csmr_id)
    jc = _join_c(csmr_id)
    gmap = _grade_name_map(cur, h_id, s_id)

    # ── 고객별 — 이력을 고객별로 먼저 줄인 뒤 고객 표 (cs_id 는 본사 단위 유일이라 결과 같음) ──
    cur.execute(f"""
        WITH e AS (
            SELECT ce.cs_id,
                   COUNT(DISTINCT CONVERT(VARCHAR(10), ce.bsn_dt, 23)) AS visit_days,
                   COUNT(*)                AS visit_cnt,
                   ISNULL(SUM(ce.cse_amt),0)     AS amt,
                   ISNULL(SUM(ce.cse_add_pnt),0) AS add_pnt,
                   ISNULL(SUM(ce.cse_use_pnt),0) AS use_pnt,
                   MAX(ce.bsn_dt)          AS last_visit
            FROM customer_entry ce WITH(NOLOCK)
            {jc}
            WHERE {w}
            GROUP BY ce.cs_id)
        SELECT e.cs_id,
               ISNULL(c.cs_nm,'')      AS cs_nm,
               ISNULL(c.cs_mst_tel,'') AS cs_mst_tel,
               ISNULL(c.csmr_id,'')    AS csmr_id,
               ISNULL(c.cs_sex,'')     AS cs_sex,
               ISNULL(c.live_yn,'Y')   AS live_yn,
               e.visit_days, e.visit_cnt, e.amt, e.add_pnt, e.use_pnt, e.last_visit
        FROM e
        LEFT JOIN customer c WITH(NOLOCK) ON c.h_id = ? AND c.cs_id = e.cs_id
        ORDER BY e.amt DESC
    """, p + [h_id])
    by_customer = rows_to_dicts(cur)
    for r in by_customer:
        r['csmr_nm'] = gmap.get(r['csmr_id'], '') if r['csmr_id'] else ''
        r['avg_ticket'] = round(r['amt'] / r['visit_cnt']) if r['visit_cnt'] else 0

    # ── 매장별 ──
    cur.execute(f"""
        SELECT ce.shop_id,
               ISNULL(s.shop_nm, ce.shop_id) AS shop_nm,
               COUNT(DISTINCT ce.cs_id) AS cust_cnt,
               COUNT(*)                 AS visit_cnt,
               ISNULL(SUM(ce.cse_amt),0)     AS amt,
               ISNULL(SUM(ce.cse_add_pnt),0) AS add_pnt,
               ISNULL(SUM(ce.cse_use_pnt),0) AS use_pnt
        FROM customer_entry ce WITH(NOLOCK)
        {jc}
        LEFT JOIN shop s WITH(NOLOCK) ON s.h_id=ce.h_id AND s.s_id=ce.s_id AND s.shop_id=ce.shop_id
        WHERE {w}
        GROUP BY ce.shop_id, s.shop_nm
        ORDER BY amt DESC
    """, p)
    by_shop = rows_to_dicts(cur)
    # 'ALL'(전체)·본사 행 제외 — 실제 매장만
    by_shop = [r for r in by_shop
               if (r.get('shop_id') or '') not in ('', 'ALL')
               and '본사' not in (r.get('shop_nm') or '')]

    # ── 일자별 ──
    cur.execute(f"""
        SELECT CONVERT(VARCHAR(10), ce.bsn_dt, 23) AS bsn_dt,
               COUNT(DISTINCT ce.cs_id) AS cust_cnt,
               COUNT(*)                 AS visit_cnt,
               ISNULL(SUM(ce.cse_amt),0)     AS amt,
               ISNULL(SUM(ce.cse_add_pnt),0) AS add_pnt,
               ISNULL(SUM(ce.cse_use_pnt),0) AS use_pnt
        FROM customer_entry ce WITH(NOLOCK)
        {jc}
        WHERE {w}
        GROUP BY CONVERT(VARCHAR(10), ce.bsn_dt, 23)
        ORDER BY bsn_dt
    """, p)
    by_day = rows_to_dicts(cur)

    # ── 매장별 비중(%) ──
    shop_total_amt = sum(r['amt'] for r in by_shop) or 1
    shop_total_cust = sum(r['cust_cnt'] for r in by_shop) or 1
    for r in by_shop:
        r['amt_pct'] = round(r['amt'] / shop_total_amt * 100, 1)
        r['cust_pct'] = round(r['cust_cnt'] / shop_total_cust * 100, 1)

    # ── KPI (고객별에서 도출) ──
    visit_custs = len(by_customer)
    total_visit_days = sum(r['visit_days'] for r in by_customer)
    total_visits = sum(r['visit_cnt'] for r in by_customer)
    total_amt = sum(r['amt'] for r in by_customer)
    total_add = sum(r['add_pnt'] for r in by_customer)
    total_use = sum(r['use_pnt'] for r in by_customer)
    revisit_custs = sum(1 for r in by_customer if r['visit_days'] >= 2)
    kpi = {
        'visit_custs':   visit_custs,
        'total_visits':  total_visits,
        'total_visit_days': total_visit_days,
        'total_amt':     total_amt,
        'avg_ticket':    round(total_amt / total_visits) if total_visits else 0,
        'avg_visit_days': round(total_visit_days / visit_custs, 1) if visit_custs else 0,
        'revisit_rate':  round(revisit_custs / visit_custs * 100, 1) if visit_custs else 0,
        'total_add':     total_add,
        'total_use':     total_use,
    }

    return {'kpi': kpi, 'by_customer': by_customer, 'by_shop': by_shop, 'by_day': by_day}


def fetch_visit_detail(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                       fm_dt: str, to_dt: str, csmr_id: str = '') -> dict:
    """방문 세부 거래내역 (상한 DETAIL_MAX). PB 탭2."""
    cur = conn.cursor()
    w, p = _where(conn, h_id, s_id, shop_id, fm_dt, to_dt, csmr_id)
    jc = _join_c(csmr_id)
    # 이력에서 상한만큼 먼저 고른 뒤 고객·매장 이름을 붙인다
    cur.execute(f"""
        WITH e AS (
            SELECT TOP ({DETAIL_MAX + 1})
                   ce.h_id, ce.s_id, ce.shop_id, ce.cs_id, ce.bsn_dt,
                   ISNULL(ce.cse_amt,0)     AS cse_amt,
                   ISNULL(ce.cse_add_pnt,0) AS cse_add_pnt,
                   ISNULL(ce.cse_use_pnt,0) AS cse_use_pnt,
                   ISNULL(ce.cse_cash_amt,0) AS cse_cash_amt,
                   ISNULL(ce.cse_card_amt,0) AS cse_card_amt,
                   ISNULL(ce.cse_etc_amt,0)  AS cse_etc_amt
            FROM customer_entry ce WITH(NOLOCK)
            {jc}
            WHERE {w}
            ORDER BY ce.bsn_dt DESC, ce.cs_id)
        SELECT e.cs_id,
               ISNULL(c.cs_nm,'')      AS cs_nm,
               ISNULL(c.cs_mst_tel,'') AS cs_mst_tel,
               ISNULL(c.csmr_id,'')    AS csmr_id,
               ISNULL(s.shop_nm, e.shop_id) AS shop_nm,
               e.bsn_dt, e.cse_amt, e.cse_add_pnt, e.cse_use_pnt, e.cse_cash_amt, e.cse_card_amt, e.cse_etc_amt
        FROM e
        LEFT JOIN customer c WITH(NOLOCK) ON c.h_id = e.h_id AND c.cs_id = e.cs_id
        LEFT JOIN shop s WITH(NOLOCK) ON s.h_id = e.h_id AND s.s_id = e.s_id AND s.shop_id = e.shop_id
        ORDER BY e.bsn_dt DESC, e.cs_id
    """, p)
    rows = rows_to_dicts(cur)
    truncated = len(rows) > DETAIL_MAX
    if truncated:
        rows = rows[:DETAIL_MAX]
    return {'rows': rows, 'truncated': truncated, 'max_rows': DETAIL_MAX}
