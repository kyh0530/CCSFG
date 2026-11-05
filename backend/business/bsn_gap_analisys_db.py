"""
bsn_gap_analisys_db.py  –  마감&실시간 차이 분석 DB 모듈 (매출분석 > 마감&실시간 차이 분석)

PB 원본: w_bsn_gap_analisys (ccBsn_stt.pbl) — 보이는 탭은 '마감, 실시간 차이 분석' 하나 (탭2~4 PB 숨김 → 전환 안 함)
DataWindow: d_bsn_gap_analisys
  매장·판매일자별 영수증 원장 합계 SUM(BSN_MST.B_REAL_AMT)(영수 총 금액) 와 마감 STT_BSN_MST.SB_REAL_AMT(마감 금액)가
  다른 날만 보여 준다. 차액 = 마감 금액 - 영수 총 금액.
  브랜드 빈값('') = 본사 전체 브랜드, 매장 'ALL' = 전체 (PB 그대로)

DB 부하
- PB 는 두 테이블을 조인한 뒤 GROUP BY/HAVING. 여기서는 원장을 (매장, 일자)로 먼저 합산한 뒤 마감과 비교 → 결과 동일, 조인 행 수 감소
- 원장 PK (H_ID, S_ID, SHOP_ID, BSN_DT) 탐색을 위해 매장 목록 IN (build_shop_seek_filter).
  브랜드 빈값이면 브랜드별로 나눠 같은 방식으로 조회한 뒤 합친다.
"""

import pyodbc

from common_db import brand_ids_for_seek, build_shop_seek_filter, rows_to_dicts


def _one_brand(conn, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> list:
    frag, sp = build_shop_seek_filter(conn, h_id, s_id, shop_id, "m.shop_id")
    cur = conn.cursor()
    cur.execute(f"""
        SELECT shop.h_id, shop.s_id, shop.shop_id, shop.shop_nm, a.bsn_dt,
               a.bsn_mst_amt, b.sb_real_amt,
               b.sb_real_amt - a.bsn_mst_amt AS gap_amt
          FROM (SELECT m.h_id, m.s_id, m.shop_id, m.bsn_dt, SUM(m.b_real_amt) AS bsn_mst_amt
                  FROM bsn_mst m WITH(NOLOCK)
                 WHERE m.h_id = ? AND m.s_id = ? {frag}
                   AND m.bsn_dt BETWEEN ? AND ?
                 GROUP BY m.h_id, m.s_id, m.shop_id, m.bsn_dt) a
          JOIN stt_bsn_mst b WITH(NOLOCK)
            ON b.h_id = a.h_id AND b.s_id = a.s_id AND b.shop_id = a.shop_id AND b.bsn_dt = a.bsn_dt
          JOIN shop WITH(NOLOCK)
            ON shop.h_id = a.h_id AND shop.s_id = a.s_id AND shop.shop_id = a.shop_id
         WHERE a.bsn_mst_amt <> b.sb_real_amt
         ORDER BY shop.shop_id, a.bsn_dt
    """, [h_id, s_id] + sp + [fm_dt, to_dt])
    return rows_to_dicts(cur)


def fetch_gap(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> list:
    out = []
    for sid in brand_ids_for_seek(conn, h_id, s_id):
        out += _one_brand(conn, h_id, sid, shop_id, fm_dt, to_dt)
    return out
