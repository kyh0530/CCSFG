-- ============================================================
-- webCC AI 공통 DB — 무료 체험 추가 (2026-09-30)
-- (Claude는 운영 DB에 DDL을 실행하지 않습니다 - 직접 실행 필요)
--
-- ⚠ 실행 대상: 웹서버 MariaDB webcc_ai (root 등 관리자 계정)
--   ai_common_mariadb_create.sql 을 2026-09-30 이전 판으로 이미 실행한 경우에만 실행한다.
--   (새로 만드는 경우는 create 스크립트에 이미 들어 있음. 다시 실행해도 안전)
--
-- 내용
--   1) ai_feature.quota_period 컬럼 — 한도 기간 MONTH(매월) / ONCE(매장당 1회)
--   2) 무료 체험 기능 행 GOODS_TRANS_TRIAL — AI 기능 사용이 꺼진 매장도 매장당 1회 20행까지 실제 반영
--      다 쓰면 "사용하려면 설치 대리점에 연락하세요" 안내만 나온다 (구독 금액은 오프라인 관리)
-- ============================================================
SET NAMES utf8mb4;
USE webcc_ai;

ALTER TABLE ai_feature
  ADD COLUMN IF NOT EXISTS quota_period VARCHAR(10) NOT NULL DEFAULT 'MONTH'
      COMMENT '한도 기간 MONTH=매월 / ONCE=매장당 1회(무료 체험)' AFTER quota_unit;

INSERT IGNORE INTO ai_feature
  (feature_cd, feature_nm, primary_model_id, fallback_model_id, params_json,
   allow_kd, quota_unit, quota_period, monthly_limit, all_limit, batch_size, cache_min_ver, use_yn, memo, mod_usrid)
VALUES
  ('GOODS_TRANS_TRIAL', '상품 다국어 무료 체험', 'gpt-4o-mini', 'claude-haiku-4-5', NULL,
   'NONE', 'ROW', 'ONCE', 20, NULL, 40, 0, 'Y', 'AI 기능 사용이 꺼진 매장용. 다 쓰면 설치 대리점 안내', 'SYSTEM');

/* 확인용
SELECT feature_cd, feature_nm, allow_kd, quota_unit, quota_period, monthly_limit, use_yn FROM ai_feature;
-- 체험 사용 현황 (yyyymm = '000000' 이 매장당 1회 버킷)
SELECT cc_id, h_id, s_id, shop_id, used_cnt, mod_dt
  FROM ai_usage_month WHERE feature_cd = 'GOODS_TRANS_TRIAL' ORDER BY mod_dt DESC;
*/
