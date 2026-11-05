"""근무일지 - DB 함수"""

from decimal import Decimal

import pyodbc

from common_db import check_varchar_bytes, apply_shop_seek_sql  # [CCSFG] 저장 전 바이트 길이 검사


def fetch_work_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                    from_dt: str, to_dt: str, suser_id: str = "",
                    suser_shop_id: str = "", susermr_emp_id: str = "",
                    suws_id: str = ""):
    """
    근무일지 목록 조회.
    shop_id='ALL'이면 브랜드 전체 매장(본사 조회).
    suser_id가 빈 문자열이면 전체 직원.
    suser_shop_id: 직원 드롭다운에서 선택한 직원의 소속 매장.
      (매장별로 SUSER_ID가 중복될 수 있어 ALL 조회 시 매장까지 같이 걸러야 함)
    직원분류명(SUSERMR_NM)은 SUSER.SUSERMR_EMP_ID(근태분류) 기준.
      분류 마스터는 자기 매장 또는 본사(ALL)에 등록되므로 자기 매장 우선으로 1건만 사용.
      단, LIVE_YN='N'(사용안함)인 분류는 제외 — 매장별로 중복 등록된 옛 분류를 'N'으로
      막아두면 본사(ALL) 공통 분류명이 표시된다.
    susermr_emp_id: 직원분류 조회 조건 (빈값=전체). SUSER.SUSERMR_EMP_ID와 직접 비교.
    suws_id: 시프트 조회 조건 (빈값=전체). 근무표에서 배정된 SUSER_WORK.SUWS_ID와 비교.
    시프트(SUWS_*)는 근무표에서 배정된 값. 마스터(SUSER_WORK_SKD)는 매장 것 우선,
      없으면 본사(SHOP_ID='ALL') 공통 스케줄로 폴백 — 화면에서 등록 색상 그대로 배지로 표시한다.
      출근시간(SUW_FM_TM)이 비어 있는 행은 '시프트 배정만 된 상태'(아직 출근 전)다.
    """
    cur = conn.cursor()
    sql = """
        SELECT w.SHOP_ID                     AS SHOP_ID,
               ISNULL(sh.SHOP_NM, w.SHOP_ID) AS SHOP_NM,
               w.SUSER_ID                    AS SUSER_ID,
               u.SUSER_NM                    AS SUSER_NM,
               ISNULL(mn.SUSERMR_NM, '')     AS SUSERMR_NM,
               w.SUW_DT,
               w.SUWS_ID,                    -- 배정 시프트
               w.SUWS_FM_TM,                 -- 근무표 시작
               w.SUWS_TO_TM,                 -- 근무표 종료
               sk.SUWS_NM,
               sk.SUWS_PRT_NM,
               sk.SUWS_ST,
               sk.SUWS_DP_COLOR,
               sk.SUWS_DP_COLOR_TEXT,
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
               w.SUW_FM_DIST,
               w.SUW_FM_ACC,
               w.SUW_FM_DEVID,
               w.SUW_TO_DIST,
               w.SUW_TO_ACC,
               w.SUW_TO_DEVID,
               w.SUW_NO
          FROM SUSER_WORK w WITH(NOLOCK)
          JOIN SUSER u WITH(NOLOCK)
            ON u.H_ID = w.H_ID AND u.S_ID = w.S_ID
           AND u.SHOP_ID = w.SHOP_ID AND u.SUSER_ID = w.SUSER_ID
          LEFT JOIN SHOP sh WITH(NOLOCK)
            ON sh.H_ID = w.H_ID AND sh.S_ID = w.S_ID AND sh.SHOP_ID = w.SHOP_ID
          OUTER APPLY (
              SELECT TOP 1 k.SUWS_NM, k.SUWS_PRT_NM, k.SUWS_ST,
                     k.SUWS_DP_COLOR, k.SUWS_DP_COLOR_TEXT
                FROM SUSER_WORK_SKD k WITH(NOLOCK)
               WHERE k.H_ID = w.H_ID AND k.S_ID = w.S_ID
                 AND k.SHOP_ID IN (w.SHOP_ID, 'ALL')
                 AND k.SUWS_ID = w.SUWS_ID
               ORDER BY CASE WHEN k.SHOP_ID = w.SHOP_ID THEN 0 ELSE 1 END
          ) sk
          OUTER APPLY (
              SELECT TOP 1 m.SUSERMR_NM
                FROM SUSER_MINOR m WITH(NOLOCK)
               WHERE m.H_ID = u.H_ID AND m.S_ID = u.S_ID
                 AND m.SHOP_ID IN (u.SHOP_ID, 'ALL')
                 AND m.SUSERMR_ID = u.SUSERMR_EMP_ID
                 AND m.LIVE_YN = 'Y'
               ORDER BY CASE WHEN m.SHOP_ID = u.SHOP_ID THEN 0 ELSE 1 END
          ) mn
         WHERE w.H_ID    = ?
           AND w.S_ID    = ?
           AND w.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN w.SHOP_ID ELSE ? END
           AND w.SUW_DT BETWEEN ? AND ?
           AND (? = '' OR w.SUSER_ID = ?)
           AND (? = '' OR w.SHOP_ID  = ?)
           AND (? = '' OR u.SUSERMR_EMP_ID = ?)
           AND (? = '' OR w.SUWS_ID = ?)
         ORDER BY w.SHOP_ID, w.SUW_DT, u.SUSER_NM, w.SUW_NO
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, from_dt, to_dt,
                      suser_id, suser_id, suser_shop_id, suser_shop_id,
                      susermr_emp_id, susermr_emp_id,
                      suws_id, suws_id)))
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
    rows: [{SHOP_ID, SUSER_ID, SUW_DT, SUW_NO, SUW_FM_TM, SUW_TO_TM, ...}, ...]
    SUW_NO가 0 또는 없으면 신규 채번.
    shop_id가 'ALL'(본사 조회)인 경우 행의 SHOP_ID를 사용한다.
    """
    cur = conn.cursor()
    saved = 0
    for row in rows:
        row_shop = str(row.get('SHOP_ID') or row.get('shop_id') or '').strip()
        if not row_shop or row_shop.upper() == 'ALL':
            row_shop = shop_id
        if not row_shop or row_shop.upper() == 'ALL':
            raise ValueError("매장이 지정되지 않은 행이 있습니다. 매장을 선택 후 저장하세요.")

        suser_id = row.get('SUSER_ID', '')
        suw_dt = row.get('SUW_DT', '')
        suw_no = int(row.get('SUW_NO', 0) or 0)

        if not suser_id or not suw_dt:
            continue

        # [CCSFG] 메모 varchar(200) 바이트 초과는 '데이터 잘림'으로 저장 전체가 실패 → 미리 안내 (CLAUDE.md §25)
        check_varchar_bytes([(f"{suw_dt} {suser_id} 메모", row.get('MEMO'), 200)])

        # 신규 채번
        if suw_no == 0:
            cur.execute("""
                SELECT ISNULL(MAX(SUW_NO), 0) + 1
                  FROM SUSER_WORK WITH(NOLOCK)
                 WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
                   AND SUSER_ID = ? AND SUW_DT = ?
            """, (h_id, s_id, row_shop, suser_id, suw_dt))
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
        params = [h_id, s_id, row_shop, suser_id, suw_dt, suw_no]  # USING 절
        params += vals_common  # UPDATE SET
        params += [username]   # MOD_USRID
        params += [h_id, s_id, row_shop, suser_id, suw_dt, suw_no]  # INSERT 키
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
