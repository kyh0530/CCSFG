"""
생산조회 리포트 - DB 함수
PRODUCT_ENTRY 기준 기간별 합산/일자별 내역 조회

공통 필터:
  - 상품명 LIKE
  - 상품ID LIKE
  - 상품바코드 LIKE
  - 구분: ALL/G(판매상품 goods)/P(반제품 product)
"""
import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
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


def _common_where_filters(src: str, gd_nm: str, gd_id: str, gd_barcode: str):
    """
    공통 WHERE 절·파라미터 생성. 위 SELECT에서 JOIN 별칭:
      pe = product_entry, p = product, g = goods
    반환: (where_clause_str, params_tuple)
    """
    where = []
    params = []

    # 구분 (전체 / G=상품 / P=제품)
    if src == 'G':
        where.append("g.gd_id IS NOT NULL")
    elif src == 'P':
        where.append("p.prd_id IS NOT NULL")
    # else: 전체 — 추가 조건 없음

    # 상품명 LIKE
    if gd_nm:
        where.append("(COALESCE(p.prd_nm, g.gd_nm, '') LIKE ?)")
        params.append(f"%{gd_nm}%")

    # 상품ID LIKE
    if gd_id:
        where.append("(pe.prd_id LIKE ?)")
        params.append(f"%{gd_id}%")

    # 바코드 LIKE (goods 만 보유)
    if gd_barcode:
        where.append("(ISNULL(g.gd_barcode, '') LIKE ?)")
        params.append(f"%{gd_barcode}%")

    where_str = (" AND " + " AND ".join(where)) if where else ""
    return where_str, tuple(params)


# ────────────────── Tab1: 기간별 합산 ──────────────────

def fetch_period_sum(conn: pyodbc.Connection,
                     h_id: str, s_id: str, shop_id: str,
                     from_dt: str, to_dt: str,
                     src: str = 'ALL',
                     gd_nm: str = '', gd_id: str = '', gd_barcode: str = ''):
    """기간별 품목 합산 (한 행 = 한 품목)"""
    extra_where, extra_params = _common_where_filters(src, gd_nm, gd_id, gd_barcode)

    sql = f"""
    SELECT pe.prd_id,
           COALESCE(p.prd_nm, g.gd_nm) AS prd_nm,
           CASE WHEN p.prd_id IS NOT NULL THEN 'P' ELSE 'G' END AS src,
           ISNULL(g.unit_id, 'EA') AS unit_id,
           ISNULL(g.gd_barcode, '') AS gd_barcode,
           COALESCE(g.gd_uc, p.prd_add_crg, 0) AS prd_uc,
           SUM(ISNULL(pe.prd_qty, 0)) AS prd_qty,
           SUM(ISNULL(pe.prd_amt, 0)) AS prd_amt,
           COUNT(DISTINCT pe.prd_dt) AS prd_days,
           MIN(pe.prd_dt) AS first_dt,
           MAX(pe.prd_dt) AS last_dt
      FROM product_entry pe WITH(NOLOCK)
      LEFT JOIN product p WITH(NOLOCK)
             ON pe.h_id = p.h_id AND pe.s_id = p.s_id AND pe.shop_id = p.shop_id
            AND pe.prd_id = p.prd_id
      LEFT JOIN goods g WITH(NOLOCK)
             ON pe.h_id = g.h_id AND pe.s_id = g.s_id AND pe.shop_id = g.shop_id
            AND pe.prd_id = g.gd_id
     WHERE pe.h_id = ? AND pe.s_id = ?
       AND pe.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN pe.shop_id ELSE ? END
       AND pe.prd_dt >= ? AND pe.prd_dt <= ?
       AND ISNULL(pe.live_yn, 'Y') = 'Y'
       {extra_where}
     GROUP BY pe.prd_id,
              COALESCE(p.prd_nm, g.gd_nm),
              CASE WHEN p.prd_id IS NOT NULL THEN 'P' ELSE 'G' END,
              ISNULL(g.unit_id, 'EA'),
              ISNULL(g.gd_barcode, ''),
              COALESCE(g.gd_uc, p.prd_add_crg, 0)
     ORDER BY SUM(ISNULL(pe.prd_qty, 0)) DESC, prd_nm
    """
    cur = conn.cursor()
    base_params = (h_id, s_id, shop_id, shop_id, from_dt, to_dt)
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, base_params + extra_params))
    return _rows_to_dicts(cur)


# ────────────────── Tab2: 일자별 내역 ──────────────────

def fetch_day_detail(conn: pyodbc.Connection,
                     h_id: str, s_id: str, shop_id: str,
                     from_dt: str, to_dt: str,
                     src: str = 'ALL',
                     gd_nm: str = '', gd_id: str = '', gd_barcode: str = ''):
    """일자별 생산내역 (한 행 = 한 PRODUCT_ENTRY 행)"""
    extra_where, extra_params = _common_where_filters(src, gd_nm, gd_id, gd_barcode)

    sql = f"""
    SELECT pe.prd_dt,
           pe.shop_id,
           pe.suser_id,
           pe.prd_no,
           pe.prd_id,
           COALESCE(p.prd_nm, g.gd_nm) AS prd_nm,
           CASE WHEN p.prd_id IS NOT NULL THEN 'P' ELSE 'G' END AS src,
           ISNULL(g.unit_id, 'EA') AS unit_id,
           ISNULL(g.gd_barcode, '') AS gd_barcode,
           COALESCE(g.gd_uc, p.prd_add_crg, 0) AS prd_uc,
           ISNULL(pe.prd_qty, 0) AS prd_qty,
           ISNULL(pe.prd_amt, 0) AS prd_amt,
           ISNULL(pe.memo, '') AS memo,
           pe.cret_usrid, pe.cret_dt
      FROM product_entry pe WITH(NOLOCK)
      LEFT JOIN product p WITH(NOLOCK)
             ON pe.h_id = p.h_id AND pe.s_id = p.s_id AND pe.shop_id = p.shop_id
            AND pe.prd_id = p.prd_id
      LEFT JOIN goods g WITH(NOLOCK)
             ON pe.h_id = g.h_id AND pe.s_id = g.s_id AND pe.shop_id = g.shop_id
            AND pe.prd_id = g.gd_id
     WHERE pe.h_id = ? AND pe.s_id = ?
       AND pe.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN pe.shop_id ELSE ? END
       AND pe.prd_dt >= ? AND pe.prd_dt <= ?
       AND ISNULL(pe.live_yn, 'Y') = 'Y'
       {extra_where}
     ORDER BY pe.prd_dt DESC, prd_nm, pe.prd_no
    """
    cur = conn.cursor()
    base_params = (h_id, s_id, shop_id, shop_id, from_dt, to_dt)
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, base_params + extra_params))
    return _rows_to_dicts(cur)
