"""
marketing_campaign_db.py  –  마케팅 캠페인 빌더 DB 함수 (신규 CRM)

타깃 세그먼트(전부 customer 마스터 기반, 매장 필수):
  · birthday      생일 (이번달/이번주, cs_bir_md)
  · anniversary   기념일 이번달 (cs_1st_anr_md)
  · dormant       휴면 (cs_vst_dt > N일 미방문)
  · point_expiring 포인트 소멸 임박 (customer_points_db 재사용)
  · prepaid       선불/미선수금 잔액 보유 (cs_shop_tick_amt>0)
  · vip           고액/고빈도 (cs_bsn_amt/cs_vst_cnt 상위)
  · grade         특정 등급 (csmr_id)

동의(cs_sms_rcv_yn/cs_mail_rcv_yn)는 발송 단계에서 강제. 미리보기는 동의 통계 함께 반환.
PII(cs_nm/cs_mst_tel)는 라우터에서 마스킹.
"""

import pyodbc
from datetime import date, datetime, timedelta
from crm._crm_common import rows_to_dicts
from crm.customer_points_db import fetch_expiring_points

MAX_RECIPIENTS = 5000

_BASE_COLS = """
    c.cs_id, ISNULL(c.cs_nm,'') AS cs_nm, ISNULL(c.csmr_id,'') AS csmr_id,
    ISNULL(c.cs_mst_tel,'') AS cs_mst_tel,
    ISNULL(c.cs_sms_rcv_yn,'N') AS cs_sms_rcv_yn,
    ISNULL(c.cs_mail_rcv_yn,'N') AS cs_mail_rcv_yn,
    ISNULL(c.cs_bsn_amt,0)  AS cs_bsn_amt,
    ISNULL(c.cs_vst_cnt,0)  AS cs_vst_cnt,
    c.cs_vst_dt,
    ISNULL(c.cs_avb_pnt,0)  AS cs_avb_pnt,
    ISNULL(c.cs_shop_tick_amt,0) AS cs_shop_tick_amt,
    ISNULL(c.cs_bir_md,'')  AS cs_bir_md,
    ISNULL(c.cs_1st_anr_md,'') AS cs_1st_anr_md
"""


def fetch_segment(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                  segment: str, opts: dict) -> dict:
    """세그먼트 대상 고객 목록 + 동의 통계. 반환 {rows, total, sms_ok, mail_ok, truncated}."""
    opts = opts or {}

    # 포인트 소멸 임박은 customer_entry 기반 → 전용 함수 재사용
    if segment == 'point_expiring':
        warn = int(opts.get('warn_days', 30) or 30)
        exp = fetch_expiring_points(conn, h_id, s_id, shop_id, warn, limit=MAX_RECIPIENTS)
        rows = [{
            'cs_id': r['cs_id'], 'cs_nm': r['cs_nm'], 'csmr_id': r.get('csmr_id', ''),
            'cs_mst_tel': r['cs_mst_tel'], 'cs_sms_rcv_yn': r.get('cs_sms_rcv_yn', 'N'),
            'cs_mail_rcv_yn': 'N', 'cs_avb_pnt': r.get('avb_pnt', 0),
            'extra': f"소멸예정 {int(r['expiring_est'])}P",
        } for r in exp]
        return _wrap(rows)

    # VIP(방문기간/구매금액/방문횟수)는 bsn_mst 기간집계 → 별도 처리
    if segment == 'vip':
        return _vip_segment(conn, h_id, s_id, shop_id, opts)

    is_all = (not shop_id) or shop_id == 'ALL'
    where = ["c.h_id=?", "c.s_id=?", "ISNULL(c.live_yn,'Y')='Y'"]
    params = [h_id, s_id]
    if not is_all:                       # ALL=전체 매장(매장 조건 생략)
        where.append("c.shop_id=?"); params.append(shop_id)
    order = "ORDER BY c.cs_bsn_amt DESC"
    top = MAX_RECIPIENTS

    if segment == 'birthday':
        mmdds = _mmdd_range(opts.get('fm_dt'), opts.get('to_dt'))
        if mmdds:                        # 시작일~종료일 → 해당 MMDD
            where.append("c.cs_bir_md IN (%s)" % ','.join(['?'] * len(mmdds)))
            params += mmdds
        elif opts.get('range') == 'week':
            today = date.today()
            wk = [(today + timedelta(days=i)).strftime('%m%d') for i in range(7)]
            where.append("c.cs_bir_md IN (%s)" % ','.join(['?'] * len(wk)))
            params += wk
        else:
            where.append("SUBSTRING(ISNULL(c.cs_bir_md,''),1,2) = ?")
            params.append(date.today().strftime('%m'))
        where.append("ISNULL(c.cs_bir_md,'') <> ''")

    elif segment == 'anniversary':
        where.append("SUBSTRING(ISNULL(c.cs_1st_anr_md,''),1,2) = ?")
        params.append(date.today().strftime('%m'))
        where.append("ISNULL(c.cs_1st_anr_md,'') <> ''")

    elif segment == 'dormant':
        days = int(opts.get('days', 90) or 90)
        cutoff = (date.today() - timedelta(days=days)).isoformat()
        where.append("c.cs_vst_dt IS NOT NULL AND c.cs_vst_dt < ?")
        params.append(cutoff)
        order = "ORDER BY c.cs_vst_dt ASC"

    elif segment == 'prepaid':
        where.append("ISNULL(c.cs_shop_tick_amt,0) > 0")
        order = "ORDER BY c.cs_shop_tick_amt DESC"

    elif segment == 'grade':
        where.append("ISNULL(c.csmr_id,'') = ?")
        params.append(opts.get('csmr_id', ''))

    else:
        raise ValueError(f"알 수 없는 세그먼트: {segment}")

    sql = f"""
    SELECT TOP ({min(top, MAX_RECIPIENTS) + 1})
        {_BASE_COLS}
    FROM customer c WITH(NOLOCK)
    WHERE {' AND '.join(where)}
    {order}
    """
    cur = conn.cursor()
    cur.execute(sql, params)
    rows = rows_to_dicts(cur)
    return _wrap(rows, cap=min(top, MAX_RECIPIENTS))


def _mmdd_range(fm_dt: str, to_dt: str) -> list:
    """생일 시작일~종료일 → MMDD 집합(연 경계 처리). 최대 366일."""
    if not (fm_dt and to_dt):
        return []
    try:
        d1 = datetime.strptime(fm_dt[:10], '%Y-%m-%d').date()
        d2 = datetime.strptime(to_dt[:10], '%Y-%m-%d').date()
    except (ValueError, TypeError):
        return []
    days = (d2 - d1).days
    if days < 0:
        return []
    if days > 366:
        days = 366
    return sorted({(d1 + timedelta(days=i)).strftime('%m%d') for i in range(days + 1)})


def _vip_segment(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, opts: dict) -> dict:
    """
    VIP: 방문기간(fm_dt~to_dt) 내 bsn_mst 집계 → 구매금액·방문횟수 조건 충족 고객.
    기간 미지정 시 customer 마스터 누적값(cs_bsn_amt/cs_vst_cnt)으로 폴백.
    """
    is_all = (not shop_id) or shop_id == 'ALL'
    min_amt = int(opts.get('min_amt', 0) or 0)
    min_vst = int(opts.get('min_vst', 0) or 0)
    top = int(opts.get('vip_top', 300) or 300)
    cap = min(top, MAX_RECIPIENTS)
    fm, to = opts.get('fm_dt'), opts.get('to_dt')
    cur = conn.cursor()

    if fm and to:
        where = ["m.h_id=?", "m.s_id=?", "m.bsn_dt BETWEEN ? AND ?",
                 "m.cs_id IS NOT NULL", "m.cs_id <> ''"]
        params = [h_id, s_id, fm, to]
        if not is_all:
            where.append("m.shop_id=?"); params.append(shop_id)
        having = ["1=1"]
        hp = []
        # 구매금액 = 순매출(b_real_amt - b_dst_amt). b_real_amt 에는 주문할인이 차감돼 있지 않다.
        net_amt = "SUM(ISNULL(m.b_real_amt, 0) - ISNULL(m.b_dst_amt, 0))"
        if min_amt > 0:
            having.append(f"{net_amt} >= ?"); hp.append(min_amt)
        if min_vst > 0:
            having.append("COUNT(DISTINCT m.bsn_dt) >= ?"); hp.append(min_vst)
        sql = f"""
        SELECT TOP ({cap + 1})
            m.cs_id, ISNULL(c.cs_nm,'') AS cs_nm, ISNULL(c.csmr_id,'') AS csmr_id,
            ISNULL(c.cs_mst_tel,'') AS cs_mst_tel,
            ISNULL(c.cs_sms_rcv_yn,'N') AS cs_sms_rcv_yn,
            ISNULL(c.cs_mail_rcv_yn,'N') AS cs_mail_rcv_yn,
            {net_amt} AS amt, COUNT(DISTINCT m.bsn_dt) AS vst
        FROM bsn_mst m WITH(NOLOCK)
        JOIN customer c WITH(NOLOCK) ON c.h_id=m.h_id AND c.cs_id=m.cs_id
        WHERE {' AND '.join(where)}
        GROUP BY m.cs_id, c.cs_nm, c.csmr_id, c.cs_mst_tel, c.cs_sms_rcv_yn, c.cs_mail_rcv_yn
        HAVING {' AND '.join(having)}
        ORDER BY amt DESC
        """
        cur.execute(sql, params + hp)
        rows = rows_to_dicts(cur)
        for r in rows:
            r['extra'] = f"{int(r.get('amt') or 0):,}원 / {int(r.get('vst') or 0)}회"
        return _wrap(rows, cap=cap)

    # 폴백: 마스터 누적값
    where = ["c.h_id=?", "c.s_id=?", "ISNULL(c.live_yn,'Y')='Y'"]
    params = [h_id, s_id]
    if not is_all:
        where.append("c.shop_id=?"); params.append(shop_id)
    if min_amt > 0:
        where.append("ISNULL(c.cs_bsn_amt,0) >= ?"); params.append(min_amt)
    if min_vst > 0:
        where.append("ISNULL(c.cs_vst_cnt,0) >= ?"); params.append(min_vst)
    sql = f"""
    SELECT TOP ({cap + 1}) {_BASE_COLS}
    FROM customer c WITH(NOLOCK)
    WHERE {' AND '.join(where)}
    ORDER BY c.cs_bsn_amt DESC
    """
    cur.execute(sql, params)
    rows = rows_to_dicts(cur)
    for r in rows:
        r['extra'] = f"누적 {int(r.get('cs_bsn_amt') or 0):,}원 / {int(r.get('cs_vst_cnt') or 0)}회"
    return _wrap(rows, cap=cap)


def _wrap(rows: list, cap: int = MAX_RECIPIENTS) -> dict:
    truncated = len(rows) > cap
    if truncated:
        rows = rows[:cap]
    sms_ok = sum(1 for r in rows if (r.get('cs_sms_rcv_yn') == 'Y') and (r.get('cs_mst_tel') or '').strip())
    mail_ok = sum(1 for r in rows if r.get('cs_mail_rcv_yn') == 'Y')
    return {
        'rows': rows,
        'total': len(rows),
        'sms_ok': sms_ok,
        'mail_ok': mail_ok,
        'truncated': truncated,
    }


def _num(v):
    try:
        return int(v)
    except (ValueError, TypeError):
        return None


def fetch_filter_customers(conn: pyodbc.Connection, h_id: str, s_id: str,
                           shop_id: str, opts: dict) -> dict:
    """
    복합 조건(모두 AND, 전부 선택) 고객 검색 — 쿠폰 발행용 '조건검색'.
    PB w_customer_select_pop 조건을 따름(전부 customer 마스터, 범위 from~to).
    opts(모두 선택·비우면 무시):
      kw_nm(고객명), kw_tel(전화), status(A/Y/N 가입유형), csmr_id(등급),
      bir_fm/bir_to(생일기간), anr_fm/anr_to(기념일기간),
      join_fm/join_to(가입일기간), vst_fm/vst_to(방문일기간),
      amt_fm/amt_to(누적구매범위), cnt_fm/cnt_to(방문횟수범위), pnt_fm/pnt_to(가용포인트범위),
      consent_only(bool SMS수신동의)
    """
    opts = opts or {}
    is_all = (not shop_id) or shop_id == 'ALL'
    where = ["c.h_id=?", "c.s_id=?"]
    params = [h_id, s_id]
    if not is_all:
        where.append("c.shop_id=?"); params.append(shop_id)

    # 가입유형: A=전체 / Y=가입(live) / N=탈퇴
    st = (opts.get('status') or 'A').upper()
    if st == 'Y':
        where.append("ISNULL(c.live_yn,'Y')='Y'")
    elif st == 'N':
        where.append("ISNULL(c.live_yn,'Y')='N'")

    if opts.get('kw_nm'):
        where.append("c.cs_nm LIKE '%' + ? + '%'"); params.append(opts['kw_nm'])
    if opts.get('kw_tel'):
        digits = ''.join(ch for ch in str(opts['kw_tel']) if ch.isdigit())
        if digits:
            where.append("REPLACE(ISNULL(c.cs_mst_tel,''),'-','') LIKE '%' + ? + '%'"); params.append(digits)
    if opts.get('csmr_id'):
        where.append("ISNULL(c.csmr_id,'')=?"); params.append(opts['csmr_id'])

    # 생일·기념일: MMDD 집합
    bir = _mmdd_range(opts.get('bir_fm'), opts.get('bir_to'))
    if bir:
        where.append("c.cs_bir_md IN (%s)" % ','.join(['?'] * len(bir))); params += bir
        where.append("ISNULL(c.cs_bir_md,'') <> ''")
    anr = _mmdd_range(opts.get('anr_fm'), opts.get('anr_to'))
    if anr:
        where.append("c.cs_1st_anr_md IN (%s)" % ','.join(['?'] * len(anr))); params += anr
        where.append("ISNULL(c.cs_1st_anr_md,'') <> ''")

    # 가입일·방문일: 날짜 범위
    if opts.get('join_fm') and opts.get('join_to'):
        where.append("c.cs_bsn_fm_dt >= ? AND c.cs_bsn_fm_dt < DATEADD(DAY,1,?)")
        params += [opts['join_fm'], opts['join_to']]
    if opts.get('vst_fm') and opts.get('vst_to'):
        where.append("c.cs_vst_dt >= ? AND c.cs_vst_dt < DATEADD(DAY,1,?)")
        params += [opts['vst_fm'], opts['vst_to']]

    # 누적구매·방문횟수·가용포인트: 숫자 범위(from~to)
    for col, fm, to in (('cs_bsn_amt', 'amt_fm', 'amt_to'),
                        ('cs_vst_cnt', 'cnt_fm', 'cnt_to'),
                        ('cs_avb_pnt', 'pnt_fm', 'pnt_to')):
        nf, nt = _num(opts.get(fm)), _num(opts.get(to))
        if nf is not None:
            where.append(f"ISNULL(c.{col},0) >= ?"); params.append(nf)
        if nt is not None:
            where.append(f"ISNULL(c.{col},0) <= ?"); params.append(nt)

    if opts.get('consent_only'):
        where.append("ISNULL(c.cs_sms_rcv_yn,'N') = 'Y'")

    sql = f"""
    SELECT TOP ({MAX_RECIPIENTS + 1}) {_BASE_COLS}
    FROM customer c WITH(NOLOCK)
    WHERE {' AND '.join(where)}
    ORDER BY c.cs_bsn_amt DESC
    """
    cur = conn.cursor()
    cur.execute(sql, params)
    return _wrap(rows_to_dicts(cur))
