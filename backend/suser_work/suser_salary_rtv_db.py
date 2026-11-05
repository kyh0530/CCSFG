"""급여 조회 - DB 함수"""

from decimal import Decimal

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)


def fetch_salary_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                      from_dt: str, to_dt: str, suser_id: str = ""):
    """
    급여 목록 조회.
    suser_id가 빈 문자열이면 전체 직원.
    """
    cur = conn.cursor()
    sql = """
        SELECT s.SUSER_ID,
               u.SUSER_NM,
               s.SUS_DT,
               s.SUS_NO,
               s.SUD_WK_ST,
               s.SUS_BS_AMT,
               s.SUS_AMT,
               s.SUS_ADD_AMT,
               s.SUS_NIGHT_AMT,
               s.SUS_HDAY_AMT,
               s.SUS_WHDAY_AMT,
               s.SUS_ANNUAL_AMT,
               s.SUS_COM_AMT,
               s.SUS_MEAL_AMT,
               s.SUS_TRNSP_AMT,
               s.SUS_SUM_AMT,
               s.SUS_DEDUCT_AMT,
               s.SUS_NET_AMT,
               s.SUS_STT_YN,
               s.SUS_ATC_CNT,
               s.SUS_ABC_CNT,
               s.SUS_WORK_TM
          FROM SUSER_SALARY s WITH(NOLOCK)
          JOIN SUSER u WITH(NOLOCK)
            ON u.H_ID = s.H_ID AND u.S_ID = s.S_ID
           AND u.SHOP_ID = s.SHOP_ID AND u.SUSER_ID = s.SUSER_ID
         WHERE s.H_ID    = ?
           AND s.S_ID    = ?
           AND s.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN s.SHOP_ID ELSE ? END
           AND s.SUS_DT BETWEEN ? AND ?
           AND (? = '' OR s.SUSER_ID = ?)
         ORDER BY s.SUS_DT, u.SUSER_NM, s.SUS_NO
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, from_dt, to_dt, suser_id, suser_id)))
    columns = [desc[0] for desc in cur.description]
    rows = []
    for row in cur.fetchall():
        r = {}
        for i, val in enumerate(row):
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            elif isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            r[columns[i]] = val
        rows.append(r)
    return rows


def fetch_salary_detail(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                        sus_dt: str, suser_id: str, sus_no: int):
    """급여 상세 조회 (1건)."""
    cur = conn.cursor()
    sql = """
        SELECT s.*,
               u.SUSER_NM,
               u.SUSER_FM_DT,
               u.SUSER_DEPEND_CNT
          FROM SUSER_SALARY s WITH(NOLOCK)
          JOIN SUSER u WITH(NOLOCK)
            ON u.H_ID = s.H_ID AND u.S_ID = s.S_ID
           AND u.SHOP_ID = s.SHOP_ID AND u.SUSER_ID = s.SUSER_ID
         WHERE s.H_ID     = ?
           AND s.S_ID     = ?
           AND s.SHOP_ID  = ?
           AND s.SUS_DT   = ?
           AND s.SUSER_ID = ?
           AND s.SUS_NO   = ?
    """
    cur.execute(sql, (h_id, s_id, shop_id, sus_dt, suser_id, sus_no))
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return {}
    r = {}
    for i, val in enumerate(row):
        if hasattr(val, 'isoformat'):
            val = val.isoformat()
        elif isinstance(val, Decimal):
            val = int(val) if val == int(val) else float(val)
        r[columns[i]] = val
    return r
