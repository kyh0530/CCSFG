"""
rfm_analysis_db.py  –  RFM 고객 세분화 분석 DB 함수
- fetch_rfm_all: CTE 1회 실행 → Python 집계 (summary/matrix/customers)
- fetch_rfm_customers: CTE 방식 (세그먼트 클릭 시 단독 조회)
- 매장(shop_id) 필수 → PK Clustered Index Seek 보장
- 임시 테이블 미사용 → DB lock 제로
- SQL Server 2008 호환
"""

import pyodbc
from decimal import Decimal
from datetime import datetime
from collections import defaultdict


def _clean_row(columns, row):
    """datetime → isoformat, Decimal → float/int 변환"""
    result = {}
    for col, val in zip(columns, row):
        if val is None:
            result[col] = val
        elif hasattr(val, 'isoformat'):
            result[col] = val.isoformat()
        elif isinstance(val, Decimal):
            result[col] = int(val) if val == int(val) else float(val)
        else:
            result[col] = val
    return result


def _fetch_all(cur):
    """커서에서 컬럼명+행 리스트 반환"""
    columns = [desc[0] for desc in cur.description]
    return [_clean_row(columns, row) for row in cur.fetchall()]


def _calc_months(fm_dt: str, to_dt: str) -> int:
    """조회기간 월수 계산 (최소 1)"""
    d1 = datetime.strptime(fm_dt[:10], '%Y-%m-%d')
    d2 = datetime.strptime(to_dt[:10], '%Y-%m-%d')
    months = (d2.year - d1.year) * 12 + (d2.month - d1.month)
    return max(months, 1)


def _build_rfm_score_sql(months: int) -> str:
    """
    월 기준 비율 × 조회기간(월)으로 F/M 기준값 산출
    R(최근성): 기간 무관 (마지막 방문 후 경과일)
    F(방문횟수): 월 기준 비율 × 개월수
    M(매출액): 월 기준 비율 × 개월수
    """
    f5 = max(int(1.7 * months), 3)
    f4 = max(int(1.0 * months), 2)
    f3 = max(int(0.5 * months), 2)
    f2 = 2

    if f3 >= f4:
        f3 = max(f4 - 1, 2)
    if f4 >= f5:
        f4 = max(f5 - 1, f3 + 1)

    m5 = int(83000 * months)
    m4 = int(50000 * months)
    m3 = int(17000 * months)
    m2 = int(8000 * months)

    return f"""
    CASE
        WHEN recency_days <=   7 THEN 5
        WHEN recency_days <=  30 THEN 4
        WHEN recency_days <=  60 THEN 3
        WHEN recency_days <= 120 THEN 2
        ELSE 1
    END AS r_score,
    CASE
        WHEN frequency >= {f5} THEN 5
        WHEN frequency >= {f4} THEN 4
        WHEN frequency >= {f3} THEN 3
        WHEN frequency >= {f2} THEN 2
        ELSE 1
    END AS f_score,
    CASE
        WHEN monetary >= {m5} THEN 5
        WHEN monetary >= {m4} THEN 4
        WHEN monetary >= {m3} THEN 3
        WHEN monetary >= {m2} THEN 2
        ELSE 1
    END AS m_score
    """


SEG_CASE_SQL = """
    CASE
        WHEN r_score >= 4 AND f_score >= 4 AND m_score >= 4 THEN 'champion'
        WHEN r_score >= 3 AND f_score >= 3 AND m_score >= 3 THEN 'loyal'
        WHEN r_score >= 3 AND f_score <= 2                  THEN 'new'
        WHEN r_score >= 2 AND f_score >= 2 AND m_score >= 2 THEN 'potential'
        WHEN r_score <= 2 AND f_score >= 3                  THEN 'at_risk'
        ELSE 'sleeping'
    END
"""


def _build_base_cte(rfm_score_sql: str) -> str:
    """공통 CTE (rfm_base → rfm_scored → rfm_seg)"""
    return f"""
    ;WITH rfm_base AS (
        SELECT
            m.cs_id,
            DATEDIFF(DAY, MAX(m.bsn_dt), ?) AS recency_days,
            COUNT(DISTINCT m.bsn_dt)          AS frequency,
            -- 순매출 = b_real_amt - b_dst_amt (b_real_amt 에는 주문할인 미차감)
            SUM(ISNULL(m.b_real_amt, 0) - ISNULL(m.b_dst_amt, 0)) AS monetary,
            SUM(m.b_dst_amt)                  AS discount_amt,
            MAX(m.bsn_dt)                     AS last_visit,
            MIN(m.bsn_dt)                     AS first_visit
        FROM bsn_mst m WITH(NOLOCK)
        WHERE m.h_id = ?
          AND m.s_id = ?
          AND m.shop_id = ?
          AND m.bsn_dt BETWEEN ? AND ?
          AND m.cs_id IS NOT NULL
          AND m.cs_id <> ''
        GROUP BY m.cs_id
    ),
    rfm_scored AS (
        SELECT
            cs_id, recency_days, frequency, monetary,
            discount_amt, last_visit, first_visit,
            {rfm_score_sql}
        FROM rfm_base
    ),
    rfm_seg AS (
        SELECT *,
            {SEG_CASE_SQL} AS segment
        FROM rfm_scored
    )
    """


def _build_summary(rows):
    """Python 집계: 세그먼트별 summary (DB 재조회 없이)"""
    seg_order = {'champion': 1, 'loyal': 2, 'potential': 3,
                 'new': 4, 'at_risk': 5, 'sleeping': 6}
    groups = defaultdict(list)
    for r in rows:
        groups[r['segment']].append(r)

    summary = []
    for seg in sorted(groups.keys(), key=lambda s: seg_order.get(s, 9)):
        members = groups[seg]
        cnt = len(members)
        total_amt = sum(r['monetary'] for r in members)
        total_freq = sum(r['frequency'] for r in members)
        summary.append({
            'segment':       seg,
            'cust_cnt':      cnt,
            'total_amt':     total_amt,
            'avg_r':         sum(r['r_score'] for r in members) / cnt,
            'avg_f':         sum(r['f_score'] for r in members) / cnt,
            'avg_m':         sum(r['m_score'] for r in members) / cnt,
            'avg_ticket':    total_amt / total_freq if total_freq > 0 else 0,
            'avg_recency':   sum(r['recency_days'] for r in members) / cnt,
            'avg_frequency': sum(r['frequency'] for r in members) / cnt,
            'revisit_cnt':   sum(1 for r in members if r['frequency'] >= 2),
        })
    return summary


def _build_matrix(rows):
    """Python 집계: r_score × f_score 매트릭스 (DB 재조회 없이)"""
    counter = defaultdict(int)
    for r in rows:
        counter[(r['r_score'], r['f_score'])] += 1
    return [{'r_score': k[0], 'f_score': k[1], 'cnt': v}
            for k, v in sorted(counter.items())]


def fetch_rfm_all(conn: pyodbc.Connection, h_id: str, s_id: str,
                   b_id: str, shop_id: str, fm_dt: str, to_dt: str,
                   segment: str = 'champion'):
    """
    통합 조회 – CTE 1회 실행으로 전체 rfm_seg 가져온 뒤
    summary/matrix는 Python 집계, customers는 해당 세그먼트만 필터+이름 조회
    bsn_mst 1회 스캔 · 임시 테이블 미사용 · DB lock 제로
    """
    months = _calc_months(fm_dt, to_dt)
    rfm_score_sql = _build_rfm_score_sql(months)
    base_cte = _build_base_cte(rfm_score_sql)

    # 1) CTE 1회 실행 → 전체 고객 RFM 데이터
    sql_all = base_cte + """
    SELECT
        cs_id, r_score, f_score, m_score,
        recency_days, frequency, monetary,
        discount_amt, last_visit, first_visit,
        segment
    FROM rfm_seg
    """
    cur = conn.cursor()
    try:
        cur.execute(sql_all, [to_dt, h_id, s_id, shop_id, fm_dt, to_dt])
        all_rows = _fetch_all(cur)
    finally:
        cur.close()

    # 2) Python 집계 (DB 재조회 없음)
    summary = _build_summary(all_rows)
    matrix = _build_matrix(all_rows)

    # 3) 해당 세그먼트 고객 필터 → customer 테이블에서 이름만 조회
    seg_rows = [r for r in all_rows if r['segment'] == segment]
    seg_rows.sort(key=lambda r: r['monetary'], reverse=True)

    # 고객명 조회 (customer 테이블 1회, 가벼운 PK 조회)
    cs_ids = [r['cs_id'] for r in seg_rows]
    cs_name_map = {}
    if cs_ids:
        # IN 절 바인딩 (최대 2100개 파라미터 제한 대비 배치 처리)
        batch_size = 2000
        cur2 = conn.cursor()
        try:
            for i in range(0, len(cs_ids), batch_size):
                batch = cs_ids[i:i + batch_size]
                placeholders = ','.join(['?'] * len(batch))
                cur2.execute(
                    f"SELECT cs_id, ISNULL(cs_nm, '') AS cs_nm "
                    f"FROM customer WITH(NOLOCK) "
                    f"WHERE h_id = ? AND cs_id IN ({placeholders})",
                    [h_id] + batch
                )
                for row in cur2.fetchall():
                    cs_name_map[row[0]] = row[1]
        finally:
            cur2.close()

    customers = []
    for r in seg_rows:
        customers.append({
            'cs_id':        r['cs_id'],
            'cs_nm':        cs_name_map.get(r['cs_id'], ''),
            'r_score':      r['r_score'],
            'f_score':      r['f_score'],
            'm_score':      r['m_score'],
            'recency_days': r['recency_days'],
            'frequency':    r['frequency'],
            'monetary':     r['monetary'],
            'discount_amt': r['discount_amt'],
            'last_visit':   r['last_visit'],
            'first_visit':  r['first_visit'],
            'avg_ticket':   r['monetary'] / r['frequency'] if r['frequency'] > 0 else 0,
        })

    return {
        "summary": summary,
        "matrix": matrix,
        "customers": customers,
    }


def fetch_rfm_customers(conn: pyodbc.Connection, h_id: str, s_id: str,
                         b_id: str, shop_id: str, fm_dt: str, to_dt: str,
                         segment: str):
    """
    세그먼트 클릭 시 고객 목록만 단독 조회 (CTE 방식)
    매장 필수이므로 PK Clustered Index Seek 보장
    """
    months = _calc_months(fm_dt, to_dt)
    rfm_score_sql = _build_rfm_score_sql(months)
    base_cte = _build_base_cte(rfm_score_sql)

    sql = base_cte + """
    SELECT
        s.cs_id,
        ISNULL(c.cs_nm, '') AS cs_nm,
        s.r_score, s.f_score, s.m_score,
        s.recency_days, s.frequency, s.monetary,
        s.discount_amt, s.last_visit, s.first_visit,
        CASE WHEN s.frequency > 0
             THEN s.monetary / s.frequency
             ELSE 0 END AS avg_ticket
    FROM rfm_seg s
    LEFT JOIN customer c WITH(NOLOCK) ON c.h_id = ? AND c.cs_id = s.cs_id
    WHERE s.segment = ?
    ORDER BY s.monetary DESC
    """

    cur = conn.cursor()
    try:
        cur.execute(sql, [to_dt, h_id, s_id, shop_id, fm_dt, to_dt, h_id, segment])
        return _fetch_all(cur)
    finally:
        cur.close()
