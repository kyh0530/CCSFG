/* =============================================================
   AI 사용 한도를 "건수" → "금액(원)" 으로 바꾸기 — 2026-09-30
   -------------------------------------------------------------
   실행 대상: 웹서버 MariaDB  webcc_ai  (HeidiSQL 로 이 파일을 열어 전체 실행)

   왜: 앞으로 메뉴판 사진(OCR)·음성 등록 등 AI 기능이 늘어난다. 기능마다 "건"의 무게가 다르고
       (상품명 번역 1건 ≈ 0.05~0.4원, 사진 1장 ≈ 수 원), 모델마다 같은 토큰 요금이 6~8배 다르다.
       → 쓴 토큰을 모델 단가로 계산한 **금액(원)** 을 한도에서 빼고,
         모든 AI 기능이 **매장당 한 통장(월 3,000원)** 을 같이 쓰게 한다.

   하는 일
     1. ai_usage_month.used_amt 컬럼 추가 (매장·월별 사용 금액, 원)
     2. ai_feature 'AI_AMT' 행 추가 — 실제 기능이 아니라 "매장당 월 AI 사용 금액 한도" 설정 행 (3,000원)
        AI 관리 > 엔진·모델 > 기능 목록에서 금액을 바꿀 수 있다 (브랜드 공통(ALL) 버킷도 같은 금액)
     3. 상품 다국어(GOODS_TRANS) 한도 단위를 금액(AMT)으로
        · 무료 체험(GOODS_TRANS_TRIAL, 20개 1회)은 그대로 "반영 행" 단위
        · CC 마스터는 지금처럼 한도 없이 기록만

   환율: 1달러 = 1,400원 (backend/.env WEBCC_AI_KRW_PER_USD 로 바꿀 수 있음, AI 관리 통계의 원 환산과 같은 값)
   참고 요금 (상품명 40개 1회 번역): GPT-4o-mini ≈ 2원 / Claude Haiku 4.5 ≈ 14원
        → 월 3,000원 ≈ 상품명 8천 개(Haiku) ~ 6만 개(4o-mini). 같은 이름 재사용분은 요금 없음

   ※ 백엔드(금액 한도 코드)를 먼저 배포한 뒤 실행한다. 이 SQL 전에는 계속 건수 한도로 동작한다.
   ※ 두 번 실행해도 안전하다.
   ============================================================= */

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
USE webcc_ai;

-- 1. 사용 금액 컬럼
ALTER TABLE ai_usage_month
  ADD COLUMN IF NOT EXISTS used_amt DECIMAL(14,4) NOT NULL DEFAULT 0
  COMMENT '사용 금액(원) — 금액 한도(quota_unit=AMT) 공용 버킷 feature_cd=AI_AMT' AFTER used_cnt;

-- 2. 매장당 월 AI 사용 금액 한도 (모든 금액 한도 기능 공통)
INSERT IGNORE INTO ai_feature
  (feature_cd, feature_nm, primary_model_id, fallback_model_id, params_json,
   allow_kd, quota_unit, quota_period, monthly_limit, all_limit, batch_size, cache_min_ver, use_yn, memo, mod_usrid)
VALUES
  ('AI_AMT', '매장 월 AI 사용 금액 한도 (공통)', 'gpt-4o-mini', NULL, NULL,
   'NONE', 'AMT', 'MONTH', 3000, NULL, 40, 0, 'Y',
   '실제 기능 아님. 단위가 AMT 인 모든 AI 기능이 매장당 이 금액(원)을 같이 쓴다. 모델·배치 설정은 쓰지 않음', 'SYSTEM');

-- 3. 상품 다국어 → 금액 한도
UPDATE ai_feature
   SET quota_unit = 'AMT',
       memo = CONCAT(IFNULL(memo, ''), IF(IFNULL(memo, '') = '', '', ' / '),
                     '2026-09-30 금액 한도(AI_AMT 공용)로 변경'),
       mod_usrid = 'SYSTEM'
 WHERE feature_cd = 'GOODS_TRANS' AND quota_unit <> 'AMT';

/* 확인용
SELECT feature_cd, feature_nm, quota_unit, quota_period, monthly_limit, all_limit, use_yn FROM ai_feature;
SHOW COLUMNS FROM ai_usage_month LIKE 'used_amt';

-- 이번 달 매장별 사용 금액
SELECT cc_id, h_id, s_id, shop_id, used_amt
  FROM ai_usage_month WHERE yyyymm = DATE_FORMAT(NOW(), '%Y%m') AND feature_cd = 'AI_AMT'
 ORDER BY used_amt DESC;

-- 되돌리기 (건수 한도로)
-- UPDATE ai_feature SET quota_unit = 'ITEM' WHERE feature_cd = 'GOODS_TRANS';
*/
