-- ============================================================
-- AI 매출 브리핑 — 영업 시작(매장)을 "어제 보고"에서 "오늘 준비"로 (2026-10-02)
-- (Claude는 운영 DB에 DDL을 실행하지 않습니다 - 직접 실행 필요)
--
-- ⚠ 실행 대상: 웹서버 MariaDB webcc_ai (HeidiSQL, 관리자 계정). 다시 실행해도 안전.
--   백엔드(brief_sections.py 의 prep_forecast 집계 함수)를 먼저 배포한 뒤 실행한다.
--
-- 내용 (매장 브리핑만 — 본사 브리핑은 그대로)
--   1) 새 단락 PREP_FORECAST '오늘 준비' — 휴일 뺀 최근 4주 같은 요일로 오늘 예상 매출·범위·결제 건수,
--      많이 나갈 메뉴 준비량(같은 요일 평균, 음료는 잔), 가장 바쁜 시간, 요즘 흐름
--   2) 어제 보고 단락(하루 매출·인기 메뉴·기록 알림·날씨 영향)은 영업 시작에서 빼고 일일 보고(지난 날짜)에만
--      → 어제 매출은 브리핑 화면에서 어제 날짜를 고르면 '일일 보고'로 들을 수 있다
--   3) '오늘 전망'(TODAY_OUTLOOK)은 '오늘 준비'가 대신하므로 사용 안 함
--   지난달 결산(월초)·지난주 요약(월요일)·제안 단락들은 그대로 둔다. 바꾸려면 AI 관리 > 브리핑 단락 탭.
-- ============================================================
SET NAMES utf8mb4;
USE webcc_ai;

-- 1) 오늘 준비 (분석 단락 · 매장 · 영업 시작) — 우선순위 3(가장 먼저 고름), 말하는 순서 5(맨 앞)
INSERT IGNORE INTO ai_brief_section
  (section_cd, section_nm, section_type, target_type, biz_type, data_query, data_params, trigger_type, trigger_value,
   priority, brief_slot, sort_ord, tone_hint, msg_template, cooldown_days, min_hist_days, memo, mod_usrid)
VALUES
  ('PREP_FORECAST', '오늘 예상', 'A', 'S', NULL, 'prep_forecast', '{"weeks": 4, "drink_n": 2, "menu_n": 3}', 'DAILY', NULL,
   3, 'MORNING', 5, '오늘 흐름을 미리 알려 주는 차분한 톤', '{say}', 0, 14,
   '영업 시작 — 휴일 뺀 최근 4주 같은 요일로 오늘 예상 매출·범위·결제, 평소 나간 양(음료 하루 잔 수·많이 나간 음료, 음료 외 메뉴 수량 — 참고치), 바쁜 시간, 요즘 흐름 (2026-10-02)', 'SYSTEM');

-- 2) 어제 보고 단락은 영업 시작에서 빼고 일일 보고에만
UPDATE ai_brief_section
   SET brief_slot = TRIM(BOTH ',' FROM REPLACE(CONCAT(',', brief_slot, ','), ',MORNING,', ',')),
       mod_usrid = 'SYSTEM'
 WHERE section_cd IN ('DAILY_CMP', 'TOP_MENU', 'RECORD', 'WEATHER_EFFECT')
   AND CONCAT(',', brief_slot, ',') LIKE '%,MORNING,%';

-- 3) 오늘 전망은 오늘 준비가 대신
UPDATE ai_brief_section SET use_yn = 'N', mod_usrid = 'SYSTEM' WHERE section_cd = 'TODAY_OUTLOOK';

-- 시점 설명
UPDATE ai_brief_slot
   SET memo = '오늘 준비 — 최근 같은 요일 기준 예상 매출·메뉴 준비량·바쁜 시간 + 제안. 어제 매출은 일일 보고(어제 날짜)로',
       mod_usrid = 'SYSTEM'
 WHERE slot_cd = 'MORNING';

/* 확인용
SELECT section_cd, section_nm, brief_slot, priority, sort_ord, use_yn
  FROM ai_brief_section
 WHERE section_cd IN ('PREP_FORECAST', 'DAILY_CMP', 'TOP_MENU', 'RECORD', 'WEATHER_EFFECT', 'TODAY_OUTLOOK')
 ORDER BY section_cd;
-- 기대: PREP_FORECAST=MORNING / DAILY_CMP·TOP_MENU·RECORD·WEATHER_EFFECT=DAY / TODAY_OUTLOOK use_yn=N

-- 되돌리기
-- UPDATE ai_brief_section SET brief_slot = 'MORNING,DAY' WHERE section_cd IN ('DAILY_CMP', 'TOP_MENU', 'RECORD', 'WEATHER_EFFECT');
-- UPDATE ai_brief_section SET use_yn = 'Y' WHERE section_cd = 'TODAY_OUTLOOK';
-- UPDATE ai_brief_section SET use_yn = 'N' WHERE section_cd = 'PREP_FORECAST';
*/
