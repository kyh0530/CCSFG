"""직원 공통 - DB 함수 (직원 드롭다운 조회 등)"""

from decimal import Decimal

import pyodbc


def _rows_to_dicts(cur):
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


def fetch_suser_minor_list(conn: pyodbc.Connection, h_id: str, s_id: str,
                           shop_id: str, st: str = 'E'):
    """
    직원분류 드롭다운용 목록 조회.
    st: 'E'=근태분류(SUSER.SUSERMR_EMP_ID) / 'B'=판매분류(SUSER.SUSERMR_BSN_ID).
        SUSERMR_ST='A'(전체)는 항상 포함.
    분류 마스터는 매장별 또는 본사(SHOP_ID='ALL') 공통으로 등록되므로
      shop_id='ALL' → 브랜드 전체 매장 분류, 특정 매장 → 자기 매장 + 본사(ALL).
    매장별로 같은 ID/명칭이 중복 등록될 수 있어 GROUP BY로 1건씩만 반환.
    """
    cur = conn.cursor()
    sql = """
        SELECT m.SUSERMR_ID AS SUSERMR_ID,
               m.SUSERMR_NM AS SUSERMR_NM
          FROM SUSER_MINOR m WITH(NOLOCK)
         WHERE m.H_ID = ?
           AND m.S_ID = ?
           AND (? = 'ALL' OR m.SHOP_ID = ? OR m.SHOP_ID = 'ALL')
           AND (m.SUSERMR_ST = 'A' OR m.SUSERMR_ST = ?)
           AND m.LIVE_YN = 'Y'
           AND m.SUSERMR_NM IS NOT NULL AND m.SUSERMR_NM <> ''
         GROUP BY m.SUSERMR_ID, m.SUSERMR_NM
         ORDER BY MIN(m.SORT_NO), m.SUSERMR_NM
    """
    cur.execute(sql, (h_id, s_id, shop_id, shop_id, st))
    return _rows_to_dicts(cur)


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
               ISNULL(sh.SHOP_NM, a.SHOP_ID) AS SHOP_NM,
               ISNULL(a.SUSERMR_EMP_ID, '')  AS SUSERMR_EMP_ID,
               a.LIVE_YN,
               a.SUSER_FM_DT,
               a.SUSER_DEPEND_CNT
          FROM SUSER a WITH(NOLOCK)
          LEFT JOIN SHOP sh WITH(NOLOCK)
            ON sh.H_ID = a.H_ID AND sh.S_ID = a.S_ID AND sh.SHOP_ID = a.SHOP_ID
         WHERE a.H_ID    = ?
           AND a.S_ID    = ?
           AND a.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN a.SHOP_ID ELSE ? END
           AND a.LIVE_YN = 'Y'
         ORDER BY a.SHOP_ID, a.SUSER_NM
    """
    cur.execute(sql, (h_id, s_id, shop_id, shop_id))
    return _rows_to_dicts(cur)
