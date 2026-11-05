"""근무 스케줄 설정 - DB 함수"""

from decimal import Decimal

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)


def fetch_schedule_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """
    매장 직원 스케줄 목록 조회.
    직원 정보와 JOIN하여 직원명 등 함께 반환.
    """
    cur = conn.cursor()
    sql = """
        SELECT d.SUD_NO,
               d.SUSER_ID,
               u.SUSER_NM,
               d.SUD_WK_ST,
               d.SUD_FM_TM,
               d.SUD_TO_TM,
               d.SUD_WK_PLAN,
               d.SUD_MONTH_AMT,
               d.SUD_WEEK_AMT,
               d.SUD_DAY_AMT,
               d.SUD_TIME_AMT,
               d.SUD_SCD_YN,
               d.SUD_FM_BS,
               d.SUD_TO_BS,
               d.SUD_ST,
               d.SUD_TOT_AMT,
               d.SUD_FM_DP_TM_FM,
               d.SUD_FM_DP_TM_TO,
               d.SUD_TO_DP_TM_FM,
               d.SUD_TO_DP_TM_TO,
               d.SUD_TAX_ST,
               d.LIVE_YN,
               d.MEMO,
               d.SORT_NO
          FROM SUSER_SCHEDULE d WITH(NOLOCK)
          JOIN SUSER u WITH(NOLOCK)
            ON u.H_ID = d.H_ID AND u.S_ID = d.S_ID
           AND u.SHOP_ID = d.SHOP_ID AND u.SUSER_ID = d.SUSER_ID
         WHERE d.H_ID    = ?
           AND d.S_ID    = ?
           AND d.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN d.SHOP_ID ELSE ? END
         ORDER BY u.SUSER_NM, d.SUD_NO
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id)))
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


def save_schedule(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                  rows: list, username: str):
    """
    근무 스케줄 저장 (MERGE).
    rows: [{SUSER_ID, SUD_NO, SUD_WK_ST, SUD_FM_TM, SUD_TO_TM, ...}, ...]
    SUD_NO가 0 또는 없으면 신규 채번.
    """
    cur = conn.cursor()
    saved = 0
    for row in rows:
        suser_id = row.get('SUSER_ID', '')
        sud_no = int(row.get('SUD_NO', 0) or 0)

        if not suser_id:
            continue

        # 신규 채번
        if sud_no == 0:
            cur.execute("""
                SELECT ISNULL(MAX(SUD_NO), 0) + 1
                  FROM SUSER_SCHEDULE WITH(NOLOCK)
                 WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND SUSER_ID = ?
            """, (h_id, s_id, shop_id, suser_id))
            sud_no = cur.fetchone()[0]

        sql = """
            MERGE INTO SUSER_SCHEDULE AS T
            USING (SELECT ? AS H_ID, ? AS S_ID, ? AS SHOP_ID,
                          ? AS SUSER_ID, ? AS SUD_NO) AS S
               ON T.H_ID = S.H_ID AND T.S_ID = S.S_ID AND T.SHOP_ID = S.SHOP_ID
              AND T.SUSER_ID = S.SUSER_ID AND T.SUD_NO = S.SUD_NO
            WHEN MATCHED THEN
                UPDATE SET SUD_WK_ST     = ?,
                           SUD_FM_TM     = ?,
                           SUD_TO_TM     = ?,
                           SUD_FM_BS     = ?,
                           SUD_TO_BS     = ?,
                           SUD_ST        = ?,
                           SUD_WK_PLAN   = ?,
                           SUD_SCD_YN    = ?,
                           SUD_MONTH_AMT = ?,
                           SUD_WEEK_AMT  = ?,
                           SUD_DAY_AMT   = ?,
                           SUD_TIME_AMT  = ?,
                           SUD_TOT_AMT   = ?,
                           SUD_FM_DP_TM_FM = ?,
                           SUD_FM_DP_TM_TO = ?,
                           SUD_TO_DP_TM_FM = ?,
                           SUD_TO_DP_TM_TO = ?,
                           SUD_TAX_ST    = ?,
                           LIVE_YN       = ?,
                           MEMO          = ?,
                           SORT_NO       = ?,
                           MOD_USRID     = ?,
                           MOD_DT        = GETDATE()
            WHEN NOT MATCHED THEN
                INSERT (H_ID, S_ID, B_ID, SHOP_ID, SUSER_ID, SUD_NO,
                        SUD_WK_ST, SUD_FM_TM, SUD_TO_TM, SUD_FM_BS, SUD_TO_BS,
                        SUD_ST, SUD_WK_PLAN, SUD_SCD_YN,
                        SUD_MONTH_AMT, SUD_WEEK_AMT, SUD_DAY_AMT, SUD_TIME_AMT, SUD_TOT_AMT,
                        SUD_FM_DP_TM_FM, SUD_FM_DP_TM_TO, SUD_TO_DP_TM_FM, SUD_TO_DP_TM_TO,
                        SUD_TAX_ST, LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
                VALUES (?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?, ?, ?, GETDATE());
        """
        vals_common = [
            row.get('SUD_WK_ST', 'T'),
            row.get('SUD_FM_TM', '0900'),
            row.get('SUD_TO_TM', '1800'),
            row.get('SUD_FM_BS', 0),
            row.get('SUD_TO_BS', 0),
            row.get('SUD_ST', 'A'),
            row.get('SUD_WK_PLAN', 'YYYYYNN'),
            row.get('SUD_SCD_YN', 'N'),
            row.get('SUD_MONTH_AMT', 0),
            row.get('SUD_WEEK_AMT', 0),
            row.get('SUD_DAY_AMT', 0),
            row.get('SUD_TIME_AMT', 0),
            row.get('SUD_TOT_AMT', 0),
            row.get('SUD_FM_DP_TM_FM', ''),
            row.get('SUD_FM_DP_TM_TO', ''),
            row.get('SUD_TO_DP_TM_FM', ''),
            row.get('SUD_TO_DP_TM_TO', ''),
            row.get('SUD_TAX_ST', '4'),
            row.get('LIVE_YN', 'Y'),
            row.get('MEMO', ''),
            row.get('SORT_NO', 0),
        ]
        params = [h_id, s_id, shop_id, suser_id, sud_no]  # USING 절
        params += vals_common  # UPDATE SET
        params += [username]   # MOD_USRID
        params += [h_id, s_id, '', shop_id, suser_id, sud_no]  # INSERT 키 (B_ID=빈값)
        params += vals_common  # INSERT 값
        params += [username]   # CRET_USRID

        cur.execute(sql, params)
        saved += 1

    conn.commit()
    return saved


def delete_schedule(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                    suser_id: str, sud_no: int):
    """근무 스케줄 삭제 (단건)."""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM SUSER_SCHEDULE
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
           AND SUSER_ID = ? AND SUD_NO = ?
    """, (h_id, s_id, shop_id, suser_id, sud_no))
    cnt = cur.rowcount
    conn.commit()
    return cnt
