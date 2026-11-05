"""
atv_trend_db.py  -  빌단가(ATV) 트렌드 분석 DB 함수
- stt_bsn_mst 1회 스캔 → Python에서 월별/요일별/히스토그램 가공
- stt_bsn_tm 1회 스캔 → 시간대별 빌단가
- 임시 테이블 미사용, WITH(NOLOCK) 필수
"""

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal


def _rows_to_dicts(cur):
    """커서의 결과를 dict 리스트로 변환 (모든 숫자 타입 안전 변환)"""
    columns = [desc[0] for desc in cur.description]
    result = []
    for row in cur.fetchall():
        d = {}
        for i, val in enumerate(row):
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            elif isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            elif isinstance(val, bytes):
                val = val.decode('utf-8', errors='replace')
            d[columns[i]] = val
        result.append(d)
    return result


def _safe_div(a, b):
    """0 나누기 방지"""
    return round(a / b) if b else 0


def _fmt_amt(v):
    """금액을 읽기 좋은 라벨로 변환 (5000→5천, 10000→1만, 100000→10만)"""
    if v >= 10000:
        m = v / 10000
        return f'{m:g}만'
    if v >= 1000:
        return f'{v / 1000:g}천'
    return f'{int(v)}'


def _build_histogram(values, bucket_count=9):
    """데이터 범위에 맞게 동적 버킷 생성"""
    if not values:
        return []

    min_v = min(values)
    max_v = max(values)

    if min_v == max_v:
        label = _fmt_amt(round(min_v, -2))
        return [{'bucket': label, 'count': len(values)}]

    # 버킷 간격: 깔끔한 단위로 반올림 (500, 1000, 2000, 5000, 10000 ...)
    raw_step = (max_v - min_v) / bucket_count
    nice_steps = [500, 1000, 2000, 2500, 3000, 5000, 10000, 15000, 20000, 30000, 50000, 100000, 200000, 500000]
    step = nice_steps[-1]
    for s in nice_steps:
        if s >= raw_step:
            step = s
            break

    # 시작점: step 단위로 내림
    start = int(min_v // step) * step

    # 버킷 생성
    buckets = []
    lo = start
    while lo < max_v + step:
        hi = lo + step
        label = f'{_fmt_amt(lo)}~{_fmt_amt(hi)}'
        cnt = sum(1 for v in values if lo <= v < hi)
        if cnt > 0 or lo <= max_v:
            buckets.append({'bucket': label, 'count': cnt})
        lo = hi
        if len(buckets) >= 12:
            # 남은 값 마지막 버킷에 합산
            remaining = sum(1 for v in values if v >= lo)
            if remaining > 0:
                buckets[-1]['count'] += remaining
                buckets[-1]['bucket'] = f'{_fmt_amt(start + step * (len(buckets) - 1))}~'
            break

    return buckets


def fetch_atv_data(conn: pyodbc.Connection, h_id: str, s_id: str,
                   shop_id: str, fm_dt: str, to_dt: str) -> dict:
    """
    빌단가(ATV) 트렌드 분석 – stt_bsn_mst 1회 스캔으로 월별/요일별/히스토그램 동시 산출
    """
    cur = conn.cursor()

    # ── 1) stt_bsn_mst 1회 스캔: 일별 매출/건수/요일/월 + 공휴일 여부 ──
    # shop 테이블 JOIN → 인덱스 활용, 매장 ALL 허용
    # 매출 = sb_real_amt - sb_dst_amt (순매출, sb_real_amt 에는 주문할인 미차감)
    sql_main = """
        SELECT CONVERT(VARCHAR(7), m.bsn_dt, 120) AS ym,
               DATEPART(WEEKDAY, m.bsn_dt)         AS dow,
               m.sb_real_amt - m.sb_dst_amt         AS amt,
               m.sb_ord_cnt                         AS cnt,
               CASE WHEN hol.holiday_date IS NOT NULL AND ISNULL(hol.is_weekend, 'N') <> 'Y'
                    THEN 1 ELSE 0 END               AS is_holiday,
               hol.holiday_nm
        FROM stt_bsn_mst m WITH(NOLOCK)
        INNER JOIN shop s WITH(NOLOCK)
            ON  s.h_id = m.h_id AND s.s_id = m.s_id AND s.shop_id = m.shop_id
            AND s.live_yn = 'Y'
        LEFT JOIN sys_holiday hol WITH(NOLOCK)
            ON hol.holiday_date = m.bsn_dt
        WHERE m.h_id = ? AND m.s_id = ?
          AND m.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN m.shop_id ELSE ? END
          AND m.bsn_dt BETWEEN ? AND ?
          AND m.sb_ord_cnt > 0
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql_main, [h_id, s_id, shop_id, shop_id, fm_dt, to_dt]))
    raw = _rows_to_dicts(cur)

    # ── Python 집계 ──
    from collections import defaultdict

    # 월별
    mon_agg = defaultdict(lambda: {'amt': 0, 'cnt': 0})
    # 요일별 (공휴일 제외)
    dow_agg = defaultdict(lambda: {'amt': 0, 'cnt': 0})
    # 공휴일 별도 집계
    holiday_agg = {'amt': 0, 'cnt': 0, 'days': 0, 'names': set()}
    # 히스토그램용 ATV 값 수집
    atv_values = []
    day_count = 0

    for r in raw:
        amt = float(r['amt'] or 0)
        cnt = int(r['cnt'] or 0)
        ym = r['ym']
        dow = r['dow']
        is_holiday = int(r.get('is_holiday', 0) or 0)
        day_count += 1

        mon_agg[ym]['amt'] += amt
        mon_agg[ym]['cnt'] += cnt

        if is_holiday:
            holiday_agg['amt'] += amt
            holiday_agg['cnt'] += cnt
            holiday_agg['days'] += 1
            hol_nm = r.get('holiday_nm')
            if hol_nm:
                holiday_agg['names'].add(hol_nm)
        else:
            dow_agg[dow]['amt'] += amt
            dow_agg[dow]['cnt'] += cnt

        if cnt > 0:
            atv_values.append(amt / cnt)

    # 월별 정렬
    monthly = []
    for ym in sorted(mon_agg.keys()):
        a = mon_agg[ym]['amt']
        c = mon_agg[ym]['cnt']
        monthly.append({'ym': ym, 'amt': a, 'cnt': c, 'atv': _safe_div(a, c)})

    # 요일별 (월~일 순서) + 공휴일
    dow_names = {1: '일', 2: '월', 3: '화', 4: '수', 5: '목', 6: '금', 7: '토'}
    dow_order = [2, 3, 4, 5, 6, 7, 1]
    dow = []
    for d in dow_order:
        if d in dow_agg:
            a = dow_agg[d]['amt']
            c = dow_agg[d]['cnt']
            dow.append({'dow': d, 'dow_nm': dow_names[d], 'amt': a, 'cnt': c, 'atv': _safe_div(a, c), 'is_holiday': False})

    # 공휴일(평일 중 빨간날) 데이터가 있으면 마지막에 추가
    if holiday_agg['cnt'] > 0:
        a = holiday_agg['amt']
        c = holiday_agg['cnt']
        names = ', '.join(sorted(holiday_agg['names']))
        dow.append({
            'dow': 8, 'dow_nm': '공휴일',
            'amt': a, 'cnt': c, 'atv': _safe_div(a, c),
            'is_holiday': True,
            'holiday_names': names,
            'holiday_days': holiday_agg['days'],
        })

    # 히스토그램 (데이터 범위에 맞게 동적 버킷 생성)
    histogram = _build_histogram(atv_values)

    # ── 2) 시간대별 (stt_bsn_tm 1회 스캔) ──
    # 시간대별 매출 + shop_tm/shop_tm_minor 마스터 기반 데이파트 그룹핑
    # 브랜드별 설정 우선 → 없으면 ALL/ALL 폴백
    # stt_bsn_tm 은 시간대마다 STO(VAT제외)·STS(VAT포함) 2행 → STS 만 집계
    #   (대시보드·데이파트·통합영업분석과 동일. 미지정 시 금액·건수가 두 번 더해짐)
    # 매출 = sbt_real_amt - sbt_dst_amt (순매출)
    sql_tm = """
        SELECT a.tm_id,
               SUM(a.sbt_real_amt) - ISNULL(SUM(a.sbt_dst_amt), 0) AS amt,
               SUM(a.sbt_ord_cnt) AS cnt,
               ISNULL(COALESCE(m1.tmmr_nm, m0.tmmr_nm), N'미분류') AS daypart_nm,
               ISNULL(COALESCE(m1.sort_no, m0.sort_no), 9999) AS dp_sort
        FROM stt_bsn_tm a WITH(NOLOCK)
        INNER JOIN shop s WITH(NOLOCK)
            ON  s.h_id = a.h_id AND s.s_id = a.s_id AND s.shop_id = a.shop_id
            AND s.live_yn = 'Y'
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
        WHERE a.h_id = ? AND a.s_id = ?
          AND a.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN a.shop_id ELSE ? END
          AND a.sbt_st = 'STS'
          AND a.bsn_dt BETWEEN ? AND ?
        GROUP BY a.tm_id,
                 ISNULL(COALESCE(m1.tmmr_nm, m0.tmmr_nm), N'미분류'),
                 ISNULL(COALESCE(m1.sort_no, m0.sort_no), 9999)
        ORDER BY dp_sort, a.tm_id
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql_tm, [h_id, s_id, h_id, s_id, shop_id, shop_id, fm_dt, to_dt]))
    tm_raw = _rows_to_dicts(cur)

    # 데이파트별 집계
    dp_agg = defaultdict(lambda: {'amt': 0, 'cnt': 0, 'sort': 9999})
    for r in tm_raw:
        dp_nm = r.get('daypart_nm', '미분류')
        a = float(r.get('amt', 0) or 0)
        c = int(r.get('cnt', 0) or 0)
        dp_sort = int(r.get('dp_sort', 9999) or 9999)
        dp_agg[dp_nm]['amt'] += a
        dp_agg[dp_nm]['cnt'] += c
        dp_agg[dp_nm]['sort'] = min(dp_agg[dp_nm]['sort'], dp_sort)

    daypart = []
    for name in sorted(dp_agg.keys(), key=lambda x: dp_agg[x]['sort']):
        a = dp_agg[name]['amt']
        c = dp_agg[name]['cnt']
        daypart.append({'daypart': name, 'amt': a, 'cnt': c, 'atv': _safe_div(a, c)})

    # ── 3) KPI ──
    total_amt = sum(r['amt'] for r in monthly)
    total_cnt = sum(r['cnt'] for r in monthly)
    overall_atv = _safe_div(total_amt, total_cnt)
    daily_avg_bills = _safe_div(total_cnt, day_count) if day_count > 0 else 0

    dp_with_atv = [d for d in daypart if d['cnt'] > 0]
    best_daypart = max(dp_with_atv, key=lambda x: x['atv'])['daypart'] if dp_with_atv else '-'
    worst_daypart = min(dp_with_atv, key=lambda x: x['atv'])['daypart'] if dp_with_atv else '-'

    mom_change = 0
    mom_prev_atv = 0
    mom_curr_atv = 0
    if len(monthly) >= 2:
        mom_curr_atv = monthly[-1]['atv']
        mom_prev_atv = monthly[-2]['atv']
        if mom_prev_atv > 0:
            mom_change = round((mom_curr_atv - mom_prev_atv) / mom_prev_atv * 100, 1)

    kpi = {
        'overall_atv': overall_atv,
        'daily_avg_bills': daily_avg_bills,
        'best_daypart': best_daypart,
        'worst_daypart': worst_daypart,
        'mom_change': mom_change,
        'mom_prev_atv': mom_prev_atv,
        'mom_curr_atv': mom_curr_atv,
    }

    return {
        'monthly': monthly,
        'dow': dow,
        'daypart': daypart,
        'histogram': histogram,
        'kpi': kpi,
    }
