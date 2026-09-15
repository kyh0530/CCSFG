# 실시간 테이블 현황 — CubeStation 전달사항

작성 2026-09-11 / webCC 측 구현 완료. CubeStation 측 전송 작업이 남았습니다.

본사 webCC 에 **[매출조회 › 실시간 판매 분석 › 테이블]** 탭을 만들었습니다.
PC 는 매장 배치도 그대로, 모바일은 카드 그리드입니다.
webCC 는 센터 `STABLE` 을 읽기만 합니다. **수신 API 는 만들지 않았습니다** — 전송은
지금처럼 pymssql 로 센터 DB 에 직접 쓰는 경로를 씁니다.

---

## 1. 대상 매장 — `SHOP.SHOP_STB_TRN_YN`

센터 `SHOP` 에 매장별 on/off 스위치를 새로 만들었습니다.

```sql
ALTER TABLE dbo.SHOP ADD SHOP_STB_TRN_YN varchar(1) NULL;
```

- `'Y'` 인 매장만 현황을 올려보냅니다. `NULL` / `'N'` 은 보내지 않습니다.
- 본사 직원이 **매장 등록 › 연동 설정**의 토글로 켜고 끕니다.
- webCC 도 같은 값으로 탭 노출을 결정합니다. 꺼져 있으면 탭 자체가 안 보입니다.
- CubeStation 은 전송 시작 전에 이 값을 확인하면 됩니다. 꺼진 매장은 건너뜁니다.

DDL 스크립트: `db_scripts/stable_realtime_alter.sql` (센터 5곳 — CC1, CC2, CC-AK, CCG, CCHM)

---

## 2. 주기

**5분**. 레지스트리 주기 설정(`REALTIME_TERM`)을 쓰는 기존 매출 실시간 전송과 같은 감각으로
보시면 됩니다. webCC 화면은 1분마다 다시 읽으므로, 값이 들어오고 최대 1분 안에 반영됩니다.

---

## 3. 보내야 할 컬럼

현재 `backend/stable_trans.py` 의 `_CONFIG_COLS` 는 **설정 7개**만 올립니다.
파일 상단 주석에 "테이블 '설정' 전송이므로 실시간 상태를 본사에 덮어쓰지 않는다"고 적혀 있고,
그 판단은 그때로서는 맞았습니다. 이제 그 반대가 필요해졌습니다.

### 3-1. 기존 (그대로 유지)

`STB_NM`, `STBMR_ID`, `STB_BSN_ST`, `STB_DP_SPC_YN`, `LIVE_YN`, `SORT_NO`, `MEMO`

### 3-2. 추가 — 점유 상태 (화면의 핵심)

| 컬럼 | 화면에서 쓰는 곳 |
|---|---|
| `STB_USE_YN` | **사용중/공석 판정** |
| `STB_CRG_YN` | 계산 끝나고 정리 대기 상태 |
| `STB_ODR_FM_TM` | 체류 시간 계산의 시작점 |
| `STB_ODR_TO_TM` | 마지막 주문 시각 |
| `STB_BSN_AMT` | 칸에 표시하는 금액, 미결제 합계 |
| `STB_VST_CNT` | 재석 인원 |
| `BSN_NO`, `BSN_DT` | 전표 식별 |
| `STB_SUSER_ID`, `STB_SUSER_NM` | 담당자 |
| `STB_CS_NM` | 고객명 |
| `STB_USE_POS_NM` | 주문을 받은 단말 |
| `STB_MTS_YN`, `STB_MTS_BS_STB` | 합석 표시 |
| `STB_ODR_GD_NM`, `STB_ODR_ADD_GD_NM` | 상세의 주문 내역 |
| `STB_MEMO` | 상세의 메모 |

### 3-3. 추가 — 배치 좌표 (PC 배치도)

센터 `STABLE` 에 없던 컬럼이라 함께 추가했습니다 (위 DDL 스크립트에 포함).

`STB_X`, `STB_Y`, `STB_W`, `STB_H`, `STB_SHAPE`, `STB_ROOM_YN`, `STB_CS_CNT`

`STABLE_MINOR.STBMR_WDT_ROW` 는 센터에 이미 있고 webCC 가 읽고 있습니다. 추가 작업 없습니다.

> **좌표가 안 와도 화면은 동작합니다.** 좌표가 비어 있으면 분류의 가로 칸수를 보고
> 순서대로 바둑판으로 그립니다. 좌표는 나중에 붙여도 됩니다.

---

## 4. 주의할 점

### ⚠ `STB_SUSER_NM` 길이가 서로 다릅니다

| | 타입 |
|---|---|
| 매장 로컬 (MariaDB) | `varchar(50)` |
| 센터 (SQL Server) | `varchar(10)` |

담당자 이름이 10자를 넘으면 그대로 넣을 때 터집니다. 센터 길이를 늘리거나 전송할 때
자르거나, 둘 중 하나를 정해야 합니다. webCC 는 어느 쪽이든 그대로 보여줍니다.

### `STB_QR_CODE` 는 본사가 소유합니다

QR 카드 바인딩 값이라 매장에는 없습니다. 지금처럼 UPDATE 문에서 계속 빼 두세요.
(현재 `stable_trans.py` 는 이미 제외하고 있습니다 — 그대로 두면 됩니다.)

### 삭제 정책이 서로 다릅니다

매장은 소프트 삭제(`LIVE_YN='N'`), webCC 테이블 등록 화면은 하드 삭제입니다.
webCC 는 `LIVE_YN='Y'` 만 읽으므로 소프트 삭제 행이 올라와도 문제 없습니다.

### 기존 수동 전송은 그대로

`POST /api/stable/transmit` 의 설정 7컬럼 전송은 건드리지 않아도 됩니다.
실시간 현황은 별도 경로로 보내는 편이 실패 격리에 낫습니다.

---

## 5. 별건 — `shop_cfg` 업로드에서 `STABLE` 이 거부되고 있습니다

이번 작업과는 무관하지만 확인하다가 발견했습니다.

`config_backup_trans.py` 의 `_DB_KINDS` 에 `"STABLE": ["stable", "stable_minor"]` 가
들어 있어 개점/마감 때 업로드를 시도하는데, webCC 수신측이 이 종류를 모릅니다.

- `backend/shop_cfg/cfg_store.py` 의 `KIND_ORDER` 에 `"STABLE"` 이 없습니다
- `shop_cfg_dn_router.py` 가 `UP_KINDS` 에 없는 종류를 400 으로 막습니다

즉 지금은 STABLE 장해복구 백업이 **매번 400 으로 떨어지고 있을 것**입니다.
webCC 쪽에서 `KIND_ORDER` 에 추가할지, CubeStation 쪽에서 뺄지 정해야 합니다.
이번 작업 범위 밖이라 손대지 않았습니다.

---

## 6. webCC 쪽 완료 내역 (참고)

| 파일 | 내용 |
|---|---|
| `db_scripts/stable_realtime_alter.sql` | `SHOP_STB_TRN_YN` + `STABLE` 좌표 7컬럼 |
| `db_scripts/menu_rt_sales_mix_mobile.sql` | 모바일 메뉴 등록 |
| `backend/business/rt_sales_mix_db.py` | `fetch_table_enabled_shops`, `fetch_table_status` |
| `backend/business/rt_sales_mix_router.py` | `GET /api/rt-sales-mix/table-shops`, `/tables` |
| `backend/master_data/shop_cret_db.py` | `shop_stb_trn_yn` 조회·저장 |
| `frontend/src/ShopCret.jsx` | 연동 설정 토글 |
| `frontend/src/RtSalesMix.jsx` | 테이블 탭 (배치도) |
| `mobile-frontend/src/RtSalesMixMobile.jsx` | 모바일 화면 4탭 (신규) |

점유 판정은 CubeStation `stable_board_db._fetch_seats` 와 같은 규칙을 씁니다.
좌표 규약(논리 캔버스 1000×630, `'R'`/`'C'`, 색상 COLORREF 상속)도
`table_layout_db.py` 를 그대로 따랐습니다.
