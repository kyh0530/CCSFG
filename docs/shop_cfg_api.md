# 매장 POS 설정 수수신 API 규격

> CubeStation 수신 로직 개발용 인계 문서.
> webCC 쪽 구현은 `backend/shop_cfg/` 에 있고, 전체 설계는 `docs/매장POS설정_webCC관리_설계.md` 참고.

---

## 1. 무엇이 달라지는가

지금은 매장 설정을 CubeStation 에서만 만들 수 있고, 백업만 센터 업무 DB로 올라간다.
앞으로는 대리점이 webCC 에서 설정을 만들고 매장이 내려받는다.

바뀌는 것 셋이다.

- 저장 위치가 **센터 업무 DB(CUBECENTER) → 인증 DB(CUBE_ACCDT)** 로 옮겨진다.
  ASP(중앙 매출연동)를 쓰지 않는 매장은 센터 SHOP 행이 없어 지금은 백업조차 안 된다
  (`config_backup_trans.py:202-205` 가 `shop_cc_id` 없으면 중단).
  인증 DB에는 모든 설치 장비가 등록돼 있으므로 그 매장들도 대상이 된다.
- 매장 키가 **본사 매장코드 → 인증 아이디(SHOP_ACCDT_ID)** 로 바뀐다.
- 같은 테이블에 **매장본과 배포본이 별도 행**으로 들어간다. 서로 덮지 않는다.

| 구분 | 뜻 | 쓰는 쪽 |
|---|---|---|
| `SRC_ST='SHOP'` | 매장본. 지금 매장이 실제로 쓰는 값 | CubeStation 이 개점·마감에 올림 |
| `SRC_ST='WEBCC'` | 배포본. 본사가 내려보낼 값 | 대리점이 webCC 에서 만듦 |

---

## 2. 인증

기존 `shop_token_auth.py` 는 쓸 수 없다. 센터 업무 DB의 `SHOP.SHOP_API_TOKEN` 을 보므로
비연동 매장은 항상 401 이 된다.

### 헤더

```
X-Accdt-Id    : 로컬 cube_accdt.accdt_id    (= CUBE_ACCDT.dbo.SHOP.SHOP_ACCDT_ID)
X-Shop-Biz-No : 로컬 cube_accdt.biz_no      (= CUBE_ACCDT.dbo.SHOP.SHOP_ID)
X-Cfg-Token   : CUBE_ACCDT.dbo.SHOP.SHOP_CFG_TOKEN
X-Tool-Ver    : CubeStation 버전 (선택, 이력용)
X-Pos-Id      : POS 아이디 (선택, 이력용)
```

> `SHOP_ID` 컬럼은 매장코드가 아니라 **사업자번호**다.
> `auto_update.py:171` 등이 이미 `(accdt_id, biz_no)` 쌍으로 조회하고 있으므로 같은 값을 그대로 쓰면 된다.

검증은 60초 캐시된다. 토큰 회수는 최대 60초 뒤에 적용된다.

### 토큰 발급 — CubeStation 이 한다

webCC 는 발급 API 를 열지 않는다 (기존 토큰 설계 원칙: deterministic 위조 방지).
CubeStation 이 매장 인증을 적용할 때 이미 인증 DB를 직접 UPDATE 하므로
(`shop_base_accdt_db.py:287-300 apply_cert_on_server`) 그 문장에 두 줄을 얹으면 자동 발급된다.

```sql
SHOP_CFG_TOKEN    = ISNULL(SHOP_CFG_TOKEN, LOWER(REPLACE(CONVERT(varchar(36), NEWID()), '-', ''))),
SHOP_CFG_TOKEN_DT = ISNULL(SHOP_CFG_TOKEN_DT, GETDATE())
```

컬럼은 `db_scripts/shop_cfg_token_alter.sql` 로 추가한다.

---

## 3. 페이로드 형식

**기존 `config_backup_trans.py` 와 바이트 호환이다.** 그래서 복원 코드를 거의 안 고쳐도 된다.

```json
{
  "_meta":    { "kind": "SHOP", "ver": 12 },
  "shop":     [ { "shop_id": "SHOP1", "shop_rct_pbs_st": "N", ... } ],
  "cube_env": [ { "cbe_dbver": 1.0, ... } ]
}
```

- 최상위 키 = 로컬 MariaDB 테이블명(소문자)
- 각 행의 키 = 컬럼명(소문자)
- 값 변환 규칙은 `config_backup_trans.py:47-65 _conv` 와 동일
  (날짜는 `"YYYY-MM-DD HH:MM:SS"` 문자열, Decimal 은 int/float)
- `_` 로 시작하는 키는 테이블이 아닌 의사키다. 복원 반복문에서 자연히 걸러진다.

### 전송 형식 두 가지

| `fmt` | 본문 필드 | 언제 |
|---|---|---|
| `json` | `data` (파싱된 객체) | 기본. 바로 `_KIND_TABLES` 루프에 투입 |
| `json.gzip.b64` | `data_b64` | 200KB 초과분. 기존 `_unpack` 그대로 사용 |

> **수신 측에 분기가 하나 필요하다.** 기존 복원은 항상 `_unpack` 을 태우는데,
> `fmt == "json"` 이면 이미 객체이므로 그대로 쓴다.

### 종류 목록

| 종류 | JSON 키 | 비고 |
|---|---|---|
| `SHOP` | `shop`, `cube_env` | `cube_env` 가 추가됨 |
| `POS` | `pos` | |
| `REGISTRY` | `_registry` | |
| `POS_PRINTER` | `pos_printer` | |
| `KIOSK_CFG` | `kiosk_cfg` | |
| `TABLET_CFG` | `tablet_cfg` | |
| `COMPONENT` | `component` | |
| `PRINT_FORM` | `print_form` | |

위 여덟 가지가 webCC 가 실제로 만들어 보내는 전부다. 화면과 1:1로 대응한다.

전 매장 공용 두 가지는 매장에 속하지 않는다. 한 벌만 존재하고 모든 매장이 같은 것을 받는다.

| 종류 | JSON 키 | 비고 |
|---|---|---|
| `PRINTER` | `printer` | 프린터 기종별 제어코드 |
| `COMPONENT_ENTRY` | `component_entry` | POS 기능 카탈로그 |

### 의사키

**`_registry`** 는 `registry_io.dump_cube_registry_json()` 이 만드는 구조 그대로다.
`restore_cube_registry_json()` 을 무수정으로 쓸 수 있다.

```json
{ "root": "Software\\CUBE",
  "keys": { "Software\\CUBE": [ {"n": "TEMP_BILL_NM", "t": 1, "v": "간이", "b64": false} ] },
  "value_cnt": 43 }
```

**`_ini`** (설정 파일) 는 **자리만 잡아두고 지금은 보내지 않는다.**
태블릿 비밀번호와 무선랜 정보가 여기 해당하는데, 자격증명이라 중앙에서 관리하지 않기로 했다.
webCC 는 이 키를 만들지 않으므로 **수신 쪽에서 지금 구현할 것이 없다.**

나중에 쓰게 되면 형식은 아래와 같고, 반드시 **지정된 키만 병합**해야 한다.
파일을 통째로 바꾸면 `[database] password` 같은 장비 고유값이 날아간다.

```json
{ "_ini": { "tablet": { "wifi_ssid": "..." } } }
```

---

## 4. 엔드포인트

기본 경로는 webCC 서버(운영 nginx :81) 의 `/api/shop-cfg` 다.

### `GET /check` — 폴링

요약 테이블 한 행만 읽으므로 가볍다. 기존 원격제어 폴링과 같은 5분 주기에 얹으면 추가 비용이 사실상 없다.

```json
{ "ok": true, "shop_nm": "테스트점", "biz_no": "1234567890", "split_no": 1,
  "cfg_seq": 37, "etag": "a91c3f...", "last_mod_dt": "2026-09-09 13:20:00",
  "kinds":  [ {"kind":"SHOP","ver":12,"etag":"...","row_cnt":2,"dn_ver":11,"apl_ver":11} ],
  "common": [ {"kind":"PRINTER","ver":3,"etag":"...","row_cnt":12} ] }
```

로컬에 보관한 `cfg_seq` 와 다르면 `/download` 를 부른다.

> ⚠ 이 호출은 **서버에 쓰기를 하지 않는다.** 전 매장이 5분마다 쓰면
> 인증 DB 한 곳에 그대로 부하가 된다. 접속 기록은 `/download` 와 `/ack` 에서만 남는다.

### `GET /download` — 본문

쿼리: `kinds=` (콤마 구분, 비우면 배포 상태인 전체), `since_ver=`, `include_common=Y|N`

```json
{ "ok": true, "cfg_seq": 37,
  "items": [
    { "kind":"SHOP", "ver":12, "fmt":"json", "row_cnt":2,
      "data": { "_meta":{...}, "shop":[...], "cube_env":[...] } },
    { "kind":"COMPONENT", "ver":4, "fmt":"json.gzip.b64", "data_b64":"H4sIA..." },
    { "kind":"PRINTER", "ver":3, "fmt":"json", "common": true, "data": { "printer":[...] } }
  ],
  "skipped": [ {"kind":"PRINT_FORM","reason":"unchanged"} ] }
```

- **배포 상태(`READY`)인 것만 내려간다.** 대리점이 작업 중인 초안은 절대 나오지 않는다.
- 응답 순서는 참조 관계 순서다. **받은 순서대로 적용하면 된다.**
- 응답 8MB 를 넘으면 넘치는 종류가 `skipped` 에 `too_large_split_request` 로 빠진다.
  그때는 `kinds` 를 나눠 다시 부른다.

### `POST /ack` — 적용 결과 보고

```json
{ "cfg_seq": 37, "results": [
    { "kind":"SHOP", "ver":12, "ok":true,  "row_cnt":2 },
    { "kind":"COMPONENT", "ver":4, "ok":false, "msg":"pos 행 없음 (참조 오류)" } ] }
```

**이 보고가 이 설계의 핵심이다.** 이 값이 webCC 목록의 "적용됨" 표시를 채우고,
대리점이 원격 접속 없이 설정이 내려갔는지 확인하게 해준다. 실패해도 반드시 보고한다.

### `POST /upload` — 매장본 올리기

기존 `transmit_config_snapshot` 을 이 API 로 바꾸거나, 인증 DB에 직접 쓰도록 대상만 바꾼다.
어느 쪽이든 결과는 같다. 종류마다 한 번씩 부른다.

```json
{ "kind":"SHOP", "fmt":"json", "bsn_dt":"20260909", "trigger":"open",
  "data": { "shop":[...], "cube_env":[...] } }
```

내용이 이전과 같으면 서버가 버전을 올리지 않고 `{"changed": false}` 를 준다.
기존 `SRC_MAX_DT` 비교와 같은 목적이므로 매장 쪽 변경 감지는 그대로 둬도 된다.

공용 종류(`PRINTER`, `COMPONENT_ENTRY`)도 이 경로로 올릴 수 있다.
기준 매장 한 곳에서 한 번 올리면 webCC 에 초안으로 들어오고, CC 마스터가 확인 후 배포한다.
수십 컬럼을 손으로 입력하지 않기 위한 경로다.

### `GET /ping` — 연결 확인

토큰만 확인하고 식별자를 돌려준다.

---

## 5. CubeStation 쪽 수정 목록

| # | 대상 | 내용 |
|---|---|---|
| 1 | `config_backup_trans.py` | 올리기 대상을 센터 업무 DB → 인증 DB로. 키를 `shop_cc_id` → `accdt_id` 로. 본사 매장코드가 없어도 백업되게 한다 (`:202-205` 중단 조건 제거) |
| 2 | `config_backup_trans.py` | `SRC_ST='SHOP'` 을 함께 보낸다 |
| 3 | `config_backup_trans.py:28-37` | `_DB_KINDS` 의 `SHOP` 에 `cube_env` 추가. `PRINTER`·`COMPONENT_ENTRY` 는 매장별 백업에서 **뺀다** (공용) |
| 4 | `config_restore_db.py:22-23` | `_RESTORE_ORDER` 에 `cube_env`, `printer`, `component_entry` 추가. 참조 관계상 `shop` → `pos` → `component` 순서 유지 |
| 5 | `config_restore_db.py:26-35` | `_KIND_TABLES` 에 새 종류 추가 |
| 6 | `config_restore_db.py:154` | `fmt == "json"` 이면 `_unpack` 없이 그대로 쓰는 분기 |
| 7 | 신규 | `_registry` 의사키 처리 (`registry_io` 그대로 재사용). `_ini` 는 지금 안 보내므로 불필요 |
| 8 | `shop_base_accdt_db.py:287-300` | 인증 적용 UPDATE 에 토큰 자동 발급 두 줄 추가 |
| 9 | 신규 | 폴링에 `/check` 를 얹고, 새 설정이 있으면 `/download` → 복원 → `/ack` |

### 적용에서 주의할 것

- **참조 관계**: `component` 는 `pos`·`shop` 을 참조한다(외래키). 신규 POS 에 버튼만
  먼저 넣으면 실패한다. 응답 순서대로 적용하면 문제없다.
- **버튼 번호(`component.CPT_NO`)** 는 자동 증가 대리키이고 어디서도 참조하지 않는다.
  webCC 가 페이로드 안에서 새로 매기므로 받은 값을 그대로 INSERT 하면 된다.
- **공용 종류**는 매장 조건 없이 로컬 테이블을 통째로 교체한다.
- **기존 백업과의 관계**: 배포본을 적용한 직후 `transmit_config_snapshot('manual')` 을
  한 번 호출해 매장본을 맞춰두면 webCC 화면의 비교가 정확해진다.

---

## 6. 범위 밖

상품 마스터에 매인 두 가지는 이번에 다루지 않는다. 인증 DB에는 상품 마스터가 없고,
비연동 매장은 센터에도 없다. 둘 다 CubeStation 에 그대로 남는다.

- `goods_tablet` (태블릿 상품옵션) — 기본키가 상품코드
- `pos_printer_gd` (프린터 상품 매핑) — 상품 테이블 참조

**`pos_goods_minor` (POS별 상품분류 노출)도 이 경로로 내려보내지 않는다.**
webCC 상품PLU관리의 [POS별 분류 설정]이 센터 DB `POS_GOODS_MINOR` 에 등록하고
매장 마스터 수신으로 같은 로컬 표를 채운다. 설정 배포까지 끼면 두 경로가 서로 덮는다.

이 표의 매장 수신 여부는 별도 플래그를 두지 않고 **`SHOP.DN_GOODS_TRANSFORM` 에 함께 태운다**
(2026-09-11 확정). 가상분류(`GOODS_TRANSFORM_MINOR`)와 같은 시점에 내려가야 분류 코드가
맞물리기 때문이다. 이 컬럼은 센터 DB에만 있고 로컬 `shop` 에는 없으므로,
설정 배포가 내려보내는 로컬 `shop` 행과는 겹치지 않는다.
