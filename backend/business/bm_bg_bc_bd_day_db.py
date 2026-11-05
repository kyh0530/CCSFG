"""
business/bm_bg_bc_bd_day_db.py  –  일 매출 통합 현황 DB 함수
- fetch_bm_bg_bc_bd_day : bsn_mst 기반 통합 조회 (d_bm_bg_bc_bd_day.srd)

SRD 원본 SQL 기반 변환:
  - SF_BSN_GD_LIST : 상품명 목록 함수 (DB 함수 그대로 호출)
  - b_dst_amt = b_gd_dst_amt + b_dst_amt
  - b_pnt_amt = 간편결제 (bsn_crg.bc_st='P' 대응, 단독 컬럼으로 분리)
  - b_etc_amt = b_vcr_amt + b_tick_amt + b_oln_amt + b_etc_amt  (간편결제 b_pnt_amt 제외)
  - shop_id='ALL' 허용
  - live_yn='N' → 취소행 (프론트 cancelField)
"""

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from datetime import date
from typing import Any, Dict, List


def _rows_to_dict(cursor: pyodbc.Cursor) -> List[Dict[str, Any]]:
    cols = [c[0].lower() for c in cursor.description]
    return [dict(zip(cols, row)) for row in cursor.fetchall()]


def fetch_bm_bg_bc_bd_day(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: date, to_dt: date,
) -> List[Dict[str, Any]]:
    """
    일 매출 통합 현황 조회
    - PB: w_bm_bg_bc_bd_day → dw_1.Retrieve(h_id, s_id, shop_id, fm_dt, to_dt)
    - shop_id='ALL' 허용
    - 정렬: shop.sort_no, shop.shop_nm, bsn_dt, bsn_no
    """
    sql = """
    SELECT
        shop.shop_nm                                            AS shop_shop_nm,
        shop.sort_no                                            AS shop_sort_no,
        CONVERT(VARCHAR(10), bsn_mst.bsn_dt, 120)              AS bsn_dt,
        bsn_mst.bsn_no,
        bsn_mst.stb_id,
        ISNULL((
            SELECT pos_nm FROM pos WITH(NOLOCK)
            WHERE  pos.h_id    = shop.h_id
              AND  pos.s_id    = shop.s_id
              AND  pos.shop_id = shop.shop_id
              AND  pos.pos_id  = bsn_mst.b_crg_pos_id
        ), bsn_mst.b_crg_pos_id)                               AS b_crg_pos_id,
        CONVERT(VARCHAR(16), bsn_mst.b_odr_dt, 120)            AS b_odr_dt,
        CONVERT(VARCHAR(16), bsn_mst.b_crg_dt, 120)            AS b_crg_dt,
        bsn_mst.b_odr_st,
        bsn_mst.b_st,
        ISNULL(bsn_mst.b_ccl_amt, 0)                           AS b_ccl_amt,
        ISNULL(bsn_mst.b_gd_dst_amt, 0)
          + ISNULL(bsn_mst.b_dst_amt, 0)                       AS b_dst_amt,
        ISNULL(bsn_mst.b_rcb_amt, 0)                           AS b_rcb_amt,
        ISNULL(bsn_mst.b_vst_cnt, 0)                           AS b_vst_cnt,
        bsn_mst.live_yn,
        ISNULL(bsn_mst.b_crt_amt, 0)                           AS b_crt_amt,
        ISNULL(bsn_mst.b_cash_amt, 0)                          AS b_cash_amt,
        ISNULL(bsn_mst.b_pnt_amt, 0)                           AS b_pnt_amt,
        ISNULL(bsn_mst.b_vcr_amt, 0)
          + ISNULL(bsn_mst.b_tick_amt, 0)
          + ISNULL(bsn_mst.b_oln_amt, 0)
          + ISNULL(bsn_mst.b_etc_amt, 0)                       AS b_etc_amt,
        ISNULL(
            dbo.SF_BSN_GD_LIST(
                bsn_mst.h_id, bsn_mst.s_id, bsn_mst.shop_id,
                bsn_mst.bsn_dt, bsn_mst.bsn_no
            ), '미등록 상품'
        )                                                       AS gd_nm,
        bsn_mst.shop_id
    FROM shop WITH(NOLOCK)
    JOIN bsn_mst WITH(NOLOCK)
        ON  shop.h_id    = bsn_mst.h_id
        AND shop.s_id    = bsn_mst.s_id
        AND shop.shop_id = bsn_mst.shop_id
    WHERE bsn_mst.h_id    = ?
      AND bsn_mst.s_id    = ?
      AND bsn_mst.shop_id = CASE WHEN ? = 'ALL' THEN bsn_mst.shop_id ELSE ? END
      AND bsn_mst.bsn_dt  BETWEEN ? AND ?
    ORDER BY shop.sort_no, shop.shop_nm, bsn_mst.bsn_dt, bsn_mst.bsn_no
    """
    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, [h_id, s_id, shop_id, shop_id,
        f"{fm_dt} 00:00:00", f"{to_dt} 23:59:59"]))
    return _rows_to_dict(cur)
