"""
카카오선물하기 조회 - DB 함수
화면명: KakaoGiftRtv (기타관리 - 카카오선물하기 조회)
PB 원본: w_kakao_bsn_crg_rtv
  - 탭1: d_kakao_bsn_crg_shop_sum (매장별 합계)
  - 탭2: d_kakao_bsn_crg          (세부내역)
  - 탭3: d_kakao_stt_bsn_crg      (정산 자료, SHINHWA 전용 - POS매출 vs PAYS정산 비교)
  - 탭4: d_kakao_bsn_crg_dtl      (정산 상세, SHINHWA 전용)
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


def _build_shop_where(h_id, s_id, shop_id, fm_dt, to_dt, date_col='bsn_crg.bsn_dt'):
    """공통 WHERE 조건 동적 빌딩 (CASE ISNULL 패턴 대신 인덱스 활용)"""
    where = ["SHOP.h_id = ?"]
    params = [h_id]
    if s_id:
        where.append("SHOP.s_id = ?")
        params.append(s_id)
    if shop_id and shop_id != 'ALL':
        where.append("SHOP.shop_id = ?")
        params.append(shop_id)
    where.append(f"{date_col} BETWEEN ? AND ?")
    params.extend([fm_dt, to_dt])
    return where, params


# ─────────────────────────────────────────────
# 탭1: 매장별 합계 (d_kakao_bsn_crg_shop_sum)
# ─────────────────────────────────────────────
def fetch_gift_shop_sum(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """카카오선물하기 매장별 합계 조회"""
    cur = conn.cursor()

    # 서브쿼리 WHERE (날짜·매장 조건 포함 → 인덱스 활용)
    sub_where = ["bsn_Crg.H_ID = ?"]
    sub_params = [h_id]
    if s_id:
        sub_where.append("bsn_Crg.S_ID = ?")
        sub_params.append(s_id)
    if shop_id and shop_id != 'ALL' or s_id:
        # [CCSFG 2026-10-21 성능] 매장 ALL → 브랜드 매장 목록 IN (BSN_CRG (H,S,SHOP,BSN_DT) Seek, 결과 같음 — docs/perf-audit.md)
        frag, sp = build_shop_seek_filter(conn, h_id, s_id, shop_id or "ALL", "bsn_Crg.SHOP_ID")
        sub_where.append(frag[len("AND "):])
        sub_params.extend(sp)
    sub_where.append("bsn_Crg.BSN_DT BETWEEN ? AND ?")
    sub_params.extend([fm_dt, to_dt])
    sub_where.append("bc_st = 'G'")
    sub_where.append("bsn_crg.vcr_id IN ('COOP', 'PAYS')")
    sub_where.append("bsn_crg.live_yn = 'Y'")

    # 외부 WHERE
    outer_where, outer_params = _build_shop_where(h_id, s_id, shop_id, fm_dt, to_dt, 'BSN_MST.bsn_dt')

    sql = f"""
        SELECT subsidiary.s_nm,
               shop.shop_id,
               shop_nm,
               SUM(bc_amt_coop) AS bc_amt_coop,
               SUM(bc_amt_pays) AS bc_amt_pays,
               SUM(bc_otd_use_amt) AS bc_otd_use_amt,
               SUM(cnt_coop) AS cnt_coop,
               SUM(cnt_pays) AS cnt_pays,
               SUM(b_real_amt) AS bc_amt,
               MAX(shop.memo) AS shop_memo   -- [CCSFG 2026-11-13] PB '매장정보' 칸
          FROM SHOP WITH(NOLOCK)
          JOIN subsidiary WITH(NOLOCK)
            ON SHOP.H_ID = subsidiary.H_ID
           AND SHOP.S_ID = subsidiary.S_ID
          JOIN (
               SELECT BSN_CRG.H_ID, BSN_CRG.S_ID, BSN_CRG.SHOP_ID, BSN_DT, BSN_NO,
                      SUM(CASE WHEN bsn_crg.vcr_id = 'COOP' THEN bc_amt ELSE 0 END) AS bc_amt_coop,
                      SUM(CASE WHEN bsn_crg.vcr_id = 'PAYS' THEN bc_amt ELSE 0 END) AS bc_amt_pays,
                      SUM(CASE WHEN bsn_crg.vcr_id = 'PAYS' THEN bc_otd_use_amt ELSE 0 END) AS bc_otd_use_amt,
                      SUM(CASE WHEN bsn_crg.vcr_id = 'COOP' THEN 1 ELSE 0 END) AS cnt_coop,
                      SUM(CASE WHEN bsn_crg.vcr_id = 'PAYS' THEN 1 ELSE 0 END) AS cnt_pays,
                      SUM(ISNULL(bc_otd_acc_amt, 0)) AS bc_otd_acc_amt
                 FROM bsn_Crg WITH(NOLOCK)
                WHERE {' AND '.join(sub_where)}
                GROUP BY BSN_CRG.H_ID, BSN_CRG.S_ID, BSN_CRG.SHOP_ID, BSN_DT, BSN_NO
               ) AS BC
            ON SHOP.H_ID = BC.H_ID
           AND SHOP.S_ID = BC.S_ID
           AND SHOP.SHOP_ID = BC.SHOP_ID
          JOIN BSN_MST WITH(NOLOCK)
            ON BC.H_ID = BSN_MST.H_ID
           AND BC.S_ID = BSN_MST.S_ID
           AND BC.SHOP_ID = BSN_MST.SHOP_ID
           AND BC.BSN_DT = BSN_MST.BSN_DT
           AND BC.BSN_NO = BSN_MST.BSN_NO
         WHERE {' AND '.join(outer_where)}
         GROUP BY subsidiary.s_nm, shop.shop_id, shop_nm
         ORDER BY subsidiary.s_nm, shop.shop_id
    """
    cur.execute(sql, sub_params + outer_params)
    return _rows_to_list(cur)


# ─────────────────────────────────────────────
# 탭2: 세부내역 (d_kakao_bsn_crg)
# ─────────────────────────────────────────────
def fetch_gift_detail(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """카카오선물하기 세부내역 조회"""
    cur = conn.cursor()

    where, params = _build_shop_where(h_id, s_id, shop_id, fm_dt, to_dt)
    where.append("bsn_crg.bc_st = 'G'")
    where.append("bsn_crg.vcr_id IN ('COOP', 'PAYS')")

    sql = f"""
        SELECT shop.shop_id,
               shop_nm,
               bsn_Crg.bsn_dt,
               bsn_Crg.bsn_no,
               bsn_crg.vcr_id AS card_nm,
               bc_amt,
               bc_card_nb,
               bc_crg_pt,
               bc_apv_dt,
               bc_apv_nb,
               bc_otd_use_amt,
               bc_otd_acc_amt,
               bsn_Crg.live_yn,
               bsn_mst.b_real_amt,
               shop.memo AS shop_memo   -- [CCSFG 2026-11-13] PB '매장정보' 칸
          FROM SHOP WITH(NOLOCK)
          JOIN bsn_Crg WITH(NOLOCK)
            ON SHOP.H_ID = BSN_CRG.H_ID
           AND SHOP.S_ID = BSN_CRG.S_ID
           AND SHOP.SHOP_ID = BSN_CRG.SHOP_ID
          JOIN bsn_mst WITH(NOLOCK)
            ON bsn_crg.h_id = bsn_mst.h_id
           AND bsn_crg.s_id = bsn_mst.s_id
           AND bsn_crg.shop_id = bsn_mst.shop_id
           AND bsn_crg.bsn_dt = bsn_mst.bsn_dt
           AND bsn_crg.bsn_no = bsn_mst.bsn_no
         WHERE {' AND '.join(where)}
         ORDER BY bc_apv_dt, bsn_Crg.bsn_dt, bsn_Crg.bsn_no
    """
    cur.execute(sql, params)
    return _rows_to_list(cur)


# ─────────────────────────────────────────────
# 탭3: 정산 자료 (d_kakao_stt_bsn_crg) - SHINHWA 전용
# POS 매출(bsn_crg)과 PAYS 정산(interface_data)을 UNION ALL로 합산하여
# 매장별 매출 vs 정산 금액을 비교하는 화면
# ─────────────────────────────────────────────
def fetch_gift_settlement(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """카카오선물하기 정산 자료 조회 (POS 매출 vs PAYS 정산 비교)"""
    cur = conn.cursor()

    # Part1 WHERE (bsn_crg)
    w1, p1 = _build_shop_where(h_id, s_id, shop_id, fm_dt, to_dt)
    w1.append("bc_st = 'G'")
    w1.append("bsn_crg.vcr_id IN ('COOP', 'PAYS')")

    # Part2 WHERE (interface_data)
    w2, p2 = _build_shop_where(h_id, s_id, shop_id, fm_dt, to_dt, 'IFD.IFD_DT')
    w2.append("ifd_no <> 'SALARY_ETC'")

    sql = f"""
        SELECT SUBSIDIARY.S_NM,
               U.SORT_NO,
               SHOP_NM,
               U.MEMO AS SHOP_MEMO,
               SUM(BC_QTY) AS BC_QTY,
               SUM(BC_CCL_QTY) AS BC_CCL_QTY,
               SUM(bc_amt) AS bc_amt,
               SUM(bc_CCL_amt) AS bc_CCL_amt,
               SUM(bc_otd_use_amt) AS bc_otd_use_amt,
               SUM(bc_otd_acc_amt) AS bc_otd_acc_amt,
               SUM(bc_otd_amt) AS bc_otd_amt,
               SUM(IFD_QTY) AS IFD_QTY,
               SUM(IFD_CCL_qty) AS IFD_CCL_qty,
               SUM(IFD_AMT1) AS IFD_AMT1,
               SUM(IFD_AMT2) AS IFD_AMT2,
               SUM(IFD_AMT3) AS IFD_AMT3,
               SUM(IFD_AMT4) AS IFD_AMT4,
               SUM(IFD_AMT5) AS IFD_AMT5,
               SUM(IFD_AMT6) AS IFD_AMT6,
               SUM(IFD_AMT7) AS IFD_AMT7,
               SUM(IFD_AMT8) AS IFD_AMT8,
               SUM(IFD_AMT9) AS IFD_AMT9
          FROM SUBSIDIARY WITH(NOLOCK),
               (
                 SELECT SHOP.H_ID, SHOP.S_ID, shop.shop_id,
                        SHOP.SORT_NO, SHOP.SHOP_NM, SHOP.MEMO,
                        bc_apv_nb,
                        CASE WHEN bsn_crg.bc_crg_pt = 'L' THEN 1 ELSE 0 END AS bc_qty,
                        CASE WHEN bsn_crg.bc_crg_pt = 'C' THEN 1 ELSE 0 END AS bc_CCL_qty,
                        bc_amt,
                        CASE WHEN bsn_crg.bc_crg_pt = 'C' THEN bc_amt ELSE 0 END AS bc_CCL_amt,
                        CASE WHEN bsn_crg.bc_crg_pt = 'L' THEN bc_otd_use_amt ELSE 0 END AS bc_otd_use_amt,
                        CASE WHEN bsn_crg.bc_crg_pt = 'L' THEN bc_otd_acc_amt ELSE 0 END AS bc_otd_acc_amt,
                        CASE WHEN bsn_crg.bc_crg_pt = 'L' THEN
                          CASE WHEN bc_amt < 0 THEN bc_otd_amt * -1 ELSE bc_otd_amt END
                        ELSE 0 END AS bc_otd_amt,
                        0 AS IFD_QTY, 0 AS IFD_CCL_qty,
                        0 AS IFD_AMT1, 0 AS IFD_AMT2, 0 AS IFD_AMT3,
                        0 AS IFD_AMT4, 0 AS IFD_AMT5, 0 AS IFD_AMT6,
                        0 AS IFD_AMT7, 0 AS IFD_AMT8, 0 AS IFD_AMT9
                   FROM SHOP WITH(NOLOCK)
                   JOIN bsn_Crg WITH(NOLOCK)
                     ON SHOP.H_ID = BSN_CRG.H_ID
                    AND SHOP.S_ID = BSN_CRG.S_ID
                    AND SHOP.SHOP_ID = BSN_CRG.SHOP_ID
                  WHERE {' AND '.join(w1)}

                 UNION ALL

                 SELECT SHOP.H_ID, SHOP.S_ID, shop.shop_id,
                        SHOP.SORT_NO, SHOP.SHOP_NM, SHOP.MEMO,
                        IFD_NO,
                        0 AS bc_qty, 0 AS bc_CCL_qty,
                        0, 0,
                        0 AS bc_otd_use_amt, 0 AS bc_otd_acc_amt, 0 AS bc_otd_amt,
                        CASE WHEN IFD_AMT5 >= 0 THEN 1 ELSE 0 END AS IFD_QTY,
                        CASE WHEN IFD.live_yn = 'N' THEN 1 ELSE 0 END AS IFD_CCL_qty,
                        ISNULL(IFD_AMT1, 0) AS IFD_AMT1,
                        ISNULL(IFD_AMT2, 0) AS IFD_AMT2,
                        ISNULL(IFD_AMT3, 0) AS IFD_AMT3,
                        ISNULL(IFD_AMT4, 0) AS IFD_AMT4,
                        CASE WHEN IFD.live_yn = 'N' AND ifd_amt5 > 0 THEN ISNULL(IFD_AMT5, 0) * -1 ELSE ISNULL(IFD_AMT5, 0) END AS IFD_AMT5,
                        CASE WHEN IFD.live_yn = 'N' AND ifd_amt6 > 0 THEN ISNULL(IFD_AMT6, 0) * -1 ELSE ISNULL(IFD_AMT6, 0) END AS IFD_AMT6,
                        CASE WHEN IFD.live_yn = 'N' AND ifd_amt7 > 0 THEN ISNULL(IFD_AMT7, 0) * -1 ELSE ISNULL(IFD_AMT7, 0) END AS IFD_AMT7,
                        ISNULL(IFD_AMT8, 0) AS IFD_AMT8,
                        CASE WHEN IFD.live_yn = 'N' AND ifd_amt9 > 0 THEN ISNULL(IFD_AMT9, 0) * -1 ELSE ISNULL(IFD_AMT9, 0) END AS IFD_AMT9
                   FROM SHOP WITH(NOLOCK)
                   JOIN interface_data IFD WITH(NOLOCK)
                     ON SHOP.H_ID = IFD.H_ID
                    AND SHOP.S_ID = IFD.S_ID
                    AND SHOP.SHOP_ID = IFD.SHOP_ID
                  WHERE {' AND '.join(w2)}
               ) AS U
         WHERE SUBSIDIARY.H_ID = U.H_ID
           AND SUBSIDIARY.S_ID = U.S_ID
         GROUP BY SUBSIDIARY.S_NM, SUBSIDIARY.SORT_NO, U.SORT_NO, SHOP_NM, U.MEMO
         ORDER BY SUBSIDIARY.SORT_NO, SUBSIDIARY.S_NM
    """
    cur.execute(sql, p1 + p2)
    return _rows_to_list(cur)


# ─────────────────────────────────────────────
# 탭4: 정산 상세 (d_kakao_bsn_crg_dtl) - SHINHWA 전용
# 건별 POS 매출(bsn_crg) + LEFT JOIN PAYS 정산(interface_data) 비교
# ─────────────────────────────────────────────
def fetch_gift_settlement_detail(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str):
    """카카오선물하기 정산 상세 조회 (건별 POS 매출 vs PAYS 정산 비교)"""
    cur = conn.cursor()

    where, params = _build_shop_where(h_id, s_id, shop_id, fm_dt, to_dt)
    where.append("bc_st = 'G'")
    where.append("bsn_crg.vcr_id IN ('COOP', 'PAYS')")

    sql = f"""
        SELECT shop.shop_id,
               shop_nm,
               SHOP.MEMO AS SHOP_MEMO,
               bsn_dt,
               bsn_no,
               bsn_crg.vcr_id AS card_nm,
               bc_amt,
               bc_card_nb,
               bc_crg_pt,
               bc_apv_dt,
               bc_apv_nb,
               bc_otd_use_amt,
               bc_otd_acc_amt,
               bsn_Crg.live_yn,
               IFD_AMT1, IFD_AMT2, IFD_AMT3, IFD_AMT4,
               IFD_AMT5, IFD_AMT6, IFD_AMT7, IFD_AMT8, IFD_AMT9
          FROM SHOP WITH(NOLOCK)
          JOIN bsn_Crg WITH(NOLOCK)
            ON SHOP.H_ID = BSN_CRG.H_ID
           AND SHOP.S_ID = BSN_CRG.S_ID
           AND SHOP.SHOP_ID = BSN_CRG.SHOP_ID
          LEFT OUTER JOIN interface_data IFD WITH(NOLOCK)
            ON bsn_crg.h_id = IFD.h_id
           AND bsn_crg.S_id = IFD.S_id
           AND bsn_crg.ShOP_id = IFD.ShOP_id
           AND BSN_CRG.BSN_DT = IFD.IFD_DT
           AND BSN_CRG.bc_apv_nb = IFD.IFD_NO
         WHERE {' AND '.join(where)}
         ORDER BY bc_apv_dt, bsn_dt, bsn_no
    """
    cur.execute(sql, params)
    return _rows_to_list(cur)
