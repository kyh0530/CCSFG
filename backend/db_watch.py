"""
db_watch.py  -  [CCSFG 2026-12-10 사용자 지시] 막힘(잠금)·오래 걸린 실행 10일 기록

영업시간에 고객 전체를 찾는 조회처럼 DB 를 오래 붙잡은 실행을 남겨, 누가·언제·무엇을 했는지 나중에 확인하고 알려 줄 수 있게 한다.
SQL Server 는 지난 막힘을 저절로 남기지 않으므로 웹 서버가 10초마다 시스템 정보(DMV)만 읽는다. 표를 잠그지 않고, 아무것도 끊지 않는다.
  · 막힘      : 다른 세션을 5초 넘게 기다리게 한 '맨 앞' 세션 (기다린 PC·걸린 표 포함)
  · 오래 실행 : 30초 넘게 돈 요청 (남을 기다린 시간은 뺀다)
  · 한 번의 막힘·실행 = 기록 한 건. 시작할 때 한 줄, 끝날 때 같은 id 로 한 줄 더 쓰고 읽을 때 마지막 줄을 쓴다(서버가 꺼져도 시작 기록은 남음)
  · 저장: backend/logs/db_watch/YYYY-MM-DD.jsonl (센터 DB 를 쓰지 않음), 오늘 포함 10일치만
  · 전화번호·카드번호, 고객 SQL 의 한글 검색어는 * 로 가린다
웹에서 실행한 것은 common_db.get_db 가 note()/forget() 으로 세션 번호에 아이디·주소를 적어 두어 사용자까지 나온다.
포스·예전 프로그램은 DB 계정이 모두 같아 PC 이름·IP 와 SQL 속 매장으로 알아본다.
켜고 끄기: .env WEBCC_DB_WATCH=N 이면 돌지 않는다(기본 Y). 센터: WEBCC_DB_WATCH_CC(쉼표로 여러 개), 비우면 WEBCC_CCSFG_CC_ID, 그것도 비면 WEBCC_CENTER_IDS 첫 센터
사용: main.py lifespan start()/stop() · common_db.get_db · db_status_router.py GET /api/db-status/log (화면 DbStatus.jsx [기록])
"""

import json
import logging
import os
import re
import threading
import time
from datetime import datetime, timedelta
from urllib.parse import unquote_plus

log = logging.getLogger(__name__)

INTERVAL_SEC = 10
BLOCK_SEC = 5        # 막힘: 가장 오래 기다린 세션이 이만큼 넘으면
LONG_SEC = 30        # 오래 실행
KEEP_DAYS = 10
_MAX_FILE = 20 * 1024 * 1024     # 하루 파일 상한
_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "logs", "db_watch")
_RU = "SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED; "
# 일 없이 기다리는 것(감시 도구·서비스 브로커)은 오래 실행이 아니다
_IDLE_WAIT = re.compile(r"^(WAITFOR|BROKER_|TRACEWRITE|XE_|SP_SERVER_DIAG|ONDEMAND_TASK|CLR_|FT_)", re.I)

_stop = threading.Event()
_thread = None
_lock = threading.Lock()
_web = {}            # (연결 문자열, 세션 번호) -> 웹 요청 정보
_live = {}           # 진행 중인 기록 {키: 기록}
_base = {}           # (센터, 세션, 요청 시작) -> 남을 기다리던 마지막 시점의 경과 초
_status = {}         # 센터 -> {"ok": 마지막 확인 시각, "error": 글}
_shops = {}          # (h, s, shop) -> 매장 이름


# ── 웹 요청 표시 (common_db.get_db) ──
def note(conn_str: str, spid, request):
    """이 세션 번호를 지금 쓰는 웹 요청을 적어 둔다. 실패해도 조회를 막지 않는다"""
    try:
        if not spid or _thread is None:
            return None
        from main import _get_current_session   # 순환 참조 방지
        s = _get_current_session(request) or {}
        ip = request.headers.get("x-forwarded-for", "").split(",")[0].strip() or (request.client.host if request.client else "")
        key = (conn_str, int(spid))
        _web[key] = {"user": s.get("username", ""), "user_nm": s.get("ccu_nm") or "", "path": request.url.path, "query": request.url.query or "",
                     "ip": ip, "h_id": s.get("h_id") or "", "s_id": s.get("s_id") or "", "shop_id": s.get("shop_id") or ""}
        return key
    except Exception:
        return None


def forget(key):
    if key:
        _web.pop(key, None)


# ── 글자 다듬기 ──
def _hide(text: str, names: bool) -> str:
    t = re.sub(r"(?<!\d)01\d[- ]?\d{3,4}[- ]?\d{4}(?!\d)", "01*********", text or "")
    t = re.sub(r"(?<!\d)\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{3,4}(?!\d)", "****", t)
    if names:
        t = re.sub(r"'[^'\n]{0,60}'", lambda m: re.sub(r"[가-힣]", "*", m.group(0)), t)
    return t


def _tables(sql: str) -> str:
    out = []
    for m in re.finditer(r"\b(?:FROM|JOIN|UPDATE|INTO)\s+(?:\[?\w+\]?\.){0,3}\[?([A-Za-z_]\w+)", sql or "", re.I):
        n = m.group(1).upper()
        if n not in out and n not in ("SELECT", "SET", "SYS"):
            out.append(n)
    return ", ".join(out[:5])


def _literal(sql: str, col: str) -> str:
    m = re.search(rf"\b{col}\s*=\s*(?:CASE\s+)?(?:ISNULL\s*\(\s*)?N?'([^']{{1,20}})'", sql or "", re.I)
    return m.group(1).strip() if m else ""


def _who_kind(s: dict) -> str:
    prog = (s.get("program") or "").strip()
    if prog == "CCSFG-WEB":
        return "웹"
    if not prog and "\\" not in (s.get("login") or "") and not s.get("on_server"):
        return "포스·예전 프로그램"
    return "서버 작업·기타"


# ── DB 읽기 ──
def _rows(cur, sql, *p) -> list:
    cur.execute(_RU + sql, *p)
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]


def _requests(cur) -> list:
    """남을 기다리는 요청 + 오래 도는 요청"""
    return _rows(cur, f"""
        SELECT r.session_id AS sid, r.blocking_session_id AS blk, r.wait_time / 1000 AS wait_sec, r.wait_type, r.command,
               CONVERT(VARCHAR(23), r.start_time, 121) AS started, DATEDIFF(SECOND, r.start_time, GETDATE()) AS run_sec,
               r.cpu_time / 1000 AS cpu_sec, r.logical_reads AS reads, ISNULL(s.program_name, '') AS program, s.host_name AS host
          FROM sys.dm_exec_requests r
          JOIN sys.dm_exec_sessions s ON s.session_id = r.session_id
         WHERE s.is_user_process = 1 AND r.session_id <> @@SPID
           AND ((r.blocking_session_id <> 0 AND r.blocking_session_id <> r.session_id) OR r.start_time <= DATEADD(SECOND, -{LONG_SEC}, GETDATE()))""")


def _details(cur, sids) -> dict:
    ids = sorted({int(x) for x in sids if int(x) > 0})
    if not ids:
        return {}
    rows = _rows(cur, f"""
        SELECT s.session_id AS sid, CONVERT(VARCHAR(23), s.login_time, 121) AS login_time, ISNULL(s.program_name, '') AS program,
               s.host_name AS host, s.login_name AS login, s.status, r.command, r.wait_type, c.client_net_address AS ip,
               CASE WHEN s.host_name = CAST(SERVERPROPERTY('MachineName') AS NVARCHAR(128)) THEN 1 ELSE 0 END AS on_server,
               LEFT(CASE WHEN r.sql_handle IS NULL THEN t.text
                         ELSE SUBSTRING(t.text, r.statement_start_offset / 2 + 1,
                              (CASE r.statement_end_offset WHEN -1 THEN DATALENGTH(t.text) ELSE r.statement_end_offset END - r.statement_start_offset) / 2 + 1) END, 4000) AS sql_text,
               OBJECT_NAME(t.objectid, t.dbid) AS proc_nm
          FROM sys.dm_exec_sessions s
          LEFT JOIN sys.dm_exec_requests r ON r.session_id = s.session_id
          LEFT JOIN sys.dm_exec_connections c ON c.session_id = s.session_id AND c.parent_connection_id IS NULL
          OUTER APPLY sys.dm_exec_sql_text(ISNULL(r.sql_handle, c.most_recent_sql_handle)) t
         WHERE s.session_id IN ({", ".join(map(str, ids))})""")
    return {r["sid"]: r for r in rows}


def _cursor_sql(cur, sid: int) -> str:
    """PB 커서(FETCH API_CURSOR…)는 원래 SQL 을 커서 정보에서 찾는다"""
    r = _rows(cur, f"SELECT TOP 1 LEFT(t.text, 4000) AS q FROM sys.dm_exec_cursors({int(sid)}) c CROSS APPLY sys.dm_exec_sql_text(c.sql_handle) t "
                   "WHERE c.is_open = 1 ORDER BY c.creation_time DESC")
    return (r[0]["q"] if r else "") or ""


def _locked_tables(cur, waiter: int) -> str:
    """기다리는 세션이 원하는 잠금이 걸린 표"""
    r = _rows(cur, f"""
        SELECT DISTINCT COALESCE(CASE WHEN l.resource_type = 'OBJECT' THEN OBJECT_NAME(l.resource_associated_entity_id, l.resource_database_id) END,
                                 OBJECT_NAME(p.object_id), l.resource_type) AS nm
          FROM sys.dm_tran_locks l
          LEFT JOIN sys.partitions p ON l.resource_type IN ('KEY', 'PAGE', 'RID', 'HOBT') AND l.resource_database_id = DB_ID() AND p.hobt_id = l.resource_associated_entity_id
         WHERE l.request_session_id = {int(waiter)} AND l.request_status IN ('WAIT', 'CONVERT')""")
    return ", ".join(str(x["nm"]) for x in r if x["nm"])[:200]


def _shop_nm(cur, h: str, s: str, shop: str) -> str:
    if not h or not shop or shop == "ALL":
        return ""
    k = (h, s, shop)
    if k not in _shops:
        sql, p = "SELECT TOP 1 SHOP_NM FROM SHOP WITH(NOLOCK) WHERE H_ID = ?", [h]
        if s and s != "ALL":
            sql, p = sql + " AND S_ID = ?", p + [s]
        cur.execute(sql + " AND SHOP_ID = ?", *p, shop)
        r = cur.fetchone()
        _shops[k] = (r[0] or "").strip() if r else ""
    return _shops[k]


# ── 기록 파일 ──
def _write(rec: dict):
    """시작한 날짜 파일에 한 줄 (끝 줄도 같은 파일)"""
    os.makedirs(_DIR, exist_ok=True)
    path = os.path.join(_DIR, rec["begin"][:10] + ".jsonl")
    if os.path.exists(path) and os.path.getsize(path) > _MAX_FILE:
        return
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False, default=str) + "\n")


def _clean():
    if not os.path.isdir(_DIR):
        return
    first = (datetime.now() - timedelta(days=KEEP_DAYS - 1)).strftime("%Y-%m-%d")
    for n in os.listdir(_DIR):
        if re.fullmatch(r"\d{4}-\d\d-\d\d\.jsonl", n) and n[:10] < first:
            try:
                os.remove(os.path.join(_DIR, n))
            except OSError as e:
                log.warning("[db_watch] 지난 기록 지우기 실패 %s: %s", n, e)


def read(days: int = KEEP_DAYS) -> dict:
    """기록 목록(최근 것부터) + 감시 상태"""
    first = (datetime.now() - timedelta(days=max(1, min(days, KEEP_DAYS)) - 1)).strftime("%Y-%m-%d")
    by_id = {}
    for n in (sorted(os.listdir(_DIR)) if os.path.isdir(_DIR) else []):
        if not n.endswith(".jsonl") or n[:10] < first:
            continue
        with open(os.path.join(_DIR, n), encoding="utf-8") as f:
            for line in f:
                try:
                    r = json.loads(line)
                    by_id[r["id"]] = r
                except (ValueError, KeyError):   # 쓰다 만 줄
                    continue
    with _lock:
        live = {r["id"]: _out(r) for r in _live.values()}
        st = {k: dict(v) for k, v in _status.items()}
    for i, r in by_id.items():
        if r["state"] == "진행 중" and i not in live:
            r["state"] = "끝 모름"        # 그 사이 웹 서버가 다시 켜짐
    by_id.update(live)
    return {"rows": sorted(by_id.values(), key=lambda r: r["begin"], reverse=True),
            "on": bool(_thread and _thread.is_alive()), "centers": [{"cc_id": k, **v} for k, v in st.items()],
            "rule": {"interval": INTERVAL_SEC, "block": BLOCK_SEC, "long": LONG_SEC, "days": KEEP_DAYS}}


def _out(rec: dict) -> dict:
    return {k: v for k, v in rec.items() if not k.startswith("_")}


# ── 판정 ──
def _root(sid: int, blk: dict) -> int:
    """막힘을 따라 올라가 맨 앞 세션 (서로 물리면 그 자리에서 멈춤)"""
    seen = set()
    while sid in blk and sid not in seen:
        seen.add(sid)
        sid = blk[sid]
    return sid


def _new(cur, cc_id, conn_str, kind, d: dict, begin: datetime) -> dict:
    sid = d["sid"]
    sql = d.get("sql_text") or ""
    if "API_CURSOR" in sql[:200].upper() or sql.strip().lower().startswith("sp_cursor"):
        try:
            sql = _cursor_sql(cur, sid) or sql
        except Exception:
            pass
    web = (_web.get((conn_str, sid)) if (d.get("program") or "") == "CCSFG-WEB" else None) or {}
    q = unquote_plus(web.get("query", ""))
    arg = lambda k: (re.search(rf"(?:^|&){k}=([^&]*)", q) or [None, ""])[1]   # noqa: E731
    h = (arg("h_id") or web.get("h_id")) if web else _literal(sql, "H_ID")
    s = (arg("s_id") or web.get("s_id")) if web else _literal(sql, "S_ID")
    shop = (arg("shop_id") or web.get("shop_id")) if web else _literal(sql, "SHOP_ID")
    try:
        nm = _shop_nm(cur, h, s, shop)
    except Exception:
        nm = ""
    cust = "CUSTOMER" in sql.upper()
    return {
        "id": f"{cc_id}-{begin:%Y%m%d%H%M%S}-{sid}-{'B' if kind == '막힘' else 'L'}", "cc_id": cc_id, "kind": kind, "state": "진행 중",
        "begin": begin.strftime("%Y-%m-%d %H:%M:%S"), "end": "", "sec": 0,
        "who_kind": _who_kind(d), "program": d.get("program") or "", "host": d.get("host") or "", "ip": web.get("ip") or d.get("ip") or "", "login": d.get("login") or "", "sid": sid,
        "user": web.get("user", ""), "user_nm": web.get("user_nm", ""), "path": web.get("path", ""), "query": re.sub(r"[가-힣]", "*", _hide(q, False))[:500],
        "h_id": h or "", "s_id": s or "", "shop_id": shop or "", "shop_nm": nm,
        "proc": d.get("proc_nm") or "", "command": d.get("command") or "", "idle": 1 if d.get("command") is None else 0,
        "tables": _tables(sql), "sql": _hide(sql.strip(), cust)[:3000],
        "cpu_sec": 0, "reads": 0, "wait_type": d.get("wait_type") or "",
        "waiters": 0, "wait_max": 0, "wait_hosts": [], "locked": "", "_miss": 0,
    }


def sample(cur, cc_id: str, conn_str: str, now: datetime = None):
    """한 번 살펴보기"""
    now = now or datetime.now()
    reqs = _requests(cur)
    blk = {r["sid"]: r["blk"] for r in reqs if r["blk"] and r["blk"] != r["sid"]}
    groups = {}                       # 맨 앞 세션 -> 기다리는 요청들
    for r in reqs:
        if r["sid"] in blk:
            groups.setdefault(_root(r["sid"], blk), []).append(r)
    for r in reqs:                    # 기다린 시간은 오래 실행에서 뺀다
        if r["sid"] in blk:
            _base[(cc_id, r["sid"], r["started"])] = r["run_sec"]
    alive = {(cc_id, r["sid"], r["started"]) for r in reqs}
    for k in [k for k in _base if k[0] == cc_id and k not in alive]:
        _base.pop(k, None)
    longs = [r for r in reqs if r["sid"] not in blk and not _IDLE_WAIT.match(r["wait_type"] or "")
             and r["run_sec"] - _base.get((cc_id, r["sid"], r["started"]), 0) >= LONG_SEC]
    info = _details(cur, list(groups) + [r["sid"] for r in longs])

    seen = set()

    def put(key, make, fill):
        rec = _live.get(key)
        fresh = rec is None
        if fresh:
            rec = make()
        with _lock:
            fill(rec)
            rec["_miss"], rec["_last"] = 0, now
            _live[key] = rec
        seen.add(key)
        if fresh:
            _write(_out(rec))

    for root, ws in groups.items():
        worst = max(ws, key=lambda w: w["wait_sec"])
        d = info.get(root)
        if not d:                     # 그 사이 끝났거나 내부 작업(음수 번호)
            continue
        key = (cc_id, "B", root, d["login_time"])
        if key not in _live and worst["wait_sec"] < BLOCK_SEC:
            continue

        def make(d=d, worst=worst):
            rec = _new(cur, cc_id, conn_str, "막힘", d, now - timedelta(seconds=worst["wait_sec"]))
            try:
                rec["locked"] = _locked_tables(cur, worst["sid"])
            except Exception:
                pass
            return rec

        def fill(rec, ws=ws, worst=worst):
            rec["waiters"] = max(rec["waiters"], len(ws))
            rec["wait_max"] = max(rec["wait_max"], worst["wait_sec"])
            rec["sec"] = max(rec["sec"], int((now - datetime.strptime(rec["begin"], "%Y-%m-%d %H:%M:%S")).total_seconds()))
            for w in ws:
                nm = w["host"] or "-"
                if nm not in rec["wait_hosts"] and len(rec["wait_hosts"]) < 50:
                    rec["wait_hosts"].append(nm)
        put(key, make, fill)

    for r in longs:
        d = info.get(r["sid"])
        if not d:
            continue
        key = (cc_id, "L", r["sid"], r["started"])
        waited = _base.get((cc_id, r["sid"], r["started"]), 0)

        def fill(rec, r=r, waited=waited):
            rec["sec"] = max(rec["sec"], r["run_sec"] - waited)
            rec["cpu_sec"], rec["reads"], rec["wait_type"] = r["cpu_sec"], r["reads"], r["wait_type"] or rec["wait_type"]
            rec["waiters"] = max(rec["waiters"], len(groups.get(r["sid"], [])))
        put(key, lambda d=d, r=r, waited=waited: _new(cur, cc_id, conn_str, "오래 실행", d, now - timedelta(seconds=r["run_sec"] - waited)), fill)

    for key in [k for k in _live if k[0] == cc_id and k not in seen]:
        rec = _live[key]
        rec["_miss"] += 1
        if key[1] == "L" or rec["_miss"] >= 2:      # 막힘은 잠깐 풀렸다 이어질 수 있어 한 번 더 본다
            _finish(key, "끝")


def _finish(key, state: str):
    with _lock:
        rec = _live.pop(key, None)
        if not rec:
            return
        rec["state"], rec["end"] = state, rec["_last"].strftime("%Y-%m-%d %H:%M:%S")
    _write(_out(rec))


# ── 반복 ──
def _centers() -> list:
    # 비면 웹이 접속하는 첫 센터 (전환 뒤 WEBCC_CENTER_IDS=CCSFG 면 저절로 CCSFG)
    first = (os.getenv("WEBCC_CENTER_IDS") or "CC1").split(",")[0].strip()
    ids = os.getenv("WEBCC_DB_WATCH_CC") or os.getenv("WEBCC_CCSFG_CC_ID") or first or "CC1"
    return [x.strip().upper() for x in ids.split(",") if x.strip()]


def _connect(conn_str: str):
    from common_db import get_conn
    conn = get_conn(conn_str.rstrip(";") + ";APP=CCSFG-WATCH", timeout=5)
    conn.autocommit = True            # 트랜잭션을 열어 두지 않는다
    conn.timeout = 8
    conn.cursor().execute("SET LOCK_TIMEOUT 2000; SET DEADLOCK_PRIORITY LOW")
    return conn


def _loop():
    from ddl_change_mng_db import _server_conn_str
    conns, skip, day = {}, {}, ""
    while not _stop.is_set():
        t0 = time.monotonic()
        today = datetime.now().strftime("%Y-%m-%d")
        if day != today:
            day = today
            try:
                _clean()
            except Exception as e:
                log.warning("[db_watch] 지난 기록 정리 실패: %s", e)
        for cc in _centers():
            if skip.get(cc, 0) > t0:
                continue
            try:
                cs = _server_conn_str(cc)
                if not cs:
                    raise RuntimeError("연결 정보가 없습니다")
                if cc not in conns:
                    conns[cc] = _connect(cs)
                cur = conns[cc].cursor()
                try:
                    sample(cur, cc, cs)
                finally:
                    cur.close()
                with _lock:
                    _status[cc] = {"ok": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "error": ""}
            except Exception as e:
                with _lock:
                    first = not _status.get(cc, {}).get("error")
                    _status[cc] = {"ok": _status.get(cc, {}).get("ok", ""), "error": str(e)[:200]}
                if first:
                    log.warning("[db_watch] %s 살펴보기 실패 (30초 뒤 다시): %s", cc, e)
                c = conns.pop(cc, None)
                try:
                    c and c.close()
                except Exception:
                    pass
                skip[cc] = time.monotonic() + 30
        _stop.wait(max(1.0, INTERVAL_SEC - (time.monotonic() - t0)))
    for c in conns.values():
        try:
            c.close()
        except Exception:
            pass


def start():
    global _thread
    if (os.getenv("WEBCC_DB_WATCH", "Y") or "Y").strip().upper() == "N" or (_thread and _thread.is_alive()):
        return
    _stop.clear()
    _thread = threading.Thread(target=_loop, name="db-watch", daemon=True)
    _thread.start()


def stop():
    _stop.set()
    if _thread:
        _thread.join(3)
    for k in list(_live):
        try:
            _finish(k, "끝 모름")
        except Exception:
            pass
