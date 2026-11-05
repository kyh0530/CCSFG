"""
discount_effect_db.py  –  할인/프로모션 효과 분석 DB 함수
- stt_bsn_mst: 일별 매출 요약 (KPI, 월별 추이, 기간 비교, 매장별)
- stt_bsn_dst + discount: 할인유형별 상세
- 단일 함수 fetch_discount_data()로 모든 데이터를 dict로 반환
"""

import pyodbc
from common_db import apply_shop_seek_sql, build_shop_seek_filter  # [CCSFG 2026-10-21] PB 식 매장 CASE → 매장 목록 (원장 Seek)
import logging
from decimal import Decimal

log = logging.getLogger(__name__)


# ─────────────────────────────────────────────
# 공통 유틸: 행 → dict 변환
# ─────────────────────────────────────────────
def _rows_to_dicts(cur):
    """커서의 결과를 dict 리스트로 변환 (datetime, Decimal 처리 포함)"""
    columns = [desc[0] for desc in cur.description]
    rows = cur.fetchall()
    result = []
    for row in rows:
        d = {}
        for i, val in enumerate(row):
            if hasattr(val, 'isoformat'):
                val = val.isoformat()
            if isinstance(val, Decimal):
                val = int(val) if val == int(val) else float(val)
            d[columns[i]] = val
        result.append(d)
    return result


def _single_row(cur):
    """커서에서 단일 행을 dict로 반환 (없으면 None)"""
    columns = [desc[0] for desc in cur.description]
    row = cur.fetchone()
    if not row:
        return None
    d = {}
    for i, val in enumerate(row):
        if hasattr(val, 'isoformat'):
            val = val.isoformat()
        if isinstance(val, Decimal):
            val = int(val) if val == int(val) else float(val)
        d[columns[i]] = val
    return d


# ─────────────────────────────────────────────
# 메인 함수: 할인 분석 데이터 일괄 조회
# ─────────────────────────────────────────────
def fetch_discount_data(conn: pyodbc.Connection,
                        h_id: str, s_id: str, shop_id: str,
                        fm_dt: str, to_dt: str,
                        cmp_fm_dt: str, cmp_to_dt: str):
    """
    할인/프로모션 효과 분석에 필요한 전체 데이터를 한 번에 반환.
    반환 dict 키:
      kpi_base    - 기준기간 KPI 요약
      kpi_cmp     - 대비기간 KPI 요약
      monthly     - 월별 할인금액 & 할인율 추이
      discount_types - 할인유형별 비중
      period_cmp  - 기준 vs 대비 주차별 매출 비교
      shop_base   - 기준기간 매장별 할인의존도
      shop_cmp    - 대비기간 매장별 할인의존도 (성장률 계산용)
    """
    cur = conn.cursor()

    # ── 1) KPI 요약: 기준기간 ──
    kpi_sql = """
        SELECT ISNULL(SUM(sb_gd_dst_amt + sb_dst_amt), 0) AS total_discount,
               ISNULL(SUM(sb_real_amt), 0)                 AS total_sales,
               ISNULL(SUM(sb_ord_cnt), 0)                  AS total_orders,
               COUNT(DISTINCT bsn_dt)                       AS bsn_days
        FROM stt_bsn_mst WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
          AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
          AND bsn_dt BETWEEN ? AND ?
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, kpi_sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    kpi_base = _single_row(cur)

    # ── 2) KPI 요약: 대비기간 ──
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, kpi_sql, (h_id, s_id, shop_id, shop_id, cmp_fm_dt, cmp_to_dt)))
    kpi_cmp = _single_row(cur)

    # ── 3) 월별 할인금액 & 할인율 추이 (기준기간) ──
    monthly_sql = """
        SELECT CONVERT(VARCHAR(7), bsn_dt, 120) AS ym,
               ISNULL(SUM(sb_gd_dst_amt + sb_dst_amt), 0) AS disc_amt,
               ISNULL(SUM(sb_real_amt), 0)                  AS sales_amt,
               ISNULL(SUM(sb_ord_cnt), 0)                   AS ord_cnt
        FROM stt_bsn_mst WITH(NOLOCK)
        WHERE h_id = ? AND s_id = ?
          AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
          AND bsn_dt BETWEEN ? AND ?
        GROUP BY CONVERT(VARCHAR(7), bsn_dt, 120)
        ORDER BY CONVERT(VARCHAR(7), bsn_dt, 120)
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, monthly_sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    monthly = _rows_to_dicts(cur)

    # ── 4) 할인유형별 비중 (stt_bsn_dst + discount 마스터) ──
    dtype_sql = """
        SELECT ISNULL(d.dst_nm, '기타할인') AS dst_nm,
               SDD.sbd_kd_st,
               ISNULL(SUM(CASE WHEN SDD.sbd_kd_st = 'G'
                               THEN SDD.sbd_real_amt
                               ELSE SDD.sbd_amt END), 0) AS disc_amt,
               ISNULL(SUM(SDD.sbd_cnt), 0) AS disc_cnt
        FROM stt_bsn_dst SDD WITH(NOLOCK)
        LEFT JOIN discount d WITH(NOLOCK)
          ON d.dst_id  = SDD.dst_id
         AND d.h_id    = SDD.h_id
         AND d.s_id    = SDD.s_id
         AND d.shop_id = 'ALL'
        WHERE SDD.h_id = ? AND SDD.s_id = ?
          AND SDD.shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN SDD.shop_id ELSE ? END
          AND SDD.bsn_dt BETWEEN ? AND ?
          AND SDD.sbd_st = 'D'
          AND SDD.live_yn = 'Y'
        GROUP BY ISNULL(d.dst_nm, '기타할인'), SDD.sbd_kd_st
        ORDER BY SUM(CASE WHEN SDD.sbd_kd_st = 'G'
                          THEN SDD.sbd_real_amt
                          ELSE SDD.sbd_amt END) DESC
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, dtype_sql, (h_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    discount_types = _rows_to_dicts(cur)

    # ── 5) 기준 vs 대비 주차별 매출 비교 ──
    # DATEDIFF(day, 기간시작일, bsn_dt)/7 + 1 로 주차 계산
    # 기준기간 주차별 매출
    week_sql = """
        SELECT week_no,
               ISNULL(SUM(sb_real_amt), 0)                AS sales_amt,
               ISNULL(SUM(sb_gd_dst_amt + sb_dst_amt), 0) AS disc_amt,
               ISNULL(SUM(sb_ord_cnt), 0)                 AS ord_cnt
        FROM (
            SELECT sb_real_amt, sb_gd_dst_amt, sb_dst_amt, sb_ord_cnt,
                   (DATEDIFF(DAY, ?, bsn_dt) / 7) + 1 AS week_no
            FROM stt_bsn_mst WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ?
              AND shop_id = CASE ISNULL(?, 'ALL') WHEN 'ALL' THEN shop_id ELSE ? END
              AND bsn_dt BETWEEN ? AND ?
        ) t
        GROUP BY week_no
    """
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, week_sql, (fm_dt, h_id, s_id, shop_id, shop_id, fm_dt, to_dt)))
    base_weeks = _rows_to_dicts(cur)
    for r in base_weeks:
        r['period'] = 'base'

    # 대비기간 주차별 매출
    cur.execute(*apply_shop_seek_sql(conn, h_id, s_id, shop_id, week_sql, (cmp_fm_dt, h_id, s_id, shop_id, shop_id, cmp_fm_dt, cmp_to_dt)))
    cmp_weeks = _rows_to_dicts(cur)
    for r in cmp_weeks:
        r['period'] = 'cmp'

    period_cmp = sorted(base_weeks + cmp_weeks, key=lambda x: (x['week_no'], x['period']))

    # ── 6) 매장별 할인의존도: 기준기간 (전 매장 대상) ──
    # [CCSFG 2026-10-26] 브랜드 매장 목록 IN(원장 Seek). 바로잡음: shop 을 본사·매장 ID 로만 조인해
    #   같은 매장 ID 를 쓰는 다른 브랜드가 있으면 금액이 두 번 잡혔다 → 브랜드까지 조인
    shop_frag, shop_p = build_shop_seek_filter(conn, h_id, s_id, "ALL", "m.shop_id")
    shop_sql = f"""
        SELECT m.shop_id,
               ISNULL(s.shop_nm, m.shop_id) AS shop_nm,
               ISNULL(SUM(m.sb_gd_dst_amt + m.sb_dst_amt), 0) AS disc_amt,
               ISNULL(SUM(m.sb_real_amt), 0)                    AS sales_amt,
               ISNULL(SUM(m.sb_ord_cnt), 0)                     AS ord_cnt
        FROM stt_bsn_mst m WITH(NOLOCK)
        LEFT JOIN shop s WITH(NOLOCK)
          ON s.h_id = m.h_id AND s.s_id = m.s_id AND s.shop_id = m.shop_id
        WHERE m.h_id = ? AND m.s_id = ?
          {shop_frag}
          AND m.bsn_dt BETWEEN ? AND ?
        GROUP BY m.shop_id, ISNULL(s.shop_nm, m.shop_id)
    """
    cur.execute(shop_sql, (h_id, s_id, *shop_p, fm_dt, to_dt))
    shop_base = _rows_to_dicts(cur)

    # ── 7) 매장별 할인의존도: 대비기간 (성장률 계산용) ──
    cur.execute(shop_sql, (h_id, s_id, *shop_p, cmp_fm_dt, cmp_to_dt))
    shop_cmp = _rows_to_dicts(cur)

    return {
        "kpi_base": kpi_base,
        "kpi_cmp": kpi_cmp,
        "monthly": monthly,
        "discount_types": discount_types,
        "period_cmp": period_cmp,
        "shop_base": shop_base,
        "shop_cmp": shop_cmp,
    }
