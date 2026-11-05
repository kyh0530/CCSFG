"""
daypart_analysis_db.py  –  데이파트(시간대별) 매출 심층분석 DB 함수
- stt_bsn_tm 테이블에서 시간대별 매출 집계
- shop_tm / shop_tm_minor 테이블 JOIN (시간대 명칭)
- sys_holiday LEFT JOIN (공휴일 분리) → NOT EXISTS 대신 LEFT JOIN + IS NULL 패턴 사용 (인덱스 Seek)
- shop_tm.shop_id = 'ALL' 고정, tmmr_id FK로 shop_tm_minor 연결
- 동적 WHERE: CASE ISNULL 패턴 제거 → 인덱스 Seek 가능
- heatmap: UNION ALL 이중 스캔 → CASE 단일 스캔으로 최적화
- 매출(real_amt) = sbt_real_amt - sbt_dst_amt (순매출, sbt_real_amt 에는 주문할인 미차감)
"""

import pyodbc
from common_db import build_shop_seek_filter  # [CCSFG 2026-10-21] 매장 ALL → 브랜드 매장 IN
import logging
from decimal import Decimal

log = logging.getLogger(__name__)


# ─────────────────────────────────────────────
# 공통 유틸: 행 → dict 변환
# ─────────────────────────────────────────────
def _rows_to_dicts(cur):
    """커서의 결과를 dict 리스트로 변환 (datetime, Decimal 처리 포함)"""
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    result = []
    for row in rows:
        d = {}
        for i, val in enumerate(row):
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            d[columns[i]] = val
        result.append(d)
    return result


# ─────────────────────────────────────────────
# 동적 FROM + WHERE 절 생성 (stt_bsn_tm 기준)
# ─────────────────────────────────────────────
def _build_from_where(h_id, s_id, b_id, shop_id, fm_dt, to_dt, conn=None):
    """
    동적 FROM + WHERE 절 생성 – 인덱스 Seek 가능하도록 최적화
    - shop_id 지정: stt_bsn_tm 직접 필터
    - b_id만 지정 (shop_id=ALL): shop 테이블 JOIN
    - 둘 다 미지정: h_id, s_id, bsn_dt만 필터
    반환: (from_clause, where_clause, from_params, where_params)
      ※ from_params: FROM/JOIN 절 전용 파라미터 (b_id 등)
        where_params: WHERE 절 전용 파라미터
        → 호출부에서 [from_params] + [join_params] + [where_params] 순서로 바인딩
    """
    where = [
        "a.h_id = ?",
        "a.s_id = ?",
        "a.sbt_st = 'STS'",
        "a.bsn_dt BETWEEN ? AND ?",
    ]
    where_params = [h_id, s_id, fm_dt, to_dt]
    from_clause = "stt_bsn_tm a WITH(NOLOCK)"
    from_params = []

    has_shop = shop_id and shop_id.strip() and shop_id != 'ALL'
    has_bid = b_id and b_id.strip()

    if has_shop:
        where.append("a.shop_id = ?")
        where_params.append(shop_id)
    elif conn is not None and s_id:
        # [CCSFG 2026-10-21 성능] 매장 ALL → 브랜드 매장 목록 IN (STT_BSN_TM (H,S,SHOP,BSN_DT) Seek, 결과 같음 — docs/perf-audit.md)
        frag, sp = build_shop_seek_filter(conn, h_id, s_id, "ALL", "a.shop_id")
        where.append(frag[len("AND "):])
        where_params.extend(sp)
    if not has_shop and has_bid:
        from_clause = (
            "stt_bsn_tm a WITH(NOLOCK) "
            "INNER JOIN shop sh WITH(NOLOCK) "
            "ON sh.h_id = a.h_id AND sh.s_id = a.s_id AND sh.shop_id = a.shop_id AND sh.b_id = ?"
        )
        from_params = [b_id]

    return from_clause, " AND ".join(where), from_params, where_params


# ─────────────────────────────────────────────
# 1) 시간대별 매출·객수 조회 (바차트 + 라인 데이터)
# ─────────────────────────────────────────────
def fetch_hourly_sales(conn: pyodbc.Connection, h_id: str, s_id: str,
                       b_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """
    시간대별(TM_ID) 매출·할인·주문건·취소건·객수 집계
    + shop_tm 이중 LEFT JOIN (브랜드 우선, ALL/ALL 폴백 — 행별)
    + shop_tm_minor JOIN (데이파트 구간)
    공휴일 제외: NOT EXISTS → LEFT JOIN + IS NULL (인덱스 Seek)
    """
    cur = conn.cursor()
    from_clause, where_clause, from_params, where_params = _build_from_where(
        h_id, s_id, b_id, shop_id, fm_dt, to_dt, conn)

    sql = f"""
        SELECT
            a.tm_id,
            ISNULL(COALESCE(t1.tm_nm, t0.tm_nm),
                   RIGHT('0'+CAST(a.tm_id-1 AS VARCHAR),2)+N'시') AS tm_nm,
            ISNULL(COALESCE(t1.sort_no, t0.sort_no),
                   CAST(a.tm_id AS INT))  AS tm_sort,
            ISNULL(COALESCE(m1.tmmr_id, m0.tmmr_id), 'ETC')    AS minor_id,
            ISNULL(COALESCE(m1.tmmr_nm, m0.tmmr_nm), '미분류') AS minor_nm,
            ISNULL(COALESCE(m1.sort_no, m0.sort_no), 9999)      AS dp_sort,
            ISNULL(SUM(a.sbt_real_amt), 0)
              - ISNULL(SUM(a.sbt_dst_amt), 0)  AS real_amt,
            ISNULL(SUM(a.sbt_dst_amt), 0)      AS dst_amt,
            ISNULL(SUM(a.sbt_ord_cnt), 0)      AS ord_cnt,
            ISNULL(SUM(a.sbt_ccl_cnt), 0)      AS ccl_cnt
        FROM {from_clause}
        LEFT JOIN shop_tm t1 WITH(NOLOCK)
            ON  t1.h_id = ? AND t1.s_id = ?
            AND t1.tm_id = a.tm_id AND t1.shop_id = 'ALL'
        LEFT JOIN shop_tm t0 WITH(NOLOCK)
            ON  t0.h_id = 'ALL' AND t0.s_id = 'ALL'
            AND t0.tm_id = a.tm_id AND t0.shop_id = 'ALL'
            AND t1.tm_id IS NULL
        LEFT JOIN shop_tm_minor m1 WITH(NOLOCK)
            ON  m1.h_id = t1.h_id AND m1.s_id = t1.s_id
            AND m1.shop_id = t1.shop_id AND m1.tmmr_id = t1.tmmr_id
        LEFT JOIN shop_tm_minor m0 WITH(NOLOCK)
            ON  m0.h_id = 'ALL' AND m0.s_id = 'ALL'
            AND m0.shop_id = 'ALL' AND m0.tmmr_id = t0.tmmr_id
            AND t1.tm_id IS NULL
        LEFT JOIN sys_holiday hol WITH(NOLOCK)
            ON  hol.holiday_date = a.bsn_dt
        WHERE {where_clause}
          AND hol.holiday_date IS NULL
        GROUP BY a.tm_id,
                 COALESCE(t1.tm_nm, t0.tm_nm),
                 COALESCE(t1.sort_no, t0.sort_no),
                 COALESCE(m1.tmmr_id, m0.tmmr_id),
                 COALESCE(m1.tmmr_nm, m0.tmmr_nm),
                 COALESCE(m1.sort_no, m0.sort_no)
        ORDER BY ISNULL(COALESCE(t1.sort_no, t0.sort_no), CAST(a.tm_id AS INT))
    """

    # 파라미터 순서: FROM JOIN (b_id 등) → shop_tm t1 ON (h_id, s_id) → WHERE
    cur.execute(sql, from_params + [h_id, s_id] + where_params)
    return _rows_to_dicts(cur)


# ─────────────────────────────────────────────
# 2) 데이파트별 집계 (KPI 카드 + 도넛 + 상세카드)
# ─────────────────────────────────────────────
def fetch_daypart_summary(conn: pyodbc.Connection, h_id: str, s_id: str,
                          b_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """
    데이파트(shop_tm_minor) 구간별 매출·할인·주문·취소·객수 집계
    + shop_tm.TM_FM_TM / TM_TO_TM 기반 시간범위 (fm_tm, to_tm)
    공휴일 제외: NOT EXISTS → LEFT JOIN + IS NULL (인덱스 Seek)
    """
    cur = conn.cursor()
    from_clause, where_clause, from_params, where_params = _build_from_where(
        h_id, s_id, b_id, shop_id, fm_dt, to_dt, conn)

    sql = f"""
        SELECT
            ISNULL(COALESCE(m1.tmmr_id, m0.tmmr_id), 'ETC')    AS minor_id,
            ISNULL(COALESCE(m1.tmmr_nm, m0.tmmr_nm), '미분류') AS minor_nm,
            ISNULL(COALESCE(m1.sort_no, m0.sort_no), 9999)      AS sort_no,
            SUBSTRING(MIN(COALESCE(t1.tm_fm_tm, t0.tm_fm_tm)),1,2)+N'시' AS fm_tm,
            SUBSTRING(MAX(COALESCE(t1.tm_to_tm, t0.tm_to_tm)),1,2)+N'시' AS to_tm,
            ISNULL(SUM(a.sbt_real_amt), 0)
              - ISNULL(SUM(a.sbt_dst_amt), 0)  AS real_amt,
            ISNULL(SUM(a.sbt_dst_amt), 0)      AS dst_amt,
            ISNULL(SUM(a.sbt_ord_cnt), 0)      AS ord_cnt,
            ISNULL(SUM(a.sbt_ccl_cnt), 0)      AS ccl_cnt
        FROM {from_clause}
        LEFT JOIN shop_tm t1 WITH(NOLOCK)
            ON  t1.h_id = ? AND t1.s_id = ?
            AND t1.tm_id = a.tm_id AND t1.shop_id = 'ALL'
        LEFT JOIN shop_tm t0 WITH(NOLOCK)
            ON  t0.h_id = 'ALL' AND t0.s_id = 'ALL'
            AND t0.tm_id = a.tm_id AND t0.shop_id = 'ALL'
            AND t1.tm_id IS NULL
        LEFT JOIN shop_tm_minor m1 WITH(NOLOCK)
            ON  m1.h_id = t1.h_id AND m1.s_id = t1.s_id
            AND m1.shop_id = t1.shop_id AND m1.tmmr_id = t1.tmmr_id
        LEFT JOIN shop_tm_minor m0 WITH(NOLOCK)
            ON  m0.h_id = 'ALL' AND m0.s_id = 'ALL'
            AND m0.shop_id = 'ALL' AND m0.tmmr_id = t0.tmmr_id
            AND t1.tm_id IS NULL
        LEFT JOIN sys_holiday hol WITH(NOLOCK)
            ON  hol.holiday_date = a.bsn_dt
        WHERE {where_clause}
          AND hol.holiday_date IS NULL
        GROUP BY COALESCE(m1.tmmr_id, m0.tmmr_id),
                 COALESCE(m1.tmmr_nm, m0.tmmr_nm),
                 COALESCE(m1.sort_no, m0.sort_no)
        ORDER BY ISNULL(COALESCE(m1.sort_no, m0.sort_no), 9999)
    """

    # 파라미터 순서: FROM JOIN (b_id 등) → shop_tm t1 ON (h_id, s_id) → WHERE
    cur.execute(sql, from_params + [h_id, s_id] + where_params)
    return _rows_to_dicts(cur)


# ─────────────────────────────────────────────
# 3) 요일×시간대 히트맵 (7요일 + 공휴일 1행)
# ─────────────────────────────────────────────
def fetch_heatmap(conn: pyodbc.Connection, h_id: str, s_id: str,
                  b_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """
    요일(DATEPART(dw)) × 시간대(tm_id) 매출 히트맵
    - 공휴일은 요일 통계에서 제외 → dow=8 별도 행으로 분리
    - 결과: [{dow, tm_id, real_amt, is_holiday}, ...]
    - 최적화: UNION ALL 이중 스캔 → CASE 단일 스캔 (stt_bsn_tm 1회만 읽음)
    """
    cur = conn.cursor()
    from_clause, where_clause, from_params, where_params = _build_from_where(
        h_id, s_id, b_id, shop_id, fm_dt, to_dt, conn)

    sql = f"""
        SELECT
            CASE WHEN hol.holiday_date IS NOT NULL THEN 8
                 ELSE DATEPART(dw, a.bsn_dt) END AS dow,
            a.tm_id,
            ISNULL(SUM(a.sbt_real_amt), 0)
              - ISNULL(SUM(a.sbt_dst_amt), 0) AS real_amt,
            CAST(CASE WHEN hol.holiday_date IS NOT NULL THEN 1 ELSE 0 END AS INT) AS is_holiday
        FROM {from_clause}
        LEFT JOIN sys_holiday hol WITH(NOLOCK)
            ON hol.holiday_date = a.bsn_dt
        WHERE {where_clause}
        GROUP BY
            CASE WHEN hol.holiday_date IS NOT NULL THEN 8 ELSE DATEPART(dw, a.bsn_dt) END,
            a.tm_id,
            CASE WHEN hol.holiday_date IS NOT NULL THEN 1 ELSE 0 END
        ORDER BY dow, tm_id
    """

    cur.execute(sql, from_params + where_params)
    return _rows_to_dicts(cur)


# ─────────────────────────────────────────────
# 4) 데이파트 설정 조회 (shop_tm_minor)
# ─────────────────────────────────────────────
def fetch_daypart_config(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """
    현재 매장의 데이파트 구간 설정 조회 (shop_id='ALL' 기준)
    + shop_tm JOIN으로 TM_FM_TM/TM_TO_TM 시간범위 포함
    본사 설정이 없으면 마스터(ALL/ALL/ALL) 폴백
    """
    cur = conn.cursor()

    sql = """
        SELECT m.tmmr_id AS minor_id, m.tmmr_nm AS minor_nm, m.sort_no,
               SUBSTRING(MIN(t.tm_fm_tm),1,2)+N'시' AS fm_tm,
               SUBSTRING(MAX(t.tm_to_tm),1,2)+N'시' AS to_tm
        FROM shop_tm_minor m WITH(NOLOCK)
        LEFT JOIN shop_tm t WITH(NOLOCK)
            ON  t.h_id = m.h_id AND t.s_id = m.s_id
            AND t.shop_id = m.shop_id AND t.tmmr_id = m.tmmr_id
        WHERE m.h_id    = ?
          AND m.s_id    = ?
          AND m.shop_id = 'ALL'
        GROUP BY m.tmmr_id, m.tmmr_nm, m.sort_no
        ORDER BY m.sort_no
    """

    cur.execute(sql, (h_id, s_id))
    rows = _rows_to_dicts(cur)

    if not rows:
        cur.execute(sql, ('ALL', 'ALL'))
        rows = _rows_to_dicts(cur)

    return rows
