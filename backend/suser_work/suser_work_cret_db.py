"""직원 출퇴근 보정 등록 (SUSER_WORK 보정/메모) - DB 함수

목적:
  - 모바일(AttendMobile)에서 기록된 출퇴근 시간을 점장이 일별로 확인·보정
  - 실제 GPS 기록(SUW_REAL_FM_TM, SUW_REAL_TO_TM)은 절대 손대지 않음 (감사용)
  - 보정 시간(SUW_FM_TM, SUW_TO_TM)과 MEMO만 UPDATE
  - 총시간(SUW_TOT_TM)은 보정 시간 기준으로 자동 재계산
"""

from decimal import Decimal
from datetime import datetime

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)


def _rows_to_dicts(cur):
    """커서 결과 → dict 리스트 변환 (datetime → ISO, Decimal → float/int)."""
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


def fetch_work_day_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                        work_dt: str, susermr_emp_id: str = "", suws_id: str = ""):
    """일별 출퇴근 기록 목록 (직원명 + 시프트 마스터 JOIN).

    Args:
      work_dt        : 'YYYY-MM-DD' 문자열 (하루치)
      susermr_emp_id : 직원분류(근태분류) 조회 조건 (빈값=전체)
      suws_id        : 시프트 조회 조건 (빈값=전체)

    시프트 마스터는 매장 것 우선, 없으면 본사(SHOP_ID='ALL') 공통 스케줄로 폴백
    (근무표 관리의 fetch_shift_master와 동일 규칙 — 매장 스케줄 미등록 매장에서
     ALL 스케줄로 배정된 건의 시프트명이 빈칸으로 보이지 않도록).
    근태분류명(SUSERMR_NM)도 SUSER.SUSERMR_EMP_ID 기준으로 매장 우선·ALL 폴백,
    LIVE_YN='Y'인 분류만 사용.
    Returns:
      list[dict]
    """
    cur = conn.cursor()
    sql = """
        SELECT u.IF_ID,
               w.SUSER_ID,
               u.SUSER_NM,
               ISNULL(mn.SUSERMR_NM, '') AS SUSERMR_NM,   -- 근태분류명
               u.SUSER_EMP_ST,
               w.SUW_DT,
               w.SUW_NO,
               w.SUW_FM_TM,            -- 보정 출근 (편집)
               w.SUW_TO_TM,            -- 보정 퇴근 (편집)
               w.SUW_REAL_FM_TM,       -- 실제 출근 (읽기)
               w.SUW_REAL_TO_TM,       -- 실제 퇴근 (읽기)
               w.SUWS_ID,              -- 근무표 시프트
               w.SUWS_FM_TM,           -- 근무표 시작(시프트 적용시)
               w.SUWS_TO_TM,           -- 근무표 종료
               sk.SUWS_NM,
               sk.SUWS_PRT_NM,
               sk.SUWS_ST,
               sk.SUWS_DP_COLOR,
               sk.SUWS_DP_COLOR_TEXT,
               w.SUW_TOT_TM,           -- 총시간(분)
               w.SUW_OT_TM,            -- 잔업
               w.SUW_NIGHT_TM,         -- 야간
               w.SUW_LTE_YN,           -- 지각
               w.SUW_ABS_YN,           -- 결근
               w.SUW_LVE_YN,           -- 조퇴
               w.MEMO,
               w.LIVE_YN,
               w.SUW_FM_LAT, w.SUW_FM_LNG, w.SUW_FM_DIST,
               w.SUW_TO_LAT, w.SUW_TO_LNG, w.SUW_TO_DIST,
               w.MOD_USRID, w.MOD_DT
          FROM SUSER_WORK w WITH(NOLOCK)
          LEFT JOIN SUSER u WITH(NOLOCK)
                 ON u.H_ID = w.H_ID AND u.S_ID = w.S_ID
                AND u.SHOP_ID = w.SHOP_ID AND u.SUSER_ID = w.SUSER_ID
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
         WHERE w.H_ID = ? AND w.S_ID = ?
           AND w.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN w.SHOP_ID ELSE ? END
           AND w.SUW_DT = ?
           AND ISNULL(w.LIVE_YN, 'Y') = 'Y'
           AND (? = '' OR u.SUSERMR_EMP_ID = ?)
           AND (? = '' OR w.SUWS_ID = ?)
         ORDER BY w.SUSER_ID, w.SUW_NO
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, work_dt,
                      susermr_emp_id, susermr_emp_id,
                      suws_id, suws_id)))
    return _rows_to_dicts(cur)


def _to_dt_str(val):
    """프론트에서 받은 시간값을 SQL Server datetime 문자열(또는 None)로 정규화.
    허용 입력:
      - None / '' → None
      - 'YYYY-MM-DDTHH:MM[:SS]' → 'YYYY-MM-DD HH:MM:SS'
      - 'YYYY-MM-DD HH:MM[:SS]' → 그대로
    """
    if val is None:
        return None
    s = str(val).strip()
    if not s:
        return None
    s = s.replace('T', ' ')
    # 초가 없으면 ':00' 보강
    if len(s) == 16:
        s += ':00'
    return s


def _calc_tot_minutes(fm_tm: str, to_tm: str):
    """보정 출퇴근 시간 → 총 분(SUW_TOT_TM). 둘 중 하나라도 없으면 0."""
    if not fm_tm or not to_tm:
        return 0
    try:
        fm = datetime.strptime(fm_tm[:19], '%Y-%m-%d %H:%M:%S')
        to = datetime.strptime(to_tm[:19], '%Y-%m-%d %H:%M:%S')
        diff = (to - fm).total_seconds() / 60
        return int(round(diff)) if diff > 0 else 0
    except Exception:
        return 0


def save_work_corrections(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                          rows: list, username: str):
    """보정 출퇴근/메모 일괄 저장.

    각 row 필수 키:
      SUSER_ID, SUW_DT, SUW_NO, SUW_FM_TM, SUW_TO_TM, MEMO

    UPDATE 컬럼: SUW_FM_TM, SUW_TO_TM, SUW_TOT_TM(자동계산), MEMO, MOD_USRID, MOD_DT
    실제 GPS 기록(SUW_REAL_FM_TM, SUW_REAL_TO_TM)은 건드리지 않음.
    """
    cur = conn.cursor()
    saved = 0

    for row in rows:
        suser_id = row.get('SUSER_ID', '')
        suw_dt = row.get('SUW_DT', '')[:10]   # 날짜 부분만 사용
        suw_no = int(row.get('SUW_NO', 1) or 1)
        if not (suser_id and suw_dt):
            continue

        fm_tm = _to_dt_str(row.get('SUW_FM_TM'))
        to_tm = _to_dt_str(row.get('SUW_TO_TM'))
        memo = (row.get('MEMO') or '')[:200]
        tot_min = _calc_tot_minutes(fm_tm, to_tm)

        cur.execute(
            """
            UPDATE SUSER_WORK
               SET SUW_FM_TM  = ?,
                   SUW_TO_TM  = ?,
                   SUW_TOT_TM = ?,
                   MEMO       = ?,
                   MOD_USRID  = ?,
                   MOD_DT     = GETDATE()
             WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
               AND SUSER_ID = ? AND SUW_DT = ? AND SUW_NO = ?
            """,
            (fm_tm, to_tm, tot_min, memo,
             username,
             h_id, s_id, shop_id, suser_id, suw_dt, suw_no),
        )
        saved += cur.rowcount

    conn.commit()
    return saved


def delete_work_row(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                    suser_id: str, suw_dt: str, suw_no: int):
    """근무 기록 1건 논리 삭제 (LIVE_YN='N').
    실제 출근 기록(SUW_REAL_FM_TM)이 있더라도 삭제 가능. 보존이 필요한 경우 점장 판단.
    """
    cur = conn.cursor()
    cur.execute(
        """
        UPDATE SUSER_WORK
           SET LIVE_YN = 'N',
               MOD_DT  = GETDATE()
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
           AND SUSER_ID = ? AND SUW_DT = ? AND SUW_NO = ?
        """,
        (h_id, s_id, shop_id, suser_id, suw_dt[:10], int(suw_no)),
    )
    cnt = cur.rowcount
    conn.commit()
    return cnt
