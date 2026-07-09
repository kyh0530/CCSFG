"""근태 기초정보 등록 (SUSER_WORK_SKD) - DB 함수"""

from decimal import Decimal

import pyodbc


def _rows_to_dicts(cur):
    """커서 결과 → dict 리스트 변환"""
    columns = [desc[0] for desc in cur.description]
    rows = []
    for r in cur.fetchall():
        row = {}
        for i, val in enumerate(r):
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            elif isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            row[columns[i]] = val if val is not None else ""
        rows.append(row)
    return rows


def fetch_work_skd_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """
    근태 기초정보(시프트/근무상태 코드) 목록 조회.
    해당 브랜드(h_id, s_id) 데이터만 조회.
    매장 미선택 시 shop_id='ALL' → SHOP_ID='ALL'(브랜드 기본 마스터)만 조회.
    저장/삭제도 shop_id를 그대로 SHOP_ID로 사용하므로 조회와 대칭.
    """
    cur = conn.cursor()
    sql = """
        SELECT H_ID, S_ID, SHOP_ID,
               SUWS_ID,
               SUWS_NM,
               SUWS_ST,
               SUWS_FM_TM,
               SUWS_TO_TM,
               SUWS_DP_COLOR,
               SUWS_DP_COLOR_TEXT,
               SUWS_DP_YN,
               SUWS_TIME_MOD_YN,
               SUWS_WORK_DAY,
               SUWS_PRT_NM,
               SUWS_PAY_YN,
               LIVE_YN,
               MEMO,
               SORT_NO
          FROM SUSER_WORK_SKD WITH(NOLOCK)
         WHERE H_ID = ?
           AND S_ID = ?
           AND SHOP_ID = ISNULL(?, 'ALL')
         ORDER BY SORT_NO, SUWS_ID
    """
    cur.execute(sql, (h_id, s_id, shop_id))
    return _rows_to_dicts(cur)


def fetch_master_skd_list(conn: pyodbc.Connection):
    """
    기본 마스터 (ALL/ALL/ALL) 근태 기초정보 조회.
    매장에서 '불러오기' 시 사용.
    """
    cur = conn.cursor()
    sql = """
        SELECT SUWS_ID, SUWS_NM, SUWS_ST, SUWS_FM_TM, SUWS_TO_TM,
               SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
               SUWS_DP_YN, SUWS_TIME_MOD_YN,
               SUWS_WORK_DAY, SUWS_PRT_NM, SUWS_PAY_YN,
               LIVE_YN, MEMO, SORT_NO
          FROM SUSER_WORK_SKD WITH(NOLOCK)
         WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND SHOP_ID = 'ALL'
         ORDER BY SORT_NO, SUWS_ID
    """
    cur.execute(sql)
    return _rows_to_dicts(cur)


def save_work_skd(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                  rows: list, username: str):
    """
    근태 기초정보 저장 (MERGE).
    _isNew이면 INSERT, 기존이면 UPDATE.
    SUWS_ID 자동 채번: 신규 시 MAX(SUWS_ID) + 1 (S00001 형식).
    """
    cur = conn.cursor()
    saved = 0

    for row in rows:
        suws_id = (row.get('SUWS_ID') or '').strip()

        # 신규 채번
        if not suws_id:
            cur.execute("""
                SELECT ISNULL(MAX(SUWS_ID), 'S00000')
                  FROM SUSER_WORK_SKD WITH(NOLOCK)
                 WHERE H_ID = ? AND S_ID = ?
                   AND LEFT(SUWS_ID, 1) = 'S'
                   AND LEN(SUWS_ID) = 6
            """, (h_id, s_id))
            max_id = cur.fetchone()[0] or 'S00000'
            next_num = int(max_id[1:]) + 1
            suws_id = f'S{next_num:05d}'

        vals = [
            row.get('SUWS_NM', ''),
            row.get('SUWS_ST', 'A'),
            row.get('SUWS_FM_TM') or None,
            row.get('SUWS_TO_TM') or None,
            int(row.get('SUWS_DP_COLOR', 0) or 0),
            int(row.get('SUWS_DP_COLOR_TEXT', 0) or 0),
            row.get('SUWS_DP_YN', 'Y'),
            row.get('SUWS_TIME_MOD_YN') or None,
            float(row.get('SUWS_WORK_DAY', 0) or 0),
            row.get('SUWS_PRT_NM', ''),
            row.get('SUWS_PAY_YN') or None,
            row.get('LIVE_YN', 'Y'),
            row.get('MEMO', ''),
            int(row.get('SORT_NO', 0) or 0),
        ]

        sql = """
            MERGE INTO SUSER_WORK_SKD AS T
            USING (SELECT ? AS H_ID, ? AS S_ID, ? AS SHOP_ID, ? AS SUWS_ID) AS S
               ON T.H_ID = S.H_ID AND T.S_ID = S.S_ID
              AND T.SHOP_ID = S.SHOP_ID AND T.SUWS_ID = S.SUWS_ID
            WHEN MATCHED THEN
                UPDATE SET SUWS_NM           = ?,
                           SUWS_ST           = ?,
                           SUWS_FM_TM        = ?,
                           SUWS_TO_TM        = ?,
                           SUWS_DP_COLOR      = ?,
                           SUWS_DP_COLOR_TEXT  = ?,
                           SUWS_DP_YN        = ?,
                           SUWS_TIME_MOD_YN  = ?,
                           SUWS_WORK_DAY     = ?,
                           SUWS_PRT_NM       = ?,
                           SUWS_PAY_YN       = ?,
                           LIVE_YN           = ?,
                           MEMO              = ?,
                           SORT_NO           = ?,
                           MOD_USRID         = ?,
                           MOD_DT            = GETDATE()
            WHEN NOT MATCHED THEN
                INSERT (H_ID, S_ID, SHOP_ID, SUWS_ID,
                        SUWS_NM, SUWS_ST, SUWS_FM_TM, SUWS_TO_TM,
                        SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
                        SUWS_DP_YN, SUWS_TIME_MOD_YN,
                        SUWS_WORK_DAY, SUWS_PRT_NM, SUWS_PAY_YN,
                        LIVE_YN, MEMO, SORT_NO,
                        CRET_USRID, CRET_DT)
                VALUES (?, ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?,
                        ?, ?,
                        ?, ?, ?,
                        ?, ?, ?,
                        ?, GETDATE());
        """
        params = [h_id, s_id, shop_id, suws_id]  # USING
        params += vals                             # UPDATE SET
        params += [username]                       # MOD_USRID
        params += [h_id, s_id, shop_id, suws_id]  # INSERT keys
        params += vals                             # INSERT vals
        params += [username]                       # CRET_USRID

        cur.execute(sql, params)
        saved += 1

    conn.commit()
    return saved


def delete_work_skd(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                    suws_id: str):
    """근태 기초정보 삭제 (단건)."""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM SUSER_WORK_SKD
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ? AND SUWS_ID = ?
    """, (h_id, s_id, shop_id, suws_id))
    cnt = cur.rowcount
    conn.commit()
    return cnt
