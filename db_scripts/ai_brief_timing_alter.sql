-- ============================================================
-- AI 매출 브리핑 — 단계별 걸린 시간 기록 컬럼 (2026-10-02)
-- (Claude는 운영 DB에 DDL을 실행하지 않습니다 - 직접 실행 필요)
--
-- ⚠ 실행 대상: 웹서버 MariaDB webcc_ai (HeidiSQL, 관리자 계정). 다시 실행해도 안전 (ADD COLUMN IF NOT EXISTS).
--   새 표를 만들지 않고 기존 브리핑 이력 ai_brief_log 에 컬럼만 더한다 (사용자 결정).
--   컬럼이 없어도 브리핑은 그대로 동작한다 (시간만 안 남음) — 배포 전후 아무 때나 실행.
--
-- 브리핑은 버튼을 누를 때 만들어지므로(배치 없음) 어디서 오래 걸리는지 보고 성능을 손본다.
--   db_ms    센터 DB 집계 (AI 허용 확인·이력 행 잡기·단락 집계)
--   ai_ms    AI 문장 생성 (Claude 호출 + 검증)
--   tts_ms   음성 합성 (OpenAI tts-1)
--   total_ms 전체 (서버 기준, 휴대폰 통신 시간 제외)
-- ============================================================
SET NAMES utf8mb4;
USE webcc_ai;

ALTER TABLE ai_brief_log
  ADD COLUMN IF NOT EXISTS db_ms    INT NULL COMMENT '센터 DB 집계에 걸린 시간(ms)'       AFTER err_msg,
  ADD COLUMN IF NOT EXISTS ai_ms    INT NULL COMMENT 'AI 문장 생성에 걸린 시간(ms)'       AFTER db_ms,
  ADD COLUMN IF NOT EXISTS tts_ms   INT NULL COMMENT '음성 합성에 걸린 시간(ms)'          AFTER ai_ms,
  ADD COLUMN IF NOT EXISTS total_ms INT NULL COMMENT '브리핑 완성까지 전체(ms, 서버 기준)' AFTER tts_ms;

/* 확인용 — 시점별 평균 (초)
SELECT slot_cd, COUNT(*) 건수,
       ROUND(AVG(db_ms)/1000, 1) DB초, ROUND(AVG(ai_ms)/1000, 1) AI초,
       ROUND(AVG(tts_ms)/1000, 1) 음성초, ROUND(AVG(total_ms)/1000, 1) 전체초,
       ROUND(MAX(total_ms)/1000, 1) 최장초
  FROM ai_brief_log
 WHERE total_ms IS NOT NULL
 GROUP BY slot_cd;

-- 오래 걸린 브리핑 10건
SELECT brief_id, brief_date, shop_id, slot_cd, db_ms, ai_ms, tts_ms, total_ms, tts_chars
  FROM ai_brief_log WHERE total_ms IS NOT NULL ORDER BY total_ms DESC LIMIT 10;
*/
