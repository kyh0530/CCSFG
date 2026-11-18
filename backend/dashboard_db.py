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
    """오늘 시간대별 매출
    - 순매출 = SBT_REAL_AMT - SBT_DST_AMT (SBT_REAL_AMT 에는 주문할인 미차감)
      별칭 sbt_real_amt 는 프론트(DashboardShop / DashboardShopMobile) 호환을 위해 유지
    """
    sql = """
        SELECT TM_ID                            AS tm_id,
               SUM(SBT_REAL_AMT) - ISNULL(SUM(SBT_DST_AMT), 0) AS sbt_real_amt,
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


def fetch_dash_weekly(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, bsn_dt: str,
                       days: int = 7) -> list:
    """최근 N일(기본 7일) 매출 추이
    [성능] DATEADD(day,-6,?) 함수 연산 제거 → Python에서 날짜 계산 후 리터럴 바인딩
           → (h_id, s_id, shop_id, bsn_dt) 인덱스 Range Seek 보장
    [실시간 대시보드] days=6으로 호출하면 bsn_dt(=어제) 기준 마감된 6일만 반환
           → 라우터에서 당일 실시간 포인트를 이어붙여 총 7일 구성
    """
    from datetime import datetime, timedelta
    dt = datetime.strptime(bsn_dt, '%Y-%m-%d')
    fm_dt = (dt - timedelta(days=days - 1)).strftime('%Y-%m-%d')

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
    """오늘 상품 판매 TOP N (순매출 = SBG_REAL_AMT - SBG_DST_AMT 기준 정렬)"""
    sql = f"""
        SELECT TOP {top_n}
               ISNULL(goods.gd_nm, '미등록') AS gd_nm,
               SUM(stt_bsn_gd.SBG_REAL_QTY) AS qty,
               SUM(stt_bsn_gd.SBG_REAL_AMT - stt_bsn_gd.SBG_DST_AMT) AS amt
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
         ORDER BY SUM(stt_bsn_gd.SBG_REAL_AMT - stt_bsn_gd.SBG_DST_AMT) DESC
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, bsn_dt)
    return _fetch_list(cur)


# ──────────────────────────────────────────────
# 매장 대시보드 — 당일 실시간 (마감 전, 원장 bsn_mst/bsn_gd 직접 집계)
# [취소 제외] live_yn = 'Y' AND ISNULL(B_CRG_CHG_YN,'N') <> 'Y'
#   → backend/bsnManagement/bsn_mst_hq_rtv_db.py "실시간 매장별 조회"와 동일 관례
# ──────────────────────────────────────────────

_LIVE_FILTER = "AND m.live_yn = 'Y' AND ISNULL(m.B_CRG_CHG_YN, 'N') <> 'Y'"


def fetch_dash_today_summary_live(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                                   bsn_dt: str) -> dict:
    """당일 실시간 매출 요약 + 전일 '동시간대' 누적 매출 (전일대비 왜곡 방지)
    - 반환 키는 fetch_dash_today_summary와 동일하게 맞춰 프론트/라우터 무수정
    - 매출 확정 시각: COALESCE(b_crg_dt, b_odr_dt)
    """
    from datetime import datetime, timedelta
    dt = datetime.strptime(bsn_dt, '%Y-%m-%d')
    yest_dt = (dt - timedelta(days=1)).strftime('%Y-%m-%d')
    now_cut = datetime.combine((dt - timedelta(days=1)).date(), datetime.now().time())

    cur = conn.cursor()

    # ── 당일 실시간 합계 (bsn_dt 단일 Seek) ──
    cur.execute(f"""
        SELECT
            ISNULL(SUM(m.b_real_amt - m.b_dst_amt), 0) AS today_amt,
            COUNT(*)                                    AS today_cnt,
            ISNULL(SUM(m.b_cash_amt), 0) AS today_cash,
            ISNULL(SUM(m.b_crt_amt),  0) AS today_card,
            ISNULL(SUM(m.b_vcr_amt),  0) AS today_vcr,
            ISNULL(SUM(m.b_pnt_amt),  0) AS today_pnt,
            ISNULL(SUM(m.b_oln_amt),  0) AS today_oln,
            ISNULL(SUM(m.b_vst_cnt),  0) AS today_vst
          FROM bsn_mst m WITH(NOLOCK)
         WHERE m.h_id = ? AND m.s_id = ? AND m.shop_id = ?
           AND m.bsn_dt = ?
           {_LIVE_FILTER}
    """, h_id, s_id, shop_id, bsn_dt)
    row = _fetch_dict(cur)

    # ── 당일 판매수량 (bsn_gd JOIN bsn_mst) ──
    cur.execute(f"""
        SELECT ISNULL(SUM(g.BG_QTY), 0) AS today_qty
          FROM bsn_gd g WITH(NOLOCK)
          JOIN bsn_mst m WITH(NOLOCK)
            ON m.h_id = g.h_id AND m.s_id = g.s_id AND m.shop_id = g.shop_id
           AND m.bsn_dt = g.bsn_dt AND m.bsn_no = g.bsn_no
         WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
           AND g.bsn_dt = ?
           AND g.BG_ODR_ST <> 'D'
           {_LIVE_FILTER}
    """, h_id, s_id, shop_id, bsn_dt)
    row.update(_fetch_dict(cur))

    # ── 전일 동시간대 누적 (같은 필터 + 시각 컷오프) ──
    cur.execute(f"""
        SELECT
            ISNULL(SUM(m.b_real_amt - m.b_dst_amt), 0) AS yest_amt,
            COUNT(*)                                    AS yest_cnt
          FROM bsn_mst m WITH(NOLOCK)
         WHERE m.h_id = ? AND m.s_id = ? AND m.shop_id = ?
           AND m.bsn_dt = ?
           AND COALESCE(m.b_crg_dt, m.b_odr_dt) <= ?
           {_LIVE_FILTER}
    """, h_id, s_id, shop_id, yest_dt, now_cut)
    row.update(_fetch_dict(cur))

    return row


def fetch_dash_hourly_live(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                            bsn_dt: str) -> list:
    """당일 실시간 시간대별 매출 (정시 0~23시 단순 집계 — 매장별 커스텀 TM_ID 근사)"""
    sql = f"""
        SELECT DATEPART(HOUR, COALESCE(m.b_crg_dt, m.b_odr_dt)) AS tm_id,
               SUM(m.b_real_amt - m.b_dst_amt)                   AS sbt_real_amt
          FROM bsn_mst m WITH(NOLOCK)
         WHERE m.h_id = ? AND m.s_id = ? AND m.shop_id = ?
           AND m.bsn_dt = ?
           {_LIVE_FILTER}
         GROUP BY DATEPART(HOUR, COALESCE(m.b_crg_dt, m.b_odr_dt))
         ORDER BY tm_id
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, bsn_dt)
    return _fetch_list(cur)


def fetch_dash_top_products_live(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                                  bsn_dt: str, top_n: int = 10) -> list:
    """당일 실시간 상품 판매 TOP N"""
    sql = f"""
        SELECT TOP {top_n}
               ISNULL(goods.gd_nm, '미등록') AS gd_nm,
               SUM(g.BG_QTY)                 AS qty,
               SUM(g.BG_REAL_AMT - g.BG_DST_AMT) AS amt
          FROM bsn_gd g WITH(NOLOCK)
          JOIN bsn_mst m WITH(NOLOCK)
            ON m.h_id = g.h_id AND m.s_id = g.s_id AND m.shop_id = g.shop_id
           AND m.bsn_dt = g.bsn_dt AND m.bsn_no = g.bsn_no
     LEFT JOIN goods WITH(NOLOCK)
            ON goods.h_id = g.h_id AND goods.s_id = g.s_id
           AND goods.shop_id = g.shop_id AND goods.gd_id = g.gd_id
         WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
           AND g.bsn_dt = ?
           AND g.BG_ODR_ST <> 'D'
           {_LIVE_FILTER}
         GROUP BY ISNULL(goods.gd_nm, '미등록')
         ORDER BY SUM(g.BG_REAL_AMT - g.BG_DST_AMT) DESC
    """
    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, bsn_dt)
    return _fetch_list(cur)


# ──────────────────────────────────────────────
# 본사/브랜드/지사 대시보드
# ──────────────────────────────────────────────

def _sid_condition(conn, h_id: str, s_id: str, alias: str = ""):
    """브랜드·매장 범위 조건과 파라미터 반환
    [CCSFG 2026-11-17 대시보드 느림] 예전에는 s_id 조건만 붙여 STT_BSN_MST 를 본사(브랜드) 키로만 찾고(HALF-SEEK)
    전 매장·전 기간을 읽으며 날짜를 걸렀다 → 매장 목록 IN 을 붙여 (매장, 영업일) 로 바로 찾는다 (common_db.build_hq_shop_seek_filter)
    """
    from common_db import build_hq_shop_seek_filter
    return build_hq_shop_seek_filter(conn, h_id, s_id, alias)


# [CCSFG 2026-11-17] 매장 IN 목록 + 인자 바인딩이면 SQL Server 가 매장을 한 범위로 묶어 찾고 영업일은 거르기만 한다(실행 계획 확인)
#   → 실제 값으로 계획을 세우게 해 (매장, 영업일) 로 찾는다. 대시보드는 요청이 적어 다시 짓는 비용(수 ms)이 작다
_RECOMPILE = "\n OPTION (RECOMPILE)"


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

    sid_cond, sid_params = _sid_condition(conn, h_id, s_id)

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
    sql += _RECOMPILE
    cur.execute(sql, *flat_params)
    return _fetch_dict(cur)


def fetch_dash_hq_shop_rank(conn: pyodbc.Connection, h_id: str, s_id: str,
                             bsn_dt: str, top_n: int = 10) -> list:
    """본사 - 매장별 매출 순위 TOP N"""
    sid_cond, sid_params = _sid_condition(conn, h_id, s_id, 'stt_bsn_mst.')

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
    sql += _RECOMPILE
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

    sid_cond, sid_params = _sid_condition(conn, h_id, s_id)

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
    sql += _RECOMPILE
    cur.execute(sql, *([h_id] + sid_params + [fm_dt, bsn_dt]))
    return _fetch_list(cur)


def fetch_dash_hq_branch_compare(conn: pyodbc.Connection, h_id: str, s_id: str, bsn_dt: str) -> list:
    """본사 - s_id 있으면 지사별 비교, 없으면 브랜드별 비교"""
    sid_cond, sid_params = _sid_condition(conn, h_id, s_id, 'stt_bsn_mst.')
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
             WHERE stt_bsn_mst.h_id = ? {sid_cond}
               AND stt_bsn_mst.bsn_dt = ?
               AND stt_bsn_mst.live_yn = 'Y'
             GROUP BY ISNULL(shop.b_id, 'N/A'),
                      ISNULL(branch.b_nm, shop.b_id)
             ORDER BY SUM(stt_bsn_mst.sb_real_amt - sb_dst_amt) DESC
        """
        params = [h_id] + sid_params + [bsn_dt]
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
             WHERE stt_bsn_mst.h_id = ? {sid_cond}
               AND stt_bsn_mst.bsn_dt = ?
               AND stt_bsn_mst.live_yn = 'Y'
             GROUP BY stt_bsn_mst.s_id,
                      ISNULL(subsidiary.s_nm, stt_bsn_mst.s_id)
             ORDER BY SUM(stt_bsn_mst.sb_real_amt - sb_dst_amt) DESC
        """
        params = [h_id] + sid_params + [bsn_dt]
    sql = sql.replace("{sid_cond}", sid_cond)

    cur = conn.cursor()
    sql += _RECOMPILE
    cur.execute(sql, *params)
    return _fetch_list(cur)


def fetch_dash_hq_payment_mix(conn: pyodbc.Connection, h_id: str, s_id: str, bsn_dt: str) -> list:
    """본사 - 결제수단별 매출 비중 (지사 미사용 브랜드의 대체 차트)
    금일 기준 stt_bsn_mst 결제수단 컬럼 합계 → 파이차트용 [{name, amt}]
    - 현금/카드/상품권/간편결제/온라인 (매장 대시보드 결제수단 파이와 동일 구성)
    - 금액 0인 수단은 제외
    """
    sid_cond, sid_params = _sid_condition(conn, h_id, s_id)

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
    sql += _RECOMPILE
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


# ──────────────────────────────────────────────
# 매장 개점 현황 (본사 대시보드 · 파트너 대시보드 공용)
#
# [개점 판정]
#   STT_BSN_MST 에 해당 영업일(bsn_dt) 행이 있고 CRET_DT(개점 시간)가 있으면 개점.
#
# [마감 판정]
#   SB_DT(마감 시간)는 개점 시점에 NULL 이 아니라 자정(영업일 00:00) 값으로 채워진다.
#   → `SB_DT IS NULL` 로는 미마감을 가려낼 수 없어(전부 마감완료로 보임),
#     실제 마감 시각이 개점 시각보다 뒤인 경우(SB_DT > CRET_DT)만 마감 완료로 본다.
#     그 외(자정 기본값·NULL)는 아직 영업중(미마감).
#
# [성능]
#   shop 을 기준으로 STT_BSN_MST 를 전일~기준일 2일 범위로 LEFT JOIN 하여
#   (h_id, s_id, shop_id, bsn_dt) 복합키 Seek 을 유도한다.
#   → bsn_dt 단독 스캔이 없으므로 담당 본사/매장이 많아도 풀스캔이 발생하지 않는다.
#   매장 단위 원본 행만 1회 조회하고, 브랜드별·전체 집계는 Python 에서 처리한다.
# ──────────────────────────────────────────────

def prev_day(bsn_dt: str) -> str:
    """전일 날짜 (YYYY-MM-DD)"""
    from datetime import datetime, timedelta
    return (datetime.strptime(bsn_dt, '%Y-%m-%d') - timedelta(days=1)).strftime('%Y-%m-%d')


def fetch_open_rows(conn: pyodbc.Connection, bsn_dt: str,
                    p_id: str = "", h_id: str = "", s_id: str = "") -> list:
    """
    매장 단위 개점 현황 원본 행

    스코프(둘 중 하나):
      - p_id : 파트너 담당 본사 전체 (headquarters.p_id)
      - h_id : 본사 (+ s_id 지정 시 해당 브랜드만)

    반환: [{h_id, h_nm, s_id, s_nm, shop_id, shop_nm,
            open_yn, run_yn, prev_open_yn, open_dt, close_dt}]
          open_yn      : 기준일 개점 여부 (1/0)
          run_yn       : 기준일 개점 + 미마감(영업중) 여부 (1/0)
          prev_open_yn : 전일 개점 여부 (1/0)
          open_dt      : 기준일 개점 시간 (CRET_DT)
          close_dt     : 기준일 마감 시간 (SB_DT, 미마감이면 None — 위 [마감 판정] 참고)
    """
    yest_dt = prev_day(bsn_dt)

    # 스코프 조건 (WHERE 절에서 사용 — 파라미터는 SQL 텍스트 순서대로 바인딩)
    if p_id:
        scope_cond = "h.p_id = ?"
        scope_params = [p_id]
    elif h_id:
        scope_cond = "sh.h_id = ?"
        scope_params = [h_id]
        if s_id:
            scope_cond += " AND sh.s_id = ?"
            scope_params.append(s_id)
    else:
        return []

    sql = f"""
        SELECT sh.h_id,
               h.h_nm,
               sh.s_id,
               ISNULL(sub.s_nm, sh.s_id) AS s_nm,
               sh.shop_id,
               ISNULL(sh.shop_nm, sh.shop_id) AS shop_nm,
               MAX(CASE WHEN m.bsn_dt = ? AND m.cret_dt IS NOT NULL
                        THEN 1 ELSE 0 END) AS open_yn,
               MAX(CASE WHEN m.bsn_dt = ? AND m.cret_dt IS NOT NULL
                              AND (m.sb_dt IS NULL OR m.sb_dt <= m.cret_dt)
                        THEN 1 ELSE 0 END) AS run_yn,
               MAX(CASE WHEN m.bsn_dt = ? AND m.cret_dt IS NOT NULL
                        THEN 1 ELSE 0 END) AS prev_open_yn,
               MAX(CASE WHEN m.bsn_dt = ? THEN m.cret_dt END) AS open_dt,
               MAX(CASE WHEN m.bsn_dt = ? AND m.sb_dt > m.cret_dt
                        THEN m.sb_dt END) AS close_dt
          FROM shop sh WITH(NOLOCK)
    INNER JOIN headquarters h WITH(NOLOCK)
            ON h.h_id = sh.h_id
     LEFT JOIN subsidiary sub WITH(NOLOCK)
            ON sub.h_id = sh.h_id
           AND sub.s_id = sh.s_id
     LEFT JOIN stt_bsn_mst m WITH(NOLOCK)
            ON m.h_id    = sh.h_id
           AND m.s_id    = sh.s_id
           AND m.shop_id = sh.shop_id
           AND m.bsn_dt >= ? AND m.bsn_dt <= ?
           AND m.live_yn = 'Y'
         WHERE {scope_cond}
           AND h.live_yn  = 'Y'
           AND sh.live_yn = 'Y'
      GROUP BY sh.h_id, h.h_nm, sh.s_id, ISNULL(sub.s_nm, sh.s_id),
               sh.shop_id, ISNULL(sh.shop_nm, sh.shop_id)
      ORDER BY MIN(ISNULL(h.sort_no, 0)), sh.h_id,
               MIN(ISNULL(sub.sort_no, 0)), sh.s_id,
               MIN(ISNULL(sh.sort_no, 0)), sh.shop_id
    """

    cur = conn.cursor()
    cur.execute(sql, *([bsn_dt,            # open_yn
                        bsn_dt,            # run_yn
                        yest_dt,           # prev_open_yn
                        bsn_dt,            # open_dt
                        bsn_dt,            # close_dt
                        yest_dt, bsn_dt]   # JOIN 날짜 범위 (전일 ~ 기준일)
                       + scope_params))
    return _fetch_list(cur)


def summarize_open_rows(rows: list) -> dict:
    """매장 단위 행 → 전체 KPI (Python 집계 — 추가 쿼리 없음)"""
    shop_cnt = len(rows)
    open_cnt = sum(1 for r in rows if r.get('open_yn'))
    run_cnt = sum(1 for r in rows if r.get('run_yn'))
    prev_open_cnt = sum(1 for r in rows if r.get('prev_open_yn'))

    return {
        "hq_cnt":        len({r.get('h_id') for r in rows}),
        "brand_cnt":     len({(r.get('h_id'), r.get('s_id')) for r in rows}),
        "shop_cnt":      shop_cnt,
        "open_cnt":      open_cnt,             # 기준일 개점
        "run_cnt":       run_cnt,              # 개점 + 미마감 (영업중)
        "closed_cnt":    open_cnt - run_cnt,   # 개점 후 마감 완료
        "not_open_cnt":  shop_cnt - open_cnt,  # 미개점
        "prev_open_cnt": prev_open_cnt,        # 전일 개점
        "open_pct":      round(open_cnt * 100.0 / shop_cnt, 1) if shop_cnt else 0.0,
    }


def group_open_rows_by_brand(rows: list) -> list:
    """매장 단위 행 → 본사·브랜드별 집계 (조회 순서 유지)"""
    grouped = {}
    for r in rows:
        key = (r.get('h_id'), r.get('s_id'))
        g = grouped.get(key)
        if not g:
            g = {
                "h_id": r.get('h_id'), "h_nm": r.get('h_nm'),
                "s_id": r.get('s_id'), "s_nm": r.get('s_nm'),
                "shop_cnt": 0, "open_cnt": 0, "run_cnt": 0, "prev_open_cnt": 0,
            }
            grouped[key] = g
        g["shop_cnt"] += 1
        if r.get('open_yn'):
            g["open_cnt"] += 1
        if r.get('run_yn'):
            g["run_cnt"] += 1
        if r.get('prev_open_yn'):
            g["prev_open_cnt"] += 1
    return list(grouped.values())


def fetch_dash_hq_open_status(conn: pyodbc.Connection, h_id: str, s_id: str, bsn_dt: str) -> dict:
    """
    본사 - 당일 매장 개점 현황 (요약 KPI + 매장 목록)
    매장 목록에는 개점/마감 시간이 포함된다. (브랜드별 합계는 사용하지 않음)
    """
    rows = fetch_open_rows(conn, bsn_dt, h_id=h_id, s_id=s_id)
    shops = [
        {
            "s_nm":     r.get('s_nm'),
            "shop_id":  r.get('shop_id'),
            "shop_nm":  r.get('shop_nm'),
            "open_yn":  r.get('open_yn'),
            "run_yn":   r.get('run_yn'),
            "prev_open_yn": r.get('prev_open_yn'),
            "open_dt":  r.get('open_dt'),
            "close_dt": r.get('close_dt'),
        }
        for r in rows
    ]
    return {
        "summary": summarize_open_rows(rows),
        "shops":   shops,
    }


def fetch_dash_hq_shop_delta(conn: pyodbc.Connection, h_id: str, s_id: str, bsn_dt: str,
                              top_n: int = 5) -> dict:
    """본사 - 전일대비 상승/하락 매장 TOP N
    [성능] UNION ALL로 날짜별 개별 Seek
    [수정] shop JOIN의 ON절에서 ? 바인딩 제거 → SQL Server 파싱 오류 방지
    [CCSFG 2026-10-26] 브랜드를 비우면 다른 브랜드의 같은 매장 ID 가 합쳐지고 shop 조인에서 줄이 늘었다 → 브랜드까지 묶고 조인
    """
    from datetime import datetime, timedelta
    dt = datetime.strptime(bsn_dt, '%Y-%m-%d')
    yest_dt = (dt - timedelta(days=1)).strftime('%Y-%m-%d')

    sid_cond, sid_params = _sid_condition(conn, h_id, s_id)
    # shop JOIN용 s_id 조건은 WHERE절로 분리
    sid_where_shop = "AND shop.s_id = ?" if s_id else ""

    sql = f"""
        ;WITH base AS (
            SELECT s_id, shop_id, 'T' AS tp,
                   SUM(sb_real_amt - sb_dst_amt) AS amt
              FROM stt_bsn_mst WITH(NOLOCK)
             WHERE h_id = ? {sid_cond} AND bsn_dt = ? AND live_yn = 'Y'
             GROUP BY s_id, shop_id
            UNION ALL
            SELECT s_id, shop_id, 'Y' AS tp,
                   SUM(sb_real_amt - sb_dst_amt) AS amt
              FROM stt_bsn_mst WITH(NOLOCK)
             WHERE h_id = ? {sid_cond} AND bsn_dt = ? AND live_yn = 'Y'
             GROUP BY s_id, shop_id
        ),
        pvt AS (
            SELECT s_id, shop_id,
                   ISNULL(SUM(CASE WHEN tp='T' THEN amt END), 0) AS today_amt,
                   ISNULL(SUM(CASE WHEN tp='Y' THEN amt END), 0) AS yest_amt
              FROM base
             GROUP BY s_id, shop_id
        )
        SELECT T.shop_id,
               ISNULL(shop.shop_nm, T.shop_id) AS shop_nm,
               T.today_amt, T.yest_amt,
               CASE WHEN T.yest_amt = 0 THEN 0
                    ELSE (T.today_amt - T.yest_amt) * 100.0 / T.yest_amt
               END AS delta_pct
          FROM pvt T
     LEFT JOIN shop WITH(NOLOCK)
            ON shop.h_id = ? AND shop.s_id = T.s_id AND shop.shop_id = T.shop_id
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
    sql += _RECOMPILE
    cur.execute(sql, *params)

    all_data = _fetch_list(cur)
    return {
        "top_up":   all_data[:top_n],
        "top_down": list(reversed(all_data[-top_n:])) if len(all_data) > top_n else list(reversed(all_data)),
    }