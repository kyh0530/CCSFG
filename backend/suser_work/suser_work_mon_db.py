"""직원 근무표 관리 (월간 캘린더) - DB 함수

SUSER_WORK_SKD : 시프트/근무상태 마스터
SUSER_WORK     : 일별 배정 + 실제 출퇴근 기록
  - SUWS_ID, SUWS_FM_TM, SUWS_TO_TM : 배정된 시프트
  - SUW_FM_TM, SUW_TO_TM            : 실제 출퇴근
"""

from decimal import Decimal

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)


def _rows_to_dicts(cur):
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


def fetch_shift_master(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """
    시프트 마스터 목록 (캘린더 배정 모달용).
    SUWS_DP_YN='Y' + LIVE_YN='Y'인 항목만.

    매장 스케줄 우선 — 해당 매장에 유효한 스케줄이 1건이라도 있으면 매장 것만,
    한 건도 없으면 본사(SHOP_ID='ALL') 공통 스케줄을 사용한다.
    쿼리는 두 스코프를 한 번에 가져와(#temp 금지) Python에서 선택.
    """
    cur = conn.cursor()
    sql = """
        SELECT SHOP_ID, SUWS_ID, SUWS_NM, SUWS_ST, SUWS_PRT_NM,
               SUWS_FM_TM, SUWS_TO_TM,
               SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT, SUWS_WORK_DAY, SUWS_PAY_YN
          FROM SUSER_WORK_SKD WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ?
           AND SHOP_ID IN (?, 'ALL')
           AND SUWS_DP_YN = 'Y'
           AND LIVE_YN = 'Y'
         ORDER BY SORT_NO, SUWS_ID
    """
    cur.execute(sql, (h_id, s_id, shop_id))
    rows = _rows_to_dicts(cur)
    own = [r for r in rows if r.get('SHOP_ID') == shop_id]
    return own if own else [r for r in rows if r.get('SHOP_ID') == 'ALL']


def fetch_staff_for_calendar(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                             susermr_emp_id: str = ""):
    """
    근태 대상 직원 목록 (캘린더 행).
    LIVE_YN='Y', SUSERMR_EMP_ID IS NOT NULL.
    susermr_emp_id: 직원분류(근태분류) 조회 조건 (빈값=전체).
    """
    cur = conn.cursor()
    sql = """
        SELECT SUSER_ID, SUSER_NM, SUSER_EMP_ST
          FROM SUSER WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ?
           AND SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SHOP_ID ELSE ? END
           AND LIVE_YN = 'Y'
           AND SUSERMR_EMP_ID IS NOT NULL AND SUSERMR_EMP_ID <> ''
           AND (? = '' OR SUSERMR_EMP_ID = ?)
         ORDER BY SORT_NO, SUSER_NM
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, susermr_emp_id, susermr_emp_id)))
    return _rows_to_dicts(cur)


def fetch_month_assignments(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                            year: int, month: int):
    """
    월간 시프트 배정 데이터 조회.
    SUSER_WORK에서 해당 월 데이터를 가져온다.
    Returns: list[dict] - 각 행: SUSER_ID, SUW_DT, SUW_NO, SUWS_ID, SUWS_FM_TM, SUWS_TO_TM, SUW_FM_TM, SUW_TO_TM
    """
    cur = conn.cursor()
    fm_dt = f'{year:04d}-{month:02d}-01'
    to_dt = f'{year:04d}-{month:02d}-31'  # SQL Server가 알아서 해당 월 범위로 처리

    sql = """
        SELECT w.SUSER_ID,
               w.SUW_DT,
               w.SUW_NO,
               w.SUWS_ID,
               w.SUWS_FM_TM,
               w.SUWS_TO_TM,
               w.SUW_FM_TM,
               w.SUW_TO_TM,
               w.SUW_TOT_TM,
               w.SUW_ABS_YN,
               w.SUW_LTE_YN,
               w.LIVE_YN
          FROM SUSER_WORK w WITH(NOLOCK)
         WHERE w.H_ID = ?
           AND w.S_ID = ?
           AND w.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN w.SHOP_ID ELSE ? END
           AND w.SUW_DT >= ?
           AND w.SUW_DT < DATEADD(MONTH, 1, ?)
         ORDER BY w.SUSER_ID, w.SUW_DT, w.SUW_NO
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, fm_dt, fm_dt)))
    return _rows_to_dicts(cur)


def assign_shift(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                 suser_id: str, suw_dt: str, suws_id: str, suws_fm_tm, suws_to_tm,
                 username: str):
    """
    시프트 배정 (단건).
    해당 일자에 이미 배정이 있으면 UPDATE, 없으면 INSERT.
    SUW_NO=1 고정 (1일 1배정 기본).
    """
    cur = conn.cursor()
    suw_no = 1

    # 기존 배정 확인
    cur.execute("""
        SELECT COUNT(*)
          FROM SUSER_WORK WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
           AND SUSER_ID = ? AND SUW_DT = ? AND SUW_NO = ?
    """, (h_id, s_id, shop_id, suser_id, suw_dt, suw_no))
    exists = cur.fetchone()[0] > 0

    if exists:
        cur.execute("""
            UPDATE SUSER_WORK
               SET SUWS_ID    = ?,
                   SUWS_FM_TM = ?,
                   SUWS_TO_TM = ?,
                   MOD_USRID  = ?,
                   MOD_DT     = GETDATE()
             WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
               AND SUSER_ID = ? AND SUW_DT = ? AND SUW_NO = ?
        """, (suws_id, suws_fm_tm, suws_to_tm,
              username,
              h_id, s_id, shop_id, suser_id, suw_dt, suw_no))
    else:
        cur.execute("""
            INSERT INTO SUSER_WORK
                (H_ID, S_ID, SHOP_ID, SUSER_ID, SUW_DT, SUW_NO,
                 SUWS_ID, SUWS_FM_TM, SUWS_TO_TM,
                 LIVE_YN, CRET_USRID, CRET_DT)
            VALUES (?, ?, ?, ?, ?, ?,
                    ?, ?, ?,
                    'Y', ?, GETDATE())
        """, (h_id, s_id, shop_id, suser_id, suw_dt, suw_no,
              suws_id, suws_fm_tm, suws_to_tm,
              username))

    conn.commit()
    return 1


def remove_shift(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                 suser_id: str, suw_dt: str):
    """시프트 배정 해제 (해당 일자 삭제)."""
    cur = conn.cursor()
    cur.execute("""
        DELETE FROM SUSER_WORK
         WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
           AND SUSER_ID = ? AND SUW_DT = ?
           AND SUW_FM_TM IS NULL
    """, (h_id, s_id, shop_id, suser_id, suw_dt))
    cnt = cur.rowcount
    conn.commit()
    return cnt


def _fetch_shift_times(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """시프트 ID → (시작시각, 종료시각) 매핑.
    매장에 등록된 시프트 우선, 없으면 본사(SHOP_ID='ALL') 공통 시프트.
    ORDER BY로 ALL을 먼저 넣고 매장 것으로 덮어써서 우선순위를 맞춘다.
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT k.SUWS_ID, k.SUWS_FM_TM, k.SUWS_TO_TM
          FROM SUSER_WORK_SKD k WITH(NOLOCK)
         WHERE k.H_ID = ? AND k.S_ID = ? AND k.SHOP_ID IN (?, 'ALL')
         ORDER BY CASE WHEN k.SHOP_ID = ? THEN 1 ELSE 0 END
    """, (h_id, s_id, shop_id, shop_id))
    out = {}
    for row in cur.fetchall():
        out[str(row[0])] = (row[1], row[2])
    return out


def save_month_assignments(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                           items: list, username: str):
    """근무표 일괄 저장 (드래그 배정 저장 + 엑셀 일괄등록 공용).

    items: [{suser_id, suw_dt, suws_id}, ...]
      - suws_id 있으면 배정 (있으면 UPDATE, 없으면 INSERT)
      - suws_id 비어 있으면 배정 해제 (실제 출근 기록이 있는 행은 지우지 않는다)

    시프트 시작/종료 시각은 클라이언트 값을 믿지 않고 서버에서 마스터를 조회해 채운다.
    마스터에 없는 시프트 ID는 건너뛴다(skipped).
    1,000건마다 중간 커밋 — 대량 등록에서 트랜잭션이 길어져 락이 잡히는 것을 막는다.
    """
    shift_times = _fetch_shift_times(conn, h_id, s_id, shop_id)
    cur = conn.cursor()
    suw_no = 1                      # 1일 1배정 기본 (assign_shift와 동일)
    assigned = removed = skipped = 0

    for i, it in enumerate(items, 1):
        suser_id = str(it.get('suser_id') or '').strip()
        suw_dt = str(it.get('suw_dt') or '')[:10]
        suws_id = str(it.get('suws_id') or '').strip()

        if not suser_id or len(suw_dt) != 10:
            skipped += 1
            continue

        if suws_id:
            if suws_id not in shift_times:
                skipped += 1          # 매장에 없는 시프트
                continue
            fm_tm, to_tm = shift_times[suws_id]

            cur.execute("""
                SELECT COUNT(*)
                  FROM SUSER_WORK WITH(NOLOCK)
                 WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
                   AND SUSER_ID = ? AND SUW_DT = ? AND SUW_NO = ?
            """, (h_id, s_id, shop_id, suser_id, suw_dt, suw_no))
            exists = cur.fetchone()[0] > 0

            if exists:
                cur.execute("""
                    UPDATE SUSER_WORK
                       SET SUWS_ID    = ?,
                           SUWS_FM_TM = ?,
                           SUWS_TO_TM = ?,
                           MOD_USRID  = ?,
                           MOD_DT     = GETDATE()
                     WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
                       AND SUSER_ID = ? AND SUW_DT = ? AND SUW_NO = ?
                """, (suws_id, fm_tm, to_tm, username,
                      h_id, s_id, shop_id, suser_id, suw_dt, suw_no))
            else:
                cur.execute("""
                    INSERT INTO SUSER_WORK
                        (H_ID, S_ID, SHOP_ID, SUSER_ID, SUW_DT, SUW_NO,
                         SUWS_ID, SUWS_FM_TM, SUWS_TO_TM,
                         LIVE_YN, CRET_USRID, CRET_DT)
                    VALUES (?, ?, ?, ?, ?, ?,
                            ?, ?, ?,
                            'Y', ?, GETDATE())
                """, (h_id, s_id, shop_id, suser_id, suw_dt, suw_no,
                      suws_id, fm_tm, to_tm, username))
            assigned += 1
        else:
            # 배정 해제 — 이미 출근을 찍은 날은 기록 보존을 위해 지우지 않는다
            cur.execute("""
                DELETE FROM SUSER_WORK
                 WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
                   AND SUSER_ID = ? AND SUW_DT = ?
                   AND SUW_FM_TM IS NULL
            """, (h_id, s_id, shop_id, suser_id, suw_dt))
            cnt = cur.rowcount
            if cnt and cnt > 0:
                removed += cnt

        if i % 1000 == 0:
            conn.commit()

    conn.commit()
    return {"assigned": assigned, "removed": removed, "skipped": skipped}
