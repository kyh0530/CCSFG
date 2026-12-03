"""[CCSFG 저장 SQL 점검 도구 — CLAUDE.md §25]  ※ 데이터를 바꾸지 않는다 (INSERT/UPDATE/DELETE 실행 안 함)
사용: backend\\venv\\Scripts\\python -X utf8 docs/tools/writecheck.py 모듈 "함수|인자1|인자2|..." [...]
   예) docs/tools/writecheck.py business.bsn_freeform_db "save_memo|FORM_SH_NEW|SFGTEST|S01|0001|2026-10-13|{\\"sb_to_cash_amt\\":1000}|tester"
   인자 중 { 또는 [ 로 시작하는 것은 JSON 으로 읽는다.

동작
  - db 함수가 실행하는 모든 SQL 을 가로채 SET SHOWPLAN_XML ON 상태로 '컴파일만' 한다.
    SQL Server 는 SHOWPLAN_XML ON 이면 문장을 실행하지 않고 실행 계획만 돌려준다 (문서: SET SHOWPLAN_XML).
  - 안전장치: 저장 SQL 을 보내기 전에 SELECT 1 의 결과가 실행 계획 XML 인지 먼저 확인 — 아니면 즉시 중단.
  - commit 은 호출하지 않고 끝에 rollback. 연결은 autocommit 끔.
  - 출력: 문장별 컴파일 결과(대상 테이블·Seek/Scan), 저장 대상 테이블의 컬럼 형식·길이(sys.columns)
"""
import json
import os
import re
import sys
from datetime import date, datetime

sys.path.insert(0, r"E:/PROJECTS/CCSFG/backend")
os.chdir(r"E:/PROJECTS/CCSFG/backend")
from dotenv import load_dotenv  # noqa: E402

load_dotenv(".env")
import importlib  # noqa: E402

import common_db  # noqa: E402

WRITE = re.compile(r"^\s*(insert|update|delete|merge)\b", re.I)


def lit(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, (int, float)):
        return repr(v)
    if isinstance(v, datetime):
        return "'" + v.strftime("%Y-%m-%d %H:%M:%S") + "'"
    if isinstance(v, date):
        return "'" + v.isoformat() + "'"
    return "N'" + str(v).replace("'", "''") + "'"


class PlanCursor:
    def __init__(self, real, log):
        self.real, self.log, self.rowcount, self.description = real, log, 0, None

    def _plan_on(self):
        self.real.execute("SET SHOWPLAN_XML ON")
        self.real.execute("SELECT 1")
        x = self.real.fetchone()[0]
        if not str(x).startswith("<ShowPlanXML"):
            raise SystemExit("⛔ SHOWPLAN_XML 이 켜지지 않음 — 저장 SQL 을 보내지 않고 중단")

    def execute(self, sql, *params):
        if len(params) == 1 and isinstance(params[0], (list, tuple)):
            params = params[0]
        it = iter(params)
        q = re.sub(r"\?", lambda _: lit(next(it)), sql)
        self._plan_on()
        try:
            self.real.execute(q)
            xml = self.real.fetchone()[0]
            ok, err = True, ""
        except Exception as e:  # noqa: BLE001
            ok, err, xml = False, str(e)[:300], ""
        finally:
            self.real.execute("SET SHOWPLAN_XML OFF")
        kind = (WRITE.match(sql).group(1).upper() if WRITE.match(sql) else "SELECT")
        tbl = re.search(r"(?:insert\s+into|update|delete\s+from|merge\s+into)\s+([\w.]+)", sql, re.I)
        acc = re.findall(r'<RelOp[^>]*PhysicalOp="((?:Clustered |)Index (?:Seek|Scan|Insert|Update|Delete)|Table (?:Scan|Insert|Update|Delete))"[^>]*>.*?<Object [^>]*Table="\[([^\]]+)\]"', xml, re.S)
        self.last_sql = sql
        self.log.append({"kind": kind, "table": tbl.group(1) if tbl else "", "ok": ok, "err": err,
                         "ops": sorted({f"{t}:{o}" for o, t in acc}), "sql": " ".join(sql.split())[:110]})
        self.rowcount = 0
        return self

    def _wc_rows(self):
        # [2026-12-03] WC_ROWS='{"SQL 정규식": [[줄], …], …}' — 그 SQL 을 읽을 때만 가짜 줄(첫 줄 = fetchone, 전부 = fetchall). 맞는 것이 없으면 None
        if not os.environ.get("WC_ROWS"):
            return None
        for pat, rows in json.loads(os.environ["WC_ROWS"]).items():
            if re.search(pat, getattr(self, "last_sql", ""), re.I):
                return [tuple(r) for r in rows]
        return None

    def fetchone(self):
        rows = self._wc_rows()
        if rows is not None:
            return rows[0] if rows else None
        # 중복 확인 COUNT(*) 등 — 0 건으로 보고 계속. [2026-10-23] 단, SHOP 존재 확인은 '있음'(1)으로 봐야 새 줄 INSERT 까지 점검된다
        # 기준 정보 존재 확인(매장 SHOP · 입출금 계정 EXPENSE · 통장 계정 분류 SHOP_BANKBOOK_MINOR)은 '있음'(1)
        if re.search(r"\bfrom\s+(shop|expense|shop_bankbook_minor)\s+with\b", getattr(self, "last_sql", ""), re.I):
            return (1,)
        # [2026-11-26] 있음 경로(UPDATE) 점검: 환경변수 WC_FETCHONE='["값",…]' 이면 그 줄을 돌려준다
        if os.environ.get("WC_FETCHONE"):
            return tuple(json.loads(os.environ["WC_FETCHONE"]))
        return (0,)

    def fetchall(self):
        rows = self._wc_rows()
        if rows is not None:
            return rows
        return []

    def executemany(self, sql, seq):   # [2026-12-03] 같은 문장 — 첫 줄 값으로 한 번만 컴파일
        seq = list(seq)
        if seq:
            self.execute(sql, seq[0])
        return self


class PlanConn:
    def __init__(self, c, log):
        self.c, self.cur = c, PlanCursor(c.cursor(), log)

    def cursor(self):
        return self.cur

    def commit(self):
        pass               # 실행한 것이 없으므로 확정할 것도 없다

    def rollback(self):
        self.c.rollback()


def columns(conn, table):
    cur = conn.cursor()
    cur.execute("""SELECT c.name, t.name, c.max_length, c.is_nullable FROM sys.columns c
                   JOIN sys.types t ON t.user_type_id = c.user_type_id WHERE c.object_id = OBJECT_ID(?)
                   ORDER BY c.column_id""", table)
    return cur.fetchall()


def main():
    mod, calls = sys.argv[1], sys.argv[2:]
    m = importlib.import_module(mod)
    conn = common_db.get_conn(os.getenv("WEBCC_CENTER_DB_CONN_STR_CC1"))
    conn.autocommit = False
    tables = set()
    try:
        for call in calls:
            fn, *args = call.split("|")
            args = [json.loads(a) if a[:1] and a[:1] in "{[" else a for a in args]   # 빈 인자 '' 는 그대로
            log = []
            try:
                getattr(m, fn)(PlanConn(conn, log), *args)
                res = "함수 정상 종료"
            except SystemExit:
                raise
            except Exception as e:  # noqa: BLE001
                res = f"함수 예외: {e}"
            print(f"■ {fn}  ({res})")
            for x in log:
                flag = "✔" if x["ok"] else "✖"
                print(f"   {flag} {x['kind']:6} {x['table']:16} {', '.join(x['ops']) or '-'}")
                if not x["ok"]:
                    print(f"       오류: {x['err']}")
                if x["kind"] != "SELECT" and x["table"]:
                    tables.add(x["table"])
        for t in sorted(tables):
            print(f"□ {t} 컬럼: " + ", ".join(f"{n}({ty}{'' if ml in (-1, 8, 4, 2, 1) and ty not in ('varchar','nvarchar','char','nchar') else ml})" for n, ty, ml, _ in columns(conn, t)))
    finally:
        conn.rollback()
        conn.close()


if __name__ == "__main__":
    main()
