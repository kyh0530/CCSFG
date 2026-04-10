"""직원 공통 - DB 함수 (직원 드롭다운 조회 등)"""

from decimal import Decimal

import pyodbc


def fetch_staff_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """
    직원 드롭다운용 목록 조회.
    재직중(SUSER_LIVE_YN='Y') 직원만 반환.
    shop_id='ALL'이면 전체 매장 직원.
    """
    cur = conn.cursor()
    sql = """
        SELECT a.SUSER_ID,
               a.SUSER_NM,
               a.SHOP_ID,
               a.LIVE_YN,
               a.SUSER_FM_DT,
               a.SUSER_DEPEND_CNT
          FROM SUSER a WITH(NOLOCK)
         WHERE a.H_ID    = ?
           AND a.S_ID    = ?
           AND a.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN a.SHOP_ID ELSE ? END
           AND a.LIVE_YN = 'Y'
         ORDER BY a.SUSER_NM
    """
    cur.execute(sql, (h_id, s_id, shop_id, shop_id))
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
