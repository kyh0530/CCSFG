import pyodbc
from common_db import apply_shop_seek_sql  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
from decimal import Decimal


def fetch_abc_menu(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    b_id: str,
    shop_id: str,
    fm_dt: str,
    to_dt: str,
) -> list[dict]:
    """
    메뉴(상품)별 매출을 집계하여 ABC 등급 분류 후 반환한다.

    테이블:
      - STT_BSN_GD (상품 마감매출)
      - GOODS      (상품 마스터)

    등급 기준 (누적 매출 비중):
      A: 0 ~ 80%
      B: 80 ~ 95%
      C: 95 ~ 100%

    shop_id = 'ALL' 이면 전체 매장 합산
    매출(sal_amt) = SBG_REAL_AMT - SBG_DST_AMT (순매출, SBG_REAL_AMT 에는 주문할인 미차감)
    """
    sql = """
        SELECT
            g.GD_ID                         AS menu_id,
            g.GD_NM                         AS menu_nm,
            SUM(s.SBG_REAL_QTY)             AS sal_qty,
            SUM(s.SBG_REAL_AMT - s.SBG_DST_AMT) AS sal_amt
        FROM STT_BSN_GD s WITH(NOLOCK)
        JOIN GOODS g WITH(NOLOCK)
            ON  g.H_ID    = s.H_ID
            AND g.S_ID    = s.S_ID
            AND g.SHOP_ID = s.SHOP_ID
            AND g.GD_ID   = s.GD_ID
        WHERE s.H_ID    = ?
          AND s.S_ID    = ?
          AND s.SHOP_ID = CASE ISNULL(?, 'ALL')
                              WHEN 'ALL' THEN s.SHOP_ID
                              ELSE ?
                          END
          AND s.BSN_DT BETWEEN ? AND ?
          AND s.SBG_STT_YN = 'Y'
          AND g.LIVE_YN    = 'Y'
        GROUP BY g.GD_ID, g.GD_NM
        ORDER BY sal_amt DESC
    """
    # shop_id는 CASE WHEN 때문에 2번 바인딩
    params = (h_id, s_id, shop_id, shop_id, fm_dt, to_dt)

    cur = conn.cursor()
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, sql, params))
    columns = [d[0] for d in cur.description]
    rows = cur.fetchall()

    if not rows:
        return []

    # 데이터 변환 (Decimal → float/int, datetime → str)
    result = []
    for row in rows:
        item = {}
        for col, val in zip(columns, row):
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            elif hasattr(val, 'isoformat'):
                val = val.isoformat()
            item[col] = val
        result.append(item)

    # 누적 비중 & ABC 등급 계산 (Python 레이어)
    total_amt = sum(r['sal_amt'] for r in result)
    cum = 0.0
    for r in result:
        cum += r['sal_amt']
        cum_pct        = round(cum / total_amt * 100, 1) if total_amt else 0.0
        r['cum_pct']   = cum_pct
        r['share_pct'] = round(r['sal_amt'] / total_amt * 100, 1) if total_amt else 0.0
        r['grade']     = 'A' if cum_pct <= 80 else ('B' if cum_pct <= 95 else 'C')

    return result


def fetch_abc_summary(
    conn: pyodbc.Connection,
    h_id: str,
    s_id: str,
    b_id: str,
    shop_id: str,
    fm_dt: str,
    to_dt: str,
) -> dict:
    """
    등급별 요약 통계 반환
    { 'A': { count, amt, share_pct, avg_unit_price }, 'B': {...}, 'C': {...} }
    """
    rows = fetch_abc_menu(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    if not rows:
        return {'A': {}, 'B': {}, 'C': {}}

    total_amt = sum(r['sal_amt'] for r in rows)

    summary = {}
    for grade in ['A', 'B', 'C']:
        items = [r for r in rows if r['grade'] == grade]
        g_amt = sum(r['sal_amt'] for r in items)
        g_qty = sum(r['sal_qty'] for r in items)
        summary[grade] = {
            'count':          len(items),
            'amt':            g_amt,
            'share_pct':      round(g_amt / total_amt * 100, 1) if total_amt else 0.0,
            'avg_unit_price': round(g_amt / g_qty) if g_qty else 0,
        }

    return summary
