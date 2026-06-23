"""
customer_points_db.py  –  포인트 관리 DB 함수 (PB 이관: 포인트 전체)

PB 원본: d_customer_pnt_term_rtv(기간별), d_customer_mng_rtv(소멸 1년 규칙),
         d_customer_entry_pnt_check_detail

기능:
  · summary  — 기간 적립/사용 추이(월별) + 등급별 포인트 요약 + KPI
  · expiring — 소멸 임박 고객 (적립 후 1년 경과 임박분, customer_entry)
              → Phase5 마케팅 '포인트 소멸 임박' 세그먼트가 재사용

소멸 규칙(WebCC): 포인트는 **적립 후 365일** 경과 시 소멸.
  소멸 임박 = 앞으로 warn_days(기본 30일) 이내 소멸 예정
            = 적립일이 [ref-365, ref-365+warn_days) 구간
  추정 잔여 = max(구간적립 - 구간시작 이후 사용, 0), 가용포인트(cs_avb_pnt)로 상한
"""

import pyodbc
from datetime import date, timedelta
from collections import defaultdict
from crm._crm_common import rows_to_dicts


def _grade_name_map(cur, h_id, s_id):
    cur.execute("""
        SELECT csmr_id, csmr_nm FROM customer_minor WITH(NOLOCK)
        WHERE h_id=? AND s_id=? AND ISNULL(live_yn,'Y')='Y'
    """, [h_id, s_id])
    m = {}
    for r in cur.fetchall():
        m.setdefault(r[0], r[1])
    return m


# ────────────────── 소멸 임박 (재사용) ──────────────────

def fetch_expiring_points(conn: pyodbc.Connection, h_id: str, s_id: str,
                          shop_id: str, warn_days: int = 30,
                          limit: int = 500) -> list:
    """
    소멸 임박 고객 목록. expiring_est 내림차순.
    반환 행: cs_id, cs_nm, csmr_id, cs_mst_tel, cs_sms_rcv_yn, avb_pnt,
             expiring_add, used_since, expiring_est, expire_from, expire_to
    (cs_nm/cs_mst_tel 마스킹은 라우터에서 처리)
    """
    ref = date.today()
    win_start = (ref - timedelta(days=365)).isoformat()
    win_end = (ref - timedelta(days=365) + timedelta(days=warn_days)).isoformat()

    is_all = (not shop_id) or shop_id == 'ALL'
    # ALL 이면 매장 필터 생략(브랜드 전체). customer 조인은 (h_id,cs_id)로 1행(cs_id h_id 단위 유일).
    ce_shop = "" if is_all else "AND ce.shop_id = ?"
    c_shop = "" if is_all else "AND c.shop_id = ?"

    sql = f"""
    SELECT TOP ({limit})
           x.cs_id,
           ISNULL(c.cs_nm,'')        AS cs_nm,
           ISNULL(c.csmr_id,'')      AS csmr_id,
           ISNULL(c.cs_mst_tel,'')   AS cs_mst_tel,
           ISNULL(c.cs_sms_rcv_yn,'N') AS cs_sms_rcv_yn,
           ISNULL(c.cs_avb_pnt,0)    AS avb_pnt,
           x.expiring_add, x.used_since
    FROM (
        SELECT ce.cs_id,
               SUM(CASE WHEN ce.cse_bsn_dt >= ? AND ce.cse_bsn_dt < ?
                        THEN ISNULL(ce.cse_add_pnt,0) ELSE 0 END) AS expiring_add,
               SUM(ISNULL(ce.cse_use_pnt,0)) AS used_since
        FROM customer_entry ce WITH(NOLOCK)
        WHERE ce.h_id = ? AND ce.s_id = ? {ce_shop}
          AND ISNULL(ce.live_yn,'Y') = 'Y'
          AND ce.cse_bsn_dt >= ?
          AND ce.cs_id IS NOT NULL AND ce.cs_id <> ''
        GROUP BY ce.cs_id
        HAVING SUM(CASE WHEN ce.cse_bsn_dt >= ? AND ce.cse_bsn_dt < ?
                        THEN ISNULL(ce.cse_add_pnt,0) ELSE 0 END) > 0
    ) x
    JOIN customer c WITH(NOLOCK)
      ON c.h_id = ? AND c.s_id = ? {c_shop} AND c.cs_id = x.cs_id
    WHERE ISNULL(c.cs_avb_pnt,0) > 0
    ORDER BY x.expiring_add DESC
    """
    params = [win_start, win_end, h_id, s_id]              # SELECT CASE(2) + 서브 WHERE h_id,s_id
    if not is_all:
        params.append(shop_id)                             # 서브 WHERE shop_id
    params.append(win_start)                               # cse_bsn_dt >= scan 제한
    params += [win_start, win_end]                         # HAVING(2)
    params += [h_id, s_id]                                 # JOIN h_id,s_id
    if not is_all:
        params.append(shop_id)                             # JOIN shop_id
    cur = conn.cursor()
    cur.execute(sql, params)
    rows = rows_to_dicts(cur)

    result = []
    for r in rows:
        add = float(r['expiring_add'] or 0)
        used = float(r['used_since'] or 0)
        avb = float(r['avb_pnt'] or 0)
        est = max(add - used, 0)
        est = min(est, avb)
        if est <= 0:
            continue
        r['expiring_est'] = round(est)
        r['expire_from'] = ref.isoformat()
        r['expire_to'] = (ref + timedelta(days=warn_days)).isoformat()
        result.append(r)
    result.sort(key=lambda x: x['expiring_est'], reverse=True)
    return result


# ────────────────── 포인트 통합 요약 ──────────────────

def fetch_points_summary(conn: pyodbc.Connection, h_id: str, s_id: str,
                         shop_id: str, fm_dt: str, to_dt: str,
                         warn_days: int = 30) -> dict:
    cur = conn.cursor()

    # ── 월별 적립/사용 추이 (customer_entry) ──
    cur.execute("""
        SELECT CONVERT(VARCHAR(7), ce.cse_bsn_dt, 120) AS ym,
               ISNULL(SUM(ce.cse_add_pnt),0) AS add_pnt,
               ISNULL(SUM(ce.cse_use_pnt),0) AS use_pnt
        FROM customer_entry ce WITH(NOLOCK)
        WHERE ce.h_id=? AND ce.s_id=? AND ce.shop_id=?
          AND ce.cse_bsn_dt BETWEEN ? AND ?
          AND ISNULL(ce.live_yn,'Y')='Y'
        GROUP BY CONVERT(VARCHAR(7), ce.cse_bsn_dt, 120)
        ORDER BY ym
    """, [h_id, s_id, shop_id, fm_dt, to_dt])
    trend = rows_to_dicts(cur)

    # ── 등급별 포인트 (customer 마스터 롤업) ──
    cur.execute("""
        SELECT ISNULL(c.csmr_id,'') AS csmr_id,
               COUNT(*)                       AS custs,
               ISNULL(SUM(c.cs_add_pnt),0)    AS add_pnt,
               ISNULL(SUM(c.cs_use_pnt),0)    AS use_pnt,
               ISNULL(SUM(c.cs_avb_pnt),0)    AS avb_pnt
        FROM customer c WITH(NOLOCK)
        WHERE c.h_id=? AND c.s_id=? AND c.shop_id=? AND ISNULL(c.live_yn,'Y')='Y'
        GROUP BY c.csmr_id
    """, [h_id, s_id, shop_id])
    grade_rows = rows_to_dicts(cur)
    gmap = _grade_name_map(cur, h_id, s_id)
    by_grade = []
    for r in grade_rows:
        cid = r['csmr_id'] or ''
        by_grade.append({
            'csmr_id': cid,
            'csmr_nm': gmap.get(cid, '(미지정)') if cid else '(미지정)',
            'custs':   r['custs'],
            'add_pnt': r['add_pnt'],
            'use_pnt': r['use_pnt'],
            'avb_pnt': r['avb_pnt'],
        })
    by_grade.sort(key=lambda x: x['avb_pnt'], reverse=True)

    # ── 소멸 임박 (상위 300) ──
    expiring = fetch_expiring_points(conn, h_id, s_id, shop_id, warn_days, limit=300)

    # ── KPI ──
    period_add = sum(float(r['add_pnt'] or 0) for r in trend)
    period_use = sum(float(r['use_pnt'] or 0) for r in trend)
    total_avb = sum(float(r['avb_pnt'] or 0) for r in by_grade)
    expiring_total = sum(r['expiring_est'] for r in expiring)

    kpi = {
        'period_add':     round(period_add),
        'period_use':     round(period_use),
        'use_rate':       round(period_use / period_add * 100, 1) if period_add else 0,
        'total_avb':      round(total_avb),
        'expiring_total': expiring_total,
        'expiring_custs': len(expiring),
        'warn_days':      warn_days,
    }

    return {
        'kpi':      kpi,
        'trend':    trend,
        'by_grade': by_grade,
        'expiring': expiring,
    }
