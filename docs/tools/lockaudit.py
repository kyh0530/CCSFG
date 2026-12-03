"""[CCSFG 잠금(LOCK)·쿼리 규칙 정적 점검 도구 — CLAUDE.md 절대금지 1·2, §3·§10·§22]  ※ DB 데이터는 읽지 않는다 (시스템 카탈로그만)

사용: backend\\venv\\Scripts\\python -X utf8 docs/tools/lockaudit.py [--no-catalog]
   결과: docs/lock-audit.md

점검 대상
  - backend/**/*.py 안의 SQL 문자열 (ast 로 문자열·f-string·+ 이어 붙인 것까지 모음, srd_bundle·venv 제외, MariaDB(ai 공통 DB) 제외)
  - PB 양식 SQL (backend/pbdw/srd_bundle.py → pbdw.srd_parser.load_spec 의 retrieve)
점검 항목
  N1  읽는 테이블에 WITH(NOLOCK) 없음 (SELECT · UPDATE/DELETE … FROM 의 조인 테이블 · 서브쿼리)
        ※ PB 양식 SQL 은 pbdw_db.retrieve 가 READ UNCOMMITTED 로 실행하므로(2026-11-17) 참고로만 센다
  N2  ISNULL(칸, '') <> '' / = '' 등 — 인덱스를 못 쓰고 칸마다 계산 (→ 칸 IS NOT NULL AND 칸 <> '')
  N3  임시 테이블(#temp)
  N4  SELECT *
  N6  cp949 로 보낼 수 없는 글자(— · 등) — 서버는 SQL 글자를 cp949 로 보내므로 SQL 안(주석 포함)에 있으면 그 조회가 통째로 실패 (2026-11-16)
  W1  UPDATE / DELETE 의 WHERE 에 기본 키 칸이 다 없음 → 여러 행·범위 잠금(잠금 확대) 가능  (카탈로그로 기본 키 확인)
"""
import ast
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(r"E:/PROJECTS/CCSFG")
BACK = ROOT / "backend"
sys.path.insert(0, str(BACK))
os.chdir(BACK)

SKIP_DIRS = {"venv", "__pycache__", "logs", ".pytest_cache"}
SKIP_FILES = {"srd_bundle.py", "menu_bundle.py", "dev_history_data.py"}
MARIA = re.compile(r"pymysql|ai_common_db|mariadb", re.I)   # MariaDB 는 NOLOCK 문법이 없다
# [2026-12-03] 인증 DB(CUBE_ACCDT) 를 고치는 파일 — 센터 DB 카탈로그의 기본 키로 판단하면 오탐(SHOP 키가 다름).
#   인증 DB 키(db_scripts/shop_cfg_create.sql·shop_cfg_token_alter.sql): SHOP = SHOP_ACCDT_ID(색인), SHOP_CFG_SNAPSHOT = (SHOP_ACCDT_ID, BACKUP_KIND, SRC_ST)
AUTH_DB_DIRS = {"shop_cfg"}
AUTH_PK = {"SHOP": ["SHOP_ACCDT_ID"], "SHOP_CFG_SNAPSHOT": ["SHOP_ACCDT_ID", "BACKUP_KIND", "SRC_ST"], "SHOP_CFG_STATE": ["SHOP_ACCDT_ID"]}

SQL_HINT = re.compile(r"\b(select|update|delete|insert|merge)\b[\s\S]*\b(from|set|into|where)\b", re.I)
KW_STOP = r"(?:where|group|order|having|union|on|inner|left|right|full|cross|outer|join|option|for|into|values|set|when|then|else|end|and|or|pivot|unpivot|apply)"


def strip_comments(s: str) -> str:
    s = re.sub(r"/\*[\s\S]*?\*/", " ", s)
    return re.sub(r"--[^\n]*", " ", s)


CONSTS = {}   # 파일 안의 이름 = "문자열" (예: _KEY = "h_id = ? AND …") — f-string {_KEY} 를 펼친다


def flat(node):
    """문자열 식 → 텍스트 — f-string 의 {이름} 은 파일 안 문자열 상수로 펼치고 모르면 '{X}', + 로 이은 것은 합친다"""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        out = []
        for v in node.values:
            if isinstance(v, ast.Constant):
                out.append(v.value)
            elif isinstance(v, ast.FormattedValue) and isinstance(v.value, ast.Name) and v.value.id in CONSTS:
                out.append(CONSTS[v.value.id])
            else:
                out.append("{X}")
        return "".join(out)
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        a, b = flat(node.left), flat(node.right)
        if a is not None or b is not None:
            return (a or "{X}") + (b or "{X}")
    return None


def py_sqls():
    for p in BACK.rglob("*.py"):
        if SKIP_DIRS & set(p.parts) or p.name in SKIP_FILES:
            continue
        src = p.read_text(encoding="utf-8", errors="replace")
        if MARIA.search(src) and "ai" in p.parts:
            continue
        try:
            tree = ast.parse(src)
        except SyntaxError:
            continue
        seen = set()
        CONSTS.clear()
        names = {}
        for n in ast.walk(tree):
            if isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name):
                v = n.value
                s_ = v.value if isinstance(v, ast.Constant) and isinstance(v.value, str) else None
                names.setdefault(n.targets[0].id, set()).add(s_)
        CONSTS.update({k: next(iter(v)) for k, v in names.items() if len(v) == 1 and None not in v})   # 한 번만 문자열로 정한 이름
        docs = {id(n.value) for n in ast.walk(tree) if isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant)}   # 독스트링
        for node in ast.walk(tree):
            if id(node) in docs:
                continue
            if isinstance(node, (ast.Constant, ast.JoinedStr, ast.BinOp)):
                t = flat(node)
                if not t or len(t) < 15 or not SQL_HINT.search(t):
                    continue
                key = (node.lineno, t)
                if key in seen:
                    continue
                seen.add(key)
                # 더 큰 BinOp 의 일부인 문자열은 큰 쪽만 (같은 줄에서 포함되는 것 제외)
                yield str(p.relative_to(ROOT)).replace("\\", "/"), node.lineno, t


def dedupe(items):
    """같은 파일 안에서 다른 SQL 문자열에 통째로 들어 있는 조각은 뺀다"""
    by_file = {}
    for f, ln, t in items:
        by_file.setdefault(f, []).append((ln, t))
    for f, lst in by_file.items():
        texts = [t for _, t in lst]
        for ln, t in lst:
            if any(t != o and t in o for o in texts):
                continue
            yield f, ln, t


def cte_names(sql):
    return {m.group(1).lower() for m in re.finditer(r"(?:\bwith\b|,)\s*(\w+)\s*(?:\([\w\s,]*\))?\s+as\s*\(", sql, re.I)}


TABLE = r"(?P<t>(?:\[?\w+\]?\.){0,2}\[?#?\w+\]?)"
NOLOCK = re.compile(r"^\s*(?:(?:as\s+)?(?!" + KW_STOP + r"\b)\w+\s+)?with\s*\(\s*(?:nolock|readuncommitted|[\w,\s]*\b(?:updlock|holdlock|xlock|rowlock)\b)", re.I)
UPDLOCK = re.compile(r"with\s*\([\w,\s]*\b(?:updlock|holdlock|xlock|tablockx?)\b[\w,\s]*\)", re.I)


def tables_without_nolock(sql: str, file_ctes=frozenset()):
    """읽는 테이블 중 NOLOCK 없는 것 (쓰기 대상 테이블은 제외). file_ctes: 같은 파일의 다른 문자열에서 정의한 CTE 이름"""
    s = strip_comments(sql)
    ctes = cte_names(s) | set(file_ctes)
    targets = set()
    for m in re.finditer(r"\b(?:update|insert\s+into|delete\s+from|delete|merge\s+into|merge)\s+" + TABLE, s, re.I):
        targets.add(m.group("t").lower().strip("[]").split(".")[-1])
    out = []
    # FROM / JOIN 다음 테이블, 그리고 FROM 목록의 쉼표 조인
    for m in re.finditer(r"\b(from|join)\s+" + TABLE, s, re.I):
        kw = m.group(1).lower()
        pre = s[max(0, m.start() - 12):m.start()].lower()
        if kw == "from" and re.search(r"delete\s*$", pre):
            continue
        name = m.group("t")
        low = name.lower().strip("[]")
        base = low.split(".")[-1]
        rest = s[m.end():]
        if rest.lstrip().startswith("("):
            continue                                   # 함수·서브쿼리
        if base in ctes or base in ("dual",) or low.startswith(("sys.", "information_schema")) or base.startswith("@") \
                or base in ("x", "{x}") or name.startswith("{"):
            continue
        alias = re.match(r"\s*(?:as\s+)?(?!" + KW_STOP + r"\b)(\w+)", rest)
        if (base in targets or (alias and alias.group(1).lower() in targets)) and kw == "from" \
                and re.search(r"\b(update|delete)\b", s[:m.start()], re.I):
            # UPDATE t SET … FROM t … → 대상 테이블 자체(별칭 포함)는 NOLOCK 불가
            continue
        if not NOLOCK.match(rest):
            out.append(name)
        if kw == "from":                                # 쉼표 조인
            pos = m.end()
            while True:
                mm = re.match(r"\s*(?:(?:as\s+)?(?!" + KW_STOP + r"\b)\w+\s*)?(?:with\s*\(\s*nolock\s*\))?\s*,\s*" + TABLE, s[pos:], re.I)
                if not mm:
                    break
                n2 = mm.group("t")
                pos += mm.end()
                if s[pos:].lstrip().startswith("(") or n2.lower().strip("[]").split(".")[-1] in ctes:
                    continue
                if not NOLOCK.match(s[pos:]):
                    out.append(n2)
    return out


ISNULL_EMPTY = re.compile(r"isnull\s*\(\s*[\w.\[\]]+\s*,\s*''\s*\)\s*(?:<>|!=|=)\s*''", re.I)


def isnull_where(sql: str):
    """WHERE·ON 쪽의 ISNULL(칸,'') 비교만 (CASE … END 안의 식은 인덱스와 상관없어 뺀다 — 바로 앞 CASE/END 가 CASE 면 CASE 안)"""
    for m in ISNULL_EMPTY.finditer(sql):
        toks = re.findall(r"\b(case|end)\b", sql[max(0, m.start() - 2000):m.start()], re.I)
        if toks and toks[-1].lower() == "case":
            continue
        return m
    return None
TEMP = re.compile(r"(?:into|from|join|table|update)\s+#\w+", re.I)
STAR = re.compile(r"\bselect\s+(?:top\s*\(?\s*[\w?]+\s*\)?\s+)?\*\s+from\b(?!\s*\()", re.I)   # SELECT * FROM (서브쿼리) 는 안쪽에서 칸을 정하므로 제외


def non_cp949(sql: str) -> str:
    out = []
    for c in sorted(set(sql)):
        if ord(c) > 127:
            try:
                c.encode("cp949")
            except UnicodeEncodeError:
                out.append(c)
    return "".join(out)


def write_where(sql: str):
    """UPDATE/DELETE 문마다 (대상 테이블, WHERE 에서 = 로 묶인 칸 목록)"""
    s = strip_comments(sql)
    res = []
    for m in re.finditer(r"\b(update|delete\s+from|delete)\s+" + TABLE, s, re.I):
        tbl = m.group("t").strip("[]").split(".")[-1]
        body = s[m.end():]
        nxt = re.search(r";|\b(?:update|delete|insert|merge)\s+(?:into\s+|from\s+)?\w", body, re.I)
        body = body[:nxt.start()] if nxt else body
        if m.group(1).lower() == "update" and not re.search(r"\bset\b", body[:200], re.I):
            continue
        w = re.search(r"\bwhere\b([\s\S]*)", body, re.I)
        cols = set()
        if w:
            for c in re.finditer(r"(?:\b\w+\.)?\[?(\w+)\]?\s*(?:=|<|>|\bin\b|\bbetween\b|\blike\b)", w.group(1), re.I):
                cols.add(c.group(1).upper())
        # UPDATE 별칭 SET … FROM 진짜테이블 별칭 → 진짜 테이블 이름
        fm = re.search(r"\bfrom\s+" + TABLE + r"\s+(?:as\s+)?(\w+)", body, re.I)
        if fm and fm.group(2).lower() == tbl.lower():
            tbl = fm.group("t").strip("[]").split(".")[-1]
        res.append((tbl.upper(), cols, bool(w), bool(w) and "{X}" in w.group(1)))
    return res


def load_pk(use_catalog: bool):
    cache = ROOT / "docs/tools/pk_cache.json"
    if not use_catalog and cache.exists():
        return json.loads(cache.read_text(encoding="utf-8"))
    from dotenv import load_dotenv
    load_dotenv(BACK / ".env")
    import pyodbc
    conn = pyodbc.connect(os.getenv("WEBCC_CENTER_DB_CONN_STR_CC1"))
    cur = conn.cursor()
    cur.execute("""SELECT t.name, c.name, ic.key_ordinal FROM sys.tables t
                     JOIN sys.indexes i ON i.object_id = t.object_id AND (i.is_primary_key = 1 OR (i.type = 1 AND i.is_unique = 1))
                     JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id AND ic.key_ordinal > 0
                     JOIN sys.columns c ON c.object_id = t.object_id AND c.column_id = ic.column_id
                    ORDER BY t.name, i.is_primary_key DESC, ic.key_ordinal""")
    pk = {}
    for t, c, o in cur.fetchall():
        pk.setdefault(t.upper(), [])
        if c.upper() not in pk[t.upper()]:
            pk[t.upper()].append(c.upper())
    cur.execute("""SELECT t.name, SUM(p.rows) FROM sys.tables t JOIN sys.partitions p ON p.object_id = t.object_id AND p.index_id IN (0, 1)
                    GROUP BY t.name""")
    rows = {t.upper(): int(n or 0) for t, n in cur.fetchall()}
    conn.close()
    data = {"pk": pk, "rows": rows}
    cache.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return data


def srd_sqls():
    from pbdw import srd_parser
    from pbdw.srd_parser import load_spec
    names = sorted(srd_parser._bundle())
    for n in names:
        try:
            r = load_spec(n).get("retrieve") or ""
        except Exception:  # noqa: BLE001
            continue
        if r.strip():
            yield n, r


def main():
    use_catalog = "--no-catalog" not in sys.argv
    cat = load_pk(use_catalog)
    pk, nrows = cat["pk"], cat["rows"]
    big = lambda t: nrows.get(t.upper().split(".")[-1].strip("[]"), 0)   # noqa: E731
    items = list(dedupe(py_sqls()))
    fctes = {}
    for f, _, sql in items:
        fctes.setdefault(f, set()).update(cte_names(strip_comments(sql)))
    n1, n2, n3, n4, w1, n5, w2, w3, n6 = [], [], [], [], [], [], [], [], []
    for f, ln, sql in items:
        bad_c = non_cp949(sql)
        if bad_c:
            n6.append((f, ln, " ".join(repr(c) for c in bad_c), " ".join(sql.split())[:90]))
        if UPDLOCK.search(sql):
            n5.append((f, ln, UPDLOCK.search(sql).group(0), " ".join(sql.split())[:90]))
        for t in tables_without_nolock(sql, fctes.get(f, ())):
            n1.append((f, ln, t, big(t), " ".join(sql.split())[:90]))
        mi = isnull_where(sql)
        if mi:
            n2.append((f, ln, mi.group(0)))
        if TEMP.search(sql):
            n3.append((f, ln, TEMP.search(sql).group(0)))
        if STAR.search(sql):
            n4.append((f, ln, " ".join(sql.split())[:90]))
        auth = bool(AUTH_DB_DIRS & set(Path(f).parts))
        for tbl, cols, has_where, dyn in write_where(sql):
            keys = AUTH_PK.get(tbl) if auth else pk.get(tbl)
            if not keys:
                continue
            miss = [k for k in keys if k not in cols]
            if not miss:
                continue
            row = (f, ln, tbl, nrows.get(tbl, 0), ",".join(miss), " ".join(sql.split())[:100])
            first = keys.index(miss[0])
            if dyn:
                w3.append(row)                       # WHERE 를 코드에서 만듦 → 손으로 확인
            elif first > 0 and all(k in miss for k in keys[first:]):
                w2.append(row)                       # 키 뒤쪽만 빠짐 → 앞쪽 키 범위만 잠금(여러 줄 한꺼번에 고치는 정상 경우)
            else:
                w1.append(row)                       # 앞·중간 키가 빠짐 → 범위가 넓어져 훑기·잠금 확대 위험
    s1, s2 = [], []
    srd_n = 0
    for n, sql in srd_sqls():
        srd_n += 1
        ts = tables_without_nolock(sql)
        if ts:
            s1.append((n, ",".join(sorted(set(ts))), max(big(t) for t in ts)))
        mi = isnull_where(sql)
        if mi:
            s2.append((n, mi.group(0)))

    md = ["# 잠금(LOCK)·쿼리 규칙 정적 점검 결과 (자동 생성 — docs/tools/lockaudit.py)", "",
          f"> Python SQL 문자열 {len(items)}개 · PB 양식 SQL {srd_n}개 · 기본 키는 시스템 카탈로그", ""]

    def table(title, head, rows):
        md.append(f"## {title} — {len(rows)}건")
        md.append("")
        if rows:
            md.append("| " + " | ".join(head) + " |")
            md.append("|" + "---|" * len(head))
            for r in rows:
                md.append("| " + " | ".join(str(x).replace("|", "\\|") for x in r) + " |")
        md.append("")
    table("N6 cp949 로 보낼 수 없는 글자가 든 SQL (그 조회 전체 실패)", ["파일", "줄", "글자", "SQL"], n6)
    table("N1 NOLOCK 없는 읽기 (Python)", ["파일", "줄", "테이블", "행 수", "SQL"], sorted(n1, key=lambda r: -r[3]))
    hd = ["파일", "줄", "테이블", "행 수", "빠진 키", "SQL"]
    table("W1 UPDATE/DELETE — 기본 키 앞·중간 칸이 빠짐 (훑기·잠금 확대 위험)", hd, sorted(w1, key=lambda r: -r[3]))
    table("W3 UPDATE/DELETE — WHERE 를 코드에서 만듦 (손으로 확인)", hd, sorted(w3, key=lambda r: -r[3]))
    table("W2 UPDATE/DELETE — 기본 키 뒤쪽만 빠짐 (한 묶음 여러 줄, 정상)", hd, sorted(w2, key=lambda r: -r[3]))
    table("N5 일부러 잠그는 읽기 (채번·잔액 — UPDLOCK/HOLDLOCK, 저장 트랜잭션 안에서만)", ["파일", "줄", "힌트", "SQL"], n5)
    table("N2 ISNULL(칸,'') 비교 — WHERE·ON (Python)", ["파일", "줄", "식"], n2)
    table("N3 임시 테이블", ["파일", "줄", "식"], n3)
    table("N4 SELECT *", ["파일", "줄", "SQL"], n4)
    table("참고: PB 양식 SQL NOLOCK 없는 테이블 (pbdw_db.retrieve 가 READ UNCOMMITTED 로 실행)", ["양식", "테이블", "최대 행 수"], sorted(s1, key=lambda r: -r[2]))
    table("참고: PB 양식 SQL ISNULL(칸,'') 비교 (PB 원본 그대로)", ["양식", "식"], s2)
    (ROOT / "docs/lock-audit.md").write_text("\n".join(md), encoding="utf-8")
    print(f"Python SQL {len(items)} · N6 {len(n6)} · N1 {len(n1)} · N5 {len(n5)} · W1 {len(w1)} · W3 {len(w3)} · W2 {len(w2)} · N2 {len(n2)} · N3 {len(n3)} · N4 {len(n4)} · "
          f"PB 양식 {srd_n} (NOLOCK 없음 {len(s1)}, ISNULL {len(s2)}) → docs/lock-audit.md")


if __name__ == "__main__":
    main()
