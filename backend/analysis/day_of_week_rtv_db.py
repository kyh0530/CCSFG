"""
day_of_week_rtv_db.py  –  요일/공휴일 매출 분석 DB 함수
- 조회 전용 (SELECT WITH(NOLOCK))
- conn은 pyodbc.Connection 객체 (get_db()가 넘김)
- shop_id 'ALL' 처리: CASE WHEN 패턴 (2번 바인딩)
- 매출 테이블: stt_bsn_mst (일별 영업 집계)
- 공휴일 테이블: sys_holiday (holiday_date, holiday_nm, is_weekend, holiday_type)
"""

import pyodbc
from decimal import Decimal
from common_db import build_bid_filter, apply_shop_seek_sql


def _safe_val(val):
    """datetime → isoformat, Decimal → int/float 변환 (JSON 직렬화 안전)"""
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _to_dicts(cur):
    """커서 결과 → dict 리스트 변환 (직렬화 안전)"""
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    result = []
    for row in rows:
        result.append({col: _safe_val(val) for col, val in zip(columns, row)})
    return result


# ──────────────────────────────────────────────
# 1) 요일별 요약 (월~일 7행 + 공휴일 1행)
#    - 공휴일은 요일 통계에서 제외, 별도 행으로 반환
#    - KPI 집계도 함께 반환
# ──────────────────────────────────────────────
def fetch_dow_summary(conn: pyodbc.Connection,
                      h_id: str, s_id: str, b_id: str,
                      shop_id: str, fm_dt: str, to_dt: str) -> dict:
    """
    반환 형태:
    {
      "kpi": { total_amt, avg_daily_amt, best_dow, holiday_amt, ... },
      "dow": [ {dow, dow_nm, day_cnt, sum_amt, avg_amt, avg_diff_pct, sum_cnt, avg_cnt, avg_price, ratio}, ... ],
      "holiday_row": { day_cnt, sum_amt, avg_amt, avg_diff_pct, sum_cnt, avg_cnt, avg_price }
    }
    """
    bid_sql, bid_params = build_bid_filter(b_id, via_shop_of="m")
    # [2026-11-16 통합 점검] PB 식 브랜드 CASE 는 값 바인딩 때 본사 키로만 찾아 원장 전체를 훑음 → 브랜드 있으면 같음 조건(결과 같음)
    sid_sql, sid_params = ("AND m.s_id = ?", [s_id]) if (s_id or "").strip() else ("", [])
    sql = f"""
        ;WITH base AS (
            SELECT
                m.bsn_dt,
                DATEPART(dw, m.bsn_dt)           AS dow,       -- 1=일,2=월,...,7=토
                SUM(m.sb_real_amt - m.sb_dst_amt) AS day_amt,
                SUM(m.sb_ord_cnt)                 AS day_cnt,
                CASE WHEN h.holiday_date IS NOT NULL
                          AND ISNULL(h.is_weekend, 'N') = 'N'
                     THEN 1 ELSE 0 END            AS is_holiday
            FROM stt_bsn_mst m WITH(NOLOCK)
            LEFT JOIN sys_holiday h WITH(NOLOCK)
                ON h.holiday_date = m.bsn_dt
            WHERE m.h_id    = ?
              {sid_sql}
              {bid_sql}
              AND m.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN m.shop_id ELSE ? END
              AND m.bsn_dt BETWEEN ? AND ?
              AND m.live_yn = 'Y'
            GROUP BY m.bsn_dt,
                     DATEPART(dw, m.bsn_dt),
                     CASE WHEN h.holiday_date IS NOT NULL
                               AND ISNULL(h.is_weekend, 'N') = 'N'
                          THEN 1 ELSE 0 END
        ),
        -- 전체 평일(공휴일 제외) 일평균
        overall AS (
            SELECT AVG(CAST(day_amt AS FLOAT)) AS overall_avg
            FROM base
            WHERE is_holiday = 0
        )
        -- 요일별 집계 (공휴일 제외)
        SELECT
            b.dow,
            CASE b.dow
                WHEN 2 THEN N'월' WHEN 3 THEN N'화' WHEN 4 THEN N'수'
                WHEN 5 THEN N'목' WHEN 6 THEN N'금' WHEN 7 THEN N'토'
                WHEN 1 THEN N'일'
            END AS dow_nm,
            COUNT(*)                            AS day_cnt,
            SUM(b.day_amt)                      AS sum_amt,
            AVG(CAST(b.day_amt AS FLOAT))       AS avg_amt,
            CASE WHEN o.overall_avg > 0
                 THEN (AVG(CAST(b.day_amt AS FLOAT)) - o.overall_avg)
                      / o.overall_avg * 100
                 ELSE 0 END                     AS avg_diff_pct,
            SUM(b.day_cnt)                      AS sum_cnt,
            AVG(CAST(b.day_cnt AS FLOAT))       AS avg_cnt,
            CASE WHEN SUM(b.day_cnt) > 0
                 THEN SUM(b.day_amt) * 1.0 / SUM(b.day_cnt)
                 ELSE 0 END                     AS avg_price,
            0 AS is_holiday
        FROM base b, overall o
        WHERE b.is_holiday = 0
        GROUP BY b.dow, o.overall_avg

        UNION ALL

        -- 공휴일 집계 (별도 행)
        SELECT
            99 AS dow,
            N'공휴일' AS dow_nm,
            COUNT(*)                            AS day_cnt,
            SUM(b.day_amt)                      AS sum_amt,
            AVG(CAST(b.day_amt AS FLOAT))       AS avg_amt,
            CASE WHEN o.overall_avg > 0
                 THEN (AVG(CAST(b.day_amt AS FLOAT)) - o.overall_avg)
                      / o.overall_avg * 100
                 ELSE 0 END                     AS avg_diff_pct,
            SUM(b.day_cnt)                      AS sum_cnt,
            AVG(CAST(b.day_cnt AS FLOAT))       AS avg_cnt,
            CASE WHEN SUM(b.day_cnt) > 0
                 THEN SUM(b.day_amt) * 1.0 / SUM(b.day_cnt)
                 ELSE 0 END                     AS avg_price,
            1 AS is_holiday
        FROM base b, overall o
        WHERE b.is_holiday = 1
        GROUP BY o.overall_avg
        HAVING COUNT(*) > 0
    """
    params = [
        h_id,
        *sid_params,
        *bid_params,
        shop_id, shop_id,
        fm_dt, to_dt,
    ]
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, params))   # [2026-11-16 통합 점검] *params 는 인자 개수 오류(500)였음
    rows = _to_dicts(cur)

    # 요일별 / 공휴일 분리
    dow_rows = [r for r in rows if r['is_holiday'] == 0]
    holiday_rows = [r for r in rows if r['is_holiday'] == 1]

    # 합계 및 비중 계산
    total_amt = sum(r['sum_amt'] or 0 for r in dow_rows)
    total_cnt = sum(r['sum_cnt'] or 0 for r in dow_rows)
    total_days = sum(r['day_cnt'] or 0 for r in dow_rows)

    # 요일 정렬 (월=2 → 일=1) 에 맞게 정렬키 부여 + 비중 추가
    dow_order = {2: 0, 3: 1, 4: 2, 5: 3, 6: 4, 7: 5, 1: 6}
    for r in dow_rows:
        r['sort_key'] = dow_order.get(r['dow'], 9)
        r['ratio'] = round((r['sum_amt'] or 0) / total_amt * 100, 1) if total_amt else 0
    dow_rows.sort(key=lambda x: x['sort_key'])

    # KPI
    holiday_row = holiday_rows[0] if holiday_rows else None
    holiday_amt = holiday_row['sum_amt'] if holiday_row else 0
    holiday_days = holiday_row['day_cnt'] if holiday_row else 0

    # 주말 비중 (토+일)
    weekend_amt = sum(r['sum_amt'] or 0 for r in dow_rows if r['dow'] in (1, 7))
    grand_total = total_amt + (holiday_amt or 0)
    weekend_ratio = round(weekend_amt / grand_total * 100, 1) if grand_total else 0

    # 최고 요일
    best = max(dow_rows, key=lambda x: x.get('avg_amt') or 0) if dow_rows else None

    avg_daily = round(total_amt / total_days, 0) if total_days else 0

    kpi = {
        'total_amt': grand_total,
        'avg_daily_amt': avg_daily,
        'total_days': total_days + (holiday_days or 0),
        'best_dow': best['dow_nm'] if best else '',
        'best_dow_avg': round(best['avg_amt'], 0) if best else 0,
        'holiday_amt': holiday_amt or 0,
        'holiday_days': holiday_days or 0,
        'holiday_avg': round(holiday_amt / holiday_days, 0) if holiday_days else 0,
        'weekend_ratio': weekend_ratio,
    }

    return {
        'kpi': kpi,
        'dow': dow_rows,
        'holiday_row': holiday_row,
    }


# ──────────────────────────────────────────────
# 2) 주차별 × 요일 히트맵 데이터
#    - 주차(1~6) × 요일(월~일) 매트릭스
# ──────────────────────────────────────────────
def fetch_dow_heatmap(conn: pyodbc.Connection,
                      h_id: str, s_id: str, b_id: str,
                      shop_id: str, fm_dt: str, to_dt: str) -> list:
    """
    반환: [ { week_no, dow, dow_nm, day_amt, is_holiday, holiday_nm }, ... ]
    """
    bid_sql, bid_params = build_bid_filter(b_id, via_shop_of="m")
    # [2026-11-16 통합 점검] PB 식 브랜드 CASE 는 값 바인딩 때 본사 키로만 찾아 원장 전체를 훑음 → 브랜드 있으면 같음 조건(결과 같음)
    sid_sql, sid_params = ("AND m.s_id = ?", [s_id]) if (s_id or "").strip() else ("", [])
    sql = f"""
        SELECT
            DATEPART(week, m.bsn_dt) - DATEPART(week, ?) + 1  AS week_no,
            DATEPART(dw, m.bsn_dt)                             AS dow,
            CASE DATEPART(dw, m.bsn_dt)
                WHEN 2 THEN N'월' WHEN 3 THEN N'화' WHEN 4 THEN N'수'
                WHEN 5 THEN N'목' WHEN 6 THEN N'금' WHEN 7 THEN N'토'
                WHEN 1 THEN N'일'
            END AS dow_nm,
            SUM(m.sb_real_amt - m.sb_dst_amt)                  AS day_amt,
            CASE WHEN h.holiday_date IS NOT NULL
                      AND ISNULL(h.is_weekend, 'N') = 'N'
                 THEN 1 ELSE 0 END                             AS is_holiday,
            MAX(h.holiday_nm)                                  AS holiday_nm
        FROM stt_bsn_mst m WITH(NOLOCK)
        LEFT JOIN sys_holiday h WITH(NOLOCK)
            ON h.holiday_date = m.bsn_dt
        WHERE m.h_id    = ?
          {sid_sql}
          {bid_sql}
          AND m.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN m.shop_id ELSE ? END
          AND m.bsn_dt BETWEEN ? AND ?
          AND m.live_yn = 'Y'
        GROUP BY
            DATEPART(week, m.bsn_dt) - DATEPART(week, ?) + 1,
            DATEPART(dw, m.bsn_dt),
            m.bsn_dt,
            CASE WHEN h.holiday_date IS NOT NULL
                      AND ISNULL(h.is_weekend, 'N') = 'N'
                 THEN 1 ELSE 0 END
        ORDER BY week_no, dow
    """
    params = [
        fm_dt,                    # DATEPART(week, ?) 기준
        h_id,
        *sid_params,
        *bid_params,
        shop_id, shop_id,
        fm_dt, to_dt,
        fm_dt,                    # GROUP BY의 DATEPART(week, ?)
    ]
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, params))   # [2026-11-16 통합 점검] *params 는 인자 개수 오류(500)였음
    return _to_dicts(cur)


# ──────────────────────────────────────────────
# 3) 요일별 객수·객단가 (콤보 차트용)
#    - fetch_dow_summary에서 이미 포함되지만
#      공휴일 포함 8항목 배열로 깔끔하게 반환
# ──────────────────────────────────────────────
def fetch_dow_customer(conn: pyodbc.Connection,
                       h_id: str, s_id: str, b_id: str,
                       shop_id: str, fm_dt: str, to_dt: str) -> list:
    """
    반환: [ { dow_nm, avg_cnt, avg_price, is_holiday }, ... ]
    월~일 + 공휴일 순서
    """
    bid_sql, bid_params = build_bid_filter(b_id, via_shop_of="m")
    # [2026-11-16 통합 점검] PB 식 브랜드 CASE 는 값 바인딩 때 본사 키로만 찾아 원장 전체를 훑음 → 브랜드 있으면 같음 조건(결과 같음)
    sid_sql, sid_params = ("AND m.s_id = ?", [s_id]) if (s_id or "").strip() else ("", [])
    sql = f"""
        ;WITH base AS (
            SELECT
                m.bsn_dt,
                DATEPART(dw, m.bsn_dt)           AS dow,
                SUM(m.sb_real_amt - m.sb_dst_amt) AS day_amt,
                SUM(m.sb_ord_cnt)                 AS day_cnt,
                CASE WHEN h.holiday_date IS NOT NULL
                          AND ISNULL(h.is_weekend, 'N') = 'N'
                     THEN 1 ELSE 0 END            AS is_holiday
            FROM stt_bsn_mst m WITH(NOLOCK)
            LEFT JOIN sys_holiday h WITH(NOLOCK)
                ON h.holiday_date = m.bsn_dt
            WHERE m.h_id    = ?
              {sid_sql}
              {bid_sql}
              AND m.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN m.shop_id ELSE ? END
              AND m.bsn_dt BETWEEN ? AND ?
              AND m.live_yn = 'Y'
            GROUP BY m.bsn_dt,
                     DATEPART(dw, m.bsn_dt),
                     CASE WHEN h.holiday_date IS NOT NULL
                               AND ISNULL(h.is_weekend, 'N') = 'N'
                          THEN 1 ELSE 0 END
        )
        -- 요일별 (공휴일 제외)
        SELECT
            dow,
            CASE dow
                WHEN 2 THEN N'월' WHEN 3 THEN N'화' WHEN 4 THEN N'수'
                WHEN 5 THEN N'목' WHEN 6 THEN N'금' WHEN 7 THEN N'토'
                WHEN 1 THEN N'일'
            END AS dow_nm,
            AVG(CAST(day_cnt AS FLOAT)) AS avg_cnt,
            CASE WHEN SUM(day_cnt) > 0
                 THEN SUM(day_amt) * 1.0 / SUM(day_cnt)
                 ELSE 0 END            AS avg_price,
            0 AS is_holiday
        FROM base
        WHERE is_holiday = 0
        GROUP BY dow

        UNION ALL

        -- 공휴일
        SELECT
            99 AS dow,
            N'공휴일' AS dow_nm,
            AVG(CAST(day_cnt AS FLOAT)) AS avg_cnt,
            CASE WHEN SUM(day_cnt) > 0
                 THEN SUM(day_amt) * 1.0 / SUM(day_cnt)
                 ELSE 0 END            AS avg_price,
            1 AS is_holiday
        FROM base
        WHERE is_holiday = 1
        HAVING COUNT(*) > 0

    """
    params = [
        h_id,
        *sid_params,
        *bid_params,
        shop_id, shop_id,
        fm_dt, to_dt,
    ]
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, params))   # [2026-11-16 통합 점검] *params 는 인자 개수 오류(500)였음
    rows = _to_dicts(cur)

    # 파이썬에서 정렬 (월=2→0, 화=3→1, ... 일=1→6, 공휴일=99→9)
    dow_order = {2: 0, 3: 1, 4: 2, 5: 3, 6: 4, 7: 5, 1: 6, 99: 9}
    rows.sort(key=lambda r: (r.get('is_holiday', 0), dow_order.get(r.get('dow', 99), 9)))
    return rows
