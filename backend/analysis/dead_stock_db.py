"""
dead_stock_db.py – 판매부진 상품(Dead Stock) 분석 리포트 DB 함수

★ 성능 최적화:
  - SQL은 단순 조회만, ABC 등급 계산은 Python에서 처리
  - 마지막 판매일 조회 최대 1년
  - 미판매 기간 최대 365일
"""
import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal
from datetime import datetime, date, timedelta
import calendar


def _months_ago(d: date, n: int) -> date:
    """SQL DATEADD(MONTH, -n, d) 와 같음 (말일 넘치면 그 달 말일)"""
    y, m = divmod(d.year * 12 + d.month - 1 - int(n), 12)
    m += 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def _serialize(rows, columns):
    """쿼리 결과 → dict 리스트 (datetime, Decimal 자동 변환)"""
    result = []
    for row in rows:
        item = {}
        for i, col in enumerate(columns):
            val = row[i]
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            item[col] = val
        result.append(item)
    return result


def _fetch_base_data(conn, h_id, s_id, shop_id, period_months):
    """
    ★ 핵심: 3개 단순 쿼리 → Python에서 ABC 등급 계산·조합

    반환: (goods_list, sales_map, total_amt)
      - goods_list: 상품 전체 (분류 JOIN 포함, 각 항목에 abc_grade 등 부여됨)
      - sales_map: { GD_ID: real_amt }
      - total_amt: 전체 매출 합계
    """
    cur = conn.cursor()

    # ── 1) 기간 내 상품별 매출 합계 (순매출 = SBG_REAL_AMT - SBG_DST_AMT) ──
    sql_sales = """
    SELECT
        s.GD_ID,
        SUM(s.SBG_REAL_AMT - s.SBG_DST_AMT) AS real_amt
    FROM STT_BSN_GD s WITH(NOLOCK)
    WHERE s.H_ID = ?
      AND s.S_ID = ?
      AND s.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN s.SHOP_ID ELSE ? END
      AND s.BSN_DT >= ? AND s.BSN_DT < ?
      AND s.LIVE_YN = 'Y'
    GROUP BY s.GD_ID
    """
    # [CCSFG 2026-10-26 성능] 기간을 서버 식(DATEADD(…, -?, GETDATE()))으로 넘기면 범위를 몰라 상품 순 인덱스로 브랜드 전 기간을 훑음
    #   → 날짜를 값으로 계산해 넘기고 기본 키(매장·일자 순, INDEX(1))로 찾게 한다
    today = date.today()
    # [CCSFG 2026-12-07] 날짜는 문자열로 — 센터 DB 연결의 옛 ODBC 드라이버('SQL Server')는 date 값 바인딩을 못 해 HYC00 오류
    fm, to = _months_ago(today, period_months or 0).isoformat(), (today + timedelta(days=1)).isoformat()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql_sales, [h_id, s_id, shop_id, shop_id, fm, to]))
    sales_map = {}
    for row in cur.fetchall():
        sales_map[row[0]] = float(row[1]) if isinstance(row[1], Decimal) else (row[1] or 0)

    # ── 2) 마지막 판매일 (최대 1년) ──
    sql_last = """
    SELECT
        GD_ID,
        MAX(BSN_DT) AS last_sal_dt
    FROM STT_BSN_GD WITH(NOLOCK)
    WHERE H_ID = ?
      AND S_ID = ?
      AND SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SHOP_ID ELSE ? END
      AND LIVE_YN = 'Y'
      AND BSN_DT >= ?
    GROUP BY GD_ID
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql_last, [h_id, s_id, shop_id, shop_id, _months_ago(today, 12).isoformat()]))
    last_sal_map = {}
    for row in cur.fetchall():
        val = row[1]
        if hasattr(val, 'isoformat'):
            val = val.isoformat()[:10]
        last_sal_map[row[0]] = val

    # ── 3) 판매가능 상품 전체 목록 (분류 JOIN: 대분류 + 소분류) ──
    sql_goods = """
    SELECT
        g.GD_ID,
        g.GD_NM,
        ISNULL(h.GDH_NM, '')  AS gdh_nm,
        ISNULL(h.GDH_ID, '')  AS gdh_id,
        ISNULL(mr.GDMR_NM, '') AS gdmr_nm,
        ISNULL(mr.GDMR_ID, '') AS gdmr_id,
        CONVERT(VARCHAR(10), g.CRET_DT, 23) AS cret_dt,
        g.GD_UC,
        ISNULL(g.STK_QTY, 0) AS stk_qty
    FROM GOODS g WITH(NOLOCK)
    LEFT JOIN GOODS_MINOR mr WITH(NOLOCK)
        ON mr.H_ID = g.H_ID AND mr.S_ID = g.S_ID AND mr.SHOP_ID = g.SHOP_ID
       AND mr.GDMR_ID = g.GDMR_ID
    LEFT JOIN GOODS_MAJOR mj WITH(NOLOCK)
        ON mj.H_ID = mr.H_ID AND mj.S_ID = mr.S_ID AND mj.SHOP_ID = mr.SHOP_ID
       AND mj.GDMJ_ID = mr.GDMJ_ID
    LEFT JOIN GOODS_HIGHER h WITH(NOLOCK)
        ON h.H_ID = mj.H_ID AND h.S_ID = mj.S_ID AND h.SHOP_ID = mj.SHOP_ID
       AND h.GDH_ID = mj.GDH_ID
    WHERE g.H_ID = ?
      AND g.S_ID = ?
      AND g.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN g.SHOP_ID ELSE ? END
      AND g.GD_UC >= 1
      AND g.LIVE_YN = 'Y'
      AND ISNULL(g.GD_BSN_YN, 'Y') = 'Y'
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql_goods, [h_id, s_id, shop_id, shop_id]))
    cols = [desc[0] for desc in cur.description]
    goods_list = _serialize(cur.fetchall(), cols)

    # ── 4) Python에서 ABC 등급 계산 ──
    total_amt = sum(sales_map.values()) or 1
    sorted_sales = sorted(sales_map.items(), key=lambda x: x[1], reverse=True)
    abc_map = {}
    cum = 0
    for gd_id, amt in sorted_sales:
        cum += amt
        pct = cum * 100.0 / total_amt
        if pct <= 70:
            abc_map[gd_id] = 'A'
        elif pct <= 90:
            abc_map[gd_id] = 'B'
        else:
            abc_map[gd_id] = 'C'

    # ── 5) 각 상품에 등급/판매정보 부여 ──
    today = datetime.now()
    for g in goods_list:
        gd_id = g['GD_ID']
        g['abc_grade'] = abc_map.get(gd_id)           # None이면 미판매
        g['real_amt'] = sales_map.get(gd_id, 0)
        g['last_sal_dt'] = last_sal_map.get(gd_id, g['cret_dt'])
        try:
            last_dt = datetime.strptime(g['last_sal_dt'][:10], '%Y-%m-%d')
            days = (today - last_dt).days
            g['no_sale_days'] = min(days, 365)         # 최대 365일
        except (ValueError, TypeError):
            g['no_sale_days'] = 365

    return goods_list, sales_map, total_amt


def fetch_dead_stock_top(conn, h_id, s_id, b_id, shop_id, period_months, gdh_id):
    """
    [C등급 리스트 Top 20]
    - C등급만 (미판매 제외)
    - 미판매 기간 내림차순
    """
    goods, _, _ = _fetch_base_data(conn, h_id, s_id, shop_id, period_months)

    # C등급만 필터 (미판매 = abc_grade is None 은 제외)
    target = [g for g in goods if g['abc_grade'] == 'C']

    # 대분류 필터
    if gdh_id:
        target = [g for g in target if g['gdh_id'] == gdh_id]

    target.sort(key=lambda g: g['no_sale_days'], reverse=True)

    result = []
    for i, g in enumerate(target[:20]):
        days = g['no_sale_days']
        result.append({
            'rank_no': i + 1,
            'menu_nm': g['GD_NM'],
            'cate_nm': g['gdh_nm'],
            'last_sal_dt': g['last_sal_dt'],
            'no_sale_days': days,
            'abc_grade': 'C등급',
            'no_sale_status': '1년 이상' if days >= 365 else f'{days}일',
        })
    return result


def fetch_unsold_top(conn, h_id, s_id, b_id, shop_id, period_months, gdh_id):
    """
    [장기 미판매 순위 Top 20]
    - 미판매 상품만 (abc_grade is None)
    - 미판매 기간 내림차순
    - 365일 이상이면 "1년 이상"
    """
    goods, _, _ = _fetch_base_data(conn, h_id, s_id, shop_id, period_months)

    # 미판매만 필터
    target = [g for g in goods if g['abc_grade'] is None]

    # 대분류 필터
    if gdh_id:
        target = [g for g in target if g['gdh_id'] == gdh_id]

    target.sort(key=lambda g: g['no_sale_days'], reverse=True)

    result = []
    for i, g in enumerate(target[:20]):
        days = g['no_sale_days']
        result.append({
            'rank_no': i + 1,
            'menu_nm': g['GD_NM'],
            'no_sale_days': days,
            'no_sale_display': '1년 이상' if days >= 365 else f'{days}일',
        })
    return result


def fetch_unsold_distribution(conn, h_id, s_id, b_id, shop_id, period_months):
    """
    [미판매 기간 구간별 분포]
    C등급+미판매 상품을 기간 구간별로 집계
    """
    goods, _, _ = _fetch_base_data(conn, h_id, s_id, shop_id, period_months)
    target = [g for g in goods
              if g['abc_grade'] == 'C' or g['abc_grade'] is None]

    # 구간 정의
    buckets = [
        ('30일 이내',   0,  30),
        ('31~60일',    31,  60),
        ('61~90일',    61,  90),
        ('91~180일',   91, 180),
        ('181~365일', 181, 365),
        ('1년 이상',  365, 99999),
    ]

    result = []
    for label, lo, hi in buckets:
        if label == '1년 이상':
            cnt = len([g for g in target if g['no_sale_days'] >= 365])
        else:
            cnt = len([g for g in target if lo <= g['no_sale_days'] <= hi])
        result.append({'label': label, 'cnt': cnt})

    return result


def fetch_category_c_grade(conn, h_id, s_id, b_id, shop_id, period_months):
    """
    [소분류별 C등급 비중]
    - GOODS_MINOR(소분류) 기준 집계
    """
    goods, _, _ = _fetch_base_data(conn, h_id, s_id, shop_id, period_months)

    target = [g for g in goods
              if g['abc_grade'] == 'C' or g['abc_grade'] is None]

    # 소분류(gdmr_nm) 기준 카운트
    cate_count = {}
    for g in target:
        nm = g.get('gdmr_nm') or '미분류'
        cate_count[nm] = cate_count.get(nm, 0) + 1

    return [{'cate_nm': k, 'cnt': v}
            for k, v in sorted(cate_count.items(), key=lambda x: x[1], reverse=True)]


def fetch_all(conn, h_id, s_id, b_id, shop_id, period_months, gdh_id):
    """
    ★ 통합 조회: _fetch_base_data()를 1회만 호출하여 4개 결과를 모두 계산
    기존 4개 API 병렬 호출 → 1회 호출로 변경 (쿼리 12회 → 3회)
    """
    goods, sales_map, total_amt = _fetch_base_data(conn, h_id, s_id, shop_id, period_months)
    today = datetime.now()

    # ── C등급 + 미판매 분류 ──
    c_grade = [g for g in goods if g['abc_grade'] == 'C']
    unsold = [g for g in goods if g['abc_grade'] is None]
    c_or_unsold = [g for g in goods if g['abc_grade'] == 'C' or g['abc_grade'] is None]

    # ── 1) C등급 리스트 Top 20 ──
    c_filtered = c_grade
    if gdh_id:
        c_filtered = [g for g in c_filtered if g['gdh_id'] == gdh_id]
    c_filtered.sort(key=lambda g: g['no_sale_days'], reverse=True)

    top20 = []
    for i, g in enumerate(c_filtered[:20]):
        days = g['no_sale_days']
        top20.append({
            'rank_no': i + 1,
            'menu_nm': g['GD_NM'],
            'cate_nm': g['gdh_nm'],
            'last_sal_dt': g['last_sal_dt'],
            'no_sale_days': days,
            'abc_grade': 'C등급',
            'no_sale_status': '1년 이상' if days >= 365 else f'{days}일',
        })

    # ── 2) 장기 미판매 순위 Top 20 ──
    unsold_filtered = unsold
    if gdh_id:
        unsold_filtered = [g for g in unsold_filtered if g['gdh_id'] == gdh_id]
    unsold_filtered.sort(key=lambda g: g['no_sale_days'], reverse=True)

    unsold_top = []
    for i, g in enumerate(unsold_filtered[:20]):
        days = g['no_sale_days']
        unsold_top.append({
            'rank_no': i + 1,
            'menu_nm': g['GD_NM'],
            'no_sale_days': days,
            'no_sale_display': '1년 이상' if days >= 365 else f'{days}일',
        })

    # ── 3) 미판매 기간 구간별 분포 ──
    buckets = [
        ('30일 이내',   0,  30),
        ('31~60일',    31,  60),
        ('61~90일',    61,  90),
        ('91~180일',   91, 180),
        ('181~365일', 181, 365),
        ('1년 이상',  365, 99999),
    ]
    unsold_dist = []
    for label, lo, hi in buckets:
        if label == '1년 이상':
            cnt = len([g for g in c_or_unsold if g['no_sale_days'] >= 365])
        else:
            cnt = len([g for g in c_or_unsold if lo <= g['no_sale_days'] <= hi])
        unsold_dist.append({'label': label, 'cnt': cnt})

    # ── 4) 소분류별 C등급 비중 ──
    cate_count = {}
    for g in c_or_unsold:
        nm = g.get('gdmr_nm') or '미분류'
        cate_count[nm] = cate_count.get(nm, 0) + 1
    category_grade = [{'cate_nm': k, 'cnt': v}
                      for k, v in sorted(cate_count.items(), key=lambda x: x[1], reverse=True)]

    return {
        'top20': top20,
        'unsold_top': unsold_top,
        'unsold_dist': unsold_dist,
        'category_grade': category_grade,
    }


def fetch_categories(conn, h_id, s_id, shop_id):
    """대분류 드롭다운 목록"""
    sql = """
    SELECT GDH_ID, GDH_NM
    FROM GOODS_HIGHER WITH(NOLOCK)
    WHERE H_ID = ?
      AND S_ID = ?
      AND SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SHOP_ID ELSE ? END
      AND LIVE_YN = 'Y'
    ORDER BY SORT_NO, GDH_NM
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [h_id, s_id, shop_id, shop_id]))
    columns = [desc[0] for desc in cur.description]
    return _serialize(cur.fetchall(), columns)
