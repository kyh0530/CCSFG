"""
푸드코트마감 조회 - DB 함수
화면명: FoodcourtSttRtv (기타관리 - 푸드코트마감 조회)
PB 원본: w_foodcourt_stt_rtv
  - 탭1: d_foodcourt_gdmj_day_stt_rtv (크로스탭: 날짜 × 대분류 → 실매출)
"""
import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal
from collections import OrderedDict


def _clean_val(val):
    """DB 값 정리 (datetime → isoformat, Decimal → int/float)"""
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    if isinstance(val, str):
        return val.strip()
    return val


# ─────────────────────────────────────────────
# 탭1: 결산 현황 - 크로스탭 (d_foodcourt_gdmj_day_stt_rtv)
# 행: bsn_dt(날짜), 열: gdmj_nm(대분류명), 값: SUM(bg_real_amt)
# ─────────────────────────────────────────────
def fetch_foodcourt_gdmj_day_stt(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: str, to_dt: str,
):
    """푸드코트 결산 현황 (크로스탭) 조회
    Returns: { "columns": [...], "data": [...] }
    """
    cur = conn.cursor()

    sql = """
        SELECT bsn_dt AS tm,
               ISNULL(goods_major.gdmj_id, '') AS gdmj_id,
               ISNULL(goods_major.gdmj_nm, '') AS gdmj_nm,
               SUM(bsn_gd.BG_QTY) AS bg_qty,
               SUM(bsn_gd.BG_AMT) AS bg_amt,
               SUM(bsn_gd.BG_GD_DST_AMT) + SUM(bsn_gd.BG_DST_AMT) AS bg_gd_dst_amt,
               CASE WHEN bsn_dt > '2024-01-02' AND shop.s_id = 'ELPT'
                    THEN ROUND(SUM(bsn_gd.BG_REAL_AMT) * 0.8, -2)
                    ELSE SUM(bsn_gd.BG_REAL_AMT)
               END AS bg_real_amt
          FROM shop WITH(NOLOCK)
          JOIN bsn_gd WITH(NOLOCK)
            ON shop.h_id = bsn_gd.h_id
           AND shop.s_id = bsn_gd.s_id
           AND shop.shop_id = bsn_gd.shop_id
          LEFT OUTER JOIN goods WITH(NOLOCK)
            ON goods.h_id = shop.h_id
           AND goods.s_id = shop.s_id
           AND goods.shop_id = CASE ISNULL(dn_goods, 'S')
                                    WHEN 'S' THEN shop.shop_id
                                    ELSE 'ALL' END
           AND bsn_gd.gd_id = goods.gd_id
          LEFT OUTER JOIN goods_minor WITH(NOLOCK)
            ON goods_minor.h_id = goods.h_id
           AND goods_minor.s_id = goods.s_id
           AND goods_minor.shop_id = goods.shop_id
           AND goods_minor.gdmr_id = goods.gdmr_id
          LEFT OUTER JOIN goods_major WITH(NOLOCK)
            ON goods_minor.h_id = goods_major.h_id
           AND goods_minor.s_id = goods_major.s_id
           AND goods_minor.shop_id = goods_major.shop_id
           AND goods_minor.gdmj_id = goods_major.gdmj_id
         WHERE bsn_gd.h_id = ?
           AND bsn_gd.s_id = ?
           AND bsn_gd.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN bsn_gd.shop_id ELSE ? END
           AND bsn_gd.bsn_dt BETWEEN ? AND ?
           AND bsn_gd.LIVE_YN = 'Y'
           AND bsn_gd.bg_odr_st <> 'D'
           AND bsn_gd.bg_amt <> 0
         GROUP BY shop.s_id, bsn_dt,
                  ISNULL(goods_major.gdmj_id, ''),
                  ISNULL(goods_major.gdmj_nm, '')
         ORDER BY bsn_dt
    """
    params = [h_id, s_id, shop_id, shop_id, fm_dt, to_dt]

    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, params))
    columns = [desc[0] for desc in cur.description]
    raw_rows = cur.fetchall()

    # ── 크로스탭 피벗 변환 ──
    # 1) 대분류명 목록 수집 (순서 유지)
    gdmj_names = OrderedDict()
    for row in raw_rows:
        d = {}
        for col, val in zip(columns, row):
            d[col] = _clean_val(val)
        nm = d.get('gdmj_nm', '') or '(미분류)'
        if nm not in gdmj_names:
            gdmj_names[nm] = True

    gdmj_list = list(gdmj_names.keys())

    # 2) 날짜별 피벗
    date_map = OrderedDict()
    for row in raw_rows:
        d = {}
        for col, val in zip(columns, row):
            d[col] = _clean_val(val)

        tm = d.get('tm', '')
        if hasattr(d.get('tm'), '__class__') and d['tm'] is not None:
            tm = str(d['tm'])
        # datetime → 날짜만
        if tm and len(str(tm)) >= 10:
            tm = str(tm)[:10]

        nm = d.get('gdmj_nm', '') or '(미분류)'
        amt = d.get('bg_real_amt', 0) or 0

        if tm not in date_map:
            date_map[tm] = {'tm': tm}
            for g in gdmj_list:
                date_map[tm][g] = 0
            date_map[tm]['total'] = 0

        date_map[tm][nm] = (date_map[tm].get(nm, 0) or 0) + amt
        date_map[tm]['total'] = (date_map[tm].get('total', 0) or 0) + amt

    data = list(date_map.values())

    # 3) 동적 컬럼 정의
    col_defs = [{'key': 'tm', 'label': '영업일자', 'width': 110, 'align': 'center'}]
    for nm in gdmj_list:
        col_defs.append({'key': nm, 'label': nm, 'width': 110, 'type': 'num'})
    col_defs.append({'key': 'total', 'label': '합계금액', 'width': 130, 'type': 'num'})

    return {'columns': col_defs, 'data': data}
