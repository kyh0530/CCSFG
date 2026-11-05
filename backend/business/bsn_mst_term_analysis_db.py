"""
bsn_mst_term_analysis_db.py  –  기간 대비 분석 DB 모듈 (매출분석 > 기간 대비 분석)

PB 원본: w_bsn_mst_term_analysis (ccBussiness.pbl)
DataWindow: d_bsn_mst_term_analysis_week / _month / _year (마감 매출 STT_BSN_MST 합계)
  기준일(em_fm) 하나로 기준 기간을 정하고, 같은 길이의 비교 기간들을 DATEADD 로 옮겨 합계를 낸다 (PB ue_retrieve 그대로).
  - week : 기준일이 속한 주(일~토)  / 비교: 1주 전, 1개월 전, 1년 전
  - month: 기준일이 속한 달(1일~말일) / 비교: 1개월 전, 1년 전
  - year : 기준일이 속한 해(1/1~12/31) / 비교: 1년 전, 2년 전
  매장 'ALL' = 브랜드 전체 (PB 그대로). 브랜드는 필수(PB f_msg 402).

DB 부하
- PB 는 SHOP 과 조인한 뒤 shop_id = CASE ... 로 걸러 매장 'ALL' 일 때 원장 PK 를 날짜로 바로 찾지 못한다.
  여기서는 build_shop_seek_filter(매장 목록 IN) 로 (H_ID, S_ID, SHOP_ID, BSN_DT) 탐색 → 결과 동일.
- 비교 기간마다 집계 1회 (주간 4회·월/연간 3회), 행 단위 결과 없이 합계만 돌려준다.
"""

import calendar
from datetime import date, timedelta

import pyodbc

from common_db import build_shop_seek_filter, rows_to_dicts

# PB DataWindow 컬럼 순서 (판매횟수 ~ 반품금액, 방문 1차·2차는 PB 에서도 화면에 없음)
SUM_COLS = [
    "sb_ord_cnt", "sb_real_amt", "sb_rcb_amt", "sb_gd_dst_amt", "sb_dst_amt",
    "sb_cash_amt", "sb_crt_amt", "sb_pkg_cnt", "sb_dlr_cnt", "sb_shop_cnt",
    "sb_vst_cnt", "sb_rtn_cnt", "sb_rtn_amt",
]

# 기간 종류별 비교 기간 (DATEADD 단위, 값) — PB DataWindow 의 UNION ALL 순서
_SHIFTS = {
    "week":  [None, ("week", -1), ("month", -1), ("year", -1)],
    "month": [None, ("month", -1), ("year", -1)],
    "year":  [None, ("year", -1), ("year", -2)],
}


def base_period(kind: str, base_dt: str) -> tuple:
    """PB ue_retrieve 의 기준 기간 계산. 주는 일요일 시작(PB DayNumber: 일=1)."""
    d = date.fromisoformat(base_dt[:10])
    if kind == "week":
        fm = d - timedelta(days=(d.weekday() + 1) % 7)
        return fm, fm + timedelta(days=6)
    if kind == "month":
        return d.replace(day=1), d.replace(day=calendar.monthrange(d.year, d.month)[1])
    if kind == "year":
        return date(d.year, 1, 1), date(d.year, 12, 31)
    raise ValueError(f"기간 종류 오류: {kind}")


def fetch_term(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, kind: str, base_dt: str) -> dict:
    fm, to = base_period(kind, base_dt)
    frag, sp = build_shop_seek_filter(conn, h_id, s_id, shop_id, "stm.shop_id")
    sums = ", ".join(f"ISNULL(SUM(stm.{c}), 0) AS {c}" for c in SUM_COLS)

    parts, params = [], []
    for i, sh in enumerate(_SHIFTS[kind]):
        # PB 와 같이 DATEADD 를 SQL Server 에서 계산 (말일 처리 등 결과를 PB 와 맞춘다)
        dt = "CAST(? AS DATETIME)"
        ex = f"DATEADD({sh[0]}, {sh[1]}, {dt})" if sh else dt
        parts.append(f"""
        SELECT {i + 1} AS seq, {ex} AS fm_dt, {ex} AS to_dt,
               {sums}
          FROM stt_bsn_mst stm WITH(NOLOCK)
         WHERE stm.h_id = ? AND stm.s_id = ? {frag}
           AND stm.bsn_dt BETWEEN {ex} AND {ex}""")
        params += [fm.isoformat(), to.isoformat(), h_id, s_id] + sp + [fm.isoformat(), to.isoformat()]

    cur = conn.cursor()
    cur.execute(" UNION ALL ".join(parts) + " ORDER BY seq", params)
    rows = rows_to_dicts(cur)
    for r in rows:
        r["fm_dt"], r["to_dt"] = str(r["fm_dt"])[:10], str(r["to_dt"])[:10]
    return {"kind": kind, "fm_dt": fm.isoformat(), "to_dt": to.isoformat(), "rows": rows}
