"""
rt_sales_mix_db.py  –  실시간 판매 분석(세일즈믹스) DB 함수
- 원장(bsn_mst / bsn_gd / bsn_crg)을 직접 집계한다. stt_* 집계 테이블은 마감 후에만 채워져 실시간이 아님.
- 매장 1곳 이상(콤마 구분 멀티선택, ALL 불가) + 단일 영업일 필수
  → 클러스터드 PK(H_ID, S_ID, SHOP_ID, BSN_DT, BSN_NO) 를 매장값별로 Seek (bsn_mst 에는 비클러스터드 인덱스가 없다)
  매장 필터는 common_db.build_shop_filter 사용 ('S001' → = ?, 'S001,S002' → IN (?,?))
- 취소 제외 규칙
    bsn_mst : live_yn='Y' AND ISNULL(B_CRG_CHG_YN,'N')<>'Y'   (dashboard_db._LIVE_FILTER 관례)
    bsn_gd  : 위 + live_yn='Y' AND bg_odr_st<>'D'
    bsn_crg : (bc.live_yn + bc.bc_crg_pt + m.live_yn) IN ('YLY','YCY','RCY')  (stt_bsn_crg_db 관례)
- 실매출 = b_real_amt - b_dst_amt (b_real_amt 에는 일반할인 미차감) / 상품 실매출 = bg_real_amt - bg_dst_amt
- 임시 테이블·CTE 미사용. 집계는 SQL GROUP BY 1회 + Python.
"""

import pyodbc
from datetime import datetime, timedelta
from decimal import Decimal

from common_db import build_shop_filter, build_shop_seek_filter  # [CCSFG 2026-10-21] 매장 ALL → 브랜드 매장 IN (원장 Seek)


# ──────────────────────────────────────────────
# 공통 변환
# ──────────────────────────────────────────────
def _conv(val):
    if val is None:
        return None
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows_to_dicts(cur) -> list:
    columns = [d[0].lower() for d in cur.description]
    return [{c: _conv(v) for c, v in zip(columns, row)} for row in cur.fetchall()]


def _fetch_dict(cur) -> dict:
    """1행 → dict (없으면 빈 dict). cur.description 은 fetchone 전에 추출."""
    columns = [d[0].lower() for d in cur.description]
    row = cur.fetchone()
    if not row:
        return {}
    return {c: _conv(v) for c, v in zip(columns, row)}


def _parse_dt(bsn_dt: str) -> datetime:
    return datetime.strptime(bsn_dt, '%Y-%m-%d')


def _yest(bsn_dt: str) -> str:
    return (_parse_dt(bsn_dt) - timedelta(days=1)).strftime('%Y-%m-%d')


# bsn_mst 별칭은 항상 m
_LIVE_FILTER = "AND m.live_yn = 'Y' AND ISNULL(m.B_CRG_CHG_YN, 'N') <> 'Y'"

# bsn_crg(bc) 유효 결제: 정상승인(YLY) + 취소승인(YCY/RCY, 금액은 음수로 상계) — stt_bsn_crg_db.fetch_crg_term 과 동일
_CRG_VALID = "(bc.live_yn + bc.bc_crg_pt + m.live_yn) IN ('YLY','YCY','RCY')"

_CRG_NM_CASE = """CASE bc.bc_st
    WHEN 'C' THEN N'현금'         WHEN 'D' THEN N'신용카드'   WHEN 'B' THEN N'수표'
    WHEN 'G' THEN N'상품권'       WHEN 'E' THEN N'식권'       WHEN 'P' THEN N'간편결제'
    WHEN 'L' THEN N'한국선불카드' WHEN 'R' THEN N'미수'       WHEN 'T' THEN N'적립금'
    WHEN 'S' THEN N'선불카드'     WHEN 'O' THEN N'온라인'     WHEN 'M' THEN N'고객포인트'
    WHEN 'K' THEN N'카카오페이'   WHEN 'Y' THEN N'T-Money'    ELSE bc.bc_st END"""

_CRG_SORT_CASE = """CASE bc.bc_st
    WHEN 'C' THEN 10  WHEN 'D' THEN 20  WHEN 'B' THEN 30  WHEN 'G' THEN 40
    WHEN 'E' THEN 50  WHEN 'M' THEN 60  WHEN 'Y' THEN 60  WHEN 'R' THEN 70
    WHEN 'P' THEN 80  WHEN 'L' THEN 85  WHEN 'T' THEN 90  WHEN 'S' THEN 110
    WHEN 'K' THEN 120 ELSE 990 END"""


# ──────────────────────────────────────────────
# 공용 소형 조회
# ──────────────────────────────────────────────
def _shop_info(cur, h_id: str, s_id: str, shop_id: str) -> dict:
    """선택 매장명 표시용 — 'A, B' / 'A, B, C 외 2개'. shop PK Seek."""
    frag, sp = build_shop_filter(shop_id, "shop_id")
    cur.execute(f"""
        SELECT shop_id, shop_nm
          FROM shop WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? {frag}
         ORDER BY sort_no, shop_nm
    """, h_id, s_id, *sp)
    rows = _rows_to_dicts(cur)
    names = [r.get('shop_nm') or r.get('shop_id') for r in rows]
    if not names:
        label = shop_id
    elif len(names) <= 3:
        label = ', '.join(names)
    else:
        label = f"{', '.join(names[:3])} 외 {len(names) - 3}개"
    return {'shop_nm': label, 'shop_cnt': len(rows)}


def fetch_mst_summary(conn: pyodbc.Connection, h_id: str, s_id: str,
                      shop_id: str, bsn_dt: str) -> dict:
    """bsn_mst 1행 요약 — 실매출·영수건수·객수 + 결제수단 컬럼 합(대조용).
    b_rcv_amt(현금 받은금액)/b_smh_amt(거스름돈)는 결제수단이 아니므로 제외."""
    frag, sp = build_shop_seek_filter(conn, h_id, s_id, shop_id, "m.shop_id")
    cur = conn.cursor()
    cur.execute(f"""
        SELECT ISNULL(SUM(m.b_real_amt - m.b_dst_amt), 0) AS real_amt,
               COUNT(*)                                   AS bill_cnt,
               ISNULL(SUM(m.b_vst_cnt), 0)                AS vst_cnt,
               ISNULL(SUM(m.b_cash_amt), 0)    AS cash,
               ISNULL(SUM(m.b_crt_amt), 0)     AS card,
               ISNULL(SUM(m.b_vcr_amt), 0)     AS vcr,
               ISNULL(SUM(m.b_tick_amt), 0)    AS tick,
               ISNULL(SUM(m.b_pnt_amt), 0)     AS pnt,
               ISNULL(SUM(m.b_oln_amt), 0)     AS oln,
               ISNULL(SUM(m.b_etc_amt), 0)     AS etc,
               ISNULL(SUM(m.b_pnt_bsn_amt), 0) AS pnt_bsn
          FROM bsn_mst m WITH(NOLOCK)
         WHERE m.h_id = ? AND m.s_id = ? {frag} AND m.bsn_dt = ?
           {_LIVE_FILTER}
    """, h_id, s_id, *sp, bsn_dt)
    row = _fetch_dict(cur)
    for k in ('real_amt', 'bill_cnt', 'vst_cnt', 'cash', 'card', 'vcr', 'tick',
              'pnt', 'oln', 'etc', 'pnt_bsn'):
        row[k] = row.get(k) or 0
    return row


# ──────────────────────────────────────────────
# 탭1: 상품 세일즈믹스
# ──────────────────────────────────────────────
def fetch_goods_mix(conn: pyodbc.Connection, h_id: str, s_id: str,
                    shop_id: str, bsn_dt: str) -> dict:
    """상품별 판매 수량/금액 (bsn_gd JOIN bsn_mst LEFT JOIN goods → 분류 3단).
    - goods 조인 매장은 shop.goods_report_st 로 결정 ('S'=매장별 마스터, 그 외=본사 'ALL'). PB d_bg_day.srd 와 동일 규칙
    - 여러 매장 선택 시 같은 상품코드는 한 행으로 합산 (상품명·분류가 매장마다 다르면 별도 행)
    - 분류(소/중/대) 뷰 집계는 프론트에서 수행"""
    frag, sp = build_shop_seek_filter(conn, h_id, s_id, shop_id, "g.shop_id")
    cur = conn.cursor()
    info = _shop_info(cur, h_id, s_id, shop_id)

    cur.execute(f"""
        SELECT g.gd_id,
               ISNULL(goods.gd_nm, N'미등록')     AS gd_nm,
               ISNULL(goods.gdmr_id, '')          AS gdmr_id,
               ISNULL(gmr.gdmr_nm, N'미분류')     AS gdmr_nm,
               ISNULL(gmr.gdmj_id, '')            AS gdmj_id,
               ISNULL(gmj.gdmj_nm, N'미분류')     AS gdmj_nm,
               ISNULL(gmj.gdh_id, '')             AS gdh_id,
               ISNULL(gh.gdh_nm, N'미분류')       AS gdh_nm,
               ISNULL(SUM(g.bg_qty), 0)                     AS qty,
               ISNULL(SUM(g.bg_amt), 0)                     AS amt,
               ISNULL(SUM(g.bg_gd_dst_amt), 0)              AS gd_dst_amt,
               ISNULL(SUM(g.bg_dst_amt), 0)                 AS dst_amt,
               ISNULL(SUM(g.bg_real_amt - g.bg_dst_amt), 0) AS real_amt,
               COUNT(DISTINCT g.bsn_no)                     AS bill_cnt
          FROM bsn_gd g WITH(NOLOCK)
          JOIN bsn_mst m WITH(NOLOCK)
            ON m.h_id = g.h_id AND m.s_id = g.s_id AND m.shop_id = g.shop_id
           AND m.bsn_dt = g.bsn_dt AND m.bsn_no = g.bsn_no
          JOIN shop sh WITH(NOLOCK)
            ON sh.h_id = g.h_id AND sh.s_id = g.s_id AND sh.shop_id = g.shop_id
          LEFT JOIN goods WITH(NOLOCK)
            ON goods.h_id = g.h_id AND goods.s_id = g.s_id
           AND goods.shop_id = (CASE ISNULL(sh.goods_report_st, 'S') WHEN 'S' THEN g.shop_id ELSE 'ALL' END)
           AND goods.gd_id = g.gd_id
          LEFT JOIN goods_minor gmr WITH(NOLOCK)
            ON gmr.h_id = goods.h_id AND gmr.s_id = goods.s_id
           AND gmr.shop_id = goods.shop_id AND gmr.gdmr_id = goods.gdmr_id
          LEFT JOIN goods_major gmj WITH(NOLOCK)
            ON gmj.h_id = gmr.h_id AND gmj.s_id = gmr.s_id
           AND gmj.shop_id = gmr.shop_id AND gmj.gdmj_id = gmr.gdmj_id
          LEFT JOIN goods_higher gh WITH(NOLOCK)
            ON gh.h_id = gmj.h_id AND gh.s_id = gmj.s_id
           AND gh.shop_id = gmj.shop_id AND gh.gdh_id = gmj.gdh_id
         WHERE g.h_id = ? AND g.s_id = ? {frag} AND g.bsn_dt = ?
           AND g.live_yn = 'Y' AND g.bg_odr_st <> 'D'
           {_LIVE_FILTER}
         GROUP BY g.gd_id,
                  ISNULL(goods.gd_nm, N'미등록'),
                  ISNULL(goods.gdmr_id, ''), ISNULL(gmr.gdmr_nm, N'미분류'),
                  ISNULL(gmr.gdmj_id, ''),   ISNULL(gmj.gdmj_nm, N'미분류'),
                  ISNULL(gmj.gdh_id, ''),    ISNULL(gh.gdh_nm, N'미분류')
         ORDER BY real_amt DESC, qty DESC
    """, h_id, s_id, *sp, bsn_dt)
    rows = _rows_to_dicts(cur)

    mst = fetch_mst_summary(conn, h_id, s_id, shop_id, bsn_dt)
    base_cnt = mst['vst_cnt'] if mst['vst_cnt'] > 0 else mst['bill_cnt']
    summary = {
        'real_amt':    mst['real_amt'],
        'bill_cnt':    mst['bill_cnt'],
        'vst_cnt':     mst['vst_cnt'],
        'atv':         round(mst['real_amt'] / base_cnt) if base_cnt else 0,
        'qty':         sum(r['qty'] for r in rows),
        'gd_cnt':      len(rows),
        'gd_real_amt': sum(r['real_amt'] for r in rows),
    }
    return {'bsn_dt': bsn_dt, 'shop_nm': info['shop_nm'], 'shop_cnt': info['shop_cnt'],
            'summary': summary, 'rows': rows}


# ──────────────────────────────────────────────
# 탭2: 결제수단 믹스
# ──────────────────────────────────────────────
def fetch_payment_mix(conn: pyodbc.Connection, h_id: str, s_id: str,
                      shop_id: str, bsn_dt: str) -> dict:
    """결제수단별 금액/건수 (bsn_crg 기준).
    - 파생테이블 안에 PK 조건(h_id/s_id/shop_id/bsn_dt)을 두어 bsn_crg Seek 후 조인
    - 코드 정규화: P+ACQ_ID='KK'→K(카카오페이), P+BC_OTD_ID='PAYPRO'→D(카드), P+LOOPCARD→L (stt_bsn_crg_db 동일)
    - amt = 유효(정상+취소승인 상계) 합, cnt = 정상승인 건수, ccl_* = 취소승인 참고값
    """
    frag_in, sp_in = build_shop_seek_filter(conn, h_id, s_id, shop_id, "shop_id")     # 파생테이블 안 (별칭 없음)
    frag_m,  sp_m  = build_shop_seek_filter(conn, h_id, s_id, shop_id, "m.shop_id")   # 외부 bsn_mst
    cur = conn.cursor()
    info = _shop_info(cur, h_id, s_id, shop_id)

    cur.execute(f"""
        SELECT bc.bc_st,
               {_CRG_NM_CASE}   AS bc_nm,
               {_CRG_SORT_CASE} AS sort_no,
               ISNULL(SUM(CASE WHEN {_CRG_VALID} THEN bc.bc_amt ELSE 0 END), 0)                AS amt,
               ISNULL(SUM(CASE WHEN {_CRG_VALID} AND bc.bc_crg_pt = 'L' THEN 1 ELSE 0 END), 0) AS cnt,
               COUNT(DISTINCT CASE WHEN {_CRG_VALID} THEN bc.shop_id + '|' + CAST(bc.bsn_no AS VARCHAR(20)) END) AS bill_cnt,
               ISNULL(SUM(CASE WHEN bc.bc_crg_pt = 'C' THEN bc.bc_amt ELSE 0 END), 0)           AS ccl_amt,
               ISNULL(SUM(CASE WHEN bc.bc_crg_pt = 'C' THEN 1 ELSE 0 END), 0)                   AS ccl_cnt
          FROM bsn_mst m WITH(NOLOCK)
          JOIN (SELECT h_id, s_id, shop_id, bsn_dt, bsn_no, bc_crg_pt, live_yn, bc_amt,
                       CASE WHEN bc_st = 'P' AND acq_id = 'KK'                      THEN 'K'
                            WHEN bc_st = 'P' AND bc_otd_id = 'PAYPRO'               THEN 'D'
                            WHEN bc_st = 'P' AND ISNULL(bc_otd_id, '') = 'LOOPCARD' THEN 'L'
                            ELSE bc_st END AS bc_st
                  FROM bsn_crg WITH(NOLOCK)
                 WHERE h_id = ? AND s_id = ? {frag_in} AND bsn_dt = ?) bc
            ON m.h_id = bc.h_id AND m.s_id = bc.s_id AND m.shop_id = bc.shop_id
           AND m.bsn_dt = bc.bsn_dt AND m.bsn_no = bc.bsn_no
         WHERE m.h_id = ? AND m.s_id = ? {frag_m} AND m.bsn_dt = ?
           AND ISNULL(m.B_CRG_CHG_YN, 'N') <> 'Y'
         GROUP BY bc.bc_st
         ORDER BY sort_no, bc.bc_st
    """, h_id, s_id, *sp_in, bsn_dt, h_id, s_id, *sp_m, bsn_dt)   # 파생 → 외부 순서
    rows = [r for r in _rows_to_dicts(cur) if r['amt'] or r['cnt'] or r['ccl_cnt']]

    mst = fetch_mst_summary(conn, h_id, s_id, shop_id, bsn_dt)
    crg_amt = sum(r['amt'] for r in rows)
    summary = {
        'crg_amt':  crg_amt,
        'crg_cnt':  sum(r['cnt'] for r in rows),
        'bill_cnt': mst['bill_cnt'],
        'real_amt': mst['real_amt'],
        'diff_amt': mst['real_amt'] - crg_amt,
        'mst_pay':  {k: mst[k] for k in ('cash', 'card', 'vcr', 'tick', 'pnt', 'oln', 'etc', 'pnt_bsn')},
    }
    return {'bsn_dt': bsn_dt, 'shop_nm': info['shop_nm'], 'shop_cnt': info['shop_cnt'],
            'summary': summary, 'rows': rows}


# ──────────────────────────────────────────────
# 탭3: 시간대별 (오늘 vs 어제)
# ──────────────────────────────────────────────
def _hourly_sql(frag: str) -> str:
    """시간 버킷 = 영업일 0시 기준 경과 시간. 같은 날은 0~23, 영업일 익일 새벽 결제는 24+ (프론트 "익일 N시")"""
    return f"""
        SELECT DATEDIFF(HOUR, m.bsn_dt, COALESCE(m.b_crg_dt, m.b_odr_dt)) AS hr,
               ISNULL(SUM(m.b_real_amt - m.b_dst_amt), 0)                  AS real_amt,
               COUNT(*)                                                    AS bill_cnt,
               ISNULL(SUM(m.b_vst_cnt), 0)                                 AS vst_cnt
          FROM bsn_mst m WITH(NOLOCK)
         WHERE m.h_id = ? AND m.s_id = ? {frag} AND m.bsn_dt = ?
           {_LIVE_FILTER}
         GROUP BY DATEDIFF(HOUR, m.bsn_dt, COALESCE(m.b_crg_dt, m.b_odr_dt))
         ORDER BY hr
    """


def _normalize_hours(rows: list) -> list:
    """hr NULL/음수 → 0 으로 접고 같은 버킷 합산."""
    merged = {}
    for r in rows:
        hr = r.get('hr')
        hr = 0 if hr is None or hr < 0 else int(hr)
        b = merged.setdefault(hr, {'hr': hr, 'real_amt': 0, 'bill_cnt': 0, 'vst_cnt': 0})
        b['real_amt'] += r.get('real_amt') or 0
        b['bill_cnt'] += r.get('bill_cnt') or 0
        b['vst_cnt']  += r.get('vst_cnt') or 0
    return [merged[k] for k in sorted(merged)]


def fetch_hourly_compare(conn: pyodbc.Connection, h_id: str, s_id: str,
                         shop_id: str, bsn_dt: str) -> dict:
    """시간대별 실매출/영수건수/객수 — 선택일 vs 전일 (선택 매장 합산).
    - 같은 SQL 을 bsn_dt 단일값으로 2회 실행(각각 PK Seek)
    - 선택일이 오늘이면 전일 '동시간대 누적'을 추가 조회 (dashboard_db.fetch_dash_today_summary_live 패턴)
    """
    dt = _parse_dt(bsn_dt)
    yest_dt = _yest(bsn_dt)
    now = datetime.now()
    is_today = (dt.date() == now.date())

    frag, sp = build_shop_seek_filter(conn, h_id, s_id, shop_id, "m.shop_id")
    sql = _hourly_sql(frag)
    cur = conn.cursor()
    info = _shop_info(cur, h_id, s_id, shop_id)

    cur.execute(sql, h_id, s_id, *sp, bsn_dt)
    today = _normalize_hours(_rows_to_dicts(cur))
    cur.execute(sql, h_id, s_id, *sp, yest_dt)
    yest = _normalize_hours(_rows_to_dicts(cur))

    def _tot(rows):
        return (sum(r['real_amt'] for r in rows),
                sum(r['bill_cnt'] for r in rows),
                sum(r['vst_cnt'] for r in rows))

    t_amt, t_cnt, t_vst = _tot(today)
    y_amt, y_cnt, y_vst = _tot(yest)

    if is_today:
        now_cut = now - timedelta(days=1)            # 어제 같은 시각 (자정 넘김도 자연 처리)
        cur.execute(f"""
            SELECT ISNULL(SUM(m.b_real_amt - m.b_dst_amt), 0) AS yest_cut_amt,
                   COUNT(*)                                   AS yest_cut_cnt,
                   ISNULL(SUM(m.b_vst_cnt), 0)                AS yest_cut_vst
              FROM bsn_mst m WITH(NOLOCK)
             WHERE m.h_id = ? AND m.s_id = ? {frag} AND m.bsn_dt = ?
               AND COALESCE(m.b_crg_dt, m.b_odr_dt) <= ?
               {_LIVE_FILTER}
        """, h_id, s_id, *sp, yest_dt, now_cut)
        cut_row = _fetch_dict(cur)
        cut = {
            'yest_cut_amt': cut_row.get('yest_cut_amt') or 0,
            'yest_cut_cnt': cut_row.get('yest_cut_cnt') or 0,
            'yest_cut_vst': cut_row.get('yest_cut_vst') or 0,
        }
        cut_hour = now.hour
    else:
        cut = {'yest_cut_amt': y_amt, 'yest_cut_cnt': y_cnt, 'yest_cut_vst': y_vst}
        cut_hour = None

    return {
        'bsn_dt':   bsn_dt,
        'yest_dt':  yest_dt,
        'shop_nm':  info['shop_nm'],
        'shop_cnt': info['shop_cnt'],
        'cut': {'is_today': is_today, 'now_time': now.strftime('%H:%M:%S'), 'cut_hour': cut_hour},
        'today': today,
        'yest':  yest,
        'summary': {
            'today_amt': t_amt, 'today_cnt': t_cnt, 'today_vst': t_vst,
            **cut,
            'yest_total_amt': y_amt, 'yest_total_cnt': y_cnt, 'yest_total_vst': y_vst,
        },
    }


# ──────────────────────────────────────────────
# 탭4: 테이블 현황 (실시간 좌석 점유)
# ──────────────────────────────────────────────
# STABLE 은 매장 POS(CubeStation)가 5분마다 덮어쓰는 "현재 상태" 표다. 이력이 없으므로
# 지금 이 순간만 볼 수 있고, 매출 3개 탭과 달리 영업일과 무관하다.
#
# 점유 판정 — CubeStation stable_board_db._fetch_seats / qr_pos_register 와 같은 규칙
#   STB_USE_YN='Y'                     → 사용중
#   STB_USE_YN='Y' AND STB_CRG_YN='Y'  → 결제완료(정리 대기). 자리는 아직 차 있다
#   그 외                              → 공석
#   STB_DP_SPC_YN='Y'                  → 벽/입구/주방 같은 장식 칸. 그림에만 남기고 집계 제외
#
# 좌표(STB_X/Y/W/H/STB_SHAPE)와 좌석수(STB_CS_CNT)는
# db_scripts/stable_realtime_alter.sql 로 추가하는 컬럼이다. 비어 있어도 화면은 동작한다 —
# 프론트가 분류의 가로 칸수(STBMR_WDT_ROW)를 보고 격자로 그린다.

_UNCLASSIFIED = ''   # 분류 정보를 찾지 못한 좌석을 담는 가상 분류 ID


def fetch_table_enabled_shops(conn: pyodbc.Connection, h_id: str, s_id: str,
                              shop_id: str) -> list:
    """선택한 매장 중 실시간 테이블 현황을 켠 곳만 반환 — [테이블] 탭 노출 판단용.

    SHOP_STB_TRN_YN 이 NULL 이면 비교 결과가 unknown 이라 자연히 빠진다(= 사용 안 함).
    """
    frag, sp = build_shop_filter(shop_id, "shop_id")
    cur = conn.cursor()
    cur.execute(f"""
        SELECT shop_id, shop_nm
          FROM shop WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? {frag}
           AND shop_stb_trn_yn = 'Y'
         ORDER BY sort_no, shop_nm
    """, h_id, s_id, *sp)
    return _rows_to_dicts(cur)


def _fetch_table_minors(cur, h_id: str, s_id: str, shop_id: str) -> list:
    """매장 테이블분류 — 살아있는 전부(숨김 포함). 숨김 여부는 dp_yn 으로 구분한다."""
    cur.execute("""
        SELECT stbmr_id,
               stbmr_nm,
               ISNULL(stbmr_st, '')       AS stbmr_st,
               ISNULL(stbmr_dp_yn, 'Y')   AS dp_yn,
               ISNULL(stbmr_wdt_row, 0)   AS wdt_row,
               stbmr_dp_color             AS dp_color,
               ISNULL(sort_no, 0)         AS sort_no
          FROM stable_minor WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
           AND ISNULL(live_yn, 'Y') = 'Y'
         ORDER BY sort_no, stbmr_nm, stbmr_id
    """, h_id, s_id, shop_id)
    return _rows_to_dicts(cur)


def _fetch_seats(cur, h_id: str, s_id: str, shop_id: str) -> list:
    """매장 좌석 현재 상태. 분류는 LEFT JOIN — 분류가 아직 안 내려온 좌석도 잃지 않는다.

    색상은 좌석 지정색 우선, 없으면 분류 색상 상속(PB/CDPOS 보드와 동일).
    경과분은 DB 시각 기준으로 SQL 에서 계산한다.
    """
    cur.execute("""
        SELECT s.stb_id,
               s.stbmr_id,
               s.stb_nm,
               ISNULL(s.sort_no, 0)                                AS sort_no,
               ISNULL(s.stb_dp_spc_yn, 'N')                        AS spc_yn,
               ISNULL(s.stb_use_yn, 'N')                           AS use_yn,
               ISNULL(s.stb_crg_yn, 'N')                           AS crg_yn,
               ISNULL(s.bsn_no, 0)                                 AS bsn_no,
               s.bsn_dt                                            AS bsn_dt,
               ISNULL(s.stb_bsn_amt, 0)                            AS amt,
               ISNULL(s.stb_vst_cnt, 0)                            AS vst_cnt,
               ISNULL(s.stb_cs_cnt, 0)                             AS cs_cnt,
               ISNULL(s.stb_suser_nm, '')                          AS suser_nm,
               ISNULL(s.stb_cs_nm, '')                             AS cs_nm,
               ISNULL(s.stb_use_pos_nm, '')                        AS use_pos_nm,
               ISNULL(s.stb_mts_yn, 'N')                           AS mts_yn,
               ISNULL(s.stb_mts_bs_stb, '')                        AS mts_bs_stb,
               ISNULL(s.stb_odr_gd_nm, '')                         AS gd_nm,
               ISNULL(s.stb_odr_add_gd_nm, '')                     AS add_gd_nm,
               ISNULL(s.stb_memo, '')                              AS memo,
               s.stb_odr_fm_tm                                     AS odr_fm_tm,
               s.stb_odr_to_tm                                     AS odr_to_tm,
               CASE WHEN s.stb_odr_fm_tm IS NULL THEN NULL
                    ELSE DATEDIFF(MINUTE, s.stb_odr_fm_tm, GETDATE()) END AS elapsed_min,
               ISNULL(s.stb_room_yn, 'N')                          AS room_yn,
               s.stb_x                                             AS x,
               s.stb_y                                             AS y,
               s.stb_w                                             AS w,
               s.stb_h                                             AS h,
               ISNULL(s.stb_shape, '')                             AS shape,
               ISNULL(s.stb_dp_color,      sm.stbmr_dp_color)      AS dp_color,
               ISNULL(s.stb_dp_color_text, sm.stbmr_dp_color_text) AS dp_color_text
          FROM stable s WITH(NOLOCK)
          LEFT JOIN stable_minor sm WITH(NOLOCK)
                 ON sm.h_id     = s.h_id
                AND sm.s_id     = s.s_id
                AND sm.shop_id  = s.shop_id
                AND sm.stbmr_id = s.stbmr_id
         WHERE s.h_id = ? AND s.s_id = ? AND s.shop_id = ?
           AND s.live_yn = 'Y'
         ORDER BY ISNULL(sm.sort_no, 9999), sm.stbmr_nm, s.sort_no, s.stb_nm, s.stb_id
    """, h_id, s_id, shop_id)
    return _rows_to_dicts(cur)


def fetch_table_status(conn: pyodbc.Connection, h_id: str, s_id: str,
                       shop_id: str) -> dict:
    """매장 1곳의 테이블 현재 현황.

    매장이 실시간 테이블 현황을 켜지 않았으면 {'enabled': False} 로 바로 돌려보낸다.
    """
    cur = conn.cursor()

    # ── 매장 사용 여부 ──
    cur.execute("""
        SELECT shop_nm, ISNULL(shop_stb_trn_yn, 'N') AS trn_yn
          FROM shop WITH(NOLOCK)
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """, h_id, s_id, shop_id)
    shop = _fetch_dict(cur)
    if not shop:
        return {'enabled': False, 'reason': 'no_shop', 'shop_id': shop_id, 'shop_nm': shop_id}
    shop_nm = shop.get('shop_nm') or shop_id
    if (shop.get('trn_yn') or 'N') != 'Y':
        return {'enabled': False, 'reason': 'off', 'shop_id': shop_id, 'shop_nm': shop_nm}

    all_minors = _fetch_table_minors(cur, h_id, s_id, shop_id)
    seats      = _fetch_seats(cur, h_id, s_id, shop_id)

    # 숨김 분류(STBMR_DP_YN='N')의 좌석은 POS 보드와 마찬가지로 보여주지 않는다.
    hidden_ids = {m['stbmr_id'] for m in all_minors if m.get('dp_yn') == 'N'}
    known_ids  = {m['stbmr_id'] for m in all_minors}
    minors     = [{k: v for k, v in m.items() if k != 'dp_yn'}
                  for m in all_minors if m.get('dp_yn') != 'N']
    seats      = [r for r in seats if r.get('stbmr_id') not in hidden_ids]

    # 분류가 아직 안 내려온 좌석은 가상 분류로 모은다 (잃어버리지 않게).
    has_unclassified = False
    for r in seats:
        if r.get('stbmr_id') not in known_ids:
            r['stbmr_id'] = _UNCLASSIFIED
            has_unclassified = True
    if has_unclassified:
        minors.append({'stbmr_id': _UNCLASSIFIED, 'stbmr_nm': '미분류', 'stbmr_st': '',
                       'wdt_row': 0, 'dp_color': None, 'sort_no': 9999})

    # ── 상태 부여 + 요약 ──
    total = occupied = paid = 0
    vst_cnt = 0
    open_amt = 0.0
    elapsed_sum = elapsed_n = 0

    for r in seats:
        el = r.get('elapsed_min')
        if el is not None and el < 0:      # POS·센터 시계 차이로 음수가 나올 수 있다
            el = 0
            r['elapsed_min'] = 0

        if (r.get('spc_yn') or 'N') == 'Y':
            r['state'] = 'fixture'          # 벽·입구 등 장식 칸 — 집계 제외
            continue

        total += 1
        if (r.get('use_yn') or 'N') == 'Y':
            is_paid = (r.get('crg_yn') or 'N') == 'Y'
            r['state'] = 'paid' if is_paid else 'used'
            occupied += 1
            vst_cnt += int(r.get('vst_cnt') or 0)
            if is_paid:
                paid += 1
            else:
                open_amt += float(r.get('amt') or 0)
            if el is not None:
                elapsed_sum += el
                elapsed_n += 1
        else:
            r['state'] = 'free'

    summary = {
        'total':      total,
        'occupied':   occupied,
        'paid':       paid,                        # 결제완료(정리 대기) — occupied 에 포함
        'free':       total - occupied,
        'occupy_pct': round(occupied / total * 100, 1) if total else 0,
        'vst_cnt':    vst_cnt,
        'open_amt':   int(open_amt),               # 아직 결제되지 않은 체류 매출
        'avg_stay':   round(elapsed_sum / elapsed_n) if elapsed_n else 0,
    }

    return {'enabled': True, 'shop_id': shop_id, 'shop_nm': shop_nm,
            'minors': minors, 'seats': seats, 'summary': summary}
