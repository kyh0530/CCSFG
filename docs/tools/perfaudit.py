"""[CCSFG 조회 성능 전수 조사 도구 — CLAUDE.md §22]  ※ 데이터를 읽지 않는다 (SHOWPLAN·FMTONLY·시스템 카탈로그만)

사용: backend\\venv\\Scripts\\python -X utf8 docs/tools/perfaudit.py [경로 거르기 정규식]
   결과: docs/perf-audit.md (표), docs/tools/perfaudit_out.json (전체)

왜 필요한가
  plancheck·pbdw_check 는 ? 자리에 값을 직접 넣어 계획을 본다 → SQL Server 가 'CASE ? WHEN 'ALL' …' 같은 식을 미리 계산해
  좋은 계획(Seek)을 보여 준다. 실제 서버는 값을 인자로 바인딩해 보내므로 어떤 값이 와도 맞는 계획이 필요해
  키 앞부분(본사·브랜드)만으로 찾고 나머지(매장·날짜)를 한 줄씩 거르는 '반쪽 Seek' 가 될 수 있다 → 점검은 통과, 실제는 느림.
  이 도구는 인자를 지역 변수(DECLARE @P1 …)로 바꿔 '값을 모르는' 계획을 받는다(실제 바인딩과 같은 구조).

동작
  1) pyodbc.connect 를 바꿔 모든 연결을 감사 연결로 — 화면 코드가 연결을 어떻게 얻든 실제 실행은 없다.
     cursor.execute(sql, params):
       - SET SHOWPLAN_XML ON 이 켜졌는지 SELECT 1 로 확인(아니면 중단) → DECLARE 변수 + 원문 SQL 을 계획만 받음
       - SELECT·WITH 문이면 SET FMTONLY ON 으로 결과 칸 정보만 받아 description 을 채움(다음 SQL 로 진행되게). 행은 0 건.
       - INSERT/UPDATE/DELETE/MERGE/EXEC 는 계획만(FMTONLY 도 보내지 않음).
  2) 백엔드를 포트 8198 에 띄우고 모든 GET API 를 예시 인자로 호출 (매장 'ALL' 과 한 매장 두 번, tab 은 범위 전부)
  3) 계획 분석: 큰 테이블(sys.partitions 행 수)의 접근을 '찾는 데 쓴 키 칸' 으로 판정
       SCAN        — 인덱스 없이 전체 훑기
       HALF-SEEK   — 클러스터드 키 앞쪽 일부(예: H_ID·S_ID)만으로 찾고 매장·날짜는 거르기만
       SEEK        — 매장·날짜까지 써서 찾음
"""
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime
from decimal import Decimal

sys.path.insert(0, r"E:/PROJECTS/CCSFG/backend")
os.chdir(r"E:/PROJECTS/CCSFG/backend")
from dotenv import load_dotenv  # noqa: E402
load_dotenv(".env")
import pyodbc  # noqa: E402

_real_connect = pyodbc.connect
WRITE = re.compile(r"^\s*(insert|update|delete|merge|exec|execute|truncate|drop|alter|create)\b", re.I)
CUR_ROUTE = {"v": ""}
LOG = []          # {route, sql, xml|err}
HTTP_ERR = []     # [2026-11-16 통합 점검] 서버 오류(500 등)로 끝난 GET — (경로, 상태, 내용 앞부분)


def _decl(v):
    if v is None:
        return "varchar(10)", "NULL"
    if isinstance(v, bool):
        return "bit", "1" if v else "0"
    if isinstance(v, int):
        return "bigint", str(v)
    if isinstance(v, (float, Decimal)):
        return "decimal(28,6)", str(v)
    if isinstance(v, datetime):
        return "datetime", "'" + v.strftime("%Y-%m-%d %H:%M:%S") + "'"
    if isinstance(v, date):
        return "datetime", "'" + v.isoformat() + "'"
    s = str(v).replace("'", "''")
    return f"varchar({max(len(str(v).encode('cp949', 'replace')), 1)})", "'" + s + "'"


class AuditCursor:
    def __init__(self, real):
        self.real, self.description, self.rowcount = real, None, 0

    def _plan_on(self):
        self.real.execute("SET SHOWPLAN_XML ON")
        self.real.execute("SELECT 1")
        x = self.real.fetchone()[0]
        if not str(x).startswith("<ShowPlanXML"):
            raise SystemExit("⛔ SHOWPLAN_XML 이 켜지지 않음 — 중단")

    def execute(self, sql, *params):
        if len(params) == 1 and isinstance(params[0], (list, tuple)):
            params = list(params[0])
        params = list(params)
        self.description, self.rowcount = None, 0
        n = [0]

        def sub(_):
            n[0] += 1
            return f"@P{n[0]}"
        body = re.sub(r"\?", sub, sql)
        decl = "".join(f"DECLARE @P{i + 1} {t}; SET @P{i + 1} = {v};\n" for i, (t, v) in enumerate(_decl(p) for p in params))
        rec = {"route": CUR_ROUTE["v"], "sql": sql, "nparam": len(params)}
        xml = ""
        self._plan_on()
        try:
            self.real.execute(decl + body)
            xml = self.real.fetchone()[0]
            while self.real.nextset():       # 문장이 여러 개면 계획도 여러 결과
                try:
                    xml += self.real.fetchone()[0]
                except Exception:  # noqa: BLE001
                    pass
        except Exception as e:  # noqa: BLE001
            rec["err"] = str(e)[:300]
        finally:
            self.real.execute("SET SHOWPLAN_XML OFF")
        rec["xml"] = xml
        LOG.append(rec)
        # [2026-11-16] 앞에 주석(/* */ · --)이나 ';WITH' 가 있어도 조회문으로 본다 — 전에는 칸 정보가 없어 화면 코드가 'NoneType' 으로 멈춰 뒤 SQL 을 못 봤다
        head = re.sub(r"^(?:\s+|--[^\n]*\n|/\*.*?\*/|;)*", "", sql, flags=re.S)
        if not WRITE.match(head) and re.match(r"(select|with|set\s+datefirst|declare)\b", head, re.I):
            try:
                self.real.execute("SET FMTONLY ON")
                self.real.execute(sql, params) if params else self.real.execute(sql)
                self.description = self.real.description
                while self.description is None and self.real.nextset():   # DECLARE·SET 다음의 SELECT 결과
                    self.description = self.real.description
            except Exception as e:  # noqa: BLE001
                self.description = None
                rec["fmt_err"] = str(e)[:300]
            finally:
                try:
                    self.real.execute("SET FMTONLY OFF")
                except Exception:  # noqa: BLE001
                    pass
        return self

    def fetchone(self):
        return None

    def fetchall(self):
        # 매장 목록(shop_ids_for_seek·build_shop_seek_filter)만 가짜 매장 5개 — 매장 'ALL' 이 IN 목록으로 바뀐 계획을 보기 위해 (DB 안 읽음)
        if self.description and len(self.description) == 1 and str(self.description[0][0]).lower() == "shop_id":
            return [(f"F{i:03d}",) for i in range(1, 6)]
        return []

    def fetchmany(self, *a):
        return []

    def nextset(self):
        return False

    def __iter__(self):
        return iter([])

    def setinputsizes(self, *a):
        pass

    def close(self):
        pass


class AuditConn:
    def __init__(self, real):
        self.real = real
        self.timeout = 0
        self.autocommit = False

    def cursor(self):
        return AuditCursor(self.real.cursor())

    def execute(self, sql, *params):
        return self.cursor().execute(sql, *params)

    def commit(self):
        pass

    def rollback(self):
        try:
            self.real.rollback()
        except Exception:  # noqa: BLE001
            pass

    def close(self):
        pass

    def setencoding(self, *a, **k):
        self.real.setencoding(*a, **k)

    def setdecoding(self, *a, **k):
        self.real.setdecoding(*a, **k)

    def add_output_converter(self, *a, **k):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


_shared = {}


def audit_connect(conn_str, *a, **k):
    key = conn_str
    if key not in _shared:
        c = _real_connect(conn_str, *a, **k)
        c.autocommit = False
        _shared[key] = c
    return AuditConn(_shared[key])


pyodbc.connect = audit_connect

# ── 큰 테이블 / 클러스터드 키 (카탈로그) ──────────────────────────────
def catalog():
    conn = _real_connect(os.getenv("WEBCC_CENTER_DB_CONN_STR_CC1"))
    cur = conn.cursor()
    cur.execute("""SELECT t.name, SUM(p.rows) FROM sys.tables t JOIN sys.partitions p
                     ON p.object_id = t.object_id AND p.index_id IN (0, 1) GROUP BY t.name""")
    rows = {r[0].upper(): int(r[1] or 0) for r in cur.fetchall()}
    cur.execute("""SELECT t.name, i.name, c.name, ic.key_ordinal, i.type_desc FROM sys.tables t
                     JOIN sys.indexes i ON i.object_id = t.object_id
                     JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id AND ic.key_ordinal > 0
                     JOIN sys.columns c ON c.object_id = t.object_id AND c.column_id = ic.column_id
                    ORDER BY t.name, i.name, ic.key_ordinal""")
    idx = {}
    for t, i, c, o, ty in cur.fetchall():
        idx.setdefault(t.upper(), {}).setdefault((i or "HEAP").upper(), []).append(c.upper())
    conn.close()
    return rows, idx


# ── 계획 분석 ───────────────────────────────────────────────
RELOP = re.compile(r'<RelOp [^>]*PhysicalOp="([^"]+)"[^>]*EstimateRows="([^"]+)"[^>]*EstimatedTotalSubtreeCost="([^"]+)"[^>]*>(.*?)</RelOp>', re.S)


def analyze(xml, rows, idx):
    """접근마다 (테이블, 인덱스, 종류, 찾는 데 쓴 키 칸, 판정)"""
    out = []
    # RelOp 은 중첩되므로 IndexScan/Seek 요소 단위로 본다
    for m in re.finditer(r'<IndexScan\b(.*?)</IndexScan>', xml, re.S):
        blk = m.group(1)
        obj = re.search(r'<Object [^>]*Table="\[([^\]]+)\]"(?:[^>]*Index="\[([^\]]+)\]")?', blk)
        if not obj:
            continue
        tbl, ix = obj.group(1).upper(), (obj.group(2) or "").upper()
        seek = re.search(r"<SeekPredicates>(.*?)</SeekPredicates>", blk, re.S)
        keys = []
        if seek:
            keys = [c.upper() for c in re.findall(r'<ColumnReference [^>]*Column="([^"]+)"', seek.group(1))
                    if "Table=" in c or True]
            keys = list(dict.fromkeys(k for k in keys if not k.startswith("@")))
        cols = (idx.get(tbl, {}).get(ix) or [])
        n = rows.get(tbl, 0)
        if not seek:
            verdict = "SCAN"
        else:
            used = [c for c in cols if c in keys]
            want = [c for c in cols if c in ("SHOP_ID", "BSN_DT", "CS_ID", "SUW_DT", "SO_DT", "GD_ID", "SUSER_ID")]
            verdict = "SEEK" if (not want or any(c in keys for c in want)) else "HALF-SEEK"
        out.append({"table": tbl, "index": ix, "rows": n, "seek_keys": keys, "index_keys": cols, "verdict": verdict})
    cost = sum(float(x) for x in re.findall(r'<StmtSimple [^>]*StatementSubTreeCost="([^"]+)"', xml))
    missing = re.findall(r'<MissingIndexGroup Impact="([^"]+)">.*?<MissingIndex Database="[^"]*" Schema="[^"]*" Table="\[([^\]]+)\]">(.*?)</MissingIndex>', xml, re.S)
    miss = [{"impact": float(i), "table": t, "cols": re.findall(r'Name="\[([^\]]+)\]"', b)} for i, t, b in missing]
    return out, cost, miss


# ── 서버 띄우고 GET 전부 호출 ──────────────────────────────────
# 기본값이 있는 선택 인자 중 값마다 다른 SQL 을 타는 것 (라디오·구분) — 경로: {인자: [값…]}
VARIANTS = {
    "/api/if-erp/list": {"kind": ["unierp1", "unierp2", "unierp3", "duzon1", "duzon2"]},
    "/api/bsn-target/target": {"kind": ["bsn", "res", "emp", "exp"]},
    "/api/bsn-target/repair": {"kind": ["sum", "prev"]},
    "/api/shop-money/flow": {"kind": ["day", "sum"]},
    "/api/etcRtv/kakaoBsnCrg/list": {"kind": ["shopSum", "detail"]},
    "/api/etcRtv/bsnVoucher/list": {"kind": ["collect", "issueSum", "issueDtl"]},
    "/api/bsn-mlt/list": {"kind": ["gd_term", "term"]},
    "/api/shop-tm-minor-cret/tab": {"tab": ["tm", "mr"]},
    "/api/expense-entry-rtv/shop": {"kind": ["id", "day_sum", "dtl", "amt", "bank_shop", "bank_day", "bank_dtl"]},
    "/api/sua-cret/tab": {"tab": ["reg", "arbeit", "work", "dps", "anum", "sum", "excel"]},
    "/api/suw-cret/tab": {"tab": ["day", "month", "cnt", "style"], "day": ["2026-10-14"]},
    "/api/suser-salary-analysis/tab": {"tab": ["main", "day", "move", "except", "salary"], "ym": ["2026-10"]},
    "/api/giftset-stock/sales": {"fm_dt": ["", "2026-10-01"], "to_dt": ["", "2026-10-28"]},
    "/api/giftset-cret/goods": {"s_id": ["S01"], "live": ["Y", "A"]},
    "/api/goods-rename/list": {"s_id": ["S01"], "shop_all": ["false", "true"]},
    "/api/unit-cret/list": {"s_id": ["S01"]},
    "/api/goods-pattern/list": {"s_id": ["S01"]},
    "/api/goods-rst/list": {"s_id": ["S01"], "fm_dt": ["2026-10-01"], "to_dt": ["2026-10-28"]},
    "/api/goods-rst/detail": {"s_id": ["S01"], "rst_cret_no": ["1"], "rbk_cret_no": ["0", "1"]},
    "/api/shop-asset/shops": {"s_id": ["S01"]},
    "/api/bsn-close-suw/day": {"s_id": ["S01", ""], "day": ["2026-10-15"]},
    "/api/bsn-close-suw/month": {"s_id": ["S01", ""], "ym": ["2026-10"]},
    "/api/bsn-close/day": {"s_id": ["S01", ""], "day": ["2026-10-15"]},
    "/api/bsn-close/month": {"s_id": ["S01", ""], "ym": ["2026-10"]},
    "/api/bsn-close/sode": {"s_id": ["S01", ""], "ym": ["2026-10"]},
    "/api/bsn-close/sode/compute": {"ym": ["2026-10"]},
    "/api/customer-pnt-check/detail": {"cs_id": ["C0000001"]},
    "/api/customer-merge/preview": {"by_name": ["false", "true"]},
}


def sample(name, typ, i_to):
    n = name.lower()
    if n == "h_id":
        return "SFGTEST"
    if n == "s_id":
        return "S01"
    if n in ("b_id",):
        return ""
    if "shop_id" in n:
        return "0001"
    if re.search(r"(^|_)(to|end)(_|$)|to_dt|to_date|toDate", name):
        return "2026-10-14"
    if re.search(r"dt$|date|_dt_|fm|from", n):
        return "2026-10-01"
    if n == "mm":
        return "10"
    if "month" in n or n in ("ym", "yymm"):
        return "2026-10"
    if "year" in n or n == "yy":
        return "2026"
    if typ in (int, float):
        return 1
    return "A"


def run(filter_re):
    import uvicorn
    import main
    from fastapi.routing import APIRoute
    now = time.time()
    main._sessions["tokAUDIT"] = {"username": "AUDIT", "auth_type": "master", "cc_id": "CC1", "_last_activity": now}
    cookie = f"{main.SESSION_COOKIE_NAME}=tokAUDIT"
    srv = uvicorn.Server(uvicorn.Config(main.app, host="127.0.0.1", port=8198, log_level="error"))
    th = threading.Thread(target=srv.run, daemon=True)
    th.start()
    time.sleep(4)
    skip = re.compile(r"/(ai|push|notify|kiosk|naver|sms|weather|auth|logout|brief|sql-view|dev-history|pbdw/specs|menu|login)", re.I)
    calls = []

    def flat(routes):   # FastAPI 0.14x: include_router 는 _IncludedRouter(original_router) 로 감싼다
        for x in routes:
            if isinstance(x, APIRoute):
                yield x
            elif getattr(x, "original_router", None) is not None:
                yield from flat(x.original_router.routes)
    for r in flat(main.app.routes):
        if not isinstance(r, APIRoute) or "GET" not in r.methods or "{" in r.path or skip.search(r.path):
            continue
        if filter_re and not re.search(filter_re, r.path):
            continue
        qp = {}
        tabs = [None]
        for p in r.dependant.query_params:
            fi = p.field_info
            name = p.alias or p.name
            if name in ("unmask",):
                continue
            if name == "tab" and "tab" not in VARIANTS.get(r.path, {}):   # 숫자 탭(1~le) — 글자 탭은 VARIANTS 로 (2026-10-26)
                le = next((m.le for m in getattr(fi, "metadata", []) if hasattr(m, "le")), None) or 6
                tabs = list(range(1, int(le) + 1))
                continue
            if name == "tab":
                continue
            req = p.required if hasattr(p, "required") else fi.is_required()
            if req or "shop_id" in name or name in ("s_id", "fm_dt", "to_dt"):
                qp[name] = sample(name, getattr(p, "type_", None) or getattr(fi, "annotation", None), 0)
        var = [{}]
        for k, vals in VARIANTS.get(r.path, {}).items():
            var = [{**v, k: x} for v in var for x in vals]
        for t in tabs:
            for shop in (["ALL", "0001"] if "shop_id" in qp else [None]):
                for v in var:
                    q = {**qp, **v}
                    if t is not None:
                        q["tab"] = t
                    if shop is not None:
                        q["shop_id"] = shop
                    calls.append((r.path, q))
    print("호출할 GET:", len(calls), flush=True)
    for i, (path, q) in enumerate(calls):
        CUR_ROUTE["v"] = path + "?" + urllib.parse.urlencode(q)
        req = urllib.request.Request("http://127.0.0.1:8198" + CUR_ROUTE["v"], headers={"Cookie": cookie})
        try:
            urllib.request.urlopen(req, timeout=60).read()
        except urllib.error.HTTPError as he:
            if he.code >= 500:
                try:
                    body = he.read().decode("utf-8", "replace")[:300]
                except Exception:  # noqa: BLE001
                    body = ""
                HTTP_ERR.append((CUR_ROUTE["v"], he.code, body))
        except Exception as ex:  # noqa: BLE001
            HTTP_ERR.append((CUR_ROUTE["v"], 0, str(ex)[:300]))
        if i % 25 == 0:
            print(f"  {i}/{len(calls)} SQL {len(LOG)}", flush=True)
    srv.should_exit = True


def report():
    rows, idx = catalog()
    seen = {}
    for rec in LOG:
        if not rec.get("xml"):
            continue
        acc, cost, miss = analyze(rec["xml"], rows, idx)
        key = " ".join(rec["sql"].split())[:400]
        bad = [a for a in acc if a["verdict"] != "SEEK" and a["rows"] >= 50000]
        worst = max([a["rows"] for a in bad], default=0)
        e = seen.setdefault(key, {"sql": key, "routes": set(), "cost": cost, "bad": bad, "worst": worst, "missing": miss, "acc": acc, "samples": []})
        e["routes"].add(rec["route"].split("?")[0])
        if len(e["samples"]) < 3:
            e["samples"].append(rec["route"])
        e["cost"] = max(e["cost"], cost)
    items = sorted(seen.values(), key=lambda e: (-e["worst"], -e["cost"]))
    json.dump([{**e, "routes": sorted(e["routes"])} for e in items], open(r"E:/PROJECTS/CCSFG/docs/tools/perfaudit_out.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=str)
    lines = ["# 조회 성능 전수 조사 결과 (자동 생성 — docs/tools/perfaudit.py)", "",
             f"> 생성 {datetime.now():%Y-%m-%d %H:%M} · SQL {len(items)}개 · 인자를 변수로 바꾼 실행 계획(실제 바인딩과 같은 구조)",
             "> 판정: SCAN 전체 훑기 / HALF-SEEK 본사·브랜드까지만 찾고 매장·날짜는 거르기 / 표에는 5만 행 이상 테이블만", "",
             "| 순위 | 판정 | 테이블(행 수) · 찾은 키 | 예상 비용 | API | SQL 앞부분 |", "|---|---|---|---|---|---|"]
    k = 0
    for e in items:
        if not e["bad"]:
            continue
        k += 1
        acc = "<br>".join(f"{a['verdict']} {a['table']}({a['rows']:,}) [{','.join(a['seek_keys'][:4])}]" for a in e["bad"][:4])
        lines.append(f"| {k} | {e['bad'][0]['verdict']} | {acc} | {e['cost']:.2f} | {'<br>'.join(sorted(e['routes'])[:3])} | `{e['sql'][:90].replace('|', '/')}` |")
    lines += ["", f"문제 없는 SQL: {sum(1 for e in items if not e['bad'])}개"]
    # [2026-11-16 통합 점검] 컴파일 실패 SQL · 서버 오류 GET 도 보고 (전에는 기록만 하고 버렸다)
    errs = {}
    for rec in LOG:
        if rec.get("err") or rec.get("fmt_err"):
            errs.setdefault(" ".join(rec["sql"].split())[:160], (rec["route"], rec.get("err") or "[칸 정보] " + rec["fmt_err"]))
    lines += ["", f"## SQL 컴파일 실패 — {len(errs)}건", ""]
    for s_, (rt, er) in errs.items():
        lines.append(f"- `{rt.split('?')[0]}` — {er[:200].replace(chr(10), ' ')} — `{s_[:120].replace('|', '/')}`")
    lines += ["", f"## 서버 오류로 끝난 GET — {len(HTTP_ERR)}건", ""]
    for rt, code, body in HTTP_ERR:
        lines.append(f"- {code} `{rt[:160]}` — {body[:200].replace(chr(10), ' ')}")
    open(r"E:/PROJECTS/CCSFG/docs/perf-audit.md", "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print("문제 SQL", k, "/ 전체", len(items), "· 컴파일 실패", len(errs), "· 서버 오류 GET", len(HTTP_ERR))


if __name__ == "__main__":
    run(sys.argv[1] if len(sys.argv) > 1 else "")
    report()
