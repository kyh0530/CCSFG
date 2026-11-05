"""직원별 출퇴근 조회 (기간 합산) - DB 함수

출퇴근 조회(suser_work_rtv)는 하루 한 줄씩 보여주는 일별 명세이고,
이 화면은 같은 데이터를 **직원 1명당 한 줄**로 합산해서 보여준다.

집계 기준
  - 총근무일수 : 실제 출근한 날(SUW_FM_TM 있음)의 서로 다른 날짜 수
                 (하루 2회 출퇴근해도 1일)
  - 총근무시간 : 출근 기록이 있는 행의 SUW_TOT_TM 합(분)
  - 퇴근누락   : 출근은 찍었는데 퇴근이 비어 있고, 근무일이 '지난 날짜'인 건수
                 (오늘 근무 중인 건은 아직 퇴근할 수 있으므로 누락이 아니다 — 조회 화면의 '퇴근X'와 같은 기준)
  - 사용기기수 : 출퇴근에 사용한 서로 다른 단말기 수. 2 이상이면 여러 기기로 출퇴근한 것 → 대리출석 확인용.
                 기기 고유번호(SUW_FM_DEVID/SUW_TO_DEVID)만 센다. 폰에서 한 번 발급해 저장해두는
                 UUID라 브라우저나 OS를 업데이트해도 값이 그대로다.
                 ※ 옛 지문해시(SUW_FM_DEV) 방식은 같은 폰도 값이 바뀌고 같은 기종이면 값이 겹쳐서
                   폐기했다(2026-09-07). 기기번호 도입 전 기록은 값이 없어 0으로 나온다.
  - 최초/마지막 출근일 : 조회기간 안에서 실제 출근한 날의 MIN/MAX

근무표에서 시프트만 배정된 행(SUW_FM_TM 비어 있음)은 '아직 출근 전'이므로
근무일수·근무시간·기기수 어디에도 잡히지 않는다.
"""

from decimal import Decimal

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)


def fetch_work_summary(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str,
                       from_dt: str, to_dt: str, suser_id: str = "",
                       suser_shop_id: str = "", susermr_emp_id: str = ""):
    """직원별 출퇴근 합산 조회.

    shop_id='ALL'이면 브랜드 전체 매장(본사 조회).
    suser_shop_id: 직원 드롭다운에서 선택한 직원의 소속 매장
      (매장별로 SUSER_ID가 중복될 수 있어 ALL 조회 시 매장까지 같이 걸러야 함)
    직원분류명(SUSERMR_NM)은 SUSER.SUSERMR_EMP_ID 기준, 자기 매장 우선·본사(ALL) 폴백
      (출퇴근 조회 화면과 동일 규칙)
    """
    cur = conn.cursor()
    sql = """
        WITH base AS (
            SELECT w.SHOP_ID, w.SUSER_ID, w.SUW_DT,
                   w.SUW_FM_TM, w.SUW_TO_TM, w.SUW_TOT_TM,
                   w.SUW_FM_DEVID, w.SUW_TO_DEVID
              FROM SUSER_WORK w WITH(NOLOCK)
              JOIN SUSER u WITH(NOLOCK)
                ON u.H_ID = w.H_ID AND u.S_ID = w.S_ID
               AND u.SHOP_ID = w.SHOP_ID AND u.SUSER_ID = w.SUSER_ID
             WHERE w.H_ID    = ?
               AND w.S_ID    = ?
               AND w.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN w.SHOP_ID ELSE ? END
               AND w.SUW_DT BETWEEN ? AND ?
               AND (? = '' OR w.SUSER_ID = ?)
               AND (? = '' OR w.SHOP_ID  = ?)
               AND (? = '' OR u.SUSERMR_EMP_ID = ?)
               AND ISNULL(w.LIVE_YN, 'Y') = 'Y'
        ),
        agg AS (
            SELECT SHOP_ID,
                   SUSER_ID,
                   -- 시각이 섞인 값이 있어도 하루로 세도록 DATE로 자른다
                   COUNT(DISTINCT CASE WHEN SUW_FM_TM IS NOT NULL
                                       THEN CAST(SUW_DT AS DATE) END) AS WORK_DAYS,
                   SUM(CASE WHEN SUW_FM_TM IS NOT NULL THEN ISNULL(SUW_TOT_TM, 0) ELSE 0 END) AS TOT_MIN,
                   SUM(CASE WHEN SUW_FM_TM IS NOT NULL AND SUW_TO_TM IS NULL
                             AND SUW_DT < CAST(GETDATE() AS DATE) THEN 1 ELSE 0 END) AS NO_OUT_CNT,
                   MIN(CASE WHEN SUW_FM_TM IS NOT NULL THEN SUW_DT END) AS FIRST_DT,
                   MAX(CASE WHEN SUW_FM_TM IS NOT NULL THEN SUW_DT END) AS LAST_DT
              FROM base
             GROUP BY SHOP_ID, SUSER_ID
        ),
        dev AS (
            -- 기기 고유번호(UUID)만 센다. 출근분과 퇴근분을 한 덩어리로 합쳐서 중복 제거
            SELECT SHOP_ID, SUSER_ID, COUNT(DISTINCT DEVID) AS DEV_CNT
              FROM (
                    SELECT b.SHOP_ID, b.SUSER_ID, d.DEVID
                      FROM base b
                     CROSS APPLY (VALUES (b.SUW_FM_DEVID), (b.SUW_TO_DEVID)) AS d(DEVID)
                     WHERE d.DEVID IS NOT NULL AND d.DEVID <> ''
                   ) t
             GROUP BY SHOP_ID, SUSER_ID
        )
        SELECT a.SHOP_ID,
               ISNULL(sh.SHOP_NM, a.SHOP_ID) AS SHOP_NM,
               a.SUSER_ID,
               u.SUSER_NM,
               ISNULL(mn.SUSERMR_NM, '')     AS SUSERMR_NM,
               a.WORK_DAYS,
               a.TOT_MIN,
               a.NO_OUT_CNT,
               ISNULL(dv.DEV_CNT, 0)         AS DEV_CNT,
               a.FIRST_DT,
               a.LAST_DT
          FROM agg a
          JOIN SUSER u WITH(NOLOCK)
            ON u.H_ID = ? AND u.S_ID = ?
           AND u.SHOP_ID = a.SHOP_ID AND u.SUSER_ID = a.SUSER_ID
          LEFT JOIN SHOP sh WITH(NOLOCK)
            ON sh.H_ID = ? AND sh.S_ID = ? AND sh.SHOP_ID = a.SHOP_ID
          LEFT JOIN dev dv
            ON dv.SHOP_ID = a.SHOP_ID AND dv.SUSER_ID = a.SUSER_ID
          OUTER APPLY (
              SELECT TOP 1 m.SUSERMR_NM
                FROM SUSER_MINOR m WITH(NOLOCK)
               WHERE m.H_ID = u.H_ID AND m.S_ID = u.S_ID
                 AND m.SHOP_ID IN (u.SHOP_ID, 'ALL')
                 AND m.SUSERMR_ID = u.SUSERMR_EMP_ID
                 AND m.LIVE_YN = 'Y'
               ORDER BY CASE WHEN m.SHOP_ID = u.SHOP_ID THEN 0 ELSE 1 END
          ) mn
         -- 매장 정렬순서 → 매장명 → 직원 정렬순서 → 직원 성명 (동명이인은 직원ID로 순서 고정)
         -- 정렬순서가 비어 있으면 맨 뒤로. SORT_NO가 smallint라 ISNULL에 큰 수를 넣으면
         -- 산술 오버플로가 나므로 'NULL 여부'를 별도 정렬키로 쓴다.
         ORDER BY CASE WHEN sh.SORT_NO IS NULL THEN 1 ELSE 0 END, sh.SORT_NO, SHOP_NM,
                  CASE WHEN u.SORT_NO  IS NULL THEN 1 ELSE 0 END, u.SORT_NO,  u.SUSER_NM,
                  a.SUSER_ID
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (
        h_id, s_id, shop_id, shop_id, from_dt, to_dt,
        suser_id, suser_id, suser_shop_id, suser_shop_id,
        susermr_emp_id, susermr_emp_id,
        h_id, s_id,          # SUSER JOIN
        h_id, s_id,          # SHOP JOIN
    )))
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
        # 총근무시간 표시용 '###시간##분' (분 단위 원본은 TOT_MIN 그대로 유지)
        tot_min = int(r.get('TOT_MIN') or 0)
        r['TOT_HHMM'] = f"{tot_min // 60:,}시간{tot_min % 60}분"
        rows.append(r)
    return rows
