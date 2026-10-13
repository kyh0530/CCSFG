"""매장마스터 수신관리 - DB 함수"""
from decimal import Decimal
import pyodbc
from common_db import build_bid_filter


def _convert_value(val):
    """DB 값을 JSON 직렬화 가능한 형태로 변환"""
    if val is None:
        return None
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    return val


def _rows_to_dicts(cur):
    """커서 결과를 dict 리스트로 변환"""
    columns = [desc[0] for desc in cur.description]
    return [
        {col: _convert_value(val) for col, val in zip(columns, row)}
        for row in cur.fetchall()
    ]


def fetch_shop_download_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                              b_id: str, shop_id: str, live_yn: str):
    """매장별 다운로드 설정 조회"""
    bid_sql, bid_params = build_bid_filter(b_id, "shop.b_id")
    cur = conn.cursor()
    cur.execute(f"""
        SELECT shop.shop_id,
               shop.shop_nm,
               ISNULL(shop.dn_goods_higher, 'N') AS dn_goods_higher,
               ISNULL(shop.dn_goods_major, 'N') AS dn_goods_major,
               ISNULL(shop.dn_goods_minor, 'N') AS dn_goods_minor,
               ISNULL(shop.dn_goods, 'N') AS dn_goods,
               ISNULL(shop.dn_goods_transform, 'N') AS dn_goods_transform,
               ISNULL(shop.dn_shop, 'N') AS dn_shop,
               ISNULL(shop.dn_voucher, 'N') AS dn_voucher,
               ISNULL(shop.dn_discount_minor, 'N') AS dn_discount_minor,
               ISNULL(shop.dn_discount, 'N') AS dn_discount,
               ISNULL(shop.dn_discount_goods, 'N') AS dn_discount_goods,
               ISNULL(shop.dn_print_form, 'N') AS dn_print_form,
               ISNULL(shop.dn_customer_use_style, 'N') AS dn_customer_use_style,
               ISNULL(shop.dn_suser_minor, 'N') AS dn_suser_minor,
               ISNULL(shop.dn_component, 'N') AS dn_component,
               ISNULL(shop.dn_pos, 'N') AS dn_pos,
               ISNULL(shop.dn_pos_printer_gd, 'N') AS dn_pos_printer_gd,
               ISNULL(shop.dn_goods_special_minor, 'N') AS dn_goods_special_minor,
               ISNULL(shop.dn_goods_special, 'N') AS dn_goods_special,
               ISNULL(shop.dn_stock_adjust, 'N') AS dn_stock_adjust,
               ISNULL(shop.dn_file, 'N') AS dn_file,
               ISNULL(shop.dn_trader, 'N') AS dn_trader,
               ISNULL(shop.dn_del_pps_minor, 'N') AS dn_del_pps_minor
          FROM shop WITH(NOLOCK)
         WHERE shop.h_id = ?
           AND shop.s_id = ?
           {bid_sql}
           AND shop.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop.shop_id ELSE ? END
           AND shop.live_yn = CASE ? WHEN 'Y' THEN 'Y' ELSE shop.live_yn END
         ORDER BY shop.shop_id
    """, (h_id, s_id, *bid_params, shop_id, shop_id, live_yn))
    return _rows_to_dicts(cur)


# 저장 대상 dn_ 컬럼 목록
DN_COLS = [
    'dn_goods_higher', 'dn_goods_major', 'dn_goods_minor', 'dn_goods',
    'dn_goods_transform', 'dn_shop', 'dn_voucher', 'dn_discount_minor',
    'dn_discount', 'dn_discount_goods', 'dn_print_form',
    'dn_customer_use_style', 'dn_suser_minor', 'dn_component',
    'dn_pos', 'dn_pos_printer_gd', 'dn_goods_special_minor',
    'dn_goods_special', 'dn_stock_adjust', 'dn_file', 'dn_trader',
    'dn_del_pps_minor',
]


def save_shop_download(conn: pyodbc.Connection, h_id: str, s_id: str,
                        rows: list, username: str):
    """매장별 다운로드 설정 일괄 저장 (dirty 행만)"""
    cur = conn.cursor()
    set_clause = ', '.join(f'{col} = ?' for col in DN_COLS)
    sql = f"""
        UPDATE shop
           SET {set_clause},
               mod_usrid = ?, mod_dt = GETDATE()
         WHERE h_id = ? AND s_id = ? AND shop_id = ?
    """
    cnt = 0
    for row in rows:
        params = [row.get(col, 'N') for col in DN_COLS]
        params += [username, h_id, s_id, row['shop_id']]
        cur.execute(sql, params)
        cnt += cur.rowcount
    conn.commit()
    return cnt
