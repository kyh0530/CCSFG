"""
매장 손익 시뮬레이터 DB 함수
모듈: m_shop_mgmt
테이블: BIZ_COST_MST (PK: h_id, s_id, biz_cd)
  - h_id='ALL', s_id='ALL' → 표준 마스터
  - h_id=실제, s_id=실제   → 본사 브랜드별 설정
"""
from decimal import Decimal
import pyodbc
from common_db import apply_shop_seek_sql, ym_bounds  # [CCSFG 2026-10-26] 매장 목록 IN · 월 → 날짜 범위 (원장 Seek)


def _convert_row(columns, row):
    """행 데이터를 dict로 변환 (Decimal→float/int)"""
    d = {}
    for col, val in zip(columns, row):
        if isinstance(val, Decimal):
            val = int(val) if val == int(val) else float(val)
        if hasattr(val, 'isoformat'):
            val = val.isoformat()
        d[col] = val
    return d


def _fetch_all(cur):
    """cursor → list[dict] 변환"""
    columns = [desc[0].lower() for desc in cur.description]
    return [_convert_row(columns, row) for row in cur.fetchall()]


# ──────────────────────────────────────────────
# 1. 비용비율 마스터 조회 (본사설정 우선, 없으면 ALL fallback)
# ──────────────────────────────────────────────
def fetch_biz_cost_list(conn: pyodbc.Connection, h_id: str, s_id: str):
    """본사(h_id, s_id) 설정이 있으면 그것을, 없으면 ALL/ALL 표준마스터를 반환.
       is_hq_set 플래그로 어느 쪽인지 프론트에 알려줌.
    """
    cur = conn.cursor()

    # 본사 설정 확인
    cur.execute("""
        SELECT biz_cd, biz_nm, profit_rate,
               material_rate, labor_rate, rent_rate,
               utility_rate, tax_rate, etc_rate, royalty_rate,
               avg_monthly_sales, avg_bill_amt, avg_bill_cnt,
               source_nm, source_year, sort_no
        FROM   BIZ_COST_MST WITH(NOLOCK)
        WHERE  h_id = ?
          AND  s_id = ?
          AND  use_yn = 'Y'
        ORDER BY sort_no
    """, h_id, s_id)
    rows = _fetch_all(cur)

    if rows:
        return {"is_hq_set": True, "list": rows}

    # fallback: 표준 마스터
    cur.execute("""
        SELECT biz_cd, biz_nm, profit_rate,
               material_rate, labor_rate, rent_rate,
               utility_rate, tax_rate, etc_rate, royalty_rate,
               avg_monthly_sales, avg_bill_amt, avg_bill_cnt,
               source_nm, source_year, sort_no
        FROM   BIZ_COST_MST WITH(NOLOCK)
        WHERE  h_id = 'ALL'
          AND  s_id = 'ALL'
          AND  use_yn = 'Y'
        ORDER BY sort_no
    """)
    rows = _fetch_all(cur)
    return {"is_hq_set": False, "list": rows}


# ──────────────────────────────────────────────
# 2. 월별 매출 집계 (stt_bsn_mst 기반)
# ──────────────────────────────────────────────
def fetch_monthly_revenue(conn: pyodbc.Connection,
                          h_id: str, s_id: str, shop_id: str,
                          ym: str):
    """해당 월의 매출 합계 조회
       ym: 'YYYYMM' 형식
       cal_real_amt = sb_real_amt - sb_dst_amt + sb_trd_amt
    """
    cur = conn.cursor()
    fm, nx = ym_bounds(ym)
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, """
        SELECT ISNULL(SUM(sb_real_amt - sb_dst_amt + ISNULL(sb_trd_amt,0)), 0) AS real_amt,
               ISNULL(SUM(sb_dst_amt), 0)                                    AS dst_amt,
               COUNT(*)                                                       AS cnt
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
        return {"real_amt": 0, "dst_amt": 0, "cnt": 0}
    return _convert_row(columns, row)


# ──────────────────────────────────────────────
# 3. 전월 매출 집계
# ──────────────────────────────────────────────
def fetch_prev_month_revenue(conn: pyodbc.Connection,
                             h_id: str, s_id: str, shop_id: str,
                             ym: str):
    """전월 매출. ym에서 1개월 역산."""
    year = int(ym[:4])
    month = int(ym[4:6])
    if month == 1:
        prev_ym = f"{year - 1}12"
    else:
        prev_ym = f"{year}{month - 1:02d}"
    return fetch_monthly_revenue(conn, h_id, s_id, shop_id, prev_ym)


# ──────────────────────────────────────────────
# 4. 실제 확인 가능 비용 (발주 데이터 기반 원재료비)
# ──────────────────────────────────────────────
def fetch_actual_material_cost(conn: pyodbc.Connection,
                               h_id: str, s_id: str, shop_id: str,
                               ym: str):
    """본사 공급 식자재 발주금액 합계 (해당 월)
       테이블이 없으면 0 반환
    """
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT ISNULL(SUM(ord_amt), 0) AS material_amt
            FROM   shop_order WITH(NOLOCK)
            WHERE  h_id = ?
              AND  s_id = ?
              AND  shop_id = CASE ISNULL(?, 'ALL')
                               WHEN 'ALL' THEN shop_id ELSE ? END
              AND  ord_dt >= ? AND ord_dt < ?
              AND  ord_st = 'C'
        """, h_id, s_id, shop_id, shop_id, *ym_bounds(ym))
        columns = [desc[0] for desc in cur.description]
        row = cur.fetchone()
        if not row:
            return 0
        result = _convert_row(columns, row)
        return result.get("material_amt", 0)
    except Exception:
        return 0


# ──────────────────────────────────────────────
# 5. 로열티 계약 요율 조회
# ──────────────────────────────────────────────
def fetch_royalty_rate(conn: pyodbc.Connection,
                       h_id: str, s_id: str, shop_id: str):
    """가맹 계약의 로열티 요율. 테이블이 없으면 None"""
    try:
        cur = conn.cursor()
        cur.execute("""
            SELECT TOP 1 royalty_rate
            FROM   shop_contract WITH(NOLOCK)
            WHERE  h_id = ?
              AND  s_id = ?
              AND  shop_id = ?
              AND  use_yn = 'Y'
            ORDER BY contract_dt DESC
        """, h_id, s_id, shop_id)
        row = cur.fetchone()
        if row and row[0] is not None:
            val = row[0]
            if isinstance(val, Decimal):
                val = float(val)
            return val
        return None
    except Exception:
        return None


# ──────────────────────────────────────────────
# 6. 시뮬레이션 데이터 통합 조회
# ──────────────────────────────────────────────
def fetch_sim_data(conn: pyodbc.Connection,
                   h_id: str, s_id: str, shop_id: str,
                   ym: str):
    """시뮬레이터에 필요한 모든 데이터를 한 번에 반환"""

    # 비용비율 마스터 (본사설정 우선, 없으면 ALL fallback)
    cost_data = fetch_biz_cost_list(conn, h_id, s_id)

    # 당월 매출
    revenue = fetch_monthly_revenue(conn, h_id, s_id, shop_id, ym)

    # 전월 매출
    prev_revenue = fetch_prev_month_revenue(conn, h_id, s_id, shop_id, ym)

    # 실제 원재료비
    actual_material = fetch_actual_material_cost(conn, h_id, s_id, shop_id, ym)

    # 로열티
    royalty_rate = None
    actual_royalty = 0
    if shop_id and shop_id != 'ALL':
        royalty_rate = fetch_royalty_rate(conn, h_id, s_id, shop_id)
        if royalty_rate and revenue.get("real_amt"):
            actual_royalty = int(revenue["real_amt"] * royalty_rate / 100)

    return {
        "is_hq_set": cost_data["is_hq_set"],
        "biz_list": cost_data["list"],
        "revenue": revenue,
        "prev_revenue": prev_revenue,
        "actual_costs": {
            "material": actual_material,
            "royalty": actual_royalty,
        },
        "royalty_contract_rate": royalty_rate,
    }
