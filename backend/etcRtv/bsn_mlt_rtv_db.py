"""
식권 조회 - DB 함수
bsn_mlt_rtv_db.py
탭1: 식권사용내역(상세) - 상품별
탭2: 식권사용현황 - 건별
탭3: 월별 크로스탭 (천원 단위)
"""
import pyodbc
from decimal import Decimal


def _convert_value(val):
    if val is None:
        return val
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows_to_dicts(cur):
    columns = [desc[0].lower() for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


def fetch_mlt_gd_term(conn: pyodbc.Connection,
                       h_id: str, s_id: str, b_id: str, shop_id: str,
                       fm_dt: str, to_dt: str):
    """탭1: 식권사용내역(상세) - 상품별 (d_bsn_mlt_gd_term)
    최적화: BSN_MST 이중스캔 제거, ISNULL/CASE→동적 WHERE, 상관 서브쿼리→JOIN
    """
    # 동적 조건 (인덱스 활용)
    s_id_cond = "AND BSN_MST.S_ID = ?" if s_id else ""
    b_id_cond = "AND SHOP.B_ID = ?" if b_id else ""
    shop_cond = "AND BSN_MST.SHOP_ID = ?" if shop_id and shop_id != 'ALL' else ""

    sql = f"""
    SELECT BSN_MST.BSN_DT, BSN_MST.S_ID, BSN_MST.SHOP_ID,
        SHOP.SHOP_NM, BSN_MST.BSN_NO,
        BSN_GD.GD_ID, BSN_GD.BG_ODR_DT, BSN_GD.BG_NO,
        GOODS.GD_NM, BSN_GD.BG_QTY, GOODS.GD_UC, BSN_GD.BG_AMT,
        BSN_CRG.BC_AMT,
        VOUCHER.VCR_NM AS vcr_nm,
        BSN_CRG.VCR_ID AS vcr_id,
        ISNULL(BSN_CRG.MEMO, '내역없음') AS memo,
        SUBSIDIARY.S_NM AS s_nm
    FROM BSN_MST WITH(NOLOCK)
    JOIN BSN_CRG WITH(NOLOCK)
        ON BSN_MST.H_ID = BSN_CRG.H_ID
        AND BSN_MST.S_ID = BSN_CRG.S_ID
        AND BSN_MST.SHOP_ID = BSN_CRG.SHOP_ID
        AND BSN_MST.BSN_DT = BSN_CRG.BSN_DT
        AND BSN_MST.BSN_NO = BSN_CRG.BSN_NO
        AND BSN_CRG.LIVE_YN = 'Y'
        AND BSN_CRG.BC_ST = 'E'
    JOIN BSN_GD WITH(NOLOCK)
        ON BSN_MST.H_ID = BSN_GD.H_ID
        AND BSN_MST.S_ID = BSN_GD.S_ID
        AND BSN_MST.SHOP_ID = BSN_GD.SHOP_ID
        AND BSN_MST.BSN_DT = BSN_GD.BSN_DT
        AND BSN_MST.BSN_NO = BSN_GD.BSN_NO
        AND BSN_GD.BG_ODR_ST <> 'D'
    LEFT JOIN GOODS WITH(NOLOCK)
        ON GOODS.H_ID = BSN_GD.H_ID
        AND GOODS.S_ID = BSN_GD.S_ID
        AND GOODS.SHOP_ID = BSN_GD.SHOP_ID
        AND BSN_GD.GD_ID = GOODS.GD_ID
    JOIN SHOP WITH(NOLOCK)
        ON BSN_MST.H_ID = SHOP.H_ID
        AND BSN_MST.S_ID = SHOP.S_ID
        AND BSN_MST.SHOP_ID = SHOP.SHOP_ID
        AND SHOP.LIVE_YN = 'Y'
    LEFT JOIN VOUCHER WITH(NOLOCK)
        ON BSN_CRG.H_ID = VOUCHER.H_ID
        AND BSN_CRG.S_ID = VOUCHER.S_ID
        AND VOUCHER.SHOP_ID = 'ALL'
        AND VOUCHER.VCR_MLT_YN = 'N'
        AND BSN_CRG.VCR_ID = VOUCHER.VCR_ID
    LEFT JOIN SUBSIDIARY WITH(NOLOCK)
        ON SHOP.H_ID = SUBSIDIARY.H_ID
        AND SHOP.S_ID = SUBSIDIARY.S_ID
    WHERE BSN_MST.H_ID = ?
        {s_id_cond}
        {shop_cond}
        {b_id_cond}
        AND BSN_MST.BSN_DT BETWEEN ? AND ?
        AND BSN_MST.B_VCR_AMT <> 0
        AND BSN_MST.LIVE_YN = 'Y'
    ORDER BY BSN_MST.S_ID, BSN_MST.SHOP_ID, BSN_MST.BSN_DT, BSN_MST.BSN_NO, BSN_GD.BG_NO
    """
    params = [h_id]
    if s_id:
        params.append(s_id)
    if shop_id and shop_id != 'ALL':
        params.append(shop_id)
    if b_id:
        params.append(b_id)
    params.extend([fm_dt, to_dt])

    cur = conn.cursor()
    cur.execute(sql, params)
    return _rows_to_dicts(cur)


def fetch_mlt_term(conn: pyodbc.Connection,
                   h_id: str, s_id: str, b_id: str, shop_id: str,
                   fm_dt: str, to_dt: str):
    """탭2: 식권사용현황 - 건별 (d_bsn_mlt_term)
    최적화: ISNULL/CASE→동적 WHERE, 상관 서브쿼리→JOIN
    """
    s_id_cond = "AND BSN_MST.S_ID = ?" if s_id else ""
    b_id_cond = "AND SHOP.B_ID = ?" if b_id else ""
    shop_cond = "AND BSN_MST.SHOP_ID = ?" if shop_id and shop_id != 'ALL' else ""

    sql = f"""
    SELECT BSN_MST.BSN_DT, BSN_MST.S_ID, BSN_MST.SHOP_ID,
        SHOP.SHOP_NM, BSN_MST.BSN_NO,
        VOUCHER.VCR_NM AS vcr_nm,
        ISNULL(BSN_CRG.MEMO, '내역없음') AS memo,
        SUBSIDIARY.S_NM AS s_nm,
        BSN_CRG.BC_AMT, BSN_CRG.BC_ST, BSN_CRG.VCR_ID
    FROM BSN_MST WITH(NOLOCK)
    JOIN BSN_CRG WITH(NOLOCK)
        ON BSN_MST.H_ID = BSN_CRG.H_ID
        AND BSN_MST.S_ID = BSN_CRG.S_ID
        AND BSN_MST.SHOP_ID = BSN_CRG.SHOP_ID
        AND BSN_MST.BSN_DT = BSN_CRG.BSN_DT
        AND BSN_MST.BSN_NO = BSN_CRG.BSN_NO
        AND BSN_CRG.LIVE_YN = 'Y'
        AND BSN_CRG.BC_ST = 'E'
    JOIN SHOP WITH(NOLOCK)
        ON BSN_MST.H_ID = SHOP.H_ID
        AND BSN_MST.S_ID = SHOP.S_ID
        AND BSN_MST.SHOP_ID = SHOP.SHOP_ID
        AND SHOP.LIVE_YN = 'Y'
    LEFT JOIN VOUCHER WITH(NOLOCK)
        ON BSN_CRG.H_ID = VOUCHER.H_ID
        AND BSN_CRG.S_ID = VOUCHER.S_ID
        AND VOUCHER.SHOP_ID = 'ALL'
        AND VOUCHER.VCR_MLT_YN = 'N'
        AND BSN_CRG.VCR_ID = VOUCHER.VCR_ID
    LEFT JOIN SUBSIDIARY WITH(NOLOCK)
        ON SHOP.H_ID = SUBSIDIARY.H_ID
        AND SHOP.S_ID = SUBSIDIARY.S_ID
    WHERE BSN_MST.H_ID = ?
        {s_id_cond}
        {shop_cond}
        {b_id_cond}
        AND BSN_MST.BSN_DT BETWEEN ? AND ?
        AND BSN_MST.B_VCR_AMT <> 0
        AND BSN_MST.LIVE_YN = 'Y'
    ORDER BY BSN_MST.S_ID, BSN_MST.SHOP_ID, BSN_MST.BSN_DT, BSN_MST.BSN_NO
    """
    params = [h_id]
    if s_id:
        params.append(s_id)
    if shop_id and shop_id != 'ALL':
        params.append(shop_id)
    if b_id:
        params.append(b_id)
    params.extend([fm_dt, to_dt])

    cur = conn.cursor()
    cur.execute(sql, params)
    return _rows_to_dicts(cur)


def fetch_mlt_term_month(conn: pyodbc.Connection,
                         h_id: str, s_id: str, b_id: str, shop_id: str,
                         fm_dt: str, to_dt: str):
    """탭3: 월별 크로스탭 (d_bsn_mlt_term_month) - 천원단위
    최적화: ISNULL/CASE→동적 WHERE
    """
    s_id_cond = "AND SHOP.S_ID = ?" if s_id else ""
    b_id_cond = "AND SHOP.B_ID = ?" if b_id else ""

    sql = f"""
    SELECT
        SUBSIDIARY.S_NM,
        SHOP.SHOP_NM,
        SYS_NUMBER.NUM AS day_num,
        STT_BSN_MST.SB_MLT_AMT / 1000 AS sb_mlt_amt
    FROM SYS_NUMBER WITH(NOLOCK)
    JOIN SHOP WITH(NOLOCK)
        ON SHOP.H_ID = ?
        {s_id_cond}
        {b_id_cond}
        AND SHOP.LIVE_YN = 'Y'
    JOIN SUBSIDIARY WITH(NOLOCK)
        ON SHOP.H_ID = SUBSIDIARY.H_ID
        AND SHOP.S_ID = SUBSIDIARY.S_ID
    LEFT JOIN STT_BSN_MST WITH(NOLOCK)
        ON SHOP.H_ID = STT_BSN_MST.H_ID
        AND SHOP.S_ID = STT_BSN_MST.S_ID
        AND SHOP.SHOP_ID = STT_BSN_MST.SHOP_ID
        AND SYS_NUMBER.NUM = SUBSTRING(CAST(STT_BSN_MST.BSN_DT AS VARCHAR(10)), 4, 2)
        AND STT_BSN_MST.BSN_DT BETWEEN ? AND ?
    WHERE SYS_NUMBER.NUM BETWEEN '01' AND SUBSTRING(?, 9, 2)
    ORDER BY SUBSIDIARY.SORT_NO, SUBSIDIARY.S_NM,
             SHOP.S_ID, SHOP.SORT_NO, SHOP.SHOP_NM
    """
    params = [h_id]
    if s_id:
        params.append(s_id)
    if b_id:
        params.append(b_id)
    params.extend([fm_dt, to_dt, to_dt])

    cur = conn.cursor()
    cur.execute(sql, params)
    return _rows_to_dicts(cur)
