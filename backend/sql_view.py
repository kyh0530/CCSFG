"""
sql_view.py  –  [CCSFG] 화면 오른쪽 버튼 [SQL 보기] — CC 계정 전용 조회 SQL 기록·열람 (2026-10-16 사용자 지시)

동작
  - common_db.get_db() 가 요청마다 start_recording(request) 를 부른다.
    아이디가 정확히 'CC'·'CCSFG' 인 CC 계정(common_db.is_cc_owner, 2026-10-16 사용자 지시) + GET 요청일 때만 기록기를 돌려주고, 그 외는 None (연결을 감싸지 않음 → 일반 계정은 영향 없음).
  - 기록기는 연결·커서를 얇게 감싸 execute 의 SQL·값·실행 시간을 모은다. 조회문(SELECT / WITH … SELECT)만 남긴다 — 저장 SQL 은 보여주지 않음(사용자 지시).
  - 요청이 끝나면 서버 메모리에만 보관(DB·파일에 쓰지 않음, 서버 재시작 시 사라짐).
    화면마다 '마지막 조회 1번'만 남긴다(2026-10-16 사용자 지시 — 이전 기록 불필요). 조회 버튼 한 번에 API 를 여러 개 부르는 화면이 있어
    시작 시각이 2초 안인 요청은 같은 조회로 묶고, 그보다 새 요청이 오면 그 화면의 이전 기록을 버린다.
  - 화면 구분: 프론트가 아이디 CC·CCSFG 일 때만 보내는 X-Screen-Id 헤더(지금 열린 메뉴 ID, frontend/src/sqlView.js).
  - GET /api/sql-view/recent?screen= : 아이디 CC·CCSFG 본인 기록만 (그 외 403)
사용: common_db.get_db, main.py(라우터 등록), 프론트 frontend/src/SqlViewDialog.jsx

[2026-10-21] 느린 조회 기록 (개발 서버 전용, 사용자 지시 '조회 오래 걸리는 쿼리 전수 조사')
  .env WEBCC_SQL_TIMING=Y 일 때만 모든 계정의 GET 요청을 같은 기록기로 재고, 요청 전체가 WEBCC_SQL_TIMING_MS(기본 1000) 이상이면
  backend/logs/sql_timing.jsonl 에 한 줄 추가: 시각·API·SQL(? 그대로)·값(한글이 든 값은 * — 이름 검색어 등)·실행/받기 시간.
  운영 서버는 키가 없으므로 꺼짐(감싸지 않음). [SQL 보기] 화면 기록은 지금처럼 CC·CCSFG 만.
예외: get_pool_conn(스레드 작업·AI)은 기록하지 않는다.
"""

import datetime as _dt
import json
import os
import re
import threading
import time
from collections import OrderedDict
from decimal import Decimal
from urllib.parse import unquote

from fastapi import APIRouter, HTTPException, Query, Request

_SCREENS = 30         # 사용자별 보관 화면 수 (화면마다 마지막 조회 1번)
_BATCH_SEC = 2.0      # 이 시간 안에 시작한 요청 = 같은 조회(병렬 호출)
_MAX_SQL = 60000      # SQL 한 문장 보관 최대 길이
_lock = threading.Lock()
_store: dict = {}     # username → OrderedDict[screen → {'t0': 시작 시각, 'reqs': [요청…]}]
_seq = 0


# ── 조회문 판별 ──────────────────────────────────────────
_COMMENT = re.compile(r"--[^\n]*|/\*.*?\*/", re.S)
_DML = re.compile(r"\b(INSERT|UPDATE|DELETE|MERGE|TRUNCATE|DROP|ALTER|CREATE|EXEC|EXECUTE)\b", re.I)


def _is_select(sql: str) -> bool:
    s = _COMMENT.sub(" ", sql or "").strip().upper()
    if s.startswith("SELECT"):
        return not re.search(r"\bINTO\b", s.split(" FROM ", 1)[0])      # SELECT … INTO 제외
    if s.startswith("WITH"):
        return not _DML.search(s)
    return False


# ── 값 채운 SQL (SSMS 에 붙여 바로 실행할 수 있게) ─────────
def _lit(v) -> str:
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, (int, float, Decimal)):
        return str(v)
    if isinstance(v, _dt.datetime):
        return "'" + v.strftime("%Y-%m-%d %H:%M:%S") + "'"
    if isinstance(v, _dt.date):
        return "'" + v.isoformat() + "'"
    if isinstance(v, (bytes, bytearray)):
        return "0x" + bytes(v).hex()
    return "N'" + str(v).replace("'", "''") + "'"


def _fill(sql: str, params: list) -> str:
    """? 자리에 값을 넣는다 — 문자열·주석 안의 ? 는 건너뜀"""
    out, i, k, n = [], 0, 0, len(sql)
    while i < n:
        ch = sql[i]
        if ch == "'":
            j = i + 1
            while j < n:
                if sql[j] == "'" and (j + 1 >= n or sql[j + 1] != "'"):
                    break
                j += 2 if sql[j] == "'" else 1
            out.append(sql[i:j + 1]); i = j + 1; continue
        if sql.startswith("--", i):
            j = sql.find("\n", i); j = n if j < 0 else j
            out.append(sql[i:j]); i = j; continue
        if sql.startswith("/*", i):
            j = sql.find("*/", i + 2); j = n if j < 0 else j + 2
            out.append(sql[i:j]); i = j; continue
        if ch == "?" and k < len(params):
            out.append(_lit(params[k])); k += 1; i += 1; continue
        out.append(ch); i += 1
    return "".join(out)


# ── 연결·커서 감싸기 ─────────────────────────────────────
class _Cursor:
    def __init__(self, cur, rec):
        object.__setattr__(self, "_c", cur)
        object.__setattr__(self, "_rec", rec)

    def execute(self, sql, *params):
        t = time.perf_counter()
        try:
            self._c.execute(sql, *params)
        finally:
            self._rec.add(sql, params, time.perf_counter() - t)
        return self

    def _fetch(self, fn, *a):
        t = time.perf_counter()
        try:
            return getattr(self._c, fn)(*a)
        finally:
            self._rec.add_fetch(time.perf_counter() - t)

    def fetchall(self):
        return self._fetch("fetchall")

    def fetchone(self):
        return self._fetch("fetchone")

    def fetchmany(self, *a):
        return self._fetch("fetchmany", *a)

    def __getattr__(self, n):
        return getattr(self._c, n)

    def __setattr__(self, n, v):
        setattr(self._c, n, v)

    def __iter__(self):
        return iter(self._c)

    def __enter__(self):
        self._c.__enter__()
        return self

    def __exit__(self, *a):
        return self._c.__exit__(*a)


class _Conn:
    def __init__(self, conn, rec):
        object.__setattr__(self, "_c", conn)
        object.__setattr__(self, "_rec", rec)

    def cursor(self):
        return _Cursor(self._c.cursor(), self._rec)

    def execute(self, sql, *params):
        return self.cursor().execute(sql, *params)

    def __getattr__(self, n):
        return getattr(self._c, n)

    def __setattr__(self, n, v):
        setattr(self._c, n, v)


class _Recorder:
    def __init__(self, user: str, request: Request, view: bool = True, timing: bool = False):
        self.user = user
        self.view, self.timing = view, timing      # view: [SQL 보기] 보관(CC·CCSFG) / timing: 느린 조회 파일 기록
        self.path = request.url.path
        self.query = request.url.query
        self.screen = unquote(request.headers.get("x-screen-id") or "")[:100]   # 프론트가 인코딩해 보냄(한글 메뉴 ID, 2026-10-28)
        self.at = _dt.datetime.now()
        self.t0 = time.monotonic()
        self.sqls = []

    def wrap(self, conn):
        return _Conn(conn, self)

    def add(self, sql, params, sec):
        try:
            if not isinstance(sql, str) or not _is_select(sql):
                return
            p = list(params[0]) if len(params) == 1 and isinstance(params[0], (list, tuple)) else list(params)
            self.sqls.append({
                "sql": _fill(sql, p)[:_MAX_SQL],
                "params": [None if v is None else str(v) for v in p][:200],
                "ms": round(sec * 1000),
                "raw": sql if self.timing else "",
                "fetch_ms": 0,
            })
        except Exception:
            pass            # 기록 실패가 조회를 막지 않게

    def add_fetch(self, sec):
        if self.sqls:
            self.sqls[-1]["fetch_ms"] += round(sec * 1000)

    def _timing_write(self):
        total = round((time.monotonic() - self.t0) * 1000)
        if total < int(os.getenv("WEBCC_SQL_TIMING_MS", "1000") or 1000):
            return
        hide = lambda v: "*" if v is not None and re.search(r"[가-힣]", v) else v   # noqa: E731 — 이름 검색어 등
        q = "&".join(x if not re.search(r"%E[A-D]", x) else x.split("=")[0] + "=*" for x in (self.query or "").split("&"))
        line = {"at": self.at.strftime("%Y-%m-%d %H:%M:%S"), "total_ms": total, "path": self.path, "query": q,
                "sqls": [{"ms": s["ms"], "fetch_ms": s["fetch_ms"], "sql": " ".join((s["raw"] or "").split())[:4000],
                          "params": [hide(v) for v in s["params"]][:60]} for s in self.sqls]}
        d = os.path.join(os.path.dirname(os.path.abspath(__file__)), "logs")
        os.makedirs(d, exist_ok=True)
        with _lock, open(os.path.join(d, "sql_timing.jsonl"), "a", encoding="utf-8") as f:
            f.write(json.dumps(line, ensure_ascii=False) + "\n")

    def finish(self):
        global _seq
        if not self.sqls:
            return
        if self.timing:
            try:
                self._timing_write()
            except Exception:
                pass        # 기록 실패가 조회를 막지 않게
        if not self.view:
            return
        with _lock:
            _seq += 1
            item = {"id": _seq, "at": self.at.strftime("%Y-%m-%d %H:%M:%S"), "path": self.path,
                    "query": self.query, "screen": self.screen, "sqls": self.sqls}
            screens = _store.setdefault(self.user, OrderedDict())
            cur = screens.get(self.screen)
            if cur and abs(self.t0 - cur["t0"]) <= _BATCH_SEC:
                cur["reqs"].append(item)                          # 같은 조회(병렬 호출)
            elif cur and self.t0 < cur["t0"]:
                return                                            # 이전 조회가 늦게 끝남 → 버림
            else:
                screens[self.screen] = {"t0": self.t0, "reqs": [item]}   # 새 조회 → 이전 기록 버림
            screens.move_to_end(self.screen)
            while len(screens) > _SCREENS:
                screens.popitem(last=False)


def start_recording(request: Request):
    """아이디 CC·CCSFG 의 GET 요청이면 기록기, 아니면 None (실패해도 None — 조회에 영향 없음)"""
    try:
        if request.method != "GET" or request.url.path.startswith("/api/sql-view"):
            return None
        from main import _get_current_session   # 순환 참조 방지
        from common_db import is_cc_owner
        session = _get_current_session(request)
        view = is_cc_owner(session)
        timing = os.getenv("WEBCC_SQL_TIMING", "N").upper() == "Y"      # 개발 서버 전용 느린 조회 기록
        if not (view or timing):
            return None
        return _Recorder((session or {}).get("username", ""), request, view=view, timing=timing)
    except Exception:
        return None


# ── 열람 API ─────────────────────────────────────────────
router = APIRouter(prefix="/api/sql-view", tags=["SQL 보기(CC 전용)"])


@router.get("/recent")
def recent(request: Request, screen: str = Query("", description="메뉴 ID (빈값 = 전체)")):
    from main import _get_current_session   # 순환 참조 방지
    from common_db import is_cc_owner
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not is_cc_owner(session):
        raise HTTPException(status_code=403, detail="아이디 CC·CCSFG 계정만 볼 수 있습니다.")
    with _lock:
        screens = _store.get(session.get("username", ""), OrderedDict())
        batches = [screens[screen]] if screen in screens else ([] if screen else list(screens.values()))
        items = [r for b in reversed(batches) for r in reversed(b["reqs"])]
    return items
