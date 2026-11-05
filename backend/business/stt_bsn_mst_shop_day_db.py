"""
stt_bsn_mst_shop_day_db.py  –  매장별 일자분석 DB 모듈 (매출분석 > 매장별 일자분석)

PB 원본: w_stt_bsn_mst_shop_day (ccBsn_stt.pbl) — 보이는 탭은 '일자별' 하나 (결제·할인 탭 PB 숨김 → 전환 안 함)
DataWindow: d_stt_bsn_mst_shop_day (crosstab)
  행 = 브랜드명·매장명·매장 개점일(ISNULL(shop_open_dt, cret_dt)), 열 = 영업일, 값 = SUM(sb_real_amt - sb_dst_amt)
  조회월 1일~말일. 브랜드 빈값 = 본사 전체 브랜드(PB 브랜드 필수 검사 주석 처리됨), 매장 'ALL' = 전체.
  운영 매장만 (shop.live_yn = 'Y'). 교차표·소계는 화면에서 만든다.

DB 부하
- PB 는 shop.s_id/shop_id = CASE ... 라 매장 'ALL'·브랜드 빈값이면 원장 PK 를 날짜로 바로 찾지 못한다.
  여기서는 브랜드별로 build_shop_seek_filter(매장 목록 IN) → (H_ID, S_ID, SHOP_ID, BSN_DT) 탐색. 결과 동일.
- STT_BSN_MST 는 (매장, 영업일) 당 1행이라 그대로 읽는다 (최대 매장 수 × 31행).
"""

import calendar
from datetime import date

import pyodbc

from common_db import build_shop_seek_filter, rows_to_dicts


def _one_brand(conn, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> list:
    frag, sp = build_shop_seek_filter(conn, h_id, s_id, shop_id, "stm.shop_id")
    cur = conn.cursor()
    cur.execute(f"""
        SELECT sub.sort_no AS sub_sort_no, sub.s_nm,
               shop.sort_no AS shop_sort_no, shop.shop_nm,
               ISNULL(shop.shop_open_dt, shop.cret_dt) AS shop_open_dt,
               stm.bsn_dt,
               stm.sb_real_amt - stm.sb_dst_amt AS sb_real_amt
          FROM stt_bsn_mst stm WITH(NOLOCK)
          JOIN shop WITH(NOLOCK)
            ON shop.h_id = stm.h_id AND shop.s_id = stm.s_id AND shop.shop_id = stm.shop_id
          JOIN subsidiary sub WITH(NOLOCK)
            ON sub.h_id = shop.h_id AND sub.s_id = shop.s_id
         WHERE stm.h_id = ? AND stm.s_id = ? {frag}
           AND stm.bsn_dt BETWEEN ? AND ?
           AND shop.live_yn = 'Y'
    """, [h_id, s_id] + sp + [fm_dt, to_dt])
    rows = rows_to_dicts(cur)
    for r in rows:
        for k in ("shop_open_dt", "bsn_dt"):
            if r.get(k):
                r[k] = str(r[k])[:10]
    return rows


def fetch_shop_day(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, ym: str) -> list:
    y, m = int(ym[:4]), int(ym[5:7])
    fm_dt = date(y, m, 1).isoformat()
    to_dt = date(y, m, calendar.monthrange(y, m)[1]).isoformat()
    if s_id:
        return _one_brand(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    cur = conn.cursor()
    cur.execute("SELECT DISTINCT s_id FROM shop WITH(NOLOCK) WHERE h_id = ? ORDER BY s_id", h_id)
    out = []
    for (sid,) in cur.fetchall():
        out += _one_brand(conn, h_id, sid, shop_id, fm_dt, to_dt)
    return out
