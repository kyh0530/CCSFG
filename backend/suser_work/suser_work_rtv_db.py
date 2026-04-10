"""근무일지 - DB 함수"""

from decimal import Decimal

import pyodbc


def fetch_work_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                    from_dt: str, to_dt: str, suser_id: str = ""):
    """
    근무일지 목록 조회.
    suser_id가 빈 문자열이면 전체 직원.
    """
    cur = conn.cursor()
    sql = """
        SELECT w.SUSER_ID,
               u.SUSER_NM,
               w.SUW_DT,
               w.SUW_FM_TM,
               w.SUW_TO_TM,
               w.SUW_TOT_TM,
               w.SUW_OT_TM,
               w.SUW_NIGHT_TM,
               w.SUW_LTE_YN,
               w.SUW_LTE_MM,
               w.SUW_LVE_YN,
               w.SUW_LVE_MM,
               w.SUW_ABS_YN,
               w.MEMO,
               w.SUW_NO
          FROM SUSER_WORK w WITH(NOLOCK)
          JOIN SUSER u WITH(NOLOCK)
            ON u.H_ID = w.H_ID AND u.S_ID = w.S_ID
           AND u.SHOP_ID = w.SHOP_ID AND u.SUSER_ID = w.SUSER_ID
         WHERE w.H_ID    = ?
           AND w.S_ID    = ?
           AND w.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN w.SHOP_ID ELSE ? END
           AND w.SUW_DT BETWEEN ? AND ?
           AND (? = '' OR w.SUSER_ID = ?)
         ORDER BY w.SUW_DT, u.SUSER_NM, w.SUW_NO
    """
    cur.execute(sql, (h_id, s_id, shop_id, shop_id, from_dt, to_dt, suser_id, suser_id))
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


def save_work(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
              rows: list, username: str):
    """
    근무일지 저장 (MERGE).
    rows: [{SUSER_ID, SUW_DT, SUW_NO, SUW_FM_TM, SUW_TO_TM, ...}, ...]
    SUW_NO가 0 또는 없으면 신규 채번.
    """
    cur = conn.cursor()
    saved = 0
    for row in rows:
        suser_id = row.get('SUSER_ID', '')
        suw_dt = row.get('SUW_DT', '')
        suw_no = int(row.get('SUW_NO', 0) or 0)

        if not suser_id or not suw_dt:
            continue

        # 신규 채번
        if suw_no == 0:
            cur.execute("""
                SELECT ISNULL(MAX(SUW_NO), 0) + 1
                  FROM SUSER_WORK WITH(NOLOCK)
                 WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
                   AND SUSER_ID = ? AND SUW_DT = ?
            """, (h_id, s_id, shop_id, suser_id, suw_dt))
            suw_no = cur.fetchone()[0]

        sql = """
            MERGE INTO SUSER_WORK AS T
            USING (SELECT ? AS H_ID, ? AS S_ID, ? AS SHOP_ID,
                          ? AS SUSER_ID, ? AS SUW_DT, ? AS SUW_NO) AS S
               ON T.H_ID = S.H_ID AND T.S_ID = S.S_ID AND T.SHOP_ID = S.SHOP_ID
              AND T.SUSER_ID = S.SUSER_ID AND T.SUW_DT = S.SUW_DT AND T.SUW_NO = S.SUW_NO
            WHEN MATCHED THEN
                UPDATE SET SUW_FM_TM    = ?,
                           SUW_TO_TM    = ?,
                           SUW_TOT_TM   = ?,
                           SUW_OT_TM    = ?,
                           SUW_NIGHT_TM = ?,
                           SUW_LTE_YN   = ?,
                           SUW_LTE_MM   = ?,
                           SUW_LVE_YN   = ?,
                           SUW_LVE_MM   = ?,
                           SUW_ABS_YN   = ?,
                           MEMO         = ?,
                           MOD_USRID    = ?,
                           MOD_DT       = GETDATE()
            WHEN NOT MATCHED THEN
                INSERT (H_ID, S_ID, SHOP_ID, SUSER_ID, SUW_DT, SUW_NO,
                        SUW_FM_TM, SUW_TO_TM, SUW_TOT_TM, SUW_OT_TM, SUW_NIGHT_TM,
                        SUW_LTE_YN, SUW_LTE_MM, SUW_LVE_YN, SUW_LVE_MM,
                        SUW_ABS_YN, MEMO, LIVE_YN, CRET_USRID, CRET_DT)
                VALUES (?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, 'Y', ?, GETDATE());
        """
        vals_common = [
            row.get('SUW_FM_TM', None),
            row.get('SUW_TO_TM', None),
            row.get('SUW_TOT_TM', 0),
            row.get('SUW_OT_TM', 0),
            row.get('SUW_NIGHT_TM', 0),
            row.get('SUW_LTE_YN', 'N'),
            row.get('SUW_LTE_MM', 0),
            row.get('SUW_LVE_YN', 'N'),
            row.get('SUW_LVE_MM', 0),
            row.get('SUW_ABS_YN', 'N'),
            row.get('MEMO', ''),
        ]
        params = [h_id, s_id, shop_id, suser_id, suw_dt, suw_no]  # USING 절
        params += vals_common  # UPDATE SET
        params += [username]   # MOD_USRID
        params += [h_id, s_id, shop_id, suser_id, suw_dt, suw_no]  # INSERT 키
        params += vals_common  # INSERT 값
        params += [username]   # CRET_USRID

        cur.execute(sql, params)
        saved += 1

    conn.commit()
    return saved


def delete_work(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                suser_id: str, suw_dt: str, suw_no: int):
    """근무일지 삭제 (단건)."""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM SUSER_WORK
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
           AND SUSER_ID = ? AND SUW_DT = ? AND SUW_NO = ?
    """, (h_id, s_id, shop_id, suser_id, suw_dt, suw_no))
    cnt = cur.rowcount
    conn.commit()
    return cnt
