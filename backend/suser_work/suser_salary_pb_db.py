"""
suser_salary_pb_db.py  –  경영관리 > 인건비 분석 (PB 그대로)  [CCSFG 2026-11-10]

PB 원본: w_suser_salary_rtv (ccsuser_work.pbl, 제목 '인건비분석')
  보이는 탭 2개 (근태 확인·출금 확인·이체 확인·기간별 내역 탭은 PB 에서 visible=false — 일용직 관리 창을 복사하고 남은 숨긴 탭)
  - 인건비 내역(tabpage_1): d_suser_salary_rtv (h_id, s_id, shop_id, fm_dt, to_dt) — 브랜드·매장 필수, 시작·끝은 같은 달
      조회 뒤 chg_dayname 이 줄(bsn_sort 1~29)을 다시 계산한다 → fetch_detail 이 같은 계산을 한다
      줄: 1 매출액 실적 · 2 일목표 · 3 달성률 · 4 인건비율 일일 · 5 누적 · 6 목표 · 7 목표차이 · 8 T/O · 9 T/O차이 · 10 인건비 · 11 잡급
          · 12 주차대행료 · 13 합계 · 14 운용인원 홀 · 15 주방 · 16 합계 · 17 T/O · 18 고객수 · 19 객단가 · 20 빌수 · 21 빌단가
          · 22·23 좌석당 일매출·회전율 · 24·25 테이블당 · 26·27 평당 · 28·29 직원당 일매출·인건비
  - 전체 인건비(tabpage_6): d_suser_salary_rtv_all_ff (h_id, fm_dt, to_dt) — 본사 전 매장, 위쪽 브랜드·매장으로 거름(dw_6.ue_filter)

웹에서 바꾼 점
- 전체 인건비의 브랜드·매장 거르기(PB 화면 거르기)를 서버에서 한다 — 매장 계정이 다른 매장 자료를 받지 않게 (결과 같음)

DB 부하 (CLAUDE.md §22): pbdw_check — d_suser_salary_rtv 는 SYS_NUMBER(1~31 숫자 표)만 훑음(작은 표, PB 동일) · all_ff 는 Seek
"""

import pyodbc

from pbdw.pbdw_db import retrieve

DW_DETAIL = "d_suser_salary_rtv"
DW_ALL = "d_suser_salary_rtv_all_ff"
LINES = ([("매출액", x) for x in ("실적", "일목표", "달성률")] + [("인건비율", x) for x in ("일일", "누적", "목표", "목표차이", "T/O", "T/O차이")]
         + [("인건비", x) for x in ("인건비", "잡급", "주차대행료", "합계")] + [("운용인원", x) for x in ("홀", "주방", "합계", "T/O")]
         + [("접객현황", x) for x in ("고객수", "객단가", "빌수", "빌단가")] + [("좌석당", "일매출"), ("좌석당", "회전율"), ("테이블당", "일매출"),
            ("테이블당", "회전율"), ("평당", "일매출"), ("평당", "회전율"), ("직원당", "일매출"), ("직원당", "인건비")])   # 줄 1~29 이름
SUM_ROWS = (1, 2, 8, 9, 10, 11, 12, 13)   # 합계 칸 = 날짜 합 (나머지 줄은 날짜 수로 나눈 평균) — PB chg_dayname


def _n(v) -> float:
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


def _div(a, b):
    return a / b if b else 0.0


def _recalc(rows: list, fm_day: int, to_day: int):
    """PB chg_dayname — 줄 번호(bsn_sort) 기준 다시 계산. 기간 밖 날짜는 화면이 숨긴다"""
    by = {int(_n(r.get("bsn_sort"))): r for r in rows}
    if not by:
        return
    # [2026-12-10 신화푸드 회신: 합계·좌석당·테이블당·평당 안 나옴] 근무 기록이 없으면 운용인원 '홀'·'주방' 줄이 SQL 결과에서 빠진다.
    #   전에는 29줄이 아니면 계산을 통째로 건너뛰었다(서현궁: '주방' 줄 없음). 빠진 줄은 0 으로 채워 계산한다.
    any_row = next(iter(by.values()))
    for i in range(1, 30):
        if i not in by:
            title, name = LINES[i - 1]
            r = {k: (0 if k.startswith("bsn_dt_") else None) for k in any_row}
            r.update({"bsn_sort": i, "title": title, "bsn_name": name, "asdf": 0, **{k: any_row.get(k) for k in ("l22", "l24", "l26")}})
            by[i] = r
            rows.append(r)
    rows.sort(key=lambda r: _n(r.get("bsn_sort")))
    g = lambda i, c: _n(by[i].get(c))   # noqa: E731

    def s(i, c, v):
        by[i][c] = v
    l22, l24, l26 = g(22, "l22"), g(24, "l24"), g(26, "l26")   # 줄마다 같은 값 (좌석·테이블·평 수)
    cum1 = cum13 = 0.0
    for d in range(fm_day, to_day + 1):
        c = f"bsn_dt_{d:02d}"
        s(13, c, g(10, c) + g(11, c) + g(12, c))                 # 인건비 합계
        r1, r13 = g(1, c), g(13, c)
        s(4, c, _div(r13, r1) * 100 if r1 else 0)                # 인건비율 일일
        cum1 += r1
        cum13 += r13
        if cum1:
            s(5, c, cum13 / cum1 * 100)                          # 누적
        s(7, c, g(5, c) - g(6, c))                               # 목표차이
        s(16, c, g(14, c) + g(15, c))                            # 운용인원 합계
        r18, r20, r16 = g(18, c), g(20, c), g(16, c)
        s(19, c, _div(r1, r18))                                  # 객단가
        s(21, c, _div(r1, r20))                                  # 빌단가
        s(22, c, _div(r1, l22))
        s(23, c, _div(r18, l22))
        s(24, c, _div(r1, l24))
        s(25, c, _div(r20, l24))
        s(26, c, _div(r1, l26))
        s(27, c, _div(r18, l26))
        s(28, c, _div(r1, r16))
        s(29, c, _div(g(13, c), r16))
    days = to_day - fm_day + 1
    for i, r in by.items():
        tot = sum(_n(r.get(f"bsn_dt_{d:02d}")) for d in range(1, 32))   # PB cal_sum = 31일 모두
        r["asdf"] = tot if i in SUM_ROWS else (tot / days if days else 0)
    if _n(by[1].get("asdf")):
        x = _n(by[13].get("asdf")) / _n(by[1].get("asdf")) * 100
        by[4]["asdf"] = x
        by[5]["asdf"] = x


def fetch_detail(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "s_id": s_id, "shop_id": shop_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = retrieve(conn, DW_DETAIL, args)
    rows.sort(key=lambda r: _n(r.get("bsn_sort")))   # PB sort bsn_sort A
    _recalc(rows, int(fm_dt[8:10]), int(to_dt[8:10]))
    return {"dw": DW_DETAIL, "args": args, "rows": rows, "nested": {}}


def fetch_all(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = retrieve(conn, DW_ALL, args)
    if s_id:   # PB dw_6.ue_filter — 위쪽 브랜드·매장
        rows = [r for r in rows if str(r.get("s_id") or "").strip() == s_id]
    if shop_id and shop_id != "ALL":
        rows = [r for r in rows if str(r.get("shop_id") or "").strip() == shop_id]
    return {"dw": DW_ALL, "args": args, "rows": rows, "nested": {}}
