"""
srd_parser.py  –  PowerBuilder DataWindow 원본(.srd) 해석기  [CCSFG 공통]

PB 양식 화면(영업일보 등)을 PB 와 같은 배치로 웹에 그리기 위해 SRD 를 읽어 JSON 사양으로 바꾼다.
  - 밴드(header/detail/summary/footer/group header·trailer) 높이
  - 객체(text/column/compute/line/rectangle/report) 위치·크기·글꼴·정렬·서식·조건식(~t)
  - table 컬럼 정의(이름·타입·dbname), retrieve SQL, arguments, sort, group, sparse
SRD 파일은 backend/pbdw/srd/ 에 UTF-8 로 둔다 (원본: C:\\CUBE\\CUBE-C-SFG\\export\\<pbl>\\*.srd, UTF-16 LE
 → docs/tools/sync_pb_srd.py 로 복사). 수정은 PB 원본에서 하고 다시 복사한다.
운영 서버에는 .srd(PB 원본)를 두지 않는다 — sync_pb_srd.py 가 만드는 srd_bundle.py(해석 결과 묶음)로 동작 (아래 build_bundle).

사용: pbdw/pbdw_db.py, pbdw/pbdw_router.py (영업일보 business/bsn_freeform_*)
"""

import os
import re
from functools import lru_cache

SRD_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "srd")

_NAME_RE = re.compile(r"[A-Za-z_][\w.]*")


class _Reader:
    """SRD 문법: name[ [n] ]( key=value ... ) 문장의 나열. 값은 "문자열"(~ 이스케이프) / (목록) / 그대로 토큰"""

    def __init__(self, text: str):
        self.s = text
        self.i = 0

    def _ws(self):
        s, n = self.s, len(self.s)
        while self.i < n and s[self.i] in " \t\r\n":
            self.i += 1

    def _string(self) -> str:
        s, n = self.s, len(self.s)
        self.i += 1  # opening "
        out = []
        while self.i < n:
            c = s[self.i]
            if c == "~" and self.i + 1 < n:
                nx = s[self.i + 1]
                out.append({"t": "\t", "r": "\r", "n": "\n", '"': '"', "'": "'", "~": "~"}.get(nx, nx))
                self.i += 2
                continue
            if c == '"':
                self.i += 1
                break
            out.append(c)
            self.i += 1
        return "".join(out)

    def _bare(self) -> str:
        """괄호가 짝을 이루는 동안은 계속 읽는다 (예: char(10), decimal(2))"""
        s, n = self.s, len(self.s)
        st = self.i
        depth = 0
        while self.i < n:
            c = s[self.i]
            if c == "(":
                depth += 1
            elif c == ")":
                if depth == 0:
                    break
                depth -= 1
            elif c in " \t\r\n" and depth == 0:
                break
            self.i += 1
        return s[st:self.i]

    def value(self):
        self._ws()
        c = self.s[self.i]
        if c == '"':
            return self._string()
        if c == "(":
            return self.group()
        return self._bare()

    def group(self) -> list:
        """( item item ... ) → [(key|None, value), ...]"""
        self.i += 1
        items = []
        while True:
            self._ws()
            if self.i >= len(self.s):
                break
            c = self.s[self.i]
            if c == ")":
                self.i += 1
                break
            if c == ",":
                self.i += 1
                continue
            m = _NAME_RE.match(self.s, self.i)
            if m:
                j = m.end()
                k = j
                while k < len(self.s) and self.s[k] in " \t":
                    k += 1
                if k < len(self.s) and self.s[k] == "=":
                    self.i = k + 1
                    items.append((m.group(0), self.value()))
                    continue
            items.append((None, self.value()))
        return items

    def statements(self):
        s = self.s
        while True:
            self._ws()
            if self.i >= len(s):
                return
            m = re.compile(r"([A-Za-z_][\w.]*)(\[(\d+)\])?\s*\(").match(s, self.i)
            if not m:
                # 헤더 주석·release 등 한 줄 건너뜀
                nl = s.find("\n", self.i)
                self.i = len(s) if nl < 0 else nl + 1
                continue
            name = m.group(1) + (f"[{m.group(3)}]" if m.group(2) else "")
            self.i = m.end() - 1
            yield name, self.group()


def _kv(items) -> dict:
    d = {}
    for k, v in items:
        if k is not None:
            d[k] = v
    return d


def _num(v, default=0):
    try:
        return int(str(v).split("~t")[0].strip().strip('"'))
    except (TypeError, ValueError):
        return default


def _attr(v):
    """"기본값~t식" 형태면 {'v': 기본값, 'e': 식} 으로"""
    if isinstance(v, str) and "\t" in v:
        dv, ex = v.split("\t", 1)
        if not ex.strip():   # [2026-10-23] 값 끝에 탭만 붙은 경우(예: d_suser_dtl_rtv 첨부파일 식) — 식이 아니라 값 그대로
            return dv
        return {"v": dv.strip(), "e": ex}
    return v


_OBJ_KEEP = {
    "band", "alignment", "text", "border", "color", "x", "y", "height", "width", "format", "name", "visible",
    "expression", "x1", "y1", "x2", "y2", "dataobject", "nest_arguments", "height.autosize", "slideup", "slideleft",
    "font.face", "font.height", "font.weight", "font.underline", "font.italic", "background.mode", "background.color",
    "pen.style", "pen.width", "pen.color", "brush.hatch", "brush.color", "id", "edit.style", "edit.codetable",
    "values", "dddw.name", "dddw.displaycolumn", "dddw.datacolumn", "ddlb.limit", "checkbox.on", "checkbox.off",
    "checkbox.text", "edit.displayonly", "tabsequence", "crosstab.repeat", "edit.limit", "trail_footer",
    "row_in_detail",   # [2026-12-10] N-Up(한 detail 에 여러 줄) — 이 칸이 detail 의 몇 번째 줄인지(1부터). 예: 영업일보 CC 기본 일보 2단 표
    "editmask.mask",   # [CCSFG 2026-11-12] 글자 칸 표시 마스크 (예: 시간대 등록 시작 시간 char(6) '##:##:##') — pbFormat.pbEditMask
}


@lru_cache(maxsize=256)
def load_spec(dw_name: str) -> dict:
    """SRD → 사양(dict). 파일 이름은 DataWindow 이름(대소문자 무시).
    [CCSFG] .srd 파일이 있으면(개발 PC) 그 파일을, 없으면(운영 서버 — PB 원본 파일을 두지 않음) srd_bundle.py 를 읽는다."""
    path = _find_file(dw_name)
    if path is None:
        b = _bundle().get(dw_name.lower())
        if b is None:
            raise FileNotFoundError(f"SRD 없음: {dw_name}")
        return {**b, "name": dw_name}
    with open(path, encoding="utf-8") as f:
        return _parse(f.read(), dw_name)


def _parse(text: str, dw_name: str) -> dict:
    seen_cols = {}   # [2026-12-17] 같은 이름 칸 번호 (아래 column 설명)
    spec = {"name": dw_name, "bands": {}, "groups": [], "columns": [], "objects": [], "args": [],
            "retrieve": "", "sort": "", "units": 0, "processing": 0, "sparse": [], "update": ""}
    for name, items in _Reader(text).statements():
        kv = _kv(items)
        if name == "datawindow":
            spec["units"] = _num(kv.get("units"), 0)
            spec["processing"] = _num(kv.get("processing"), 0)
            spec["color"] = kv.get("color")
        elif name in ("header", "detail", "summary", "footer") or re.match(r"header\[\d+\]", name):
            spec["bands"][name] = {"height": _num(kv.get("height")), "color": kv.get("color")}
        elif name == "table":
            for k, v in items:
                if k == "column" and isinstance(v, list):
                    c = _kv(v)
                    # [2026-12-17 신화푸드 회신] 같은 이름 칸이 둘이면(예: shop_id = 매장명, 뒤의 shop_id = 매장 코드) 뒤의 칸 값이
                    #   앞 칸을 덮어써 '가입 매장'에 코드가 나왔다 → 둘째부터 PB 처럼 이름_1, 이름_2
                    nm = c.get("name", "").lower()
                    n = seen_cols.get(nm, 0)
                    seen_cols[nm] = n + 1
                    if n:
                        nm = f"{nm}_{n}"
                    spec["columns"].append({"name": nm, "type": c.get("type", ""),
                                            "dbname": c.get("dbname", ""), "values": c.get("values"),
                                            "update": c.get("update") == "yes", "key": c.get("key") == "yes",
                                            "initial": c.get("initial")})
                elif k == "retrieve":
                    spec["retrieve"] = v
                elif k == "update":
                    spec["update"] = v
                elif k == "sort":
                    spec["sort"] = v
                elif k == "arguments" and isinstance(v, list):
                    for _, a in v:
                        if isinstance(a, list) and a:
                            spec["args"].append({"name": str(a[0][1]).lower(),
                                                 "type": str(a[1][1]) if len(a) > 1 else "string"})
        elif name == "group":
            by = kv.get("by")
            cols = [str(x[1]).strip('"').lower() for x in by] if isinstance(by, list) else []
            spec["groups"].append({"level": _num(kv.get("level")), "by": cols,
                                   "header": _num(kv.get("header.height")), "trailer": _num(kv.get("trailer.height")),
                                   "newpage": kv.get("newpage") == "yes",
                                   "trailerColor": kv.get("trailer.color")})   # [2026-12-10] 글자 없는 꼬리 = 구분 띠 색 (인건비 분석 노란 선)
        elif name == "sparse":
            spec["sparse"] = [n.lower() for n in str(kv.get("names", "")).split("\t") if n]
        elif name in ("text", "column", "compute", "line", "rectangle", "report", "roundrectangle", "ellipse"):
            o = {"type": name}
            for k, v in kv.items():
                if k in _OBJ_KEEP:
                    o[k] = _attr(v) if not isinstance(v, list) else v
            if name == "report" and isinstance(kv.get("nest_arguments"), list):
                o["nest_arguments"] = [str(a[0][1]).strip().lower() for _, a in kv["nest_arguments"]
                                       if isinstance(a, list) and a]
            if "name" in o and isinstance(o["name"], str):
                o["name"] = o["name"].lower()
            if name == "column" and "id" in o:
                idx = _num(o["id"]) - 1
                if 0 <= idx < len(spec["columns"]):
                    o["column"] = spec["columns"][idx]["name"]
            spec["objects"].append(o)
        elif name == "graph":
            # [2026-10-22] PB 그래프 — 위치·크기·종류(graphtype: 1 영역·2~6 가로막대·7~11 세로막대(10·11 누적)·12 선·13·17 원)
            #   와 자료 연결(series 계열 · category 항목 · values 값 — 칸 이름 또는 식). 그리기는 frontend/src/pbdw/PbGraph.jsx
            o = {"type": "graph"}
            for k in ("band", "x", "y", "width", "height", "name", "visible", "graphtype", "series", "category",
                      "values", "title", "legend", "slideup", "category.label", "values.label", "values.autoscale",
                      "values.minimumvalue", "values.maximumvalue", "values.majordivisions", "values.majorgridline",
                      "category.sort", "series.sort"):
                if k in kv:
                    o[k] = _attr(kv[k]) if not isinstance(kv[k], list) else kv[k]
            if isinstance(o.get("name"), str):
                o["name"] = o["name"].lower()
            for k in ("series", "category", "values"):
                if isinstance(o.get(k), str):
                    o[k] = o[k].strip().strip('"').lower()
            spec["objects"].append(o)
    return spec


def _srd_files() -> list:
    """srd 폴더의 .srd 파일 이름 목록 (폴더가 없으면 [] — 운영 서버)"""
    try:
        return sorted(fn for fn in os.listdir(SRD_DIR) if fn.lower().endswith(".srd"))
    except FileNotFoundError:
        return []


def _find_file(dw_name: str):
    want = dw_name.lower() + ".srd"
    for fn in _srd_files():
        if fn.lower() == want:
            return os.path.join(SRD_DIR, fn)
    return None


def exists(dw_name: str) -> bool:
    return _find_file(dw_name) is not None or dw_name.lower() in _bundle()


# ── [CCSFG 2026-10-16] 운영 서버에 PB 원본(.srd)을 두지 않기 위한 묶음 ─────────────────────
#  개발 PC: backend/pbdw/srd/*.srd (PB 원본 복사본) → build_bundle() → backend/pbdw/srd_bundle.py (해석 결과를 압축한 .py)
#  운영 서버: 배포 스크립트가 *.py 만 복사하므로 .srd 는 올라가지 않고 srd_bundle.py 로 동작 (사용자 지시: PB 원본 파일만 없으면 됨)
#  묶음은 docs/tools/sync_pb_srd.py 가 복사 후 자동으로 다시 만든다. 손으로: python -c "from pbdw.srd_parser import build_bundle; build_bundle()"
BUNDLE_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "srd_bundle.py")


def _source_hash(files=None) -> str:
    import hashlib
    h = hashlib.sha256()
    for fn in (files if files is not None else _srd_files()):
        h.update(fn.lower().encode("utf-8"))
        with open(os.path.join(SRD_DIR, fn), "rb") as f:
            h.update(f.read())
    return h.hexdigest()


@lru_cache(maxsize=1)
def _bundle() -> dict:
    try:
        from pbdw import srd_bundle
    except ImportError:
        return {}
    import base64
    import json
    import zlib
    return json.loads(zlib.decompress(base64.b64decode("".join(srd_bundle.DATA))).decode("utf-8"))


def build_bundle() -> int:
    """srd 폴더의 .srd 전부를 해석해 srd_bundle.py 로 저장. 반환: 양식 수"""
    import base64
    import json
    import zlib
    files = _srd_files()
    specs = {}
    for fn in files:
        with open(os.path.join(SRD_DIR, fn), encoding="utf-8") as f:
            specs[fn[:-4].lower()] = _parse(f.read(), fn[:-4])
    raw = base64.b64encode(zlib.compress(json.dumps(specs, ensure_ascii=False).encode("utf-8"), 9)).decode("ascii")
    lines = [raw[i:i + 100] for i in range(0, len(raw), 100)]
    with open(BUNDLE_PATH, "w", encoding="utf-8", newline="\n") as f:
        f.write('"""srd_bundle.py — [CCSFG] 자동 생성 파일, 손으로 고치지 않는다.\n'
                "PB DataWindow 원본(backend/pbdw/srd/*.srd)을 해석한 결과(zlib+base64 JSON). 운영 서버에는 .srd 대신 이 파일이 배포된다.\n"
                'docs/tools/sync_pb_srd.py 실행 시 다시 만들어진다 (pbdw/srd_parser.build_bundle)."""\n\n')
        f.write(f"SOURCE_HASH = {_source_hash(files)!r}\nCOUNT = {len(specs)}\nDATA = (\n")
        f.write("".join(f"    {ln!r}\n" for ln in lines))
        f.write(")\n")
    _bundle.cache_clear()
    return len(specs)


def bundle_stale() -> bool:
    """개발 PC 에서 .srd 와 묶음이 다른지 (운영 서버처럼 .srd 가 없으면 False)"""
    files = _srd_files()
    if not files:
        return False
    try:
        from pbdw import srd_bundle
        return srd_bundle.SOURCE_HASH != _source_hash(files)
    except ImportError:
        return True


try:
    if bundle_stale():
        print("[pbdw] ⚠ srd_bundle.py 가 backend/pbdw/srd/*.srd 와 다릅니다 — 운영 배포 전 "
              "docs/tools/sync_pb_srd.py --bundle 로 다시 만드세요.")
except Exception:
    pass
