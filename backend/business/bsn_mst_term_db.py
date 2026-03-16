"""
bsn_mst_term_db.py – 기간별 분석 DB 함수
- 주별 / 요일별 / 월별 / 분기별 매출 집계 조회
- stt_bsn_mst 테이블 기준, shop 테이블 조인
"""

import pyodbc
from decimal import Decimal
from typing import List, Dict, Any


def _convert_row(columns: list, row: tuple) -> Dict[str, Any]:
    """행 데이터를 딕셔너리로 변환 (datetime → isoformat, Decimal → float/int)"""
    result = {}
    for col, val in zip(columns, row):
        if hasattr(val, 'isoformat'):
            val = val.isoformat()
        elif isinstance(val, Decimal):
            val = int(val) if val == int(val) else float(val)
        result[col] = val
    return result


def _build_select(group_expr: str, group_alias: str, extra_select: str = "") -> str:
    """공통 SELECT 절 생성 – group_expr에 따라 기간 구분 컬럼이 달라짐"""
    return f"""
        SELECT {group_expr} AS {group_alias},
               {extra_select + ',' if extra_select else ''}
               shop.shop_nm AS shop_shop_nm,
               shop.sort_no AS shop_sort_no,
               shop.memo    AS shop_memo,
               COUNT(sbm.bsn_dt)          AS day_cnt,
               MIN(sbm.bsn_dt)            AS day_min,
               MAX(sbm.bsn_dt)            AS day_max,
               SUM(sbm.sb_amt)            AS sb_amt,
               SUM(sbm.sb_rtn_amt)        AS sb_rtn_amt,
               SUM(sbm.sb_ccl_amt)        AS sb_ccl_amt,
               SUM(sbm.sb_dst_amt) + SUM(sbm.sb_gd_dst_amt) AS sb_dst_amt,
               SUM(sbm.sb_dst_amt)        AS cal_sb_dst_amt,
               SUM(sbm.sb_real_amt)       AS sb_real_amt,
               SUM(sbm.sb_vos_amt)        AS sb_vos_amt,
               SUM(sbm.sb_tax_amt)        AS sb_tax_amt,
               SUM(sbm.sb_taxf_amt)       AS sb_taxf_amt,
               SUM(sbm.sb_trd_amt)        AS sb_trd_amt,
               SUM(sbm.sb_rcb_amt)        AS sb_rcb_amt,
               SUM(sbm.sb_cash_amt)       AS sb_cash_amt,
               SUM(sbm.sb_crt_amt)        AS sb_crt_amt,
               SUM(sbm.sb_vcr_amt)        AS sb_vcr_amt,
               SUM(sbm.sb_tick_amt)       AS sb_tick_amt,
               SUM(sbm.sb_pnt_amt)        AS sb_pnt_amt,
               SUM(sbm.sb_cs_pnt_amt)     AS sb_cs_pnt_amt,
               SUM(sbm.sb_oln_amt)        AS sb_oln_amt,
               SUM(sbm.sb_ccl_cnt)        AS sb_ccl_cnt,
               SUM(sbm.sb_rtn_cnt)        AS sb_rtn_cnt,
               SUM(sbm.sb_ord_cnt)        AS sb_ord_cnt,
               SUM(sbm.sb_shop_cnt)       AS sb_shop_cnt,
               SUM(sbm.sb_pkg_cnt)        AS sb_pkg_cnt,
               SUM(sbm.sb_dlr_cnt)        AS sb_dlr_cnt,
               SUM(sbm.sb_cash_rct_cnt)   AS sb_cash_rct_cnt,
               SUM(sbm.sb_cash_rct_amt)   AS sb_cash_rct_amt,
               SUM(sbm.sb_vst_cnt)        AS sb_vst_cnt,
               AVG(ISNULL(sbm.sb_tb_trv_per, 0)) AS sb_tb_trv_per
          FROM stt_bsn_mst AS sbm WITH(NOLOCK)
          JOIN shop WITH(NOLOCK)
            ON sbm.h_id = shop.h_id
           AND sbm.s_id = shop.s_id
           AND sbm.shop_id = shop.shop_id
         WHERE sbm.h_id = ?
           AND sbm.s_id = ?
           AND sbm.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN sbm.shop_id ELSE ? END
           AND sbm.bsn_dt BETWEEN ? AND ?
    """


def _build_group_by(group_expr: str, extra_group: str = "") -> str:
    """공통 GROUP BY 절"""
    extra = f", {extra_group}" if extra_group else ""
    return f" GROUP BY {group_expr}{extra}, shop.shop_nm, shop.sort_no, shop.memo"


def fetch_term_week(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: str, to_dt: str,
    datefirst: int = 7,
) -> List[Dict[str, Any]]:
    """주별 매출 조회 (datefirst: 7=일요일, 1=월요일)"""
    cur = conn.cursor()
    # 주차 시작 요일 설정
    cur.execute(f"SET DATEFIRST {datefirst}")

    group_expr = "DATEPART(week, sbm.bsn_dt)"
    sql = _build_select(group_expr, "week_num")
    sql += _build_group_by(group_expr)
    sql += " ORDER BY shop.sort_no, shop.shop_nm, week_num"

    cur.execute(sql, h_id, s_id, shop_id, shop_id, fm_dt, to_dt)
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()

    # 주차 시작 요일 원상복귀
    if datefirst != 7:
        cur.execute("SET DATEFIRST 7")

    return [_convert_row(columns, row) for row in rows]


def fetch_term_weekday(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: str, to_dt: str,
) -> List[Dict[str, Any]]:
    """요일별 매출 조회"""
    group_expr = "DATEPART(weekday, sbm.bsn_dt)"
    extra_select = "DATENAME(weekday, sbm.bsn_dt) AS week_name"
    extra_group = "DATENAME(weekday, sbm.bsn_dt)"

    sql = _build_select(group_expr, "week_num", extra_select)
    sql += _build_group_by(group_expr, extra_group)
    sql += " ORDER BY shop.sort_no, shop.shop_nm, DATEPART(weekday, sbm.bsn_dt)"

    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, shop_id, fm_dt, to_dt)
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    return [_convert_row(columns, row) for row in rows]


def fetch_term_month(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: str, to_dt: str,
) -> List[Dict[str, Any]]:
    """월별 매출 조회"""
    group_expr = "LEFT(CONVERT(varchar(10), sbm.bsn_dt, 126), 7)"

    sql = _build_select(group_expr, "day_cd")
    sql += _build_group_by(group_expr)
    sql += " ORDER BY shop.sort_no, shop.shop_nm, day_cd"

    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, shop_id, fm_dt, to_dt)
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    return [_convert_row(columns, row) for row in rows]


def fetch_term_quarter(
    conn: pyodbc.Connection,
    h_id: str, s_id: str, shop_id: str,
    fm_dt: str, to_dt: str,
) -> List[Dict[str, Any]]:
    """분기별 매출 조회"""
    group_expr = (
        "CAST(DATEPART(yy, sbm.bsn_dt) AS varchar(4)) + ' / ' + "
        "CAST(DATEPART(Quarter, sbm.bsn_dt) AS varchar(2))"
    )

    sql = _build_select(group_expr, "day_cd")
    sql += _build_group_by(group_expr)
    sql += " ORDER BY shop.sort_no, shop.shop_nm, day_cd"

    cur = conn.cursor()
    cur.execute(sql, h_id, s_id, shop_id, shop_id, fm_dt, to_dt)
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    return [_convert_row(columns, row) for row in rows]
