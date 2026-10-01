/* =============================================================
   AI 매출 브리핑 — 단락 마스터 초안 (기획서 7장 분석 · 8장 제안) — 2026-10-01
   -------------------------------------------------------------
   실행 대상: 웹서버 MariaDB  webcc_ai  (ai_brief_mariadb_create.sql 다음에 실행, HeidiSQL UTF-8)
   두 번 실행해도 안전하다 (INSERT IGNORE — 이미 있는 단락은 그대로 둔다. 고친 값을 덮어쓰지 않음).
   ※ 이미 넣은 DB 는 이 파일을 다시 돌려도 이름·DAY 시점이 바뀌지 않는다 → ai_brief_ondemand_alter.sql 실행.

   ※ 박대버핏님·점주 의견으로 고칠 초안이다. 임계값은 trigger_value('키=값' 콤마 목록)만 고쳐 튜닝한다.
     data_query 는 SQL 이 아니라 코드(backend/ai/brief/brief_sections.py HANDLERS)에 등록된 집계 함수 키다.
     data_params(JSON) 는 계산 방식(시간대·요일 묶음·분류 등), msg_template 은 제안 단락의 기본 문구
     (AI 실패 시 근거 문장 뒤에 그대로 붙는다. {season_drink} 같은 자리표시자는 집계 결과 값).
   ※ 단락 끄기: UPDATE ai_brief_section SET use_yn = 'N' WHERE section_cd = '...';
   ※ 업종 전용 제안(biz_type)은 매장 브리핑 설정에서 업종을 고른 매장에만 나간다. 업종이 없으면 공통 제안만.
   ※ 바꾼 뒤 1분 안에 반영된다 (설정 60초 캐시).
   ============================================================= */

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
USE webcc_ai;

INSERT IGNORE INTO ai_brief_section
  (section_cd, section_nm, section_type, target_type, biz_type, data_query, data_params, trigger_type, trigger_value, priority, brief_slot, sort_ord, tone_hint, msg_template, cooldown_days, min_hist_days, memo, mod_usrid)
VALUES
  ('RECORD', '기록 알림', 'A', 'S', NULL, 'record', '{"min_days": 30, "year_min_days": 60}', 'METRIC', NULL, 1, 'MORNING,DAY', 5, '진심으로 축하하는 톤', NULL, 0, 30, '어제 매출이 개업 후/올해 최고면 축하', 'SYSTEM'),
  ('MONTHLY_CMP', '지난달 결산', 'A', 'S', NULL, 'monthly_cmp', NULL, 'MONTH_FIRST', NULL, 5, 'MORNING,DAY', 15, '담백하게', NULL, 0, 0, '매월 첫 브리핑(1~7일 중 처음): 월 매출, 전월·전년 동월 대비, 월 베스트 메뉴', 'SYSTEM'),
  ('DAILY_CMP', '하루 매출', 'A', 'S', NULL, 'sales_cmp', NULL, 'DAILY', NULL, 10, 'MORNING,DAY', 10, '담백하게', NULL, 0, 0, '어제 매출, 전주 같은 요일 대비, 건수·객단가', 'SYSTEM'),
  ('WEEKLY_CMP', '지난주 요약', 'A', 'S', NULL, 'weekly_cmp', NULL, 'WEEKDAY', 'MON', 15, 'MORNING,DAY', 20, NULL, NULL, 0, 0, '월요일: 주간 매출, 전주 대비, 가장 좋았던/약했던 요일', 'SYSTEM'),
  ('TODAY_OUTLOOK', '오늘 전망', 'A', 'S', NULL, 'today_outlook', NULL, 'DAILY', NULL, 20, 'MORNING', 40, '기운 나게', NULL, 0, 56, '오늘 요일·날씨, 최근 4주 같은 요일 평균 매출과 바쁜 시간대. 개업 8주 미만 제외', 'SYSTEM'),
  ('WEATHER_EFFECT', '날씨 영향', 'A', 'S', NULL, 'weather_effect', '{"min_days": 3}', 'WEATHER', 'RAIN,SNOW,HEAT>=33,COLD<=-5', 25, 'MORNING,DAY', 35, NULL, NULL, 0, 56, '어제 비·눈·폭염·한파였으면 같은 날씨 날의 과거 평균 대비. 개업 8주 미만 제외', 'SYSTEM'),
  ('TOP_MENU', '인기 메뉴', 'A', 'S', NULL, 'top_menu', '{"top_n": 3, "surge": true, "surge_ratio": 1.8, "surge_min_qty": 10}', 'DAILY', NULL, 30, 'MORNING,DAY', 30, NULL, NULL, 0, 0, '어제 판매 상위 3개(금액순), 평소 같은 요일보다 1.8배 이상 팔린 메뉴', 'SYSTEM'),
  ('LUNCH_PROGRESS', '지금까지 장사 점검', 'A', 'S', NULL, 'sales_cmp', NULL, 'DAILY', NULL, 10, 'LUNCH', 10, '담백하게', NULL, 0, 0, '지금까지 매출, 전주 같은 요일 같은 시각까지 대비, 건수', 'SYSTEM'),
  ('LUNCH_TOP_MENU', '지금까지 인기 메뉴', 'A', 'S', NULL, 'top_menu', '{"top_n": 3, "surge": false}', 'DAILY', NULL, 20, 'LUNCH', 20, NULL, NULL, 0, 0, '오전 판매 상위 3개', 'SYSTEM'),
  ('LUNCH_AFTERNOON', '남은 영업 준비', 'A', 'S', NULL, 'afternoon_outlook', NULL, 'DAILY', NULL, 30, 'LUNCH', 30, '기운 나게', NULL, 0, 0, '오후 날씨 예보, 지난주 같은 요일 이 시각 이후 매출과 바쁜 시간대', 'SYSTEM'),
  ('CLOSE_SUMMARY', '오늘 결산', 'A', 'S', NULL, 'sales_cmp', NULL, 'DAILY', NULL, 10, 'CLOSE', 10, '수고를 알아주는 톤', NULL, 0, 0, '오늘 매출(마감 전이면 지금까지), 전주 같은 요일 대비, 건수·객단가', 'SYSTEM'),
  ('CLOSE_TOP_MENU', '오늘 인기 메뉴', 'A', 'S', NULL, 'top_menu', '{"top_n": 3, "surge": true, "surge_ratio": 1.8, "surge_min_qty": 10}', 'DAILY', NULL, 20, 'CLOSE', 20, NULL, NULL, 0, 0, '오늘 판매 상위 3개, 평소 대비 급증 메뉴', 'SYSTEM'),
  ('CLOSE_TOMORROW', '내일 예고', 'A', 'S', NULL, 'tomorrow_outlook', NULL, 'DAILY', NULL, 30, 'CLOSE', 30, NULL, NULL, 0, 0, '내일 요일·날씨 예보, 지난주 같은 요일 매출', 'SYSTEM'),
  ('HQ_TOTAL', '전체 매출', 'A', 'H', NULL, 'hq_total', NULL, 'DAILY', NULL, 10, 'MORNING,DAY', 10, '담백하게', NULL, 0, 0, '브랜드 전 매장 합계, 전주 같은 요일 대비, 영업 매장 수', 'SYSTEM'),
  ('HQ_ALERT', '부진 지점 경보', 'A', 'H', NULL, 'hq_alert', NULL, 'TREND', 'weeks=3,drop_pct=-10', 15, 'MORNING,DAY', 30, '차분하게', NULL, 0, 0, '3주 연속 매출이 줄고 4주 전보다 10% 이상 줄어든 매장 (최대 3곳)', 'SYSTEM'),
  ('HQ_RANK', '지점 순위', 'A', 'H', NULL, 'hq_rank', '{"top_n": 3, "min_shops": 4}', 'DAILY', NULL, 20, 'MORNING,DAY', 20, NULL, NULL, 0, 0, '전주 같은 요일 대비 증감률 상위·하위 3개 매장 (매장 4곳 이상)', 'SYSTEM'),
  ('HQ_MENU', '전체 메뉴 동향', 'A', 'H', NULL, 'hq_menu', '{"top_n": 3, "min_qty": 20, "new_days": 28}', 'WEEKDAY', 'MON', 25, 'MORNING,DAY', 40, NULL, NULL, 0, 0, '월요일: 전 매장 메뉴 판매 증감 상위·하위, 28일 안에 등록한 신메뉴 판매', 'SYSTEM'),
  ('SUG_WEATHER_PREP', '날씨 대비 준비', 'S', 'S', NULL, 'weather_menu', '{"rise_pct": 20, "min_avg": 3, "min_days": 3}', 'WEATHER', 'RAIN,SNOW,HEAT>=33,COLD<=-5', 45, 'MORNING', 900, '챙겨 주는 톤', '오늘 같은 날엔 이 메뉴가 잘 나가니 재료를 넉넉히 준비하세요.', 0, 56, '오늘 비·눈·폭염·한파 예보 + 최근 6개월 같은 날씨에 하루 평균 판매가 20% 이상 늘었던 메뉴', 'SYSTEM'),
  ('SUG_IDLE_HOUR', '한가한 시간대', 'S', 'S', NULL, 'idle_hour', '{"window": 2}', 'TREND', 'max_share=7,weeks=4', 50, 'MORNING,DAY', 910, '격려하게', '이 시간대에 세트 할인이나 타임 이벤트를 걸어보세요.', 14, 28, '영업시간(판매 데이터 추정) 중 2시간대 매출 비중이 4주 연속 7% 미만. 문 연 첫·마지막 시간 제외', 'SYSTEM'),
  ('SUG_MENU_DOWN', '판매 줄어드는 메뉴', 'S', 'S', NULL, 'menu_trend', '{"dir": "down"}', 'TREND', 'weeks=3,drop_pct=-30,min_qty=10', 55, 'MORNING,DAY', 920, NULL, '메뉴판 위치를 바꾸거나 인기 메뉴와 세트로 묶어보세요. 계속되면 메뉴 정리도 검토해보세요.', 21, 28, '메뉴 판매량 3주 연속 하락, 4주 전보다 30% 이상 감소 (4주 전 주당 10개 이상)', 'SYSTEM'),
  ('SUG_MENU_UP', '반응 좋은 메뉴', 'S', 'S', NULL, 'menu_trend', '{"dir": "up"}', 'TREND', 'weeks=2,rise_pct=30,min_qty=5', 60, 'MORNING,DAY', 930, '기분 좋게', '요즘 반응이 좋으니 재료를 넉넉히 준비하고 잘 보이는 곳에 올려보세요.', 14, 21, '메뉴 판매량 2주 연속 30% 이상 증가 (3주 전 주당 5개 이상)', 'SYSTEM'),
  ('SUG_ADD_ON', '함께 팔 사이드', 'S', 'S', NULL, 'add_on', NULL, 'METRIC', 'single_pct=70,min_receipts=30', 65, 'MORNING,DAY', 940, NULL, '이 메뉴와 같이 나갈 사이드를 추천해보세요. 객단가를 올릴 수 있습니다.', 21, 28, '가장 많이 팔린 메뉴(4주) 주문 중 그 메뉴 하나만 결제한 비율 70% 이상', 'SYSTEM'),
  ('SUG_WEAK_DAY', '약한 요일', 'S', 'S', NULL, 'weak_day', NULL, 'TREND', 'weeks=4', 70, 'MORNING,DAY', 950, NULL, '이 요일만의 한정 메뉴나 SNS 공지를 해보세요.', 28, 28, '4주 내내 같은 요일이 그 주 최저 매출 (주 5일 이상 영업)', 'SYSTEM'),
  ('SUG_TICKET_DOWN', '객단가 하락', 'S', 'S', NULL, 'ticket_trend', '{"mode": "ticket"}', 'TREND', 'weeks=4,tol_pct=10', 75, 'MORNING,DAY', 960, NULL, '손님 수는 그대로인데 1인 결제액이 줄고 있습니다. 세트나 추가 주문 유도를 해보세요.', 28, 28, '객단가 4주 연속 하락, 결제 건수 변화 10% 이내', 'SYSTEM'),
  ('SUG_COUNT_DOWN', '손님 감소', 'S', 'S', NULL, 'ticket_trend', '{"mode": "count"}', 'TREND', 'weeks=4,tol_pct=10', 76, 'MORNING,DAY', 970, NULL, '방문 손님이 줄고 있습니다. 간판, SNS, 배달앱 노출을 점검해보세요.', 28, 28, '결제 건수 4주 연속 하락, 객단가 변화 10% 이내', 'SYSTEM'),
  ('SUG_CAFE_SEASON', '시즌 음료', 'S', 'S', 'CAFE', 'season_temp', NULL, 'METRIC', 'hot=25,cold=10,days=7', 35, 'MORNING', 900, NULL, '{season_drink} 음료가 많이 나갈 시기입니다. 시즌 메뉴를 앞에 배치해보세요.', 60, 0, '오늘 최고기온이 처음 25도 이상(직전 7일 모두 미만) 또는 처음 10도 이하', 'SYSTEM'),
  ('SUG_CAFE_MORNING', '모닝 세트', 'S', 'S', 'CAFE', 'receipt_mix', '{"mode": "only", "a_cat": "DRINK", "hr_from": 7, "hr_to": 10}', 'METRIC', 'share_min=25,ratio_min=80,min_receipts=30', 40, 'MORNING,DAY', 910, NULL, '출근 손님에게 음료와 빵을 묶은 모닝 세트를 제안해보세요.', 28, 28, '7~10시 매출 비중 25% 이상 + 그 시간 주문의 80% 이상이 음료만 결제 (음료 = 소분류명 CAT_KW_DRINK)', 'SYSTEM'),
  ('SUG_CAFE_DESSERT', '디저트 함께', 'S', 'S', 'CAFE', 'receipt_mix', '{"mode": "with_b", "a_cat": "DRINK", "b_cat": "DESSERT"}', 'METRIC', 'ratio_max=10,min_receipts=50', 42, 'MORNING,DAY', 920, NULL, '음료와 디저트를 함께 주문하면 소액 할인을 걸어보세요.', 28, 28, '음료 주문 중 디저트 동시 구매율 10% 미만 (디저트 = CAT_KW_DESSERT)', 'SYSTEM'),
  ('SUG_BAKERY_SELLOUT', '조기 품절 빵', 'S', 'S', 'BAKERY', 'sellout', '{"cat": "BREAD"}', 'TREND', 'days=3,early_hours=3,min_qty=3', 38, 'MORNING,DAY', 900, NULL, '이 빵은 일찍 다 팔리는 것 같습니다. 생산량을 늘려보세요.', 14, 28, '특정 빵의 마지막 판매 시각이 3일 연속 마감(판매 데이터 추정) 3시간 전', 'SYSTEM'),
  ('SUG_BAKERY_LATE', '마감 시간대', 'S', 'S', 'BAKERY', 'close_share', NULL, 'METRIC', 'max_share=5,hours=2', 40, 'MORNING,DAY', 910, NULL, '마감 시간대 손님이 적습니다. 마감 세일이나 묶음 판매를 고려해보세요.', 21, 28, '마감 전 2시간 매출 비중 5% 미만', 'SYSTEM'),
  ('SUG_BAKERY_WEEKEND', '주말 선물 세트', 'S', 'S', 'BAKERY', 'weekday_ratio', '{"a_days": [5, 6], "b_days": [0, 1, 2, 3, 4], "op": "ge", "a_nm": "주말", "b_nm": "평일"}', 'METRIC', 'ratio=1.5', 45, 'MORNING,DAY', 920, NULL, '주말에 선물용 박스나 대용량 세트를 준비해보세요.', 60, 28, '주말 하루 평균 매출이 평일의 1.5배 이상', 'SYSTEM'),
  ('SUG_REST_LUNCH', '저녁 메뉴', 'S', 'S', 'REST', 'hour_share', '{"ranges": [{"from": 11, "to": 14, "op": "ge", "pct": 60}, {"from": 17, "to": 21, "op": "lt", "pct": 25}]}', 'METRIC', NULL, 40, 'MORNING,DAY', 900, NULL, '저녁 손님을 위한 저녁 전용 메뉴나 모임 세트를 만들어보세요.', 28, 28, '점심(11~14시) 매출 비중 60% 이상, 저녁(17~21시) 25% 미만', 'SYSTEM'),
  ('SUG_REST_BREAK', '브레이크타임', 'S', 'S', 'REST', 'hour_share', '{"ranges": [{"from": 15, "to": 17, "op": "lt", "pct": 3}], "open_around": [15, 17]}', 'METRIC', NULL, 42, 'MORNING,DAY', 910, NULL, '브레이크타임을 두거나 이 시간에 배달과 포장에 집중해보세요.', 28, 28, '15~17시 매출 비중 3% 미만 (그 앞뒤로는 영업 중)', 'SYSTEM'),
  ('SUG_REST_DRINK', '주류 함께', 'S', 'S', 'REST', 'receipt_mix', '{"mode": "any", "a_cat": "ALCOHOL"}', 'METRIC', 'ratio_max=15,min_receipts=50', 44, 'MORNING,DAY', 920, NULL, '주류와 어울리는 메뉴 조합을 추천해보세요.', 28, 28, '주류 동시 주문율 15% 미만 (주류 판매 매장만, 주류 = CAT_KW_ALCOHOL)', 'SYSTEM'),
  ('SUG_PUB_RAIN', '비 오는 날 메뉴', 'S', 'S', 'PUB', 'weather_menu', '{"cat": "JEONTANG", "rise_pct": 20, "min_avg": 2, "min_days": 3}', 'WEATHER', 'RAIN', 38, 'MORNING', 900, NULL, '비 오는 날 잘 나가는 메뉴를 SNS나 입간판으로 알려보세요.', 0, 56, '비 예보 + 최근 6개월 비 오는 날 전·탕류(CAT_KW_JEONTANG) 판매 20% 이상 증가', 'SYSTEM'),
  ('SUG_PUB_EARLY', '해피아워', 'S', 'S', 'PUB', 'hour_share', '{"ranges": [{"from": 18, "to": 20, "op": "lt", "pct": 15}]}', 'METRIC', NULL, 40, 'MORNING,DAY', 910, NULL, '이른 저녁 손님을 위한 해피아워를 걸어보세요.', 28, 28, '18~20시 매출 비중 15% 미만', 'SYSTEM'),
  ('SUG_PUB_WEEKDAY', '평일 손님', 'S', 'S', 'PUB', 'weekday_ratio', '{"a_days": [0, 1, 2, 3], "b_days": [4, 5], "op": "lt", "a_nm": "월요일부터 목요일까지", "b_nm": "금요일과 토요일"}', 'METRIC', 'ratio=0.4', 42, 'MORNING,DAY', 920, NULL, '평일 모임 예약 혜택이나 평일 한정 메뉴를 검토해보세요.', 28, 28, '월~목 하루 평균 매출이 금·토의 40% 미만', 'SYSTEM');

/* 확인용
SELECT section_type, target_type, IFNULL(biz_type, '공통') AS biz, brief_slot, COUNT(*)
  FROM ai_brief_section GROUP BY section_type, target_type, biz_type, brief_slot;
SELECT section_cd, section_nm, data_query, trigger_type, trigger_value, cooldown_days FROM ai_brief_section ORDER BY brief_slot, section_type, priority;
*/
