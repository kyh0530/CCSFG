"""
store_audit_db.py – Store Audit DB 함수
- SHOP_AUDIT_CHECK 테이블 사용 (1매장 1일 = 1행, Q01~Q50 컬럼)
- SA_ST: T(시간), D(일일), W(주간), M(월간)
- Q컬럼: Y(합격), N(불합격), NULL(미체크)
"""
import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal
from collections import OrderedDict


# ── Q컬럼 ↔ SA_NO 매핑 (SA_NO 1~50 → Q01~Q50) ──
Q_COLS = [f'Q{i:02d}' for i in range(1, 51)]


def _sa_no_to_qcol(sa_no: int) -> str:
    """SA_NO(1~50) → Q컬럼명(Q01~Q50)"""
    return f'Q{sa_no:02d}' if 1 <= sa_no <= 50 else None


def _resolve_audit_keys(conn: pyodbc.Connection,
                        h_id: str, s_id: str, sa_st: str) -> tuple:
    """
    SHOP_AUDIT 질문지가 해당 h_id/s_id에 있는지 확인.
    없으면 공통 질문지(ALL/ALL)로 fallback.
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


def _fetch_item_map(conn: pyodbc.Connection,
                    h_id: str, s_id: str, sa_st: str) -> dict:
    """
    SA_NO → { samj_id, samj_nm, samr_id, samr_nm, sa_nm } 매핑 딕셔너리.
    카테고리별/항목별 분석에서 Python 집계 시 사용.
    """
    audit_h_id, audit_s_id = _resolve_audit_keys(conn, h_id, s_id, sa_st)
    cur = conn.cursor()

    yn_col_mj = {
        'T': 'SAMJ_TIME_YN', 'D': 'SAMJ_DAY_YN',
        'W': 'SAMJ_WEEK_YN', 'M': 'SAMJ_MONTH_YN',
    }.get(sa_st, 'SAMJ_DAY_YN')
    yn_col_mr = yn_col_mj.replace('SAMJ_', 'SAMR_')

    sql = f"""
    SELECT A.SA_NO, A.SA_NM,
           MR.SAMR_ID, MR.SAMR_NM,
           MJ.SAMJ_ID, MJ.SAMJ_NM
    FROM SHOP_AUDIT A WITH(NOLOCK)
    JOIN SHOP_AUDIT_MINOR MR WITH(NOLOCK)
         ON MR.H_ID = A.H_ID AND MR.S_ID = A.S_ID AND MR.SAMR_ID = A.SAMR_ID
    JOIN SHOP_AUDIT_MAJOR MJ WITH(NOLOCK)
         ON MJ.H_ID = MR.H_ID AND MJ.S_ID = MR.S_ID AND MJ.SAMJ_ID = MR.SAMJ_ID
    WHERE A.H_ID = ? AND A.S_ID = ? AND A.SA_ST = ?
      AND (A.LIVE_YN IS NULL OR A.LIVE_YN = 'Y')
      AND (MR.LIVE_YN IS NULL OR MR.LIVE_YN = 'Y')
      AND (MR.{yn_col_mr} IS NULL OR MR.{yn_col_mr} = 'Y')
      AND (MJ.LIVE_YN IS NULL OR MJ.LIVE_YN = 'Y')
      AND (MJ.{yn_col_mj} IS NULL OR MJ.{yn_col_mj} = 'Y')
    """
    cur.execute(sql, (audit_h_id, audit_s_id, sa_st))
    item_map = {}
    for row in cur.fetchall():
        sa_no, sa_nm, samr_id, samr_nm, samj_id, samj_nm = row
        item_map[sa_no] = {
            'sa_nm': sa_nm, 'samr_id': samr_id, 'samr_nm': samr_nm,
            'samj_id': samj_id, 'samj_nm': samj_nm,
        }
    return item_map


def _fetch_check_rows(conn: pyodbc.Connection,
                      h_id: str, s_id: str, shop_id: str,
                      sa_st: str, fm_dt: str, to_dt: str) -> list:
    """
    SHOP_AUDIT_CHECK에서 기간 내 행 조회.
    반환: [{ SAE_DT, SHOP_ID, Q01..Q50, TOTAL_CNT, PASS_CNT, FAIL_CNT }, ...]
    """
    cur = conn.cursor()
    q_select = ', '.join(f'C.{q}' for q in Q_COLS)
    sql = f"""
    SELECT C.SHOP_ID, C.SAE_DT, {q_select},
           C.TOTAL_CNT, C.PASS_CNT, C.FAIL_CNT, C.CCU_ID
    FROM SHOP_AUDIT_CHECK C WITH(NOLOCK)
    WHERE C.H_ID = ?
      AND C.S_ID = ?
      AND C.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN C.SHOP_ID ELSE ? END
      AND C.SA_ST = ?
      AND C.SAE_DT BETWEEN ? AND ?
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, sa_st, fm_dt, to_dt)))
    columns = [desc[0] for desc in cur.description]
    rows = []
    for row in cur.fetchall():
        item = {}
        for col, val in zip(columns, row):
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            item[col] = val
        rows.append(item)
    return rows


# ──────────────────────────────────────────────
# 1. KPI 요약 (SHOP_AUDIT_CHECK 사용)
# ──────────────────────────────────────────────
def fetch_audit_summary(conn: pyodbc.Connection,
                        h_id: str, s_id: str, shop_id: str,
                        sa_st: str, fm_dt: str, to_dt: str) -> dict:
    """KPI 4종: 전체 합격률, 점검 완료 매장수, 불합격 항목수, 가장 취약 항목"""
    cur = conn.cursor()

    # --- 전체 합격률 + 불합격 수 (집계 컬럼 SUM) ---
    sql_rate = """
    SELECT SUM(C.TOTAL_CNT) AS total_checked,
           SUM(C.PASS_CNT) AS pass_cnt,
           SUM(C.FAIL_CNT) AS fail_cnt
    FROM SHOP_AUDIT_CHECK C WITH(NOLOCK)
    WHERE C.H_ID = ?
      AND C.S_ID = ?
      AND C.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN C.SHOP_ID ELSE ? END
      AND C.SA_ST = ?
      AND C.SAE_DT BETWEEN ? AND ?
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql_rate, (h_id, s_id, shop_id, shop_id, sa_st, fm_dt, to_dt)))
    r = cur.fetchone()
    total_checked = r[0] or 0
    pass_cnt = r[1] or 0
    fail_cnt = r[2] or 0
    pass_rate = round(pass_cnt / total_checked * 100, 1) if total_checked > 0 else 0

    # --- 전월 합격률 (비교용) ---
    sql_prev = """
    SELECT SUM(C.TOTAL_CNT) AS total_checked,
           SUM(C.PASS_CNT) AS pass_cnt
    FROM SHOP_AUDIT_CHECK C WITH(NOLOCK)
    WHERE C.H_ID = ?
      AND C.S_ID = ?
      AND C.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN C.SHOP_ID ELSE ? END
      AND C.SA_ST = ?
      AND C.SAE_DT BETWEEN DATEADD(MONTH, -1, ?) AND DATEADD(DAY, -1, ?)
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql_prev, (h_id, s_id, shop_id, shop_id, sa_st, fm_dt, fm_dt)))
    rp = cur.fetchone()
    prev_total = rp[0] or 0
    prev_pass = rp[1] or 0
    prev_rate = round(prev_pass / prev_total * 100, 1) if prev_total > 0 else 0

    # --- 점검 완료 매장수 / 전체 매장수 ---
    sql_shop = """
    SELECT (SELECT COUNT(DISTINCT C.SHOP_ID)
            FROM SHOP_AUDIT_CHECK C WITH(NOLOCK)
            WHERE C.H_ID = ? AND C.S_ID = ?
              AND C.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN C.SHOP_ID ELSE ? END
              AND C.SA_ST = ?
              AND C.SAE_DT BETWEEN ? AND ?) AS done_shops,
           (SELECT COUNT(*)
            FROM SHOP WITH(NOLOCK)
            WHERE H_ID = ?
              AND LIVE_YN = 'Y'
              AND SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SHOP_ID ELSE ? END
           ) AS total_shops
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql_shop, (h_id, s_id, shop_id, shop_id, sa_st, fm_dt, to_dt,
                           h_id, shop_id, shop_id)))
    rs = cur.fetchone()
    done_shops = rs[0] or 0
    total_shops = rs[1] or 0

    # --- 가장 취약 항목 (Python 집계) ---
    check_rows = _fetch_check_rows(conn, h_id, s_id, shop_id, sa_st, fm_dt, to_dt)
    item_map = _fetch_item_map(conn, h_id, s_id, sa_st)

    # SA_NO별 불합격 카운트 (NULL=미응답도 total에 포함)
    sa_fail = {}  # sa_no → { total, fail }
    for crow in check_rows:
        for sa_no, info in item_map.items():
            qcol = _sa_no_to_qcol(sa_no)
            if not qcol:
                continue
            if sa_no not in sa_fail:
                sa_fail[sa_no] = {'total': 0, 'fail': 0}
            sa_fail[sa_no]['total'] += 1
            val = crow.get(qcol)
            if val == 'N':
                sa_fail[sa_no]['fail'] += 1

    worst_item = '-'
    worst_rate = 0
    for sa_no, cnt in sa_fail.items():
        if cnt['fail'] > 0 and cnt['total'] > 0:
            rate = round(cnt['fail'] / cnt['total'] * 100, 1)
            if rate > worst_rate:
                worst_rate = rate
                info = item_map.get(sa_no, {})
                worst_item = info.get('sa_nm', '-')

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
# 2. 매장별 합격률 (SHOP_AUDIT_CHECK 사용)
# ──────────────────────────────────────────────
def fetch_audit_by_shop(conn: pyodbc.Connection,
                        h_id: str, s_id: str, shop_id: str,
                        sa_st: str, fm_dt: str, to_dt: str) -> list:
    """매장별 점검 현황: 합격수, 불합격수, 합격률, 최근 점검일, 점검자"""
    cur = conn.cursor()
    sql = """
    SELECT S.SHOP_ID,
           S.SHOP_NM,
           SUM(C.TOTAL_CNT) AS total_cnt,
           SUM(C.PASS_CNT) AS pass_cnt,
           SUM(C.FAIL_CNT) AS fail_cnt,
           ROUND(CAST(SUM(C.PASS_CNT) AS FLOAT)
                 / NULLIF(SUM(C.TOTAL_CNT), 0) * 100, 1) AS pass_rate,
           MAX(C.SAE_DT) AS last_audit_dt,
           (SELECT TOP 1 C2.CCU_ID
            FROM SHOP_AUDIT_CHECK C2 WITH(NOLOCK)
            WHERE C2.H_ID = C.H_ID AND C2.S_ID = C.S_ID
              AND C2.SHOP_ID = C.SHOP_ID AND C2.SA_ST = C.SA_ST
            ORDER BY C2.SAE_DT DESC, C2.CRET_DT DESC) AS last_auditor
    FROM SHOP_AUDIT_CHECK C WITH(NOLOCK)
    JOIN SHOP S WITH(NOLOCK)
         ON S.H_ID = C.H_ID AND S.S_ID = C.S_ID AND S.SHOP_ID = C.SHOP_ID   -- [CCSFG 2026-10-26] 브랜드까지 (같은 매장 ID 다른 브랜드 중복 방지)
    WHERE C.H_ID = ?
      AND C.S_ID = ?
      AND C.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN C.SHOP_ID ELSE ? END
      AND C.SA_ST = ?
      AND C.SAE_DT BETWEEN ? AND ?
    GROUP BY S.SHOP_ID, S.SHOP_NM, C.H_ID, C.S_ID, C.SHOP_ID, C.SA_ST
    ORDER BY pass_rate DESC
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (h_id, s_id, shop_id, shop_id, sa_st, fm_dt, to_dt)))
    return _serialize(cur)


# ──────────────────────────────────────────────
# 2-2. 미점검/미응답 매장 리스트
# ──────────────────────────────────────────────
def fetch_audit_no_resp_shops(conn: pyodbc.Connection,
                              h_id: str, s_id: str, shop_id: str,
                              sa_st: str, fm_dt: str, to_dt: str) -> list:
    """
    전체 운영 매장 중 점검 미완료 + 미응답 매장 리스트
    - 점검 기록 없는 매장(미점검): 전체 일수가 미응답일수
    - 점검했지만 미응답 있는 매장: 미응답 항목이 있는 일수
    - checked_days: 점검한 날수
    - no_resp_days: 미응답이 있는 날수 (미점검은 전체 일수)
    """
    cur = conn.cursor()
    # 조회 기간 일수
    cur.execute("SELECT DATEDIFF(DAY, ?, ?) + 1", (fm_dt, to_dt))
    total_days = cur.fetchone()[0] or 1

    sql = """
    SELECT S.SHOP_ID, S.SHOP_NM,
           ISNULL(SUM(C.TOTAL_CNT), 0) AS total_cnt,
           ISNULL(SUM(C.PASS_CNT), 0) AS pass_cnt,
           ISNULL(SUM(C.FAIL_CNT), 0) AS fail_cnt,
           COUNT(C.SAE_DT) AS checked_days,
           ? - COUNT(C.SAE_DT) AS no_resp_days
    FROM SHOP S WITH(NOLOCK)
    LEFT JOIN SHOP_AUDIT_CHECK C WITH(NOLOCK)
         ON C.H_ID = S.H_ID AND C.SHOP_ID = S.SHOP_ID
            AND C.S_ID = ?
            AND C.SA_ST = ?
            AND C.SAE_DT BETWEEN ? AND ?
    WHERE S.H_ID = ?
      AND S.LIVE_YN = 'Y'
      AND S.SHOP_ID = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN S.SHOP_ID ELSE ? END
    GROUP BY S.SHOP_ID, S.SHOP_NM
    HAVING ISNULL(SUM(C.TOTAL_CNT), 0) = 0
        OR ISNULL(SUM(C.TOTAL_CNT), 0) > ISNULL(SUM(C.PASS_CNT), 0) + ISNULL(SUM(C.FAIL_CNT), 0)
    ORDER BY ISNULL(SUM(C.TOTAL_CNT), 0) ASC,
             S.SHOP_NM
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, (total_days, s_id, sa_st, fm_dt, to_dt,
                      h_id, shop_id, shop_id)))
    return _serialize(cur)


# ──────────────────────────────────────────────
# 3. 카테고리(대분류)별 합격률 추이 (Python 집계)
# ──────────────────────────────────────────────
def fetch_audit_by_category(conn: pyodbc.Connection,
                            h_id: str, s_id: str, shop_id: str,
                            sa_st: str, fm_dt: str, to_dt: str) -> list:
    """
    대분류(MAJOR) × 주차별 합격률 히트맵 데이터
    CHECK 테이블 Q01~Q50 → item_map으로 카테고리 매핑 → Python 집계
    """
    check_rows = _fetch_check_rows(conn, h_id, s_id, shop_id, sa_st, fm_dt, to_dt)
    item_map = _fetch_item_map(conn, h_id, s_id, sa_st)

    # (samj_nm, week_label) → { total, pass }
    agg = {}
    for crow in check_rows:
        sae_dt = crow.get('SAE_DT', '')
        if not sae_dt or len(sae_dt) < 10:
            continue
        # ISO week 계산
        from datetime import date
        d = date.fromisoformat(sae_dt[:10])
        iso_year, iso_week, _ = d.isocalendar()
        week_label = f'{iso_year}-W{iso_week:02d}'

        for sa_no, info in item_map.items():
            qcol = _sa_no_to_qcol(sa_no)
            if not qcol:
                continue
            key = (info['samj_nm'], week_label)
            if key not in agg:
                agg[key] = {'total': 0, 'pass': 0}
            agg[key]['total'] += 1
            val = crow.get(qcol)
            if val == 'Y':
                agg[key]['pass'] += 1

    result = []
    for (samj_nm, week_label), cnt in sorted(agg.items()):
        pass_rate = round(cnt['pass'] / cnt['total'] * 100, 1) if cnt['total'] > 0 else 0
        result.append({
            'SAMJ_NM': samj_nm,
            'week_label': week_label,
            'total_cnt': cnt['total'],
            'pass_cnt': cnt['pass'],
            'pass_rate': pass_rate,
        })
    return result


# ──────────────────────────────────────────────
# 4. 항목별 불합격 순위 TOP N (Python 집계)
# ──────────────────────────────────────────────
def fetch_audit_fail_ranking(conn: pyodbc.Connection,
                             h_id: str, s_id: str, shop_id: str,
                             sa_st: str, fm_dt: str, to_dt: str,
                             top_n: int = 10,
                             include_all: bool = False) -> list:
    """항목별 집계. include_all=True면 전체 항목, False면 불합격 있는 항목만"""
    check_rows = _fetch_check_rows(conn, h_id, s_id, shop_id, sa_st, fm_dt, to_dt)
    item_map = _fetch_item_map(conn, h_id, s_id, sa_st)

    # SA_NO별 집계
    sa_counts = {}  # sa_no → { total, pass, fail }
    for crow in check_rows:
        for sa_no, info in item_map.items():
            qcol = _sa_no_to_qcol(sa_no)
            if not qcol:
                continue
            if sa_no not in sa_counts:
                sa_counts[sa_no] = {'total': 0, 'pass': 0, 'fail': 0}
            sa_counts[sa_no]['total'] += 1
            val = crow.get(qcol)
            if val == 'Y':
                sa_counts[sa_no]['pass'] += 1
            elif val == 'N':
                sa_counts[sa_no]['fail'] += 1

    ranked = []
    for sa_no, cnt in sa_counts.items():
        if not include_all and cnt['fail'] <= 0:
            continue
        info = item_map.get(sa_no, {})
        fail_rate = round(cnt['fail'] / cnt['total'] * 100, 1) if cnt['total'] > 0 else 0
        ranked.append({
            'category': info.get('samj_nm', ''),
            'sub_category': info.get('samr_nm', ''),
            'item_nm': info.get('sa_nm', ''),
            'total_cnt': cnt['total'],
            'pass_cnt': cnt['pass'],
            'fail_cnt': cnt['fail'],
            'fail_rate': fail_rate,
        })
    ranked.sort(key=lambda x: x['fail_rate'], reverse=True)
    return ranked[:top_n]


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
    """
    audit_h_id, audit_s_id = _resolve_audit_keys(conn, h_id, s_id, sa_st)
    audit_shop_id = shop_id if audit_h_id == h_id else 'ALL'

    cur = conn.cursor()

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
      AND (A.LIVE_YN IS NULL OR A.LIVE_YN = 'Y')
      AND (MR.LIVE_YN IS NULL OR MR.LIVE_YN = 'Y')
      AND (MR.{yn_col_mr} IS NULL OR MR.{yn_col_mr} = 'Y')
      AND (MJ.LIVE_YN IS NULL OR MJ.LIVE_YN = 'Y')
      AND (MJ.{yn_col_mj} IS NULL OR MJ.{yn_col_mj} = 'Y')
    ORDER BY MJ.SORT_NO, MR.SORT_NO, A.SORT_NO
    """
    cur.execute(sql, (audit_h_id, audit_s_id, audit_shop_id, sa_st))
    return _serialize(cur)


# ──────────────────────────────────────────────
# 5-2. 체크리스트 + 기존 결과 통합 조회 (모바일 1회 호출)
#      체크리스트 트리 + CHECK 1행에서 Q컬럼 매핑
# ──────────────────────────────────────────────
def fetch_checklist_with_result(conn: pyodbc.Connection,
                                h_id: str, s_id: str, shop_id: str,
                                sa_st: str, sae_dt: str) -> dict:
    """
    체크리스트 트리 구조 + 기존 점검 결과(Q컬럼)를 통합 반환.
    반환: { tree: [...], total: 전체항목수 }
    """
    audit_h_id, audit_s_id = _resolve_audit_keys(conn, h_id, s_id, sa_st)
    audit_shop_id = shop_id if audit_h_id == h_id else 'ALL'

    cur = conn.cursor()

    yn_col_mj = {
        'T': 'SAMJ_TIME_YN', 'D': 'SAMJ_DAY_YN',
        'W': 'SAMJ_WEEK_YN', 'M': 'SAMJ_MONTH_YN',
    }.get(sa_st, 'SAMJ_DAY_YN')
    yn_col_mr = yn_col_mj.replace('SAMJ_', 'SAMR_')

    # 체크리스트 조회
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
      AND (A.LIVE_YN IS NULL OR A.LIVE_YN = 'Y')
      AND (MR.LIVE_YN IS NULL OR MR.LIVE_YN = 'Y')
      AND (MR.{yn_col_mr} IS NULL OR MR.{yn_col_mr} = 'Y')
      AND (MJ.LIVE_YN IS NULL OR MJ.LIVE_YN = 'Y')
      AND (MJ.{yn_col_mj} IS NULL OR MJ.{yn_col_mj} = 'Y')
    ORDER BY MJ.SORT_NO, MR.SORT_NO, A.SORT_NO
    """
    cur.execute(sql, (audit_h_id, audit_s_id, audit_shop_id, sa_st))
    checklist_rows = cur.fetchall()

    # 기존 결과 조회 (CHECK 테이블에서 1행)
    q_select = ', '.join(Q_COLS)
    cur.execute(f"""
        SELECT {q_select}
        FROM SHOP_AUDIT_CHECK WITH(NOLOCK)
        WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
          AND SA_ST = ? AND SAE_DT = ?
    """, (h_id, s_id, shop_id, sa_st, sae_dt))
    check_row = cur.fetchone()
    # Q컬럼 인덱스 → 값 매핑 (SA_NO 1~50)
    q_vals = {}
    if check_row:
        for i, val in enumerate(check_row):
            if val is not None:
                q_vals[i + 1] = val  # i=0 → SA_NO=1

    # 트리 구조 변환
    mj_map = OrderedDict()
    total = 0

    for row in checklist_rows:
        samj_id, samj_nm, _, samr_id, samr_nm, _, sa_no, sa_nm, _ = row
        total += 1

        if samj_id not in mj_map:
            mj_map[samj_id] = {"samj_id": samj_id, "samj_nm": samj_nm, "minors": OrderedDict()}
        mr_map = mj_map[samj_id]["minors"]

        if samr_id not in mr_map:
            mr_map[samr_id] = {"samr_id": samr_id, "samr_nm": samr_nm, "items": []}

        item = {"sa_no": sa_no, "sa_nm": sa_nm}
        val = q_vals.get(sa_no)
        if val is not None:
            item["val"] = val
        mr_map[samr_id]["items"].append(item)

    tree = []
    for mj in mj_map.values():
        tree.append({
            "samj_id": mj["samj_id"],
            "samj_nm": mj["samj_nm"],
            "minors": list(mj["minors"].values()),
        })

    return {"tree": tree, "total": total}


# ──────────────────────────────────────────────
# 6. 기존 점검 결과 조회 (수정모드 / 조회용)
# ──────────────────────────────────────────────
def fetch_audit_entries(conn: pyodbc.Connection,
                        h_id: str, s_id: str, shop_id: str,
                        sa_st: str, sae_dt: str) -> list:
    """특정 매장+유형+날짜의 점검 결과 (Q컬럼 → 리스트 변환)"""
    cur = conn.cursor()
    q_select = ', '.join(Q_COLS)
    sql = f"""
    SELECT {q_select}
    FROM SHOP_AUDIT_CHECK WITH(NOLOCK)
    WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
      AND SA_ST = ? AND SAE_DT = ?
    """
    cur.execute(sql, (h_id, s_id, shop_id, sa_st, sae_dt))
    row = cur.fetchone()
    if not row:
        return []
    result = []
    for i, val in enumerate(row):
        if val is not None:
            result.append({'SA_NO': i + 1, 'LIVE_YN': val})
    return result


# ──────────────────────────────────────────────
# 7. 점검 결과 저장 (SHOP_AUDIT_CHECK 단일 MERGE)
# ──────────────────────────────────────────────
def save_audit_entries(conn: pyodbc.Connection,
                       h_id: str, s_id: str, shop_id: str,
                       sa_st: str, sae_dt: str,
                       ccu_id: str, username: str,
                       items: list) -> int:
    """
    점검 결과 저장 – SHOP_AUDIT_CHECK 1행에 MERGE
    items: [{ sa_no: int, live_yn: 'Y'|'N' }, ...]
    total_cnt는 SHOP_AUDIT 마스터에서 해당 유형의 질문 수를 조회
    """
    # SHOP_AUDIT에서 해당 유형의 총 질문 수 조회
    audit_h_id, audit_s_id = _resolve_audit_keys(conn, h_id, s_id, sa_st)
    audit_shop_id = shop_id if audit_h_id == h_id else 'ALL'
    cur = conn.cursor()
    cur.execute("""
        SELECT COUNT(*)
        FROM SHOP_AUDIT WITH(NOLOCK)
        WHERE H_ID = ? AND S_ID = ?
          AND SHOP_ID IN ('ALL', ?)
          AND SA_ST = ?
          AND (LIVE_YN IS NULL OR LIVE_YN = 'Y')
    """, (audit_h_id, audit_s_id, audit_shop_id, sa_st))
    total_cnt = cur.fetchone()[0] or 0

    # Q컬럼 값 구성
    q_values = {q: None for q in Q_COLS}
    pass_cnt = 0
    fail_cnt = 0
    for item in items:
        sa_no = item['sa_no']
        live_yn = item['live_yn']
        qcol = _sa_no_to_qcol(sa_no)
        if qcol:
            q_values[qcol] = live_yn
            if live_yn == 'Y':
                pass_cnt += 1
            elif live_yn == 'N':
                fail_cnt += 1

    # MERGE 쿼리 구성
    q_cols_str = ', '.join(Q_COLS)
    q_update = ', '.join(f'{q} = ?' for q in Q_COLS)
    q_insert_vals = ', '.join(['?'] * 50)

    sql = f"""
    MERGE INTO SHOP_AUDIT_CHECK AS T
    USING (SELECT ? AS H_ID, ? AS S_ID, ? AS SHOP_ID,
                  ? AS SA_ST, ? AS SAE_DT) AS S
    ON T.H_ID = S.H_ID AND T.S_ID = S.S_ID AND T.SHOP_ID = S.SHOP_ID
       AND T.SA_ST = S.SA_ST AND T.SAE_DT = S.SAE_DT
    WHEN MATCHED THEN
        UPDATE SET {q_update},
                   TOTAL_CNT = ?, PASS_CNT = ?, FAIL_CNT = ?,
                   CCU_ID = ?, MOD_USRID = ?, MOD_DT = GETDATE()
    WHEN NOT MATCHED THEN
        INSERT (H_ID, S_ID, SHOP_ID, SA_ST, SAE_DT,
                {q_cols_str},
                TOTAL_CNT, PASS_CNT, FAIL_CNT,
                CCU_ID, CRET_USRID, CRET_DT)
        VALUES (?, ?, ?, ?, ?,
                {q_insert_vals},
                ?, ?, ?,
                ?, ?, GETDATE());
    """

    q_val_list = [q_values[q] for q in Q_COLS]

    params = (
        # USING
        h_id, s_id, shop_id, sa_st, sae_dt,
        # UPDATE SET Q01~Q50
        *q_val_list,
        # UPDATE SET counts + user
        total_cnt, pass_cnt, fail_cnt,
        ccu_id, username,
        # INSERT VALUES PK
        h_id, s_id, shop_id, sa_st, sae_dt,
        # INSERT VALUES Q01~Q50
        *q_val_list,
        # INSERT VALUES counts + user
        total_cnt, pass_cnt, fail_cnt,
        ccu_id, username,
    )

    cur = conn.cursor()
    cur.execute(sql, params)
    conn.commit()
    return total_cnt
