"""
상품권 조회 - DB 함수
화면명: BsnVoucherRtv (기타관리 - 상품권 조회)
"""
import pyodbc
from common_db import build_shop_seek_filter  # [CCSFG 2026-10-22] 매장 ALL → 브랜드 매장 IN
from decimal import Decimal


def _row_to_dict(columns, row):
    """행을 딕셔너리로 변환 (datetime → isoformat, Decimal → int/float)"""
    d = {}
    for col, val in zip(columns, row):
        if val is None:
            d[col] = val
        elif hasattr(val, 'isoformat'):
            d[col] = val.isoformat()
        elif isinstance(val, Decimal):
            d[col] = int(val) if val == int(val) else float(val)
        elif isinstance(val, str):
            d[col] = val.strip()
        else:
            d[col] = val
    return d


def _rows_to_list(cur):
    """커서 결과를 딕셔너리 리스트로 변환"""
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    return [_row_to_dict(columns, row) for row in rows]


# ─────────────────────────────────────────────
# 탭1: 매장별 회수 내역 (d_bsn_mst_vcr_rtv)
# ─────────────────────────────────────────────
def fetch_voucher_collect_detail(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """상품권 매장별 회수 내역 조회 (매출 건당 1행, 상품권 정보는 FOR XML PATH로 합침)"""
    cur = conn.cursor()

    s_id_cond = "AND m.s_id = ?" if s_id else ""
    shop_cond, shop_p = build_shop_seek_filter(conn, h_id, s_id, shop_id, "m.shop_id")   # [CCSFG 2026-10-22 성능] 매장 ALL → 브랜드 매장 IN

    sql = f"""
        SELECT m.shop_id,
               m.bsn_dt,
               m.bsn_no,
               m.stb_id,
               m.b_crg_dt,
               m.b_st,
               m.b_amt,
               m.b_ccl_amt,
               m.b_gd_dst_amt,
               m.b_dst_amt,
               m.b_real_amt,
               m.b_env_amt,
               m.b_svc_crg_amt,
               m.b_rcb_amt,
               m.b_cash_amt,
               m.b_crt_amt,
               m.b_vcr_amt,
               m.b_tick_amt,
               m.b_pnt_amt,
               m.b_pnt_bsn_amt,
               m.b_oln_amt,
               m.b_rcv_amt,
               m.b_smh_amt,
               m.b_cash_rct_yn,
               m.b_cash_rct_amt,
               m.b_vst_cnt,
               m.b_etc_amt,
               m.live_yn,
               s.shop_nm AS shop_shop_nm,
               STUFF((SELECT ', ' + ISNULL(v2.vcr_nm, CAST(c2.vcr_id AS NVARCHAR(50)))
                      FROM bsn_crg c2 WITH(NOLOCK)
                      LEFT JOIN voucher v2 WITH(NOLOCK)
                        ON c2.h_id = v2.h_id AND c2.s_id = v2.s_id
                       AND c2.vcr_id = v2.vcr_id AND v2.shop_id = 'ALL'
                      WHERE c2.h_id = m.h_id AND c2.s_id = m.s_id
                        AND c2.shop_id = m.shop_id AND c2.bsn_dt = m.bsn_dt
                        AND c2.bsn_no = m.bsn_no AND c2.live_yn = 'Y' AND c2.bc_st = 'G'
                      FOR XML PATH('')), 1, 2, '') AS vcr_nm,
               STUFF((SELECT ', ' + c2.bc_drt_nb
                      FROM bsn_crg c2 WITH(NOLOCK)
                      WHERE c2.h_id = m.h_id AND c2.s_id = m.s_id
                        AND c2.shop_id = m.shop_id AND c2.bsn_dt = m.bsn_dt
                        AND c2.bsn_no = m.bsn_no AND c2.live_yn = 'Y' AND c2.bc_st = 'G'
                      FOR XML PATH('')), 1, 2, '') AS bsn_crg_bc_drt_nb,
               (SELECT SUM(c2.bc_qty)
                      FROM bsn_crg c2 WITH(NOLOCK)
                      WHERE c2.h_id = m.h_id AND c2.s_id = m.s_id
                        AND c2.shop_id = m.shop_id AND c2.bsn_dt = m.bsn_dt
                        AND c2.bsn_no = m.bsn_no AND c2.live_yn = 'Y' AND c2.bc_st = 'G'
               ) AS bsn_crg_bc_qty,
               STUFF((SELECT ' / ' + CAST(CAST(c2.bc_uc AS INT) AS NVARCHAR(20))
                      FROM bsn_crg c2 WITH(NOLOCK)
                      WHERE c2.h_id = m.h_id AND c2.s_id = m.s_id
                        AND c2.shop_id = m.shop_id AND c2.bsn_dt = m.bsn_dt
                        AND c2.bsn_no = m.bsn_no AND c2.live_yn = 'Y' AND c2.bc_st = 'G'
                      FOR XML PATH('')), 1, 3, '') AS bsn_crg_bc_uc
        FROM bsn_mst m WITH(NOLOCK)
        JOIN shop s WITH(NOLOCK)
            ON m.h_id = s.h_id AND m.s_id = s.s_id
           AND m.shop_id = s.shop_id AND s.live_yn = 'Y'
        WHERE m.h_id = ?
          {s_id_cond}
          {shop_cond}
          AND m.bsn_dt BETWEEN ? AND ?
          AND m.b_vcr_amt <> 0
          AND m.live_yn = 'Y'
          AND EXISTS (SELECT 1 FROM bsn_crg c WITH(NOLOCK)
                      WHERE c.h_id = m.h_id AND c.s_id = m.s_id
                        AND c.shop_id = m.shop_id AND c.bsn_dt = m.bsn_dt
                        AND c.bsn_no = m.bsn_no AND c.live_yn = 'Y' AND c.bc_st = 'G')
        ORDER BY s.s_id, s.sort_no, s.shop_nm, m.bsn_dt, m.bsn_no
    """
    params = [h_id]
    if s_id:
        params.append(s_id)
    params.extend(shop_p)
    params.extend([fm_dt, to_dt])

    cur.execute(sql, params)
    return _rows_to_list(cur)


# ─────────────────────────────────────────────
# 탭3: 매장별 발행 합계 (VOUCHER_SERIAL 기반)
# ─────────────────────────────────────────────
def fetch_voucher_issue_sum(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """상품권 매장별 발행 합계 조회 (VOUCHER_SERIAL 기준)"""
    cur = conn.cursor()

    s_id_cond = "AND VS.s_id = ?" if s_id else ""
    shop_cond = "AND VS.shop_id = ?" if shop_id and shop_id != 'ALL' else ""

    sql = f"""
        SELECT VS.h_id,
               VS.s_id,
               VS.shop_id,
               shop.shop_nm       AS shop_shop_nm,
               VS.vcr_id,
               V.vcr_nm           AS voucher_vcr_nm,
               V.vcr_amt          AS voucher_vcr_amt,
               COUNT(*)           AS vcrs_cnt,
               SUM(CASE WHEN ISNULL(VS.bsn_use_yn, 'C') = 'Y' THEN 1 ELSE 0 END) AS used_cnt,
               SUM(CASE WHEN ISNULL(VS.bsn_use_yn, 'C') <> 'Y' THEN 1 ELSE 0 END) AS unused_cnt
        FROM voucher_serial VS WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON VS.h_id = shop.h_id
           AND VS.s_id = shop.s_id
           AND VS.shop_id = shop.shop_id
        JOIN voucher V WITH(NOLOCK)
            ON VS.h_id = V.h_id
           AND VS.s_id = V.s_id
           AND VS.vcr_id = V.vcr_id
           AND V.shop_id = 'ALL'
        WHERE VS.h_id = ?
          {s_id_cond}
          {shop_cond}
          AND CAST(VS.cret_dt AS date) BETWEEN ? AND ?
        GROUP BY VS.h_id, VS.s_id, VS.shop_id,
                 shop.s_id, shop.sort_no, shop.shop_nm,
                 VS.vcr_id, V.vcr_nm, V.vcr_amt
        ORDER BY shop.s_id, shop.sort_no, shop.shop_nm, VS.vcr_id
    """
    params = [h_id]
    if s_id:
        params.append(s_id)
    if shop_id and shop_id != 'ALL':
        params.append(shop_id)
    params.extend([fm_dt, to_dt])

    cur.execute(sql, params)
    return _rows_to_list(cur)


# ─────────────────────────────────────────────
# 탭4: 매장별 세부 발행 내역 (VOUCHER_SERIAL 기반)
# ─────────────────────────────────────────────
def fetch_voucher_issue_detail(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """상품권 매장별 세부 발행 내역 조회 (VOUCHER_SERIAL 기준)"""
    cur = conn.cursor()

    s_id_cond = "AND VS.s_id = ?" if s_id else ""
    shop_cond = "AND VS.shop_id = ?" if shop_id and shop_id != 'ALL' else ""

    sql = f"""
        SELECT VS.h_id,
               VS.s_id,
               VS.shop_id,
               shop.shop_nm           AS shop_shop_nm,
               VS.vcr_id,
               V.vcr_nm               AS voucher_vcr_nm,
               V.vcr_amt              AS voucher_vcr_amt,
               VS.vcrs_no,
               VS.vcrs_fm_dt,
               VS.vcrs_to_dt,
               ISNULL(VS.bsn_use_yn, 'C') AS bsn_use_yn,
               VS.bsn_use_dt,
               VS.bsn_shop_id,
               VS.bsn_dt,
               VS.bsn_no,
               VS.live_yn,
               VS.memo,
               VS.info,
               VS.cret_usrid,
               VS.cret_dt,
               VS.mod_usrid,
               VS.mod_dt,
               VS.vcr_fm_shop_id
        FROM voucher_serial VS WITH(NOLOCK)
        JOIN shop WITH(NOLOCK)
            ON VS.h_id = shop.h_id
           AND VS.s_id = shop.s_id
           AND VS.shop_id = shop.shop_id
        LEFT JOIN voucher V WITH(NOLOCK)
            ON VS.h_id = V.h_id
           AND VS.s_id = V.s_id
           AND VS.vcr_id = V.vcr_id
           AND V.shop_id = 'ALL'
        WHERE VS.h_id = ?
          {s_id_cond}
          {shop_cond}
          AND CAST(VS.cret_dt AS date) BETWEEN ? AND ?
        ORDER BY VS.s_id, shop.sort_no, shop.shop_nm, VS.cret_dt, VS.vcrs_no
    """
    params = [h_id]
    if s_id:
        params.append(s_id)
    if shop_id and shop_id != 'ALL':
        params.append(shop_id)
    params.extend([fm_dt, to_dt])

    cur.execute(sql, params)
    return _rows_to_list(cur)
