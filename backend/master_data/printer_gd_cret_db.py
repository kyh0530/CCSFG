"""
프린터상품 등록 - DB 함수
pos_printer_gd 테이블 CRUD + 프린터 드롭다운 + 상품 마스터 조회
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


def fetch_printer_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """프린터 드롭다운 목록 (주문 프린터만, d_pos_printer_dddw_list 기반)"""
    sql = """
    SELECT PPRT_ID AS pprt_id, PPRT_NM AS pprt_nm, sort_no
    FROM pos_printer WITH(NOLOCK)
    WHERE h_id = ?
      AND s_id = ?
      AND shop_id = ?
      AND ISNULL(live_yn, 'Y') = 'Y'
      AND PPRT_ODR_YN = 'Y'
    ORDER BY sort_no, pprt_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_printer_gd_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                          shop_id: str, live_yn: str):
    """프린터상품 목록 조회 (d_pos_printer_gd_cret 기반)"""
    sql = """
    SELECT
        ISNULL(goods.gd_nm, '') AS goods_gd_nm,
        ppg.h_id, ppg.s_id, ppg.shop_id,
        ppg.pprt_id, ppg.ppg_no, ppg.gd_id,
        ppg.stbmr_id, ppg.ppg_gd_nm,
        ppg.live_yn, ppg.if_id, ppg.memo, ppg.info,
        ppg.sort_no,
        ppg.cret_usrid, ppg.cret_dt,
        ppg.mod_usrid, ppg.mod_dt
    FROM pos_printer_gd ppg WITH(NOLOCK)
    LEFT OUTER JOIN goods WITH(NOLOCK)
        ON ppg.h_id = goods.h_id
       AND ppg.s_id = goods.s_id
       AND ppg.shop_id = goods.shop_id
       AND ppg.gd_id = goods.gd_id
    WHERE ppg.h_id = ?
      AND ppg.s_id = ?
      AND ppg.shop_id = ISNULL(?, 'ALL')
      AND ppg.live_yn = CASE ? WHEN 'Y' THEN ppg.live_yn ELSE 'Y' END
    ORDER BY ppg.pprt_id, ppg.ppg_no
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, live_yn))
    return _rows_to_dicts(cur)


def fetch_goods_for_printer(conn: pyodbc.Connection, h_id: str, s_id: str,
                            shop_id: str):
    """상품 마스터 목록 (프린터상품 등록용 좌측 패널)"""
    sql = """
    SELECT
        goods.h_id, goods.s_id, goods.shop_id,
        goods.gd_id, goods.gd_nm, goods.gd_prt_nm,
        goods.gdmr_id,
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
      AND goods.shop_id = ISNULL(?, 'ALL')
      AND ISNULL(goods.gd_dp_spc_yn, 'N') = 'N'
      AND goods.live_yn = 'Y'
    ORDER BY goods.gd_id
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def get_next_ppg_no(conn: pyodbc.Connection, h_id: str, s_id: str,
                    shop_id: str, pprt_id: str):
    """다음 ppg_no 채번"""
    sql = """
    SELECT ISNULL(MAX(ppg_no), 0) + 1 AS next_no
    FROM pos_printer_gd WITH(NOLOCK)
    WHERE h_id = ? AND s_id = ? AND shop_id = ? AND pprt_id = ?
    """
    cur = conn.cursor()
    cur.execute(sql, (h_id, s_id, shop_id, pprt_id))
    row = cur.fetchone()
    return row[0] if row else 1


def save_printer_gd(conn: pyodbc.Connection, h_id: str, s_id: str,
                    shop_id: str, pprt_id: str, rows: list, username: str):
    """프린터상품 저장 (신규: INSERT, 수정: UPDATE)"""
    cur = conn.cursor()
    saved = 0

    # 현재 max ppg_no 조회 (신규 행 채번용)
    next_no = get_next_ppg_no(conn, h_id, s_id, shop_id, pprt_id)

    for r in rows:
        ppg_no = r.get('ppg_no')
        gd_id = r.get('gd_id', '')
        ppg_gd_nm = r.get('ppg_gd_nm', '')
        live_yn = r.get('live_yn', 'Y')
        stbmr_id = r.get('stbmr_id', '')
        if_id = r.get('if_id', '')
        memo = r.get('memo', '')
        info = r.get('info', '')
        sort_no = r.get('sort_no', 0)
        is_new = r.get('_isNew', False)

        if is_new or ppg_no is None or ppg_no == 0:
            # INSERT
            cur.execute("""
                INSERT INTO pos_printer_gd
                    (h_id, s_id, shop_id, pprt_id, ppg_no, gd_id,
                     stbmr_id, ppg_gd_nm, live_yn, if_id, memo, info,
                     sort_no, cret_usrid, cret_dt, mod_usrid, mod_dt)
                VALUES (?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?, ?,
                        ?, ?, GETDATE(), ?, GETDATE())
            """, (h_id, s_id, shop_id, pprt_id, next_no, gd_id,
                  stbmr_id, ppg_gd_nm, live_yn, if_id, memo, info,
                  sort_no, username, username))
            next_no += 1
        else:
            # UPDATE
            cur.execute("""
                UPDATE pos_printer_gd
                SET gd_id = ?, stbmr_id = ?, ppg_gd_nm = ?,
                    live_yn = ?, if_id = ?, memo = ?, info = ?,
                    sort_no = ?, mod_usrid = ?, mod_dt = GETDATE()
                WHERE h_id = ? AND s_id = ? AND shop_id = ?
                  AND pprt_id = ? AND ppg_no = ?
            """, (gd_id, stbmr_id, ppg_gd_nm,
                  live_yn, if_id, memo, info,
                  sort_no, username,
                  h_id, s_id, shop_id, pprt_id, ppg_no))
        saved += 1

    conn.commit()
    return {"saved": saved}


def delete_printer_gd(conn: pyodbc.Connection, h_id: str, s_id: str,
                      shop_id: str, rows: list):
    """프린터상품 삭제"""
    cur = conn.cursor()
    deleted = 0

    for r in rows:
        pprt_id = r.get('pprt_id', '')
        ppg_no = r.get('ppg_no', 0)
        if not pprt_id or not ppg_no:
            continue
        cur.execute("""
            DELETE FROM pos_printer_gd
            WHERE h_id = ? AND s_id = ? AND shop_id = ?
              AND pprt_id = ? AND ppg_no = ?
        """, (h_id, s_id, shop_id, pprt_id, ppg_no))
        deleted += 1

    conn.commit()
    return {"deleted": deleted}
