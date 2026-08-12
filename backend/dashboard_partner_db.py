"""
dashboard_partner_db.py  –  파트너 대시보드 DB 접근 계층

파트너(ca_security 인증, ccu_st='P')는 특정 본사 1곳이 아니라
`headquarters.p_id` 에 속한 **담당 본사 전체**를 본다.
→ 본사/브랜드별 매장 개점 현황을 집계한다.

개점 판정 기준·조회 SQL은 본사 대시보드와 공용:
  dashboard_db.fetch_open_rows / summarize_open_rows / group_open_rows_by_brand
"""

import pyodbc

from dashboard_db import (
    fetch_open_rows,
    summarize_open_rows,
    group_open_rows_by_brand,
    prev_day,
)

__all__ = ["fetch_partner_open_status", "prev_day"]


def fetch_partner_open_status(conn: pyodbc.Connection, p_id: str, bsn_dt: str) -> dict:
    """
    파트너 담당 본사/브랜드별 개점 현황

    반환:
      summary : 담당 전체 KPI (담당 매장수·개점·영업중·미개점·전일개점 등)
      rows    : 본사/브랜드별 집계
                h_id, h_nm, s_id, s_nm, shop_cnt, open_cnt, run_cnt, prev_open_cnt
    """
    rows = fetch_open_rows(conn, bsn_dt, p_id=p_id)
    return {
        "summary": summarize_open_rows(rows),
        "rows":    group_open_rows_by_brand(rows),
    }
