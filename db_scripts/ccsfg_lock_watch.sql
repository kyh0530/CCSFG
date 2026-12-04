/* ============================================================================
   [CCSFG 2026-12-03] 잠금(막힘) 원인 찾기 - 읽기 전용 (데이터를 바꾸지 않음, 시스템 정보만 읽음)

   언제: 고객 조회·포인트 적립이 '멈춘다'고 할 때, 그 순간에 바로 실행
   실행: SSMS → 해당 서버(지금 CC1 / 12-14 전환 뒤 신규 서버)의 CUBECENTER → 새 쿼리 창 → 이 파일 전체 (F5)
   결과: 결과 창이 4개 나온다 - 막힘이 없으면 1·2번은 빈 표가 정상
   보는 법:
     1) 막힘 사슬 - '막는 세션'(blocking_session_id) 쪽 프로그램·PC·SQL 이 원인. program_name 이
        'CCSFG-WEB' = 이 웹 프로그램 / 그 밖(PowerBuilder·POS 프로그램 이름·SQLAgent - Job …) = 다른 곳
     2) CUSTOMER·CUSTOMER_ENTRY 잠금 - 표 전체 잠금(OBJECT 의 X·IX 가 아닌 X)이 있으면 잠금 확대가 일어난 것
     3) 오래 열린 트랜잭션 - 10초 넘게 열린 것. 그동안 잡은 잠금을 계속 쥐고 있다
     4) 서버 시작 뒤 누적: 두 표의 잠금 대기·확대 횟수 (2026-12-03 CC1: CUSTOMER 대기 39회 324초·확대 5회,
        CUSTOMER_ENTRY 확대 5회 - 매월 1일 04:00 SQL Agent 'CUSTOMER_POINT_MANAGEMENT' 실행 5회와 같음)
   ============================================================================ */
SET NOCOUNT ON;
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;

/* 1) 지금 막힘 사슬 */
SELECT r.session_id                         AS 기다리는_세션,
       r.blocking_session_id                AS 막는_세션,
       r.wait_type, r.wait_time / 1000      AS 기다린_초,
       ws.program_name                      AS 기다리는_프로그램, ws.host_name AS 기다리는_PC, ws.login_name AS 기다리는_로그인,
       bs.program_name                      AS 막는_프로그램,   bs.host_name AS 막는_PC,   bs.login_name AS 막는_로그인,
       DB_NAME(r.database_id)               AS DB,
       SUBSTRING(wt.text, r.statement_start_offset / 2 + 1,
                 (CASE r.statement_end_offset WHEN -1 THEN DATALENGTH(wt.text) ELSE r.statement_end_offset END - r.statement_start_offset) / 2 + 1) AS 기다리는_SQL,
       bt.text                              AS 막는_세션_마지막_SQL
  FROM sys.dm_exec_requests r
  JOIN sys.dm_exec_sessions ws ON ws.session_id = r.session_id
  LEFT JOIN sys.dm_exec_sessions bs ON bs.session_id = r.blocking_session_id
  LEFT JOIN sys.dm_exec_connections bc ON bc.session_id = r.blocking_session_id
  OUTER APPLY sys.dm_exec_sql_text(r.sql_handle) wt
  OUTER APPLY sys.dm_exec_sql_text(bc.most_recent_sql_handle) bt
 WHERE r.blocking_session_id <> 0
 ORDER BY r.wait_time DESC;

/* 2) CUSTOMER · CUSTOMER_ENTRY 에 걸린 잠금 (세션별) */
SELECT l.request_session_id                 AS 세션,
       s.program_name, s.host_name, s.login_name,
       CASE WHEN l.resource_type = 'OBJECT' THEN OBJECT_NAME(l.resource_associated_entity_id)
            ELSE OBJECT_NAME(p.object_id) END AS 표,
       l.resource_type                      AS 잠금_단위,   -- OBJECT 에 X 가 있으면 표 전체 잠금
       l.request_mode                       AS 모드,
       l.request_status                     AS 상태,        -- WAIT = 기다리는 중
       COUNT(*)                             AS 개수
  FROM sys.dm_tran_locks l
  LEFT JOIN sys.partitions p ON p.hobt_id = l.resource_associated_entity_id AND l.resource_type IN ('KEY', 'PAGE', 'HOBT', 'RID')
  LEFT JOIN sys.dm_exec_sessions s ON s.session_id = l.request_session_id
 WHERE l.resource_database_id = DB_ID()
   AND ( (l.resource_type = 'OBJECT' AND l.resource_associated_entity_id IN (OBJECT_ID('dbo.CUSTOMER'), OBJECT_ID('dbo.CUSTOMER_ENTRY')))
      OR p.object_id IN (OBJECT_ID('dbo.CUSTOMER'), OBJECT_ID('dbo.CUSTOMER_ENTRY')) )
 GROUP BY l.request_session_id, s.program_name, s.host_name, s.login_name,
          CASE WHEN l.resource_type = 'OBJECT' THEN OBJECT_NAME(l.resource_associated_entity_id) ELSE OBJECT_NAME(p.object_id) END,
          l.resource_type, l.request_mode, l.request_status
 ORDER BY 개수 DESC;

/* 3) 10초 넘게 열린 트랜잭션 */
SELECT st.session_id                        AS 세션,
       s.program_name, s.host_name, s.login_name,
       at.transaction_begin_time            AS 시작,
       DATEDIFF(SECOND, at.transaction_begin_time, GETDATE()) AS 열린_초,
       t.text                               AS 마지막_SQL
  FROM sys.dm_tran_session_transactions st
  JOIN sys.dm_tran_active_transactions at ON at.transaction_id = st.transaction_id
  JOIN sys.dm_exec_sessions s ON s.session_id = st.session_id
  LEFT JOIN sys.dm_exec_connections c ON c.session_id = st.session_id
  OUTER APPLY sys.dm_exec_sql_text(c.most_recent_sql_handle) t
 WHERE DATEDIFF(SECOND, at.transaction_begin_time, GETDATE()) > 10
 ORDER BY at.transaction_begin_time;

/* 4) 서버 시작 뒤 누적 - 두 표의 잠금 대기·확대 */
SELECT OBJECT_NAME(s.object_id) AS 표, i.name AS 색인,
       s.row_lock_wait_count AS 행잠금_대기_횟수, s.row_lock_wait_in_ms / 1000 AS 행잠금_대기_초,
       s.page_lock_wait_count AS 페이지잠금_대기_횟수, s.page_lock_wait_in_ms / 1000 AS 페이지잠금_대기_초,
       s.index_lock_promotion_attempt_count AS 확대_시도, s.index_lock_promotion_count AS 표잠금_확대
  FROM sys.dm_db_index_operational_stats(DB_ID(), NULL, NULL, NULL) s
  JOIN sys.indexes i ON i.object_id = s.object_id AND i.index_id = s.index_id
 WHERE s.object_id IN (OBJECT_ID('dbo.CUSTOMER'), OBJECT_ID('dbo.CUSTOMER_ENTRY'))
 ORDER BY 1, s.index_id;
