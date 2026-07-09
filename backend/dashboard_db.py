"""
dashboard_db.py  –  대시보드 DB 접근 계층
- [최적화] fetch_dash_hq_summary: 2회 쿼리 → 1회 UNION ALL CTE로 병합
- [최적화] Decimal/datetime 직렬화 유틸 추가
- 매장 대시보드: 오늘 매출 요약, 시간대별, 7일 추이, 상품 TOP, 결제수단 비중
- conn_str 대신 pyodbc.Connection 객체를 직접 받음
"""

import pyodbc
from decimal import Decimal


# ──────────────────────────────────────────────
# 공통 유틸
# ──────────────────────────────────────────────

def _serialize_row(d: dict) -> dict:
    """datetime, Decimal 등을 JSON 직렬화 가능한 형태로 변환"""
    for k, v in d.items():
        if hasattr(v, 'isoformat'):
            d[k] = v.isoformat()
        elif isinstance(v, Decimal):
            d[k] = int(v) if v == int(v) else float(v)
    return d


def _fetch_dict(cur) -> dict:
    """커서에서 1행을 dict로 반환 (없으면 빈 dict)"""
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return {}
    return _serialize_row(dict(zip(columns, row)))


def _fetch_list(cur) -> list:
    """커서에서 전체 행을 dict 리스트로 반환"""
    columns = [desc[0] for desc in cur.description]
    return [_serialize_row(dict(zip(columns, row))) for row in cur.fetchall()]


# ──────────────────────────────────────────────
# 매장 대시보드 (기존 유지)
# ──────────────────────────────────────────────

def fetch_dash_today_summary(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, bsn_dt: str) -> dict:
    """오늘 매출 요약 + 전일 매출 (전일대비 계산용)
    [성능] bsn_dt = ? 단일값 조건으로 분리 → (h_id, s_id, shop_id, bsn_dt) 인덱스 Seek 보장
           CASE WHEN + IN(?,?) 방식 대신 UNION ALL CTE로 날짜별 집계 후 PIVOT
    [추가] today_qty: stt_bsn_gd 전수 집계 (bsn_dt=? 단일 Seek)
    """
    sql = """
        WITH mst AS (
            -- 오늘 집계 (인덱스 Seek: h_id+s_id+shop_id+bsn_dt)
            SELECT 'T' AS tp,
                   SUM(sb_real_amt - sb_dst_amt) AS sal_amt,
                   SUM(sb_ord_cnt)  AS ord_cnt,
                   SUM(sb_cash_amt) AS cash_amt,
                   SUM(sb_crt_amt)  AS crt_amt,
                   SUM(sb_vcr_amt)  AS vcr_amt,
                   SUM(sb_pnt_amt)  AS pnt_amt,
                   SUM(sb_oln_amt)  AS oln_amt,
                   SUM(sb_vst_cnt)  AS vst_cnt
              FROM stt_bsn_mst WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ?
               AND bsn_dt = ?
               AND live_yn = 'Y'
            UNION ALL
            -- 전일 집계 (인덱스 Seek: h_id+s_id+shop_id+bsn_dt)
            SELECT 'Y' AS tp,
                   SUM(sb_real_amt - sb_dst_amt),
                   SUM(sb_ord_cnt),
                   0, 0, 0, 0, 0, 0
              FROM stt_bsn_mst WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ?
               AND bsn_dt = ?
               AND live_yn = 'Y'
        ),
        gd AS (
            -- 오늘 전체 판매수량 (인덱스 Seek: h_id+s_id+shop_id+bsn_dt)
            SELECT SUM(SBG_REAL_QTY) AS qty
              FROM stt_bsn_gd WITH(NOLOCK)
             WHERE h_id = ? AND s_id = ? AND shop_id = ?
               AND bsn_dt = ?
        )
        SELECT
            ISNULL(SUM(CASE WHEN tp='T' THEN sal_amt  END), 0) AS today_amt,
            ISNULL(SUM(CASE WHEN tp='Y' THEN sal_amt  END), 0) AS yest_amt,
            ISNULL(SUM(CASE WHEN tp='T' THEN ord_cnt  END), 0) AS today_cnt,
            ISNULL(SUM(CASE WHEN tp='Y' THEN ord_cnt  END), 0) AS yest_cnt,
            ISNULL(SUM(CASE WHEN tp='T' THEN cash_amt END), 0) AS today_cash,
            ISNULL(SUM(CASE WHEN tp='T' THEN crt_amt  END), 0) AS today_card,
            ISNULL(SUM(CASE WHEN tp='T' THEN vcr_amt  END), 0) AS today_vcr,
            ISNULL(SUM(CASE WHEN tp='T' THEN pnt_amt  END), 0) AS today_pnt,
            ISNULL(SUM(CASE WHEN tp='T' THEN oln_amt  END), 0) AS today_oln,
            ISNULL(SUM(CASE WHEN tp='T' THEN vst_cnt  END), 0) AS today_vst,
            ISNULL((SELECT qty FROM gd), 0)                    AS today_qty
        FROM mst
    """
    from datetime import datetime, timedelta
    dt = datetime.strptime(bsn_dt, '%Y-%m-%d')
    yest_dt = (dt - timedelta(days=1)).strftime('%Y-%m-%d')

    cur = conn.cursor()
    cur.execute(sql,
                h_id, s_id, shop_id, bsn_dt,    # mst 오늘 Seek
                h_id, s_id, shop_id, yest_dt,    # mst 전일 Seek
                h_id, s_id, shop_id, bsn_dt)     # gd  오늘 Seek
    return _fetch_dict(cur)


def fetch_dash_hourly(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, bsn_dt: str) -> list:
    """오늘 시간대별 매출"""
    sql = """
        SELECT TM_ID                            AS tm_id,
               SUM(SBT_REAL_AMT)                AS sbt_real_amt,
               SUM(SBT_ORD_CNT) - SUM(SBT_CCL_CNT) AS real_cnt
          FROM stt_bsn_tm WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND bsn_dt = ? AND sbt_st = 'STS'
         GROUP BY TM_ID
         ORDER BY TM_ID
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, bsn_dt)
    return _fetch_list(cur)


def fetch_dash_weekly(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, bsn_dt: str) -> list:
    """최근 7일 매출 추이
    [성능] DATEADD(day,-6,?) 함수 연산 제거 → Python에서 날짜 계산 후 리터럴 바인딩
           → (h_id, s_id, shop_id, bsn_dt) 인덱스 Range Seek 보장
    """
    from datetime import datetime, timedelta
    dt = datetime.strptime(bsn_dt, '%Y-%m-%d')
    fm_dt = (dt - timedelta(days=6)).strftime('%Y-%m-%d')

    sql = """
        SELECT bsn_dt,
               SUM(sb_real_amt - sb_dst_amt) AS amt,
               SUM(sb_ord_cnt)               AS cnt
          FROM stt_bsn_mst WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND bsn_dt >= ? AND bsn_dt <= ?
           AND live_yn = 'Y'
         GROUP BY bsn_dt
         ORDER BY bsn_dt
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, fm_dt, bsn_dt)
    return _fetch_list(cur)


def fetch_dash_top_products(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                             bsn_dt: str, top_n: int = 10) -> list:
    """오늘 상품 판매 TOP N"""
    sql = f"""
        SELECT TOP {top_n}
               ISNULL(goods.gd_nm, '미등록') AS gd_nm,
               SUM(stt_bsn_gd.SBG_REAL_QTY) AS qty,
               SUM(stt_bsn_gd.SBG_REAL_AMT) AS amt
          FROM stt_bsn_gd WITH(NOLOCK)
     LEFT JOIN goods WITH(NOLOCK)
            ON goods.h_id = stt_bsn_gd.h_id
           AND goods.s_id = stt_bsn_gd.s_id
           AND goods.shop_id = stt_bsn_gd.shop_id
           AND goods.gd_id = stt_bsn_gd.gd_id
         WHERE stt_bsn_gd.h_id = ?
           AND stt_bsn_gd.s_id = ?
           AND stt_bsn_gd.shop_id = ?
           AND stt_bsn_gd.bsn_dt = ?
         GROUP BY ISNULL(goods.gd_nm, '미등록')
         ORDER BY SUM(stt_bsn_gd.SBG_REAL_AMT) DESC
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, bsn_dt)
    return _fetch_list(cur)


# ──────────────────────────────────────────────
# 본사/브랜드/지사 대시보드
# ──────────────────────────────────────────────

def _sid_condition(alias: str, s_id: str):
    """s_id 유무에 따라 WHERE 조건과 파라미터 반환"""
    if s_id:
        return f"AND {alias}s_id = ?", [s_id]
    return "", []


def fetch_dash_hq_summary(conn: pyodbc.Connection, h_id: str, s_id: str, bsn_dt: str) -> dict:
    """
    본사 - 금일/전일/금월/전년동월 매출 요약
    [최적화] 기존 2회 쿼리 → UNION ALL CTE로 1회 왕복으로 병합
    - 범위1: 전월 1일 ~ 기준일 (금일, 전일, 금월, 전월, 운영매장 커버)
    - 범위2: 전년 동월 1일 ~ 전년 동일 (전년 동월 커버)
    """
    from datetime import datetime, timedelta
    import calendar

    dt = datetime.strptime(bsn_dt, '%Y-%m-%d')
    yest_dt = (dt - timedelta(days=1)).strftime('%Y-%m-%d')
    mon_fm = dt.strftime('%Y-%m-01')

    # 전월 범위
    last_day_of_prev = dt.replace(day=1) - timedelta(days=1)
    prev_mon_fm = last_day_of_prev.strftime('%Y-%m-01')
    try:
        prev_mon_to = dt.replace(year=last_day_of_prev.year, month=last_day_of_prev.month).strftime('%Y-%m-%d')
    except ValueError:
        prev_mon_to = last_day_of_prev.strftime('%Y-%m-%d')

    # 전년 동월 범위
    prev_yr_fm = dt.replace(year=dt.year - 1, day=1).strftime('%Y-%m-%d')
    try:
        prev_yr_to = dt.replace(year=dt.year - 1).strftime('%Y-%m-%d')
    except ValueError:
        prev_yr_to = dt.replace(year=dt.year - 1, day=28).strftime('%Y-%m-%d')

    sid_cond, sid_params = _sid_condition('', s_id)

    # ★ UNION ALL CTE로 2개 범위를 1번에 스캔
    sql = f"""
        ;WITH base AS (
            SELECT bsn_dt, sb_real_amt - sb_dst_amt AS net_amt, shop_id
              FROM stt_bsn_mst WITH(NOLOCK)
             WHERE h_id = ? {sid_cond}
               AND bsn_dt BETWEEN ? AND ?
               AND live_yn = 'Y'
            UNION ALL
            SELECT bsn_dt, sb_real_amt - sb_dst_amt, shop_id
              FROM stt_bsn_mst WITH(NOLOCK)
             WHERE h_id = ? {sid_cond}
               AND bsn_dt BETWEEN ? AND ?
               AND live_yn = 'Y'
        )
        SELECT
            ISNULL(SUM(CASE WHEN bsn_dt = ? THEN net_amt END), 0)                      AS today_amt,
            ISNULL(SUM(CASE WHEN bsn_dt = ? THEN net_amt END), 0)                      AS yest_amt,
            ISNULL(SUM(CASE WHEN bsn_dt BETWEEN ? AND ? THEN net_amt END), 0)          AS month_amt,
            COUNT(DISTINCT CASE WHEN bsn_dt BETWEEN ? AND ? THEN shop_id END)          AS active_shops,
            ISNULL(SUM(CASE WHEN bsn_dt BETWEEN ? AND ? THEN net_amt END), 0)          AS prev_mon_amt,
            ISNULL(SUM(CASE WHEN bsn_dt BETWEEN ? AND ? THEN net_amt END), 0)          AS prev_yr_amt
        FROM base
    """

    params = (
        # --- CTE 범위1: 전월 1일 ~ 기준일 ---
        [h_id] + sid_params + [prev_mon_fm, bsn_dt] +
        # --- CTE 범위2: 전년 동월 ---
        [h_id] + sid_params + [prev_yr_fm, prev_yr_to] +
        # --- SELECT CASE WHEN ---
        [bsn_dt,                    # today_amt
         yest_dt,                   # yest_amt
         mon_fm, bsn_dt,           # month_amt
         mon_fm, bsn_dt,           # active_shops (금월 매출 발생 기준)
         prev_mon_fm, prev_mon_to, # prev_mon_amt
         prev_yr_fm, prev_yr_to]   # prev_yr_amt
    )
    # flatten
    flat_params = []
    for p in params:
        if isinstance(p, list):
            flat_params.extend(p)
        else:
            flat_params.append(p)

    cur = conn.cursor()
    cur.execute(sql, *flat_params)
    return _fetch_dict(cur)


def fetch_dash_hq_shop_rank(conn: pyodbc.Connection, h_id: str, s_id: str,
                             bsn_dt: str, top_n: int = 10) -> list:
    """본사 - 매장별 매출 순위 TOP N"""
    sid_cond, sid_params = _sid_condition('stt_bsn_mst.', s_id)

    sql = f"""
        SELECT TOP {top_n}
               stt_bsn_mst.shop_id,
               ISNULL(shop.shop_nm, stt_bsn_mst.shop_id) AS shop_nm,
               SUM(sb_real_amt - sb_dst_amt) AS amt,
               COUNT(*)         AS cnt
          FROM stt_bsn_mst WITH(NOLOCK)
     LEFT JOIN shop WITH(NOLOCK)
            ON shop.h_id = stt_bsn_mst.h_id
           AND shop.s_id = stt_bsn_mst.s_id
           AND shop.shop_id = stt_bsn_mst.shop_id
         WHERE stt_bsn_mst.h_id = ? {sid_cond}
           AND stt_bsn_mst.bsn_dt = ?
           AND stt_bsn_mst.live_yn = 'Y'
         GROUP BY stt_bsn_mst.shop_id, ISNULL(shop.shop_nm, stt_bsn_mst.shop_id)
         ORDER BY SUM(sb_real_amt - sb_dst_amt) DESC
    """
    cur = conn.cursor()
    cur.execute(sql, *([h_id] + sid_params + [bsn_dt]))
    return _fetch_list(cur)


def fetch_dash_hq_monthly(conn: pyodbc.Connection, h_id: str, s_id: str, bsn_dt: str) -> list:
    """본사 - 최근 6개월 매출 추이
    [성능] DATEADD(month,-5,?) 함수 제거 → Python에서 날짜 계산 후 리터럴 바인딩
           → (h_id, s_id, bsn_dt) 인덱스 Range Seek 보장
    """
    from datetime import datetime
    dt = datetime.strptime(bsn_dt, '%Y-%m-%d')
    # 5개월 전 1일 계산 (월 빼기)
    y, m = dt.year, dt.month
    m -= 5
    if m <= 0:
        m += 12
        y -= 1
    fm_dt = f'{y:04d}-{m:02d}-01'

    sid_cond, sid_params = _sid_condition('', s_id)

    sql = f"""
        SELECT CONVERT(char(7), bsn_dt, 120) AS ym,
               SUM(sb_real_amt - sb_dst_amt)  AS amt,
               SUM(sb_ord_cnt)                AS cnt
          FROM stt_bsn_mst WITH(NOLOCK)
         WHERE h_id = ? {sid_cond}
           AND bsn_dt >= ? AND bsn_dt <= ?
           AND live_yn = 'Y'
         GROUP BY CONVERT(char(7), bsn_dt, 120)
         ORDER BY CONVERT(char(7), bsn_dt, 120)
    """
    cur = conn.cursor()
    cur.execute(sql, *([h_id] + sid_params + [fm_dt, bsn_dt]))
    return _fetch_list(cur)


def fetch_dash_hq_branch_compare(conn: pyodbc.Connection, h_id: str, s_id: str, bsn_dt: str) -> list:
    """본사 - s_id 있으면 지사별 비교, 없으면 브랜드별 비교"""
    if s_id:
        sql = """
            SELECT ISNULL(shop.b_id, 'N/A')       AS b_id,
                   ISNULL(branch.b_nm, shop.b_id)  AS b_nm,
                   SUM(stt_bsn_mst.sb_real_amt - sb_dst_amt)    AS amt,
                   COUNT(DISTINCT stt_bsn_mst.shop_id) AS shop_cnt,
                   COUNT(*)                         AS cnt
              FROM stt_bsn_mst WITH(NOLOCK)
         LEFT JOIN shop WITH(NOLOCK)
                ON shop.h_id = stt_bsn_mst.h_id
               AND shop.s_id = stt_bsn_mst.s_id
               AND shop.shop_id = stt_bsn_mst.shop_id
         LEFT JOIN branch WITH(NOLOCK)
                ON branch.h_id = shop.h_id
               AND branch.s_id = shop.s_id
               AND branch.b_id = shop.b_id
             WHERE stt_bsn_mst.h_id = ?
               AND stt_bsn_mst.s_id = ?
               AND stt_bsn_mst.bsn_dt = ?
               AND stt_bsn_mst.live_yn = 'Y'
             GROUP BY ISNULL(shop.b_id, 'N/A'),
                      ISNULL(branch.b_nm, shop.b_id)
             ORDER BY SUM(stt_bsn_mst.sb_real_amt - sb_dst_amt) DESC
        """
        params = [h_id, s_id, bsn_dt]
    else:
        sql = """
            SELECT stt_bsn_mst.s_id                 AS b_id,
                   ISNULL(subsidiary.s_nm, stt_bsn_mst.s_id) AS b_nm,
                   SUM(stt_bsn_mst.sb_real_amt - sb_dst_amt)      AS amt,
                   COUNT(DISTINCT stt_bsn_mst.shop_id) AS shop_cnt,
                   COUNT(*)                           AS cnt
              FROM stt_bsn_mst WITH(NOLOCK)
         LEFT JOIN subsidiary WITH(NOLOCK)
                ON subsidiary.h_id = stt_bsn_mst.h_id
               AND subsidiary.s_id = stt_bsn_mst.s_id
             WHERE stt_bsn_mst.h_id = ?
               AND stt_bsn_mst.bsn_dt = ?
               AND stt_bsn_mst.live_yn = 'Y'
             GROUP BY stt_bsn_mst.s_id,
                      ISNULL(subsidiary.s_nm, stt_bsn_mst.s_id)
             ORDER BY SUM(stt_bsn_mst.sb_real_amt - sb_dst_amt) DESC
        """
        params = [h_id, bsn_dt]

    cur = conn.cursor()
    cur.execute(sql, *params)
    return _fetch_list(cur)


def fetch_dash_hq_payment_mix(conn: pyodbc.Connection, h_id: str, s_id: str, bsn_dt: str) -> list:
    """본사 - 결제수단별 매출 비중 (지사 미사용 브랜드의 대체 차트)
    금일 기준 stt_bsn_mst 결제수단 컬럼 합계 → 파이차트용 [{name, amt}]
    - 현금/카드/상품권/간편결제/온라인 (매장 대시보드 결제수단 파이와 동일 구성)
    - 금액 0인 수단은 제외
    """
    sid_cond, sid_params = _sid_condition('', s_id)

    sql = f"""
        SELECT
            ISNULL(SUM(sb_cash_amt), 0) AS cash,
            ISNULL(SUM(sb_crt_amt),  0) AS card,
            ISNULL(SUM(sb_vcr_amt),  0) AS vcr,
            ISNULL(SUM(sb_pnt_amt),  0) AS pnt,
            ISNULL(SUM(sb_oln_amt),  0) AS oln
          FROM stt_bsn_mst WITH(NOLOCK)
         WHERE h_id = ? {sid_cond}
           AND bsn_dt = ?
           AND live_yn = 'Y'
    """
    cur = conn.cursor()
    cur.execute(sql, *([h_id] + sid_params + [bsn_dt]))
    row = _fetch_dict(cur)

    methods = [
        ('현금',   'cash'),
        ('카드',   'card'),
        ('상품권', 'vcr'),
        ('간편결제', 'pnt'),
        ('온라인', 'oln'),
    ]
    return [
        {"name": nm, "amt": row.get(key, 0) or 0}
        for nm, key in methods
        if (row.get(key, 0) or 0) > 0
    ]


def fetch_dash_hq_shop_delta(conn: pyodbc.Connection, h_id: str, s_id: str, bsn_dt: str,
                              top_n: int = 5) -> dict:
    """본사 - 전일대비 상승/하락 매장 TOP N
    [성능] UNION ALL로 날짜별 개별 Seek
    [수정] shop JOIN의 ON절에서 ? 바인딩 제거 → SQL Server 파싱 오류 방지
    """
    from datetime import datetime, timedelta
    dt = datetime.strptime(bsn_dt, '%Y-%m-%d')
    yest_dt = (dt - timedelta(days=1)).strftime('%Y-%m-%d')

    sid_cond, sid_params = _sid_condition('', s_id)
    # shop JOIN용 s_id 조건은 WHERE절로 분리
    sid_where_shop = "AND shop.s_id = ?" if s_id else ""

    sql = f"""
        ;WITH base AS (
            SELECT shop_id, 'T' AS tp,
                   SUM(sb_real_amt - sb_dst_amt) AS amt
              FROM stt_bsn_mst WITH(NOLOCK)
             WHERE h_id = ? {sid_cond} AND bsn_dt = ? AND live_yn = 'Y'
             GROUP BY shop_id
            UNION ALL
            SELECT shop_id, 'Y' AS tp,
                   SUM(sb_real_amt - sb_dst_amt) AS amt
              FROM stt_bsn_mst WITH(NOLOCK)
             WHERE h_id = ? {sid_cond} AND bsn_dt = ? AND live_yn = 'Y'
             GROUP BY shop_id
        ),
        pvt AS (
            SELECT shop_id,
                   ISNULL(SUM(CASE WHEN tp='T' THEN amt END), 0) AS today_amt,
                   ISNULL(SUM(CASE WHEN tp='Y' THEN amt END), 0) AS yest_amt
              FROM base
             GROUP BY shop_id
        )
        SELECT T.shop_id,
               ISNULL(shop.shop_nm, T.shop_id) AS shop_nm,
               T.today_amt, T.yest_amt,
               CASE WHEN T.yest_amt = 0 THEN 0
                    ELSE (T.today_amt - T.yest_amt) * 100.0 / T.yest_amt
               END AS delta_pct
          FROM pvt T
     LEFT JOIN shop WITH(NOLOCK)
            ON shop.h_id = ? AND shop.shop_id = T.shop_id
         WHERE (T.today_amt > 0 OR T.yest_amt > 0)
           {sid_where_shop}
         ORDER BY delta_pct DESC
    """
    cur = conn.cursor()
    params = (
        [h_id] + sid_params + [bsn_dt] +    # base 오늘
        [h_id] + sid_params + [yest_dt] +    # base 전일
        [h_id] +                             # shop JOIN h_id
        ([s_id] if s_id else [])             # shop WHERE s_id
    )
    cur.execute(sql, *params)

    all_data = _fetch_list(cur)
    return {
        "top_up":   all_data[:top_n],
        "top_down": list(reversed(all_data[-top_n:])) if len(all_data) > top_n else list(reversed(all_data)),
    }