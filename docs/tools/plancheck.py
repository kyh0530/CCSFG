"""[CCSFG DB 부하 점검 도구 — CLAUDE.md §22]
사용: backend\venv\Scripts\python -X utf8 docs/tools/plancheck.py business.모듈명 "함수|인자1|인자2|..."
실행 계획만 확인 (SET SHOWPLAN_XML ON — 쿼리 실행 안 함, 데이터 안 읽음)
db 모듈 함수가 만드는 SQL 을 가로채 계획을 받고, 원장 테이블의 접근 방식(Seek/Scan)을 출력한다."""
import os, re, sys, importlib
sys.path.insert(0, r'E:/PROJECTS/CCSFG/backend')
os.chdir(r'E:/PROJECTS/CCSFG/backend')
from dotenv import load_dotenv
load_dotenv('.env')
import common_db

conn = common_db.get_conn(os.getenv('WEBCC_CENTER_DB_CONN_STR_CC1'))

class PlanCursor:
    def __init__(self, real): self.real = real; self.plans = []; self.description = None
    def execute(self, sql, *params):
        if len(params) == 1 and isinstance(params[0], (list, tuple)): params = params[0]
        # 계획 모드는 매개변수 바인딩과 잘 안 맞아 값(검사용 고정값)을 SQL 에 직접 넣는다
        lit = iter(params)
        sql_lit = re.sub(r'\?', lambda _: "'" + str(next(lit)).replace("'", "''") + "'", sql)
        self.real.execute("SET SHOWPLAN_XML ON")
        try:
            self.real.execute(sql_lit)
            self.plans.append((sql, self.real.fetchone()[0]))
        finally:
            self.real.execute("SET SHOWPLAN_XML OFF")
        return self
    def fetchall(self): return []
    def fetchone(self): return None

class PlanConn:
    def __init__(self, c): self.c = c; self.pc = PlanCursor(c.cursor())
    def cursor(self): return self.pc

def report(label, plans):
    for sql, xml in plans:
        ops = re.findall(r'PhysicalOp="([^"]+)"[^>]*?>\s*(?:<[^>]*>\s*)*?.*?<Object[^>]*Table="\[([^\]]+)\]"[^>]*?(?:Index="\[([^\]]+)\]")?', xml, re.S)
        acc = re.findall(r'<RelOp[^>]*PhysicalOp="((?:Clustered |)Index (?:Seek|Scan)|Table Scan)"[^>]*EstimateRows="([^"]+)".*?<Object [^>]*Table="\[([^\]]+)\]"', xml, re.S)
        first = sql.strip().split('\n')[0][:60]
        print(f'  [{label}] {first}')
        for op, rows, tbl in acc:
            flag = '⚠ SCAN' if 'Scan' in op else 'seek'
            print(f'      {flag:7} {tbl:<14} {op}')

mod, calls = sys.argv[1], sys.argv[2:]
m = importlib.import_module(mod)
for call in calls:
    fn, *args = call.split('|')
    pc = PlanConn(conn)
    try:
        getattr(m, fn)(pc, *args)
    except Exception as e:
        print('  ERR', fn, str(e)[:200])
    report(fn, pc.pc.plans)
conn.close()
