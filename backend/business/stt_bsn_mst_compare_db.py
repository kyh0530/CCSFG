"""
stt_bsn_mst_compare_db.py  –  기간 대비 분석 DB 함수
- stt_bsn_mst 테이블에서 기준기간(A)과 대비기간(B)를 LEFT JOIN하여 비교
- VAT 계산은 프론트엔드에서 처리 (vat_type 파라미터에 따라 /1.1 여부 결정)
"""

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal
from typing import List, Dict, Any, Optional


def fetch_bsn_compare(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: Optional[str],
    b_id: Optional[str],
    shop_id: Optional[str],
    fm_dt: str,
    to_dt: str,
    fm_dt2: str,
    to_dt2: str,
) -> List[Dict[str, Any]]:
    """
    기간 대비 분석 데이터 조회

    기준기간(A)과 대비기간(B)를 각각 집계한 뒤 LEFT JOIN.
    정렬: 본사정렬→본사명→매장정렬→매장명
    """
    sql = """
    SELECT
        A.s_nm          AS sbd_s_nm,
        A.sbd_sort_no,
        A.h_id          AS sbm_h_id,
        A.s_id          AS sbm_s_id,
        A.shop_id       AS sbm_shop_id,
        A.SORT_NO       AS shop_sort,
        A.shop_nm       AS shop_shop_nm,

        /* ── 기준기간 ── */
        A.day_cnt,
        A.sb_dst_amt,
        A.sb_real_amt,
        A.sb_ord_cnt,

        /* ── 대비기간 ── */
        ISNULL(B.day_cnt,      0) AS day_cnt2,
        ISNULL(B.sb_dst_amt,   0) AS sb_dst_amt2,
        ISNULL(B.sb_real_amt,  0) AS sb_real_amt2,
        ISNULL(B.sb_ord_cnt,   0) AS sb_ord_cnt2

    FROM (
        SELECT
            SBD.s_nm,
            SBD.sort_no       AS sbd_sort_no,
            sbm.h_id,
            sbm.s_id,
            sbm.shop_id,
            shop.SORT_NO,
            shop.shop_nm,
            COUNT(DISTINCT sbm.bsn_dt)  AS day_cnt,
            SUM(sbm.sb_dst_amt)         AS sb_dst_amt,
            SUM(sbm.sb_real_amt)        AS sb_real_amt,
            SUM(sbm.sb_ord_cnt)         AS sb_ord_cnt
        FROM stt_bsn_mst AS sbm WITH(NOLOCK)
            , shop WITH(NOLOCK)
            , subsidiary AS SBD WITH(NOLOCK)
        WHERE sbm.h_id    = shop.h_id
          AND sbm.s_id    = shop.s_id
          AND sbm.shop_id = shop.shop_id
          AND shop.h_id   = SBD.h_id
          AND shop.s_id   = SBD.s_id
          AND shop.live_yn = 'Y'
          AND shop.h_id   = ?
          AND shop.s_id   = CASE ISNULL(?, '') WHEN '' THEN shop.s_id ELSE ? END
          AND ISNULL(shop.b_id, '') = CASE ISNULL(?, '') WHEN '' THEN ISNULL(shop.b_id, '') ELSE ISNULL(?, '') END
          AND shop.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop.shop_id ELSE ? END
          AND bsn_dt BETWEEN ? AND ?
        GROUP BY SBD.s_nm, SBD.sort_no,
                 sbm.h_id, sbm.s_id, sbm.shop_id,
                 shop.SORT_NO, shop.shop_nm, ISNULL(shop.memo, '')
    ) AS A
    LEFT OUTER JOIN (
        SELECT
            SBD.s_nm,
            SBD.sort_no       AS sbd_sort_no,
            sbm.h_id,
            sbm.s_id,
            sbm.shop_id,
            shop.SORT_NO,
            shop.shop_nm,
            COUNT(DISTINCT sbm.bsn_dt)  AS day_cnt,
            SUM(sbm.sb_dst_amt)         AS sb_dst_amt,
            SUM(sbm.sb_real_amt)        AS sb_real_amt,
            SUM(sbm.sb_ord_cnt)         AS sb_ord_cnt
        FROM stt_bsn_mst AS sbm WITH(NOLOCK)
            , shop WITH(NOLOCK)
            , subsidiary AS SBD WITH(NOLOCK)
        WHERE sbm.h_id    = shop.h_id
          AND sbm.s_id    = shop.s_id
          AND sbm.shop_id = shop.shop_id
          AND shop.h_id   = SBD.h_id
          AND shop.s_id   = SBD.s_id
          AND shop.live_yn = 'Y'
          AND shop.h_id   = ?
          AND shop.s_id   = CASE ISNULL(?, '') WHEN '' THEN shop.s_id ELSE ? END
          AND ISNULL(shop.b_id, '') = CASE ISNULL(?, '') WHEN '' THEN ISNULL(shop.b_id, '') ELSE ISNULL(?, '') END
          AND shop.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop.shop_id ELSE ? END
          AND bsn_dt BETWEEN ? AND ?
        GROUP BY SBD.s_nm, SBD.sort_no,
                 sbm.h_id, sbm.s_id, sbm.shop_id,
                 shop.SORT_NO, shop.shop_nm, ISNULL(shop.memo, '')
    ) AS B
        ON  A.s_nm    = B.s_nm
        AND A.h_id    = B.h_id
        AND A.s_id    = B.s_id
        AND A.shop_id = B.shop_id

    ORDER BY A.sbd_sort_no, A.s_nm, A.SORT_NO, A.shop_nm
    """

    # 바인딩 파라미터 (A 서브쿼리 9개 + B 서브쿼리 9개 = 18개)
    params = [
        # ── A (기준기간) ──
        h_id,
        s_id, s_id,          # CASE 패턴: 비교용 + 값용
        b_id, b_id,
        shop_id, shop_id,
        fm_dt, to_dt,
        # ── B (대비기간) ──
        h_id,
        s_id, s_id,
        b_id, b_id,
        shop_id, shop_id,
        fm_dt2, to_dt2,
    ]

    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, params))

    columns = [desc[0] for desc in cur.description]
    rows = []
    for row in cur.fetchall():
        d = {}
        for i, col in enumerate(columns):
            val = row[i]
            if val is None:
                d[col] = val
            elif isinstance(val, Decimal):
                d[col] = int(val) if val == int(val) else float(val)
            elif hasattr(val, 'isoformat'):
                val = val.isoformat()
                d[col] = val
            else:
                d[col] = val
        rows.append(d)

    return rows
