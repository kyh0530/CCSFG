"""
db_status_db.py  -  [CCSFG 2026-12-03] DB 상태 (주인 계정 전용 화면 DbStatus.jsx)

조회는 읽기만 한다. 데이터를 바꾸지 않는다. 예외: kill_session (2026-12-10 사용자 지시) - 일반 사용자 접속만 끊기. 시스템 정보(DMV·카탈로그)는 READ UNCOMMITTED, 표는 WITH(NOLOCK)·기본 키로.
  summary(conn) : 지금 상태 - 서버·메모리·DB 크기 / 프로그램별 접속 / 막힘 사슬 / 오래 열린 트랜잭션 / 고객 표 잠금 통계 / 잠금 대기 많은 표
                  (db_scripts/ccsfg_lock_watch.sql 과 같은 내용 — SSMS 대신 웹에서) — 가벼워서 자동 새로고침 가능
  jobs(conn, h_id) : SQL Agent 작업 마지막 결과·다음 실행 (msdb) + 예약 작업 기록 TRACKING_SP (본사, 브랜드·매장 빈 값 = 작업 줄, 기본 키 앞부분으로 찾음)
  kill_session(conn, …) : 일반 사용자 접속 하나를 끊는다(KILL). 허용 규칙 = _judge, 끊기 직전에 서버가 다시 판단하고 logs/db_kill.jsonl 에 남긴다
연결: 라우터가 고른 센터로 짧게 열고 닫는다 (주인 계정 도구 — DDL 관리와 같은 방식)
"""

import json
import os
import re
import time
from datetime import datetime

import pyodbc

_RU = "SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;"


def _rows(cur) -> list:
    cols = [d[0] for d in cur.description]
    out = []
    for r in cur.fetchall():
        d = {}
        for c, v in zip(cols, r):
            if hasattr(v, "isoformat"):
                v = v.isoformat(sep=" ")[:19] if hasattr(v, "hour") else v.isoformat()
            elif v is not None and type(v).__name__ == "Decimal":
                v = float(v)
            d[c] = v
        out.append(d)
    return out


def _q(cur, sql, *params) -> list:
    cur.execute(_RU + sql, *params)
    return _rows(cur)


# ── 세션 끊기 (KILL) 허용 규칙 ──
# 허용 목록 방식: 아래 프로그램 이름만. 포스·예전 프로그램(PB)은 이름 없이(ODBC) 들어온다.
# 그래서 SQLAgent(예약 작업)·SSMS·연결 서버('Microsoft SQL Server')·다른 웹 서버('Python'·'PHP freetds') 등은 모두 보호된다.
_USER_PROGRAMS = {"", "CCSFG-WEB"}
_MAX_LOG_KB = 50 * 1024   # 쓰던 양이 이보다 크면 되돌리기(롤백)가 오래 걸려 더 막힌다
_HEAVY_CMD = re.compile(r"BACKUP|RESTORE|DBCC|ALTER|CREATE|DROP|TRUNCATE|BULK|STATISTICS|INDEX", re.I)
_HEAVY_SQL = re.compile(r"\b(BACKUP|RESTORE|DBCC|TRUNCATE|BULK\s+INSERT|UPDATE\s+STATISTICS|sp_updatestats|"
                        r"(ALTER|CREATE|DROP)\s+(UNIQUE\s+|CLUSTERED\s+|NONCLUSTERED\s+)*(TABLE|INDEX|DATABASE|PROC\w*|FUNCTION|VIEW|TRIGGER|LOGIN|USER))\b", re.I)


def _sessions(cur, sids) -> dict:
    """세션 정보 {sid: 줄} - 시스템 정보만 읽는다"""
    ids = sorted({int(x) for x in sids if x is not None and int(x) > 0})
    if not ids:
        return {}
    rows = _q(cur, f"""
        SELECT s.session_id AS sid, CONVERT(VARCHAR(23), s.login_time, 121) AS login_time, CAST(s.is_user_process AS INT) AS is_user,
               ISNULL(s.program_name, '') AS program, s.host_name AS host, s.login_name AS login, s.status, r.command, r.blocking_session_id AS blocked_by,
               CASE WHEN s.host_name = CAST(SERVERPROPERTY('MachineName') AS NVARCHAR(128)) THEN 1 ELSE 0 END AS on_server,
               CASE WHEN s.session_id = @@SPID THEN 1 ELSE 0 END AS is_me, t.objectid AS obj, LEFT(t.text, 4000) AS sql_text,
               (SELECT ISNULL(SUM(d.database_transaction_log_bytes_used), 0) / 1024 FROM sys.dm_tran_session_transactions x
                  JOIN sys.dm_tran_database_transactions d ON d.transaction_id = x.transaction_id WHERE x.session_id = s.session_id) AS log_kb,
               (SELECT MAX(DATEDIFF(SECOND, a.transaction_begin_time, GETDATE())) FROM sys.dm_tran_session_transactions x
                  JOIN sys.dm_tran_active_transactions a ON a.transaction_id = x.transaction_id WHERE x.session_id = s.session_id) AS open_sec,
               (SELECT COUNT(*) FROM sys.dm_exec_requests w WHERE w.blocking_session_id = s.session_id AND w.session_id <> s.session_id) AS blocking
          FROM sys.dm_exec_sessions s
          LEFT JOIN sys.dm_exec_requests r ON r.session_id = s.session_id
          LEFT JOIN sys.dm_exec_connections c ON c.session_id = s.session_id AND c.parent_connection_id IS NULL
          OUTER APPLY sys.dm_exec_sql_text(ISNULL(r.sql_handle, c.most_recent_sql_handle)) t
         WHERE s.session_id IN ({", ".join(map(str, ids))})""")
    return {r["sid"]: r for r in rows}


def _judge(s: dict) -> str:
    """끊으면 안 되는 이유 (빈 글자 = 끊어도 됨)"""
    if not s:
        return "이미 끝난 세션입니다"
    prog, cmd = (s["program"] or "").strip(), (s["command"] or "")
    if not s["is_user"]:
        return "SQL Server 내부 작업입니다"
    if s["is_me"]:
        return "지금 이 화면이 쓰는 연결입니다"
    if prog not in _USER_PROGRAMS:
        return f"일반 사용자 접속이 아닙니다 ({prog})"
    if "\\" in (s["login"] or ""):
        return "윈도우 계정(서버 작업) 접속입니다"
    if s["on_server"] and prog != "CCSFG-WEB":   # 신규 서버는 웹과 DB 가 같은 PC
        return "DB 서버에서 직접 실행한 작업입니다"
    if "ROLLBACK" in cmd.upper() or "KILLED" in cmd.upper():
        return "이미 끊겨 되돌리는 중입니다. 끝날 때까지 기다려 주세요"
    if _HEAVY_CMD.search(cmd) or (not s["obj"] and _HEAVY_SQL.search(s["sql_text"] or "")):
        return "백업·구조 변경 같은 서버 작업입니다"
    if s["obj"] and s["status"] == "running" or (s["obj"] and cmd):
        return "저장 프로시저(마감·집계 등) 실행 중입니다"
    if (s["log_kb"] or 0) > _MAX_LOG_KB:
        return f"쓴 양이 많아({int(s['log_kb'] / 1024)}MB) 끊으면 되돌리는 데 오래 걸립니다"
    if (s["blocked_by"] or 0) not in (0, s["sid"]):
        return f"이 세션도 세션 {s['blocked_by']} 때문에 기다리는 중입니다. 맨 앞 세션을 끊으세요"
    return ""


def _mark(cur, rows: list, key: str):
    """줄마다 끊기 가능 여부 - kill_sid · kill_login_time · kill_why"""
    info = _sessions(cur, [r[key] for r in rows])
    for r in rows:
        s = info.get(r[key])
        r["kill_sid"], r["kill_login_time"], r["kill_why"] = r[key], (s or {}).get("login_time"), _judge(s)


_KILL_LOG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "logs", "db_kill.jsonl")


def _log_kill(rec: dict):
    os.makedirs(os.path.dirname(_KILL_LOG), exist_ok=True)
    with open(_KILL_LOG, "a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False, default=str) + "\n")


def kill_session(conn: pyodbc.Connection, sid: int, login_time: str, who: str, cc_id: str) -> str:
    """세션 하나 끊기. 화면에서 본 세션과 같은지(접속 시각)·지금도 끊어도 되는지 다시 확인한 뒤 KILL. 안 되면 ValueError(이유)"""
    conn.autocommit = True   # KILL 은 트랜잭션 안에서 실행할 수 없다
    cur = conn.cursor()
    sid = int(sid)
    s = _sessions(cur, [sid]).get(sid)
    if not s or s["login_time"] != login_time:
        raise ValueError("그 세션은 이미 끝났습니다. 새로고침해 주세요.")
    why = _judge(s)
    if why:
        raise ValueError(f"끊을 수 없습니다: {why}")
    if not s["blocking"] and (s["open_sec"] or 0) <= 10:
        raise ValueError("지금은 막고 있지도, 오래 열려 있지도 않습니다. 새로고침해 주세요.")
    rec = {"at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "who": who, "cc_id": cc_id,
           **{k: s[k] for k in ("sid", "login_time", "program", "host", "login", "status", "command", "log_kb", "open_sec", "blocking")}, "sql": (s["sql_text"] or "")[:1000]}
    _log_kill({**rec, "result": "요청"})   # 기록을 못 남기면 끊지 않는다
    # 같은 번호를 다른 접속이 이어받았을 수 있어, 접속 시각을 한 문장 안에서 다시 확인하고 끊는다 (번호는 정수만)
    cur.execute(f"IF EXISTS (SELECT 1 FROM sys.dm_exec_sessions WHERE session_id = {sid} AND is_user_process = 1 AND CONVERT(VARCHAR(23), login_time, 121) = ?) "
                f"EXEC('KILL {sid}')", login_time)
    for _ in range(6):
        time.sleep(0.5)
        n = _sessions(cur, [sid]).get(sid)
        if not n or n["login_time"] != login_time:
            _log_kill({**rec, "result": "끊김"})
            return f"세션 {sid} 를 끊었습니다."
    _log_kill({**rec, "result": "되돌리는 중"})
    return f"세션 {sid} 를 끊도록 했습니다. 쓰던 내용을 되돌리는 중이니 잠시 뒤 새로고침해 주세요."


def summary(conn: pyodbc.Connection) -> dict:
    cur = conn.cursor()
    out = {}
    out["server"] = _q(cur, """
        SELECT CAST(SERVERPROPERTY('MachineName') AS NVARCHAR(128)) AS machine, DB_NAME() AS db,
               CAST(SERVERPROPERTY('Edition') AS NVARCHAR(128)) AS edition, CAST(SERVERPROPERTY('ProductVersion') AS NVARCHAR(50)) AS version,
               (SELECT sqlserver_start_time FROM sys.dm_os_sys_info) AS started,
               (SELECT total_physical_memory_kb / 1024 FROM sys.dm_os_sys_memory) AS total_mb,
               (SELECT available_physical_memory_kb / 1024 FROM sys.dm_os_sys_memory) AS free_mb,
               (SELECT physical_memory_in_use_kb / 1024 FROM sys.dm_os_process_memory) AS sql_mb,
               (SELECT COUNT(*) FROM sys.dm_exec_sessions WHERE is_user_process = 1) AS sessions,
               (SELECT COUNT(*) FROM sys.dm_exec_requests WHERE blocking_session_id <> 0) AS blocked""")
    out["files"] = _q(cur, """
        SELECT name, type_desc AS kind, size / 128 AS size_mb, FILEPROPERTY(name, 'SpaceUsed') / 128 AS used_mb
          FROM sys.database_files""")
    out["programs"] = _q(cur, """
        SELECT CASE WHEN s.program_name = '' THEN '(이름 없음)' ELSE s.program_name END AS program,
               COUNT(*) AS sessions, COUNT(DISTINCT s.host_name) AS hosts,
               SUM(CASE WHEN s.status = 'running' THEN 1 ELSE 0 END) AS running
          FROM sys.dm_exec_sessions s
         WHERE s.is_user_process = 1
         GROUP BY s.program_name
         ORDER BY COUNT(*) DESC""")
    out["blocking"] = _q(cur, """
        SELECT r.session_id AS wait_sid, r.blocking_session_id AS block_sid, r.wait_type, r.wait_time / 1000 AS wait_sec,
               ws.program_name AS wait_program, ws.host_name AS wait_host, ws.login_name AS wait_login,
               bs.program_name AS block_program, bs.host_name AS block_host, bs.login_name AS block_login,
               LEFT(SUBSTRING(wt.text, r.statement_start_offset / 2 + 1,
                    (CASE r.statement_end_offset WHEN -1 THEN DATALENGTH(wt.text) ELSE r.statement_end_offset END - r.statement_start_offset) / 2 + 1), 2000) AS wait_sql,
               LEFT(bt.text, 2000) AS block_sql
          FROM sys.dm_exec_requests r
          JOIN sys.dm_exec_sessions ws ON ws.session_id = r.session_id
          LEFT JOIN sys.dm_exec_sessions bs ON bs.session_id = r.blocking_session_id
          LEFT JOIN sys.dm_exec_connections bc ON bc.session_id = r.blocking_session_id
          OUTER APPLY sys.dm_exec_sql_text(r.sql_handle) wt
          OUTER APPLY sys.dm_exec_sql_text(bc.most_recent_sql_handle) bt
         WHERE r.blocking_session_id <> 0
         ORDER BY r.wait_time DESC""")
    _mark(cur, out["blocking"], "block_sid")
    out["open_tran"] = _q(cur, """
        SELECT TOP 30 st.session_id AS sid, s.program_name AS program, s.host_name AS host, s.login_name AS login, s.status,
               at.transaction_begin_time AS began, DATEDIFF(SECOND, at.transaction_begin_time, GETDATE()) AS open_sec,
               ISNULL(dt.database_transaction_log_bytes_used, 0) / 1024 AS log_kb,
               (SELECT COUNT(*) FROM sys.dm_tran_locks l WHERE l.request_session_id = st.session_id AND l.resource_type <> 'DATABASE') AS locks,
               LEFT(t.text, 1000) AS last_sql
          FROM sys.dm_tran_session_transactions st
          JOIN sys.dm_tran_active_transactions at ON at.transaction_id = st.transaction_id
          JOIN sys.dm_exec_sessions s ON s.session_id = st.session_id
          LEFT JOIN sys.dm_tran_database_transactions dt ON dt.transaction_id = st.transaction_id AND dt.database_id = DB_ID()
          LEFT JOIN sys.dm_exec_connections c ON c.session_id = st.session_id
          OUTER APPLY sys.dm_exec_sql_text(c.most_recent_sql_handle) t
         WHERE DATEDIFF(SECOND, at.transaction_begin_time, GETDATE()) > 10
         ORDER BY CASE WHEN ISNULL(dt.database_transaction_log_bytes_used, 0) > 0 THEN 0 ELSE 1 END, at.transaction_begin_time""")
    _mark(cur, out["open_tran"], "sid")
    out["open_tran_cnt"] = _q(cur, """
        SELECT COUNT(*) AS total,
               SUM(CASE WHEN ISNULL(dt.database_transaction_log_bytes_used, 0) > 0 THEN 1 ELSE 0 END) AS writing
          FROM sys.dm_tran_session_transactions st
          JOIN sys.dm_tran_active_transactions at ON at.transaction_id = st.transaction_id
          LEFT JOIN sys.dm_tran_database_transactions dt ON dt.transaction_id = st.transaction_id AND dt.database_id = DB_ID()
         WHERE DATEDIFF(SECOND, at.transaction_begin_time, GETDATE()) > 10""")
    out["customer_locks"] = _q(cur, """
        SELECT OBJECT_NAME(s.object_id) AS tbl, i.name AS idx,
               s.row_lock_wait_count AS row_waits, s.row_lock_wait_in_ms / 1000 AS row_wait_sec,
               s.page_lock_wait_count AS page_waits, s.page_lock_wait_in_ms / 1000 AS page_wait_sec,
               s.index_lock_promotion_attempt_count AS esc_try, s.index_lock_promotion_count AS esc_done
          FROM sys.dm_db_index_operational_stats(DB_ID(), NULL, NULL, NULL) s
          JOIN sys.indexes i ON i.object_id = s.object_id AND i.index_id = s.index_id
         WHERE s.object_id IN (OBJECT_ID('dbo.CUSTOMER'), OBJECT_ID('dbo.CUSTOMER_ENTRY'))
         ORDER BY 1, s.index_id""")
    out["top_waits"] = _q(cur, """
        SELECT TOP 10 OBJECT_NAME(s.object_id) AS tbl,
               SUM(s.row_lock_wait_count + s.page_lock_wait_count) AS waits,
               SUM(s.row_lock_wait_in_ms + s.page_lock_wait_in_ms) / 1000 AS wait_sec,
               SUM(s.index_lock_promotion_count) AS esc_done
          FROM sys.dm_db_index_operational_stats(DB_ID(), NULL, NULL, NULL) s
         WHERE OBJECTPROPERTY(s.object_id, 'IsUserTable') = 1
         GROUP BY s.object_id
        HAVING SUM(s.row_lock_wait_in_ms + s.page_lock_wait_in_ms) > 0
         ORDER BY 3 DESC""")
    return out


_JOB_ST = {0: "실패", 1: "성공", 2: "재시도", 3: "취소", 4: "진행 중"}


def jobs(conn: pyodbc.Connection, h_id: str) -> dict:
    cur = conn.cursor()
    out = {"jobs": [], "jobs_error": "", "tracking": []}
    try:
        rows = _q(cur, """
            SELECT j.name, j.enabled, h.run_status, h.run_date, h.run_time, h.run_duration, LEFT(h.message, 500) AS message,
                   (SELECT MIN(CASE WHEN s.next_run_date > 0 THEN CAST(s.next_run_date AS BIGINT) * 1000000 + s.next_run_time END)
                      FROM msdb.dbo.sysjobschedules s WITH(NOLOCK) WHERE s.job_id = j.job_id) AS next_run
              FROM msdb.dbo.sysjobs j WITH(NOLOCK)
              OUTER APPLY (SELECT TOP 1 x.run_status, x.run_date, x.run_time, x.run_duration, x.message
                             FROM msdb.dbo.sysjobhistory x WITH(NOLOCK)
                            WHERE x.job_id = j.job_id AND x.step_id = 0
                            ORDER BY x.instance_id DESC) h
             ORDER BY j.enabled DESC, j.name""")
        for r in rows:
            def _dt(d, t):
                if not d:
                    return ""
                d, t = str(int(d)), str(int(t or 0)).zfill(6)
                return f"{d[:4]}-{d[4:6]}-{d[6:8]} {t[:2]}:{t[2:4]}:{t[4:6]}"
            dur = str(int(r.get("run_duration") or 0)).zfill(6)
            nxt = str(int(r["next_run"])) if r.get("next_run") else ""
            out["jobs"].append({
                "name": r["name"], "enabled": "사용" if r["enabled"] else "끔",
                "last_status": _JOB_ST.get(r.get("run_status"), "") if r.get("run_date") else "기록 없음",
                "last_run": _dt(r.get("run_date"), r.get("run_time")),
                "duration": f"{int(dur[:-4])}시간 {dur[-4:-2]}분 {dur[-2:]}초".replace("0시간 ", "") if r.get("run_date") else "",
                "next_run": _dt(nxt[:8], nxt[8:]) if nxt and r["enabled"] else "",   # 꺼진 작업은 다음 실행 없음
                "message": r.get("message") or "",
            })
    except Exception as e:   # msdb 권한이 없을 수 있다
        out["jobs_error"] = str(e)[:300]
    out["tracking"] = _q(cur, """
        SELECT TOP 60 TSP_SP_NM, TSP_RTN_MSG, TSP_RTN_CODE, TSP_DT, CRET_DT
          FROM TRACKING_SP WITH(NOLOCK)
         WHERE H_ID = ? AND S_ID = '' AND SHOP_ID = '' AND TSP_DT >= DATEADD(DAY, -93, GETDATE())
         ORDER BY CRET_DT DESC""", h_id)
    return out
