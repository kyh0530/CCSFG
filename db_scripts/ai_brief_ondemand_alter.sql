/* =============================================================
   AI 매출 브리핑 — "날짜를 골라 듣기" 방식으로 바꾸기 — 2026-10-01
   -------------------------------------------------------------
   실행 대상: 웹서버 MariaDB  webcc_ai  (HeidiSQL, UTF-8)
   선행: ai_brief_mariadb_create.sql · ai_brief_section_seed.sql
   두 번 실행해도 안전하다 (INSERT IGNORE / 조건부 UPDATE). 1062 중복 경고는 정상.

   왜: 배치(작업 스케줄러)·도착 알림은 관리할 곳이 많다 → 화면에서 날짜를 고르고 [브리핑 듣기] 를 누르면
       그때 만들어 재생한다 (한 번 만든 건 저장된 음성 재생).
       · 지난 날짜(최근 30일) = 그날의 "일일 보고" 하나 (새 시점 DAY)
       · 오늘 = 영업 시작 / 중간 보고 / 마감 보고 (처음 골라 둘 종류는 매장 영업 상태: 개점 전·영업 중·마감)
       · 매장 유형이 다양해 아침·점심·저녁 이름을 영업 시작·중간 보고·마감 보고로 바꾼다
   ============================================================= */

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
USE webcc_ai;

-- 1. 시점 이름 (매장 유형과 관계없는 이름으로)
UPDATE ai_brief_slot SET slot_nm = '영업 시작', memo = '어제(전 영업일) 매출 + 오늘 날씨·전망. 오늘을 고르고 개점 전이면 기본',  mod_usrid = 'SYSTEM' WHERE slot_cd = 'MORNING';
UPDATE ai_brief_slot SET slot_nm = '중간 보고', memo = '오늘 누른 시각까지의 매출 점검. 오늘을 고르고 영업 중이면 기본',       mod_usrid = 'SYSTEM' WHERE slot_cd = 'LUNCH';
UPDATE ai_brief_slot SET slot_nm = '마감 보고', memo = '오늘 하루 결산 (마감 전이면 지금까지). 오늘을 고르고 마감했으면 기본', mod_usrid = 'SYSTEM' WHERE slot_cd = 'CLOSE';

-- 2. 지난 날짜용 시점 — 그날 하루 (data_basis DATE)
INSERT IGNORE INTO ai_brief_slot
  (slot_cd, slot_nm, data_basis, default_time, max_analysis, max_suggest, max_chars, sort_ord, use_yn, memo, mod_usrid)
VALUES
  ('DAY', '일일 보고', 'DATE', '00:00', 4, 2, 600, 40, 'Y', '지난 날짜를 고르면 그날 하루 정리 (최근 MAX_PAST_DAYS 일)', 'SYSTEM');

-- 3. 단락 이름에서 시간대 말 빼기
UPDATE ai_brief_section SET section_nm = '하루 매출'          WHERE section_cd = 'DAILY_CMP'       AND section_nm = '어제 매출';
UPDATE ai_brief_section SET section_nm = '지금까지 장사 점검' WHERE section_cd = 'LUNCH_PROGRESS'  AND section_nm = '오전 장사 점검';
UPDATE ai_brief_section SET section_nm = '지금까지 인기 메뉴' WHERE section_cd = 'LUNCH_TOP_MENU'  AND section_nm = '오전 인기 메뉴';
UPDATE ai_brief_section SET section_nm = '남은 영업 준비'     WHERE section_cd = 'LUNCH_AFTERNOON' AND section_nm = '오후 준비';

-- 4. 일일 보고(DAY)에 쓸 단락 — 그날 하루 분석 + 장사 제안.
--    '오늘 전망'·오늘 날씨 예보로 판단하는 제안(날씨 대비·시즌 음료·비 오는 날 메뉴)은 지난 날짜엔 맞지 않아 뺀다.
UPDATE ai_brief_section
   SET brief_slot = CONCAT(brief_slot, ',DAY'), mod_usrid = 'SYSTEM'
 WHERE section_cd IN ('RECORD', 'MONTHLY_CMP', 'DAILY_CMP', 'WEEKLY_CMP', 'WEATHER_EFFECT', 'TOP_MENU',
                      'HQ_TOTAL', 'HQ_ALERT', 'HQ_RANK', 'HQ_MENU',
                      'SUG_IDLE_HOUR', 'SUG_MENU_DOWN', 'SUG_MENU_UP', 'SUG_ADD_ON', 'SUG_WEAK_DAY',
                      'SUG_TICKET_DOWN', 'SUG_COUNT_DOWN', 'SUG_CAFE_MORNING', 'SUG_CAFE_DESSERT',
                      'SUG_BAKERY_SELLOUT', 'SUG_BAKERY_LATE', 'SUG_BAKERY_WEEKEND',
                      'SUG_REST_LUNCH', 'SUG_REST_BREAK', 'SUG_REST_DRINK', 'SUG_PUB_EARLY', 'SUG_PUB_WEEKDAY')
   AND CONCAT(',', brief_slot, ',') NOT LIKE '%,DAY,%';

-- 5. 설정값
INSERT IGNORE INTO ai_brief_config (cfg_key, cfg_val, memo, mod_usrid)
VALUES
  ('MAX_PAST_DAYS', '30', '지난 브리핑을 고를 수 있는 날짜 범위(일). 음성 보관 일수(AUDIO_KEEP_DAYS)와 같게', 'SYSTEM'),
  ('REGEN_MIN',     '60', '오늘의 중간·마감 보고를 다시 누르면, 만든 지 이만큼(분) 지났을 때 새 매출로 다시 만든다', 'SYSTEM');

/* 확인용
SELECT slot_cd, slot_nm, data_basis FROM ai_brief_slot ORDER BY sort_ord;            -- 4행 (DAY 포함)
SELECT section_cd, section_nm, brief_slot FROM ai_brief_section WHERE brief_slot LIKE '%DAY%';   -- 27행
SELECT cfg_key, cfg_val FROM ai_brief_config WHERE cfg_key IN ('MAX_PAST_DAYS', 'REGEN_MIN');
*/
