"""
bakery_report_db.py - 빵집 생산·폐기 관리 리포트 공용 DB 함수

수동재고관리(빵집형) 매장의 하루 사이클:
  아침 생산 → 영업 판매 → 점간이동 → 마감 폐기.
일자별 연속성이 없고 하루하루 관리하는 데이터를 리포트로 가공.

핵심 수량 관계 (상품·기간별):
  투입   = 생산 + 이동입 − 이동출  (= 생산 + 이동순)
  로스   = 투입 − 판매 − 폐기        (= 설명 안 되는 차이: 미기록판매·증발·도난·입력누락)
  즉  생산 − 판매 + 이동순 − 폐기 = 로스

데이터 소스:
  생산 = STOCK_BOOK.STK_PDT_QTY / 이동 = STK_MOVE_IN/OUT_QTY (기간 합)
  판매 = BSN_GD SUM(BG_QTY) 실판매(취소 제외)
  폐기 = STOCK_ADJUST_ENTRY SUM(STKAE_QTY) live
  단가 = GOODS.GD_UC(판매가) / GD_PRS_UC(원가)

3개 리포트가 이 fetch_period_flow() 를 공유:
  - 폐기율 분석   (fetch_waste_report)
  - 재고 로스 감사 (loss_audit_db)
  - 생산 준비 가이드 (prep_guide_db)
"""
from decimal import Decimal
from datetime import datetime, timedelta


def _num(v):
    if isinstance(v, Decimal):
        return int(v) if v == int(v) else float(v)
    return v or 0


def _to_dt(d):
    return d if isinstance(d, str) else (d.isoformat() if hasattr(d, 'isoformat') else str(d))


def fetch_period_flow(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    """
    기간별 상품 생산·판매·이동·폐기·로스 집계 (특정 매장).

    반환: list[dict]  각 상품:
      gd_id, gd_nm, unit_id, gd_uc(판매가), gd_prs_uc(원가),
      pdt(생산), bsn(판매), mv_in, mv_out, move_net(=in-out),
      input(투입=생산+이동순), waste(폐기), loss(로스),
      waste_rate(폐기/생산), sold_rate(판매/투입),
      waste_amt(폐기×원가), waste_amt_sale(폐기×판매가), loss_amt(로스×원가)
    """
    cur = conn.cursor()
    fm = _to_dt(fm_dt)
    to = _to_dt(to_dt)

    # 1) 재고관리 대상 상품 (수동/자동)
    cur.execute("""
        SELECT g.gd_id, g.gd_nm, ISNULL(g.unit_id,'EA') AS unit_id,
               ISNULL(g.gd_uc,0) AS gd_uc, ISNULL(g.gd_prs_uc,0) AS gd_prs_uc,
               ISNULL(g.sort_no,9999) AS sort_no
          FROM goods g WITH(NOLOCK)
         WHERE g.h_id = ? AND g.s_id = ? AND g.shop_id = ?
           AND ISNULL(g.live_yn,'Y') = 'Y'
           AND ISNULL(g.stk_st,'N') IN ('M','Y')
    """, (h_id, s_id, shop_id))
    prod = {}
    for r in cur.fetchall():
        prod[r[0]] = {
            'gd_id': r[0], 'gd_nm': r[1], 'unit_id': r[2],
            'gd_uc': _num(r[3]), 'gd_prs_uc': _num(r[4]), 'sort_no': _num(r[5]),
            'pdt': 0.0, 'bsn': 0.0, 'mv_in': 0.0, 'mv_out': 0.0, 'waste': 0.0,
        }

    # 2) STOCK_BOOK 기간 합 (생산·이동)
    cur.execute("""
        SELECT gd_id,
               SUM(ISNULL(stk_pdt_qty,0))      AS pdt,
               SUM(ISNULL(stk_move_in_qty,0))  AS mvin,
               SUM(ISNULL(stk_move_out_qty,0)) AS mvout
          FROM stock_book WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND stk_dt >= ? AND stk_dt < DATEADD(day,1,?)
         GROUP BY gd_id
    """, (h_id, s_id, shop_id, fm, to))
    for r in cur.fetchall():
        p = prod.get(r[0])
        if p:
            p['pdt'] = _num(r[1]); p['mv_in'] = _num(r[2]); p['mv_out'] = _num(r[3])

    # 3) BSN_GD 실판매 (취소 제외)
    cur.execute("""
        SELECT bg.gd_id,
               SUM(CASE WHEN ISNULL(bg.bg_odr_st,'') <> 'D'
                         AND ISNULL(bg.live_yn,'Y') <> 'N'
                         AND ISNULL(bm.live_yn,'Y') <> 'N'
                        THEN ISNULL(bg.bg_qty,0) ELSE 0 END) AS bsn
          FROM bsn_gd bg WITH(NOLOCK)
          JOIN bsn_mst bm WITH(NOLOCK)
            ON bm.h_id=bg.h_id AND bm.s_id=bg.s_id AND bm.shop_id=bg.shop_id
           AND bm.bsn_dt=bg.bsn_dt AND bm.bsn_no=bg.bsn_no
         WHERE bg.h_id = ? AND bg.s_id = ? AND bg.shop_id = ?
           AND bg.bsn_dt >= ? AND bg.bsn_dt < DATEADD(day,1,?)
         GROUP BY bg.gd_id
    """, (h_id, s_id, shop_id, fm, to))
    for r in cur.fetchall():
        p = prod.get(r[0])
        if p:
            p['bsn'] = _num(r[1])

    # 4) STOCK_ADJUST_ENTRY 폐기 (live)
    cur.execute("""
        SELECT gd_id, SUM(ISNULL(stkae_qty,0)) AS waste
          FROM stock_adjust_entry WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND stkae_dt >= ? AND stkae_dt < DATEADD(day,1,?)
           AND ISNULL(live_yn,'Y') = 'Y'
         GROUP BY gd_id
    """, (h_id, s_id, shop_id, fm, to))
    for r in cur.fetchall():
        p = prod.get(r[0])
        if p:
            p['waste'] = _num(r[1])

    # 5) 파생값 (Python)
    out = []
    for p in prod.values():
        move_net = p['mv_in'] - p['mv_out']
        inp = p['pdt'] + move_net
        loss = round(p['pdt'] - p['bsn'] + move_net - p['waste'], 2)
        p['move_net'] = move_net
        p['input'] = round(inp, 2)
        p['loss'] = loss
        p['waste_rate'] = (p['waste'] / p['pdt']) if p['pdt'] > 0 else 0.0
        p['sold_rate'] = (p['bsn'] / inp) if inp > 0 else 0.0
        p['waste_amt'] = round(p['waste'] * p['gd_uc'], 2)   # 폐기금액 = 판매가(gd_uc) 기준
        p['loss_amt'] = round(loss * p['gd_prs_uc'], 2)      # 로스금액 = 원가 기준
        # 활동(생산·판매·폐기·이동)이 있는 상품만
        if p['pdt'] or p['bsn'] or p['waste'] or p['mv_in'] or p['mv_out']:
            out.append(p)
    out.sort(key=lambda x: x['sort_no'])
    return out


def _status(p):
    """상품 진단 상태 태그"""
    inp = p['input'] or 1
    loss_rate = p['loss'] / inp          # 양수=사라짐(누수), 음수=입력누락
    if p['loss'] < 0:
        return ('입력 점검', 'info')        # 음수 로스 = 받은 것 미등록/판매 누락
    if loss_rate > 0.08:
        return ('로스 과다', 'bad')          # 양수 로스율 과다 = 누수 의심(도난·미기록판매)
    if p['pdt'] > 0 and p['waste'] == 0 and p['sold_rate'] >= 0.97:
        return ('과소생산', 'info')          # 조기매진 후보
    if p['waste_rate'] > 0.25:
        return ('과잉생산', 'warn')
    if p['waste_rate'] > 0.15:
        return ('주의', 'warn')
    return ('양호', 'ok')


def fetch_weekday_breakdown(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    """
    기간 내 요일별(월~일) 생산·판매·폐기 수량 합계. (재고관리 상품 stk_st IN ('M','Y')만)
    반환: [{dow, pdt, bsn, waste}] × 7 (월~일)
    """
    cur = conn.cursor()
    fm = _to_dt(fm_dt); to = _to_dt(to_dt)
    agg = {i: {'pdt': 0.0, 'bsn': 0.0, 'waste': 0.0} for i in range(7)}  # 0=월..6=일

    def _bucket(rows, key):
        for r in rows:
            d = r[0]
            dd = d.date() if hasattr(d, 'date') else datetime.strptime(str(d)[:10], '%Y-%m-%d').date()
            agg[dd.weekday()][key] += _num(r[1])

    cur.execute("""
        SELECT sb.stk_dt, SUM(ISNULL(sb.stk_pdt_qty,0))
          FROM stock_book sb WITH(NOLOCK)
          JOIN goods g WITH(NOLOCK) ON g.h_id=sb.h_id AND g.s_id=sb.s_id AND g.shop_id=sb.shop_id
           AND g.gd_id=sb.gd_id AND ISNULL(g.live_yn,'Y')='Y' AND ISNULL(g.stk_st,'N') IN ('M','Y')
         WHERE sb.h_id=? AND sb.s_id=? AND sb.shop_id=? AND sb.stk_dt>=? AND sb.stk_dt<DATEADD(day,1,?)
         GROUP BY sb.stk_dt
    """, (h_id, s_id, shop_id, fm, to))
    _bucket(cur.fetchall(), 'pdt')

    cur.execute("""
        SELECT bg.bsn_dt,
               SUM(CASE WHEN ISNULL(bg.bg_odr_st,'')<>'D' AND ISNULL(bg.live_yn,'Y')<>'N'
                         AND ISNULL(bm.live_yn,'Y')<>'N' THEN ISNULL(bg.bg_qty,0) ELSE 0 END)
          FROM bsn_gd bg WITH(NOLOCK)
          JOIN bsn_mst bm WITH(NOLOCK) ON bm.h_id=bg.h_id AND bm.s_id=bg.s_id AND bm.shop_id=bg.shop_id
           AND bm.bsn_dt=bg.bsn_dt AND bm.bsn_no=bg.bsn_no
          JOIN goods g WITH(NOLOCK) ON g.h_id=bg.h_id AND g.s_id=bg.s_id AND g.shop_id=bg.shop_id
           AND g.gd_id=bg.gd_id AND ISNULL(g.live_yn,'Y')='Y' AND ISNULL(g.stk_st,'N') IN ('M','Y')
         WHERE bg.h_id=? AND bg.s_id=? AND bg.shop_id=? AND bg.bsn_dt>=? AND bg.bsn_dt<DATEADD(day,1,?)
         GROUP BY bg.bsn_dt
    """, (h_id, s_id, shop_id, fm, to))
    _bucket(cur.fetchall(), 'bsn')

    cur.execute("""
        SELECT sa.stkae_dt, SUM(ISNULL(sa.stkae_qty,0))
          FROM stock_adjust_entry sa WITH(NOLOCK)
          JOIN goods g WITH(NOLOCK) ON g.h_id=sa.h_id AND g.s_id=sa.s_id AND g.shop_id=sa.shop_id
           AND g.gd_id=sa.gd_id AND ISNULL(g.live_yn,'Y')='Y' AND ISNULL(g.stk_st,'N') IN ('M','Y')
         WHERE sa.h_id=? AND sa.s_id=? AND sa.shop_id=? AND sa.stkae_dt>=? AND sa.stkae_dt<DATEADD(day,1,?)
           AND ISNULL(sa.live_yn,'Y')='Y'
         GROUP BY sa.stkae_dt
    """, (h_id, s_id, shop_id, fm, to))
    _bucket(cur.fetchall(), 'waste')

    DOW = ['월', '화', '수', '목', '금', '토', '일']
    return [{'dow': DOW[i], 'pdt': round(agg[i]['pdt'], 1),
             'bsn': round(agg[i]['bsn'], 1), 'waste': round(agg[i]['waste'], 1)} for i in range(7)]


def fetch_waste_report(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    """
    폐기율 분석 리포트.
    반환: { kpi, weekday[], products[] }
    """
    rows = fetch_period_flow(conn, h_id, s_id, shop_id, fm_dt, to_dt)

    tot_pdt   = sum(p['pdt'] for p in rows)
    tot_bsn   = sum(p['bsn'] for p in rows)
    tot_waste = sum(p['waste'] for p in rows)
    tot_input = sum(p['input'] for p in rows)
    tot_waste_amt = sum(p['waste_amt'] for p in rows)   # 판매가 기준
    tot_loss = round(sum(p['loss'] for p in rows), 1)

    early = [p for p in rows if p['pdt'] > 0 and p['waste'] == 0 and p['sold_rate'] >= 0.97]

    kpi = {
        'waste_rate':  round(tot_waste / tot_pdt * 100, 1) if tot_pdt > 0 else 0,  # 폐기 ÷ 생산(수량)
        'waste_amt':   tot_waste_amt,          # 폐기 금액(판매가 기준, 원)
        'sold_rate':   round(tot_bsn / tot_input * 100, 1) if tot_input > 0 else 0,
        'early_sellout': len(early),
        'tot_pdt': tot_pdt, 'tot_bsn': tot_bsn, 'tot_waste': tot_waste,
        'tot_input': tot_input, 'tot_loss': tot_loss,
    }

    # 요일별 생산·판매·폐기 (시간 축)
    weekday = fetch_weekday_breakdown(conn, h_id, s_id, shop_id, fm_dt, to_dt)

    # 상세 (폐기금액=판매가 기준 내림차순 — 손실 큰 상품 우선)
    products = []
    for p in sorted(rows, key=lambda x: x['waste_amt'], reverse=True):
        label, tone = _status(p)
        products.append({
            'gd_id': p['gd_id'], 'gd_nm': p['gd_nm'],
            'pdt': p['pdt'], 'move_net': p['move_net'], 'input': p['input'],
            'bsn': p['bsn'], 'waste': p['waste'], 'loss': p['loss'],
            'waste_rate': round(p['waste_rate'] * 100, 1),
            'sold_rate': round(p['sold_rate'] * 100, 1),
            'waste_amt': p['waste_amt'],
            'status': label, 'tone': tone,
        })

    return {'kpi': kpi, 'weekday': weekday, 'products': products}


def _sign_hint(loss):
    if loss > 0:
        return '양수 · 사라짐(폐기 미입력/증발/시식 의심)'
    if loss < 0:
        return '음수 · 입력 누락(받은 것 미등록/판매 누락)'
    return '정합'


def fetch_loss_audit(conn, h_id, s_id, shop_id, fm_dt, to_dt):
    """
    재고 로스(누수) 감사 리포트 (특정 매장).
    로스 = 투입 − 판매 − 폐기 (폐기로 설명 안 되는 차이).
    반환: { kpi, products[], moves[] }
    """
    rows = fetch_period_flow(conn, h_id, s_id, shop_id, fm_dt, to_dt)

    pos = sum(p['loss'] for p in rows if p['loss'] > 0)
    neg = sum(-p['loss'] for p in rows if p['loss'] < 0)
    pos_amt = sum(p['loss_amt'] for p in rows if p['loss'] > 0)
    tot_input = sum(p['input'] for p in rows) or 1
    matched = len([p for p in rows if abs(p['loss']) < 0.001])
    total_cnt = len(rows) or 1

    # 이동 미확정 건수 (stkm_st <> 'Y')
    cur = conn.cursor()
    fm = _to_dt(fm_dt); to = _to_dt(to_dt)
    cur.execute("""
        SELECT ISNULL(SUM(CASE WHEN ISNULL(stkm_st,'N') <> 'Y' THEN 1 ELSE 0 END),0) AS pending
          FROM stock_move WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ?
           AND (shop_id = ? OR stkm_to_shop_id = ?)
           AND stkm_dt >= ? AND stkm_dt < DATEADD(day,1,?)
           AND ISNULL(live_yn,'Y') = 'Y'
    """, (h_id, s_id, shop_id, shop_id, fm, to))
    pending = _num(cur.fetchone()[0])

    kpi = {
        'loss_rate':  round((pos + neg) / tot_input * 100, 2),
        'pos_qty':    round(pos, 1),
        'pos_amt':    pos_amt,
        'neg_qty':    round(neg, 1),
        'move_pending': int(pending),
        'match_rate': round(matched / total_cnt * 100, 1),
    }

    products = []
    for p in sorted(rows, key=lambda x: abs(x['loss']), reverse=True):
        if abs(p['loss']) < 0.001:
            continue
        products.append({
            'gd_id': p['gd_id'], 'gd_nm': p['gd_nm'],
            'input': p['input'], 'bsn': p['bsn'], 'waste': p['waste'],
            'move_net': p['move_net'], 'loss': p['loss'], 'loss_amt': p['loss_amt'],
            'hint': _sign_hint(p['loss']),
            'tone': 'bad' if p['loss'] > 0 else 'info',
        })

    # 이동 내역 (출고·입고, 미확정 우선)
    cur.execute("""
        SELECT sm.stkm_dt, sm.shop_id, sm.stkm_to_shop_id, sm.gd_id,
               ISNULL(g.gd_nm, sm.gd_id) AS gd_nm,
               ISNULL(sm.stkm_qty,0) AS qty, ISNULL(sm.stkm_st,'N') AS st,
               ISNULL(fs.shop_nm, sm.shop_id) AS fm_nm,
               ISNULL(ts.shop_nm, sm.stkm_to_shop_id) AS to_nm
          FROM stock_move sm WITH(NOLOCK)
          LEFT JOIN goods g WITH(NOLOCK) ON g.h_id=sm.h_id AND g.s_id=sm.s_id AND g.shop_id=sm.shop_id AND g.gd_id=sm.gd_id
          LEFT JOIN shop fs WITH(NOLOCK) ON fs.h_id=sm.h_id AND fs.s_id=sm.s_id AND fs.shop_id=sm.shop_id
          LEFT JOIN shop ts WITH(NOLOCK) ON ts.h_id=sm.h_id AND ts.s_id=sm.s_id AND ts.shop_id=sm.stkm_to_shop_id
         WHERE sm.h_id = ? AND sm.s_id = ?
           AND (sm.shop_id = ? OR sm.stkm_to_shop_id = ?)
           AND sm.stkm_dt >= ? AND sm.stkm_dt < DATEADD(day,1,?)
           AND ISNULL(sm.live_yn,'Y') = 'Y'
         ORDER BY CASE WHEN ISNULL(sm.stkm_st,'N') <> 'Y' THEN 0 ELSE 1 END, sm.stkm_dt DESC
    """, (h_id, s_id, shop_id, shop_id, fm, to))
    cols = [d[0] for d in cur.description]
    moves = []
    for r in cur.fetchall()[:50]:
        d = {cols[i]: (_num(v) if isinstance(v, Decimal) else (v.isoformat() if hasattr(v, 'isoformat') else v)) for i, v in enumerate(r)}
        d['confirmed'] = (d.get('st') == 'Y')
        moves.append(d)

    return {'kpi': kpi, 'products': products, 'moves': moves}


# 카테고리별 안전계수 Z (마진 크고 대체 어려운 품목일수록 넉넉히)
_Z_DEFAULT = 0.5


def fetch_prep_guide(conn, h_id, s_id, shop_id, target_dt, weeks=12):
    """
    생산 준비 가이드: 대상일(target_dt)의 요일 기준 과거 N주 판매로 권장 생산량 산출.
      권장 = 요일평균 + Z×표준편차, 조기매진↑ / 폐기율↓ 보정, 로스 큰 품목은 보류.
    반환: { kpi, target_dt, dow, products[] }
    """
    import statistics
    cur = conn.cursor()
    tgt = _to_dt(target_dt)
    # 대상일 요일 (SQL Server DATEPART dw: 1=일..7=토, @@DATEFIRST 의존 → 파이썬으로 계산)
    base = datetime.strptime(tgt[:10], '%Y-%m-%d').date()
    dow = base.weekday()  # 0=월..6=일
    fm = (base - timedelta(days=weeks * 7)).isoformat()
    to = (base - timedelta(days=1)).isoformat()

    # 상품 마스터
    cur.execute("""
        SELECT g.gd_id, g.gd_nm, ISNULL(g.gd_prs_uc,0) AS cost, ISNULL(g.gd_uc,0) AS uc, ISNULL(g.sort_no,9999) AS sort_no
          FROM goods g WITH(NOLOCK)
         WHERE g.h_id=? AND g.s_id=? AND g.shop_id=?
           AND ISNULL(g.live_yn,'Y')='Y' AND ISNULL(g.stk_st,'N') IN ('M','Y')
    """, (h_id, s_id, shop_id))
    goods = {r[0]: {'gd_nm': r[1], 'cost': _num(r[2]), 'uc': _num(r[3]), 'sort_no': _num(r[4]), 'sales': []} for r in cur.fetchall()}

    # 과거 N주 일자별 실판매 (같은 요일만 파이썬에서 필터)
    cur.execute("""
        SELECT bg.gd_id, bg.bsn_dt,
               SUM(CASE WHEN ISNULL(bg.bg_odr_st,'')<>'D' AND ISNULL(bg.live_yn,'Y')<>'N'
                         AND ISNULL(bm.live_yn,'Y')<>'N' THEN ISNULL(bg.bg_qty,0) ELSE 0 END) AS qty
          FROM bsn_gd bg WITH(NOLOCK)
          JOIN bsn_mst bm WITH(NOLOCK)
            ON bm.h_id=bg.h_id AND bm.s_id=bg.s_id AND bm.shop_id=bg.shop_id
           AND bm.bsn_dt=bg.bsn_dt AND bm.bsn_no=bg.bsn_no
         WHERE bg.h_id=? AND bg.s_id=? AND bg.shop_id=?
           AND bg.bsn_dt >= ? AND bg.bsn_dt < DATEADD(day,1,?)
         GROUP BY bg.gd_id, bg.bsn_dt
    """, (h_id, s_id, shop_id, fm, to))
    for r in cur.fetchall():
        g = goods.get(r[0])
        if not g:
            continue
        d = r[1]
        dd = d.date() if hasattr(d, 'date') else datetime.strptime(str(d)[:10], '%Y-%m-%d').date()
        if dd.weekday() == dow and (r[2] or 0) > 0:
            g['sales'].append(_num(r[2]))

    # 최근 실적(어제) 참고: 생산/판매/폐기/로스율 — 보정·보류 판단
    prev_flow = {p['gd_id']: p for p in fetch_period_flow(conn, h_id, s_id, shop_id, to, to)}

    DOW_KR = ['월', '화', '수', '목', '금', '토', '일']
    products = []
    tot_rec = 0
    tot_sale = 0
    hold = 0
    for gid, g in goods.items():
        vals = g['sales'][-weeks:]
        if not vals:
            continue
        mean = statistics.mean(vals)
        sd = statistics.pstdev(vals) if len(vals) > 1 else 0
        pf = prev_flow.get(gid)
        # 로스율 임계 초과 → 보류 (데이터 신뢰 불가)
        loss_rate = abs(pf['loss']) / pf['input'] if (pf and pf['input'] > 0) else 0
        # 매진/폐기 보정계수 (프론트에서 Z 편집 시 재계산용으로 boost 별도 노출)
        boost = 1.0
        adj_label, adj_tone = '', ''
        if pf and pf['pdt'] > 0 and pf['waste'] == 0 and pf['sold_rate'] >= 0.97:
            boost = 1.05; adj_label, adj_tone = '매진 +5%', 'ok'
        elif pf and pf['waste_rate'] > 0.20:
            boost = 0.90; adj_label, adj_tone = '폐기 −10%', 'warn'
        hold_flag = bool(pf and loss_rate > 0.08)
        rec = None if hold_flag else int(round((mean + _Z_DEFAULT * sd) * boost))
        if hold_flag:
            hold += 1
            adj_label, adj_tone = '로스 {:.1f}%'.format(loss_rate * 100), 'bad'
        else:
            tot_rec += rec
            tot_sale += rec * g['uc']
        products.append({
            'gd_id': gid, 'gd_nm': g['gd_nm'], 'avg': round(mean, 1), 'sd': round(sd, 1),
            'z': _Z_DEFAULT, 'boost': round(boost, 3), 'uc': g['uc'], 'cost': g['cost'],
            'rec': rec, 'hold': hold_flag, 'adj': adj_label, 'adj_tone': adj_tone,
            'prev_pdt': pf['pdt'] if pf else 0, 'prev_bsn': pf['bsn'] if pf else 0,
            'waste_rate': round((pf['waste_rate'] * 100) if pf else 0, 1),
        })
    products.sort(key=lambda x: goods.get(x['gd_id'], {}).get('sort_no', 9999))

    kpi = {
        'total_rec': tot_rec,
        'total_sale': tot_sale,   # 예상 생산판매가 (권장 × 판매가)
        'dow': DOW_KR[dow],
        'hold_cnt': hold,
        'item_cnt': len([p for p in products if not p['hold']]),
        'weeks': weeks,
    }
    return {'kpi': kpi, 'target_dt': tgt, 'dow': DOW_KR[dow], 'products': products}
