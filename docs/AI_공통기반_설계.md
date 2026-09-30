# webCC AI 공통 기반 설계

> 최초 작성 2026-09-30 · 첫 기능: 상품 다국어 자동 번역(키오스크 표시용)
> 이후 메뉴판 사진 등록 · 음성 등록 · 영수증 입출금 등록 등 AI 기능은 모두 이 기반 위에 만든다.

## 1. 한눈에 보기

```
[화면]  상품 다국어 자동전환(GoodsAiTrans) → AiTranslateDialog      AI 관리(CC 전용) → AiMng
   │                                                            │
[라우터] /api/ai-translate (backend/ai/translate)              /api/ai-mng (backend/ai/mng)
   │
[공통 기반 backend/ai/core] ── ai_guard(관문) ─ ai_scope(소속 범위) ─ ai_allow(AI 사용 허용)
   │                          ai_engine(엔진) ─ provider_openai / provider_anthropic
   │                          ai_prompt(프롬프트 버전) · ai_cache(결과 캐시) · ai_feedback(수정 피드백)
   ├─ 공통 DB   : 웹서버 MariaDB webcc_ai  (사용량·캐시·프롬프트·모델·예외·피드백)
   ├─ 인증 DB   : CUBE_ACCDT.SHOP.SHOP_AI_YN  (매장별 "AI 기능 사용" 스위치)
   └─ 센터 DB   : CUBECENTER goods / goods_minor  (번역 원문 읽기 · 결과 반영)
```

원칙
- **기능 코드는 SDK·MariaDB·인증 DB 를 직접 부르지 않는다.** `ai_guard` · `ai_engine` · `ai_cache` 만 쓴다.
- **프롬프트·모델·파라미터는 DB**, **출력 JSON 스키마·결과 검증·길이 규칙·API 키는 코드/서버 설정**.
  지시문을 잘못 고쳐도 상품 DB 에 이상한 값이 들어가지 않게 하는 안전장치다.
- 패키지(openai · anthropic · pymysql)는 함수 안에서 import → 설치 전에도 webCC 는 정상 기동하고 AI 만 "설정 필요".

## 2. 폴더 구조

| 경로 | 역할 |
|---|---|
| `backend/ai/__init__.py` | `routers` 목록 — 새 기능 라우터를 한 줄 추가 (`main.py` 가 루프로 등록) |
| `backend/ai/core/ai_config.py` | 환경변수 (요청 시점에 읽음 — main.py 가 load_dotenv 보다 라우터를 먼저 import) |
| `backend/ai/core/ai_common_db.py` | MariaDB 연결(요청마다 짧게, autocommit) + 설정 60초 캐시 + 한도 예약/환불 + 사용량 기록(실패 시 `backend/logs/ai_usage_fallback.jsonl`) |
| `backend/ai/core/ai_engine.py` | `call_json(feature_cd, prompt_kd, variables, schema)` — 모델 순서(프롬프트 재정의 → 주 → 보조), 파라미터 병합, 동시 호출 제한, 비용 계산 |
| `backend/ai/core/provider_*.py` | 공식 SDK 호출 (OpenAI chat.completions+json_schema strict / Anthropic messages+output_config). 타임아웃 45초, 재시도 1회 |
| `backend/ai/core/ai_prompt.py` | DB 프롬프트 선택(TEST 비율 → ACTIVE → 코드 기본 v0) · `{{자리표시자}}` 치환·검사 |
| `backend/ai/core/ai_scope.py` | 요청한 본사·브랜드·매장이 로그인 사용자 범위인지 (대리점은 HEADQUARTERS.P_ID) |
| `backend/ai/core/ai_allow.py` | AI 사용 허용 판정 (아래 4절), 허용 10분·불가 2분 캐시 |
| `backend/ai/core/ai_guard.py` | `AiJob` — 범위 → 기능 on/off → 허용 → 한도 결정 → 예약/환불 → 기록 |
| `backend/ai/core/ai_cache.py` | 결과 캐시 (공용 G / 브랜드 B), 검수본 보호 |
| `backend/ai/core/ai_feedback.py` | 사용자 수정 기록 + 브랜드 캐시 저장 |
| `backend/ai/translate/` | 기능 1: 상품 다국어 번역 (router · db · core) |
| `backend/ai/mng/` | AI 관리 화면 API (CC 전용) |
| `frontend/src/aiUtils.js` | 나눠서 순서대로 보내기(`runAiChunks`), 월 사용량 문구 |
| `frontend/src/GoodsAiTrans.jsx` | 메뉴 "상품 다국어 자동전환"(상품관리 > 상품PLU 관리 아래, 전 매장 공개) — 상품/분류 목록(빈 칸 표시)·번역 실행 |
| `frontend/src/AiTranslateDialog.jsx` | 번역 창(체험·한도·키오스크 반영 범위 안내) + `patchAiRows` |
| `frontend/src/AiMng*.jsx` | AI 관리 화면 (틀 + 탭 5개) |

## 3. 공통 DB (MariaDB `webcc_ai`)

생성 스크립트: `db_scripts/ai_common_mariadb_create.sql` (웹서버 MariaDB 에서 사용자가 실행)

| 테이블 | 내용 |
|---|---|
| `ai_model` | 모델 ID · 엔진 · 단가(100만 토큰당 $) · 기본 파라미터 · 사용 여부 |
| `ai_feature` | 기능 코드 · 주/보조 모델 · 허용 방식(SHOP_AI/NONE) · 한도 단위 · 매장당 월 한도 · ALL 한도 · 묶음 크기 · 캐시 기준 버전 · 긴급 차단 |
| `ai_prompt` | 프롬프트 버전 (DRAFT/ACTIVE/RETIRED), 모델·파라미터 재정의, 바꾼 이유 (`traffic_pct` 는 미사용) |
| `ai_prompt_sample` | 회귀 테스트 샘플 |
| `ai_grant` | 예외 허용·차단·한도 재정의 (`*` = 전체) |
| `ai_usage_month` | 월 한도 카운터 — 건수(`used_cnt`, 조건부 UPDATE 로 원자적 예약) · 금액(`used_amt` 원, 공용 버킷 `AI_AMT`) |
| `ai_usage_log` | 호출 1건(요청 × 프롬프트 종류) = 1행. 토큰·비용·프롬프트 버전·결과·매장명·대리점 스냅샷 |
| `ai_cache` | 정규화 키 해시로 결과 재사용 (공용 G = AI 결과·관리자 검수본 / 브랜드 B = 사용자 수정본) |
| `ai_feedback` | 사용자 수정 기록 (AI 값 → 수정 값, 프롬프트 버전) |

SQL Server 와 JOIN 할 수 없으므로 매장명·대리점(p_id)은 기록할 때 함께 저장한다. MariaDB(InnoDB)는 읽기가 쓰기를 막지 않으므로 `WITH(NOLOCK)` 규칙은 해당 없다.

## 4. AI 사용 허용

판정 순서 (`ai_allow.check`)
1. `ai_feature.use_yn = 'N'` → 모두 불가 (긴급 차단)
2. CC 마스터 → 허용 (한도 차감 없이 기록만)
3. `ai_grant` DENY → 불가 / ALLOW → 허용
4. `ai_feature.allow_kd = 'NONE'` → 허용
5. `SHOP_AI` → **인증 DB `CUBE_ACCDT.SHOP.SHOP_AI_YN = 'Y'`** 인 매장만
   - 센터 `shop.shop_biz_no`(사업자번호) → 인증 DB `SHOP.SHOP_ID`(사업자번호)를 **숫자만** 비교
     (인증 DB 에 대시 섞인 옛 행이 있음 — 1단계 숫자 정확 일치(인덱스 탐색), 못 찾으면 2단계 앞 3자리 범위(LIKE '123%') 안에서 기호 빼고 비교.
     varchar(10) 에 대시까지 넣다 뒷자리가 잘린 옛 행은 맞출 수 없어 `ai_grant` ALLOW 로 구제)
   - `shop_id = 'ALL'`(브랜드 공통) 은 브랜드 산하에 켜진 매장이 1곳 이상이면 허용
   - 사업자번호가 없어 연결이 안 되는 매장은 `ai_grant` ALLOW 로 구제

켜고 끄는 곳 (둘 다 본사 전용)
- 인증 사이트 매장 상세 (`accdt/auth_detail.php`) — "AI 기능 사용" 스위치, 본사 관리자만 편집
- 인증 사이트 인증 등록 (`accdt/auth_list.php`) — 새 매장 인증을 낼 때 함께 켤 수 있음, 본사(CUBE)만. 협력사가 보낸 값은 서버에서 'N'
- webCC 매장 POS 설정 > 도구 > "AI 기능 사용" 탭 — CC 마스터만, 변경 이력은 SHOP_CFG_LOG(`ACT_ST='AI'`)
- 초기값은 모두 꺼짐. 키오스크 라이선스(`SHOP_KIOSK_YN`)와 별개로 켠다.

### 무료 체험 (2026-09-30)
- AI 기능 사용이 꺼진 매장도 **매장당 1회 20개**까지 실제 반영 (`ai_feature` `GOODS_TRANS_TRIAL`: allow_kd NONE · quota_unit ROW · quota_period ONCE)
- 반영된 **행 수**로 센다 — 저장된 번역 재사용분도 포함 (프랜차이즈 매장이 캐시로 전체를 무료로 받지 못하게)
- 체험 대상은 "AI 기능 사용 꺼짐"으로 막힌 경우만. 예외 차단(DENY)·긴급 차단은 체험도 불가
- 다 쓰면 "사용하려면 설치 대리점(이름, 전화)에 연락하세요" 안내만 (인증 DB SHOP.P_ID → partner 이름·전화). 구독 금액은 오프라인 관리
- 기록은 `feature_cd='GOODS_TRANS_TRIAL'` 로 따로 쌓여 AI 관리 > 사용량 통계에서 체험 매장 수를 볼 수 있다
- 공통 구조: 어떤 기능이든 `<기능코드>_TRIAL` 행을 만들면 `AiJob.open(conn, allow_trial=True)` 가 체험으로 받아 준다

### 금액 한도 (2026-09-30, 건수 → 금액)
- 한도 단위 `quota_unit='AMT'` = **금액(원)**. AI 호출 요금(토큰 × `ai_model` 단가 × 환율 `WEBCC_AI_KRW_PER_USD`, 기본 1,400)을 뺀다.
  기능마다 "건"의 무게가 다르고(번역 1건 ≈ 0.05~0.4원, 사진 1장 ≈ 수 원) 모델마다 같은 토큰 요금이 6~8배 달라서 금액으로 통일했다.
- **모든 AMT 기능이 매장당 한 통장**을 같이 쓴다 — 버킷 `ai_usage_month.feature_cd='AI_AMT'`, 사용액 `used_amt`(원),
  한도는 `ai_feature` 의 `AI_AMT` 행(실제 기능 아님, 기본 월 3,000원 · ALL 버킷은 `all_limit`). `ai_grant` 한도 재정의도 원 단위.
- 호출 전에는 남은 금액이 있는지만 보고(요금은 끝나야 안다) `AiJob.log()` 가 기록할 때 실제 요금을 더한다
  → 마지막 요청 1건만큼 넘을 수 있다(상품명 40개 묶음 ≈ GPT-4o-mini 2원 / Claude Haiku 4.5 14원). CC 마스터·프롬프트 테스트는 빼지 않는다.
- 무료 체험(`_TRIAL`, 반영 행 단위)은 금액 한도와 별개. `ITEM`/`ROW` 단위 기능은 예전처럼 건수로 예약/환불.
- **매장 화면에는 원을 보이지 않는다** — 구독료를 낸 매장이 "왜 3천원밖에 못 쓰냐"고 오해하지 않게, 매장 계정 응답은
  사용 비율(`unit='PCT'`, used/remain = %)로만 내보내고 "이번 달 AI 사용량 4.4% · 남은 95.6%" 로 표시(라우터 `_client_quota`).
  본사(CC) 계정과 AI 관리 화면은 원 그대로("이 매장 이번 달 132원 / 3,000원").
- 전환: `db_scripts/ai_quota_amount_alter.sql` (used_amt 컬럼 + `AI_AMT` 행 + `GOODS_TRANS` → AMT). 백엔드 배포 후 실행.

## 5. 요청 흐름 (상품 번역)

메뉴 "상품 다국어 자동전환"에서 지금 목록(기본: 번역 안 된 것만)을 `batch_size`(기본 40)개씩 나눠 `POST /api/ai-translate/goods`(분류는 `/minor`)로 순서대로 보낸다.
상품등록·유통형 상품등록·상품분류 등록 화면의 번역 버튼은 2026-09-30 이 메뉴로 일원화하며 제거했다 (번역 칸 직접 수정은 그 화면들에서).

1. `AiJob.open` — 범위 → 기능 on/off → 허용 → 한도 결정 (센터 DB 연결 ①, 짧게)
2. 원문을 서버가 DB 에서 다시 읽음 (화면이 보낸 텍스트는 믿지 않음)
3. 번역 제외: 메시지·환경금·봉사료 상품, 공백상품, 숫자·기호만, (설명) 전화번호·이메일 포함, (옵션) 미사용
4. 정규화·꼬리표 분리·중복 제거 → 캐시(브랜드 수정본 → 공용) → **캐시 미스만 한도 예약** → AI 호출 → 검증 → 안 쓴 만큼 환불
5. 센터 DB 연결 ②: 번역 컬럼만 PK 로 UPDATE, 1회 commit
   - 빈 칸만: 빈 컬럼이 있을 때만 → 실제로 바뀐 행만 `mod_dt` 갱신 (POS 는 mod_dt 로 증분 수신)
   - 덮어쓰기: 원문이 그대로일 때만
   - 두 방식 모두 **지금 저장된 번역과 같은 칸은 보내지 않는다**(②에서 원문과 함께 읽은 값과 비교, 추가 조회 없음).
     프롬프트를 바꿔 다시 번역해도 결과가 같은 상품은 `mod_dt` 가 바뀌지 않아 매장으로 다시 내려가지 않는다. 번역 창에 "지금과 같아 그대로 둔 N개"
6. 바뀐 행을 다시 읽어 돌려줌 → 화면이 그리드를 고침(`_dirty/_chg` 없이) → 이후 저장·분배가 옛 값으로 덮지 않음
7. 종류(상품명/상품설명/분류명)별 사용량 기록

AI 호출(수 초~45초) 동안 센터 DB 풀 연결을 잡지 않는다 — 그래서 이 라우터만 `Depends(get_db)` 대신 `get_pool_conn` 을 두 번 짧게 쓴다.

## 6. 비용 절감 설계 (2026-09-29 검토)

- 비용 감각: 상품 1,000개 ≈ GPT-4o-mini 40원 / Claude Haiku 4.5 320원 → 절감액 자체는 작다.
  캐시의 주된 가치는 **번역 일관성 · 속도 · 검수 결과 누적 · API 장애 대비**.
- **정규화 키**: NFKC → 공백 정리 → 대문자 → 괄호 통일 → 공백·기호 제거 (`+ & % / .` 보존: 1+1, 500ml)
- **꼬리표 분리**: 괄호형 `(H)` `[ICE]` `(아이스)` `(L)` `(대)` 와 끝자리 단독 영문 `HOT/ICE/ICED` 만 떼어 본체만 번역,
  고정 사전으로 조합 → `Americano (Iced)` / `美式咖啡（冰）` / `アメリカーノ（アイス）`.
  단독 `H/I/L`, 한글 접두 "아이스 " 는 떼지 않는다 ("아이스 크림", "핫도그", "HOT DOG" 오분리 방지).
  2026-09-30 크기·조각·포장 추가: `(조각)`→Slice/切块/カット, `(미니)`·끝 " 미니"→Mini/迷你/ミニ, `(1호~5호)`·끝 " 1호"→No.1/1号/No.1,
  `(포장)`→To Go/外带/テイクアウト. 같은 케이크가 크기별로 따로 번역돼 이름이 제각각이던 문제(베리머치 Murch/Much)를 막는다 —
  본체 한 번만 번역하고 나머지 크기는 캐시 재사용. 앞에 오는 "1호 홀케이크"·"미니 홀케이크", 붙여 쓴 "딸기미니"는 떼지 않는다.
- **기각**: 유사도·벡터 매칭 — 짧은 메뉴명은 오매칭(치즈버거↔치킨버거) 위험이 절감액보다 크다.
- 추가 수단: 빈 칸만 번역(기본), 묶음 호출, 요청 내 중복 제거, 매장당 월 한도(남용 방지).

## 7. 프롬프트·엔진 DB 관리와 개선 루프 (AI 관리 화면)

**프롬프트는 기능당 하나** (2026-09-30 사용자 결정, `prompt_kd='MAIN'`). 경상비 영수증 OCR·음성 상품등록 등도 기능마다 하나씩.
- 상품 다국어는 상품명·분류명·상품설명을 한 지시문 안의 절([공통 규칙] + [메뉴명]/[메뉴 분류명]/[메뉴 설명] + [용어])로 두고,
  이번 요청의 대상은 코드가 `{{target}}` 변수로 알려준다 (필수 자리표시자 `{{items_json}}`·`{{target}}`).
- 버전 번호·사용중(ACTIVE)·저장본 기준(`cache_min_ver`)이 모두 기능 단위라 번호가 어긋날 일이 없다.
  (그 전의 NAME/MINOR/DESC 종류별 버전은 DB 에 기록으로만 남고, 새 버전을 사용 시작하면 함께 종료된다)
- 캐시·사용량 기록·피드백의 종류(`sub_key` `NAME:en` 등, 로그 `prompt_kd`)는 그대로 나눈다 — 같은 원문도 상품명과 분류명 번역은 다를 수 있다.
- 샘플은 기능별 한 목록. 샘플의 세부 종류는 `ai_prompt_sample.prompt_kd`(NAME/MINOR/DESC)에 두고,
  화면에서는 한 줄로 쓴다: 상품명 그대로 / `[분류] 홀케이크` / `[설명] ...`. 테스트는 종류별로 나눠(50개씩) 같은 프롬프트로 돌린다(최대 100줄).

1. **새 버전 작성** — 사용중 버전을 복사해 고치고 바꾼 이유를 적는다 (작성중). 처음이면 [기본 프롬프트로 시작](코드 기본을 새 버전으로 사용 시작 + 이전 저장본 쓰지 않기)
2. **샘플 테스트** — 새 버전과 사용중 버전을 같은 샘플로 나란히 실행 (상품 DB 에 쓰지 않음, 비용은 `result_st='T'` 로 기록, 매장 한도 미차감)
3. **사용 시작 / 되돌리기** — 이전 사용 버전은 종료. 예전 버전을 골라 다시 사용 시작하면 되돌리기.
   "이전 버전 번역 저장본 쓰지 않기"를 켜면 `ai_feature.cache_min_ver` 가 올라가 새로 번역된다 (사용자 수정본·관리자 검수본은 유지)
4. **지표** — 호출·AI 번역 건수·실패·재요청·보조 모델 사용·사용자 수정률·건당 비용 (사용량 통계 > 프롬프트 버전별)

실제 요청 일부에만 새 버전을 쓰는 "일부 적용(A/B, TEST 상태)"은 2026-09-30 뺐다 — 화면이 복잡하고 샘플 테스트로 충분.
`ai_prompt.traffic_pct` 컬럼은 남아 있지만 쓰지 않는다.

사용자 수정 피드백: 상품등록에서 번역 칸을 손으로 고쳐 저장하면(`/api/goods-cret/save`, 응답 뒤 BackgroundTasks)
`ai_feedback` 에 남고 그 브랜드 캐시(MANUAL)에 저장된다. 모든 매장 공용으로 올리는 것은 AI 관리 > 수정 피드백에서 검수 후.

## 8. 새 AI 기능 추가 절차

1. `ai_feature` 에 1행 INSERT (allow_kd · quota_unit · monthly_limit · 주/보조 모델) — 스크립트로 사용자가 실행
2. `backend/ai/<기능>/` 에 router · db · core 3파일
   - core: 출력 JSON 스키마·결과 검증 (코드 고정), `ai_prompt.register_default()` 로 기본 프롬프트(v0) 등록
   - router: `AiJob(...).open(conn)` → 원문/입력 → `job.reserve()` → `ai_engine.call_json()` → `job.refund()` → `job.log()`
3. `backend/ai/__init__.py` 의 `routers` 에 추가
4. 샘플 테스트를 지원하려면 `ai/mng/ai_mng_router.py` 의 `_TESTERS` 에 기능 테스트 함수 등록
5. 프론트는 `aiUtils.js`(나눠 보내기) 사용, 화면 3파일 규칙(CLAUDE.md §1)
6. `update_list.md` 기록

## 9. 설치·배포 순서

1. **인증 DB**: `db_scripts/cube_accdt_shop_ai_yn_alter.sql` (CUBE_ACCDT) — ⚠ webCC·인증 사이트 배포보다 먼저
2. **MariaDB**: `db_scripts/ai_common_mariadb_create.sql` (비밀번호 두 곳 바꿔서)
3. **패키지**: 서버 `venv\Scripts\python -m pip install -r requirements_ai.txt` (배포 스크립트는 pip 를 하지 않음)
4. **backend\.env** (서버에 직접)
   ```
   WEBCC_AI_DB_HOST=127.0.0.1
   WEBCC_AI_DB_PORT=3306
   WEBCC_AI_DB_USER=webcc_ai
   WEBCC_AI_DB_PASSWORD=(2번에서 정한 값)
   WEBCC_AI_DB_NAME=webcc_ai
   OPENAI_API_KEY=...
   ANTHROPIC_API_KEY=...
   WEBCC_AI_TIMEOUT_SEC=45
   WEBCC_AI_MAX_CONCURRENT=4
   ```
5. 웹서버 → api.openai.com / api.anthropic.com 방화벽(443) 확인
6. webCC 백엔드·프론트 배포, 인증 사이트(`accdt/auth_detail.php`) 반영
7. **메뉴**: `db_scripts/menu_goods_ai_trans.sql`(상품 다국어 자동전환, 전 매장) · `db_scripts/menu_ai_mng.sql`(AI 관리, CC 전용) — 센터 DB 각각
   - 2026-09-30 이전 판으로 MariaDB 를 이미 만들었다면 `db_scripts/ai_common_mariadb_alter_trial.sql`(무료 체험) 도 실행
8. AI 관리 화면에서 상태 칩(공통 DB · OpenAI · Claude) 이 모두 초록인지 확인 → 프롬프트 탭에서 [기본 프롬프트로 시작]
9. 시범 매장 한 곳의 "AI 기능 사용"을 켜고 테스트

확인용 SELECT: `db_scripts/ai_translate_check.sql` (번역 컬럼 타입·길이, collation, 캐시 적중률 사전 측정, 사업자번호 표기)

## 10. 운영·장애 대응

| 상황 | 동작 / 조치 |
|---|---|
| MariaDB 중단 | 번역 차단(503 "AI 공통 DB 를 사용할 수 없습니다"). 번역·반영 후 기록만 실패하면 `backend/logs/ai_usage_fallback.jsonl` 에 대신 적고 성공 처리 |
| 한 모델 장애 | 보조 모델로 자동 전환 (로그 `fallback_yn='Y'`). 오래가면 엔진·모델 탭에서 그 모델 "사용 안 함" |
| 비용 급증·남용 | 예외·한도 탭에서 해당 매장 차단/한도 축소, 또는 기능 "사용 안 함"(긴급 차단) |
| 프롬프트 품질 저하 | 프롬프트 탭에서 예전 버전 [사용 시작] (1분 안에 반영) |
| 모델 단종 | 엔진·모델 탭에 새 모델 추가 → 기능의 주/보조 모델 교체 (코드 수정 없음) |

## 11. 알려진 제약

- `GOODS.GD_ENG_NM` — 영문 ASCII, 컬럼 길이만큼(sys.columns). 초과분은 1회 재요청 후 단어 경계에서 자른다.
  2026-09-30 cc2 만 `varchar(30)` 이라 사용자가 200 으로 늘림(다른 센터는 이미 200). 컬럼 정보는 1시간 캐시라 서비스 재시작 또는 1시간 뒤 반영.
  PB DW 는 입력 제한(edit.limit=30)이 남아 있을 수 있고, POS 로컬 DB 도 다른 센터 매장과 같은 길이인지 확인.
- 키오스크가 매장 행/ALL 행 중 무엇을 받는지는 매장 `DN_GOODS`(분류는 `DN_GOODS_MINOR`)에 달렸다 — 번역 창이 경고한다.
- 상품설명 원문은 `GOODS.MEMO`(화면 라벨 "Memo(상품설명)"). 내부 메모로 쓰는 매장이 있어 기본 체크 해제.
- `GD_DESC_*` 는 DDL 파일에 없다 — 컬럼이 없는 센터는 상품설명 번역이 자동으로 꺼진다(sys.columns 확인).
- 월 한도는 금액(원, 모든 AI 기능 공통 `AI_AMT`) — 저장된 번역 재사용분은 요금이 없어 차감되지 않는다.
  (2026-09-30 전에는 "AI 가 실제로 번역한 원문 1개 = 1건")
- 번역 결과를 고치려면 상품등록(분류등록) 화면의 번역 칸을 직접 고쳐 저장한다 (자동전환 화면은 조회·번역 전용).
- 허용 판정 캐시: 인증 사이트에서 켜면 최대 2분(불가 캐시) 뒤 반영, webCC 매장 POS 설정에서 켜면 즉시.
