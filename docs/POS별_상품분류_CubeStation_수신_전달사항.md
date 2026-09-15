# POS별 상품분류(pos_goods_minor) — CubeStation 마스터 수신 전달사항

> webCC **상품PLU관리 > [POS별 분류 설정]** 에서 등록한 본사 `POS_GOODS_MINOR` 를
> 매장 **마스터 업데이트**로 내려받기 위해 CubeStation(`backend/master_sync.py`)에 반영이 필요한 내용.
> webCC 쪽(테이블·화면·API)은 2026-09-10 완료. 이 문서는 CubeStation 팀 전달용.

## 1. 배경

- 운영 매장 요청: POS / 태블릿 / 키오스크 키맵을 분리하고, webCC 설정이 마스터 업데이트만으로 100% 반영되게.
- 매장 로컬 `pos_goods_minor`(SHOP_ID, POS_ID, GDMR_ID, LIVE_YN, SORT_NO …)는 이미 화이트리스트로 쓰이고 있음.
  - 소비처: `kiosk_db.py`(키오스크), `cd_pos_menu_db.py`(직원주문 태블릿) → 공용 `pos_option_db.fetch_pos_display_gdmr()`
  - 규칙: 해당 POS 에 `LIVE_YN='Y'` 행이 하나라도 있으면 그 분류만 노출, **없으면 전체 노출**. 60초 캐시.
  - `GDMR_ID` 에는 일반 소분류(`goods_minor.GDMR_ID`)와 가상분류(`goods_transform_minor.GDTMR_ID`)가 섞여 들어감(FK 없음).
- 본사(CUBECENTER)에 같은 표 `POS_GOODS_MINOR` 를 신설하고 webCC 에서 등록하도록 했음. **매장은 수신 로직만 추가하면 됨.**

## 2. 본사 테이블 (CUBECENTER.dbo.POS_GOODS_MINOR)

```sql
CREATE TABLE [dbo].[POS_GOODS_MINOR](
    [H_ID]       varchar(10)  NOT NULL,
    [S_ID]       varchar(10)  NOT NULL,
    [B_ID]       varchar(10)  NULL,
    [SHOP_ID]    varchar(10)  NOT NULL,   -- 본사 매장코드 (= 매장 shop.shop_cc_id)
    [POS_ID]     varchar(10)  NOT NULL,   -- POS01, POS02 … (본사 pos 테이블과 동일 체계)
    [GDMR_ID]    varchar(10)  NOT NULL,   -- goods_minor.GDMR_ID 또는 goods_transform_minor.GDTMR_ID
    [LIVE_YN]    char(1)      NOT NULL DEFAULT 'Y',   -- 'N' = 노출 해제 (삭제하지 않음)
    [IF_ID]      varchar(20)  NULL,
    [MEMO]       varchar(200) NULL,
    [INFO]       varchar(200) NULL,
    [SORT_NO]    smallint     NULL,
    [CRET_USRID] varchar(20)  NOT NULL,
    [CRET_DT]    datetime     NOT NULL,
    [MOD_USRID]  varchar(20)  NULL,
    [MOD_DT]     datetime     NULL,
    CONSTRAINT PK_POS_GOODS_MINOR PRIMARY KEY CLUSTERED (H_ID, S_ID, SHOP_ID, POS_ID, GDMR_ID)
)
```

키 매핑: 본사 `(H_ID, S_ID, SHOP_ID, POS_ID, GDMR_ID)` → 매장 로컬 `(SHOP_ID=로컬 매장코드 고정, POS_ID, GDMR_ID)`
(로컬은 단일매장 구조라 H_ID/S_ID 없음. PROMOTION 수신과 같은 `local_defaults` 방식)

## 3. `master_sync.py` 추가안

```python
# TABLES 에 추가
"POS_GOODS_MINOR": {
    "label": "포스별 상품분류",
    "group": "POS",
    "dn_col": "DN_GOODS_TRANSFORM",      # ★ 새 컬럼을 만들지 않고 기존 것을 공유한다 (아래 설명)
    "pk": ["SHOP_ID", "POS_ID", "GDMR_ID"],
    "cols": ["SHOP_ID", "POS_ID", "GDMR_ID", "LIVE_YN", "IF_ID", "MEMO", "INFO", "SORT_NO",
             "CRET_USRID", "CRET_DT", "MOD_USRID", "MOD_DT"],
    "local_defaults": {"SHOP_ID": "SHOP1"},   # PROMOTION / PROMOTION_GOODS 와 동일 패턴
},

# SYNC_GROUPS 에 독립 그룹으로 추가 (FK 없음 — ID_ENV 처럼 다른 테이블 실패에 발목 잡히지 않게 분리)
["POS_GOODS_MINOR"],
```

### ★ 수신 플래그는 새로 만들지 않고 `SHOP.DN_GOODS_TRANSFORM` 을 공유한다

**`DN_POS_GOODS_MINOR` 를 추가하지 않는다** (2026-09-11 확정). 기존 가상분류 플래그를 같이 쓴다.

이유는 두 표가 같은 시점에 내려가야 하기 때문이다. `POS_GOODS_MINOR.GDMR_ID` 에는
일반 소분류와 **가상분류(`GOODS_TRANSFORM_MINOR.GDTMR_ID`)가 섞여** 들어간다.
가상분류만 먼저 내려가거나 반대가 되면 매장에서 없는 분류를 가리키는 행이 생긴다.
하나의 플래그로 묶으면 그 어긋남이 구조적으로 생기지 않는다.

webCC 매장 등록 화면의 다운로드 설정에서 이 항목의 이름을 **`PLU상품, POS별분류`** 로
바꿔 두 가지를 함께 켜고 끄는 것임을 드러냈다.

- `DN_COLS_DEFAULT` 에 새 항목을 넣지 않는다. 기존 `DN_GOODS_TRANSFORM` 값을 그대로 쓴다.
- 센터 `SHOP` 테이블에 컬럼을 더할 필요도 없다.
- `SYNC_GROUPS` 에는 여전히 독립 그룹으로 둔다. 플래그만 공유하고 실패는 서로 옮지 않게 한다.

- 기존 `_fetch_from_cc` 기본 모드(`WHERE H_ID=? AND S_ID=? AND SHOP_ID=? AND (CRET_DT > ? OR ISNULL(MOD_DT,CRET_DT) > ?)`)와
  `_upsert_to_local`(INSERT … ON DUPLICATE KEY UPDATE) 그대로 동작. 별도 코드 없이 TABLES 정의만으로 충분.
- 수신 직후 `pos_option_db.invalidate_pos_display_gdmr(shop_id, pos_id)` 를 POS 별로 호출하면 60초 캐시를 기다리지 않고 즉시 반영됨(선택).

## 4. 동작 규칙 (webCC 쪽에서 이미 맞춰 둔 것)

| 항목 | 내용 |
|---|---|
| 삭제 없음 | webCC 는 노출 해제 시 행을 DELETE 하지 않고 `LIVE_YN='N'` 으로 내림. 매장 수신이 증분 upsert 라 DELETE 는 전파되지 않기 때문. 소비처는 이미 `IFNULL(LIVE_YN,'Y')='Y'` 만 보므로 **매장 코드 변경 불필요** |
| MOD_DT | 값이 바뀐 행만 `MOD_DT` 갱신 → 증분 조건에 걸림. 변화 없는 행은 건드리지 않음 |
| 설정 없음 | 어떤 POS 에 `LIVE_YN='Y'` 행이 하나도 없으면 전체 노출(현재 매장 동작 그대로) |
| POS_ID | 본사 `pos.POS_ID` 와 로컬 `pos.POS_ID` 가 같은 체계(POS01…)라는 전제. 다른 매장이 있으면 매핑 필요 |
| 로컬 편집과의 우선순위 | 매장 CubeStation 포스설정 > [포스별 상품분류] 탭(`pos_option_db.save_pos_goods_minor`)은 full reconcile(DELETE) 방식. 로컬에서 지운 행은 본사에서 그 행의 MOD_DT 가 다시 바뀌기 전까지 되살아나지 않음. **본사 기준으로 운영하려면 로컬 탭을 읽기전용으로 두거나 "본사 설정이 덮어씀" 안내가 필요** — 판단 요청 |

## 5. 확인 절차

1. webCC 상품PLU관리 → 매장 선택 → 조회 → [POS별 분류 설정] → 키오스크 POS 열에 분류 몇 개 체크 → 저장
2. 본사 확인: `SELECT POS_ID, GDMR_ID, LIVE_YN, SORT_NO, MOD_DT FROM POS_GOODS_MINOR WITH(NOLOCK) WHERE H_ID=? AND S_ID=? AND SHOP_ID=?`
3. 매장 CubeStation 마스터 업데이트 실행
4. 매장 확인: `SELECT * FROM pos_goods_minor WHERE POS_ID='POS03'` (키오스크 POS_ID)
5. 키오스크 화면 재진입 → 체크한 분류만 보이는지 / webCC 에서 해제 후 재수신 시 `LIVE_YN='N'` 으로 바뀌고 화면에서 사라지는지
