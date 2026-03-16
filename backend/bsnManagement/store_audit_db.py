"""
store_audit_db.py – Store Audit 체크리스트 분석 DB 함수
- 점검 결과 집계, 매장별/카테고리별/항목별 분석 쿼리
- SA_ST: T(시간), D(일일), W(주간), M(월간)
- ENTRY.LIVE_YN: Y(합격), N(불합격), 행 없음(미체크)
"""
import pyodbc
from decimal import Decimal


def _resolve_audit_keys(conn: pyodbc.Connection,
                        h_id: str, s_id: str, sa_st: str) -> tuple:
    """
    SHOP_AUDIT 질문지가 해당 h_id/s_id에 있는지 확인.
    없으면 공통 질문지(ALL/ALL)로 fallback.
    반환: (audit_h_id, audit_s_id)
    """
    if h_id == 'ALL' and s_id == 'ALL':
        return ('ALL', 'ALL')
    cur = conn.cursor()
    cur.execute("""
        SELECT TOP 1 1
        FROM SHOP_AUDIT WITH(NOLOCK)
        WHERE H_ID = ? AND S_ID = ?
    """, (h_id, s_id))
    if cur.fetchone():
        return (h_id, s_id)
    return ('ALL', 'ALL')


def _serialize(cur):
    """커서 결과를 dict 리스트로 변환"""
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    result = []
    for row in rows:
        item = {}
        for col, val in zip(columns, row):
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            item[col] = val
        result.append(item)
    return result


# ──────────────────────────────────────────────
# 1. KPI 요약
# ──────────────────────────────────────────────
def fetch_audit_summary(conn: pyodbc.Connection,
                        h_id: str, s_id: str, shop_id: str,
                        sa_st: str, fm_dt: str, to_dt: str) -> dict:
    """
    KPI 4종: 전체 합격률, 점검 완료 매장수, 불합격 항목수, 가장 취약 항목
    """
    cur = conn.cursor()

    # --- 전체 합격률 + 불합격 수 ---
    sql_rate = """
    SELECT COUNT(*) AS total_checked,
           SUM(CASE WHEN E.LIVE_YN = 'Y' THEN 1 ELSE 0 END) AS pass_cnt,
           SUM(CASE WHEN E.LIVE_YN = 'N' THEN 1 ELSE 0 END) AS fail_cnt
    FROM SHOP_AUDIT_ENTRY E WITH(NOLOCK)
    WHERE E.H_ID = ?
      AND E.S_ID = ?
      AND E.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN E.SHOP_ID ELSE ? END
      AND E.SA_ST = ?
      AND E.SAE_DT BETWEEN ? AND ?
    """
    cur.execute(sql_rate, (h_id, s_id, shop_id, shop_id, sa_st, fm_dt, to_dt))
    r = cur.fetchone()
    total_checked = r[0] or 0
    pass_cnt = r[1] or 0
    fail_cnt = r[2] or 0
    pass_rate = round(pass_cnt / total_checked * 100, 1) if total_checked > 0 else 0

    # --- 전월 합격률 (비교용) ---
    sql_prev = """
    SELECT COUNT(*) AS total_checked,
           SUM(CASE WHEN E.LIVE_YN = 'Y' THEN 1 ELSE 0 END) AS pass_cnt
    FROM SHOP_AUDIT_ENTRY E WITH(NOLOCK)
    WHERE E.H_ID = ?
      AND E.S_ID = ?
      AND E.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN E.SHOP_ID ELSE ? END
      AND E.SA_ST = ?
      AND E.SAE_DT BETWEEN DATEADD(MONTH, -1, ?) AND DATEADD(DAY, -1, ?)
    """
    cur.execute(sql_prev, (h_id, s_id, shop_id, shop_id, sa_st, fm_dt, fm_dt))
    rp = cur.fetchone()
    prev_total = rp[0] or 0
    prev_pass = rp[1] or 0
    prev_rate = round(prev_pass / prev_total * 100, 1) if prev_total > 0 else 0

    # --- 점검 완료 매장수 / 전체 매장수 ---
    sql_shop = """
    SELECT (SELECT COUNT(DISTINCT E.SHOP_ID)
            FROM SHOP_AUDIT_ENTRY E WITH(NOLOCK)
            WHERE E.H_ID = ? AND E.S_ID = ?
              AND E.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN E.SHOP_ID ELSE ? END
              AND E.SA_ST = ?
              AND E.SAE_DT BETWEEN ? AND ?) AS done_shops,
           (SELECT COUNT(*)
            FROM SHOP WITH(NOLOCK)
            WHERE H_ID = ?
              AND LIVE_YN = 'Y'
              AND SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SHOP_ID ELSE ? END
           ) AS total_shops
    """
    cur.execute(sql_shop, (h_id, s_id, shop_id, shop_id, sa_st, fm_dt, to_dt,
                           h_id, shop_id, shop_id))
    rs = cur.fetchone()
    done_shops = rs[0] or 0
    total_shops = rs[1] or 0

    # --- 질문지 h_id/s_id 결정 (공통 질문지 fallback) ---
    audit_h_id, audit_s_id = _resolve_audit_keys(conn, h_id, s_id, sa_st)

    # --- 가장 취약 항목 (불합격률 TOP 1) ---
    sql_worst = """
    SELECT TOP 1
        A.SA_NM,
        COUNT(*) AS total_cnt,
        SUM(CASE WHEN E.LIVE_YN = 'N' THEN 1 ELSE 0 END) AS fail_cnt,
        ROUND(CAST(SUM(CASE WHEN E.LIVE_YN = 'N' THEN 1 ELSE 0 END) AS FLOAT)
              / NULLIF(COUNT(*), 0) * 100, 1) AS fail_rate
    FROM SHOP_AUDIT_ENTRY E WITH(NOLOCK)
    JOIN SHOP_AUDIT A WITH(NOLOCK)
         ON A.H_ID = ? AND A.S_ID = ?
            AND A.SA_ST = E.SA_ST AND A.SA_NO = E.SA_NO
    WHERE E.H_ID = ?
      AND E.S_ID = ?
      AND E.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN E.SHOP_ID ELSE ? END
      AND E.SA_ST = ?
      AND E.SAE_DT BETWEEN ? AND ?
    GROUP BY A.SA_NM
    HAVING SUM(CASE WHEN E.LIVE_YN = 'N' THEN 1 ELSE 0 END) > 0
    ORDER BY fail_rate DESC
    """
    cur.execute(sql_worst, (audit_h_id, audit_s_id,
                            h_id, s_id, shop_id, shop_id, sa_st, fm_dt, to_dt))
    rw = cur.fetchone()
    worst_item = rw[0] if rw else '-'
    worst_rate = rw[3] if rw else 0

    return {
        'pass_rate': pass_rate,
        'prev_pass_rate': prev_rate,
        'pass_cnt': pass_cnt,
        'fail_cnt': fail_cnt,
        'total_checked': total_checked,
        'done_shops': done_shops,
        'total_shops': total_shops,
        'worst_item': worst_item,
        'worst_fail_rate': worst_rate,
    }


# ──────────────────────────────────────────────
# 2. 매장별 합격률 (차트 + 그리드)
# ──────────────────────────────────────────────
def fetch_audit_by_shop(conn: pyodbc.Connection,
                        h_id: str, s_id: str, shop_id: str,
                        sa_st: str, fm_dt: str, to_dt: str) -> list:
    """매장별 점검 현황: 합격수, 불합격수, 합격률, 최근 점검일, 점검자"""
    cur = conn.cursor()
    sql = """
    SELECT S.SHOP_ID,
           S.SHOP_NM,
           COUNT(*) AS total_cnt,
           SUM(CASE WHEN E.LIVE_YN = 'Y' THEN 1 ELSE 0 END) AS pass_cnt,
           SUM(CASE WHEN E.LIVE_YN = 'N' THEN 1 ELSE 0 END) AS fail_cnt,
           ROUND(CAST(SUM(CASE WHEN E.LIVE_YN = 'Y' THEN 1 ELSE 0 END) AS FLOAT)
                 / NULLIF(COUNT(*), 0) * 100, 1) AS pass_rate,
           MAX(E.SAE_DT) AS last_audit_dt,
           (SELECT TOP 1 E2.CCU_ID
            FROM SHOP_AUDIT_ENTRY E2 WITH(NOLOCK)
            WHERE E2.H_ID = E.H_ID AND E2.S_ID = E.S_ID
              AND E2.SHOP_ID = E.SHOP_ID AND E2.SA_ST = E.SA_ST
            ORDER BY E2.SAE_DT DESC, E2.CRET_DT DESC) AS last_auditor
    FROM SHOP_AUDIT_ENTRY E WITH(NOLOCK)
    JOIN SHOP S WITH(NOLOCK)
         ON S.H_ID = E.H_ID AND S.SHOP_ID = E.SHOP_ID
    WHERE E.H_ID = ?
      AND E.S_ID = ?
      AND E.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN E.SHOP_ID ELSE ? END
      AND E.SA_ST = ?
      AND E.SAE_DT BETWEEN ? AND ?
    GROUP BY S.SHOP_ID, S.SHOP_NM, E.H_ID, E.S_ID, E.SHOP_ID, E.SA_ST
    ORDER BY pass_rate DESC
    """
    cur.execute(sql, (h_id, s_id, shop_id, shop_id, sa_st, fm_dt, to_dt))
    return _serialize(cur)


# ──────────────────────────────────────────────
# 3. 카테고리(대분류)별 합격률 추이
# ──────────────────────────────────────────────
def fetch_audit_by_category(conn: pyodbc.Connection,
                            h_id: str, s_id: str, shop_id: str,
                            sa_st: str, fm_dt: str, to_dt: str) -> list:
    """
    대분류(MAJOR) × 주차별 합격률 히트맵 데이터
    반환: [{samj_nm, week_label, pass_rate}, ...]
    ※ 질문지가 공통(ALL/ALL)이면 JOIN 키를 fallback
    """
    audit_h_id, audit_s_id = _resolve_audit_keys(conn, h_id, s_id, sa_st)
    cur = conn.cursor()
    sql = """
    SELECT MJ.SAMJ_NM,
           CAST(DATEPART(YEAR, E.SAE_DT) AS VARCHAR) + '-W' + RIGHT('0' + CAST(DATEPART(ISO_WEEK, E.SAE_DT) AS VARCHAR), 2) AS week_label,
           COUNT(*) AS total_cnt,
           SUM(CASE WHEN E.LIVE_YN = 'Y' THEN 1 ELSE 0 END) AS pass_cnt,
           ROUND(CAST(SUM(CASE WHEN E.LIVE_YN = 'Y' THEN 1 ELSE 0 END) AS FLOAT)
                 / NULLIF(COUNT(*), 0) * 100, 1) AS pass_rate
    FROM SHOP_AUDIT_ENTRY E WITH(NOLOCK)
    JOIN SHOP_AUDIT A WITH(NOLOCK)
         ON A.H_ID = ? AND A.S_ID = ?
            AND A.SA_ST = E.SA_ST AND A.SA_NO = E.SA_NO
    JOIN SHOP_AUDIT_MINOR MR WITH(NOLOCK)
         ON MR.H_ID = A.H_ID AND MR.S_ID = A.S_ID AND MR.SAMR_ID = A.SAMR_ID
    JOIN SHOP_AUDIT_MAJOR MJ WITH(NOLOCK)
         ON MJ.H_ID = MR.H_ID AND MJ.S_ID = MR.S_ID AND MJ.SAMJ_ID = MR.SAMJ_ID
    WHERE E.H_ID = ?
      AND E.S_ID = ?
      AND E.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN E.SHOP_ID ELSE ? END
      AND E.SA_ST = ?
      AND E.SAE_DT BETWEEN ? AND ?
    GROUP BY MJ.SAMJ_NM, DATEPART(YEAR, E.SAE_DT), DATEPART(ISO_WEEK, E.SAE_DT)
    ORDER BY MJ.SAMJ_NM, week_label
    """
    cur.execute(sql, (audit_h_id, audit_s_id,
                      h_id, s_id, shop_id, shop_id, sa_st, fm_dt, to_dt))
    return _serialize(cur)


# ──────────────────────────────────────────────
# 4. 항목별 불합격 순위 TOP N
# ──────────────────────────────────────────────
def fetch_audit_fail_ranking(conn: pyodbc.Connection,
                             h_id: str, s_id: str, shop_id: str,
                             sa_st: str, fm_dt: str, to_dt: str,
                             top_n: int = 10) -> list:
    """불합격률이 높은 항목 TOP N
    ※ 질문지가 공통(ALL/ALL)이면 JOIN 키를 fallback"""
    audit_h_id, audit_s_id = _resolve_audit_keys(conn, h_id, s_id, sa_st)
    cur = conn.cursor()
    sql = f"""
    SELECT TOP {top_n}
        MJ.SAMJ_NM AS category,
        MR.SAMR_NM AS sub_category,
        A.SA_NM AS item_nm,
        COUNT(*) AS total_cnt,
        SUM(CASE WHEN E.LIVE_YN = 'Y' THEN 1 ELSE 0 END) AS pass_cnt,
        SUM(CASE WHEN E.LIVE_YN = 'N' THEN 1 ELSE 0 END) AS fail_cnt,
        ROUND(CAST(SUM(CASE WHEN E.LIVE_YN = 'N' THEN 1 ELSE 0 END) AS FLOAT)
              / NULLIF(COUNT(*), 0) * 100, 1) AS fail_rate
    FROM SHOP_AUDIT_ENTRY E WITH(NOLOCK)
    JOIN SHOP_AUDIT A WITH(NOLOCK)
         ON A.H_ID = ? AND A.S_ID = ?
            AND A.SA_ST = E.SA_ST AND A.SA_NO = E.SA_NO
    JOIN SHOP_AUDIT_MINOR MR WITH(NOLOCK)
         ON MR.H_ID = A.H_ID AND MR.S_ID = A.S_ID AND MR.SAMR_ID = A.SAMR_ID
    JOIN SHOP_AUDIT_MAJOR MJ WITH(NOLOCK)
         ON MJ.H_ID = MR.H_ID AND MJ.S_ID = MR.S_ID AND MJ.SAMJ_ID = MR.SAMJ_ID
    WHERE E.H_ID = ?
      AND E.S_ID = ?
      AND E.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN E.SHOP_ID ELSE ? END
      AND E.SA_ST = ?
      AND E.SAE_DT BETWEEN ? AND ?
    GROUP BY MJ.SAMJ_NM, MR.SAMR_NM, A.SA_NM
    HAVING SUM(CASE WHEN E.LIVE_YN = 'N' THEN 1 ELSE 0 END) > 0
    ORDER BY fail_rate DESC
    """
    cur.execute(sql, (audit_h_id, audit_s_id,
                      h_id, s_id, shop_id, shop_id, sa_st, fm_dt, to_dt))
    return _serialize(cur)


# ══════════════════════════════════════════════
# 모바일 점검 작성용 함수
# ══════════════════════════════════════════════

# ──────────────────────────────────────────────
# 5. 체크리스트 항목 조회 (대분류 > 소분류 > 항목 트리)
# ──────────────────────────────────────────────
def fetch_checklist(conn: pyodbc.Connection,
                    h_id: str, s_id: str, shop_id: str,
                    sa_st: str) -> list:
    """
    점검유형(SA_ST)에 해당하는 체크항목을 플랫 리스트로 반환
    MAJOR/MINOR의 _TIME_YN, _DAY_YN, _WEEK_YN, _MONTH_YN 필터 적용
    SHOP_ID = 'ALL' (공통) + 해당 매장 항목 모두 포함
    ※ 해당 h_id/s_id에 질문지가 없으면 공통(ALL/ALL/ALL)로 fallback
    """
    # 질문지 h_id/s_id 결정 (없으면 공통 질문지)
    audit_h_id, audit_s_id = _resolve_audit_keys(conn, h_id, s_id, sa_st)
    audit_shop_id = shop_id if audit_h_id == h_id else 'ALL'

    cur = conn.cursor()

    # SA_ST → YN 컬럼 매핑
    yn_col_mj = {
        'T': 'SAMJ_TIME_YN', 'D': 'SAMJ_DAY_YN',
        'W': 'SAMJ_WEEK_YN', 'M': 'SAMJ_MONTH_YN',
    }.get(sa_st, 'SAMJ_DAY_YN')
    yn_col_mr = yn_col_mj.replace('SAMJ_', 'SAMR_')

    sql = f"""
    SELECT MJ.SAMJ_ID, MJ.SAMJ_NM, MJ.SORT_NO AS mj_sort,
           MR.SAMR_ID, MR.SAMR_NM, MR.SORT_NO AS mr_sort,
           A.SA_NO, A.SA_NM, A.SORT_NO AS a_sort
    FROM SHOP_AUDIT A WITH(NOLOCK)
    JOIN SHOP_AUDIT_MINOR MR WITH(NOLOCK)
         ON MR.H_ID = A.H_ID AND MR.S_ID = A.S_ID AND MR.SAMR_ID = A.SAMR_ID
    JOIN SHOP_AUDIT_MAJOR MJ WITH(NOLOCK)
         ON MJ.H_ID = MR.H_ID AND MJ.S_ID = MR.S_ID AND MJ.SAMJ_ID = MR.SAMJ_ID
    WHERE A.H_ID = ?
      AND A.S_ID = ?
      AND A.SHOP_ID IN ('ALL', ?)
      AND A.SA_ST = ?
      AND ISNULL(A.LIVE_YN, 'Y') = 'Y'
      AND ISNULL(MR.LIVE_YN, 'Y') = 'Y'  AND ISNULL(MR.{yn_col_mr}, 'Y') = 'Y'
      AND ISNULL(MJ.LIVE_YN, 'Y') = 'Y'  AND ISNULL(MJ.{yn_col_mj}, 'Y') = 'Y'
    ORDER BY MJ.SORT_NO, MR.SORT_NO, A.SORT_NO
    """
    cur.execute(sql, (audit_h_id, audit_s_id, audit_shop_id, sa_st))
    return _serialize(cur)


# ──────────────────────────────────────────────
# 6. 기존 점검 결과 조회 (수정모드 / 조회용)
# ──────────────────────────────────────────────
def fetch_audit_entries(conn: pyodbc.Connection,
                        h_id: str, s_id: str, shop_id: str,
                        sa_st: str, sae_dt: str) -> list:
    """특정 매장+유형+날짜의 점검 결과"""
    cur = conn.cursor()
    sql = """
    SELECT E.SA_NO, E.SAE_NO, E.LIVE_YN, E.CCU_ID, E.MEMO,
           E.CRET_DT, E.MOD_DT
    FROM SHOP_AUDIT_ENTRY E WITH(NOLOCK)
    WHERE E.H_ID = ?
      AND E.S_ID = ?
      AND E.SHOP_ID = ?
      AND E.SA_ST = ?
      AND E.SAE_DT = ?
    """
    cur.execute(sql, (h_id, s_id, shop_id, sa_st, sae_dt))
    return _serialize(cur)


# ──────────────────────────────────────────────
# 7. 점검 결과 저장 (MERGE: 있으면 UPDATE, 없으면 INSERT)
# ──────────────────────────────────────────────
def save_audit_entries(conn: pyodbc.Connection,
                       h_id: str, s_id: str, shop_id: str,
                       sa_st: str, sae_dt: str, sae_no: int,
                       ccu_id: str, username: str,
                       items: list) -> int:
    """
    점검 결과 일괄 저장
    items: [{ sa_no: int, live_yn: 'Y'|'N' }, ...]
    반환: 저장된 건수
    """
    cur = conn.cursor()
    saved = 0
    for item in items:
        sa_no = item['sa_no']
        live_yn = item['live_yn']

        sql = """
        MERGE INTO SHOP_AUDIT_ENTRY AS T
        USING (SELECT ? AS H_ID, ? AS S_ID, ? AS SHOP_ID,
                      ? AS SA_ST, ? AS SA_NO, ? AS SAE_DT, ? AS SAE_NO) AS S
        ON T.H_ID = S.H_ID AND T.S_ID = S.S_ID AND T.SHOP_ID = S.SHOP_ID
           AND T.SA_ST = S.SA_ST AND T.SA_NO = S.SA_NO
           AND T.SAE_DT = S.SAE_DT AND T.SAE_NO = S.SAE_NO
        WHEN MATCHED THEN
            UPDATE SET LIVE_YN = ?, CCU_ID = ?,
                       MOD_USRID = ?, MOD_DT = GETDATE()
        WHEN NOT MATCHED THEN
            INSERT (H_ID, S_ID, SHOP_ID, SA_ST, SA_NO, SAE_DT, SAE_NO,
                    CCU_ID, LIVE_YN, CRET_USRID, CRET_DT)
            VALUES (?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, GETDATE());
        """
        cur.execute(sql, (
            h_id, s_id, shop_id, sa_st, sa_no, sae_dt, sae_no,
            live_yn, ccu_id, username,
            h_id, s_id, shop_id, sa_st, sa_no, sae_dt, sae_no,
            ccu_id, live_yn, username,
        ))
        saved += 1

    conn.commit()
    return saved
