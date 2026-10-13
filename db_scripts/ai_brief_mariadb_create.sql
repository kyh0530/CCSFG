/* =============================================================
   AI 매출 브리핑 — 테이블 생성 (1단계 DB) — 2026-10-01
   -------------------------------------------------------------
   실행 대상: 웹서버 MariaDB  webcc_ai  (HeidiSQL 로 이 파일을 UTF-8 로 열어 전체 실행)
   (Claude 는 운영 DB 에 DDL 을 실행하지 않습니다 — 직접 실행 필요)

   선행: ai_common_mariadb_create.sql (AI 공통 DB) · ai_quota_amount_alter.sql (금액 한도 AI_AMT 행)
   계정: webcc_ai 계정은 webcc_ai.* 전체 권한이라 새 테이블에 따로 GRANT 하지 않아도 된다.
   두 번 실행해도 안전하다 (CREATE TABLE IF NOT EXISTS / INSERT IGNORE).

   기획서: docs/webcc-ai-briefing-spec.md  ·  개발 결정: docs/AI_매출브리핑_설계.md
   기획서와 다른 점 (2026-10-01 사용자 결정)
     · 테이블은 센터 SQL Server 가 아니라 이 공통 DB 에 둔다.
       매장 마스터(shop)에 컬럼을 추가하지 않고 ai_brief_target 에 브리핑 설정을 둔다.
       → 센터 DB·신화 서버 DDL 없음, 배치는 운영 SQL Server 를 읽기(WITH(NOLOCK))만 한다.
     · 기획서의 AI_USE_YN = 기존 인증 DB CUBE_ACCDT.SHOP.SHOP_AI_YN (모든 AI 기능 공통, 컬럼 추가 없음)
     · DATA_QUERY 에 SQL 문을 저장하지 않는다. 코드에 등록된 집계 함수 키 + 파라미터(JSON)만 둔다.
     · 비용은 모든 AI 기능 공용 통장(AI_AMT, 매장당 월 금액 한도)에서 뺀다 (AI 문장 + 음성 요금).
     · 대상 키 = (cc_id, h_id, s_id, shop_id). 본사용 브리핑은 브랜드 단위로 shop_id = 'ALL'.
     · 테이블명은 공통 DB 명명 규칙(ai_ 소문자)에 맞췄다 (TB_AI_BRIEF_* → ai_brief_*).

   구성 (10개)
     ai_brief_slot         브리핑 시점 마스터 (영업 시작·중간 보고·마감 보고·일일 보고)       ← TB_AI_BRIEF_SLOT
     ai_brief_section      브리핑 단락 마스터 (분석·제안)                  ← TB_AI_BRIEF_SECTION
     ai_brief_biz_type     업종 코드 마스터 (카페·베이커리·일반음식점·주점) ← 기획서 미결 → 마스터로
     ai_brief_target       매장·본사별 브리핑 설정                         ← 기획서 3-3 (매장 마스터 컬럼 대신)
     ai_brief_target_slot  매장·본사별 시점 설정 (사용 여부·수신 시각)      ← TB_AI_BRIEF_STORE_SLOT
     ai_brief_log          브리핑 이력 (문장·음성 파일·청취·피드백)          ← TB_AI_BRIEF_LOG
     ai_brief_log_section  브리핑에 들어간 단락 (재발동 금지 판정·효과 추적)  ← 추가
     ai_brief_config       설정값 (음성 보관일 등)                           ← 추가
     ai_brief_push         브리핑 도착 알림 받을 사용자 (대상별)              ← 추가 (기기·키는 인증 DB push_subscription 재사용)
     ai_brief_weather      기상청 단기예보 캐시 (격자·날짜별, 같은 격자 매장 공유) ← 추가

   단락 마스터(기획서 7·8장 초안)는 ai_brief_section_seed.sql 로 넣는다 (집계 함수 키가 코드와 맞아야 함).
   실행 순서: 이 파일 → ai_brief_section_seed.sql → ai_brief_ondemand_alter.sql (2026-10-01 날짜 골라 듣기 방식)
   ※ 2026-10-01 배치·알림 대신 화면에서 날짜를 골라 그때 만드는 방식으로 바꿨다. 시점(수신 시각)·알림 표는
     배치를 다시 쓸 때를 위해 남겨 둔다.
   ============================================================= */

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
USE webcc_ai;

-- ------------------------------------------------------------
-- 1. ai_brief_slot : 브리핑 시점 마스터
--    시점 종류는 이 표, 매장별 사용 여부·시각은 ai_brief_target_slot.
--    (시점을 고정 3종으로 할지 매장이 자유롭게 정할지는 미결 — 어느 쪽이든 구조는 그대로)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_brief_slot (
  slot_cd           VARCHAR(20)   NOT NULL COMMENT '시점 코드 (MORNING / LUNCH / CLOSE)',
  slot_nm           VARCHAR(50)   NOT NULL COMMENT '화면 표시명',
  data_basis        VARCHAR(20)   NOT NULL COMMENT 'PREV_DAY=어제 마감 매출 / TODAY_NOW=오늘 실행 시각까지 / TODAY_FINAL=오늘 최종 매출',
  default_time      CHAR(5)       NOT NULL COMMENT '기본 수신 시각 HH:MM (매장별 설정이 없을 때)',
  max_analysis      TINYINT       NOT NULL DEFAULT 4 COMMENT '분석 단락 상한',
  max_suggest       TINYINT       NOT NULL DEFAULT 2 COMMENT '제안 단락 상한',
  max_chars         SMALLINT      NOT NULL DEFAULT 600 COMMENT '브리핑 문장 길이 상한(자)',
  sort_ord          INT           NOT NULL DEFAULT 0,
  use_yn            CHAR(1)       NOT NULL DEFAULT 'Y',
  memo              VARCHAR(500)  NULL,
  mod_usrid         VARCHAR(30)   NULL,
  mod_dt            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (slot_cd)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 브리핑 시점';

-- ------------------------------------------------------------
-- 2. ai_brief_section : 브리핑 단락 마스터 (배포 없이 추가·수정·튜닝)
--    data_query 에는 SQL 문을 넣지 않는다 — 코드(backend/ai/brief)에 등록된 집계 함수 키만 실행한다.
--    임계값·말투·문구·우선순위·시점은 이 표만 고쳐서 튜닝한다.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_brief_section (
  section_cd        VARCHAR(30)   NOT NULL COMMENT '단락 코드 (DAILY_CMP, SUG_IDLE_HOUR 등)',
  section_nm        VARCHAR(50)   NOT NULL COMMENT '단락 이름 (예: 어제 매출)',
  section_type      CHAR(1)       NOT NULL DEFAULT 'A' COMMENT 'A=분석 단락 / S=제안 단락',
  target_type       CHAR(1)       NOT NULL DEFAULT 'S' COMMENT 'S=매장용 / H=본사용 / B=공통 (추후 지역 관리자 코드 추가)',
  biz_type          VARCHAR(20)   NULL     COMMENT '업종 코드 (ai_brief_biz_type). NULL=전 업종',
  data_query        VARCHAR(60)   NOT NULL COMMENT '집계 함수 키 — 코드에 등록된 이름만 실행 (SQL 문 저장 금지)',
  data_params       TEXT          NULL     COMMENT '집계 함수 파라미터 JSON (예: {"top_n":3})',
  trigger_type      VARCHAR(20)   NOT NULL DEFAULT 'DAILY' COMMENT 'DAILY / WEEKDAY / MONTH_FIRST / WEATHER / METRIC / TREND',
  trigger_value     VARCHAR(200)  NULL     COMMENT '발동 조건 값 (예: MON / RAIN / 전주동요일대비매출<=-15)',
  priority          INT           NOT NULL DEFAULT 100 COMMENT '같은 날 여러 단락 발동 시 우선순위 (작을수록 먼저)',
  brief_slot        VARCHAR(50)   NOT NULL DEFAULT 'MORNING' COMMENT '나가는 시점 (MORNING,LUNCH,CLOSE — 복수는 콤마)',
  sort_ord          INT           NOT NULL DEFAULT 0 COMMENT '브리핑 안 표시 순서',
  tone_hint         VARCHAR(200)  NULL     COMMENT 'AI 에 넘길 말투 힌트 (예: 격려하는 톤)',
  msg_template      VARCHAR(500)  NULL     COMMENT '기본 문구 — AI 실패·한도 소진 시 이 문구로 조립',
  cooldown_days     INT           NOT NULL DEFAULT 0 COMMENT '같은 단락 재발동 금지 기간(일). 0=없음',
  min_hist_days     INT           NOT NULL DEFAULT 0 COMMENT '판매 이력이 이 일수 미만인 매장은 제외 (비교 데이터 부족, 예: 56=8주)',
  use_yn            CHAR(1)       NOT NULL DEFAULT 'Y',
  memo              VARCHAR(500)  NULL,
  mod_usrid         VARCHAR(30)   NULL,
  mod_dt            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (section_cd),
  KEY ix_ai_brief_section_use (use_yn, target_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 브리핑 단락';

-- ------------------------------------------------------------
-- 3. ai_brief_biz_type : 업종 코드 마스터
--    업종 코드 체계는 기획서 미결 — 코드를 이 표에서 늘리고 줄인다.
--    같은 이름은 기존 센터 DB BIZ_COST_MST.biz_cd (CAFE / BAKERY / PUB) 와 맞췄다.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_brief_biz_type (
  biz_type          VARCHAR(20)   NOT NULL,
  biz_nm            VARCHAR(50)   NOT NULL,
  sort_ord          INT           NOT NULL DEFAULT 0,
  use_yn            CHAR(1)       NOT NULL DEFAULT 'Y',
  memo              VARCHAR(500)  NULL,
  mod_usrid         VARCHAR(30)   NULL,
  mod_dt            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (biz_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 브리핑 업종';

-- ------------------------------------------------------------
-- 4. ai_brief_target : 매장·본사별 브리핑 설정 (기획서 3-3 "매장 마스터 컬럼 추가" 대신)
--    매장 = (cc_id, h_id, s_id, shop_id) / 본사(브랜드) = shop_id 'ALL'
--    AI 사용 여부는 여기 두지 않는다 — 인증 DB SHOP.SHOP_AI_YN (본사용은 브랜드 산하 켜진 매장 1곳 이상)
--    SQL Server 와 JOIN 할 수 없으므로 매장명은 스냅샷.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_brief_target (
  cc_id             VARCHAR(20)   NOT NULL COMMENT '센터 (CC1/CC2/CCG/CCHM)',
  h_id              VARCHAR(10)   NOT NULL,
  s_id              VARCHAR(10)   NOT NULL,
  shop_id           VARCHAR(10)   NOT NULL COMMENT '매장 코드. ALL = 본사(브랜드)용 브리핑',
  target_kd         CHAR(1)       NOT NULL DEFAULT 'S' COMMENT 'S=매장 / H=본사(브랜드)',
  target_nm         VARCHAR(100)  NULL     COMMENT '매장명·브랜드명 스냅샷',
  brief_use_yn      CHAR(1)       NOT NULL DEFAULT 'N' COMMENT '브리핑 사용 여부',
  voice_cd          VARCHAR(50)   NULL     COMMENT 'TTS 음성 종류 (점주 선택). NULL=기본 음성',
  biz_type          VARCHAR(20)   NULL     COMMENT '업종 코드 (ai_brief_biz_type). NULL=공통 규칙만 적용',
  wthr_nx           SMALLINT      NULL     COMMENT '기상청 격자 X. NULL=매장 좌표·관측소에서 자동',
  wthr_ny           SMALLINT      NULL     COMMENT '기상청 격자 Y',
  memo              VARCHAR(500)  NULL,
  cret_usrid        VARCHAR(30)   NULL,
  cret_dt           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  mod_usrid         VARCHAR(30)   NULL,
  mod_dt            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (cc_id, h_id, s_id, shop_id),
  KEY ix_ai_brief_target_use (brief_use_yn, cc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 브리핑 대상 설정';

-- ------------------------------------------------------------
-- 5. ai_brief_target_slot : 매장·본사별 시점 설정
--    행이 없으면 시점 마스터 기본값(사용 · default_time)을 따른다 → 브리핑을 켤 때 ai_brief_target 1행이면 된다.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_brief_target_slot (
  cc_id             VARCHAR(20)   NOT NULL,
  h_id              VARCHAR(10)   NOT NULL,
  s_id              VARCHAR(10)   NOT NULL,
  shop_id           VARCHAR(10)   NOT NULL,
  slot_cd           VARCHAR(20)   NOT NULL COMMENT 'ai_brief_slot.slot_cd',
  use_yn            CHAR(1)       NOT NULL DEFAULT 'Y' COMMENT '이 시점 브리핑 받기',
  send_time         CHAR(5)       NULL     COMMENT '수신 시각 HH:MM. NULL=시점 기본 시각',
  mod_usrid         VARCHAR(30)   NULL,
  mod_dt            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (cc_id, h_id, s_id, shop_id, slot_cd)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 브리핑 대상별 시점';

-- ------------------------------------------------------------
-- 6. ai_brief_log : 브리핑 이력 (브리핑 1건 = 1행)
--    키 (brief_date, 대상, slot_cd). brief_date = 브리핑이 나가는 날 (04:00 을 하루 경계로 — 새벽 2시 마감 브리핑은
--    전날 것). 아침 브리핑의 데이터는 brief_date 전날, 점심·마감은 brief_date 당일 영업일(bsn_dt).
--    gen_st: P=만드는 중 / N=나갈 단락 없음(화면에 안 보임) 도 쓴다.
--    문장(brief_text)과 행은 계속 보관하고, 음성 파일만 보관 기간(ai_brief_config AUDIO_KEEP_DAYS)이 지나면
--    지운 뒤 audio_url = NULL, audio_del_dt 기록.
--    토큰·요금은 공통 ai_usage_log 에도 남는다 (여기는 브리핑 화면·재현용).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_brief_log (
  brief_id          BIGINT        NOT NULL AUTO_INCREMENT,
  brief_date        DATE          NOT NULL COMMENT '브리핑 날짜 (04:00 경계). 아침은 전날 데이터',
  cc_id             VARCHAR(20)   NOT NULL,
  h_id              VARCHAR(10)   NOT NULL,
  s_id              VARCHAR(10)   NOT NULL,
  shop_id           VARCHAR(10)   NOT NULL COMMENT 'ALL = 본사(브랜드)용',
  slot_cd           VARCHAR(20)   NOT NULL COMMENT 'MORNING / LUNCH / CLOSE',
  target_kd         CHAR(1)       NOT NULL DEFAULT 'S' COMMENT 'S=매장 / H=본사(브랜드)',
  target_nm         VARCHAR(100)  NULL     COMMENT '매장명·브랜드명 스냅샷',
  gen_st            CHAR(1)       NOT NULL DEFAULT 'A' COMMENT 'A=AI 문장 / T=템플릿 대체(AI 오류·검증 실패) / Q=한도 소진으로 템플릿 / F=생성 실패 / P=만드는 중 / N=나갈 단락 없음',
  section_list      VARCHAR(500)  NULL     COMMENT '들어간 단락 코드 (콤마, 보기용 — 판정은 ai_brief_log_section)',
  input_json        MEDIUMTEXT    NULL     COMMENT 'AI 에 넘긴 데이터 (검증·재현용)',
  brief_text        TEXT          NULL     COMMENT '완성된 브리핑 문장',
  model_id          VARCHAR(60)   NULL,
  prompt_ver        INT           NULL     COMMENT '0 = 코드 기본 프롬프트',
  token_in          INT           NOT NULL DEFAULT 0,
  token_out         INT           NOT NULL DEFAULT 0,
  ai_cost_usd       DECIMAL(12,6) NOT NULL DEFAULT 0,
  tts_engine        VARCHAR(30)   NULL,
  voice_cd          VARCHAR(50)   NULL     COMMENT '생성에 쓴 음성',
  tts_chars         INT           NOT NULL DEFAULT 0 COMMENT 'TTS 에 보낸 글자 수 (요금 기준)',
  tts_cost_usd      DECIMAL(12,6) NOT NULL DEFAULT 0,
  audio_url         VARCHAR(300)  NULL     COMMENT '음성 파일 경로 (보관 기간 지나 삭제되면 NULL)',
  audio_size        INT           NULL     COMMENT '음성 파일 크기(byte)',
  audio_sec         SMALLINT      NULL     COMMENT '재생 길이(초)',
  audio_del_dt      DATETIME      NULL     COMMENT '음성 파일 삭제 일시',
  push_dt           DATETIME      NULL     COMMENT '푸시 발송 일시',
  push_cnt          INT           NOT NULL DEFAULT 0 COMMENT '푸시 보낸 기기 수',
  play_yn           CHAR(1)       NOT NULL DEFAULT 'N' COMMENT '점주 청취 여부',
  play_dt           DATETIME      NULL     COMMENT '첫 청취 시각',
  play_cnt          INT           NOT NULL DEFAULT 0 COMMENT '재생 횟수 (다시 듣기 포함)',
  feedback_st       CHAR(1)       NULL     COMMENT 'G=도움됐어요 / B=별로예요',
  feedback_dt       DATETIME      NULL,
  feedback_usrid    VARCHAR(30)   NULL,
  err_msg           VARCHAR(1000) NULL,
  db_ms             INT           NULL     COMMENT '센터 DB 집계에 걸린 시간(ms) — 2026-10-02 추가',
  ai_ms             INT           NULL     COMMENT 'AI 문장 생성에 걸린 시간(ms)',
  tts_ms            INT           NULL     COMMENT '음성 합성에 걸린 시간(ms)',
  total_ms          INT           NULL     COMMENT '브리핑 완성까지 전체(ms, 서버 기준)',
  cret_dt           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  mod_dt            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (brief_id),
  UNIQUE KEY uk_ai_brief_log (brief_date, cc_id, h_id, s_id, shop_id, slot_cd),
  KEY ix_ai_brief_log_target (cc_id, h_id, s_id, shop_id, brief_date),
  KEY ix_ai_brief_log_cret (cret_dt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 브리핑 이력';

-- ------------------------------------------------------------
-- 7. ai_brief_log_section : 브리핑에 들어간 단락 (브리핑 1건 × 단락 1개 = 1행)
--    재발동 금지(cooldown_days) 판정 — "이 매장에 이 단락이 마지막으로 나간 날" 을 인덱스로 바로 찾는다.
--    2단계 제안 효과 추적(제안 전후 매출 비교)에도 쓴다.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_brief_log_section (
  brief_id          BIGINT        NOT NULL COMMENT 'ai_brief_log.brief_id',
  section_cd        VARCHAR(30)   NOT NULL,
  brief_date        DATE          NOT NULL COMMENT '복제 (판정 조회용)',
  cc_id             VARCHAR(20)   NOT NULL COMMENT '복제',
  h_id              VARCHAR(10)   NOT NULL COMMENT '복제',
  s_id              VARCHAR(10)   NOT NULL COMMENT '복제',
  shop_id           VARCHAR(10)   NOT NULL COMMENT '복제',
  section_type      CHAR(1)       NOT NULL COMMENT 'A=분석 / S=제안',
  sort_ord          INT           NOT NULL DEFAULT 0,
  data_json         TEXT          NULL     COMMENT '이 단락의 계산된 숫자 (근거)',
  PRIMARY KEY (brief_id, section_cd),
  KEY ix_ai_brief_cooldown (cc_id, h_id, s_id, shop_id, section_cd, brief_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 브리핑 단락 이력';

-- ------------------------------------------------------------
-- 8. ai_brief_config : 설정값 (배포 없이 바꾸는 값. 미결 사항도 여기로 뺀다)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_brief_config (
  cfg_key           VARCHAR(50)   NOT NULL,
  cfg_val           VARCHAR(200)  NOT NULL,
  memo              VARCHAR(500)  NULL,
  mod_usrid         VARCHAR(30)   NULL,
  mod_dt            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (cfg_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 브리핑 설정값';

-- ------------------------------------------------------------
-- 9. ai_brief_push : 브리핑 도착 알림을 받을 사용자 (대상별 켜기/끄기)
--    기기(endpoint)·암호화 키는 기존 인증 DB push_subscription 을 그대로 쓴다 (usrid 로 찾음).
--    → 인증 DB 에 컬럼을 추가하지 않는다.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_brief_push (
  usrid             VARCHAR(50)   NOT NULL COMMENT '로그인 ID (push_subscription.usrid)',
  cc_id             VARCHAR(20)   NOT NULL,
  h_id              VARCHAR(10)   NOT NULL,
  s_id              VARCHAR(10)   NOT NULL,
  shop_id           VARCHAR(10)   NOT NULL COMMENT 'ALL = 본사(브랜드)용 브리핑',
  use_yn            CHAR(1)       NOT NULL DEFAULT 'Y',
  cret_dt           DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  mod_dt            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (usrid, cc_id, h_id, s_id, shop_id),
  KEY ix_ai_brief_push_target (cc_id, h_id, s_id, shop_id, use_yn)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 브리핑 알림 수신';

-- ------------------------------------------------------------
-- 10. ai_brief_weather : 기상청 단기예보 캐시 (격자 nx·ny × 예보 날짜 = 1행)
--     같은 격자 매장은 한 번만 조회해 공유. data_json 은 그날 요약(하늘·강수·최고·최저·시간별).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_brief_weather (
  nx                SMALLINT      NOT NULL,
  ny                SMALLINT      NOT NULL,
  fcst_date         DATE          NOT NULL COMMENT '예보 날짜',
  base_dt           DATETIME      NOT NULL COMMENT '발표 시각 (더 새 발표가 나오면 다시 받는다)',
  data_json         TEXT          NOT NULL,
  mod_dt            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (nx, ny, fcst_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='AI 브리핑 날씨 예보 캐시';

-- ============================================================
-- 초기 데이터
-- ============================================================
-- 시점: 시각·상한은 임시값 (시범 운영 중 조정). 점심·마감은 아침보다 짧게 — 1분 안팎으로 들을 수 있게.
INSERT IGNORE INTO ai_brief_slot
  (slot_cd, slot_nm, data_basis, default_time, max_analysis, max_suggest, max_chars, sort_ord, use_yn, memo, mod_usrid)
VALUES
  ('MORNING', '영업 시작', 'PREV_DAY',    '08:00', 4, 2, 600, 10, 'Y', '어제(전 영업일) 매출 + 오늘 날씨·전망. 오늘을 고르고 개점 전이면 기본', 'SYSTEM'),
  ('LUNCH',   '중간 보고', 'TODAY_NOW',   '14:30', 3, 1, 350, 20, 'Y', '오늘 누른 시각까지의 매출 점검. 오늘을 고르고 영업 중이면 기본',     'SYSTEM'),
  ('CLOSE',   '마감 보고', 'TODAY_FINAL', '22:00', 3, 1, 400, 30, 'Y', '오늘 하루 결산 (마감 전이면 지금까지). 오늘을 고르고 마감했으면 기본', 'SYSTEM'),
  ('DAY',     '일일 보고', 'DATE',        '00:00', 4, 2, 600, 40, 'Y', '지난 날짜를 고르면 그날 하루 정리 (최근 MAX_PAST_DAYS 일)',           'SYSTEM');

-- 업종: 업종이 없는 매장은 공통 규칙만 적용
INSERT IGNORE INTO ai_brief_biz_type (biz_type, biz_nm, sort_ord, use_yn, mod_usrid)
VALUES
  ('CAFE',   '카페',       10, 'Y', 'SYSTEM'),
  ('BAKERY', '베이커리',   20, 'Y', 'SYSTEM'),
  ('REST',   '일반음식점', 30, 'Y', 'SYSTEM'),
  ('PUB',    '주점',       40, 'Y', 'SYSTEM');

-- 설정값
INSERT IGNORE INTO ai_brief_config (cfg_key, cfg_val, memo, mod_usrid)
VALUES
  ('AUDIO_KEEP_DAYS',     '30',    '음성 파일 보관 일수. 지나면 파일만 지우고 문장·이력은 남김',                 'SYSTEM'),
  ('MORNING_BATCH_FROM',  '04:00', '아침 브리핑 생성 시작 시각 (전일 마감 이후). 새벽 마감 매장 처리는 미결',    'SYSTEM'),
  ('MAX_SUGGEST_PER_DAY', '2',     '하루(전 시점 합계) 제안 단락 최대 수. 여러 개면 업종 전용 > 공통',           'SYSTEM'),
  ('HISTORY_DAYS',        '7',     '화면 "지난 브리핑" 표시 일수',                                               'SYSTEM'),
  ('TTS_MODEL_ID',        'tts-1', '음성 합성 모델 (ai_model 의 OPENAI_TTS / GOOGLE_TTS 행). TTS 엔진 선정은 미결 — 여기만 바꾸면 된다', 'SYSTEM'),
  ('TTS_DEFAULT_VOICE',   'nova',  '매장이 음성을 고르지 않았을 때 목소리 (엔진에 없으면 엔진 첫 목소리)',      'SYSTEM'),
  ('GEN_LEAD_MIN',        '10',    '점심·마감 브리핑을 수신 시각 몇 분 전에 만드는지',                          'SYSTEM'),
  ('LATE_LIMIT_MIN',      '120',   '수신 시각이 이만큼(분) 지나면 그날 그 시점 브리핑은 만들지·보내지 않음 (배치 중단 후 뒤늦은 알림 방지)', 'SYSTEM'),
  ('BIZ_HOURS_SRC',       'SALES', '영업시간 출처 (미결). 지금은 SALES = 최근 4주 판매 데이터로 추정만 지원',      'SYSTEM'),
  ('MAX_PAST_DAYS',       '30',    '지난 브리핑을 고를 수 있는 날짜 범위(일). 음성 보관 일수(AUDIO_KEEP_DAYS)와 같게', 'SYSTEM'),
  ('REGEN_MIN',           '60',    '오늘의 중간·마감 보고를 다시 누르면, 만든 지 이만큼(분) 지났을 때 새 매출로 다시 만든다', 'SYSTEM'),
  ('CAT_KW_DRINK',        '커피,음료,라떼,티,차,에이드,스무디,주스,쥬스,음료수,드링크,콜드브루,에스프레소,논커피,프라페,쉐이크',
                                   '음료로 볼 상품 분류(소분류명) 낱말 — 카페 제안(음료 단품·디저트 동시구매)', 'SYSTEM'),
  ('CAT_KW_DESSERT',      '디저트,케이크,케익,쿠키,마카롱,베이커리,빵,와플,크로플,브라우니,타르트,파이,스콘,도넛,베이글,조각',
                                   '디저트로 볼 소분류명 낱말',                                                   'SYSTEM'),
  ('CAT_KW_BREAD',        '빵,베이커리,브레드,식빵,바게트,크루아상,크로와상,베이글,도넛,파이,케이크,케익,쿠키,스콘,타르트',
                                   '빵으로 볼 소분류명 낱말 — 베이커리 조기 품절 제안',                            'SYSTEM'),
  ('CAT_KW_ALCOHOL',      '주류,술,맥주,소주,와인,막걸리,사케,하이볼,칵테일,위스키,생맥,전통주,맥주류',
                                   '주류로 볼 소분류명 낱말 — 주류 동시주문 제안',                                 'SYSTEM'),
  ('CAT_KW_JEONTANG',     '전,부침,빈대떡,파전,탕,찌개,전골,국물,어묵',
                                   '전·탕류로 볼 소분류명·상품명 낱말 — 주점 비 오는 날 제안',                     'SYSTEM');

-- 음성 합성 모델 — 단가는 100만 자당 USD (extra_unit_price). AI 관리 > 엔진·모델에서 고친다.
--   OpenAI 는 기존 OPENAI_API_KEY 로 바로 쓸 수 있다. Google 은 .env GOOGLE_TTS_API_KEY 를 넣고 사용으로 바꾼다.
--   Google 은 목소리 등급마다 단가가 달라 행을 나눴다 (모델 ID 에 standard 가 들어가면 표준 목소리만).
INSERT IGNORE INTO ai_model
  (model_id, engine_cd, model_nm, in_price_1m, out_price_1m, cached_price_1m, extra_unit_kd, extra_unit_price,
   params_json, use_yn, memo, mod_usrid)
VALUES
  ('tts-1',              'OPENAI_TTS', 'OpenAI 음성 합성',          0, 0, NULL, 'CHAR_1M', 15.0000, NULL, 'Y',
   'AI 매출 브리핑 음성 (100만 자당 $15)', 'SYSTEM'),
  ('google-ko-neural2',  'GOOGLE_TTS', 'Google 음성 합성 (뉴럴)',   0, 0, NULL, 'CHAR_1M', 16.0000, NULL, 'N',
   '키(GOOGLE_TTS_API_KEY) 넣은 뒤 사용. 100만 자당 $16', 'SYSTEM'),
  ('google-ko-standard', 'GOOGLE_TTS', 'Google 음성 합성 (표준)',   0, 0, NULL, 'CHAR_1M',  4.0000, NULL, 'N',
   '키 넣은 뒤 사용. 100만 자당 $4 (뉴럴의 4분의 1)', 'SYSTEM');

-- AI 기능 1행 — 금액 한도(AMT): 매장당 공용 통장(AI_AMT 행)에서 AI 문장·음성 요금을 함께 뺀다.
--   monthly_limit 은 공용 행(AI_AMT)이 없을 때만 쓰이는 값 (AMT 기능은 AI_AMT 행의 금액이 실제 한도)
--   본사(브랜드)용 브리핑은 shop_id='ALL' 버킷 (AI_AMT 의 all_limit)
INSERT IGNORE INTO ai_feature
  (feature_cd, feature_nm, primary_model_id, fallback_model_id, params_json,
   allow_kd, quota_unit, quota_period, monthly_limit, all_limit, batch_size, cache_min_ver, use_yn, memo, mod_usrid)
VALUES
  ('SALES_BRIEF', 'AI 매출 브리핑', 'claude-haiku-4-5', 'gpt-4o-mini', '{"max_tokens":1500}',
   'SHOP_AI', 'AMT', 'MONTH', 3000, NULL, 1, 0, 'Y',
   '영업 시작·중간 보고·마감 보고·일일 보고 매출 브리핑 (문장 + 음성). 브리핑 1건 = AI 호출 1회. 공용 통장(AI_AMT) 차감', 'SYSTEM');

-- ------------------------------------------------------------
-- 11. 무료 체험 SALES_BRIEF_TRIAL + ai_brief_feedback (평가·메시지) — 2026-10-01 추가
--     (이미 설치한 DB 는 ai_brief_trial_feedback.sql 만 실행)
-- ------------------------------------------------------------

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
SHOW TABLES LIKE 'ai_brief%';                        -- 10개
SELECT * FROM ai_brief_slot ORDER BY sort_ord;       -- 4행
SELECT * FROM ai_brief_biz_type ORDER BY sort_ord;   -- 4행
SELECT * FROM ai_brief_config;                       -- 17행
SELECT model_id, engine_cd, extra_unit_price, use_yn FROM ai_model WHERE engine_cd LIKE '%TTS';   -- 3행
SELECT feature_cd, feature_nm, primary_model_id, fallback_model_id, allow_kd, quota_unit, use_yn
  FROM ai_feature WHERE feature_cd IN ('SALES_BRIEF', 'AI_AMT');   -- 2행 (AI_AMT 가 없으면 ai_quota_amount_alter.sql 먼저)

-- 되돌리기 (아직 데이터가 없을 때만)
-- DROP TABLE IF EXISTS ai_brief_log_section, ai_brief_log, ai_brief_target_slot, ai_brief_target,
--                      ai_brief_section, ai_brief_biz_type, ai_brief_slot, ai_brief_config,
--                      ai_brief_push, ai_brief_weather;
-- DELETE FROM ai_feature WHERE feature_cd = 'SALES_BRIEF';
-- DELETE FROM ai_model WHERE model_id IN ('tts-1', 'google-ko-neural2', 'google-ko-standard');
*/
