"""
품절상품 관리 - DB 함수
goods 테이블의 품절/운영 상태 관련 컬럼 UPDATE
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
    columns = [desc[0] for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


def fetch_soldout_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """품절상품 목록 조회 (d_goods_soldout_mng 기반)"""
    sql = """
    SELECT
        goods.h_id, goods.s_id, goods.shop_id,
        goods.gd_id, goods.gd_nm, goods.gdmr_id,
        goods.gd_uc,
        goods.gd_dp_spc_yn, goods.live_yn,
        goods.gd_bsn_fm_tm, goods.gd_bsn_to_tm,
        goods.gd_bsn_h_yn, goods.gd_bsn_p_yn,
        goods.gd_mon_yn, goods.gd_tue_yn, goods.gd_wed_yn,
        goods.gd_thu_yn, goods.gd_fri_yn, goods.gd_sat_yn,
        goods.gd_sun_yn,
        goods.cret_usrid, goods.cret_dt,
        goods.mod_usrid, goods.mod_dt,
        goods_minor.gdmj_id,
        goods_major.gdh_id
    FROM goods WITH(NOLOCK)
    LEFT OUTER JOIN goods_minor WITH(NOLOCK)
        ON goods.h_id = goods_minor.h_id
        AND goods.s_id = goods_minor.s_id
        AND goods.shop_id = goods_minor.shop_id
        AND goods.gdmr_id = goods_minor.gdmr_id
    LEFT OUTER JOIN goods_major WITH(NOLOCK)
        ON goods_minor.h_id = goods_major.h_id
        AND goods_minor.s_id = goods_major.s_id
        AND goods_minor.shop_id = goods_major.shop_id
        AND goods_minor.gdmj_id = goods_major.gdmj_id
    WHERE goods.h_id = ?
        AND goods.s_id = ?
        AND goods.shop_id = ?
        AND ISNULL(goods.gd_bsn_yn, 'Y') <> 'N'
    ORDER BY goods.live_yn DESC, goods.gdmr_id, goods.sort_no, goods.gd_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def save_soldout(conn: pyodbc.Connection, rows: list, username: str):
    """품절상태 일괄 UPDATE (수정된 행만)"""
    cur = conn.cursor()
    update_count = 0

    update_sql = """
    UPDATE goods
    SET gd_dp_spc_yn = ?,
        live_yn = ?,
        gd_bsn_fm_tm = ?,
        gd_bsn_to_tm = ?,
        gd_bsn_h_yn = ?,
        gd_bsn_p_yn = ?,
        gd_mon_yn = ?,
        gd_tue_yn = ?,
        gd_wed_yn = ?,
        gd_thu_yn = ?,
        gd_fri_yn = ?,
        gd_sat_yn = ?,
        gd_sun_yn = ?,
        mod_usrid = ?,
        mod_dt = GETDATE()
    WHERE h_id = ?
        AND s_id = ?
        AND shop_id = ?
        AND gd_id = ?
    """

    for r in rows:
        cur.execute(update_sql, (
            r.get('gd_dp_spc_yn', 'N'),
            r.get('live_yn', 'Y'),
            r.get('gd_bsn_fm_tm', '0000'),
            r.get('gd_bsn_to_tm', '2359'),
            r.get('gd_bsn_h_yn', 'Y'),
            r.get('gd_bsn_p_yn', 'Y'),
            r.get('gd_mon_yn', 'Y'),
            r.get('gd_tue_yn', 'Y'),
            r.get('gd_wed_yn', 'Y'),
            r.get('gd_thu_yn', 'Y'),
            r.get('gd_fri_yn', 'Y'),
            r.get('gd_sat_yn', 'Y'),
            r.get('gd_sun_yn', 'Y'),
            username,
            r.get('h_id'),
            r.get('s_id'),
            r.get('shop_id'),
            r.get('gd_id'),
        ))
        update_count += cur.rowcount

    conn.commit()
    return {"saved": update_count}
