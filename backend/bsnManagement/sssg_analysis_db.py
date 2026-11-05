"""
sssg_analysis_db.py  –  SSSG 동일점포 매출 성장률 DB 함수
- 동일점포 = 기준기간·비교기간 모두 매출 데이터가 있는 매장만 추출
- SSSG = (당기매출 - 전기매출) / 전기매출 × 100
- Traffic/Ticket 분해 = 객수 증감률 + 객단가 증감률
- 사용 테이블: stt_bsn_mst (일별 매출), SHOP (매장 마스터)
- 매출 = sb_real_amt - sb_dst_amt (순매출, sb_real_amt 에는 주문할인 미차감)

[성능 최적화]
- 기존: 3 엔드포인트 × (same_stores 2번 + curr/prev 2번) = ~12번 stt_bsn_mst 스캔
- 개선: 단일 쿼리로 점포×월별 데이터를 한 번에 가져와 Python에서 summary/monthly 집계
        same_stores CTE 1회, IN → JOIN, UNION ALL로 curr/prev 한 번에 처리
"""

import pyodbc
from decimal import Decimal
from datetime import datetime
from common_db import brand_ids_for_seek, build_bid_filter, build_shop_seek_filter


def _safe_num(val):
    """Decimal/datetime → JSON 직렬화 가능 타입으로 변환"""
    if val is None:
        return 0
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    return val


def _pct(curr, prev):
    """증감률(%) 계산 – 전기값이 0이면 None 반환"""
    if not prev or prev == 0:
        return None
    return round((curr - prev) / prev * 100, 2)


# ───────────────────────────────────────────────────────────────────────────
# 단일 쿼리: same_stores 1회 + UNION ALL로 curr/prev 한 번에 조회
# Python에서 summary / monthly / shops 모두 집계
# ───────────────────────────────────────────────────────────────────────────
# [CCSFG 2026-10-26] 브랜드별로 나눠 (H, S, SHOP, SB_DT) 탐색 — 매장 'ALL' 은 브랜드 매장 목록 IN(build_shop_seek_filter).
#   바로잡음: 전에는 당기·전기 집계에 브랜드 조건이 없고 SHOP 을 shop_id 로만 조인해, 다른 본사·브랜드에 같은 매장 ID 가 있으면
#   그 매출이 섞이거나 두 번 더해질 수 있었다 → 본사·브랜드·매장으로 조인.
#   바로잡음: 기간을 SB_DT(마감 시각)로 걸러 종료일 매출이 빠지고 자정 넘은 마감은 다음 날로 잡혔다 → BSN_DT(영업일, 기본 키)
_SQL_ALL = """
WITH same_stores AS (
    SELECT a.shop_id
    FROM (
        SELECT DISTINCT shop_id
        FROM stt_bsn_mst WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
          {shop_sql}
          {bid_sql}
          AND bsn_dt BETWEEN ? AND ?
          AND sb_real_amt - sb_dst_amt > 0
    ) a
    INNER JOIN (
        SELECT DISTINCT shop_id
        FROM stt_bsn_mst WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
          {shop_sql}
          {bid_sql}
          AND bsn_dt BETWEEN ? AND ?
          AND sb_real_amt - sb_dst_amt > 0
    ) b ON a.shop_id = b.shop_id
)
, raw AS (
    SELECT
        'curr' AS period,
        LEFT(CONVERT(VARCHAR, t.bsn_dt, 112), 6) AS ym,
        t.shop_id,
        SUM(t.sb_real_amt - t.sb_dst_amt) AS amt,
        SUM(t.sb_vst_cnt)  AS vst,
        SUM(t.sb_ord_cnt)  AS ord
    FROM same_stores ss
    INNER JOIN stt_bsn_mst t WITH(NOLOCK) ON t.h_id = ? AND t.s_id = ? AND t.shop_id = ss.shop_id
    WHERE t.bsn_dt BETWEEN ? AND ?
    GROUP BY LEFT(CONVERT(VARCHAR, t.bsn_dt, 112), 6), t.shop_id

    UNION ALL

    SELECT
        'prev' AS period,
        LEFT(CONVERT(VARCHAR, t.bsn_dt, 112), 6) AS ym,
        t.shop_id,
        SUM(t.sb_real_amt - t.sb_dst_amt) AS amt,
        SUM(t.sb_vst_cnt)  AS vst,
        SUM(t.sb_ord_cnt)  AS ord
    FROM same_stores ss
    INNER JOIN stt_bsn_mst t WITH(NOLOCK) ON t.h_id = ? AND t.s_id = ? AND t.shop_id = ss.shop_id
    WHERE t.bsn_dt BETWEEN ? AND ?
    GROUP BY LEFT(CONVERT(VARCHAR, t.bsn_dt, 112), 6), t.shop_id
)
SELECT r.period, r.ym, r.shop_id, s.shop_nm,
       r.amt, r.vst, r.ord
FROM raw r
LEFT JOIN SHOP s WITH(NOLOCK) ON s.h_id = ? AND s.s_id = ? AND s.shop_id = r.shop_id
ORDER BY r.period, r.ym, r.shop_id
"""


def fetch_sssg_all(conn: pyodbc.Connection,
                   h_id, s_id, b_id, shop_id,
                   fm_dt, to_dt, cmp_fm_dt, cmp_to_dt):
    """
    단일 쿼리로 same_stores + curr/prev 월별 점포 데이터 조회 후
    Python에서 summary / monthly / shops 집계하여 반환.

    반환: { summary: {...}, monthly: [...], shops: [...] }
    """
    # 지사는 매장(SHOP) 기준 - 매출 테이블 b_id 는 NULL
    bid_sql, bid_params = build_bid_filter(b_id, via_shop_of="stt_bsn_mst")
    cur = conn.cursor()
    rows = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):          # 브랜드가 비면 브랜드별로 나눠 조회 (§22)
        shop_sql, shop_params = build_shop_seek_filter(conn, h_id, sid, shop_id, "shop_id")
        params = [
            h_id, sid, *shop_params, *bid_params, fm_dt, to_dt,           # same_stores 기준기간
            h_id, sid, *shop_params, *bid_params, cmp_fm_dt, cmp_to_dt,   # same_stores 비교기간
            h_id, sid, fm_dt, to_dt,                                      # curr
            h_id, sid, cmp_fm_dt, cmp_to_dt,                              # prev
            h_id, sid,                                                    # SHOP 이름
        ]
        cur.execute(_SQL_ALL.format(bid_sql=bid_sql, shop_sql=shop_sql), params)
        rows += cur.fetchall()

    # ── Python 집계 ─────────────────────────────────────────────────────────
    # curr_shop[shop_id] = {amt, vst, ord, shop_nm}
    # prev_shop[shop_id] = {amt, vst, ord}
    # curr_month[ym] = {amt, vst, ord}
    # prev_month[ym] = {amt, vst, ord}

    curr_shop  = {}   # shop_id → {amt, vst, ord, shop_nm}
    prev_shop  = {}
    curr_month = {}   # ym      → {amt, vst, ord}
    prev_month = {}

    for row in rows:
        period, ym, sid, shop_nm, amt, vst, ord_ = (
            row[0], row[1], row[2], row[3],
            _safe_num(row[4]), _safe_num(row[5]), _safe_num(row[6])
        )
        vst_eff = vst if vst else ord_   # 객수 없으면 주문수 사용

        if period == 'curr':
            s = curr_shop.setdefault(sid, {'amt': 0, 'vst': 0, 'shop_nm': shop_nm or sid})
            s['amt'] += amt; s['vst'] += vst_eff

            m = curr_month.setdefault(ym, {'amt': 0, 'vst': 0})
            m['amt'] += amt; m['vst'] += vst_eff
        else:
            s = prev_shop.setdefault(sid, {'amt': 0, 'vst': 0})
            s['amt'] += amt; s['vst'] += vst_eff

            m = prev_month.setdefault(ym, {'amt': 0, 'vst': 0})
            m['amt'] += amt; m['vst'] += vst_eff

    # ── shops ────────────────────────────────────────────────────────────────
    d1 = datetime.strptime(fm_dt, "%Y-%m-%d")
    d2 = datetime.strptime(to_dt, "%Y-%m-%d")
    months = max(1, (d2.year - d1.year) * 12 + d2.month - d1.month + 1)

    shops_list = []
    for sid, c in curr_shop.items():
        p = prev_shop.get(sid, {'amt': 0, 'vst': 0})
        c_amt = c['amt']; p_amt = p['amt']
        c_vst = c['vst']; p_vst = p['vst']

        sssg    = _pct(c_amt, p_amt)
        traffic = _pct(c_vst, p_vst)
        c_ticket = c_amt / c_vst if c_vst else 0
        p_ticket = p_amt / p_vst if p_vst else 0
        ticket  = _pct(c_ticket, p_ticket)

        shops_list.append({
            'shop_id':     sid,
            'shop_nm':     c['shop_nm'],
            'curr_amt':    c_amt,
            'prev_amt':    p_amt,
            'curr_vst':    c_vst,
            'prev_vst':    p_vst,
            'sssg':        sssg,
            'traffic':     traffic,
            'ticket':      ticket,
            'monthly_avg': round(c_amt / months),
        })

    shops_list.sort(key=lambda x: (x['sssg'] or 0), reverse=True)

    # ── summary ──────────────────────────────────────────────────────────────
    total_c_amt = sum(s['curr_amt'] for s in shops_list)
    total_p_amt = sum(s['prev_amt'] for s in shops_list)
    total_c_vst = sum(s['curr_vst'] for s in shops_list)
    total_p_vst = sum(s['prev_vst'] for s in shops_list)
    cnt = len(shops_list)

    sssg_total   = _pct(total_c_amt, total_p_amt)
    traffic_total = _pct(total_c_vst, total_p_vst)
    c_ticket_t = total_c_amt / total_c_vst if total_c_vst else 0
    p_ticket_t = total_p_amt / total_p_vst if total_p_vst else 0
    ticket_total = _pct(c_ticket_t, p_ticket_t)

    g_shops  = [s for s in shops_list if s['sssg'] is not None and s['sssg'] >= 0]
    d_shops  = [s for s in shops_list if s['sssg'] is not None and s['sssg'] <  0]
    g_avg = round(sum(s['sssg'] for s in g_shops) / len(g_shops), 2) if g_shops else None
    d_avg = round(sum(s['sssg'] for s in d_shops) / len(d_shops), 2) if d_shops else None

    curr_avg = round(total_c_amt / cnt / months) if cnt else 0

    summary = {
        'same_store_cnt':   cnt,
        'sssg':             sssg_total,
        'traffic_growth':   traffic_total,
        'ticket_growth':    ticket_total,
        'curr_avg_amt':     curr_avg,
        'curr_total_amt':   total_c_amt,
        'prev_total_amt':   total_p_amt,
        'growth_shop_cnt':  len(g_shops),
        'decline_shop_cnt': len(d_shops),
        'growth_shop_avg':  g_avg,
        'decline_shop_avg': d_avg,
    }

    # ── monthly ──────────────────────────────────────────────────────────────
    # 기준기간 월 순번 ↔ 비교기간 월 순번 매핑
    curr_yms = sorted(curr_month.keys())
    prev_yms = sorted(prev_month.keys())

    monthly_list = []
    for i, ym in enumerate(curr_yms):
        c = curr_month[ym]
        prev_ym = prev_yms[i] if i < len(prev_yms) else None
        p = prev_month.get(prev_ym, {'amt': 0, 'vst': 0}) if prev_ym else {'amt': 0, 'vst': 0}

        c_amt = c['amt']; p_amt = p['amt']
        c_vst = c['vst']; p_vst = p['vst']

        sssg_m   = _pct(c_amt, p_amt)
        traffic_m = _pct(c_vst, p_vst)
        c_t = c_amt / c_vst if c_vst else 0
        p_t = p_amt / p_vst if p_vst else 0
        ticket_m = _pct(c_t, p_t)

        monthly_list.append({
            'ym':       ym,
            'prev_ym':  prev_ym or '',
            'sssg':     sssg_m,
            'traffic':  traffic_m,
            'ticket':   ticket_m,
            'curr_amt': c_amt,
            'prev_amt': p_amt,
        })

    return {
        'summary': summary,
        'monthly': monthly_list,
        'shops':   shops_list,
    }
