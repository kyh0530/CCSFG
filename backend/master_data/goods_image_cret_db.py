"""
상품 이미지 등록 - DB 함수
sys_file_dtl 테이블 (이미지 파일 정보) + goods 테이블 (gd_img_file_no, gd_img_path 업데이트)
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


def fetch_minor_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """소분류 목록 조회 (goods_minor + goods_transform_minor UNION)"""
    sql = """
    SELECT 'gdmr' AS flag, gdmr_id, gdmr_nm, sort_no
    FROM goods_minor WITH(NOLOCK)
    WHERE h_id = ?
      AND s_id = ?
      AND shop_id = ?
      AND live_yn = 'Y'
      AND ISNULL(gdmr_bsn_yn, 'Y') = 'Y'
      AND ISNULL(gdmr_dp_yn, 'Y') IN ('N', 'Y', 'I', '')

    UNION ALL

    SELECT 'gdtmr' AS flag, gdtmr_id AS gdmr_id, gdtmr_nm AS gdmr_nm,
           ISNULL(sort_no, 9999) AS sort_no
    FROM goods_transform_minor WITH(NOLOCK)
    WHERE h_id = ?
      AND s_id = ?
      AND shop_id = ?
      AND ISNULL(gdtmr_bsn_yn, 'Y') = 'Y'

    ORDER BY sort_no, gdmr_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_goods_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """상품 목록 조회 (d_goods_image_cret_rtv 기반, goods_minor + goods_transform UNION)"""
    sql = """
    SELECT
        goods.h_id, goods.s_id, goods.shop_id,
        goods.gd_id, REPLACE(goods.gd_nm, '(', ' (') AS gd_nm,
        goods.gdmr_id, goods_minor.gdmr_nm, goods.sort_no,
        ISNULL(goods.gd_uc, 0) AS gd_uc,
        ISNULL(gd_spl_st, 'N') AS gd_spl_st,
        ISNULL(sys_file_dtl.local_file_nm, '') AS gd_img_path,
        sys_file_dtl.file_size AS gd_image_size,
        gd_img_file_no
    FROM goods_minor WITH(NOLOCK), goods WITH(NOLOCK)
    LEFT OUTER JOIN sys_file_dtl WITH(NOLOCK)
        ON goods.gd_img_file_no = sys_file_dtl.file_dtl_no
    WHERE goods.h_id = goods_minor.h_id
      AND goods.s_id = goods_minor.s_id
      AND goods.shop_id = goods_minor.shop_id
      AND goods.gdmr_id = goods_minor.gdmr_id
      AND goods.live_yn = 'Y'
      AND ISNULL(goods.gd_dp_yn, 'Y') = 'Y'
      AND ISNULL(goods.gd_dp_spc_yn, 'N') <> 'Y'
      AND ISNULL(goods.gd_upp_st, 'N') IN ('N', 'R')
      AND ISNULL(goods_minor.gdmr_dp_yn, 'Y') IN ('', 'Y', 'N')
      AND goods.h_id = ?
      AND goods.s_id = ?
      AND goods.shop_id = ?

    UNION ALL

    SELECT
        goods.h_id, goods.s_id, goods.shop_id,
        goods.gd_id, REPLACE(goods.gd_nm, '(', ' (') AS gd_nm,
        goods_transform.gdmr_id, goods_transform_minor.gdtmr_nm AS gdmr_nm,
        goods_transform.sort_no,
        ISNULL(goods.gd_uc, 0) AS gd_uc,
        ISNULL(gd_spl_st, 'N') AS gd_spl_st,
        ISNULL(sys_file_dtl.local_file_nm, '') AS gd_img_path,
        sys_file_dtl.file_size AS gd_image_size,
        gd_img_file_no
    FROM goods_transform_minor WITH(NOLOCK), goods_transform WITH(NOLOCK), goods WITH(NOLOCK)
    LEFT OUTER JOIN sys_file_dtl WITH(NOLOCK)
        ON goods.gd_img_file_no = sys_file_dtl.file_dtl_no
    WHERE goods_transform.h_id = goods_transform_minor.h_id
      AND goods_transform.s_id = goods_transform_minor.s_id
      AND goods_transform.shop_id = goods_transform_minor.shop_id
      AND goods_transform.gdmr_id = goods_transform_minor.gdtmr_id
      AND goods.h_id = goods_transform.h_id
      AND goods.s_id = goods_transform.s_id
      AND goods.shop_id = goods_transform.shop_id
      AND goods.gd_id = goods_transform.gd_id
      AND goods.live_yn = 'Y'
      AND ISNULL(goods.gd_dp_yn, 'Y') = 'Y'
      AND ISNULL(goods.gd_dp_spc_yn, 'N') <> 'Y'
      AND ISNULL(goods.gd_upp_st, 'N') IN ('N', 'R')
      AND goods.h_id = ?
      AND goods.s_id = ?
      AND goods.shop_id = ?

    ORDER BY sort_no, gd_nm
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_image_info(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, gd_id: str):
    """상품 이미지 정보 조회 (dw_3: d_goods_image_cret 기반)"""
    sql = """
    SELECT
        file_dtl_no, file_dtl_st, file_path_1, file_path_2,
        file_path_3, file_path_4, file_path_5,
        local_file_nm, server_file_nm, live_yn, memo, info,
        sort_no, cret_usrid, cret_dt, mod_usrid, mod_dt, file_size,
        local_file_nm AS gd_image
    FROM sys_file_dtl WITH(NOLOCK)
    WHERE file_path_1 = ?
      AND file_path_2 = ?
      AND file_path_3 = ?
      AND file_path_5 = ?
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, gd_id))
    rows = _rows_to_dicts(cur)
    return rows[0] if rows else None


def insert_file_dtl(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                    gd_id: str, local_file_nm: str, server_file_nm: str,
                    file_size: int, username: str):
    """sys_file_dtl INSERT + goods.gd_img_file_no 업데이트

    레거시 'SQL Server' ODBC 드라이버에서 INSERT 후 별도 execute의
    SCOPE_IDENTITY() 가 NULL 을 반환하는 케이스가 있어 OUTPUT 절 사용.
    """
    cur = conn.cursor()

    sql_insert = """
    INSERT INTO sys_file_dtl (
        file_dtl_st, file_path_1, file_path_2, file_path_3, file_path_4,
        file_path_5, local_file_nm, server_file_nm, file_size,
        live_yn, cret_usrid, cret_dt
    )
    OUTPUT INSERTED.file_dtl_no
    VALUES (
        'GD_IMG', ?, ?, ?, 'GD_IMG',
        ?, ?, ?, ?,
        'Y', ?, GETDATE()
    )
    """
    cur.execute(sql_insert, (h_id, s_id, shop_id, gd_id,
                             local_file_nm, server_file_nm, file_size, username))
    row = cur.fetchone()
    file_dtl_no = int(row[0]) if row and row[0] is not None else None

    if file_dtl_no:
        sql_update = """
        UPDATE goods
        SET gd_img_path = ?, gd_img_file_no = ?
        WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
        """
        cur.execute(sql_update, (server_file_nm, file_dtl_no,
                                 h_id, s_id, shop_id, gd_id))

    conn.commit()
    return file_dtl_no


def update_file_dtl(conn: pyodbc.Connection, file_dtl_no: int,
                    local_file_nm: str, server_file_nm: str,
                    file_size: int, username: str,
                    h_id: str, s_id: str, shop_id: str, gd_id: str):
    """기존 이미지 교체: sys_file_dtl UPDATE + goods.gd_img_file_no 복구

    goods.gd_img_file_no 가 어떤 사유로 NULL 인 행도 정상 링크되도록 함께 갱신.
    """
    cur = conn.cursor()

    sql_update = """
    UPDATE sys_file_dtl
    SET local_file_nm = ?, server_file_nm = ?, file_size = ?,
        mod_usrid = ?, mod_dt = GETDATE()
    WHERE file_dtl_no = ?
    """
    cur.execute(sql_update, (local_file_nm, server_file_nm, file_size,
                             username, file_dtl_no))

    sql_goods = """
    UPDATE goods SET gd_img_path = ?, gd_img_file_no = ?
    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
    """
    cur.execute(sql_goods, (server_file_nm, file_dtl_no, h_id, s_id, shop_id, gd_id))

    conn.commit()


def delete_file_dtl(conn: pyodbc.Connection, file_dtl_no: int,
                    h_id: str, s_id: str, shop_id: str, gd_id: str):
    """이미지 삭제: sys_file_dtl DELETE + goods.gd_img_path, gd_img_file_no NULL"""
    cur = conn.cursor()

    cur.execute("DELETE FROM sys_file_dtl WHERE file_dtl_no = ?", (file_dtl_no,))

    sql_goods = """
    UPDATE goods SET gd_img_path = NULL, gd_img_file_no = NULL
    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND gd_id = ?
    """
    cur.execute(sql_goods, (h_id, s_id, shop_id, gd_id))

    conn.commit()
