"""
sssg_analysis_db.py  –  SSSG 동일점포 매출 성장률 DB 함수
- 동일점포 = 기준기간·비교기간 모두 매출 데이터가 있는 매장만 추출
- SSSG = (당기매출 - 전기매출) / 전기매출 × 100
- Traffic/Ticket 분해 = 객수 증감률 + 객단가 증감률
- 사용 테이블: stt_bsn_mst (일별 매출), SHOP (매장 마스터)
"""

import pyodbc
from decimal import Decimal


def _safe_num(val):
    """Decimal/datetime → JSON 직렬화 가능 타입으로 변환"""
    if val is None:
        return 0
    if isinstance(val, Decimal):
        return int(val) if val == int(val) else float(val)
    if hasattr(val, 'isoformat'):
        return val.isoformat()
    return val


def _pct(curr, prev):
    """증감률(%) 계산 – 전기값이 0이면 None 반환"""
    if not prev or prev == 0:
        return None
    return round((curr - prev) / prev * 100, 2)


# ───────────────────────────────────────────
# 공통 동일점포 CTE (기준·비교 양 기간 모두 매출 있는 매장)
# ───────────────────────────────────────────
_SAME_STORE_CTE = """
WITH same_stores AS (
    SELECT a.shop_id
    FROM (
        SELECT DISTINCT shop_id
        FROM stt_bsn_mst WITH(NOLOCK)
        WHERE h_id = ?
          AND (s_id = ? OR ? = '')
          AND (b_id = ? OR ? = '')
          AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
          AND sb_dt BETWEEN ? AND ?
          AND sb_real_amt > 0
    ) a
    INNER JOIN (
        SELECT DISTINCT shop_id
        FROM stt_bsn_mst WITH(NOLOCK)
        WHERE h_id = ?
          AND (s_id = ? OR ? = '')
          AND (b_id = ? OR ? = '')
          AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
          AND sb_dt BETWEEN ? AND ?
          AND sb_real_amt > 0
    ) b ON a.shop_id = b.shop_id
)
"""


def _same_store_params(h_id, s_id, b_id, shop_id, fm_dt, to_dt, cmp_fm_dt, cmp_to_dt):
    """동일점포 CTE에 필요한 파라미터 목록 (기준기간 7개 + 비교기간 7개 = 14개)"""
    return [
        # 기준기간 서브쿼리
        h_id, s_id, s_id, b_id, b_id, shop_id, shop_id, fm_dt, to_dt,
        # 비교기간 서브쿼리
        h_id, s_id, s_id, b_id, b_id, shop_id, shop_id, cmp_fm_dt, cmp_to_dt,
    ]


# ───────────────────────────────────────────
# 1) KPI 요약 + SSSG 분해 (Traffic / Ticket)
# ───────────────────────────────────────────
def fetch_sssg_summary(conn: pyodbc.Connection,
                       h_id, s_id, b_id, shop_id,
                       fm_dt, to_dt, cmp_fm_dt, cmp_to_dt):
    """
    반환: {
      same_store_cnt, total_store_cnt,
      sssg, traffic_growth, ticket_growth,
      curr_avg_amt, prev_avg_amt,
      curr_total_amt, prev_total_amt,
      curr_total_vst, prev_total_vst,
      growth_shop_cnt, decline_shop_cnt,
      growth_shop_avg, decline_shop_avg
    }
    """
    sql = _SAME_STORE_CTE + """
    , curr AS (
        SELECT
            shop_id,
            SUM(sb_real_amt) AS amt,
            SUM(sb_vst_cnt)  AS vst,
            SUM(sb_ord_cnt)  AS ord
        FROM stt_bsn_mst WITH(NOLOCK)
        WHERE h_id = ? AND shop_id IN (SELECT shop_id FROM same_stores)
          AND sb_dt BETWEEN ? AND ?
        GROUP BY shop_id
    )
    , prev AS (
        SELECT
            shop_id,
            SUM(sb_real_amt) AS amt,
            SUM(sb_vst_cnt)  AS vst,
            SUM(sb_ord_cnt)  AS ord
        FROM stt_bsn_mst WITH(NOLOCK)
        WHERE h_id = ? AND shop_id IN (SELECT shop_id FROM same_stores)
          AND sb_dt BETWEEN ? AND ?
        GROUP BY shop_id
    )
    , shop_sssg AS (
        SELECT
            c.shop_id,
            c.amt  AS c_amt,
            p.amt  AS p_amt,
            CASE WHEN c.vst > 0 THEN c.vst ELSE c.ord END AS c_vst,
            CASE WHEN p.vst > 0 THEN p.vst ELSE p.ord END AS p_vst,
            CASE WHEN p.amt > 0
                 THEN (CAST(c.amt AS FLOAT) - p.amt) / p.amt * 100
                 ELSE NULL END AS sssg
        FROM curr c
        INNER JOIN prev p ON c.shop_id = p.shop_id
    )
    SELECT
        COUNT(*)                                              AS same_store_cnt,
        SUM(c_amt)                                            AS curr_total_amt,
        SUM(p_amt)                                            AS prev_total_amt,
        SUM(c_vst)                                            AS curr_total_vst,
        SUM(p_vst)                                            AS prev_total_vst,
        SUM(CASE WHEN sssg >= 0 THEN 1 ELSE 0 END)           AS growth_cnt,
        SUM(CASE WHEN sssg <  0 THEN 1 ELSE 0 END)           AS decline_cnt,
        AVG(CASE WHEN sssg >= 0 THEN sssg ELSE NULL END)      AS growth_avg,
        AVG(CASE WHEN sssg <  0 THEN sssg ELSE NULL END)      AS decline_avg
    FROM shop_sssg
    """

    params = _same_store_params(h_id, s_id, b_id, shop_id, fm_dt, to_dt, cmp_fm_dt, cmp_to_dt)
    # curr 서브쿼리: h_id, fm_dt, to_dt
    params += [h_id, fm_dt, to_dt]
    # prev 서브쿼리: h_id, cmp_fm_dt, cmp_to_dt
    params += [h_id, cmp_fm_dt, cmp_to_dt]

    cur = conn.cursor()
    cur.execute(sql, params)
    row = cur.fetchone()

    if not row or not row[0]:
        return {
            "same_store_cnt": 0, "sssg": None,
            "traffic_growth": None, "ticket_growth": None,
            "curr_avg_amt": 0, "growth_shop_cnt": 0, "decline_shop_cnt": 0,
            "growth_shop_avg": None, "decline_shop_avg": None,
        }

    cnt       = _safe_num(row[0])
    c_amt     = _safe_num(row[1]) or 0
    p_amt     = _safe_num(row[2]) or 0
    c_vst     = _safe_num(row[3]) or 0
    p_vst     = _safe_num(row[4]) or 0
    g_cnt     = _safe_num(row[5])
    d_cnt     = _safe_num(row[6])
    g_avg     = _safe_num(row[7])
    d_avg     = _safe_num(row[8])

    # 전체 SSSG
    sssg = _pct(c_amt, p_amt)

    # Traffic(객수) 성장률
    traffic = _pct(c_vst, p_vst)

    # Ticket(객단가) 성장률: 객단가 = 매출 / 객수
    c_ticket = c_amt / c_vst if c_vst else 0
    p_ticket = p_amt / p_vst if p_vst else 0
    ticket = _pct(c_ticket, p_ticket)

    # 점포당 월평균 매출 (기준기간)
    # 기간 월수 계산: fm_dt ~ to_dt
    from datetime import datetime
    d1 = datetime.strptime(fm_dt, "%Y-%m-%d")
    d2 = datetime.strptime(to_dt, "%Y-%m-%d")
    months = max(1, (d2.year - d1.year) * 12 + d2.month - d1.month + 1)
    curr_avg = round(c_amt / cnt / months) if cnt else 0

    return {
        "same_store_cnt":   cnt,
        "sssg":             sssg,
        "traffic_growth":   traffic,
        "ticket_growth":    ticket,
        "curr_avg_amt":     curr_avg,
        "curr_total_amt":   c_amt,
        "prev_total_amt":   p_amt,
        "growth_shop_cnt":  g_cnt,
        "decline_shop_cnt": d_cnt,
        "growth_shop_avg":  round(g_avg, 2) if g_avg else None,
        "decline_shop_avg": round(d_avg, 2) if d_avg else None,
    }


# ───────────────────────────────────────────
# 2) 월별 SSSG 추이
# ───────────────────────────────────────────
def fetch_sssg_monthly(conn: pyodbc.Connection,
                       h_id, s_id, b_id, shop_id,
                       fm_dt, to_dt, cmp_fm_dt, cmp_to_dt):
    """
    반환: [{ ym, curr_amt, prev_amt, curr_vst, prev_vst,
             sssg, traffic, ticket }]
    기준기간 각 월 vs 비교기간 동일 순번 월 비교
    """
    sql = _SAME_STORE_CTE + """
    , curr_m AS (
        SELECT
            LEFT(CONVERT(VARCHAR, sb_dt, 112), 6) AS ym,
            SUM(sb_real_amt) AS amt,
            SUM(sb_vst_cnt)  AS vst,
            SUM(sb_ord_cnt)  AS ord
        FROM stt_bsn_mst WITH(NOLOCK)
        WHERE h_id = ? AND shop_id IN (SELECT shop_id FROM same_stores)
          AND sb_dt BETWEEN ? AND ?
        GROUP BY LEFT(CONVERT(VARCHAR, sb_dt, 112), 6)
    )
    , prev_m AS (
        SELECT
            LEFT(CONVERT(VARCHAR, sb_dt, 112), 6) AS ym,
            SUM(sb_real_amt) AS amt,
            SUM(sb_vst_cnt)  AS vst,
            SUM(sb_ord_cnt)  AS ord
        FROM stt_bsn_mst WITH(NOLOCK)
        WHERE h_id = ? AND shop_id IN (SELECT shop_id FROM same_stores)
          AND sb_dt BETWEEN ? AND ?
        GROUP BY LEFT(CONVERT(VARCHAR, sb_dt, 112), 6)
    )
    , curr_ranked AS (
        SELECT ym, amt, vst, ord, ROW_NUMBER() OVER (ORDER BY ym) AS rn FROM curr_m
    )
    , prev_ranked AS (
        SELECT ym, amt, vst, ord, ROW_NUMBER() OVER (ORDER BY ym) AS rn FROM prev_m
    )
    SELECT
        c.ym   AS curr_ym,
        p.ym   AS prev_ym,
        c.amt  AS curr_amt,
        p.amt  AS prev_amt,
        CASE WHEN c.vst > 0 THEN c.vst ELSE c.ord END AS curr_vst,
        CASE WHEN p.vst > 0 THEN p.vst ELSE p.ord END AS prev_vst
    FROM curr_ranked c
    LEFT JOIN prev_ranked p ON c.rn = p.rn
    ORDER BY c.ym
    """

    params = _same_store_params(h_id, s_id, b_id, shop_id, fm_dt, to_dt, cmp_fm_dt, cmp_to_dt)
    params += [h_id, fm_dt, to_dt]
    params += [h_id, cmp_fm_dt, cmp_to_dt]

    cur = conn.cursor()
    cur.execute(sql, params)
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()

    result = []
    for row in rows:
        d = {columns[i]: _safe_num(row[i]) for i in range(len(columns))}
        c_amt = d.get("curr_amt", 0) or 0
        p_amt = d.get("prev_amt", 0) or 0
        c_vst = d.get("curr_vst", 0) or 0
        p_vst = d.get("prev_vst", 0) or 0

        sssg = _pct(c_amt, p_amt)
        traffic = _pct(c_vst, p_vst)

        c_ticket = c_amt / c_vst if c_vst else 0
        p_ticket = p_amt / p_vst if p_vst else 0
        ticket = _pct(c_ticket, p_ticket)

        result.append({
            "ym":       d.get("curr_ym", ""),
            "prev_ym":  d.get("prev_ym", ""),
            "sssg":     sssg,
            "traffic":  traffic,
            "ticket":   ticket,
            "curr_amt": c_amt,
            "prev_amt": p_amt,
        })

    return result


# ───────────────────────────────────────────
# 3) 점포별 상세 (랭킹 / 분포 / 매트릭스 공용)
# ───────────────────────────────────────────
def fetch_sssg_shops(conn: pyodbc.Connection,
                     h_id, s_id, b_id, shop_id,
                     fm_dt, to_dt, cmp_fm_dt, cmp_to_dt):
    """
    반환: [{ shop_id, shop_nm, curr_amt, prev_amt,
             curr_vst, prev_vst, sssg, traffic, ticket,
             monthly_avg }]
    점포별 SSSG·Traffic·Ticket 계산 → 프론트에서 랭킹/분포/산점도 활용
    """
    sql = _SAME_STORE_CTE + """
    , curr AS (
        SELECT
            shop_id,
            SUM(sb_real_amt) AS amt,
            SUM(sb_vst_cnt)  AS vst,
            SUM(sb_ord_cnt)  AS ord
        FROM stt_bsn_mst WITH(NOLOCK)
        WHERE h_id = ? AND shop_id IN (SELECT shop_id FROM same_stores)
          AND sb_dt BETWEEN ? AND ?
        GROUP BY shop_id
    )
    , prev AS (
        SELECT
            shop_id,
            SUM(sb_real_amt) AS amt,
            SUM(sb_vst_cnt)  AS vst,
            SUM(sb_ord_cnt)  AS ord
        FROM stt_bsn_mst WITH(NOLOCK)
        WHERE h_id = ? AND shop_id IN (SELECT shop_id FROM same_stores)
          AND sb_dt BETWEEN ? AND ?
        GROUP BY shop_id
    )
    SELECT
        c.shop_id,
        s.shop_nm,
        c.amt  AS curr_amt,
        p.amt  AS prev_amt,
        CASE WHEN c.vst > 0 THEN c.vst ELSE c.ord END AS curr_vst,
        CASE WHEN p.vst > 0 THEN p.vst ELSE p.ord END AS prev_vst
    FROM curr c
    INNER JOIN prev p ON c.shop_id = p.shop_id
    LEFT JOIN SHOP s WITH(NOLOCK) ON s.shop_id = c.shop_id
    ORDER BY
        CASE WHEN p.amt > 0
             THEN (CAST(c.amt AS FLOAT) - p.amt) / p.amt * 100
             ELSE 0 END DESC
    """

    params = _same_store_params(h_id, s_id, b_id, shop_id, fm_dt, to_dt, cmp_fm_dt, cmp_to_dt)
    params += [h_id, fm_dt, to_dt]
    params += [h_id, cmp_fm_dt, cmp_to_dt]

    cur = conn.cursor()
    cur.execute(sql, params)
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()

    # 기간 월수 계산
    from datetime import datetime
    d1 = datetime.strptime(fm_dt, "%Y-%m-%d")
    d2 = datetime.strptime(to_dt, "%Y-%m-%d")
    months = max(1, (d2.year - d1.year) * 12 + d2.month - d1.month + 1)

    result = []
    for row in rows:
        d = {columns[i]: _safe_num(row[i]) for i in range(len(columns))}
        c_amt = d.get("curr_amt", 0) or 0
        p_amt = d.get("prev_amt", 0) or 0
        c_vst = d.get("curr_vst", 0) or 0
        p_vst = d.get("prev_vst", 0) or 0

        sssg = _pct(c_amt, p_amt)
        traffic = _pct(c_vst, p_vst)
        c_ticket = c_amt / c_vst if c_vst else 0
        p_ticket = p_amt / p_vst if p_vst else 0
        ticket = _pct(c_ticket, p_ticket)

        result.append({
            "shop_id":     d.get("shop_id", ""),
            "shop_nm":     d.get("shop_nm", "") or d.get("shop_id", ""),
            "curr_amt":    c_amt,
            "prev_amt":    p_amt,
            "curr_vst":    c_vst,
            "prev_vst":    p_vst,
            "sssg":        sssg,
            "traffic":     traffic,
            "ticket":      ticket,
            "monthly_avg": round(c_amt / months) if months else 0,
        })

    return result
