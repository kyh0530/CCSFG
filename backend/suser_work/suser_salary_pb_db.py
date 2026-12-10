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
- [2026-12-10 전체 인건비가 오래 걸림] all_ff 의 급여·운용인원 부분은 본사 직원 1만여 명마다 근태(SUSER_WORK 500만 줄)를 한 번씩 찾아,
  한동안 안 읽은 달은 디스크 읽기만 100초가 넘었다(실행 계획은 모두 Seek 라 perfaudit 로는 안 보임).
  → 그 달 근태를 IX_SUSER_WORK_SUW_SHOP (본사, 파견 매장, 일자) 로 한 번만 읽어 매장별 값을 먼저 구하고(_work_sums),
    원본 SQL 의 그 두 부분을 구한 값(VALUES)으로 바꿔 끼운다. 나머지 계산식은 PB 그대로. 인덱스가 없는 서버는 원본 SQL 로 조회.
"""

import calendar
import re
from datetime import datetime
from decimal import Decimal

import pyodbc

from pbdw.pbdw_db import retrieve
from pbdw.srd_parser import load_spec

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


# ── 전체 인건비: 그 달 근태를 한 번만 읽기 ──
# 파견 매장 값 = 본사 매장 · 빈 값 · NULL (2026-12-10 CC1 확인: 그 밖에는 없어진 시험 매장 SSTEST 2줄뿐)
_WORK = """(SELECT W.S_ID, W.SHOP_ID, W.SUSER_ID, W.SUWS_ID, COUNT(*) AS N
              FROM (SELECT SHOP_ID AS V FROM SHOP WITH(NOLOCK) WHERE H_ID = ? UNION SELECT '') K
             CROSS APPLY (SELECT S_ID, SHOP_ID, SUSER_ID, ISNULL(SUWS_ID, '') AS SUWS_ID
                            FROM SUSER_WORK WITH(NOLOCK, INDEX(IX_SUSER_WORK_SUW_SHOP), FORCESEEK)
                           WHERE H_ID = ? AND SUW_SHOP_ID = K.V AND SUW_DT BETWEEN ? AND ?) W
             GROUP BY W.S_ID, W.SHOP_ID, W.SUSER_ID, W.SUWS_ID
             UNION ALL
            SELECT S_ID, SHOP_ID, SUSER_ID, ISNULL(SUWS_ID, ''), COUNT(*)
              FROM SUSER_WORK WITH(NOLOCK, INDEX(IX_SUSER_WORK_SUW_SHOP), FORCESEEK)
             WHERE H_ID = ? AND SUW_SHOP_ID IS NULL AND SUW_DT BETWEEN ? AND ?
             GROUP BY S_ID, SHOP_ID, SUSER_ID, ISNULL(SUWS_ID, ''))"""
_SQL_WORK = f"""
SELECT W.S_ID, W.SHOP_ID, W.SUWS_ID, U.IF_ID, ISNULL(U.SUSER_ATTB_ID1, '') AS ATTB,
       CASE WHEN U.LIVE_YN = 'Y' OR (U.LIVE_YN = 'N' AND DATEADD(MONTH, 1, ISNULL(U.SUSER_TO_DT, '2099-12-31')) >= ?) THEN 1 ELSE 0 END AS PAY_OK, W.N
  FROM {_WORK} W
  JOIN SUSER U WITH(NOLOCK) ON U.H_ID = ? AND U.S_ID = W.S_ID AND U.SHOP_ID = W.SHOP_ID AND U.SUSER_ID = W.SUSER_ID
OPTION (RECOMPILE)"""


def _all_sql() -> tuple:
    """PB SQL 을 (앞, 부분 10개, 뒤) 로 나눈다 - 부분 2 = 급여(SS_AMT), 5 = 운용인원(WORK_HALL_CNT)"""
    sql = load_spec(DW_ALL)["retrieve"]
    i = re.search(r"SUBSIDIARY WITH\(NOLOCK\),\s*\(", sql).end()
    j = sql.rindex(") AS M")
    parts = re.split(r"\n\s*UNION ALL\s*\n", sql[i:j])
    assert len(parts) == 10 and "AS SS_AMT" in parts[2] and "SUW_DT BETWEEN" in parts[5] and "AS WORK_HALL_CNT" in parts[5], "d_suser_salary_rtv_all_ff 구조가 바뀜"
    return sql[:i], parts, sql[j:]


_ALL = _all_sql()


def _work_sums(conn, h_id: str, fm_dt: str, to_dt: str):
    """매장별 (급여, 홀, 주방) - {(s_id, shop_id): [급여, 홀, 주방]}. 인덱스가 없는 서버면 None"""
    cur = conn.cursor()
    cur.execute("SELECT 1 FROM sys.indexes WITH(NOLOCK) WHERE object_id = OBJECT_ID('dbo.SUSER_WORK') AND name = 'IX_SUSER_WORK_SUW_SHOP' AND is_disabled = 0")
    if not cur.fetchone():
        return None
    f, t = datetime.strptime(fm_dt, "%Y-%m-%d"), datetime.strptime(to_dt, "%Y-%m-%d")
    first = f.replace(day=1)
    month_days, days = calendar.monthrange(f.year, f.month)[1], t.day - f.day + 1
    key = lambda v: str(v or "").rstrip().upper()   # noqa: E731  (DB 비교와 같게: 대소문자·뒤 빈칸 무시)
    # 급여·근무 형태·직종은 작은 목록으로 받아 여기서 합친다 - 한 SQL 로 조인하면 달에 따라 DB 가 나쁜 계획을 골라 16초가 걸렸다
    cur.execute("SELECT SUSER_ID, SUM(ISNULL(SUS_STT_AMT, 0)) FROM SUSER_SALARY WITH(NOLOCK) WHERE H_ID = ? AND SUS_DT = ? AND SUS_NO = 100 GROUP BY SUSER_ID",
                h_id, first)
    pay = {key(r[0]): Decimal(r[1] or 0) for r in cur.fetchall()}
    cur.execute("SELECT S_ID, SUWS_ID, SUWS_ST, ISNULL(SUWS_PAY_YN, 'Y'), SUWS_WORK_DAY FROM SUSER_WORK_SKD WITH(NOLOCK) WHERE H_ID = ? AND SHOP_ID = 'ALL'", h_id)
    skd = {(key(s), key(w)): (st == "D", py == "Y", wd) for s, w, st, py, wd in cur.fetchall()}
    cur.execute("""SELECT CMN_ID, INFO FROM COMMON WITH(NOLOCK) WHERE H_ID = ? AND S_ID = 'ALL' AND SHOP_ID = 'ALL'
                      AND CMNM_ID = 'SUSER_ATTB1' AND INFO IN ('SALARY_14', 'SALARY_15')""", h_id)
    attb = {}
    for c, info in cur.fetchall():
        attb.setdefault(key(c), []).append(1 if info == "SALARY_14" else 2)
    out = {}
    cur.execute(_SQL_WORK, (t, h_id, h_id, f, t, h_id, f, t, h_id))
    for s, sh, suws, if_id, at, pay_ok, n in cur.fetchall():
        k = skd.get((key(s), key(suws)))
        v = out.setdefault((s, sh), [Decimal(0), Decimal(0), Decimal(0)])
        if pay_ok and if_id is not None and key(if_id) in pay:   # PB 3번째 부분: 근태 1건마다 급여 / 그 달 날수 x 인정일수
            wd = 1 if k is None else 0 if k[0] else 1 if k[1] else (k[2] or 0)
            v[0] += n * pay[key(if_id)] / month_days * wd
        for pos in attb.get(key(at), ()):                        # PB 6번째 부분: 홀 SALARY_14 · 주방 SALARY_15 근무 일수 합 / 조회 날수
            wd = 1 if k is None else 0 if k[0] else (1 if k[2] is None else k[2])
            v[pos] += Decimal(n) * wd / days
    return out


def _retrieve_all(conn, args: dict) -> list:
    sums = _work_sums(conn, args["h_id"], args["fm_dt"], args["to_dt"])
    if sums is None:
        return retrieve(conn, DW_ALL, args)
    head, parts, tail = _ALL
    parts = [x for i, x in enumerate(parts) if i not in (2, 5)]
    a, ty = dict(args), {}
    vals = []
    for i, ((s, sh), v) in enumerate(sorted((k, v) for k, v in sums.items() if any(v))):
        a.update({f"vs{i}": s, f"vh{i}": sh})
        ty.update({f"vs{i}": "string", f"vh{i}": "string"})
        # 값은 DB 가 준 숫자라 그대로 적는다 (인자 2,100개 한도)
        vals.append(f"(:vs{i}, :vh{i}, " + ", ".join(f"CONVERT(DECIMAL(28, 10), {float(x):.10f})" for x in v) + ")")
    if vals:
        parts.append(f"""SELECT SHOP.H_ID, SHOP.S_ID, SHOP.SHOP_ID, SHOP.SORT_NO, SHOP_NM, 0, 0, V.PAY, 0, 0, V.HALL, V.BACK, 0, 0, 0, 0, 0, 0, 0
          FROM SHOP WITH(NOLOCK) JOIN (VALUES {", ".join(vals)}) AS V(S_ID, SHOP_ID, PAY, HALL, BACK)
            ON SHOP.S_ID = V.S_ID AND SHOP.SHOP_ID = V.SHOP_ID
         WHERE SHOP.H_ID = :h_id AND SHOP.LIVE_YN = 'Y'""")
    return retrieve(conn, DW_ALL, a, sql=head + "\n UNION ALL \n".join(parts) + tail, arg_types=ty)


def fetch_all(conn: pyodbc.Connection, h_id: str, s_id: str, shop_id: str, fm_dt: str, to_dt: str) -> dict:
    args = {"h_id": h_id, "fm_dt": fm_dt, "to_dt": to_dt}
    rows = _retrieve_all(conn, args)
    if s_id:   # PB dw_6.ue_filter — 위쪽 브랜드·매장
        rows = [r for r in rows if str(r.get("s_id") or "").strip() == s_id]
    if shop_id and shop_id != "ALL":
        rows = [r for r in rows if str(r.get("shop_id") or "").strip() == shop_id]
    return {"dw": DW_ALL, "args": args, "rows": rows, "nested": {}}
