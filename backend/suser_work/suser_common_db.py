"""직원 공통 - DB 함수 (직원 드롭다운 조회 등)"""

from decimal import Decimal

import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)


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


def fetch_staff_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, include_retired: bool = False):
    """
    직원 드롭다운용 목록 조회.
    재직중(SUSER_LIVE_YN='Y') 직원만 반환.
    shop_id='ALL'이면 전체 매장 직원.
    [CCSFG] include_retired=True 면 퇴사자 포함 (PB w_suser_list_pop 은 재직 여부로 거르지 않음 — 봉사료 지급 등록),
            IF_ID(사번) 컬럼 추가 (기존 호출부는 컬럼이 하나 늘 뿐 영향 없음)
    """
    cur = conn.cursor()
    sql = f"""
        SELECT a.SUSER_ID,
               a.SUSER_NM,
               a.SHOP_ID,
               ISNULL(sh.SHOP_NM, a.SHOP_ID) AS SHOP_NM,
               ISNULL(a.SUSERMR_EMP_ID, '')  AS SUSERMR_EMP_ID,
               ISNULL(a.IF_ID, '')           AS IF_ID,
               a.LIVE_YN,
               a.SUSER_FM_DT,
               a.SUSER_DEPEND_CNT
          FROM SUSER a WITH(NOLOCK)
          LEFT JOIN SHOP sh WITH(NOLOCK)
            ON sh.H_ID = a.H_ID AND sh.S_ID = a.S_ID AND sh.SHOP_ID = a.SHOP_ID
         WHERE a.H_ID    = ?
           AND a.S_ID    = ?
           AND a.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN a.SHOP_ID ELSE ? END
           {'' if include_retired else "AND a.LIVE_YN = 'Y'"}
         ORDER BY a.SHOP_ID, a.SUSER_NM
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id)))
    return _rows_to_dicts(cur)


def fetch_shift_list(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str):
    """
    시프트(근무 구분) 드롭다운용 목록 조회 — 출퇴근 조회/기록관리의 조회 조건용.

    시프트 마스터는 매장별 또는 본사(SHOP_ID='ALL') 공통으로 등록되므로
      shop_id='ALL' → 브랜드 전체 매장 시프트, 특정 매장 → 자기 매장 + 본사(ALL).
    같은 SUWS_ID가 매장별로 중복 등록될 수 있어 GROUP BY로 1건씩만 반환한다.
    배정 팔레트(fetch_shift_master)와 달리 SUWS_DP_YN 조건을 걸지 않는다 —
      캘린더에 더 이상 표시하지 않는 시프트라도 과거 기록 조회에는 필요하기 때문.
    """
    cur = conn.cursor()
    sql = """
        SELECT k.SUWS_ID                  AS SUWS_ID,
               MIN(k.SUWS_NM)             AS SUWS_NM,
               MIN(ISNULL(k.SUWS_PRT_NM, '')) AS SUWS_PRT_NM
          FROM SUSER_WORK_SKD k WITH(NOLOCK)
         WHERE k.H_ID = ?
           AND k.S_ID = ?
           AND (? = 'ALL' OR k.SHOP_ID = ? OR k.SHOP_ID = 'ALL')
           AND k.LIVE_YN = 'Y'
           AND k.SUWS_NM IS NOT NULL AND k.SUWS_NM <> ''
         GROUP BY k.SUWS_ID
         ORDER BY MIN(k.SORT_NO), k.SUWS_ID
    """
    cur.execute(sql, (h_id, s_id, shop_id, shop_id))
    return _rows_to_dicts(cur)
