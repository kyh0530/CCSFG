"""
점포 벤치마크 분석 — DB 함수
stt_bsn_mst 기반 매장별 매출·객수·객단가·성장률 집계 + 등급 산정
"""
import pyodbc
from decimal import Decimal
from common_db import brand_ids_for_seek, build_bid_filter, build_shop_seek_filter


def _clean(val):
    """datetime → isoformat, Decimal → int/float 변환"""
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def fetch_shop_benchmark(conn: pyodbc.Connection, h_id: str, s_id: str,
                         b_id: str, fm_dt: str, to_dt: str,
                         cmp_fm_dt: str, cmp_to_dt: str):
    """
    매장 벤치마크 데이터 조회
    - 기준기간(fm_dt~to_dt): 매출·객수·객단가
    - 비교기간(cmp_fm_dt~cmp_to_dt): 성장률 산출용
    반환: { kpi: {...}, stores: [...] }
    """
    cur = conn.cursor()
    # 지사는 매장(SHOP b) 기준 - 매출 테이블 b_id 는 NULL
    bid_sql, bid_params = build_bid_filter(b_id, "b.b_id")

    # [CCSFG 2026-10-26] 브랜드별로 나눠 (H, S, SHOP, BSN_DT) 탐색(매장 목록 IN) — 전에는 브랜드 CASE 로 본사 전체를 훑었다.
    #   바로잡음: SHOP 을 본사·매장 ID 로만 조인해 같은 매장 ID 를 쓰는 브랜드가 있으면 매출이 두 번 잡혔다 → 브랜드까지 조인
    rows_cur, cmp_map = [], {}
    for sid in brand_ids_for_seek(conn, h_id, s_id):
        shop_sql, shop_params = build_shop_seek_filter(conn, h_id, sid, "ALL", "a.shop_id")

        # ── 기준기간 매장별 집계 ──
        sql_cur = f"""
            SELECT
                a.shop_id,
                b.shop_nm,
                SUM(a.sb_real_amt - a.sb_dst_amt)  AS net_amt,
                SUM(a.sb_ord_cnt)                   AS ord_cnt,
                DATEDIFF(MONTH, ?, ?) + 1           AS months
            FROM stt_bsn_mst a WITH(NOLOCK)
            JOIN SHOP b WITH(NOLOCK)
                ON b.h_id = a.h_id AND b.s_id = a.s_id AND b.shop_id = a.shop_id
            WHERE a.h_id = ?
              AND a.s_id = ?
              {shop_sql}
              {bid_sql}
              AND a.bsn_dt BETWEEN ? AND ?
              AND b.live_yn = 'Y'
            GROUP BY a.shop_id, b.shop_nm
        """
        cur.execute(sql_cur, [fm_dt, to_dt, h_id, sid, *shop_params, *bid_params, fm_dt, to_dt])
        columns_cur = [desc[0] for desc in cur.description]
        rows_cur += [dict(zip(columns_cur, [_clean(v) for v in row])) for row in cur.fetchall()]

        # ── 비교기간 매장별 집계 (성장률용) ──
        sql_cmp = f"""
            SELECT
                a.shop_id,
                SUM(a.sb_real_amt - a.sb_dst_amt)  AS net_amt
            FROM stt_bsn_mst a WITH(NOLOCK)
            JOIN SHOP b WITH(NOLOCK)
                ON b.h_id = a.h_id AND b.s_id = a.s_id AND b.shop_id = a.shop_id
            WHERE a.h_id = ?
              AND a.s_id = ?
              {shop_sql}
              {bid_sql}
              AND a.bsn_dt BETWEEN ? AND ?
              AND b.live_yn = 'Y'
            GROUP BY a.shop_id
        """
        cur.execute(sql_cmp, [h_id, sid, *shop_params, *bid_params, cmp_fm_dt, cmp_to_dt])
        for row in cur.fetchall():
            cmp_map[row[0]] = _clean(row[1]) or 0

    cur.close()

    # ── 매장별 지표 산출 ──
    stores = []
    for r in rows_cur:
        months = r['months'] or 1
        net = r['net_amt'] or 0
        cnt = r['ord_cnt'] or 0
        monthly_amt = round(net / months)           # 월평균 매출
        daily_cnt = round(cnt / (months * 30), 1)   # 일평균 객수 (월 30일 근사)
        atv = round(net / cnt) if cnt > 0 else 0    # 객단가

        prev_net = cmp_map.get(r['shop_id'], 0)
        growth = round((net - prev_net) / prev_net * 100, 1) if prev_net else 0.0

        stores.append({
            'shop_id':      r['shop_id'],
            'shop_nm':      r['shop_nm'],
            'net_amt':      net,
            'monthly_amt':  monthly_amt,
            'ord_cnt':      cnt,
            'daily_cnt':    daily_cnt,
            'atv':          atv,
            'growth':       growth,
        })

    if not stores:
        return {'kpi': {}, 'stores': []}

    # ── 백분위 · 등급 산정 ──
    # 4개 지표 각각 min/max 산출
    keys = ['monthly_amt', 'daily_cnt', 'atv', 'growth']
    ranges = {}
    for k in keys:
        vals = [s[k] for s in stores]
        ranges[k] = {'min': min(vals), 'max': max(vals)}

    def percentile_score(val, rng):
        if rng['max'] == rng['min']:
            return 50.0
        return (val - rng['min']) / (rng['max'] - rng['min']) * 100

    for s in stores:
        scores = [percentile_score(s[k], ranges[k]) for k in keys]
        avg_score = sum(scores) / len(scores)
        s['pct_score'] = round(avg_score, 1)

        if avg_score >= 80:
            s['grade'] = 'S'
        elif avg_score >= 60:
            s['grade'] = 'A'
        elif avg_score >= 40:
            s['grade'] = 'B'
        elif avg_score >= 20:
            s['grade'] = 'C'
        else:
            s['grade'] = 'D'

    # 매출 내림차순 정렬 → 순위 부여
    stores.sort(key=lambda x: x['monthly_amt'], reverse=True)
    for i, s in enumerate(stores):
        s['rank'] = i + 1
        # 백분위(상위 몇 %) — 1등이 100%에 가까움
        s['percentile'] = round((1 - i / len(stores)) * 100)

    # ── KPI 산출 ──
    n = len(stores)
    avg_amt = round(sum(s['monthly_amt'] for s in stores) / n)
    top10_n = max(1, round(n * 0.1))
    bot10_n = max(1, round(n * 0.1))
    top10_avg = round(sum(s['monthly_amt'] for s in stores[:top10_n]) / top10_n)
    bot10_avg = round(sum(s['monthly_amt'] for s in stores[-bot10_n:]) / bot10_n)

    # 변동계수(CV)
    import math
    mean_amt = avg_amt
    variance = sum((s['monthly_amt'] - mean_amt) ** 2 for s in stores) / n
    std_dev = math.sqrt(variance)
    cv = round(std_dev / mean_amt * 100, 1) if mean_amt else 0

    avg_atv = round(sum(s['atv'] for s in stores) / n)

    # 주의 매장: 하위 25% + 역성장
    q25_idx = round(n * 0.75)  # 매출 내림차순이므로 75% 인덱스가 하위 25%
    alert_stores = [s for s in stores[q25_idx:]
                    if s['growth'] < 0]
    alert_count = len(alert_stores)

    kpi = {
        'avg_amt':      avg_amt,
        'top10_avg':    top10_avg,
        'bot10_avg':    bot10_avg,
        'top10_pct':    round((top10_avg - avg_amt) / avg_amt * 100, 1) if avg_amt else 0,
        'bot10_pct':    round((bot10_avg - avg_amt) / avg_amt * 100, 1) if avg_amt else 0,
        'cv':           cv,
        'avg_atv':      avg_atv,
        'atv_cv':       0,  # 객단가 편차는 별도 산출 가능
        'alert_count':  alert_count,
        'total_stores': n,
    }

    # 객단가 편차(CV)
    if avg_atv > 0:
        atv_var = sum((s['atv'] - avg_atv) ** 2 for s in stores) / n
        kpi['atv_cv'] = round(math.sqrt(atv_var) / avg_atv * 100, 1)

    return {
        'kpi': kpi,
        'stores': stores,
    }
