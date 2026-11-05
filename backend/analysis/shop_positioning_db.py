"""
매장 매출 포지셔닝 DB 함수
모듈: m_shop_mgmt
BIZ_COST_MST의 avg_monthly_sales, avg_bill_amt 활용
"""
from decimal import Decimal
import pyodbc
from common_db import apply_shop_seek_sql, ym_bounds  # [CCSFG 2026-10-26] 매장 목록 IN · 월 → 날짜 범위 (원장 Seek)


def _convert_row(columns, row):
    """행 → dict (Decimal→float/int)"""
    d = {}
    for col, val in zip(columns, row):
        if isinstance(val, Decimal):
            val = int(val) if val == int(val) else float(val)
        if hasattr(val, 'isoformat'):
            val = val.isoformat()
        d[col] = val
    return d


def _fetch_all(cur):
    columns = [desc[0] for desc in cur.description]
    return [_convert_row(columns, row) for row in cur.fetchall()]


# ──────────────────────────────────────────────
# 1. 업종별 평균 매출 마스터 (본사설정 우선 → ALL fallback)
# ──────────────────────────────────────────────
def fetch_biz_avg_sales(conn: pyodbc.Connection, h_id: str, s_id: str):
    """업종별 평균 매출 + 빌단가 조회
       본사 설정이 있으면(avg_monthly_sales NOT NULL) 본사 데이터,
       없으면 ALL/ALL 표준 마스터
    """
    cur = conn.cursor()

    sql = """
        SELECT biz_cd, biz_nm,
               ISNULL(avg_monthly_sales, 0) AS avg_monthly_sales,
               ISNULL(avg_bill_amt, 0)      AS avg_bill_amt,
               ISNULL(avg_bill_cnt, 0)      AS avg_bill_cnt,
               sort_no
        FROM   BIZ_COST_MST WITH(NOLOCK)
        WHERE  h_id = ?
          AND  s_id = ?
          AND  use_yn = 'Y'
          AND  avg_monthly_sales IS NOT NULL AND avg_monthly_sales <> 0
        ORDER BY sort_no
    """

    # 본사 설정 확인
    cur.execute(sql, h_id, s_id)
    rows = _fetch_all(cur)

    if rows:
        return {"is_hq_set": True, "list": rows}

    # fallback: 표준 마스터
    cur.execute(sql, 'ALL', 'ALL')
    rows = _fetch_all(cur)
    return {"is_hq_set": False, "list": rows}


# ──────────────────────────────────────────────
# 2. 내 매장 당월 매출 + 빌단가
# ──────────────────────────────────────────────
def fetch_my_monthly(conn: pyodbc.Connection,
                     h_id: str, s_id: str, shop_id: str, ym: str):
    """당월 순매출(sb_real_amt - sb_dst_amt), 영수증 건수, 빌단가, 영업일수"""
    cur = conn.cursor()
    fm, nx = ym_bounds(ym)
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, """
        SELECT ISNULL(SUM(sb_real_amt - sb_dst_amt), 0) AS real_amt,
               ISNULL(SUM(sb_ord_cnt), 0)      AS bill_cnt,
               COUNT(DISTINCT bsn_dt)           AS bsn_days
        FROM   stt_bsn_mst WITH(NOLOCK)
        WHERE  h_id = ?
          AND  s_id = ?
          AND  shop_id = CASE ISNULL(?, 'ALL')
                           WHEN 'ALL' THEN shop_id ELSE ? END
          AND  bsn_dt >= ? AND bsn_dt < ?
    """, [h_id, s_id, shop_id, shop_id, fm, nx]))
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return {"real_amt": 0, "bill_cnt": 0, "bsn_days": 0, "bill_amt": 0, "daily_avg": 0}

    d = _convert_row(columns, row)
    d["bill_amt"] = int(d["real_amt"] / d["bill_cnt"]) if d["bill_cnt"] > 0 else 0
    d["daily_avg"] = int(d["real_amt"] / d["bsn_days"]) if d["bsn_days"] > 0 else 0
    return d


# ──────────────────────────────────────────────
# 3. 최근 N개월 월별 매출 추이
# ──────────────────────────────────────────────
def fetch_monthly_trend(conn: pyodbc.Connection,
                        h_id: str, s_id: str, shop_id: str,
                        ym: str, months: int = 6):
    """최근 N개월 월별 매출 추이(순매출 = sb_real_amt - sb_dst_amt). ym 포함 과거 N개월."""
    # 시작 년월 계산
    year = int(ym[:4])
    month = int(ym[4:6])
    start_month = month - months + 1
    start_year = year
    while start_month <= 0:
        start_month += 12
        start_year -= 1
    start_ym = f"{start_year}{start_month:02d}"

    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, """
        SELECT CONVERT(VARCHAR(6), bsn_dt, 112) AS ym,
               ISNULL(SUM(sb_real_amt - sb_dst_amt), 0) AS real_amt,
               ISNULL(SUM(sb_ord_cnt), 0)        AS bill_cnt,
               COUNT(DISTINCT bsn_dt)             AS bsn_days
        FROM   stt_bsn_mst WITH(NOLOCK)
        WHERE  h_id = ?
          AND  s_id = ?
          AND  shop_id = CASE ISNULL(?, 'ALL')
                           WHEN 'ALL' THEN shop_id ELSE ? END
          AND  bsn_dt >= ? AND bsn_dt < ?
        GROUP BY CONVERT(VARCHAR(6), bsn_dt, 112)
    """, [h_id, s_id, shop_id, shop_id, ym_bounds(start_ym)[0], ym_bounds(ym)[1]]))
    rows = _fetch_all(cur)

    # 빌단가, 일평균 계산
    for r in rows:
        r["bill_amt"] = int(r["real_amt"] / r["bill_cnt"]) if r["bill_cnt"] > 0 else 0
        r["daily_avg"] = int(r["real_amt"] / r["bsn_days"]) if r["bsn_days"] > 0 else 0

    # Python에서 ym 기준 정렬 (SQL Server 2008 UNION 내 ORDER BY 불가)
    rows.sort(key=lambda x: x["ym"])
    return rows


# ──────────────────────────────────────────────
# 4. 전월 매출 (전월 대비 계산용)
# ──────────────────────────────────────────────
def fetch_prev_monthly(conn: pyodbc.Connection,
                       h_id: str, s_id: str, shop_id: str, ym: str):
    year = int(ym[:4])
    month = int(ym[4:6])
    if month == 1:
        prev_ym = f"{year - 1}12"
    else:
        prev_ym = f"{year}{month - 1:02d}"
    return fetch_my_monthly(conn, h_id, s_id, shop_id, prev_ym)


# ──────────────────────────────────────────────
# 5. 통합 조회
# ──────────────────────────────────────────────
def fetch_positioning_data(conn: pyodbc.Connection,
                           h_id: str, s_id: str, shop_id: str,
                           ym: str, prev_ym: str = ""):
    """매출 포지셔닝에 필요한 모든 데이터 통합 반환"""

    # 업종별 평균 매출 마스터
    biz_avg = fetch_biz_avg_sales(conn, h_id, s_id)

    # 내 매장 당월
    my_current = fetch_my_monthly(conn, h_id, s_id, shop_id, ym)

    # 내 매장 대비월 (미지정 시 전월)
    if prev_ym and len(prev_ym) == 6:
        my_prev = fetch_my_monthly(conn, h_id, s_id, shop_id, prev_ym)
    else:
        my_prev = fetch_prev_monthly(conn, h_id, s_id, shop_id, ym)

    # 최근 6개월 추이
    trend = fetch_monthly_trend(conn, h_id, s_id, shop_id, ym, 6)

    return {
        "is_hq_set": biz_avg["is_hq_set"],
        "biz_avg_list": biz_avg["list"],
        "my_current": my_current,
        "my_prev": my_prev,
        "trend": trend,
    }
