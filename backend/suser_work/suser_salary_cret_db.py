"""급여 정산 - DB 함수"""

from decimal import Decimal

import pyodbc


def _row_to_dict(cur, row):
    """커서 description으로 row → dict 변환"""
    if not row:
        return {}
    columns = [desc[0] for desc in cur.description]
    r = {}
    for i, val in enumerate(row):
        if hasattr(val, 'isoformat'):
            val = val.isoformat()
        elif isinstance(val, Decimal):
            val = int(val) if val == int(val) else float(val)
        r[columns[i]] = val
    return r


def fetch_suser_env(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """매장 급여체계 설정 조회 (급여 계산용). SUSER_ENV + SUSER_SALARY_ENV 병합."""
    cur = conn.cursor()

    # 기존 SUSER_ENV
    cur.execute("""
        SELECT * FROM SUSER_ENV WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
    """, (h_id, s_id, shop_id))
    env_data = _row_to_dict(cur, cur.fetchone())

    # 신규 SUSER_SALARY_ENV
    cur.execute("""
        SELECT * FROM SUSER_SALARY_ENV WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
    """, (h_id, s_id, shop_id))
    sal_data = _row_to_dict(cur, cur.fetchone())

    return {**env_data, **sal_data}


def fetch_staff_with_schedule(conn: pyodbc.Connection, h_id: str, s_id: str,
                              shop_id: str, suser_id: str = ""):
    """
    직원 + 현재 유효 스케줄 조회.
    suser_id 빈 문자열이면 전체 재직 직원.
    스케줄이 여러 건이면 SUD_LIVE_YN='Y' 우선, SUD_NO DESC 첫 건.
    """
    cur = conn.cursor()
    sql = """
        SELECT u.SUSER_ID,
               u.SUSER_NM,
               u.SHOP_ID,
               u.SUSER_FM_DT,
               u.SUSER_DEPEND_CNT,
               d.SUD_NO,
               d.SUD_WK_ST,
               d.SUD_FM_TM,
               d.SUD_TO_TM,
               d.SUD_WK_PLAN,
               d.SUD_MONTH_AMT,
               d.SUD_WEEK_AMT,
               d.SUD_DAY_AMT,
               d.SUD_TIME_AMT
          FROM SUSER u WITH(NOLOCK)
         OUTER APPLY (
             SELECT TOP 1 s.SUD_NO, s.SUD_WK_ST, s.SUD_FM_TM, s.SUD_TO_TM,
                    s.SUD_WK_PLAN, s.SUD_MONTH_AMT, s.SUD_WEEK_AMT,
                    s.SUD_DAY_AMT, s.SUD_TIME_AMT
               FROM SUSER_SCHEDULE s WITH(NOLOCK)
              WHERE s.H_ID = u.H_ID AND s.S_ID = u.S_ID
                AND s.SHOP_ID = u.SHOP_ID AND s.SUSER_ID = u.SUSER_ID
                AND s.SUD_LIVE_YN = 'Y'
              ORDER BY s.SUD_NO DESC
         ) d
         WHERE u.H_ID = ?
           AND u.S_ID = ?
           AND u.SHOP_ID = ?
           AND u.LIVE_YN = 'Y'
           AND (? = '' OR u.SUSER_ID = ?)
         ORDER BY u.SUSER_NM
    """
    cur.execute(sql, (h_id, s_id, shop_id, suser_id, suser_id))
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


def fetch_work_records(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                       suser_id: str, from_dt: str, to_dt: str):
    """직원의 기간 내 근무일지 조회 (급여 계산용)."""
    cur = conn.cursor()
    sql = """
        SELECT SUW_DT, SUW_FM_TM, SUW_TO_TM, SUW_TOT_TM,
               SUW_OT_TM, SUW_NIGHT_TM, SUW_LTE_YN, SUW_LVE_YN,
               SUW_ABS_YN, SUW_LTE_MM, SUW_LVE_MM
          FROM SUSER_WORK WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
           AND SUSER_ID = ?
           AND SUW_DT BETWEEN ? AND ?
         ORDER BY SUW_DT
    """
    cur.execute(sql, (h_id, s_id, shop_id, suser_id, from_dt, to_dt))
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


def save_salary_confirm(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                        sus_dt: str, rows: list, username: str):
    """
    급여 확정 저장.
    rows: [{SUSER_ID, SUS_NO, ...모든 급여 항목}, ...]
    SUS_STT_YN='Y'로 저장.
    """
    cur = conn.cursor()
    saved = 0
    for row in rows:
        suser_id = row.get("SUSER_ID", "")
        if not suser_id:
            continue

        sus_no = int(row.get("SUS_NO", 0) or 0)
        # 채번
        if sus_no == 0:
            cur.execute("""
                SELECT ISNULL(MAX(SUS_NO), 0) + 1
                  FROM SUSER_SALARY WITH(NOLOCK)
                 WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
                   AND SUSER_ID = ? AND SUS_DT = ?
            """, (h_id, s_id, shop_id, suser_id, sus_dt))
            sus_no = cur.fetchone()[0]

        sql = """
            MERGE INTO SUSER_SALARY AS T
            USING (SELECT ? AS H_ID, ? AS S_ID, ? AS SHOP_ID,
                          ? AS SUSER_ID, ? AS SUS_DT, ? AS SUS_NO) AS S
               ON T.H_ID = S.H_ID AND T.S_ID = S.S_ID AND T.SHOP_ID = S.SHOP_ID
              AND T.SUSER_ID = S.SUSER_ID AND T.SUS_DT = S.SUS_DT AND T.SUS_NO = S.SUS_NO
            WHEN MATCHED THEN
                UPDATE SET
                    SUD_WK_ST         = ?,
                    SUS_BS_AMT        = ?,
                    SUS_AMT           = ?,
                    SUS_ADD_AMT       = ?,
                    SUS_NIGHT_AMT     = ?,
                    SUS_HDAY_AMT      = ?,
                    SUS_WHDAY_AMT     = ?,
                    SUS_ANNUAL_AMT    = ?,
                    SUS_ANNUAL_USE    = ?,
                    SUS_ANNUAL_TOT    = ?,
                    SUS_COM_AMT       = ?,
                    SUS_MEAL_AMT      = ?,
                    SUS_TRNSP_AMT     = ?,
                    SUS_SUM_AMT       = ?,
                    SUS_ATC_CNT       = ?,
                    SUS_ABC_CNT       = ?,
                    SUS_LATE_CNT      = ?,
                    SUS_LATE_TM       = ?,
                    SUS_ERY_CNT       = ?,
                    SUS_ERY_TM        = ?,
                    SUS_HDAY_CNT      = ?,
                    SUS_WORK_TM       = ?,
                    SUS_OT_TM         = ?,
                    SUS_NIGHT_TM      = ?,
                    SUS_HDAY_TM       = ?,
                    SUS_INS_NP_AMT    = ?,
                    SUS_INS_HI_AMT    = ?,
                    SUS_INS_LTC_AMT   = ?,
                    SUS_INS_EI_AMT    = ?,
                    SUS_TAX_AMT       = ?,
                    SUS_TAX_LOCAL_AMT = ?,
                    SUS_DEDUCT_AMT    = ?,
                    SUS_NET_AMT       = ?,
                    SUS_STT_AMT       = ?,
                    SUS_STT_YN        = 'Y',
                    MOD_USRID         = ?,
                    MOD_DT            = GETDATE()
            WHEN NOT MATCHED THEN
                INSERT (H_ID, S_ID, SHOP_ID, SUSER_ID, SUS_DT, SUS_NO,
                        SUD_WK_ST, SUS_BS_AMT, SUS_AMT, SUS_ADD_AMT,
                        SUS_NIGHT_AMT, SUS_HDAY_AMT, SUS_WHDAY_AMT,
                        SUS_ANNUAL_AMT, SUS_ANNUAL_USE, SUS_ANNUAL_TOT,
                        SUS_COM_AMT, SUS_MEAL_AMT, SUS_TRNSP_AMT, SUS_SUM_AMT,
                        SUS_ATC_CNT, SUS_ABC_CNT, SUS_LATE_CNT, SUS_LATE_TM,
                        SUS_ERY_CNT, SUS_ERY_TM, SUS_HDAY_CNT, SUS_WORK_TM,
                        SUS_OT_TM, SUS_NIGHT_TM, SUS_HDAY_TM,
                        SUS_INS_NP_AMT, SUS_INS_HI_AMT, SUS_INS_LTC_AMT, SUS_INS_EI_AMT,
                        SUS_TAX_AMT, SUS_TAX_LOCAL_AMT, SUS_DEDUCT_AMT,
                        SUS_NET_AMT, SUS_STT_AMT, SUS_STT_YN,
                        LIVE_YN, CRET_USRID, CRET_DT)
                VALUES (?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, 'Y',
                        'Y', ?, GETDATE());
        """
        # 급여 항목 값 리스트
        salary_vals = [
            row.get("SUD_WK_ST", "T"),
            row.get("SUS_BS_AMT", 0),
            row.get("SUS_AMT", 0),
            row.get("SUS_ADD_AMT", 0),
            row.get("SUS_NIGHT_AMT", 0),
            row.get("SUS_HDAY_AMT", 0),
            row.get("SUS_WHDAY_AMT", 0),
            row.get("SUS_ANNUAL_AMT", 0),
            row.get("SUS_ANNUAL_USE", 0),
            row.get("SUS_ANNUAL_TOT", 0),
            row.get("SUS_COM_AMT", 0),
            row.get("SUS_MEAL_AMT", 0),
            row.get("SUS_TRNSP_AMT", 0),
            row.get("SUS_SUM_AMT", 0),
            row.get("SUS_ATC_CNT", 0),
            row.get("SUS_ABC_CNT", 0),
            row.get("SUS_LATE_CNT", 0),
            row.get("SUS_LATE_TM", 0),
            row.get("SUS_ERY_CNT", 0),
            row.get("SUS_ERY_TM", 0),
            row.get("SUS_HDAY_CNT", 0),
            row.get("SUS_WORK_TM", 0),
            row.get("SUS_OT_TM", 0),
            row.get("SUS_NIGHT_TM", 0),
            row.get("SUS_HDAY_TM", 0),
            row.get("SUS_INS_NP_AMT", 0),
            row.get("SUS_INS_HI_AMT", 0),
            row.get("SUS_INS_LTC_AMT", 0),
            row.get("SUS_INS_EI_AMT", 0),
            row.get("SUS_TAX_AMT", 0),
            row.get("SUS_TAX_LOCAL_AMT", 0),
            row.get("SUS_DEDUCT_AMT", 0),
            row.get("SUS_NET_AMT", 0),
            row.get("SUS_STT_AMT", 0),
        ]

        params = [h_id, s_id, shop_id, suser_id, sus_dt, sus_no]  # USING
        params += salary_vals  # UPDATE SET
        params += [username]   # MOD_USRID
        params += [h_id, s_id, shop_id, suser_id, sus_dt, sus_no]  # INSERT keys
        params += salary_vals  # INSERT values
        params += [username]   # CRET_USRID

        cur.execute(sql, params)
        saved += 1

    conn.commit()
    return saved


def reopen_salary(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                  sus_dt: str, suser_id: str, sus_no: int):
    """급여 확정 해제 (SUS_STT_YN='N')."""
    cur = conn.cursor()
    cur.execute("""
        UPDATE SUSER_SALARY
           SET SUS_STT_YN = 'N'
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
           AND SUS_DT = ? AND SUSER_ID = ? AND SUS_NO = ?
    """, (h_id, s_id, shop_id, sus_dt, suser_id, sus_no))
    cnt = cur.rowcount
    conn.commit()
    return cnt
