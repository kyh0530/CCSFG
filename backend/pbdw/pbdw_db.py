"""
pbdw_db.py  –  PB DataWindow 조회 실행기  [CCSFG 공통]

SRD 의 retrieve SQL 을 그대로(PB 원본 조건·부하) 실행하고, 하위 양식(report 객체)까지 한 번에 가져온다.
  - :인자 → ? 바인딩 (문자열 리터럴·주석 안은 건드리지 않음). datetime 인자는 날짜 객체로 넘긴다.
  - PB SQL 의 // 주석 제거 (PB 는 DB 로 보내기 전에 지운다 — SQL Server 에서는 문법 오류)
  - 결과 컬럼은 PB 와 같이 '순서'로 table 컬럼에 대응
  - 하위 양식 nest_arguments 는 모두 부모의 조회 인자 이름 → 같은 인자 값으로 1회 실행 (캐시)
  - 부하가 큰 원본 SQL 은 화면 모듈이 OVERRIDE_SQL 로 바꿔 끼운다 (결과 동일, 사유 주석 필수)
프론트는 SQL 을 보내지 않는다. 실행할 DataWindow 이름은 화면 모듈의 허용 목록에서만 고른다.

사용: business/bsn_freeform_db.py (영업일보)
"""

import re
from datetime import date, datetime
from decimal import Decimal

import pyodbc

from pbdw.srd_parser import load_spec

# 화면 모듈이 등록: {dw 이름(소문자): SQL(:인자 그대로)} — 원본 SQL 대신 실행
OVERRIDE_SQL: dict = {}


def _strip_comments(sql: str) -> str:
    """// 와 -- 주석 제거 (작은따옴표 문자열 안은 유지)"""
    out, i, n, q = [], 0, len(sql), False
    while i < n:
        c = sql[i]
        if c == "'":
            q = not q
            out.append(c)
            i += 1
            continue
        if not q and (sql.startswith("//", i) or sql.startswith("--", i)):
            j = sql.find("\n", i)
            i = n if j < 0 else j
            continue
        out.append(c)
        i += 1
    return "".join(out)


def prepare(sql: str, arg_names: list) -> tuple:
    """:인자 → ? 로 바꾸고 바인딩 순서(인자 이름 목록)를 돌려준다"""
    sql = _strip_comments(sql)
    names = {a.lower() for a in arg_names}
    order, out, i, n, q = [], [], 0, len(sql), False
    while i < n:
        c = sql[i]
        if c == "'":
            q = not q
        if not q and c == ":":
            m = re.match(r":\s*([A-Za-z_]\w*)", sql[i:])
            if m and m.group(1).lower() in names:
                order.append(m.group(1).lower())
                out.append("?")
                i += m.end()
                continue
        out.append(c)
        i += 1
    return "".join(out), order


def _conv_arg(v, typ: str):
    if v is None:
        return None
    if typ.startswith("date"):
        if isinstance(v, (date, datetime)):
            return v if isinstance(v, datetime) else datetime(v.year, v.month, v.day)
        s = str(v)[:10]
        return datetime(int(s[:4]), int(s[5:7]), int(s[8:10])) if s else None
    if typ in ("number", "long", "decimal", "real", "int", "integer"):
        return v
    return str(v)


def _conv_val(v):
    if isinstance(v, Decimal):
        return int(v) if v == int(v) else float(v)
    if hasattr(v, "isoformat"):
        return v.isoformat()
    return v


# PB 의 매장 조건 'X.shop_id = CASE ISNULL(:shop_id, 'ALL') WHEN 'ALL' THEN X.shop_id ELSE :shop_id END'
# (CASE WHEN ISNULL(:shop_id,'ALL') = 'ALL' / CASE WHEN :shop_id = 'ALL' / CASE :shop_id WHEN 'ALL' … THEN 매장컬럼 ELSE :shop_id END 모두) — 매장 전체면 원장을 날짜로 바로 못 찾고,
# 바인딩 값으로는 매장을 골라도 계획이 나빠질 수 있다 → 'X.shop_id IN (매장 목록)' 으로 바꿔 (SHOP_ID, BSN_DT) 탐색 (CLAUDE.md §22)
_SHOP_CASE = re.compile(
    r"([\w.]+)\s*=\s*CASE\s+(?:"
    r"ISNULL\(\s*:\s*shop_id\s*,\s*'ALL'\s*\)\s+WHEN\s+'ALL'"          # CASE ISNULL(:shop_id,'ALL') WHEN 'ALL'
    r"|WHEN\s+ISNULL\(\s*:\s*shop_id\s*,\s*'ALL'\s*\)\s*=\s*'ALL'"      # CASE WHEN ISNULL(:shop_id,'ALL') = 'ALL'
    r"|WHEN\s+:\s*shop_id\s*=\s*'ALL'"                                  # CASE WHEN :shop_id = 'ALL'
    r"|:\s*shop_id\s+WHEN\s+'ALL'"                                      # CASE :shop_id WHEN 'ALL'
    r")\s+THEN\s+[\w.]+\s+ELSE\s+(?::\s*shop_id|ISNULL\(\s*:\s*shop_id\s*,\s*'ALL'\s*\))\s+END",   # THEN 매장 컬럼 ELSE :shop_id / ISNULL(:shop_id,'ALL') END
    re.I)


def apply_shop_seek(sql: str, shop_ids: list) -> tuple:
    """PB 매장 CASE 조건 → IN (:_shop_0, …). 반환 (sql, 추가 인자 dict, 찾은 CASE 개수)
    [2026-10-21] 원장류·SHOP 테이블의 매장 칸만 바꾼다 — 기초 정보·고객 표는 브랜드 공통 행을 shop_id='ALL' 로 둘 수 있어
    매장 목록으로 바꾸면 그 행이 빠진다 (판별: common_db._alias_tables · _SEEK_TABLES, apply_shop_seek_sql 과 같은 규칙)"""
    from common_db import _SEEK_TABLES, _alias_tables
    extra = {f"_shop_{i}": v for i, v in enumerate(shop_ids)}
    marks = ", ".join(f":{k}" for k in extra) or "NULL"
    aliases = _alias_tables(sql)
    found = [0]

    def sub(m):
        found[0] += 1
        col = m.group(1)
        q = col.rsplit(".", 1)[0].upper() if "." in col else ""
        tbl = aliases.get(q) if q else (next(iter(set(aliases.values()))) if len(set(aliases.values())) == 1 else None)
        if not tbl or not _SEEK_TABLES.match(tbl):
            return m.group(0)
        return f"{col} IN ({marks})"
    new = _SHOP_CASE.sub(sub, sql)
    return new, extra, found[0]


def seek_shops_for(conn, dw: str, h_id: str, s_id: str, shop_id: str):
    """[2026-10-21] retrieve(seek_shops=) 에 넘길 매장 목록 — 양식에 PB 매장 CASE 가 없거나 브랜드가 비어 'ALL' 이면 None(바꾸지 않음)"""
    from common_db import shop_ids_or_none
    sql = OVERRIDE_SQL.get(dw.lower()) or load_spec(dw).get("retrieve") or ""
    if not _SHOP_CASE.search(sql):
        return None
    return shop_ids_or_none(conn, h_id, s_id, shop_id)


# [2026-10-22 성능] 값이 정해지면 같은 뜻의 단순 조건으로 — 'X.s_id = CASE ISNULL(:s_id,'') WHEN '' THEN X.s_id ELSE … END'
# (브랜드를 골랐으면 X.s_id = :s_id 와 같다), 매장 CASE 도 한 매장이면 X.shop_id = :shop_id 와 같다.
# 값을 바인딩하면 SQL Server 가 CASE 를 미리 풀지 못해 인덱스를 본사까지만 쓰므로(docs/perf-audit.md) 실행 전에 바꾼다.
# 브랜드 빈값·매장 'ALL' 이면 그대로 둔다(그때는 뜻이 다름 — 매장 'ALL' 은 seek_shops 가 원장류만 따로 처리).
_SID_CASE = re.compile(
    r"([\w.]+)\s*=\s*CASE\s+(?:ISNULL\(\s*:\s*s_id\s*,\s*''\s*\)\s+WHEN\s+''|:\s*s_id\s+WHEN\s+''"
    r"|WHEN\s+ISNULL\(\s*:\s*s_id\s*,\s*''\s*\)\s*=\s*'')"                       # CASE WHEN ISNULL(:s_id,'') = '' (영업 목표)
    r"\s+THEN\s+[\w.]+\s+ELSE\s+(?::\s*s_id|ISNULL\(\s*:\s*s_id\s*,\s*''\s*\))\s+END",
    re.I)


def simplify_case(sql: str, args: dict) -> str:
    s_id = str(args.get("s_id") or "").strip()
    shop = str(args.get("shop_id") or "").strip()
    if s_id:
        sql = _SID_CASE.sub(lambda m: f"{m.group(1)} = :s_id", sql)
    if shop and shop != "ALL" and "," not in shop:
        sql = _SHOP_CASE.sub(lambda m: f"{m.group(1)} = :shop_id", sql)
    return sql


def retrieve(conn: pyodbc.Connection, dw: str, args: dict, seek_shops: list = None, by_name: bool = False,
             sql: str = None, arg_types: dict = None) -> list:
    """DataWindow 1개 조회 → 행 목록(dict, 키 = table 컬럼 이름)
    seek_shops: 매장 ID 목록을 주면 PB 매장 CASE 조건을 IN 목록으로 바꿔 실행(apply_shop_seek). 조건이 없으면 오류.
    by_name: True 면 키 = SQL 결과 칸 이름(소문자). 교차표(processing=4)는 SRD table 칸이 펼친 뒤 모양이라 SQL 결과와 순서·개수가 달라 이것을 쓴다
             (사용: business/customer_shop_tick_rtv_db.py 월별 내역)"""
    spec = load_spec(dw)
    sql = sql or OVERRIDE_SQL.get(dw.lower()) or spec["retrieve"]   # sql: 호출마다 다른 SQL(조건별 변형 — 예: business/suser_dtl_rtv_db.py)
    if not sql:
        return []  # external DataWindow — 값은 화면 스크립트가 채운다
    types = {a["name"]: a["type"] for a in spec["args"]}
    if arg_types:   # [2026-11-26] sql 에 PB 양식에 없는 :인자를 덧붙일 때 (PB 창이 SetSQLSelect 로 WHERE 를 붙이는 양식 — 예: business/bsn_mst_term_pb_db.py)
        types = {**types, **arg_types}
    sql = simplify_case(sql, args)   # 브랜드·한 매장이 정해졌으면 CASE → 같음 조건 (먼저 — 아래 매장 목록 치환과 겹치지 않음)
    if seek_shops is not None and _SHOP_CASE.search(sql):
        sql, extra, n = apply_shop_seek(sql, seek_shops)
        if not n:
            raise ValueError(f"{dw}: 매장 CASE 조건을 찾지 못함 — seek_shops 를 쓸 수 없는 DataWindow")
        args = {**args, **extra}
        types = {**types, **{k: "string" for k in extra}}
    q, order = prepare(sql, list(types))
    params = [_conv_arg(args.get(nm), types.get(nm, "string")) for nm in order]
    cur = conn.cursor()
    # [CCSFG 2026-11-16 잠금 점검] PB 원본 SQL 에는 WITH(NOLOCK) 이 빠진 테이블이 있다(예: d_unierp_if_no1 의 GOODS — docs/lock-audit.md).
    # PB SQL 은 그대로 두고 이 조회만 READ UNCOMMITTED(= 모든 테이블 NOLOCK 과 같음)로 실행한 뒤 원래 수준으로 되돌린다.
    cur.execute("SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED")
    try:
        cur.execute(q, params)
        if by_name and cur.description is None:
            return []
        cols = [d[0].lower() for d in cur.description] if by_name else [c["name"] for c in spec["columns"]]
        rows = []
        for r in cur.fetchall():
            rows.append({cols[i] if i < len(cols) else f"col{i + 1}": _conv_val(v) for i, v in enumerate(r)})
        return rows
    finally:
        try:
            cur.execute("SET TRANSACTION ISOLATION LEVEL READ COMMITTED")
        except Exception:   # 연결이 끊긴 경우 — 풀이 다음에 새 연결로 바꾼다
            pass


def build_report(conn: pyodbc.Connection, dw: str, args: dict, _cache=None, nested_dw: dict = None) -> dict:
    """양식 + 하위 양식 전체 조회. 반환: {dw, rows, nested: {객체이름: report}}
    nested_dw: {하위 양식 객체 이름: DataWindow} — PB 스크립트가 dw.Object.dw_1.DataObject = '…' 로 바꾼 경우
               (반환 nested[객체].dw 가 바뀐 이름이라 PbReport 가 그 사양으로 그린다. 예: business/bsn_target_cret_db.py)"""
    cache = {} if _cache is None else _cache
    spec = load_spec(dw)
    rows = retrieve(conn, dw, args)
    nested = {}
    for o in spec["objects"]:
        if o["type"] != "report" or not o.get("dataobject"):
            continue
        sub = (nested_dw or {}).get(o["name"]) or o["dataobject"]
        sub_spec = load_spec(sub)
        names = o.get("nest_arguments") or []
        sub_args = {}
        for i, a in enumerate(sub_spec["args"]):
            src = names[i] if i < len(names) else a["name"]
            sub_args[a["name"]] = args.get(src)
        key = (sub.lower(), tuple(sorted((k, str(v)) for k, v in sub_args.items())))
        if key not in cache:
            cache[key] = build_report(conn, sub, sub_args, cache)
        nested[o["name"]] = cache[key]
    return {"dw": spec["name"], "args": {k: (v.isoformat()[:10] if hasattr(v, "isoformat") else v)
                                         for k, v in args.items()}, "rows": rows, "nested": nested}


def visible_columns(dw: str, band: str = "detail", extra=()) -> set:
    """[CCSFG] 화면에 보이는 칸(그 밴드의 visible column) + 정렬 키 + 보이는 계산식이 참조하는 칸 + extra
    — 응답에서 이 밖의 칸을 뺄 때 (개인정보 화면: 숨은 주민·계좌·주소 칸 제외). band=None 이면 모든 밴드.
    계산식(예: IF(cs_shop_tick_amt < 0, …))이 숨은 칸을 쓰면 그 칸도 보내야 화면 계산이 맞는다.
    사용: business/customer_*_rtv_db.py"""
    spec = load_spec(dw)
    col_names = {c["name"] for c in spec["columns"]}
    cols = {(o.get("column") or o.get("name")) for o in spec["objects"]
            if o.get("type") == "column" and (band is None or o.get("band") == band) and str(o.get("visible", "1")) != "0"}
    for o in spec["objects"]:
        if o.get("type") == "compute" and str(o.get("visible", "1")) != "0":
            for tok in re.findall(r"[A-Za-z_][\w]*", str(o.get("expression") or "")):
                if tok.lower() in col_names:
                    cols.add(tok.lower())
    for part in (spec.get("sort") or "").split():
        if part not in ("A", "D"):
            cols.add(part.lower())
    cols.update(extra)
    return cols


def public_spec(dw: str) -> dict:
    """프론트용 배치 사양 — SQL·update 정보는 빼고 보낸다"""
    s = dict(load_spec(dw))
    s.pop("retrieve", None)
    s.pop("update", None)
    s["subs"] = sorted({o["dataobject"].lower() for o in s["objects"] if o["type"] == "report" and o.get("dataobject")})
    return s


def _ct_part(v):
    """교차표 열 키 한 칸 → 정렬 가능한 값 (숫자면 숫자 순, 아니면 글자 순, 숫자가 먼저)"""
    if v is None or v == "":
        return (0, 0.0, "")
    try:
        return (0, float(v), "")
    except (TypeError, ValueError):
        return (1, 0.0, str(v))


def crosstab(src: list, rows: list, cols: list, value, row_sort=None) -> dict:
    """[2026-10-23] PB 교차표(processing=4) 펼치기 — retrieve(by_name=True) 결과를 화면 표 모양으로.
    rows: 행 키 칸들(예: ['shop_nm', 'bsn_dt']), cols: 열 키 칸들(PB columns = "정렬칸, 이름칸" — 마지막 칸이 열 제목),
    value: 더할 칸(PB values = "sum(값 for crosstab)"). 같은 열 키 두 줄은 더한다. 행 합계 = '_total'(PB crosstabsum(1)).
    반환 {"cats": [{"key": "c0", "nm": 열 제목}], "rows": [{행 키…, c0…, _total}]}
    value 를 목록으로 주면(값 여러 개) 칸 = f"c{i}_{값}", 행 합계 = f"_total_{값}" (사용: bsnManagement/bsn_mst_shop_term_db.py 시간대 매출)
    사용: business/stt_bsn_gd_db.py(일자별 분류 분석). 기존 화면별 펼치기(sorder_bsn_mst_mix·customer_shop_tick·card_loan_compare·
    stt_bsn_mst_shop_day)는 아직 각자 코드 — 고칠 때 이것으로 합친다(CLAUDE.md §4)."""
    def ckey(r):
        return tuple(_ct_part(r.get(c)) for c in cols[:-1]) + ((1, 0.0, str(r.get(cols[-1]) or "")),)

    keys = sorted({ckey(r) for r in src})
    idx = {k: i for i, k in enumerate(keys)}
    multi = isinstance(value, (list, tuple))
    vals = list(value) if multi else [value]
    out = {}
    for r in src:
        rk = tuple(r.get(c) for c in rows)
        row = out.setdefault(rk, {**{c: r.get(c) for c in rows},
                                  **({f"_total_{v}": 0.0 for v in vals} if multi else {"_total": 0.0})})
        i = idx[ckey(r)]
        for vn in vals:
            try:
                v = float(r.get(vn))
            except (TypeError, ValueError):
                continue
            k, tk = (f"c{i}_{vn}", f"_total_{vn}") if multi else (f"c{i}", "_total")
            row[k] = (row.get(k) or 0) + v
            row[tk] += v
    result = list(out.values())
    result.sort(key=row_sort or (lambda x: tuple(str(x.get(c) or "") for c in rows)))
    return {"cats": [{"key": f"c{i}", "nm": k[-1][2]} for i, k in enumerate(keys)], "rows": result}
