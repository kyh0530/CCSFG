# 스탬프(금액) 적립 — CubeStation·CDPos 반영 전달사항

> webCC **매장 POS 설정 > 고객 관리** 탭에 적립 방식 **스탬프(금액)** (`CBS_CS_BSN_PNT_ST='K'`)를 추가했다.
> 매장 POS에서 실제로 적립하고 사용하려면 CubeStation(적립 계산)과 CDPos(사용 화면·표시)에 반영이 필요하다.
> webCC 쪽(설정 항목·화면)은 2026-09-27 완료. 이 문서는 CubeStation·CDPos 팀에 전달하는 용도다.

## 1. 배경 (반찬가게 요청)

- **1주문 실결제금액 3만원당 스탬프 1장**을 준다. 6만원이면 2장이다. 1주문 단위로 계산하고 남은 금액은 다음 주문으로 넘어가지 않는다.
- 스탬프를 **10장 모으면 반찬 1개를 가격 상관없이 무료**로 준다.
- 기존 스탬프(`'S'`)로는 이 요청을 처리할 수 없다.
  - 적립: 상품 수량 기준이다(`calc_add_pnt` 'S' 분기).
  - 사용: 정해진 금액으로 할인한다(`StampUseDialog`).

## 2. 설정 — 새 컬럼 없음, DDL 없음

기존 `cube_env` 컬럼을 **적립 방식이 K일 때 다른 뜻으로** 쓴다.

| 컬럼 | S 스탬프(수량) — 기존 | **K 스탬프(금액) — 신규** |
|---|---|---|
| `CBS_CS_BSN_PNT_ST` | `'S'` | **`'K'`** (신규 코드) |
| `CBE_CS_STR_MEM_STAMP_USE_AMT` | 스탬프 사용 시 할인금액 | **스탬프 발급 금액** — 이 금액마다 1장 (예 30000) |
| `CBE_CS_STR_MEM_STAMP_USE_CNT` | 한 번 사용에 필요한 스탬프 수 | 같음 (예 10). 화면 라벨 "스탬프 사용 기준 [10] 장 모이면 1회 사용" (옛 라벨 "스탬프 사용 횟수") |
| `CBS_CS_USE_PNT_ST` (사용 방식) | D 할인 | **D 할인 = 장바구니 상품 1개 무료** / **N 선물 = 스탬프 차감만** / P 결제 = 사용 안 함 |

- 스탬프 잔액은 기존 스탬프처럼 고객 포인트 잔액(`cs_avb_pnt`)에 쌓는다. 적립·사용 원장도 기존 `customer_entry` 경로를 그대로 쓴다.
- **쿠폰은 발급하지 않는다.** 고객을 선택하면 스탬프 개수를 보여주고, 그 개수로 바로 사용한다.
- 코드를 `'T'`로 하지 않은 이유: `T`는 결제유형별 적립(PB `f_make_customer_entry.srf:127` `case 'T' //결제 유형별`)으로 이미 쓰이고 있다.
- webCC 화면은 K를 고르면 `STAMP_USE_AMT`의 라벨이 "스탬프 발급 금액"으로 바뀐다.

## 3. 적립 규칙

- **스탬프 수 = floor(실결제금액 ÷ `STAMP_USE_AMT`)**
  - 실결제금액 = 주문 할인까지 반영한 받을금액(`B_RCB_AMT`).
  - 1장당 결제금액이 0 이하이면 적립 0.
- **스탬프 할인(D, `STAMPDC`)을 쓴 주문은 적립 0.** 기존 PB 규칙(적립·사용 상호배타)을 그대로 따른다.
- 선물(N) 차감은 주문과 무관하므로 그 주문은 정상 적립한다.

| 예시 (1장당 30,000원) | 스탬프 |
|---|---|
| 29,000원 결제 | 0장 |
| 32,000원 주문 − 3,000원 할인 = 29,000원 결제 | 0장 (할인 후 금액 기준) |
| 65,000원 결제 | 2장 (남는 5,000원은 이월 없음) |
| 45,000원 + 스탬프 10장으로 반찬 1개 무료 | 0장 (사용 주문) |

## 4. ⚠ 배포 순서 — CubeStation → CDPos → webCC에서 K 설정 배포

- PB와 CubeStation 모두 **모르는 적립 코드는 결제금액(A)처럼 기본 적립률로 적립**한다.
  - PB: `f_make_customer_entry.srf:469` `case else`
  - CubeStation: `calc_add_pnt`의 else 분기(`# 'A' = 결제금액 (기본)`)
- K를 지원하지 않는 CubeStation 매장에 K 설정이 내려가면 **스탬프 대신 포인트가 기본 적립률(예 10%)로 쌓인다.**
- **PB POS 매장에는 K를 설정하지 않는다.**

## 5. CubeStation 반영 사항

### 5.1 설정 조회 — `backend/customer_member_db.py`
- `fetch_cs_env()`(L30~)에 두 값을 추가한다. 지금은 `fetch_cs_use_env()`에만 있다.
  ```sql
  IFNULL(CBE_CS_STR_MEM_STAMP_USE_CNT, 0) AS stamp_use_cnt,
  IFNULL(CBE_CS_STR_MEM_STAMP_USE_AMT, 0) AS stamp_use_amt
  ```
- `fetch_cs_use_env()`(L591~)는 이미 `bsn_pnt_st`, `stamp_use_cnt`, `stamp_use_amt`를 내려준다. 변경 없음.

### 5.2 적립 계산 — `calc_add_pnt()` (L332~)
```python
    elif pnt_st == "K":
        # 스탬프(금액) — 1주문 실결제금액 ÷ 1장당 금액의 몫. 남은 금액 이월 없음.
        #   STAMP_USE_AMT 가 K 모드에서는 '1장당 결제금액'이다 (S 모드의 '할인금액'과 뜻이 다름).
        #   스탬프 사용(STAMPDC) 주문은 적립 0 — S 와 같은 PB 상호배타 규칙.
        unit = int(env.get("stamp_use_amt") or 0)
        paid = payment.get("paid_amt")
        paid = int(paid) if paid is not None else int(b_pnt_bsn_amt)   # 호출부 미전달 시 적립대상매출로 대체
        cse_add_pnt = 0 if (stamp_used or unit <= 0 or paid <= 0) else paid // unit
```
- 포인트 사용분 비례차감(L438 부근)에서 K도 빼야 한다: `pnt_st != "S"` → `pnt_st not in ("S", "K")`.
- `gd_info` 조회 조건(`pnt_st in ("M","E","S")`)에는 K를 넣지 않는다. K는 상품 정보를 쓰지 않는다.

### 5.3 호출부 — `payment["paid_amt"]`에 실결제금액 전달

| 호출부 | 넘길 값 |
|---|---|
| `common_pay.py:939` (`finalize_payment`) | `order_total_amt` (= B_RCB_AMT, 주문 할인 반영) → `payment0["paid_amt"]` |
| `kiosk_db.py:461` | 키오스크 주문의 받을금액 (할인 반영 합계) |
| `cd_pos_order_router.py:1048` (사후적립) | 해당 전표 `bsn_mst.B_RCB_AMT` |
| `cd_pos_online_inbox_db.py:505` (온라인 선결제) | 해당 전표 `bsn_mst.B_RCB_AMT` |

### 5.4 반품 — `bsn_return_db.py:811`
- 지금은 반품 라인(음수)으로 다시 계산한다. K 모드에 그대로 쓰면 `int()`가 0 쪽으로 잘라 **부분 반품 회수가 틀어진다**.
  - 예: 65,000원(2장) 중 10,000원 반품 → 음수 재계산은 0장 회수. 맞는 값은 1장 회수(남은 55,000원 → 1장).
- K 모드 규칙: **회수 = 원 적립 − floor(반품 후 남은 실결제금액 ÷ 단위)**
  - 전액 반품이면 원 적립 전부를 회수한다.
  - 기존 회수 상한(원 적립 이상 회수 금지)은 그대로 둔다.
- 스탬프를 사용한 주문(원 적립 0)을 반품하면, 기존과 같이 사용분(`ret_use = -orig_use`)만 되돌린다.

### 5.5 로컬 설정 화면
- `frontend/src/pages/ShopOptionCret.jsx`
  - 적립 방식 선택지(L309 부근)에 `{ value: 'K', label: '스탬프(금액)' }`를 추가한다. 기존 S 라벨은 `'스탬프(수량)'`으로 바꾼다(webCC와 같게).
  - 스탬프 항목(L1047-1056): S 또는 K일 때 활성. K일 때는 `STAMP_USE_AMT` 라벨을 "스탬프 발급 금액"으로 바꾼다(webCC와 같게).
  - `STAMP_USE_CNT` 라벨은 "스탬프 사용 횟수" → **"스탬프 사용 기준"** + 단위 "장 모이면 1회 사용"(webCC와 같게). "횟수"는 몇 번 쓰는지로 읽힌다.
- `backend/customer_option_db.py:23` 주석에 K를 추가한다. 같은 파일 L30의 `N=상품권` 주석은 다른 곳과 맞춰 `N=선물`로 고친다.

### 5.6 (선택) 영수증
- 고객 영수증에 "스탬프 +n / 보유 m장"을 표시한다.

## 6. CDPos 반영 사항

### 6.1 사용 버튼 분기
- `frontend/src/panels/ActionButtonsCard.jsx:716, 817`: `env?.bsn_pnt_st === 'S'` → `['S','K'].includes(env?.bsn_pnt_st)`

### 6.2 `components/dialogs/StampUseDialog.jsx` — K 모드
- **K 모드에서는 `stamp_use_amt`(=1장당 결제금액)를 할인 계산이나 차단 조건에 쓰지 않는다.** 지금 코드의 `useAmt <= 0` 차단(L62)과 `discount = useAmt * units`(L56)는 S 모드에서만 쓴다.
- 사용 방식(`use_pnt_st`)별 동작:

| 사용 방식 | 동작 |
|---|---|
| **D 할인** | 장바구니 라인(반품·0원 라인 제외)을 보여주고, 최대 `floor(보유 ÷ stamp_use_cnt)`개까지 **라인마다 1개씩** 고른다. 할인 = 고른 라인의 **1개 판매단가**(라인 할인 반영) 합계. 차감 스탬프 = `stamp_use_cnt × 고른 개수`. 전송은 기존 `setStampUse({units, cse_use_pnt, discount_amt, csus_id:'STAMPDC', dst_id:'STAMPDC'})` 그대로(`useOrderMutation.js:214`, `useTableOrder.js:119`). 고른 라인 식별자(uid)를 `stamp_use`에 함께 저장하고, 그 라인이 삭제되거나 수량·단가가 바뀌면 스탬프 사용을 해제한다. |
| **N 선물** | 주문과 무관하게 **스탬프만 차감**한다. 기존 수동 차감 API `POST /api/customer/{cs_id}/manual-point`(ManualPointDialog 경로, CC 매장은 `insert_customer_entry_cc(cse_input_st='M')`)로 `stamp_use_cnt × 횟수`를 차감한다. 주문에 STAMPDC를 붙이지 않는다. |
| **P 결제** | "스탬프 매장에서는 결제 방식을 쓸 수 없습니다" 안내 후 차단. |

- 나중에 반찬 전용 할인 마스터(dst_id)와 연결할 수 있다(사용자 언급). 지금은 STAMPDC 고정.

### 6.3 고객 선택 시 스탬프 개수 표시
- 적립 방식이 S 또는 K이면 "P 1,234" 대신 **"스탬프 N장 (사용 가능 k회)"**로 표시한다. k = `floor(N ÷ stamp_use_cnt)`.
- 대상:
  - `panels/CustomerCard.jsx:75`
  - `panels/retail/RetailCustomerCard.jsx:69`
  - `components/dialogs/CustomerSearchDialog.jsx:359, 430`
  - `components/dialogs/CustomerReportDialog.jsx:83` ("가용 포인트" → "보유 스탬프")
  - 고객 표시 화면 `hooks/useCustomerDisplaySync.js:51`
- 적립 방식은 `/api/customer/cs-env`의 `bsn_pnt_st`로 판단한다(`useCustomerEnvQuery`).

## 7. 확인 항목 (테스트)

| # | 시나리오 | 기대 |
|---|---|---|
| 1 | K, 1장당 30,000원, 29,000원 결제 | 적립 0 |
| 2 | K, 65,000원 결제 | 적립 2 |
| 3 | K, 주문할인 후 29,000원 | 적립 0 (할인 전 금액 기준 아님) |
| 4 | K, 보유 12장, D로 반찬 1개(5,000원×2개 라인) 무료 | 할인 5,000원(1개분), 차감 10장, 이 주문 적립 0 |
| 5 | K, N 선물 차감 후 40,000원 결제 | 차감 10장(주문 무관), 주문은 1장 적립 |
| 6 | K, 65,000원(2장) 중 10,000원 반품 | 1장 회수 |
| 7 | K, 전액 반품 | 원 적립 전부 회수 |
| 8 | 키오스크·온라인 선결제·사후적립 | 1~3과 같은 규칙 |
| 9 | 기존 S 매장 | 동작 변화 없음 |
| 10 | 서버 고객관리(CC1) 매장 | 본사 잔액 기준으로 동일 동작 |

## 8. 근거

- PB 원본: `H:\CUBE\Export.pbl\cubepos\cpcustomerobj.pbl\f_make_customer_entry.srf`
  - L108 적립 방식 분기, L127 `case 'T' //결제 유형별`, L348 `case 'S' //스템프`, L469 `case else`
- CubeStation 현재 구현: `customer_member_db.py` `calc_add_pnt`(L332), `fetch_cs_use_env`(L591), `common_pay.py:938-940`(STAMPDC 판정)
- CDPos 현재 구현: `StampUseDialog.jsx`, `cartStore.js:163, 714`, `useOrderMutation.js:74-233`
- webCC 설정 정의: `backend/shop_cfg/cfg_schema.py` (적립 설정 섹션)
