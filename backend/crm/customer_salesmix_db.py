"""
customer_salesmix_db.py  –  고객 매출믹스 대시보드 DB 함수 (신규 CRM 분석)

"누가 매출을 만드는가"를 다축으로 분석:
  · 회원 vs 비회원 매출 비중
  · 고객 등급(csmr_id)별 매출·인원·객단가
  · 성별·연령대(cs_sex + cs_bir_yr) 매출 믹스
  · 신규 vs 기존 회원 매출 비중 (cs_bsn_fm_dt 가입일 기준)
  · 고객 집중도 Pareto (상위 10/20% 매출 점유율)
  · 등급 × 상품 대분류 교차표 (bsn_gd → goods → goods_higher)

설계 원칙(CLAUDE.md):
  · 매장(shop_id) 필수 → PK Clustered Index Seek
  · bsn_mst 1회 스캔(고객별 GROUP BY) → Python 집계, 임시 테이블 미사용
  · 모든 SELECT WITH(NOLOCK)
  · 상품분류 조인은 bsn_all_graph_db.py 패턴 재사용
  · 매출 = b_real_amt - b_dst_amt / 상품 매출 = bg_real_amt - bg_dst_amt (순매출)
"""

import pyodbc
from decimal import Decimal
from collections import defaultdict


# ────────────────── 공통 변환 ──────────────────

def _conv(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows_to_dicts(cur):
    columns = [d[0] for d in cur.description]
    return [{c: _conv(v) for c, v in zip(columns, row)} for row in cur.fetchall()]


# ────────────────── 연령대 산출 ──────────────────

def _age_band(bir_yr, ref_year):
    """cs_bir_yr(YYYY) → 연령대 문자열. 값 이상 시 '미상'."""
    try:
        yr = int(str(bir_yr)[:4])
    except (ValueError, TypeError):
        return '미상'
    if yr < 1900 or yr > ref_year:
        return '미상'
    age = ref_year - yr
    if age < 20:
        return '10대이하'
    if age >= 60:
        return '60대이상'
    return f'{age // 10 * 10}대'


_AGE_ORDER = ['10대이하', '20대', '30대', '40대', '50대', '60대이상', '미상']


def _sex_label(cs_sex):
    s = (cs_sex or '').strip().upper()
    if s in ('M', '1', '남'):
        return '남'
    if s in ('F', '2', '여'):
        return '여'
    return '기타'


# ────────────────── 통합 조회 ──────────────────

def fetch_salesmix_all(conn: pyodbc.Connection, h_id: str, s_id: str,
                       shop_id: str, fm_dt: str, to_dt: str) -> dict:
    """
    고객 매출믹스 통합 조회.
    Q1 회원 고객별 집계, Q2 전체/회원 합계(회원·비회원),
    Q3 등급×대분류 교차, Q4 등급명 맵 → Python 집계.
    """
    cur = conn.cursor()
    ref_year = int(str(to_dt)[:4])

    # ── Q1: 회원 고객별 집계 (bsn_mst 1회 스캔) ──
    sql_member = """
    SELECT m.cs_id,
           MAX(c.csmr_id)      AS csmr_id,
           MAX(c.cs_sex)       AS cs_sex,
           MAX(c.cs_bir_yr)    AS cs_bir_yr,
           MAX(c.cs_bsn_fm_dt) AS cs_bsn_fm_dt,
           SUM(ISNULL(m.b_real_amt, 0) - ISNULL(m.b_dst_amt, 0)) AS amt,
           COUNT(DISTINCT m.bsn_dt) AS visit_cnt
    FROM bsn_mst m WITH(NOLOCK)
    LEFT JOIN customer c WITH(NOLOCK)
           ON c.h_id = m.h_id AND c.cs_id = m.cs_id
    WHERE m.h_id = ?
      AND m.s_id = ?
      AND m.shop_id = ?
      AND m.bsn_dt BETWEEN ? AND ?
      AND m.cs_id IS NOT NULL AND m.cs_id <> ''
    GROUP BY m.cs_id
    """
    cur.execute(sql_member, [h_id, s_id, shop_id, fm_dt, to_dt])
    members = _rows_to_dicts(cur)

    # ── Q2: 전체 vs 회원 합계 (1행) ──
    sql_total = """
    SELECT
        ISNULL(SUM(ISNULL(b_real_amt, 0) - ISNULL(b_dst_amt, 0)), 0) AS total_amt,
        ISNULL(SUM(CASE WHEN cs_id IS NOT NULL AND cs_id <> ''
                        THEN ISNULL(b_real_amt, 0) - ISNULL(b_dst_amt, 0)
                        ELSE 0 END), 0) AS member_amt,
        COUNT(*) AS total_bills,
        ISNULL(SUM(CASE WHEN cs_id IS NOT NULL AND cs_id <> ''
                        THEN 1 ELSE 0 END), 0) AS member_bills
    FROM bsn_mst WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ?
      AND bsn_dt BETWEEN ? AND ?
    """
    cur.execute(sql_total, [h_id, s_id, shop_id, fm_dt, to_dt])
    trow = _rows_to_dicts(cur)
    tot = trow[0] if trow else {'total_amt': 0, 'member_amt': 0,
                                'total_bills': 0, 'member_bills': 0}

    # ── Q4: 등급명 맵 (customer_minor) ──
    sql_grade = """
    SELECT csmr_id, csmr_nm
    FROM customer_minor WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND ISNULL(live_yn, 'Y') = 'Y'
    """
    cur.execute(sql_grade, [h_id, s_id])
    grade_name = {}
    for r in cur.fetchall():
        grade_name.setdefault(r[0], r[1])

    # ── Q3: 등급 × 상품 대분류 교차 (회원만) ──
    sql_cross = """
    SELECT ISNULL(c.csmr_id, '')      AS csmr_id,
           ISNULL(gh.gdh_nm, '(미분류)') AS cat_nm,
           ISNULL(SUM(ISNULL(d.bg_real_amt, 0) - ISNULL(d.bg_dst_amt, 0)), 0) AS amt
    FROM bsn_gd d WITH(NOLOCK)
    JOIN bsn_mst m WITH(NOLOCK)
          ON m.h_id = d.h_id AND m.s_id = d.s_id AND m.shop_id = d.shop_id
         AND m.bsn_dt = d.bsn_dt AND m.bsn_no = d.bsn_no
    LEFT JOIN customer c WITH(NOLOCK)
          ON c.h_id = m.h_id AND c.cs_id = m.cs_id
    LEFT JOIN goods g WITH(NOLOCK)
          ON g.h_id = d.h_id AND g.s_id = d.s_id AND g.shop_id = d.shop_id
         AND g.gd_id = d.gd_id
    LEFT JOIN goods_minor gmr WITH(NOLOCK)
          ON gmr.h_id = g.h_id AND gmr.s_id = g.s_id AND gmr.shop_id = g.shop_id
         AND gmr.gdmr_id = g.gdmr_id
    LEFT JOIN goods_major gmj WITH(NOLOCK)
          ON gmj.h_id = gmr.h_id AND gmj.s_id = gmr.s_id AND gmj.shop_id = gmr.shop_id
         AND gmj.gdmj_id = gmr.gdmj_id
    LEFT JOIN goods_higher gh WITH(NOLOCK)
          ON gh.h_id = gmj.h_id AND gh.s_id = gmj.s_id AND gh.shop_id = gmj.shop_id
         AND gh.gdh_id = gmj.gdh_id
    WHERE m.h_id = ? AND m.s_id = ? AND m.shop_id = ?
      AND m.bsn_dt BETWEEN ? AND ?
      AND m.cs_id IS NOT NULL AND m.cs_id <> ''
    GROUP BY c.csmr_id, gh.gdh_nm
    """
    cur.execute(sql_cross, [h_id, s_id, shop_id, fm_dt, to_dt])
    cross_rows = _rows_to_dicts(cur)

    # ══════════════ Python 집계 ══════════════
    total_amt = float(tot['total_amt'] or 0)
    member_amt = float(tot['member_amt'] or 0)
    nonmember_amt = max(total_amt - member_amt, 0)
    member_custs = len(members)
    member_visits = sum(int(r['visit_cnt'] or 0) for r in members)
    member_ticket = round(member_amt / member_visits) if member_visits else 0

    # 신규 vs 기존 (가입일 cs_bsn_fm_dt 가 조회기간 내면 신규 회원)
    fm10, to10 = fm_dt[:10], to_dt[:10]
    new_amt = new_cnt = 0
    exist_amt = exist_cnt = 0
    for r in members:
        joined = (r.get('cs_bsn_fm_dt') or '')[:10]
        is_new = bool(joined) and (fm10 <= joined <= to10)
        if is_new:
            new_amt += float(r['amt'] or 0); new_cnt += 1
        else:
            exist_amt += float(r['amt'] or 0); exist_cnt += 1

    # ── KPI ──
    kpi = {
        'total_amt':       total_amt,
        'member_amt':      member_amt,
        'nonmember_amt':   nonmember_amt,
        'member_amt_pct':  round(member_amt / total_amt * 100, 1) if total_amt else 0,
        'member_custs':    member_custs,
        'member_ticket':   member_ticket,
        'new_member_amt':  new_amt,
        'new_member_pct':  round(new_amt / member_amt * 100, 1) if member_amt else 0,
    }

    # ── 회원 vs 비회원 ──
    member_mix = [
        {'name': '회원',  'amt': member_amt},
        {'name': '비회원', 'amt': nonmember_amt},
    ]

    # ── 등급별 ──
    g_agg = defaultdict(lambda: {'custs': 0, 'amt': 0.0, 'visits': 0})
    for r in members:
        key = r.get('csmr_id') or ''
        g = g_agg[key]
        g['custs'] += 1
        g['amt'] += float(r['amt'] or 0)
        g['visits'] += int(r['visit_cnt'] or 0)
    grade = []
    for cid, g in g_agg.items():
        grade.append({
            'csmr_id': cid,
            'csmr_nm': grade_name.get(cid, '(미지정)') if cid else '(미지정)',
            'custs':   g['custs'],
            'amt':     g['amt'],
            'ticket':  round(g['amt'] / g['visits']) if g['visits'] else 0,
            'amt_pct': round(g['amt'] / member_amt * 100, 1) if member_amt else 0,
        })
    grade.sort(key=lambda x: x['amt'], reverse=True)

    # ── 성별 × 연령대 ──
    ga_agg = defaultdict(lambda: {'남': 0.0, '여': 0.0, '기타': 0.0})
    for r in members:
        band = _age_band(r.get('cs_bir_yr'), ref_year)
        sex = _sex_label(r.get('cs_sex'))
        ga_agg[band][sex] += float(r['amt'] or 0)
    gender_age = []
    for band in _AGE_ORDER:
        if band in ga_agg:
            v = ga_agg[band]
            gender_age.append({
                'band': band,
                'male_amt':   round(v['남']),
                'female_amt': round(v['여']),
                'etc_amt':    round(v['기타']),
                'total_amt':  round(v['남'] + v['여'] + v['기타']),
            })

    # ── 신규 vs 기존 ──
    new_vs_existing = [
        {'name': '신규 회원', 'amt': new_amt,   'custs': new_cnt},
        {'name': '기존 회원', 'amt': exist_amt, 'custs': exist_cnt},
    ]

    # ── 고객 집중도 (Pareto: 데실 곡선 + 상위 10/20% 점유) ──
    sorted_amt = sorted((float(r['amt'] or 0) for r in members), reverse=True)
    pareto = []
    top10_share = top20_share = 0
    if member_custs > 0 and member_amt > 0:
        cum = 0.0
        for i, a in enumerate(sorted_amt, 1):
            cum += a
            rank_pct = i / member_custs * 100
            if rank_pct <= 10:
                top10_share = round(cum / member_amt * 100, 1)
            if rank_pct <= 20:
                top20_share = round(cum / member_amt * 100, 1)
        # 데실(10등분) 곡선
        cum = 0.0
        nxt = 1
        for i, a in enumerate(sorted_amt, 1):
            cum += a
            while nxt <= 10 and i >= round(member_custs * nxt / 10):
                pareto.append({
                    'decile':  nxt * 10,
                    'cum_pct': round(cum / member_amt * 100, 1),
                })
                nxt += 1
        while nxt <= 10:  # 고객 수가 10 미만일 때 보정
            pareto.append({'decile': nxt * 10, 'cum_pct': 100.0})
            nxt += 1
    kpi['top10_share'] = top10_share
    kpi['top20_share'] = top20_share

    # ── 등급 × 대분류 교차표 ──
    cats, grades_in_cross = [], []
    cell = defaultdict(float)
    for r in cross_rows:
        cid = r.get('csmr_id') or ''
        gname = grade_name.get(cid, '(미지정)') if cid else '(미지정)'
        cat = r.get('cat_nm') or '(미분류)'
        cell[(gname, cat)] += float(r['amt'] or 0)
        if gname not in grades_in_cross:
            grades_in_cross.append(gname)
        if cat not in cats:
            cats.append(cat)
    # 매출 큰 대분류 우선 정렬, 상위 8개만
    cat_tot = defaultdict(float)
    for (gname, cat), v in cell.items():
        cat_tot[cat] += v
    cats = sorted(cats, key=lambda c: cat_tot[c], reverse=True)[:8]
    grade_category = {
        'grades': grades_in_cross,
        'categories': cats,
        'matrix': [
            {'grade': gn, 'cells': [round(cell.get((gn, c), 0)) for c in cats],
             'total': round(sum(cell.get((gn, c), 0) for c in cats))}
            for gn in grades_in_cross
        ],
    }

    return {
        'kpi':             kpi,
        'member_mix':      member_mix,
        'grade':           grade,
        'gender_age':      gender_age,
        'new_vs_existing': new_vs_existing,
        'pareto':          pareto,
        'grade_category':  grade_category,
    }
