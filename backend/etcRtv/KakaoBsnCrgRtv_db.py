"""
카카오페이 조회 - DB 함수
화면명: KakaoBsnCrgRtv (기타관리 - 카카오페이 조회)
PB 원본: w_kakao_pay_bsn_crg_rtv
  - 탭1: d_kakao_pay_bsn_crg_shop_sum (매장별 합계)
  - 탭2: d_kakao_pay_bsn_crg          (세부내역)
"""
import pyodbc
from common_db import build_shop_seek_filter  # [CCSFG 2026-10-21] 매장 ALL → 브랜드 매장 IN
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
# 탭1: 매장별 합계 (d_kakao_pay_bsn_crg_shop_sum)
# ─────────────────────────────────────────────
def fetch_kakao_shop_sum(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """카카오페이 매장별 합계 조회"""
    cur = conn.cursor()

    where = []
    params = []

    where.append("SHOP.h_id = ?")
    params.append(h_id)

    if s_id:
        where.append("SHOP.s_id = ?")
        params.append(s_id)

    if shop_id and shop_id != 'ALL':
        where.append("SHOP.shop_id = ?")
        params.append(shop_id)
    # [CCSFG 2026-10-21 성능] 결제 원장도 매장으로 좁힘 — 매장 ALL 이면 브랜드 매장 목록 IN (BSN_CRG (H,S,SHOP,BSN_DT) Seek, 결과 같음)
    if s_id:
        frag, sp = build_shop_seek_filter(conn, h_id, s_id, shop_id or "ALL", "bsn_crg.shop_id")
        where.append(frag[len("AND "):])
        params.extend(sp)

    where.append("bsn_crg.bsn_dt BETWEEN ? AND ?")
    params.extend([fm_dt, to_dt])

    where.append("bc_st = 'P'")
    where.append("bsn_crg.bc_otd_id = 'KAKAO'")

    sql = f"""
        SELECT subsidiary.s_nm,
               shop.shop_id,
               shop_nm,
               SUM(bc_amt) AS bc_amt_kakao,
               SUM(1) AS cnt_kakao,
               SUM(CASE WHEN ISNULL(bsn_crg.bc_crg_pt, 'L') = 'L' THEN bc_amt ELSE 0 END) AS bc_use_amt,
               SUM(CASE WHEN ISNULL(bsn_crg.bc_crg_pt, 'L') = 'L' THEN 1 ELSE 0 END) AS bc_use_cnt,
               SUM(CASE WHEN ISNULL(bsn_crg.bc_crg_pt, 'L') = 'C' THEN bc_amt ELSE 0 END) AS bc_cancel_amt,
               SUM(CASE WHEN ISNULL(bsn_crg.bc_crg_pt, 'L') = 'C' THEN 1 ELSE 0 END) AS bc_cancel_cnt
          FROM SHOP WITH(NOLOCK)
          JOIN subsidiary WITH(NOLOCK)
            ON SHOP.H_ID = subsidiary.H_ID
           AND SHOP.S_ID = subsidiary.S_ID
          JOIN bsn_Crg WITH(NOLOCK)
            ON SHOP.H_ID = BSN_CRG.H_ID
           AND SHOP.S_ID = BSN_CRG.S_ID
           AND SHOP.SHOP_ID = BSN_CRG.SHOP_ID
         WHERE {' AND '.join(where)}
         GROUP BY subsidiary.s_nm, shop.shop_id, shop_nm
         ORDER BY subsidiary.s_nm, shop.shop_id
    """

    cur.execute(sql, params)
    return _rows_to_list(cur)


# ─────────────────────────────────────────────
# 탭2: 세부내역 (d_kakao_pay_bsn_crg)
# ─────────────────────────────────────────────
def fetch_kakao_detail(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """카카오페이 세부내역 조회"""
    cur = conn.cursor()

    where = []
    params = []

    where.append("SHOP.h_id = ?")
    params.append(h_id)

    if s_id:
        where.append("SHOP.s_id = ?")
        params.append(s_id)

    if shop_id and shop_id != 'ALL':
        where.append("SHOP.shop_id = ?")
        params.append(shop_id)
    # [CCSFG 2026-10-21 성능] 결제 원장도 매장으로 좁힘 — 매장 ALL 이면 브랜드 매장 목록 IN (BSN_CRG (H,S,SHOP,BSN_DT) Seek, 결과 같음)
    if s_id:
        frag, sp = build_shop_seek_filter(conn, h_id, s_id, shop_id or "ALL", "bsn_crg.shop_id")
        where.append(frag[len("AND "):])
        params.extend(sp)

    where.append("bsn_crg.bsn_dt BETWEEN ? AND ?")
    params.extend([fm_dt, to_dt])

    where.append("bsn_crg.bc_st = 'P'")
    where.append("bsn_crg.bc_otd_id = 'KAKAO'")

    sql = f"""
        SELECT shop.shop_id,
               shop_nm,
               bsn_dt,
               bsn_no,
               bc_otd_id,
               bc_van_nm,
               bc_amt,
               SUBSTRING(bc_card_nb, 1, 8) + '**********' + RIGHT(bc_card_nb, 6) AS bc_card_nb,
               bc_crg_pt,
               bc_apv_dt,
               bc_biz_no,
               bc_apv_nb,
               bsn_Crg.live_yn
          FROM SHOP WITH(NOLOCK)
          JOIN bsn_Crg WITH(NOLOCK)
            ON SHOP.H_ID = BSN_CRG.H_ID
           AND SHOP.S_ID = BSN_CRG.S_ID
           AND SHOP.SHOP_ID = BSN_CRG.SHOP_ID
         WHERE {' AND '.join(where)}
         ORDER BY bsn_crg.bc_apv_dt, bsn_crg.bsn_dt, bsn_crg.bsn_no
    """

    cur.execute(sql, params)
    return _rows_to_list(cur)
