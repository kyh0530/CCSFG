"""매장 급여체계 설정 - DB 함수

※ 두 테이블을 사용:
  - SUSER_ENV (기존, 로컬POS 동기화) : 정산기간, 출퇴근 인정기준 등
  - SUSER_SALARY_ENV (신규, WebCC 전용) : 주휴수당, 연장/야간/휴일, 연차, 4대보험, 소득세
"""

from decimal import Decimal

import pyodbc

# [CCSFG 2026-11-16] SELECT * 대신 칸 이름 (sys.columns 2026-11-16 확인 — 테이블에 칸을 더하면 여기에도)
SUSER_ENV_COLS = "H_ID, S_ID, B_ID, SHOP_ID, SUE_WT_TRD_YN, SUE_WK_ST, SUE_SUSER_ID_CRET_ST, SUE_SUSER_ID_CRET_BS, SUE_WK_AMT_FM_DT, SUE_WK_AMT_TO_DT, SUE_WK_T_IN_ST, SUE_WK_T_OUT_ST, SUE_WK_D_IN_ST, SUE_WK_D_OUT_ST, SUE_WK_W_IN_ST, SUE_WK_W_OUT_ST, SUE_WK_M_IN_ST, SUE_WK_M_OUT_ST, SUE_WK_W_AMT_STT_ST, SUE_WK_AMT_STT_ST, SUE_WK_AMT_CHG_BS, LIVE_YN, IF_ID, MEMO, INFO, SORT_NO, CRET_USRID, CRET_DT, MOD_USRID, MOD_DT, SUE_REST_ST"
SUSER_SALARY_ENV_COLS = "H_ID, S_ID, SHOP_ID, SUE_WK_TRD_DIR, SUE_MONTH_TO_HR, SUE_WHDAY_USE_YN, SUE_WHDAY_BASE_HR, SUE_OT_USE_YN, SUE_OT_RATE, SUE_OT_DAY_MM, SUE_OT_WEEK_MM, SUE_NIGHT_USE_YN, SUE_NIGHT_RATE, SUE_NIGHT_FM_TM, SUE_NIGHT_TO_TM, SUE_HDAY_USE_YN, SUE_HDAY_RATE, SUE_HDAY_OT_RATE, SUE_ANNUAL_USE_YN, SUE_ANNUAL_BASE_DAY, SUE_ANNUAL_PAY_YN, SUE_MEAL_AMT, SUE_TRNSP_AMT, SUE_INS_NP_YN, SUE_INS_NP_RATE, SUE_INS_HI_YN, SUE_INS_HI_RATE, SUE_INS_LTC_RATE, SUE_INS_EI_YN, SUE_INS_EI_RATE, SUE_INS_WC_YN, SUE_INS_WC_RATE, SUE_TAX_USE_YN, LIVE_YN, IF_ID, MEMO, INFO, SORT_NO, CRET_USRID, CRET_DT, MOD_USRID, MOD_DT"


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
    """
    매장 급여체계 설정 조회.
    SUSER_ENV + SUSER_SALARY_ENV 를 병합하여 1건 반환.
    """
    cur = conn.cursor()

    # 1) 기존 SUSER_ENV (정산기간, 출퇴근 인정기준)
    cur.execute(f"""
        SELECT {SUSER_ENV_COLS}
          FROM SUSER_ENV WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
    """, (h_id, s_id, shop_id))
    env_data = _row_to_dict(cur, cur.fetchone())

    # 2) 신규 SUSER_SALARY_ENV (한국 노동법 설정)
    cur.execute(f"""
        SELECT {SUSER_SALARY_ENV_COLS}
          FROM SUSER_SALARY_ENV WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
    """, (h_id, s_id, shop_id))
    sal_data = _row_to_dict(cur, cur.fetchone())

    # 병합 (salary_env가 우선, env는 기본)
    merged = {**env_data, **sal_data}
    return merged


def save_suser_env(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                   data: dict, username: str):
    """
    매장 급여체계 설정 저장.
    - SUSER_ENV 소속 컬럼 → SUSER_ENV UPDATE
    - SUSER_SALARY_ENV 소속 컬럼 → SUSER_SALARY_ENV MERGE
    """
    cur = conn.cursor()
    saved = 0

    # ── SUSER_ENV 컬럼 (로컬POS 동기화 테이블에 존재하는 컬럼) ──
    env_columns = {
        'SUE_WK_AMT_FM_DT', 'SUE_WK_AMT_TO_DT',
        'SUE_WK_T_IN_ST', 'SUE_WK_T_OUT_ST',
        'SUE_WK_D_IN_ST', 'SUE_WK_D_OUT_ST',
        'SUE_WK_W_IN_ST', 'SUE_WK_W_OUT_ST',
        'SUE_WK_M_IN_ST', 'SUE_WK_M_OUT_ST',
        'SUE_WK_W_AMT_STT_ST', 'SUE_WK_AMT_STT_ST', 'SUE_WK_AMT_CHG_BS',
        'SUE_WT_TRD_YN', 'SUE_WK_ST',
        'SUE_REST_ST',
    }
    # SMALLINT 컬럼 (문자열 → int 변환 필요)
    int_columns = {
        'SUE_WK_AMT_FM_DT', 'SUE_WK_AMT_TO_DT',
        'SUE_WK_T_IN_ST', 'SUE_WK_T_OUT_ST',
        'SUE_WK_D_IN_ST', 'SUE_WK_D_OUT_ST',
        'SUE_WK_W_IN_ST', 'SUE_WK_W_OUT_ST',
        'SUE_WK_M_IN_ST', 'SUE_WK_M_OUT_ST',
        'SUE_WK_W_AMT_STT_ST', 'SUE_WK_AMT_CHG_BS',
    }
    env_vals = {}
    for k, v in data.items():
        if k in env_columns:
            env_vals[k] = int(v) if k in int_columns and v not in (None, '') else v

    if env_vals:
        set_clause = ", ".join([f"T.{col} = ?" for col in env_vals])
        set_clause += ", T.MOD_USRID = ?, T.MOD_DT = GETDATE()"
        insert_cols = "H_ID, S_ID, SHOP_ID, " + ", ".join(env_vals.keys()) + ", LIVE_YN, CRET_USRID, CRET_DT"
        insert_vals = "?, ?, ?, " + ", ".join(["?" for _ in env_vals]) + ", 'Y', ?, GETDATE()"

        sql = f"""
            MERGE INTO SUSER_ENV AS T
            USING (SELECT ? AS H_ID, ? AS S_ID, ? AS SHOP_ID) AS S
               ON T.H_ID = S.H_ID AND T.S_ID = S.S_ID AND T.SHOP_ID = S.SHOP_ID
            WHEN MATCHED THEN
                UPDATE SET {set_clause}
            WHEN NOT MATCHED THEN
                INSERT ({insert_cols})
                VALUES ({insert_vals});
        """
        params = [h_id, s_id, shop_id]        # USING
        params += list(env_vals.values())       # UPDATE SET
        params += [username]                    # MOD_USRID
        params += [h_id, s_id, shop_id]        # INSERT keys
        params += list(env_vals.values())       # INSERT values
        params += [username]                    # CRET_USRID
        cur.execute(sql, params)
        saved += 1

    # ── SUSER_SALARY_ENV 컬럼 (WebCC 전용 신규 테이블) ──
    # SMALLINT 컬럼
    sal_int_cols = {
        'SUE_WHDAY_BASE_HR', 'SUE_OT_RATE', 'SUE_OT_DAY_MM', 'SUE_OT_WEEK_MM',
        'SUE_NIGHT_RATE', 'SUE_HDAY_RATE', 'SUE_HDAY_OT_RATE',
        'SUE_ANNUAL_BASE_DAY', 'SUE_MONTH_TO_HR',
    }
    # DECIMAL 컬럼
    sal_dec_cols = {
        'SUE_MEAL_AMT', 'SUE_TRNSP_AMT',
        'SUE_INS_NP_RATE', 'SUE_INS_HI_RATE', 'SUE_INS_LTC_RATE',
        'SUE_INS_EI_RATE', 'SUE_INS_WC_RATE',
    }
    sal_cols = {}
    for k, v in data.items():
        if k.startswith('SUE_') and k not in env_columns:
            if k in sal_int_cols and v not in (None, ''):
                sal_cols[k] = int(v)
            elif k in sal_dec_cols and v not in (None, ''):
                sal_cols[k] = float(v)
            else:
                sal_cols[k] = v

    if sal_cols:
        set_clause = ", ".join([f"T.{col} = ?" for col in sal_cols])
        set_clause += ", T.MOD_USRID = ?, T.MOD_DT = GETDATE()"
        insert_cols = "H_ID, S_ID, SHOP_ID, " + ", ".join(sal_cols.keys()) + ", LIVE_YN, CRET_USRID, CRET_DT"
        insert_vals = "?, ?, ?, " + ", ".join(["?" for _ in sal_cols]) + ", 'Y', ?, GETDATE()"

        sql = f"""
            MERGE INTO SUSER_SALARY_ENV AS T
            USING (SELECT ? AS H_ID, ? AS S_ID, ? AS SHOP_ID) AS S
               ON T.H_ID = S.H_ID AND T.S_ID = S.S_ID AND T.SHOP_ID = S.SHOP_ID
            WHEN MATCHED THEN
                UPDATE SET {set_clause}
            WHEN NOT MATCHED THEN
                INSERT ({insert_cols})
                VALUES ({insert_vals});
        """

        params = [h_id, s_id, shop_id]        # USING
        params += list(sal_cols.values())       # UPDATE SET
        params += [username]                    # MOD_USRID
        params += [h_id, s_id, shop_id]        # INSERT keys
        params += list(sal_cols.values())       # INSERT values
        params += [username]                    # CRET_USRID

        cur.execute(sql, params)
        saved += 1

    conn.commit()
    return saved
