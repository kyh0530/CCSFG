"""
wthr_sales_db.py  -  날씨 x 매출 분석 DB 쿼리
- SQL Server 2008 호환
- 매장 테이블: SHOP
- 매출 테이블: STT_BSN_MST
- 매출(sal_amt) = SB_REAL_AMT - SB_DST_AMT (순매출, SB_REAL_AMT 에는 주문할인 미차감)
- 매출은 '일자 × 관측소' 단위로 묶어 그 관측소의 날씨와 붙인다.
  (예전: 일자별 전체 합계를 shop_stn 과 ON 1=1 로 붙여 매장 수만큼 합계가 부풀려졌음)
  매장이 모두 같은 관측소면 일자당 1행, 관측소가 여럿이면 일자 × 관측소 행이 된다.
"""

import pyodbc
from decimal import Decimal


def _to_json(val):
    if val is None:
        return None
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    return val


def _rows_to_list(cur):
    columns = [desc[0] for desc in cur.description]
    return [
        {col: _to_json(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


def _build_shop_filter(h_id, s_id, b_id, shop_id):
    """
    동적 WHERE 조건 + 파라미터 리스트 반환
    CASE ISNULL 패턴 대신 Python에서 조건 분기
    """
    where = ["s.H_ID = ?"]
    params = [h_id]

    if s_id:
        where.append("s.S_ID = ?")
        params.append(s_id)

    if b_id:
        where.append("s.B_ID = ?")
        params.append(b_id)

    if shop_id and shop_id != 'ALL':
        where.append("s.SHOP_ID = ?")
        params.append(shop_id)

    return " AND ".join(where), params


# ────────────────────────────────────────────────
# 0. 매장-관측소 매칭 목록
# ────────────────────────────────────────────────
def fetch_wthr_stations(conn, h_id, s_id, b_id, shop_id):
    """
    조회 대상 매장이 어느 기상관측소(stn_id/stn_nm)에 매칭되는지 반환.
    - SHOP.STN_ID NULL → 기본 '108' (서울)
    - stn_nm 은 SYS_WEATHER_STATION 에서 가져옴 (없으면 stn_id 그대로)
    """
    shop_where, shop_params = _build_shop_filter(h_id, s_id, b_id, shop_id)

    sql = """
    SELECT
        s.SHOP_ID                       AS shop_id,
        s.SHOP_NM                       AS shop_nm,
        ISNULL(s.STN_ID, '108')         AS stn_id,
        ISNULL(ws.STN_NM, ISNULL(s.STN_ID, '108')) AS stn_nm
    FROM SHOP s WITH(NOLOCK)
    LEFT JOIN SYS_WEATHER_STATION ws WITH(NOLOCK)
        ON ws.STN_ID = ISNULL(s.STN_ID, '108')
    WHERE {shop_where}
    ORDER BY s.SHOP_ID
    """.format(shop_where=shop_where)

    cur = conn.cursor()
    cur.execute(sql, shop_params)
    return _rows_to_list(cur)


# ────────────────────────────────────────────────
# 1. KPI 요약
# ────────────────────────────────────────────────
def fetch_wthr_summary(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt):
    shop_where, shop_params = _build_shop_filter(h_id, s_id, b_id, shop_id)

    sql = """
    WITH shop_stn AS (
        SELECT
            s.S_ID,
            s.SHOP_ID,
            ISNULL(s.STN_ID, '108') AS STN_ID
        FROM SHOP s WITH(NOLOCK)
        WHERE {shop_where}
    ),
    base AS (
        -- 일자 × 관측소 단위 (매장마다 관측소가 다를 수 있음)
        SELECT
            d.BSN_DT            AS sal_dt,
            ss.STN_ID           AS stn_id,
            SUM(d.SB_REAL_AMT - d.SB_DST_AMT) AS sal_amt,
            SUM(d.SB_ORD_CNT)   AS cus_cnt
        FROM STT_BSN_MST d WITH(NOLOCK)
        INNER JOIN shop_stn ss ON ss.S_ID = d.S_ID AND ss.SHOP_ID = d.SHOP_ID
        WHERE d.H_ID = ?
          AND d.BSN_DT BETWEEN ? AND ?
        GROUP BY d.BSN_DT, ss.STN_ID
    ),
    joined AS (
        SELECT
            b.sal_dt,
            b.sal_amt,
            b.cus_cnt,
            w.avg_ta,
            w.weather_cd
        FROM base b
        INNER JOIN SYS_WEATHER_DAILY w WITH(NOLOCK)
            ON w.obs_dt = b.sal_dt AND w.stn_id = b.stn_id
    )
    SELECT
        SUM(sal_amt)        AS total_sal_amt,
        COUNT(*)            AS total_days,
        AVG(CASE WHEN weather_cd IN ('SUNNY','CLOUDY') THEN CAST(sal_amt AS FLOAT) ELSE NULL END) AS sunny_avg,
        SUM(CASE WHEN weather_cd IN ('SUNNY','CLOUDY') THEN 1 ELSE 0 END) AS sunny_days,
        AVG(CASE WHEN weather_cd IN ('RAIN','SNOW')    THEN CAST(sal_amt AS FLOAT) ELSE NULL END) AS wet_avg,
        SUM(CASE WHEN weather_cd IN ('RAIN','SNOW')    THEN 1 ELSE 0 END) AS wet_days,
        CASE
            WHEN COUNT(*) < 2 THEN NULL
            ELSE (
                CAST(COUNT(*) AS FLOAT) * SUM(avg_ta * CAST(sal_amt AS FLOAT))
                - SUM(avg_ta) * SUM(CAST(sal_amt AS FLOAT))
            ) / NULLIF(
                SQRT(
                    ABS(
                        (CAST(COUNT(*) AS FLOAT) * SUM(avg_ta * avg_ta) - SUM(avg_ta) * SUM(avg_ta))
                        * (CAST(COUNT(*) AS FLOAT) * SUM(CAST(sal_amt AS FLOAT) * CAST(sal_amt AS FLOAT))
                           - SUM(CAST(sal_amt AS FLOAT)) * SUM(CAST(sal_amt AS FLOAT)))
                    )
                ), 0
            )
        END AS corr_ta_sal
    FROM joined
    """.format(shop_where=shop_where)

    params = shop_params + [h_id, fm_dt, to_dt]

    cur = conn.cursor()
    cur.execute(sql, params)
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return {}

    result = {col: _to_json(val) for col, val in zip(columns, row)}

    sunny = result.get('sunny_avg') or 0
    wet   = result.get('wet_avg')   or 0
    result['wet_diff_pct'] = round((wet - sunny) / sunny * 100, 1) if sunny else None

    return result


# ────────────────────────────────────────────────
# 2. 일별 추이
# ────────────────────────────────────────────────
def fetch_wthr_trend(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt):
    shop_where, shop_params = _build_shop_filter(h_id, s_id, b_id, shop_id)

    sql = """
    WITH shop_stn AS (
        SELECT
            s.S_ID,
            s.SHOP_ID,
            ISNULL(s.STN_ID, '108') AS STN_ID
        FROM SHOP s WITH(NOLOCK)
        WHERE {shop_where}
    ),
    daily AS (
        -- 일자 × 관측소 단위 (매장마다 관측소가 다를 수 있음)
        SELECT
            d.BSN_DT            AS sal_dt,
            ss.STN_ID           AS stn_id,
            SUM(d.SB_REAL_AMT - d.SB_DST_AMT) AS sal_amt,
            SUM(d.SB_ORD_CNT)   AS cus_cnt
        FROM STT_BSN_MST d WITH(NOLOCK)
        INNER JOIN shop_stn ss ON ss.S_ID = d.S_ID AND ss.SHOP_ID = d.SHOP_ID
        WHERE d.H_ID = ?
          AND d.BSN_DT BETWEEN ? AND ?
        GROUP BY d.BSN_DT, ss.STN_ID
    )
    SELECT
        d.sal_dt,
        d.stn_id,
        d.sal_amt,
        d.cus_cnt,
        CASE WHEN d.cus_cnt > 0 THEN CAST(d.sal_amt AS FLOAT) / d.cus_cnt ELSE NULL END AS unit_price,
        w.avg_ta,
        w.max_ta,
        w.min_ta,
        w.sum_rn,
        w.weather_cd,
        DATENAME(dw, CONVERT(DATE, d.sal_dt)) AS dow_nm,
        DATEPART(dw, CONVERT(DATE, d.sal_dt)) AS dow_num
    FROM daily d
    INNER JOIN SYS_WEATHER_DAILY w WITH(NOLOCK)
        ON w.obs_dt = d.sal_dt AND w.stn_id = d.stn_id
    ORDER BY d.sal_dt, d.stn_id
    """.format(shop_where=shop_where)

    params = shop_params + [h_id, fm_dt, to_dt]

    cur = conn.cursor()
    cur.execute(sql, params)
    rows = _rows_to_list(cur)

    # 전일비: 같은 관측소의 직전 행과 비교 (관측소가 하나면 바로 앞 행)
    last_amt = {}
    for row in rows:
        stn = row.get('stn_id')
        curr = row['sal_amt'] or 0
        if stn not in last_amt:
            row['prev_diff_pct'] = None
        else:
            prev = last_amt[stn]
            row['prev_diff_pct'] = round((curr - prev) / prev * 100, 1) if prev else None
        last_amt[stn] = curr

    return rows


# ────────────────────────────────────────────────
# 3. 날씨별 통계
# ────────────────────────────────────────────────
def fetch_wthr_stat(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt):
    shop_where, shop_params = _build_shop_filter(h_id, s_id, b_id, shop_id)

    sql = """
    WITH shop_stn AS (
        SELECT
            s.S_ID,
            s.SHOP_ID,
            ISNULL(s.STN_ID, '108') AS STN_ID
        FROM SHOP s WITH(NOLOCK)
        WHERE {shop_where}
    ),
    daily AS (
        -- 일자 × 관측소 단위 (매장마다 관측소가 다를 수 있음)
        SELECT
            d.BSN_DT            AS sal_dt,
            ss.STN_ID           AS stn_id,
            SUM(d.SB_REAL_AMT - d.SB_DST_AMT) AS sal_amt,
            SUM(d.SB_ORD_CNT)   AS cus_cnt
        FROM STT_BSN_MST d WITH(NOLOCK)
        INNER JOIN shop_stn ss ON ss.S_ID = d.S_ID AND ss.SHOP_ID = d.SHOP_ID
        WHERE d.H_ID = ?
          AND d.BSN_DT BETWEEN ? AND ?
        GROUP BY d.BSN_DT, ss.STN_ID
    )
    SELECT
        ISNULL(w.weather_cd, 'UNKNOWN') AS weather_cd,
        COUNT(*)                        AS day_cnt,
        AVG(CAST(d.sal_amt AS FLOAT))   AS avg_sal_amt,
        SUM(d.sal_amt)                  AS total_sal_amt,
        AVG(CAST(d.cus_cnt AS FLOAT))   AS avg_cus_cnt,
        CASE WHEN SUM(d.cus_cnt) > 0
             THEN CAST(SUM(d.sal_amt) AS FLOAT) / SUM(d.cus_cnt)
             ELSE NULL END              AS unit_price
    FROM daily d
    INNER JOIN SYS_WEATHER_DAILY w WITH(NOLOCK)
        ON w.obs_dt = d.sal_dt AND w.stn_id = d.stn_id
    GROUP BY w.weather_cd
    ORDER BY
        CASE w.weather_cd
            WHEN 'SUNNY'  THEN 1
            WHEN 'CLOUDY' THEN 2
            WHEN 'RAIN'   THEN 3
            WHEN 'SNOW'   THEN 4
            ELSE 5
        END
    """.format(shop_where=shop_where)

    params = shop_params + [h_id, fm_dt, to_dt]

    cur = conn.cursor()
    cur.execute(sql, params)
    return _rows_to_list(cur)


# ────────────────────────────────────────────────
# 4. 기온 구간별 통계
# ────────────────────────────────────────────────
def fetch_wthr_temp_band(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt):
    shop_where, shop_params = _build_shop_filter(h_id, s_id, b_id, shop_id)

    sql = """
    WITH shop_stn AS (
        SELECT
            s.S_ID,
            s.SHOP_ID,
            ISNULL(s.STN_ID, '108') AS STN_ID
        FROM SHOP s WITH(NOLOCK)
        WHERE {shop_where}
    ),
    daily AS (
        -- 일자 × 관측소 단위 (매장마다 관측소가 다를 수 있음)
        SELECT
            d.BSN_DT            AS sal_dt,
            ss.STN_ID           AS stn_id,
            SUM(d.SB_REAL_AMT - d.SB_DST_AMT) AS sal_amt,
            SUM(d.SB_ORD_CNT)   AS cus_cnt
        FROM STT_BSN_MST d WITH(NOLOCK)
        INNER JOIN shop_stn ss ON ss.S_ID = d.S_ID AND ss.SHOP_ID = d.SHOP_ID
        WHERE d.H_ID = ?
          AND d.BSN_DT BETWEEN ? AND ?
        GROUP BY d.BSN_DT, ss.STN_ID
    ),
    banded AS (
        SELECT
            d.sal_amt,
            d.cus_cnt,
            CASE
                WHEN w.avg_ta <  5  THEN 1
                WHEN w.avg_ta < 15  THEN 2
                WHEN w.avg_ta < 25  THEN 3
                ELSE 4
            END AS band_no,
            CASE
                WHEN w.avg_ta <  5  THEN '5도미만'
                WHEN w.avg_ta < 15  THEN '5-15도'
                WHEN w.avg_ta < 25  THEN '15-25도'
                ELSE '25도이상'
            END AS band_nm
        FROM daily d
        INNER JOIN SYS_WEATHER_DAILY w WITH(NOLOCK)
            ON w.obs_dt = d.sal_dt AND w.stn_id = d.stn_id
        WHERE w.avg_ta IS NOT NULL
    )
    SELECT
        band_no,
        band_nm,
        COUNT(*)                        AS day_cnt,
        AVG(CAST(sal_amt AS FLOAT))     AS avg_sal_amt,
        SUM(sal_amt)                    AS total_sal_amt,
        AVG(CAST(cus_cnt AS FLOAT))     AS avg_cus_cnt
    FROM banded
    GROUP BY band_no, band_nm
    ORDER BY band_no
    """.format(shop_where=shop_where)

    params = shop_params + [h_id, fm_dt, to_dt]

    cur = conn.cursor()
    cur.execute(sql, params)
    return _rows_to_list(cur)
