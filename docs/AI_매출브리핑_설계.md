# AI 매출 브리핑 — 개발 결정·구현 기록

> 기획서: `docs/webcc-ai-briefing-spec.md` (2026-10-01 개정, 원문은 고치지 않는다)
> 공통 기반: `docs/AI_공통기반_설계.md`, CLAUDE.md §20
> 이 문서는 **기획서와 실제 구현이 다른 점**, 구조, 설치·운영 방법을 남긴다.

## 1. 진행 상태 (2026-10-01)

| 단계 | 내용 | 상태 |
|---|---|---|
| 1 DB | `ai_brief_mariadb_create.sql` → `ai_brief_section_seed.sql` → `ai_brief_ondemand_alter.sql` | 사용자 실행 (앞 2개 완료, 세 번째 필요) |
| 2 집계 | `brief_sections.py`(집계 함수 25개) · `brief_db.py` · `brief_weather.py` · 단락 37개 | 구현 |
| 3 AI 호출 | `brief_core.py` — `AiJob.for_batch`(누른 사람과 무관하게 매장 한도), 프롬프트 v0, 숫자 검증, 템플릿 대체 | 구현 |
| 4 TTS | `ai/core/ai_tts.py` (OpenAI·Google, 성별·타입 목소리), 파일 저장, 30일 정리 | 구현 (엔진 미결 — 설정값) |
| 5 생성·알림 | **배치 없음** — 화면에서 누를 때 생성(`/make`), 알림은 서버 안 1분 확인(`brief_push.py`) | 구현 (사용자 변경) |
| 6 화면 | 대시보드 프리미엄 카드(`BriefCard.jsx`) · 브리핑 화면(`BriefMobile.jsx` 듣기·설정) | 구현 |

## 2. 기획서와 다른 점

### 사용자 결정
| 기획서 | 실제 | 이유 |
|---|---|---|
| 센터 DB 테이블 + 매장 마스터(shop) 컬럼 추가 | **웹서버 MariaDB `webcc_ai`**, 매장 설정은 `ai_brief_target` | 센터·신화 DDL 없음, PB·POS 영향 없음, 운영 SQL Server 는 읽기만 |
| 매장당 월 2천 원 이내 | **모든 AI 기능 공용 통장(AI_AMT)** 에서 문장 + 음성 요금 차감 | CLAUDE.md §20 그대로 |
| DATA_QUERY = SQL 문 | **코드 등록 집계 함수 키 + 파라미터 JSON** | NOLOCK·인덱스·풀스캔 금지를 코드로 지킨다 |
| 순매출 정의 없음 | 원장 `b_real_amt - b_dst_amt`, 마감 `sb_real_amt - sb_dst_amt` | 사용자 확정, 기존 화면도 통일 |
| **배치가 시점별로 미리 만들어 푸시** | **화면에서 날짜를 골라 누를 때 만든다.** 알림은 "들어 보세요"만 | 배치·작업 스케줄러는 관리 포인트가 많다 |
| 아침·점심·마감 | **영업 시작 · 중간 보고 · 마감 보고**, 지난 날짜는 **일일 보고** | 매장 유형(주점 등)마다 영업시간이 달라 시간대 이름을 쓰지 않는다 |
| 브리핑 도착 알림 켜기 | 없앰 — **설정의 시점을 하나라도 체크하면** 그 시각에 알림 | 사용자 |
| 목소리 목록 | **성별(여성/남성) + 목소리 타입** 두 드롭다운, 중성 제거 | 사용자 |

### 날짜 골라 듣기 규칙
- 날짜 범위: 오늘 ~ `MAX_PAST_DAYS`(30)일 전. 하루 경계는 04:00 (`MORNING_BATCH_FROM`) — 새벽 2시는 전날
- **지난 날짜 = 그날의 일일 보고 하나** (시점 `DAY`, 그날 하루 데이터, "9월 28일 매출은…")
- **오늘 = 영업 시작 / 중간 보고 / 마감 보고** 칩. 처음 골라 둘 것은 시계가 아니라 **매장 영업 상태**: 개점 기록 없음 → 영업 시작, 영업 중 → 중간 보고, 마감 → 마감 보고 (본사는 영업 시작만)
- **중간 보고는 설정 탭의 수신 시각(없으면 14:30) 전에는 만들지 않는다** (NOT_YET 안내 — 일찍 만든 걸 다시 들으면 같은 내용이라). 중간 보고는 "오늘 ○시 ○분까지 집계한 매출로 드리는 중간 보고"를 꼭 말하고(AI 가 빠뜨리면 코드가 넣음), 화면에 "오후 7:35 기준"
- `ai_brief_log.mod_dt` = 집계 기준 시각(만들 때 명시). 재생·평가·알림·음성만 붙이기는 `mod_dt = mod_dt` 로 건드리지 않는다 (ON UPDATE 컬럼)
- 저장본 재사용: 한 번 만든 건 저장 음성 재생. 다시 만드는 경우 — 오늘의 중간·마감 보고가 `REGEN_MIN`(60)분 지남, 실패(F), 알림만 간 자리(R)
- 음성 없이 저장됐는데 음성을 만들 수 있게 됨(키 설정 뒤 등) → **문장은 그대로 두고 음성만 붙인다**(`attach_voice`). 음성만 계속 실패해도(OpenAI 잔액 없음 등) 문장 AI 요금이 다시 빠지지 않는다
- 음성 실패 사유는 쉬운 문구로만 화면에 (`ai_tts.user_message` — 잔액 없음/설정 문제/잠시 바쁨/연결 실패), OpenAI 원문은 서버 로그·사용량 기록에만

### 무료 체험 · 평가 메시지
- AI 기능 사용이 꺼진 매장 = 무료 체험 (`SALES_BRIEF_TRIAL`, 매장당 1회 20건). **처음엔 사용 안 함** — 열 때 AI 관리 > 엔진·모델 > 기능에서 사용으로. 새로 만드는 브리핑 1건 = 1회 (다시 듣기·음성만 붙이기·안내 음성·미리듣기 차감 없음, AI 실패는 돌려줌). 다 쓰면 새로 만들지 않고 TRIAL_END 안내(대리점 연락처), 체험 중 만든 건 다시 듣기
- 평가 👍/👎 + 선택 메시지(300자) → `ai_brief_feedback`(사람마다 1행). PC AI 관리 > 피드백 > 매출 브리핑 평가에서 문장·단락과 함께 보고 [확인함]·메모
- 설치: `db_scripts/ai_brief_trial_feedback.sql` (기존 DB), 새 설치는 create 스크립트 11번

### 프롬프트 [자유롭게 할 것] · AI 입력 맥락
- 인사·잇는 말·맺음말·공감은 AI 가 매번 새로. 시점 말투(영업 시작=하루를 여는 / 중간 보고=남은 영업 준비 / 마감 보고=하루 정리 / 일일 보고=그날 돌아보기), 시간대 인사('좋은 아침'·'점심') 금지
- 단락 순서는 지키고 강조·풀이는 자유. 좋은 숫자는 함께 기뻐하고 나쁜 숫자는 탓하지 않게. **자유는 표현에만** — 날씨·휴일은 분위기로만, 원인으로 말하지 않음
- 입력: `day_context`(요일·주말·계절·월초/월말·휴일 달력·명절) · `weather`(예보 한 줄 / 지난 날짜 실측) · `recent_openings`(최근 14일 첫 문장 5개 — 숫자는 검증 허용 목록에서 제외)
- 코드 기본 프롬프트(v0)에 들어 있다. AI 관리 > 프롬프트에서 DB 버전을 만든 뒤에는 그 버전이 쓰인다

### 안내 음성 (공통 파일)
- 브리핑 대신 들려주는 안내 7종 `NOTICES`: 매출 기록 없음(NO_SALES) · 중간 보고인데 오늘 매출 없음(NO_LIVE) · 마감 전 마감 보고(NOT_CLOSED) · AI 연결 실패(AI_FAIL) · 만드는 중(BUSY) · 음성 실패(VOICE_FAIL) · 월 사용량 소진(QUOTA)
- 목소리마다 한 번 만들어 `brief_audio/_notice/` 에 두고 모든 매장이 같이 쓴다 (미리듣기와 같은 방식, 문구를 고치면 파일 이름 지문이 바뀌어 새로 만든다)
- 음성이 되는 때(브리핑 음성·목소리 저장·미리듣기 뒤) 백그라운드로 미리 만든다 → AI·통신이 안 될 때도 소리로 안내. 목소리당 약 8원 1회
- **마감 보고는 마감 전에 만들지 않는다** (NOT_CLOSED 안내 — 지금까지는 중간 보고로). `/make` 는 BUSY·실패도 200 + notice 코드

### 공휴일 (sys_holiday)
- 센터 DB `sys_holiday` 를 브리핑 1건에 한 번 범위 조회 (비교일 7일 전 ~ 앞으로 `HOLIDAY_AHEAD_DAYS` 10일)
- 매출 비교 두 날 중 한쪽만 평일 휴일이면 "휴일이라 차이가 있을 수 있습니다" 한 마디 (주말에 겹친 휴일·둘 다 휴일은 말 안 함)
- AI 입력 `holiday{today, upcoming, rule}` — 휴일 사이가 주말뿐이면 한 묶음(개천절 토 + 대체공휴일 월 = 개천절 연휴), 평일 휴일이 끼면 앞뒤 주말까지

### 끝인사 (칭찬·격려·응원)
- 코드가 흐름만 판단 (`closing_trend` — 대표 비교 `vs_last_week_pct` 오름/내림/비슷, 개업 후 최고 기록) → AI 입력 `closing{guide, tone, rule}`
- **문장은 AI 가 매번 새로 쓴다** (사용자: 고정 문구 말고 그때마다 다르게). 말투(tone)는 매번 무작위라 온도가 낮아도 표현이 달라진다
- 지시가 데이터(`closing.rule`)에도 있어 AI 관리에서 프롬프트를 새 버전으로 바꿔도 끝인사는 나온다. 템플릿(AI 못 씀)일 때만 준비 문장 `_CLOSING`
- 방향을 바꾸려면 `_CLOSING_GUIDE`(시점×흐름), 말투 후보는 `_CLOSING_TONES`

### 숫자 읽기
- 화면 글은 숫자 그대로, **음성 엔진에 보낼 때만 한글 발음**으로 바꾼다 (`ai/core/ai_tts_ko.py`, `synthesize(lang='ko')` 기본) — '19시'→저녁 일곱 시, '1만 5천 원'→만 오천 원, '40개'→마흔 개, '6%'→육 퍼센트, '33건'→삼십삼 건
- 시각 글은 때를 붙인 12시간제 (`hour_txt`: 저녁 7시 / 자정 넘으면 새벽 1시), 1만~10만 원은 천 단위 (`won`: 약 1만 5천 원)
- 새 단위가 어색하게 읽히면 `ai_tts_ko` 의 `_NATIVE`(고유어)·`_SINO_SPACED`(한자어 띄움) 목록에 더한다
- 만드는 동안(10~30초) 버튼은 "AI가 매출을 분석하고 있어요". iOS 는 누른 순간에 무음으로 재생기를 깨워 두고(`primeAudio`) 만든 뒤 재생

### 알림 (배치 없이)
- `brief_push.py` 가 webCC 서버 안에서 1분마다: `brief_use_yn='Y'`(시점을 하나라도 체크해 저장) 대상의 체크된 시점이 수신 시각을 지났고 `LATE_LIMIT_MIN`(120) 안이면 알림
- 한 번만: `claim_push` 가 `ai_brief_log` 에 `gen_st='R'`(알림만 감) 자리 행을 원자적으로 잡는다 — 재시작·여러 프로세스여도 중복 없음
- 수신자: 설정에서 저장한 사용자(`ai_brief_push`)의 기기(인증 DB `push_subscription`). 저장할 때 그 휴대폰을 기기로 등록
- 알림을 누르면 `?open=_ai_brief&d=날짜&slot=종류` 로 그 날짜·종류가 골라진 화면이 열린다 (앱이 열려 있으면 서비스워커 메시지)
- 끄기: `.env WEBCC_BRIEF_PUSH=N`

### 기본값 (Claude 결정)
- AI 사용 여부 = 인증 DB `SHOP_AI_YN` (+ AI 관리 > 예외·한도). 본사 브리핑 = 브랜드 단위 `shop_id='ALL'`
- 영업시간 = 판매 데이터 추정, 업종 = 점주 선택(`ai_brief_biz_type`), 분류 = 소분류명 낱말(`CAT_KW_*`)
- TTS 엔진 미결 → `tts-1`(OpenAI, 기존 키). 음성 저장소 미결 → backend 옆 `brief_audio` (`WEBCC_BRIEF_AUDIO_DIR`)
- 공용 통장 소진이면 템플릿 글만, 화면에 금액·한도 비노출

## 3. 구조

```
[모바일] 대시보드 BriefCard ─┐            BriefMobile(_ai_brief) 듣기·설정
                              └─ POST /api/ai-brief/make (날짜, 오늘이면 종류)
                                  → brief_core.make_brief → 저장본 or run_brief
run_brief: ① 센터 DB 짧게 — 허용(AiJob.for_batch) → 이력 행 잡기 → 단락 집계 (brief_sections)
           ② AI 문장화 → check_text(입력에 없는 숫자·길이·기호) → 실패 시 템플릿
           ③ 음성 ai_tts → 파일 → ai_brief_log · ai_brief_log_section · ai_usage_log(통장 차감)
[서버 안 1분마다] brief_push.run_once → 체크한 시각이면 "들어 보세요" 푸시 (AI 호출 없음)
```

| 파일 | 역할 |
|---|---|
| `backend/ai/core/ai_guard.py` | `AiJob.for_batch()` — 세션 없는 실행 (범위 검사 생략, CC 면제 없음) |
| `backend/ai/core/ai_tts.py` | TTS 공통 (엔진·단가는 ai_model, 성별·타입 목소리, `readiness()`) |
| `backend/ai/brief/brief_sections.py` | 단락 집계 함수 `HANDLERS` + `BriefCtx` (day_label: 어제/오늘/9월 28일) |
| `backend/ai/brief/brief_db.py` | 센터 DB SELECT (NOLOCK, 매장·날짜 키 Seek, #temp 없음) |
| `backend/ai/brief/brief_weather.py` | 기상청 단기예보 · 위경도→격자 · 캐시 |
| `backend/ai/brief/brief_store.py` | MariaDB `ai_brief_*` (claim_log·claim_push 원자적 선점) |
| `backend/ai/brief/brief_core.py` | 생성·저장본 판단·프롬프트 v0·검증·음성·알림 발송·음성 정리 |
| `backend/ai/brief/brief_push.py` | 알림 시각 확인 (main.py lifespan) |
| `backend/ai/brief/brief_router.py` | `/api/ai-brief/*` — status·make·history·audio·play·feedback·meta·settings·voice-preview·shops·run(CC) |
| `mobile-frontend/src/briefPlayer.js` | 앱 전체 재생기 1개 · iOS 깨우기 · 만들기 호출 · 열기 정보 |

## 4. 기존 자산 재사용
- 날씨 실측: 센터 `SYS_WEATHER_DAILY`(weather_collector.py). 예보는 새로 받음 (`WEBCC_WEATHER_FCST_API_KEY`)
- 푸시: `push_subscription` + pywebpush. 기기 찾기는 `notify_setting_db._find_sub_id`(해시 → 본문 비교)
- 음성 정리: 배치가 없어 `/make` 뒤 하루 한 번 (BackgroundTasks)

## 5. 설치 순서 (사용자)
1. MariaDB `webcc_ai`: `ai_brief_mariadb_create.sql` → `ai_brief_section_seed.sql` → **`ai_brief_ondemand_alter.sql`** (1062 중복 경고는 정상)
2. 백엔드 배포 (패키지 추가 없음). 음성을 쓰려면 서버 `.env OPENAI_API_KEY` + `openai` 패키지 (AI 관리 칩 "OpenAI 준비됨")
3. 모바일 빌드·배포
4. 시범 매장 AI 허용 (인증 사이트 "AI 기능 사용" 또는 AI 관리 > 예외·한도)
5. 모바일 대시보드 카드 → [영업 시작 듣기] / 브리핑 화면에서 날짜 골라 듣기 / 설정에서 알림 시각 체크·저장
- 작업 스케줄러 등록은 **필요 없다** (이전 계획의 brief_batch.py 는 삭제)

## 6. 운영
- 단락 튜닝: **PC AI 관리 > 브리핑 단락 탭** (CC 마스터) — 이름·사용·시점·업종·발동 조건 값·파라미터·우선순위·재발동 금지·말투·기본 문구. 저장 즉시 다음 브리핑부터 적용. 코드·분석/제안·대상·집계 함수·발동 종류는 보기만 (코드와 짝)
- 시점 `ai_brief_slot`, 설정 `ai_brief_config` 는 아직 SQL 로 — 1분 안에 반영
- 비용: AI 관리 > 사용량 통계 (`SALES_BRIEF`, MAIN=문장 / TTS=음성). 브리핑 1건 ≈ 문장 3~4원 + 음성 7~10원
- 청취·평가: `ai_brief_log.play_yn / play_cnt / feedback_st`

## 7. 알려진 제약
- 다중매장 계정(U, 매장 콤마 목록)은 카드가 나오지 않는다 (AI 공통 범위 검사가 매장 하나 기준)
- 브랜드가 정해지지 않은 본사·대리점 계정은 입구만 → 브리핑 화면에서 브랜드 선택
- 업종 전용 제안 일부는 소분류명 낱말에 달렸다 (`CAT_KW_*` 조정)
- 과거 날씨 비교는 관측소 6곳 기준
- 만드는 데 길게는 30초 이상 — nginx 기본 60초 안이지만 AI·음성이 모두 느리면 넘을 수 있다
- 알림은 홈 화면에 추가한 앱(PWA)에서만, iOS 는 홈 화면 추가 필수
