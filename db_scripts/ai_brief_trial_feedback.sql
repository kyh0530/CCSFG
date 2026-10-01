-- ============================================================
-- AI 매출 브리핑 — 무료 체험 + 평가 메시지 (2026-10-01)
-- (Claude는 운영 DB에 DDL을 실행하지 않습니다 - 직접 실행 필요)
--
-- ⚠ 실행 대상: 웹서버 MariaDB webcc_ai (HeidiSQL 등, 관리자 계정)
--   ai_brief_mariadb_create.sql 을 이미 실행한 DB 에 실행한다. 다시 실행해도 안전 (IF NOT EXISTS / INSERT IGNORE).
--
-- 내용
--   1) 무료 체험 기능 행 SALES_BRIEF_TRIAL — AI 기능 사용이 꺼진 매장도 매장당 1회 20건까지 브리핑을 들을 수 있다.
--      새로 만드는 브리핑 1건 = 1회 (다시 듣기·안내 음성·목소리 미리듣기는 차감 없음, AI 호출이 실패하면 돌려줌).
--      다 쓰면 "설치 대리점에 문의" 안내만 (체험 중 만든 브리핑은 다시 듣기 가능). 횟수는 AI 관리 > 엔진·모델 > 기능에서 조정.
--      ★ 처음엔 '사용 안 함'(use_yn='N')으로 넣는다 — 꺼져 있으면 체험 없이 지금처럼 AI 사용 매장만 쓴다.
--        체험을 열 때: AI 관리 > 엔진·모델 > 기능 > SALES_BRIEF_TRIAL > 사용 → 저장 (1분 안에 적용)
--        또는 UPDATE ai_feature SET use_yn = 'Y' WHERE feature_cd = 'SALES_BRIEF_TRIAL';
--   2) ai_brief_feedback — 브리핑 평가(도움됐어요/별로예요) + 선택 메시지. 사람마다 1행 (본사·매장이 같은 브리핑을 들을 수 있어서)
--      AI 관리 > 피드백 > 매출 브리핑 평가 에서 보고 [확인함]·메모
-- ============================================================
SET NAMES utf8mb4;
USE webcc_ai;

-- 1) 무료 체험 (모델·프롬프트는 본 기능 SALES_BRIEF 것을 쓰고, 횟수·사용량 기록만 이 코드로 따로 쌓인다)
INSERT IGNORE INTO ai_feature
  (feature_cd, feature_nm, primary_model_id, fallback_model_id, params_json,
   allow_kd, quota_unit, quota_period, monthly_limit, all_limit, batch_size, cache_min_ver, use_yn, memo, mod_usrid)
VALUES
  ('SALES_BRIEF_TRIAL', 'AI 매출 브리핑 무료 체험', 'claude-haiku-4-5', 'gpt-4o-mini', NULL,
   'NONE', 'ITEM', 'ONCE', 20, NULL, 1, 0, 'N',
   'AI 기능 사용이 꺼진 매장용. 새로 만드는 브리핑 1건 = 1회 (다시 듣기·안내 음성 차감 없음). 다 쓰면 설치 대리점 안내. 처음엔 사용 안 함 — 체험을 열 때 AI 관리 > 엔진·모델 > 기능에서 사용으로', 'SYSTEM');

-- 2) 평가 + 메시지
CREATE TABLE IF NOT EXISTS ai_brief_feedback (
  fb_id             BIGINT        NOT NULL AUTO_INCREMENT,
  brief_id          BIGINT        NOT NULL COMMENT 'ai_brief_log.brief_id',
  usrid             VARCHAR(30)   NOT NULL COMMENT '평가한 사용자',
  usr_kd            VARCHAR(5)    NULL     COMMENT '사용자 구분 스냅샷 (ccu_st: S 매장 / H 본사 등)',
  cc_id             VARCHAR(20)   NOT NULL,
  h_id              VARCHAR(10)   NOT NULL,
  s_id              VARCHAR(10)   NOT NULL,
  shop_id           VARCHAR(10)   NOT NULL COMMENT 'ALL=본사(브랜드) 브리핑',
  brief_date        DATE          NULL,
  slot_cd           VARCHAR(20)   NULL,
  target_nm         VARCHAR(100)  NULL     COMMENT '매장·브랜드 이름 스냅샷',
  feedback_st       CHAR(1)       NOT NULL COMMENT 'G=도움됐어요 / B=별로예요',
  msg               VARCHAR(300)  NULL     COMMENT '선택 메시지',
  fb_dt             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '마지막 평가·메시지 시각',
  review_st         CHAR(1)       NOT NULL DEFAULT 'N' COMMENT 'N=새로 / Y=확인함',
  review_memo       VARCHAR(500)  NULL     COMMENT '관리자 메모',
  review_usrid      VARCHAR(30)   NULL,
  review_dt         DATETIME      NULL,
  PRIMARY KEY (fb_id),
  UNIQUE KEY uk_ai_brief_feedback (brief_id, usrid),
  KEY ix_ai_brief_feedback_dt (fb_dt),
  KEY ix_ai_brief_feedback_target (cc_id, h_id, s_id, shop_id, fb_dt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 브리핑 평가·메시지';

/* 확인용
SELECT feature_cd, feature_nm, allow_kd, quota_unit, quota_period, monthly_limit, use_yn
  FROM ai_feature WHERE feature_cd LIKE 'SALES_BRIEF%';
SHOW TABLES LIKE 'ai_brief_feedback';
-- 체험 사용 현황 (yyyymm = '000000' 이 매장당 1회 버킷)
SELECT cc_id, h_id, s_id, shop_id, used_cnt, mod_dt
  FROM ai_usage_month WHERE feature_cd = 'SALES_BRIEF_TRIAL' ORDER BY mod_dt DESC;
*/
