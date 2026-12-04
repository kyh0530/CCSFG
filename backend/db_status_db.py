"""
db_status_db.py  -  [CCSFG 2026-12-03] DB 상태 (주인 계정 전용 화면 DbStatus.jsx)

읽기만 한다. 데이터를 바꾸지 않는다. 시스템 정보(DMV·카탈로그)는 READ UNCOMMITTED, 표는 WITH(NOLOCK)·기본 키로.
  summary(conn) : 지금 상태 - 서버·메모리·DB 크기 / 프로그램별 접속 / 막힘 사슬 / 오래 열린 트랜잭션 / 고객 표 잠금 통계 / 잠금 대기 많은 표
                  (db_scripts/ccsfg_lock_watch.sql 과 같은 내용 — SSMS 대신 웹에서) — 가벼워서 자동 새로고침 가능
  jobs(conn, h_id) : SQL Agent 작업 마지막 결과·다음 실행 (msdb) + 예약 작업 기록 TRACKING_SP (본사, 브랜드·매장 빈 값 = 작업 줄, 기본 키 앞부분으로 찾음)
연결: 라우터가 고른 센터로 짧게 열고 닫는다 (주인 계정 도구 — DDL 관리와 같은 방식)
"""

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
