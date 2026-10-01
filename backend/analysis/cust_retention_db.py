"""
cust_retention_db.py  –  고객 재방문율 / 리텐션 분석 DB 함수

- bsn_mst 1회 스캔: 고객별 요약 (GROUP BY cs_id)
- 월별 추이/코호트는 stt_bsn_mst 기반 매출 데이터로 대체
- 임시 테이블 미사용
- 매출(amt) = b_real_amt - b_dst_amt (순매출, b_real_amt 에는 주문할인 미차감)
"""

import pyodbc
from decimal import Decimal
from datetime import datetime
from collections import defaultdict


def _clean_val(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows_to_dicts(cur):
    columns = [desc[0] for desc in cur.description]
    return [{col: _clean_val(val) for col, val in zip(columns, row)} for row in cur.fetchall()]


def _generate_months(fm_dt: str, to_dt: str) -> list:
    d1 = datetime.strptime(fm_dt[:7], '%Y-%m')
    d2 = datetime.strptime(to_dt[:7], '%Y-%m')
    months = []
    cur = d1
    while cur <= d2:
        months.append(cur.strftime('%Y-%m'))
        if cur.month == 12:
            cur = cur.replace(year=cur.year + 1, month=1)
        else:
            cur = cur.replace(month=cur.month + 1)
    return months


def fetch_retention_data(conn: pyodbc.Connection, h_id: str, s_id: str,
                         shop_id: str, fm_dt: str, to_dt: str) -> dict:
    """
    고객 재방문 분석 – bsn_mst 1회 스캔 (RFM과 동일 패턴)
    SQL: GROUP BY cs_id로 고객별 1행 → Python 집계
    """
    cur = conn.cursor()

    # ── bsn_mst 1회 스캔: 고객별 요약 + 방문월 목록 ──
    # STRING_AGG 대신 SQL Server 2008 호환: 첫방문월/마지막방문월 + 방문월수로 대체
    sql = """
    SELECT cs_id,
           COUNT(DISTINCT bsn_dt) AS visit_cnt,
           MIN(bsn_dt) AS first_visit,
           MAX(bsn_dt) AS last_visit,
           SUM(ISNULL(b_real_amt, 0) - ISNULL(b_dst_amt, 0)) AS amt,
           COUNT(DISTINCT CONVERT(VARCHAR(7), bsn_dt, 120)) AS visit_months
    FROM bsn_mst WITH(NOLOCK)
    WHERE h_id = ?
      AND s_id = ?
      AND shop_id = ?
      AND bsn_dt BETWEEN ? AND ?
      AND cs_id IS NOT NULL AND cs_id <> ''
    GROUP BY cs_id
    """
    cur.execute(sql, [h_id, s_id, shop_id, fm_dt, to_dt])
    cust_rows = _rows_to_dicts(cur)

    total_custs = len(cust_rows)
    if total_custs == 0:
        return {
            'kpi': {'total_custs': 0, 'revisit_rate': 0, 'convert_2nd': 0,
                    'new_custs': 0, 'churn_rate': 0, 'avg_visit_interval': 0,
                    'existing_revenue_pct': 0, 'revisit_custs': 0,
                    'total_amt': 0, 'existing_amt': 0},
            'monthly_retention': [], 'freq_distribution': [],
            'new_vs_existing': [], 'cohort_retention': [],
        }

    # ── KPI ──
    revisit_custs = sum(1 for r in cust_rows if r['visit_cnt'] >= 2)
    new_custs = sum(1 for r in cust_rows if r['visit_cnt'] == 1)
    revisit_rate = round(revisit_custs / total_custs * 100, 1)
    churn_rate = round(new_custs / total_custs * 100, 1)

    total_amt = sum(r['amt'] or 0 for r in cust_rows)
    existing_amt = sum((r['amt'] or 0) for r in cust_rows if r['visit_cnt'] >= 2)
    existing_pct = round(existing_amt / total_amt * 100, 1) if total_amt > 0 else 0

    # 평균 방문 간격
    intervals = []
    for r in cust_rows:
        if r['visit_cnt'] >= 2:
            f = r['first_visit']
            l = r['last_visit']
            if isinstance(f, str):
                f = datetime.strptime(f[:10], '%Y-%m-%d')
                l = datetime.strptime(l[:10], '%Y-%m-%d')
            diff = (l - f).days / (r['visit_cnt'] - 1)
            intervals.append(diff)
    avg_interval = round(sum(intervals) / len(intervals), 1) if intervals else 0

    kpi = {
        'total_custs': total_custs,
        'revisit_rate': revisit_rate,
        'convert_2nd': revisit_rate,
        'new_custs': new_custs,
        'churn_rate': churn_rate,
        'avg_visit_interval': avg_interval,
        'existing_revenue_pct': existing_pct,
        'revisit_custs': revisit_custs,
        'total_amt': total_amt,
        'existing_amt': existing_amt,
    }

    # ── 고객 등급별 매출 기여도 ──
    tier_def = [
        ('1회(이탈위험)', lambda vc: vc == 1),
        ('재방문(2~3회)', lambda vc: 2 <= vc <= 3),
        ('단골(4~5회)',   lambda vc: 4 <= vc <= 5),
        ('충성(6회+)',    lambda vc: vc >= 6),
    ]
    tier_contribution = []
    for tier_name, tier_fn in tier_def:
        tier_custs = [r for r in cust_rows if tier_fn(r['visit_cnt'])]
        tier_contribution.append({
            'tier': tier_name,
            'custs': len(tier_custs),
            'amt': sum(float(r['amt'] or 0) for r in tier_custs),
        })

    # ── 방문 빈도 분포 ──
    freq_map = defaultdict(int)
    for r in cust_rows:
        vc = r['visit_cnt']
        key = '10+' if vc >= 10 else str(vc)
        freq_map[key] += 1

    labels = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10+']
    cumulative = 0
    freq_distribution = []
    for lb in labels:
        cnt = freq_map.get(lb, 0)
        cumulative += cnt
        freq_distribution.append({
            'label': lb + '회' if lb != '10+' else '10+회',
            'count': cnt,
            'cum_pct': round(cumulative / total_custs * 100, 1) if total_custs > 0 else 0,
        })

    # ── 월별 추이 / 신규vs기존 / 코호트: 경량 쿼리 (월별 고객수 집계) ──
    all_months = _generate_months(fm_dt, to_dt)

    # 쿼리2: 고객 × 월 집계 (월별 추이 + 신규vs기존 매출용)
    sql_monthly = """
    SELECT cs_id,
           CONVERT(VARCHAR(7), bsn_dt, 120) AS ym,
           SUM(ISNULL(b_real_amt, 0) - ISNULL(b_dst_amt, 0)) AS amt
    FROM bsn_mst WITH(NOLOCK)
    WHERE h_id = ?
      AND s_id = ?
      AND shop_id = ?
      AND bsn_dt BETWEEN ? AND ?
      AND cs_id IS NOT NULL AND cs_id <> ''
    GROUP BY cs_id, CONVERT(VARCHAR(7), bsn_dt, 120)
    """
    cur.execute(sql_monthly, [h_id, s_id, shop_id, fm_dt, to_dt])
    monthly_rows = _rows_to_dicts(cur)

    # 월별 고객수 집계 (monthly_rows에서 Python으로)
    month_stats = defaultdict(lambda: {'cust_cnt': 0, 'amt': 0})
    month_custs = defaultdict(set)
    for r in monthly_rows:
        ym = r['ym']
        month_custs[ym].add(r['cs_id'])
        month_stats[ym]['amt'] += float(r['amt'] or 0)
    for ym, custs in month_custs.items():
        month_stats[ym]['cust_cnt'] = len(custs)

    # 월별 고객수 + 신규/재방문 분리 (쿼리1의 first_visit 기준)
    # 고객별 첫 방문월 맵
    cust_first_month = {}
    for r in cust_rows:
        fv = r['first_visit']
        if isinstance(fv, str):
            cust_first_month[r['cs_id']] = fv[:7]
        elif hasattr(fv, 'strftime'):
            cust_first_month[r['cs_id']] = fv.strftime('%Y-%m')

    # 월별 고객 분류 (쿼리2 결과 활용)
    month_new = defaultdict(set)
    month_returning = defaultdict(set)
    for r in monthly_rows:
        cs = r['cs_id']
        ym = r['ym']
        fm = cust_first_month.get(cs, ym)
        if ym == fm:
            month_new[ym].add(cs)
        else:
            month_returning[ym].add(cs)

    monthly_retention = []
    for month in all_months:
        ms = month_stats.get(month)
        total = ms['cust_cnt'] if ms else 0
        new_cnt = len(month_new.get(month, set()))
        ret_cnt = len(month_returning.get(month, set()))
        monthly_retention.append({
            'month': month,
            'total': total,
            'new_cnt': new_cnt,
            'returning_cnt': ret_cnt,
            'returning_rate': round(ret_cnt / total * 100, 1) if total > 0 else 0,
        })

    # 신규 vs 기존 매출: 쿼리2 결과에서 정확하게 분류
    monthly_amt_map = defaultdict(lambda: {'new_amt': 0, 'existing_amt': 0})
    for r in monthly_rows:
        cs = r['cs_id']
        ym = r['ym']
        amt = float(r['amt'] or 0)
        fm = cust_first_month.get(cs, ym)
        if ym == fm:
            monthly_amt_map[ym]['new_amt'] += amt
        else:
            monthly_amt_map[ym]['existing_amt'] += amt

    new_vs_existing = []
    for month in all_months:
        mr = monthly_amt_map.get(month, {'new_amt': 0, 'existing_amt': 0})
        n = mr['new_amt']
        e = mr['existing_amt']
        total = n + e
        new_vs_existing.append({
            'month': month,
            'new_amt': round(n),
            'existing_amt': round(e),
            'new_pct': round(n / total * 100, 1) if total > 0 else 0,
            'existing_pct': round(e / total * 100, 1) if total > 0 else 0,
        })

    return {
        'kpi': kpi,
        'monthly_retention': monthly_retention,
        'freq_distribution': freq_distribution,
        'new_vs_existing': new_vs_existing,
        'tier_contribution': tier_contribution,
    }
