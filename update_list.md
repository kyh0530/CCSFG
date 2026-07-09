# WebCC 개발 · 수정 이력 (update_list)

> 채팅방에서 진행한 프로그램 수정/개발 내역 기록.
> **최근 내역이 상단** — 날짜별로 묶고, 같은 날짜 안에서도 최근 작업이 위에 오도록 기록.
> 순번: `YYYY-MM-DD.NN` (NN = 그날 작업 순번).

---

## 2026-07-09

### [2026-07-09.03] 상품 엑셀 등록 — 다운로드 양식(.xlsx)에 코드 설명 내장 (헤더 메모 + 입력안내 시트)
- **파일**: `frontend/src/GoodsExcelCret.jsx`
- **내용**: [2026-07-09.02] 후속. 화면뿐 아니라 **다운로드한 엑셀 양식에서도** 어떤 값을 넣을지 보이도록 `downloadSample` 재작성. ① **헤더 셀 메모(코멘트)**: 각 헤더에 마우스 올리면 "컬럼명 (필수) + 허용값/설명"(예: VAT방식 → `V:포함/F:면세`) 표시. ② **예시 2행을 유효 코드로 채움**: `GD_TAX_ST='V'`, `GD_UC_ST/STK_ST/GD_OPT_*='N'`, `UNIT_ID='EA'` 등 → 예시가 올바른 형식을 시연(기존엔 코드 컬럼이 빈칸이라 참고 불가). ③ **`입력안내` 별도 시트** 추가: `컬럼 | 필수 | 허용값·설명 | 예시` 표 + 상단 안내문("VAT방식은 포함이 아니라 V"). ④ 헤더/예시/안내 셀 **스타일**(필수=빨강·선택=파랑 헤더, 예시=회색 이탤릭). 라이브러리는 `xlsx`→`xlsx-js-style`(vite alias) 0.18.5로 코멘트(`comments1.xml`)·다중시트·셀스타일 쓰기 지원 확인. 파싱은 첫 시트(`상품`)만 읽으므로 `입력안내` 시트는 업로드 파싱에 무간섭(node+openpyxl로 왕복 검증). 부수: 추가 컬럼 `단위/원산지/바코드`에 `desc` 보강, 기본 컬럼 `상품명` desc `'필수'`→`'상품 이름'`(required 마커와 중복 제거).

### [2026-07-09.02] 상품 엑셀 등록 — 추가 컬럼 버튼에 입력값(코드) 설명 표시
- **파일**: `frontend/src/GoodsExcelCret.jsx`
- **내용**: 사용자가 올린 엑셀의 `VAT방식` 컬럼에 코드 대신 한글 "포함"(7,377건)/"면세"(178건)가 들어 있어, 이 값이 `GD_TAX_ST`(스키마 `varchar(1)`, `V`/`F`)에 매핑되며 SQL 8152(문자열 잘림) 오류 발생 → 첫 데이터 행부터 INSERT 실패. `외부적용/db스키마/goods.sql`로 확정(`GD_TAX_ST varchar(1)`). 값 자동 치환 대신 **"어떤 값을 넣어야 하는지" 화면 안내**를 강화. `OPTIONAL_COLS`에 이미 정의돼 있으나 화면에 노출되지 않던 `desc`(VAT방식=`V:포함/F:면세`, 단가체계=`N:기본/Y:구분/T:시간별`, 재고관리=`N:안함/Y:자동/M:수동`, 옵션류=`Y / N`)를 추가 컬럼 선택 버튼에 소형 회색 텍스트로 상시 표시 + `title` 툴팁 병행. 버튼을 `flex-column`으로 바꿔 헤더 아래 설명이 오도록 함. (앞서 2차 후보로 봤던 바코드 14자리는 `GD_BARCODE varchar(50)`이라 문제없음으로 정정.)
- **파일**: `backend/suser_work/suser_work_skd_cret_db.py`
- **내용**: `fetch_work_skd_list`의 매장 필터가 `SHOP_ID = CASE ISNULL(?,'ALL') WHEN 'ALL' THEN SHOP_ID ELSE ? END`이라, 매장 미선택(`shop_id='ALL'`) 시 **전 매장 행을 모두** 반환했음. 반면 저장(`save_work_skd`)·삭제(`delete_work_skd`)는 전달된 `shop_id`를 **그대로 SHOP_ID로** 사용(미선택 시 `SHOP_ID='ALL'` 브랜드 기본 마스터에 기록)해 조회와 비대칭 → 매장별 행이 있으면 동일 `SUWS_ID` 중복 표시·편집 대상 모호 버그. 요청("매장 선택없이 조회하면 shop_id=ALL로 조회")에 따라 조회 조건을 `AND SHOP_ID = ISNULL(?, 'ALL')`(단일 바인딩)로 변경해 저장/삭제와 대칭. 프론트(PageToolbar)는 '전체' 선택 시 항상 문자열 `'ALL'`을 전송하므로 무변경.

### [2026-07-08.21] 직원 등록 — 판매/근태분류 dddw 스코프 수정 (자기매장 + ALL, '전체(A)' 타입 포함)
- **파일**: `backend/master_data/suser_cret_db.py`
- **내용**: `fetch_suser_options`의 판매분류(`minor_bsn`)·근태분류(`minor_emp`) 조회가 **`shop_id` 필터 없이** 브랜드 전체 매장의 분류를 다 끌어오고(과다 노출), `susermr_st = 'B'`/`'E'`만 매칭해 **'전체(A)' 타입을 누락**하고 있었음. PB `d_suser_minor_dddw_list.srd`의 retrieve SQL을 근거로 ① `shop_id IN (?, 'ALL')`(자기매장 + 본사공통) 스코프 추가, ② `(susermr_st = 'A' OR susermr_st = 'B'/'E')`로 '전체' 타입 포함하도록 수정. (PB 원본은 `shop.DN_SUSER_MINOR` 플래그로 자기매장 OR ALL 택1 로직이지만, 요청에 따라 둘 다 노출하는 단순 구조로 구현.)

### [2026-07-08.20] 직원분류 등록 — 매장 미선택 시 본사(ALL) 등록 허용
- **파일**: `frontend/src/SuserMinorCret.jsx`
- **내용**: 기존 `doNew`가 `!filters.shop_id || filters.shop_id === 'ALL'`이면 "매장을 선택하세요" 경고로 신규 행 생성을 막았음. 요청에 따라 이 검사를 제거해 **매장 미선택 시 본사 레벨(shop_id='ALL')로 직원분류 등록**을 허용. 프론트 `doSearch`/`doSave`는 이미 `shopId = filters.shop_id || 'ALL'`을 전송하고, 백엔드(`suser_minor_cret_db.py`)도 전달된 `shop_id`를 그대로 INSERT/채번(`get_next_susermr_id`)하므로 ALL 스코프 등록이 정상 동작. 브랜드(`s_id`) 필수 검사는 유지.

### [2026-07-08.19] 직원 근무표 — 엑셀 전환(색상 포함) 추가 + `xlsx`→`xlsx-js-style` 교체
- **파일**: `frontend/vite.config.js`, `frontend/package.json`, `frontend/src/SuserWorkMon.jsx`
- **내용**: 월간 근무표 캘린더(`SuserWorkMon.jsx`)는 DataGrid를 쓰지 않아 엑셀 내보내기가 없었음. `BsnMstMonth.jsx`와 동일한 **우클릭 → "엑셀 전환" 컨텍스트 메뉴** 패턴으로 커스텀 `exportExcel()` 추가. 화면 행렬(직원 × 1~N일 + 근무일/총시간 요약열 + 하단 근무자/시간합 합계행)을 그대로 재현하고, **시프트 배경/글자색을 엑셀 셀 색상으로 재현**(기존 `getShiftColors()` 재사용), 주말 헤더 색(일=적/토=청)·합계행 색까지 반영. 기존 `xlsx`(SheetJS 커뮤니티판)는 셀 스타일 쓰기를 지원하지 않으므로, **API가 동일한 스타일 지원 포크 `xlsx-js-style`(1.2.0)** 를 설치하고 `vite.config.js`의 `resolve.alias`로 `xlsx`→`xlsx-js-style` 매핑. 이로써 DataGrid 등 기존 모든 `import * as XLSX from 'xlsx'` 화면은 코드 무변경으로 스타일 지원판을 사용(엑셀 라이브러리 1개 유지, 번들 크기 거의 불변). 드래그 배정과 우클릭 충돌 방지를 위해 `handleMouseDown`에 `e.button !== 0` 좌클릭 가드 추가.

### [2026-07-08.18] 직원 등록 — 직원ID 직접 입력 허용 (비어 있으면 기존처럼 자동 채번)
- **파일**: `frontend/src/SuserCret.jsx`, `backend/master_data/suser_cret_db.py`
- **내용**: 기존에는 직원ID(`suser_id`)가 항상 `disabled`라 사용자가 지정할 수 없고 저장 시 `S00001` 형식으로만 자동 채번됐음. 요청에 따라 **신규 행(`_isNew`)에 한해** 직원ID input 편집 가능하도록 변경(기존 행은 PK라 계속 비활성). 프론트: `renderInput`에 `placeholder`/`className` 전달 추가, 직원ID 필드에 `placeholder="비어있으면 자동 생성"` + `placeholder-faint` 적용. 백엔드 `save_suser`: 사용자가 직접 입력한 신규 ID는 `_suser_id_exists()`(신규 헬퍼)로 DB 중복 검사 + 같은 배치 내 중복(`seen_ids`) 검사 후 충돌 시 `ValueError`(→400)로 친절한 메시지 반환. 자동 채번 시에도 같은 배치에서 수동 입력한 ID를 건너뛰도록 보정. 빈 값이면 종전 자동 채번 로직 그대로 유지.

### [2026-07-08.17] 탭 표준화 후 미사용 `tabStyle` 헬퍼 정리 (죽은 코드 제거)
- **파일**: `frontend/src/BsnMstHqRtv.jsx`, `frontend/src/BsnVoucherRtv.jsx`, `frontend/src/GoodsKindCret.jsx`, `frontend/src/HsbCret.jsx`, `frontend/src/LabelPrint.jsx`, `frontend/src/PrepaidCardRtv.jsx`, `frontend/src/ProductEntryRtv.jsx`, `frontend/src/ShopAuditCret.jsx`, `frontend/src/StockAdjustIdCret.jsx`
- **내용**: 탭 표준화([.10]~[.15])로 호출부가 모두 사라진 인라인 탭 스타일 헬퍼(`tabStyle`/`tabActiveStyle`/`tabBaseStyle`) 정의를 제거. `SuserWorkSchedule.jsx`의 `tabStyle`은 월/주 뷰 토글에 여전히 사용 중이라 유지(표준화 대상 아님).

### [2026-07-08.16] 공용 탭 헤더 배경색 추가 — 본문·그리드헤더와 구분 (가시성)
- **파일**: `frontend/src/page-common.css`
- **내용**: `.tab-header`가 흰 본문과 구분이 안 돼 배경 추가. 초기 회색 틴트(`#eef1f6`)는 그리드헤더(`.data-grid thead th` `#f0f1f4`)·필터 셀렉트 그룹(`#eef1f8`)과 같은 회색-네이비 계열이라 여전히 묻힘 → **브랜드 teal 틴트(`background:#dff2ec`, `border-bottom:#b8e6da`)**로 변경해 hue 자체를 달리함. 활성 탭은 흰색(`#fff`)+상단 라운드(`6px 6px 0 0`)로 본문과 연결돼 teal 헤더 위에서 도드라짐. 공용 CSS 1곳 수정으로 표준 탭 쓰는 모든 화면에 일괄 적용.

### [2026-07-08.15] 탭 헤더 표준화 — 인라인 블루 → 공용 teal `.tab-btn` (StockAdjustIdCret·DiscountCret·HsbCret·PrepaidCardRtv·ProductEntryRtv)
- **파일**: `frontend/src/StockAdjustIdCret.jsx`, `frontend/src/DiscountCret.jsx`, `frontend/src/HsbCret.jsx`, `frontend/src/PrepaidCardRtv.jsx`, `frontend/src/ProductEntryRtv.jsx`
- **내용**: [.10]~[.14]와 동일 취지. 5개 화면의 페이지 탭 헤더가 인라인 스타일 + 파란색(`#1976d2`/`#1d4ed8`)으로 구현돼 표준과 달랐음. 공용 `page-common.css`의 `.tab-header`/`.tab-btn`(브랜드 teal)로 교체하고 컨테이너·탭의 인라인 `style` 전부 제거. 활성 조건식(StockAdjustIdCret·PrepaidCardRtv·ProductEntryRtv `activeTab===t.key`, DiscountCret `activeTab===t.id`, HsbCret 하드코딩 `activeTab==='hq'/'sub'/'branch'`)·onClick·key·라벨은 그대로 보존. HsbCret 탭 바는 `canManageHq &&` 조건부 프래그먼트(본사/브랜드 등록) 구조 유지. DiscountCret 탭 버튼은 `2행: 탭+보조필터` 행 내부의 별도 탭 버튼 div만 `.tab-header`로 교체하고 구분선·소분류 필터 select는 유지. ProductEntryRtv 탭 헤더 우측의 건수/합계 표시 span(`marginLeft:auto`)은 보존. 각 파일의 `tabStyle` 헬퍼는 미변경 원칙에 따라 삭제하지 않고 미사용으로 남김. ProductEntryRtv의 `기간별 합산/일자별 내역`은 grid를 전환하는 실제 페이지 탭 스트립으로 확인(조회조건용 뷰 토글 아님)돼 변환 대상에 포함.

### [2026-07-08.14] 탭 헤더 표준화 — 인라인 블루 → 공용 teal `.tab-btn` (LabelPrint·ShopAuditCret·BsnVoucherRtv)
- **파일**: `frontend/src/LabelPrint.jsx`, `frontend/src/ShopAuditCret.jsx`, `frontend/src/BsnVoucherRtv.jsx`
- **내용**: [.10]~[.13]와 동일 취지. 3개 화면의 페이지 탭 헤더가 인라인 스타일 + 파란색(`#1976d2`)으로 구현돼 표준과 달랐음. 공용 `page-common.css`의 `.tab-header`/`.tab-btn`(브랜드 teal)로 교체하고 컨테이너·탭의 인라인 `style` 전부 제거. 활성 조건식(LabelPrint `activeTab==='label'/'barcode_rule'`, ShopAuditCret `activeTab===0/1/2` 인덱스, BsnVoucherRtv `activeTab===t.key`)·onClick·key·라벨은 그대로 보존. BsnVoucherRtv 탭 버튼에 누락돼 있던 `type="button"` 보강. 각 파일의 `tabStyle` 헬퍼는 탭 본문 외 로직 미변경 원칙에 따라 삭제하지 않고 미사용 상태로 남김. BmTemplateConfig는 이미 전용 CSS 클래스(`bmt-tab-bar`/`bmt-tab`) + 템플릿명 span을 가진 커스텀 탭 바라 표준 교체 시 부가요소가 손실되므로 제외(needs-review).

### [2026-07-08.13] 탭 헤더 표준화 4종 — 인라인 블루 → 공용 teal `.tab-btn` (SctDpCret·SttBsnCrgCard·BsnMstHqRtv·GoodsKindCret)
- **파일**: `frontend/src/SctDpCret.jsx`, `frontend/src/SttBsnCrgCard.jsx`, `frontend/src/BsnMstHqRtv.jsx`, `frontend/src/GoodsKindCret.jsx`
- **내용**: [.10]~[.12]와 동일 취지. 4개 화면의 페이지 탭 헤더가 인라인 스타일 + 파란색(`#1890ff`/`#1976d2`)으로 구현돼 표준과 달랐음. 공용 `page-common.css`의 `.tab-header`/`.tab-btn`(브랜드 teal)로 교체하고 컨테이너·탭의 인라인 `style` 전부 제거. 활성 조건식(SctDpCret·SttBsnCrgCard `activeTab===t.id`, BsnMstHqRtv `activeTab===tab.key`, GoodsKindCret `activeTab===t.key`)·onClick·key·라벨은 그대로 보존. SttBsnCrgCard 탭 버튼에 `type="button"` 보강, 그리드 표(`className="cross-tab"`)는 페이지 탭이 아니므로 미변경. GoodsKindCret은 탭 버튼 묶음이 필터 wrapper(구분선·대/중분류 select) 내부에 중첩돼 있어 탭 버튼 div만 `.tab-header`로 교체하고 wrapper·필터는 유지.

### [2026-07-08.12] 탭 헤더 표준화 — 인라인 블루 → 공용 teal `.tab-btn` (VoucherCret·BsnDstTerm·GoodsVrf·BsnCclTermAnalysis)
- **파일**: `frontend/src/VoucherCret.jsx`, `frontend/src/BsnDstTerm.jsx`, `frontend/src/GoodsVrf.jsx`, `frontend/src/BsnCclTermAnalysis.jsx`
- **내용**: [.10]·[.11]과 동일 취지. 4개 화면의 탭 헤더가 각각 인라인 스타일 + 파란색(`#2563eb`/`#1976d2`/`#1d4ed8`/`#2196F3`)으로 구현돼 표준과 달랐음. 공용 `page-common.css`의 `.tab-header`/`.tab-btn`(브랜드 teal)로 교체하고 컨테이너·탭의 인라인 `style` 전부 제거. 활성 조건식(VoucherCret `activeTab===0/1/2`, 나머지 `activeTab===tab.key`)·onClick·key·라벨은 그대로 보존. VoucherCret는 하드코딩 `<button>` 3개라 `tabStyle(idx)` 헬퍼도 함께 제거(사용처 없음). BsnCclTermAnalysis 탭 버튼에 누락돼 있던 `type="button"` 보강.

### [2026-07-08.11] 상품조회(SttBsnGd) 탭 디자인 표준화 — 인라인 블루 → 공용 teal `.tab-btn`
- **파일**: `frontend/src/SttBsnGd.jsx`
- **내용**: [.10]과 동일 취지. SttBsnGd 탭 바가 인라인 스타일 + 파란색(`#2196F3`) `<div>`로 구현돼 표준과 달랐음. 공용 `.tab-header`/`.tab-btn`(브랜드 teal)로 교체, `<div onClick>` → `<button type="button">`으로 시맨틱 개선.

### [2026-07-08.10] 결제분석(SttBsnCrg) 탭 디자인 표준화 — 인라인 블루 → 공용 teal `.tab-btn`
- **파일**: `frontend/src/SttBsnCrg.jsx`
- **내용**: SttBsnCrg만 탭 헤더를 **인라인 스타일 + 파란색(`#1976d2`) + `flex:1` 전체너비**로 구현해 나머지 12개+ 화면(SttBsnTm·BsnMstTerm·CustomerCret 등)과 디자인이 튀었음. `page-common.css`의 **공용 표준 `.tab-header`/`.tab-btn`**(브랜드 teal: 활성 글자 `#00836a`·밑줄 `#00c896`, hover·transition 포함, 자연 너비 좌측 정렬)로 교체. 인라인 스타일 블록 제거하고 `className={\`tab-btn ${active?'active':''}\`}` 적용, `type="button"` 명시(§5).

### [2026-07-08.09] 싱글 날짜선택 공통화 — raw `<input type=date>` → 공통 `SingleDatePicker` (조회 화면)
- **파일**: `frontend/src/DateRangePicker.jsx`, `frontend/src/DayBsnRtv.jsx`, `frontend/src/BsnMstHqRtv.jsx`, `frontend/src/DashboardShop.jsx`, `frontend/src/DashboardHQ.jsx`
- **내용**: 기간 달력(`DateRangePicker`, react-datepicker 커스텀)은 디자인이 좋은데 **싱글 날짜는 각 화면이 브라우저 기본 `<input type="date">`를 직접 써서 못생기고 제각각**이던 문제. `DateRangePicker`에 이미 있던 `hideToDate`(싱글 모드, 디자인 동일)를 감싸 **공통 `SingleDatePicker` 컴포넌트 신설**(`value`/`onChange(dateStr)` 간단 API, `showPreset` 기본 false). export는 `DateRangePicker.jsx`에 추가. 조회계 화면의 raw 싱글 input을 전부 교체 — DayBsnRtv(날짜), BsnMstHqRtv(탭1·2 조회일, 탭3 기간은 기존 DateRangePicker 유지), DashboardShop/DashboardHQ(대시보드 헤더 조회일, `dash-date-input` 제거). CSS는 `SingleDatePicker`→`DateRangePicker.jsx`가 `DateRangePicker.css`/`page-common.css`를 import하므로 자동 적용. 등록/재고 화면(ProductEntry·PrsSorder·Stock*·SuserWork·BbsCret·LabelPrint 등)은 동작 민감·비조회라 이번 범위서 제외. 향후 싱글 날짜는 raw input 대신 `SingleDatePicker` 사용.

### [2026-07-08.08] 일매출현황(PC DayBsnRtv) — '총 금액' 다음에 '취소(반품) 금액' 컬럼 추가
- **파일**: `backend/business/bsn_day_db.py`, `frontend/src/DayBsnRtv.jsx`
- **내용**: PC 일매출현황 그리드에 취소(반품)금액 컬럼 신설(사용자 요청, 전매장 실시간 현황 `BsnMstHqRtv` 탭1 매장별 매출과 동일 방식). ① 백엔드 `fetch_day_bsn` SELECT에 `ISNULL(bsn_mst.b_ccl_amt,0) AS b_ccl_amt`, `ISNULL(bsn_mst.b_rtn_amt,0) AS b_rtn_amt` 추가(기존 미조회). ② 프론트 `COLUMNS`의 `b_amt`('총 금액') 바로 뒤에 `{ key:'cal_rtn_amt', label:'취소(반품) 금액', type:'num' }` 삽입, `doSearch` 매핑에서 `cal_rtn_amt = b_rtn_amt - b_ccl_amt` 계산(레퍼런스 `BsnMstHqRtv.jsx:158` `sb_rtn_amt + sb_ccl_amt*-1`와 동일 식). `/api/business/day-bsn`은 모바일과 공유하나 모바일은 추가 필드 미사용이라 무영향. 요청자가 연 `mobile-frontend/src/DayBsnRtv.jsx`는 App.jsx PAGE_MAP 미등록(=DayBsnRtvMobile 사용) 미사용 중복파일이라 대상서 제외.

### [2026-07-08.07] 매출화면 취소(live_yn) 제외 교차감사 — `bsn_mst`(원장) 기준 화면만 대상 (전제 정정)
- **파일**: (감사/문서화 — 코드 변경 없음. [.05] DayBsnRtvMobile만 실제 수정 유지)
- **내용**: [.05](DayBsnRtvMobile 취소 제외)에 이어 다른 모바일 매출 화면도 취소를 일관 제외하는지 교차감사. **초기엔 `stt_bsn_mst`(집계)에도 `live_yn='N'` 무효행이 섞여 있다고 오판**하여 SttBsnMstMobile 프론트 필터·`bsn_mst_shop_term_db.py` 백엔드 필터를 넣었으나, **사용자 정정: `stt_bsn_mst`는 `bsn_mst`를 이미 취소 제외하여 집계한 데이터라 `live_yn='N'`이 존재하지 않음**. 따라서 그 수정들은 항상 참인 no-op이자 잘못된 전제 → **모두 원복**. 결론: **`live_yn` 취소 체크는 원장 `bsn_mst`를 직접 읽는 화면에서만 필요**. `stt_bsn_mst`/`stt_bsn_tm`/`stt_bsn_gd` 등 집계테이블 기반 화면(대시보드·요일별·기간매출분석·매장별기간매출·날씨별매출·종합그래프 등)은 무조치. bsn_mst 원장 기반 모바일 화면 판정 — DayBsnRtv=수정완료[.05] / SttBsnCrg=CASE로 이미 제외 / BsnCclTerm=취소전용 / **BsnMstHqRtv(실시간 탭1매장·탭2지사)=금액합계에 live_yn 미필터(주문건수만 제외)이나 사용자 확인결과 금액 정상/의도 → 무조치**. 최종: 이번 취소정합 작업의 실제 코드변경은 [.05] DayBsnRtvMobile 1건뿐.

### [2026-07-08.06] 모바일 상단 헤더 — iOS 노치/상태바 밑에 깔려 햄버거 메뉴 터치 안 되던 문제 (safe-area-inset-top 누락)
- **파일**: `mobile-frontend/src/MobileToolbar.jsx`, `mobile-frontend/src/App.jsx`, `mobile-frontend/src/DashboardShopMobile.jsx`, `mobile-frontend/src/DashboardHQMobile.jsx`
- **내용**: 아이폰(노치/다이나믹 아일랜드)에서 상단 헤더가 iOS **상태바(시계·신호·배터리) 밑까지 내려와** 좌상단 ☰ 햄버거 버튼이 상태바에 가려 터치가 잘 안 되는 증상. **iOS 버그가 아니라 우리 CSS 누락 문제.** 원인=`index.html`이 `viewport-fit=cover` + `apple-mobile-web-app-status-bar-style=black-translucent` + standalone PWA 조합이라 웹 콘텐츠가 상태바 영역까지 꽉 차게(edge-to-edge) 렌더되는데, 앱 루트(`App.jsx st.root`)가 `position:fixed; top:0`이고 **상단 헤더 스타일들에 `env(safe-area-inset-top)` 여백이 빠져** 있어 헤더 내용물이 상태바 아래로 밀려 들어감. 코드베이스가 하단은 `env(safe-area-inset-bottom)`을 광범위하게 쓰는데 상단만 누락(기존엔 `BarcodeScanner.jsx`만 top inset 사용). 해결=하단과 동일한 `padding` + `padding{Top}` 오버라이드 패턴으로 공용 상단 헤더 5곳에 `paddingTop:'calc(기존값 + env(safe-area-inset-top))'` 추가 → ① `MobileToolbar.header`(모든 업무화면 공통), ② `DashboardShopMobile.header`(매장 대시보드), ③ `DashboardHQMobile.header`(본사/브랜드 대시보드), ④ `App.subHeader`(준비중 화면), ⑤ `App.panelHeader`(좌측 슬라이드 메뉴 드로어). 헤더 배경색은 상태바 밑까지 그대로 채우고 내용물만 상태바 아래로 내려오도록 처리. 로그인(중앙 카드)·BarcodeScanner(이미 적용)는 무관.

### [2026-07-08.05] 모바일 일매출현황(DayBsnRtvMobile) — 총금액 등 합계에 취소금액 포함되던 문제 (PC와 불일치 수정)
- **파일**: `mobile-frontend/src/DayBsnRtvMobile.jsx`
- **내용**: 모바일 일매출현황 상단 요약바의 **총금액에 취소된 매출(`live_yn='N'`)의 `b_amt`까지 합산**되어 PC(webcc)와 값이 달랐다. 원인=모바일은 `totals`를 `displayData` 대상으로 직접 `reduce`하는데 취소행 제외 없이 전부 더했고, 취소필터 기본값이 `'Y'`(취소포함)이라 `cancelFilteredData=전체 데이터`가 그대로 합산됨. 반면 PC는 `DataGrid`의 footer 합계가 `row[cancelField]!=='N'`(→ `live_yn`) 조건으로 **취소행을 항상 제외**(`DataGrid.jsx:519`)하고, 취소포함/제외 라디오는 리스트 표시 여부만 제어. 해결=모바일도 PC와 동일하게 **취소행을 모든 합계에서 항상 제외**. ① 결제수단 칩·할인·미방출 집계 기준을 `cancelFilteredData`→신규 `validData`(`cancelFilteredData`에서 `live_yn!=='N'`만)로 교체, ② 요약바 `totals` reduce 선두에 `if (r.live_yn === 'N') return acc;` 가드 추가(건수/총금액/할인/실매출 모두 취소 제외). 취소포함 라디오는 이제 취소 카드를 **리스트에만** 노출(PC와 동작 일치). `displayData`(리스트용)는 그대로 유지.

### [2026-07-08.04] 할인분석(BsnDstTerm) 탭5 할인 주문 분석 — 주문할인명 빈칸 수정 (컬럼 alias 대소문자 불일치)
- **파일**: `backend/business/bsn_dst_term_db.py`
- **내용**: 탭5(할인 주문 분석)에서 **주문할인명 컬럼이 항상 빈칸**으로 나오는 문제. 원인=`fetch_dst_bm_rtv`의 Part1 SELECT에서 `DST_NM,`에 alias가 없어 결과 컬럼명이 **대문자 `DST_NM`**로 반환됨. 다른 컬럼(`shop_nm`/`cs_nm`/`suser_nm` 등)은 모두 소문자 alias인데 이 줄만 누락. `_rows_to_list`는 `cur.description` 컬럼명을 그대로 dict 키로 사용 → 키가 `DST_NM`(대문자)가 되고, 프론트 그리드 컬럼 키는 소문자 `dst_nm`이라 `undefined`→빈칸. UNION ALL은 **첫 SELECT의 컬럼명**이 결과명을 결정하므로 Part1이 원인(Part2의 `'' AS DST_NM`은 결과 무영향). 해결=Part1 `DST_NM AS dst_nm`, Part2도 일관성 위해 `'' AS dst_nm`으로 소문자 통일. 단품할인명(`dst_gd_nm`)은 원래 소문자 alias라 정상 표시되던 상태.

### [2026-07-08.03] 조회 리포트 매장 선택 — 단일 → 멀티선택 확장 (공용 헬퍼 + PageToolbar, 파일럿 2화면)
- **파일**: `backend/common_db.py`, `backend/business/bsn_day_db.py`, `backend/business/stt_bsn_gd_db.py`, `frontend/src/PageToolbar.jsx`, `frontend/src/DayBsnRtv.jsx`, `frontend/src/SttBsnGd.jsx`
- **내용**: 리포트 상단 매장 dddw를 **여러 매장 부분집합 조회**가 가능하도록 확장. 기존 쿼리는 `shop_id = CASE ISNULL(?,'ALL') … ELSE ? END`처럼 매장을 **단일 스칼라로 2회 바인딩**해 콤마 문자열을 넣으면 `shop_id='S001,S002'`가 되어 **에러 없이 0행**이 되는 구조라, WHERE를 `IN (…)`으로 바꿔야만 함. STRING_SPLIT은 **SQL Server 2008 호환/레거시 드라이버** 제약으로 배제하고, `stock_alert.py`의 검증된 동적 IN 파싱을 **공용 헬퍼 `build_shop_filter(shop_id_str, col)`**(→ `('', [])` / `('AND col = ?', [id])` / `('AND col IN (?,?)', ids)` / 빈집합 `('AND 1=0', [])`)로 승격해 재사용. 라우터는 `shop_id: str` 문자열 그대로 통과라 **무변경**.
  - **프론트 공용**: `PageToolbar`에 `multiShop` prop 추가 — true면 매장 셀렉트를 **체크박스 드롭다운**(전체(ALL)+매장별)으로 렌더링, `filters.shop_id`는 `'ALL'`/`'S001'`/`'S001,S002'` **문자열 유지**(다운스트림 무수정). 매장 권한(`ccu_st` S/U) 잠금이 우선이라 잠기면 단일 고정 표시. 외부클릭 닫기 처리.
  - **게이팅**: 백엔드를 헬퍼로 전환한 화면에서만 `multiShop`을 켠다(미전환 화면은 콤마를 만들 수 없어 '조용한 0행' 함정 원천 차단).
  - **파일럿 A `DayBsnRtv`**: `fetch_day_bsn`의 Python 조건분기를 헬퍼로 교체. 검증(`shop_id==='ALL'` 거부)은 멀티 문자열이 ALL이 아니므로 그대로 통과.
  - **파일럿 B `SttBsnGd`**: `stt_bsn_gd_db.py` 9개 함수(tab1, tab2×4, tab3, tab4×2, tab5는 서브쿼리 2곳)의 shop CASE를 헬퍼로 전환(SQL은 f-string, `shop_id, shop_id` 이중 바인딩을 `*shop_params`로 대체, **`?`수=파라미터수 정합 ALL/단일/멀티 전 케이스 검증 완료**). 분류 드롭다운(`goods-higher/major/minor`)은 단일 매칭이라 멀티 시 프론트에서 `shopIdForClass='ALL'`(분류 합집합)로 전달.
  - **후속(미적용)**: 마스터 CRUD 라우터의 콤마 400 가드 — 현재 CRUD 화면엔 `multiShop`이 꺼져 있어 노출 없음. 향후 CRUD에 멀티 확장 시 방어용으로 추가 예정.

### [2026-07-08.02] 상품조회(SttBsnGd) 탭1·탭5 — "선택 분류 제외" 체크 시 미등록만 보이는 문제 (조회 시 서버 분류 미전달)
- **파일**: `frontend/src/SttBsnGd.jsx`
- **내용**: [.01] 이후 테스트에서 **"선택 분류 제외" 체크 시 목록이 전부 "미등록 상품"** 으로 나오는 잔여 버그. 원인=조회 시 서버로 분류값을 넘기면 RETRIEVE의 `LEFT JOIN goods … ON … gdmr_id=선택값` 이 **선택 분류 밖 상품명을 그 시점에 NULL('미등록')로 잘라서** 내려줌 → 프론트 제외필터가 남기는 게 이미 이름 잘린 미등록 행뿐. 포함(체크 해제)은 선택 분류만 남겨 정상이었지만, 제외 모드는 실제 상품명이 없어 불가능. 해결=`doSearch`의 **탭1·탭5 조회에서 서버로 분류 파라미터를 넘기지 않음**(`{ ...base }`만 전달, 라우터 기본값 `''` → ON절 필터 무효화 → goods 완전조인 → 모든 상품이 실제 이름·분류로 내려옴). 분류 필터는 100% 프론트(`tab1Filtered`/`tab5Filtered`)에서 처리하므로 포함·제외 모두 정상. 서버는 LEFT JOIN이라 행 수는 동일(성능 영향 없음). 탭2·탭4는 서버 필터가 유효 의미라 그대로 `classParams` 전달 유지.

### [2026-07-08.01] 상품조회(SttBsnGd) 탭1·탭5 — 상단 분류 선택 시 "미등록 상품" 다량 노출 수정 (PB ue_filter 반영)
- **파일**: `frontend/src/SttBsnGd.jsx`
- **내용**: 상품 분석(탭1)에서 상단 대/중/소 분류를 선택하면 목록이 **거의 전부 "미등록 상품"** 으로 표시되는 문제. 원인=RETRIEVE SQL(`d_stt_bsn_gd.srd`)이 분류 조건을 `LEFT OUTER JOIN goods … ON … gdmr_id=…` 처럼 **ON절**에 두어, 선택 분류 밖 판매상품도 `gd_nm=NULL→'미등록 상품'`(gdmr_id='')으로 함께 내려옴. PB 원본은 조회 후 `w_stt_bsn_gd.srw`의 **`ue_filter()`** 이벤트에서 `SetFilter("gdmr_id='X'")` 로 이 미등록 행을 걸러냈으나, React 변환 시 **RETRIEVE만 이식되고 클라이언트 필터가 누락**됨. 해결=조회 시점의 분류값을 `appliedClass` 스냅샷으로 보관하고, `tab1Filtered`에서 선택 대/중/소 각 레벨을 AND로 포함 필터(=PB 기본). 미사용 상태였던 **`tab1ClassExcl`("선택 분류 제외" 체크=PB `cbx_2`)** 도 함께 배선 → 체크 시 `<>`(제외) 필터로 동작. 동일 패턴(ON절 분류필터)인 **세트상품 분석(탭5)** 도 `tab5Filtered`(포함 전용) 신설로 수정. 탭4·탭2 매장별은 이미 백엔드 WHERE절로 필터되어 정상.

### [2026-07-07.02] 선불카드 일괄등록 — 충전이력(prepaid_card_entry) ppce_amt를 가용금액으로 변경
- **파일**: `backend/etcRtv/PrepaidCardRtv_db.py`
- **내용**: 선불카드 신규 일괄등록(`insert_prepaid_cards`) 시 함께 생성하는 충전이력 1행(`ppce_st='S'`, 이관)의 `ppce_amt`에 **총충전금액(add_amt)** 이 들어가고 있었음. 이관 시점의 **실제 잔액**을 기록하도록 `ppce_amt`를 **가용금액(avb_amt)** 으로 변경. 나머지(`ppce_crg_cash_amt`=충전액, `ppce_add_amt`/`ppce_use_amt`/`ppce_avb_amt`=마스터 총액과 동일)는 그대로 유지. INSERT 위 주석도 실제 매핑에 맞게 보강.

### [2026-07-07.01] 카드사별 분석(SttBsnCrgCard) 선불카드 구매 — 결제금액을 카드충전액으로 변경
- **파일**: `backend/business/stt_bsn_crg_card_db.py`
- **내용**: 선불카드 구매 상세의 `결제 금액`(그리드 `bc_amt`) 컬럼이 선불카드 **전체 충전금액** `ppce_amt`로 매핑되어 있었으나, 본 화면은 카드사별(매입/승인) 분석이므로 카드로 결제된 금액만 표시해야 함. `prepaid_card_entry`의 **카드 충전분** `ppce_crg_card_amt AS bc_amt`로 변경. 적용 위치 3곳: `fetch_tab1_ppc`(선불카드 구매 라디오 — tab2/tab3 ppc가 이 함수에 위임), `fetch_tab2_all`·`fetch_tab3_all`의 선불카드 UNION 브랜치(전체 라디오에서도 동일 레코드가 같은 금액으로 보이도록 일관 처리). `ppce_amt`는 현금+카드+온라인 합계, `ppce_crg_card_amt`는 카드 부분(PrepaidCardRtv 컬럼 매핑 근거).

## 2026-07-06

### [2026-07-06.16] InfoTip 툴팁 — KPI 아래 리포트(fadeUp 애니메이션) 툴팁이 안 뜨는 문제 (Portal 처리)
- **파일**: `frontend/src/InfoTip.jsx`
- **내용**: [.14] 이후에도 **KPI 카드 아래 리포트 섹션들의 `?` 툴팁이 hover해도 안 나오고 위치가 이상**한 증상. 원인=해당 리포트 카드들이 `animation:'fadeUp ... both'`를 사용하는데, fadeUp의 `to`가 `transform:translateY(0)`(=**non-none transform**, `fill-mode:both`로 유지)이라 그 카드가 **`position:fixed`의 containing block**이 됨 → 툴팁의 뷰포트 좌표(`top/left`)가 뷰포트가 아닌 **카드 기준**으로 해석되어 화면 밖으로 밀림. KPI 카드 그리드는 애니메이션이 없어 정상 동작했던 것. 해결=공용 `InfoTip`의 툴팁 `<div>`를 **`createPortal(..., document.body)`** 로 렌더(= `DataGrid.jsx`의 커스텀 드롭다운과 동일 기법). body는 어떤 transform 조상에도 속하지 않아 fixed가 항상 뷰포트 기준으로 배치됨. 컴포넌트 상단 주석에 이유 명시.

### [2026-07-06.15] 본사 대시보드 비교 파이 — 금액 범례 추가(PC) + 0원 항목 범례 제외(PC·모바일)
- **파일**: `frontend/src/DashboardHQ.jsx`, `mobile-frontend/src/DashboardHQMobile.jsx`
- **내용**: PC 본사 대시보드의 3번째 파이(지사/브랜드/결제수단)는 범례가 없어 소액·0원 수단이 라벨 임계값(3% 미만은 라벨 숨김)에 걸려 안 보였음("현금이 안 보인다" 문의). 매장 대시보드와 동일한 금액 범례(`dash-pay-legend` CSS 재사용)를 파이 아래에 추가(수단명·금액·비율%). PC·모바일 모두 **범례는 0원 항목 제외**(`filter(d => d.amt > 0)`) — 색상은 각 항목의 `d.color`를 쓰므로 필터 후에도 매핑 유지. `branchTotal`로 비율 산출.

### [2026-07-06.14] InfoTip 툴팁 화면 밖 이탈 수정 — 로컬 복제본 제거 + 공용 컴포넌트 강화
- **파일**: `frontend/src/InfoTip.jsx`, `frontend/src/AbcMenuReport.jsx`, `frontend/src/DashboardShop.jsx`
- **내용**: ABC분석(파레토 법칙) 리포트의 **타이틀 InfoTip 툴팁이 화면 위로 벗어나는** 문제. 원인=`AbcMenuReport.jsx`·`DashboardShop.jsx`가 공용 `InfoTip.jsx`를 안 쓰고 **오래된 로컬 복제본**을 각자 정의 — 이 복제본은 툴팁을 항상 위(`translate(-50%,-100%)`, `top:rect.top-8`)로만 띄우고 **위/아래 flip·좌우 clamp가 없어** 화면 상단·좌우 끝의 `?`는 툴팁이 뷰포트 밖으로 나감. CLAUDE.md §4(공용 모듈 우선)에 따라 두 파일의 로컬 `InfoTip`+`parseRichText`/`parseInline` 복제본을 삭제하고 `import InfoTip from './InfoTip'`로 통일(미사용 `useRef` import도 정리). 겸사겸사 공용 `InfoTip.jsx`도 보강: ① 계산만 하고 미적용이던 `maxH`를 `maxHeight`+`overflowY:auto`로 실제 적용(긴 툴팁 세로 넘침 방지) ② 좌우 clamp를 하드코딩 `150`이 아닌 **툴팁 실제 반너비(customWidth/2) 기준**으로 변경. 이로써 공용 InfoTip을 쓰는 25개 화면 전부 flip+clamp+스크롤 혜택.
- **파일**: `backend/dashboard_db.py`, `frontend/src/DashboardHQ.jsx`, `frontend/src/DashboardShop.jsx`, `mobile-frontend/src/DashboardHQMobile.jsx`, `mobile-frontend/src/DashboardShopMobile.jsx`
- **내용**: 결제수단 비중 파이의 `sb_pnt_amt`(=`today_pnt`) 항목을 매장 대시보드(PC·모바일)가 "포인트"로 표기했으나, `sb_pnt_amt`는 조회 화면(BsnMst*)들과 동일하게 **간편결제**가 맞음(별개 컬럼 `sb_cs_pnt_amt`가 '고객포인트'). 결제수단 파이 관련 5곳(HQ 신규 파이 백엔드 라벨·PC/모바일 `PAY_COLOR` 키·모바일 툴팁 문구·매장 대시보드 PC/모바일 name·매장 PC InfoTip 색상범례)을 '간편결제'로 통일. `PAY_COLOR` 매핑 키도 함께 변경해 색상 정상 유지.

### [2026-07-06.12] 메인 대시보드(본사) — 지사 미사용 브랜드는 '지사별 매출' 대신 '결제수단 비중' 표시
- **파일**: `backend/dashboard_db.py`, `backend/dashboard_router.py`, `frontend/src/DashboardHQ.jsx`, `mobile-frontend/src/DashboardHQMobile.jsx`
- **내용**: 세 번째 파이 패널이 브랜드 로그인 시 무조건 **지사별 매출 비교**로 나와, 지사를 안 쓰는 본사/브랜드는 모든 매장 `b_id`가 비어 'N/A' 한 조각짜리 무의미한 차트가 됨. 지사 사용 여부는 이미 `headquarters.branch_yn`(세션·`user`에 존재)으로 관리되므로 이를 재사용해 패널 모드를 분기.
  - **백엔드**: `fetch_dash_hq_payment_mix()` 신규(금일 `stt_bsn_mst`의 현금/카드/상품권/포인트/온라인 합계 → 파이용 `[{name,amt}]`, 0원 수단 제외). 라우터에 `_pick_compare(session)` 헬퍼 추가 — `s_id` 없음→brand, `s_id`+`branch_yn='Y'`→branch, `s_id`+지사 미사용→payment. `/hq/charts`·`/hq` 응답의 `branch` 키를 `{mode, rows}` 객체로 변경(모드에 따라 지사/브랜드/결제수단 rows).
  - **프론트(PC·모바일)**: 새 `{mode, rows}` 응답을 해석해 mode='payment'면 '결제수단 비중' 파이(매장 대시보드 `PAY_COLORS`와 동일 색)로 표시, 아니면 기존 지사/브랜드 파이. 과거 배열 응답(캐시 잔존분)도 `Array.isArray` 하위호환 처리. PC 스켈레톤 제목도 `branch_yn`으로 미리 분기.

### [2026-07-06.11] 장바구니/교차구매 분석 — '총 구매횟수'(기준상품 A 거래건수) 열 추가
- **파일**: `backend/crm/market_basket_db.py`, `frontend/src/MarketBasket.jsx`
- **내용**: '함께 잘 팔리는 조합' 표에 왼쪽 기준상품(A)의 **총 구매(거래) 횟수** 열 추가 요청. 백엔드 `fetch_basket` 규칙 dict에 `lhs_tx`(= 기준상품 거래출현수 `tx_map[lhs]`) 추가 — 이미 popular에서 계산된 값이라 추가 쿼리 없음. 프론트 RULE_COLS에 `총 구매횟수`(type:num) 열을 `함께 산 횟수` 앞에 배치(총 → 그중 함께 → 확률 순으로 읽힘). `함께 살 확률 = 함께 산 횟수 ÷ 총 구매횟수` 관계가 표에 그대로 드러남. 카드 툴팁에 열 설명 추가, 컬럼 폭 소폭 조정.

### [2026-07-06.10] 장바구니/교차구매 분석 — 함께 살 확률·추천 강도 열 정렬 버그 수정
- **파일**: `frontend/src/MarketBasket.jsx`
- **내용**: `함께 살 확률`·`추천 강도` 열 제목 클릭 시 정렬 순서가 뒤죽박죽이던 문제. 원인=[.07]에서 두 열을 `type:'num'`에서 빼고 `format`만 지정 → DataGrid가 `type:'num'`이 아닌 열을 **문자열로 정렬**([DataGrid.jsx:485])하여 "8%">"57%"처럼 뒤집힘. 두 열에 `type:'num'` 복원(표시는 `format`이 우선하므로 %·별점 유지, `noSum:true`로 합계 제외). 부수효과로 두 열은 우측 정렬됨(숫자 열 표준).

### [2026-07-06.09] 장바구니/교차구매 분석 — 옵션상품 제외 옵션 + 기본체크 + 인기상품 왼쪽 정렬
- **파일**: `frontend/src/MarketBasket.jsx`, `backend/crm/market_basket_router.py`, `backend/crm/market_basket_db.py`
- **내용**: 사용자 요청 3건 반영.
  - ① **옵션상품 제외 체크박스 추가**: `gd_opt_yn='Y'`(옵션하위 상품, 예 'L 사이즈업')를 분석에서 제외. 백엔드 `fetch_basket(exclude_opt=True)` → 빈출 TOP-N(popular) 쿼리의 goods 조인에 `ISNULL(g.gd_opt_yn,'N')<>'Y'` WHERE 추가. popular의 `top_ids`가 상품쌍 쿼리로 전파되므로 옵션 상품이 쌍에서도 자동 제외(추가 파라미터·조인 불필요). 라우터 `exclude_opt: bool = Query(True)`.
  - ② **두 옵션 기본값 체크**: `excludeZero`·`excludeOpt` 초기 state `true`, 라우터 `exclude_zero`/`exclude_opt` 기본값도 `True`.
  - ③ **연관규칙 방향 규칙 변경**: 기존 '신뢰도 높은 방향(=덜 팔리는 상품이 왼쪽)' → **더 많이 팔리는(대중) 상품을 왼쪽(기준)에** 두도록 변경(`ta>tb` 우선, 동률 시 신뢰도). "인기상품 → 곁들임"으로 읽혀 표가 직관적. 신뢰도(함께 살 확률)는 '기준(왼쪽) 산 고객 중 오른쪽도 산 비율'로 의미 유지. 향상도(★)·정렬은 불변.

### [2026-07-06.08] 상품 이미지 등록 — 우측 미리보기에 등록일시·수정일시·변환파일명 표시
- **파일**: `frontend/src/GoodsImageCret.jsx`
- **내용**: 우측 이미지 미리보기 하단 정보(원본파일명·크기) 아래에 **등록일시(cret_dt)**·**수정일시(mod_dt)**·**변환파일명(server_file_nm)** 추가. 백엔드 `fetch_image_info`가 이미 세 값을 반환 중이라 프론트 표시만 추가(백엔드 변경 없음). `fmtDateTime` 헬퍼로 `2026-06-26T09:14:46.x` → `2026-06-26 09:14:46` 변환. 각 값 존재 시에만 노출, 변환파일명은 `wordBreak:'break-all'`로 줄바꿈 처리.

### [2026-07-06.07] 장바구니/교차구매 분석 — 초보자용 대시보드로 재구성(전문용어 제거)
- **파일**: `frontend/src/MarketBasket.jsx`
- **내용**: 지지도·신뢰도·향상도 등 전문지표가 많아 "한눈에 파악하기 어렵다"는 피드백 반영. ① 타이틀 `🧺 함께 잘 팔리는 상품 찾기`로 변경 + 한 줄 사용안내(왼쪽=많이 팔리는 상품/오른쪽=함께 사면 좋은 조합) 추가. ② **💡 추천 배너 신설** — `동시구매×향상도` 균형점수 상위 3개 조합을 "**A** 산 고객 **17%**가 **B**도 구매 → 세트로 묶거나 나란히 진열" 자연어 문장으로 제시. ③ 연관규칙 표 컬럼을 쉬운 말로: `이 상품을 사면`/`함께 삽니다(→표시)`/`함께 산 횟수`/`함께 살 확률(%)`/`추천 강도(★★★)`. **지지도 컬럼 제거**(항상 0%라 혼란), 향상도→별점(`strengthStars`, lift≥4=★★★/≥2=★★☆/그외=★☆☆), 기본 정렬을 `함께 산 횟수` 내림차순(열 제목 클릭으로 변경 가능). ④ KPI 라벨을 `살펴본 영수증`/`인기 상품`/`발견한 조합`/`최고 궁합(★+배수)`로 변경하고 툴팁을 초보자 문장으로 재작성. 백엔드/데이터 구조 변경 없음(프론트 표시·정렬만). 미사용 `fmtPct` import 정리.

### [2026-07-06.06] 고객 360 프로필 — 거래·포인트 이력에 수동 적립내역이 안 나오던 버그 수정
- **파일**: `backend/crm/customer_profile_db.py`
- **내용**: `CustomerProfile360` 거래·포인트 이력에서 **수동 적립(cse_input_st='M')·일괄적립 등 브랜드단위 조정분**이 조회되지 않던 문제. 원인=이력 쿼리가 날짜를 `cse_bsn_dt`(POS 영수증 일시)로 필터/정렬하는데, 수동 적립분은 영수증이 없어 `cse_bsn_dt`가 **NULL** → 날짜 반열림구간에서 통째로 탈락(입력구분 필터 `IN('O','M')`은 이미 M 포함이라 그대로였음). `customer_entry`에는 항상 채워지는 거래일 `bsn_dt`가 있으므로(CustomerVisit이 사용) 필터·정렬·표시(`일시`)를 `COALESCE(cse_bsn_dt, bsn_dt)`로 통일 → 판매 건은 기존과 동일, 수동 적립분은 `bsn_dt` 기준으로 노출. 매장명도 `cse_shop_id` NULL 시 `shop_id` 폴백. 방문일수(`visit_days`)는 실제 구매(구매액≠0) 건만 카운트하도록 보정해 수동 적립(구매액 0)이 방문일수를 부풀리지 않게 함.

### [2026-07-06.05] 장바구니/교차구매 분석 — 상단 '0원상품 제외' 옵션 추가
- **파일**: `frontend/src/MarketBasket.jsx`, `backend/crm/market_basket_router.py`, `backend/crm/market_basket_db.py`
- **내용**: 툴바 2열(최소 동시구매 옆)에 `0원상품 제외` 체크박스 추가. 체크 시 증정·서비스 등 **단가가 0원(`BG_UC = 0`)인 상품 라인**을 분석에서 제외하여 연관규칙·빈출상품 결과를 정제. 백엔드 `fetch_basket`에 `exclude_zero` 파라미터 추가 → 총 거래수/빈출TOP-N/상품쌍 3개 쿼리 공통으로 `AND BG_UC > 0` 필터 적용(체크 시에만). 라우터에 `exclude_zero: bool = Query(False)` 추가. 프론트는 `excludeZero` state + `doSearch` 의존성 반영.

### [2026-07-06.04] 고객 360 프로필 — KPI 툴팁을 고객 친화적 마크업으로 교체(DB 컬럼명 제거)
- **파일**: `frontend/src/CustomerProfile360.jsx`
- **내용**: 우측 KPI 5개(누적 매출/누적 방문/가용 포인트/선불·외상 잔액/기간 구매)의 InfoTip 툴팁이 `cs_bsn_amt`, `cs_vst_cnt` 등 **DB 컬럼명을 그대로 노출**하고 있었음. 고객이 보는 화면이라 컬럼명은 의미가 없으므로 제거하고, `[헤더]`/`**볼드**`/`{#색상}...{/}` 리치 마크업으로 각 지표의 의미를 쉬운 설명으로 재작성.

### [2026-07-06.03] 상품 PLU 관리 — 1024×768 POS에서 하단 액션바(공백생성/삭제/화살표) 잘림 수정
- **파일**: `frontend/src/GoodsEasyCret.css`, `frontend/src/GoodsEasyCret.jsx`
- **내용**: 액션바가 `.plu-grid-middle`(overflow:hidden) 안에서 고정높이(335~435px) 그리드 아래에 위치 → 화면이 짧으면 그리드가 공간을 다 차지하고 액션바가 overflow로 잘리던 문제. `.plu-grid-area`를 `flex-shrink:0; overflow:hidden` → `flex:1 1 auto; min-height:0; overflow-y:auto`로 변경하여, 남는 높이를 그리드가 차지하고 넘칠 때만 그리드 내부에서 스크롤 → **액션바는 항상 바닥에 고정 표시**. POS 픽셀 그리드 크기는 유지. 추가로 최상단 `소분류` 섹션 타이틀(`.plu-section-title`)을 제거해 수직 공간 ~17px 확보.

### [2026-07-06.02] 고객 360 프로필 — 헤더 분류코드를 분류명으로 표시
- **파일**: `frontend/src/CustomerProfile360.jsx`, `backend/crm/customer_profile_db.py`
- **내용**: 우측 상세 카드 상단 전화번호 앞 파란 배지가 고객 분류코드(`csmr_id`)만 표시하던 것을 분류명(`csmr_nm`)으로 변경. `fetch_profile`에 `customer_minor`(h_id, s_id, csmr_id → csmr_nm) LEFT JOIN 추가하여 `csmr_nm` 반환. 프론트는 `csmr_nm || csmr_id`로 폴백 표시.

### [2026-07-06.01] 고객 360 프로필 — 기간 기본값 최근 3개월로 변경
- **파일**: `frontend/src/CustomerProfile360.jsx`, `frontend/src/DateRangePicker.jsx`
- **내용**: 기간 기본값이 오늘~오늘(`getDefaultDates`)이던 것을 최근 3개월로 변경. `DateRangePicker.jsx`에 기존 '최근3개월' 프리셋과 동일 로직의 `getRecent3Months()` 헬퍼를 export로 추가하고, CustomerProfile360 초기 `dates` state에 적용.

## 2026-07-01

### [2026-07-01.08] 상품 PLU 관리 — 가상분류 공백생성이 엉뚱한 상품 참조하던 버그 수정
- **파일**: `backend/master_data/goods_easy_cret_db.py`
- **내용**: 가상분류에서 '공백생성' 시 `fetch_spacer_goods`가 `SELECT TOP 1 ... WHERE gd_dp_spc_yn='Y'`를 **ORDER BY 없이** 조회 → 공백상품이 300건 이상인 매장에서 물리적 첫 행(실제상품 '블랙슈가라떼', gd_id 'G'로 시작)을 임의로 물어와 공백으로 참조하던 문제.
  - **수정**: 조건에 `AND LEFT(gd_id,1)='S'`(시스템 자동생성 공백 SCCxxx만 대상, 실제 상품 gd_id 제외) 추가 + `ORDER BY ISNULL(mod_dt, cret_dt) DESC`로 가장 최근 생성/수정 공백 1건을 결정적으로 선택. TOP 1 유지.

### [2026-07-01.07] 상품 PLU 관리 — 선택상품 아래 상품ID 표시
- **파일**: `frontend/src/GoodsEasyCret.jsx`
- **내용**: 좌측 PLU 그리드에서 상품 클릭 시 우측 설정 패널 '속성 적용' 섹션의 '선택상품' 이름 아래에 **상품ID(`gd_id`)** 행을 추가 표시. gd_id가 빈 값(신규 공백 등)이면 `-`로 표기.

### [2026-07-01.06] 고객 360 프로필 — 거래·포인트 이력 '매장' 컬럼 ID→명칭 표시
- **파일**: `backend/crm/customer_profile_db.py`, `frontend/src/CustomerProfile360.jsx`
- **내용**: 잔여P 옆 '매장' 컬럼이 매장 ID(`cse_shop_id`)로 노출되던 것을 매장 명칭으로 변경.
  - **백엔드**: entries 쿼리에 `LEFT JOIN shop s ON (h_id, s_id, shop_id=ce.cse_shop_id)` 추가, `ISNULL(s.shop_nm, ce.cse_shop_id) AS cse_shop_nm` 반환(매장 미매칭·'ALL' 조정행은 id로 폴백). `customer_visit_db`의 shop 조인 패턴과 동일, WITH(NOLOCK).
  - **프론트**: `ENTRY_COLUMNS`의 매장 컬럼 key를 `cse_shop_id`→`cse_shop_nm`으로 교체, 명칭 길이 감안 width 80→120.

### [2026-07-01.05] 고객 360 프로필 — 거래·포인트 이력/구매상품 조회 안됨 수정 (등록매장 과잉 필터 제거)
- **파일**: `backend/crm/customer_profile_db.py`
- **내용**: `CustomerProfile360`에서 거래·포인트 이력(customer_entry)·구매상품(bsn_gd/bsn_mst) 두 탭이 0건으로 나오던 버그 수정.
  - **원인**: `fetch_360_detail`이 이력·상품을 **등록매장(`cust.shop_id`)** 으로 필터(`ce.shop_id = ?`, `m.shop_id = ?`)했음. 그러나 `cs_id`는 **h_id 단위 유일**하게 채번(`customer_cret_db` 채번 로직)되고, `customer_entry`/`bsn_mst`의 `shop_id`는 **거래(방문) 매장**이라 고객 등록매장과 다를 수 있음. `customer_visit_db`가 customer_entry를 `(h_id, cs_id)`로만 조인하는 것과 동일한 이유. 등록매장 외 매장에서 거래한 고객은 전부 누락 → 프로필 KPI(마스터 롤업)는 정상인데 탭만 빈 상태.
  - **수정1**: entries·goods_top 쿼리의 `shop_id` 필터 제거 → `(h_id, s_id, cs_id)`로 고객 전체(다매장) 이력 조회. goods의 goods 마스터 조인은 거래행 자신의 `d.shop_id` 사용이라 변경 없음. (`fetch_360_detail`의 `shop_id` 인자는 시그니처 호환용 유지, 필터 미사용)
  - **수정2**: `cse_bsn_dt`는 **datetime**(receipt_db의 `CONVERT(date, CSE_bsn_dt)` 근거)이라 `BETWEEN ? AND to_dt`가 종료일 당일 주간 거래를 잘라냄 → `ce.cse_bsn_dt >= ? AND < DATEADD(DAY,1,?)` 반열림구간으로 교체(SARGable, 당일 포함). goods의 `bsn_mst.bsn_dt`는 date라 BETWEEN 유지.
  - **참고**: bsn_mst를 `cs_id`(shop_id 없이)로 조회하므로 `cs_id` 인덱스 유무 점검 권장(대량 테이블 스캔 방지).

### [2026-07-01.04] 일 매출 통합현황 — 간편결제(bsn_crg.bc_st='P') 반영: 좌측 그리드 컬럼 + 우측 영수증
- **파일**: `frontend/src/BmBgBcBdDay.jsx`, `backend/business/bm_bg_bc_bd_day_db.py`, `backend/business/receipt_db.py`
- **내용**: `bsn_crg.bc_st='P'`가 **간편결제**임을 화면에 반영(사용자 지시 + 메모리 `stt-bsn-crg-payment-codes`·참조 `stt_bsn_crg_card_db`의 `WHEN bc_st='P' THEN '간편결제'`와 일치).
  - **좌측 그리드**: `b_pnt_amt`를 **간편결제** 컬럼으로 분리 추가(선불카드 우측). 기존 `b_etc_amt`(선불카드) 합계식이 `b_pnt_amt`를 포함하고 있어 **이중 계상**되던 것을 합계에서 제외(`b_vcr_amt + b_tick_amt + b_oln_amt + b_etc_amt`). `bm_bg_bc_bd_day_db`에 `b_pnt_amt` 단독 SELECT 추가.
  - **우측 영수증**(`receipt_db._fetch_payments`): `bc_st='P'` 분기를 기존 `충전포인트/한국선불카드`(kd_st 분기)에서 **간편결제**로 통일. 명칭은 `acq_nm` → 없으면 `isu_nm` → `bc_otd_nm` 순 fallback으로 `간편결제(명칭)` 표기. 결제정보로 `승인번호(bc_apv_nb)`·마스킹 `카드번호(bc_card_nb)` 표시. SELECT에 `isu_nm` 추가.
- **파일**: `backend/etcRtv/PrepaidCardRtv_db.py`, `frontend/src/PrepaidCardRtv.jsx`
- **내용**: 선불카드 등록(`doSaveCret` → `/api/etcRtv/prepaidCard/cardCret`)에서 5,709건에도 504 발생. customer(5만9천건)보다 적은데 막힌 원인은 **행마다 중복체크 SELECT + INSERT 2건(prepaid_card + prepaid_card_entry) = 요청당 ~1.7만 왕복**을 단일 트랜잭션으로 처리했기 때문([2026-07-01.02]와 동일한 단일요청·단일트랜잭션 구조 + 행별 SELECT 부담).
  - **백엔드**: 행별 중복체크 `SELECT 1 ... WHERE ppc_no=?`(요청당 수천 회)를 **1회 일괄 조회**(`_existing_ppc_nos`: 들어온 카드번호를 `IN (...)` 1000개씩 끊어 조회 → set)로 대체하고 Python set으로 중복 판정(기존 `shop_map` 프리로드와 동일 패턴). 청크 내부 중복은 `seen` set으로 차단. `SAVE_BATCH=1000` 배치 커밋 추가(`in_batch` 카운터). `executemany` 미사용(레거시 드라이버 바인딩 버그) — 행별 execute 유지.
  - **프론트**: `doSaveCret`을 1,000건씩 청크로 잘라 **순차 전송**(`apiFetchRaw` + 공유 AbortController). `inserted`·`inserted_nos`·`errors` 누적, 성공 카드만 그리드에서 제거(실패/스킵분 잔존 → 재시도). 진행률 표시(`등록 중... 3,000 / 5,709건`) — `LoadingOverlay`에 `message` 전달(기존엔 `show`만 넘겨 메시지 미표시였음, boolean 조회 케이스는 '조회 중...' 유지).
  - **청크 간 중복 정합성**: 순차 전송 + 배치 커밋이라 다음 청크의 `_existing_ppc_nos`가 앞 청크의 커밋된 카드를 반영 → 청크 간 중복도 차단.
  - 참고: 백엔드 errors의 `N행`은 청크 내 상대 행번호지만 메시지에 카드번호가 포함돼 식별 가능.

### [2026-07-01.02] 고객 일괄등록 — 배치 커밋 + 프론트 청크 전송 (대량 504·전체롤백 방지)
- **파일**: `backend/master_data/customer_cret_db.py`, `frontend/src/CustomerCret.jsx`
- **내용**: 5만+ 건을 HTTP 1요청·단일 트랜잭션으로 INSERT하던 구조([2026-07-01.01] 분석)를 개선.
  - **백엔드(#1)**: `save_customers`에 `SAVE_BATCH=1000` 배치 커밋 추가(`in_batch` 카운터 → 1,000건마다 `conn.commit()` + 마지막 잔여분 commit). 단일 거대 트랜잭션을 쪼개 ① 504 후에도 부분 저장 보존 ② 막판 실패 전체 롤백 방지 ③ 트랜잭션 로그·락 점유 최소화. **`executemany`/`fast_executemany`는 운영 레거시 'SQL Server' 드라이버 + pyodbc 5.x 바인딩 버그(`goods_cret_db._exec_nvarchar_safe` 주석 참고) 때문에 미사용** — 행별 execute + 배치 commit로 동일 목적 달성(드라이버 안전).
  - **프론트(#2)**: `doSaveBulk`를 1,000건씩 청크로 잘라 **순차 전송**(`apiFetchRaw` await 루프, 공유 AbortController). 청크마다 별도 트랜잭션이라 앞 청크는 즉시 확정 저장. LoadingOverlay에 진행률 표시(`저장 중... 3,000 / 59,686건`). 중간 실패 시 `savedCount`·중단 위치 안내 + **실패 청크부터 `bulkData`에 남겨 재시도 가능**(`setBulkData(rows.slice(stopIdx))`), 앞 청크는 유지. `numFmt` import 추가.
  - **채번 정합성**: 청크는 순차 전송 + 배치 커밋이라, 다음 청크의 `_fetch_max_cs_num`이 앞 청크의 커밋된 cs_id를 반영 → 자동채번(cs_id 빈 값) 시에도 청크 간 충돌 없음.
  - (선택, 미적용) 해당 엔드포인트 Nginx `proxy_read_timeout` 상향은 청크 전송으로 불필요해짐.

### [2026-07-01.01] 고객 일괄등록 저장 504(타임아웃) 수정 — cs_id 채번 반복 풀스캔 제거
- **파일**: `backend/master_data/customer_cret_db.py`
- **내용**: 고객 일괄등록(`doSaveBulk`) 저장 시 `등록 오류: HTTP 504` 발생. 원인은 `_gen_next_cs_id`가 **신규 행마다** 호출되고, 쿼리가 `LEFT(cs_id,1)`·`SUBSTRING(cs_id,2,5)`로 비SARGable이라 호출마다 `customer`(h_id 단위) **풀스캔**을 반복 → 행 수가 많으면 Nginx proxy 타임아웃(~60s) 초과.
  - `_gen_next_cs_id`(행별 호출)를 `_fetch_max_cs_num`(현재 MAX 순번 반환)으로 교체하고, `save_customers`에서 **루프 전 1회만** 조회 후 Python에서 `+1` 증가시켜 채번(N회 스캔 → 1회).
  - 쿼리도 `cs_id LIKE 'C[0-9][0-9][0-9][0-9][0-9]'`로 변경(‘C’ prefix seek 가능, 6자리 고정폭 zero-pad라 문자열 MAX==숫자 MAX).
  - 단건 저장(`doSave`)도 동일 경로 사용 → 1회 조회로 동일 개선. 채번 한도(99999) 초과 시 `conn.rollback()` 후 ValueError(→400) 유지.
  - ⚠ **실제 INC 브랜드 5만 9천건 사고 분석 결과**: 그날 504는 위 채번 때문이 **아님**. 엑셀에 `cs_id`를 직접 넣어(8자리 숫자형, `C#####` 아님) 채번 경로를 안 탔고, 원인은 **5만+ 건을 HTTP 1요청·단일 트랜잭션으로 순차 INSERT**해 Nginx ~60s 타임아웃 초과. 백엔드는 화면 504와 무관하게 끝까지 INSERT 후 커밋 → `SELECT COUNT(*) WHERE h_id='INC'`(NOLOCK 없이) = 59,686 즉시 반환으로 **정상 커밋 확인**. (NOLOCK 조회는 미커밋 dirty read라 커밋 여부 판별 불가 → 검증은 반드시 NOLOCK 빼고.) 위 채번 수정은 "cs_id 비워 자동채번하는 경로"에 유효한 별개 개선.
  - 대량등록 구조 개선은 **[2026-07-01.02]** 에서 처리.

## 2026-06-30

### [2026-06-30.02] 상품권 조회(탭1) — vcr_nm NULL 시 bsn_crg.vcr_id 표시
- **파일**: `backend/etcRtv/BsnVoucherRtv_db.py`
- **내용**: 탭1(매장별 회수 내역) `vcr_nm` STUFF 서브쿼리에서 `voucher` 테이블에 매칭이 없으면(LEFT JOIN) `v2.vcr_nm`이 NULL이 되어 FOR XML 결과에서 누락됨. `ISNULL(v2.vcr_nm, CAST(c2.vcr_id AS NVARCHAR(50)))`로 fallback 처리하여 상품권명이 없을 경우 `bsn_crg.vcr_id`가 표시되도록 수정.

### [2026-06-30.01] 할인 등록 — 저장 시 DST_SYS_YN NOT NULL 오류 수정
- **파일**: `backend/master_data/discount_cret_db.py`
- **내용**: 할인 신규 INSERT 시 `discount.DST_SYS_YN`(NOT NULL) 컬럼을 누락하여 `열 'DST_SYS_YN'에 NULL 값을 삽입할 수 없습니다 (515)` 오류 발생. `save_discount_rows`의 INSERT 컬럼/VALUES에 `dst_sys_yn` 추가하여 **저장 시 무조건 'Y'** 로 채움. UPDATE에도 `dst_sys_yn='Y'`(리터럴) 추가해 수정 저장 시에도 동일하게 Y 유지.

## 2026-06-29

### [2026-06-29.06] 할인분류 등록 — 분배 기능 제거 (단일 그리드화)
- **파일**: `frontend/src/DiscountMinorCret.jsx`, `backend/master_data/discount_minor_cret_router.py`, `backend/master_data/discount_minor_cret_db.py`
- **내용**: 할인분류 등록 화면에는 다매장 분배가 불필요하다는 요청에 따라 분배 관련 일체 제거. 상단 매장 선택(특정매장/ALL) → 해당 매장에 저장하는 단순 등록 화면으로 정리.
  - **프론트**: 좌측 매장 선택 패널 전체 삭제(`shopData`/`shopPanelOpen`/`buildShopPanel`/`handleShopCell`/`toggleAllShops`/`doDistribute`), `flag`(분배) 컬럼·`SHOP_COLUMNS` 제거, 조회 시 `/shop-sel` 병렬 호출 제거(단일 `/list`), `COLUMNS` 상수화(매장선택 시 flag 필터링 useMemo 제거). 저장 대상 분기(`isShopSelected`: 특정매장/ALL)는 유지.
  - **백엔드**: 라우터 `/shop-sel`·`/distribute` 엔드포인트 및 `DistributeRequest` 제거, DB `fetch_shop_sel_list`·`distribute_to_shops`·`_upsert` 함수 제거, `fetch_list` SELECT의 `'N' AS flag` 제거. list/save/delete 3개 엔드포인트만 잔존. `py_compile` 통과.

### [2026-06-29.05] 상품 PLU 관리 — 속성 브러시(클릭 적용) + 설정 패널 재구성
- **파일**: `frontend/src/GoodsEasyCret.jsx`, `frontend/src/GoodsEasyCret.css`
- **내용**: PB `w_goods_easy_cret`(is_command/st_color_set 방식) 참고.
  - **PLU 속성 → 속성 브러시**: 우측에서 속성(바탕색/글자크기/굵기)을 먼저 고른 뒤 **좌측 상품을 클릭하면 그 속성이 적용**됨(`applyBrush`, grid onClick 변경). 활성 속성 라벨 강조 + 현재 적용 속성 표시. 선택 상품의 공백상품 토글은 유지.
  - **바탕색 추천 팔레트**: POS용 7색(`POS_COLORS`) 스와치 + 커스텀 color input + 기본(×, null=상위 상속) 버튼.
  - **PLU(가상)분류 추가**를 설정 패널 **맨 위**로 이동.
  - 설정 내 **3개 서브섹션**(가상분류 추가 / 소분류 설정 / 속성 적용) 헤더 우측에 **▼/▶ 접기 토글** 추가(`openSec`).
- **검증**: esbuild transform 통과.

### [2026-06-29.04] 상품 PLU 관리 — 우측 설정 패널 컴팩트화
- **파일**: `frontend/src/GoodsEasyCret.jsx`, `frontend/src/GoodsEasyCret.css`
- **내용**: 소분류 설정 영역을 6행→3행으로 압축(분류ID+유형 / 가로칸수+세로줄수 / 바탕색+글자색을 각각 한 행). 설정 패널 폭 280→220px, 행 라벨 min-width 70→56px. 두 컨트롤이 한 행에서 `flex:1`로 나뉘며 색상/줄수는 title 툴팁로 구분.
  - 좌우 넘침/스크롤바 방지: `.plu-settings-body`에 `overflow-x:hidden`(세로 auto일 때 가로가 auto로 계산되는 것 차단), `.plu-add-minor-row input`에 `min-width:0`+`box-sizing:border-box` → 'PLU 분류 추가'의 입력칸이 줄어 '추가' 버튼이 패널 밖으로 안 넘어감.

### [2026-06-29.03] 상품 PLU 관리 — 상품마스터 스크롤 후 선택오류 + 가상분류 설정저장/footer/글자크기 수정
- **파일**: `frontend/src/GoodsEasyCret.jsx`, `backend/master_data/goods_easy_cret_db.py`
- **① 상품마스터 선택 오류(원래 신고 건)**: 우측 상품마스터(DataGrid는 가상스크롤)에서 스크롤을 내린 뒤 상품을 클릭하면 **항상 맨 위 상품만** 선택됨. 원인: `handleMasterMouseDown`이 `tbody`의 DOM 행 위치(`rows.indexOf(tr)`)를 전체 목록 인덱스로 사용 → 가상스크롤로 보이는 행만 렌더되므로 스크롤 후 window-상대 인덱스가 맨 위 항목으로 매핑됨. 조치: 각 행에 `rowProps={(row)=>({'data-gd-id':row.gd_id})}`로 gd_id를 심고, mousedown에서 `tr.dataset.gdId`로 **직접 식별**(인덱스 매핑 제거).
  - ※ 직전에 PLU 그리드를 스크롤화했던 변경은 오신고(대상 화면이 PLU가 아니라 상품마스터)여서 **revert**, PLU 그리드는 원복.
- **② 가상분류 설정 저장 누락**: 색상 등을 바꾸고 상단 저장만 누르면 설정이 저장되지 않던 문제 → 상단 저장(`savePlu`)이 **소분류 설정(`postMinorSettings`)도 함께 저장**하도록 변경. 저장 버튼이 둘이라 헷갈리던 원인이라 설정 패널의 '소분류 설정 저장' 버튼은 **제거**하고 상단 저장으로 일원화(안내 문구만 표기). 백엔드 `save_minor_settings`에 **rowcount=0 가드** 추가(키/shop_id 불일치 시 조용히 성공처럼 보이는 것 방지).
- **③ 상품 화살표(GDTMR_FOOTER_YN) 토글 OFF 고정**: `fetch_minor_list`가 gdmr/gdtmr 모두 `gdmr_footer_yn`(별칭)으로 내려주는데 프론트가 flag별 키(`gdtmr_footer_yn`)로 읽어 항상 undefined→OFF였음. **통일 키 `gdmr_footer_yn`으로 읽기/쓰기** 수정. 상품 갯수로 강제 ON 하던 `needsPaging` useEffect 제거 → **오직 FOOTER_YN 컬럼으로 on/off 결정**.
- **④ 상품 글자크기 음수 저장**: `save_minor_settings`에서 글자크기를 `-abs(int(...))`로 저장(예: 9→-9). 화면 표시는 기존대로 `ABS`. (PB `ue_dw_validation`·`add_transform_minor`(-10)와 동일 규약)
- **검증**: esbuild transform / py_compile 통과.

### [2026-06-29.02] 상품 PLU 관리 — 가상분류도 바탕색·글자색·상품색상효과 수정 가능
- **파일**: `frontend/src/GoodsEasyCret.jsx`, `backend/master_data/goods_easy_cret_db.py`
- **내용**: 소분류 설정 패널에서 **가상분류(gdtmr)일 때 숨겨져 있던 바탕색/글자색 편집을 복원**하고(`!isTransform` 게이트 제거 → 일반·가상 공통 노출), **상품색상 효과(단색/투톤) 선택 컨트롤을 신규 추가**(일반·가상 공통).
  - PB `w_goods_transform_minor_cret_pop.srw`(PLU 분류 등록)·`w_goods_easy_cret`의 '상품색상 효과' 토글 근거. 가상분류 색상효과 코드: **단색=`'1'`, 투톤=`'0'`**(사용자 확인). 일반분류 투톤은 PB 원본대로 `''` 유지(둘 다 POS에서 `<>'1'` → 투톤 동일 동작).
  - 백엔드 `fetch_minor_list`: gdtmr 분기에서 하드코딩 `'' AS gdmr_dp_st` → `ISNULL(gtm.gdtmr_dp_st, '0')`로 실제 컬럼 반환. `save_minor_settings` gdtmr UPDATE에 `gdtmr_dp_st = ?` 추가(`settings.get('gdmr_dp_st', '0')`). gdmr 분기·저장 페이로드는 기존에 `gdmr_dp_st` 이미 처리 중이라 변경 없음.
  - 근거: `pb.export/d_goods_transform_minor_cret.srd`에 `gdtmr_dp_st`(values 단색1/이미지2/투톤0) 업데이트 컬럼 존재.

### [2026-06-29.01] 매장등록 — QR 오더 연동(찬다/큐브QR) admin 페이지 QR 추가
- **파일**: `frontend/src/ShopCret.jsx`, `frontend/package.json`
- **내용**: 연동 설정 QR 오더 그룹에 **운영자 admin 페이지 QR**을 신설. QR 오더 사용(`qr_order_yn='Y'`) ON일 때만 QR 토글/유형 라디오 아래에 인라인으로 노출되며, **QR 오더 유형(`shop_qr_type`)에 따라 절대 URL을 분기**해 인코딩한다.
  - 찬다(`CHANDA`) → `https://cd.cube-tech.co.kr/admin/login`, 큐브QR(`CUBEQR`) → `https://www.cube-tech.co.kr/qr-admin/login` (상수 `ADMIN_QR_URLS`). admin 페이지는 **로그인 시 매장이 자동 결정**되므로 URL에 매장 식별자/토큰을 붙이지 않는 고정 절대 URL.
  - QR 이미지 + URL 입력칸 + **[URL 복사]·[PNG 다운로드]·[열기↗]** 버튼 제공(사용자 선택: 인라인+복사/PNG). PNG 파일명 `admin_qr_{유형}_{shop_id}.png`. 라벨 옆 InfoTip로 동작 설명.
  - QR 생성 라이브러리가 없어(기존 `jsbarcode`는 1D 바코드 전용) **`qrcode@^1.5.4`** 의존성 추가. `import('qrcode')` **동적 import**로 로드해 미설치/로드 실패 시에도 화면이 깨지지 않고 'QR 라이브러리 미설치' 안내만 표시(`qrLibMissing`). `QRCode.toDataURL`로 dataURL 생성 후 `<img>` 표시·다운로드에 재사용.
  - 검증: esbuild transform 구문검사 통과, `npm install qrcode` 설치 완료.

### [2026-06-25.02] 일 매출현황(모바일) — 상단 결제수단 칩에 할인·미방출 추가 + 칩 클릭 필터
- **파일**: `mobile-frontend/src/DayBsnRtvMobile.jsx`
- **내용**: 합계 바 아래 결제수단 칩 영역(`paySumBar`)에 **할인(🏷️)·미방출(⚠️)** 칩을 추가하고, 모든 칩을 **클릭 시 해당 행만 필터**(다시 클릭 시 ALL 해제)되도록 변경.
  - 기존엔 칩이 표시 전용이고 필터는 필터패널의 결제수단 라디오로만 가능 → 칩 자체를 토글 필터로 전환. 중복·동기화 어긋남 방지를 위해 필터패널의 결제수단 라디오 행은 제거(취소포함/제외 라디오는 유지).
  - 필터 키 일반화: 결제수단(`b_{key}_amt>0`) + `dst`(할인=`b_dst_amt+b_gd_dst_amt>0`) + `pbs`(미방출=`b_pbs_tax_amt>0`). `matchFilter()` 헬퍼로 판정, `payFilter`가 결과에서 사라지면 ALL 리셋(`filterKeys` 의존).
  - 할인·미방출 칩은 값 있을 때만 노출, 빨강 톤 스타일(`paySumChipRed`/`paySumChipRedActive`) 추가. 할인 칩은 `-` 부호 표기.

### [2026-06-25.01] 직원 등록 — 좌측 그리드 키보드 이동 시 상세 동기화 + 사번 trim 저장
- **파일**: `frontend/src/DataGrid.jsx`, `frontend/src/SuserCret.jsx`, `backend/master_data/suser_cret_db.py`
- **내용**:
  - **키보드 이동 시 상세 화면 미변경 버그 수정**: DataGrid `handleGridKeyDown`이 방향키/Tab로 행이 바뀌어도 내부 `selectedRow`/`selectedCell`만 갱신하고 `onRowClick`을 호출하지 않아, 마스터-디테일 화면(SuserCret)의 부모 `selectedIdx`가 갱신되지 않음 → 상세 폼이 안 바뀜. 행이 바뀔 때(`nextRow !== row`) 클릭과 동일하게 `onRowClick?.(sortedData[nextRow], nextRow)` 호출하도록 수정(useCallback deps에 `onRowClick` 추가). 모든 마스터-디테일 화면에 공통 적용.
  - SuserCret이 DataGrid에 잘못된 prop명 `selectedRow`(무시됨)로 넘기던 것을 `selectedRowIndex`로 수정 → 조회 직후/키보드 이동 시 그리드 하이라이트도 선택 행과 동기화.
  - **사번 trim 저장**: 직원 저장 시 `if_id`(연동ID·사번)를 `(v('if_id') or '').strip()`으로 앞뒤 공백 제거 후 저장(`save_suser` INSERT/UPDATE 공통 바인딩).
- **검증**: `py_compile`(suser_cret_db) 통과.

## 2026-06-23

### [2026-06-23.03] 상품분류 등록 — 소분류 신규행 기본값 정비 (색상 3컬럼 NULL)
- **파일**: `frontend/src/GoodsKindCret.jsx`, `backend/master_data/goods_kind_cret_db.py`
- **내용**: 소분류 신규 생성 시 PB `w_goods_kind_cret` DataWindow 초기값을 그대로 반영하도록 기본값 정비. 특히 색상 컬럼 `gdmr_dp_color`·`gdmr_dp_color_fcs`·`gdmr_dp_color_text`(long)는 **0이 아닌 NULL**로 저장되어야 함(미지정=색상없음).
  - 프론트 `doNew()` 소분류 분기: `gdmr_dp_color: 0` → `null`, 누락돼 있던 `gdmr_dp_color_fcs`/`gdmr_dp_color_text`를 `null`로 명시 추가. 나머지 PB 초기값 정렬 — `gdmr_text_size: 10`, `gdmr_dp_aln: 'C'`, `gdmr_prs_yn: 'N'→'Y'`, `gdmr_wdt_row: 0→5`, `gdmr_hgt_row: 0→null`.
  - 백엔드 `_minor_bind`(save_minor)·`_upsert_minor`(분배 INSERT/UPDATE): 색상 3컬럼 바인딩을 `.get(..., 0)` → `_num_or_none(r.get(...))`로 변경. `_num_or_none` 헬퍼 신규(None·빈문자 → NULL). 프론트가 null을 보내거나 키가 없어도 0이 아닌 NULL로 INSERT/UPDATE.
- **검증**: `py_compile`(goods_kind_cret_db) 통과.

### [2026-06-23.02] 상품 엑셀 등록 — 저장 시 "본사 ID가 설정되지 않았습니다" 오류 수정
- **파일**: `frontend/src/GoodsExcelCret.jsx`, `backend/master_data/goods_excel_cret_router.py`
- **내용**: `/save` 엔드포인트가 `h_id`를 **세션에서만**(`_get_h_id`) 읽어, 세션에 h_id가 없는 **마스터 계정(CC/CC2/CCAK)** 저장 시 400 오류 발생. 같은 화면의 `existing-ids`는 프론트 Query(`filters.h_id`)로, 일반 `goods-cret/save`는 body로 h_id를 받는데 엑셀 save만 세션 의존이라 불일치. 프론트 `doSave` body에 `h_id: filters.h_id`(툴바 선택값) 추가, 백엔드 `ExcelSaveBody`에 `h_id` 필드 추가 후 `body.h_id 우선 → 세션 fallback`으로 변경. 브랜드 유효성 검증(`validate_s_id`)은 그대로 유지.
- **검증**: `py_compile`(router) 통과.

### [2026-06-23.01] 상품 엑셀 등록 — 추가 컬럼에 옵션사용/옵션하위/진동벨 추가
- **파일**: `frontend/src/GoodsExcelCret.jsx`
- **내용**: 엑셀 등록 양식의 **추가 컬럼(OPTIONAL_COLS)**에 `GD_OPT_ST`(옵션사용)·`GD_OPT_YN`(옵션하위)·`GD_PGR_YN`(진동벨사용) 3개 Y/N 컬럼 추가(재고관리 다음 위치, `align:'center'`, `desc:'Y / N'`). 백엔드 `goods_excel_cret_db.py`의 `ALLOWED`/`_apply_defaults`에 이미 세 컬럼이 포함되어 있어 INSERT/UPDATE 자동 반영(백엔드 무변경). 헤더 매핑(HEADER_MAP)·양식 다운로드는 활성 컬럼 기반 자동 처리.

## 2026-06-22

### [2026-06-22.09] 고객관리 권한 — cc_user.dpte_admin_yn='Y' 부여 경로 추가
- **파일**: `backend/common_shop_db.py`, `backend/main.py`, `backend/master_data/customer_cret_router.py`, `backend/crm/_crm_common.py`, `frontend/src/CustomerCret.jsx`
- **내용**: 일반 사용자라도 `cc_user.dpte_admin_yn = 'Y'`(CcUserCretRtv 화면 그리드 컬럼, 라벨은 '기안관리')면 **고객관리 권한 부여**(사용자 규정). 화면 접근(require_access)과 **원본 열람·편집(can_unmask)** 모두에 `dpte_admin_yn='Y'` 분기 추가 — 매장관리자(`shop_admin_yn='Y'`)와 동급 취급.
  - 세션: `fetch_cc_user_info` SELECT에 `ISNULL(dpte_admin_yn,'N')` 추가, `main.py` 로그인/서버선택 2곳 세션 병합 키 + `/me` 응답 user 객체에 `dpte_admin_yn` 노출.
  - 권한: `customer_cret_router._require_access/_can_unmask`, `crm/_crm_common.require_access/can_unmask` 4개 함수에 분기 추가(다른 CRM 화면은 백엔드 can_unmask 결과를 받아쓰므로 자동 반영). 프론트 `CustomerCret.canUnmask`에 `user?.dpte_admin_yn==='Y'` 추가.
- **검증**: `py_compile`(common_shop_db/main/customer_cret_router/_crm_common) 통과, `CustomerCret.jsx` esbuild 파싱 통과.

### [2026-06-22.08] 사용자 매뉴얼 — 「고객관리(CRM)」 장 추가 (스샷 없이)
- **파일**: `docs/manual/index.html`
- **내용**: 배포용 HTML 매뉴얼에 **13. 고객관리 (CRM)** 장 신규 추가(사이드바 nav + 본문). 9개 절: 13.1 고객 정보관리(목록/일괄등록 탭·마스킹·고객ID 자동채번·이관 누적값·엑셀 헤더 유지 경고), 13.2 고객 분류(등급) 등록, 13.3 고객 360 프로필, 13.4 고객 매출믹스 대시보드, 13.5 고객 방문분석, 13.6 고객 포인트 관리(소멸 임박), 13.7 고객 외상·선불 관리, 13.8 장바구니/교차구매 분석, 13.9 고객 쿠폰(마스터/발행/사용현황). 기존 FAQ를 13→**14**로 재번호, 버전 v1.3→**v1.4**. 사용자 요청대로 **스크린샷(figure.shot) 미포함**. 태그 밸런스 검증(h2 14, 모든 태그 open=close).

### [2026-06-22.07] 고객 일괄등록 — 매출/방문/가입일 이관 입력 + 고객ID 컬럼 추가
- **파일**: `frontend/src/CustomerCret.jsx`, `backend/master_data/customer_cret_db.py`
- **내용**: 타 POS → 자사 POS 이관 시 고객 실적/식별자 이관 필요. 일괄등록 그리드/엑셀/INSERT에 **총매출금액(cs_bsn_amt)·총방문횟수(cs_vst_cnt)·가입일자(cs_bsn_fm_dt)** 추가, 그리고 **가입매장↔고객명 사이에 고객ID(cs_id) 컬럼** 추가(비우면 백엔드 `_gen_next_cs_id`로 `C`+5자리 자동채번 — 기존 [2026-06-22.04] 포인트 이관과 동일 패턴).
  - 프론트: BULK_FIELDS에 cs_id(텍스트)·총매출금액/총방문횟수(num)·가입일자(date) 컬럼, `CUSTOMER_HEADER_MAP` 별칭(고객ID/회원ID/고객번호, 총매출금액/누적매출, 총방문횟수/방문수, 가입일자/가입일/등록일자), 엑셀 파싱(cs_id 문자열·매출/방문 `toNum`·가입일 `normalizeDate` 신규 헬퍼 — Date객체/엑셀일련번호/YYYYMMDD·구분자 문자열 → `YYYY-MM-DD`), 양식 헤더/샘플(고객ID는 빈칸=자동), `newBulkRow` 기본값(0/0/'').
  - 백엔드: `save_customers` **INSERT 에만** cs_bsn_amt·cs_vst_cnt 추가 + cs_bsn_fm_dt를 `ISNULL(?, GETDATE())`로 파라미터화(엑셀값 있으면 사용, 없으면 가입일=오늘). cs_id는 기존대로 행값 우선·없으면 자동채번. **UPDATE(기존 고객 수정)는 미변경** — 누적 실적·가입일 보존. INSERT 마커 37 = 파라미터 37 정렬 검증.
- **검증**: `py_compile`(db) 통과, `CustomerCret.jsx` esbuild 파싱 통과.

### [2026-06-22.06] 고객 분류 등록 화면 신규 개발 (PB w_customer_minor_cret 변환)
- **파일**: `backend/master_data/customer_minor_cret_db.py`, `backend/master_data/customer_minor_cret_router.py`, `backend/master_data/__init__.py`, `frontend/src/CustomerMinorCret.jsx`, `frontend/src/Mdi.jsx`, `docs/customer_minor_menu_insert.sql`
- **내용**: PB `w_customer_minor_cret`/`d_customer_minor_cret`(customer_minor 테이블)을 React+FastAPI로 변환한 **고객 분류 등록** 화면 신규 작성. 단일 그리드 CRUD(좌측 매장분배 패널 없음 — PB에 `dw_shop_sel` 미존재).
  - **백엔드**: `/api/customer-minor-cret` (list/bs-options/save/delete). PK=`(h_id,s_id,csmr_id)`(shop_id는 키 아님, 신규행 'ALL'). 자동채번 **`'C'+2자리`(C01~C99, 분류 100건 미만)** — 레거시 5자리 ID(C00001 등) 혼재 시에도 **숫자값 기준 MAX+1**로 채번해 충돌 없음(h_id 범위, PB `ue_dw_validation` 동일). 분류 ID는 **직접 입력도 가능**(신규 행만; 입력 시 중복검사 후 INSERT, 비우면 자동채번). 조회는 `h_id,s_id,live_yn`만(브랜드 전체, shop_id 필터 없음), `live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END`(전체조회 시 비활성 포함). 저장은 `_dirty` 행만 upsert(원본ID 없으면 INSERT+채번, 있으면 UPDATE). `if_id/info`는 화면 미편집이라 INSERT시 ''·UPDATE시 보존. INSERT 21·UPDATE 20 바인딩 정렬 검증.
  - **드롭다운**: `csmr_bs_id`(기본회원분류) = customer_minor 자기참조(`shop_id='ALL' AND live_yn='Y'`), PB `d_customer_minor_dddw_list` 변환.
  - **프론트**: DiscountMinorCret 패턴 기반. 컬럼은 SRD `visible=1` 기준 x좌표 순서(ID/분류명/기본/사용/순서/적립율·현금·카드·기타/가입포인트/자동할인코드/화면보임/유료회원/유료회원금액/유효기간/기본회원분류/Memo + 등록·수정 정보). 적립율 등 소수 컬럼은 반올림 방지 위해 `type:'num'` 미사용(plain editable + 우측정렬). `_uid`/`_dirty`/`_orig_csmr_id` 추적, 더블클릭 일괄적용(PB doubleclicked), 전체조회 체크박스(PB cbx_live), 브랜드 변경 시 자동 재조회.
  - **메뉴**: `m_customer_minor_cret`를 「고객관리」(m_cs_mng) 하위 sort 603·group 0에 등록(SQL은 docs에 제공, 운영 DB INSERT는 사용자가 직접 실행).
- **검증**: `py_compile`(db/router/__init__) 통과.

### [2026-06-22.05] 고객 쿠폰 저장 오류 수정 — DISCOUNT.DST_SYS_YN NOT NULL 누락
- **파일**: `backend/crm/customer_coupon_db.py`
- **내용**: 쿠폰 마스터 신규 저장 시 `테이블 'DISCOUNT', 열 'DST_SYS_YN'에 NULL 값을 삽입할 수 없습니다`(515) 오류. `save_coupon_master`의 INSERT 컬럼 목록에 **`DST_SYS_YN`이 누락**되어 발생. DISCOUNT 스키마상 `DST_SYS_YN varchar(1) NOT NULL`이며 **DEFAULT 제약도 없음**(외부적용/db스키마/DISCOUNT.sql 53행, ALTER DEFAULT 목록에 미포함). 사용자 생성 쿠폰은 시스템 할인이 아니므로 INSERT에 `dst_sys_yn='N'` 리터럴 추가(컬럼/VALUES 정렬: 컬럼 46·플레이스홀더 44개 = 파라미터 44개 검증 완료). UPDATE는 기존 행에 값이 있으므로 미변경.
- **검증**: 컬럼/VALUES 정렬 스크립트 검증(`'ALL'`→shop_id, `'N'`→dst_sys_yn), `py_compile` 통과.

### [2026-06-22.04] 고객 일괄등록 — 포인트 잔액(총적립/총사용/가용P) 이관 입력 추가
- **파일**: `frontend/src/CustomerCret.jsx`, `backend/master_data/customer_cret_db.py`
- **내용**: 일괄등록은 주로 **타 POS → 자사 POS 이관** 작업이라 포인트 잔액 이관 필요. 일괄등록 그리드/엑셀/INSERT에 **총적립P(cs_add_pnt)·총사용P(cs_use_pnt)·가용P(cs_avb_pnt)** 추가.
  - 프론트: BULK_FIELDS에 3개 num 컬럼, `CUSTOMER_HEADER_MAP`에 별칭(총적립P/적립포인트/누적적립 등), 엑셀 파싱(`toNum` 콤마 제거), 양식 헤더/샘플, `newBulkRow` 기본 0.
  - 백엔드: `save_customers` **INSERT 에만** cs_add_pnt/cs_use_pnt/cs_avb_pnt 추가(`_to_num` 정규화). **UPDATE(기존 고객 수정)는 포인트 미변경** — 누적 포인트 보존(매 수정마다 덮어쓰기 방지). 단건 등록 신규행은 0으로 INSERT(영향 없음).
- **검증**: `py_compile`(db), `CustomerCret.jsx` esbuild 파싱 통과.

### [2026-06-22.03] 고객/CRM — CC 마스터·관리자 계정 권한 403 수정
- **파일**: `backend/master_data/customer_cret_router.py`, `backend/crm/_crm_common.py`, `frontend/src/CustomerCret.jsx`
- **내용**: CC 마스터/관리자 계정(`auth_type`=admin/bixdev/master/date_pw, `ccu_st` 없음)이 고객 정보관리·CRM 조회 시 "사용 권한이 없습니다"(403) 나던 문제. `_require_access`/`require_access`가 ccu_st(A/P/H/S/U)만 허용해 ccu_st 빈 마스터가 차단됨. → **`auth_type`이 CC마스터면 허용**(`_is_cc_master`) 추가. `_can_unmask`/`can_unmask`도 마스터 전체권한 포함. 프론트 `canUnmask`도 master auth_type 포함(마스터가 편집/저장/원본보기 가능).
- **검증**: `import crm`+customer_cret_router(routers=7), `CustomerCret.jsx` esbuild 파싱 통과.

### [2026-06-22.02] 고객 정보관리 — 조회 조건 없이 조회 허용
- **파일**: `frontend/src/CustomerCret.jsx`, `backend/master_data/customer_cret_router.py`
- **내용**: 전체 매장(ALL) 조회 시 고객명/전화/고객ID 중 하나 필수였던 가드를 프론트·백엔드 모두 제거 → **검색어 없이 조회 가능**. 대량 노출은 기존 `TOP MAX_LIST_ROWS(2000)` 상한으로 방지(초과 시 truncated 안내 유지). 부수: 일괄등록 헤더맵 중복 키('메일') 제거(esbuild 경고 해소).
- **검증**: `py_compile`(router), `CustomerCret.jsx` esbuild 무경고 통과.

### [2026-06-22.01] 고객 정보관리 '일괄등록' 탭 추가 (선불카드 패턴, 행별 가입매장)
- **파일**: `frontend/src/CustomerCret.jsx`(탭 추가 + 일괄등록), `backend/master_data/customer_cret_db.py`(`save_customers` 행별 shop_id 확장). 엔드포인트는 **기존 `/api/customer-cret/save` 재사용**.
- **내용**: PB `d_customer_cret_excel` 포팅. CustomerCret를 **탭(고객 목록 / 일괄등록)** 으로 구성.
  - **일괄등록 탭**(권한자 canUnmask): 편집 그리드(가입매장 select·고객명·분류·카드·전화·성별·이메일·동의3·생년/월일·기념·전화1/2·주소·메모·적립없음·사용) + **[신규] 행추가** + **[엑셀 불러오기]**(XLSX, 헤더 별칭맵 `CUSTOMER_HEADER_MAP`+성별/동의/숫자 정규화) + **[양식 다운로드]** + **[저장]**. **가입매장 행별 선택**(여러 매장 동시 등록).
  - 백엔드: `save_customers` `_isNew` INSERT 시 `eff_shop = 행 shop_id 우선 → 없으면 파라미터`. 빈값/ALL이면 에러. cs_id 채번 h_id 단위(매장 혼합 무관), 주민/계좌 제외 유지. 단건 등록은 행에 이미 shop_id 포함 → 동작 동일(회귀 안전).
  - shopOptions=`/api/business/shops`, minorOptions=기존 재사용. 저장은 `/save?shop_id=ALL` + 행별 shop_id, 성공 시 그리드 비움.
- **검증**: `py_compile`+import(save_customers), `CustomerCret.jsx` esbuild 파싱 통과.

## 2026-06-21

### [2026-06-21.09] 고객 조회 팝업 — 생일/기념일 월-일 선택, 진입 기본값(가입·SMS수신)
- **파일**: `frontend/src/CustomerSelectDialog.jsx`
- **내용**: ① 생일·기념일을 DateRangePicker(년도 포함) 대신 **월/일 셀렉트(MM-DD ~ MM-DD)** 로 변경(`CondMonthDay`/`MDPick`). 조회 시 현재 연도를 부여해 백엔드 전달, 종료<시작이면 연도 +1로 **연말~연초 구간** 처리(`_mdRange`). 백엔드 `_mmdd_range`는 그대로 MMDD 집합 변환. ② 진입 기본값 `status='Y'`(가입유형=가입), `consent_only=true`(SMS 수신). 초기화도 동일 기본값+오늘 월일로 리셋.
- **검증**: esbuild 파싱 통과(birDates/anrDates 잔존참조 0).

### [2026-06-21.08] 고객 조회 팝업 레이아웃 정리 (넘침 해결·헤더 축소·버튼 우상단)
- **파일**: `frontend/src/CustomerSelectDialog.jsx`
- **내용**: 3열 그리드에서 날짜(DateRangePicker) 컬럼이 넓어 화면을 벗어나던 문제 → **좌(숫자범위 3종) / 우(날짜 4종) 2열 정렬**로 변경(각 열 세로 스택, 라벨 고정폭으로 정렬). **조회·초기화 버튼을 상단 조건줄 우측 끝**으로 이동(하단 버튼줄 제거). **헤더 높이 축소**(padding 10→5, 타이틀 14→13, ×버튼 28→24). 필터바 패딩 축소.
- **검증**: esbuild 파싱 통과.

### [2026-06-21.07] 고객 조회 팝업 — 조건 항상표시 + 체크박스 활성/비활성, 그리드 정렬
- **파일**: `frontend/src/CustomerSelectDialog.jsx`
- **내용**: 사용자 피드백 — 체크 시 날짜/입력을 보임/숨김 하니 레이아웃이 흔들려 불편. → **항상 표시**하고 **체크박스로만 활성/비활성**. PB 화면처럼 3열 그리드로 정렬.
  - `CondRange`(매출금액/유효포인트/방문횟수 from~to)·`CondDate`(최종방문일/가입일/생일/기념일) 컴포넌트: 입력 상시 렌더, 미체크 시 `disabled`(숫자) / `opacity+pointerEvents:none+grayscale`(DateRangePicker)로 비활성 표시. 체크박스+라벨 고정폭으로 열 정렬.
  - 상단(등급/가입유형/SMS수신/고객명/전화)은 상시 활성. 조건 그리드(`repeat(3, minmax(290px,1fr))`)로 흔들림 제거.
- **검증**: `CustomerSelectDialog` esbuild 파싱 통과.

### [2026-06-21.06] 고객 조회 팝업 조건을 PB(w_customer_select_pop) 기준으로 정비
- **파일**: `frontend/src/CustomerSelectDialog.jsx`(조건폼 재작성), `backend/crm/marketing_campaign_db.py`(fetch_filter_customers 개편), `customer_coupon_router.py`(/filter-preview 파라미터 개편).
- **내용**: PB `w_customer_select_pop.srw` 조건 분석(sle_nm 고객명·sle_nb 전화번호·rb 가입유형·고객등급·cbx 생일/기념일/가입일/방문일 기간·구매금액/방문횟수/가용포인트 **from~to 범위**·SMS수신)에 맞춰 정비.
  - 백엔드 `fetch_filter_customers` opts 개편: kw_nm·kw_tel·status(A/Y/N)·csmr_id·생일/기념일(MMDD)·가입일/방문일(날짜 between)·구매금액/방문횟수/가용포인트(범위 ≥fm ≤to)·consent_only. 기존 dormant/min_*/prepaid/expiring/sex 제거.
  - 팝업 조건폼을 동일하게 구성(범위 입력 from~to, 가입유형 라디오, 기념일·방문일 추가). 모드는 조건검색 / CSV(수동검색은 고객명·전화가 조건폼에 통합되어 제거). 그리드에 누적구매·방문·최근방문 컬럼 추가.
  - `/filter-preview` 쿼리 파라미터를 새 조건으로 교체.
- **검증**: `import crm`(7)·`py_compile`, `CustomerSelectDialog` esbuild 파싱 통과.

### [2026-06-21.05] 고객 쿠폰 발행 — 대상선택을 '고객 조회 팝업'(상품추가식)으로 전환
- **파일**: `frontend/src/CustomerSelectDialog.jsx`(신규), `frontend/src/CustomerCoupon.jsx`(발행 탭 재구성).
- **내용**: 사용자 요청 — 인라인 조건 폼 대신 LabelPrint의 [상품 추가]처럼 **팝업에서 고객 검색→선택→가져오기**.
  - **CustomerSelectDialog**(ProductSelectDialog 패턴 비모달 팝업): 모드 탭 **조건검색 / 수동검색 / CSV**. 가상스크롤 그리드 + 클릭·드래그·Ctrl·Shift 다중선택, 더블클릭 즉시 추가, [전체 선택]/[선택 추가]. 조건검색=`/api/customer-coupon/filter-preview`(전 매장 AND), 수동=`/api/customer-cret/list`, CSV=첫 열 고객ID. `onAddMany(rows)`로 반환.
  - **CustomerCoupon 발행 탭**: 상단 쿠폰 선택 + **[＋ 고객 추가]**(팝업) + [전체 삭제] + 알림톡 옵션 + [쿠폰 발행]. 본문은 **발행 대상(cart) 그리드**(행 더블클릭 제외). 발행은 cart의 cs_id로 `issue`(source='manual'). 기존 인라인 source 버튼/조건폼/미리보기 제거(`flt/seg/preview/grades` 등 상태·헬퍼 정리). 백엔드 `/segment-preview`·`/filter-preview`·`fetch_filter_customers`는 그대로(팝업이 재사용).
- **검증**: `CustomerSelectDialog`/`CustomerCoupon` esbuild 파싱 통과, 잔존 참조 0(백엔드 routers=7 유지).

### [2026-06-21.04] 고객 쿠폰 발행 — 세그먼트 드롭다운 제거, 복합 조건검색(펼침)으로 전환
- **파일**: `frontend/src/CustomerCoupon.jsx`, `backend/crm/marketing_campaign_db.py`(fetch_filter_customers 추가), `backend/crm/customer_coupon_router.py`(/filter-preview + issue 'filter' source).
- **내용**: 사용자 요청 — 발행 대상 선택의 세그먼트 단일선택 DDLB를 없애고 **모든 고객조회 조건을 한 화면에 펼쳐 AND 조합**.
  - 조건(모두 선택·비우면 무시): 등급·성별·생일기간·가입일기간·휴면(미방문N일)·누적구매≥·누적방문≥·가용포인트≥·선불잔액보유·포인트소멸임박(N일)·SMS동의자만.
  - 백엔드 `fetch_filter_customers`(customer 마스터 AND 필터, 포인트 소멸임박만 customer_entry 교집합, 전 매장 ALL). `GET /api/customer-coupon/filter-preview` 미리보기 + 발행 source `'filter'`.
  - 프론트 source 버튼 [조건검색|수동검색|CSV], 조건검색에 폼 전부 노출 + [대상 조회]/[초기화]. 기존 seg/segOpts/segDates·SEGMENTS 제거, `buildFilterOpts()` 공유(미리보기 GET·발행 body 동일 조건). 기존 /segment-preview·fetch_segment는 보존(미사용).
- **검증**: `import crm`(7)·`py_compile`, `CustomerCoupon.jsx` esbuild 파싱 통과, 잔존 참조 0.

### [2026-06-21.03] 고객 정보관리 — 보기/편집 모드 제거, 셀 포커스 시 마스킹 해제
- **파일**: `frontend/src/CustomerCret.jsx`
- **내용**: 사용자 요청. **보기/편집 모드 토글 제거**, 마스킹은 항상 유지하되 **셀 포커스(클릭) 시 원본 노출**.
  - 권한자(ccu_st A/H·매장관리자): 조회 시 항상 원본(unmask=Y) 로드 → 화면엔 **클라이언트 마스킹**(maskName/Tel/Email/Postcode/Addr/Text)으로 가려 표시. 편집 셀 클릭 시 DataGrid EditableCell 입력박스에 **원본** 노출(blur 시 재마스킹). 신규/삭제/저장 상시 가능.
  - 비권한자: 서버 마스킹값 그대로, 읽기 전용(편집/저장 버튼 비표시) → 포커스해도 원본 없음(권한 없음).
  - `editMode` 상태·`toggleEdit`·토글 버튼·`toggleBtnStyle` 제거. 컬럼 `editable`/더블클릭 일괄적용/버튼 노출/`onCellChange`를 `canUnmask` 기준으로 전환. 마스킹 컬럼(cs_nm/tel/mail/postcode/addr/note/memo)에 `format`=클라이언트 마스크 주입(권한자만).
- **검증**: `CustomerCret.jsx` esbuild 파싱 통과, 잔존 참조(editMode 등) 0건.

### [2026-06-21.02] 포인트 관리 조회 오류 수정 (SQL 파라미터 마커 불일치)
- **파일**: `backend/crm/customer_points_db.py`
- **내용**: `fetch_expiring_points` 에서 `params` 배열에 `win_start` 가 중복으로 한 번 더 들어가 **마커 11개 ↔ 파라미터 12개** 불일치(`'11 parameter markers, but 12 parameters were supplied'`). [.01]의 ALL 매장 지원 작업 중 드러난 (Phase 3부터 있던) 잠재 버그. 마커 순서에 맞게 재정렬(ALL=9 / 특정매장=11)하여 수정. fetch_segment·_vip_segment·방문분석 _where 도 마커/파라미터 정합성 재점검(이상 없음).
- **검증**: `py_compile`+`import crm`(7) 통과.

### [2026-06-21.01] 고객방문분석·외상선불·장바구니 점검 및 UI 개선
- **파일**: `frontend/src/CustomerVisit.jsx`, `backend/crm/customer_visit_db.py`, `frontend/src/CustomerCredit.jsx`, `backend/crm/customer_credit_db.py`, `frontend/src/MarketBasket.jsx`.
- **고객 방문분석**:
  - ① 탭을 `tab-header`/`tab-btn`(SttBsnTm 패턴) 디자인으로 변경.
  - ② InfoTip을 마크업([헤더]/**bold**/{#color})으로 보강(타이틀·KPI 6종).
  - ③ **매장명 'ALL'·거래금액 0원 원인 처리**: 원인=`customer_entry`의 **브랜드단위 조정분**(포인트 소멸/일괄적립 등은 `shop_id='ALL'`, `cse_amt=0`). `_where`에 `shop_id NOT IN ('','ALL')` + (금액·적립·사용 모두 0인 빈 항목 제외) 추가 → 실제 매장 방문만 집계.
  - ④ **매장별에서 'ALL'·본사 제거**: `shop_id='ALL'` 제외 + `shop_nm`에 '본사' 포함 행 Python 필터.
- **외상·선불 관리**:
  - ⑤ **KPI 제거**(카드/스타일/Kpi 컴포넌트 삭제), 탭 `tab-header`화, 단일 스크롤. **고객별 미수 0원 제외**: `fetch_credit`의 by_customer를 `remain_amt > 0`만 반환(상태 N/P인데 잔액 0인 데이터 불일치 행 제거).
- **장바구니/교차구매**:
  - ⑥ InfoTip 마크업 보강(타이틀·KPI·빈출상품). **연관규칙 툴팁에 컬럼별 설명**(구매상품A/함께산B/동시구매/지지도/신뢰도/향상도) 추가.
- **검증**: `py_compile`+`import crm`(7), `CustomerVisit/CustomerCredit/MarketBasket` esbuild 파싱 통과.

## 2026-06-20

### [2026-06-20.05] 고객 쿠폰 개선 (탭페이지·사용여부 라디오·세그먼트 전매장·생일/VIP 조건)
- **파일**: `frontend/src/CustomerCoupon.jsx`(재작성), `backend/crm/marketing_campaign_db.py`(fetch_segment 개편), `customer_points_db.py`(fetch_expiring_points ALL 지원), `customer_coupon_router.py`(/segment-preview 신설).
- **내용**: 사용자 피드백 5건.
  - ① **탭페이지화**: 쿠폰마스터/고객발행/사용현황을 `tab-header`/`tab-btn`(SttBsnTm 패턴)으로 구성. 검색조건은 PageToolbar children으로 이동.
  - ② **쿠폰마스터 사용여부 라디오**(전체/사용/미사용), 기본값 **사용**(`toolbar-radio-group`).
  - ③ **세그먼트 전 매장(ALL) 대상**: 매장 선택 불필요. `fetch_segment`/`fetch_expiring_points`가 `shop_id='ALL'` 시 매장조건 생략(브랜드 전체). 마케팅 라우터 제거로 사라진 미리보기는 **`GET /api/customer-coupon/segment-preview`** 신설로 대체.
  - ④ **생일 세그먼트 시작일/종료일**: `_mmdd_range(fm_dt,to_dt)`로 기간 내 MMDD 집합 IN 필터(연 경계 처리). 프론트 DateRangePicker.
  - ⑤ **VIP 조건 = 방문기간+구매금액+방문횟수**: `_vip_segment`가 bsn_mst 기간집계(GROUP BY cs_id, HAVING SUM(b_real_amt)≥, COUNT(DISTINCT bsn_dt)≥). 기간 미지정 시 마스터 누적값 폴백. 미리보기 비고열에 "구매/방문" 표기.
- **검증**: `import crm`(7), `py_compile`, `CustomerCoupon.jsx` esbuild 파싱 통과.

### [2026-06-20.04] 고객 방문분석 리포트 신설 (PB w_customer_shop_rtv 포팅)
- **파일(백엔드)**: `backend/crm/customer_visit_db.py`, `customer_visit_router.py` 신규. 등록: `crm/__init__.py`(라우터 7개).
- **파일(프론트)**: `frontend/src/CustomerVisit.jsx` 신규. 등록: `Mdi.jsx`(lazy + PAGE_MAP `m_customer_visit`).
- **파일(스크립트)**: `docs/crm_menu_insert.sql`에 `m_customer_visit`(고객 방문분석, parent `m_cs_mng`, group 1) 추가.
- **내용**: PB 4탭(고객별/세부/매장별/일자별) 방문분석을 webcc 분석 리포트로 재구성. **회원 방문 = customer_entry 거래(bsn_dt)** 기준.
  - KPI 6: 방문고객수(고유 cs_id)·총방문수(거래)·인당평균방문일·방문당객단가·회원매출·재방문율.
  - 탭 **일자별**(ComposedChart 매출 bar+고객/방문 line) · **매장별**(매출 bar+고객 line, 비중%) · **고객별**(방문일수=COUNT(DISTINCT bsn_dt)·구매·적립/사용P·최종방문·등급) · **세부내역**(거래 raw, 상한 3000, 별도 /detail).
  - 조회조건: 기간·매장(ALL 가능)·고객등급(csmr_id). 매장 필수 아님(전체 비교 위해 ALL 허용), 브랜드 필수.
  - 단일 스크롤(본문 overflow:hidden, 차트 고정+그리드 내부 스크롤), 탭바 구성. PII(cs_nm/cs_mst_tel) 마스킹+권한자 unmask.
- **기존과 차별**: 재방문분석(CustRetentionAnalysis)은 bsn_mst 기반 리텐션 지표, 본 화면은 customer_entry 기반 **회원 방문량·매장/일자별 방문+매출+포인트** 운영 리포트.
- **근거**: PB `w_customer_shop_rtv.srw` + `d_customer_shop_cs/list/shop/day_rtv.srd`. customer_entry 스키마.
- **검증**: `py_compile`+`import crm`(routers=7), `CustomerVisit.jsx`/`Mdi.jsx` esbuild 파싱 통과.
- **후속(사용자)**: `docs/crm_menu_insert.sql`의 `m_customer_visit` 실행(또는 menu_cc.sql 반영).

### [2026-06-20.03] 마케팅 캠페인 화면 제거 (고객 쿠폰으로 기능 통합)
- **파일**: 삭제 `frontend/src/MarketingCampaign.jsx`, `backend/crm/marketing_campaign_router.py`. 수정 `crm/__init__.py`(라우터 7→6), `Mdi.jsx`(lazy/PAGE_MAP 제거), `docs/crm_menu_insert.sql`(m_marketing_campaign 제거).
- **내용**: 마케팅 캠페인(메시지 전용)이 고객 쿠폰의 타깃팅+발송과 겹쳐 제거. **단 `marketing_campaign_db.fetch_segment`는 고객 쿠폰(고객 발행) 세그먼트 소스로 재사용하므로 유지**. `surem_send_db`도 유지(`send_personalized`=쿠폰 발송 사용, `send_campaign`은 미사용 보존). 메뉴 미등록 상태였어 운영 영향 없음.
- **검증**: `import crm`(routers=6, fetch_segment 유지 확인), `Mdi.jsx` esbuild 파싱 통과.

### [2026-06-20.02] 고객 쿠폰 화면 UX 개선 (단일 스크롤·탭페이지·그리드 직접편집·검색조건)
- **파일**: `frontend/src/CustomerCoupon.jsx`(재작성), `backend/crm/customer_coupon_db.py`·`customer_coupon_router.py`(검색조건 추가).
- **내용**: 사용자 피드백 반영.
  - ① **스크롤바 1개**: 본문을 `overflow:hidden`으로 두고 DataGrid 내부 스크롤만 사용(기존 외곽+그리드 이중 스크롤 제거). 인페이지 타이틀 제거(등록화면 표준).
  - ② **탭페이지화**: 쿠폰마스터/고객발행/사용현황을 PageToolbar 하단 2행 탭바로 구성(DiscountCret 패턴).
  - ③ **쿠폰 마스터 그리드 직접편집**: 폼/저장·취소 버튼 제거 → 셀 인라인 편집(쿠폰명·유형·할인율/액·최소구매·최대할인·시작/종료일·사용). **상단 공통버튼 신규/조회/삭제/저장** 사용(`_uid`/`_dirty`/`_is_new` 패턴, 더블클릭 일괄적용). 삭제는 발급이력 FK 보호 위해 기존행은 `live_yn='N'` 소프트삭제.
  - ④ **검색조건 추가(PB 참고)**: 마스터 — **사용여부(전체/사용/미사용, rb_1/2/3)** + **쿠폰 유효기간 겹침 필터(uo_date+cbx_1)**. 사용현황 — **발행기간(cret_dt 구간) 필터** 추가.
  - 백엔드 `fetch_coupon_masters(use_yn, fm_dt, to_dt)`, `fetch_issued(... fm_dt, to_dt)` 확장 + 라우터 파라미터.
- **검증**: `py_compile`+`import crm`(7) 통과, `CustomerCoupon.jsx` esbuild 파싱 통과.

### [2026-06-20.01] 고객 쿠폰 기능 신설 (PB w_discount_coupon_cret 포팅, CRM Phase 7)
- **파일(백엔드)**: `backend/crm/customer_coupon_db.py`, `customer_coupon_router.py` 신규. `surem_send_db.py`에 `send_personalized()`(수신자별 개별 메시지 발송) 추가. 등록: `crm/__init__.py`(라우터 7개로).
- **파일(프론트)**: `frontend/src/CustomerCoupon.jsx` 신규(3탭). 등록: `Mdi.jsx`(lazy + PAGE_MAP `m_customer_coupon`).
- **파일(스크립트)**: `docs/crm_menu_insert.sql`에 `m_customer_coupon`(고객 쿠폰, parent `m_cs_mng`, group 3) 추가.
- **내용**: 마케팅 캠페인(메시지 전용)과 **중복 아님** — 쿠폰은 발급→POS 사용→사용추적되는 지속·상환형 혜택. webcc에 `discount_coupon`/`dstc_no` 전무했음. **기존 `discount`+`discount_coupon` 스키마 그대로 포팅**(새 테이블 금지) → 기존 POS가 webcc 발급 쿠폰 그대로 상환.
  - **탭1 쿠폰 마스터**: `discount` 테이블 CRUD(마커 `dstmr_id='_DCPN'`, `dst_otd_st='C'`, `dst_dp_yn='N'`, `shop_id='ALL'`). 채번 `R`+4자리. 할인유형(금액 C/율 R)·최소구매·최대할인·유효기간·사용여부. INSERT 컬럼셋은 `discount_cret_db.py` save 패턴 준용.
  - **탭2 고객 발행**: 마스터 선택 → 대상(세그먼트=`marketing_campaign_db.fetch_segment` 재사용 / 수동검색=`customer-cret/list` / CSV 업로드) → `discount_coupon` INSERT(고객별 12자리 유일코드 `dstc_no`, 중복발행 방지, `dstc_avb_to_dt`=마스터 to_dt). 발행 후 선택적 **알림톡 발송**(`surem_send_db.send_personalized`, 템플릿 `CS_BASE_COUPON`, 동의자만, 성공분 `dstc_kakao_yn='Y'`). SureM 미설정 시 dry-run.
  - **탭3 사용현황**: `discount_coupon`+customer/shop 조인 조회, KPI(발급/사용/미사용/사용률/만료/알림톡), `bsn_use_yn` 등 POS 사용추적 표시(조회 전용).
- **권한/보안**: 마스터저장·발행·발송은 `can_unmask`(A/H/매장관리자), 목록 cs_nm/cs_mst_tel 마스킹. INSERT/UPDATE는 백엔드 API 정상경로(AI 직접 DML 없음). 발행 대상은 발송 시 서버에서 동의 재확인.
- **근거**: PB `pb.export/customer/w_discount_coupon_cret.srw` + `d_discount_coupon_cret.srd`(컬럼·상환조회), `uo_sms.sru`(SP_SMS_SEND_SUREM_CC), `discount` 스키마(`discount_cret_db.py`).
- **검증**: 백엔드 `py_compile` + `import crm`(routers=7) 통과, 프론트 `CustomerCoupon.jsx`/`Mdi.jsx` esbuild 파싱 통과.
- **후속(사용자)**: `docs/crm_menu_insert.sql`의 `m_customer_coupon` 실행(또는 menu_cc.sql 반영). 알림톡 실발송은 SureM 설정(+ `WEBCC_SUREM_YELLOWID` 발신프로필) 필요.

## 2026-06-19

### [2026-06-19.01] CRM 모듈 신설 — PB 고객 리포트 CRM 이관 + 신규 매출믹스·마케팅 + SureM 발송
- **파일(백엔드, 신규 패키지 `backend/crm/`)**: `__init__.py`, `_crm_common.py`(세션·권한·마스킹·행변환 공통), `customer_salesmix_router.py`/`_db.py`, `customer_profile_router.py`/`_db.py`, `customer_points_router.py`/`_db.py`, `customer_credit_router.py`/`_db.py`, `marketing_campaign_router.py`/`_db.py`, `surem_send_db.py`, `market_basket_router.py`/`_db.py`. **등록**: `backend/main.py`(`from crm import routers as crm_routers` + include).
- **파일(프론트)**: `frontend/src/CustomerSalesMix.jsx`, `CustomerProfile360.jsx`, `CustomerPoints.jsx`, `CustomerCredit.jsx`, `MarketingCampaign.jsx`, `MarketBasket.jsx`. **등록**: `Mdi.jsx`(lazy import + PAGE_MAP 6종: m_customer_salesmix/m_customer_profile/m_customer_points/m_customer_credit/m_marketing_campaign/m_market_basket).
- **파일(스크립트)**: `docs/crm_menu_insert.sql`(SYS_MENU 「CRM 고객관리」 대분류+6소분류 INSERT — 운영 DB는 사용자가 직접 실행).
- **내용**: POS 고객데이터를 CRM급으로 격상. 기존 RFM·재방문 분석은 중복 제외. 6개 화면 신설 —
  ① **매출믹스 대시보드**(신규): 회원/비회원·등급별·성별연령·신규/기존·고객집중도(Pareto)·등급×상품대분류 교차. `bsn_mst`+`customer`+`bsn_gd`→`goods` 1스캔+Python집계.
  ② **고객 360**(PB d_customer_entry/goods/shop_day 이관): 좌 검색(`/api/customer-cret/list` 재사용·폭조절)+우 프로필/KPI/거래포인트이력/구매상품 탭. 마스킹+권한자 원본보기.
  ③ **포인트 관리**(PB d_customer_pnt_term·d_customer_mng_rtv 이관): 월별 적립/사용 추이·등급별·**소멸 임박(적립후 365일 규칙, `customer_entry` 윈도우)**. 소멸임박 함수는 마케팅 세그먼트와 공유.
  ④ **외상·선불 관리**(PB d_customer_tick 이관): `bsn_cs_tick` 미수현황/상세 + `cs_shop_tick_amt` 선불잔액. 조회 전용(수금 UPDATE는 추후 정상 API).
  ⑤ **마케팅 캠페인 빌더**(신규): 생일·기념일·휴면·포인트소멸임박·선불잔액·VIP·등급 세그먼트 → 마스킹 미리보기+동의자 CSV. **SureM 발송**: PB와 동일 SP `dbo.SP_SMS_SEND_SUREM_CC` 호출(`surem_send_db.py`). 동의(cs_sms_rcv_yn='Y') 고객만, 권한자만, 발송 전 ConfirmDialog. **환경변수 미설정 시 dry-run(미발송)** — `WEBCC_SUREM_ENABLED`/`WEBCC_SMS_DB_CONN_STR`/`WEBCC_SUREM_SENDER_TEL` 설정 시 실발송.
  ⑥ **장바구니/교차구매 분석**(신규): `bsn_gd` 트랜잭션 단위 self-join(빈출 TOP-N 한정)으로 연관규칙 support/confidence/lift 산출 → 크로스셀 근거.
- **근거**: PB `pb.export/customer` SRD(d_customer_mng_rtv 소멸, d_customer_tick_shop_rtv, d_customer_entry_rtv, uo_sms.sru의 SP_SMS_SEND_SUREM_CC), 스키마 `customer`/`customer_entry`/`bsn_cs_tick`. 전 화면 webcc 표준(3파일 분리·def·WITH(NOLOCK)·매장필수 Seek·CTE+Python·mask_utils·recharts·analysis 통일 레이아웃) 준수. PII는 백엔드 마스킹+동의필터+권한 unmask.
- **후속(사용자 확인 필요)**: ⓐ `docs/crm_menu_insert.sql` 실행(메뉴 노출). ⓑ SureM 실발송 시 SMS DB 연결문자열·발신번호 등록값 설정. 미설정 시 발송은 dry-run으로 안전 동작.

## 2026-06-17

### [2026-06-17.01] DataGrid 헤더 고정 — 세로 스크롤 시 가로고정 컬럼 데이터가 헤더 위로 비치는 문제 수정
- **파일**: `frontend/src/page-common.css`
- **내용**: GoodsCret(상품등록) 등에서 컬럼 가로고정(여기까지 고정) 후 세로 스크롤 시, 고정된 ID·상품명 컬럼 데이터가 sticky 헤더 위로 겹쳐 보이던 z-index 스택킹 버그. 원인: 본문 가로고정 셀은 `getFreezeStyle` → `z-index:3`, 헤더 가로고정 셀은 `getFreezeHeadStyle` → `z-index:4`이지만, `.data-grid thead` 자체가 `position:sticky; z-index:2`로 **스택킹 컨텍스트를 형성**하여 내부 frozen th(4)와 무관하게 헤더 전체가 레이어 2에 갇힘. 따라서 본문 frozen 셀(3) > thead 컨텍스트(2)가 되어 헤더 위로 그려짐. 수정: `.data-grid thead`의 z-index를 `2 → 5`로 올려 본문 frozen 셀(3)보다 위에 오도록 함(전 그리드 공통 적용, footer는 스크롤 영역 밖이라 영향 없음).

## 2026-06-15

### [2026-06-15.04] 모바일 바코드 스캐너 — 실시간/사진 모드 토글 + 폰별 마지막 설정 기억
- **파일**: `mobile-frontend/src/BarcodeScanner.jsx`
- **내용**: "문제폰을 어떻게 판단하나" 논의 → 기종 식별 대신 **폰별(localStorage) 마지막 사용 모드를 기억해 다음 실행 시 자동 복원**하는 방식 채택(localStorage는 폰/브라우저마다 별개라 자연스럽게 폰별 설정). ① 헤더 아래 **[실시간 스캔 | 사진으로 스캔] 토글** 상시 노출 — 양방향 전환 가능(사진→실시간 복귀 포함), 선택 시 `savePref({mode})`로 저장. ② 스캐너 열 때 `loadPref().mode`로 초기 모드 복원(`useState` lazy init). ③ **사진 모드**에선 라이브 카메라를 아예 안 켜고(배터리·깨진 화면 회피) 큰 [사진 촬영] 버튼·안내만 표시 → 누르면 네이티브 카메라 촬영→디코드. ④ 라이브/사진 **어느 쪽으로든 스캔 성공하면 그 모드를 자동 저장** → 그 폰은 다음부터 성공했던 방식으로 열림. ⑤ **줌 배율도 폰별 저장/복원**(`savePref({zoom})`, 시작 시 범위 내면 복원). ⑥ 카메라 시작 실패(error) 화면에도 [사진으로 스캔하기] 폴백 버튼 추가. 카메라 useEffect는 `mode==='live'`일 때만 시작하도록 게이트(deps에 `mode` 추가). esbuild 문법검증 통과.

### [2026-06-15.03] 모바일 바코드 스캐너 — "사진으로 스캔" 폴백 + 핀치 페이지확대 차단
- **파일**: `mobile-frontend/src/BarcodeScanner.jsx`
- **내용**: [.02]의 탭 초점이 **Galaxy S20 FE(SM-G781N)에서 링만 뜨고 실제 초점은 안 바뀜** — 해당 Chrome이 웹 `focusMode`/`pointsOfInterest` 자체를 미지원하는 것으로 확인. 대응: ① **"📷 사진으로 스캔" 버튼**(하단 컨트롤바, 항상 노출) — 숨김 `<input type=file accept=image/* capture=environment>`로 **네이티브 카메라 촬영**(네이티브는 탭 초점 정상) 후 `Html5Qrcode.scanFile(file,false)`로 이미지 디코드. 성공 시 실시간 스캐너 정지하고 `onScan(barcode)` 호출, 실패 시 노란 안내문구. 디코드용 숨김 div `#file-scan-region` + 디코드 중 오버레이 추가. ② **핀치(두 손가락) 페이지 확대 차단** — 사용자가 화면 벌리면 브라우저 페이지가 확대되던 문제. 오버레이 `touchAction:'none'` + 비-passive `touchmove`/`gesturestart` 리스너로 멀티터치 `preventDefault`. ③ 초점제어 지원 여부(`focusCtrlSupported`)로 안내문구 분기 — 미지원 폰은 "[사진으로 스캔]으로 직접 촬영(10~15cm 또렷하게)" 안내. `scanFile`은 내부적으로 `scanFileV2().decodedText`(문자열) 반환을 라이브러리 소스로 확인. esbuild 문법검증 통과.

### [2026-06-15.02] 모바일 바코드 스캐너 — 탭 초점(tap-to-focus) + 줌 추가 (연속 AF 미작동 폰 대응)
- **파일**: `mobile-frontend/src/BarcodeScanner.jsx`
- **내용**: [.01] 적용 후에도 **Galaxy S20 FE(SM-G781N)** 등 일부 폰에서 흐림 지속 — 네이티브 카메라는 화면 탭 시 초점이 잡히나 웹의 `focusMode:'continuous'` 제약이 실기기에서 동작하지 않는 케이스. 대응: ① **탭 초점** — 카메라 영역 탭 시 `getRunningTrackCapabilities()`로 지원 확인 후 `pointsOfInterest`(누른 좌표)+`focusMode:'single-shot'`(없으면 manual→continuous 토글)을 `applyVideoConstraints`로 적용해 그 지점 AF 재실행. 탭 위치에 노란 초점 링 애니메이션 표시. ② **줌** — `caps.zoom` 지원 시 하단에 `− / 배율 / ＋` 컨트롤(가까운 바코드는 줌이 초점·크기에 효과적). step은 트랙 `zoom.step` 우선. ③ 시작 시 `caps.focusMode`에 'continuous' 있을 때만 연속초점 적용(미지원 폰 불필요 호출 제거). ④ 하단 컨트롤바로 줌·플래시 통합 배치, 안내문구를 "가까이 비춘 뒤 화면 한 번 탭"으로 변경. 모든 제약은 capability 확인 후 적용 → 미지원 폰 안전. `applyVideoConstraints`는 `advanced` 키를 그대로 `track.applyConstraints()`에 전달함을 라이브러리 소스로 확인.

### [2026-06-15.01] 모바일 바코드 스캐너 — 특정 폰 카메라 흐림(초점 안 맞음) 개선
- **파일**: `mobile-frontend/src/BarcodeScanner.jsx`
- **내용**: 일부 핸드폰에서 바코드 스캔 시 화면이 흐릿하게 나와 인식이 안 되는 증상. 원인은 카메라를 `{ facingMode: 'environment' }` 한 줄로만 시작해 **초점·해상도·플래시 제어가 전혀 없었던 것**(일부 안드로이드는 기본 초점이 고정/저해상도로 잡혀 가까운 바코드가 뭉개짐). 공용 스캐너 컴포넌트(상품등록·입고·실사 등 11개 화면 공용)를 보강: ① 카메라 시작 제약을 `width/height ideal 1920×1080` + `advanced:[{focusMode:'continuous'}]`(연속 자동초점)으로 변경 — ⚠ html5-qrcode는 첫 인자(cameraIdOrConfig)에 키 1개만 허용하므로 상세 제약은 반드시 두 번째 config의 **`videoConstraints`** 로 전달(첫 인자는 `{facingMode:'environment'}` 폴백). 첫 인자에 4키 객체를 넣으면 `'cameraIdOrConfig' object should have exactly 1 key` 에러, ② 시작 직후 `applyVideoConstraints`로 연속초점 1회 더 강제(getUserMedia 단계에서 무시된 폰 보강), ③ `experimentalFeatures.useBarCodeDetectorIfSupported:true`로 안드로이드 Chrome 네이티브 BarcodeDetector 사용(1D EAN/Code128 인식률·속도 향상), ④ `getRunningTrackCapabilities().torch` 지원 폰에 **플래시(손전등) 토글 버튼** 추가(어두운 곳 흔들림 블러 방지), ⑤ 안내문구를 "사각형에 가득 차게 가까이 + 흐리면 잠시 멈춰 초점" 으로 보강. 미지원 폰은 advanced 제약을 무시하므로 안전(폴백). `onScan(barcode)` 시그니처·호출부 변경 없음.

## 2026-06-12

### [2026-06-12.12] (정정) 프론트 변경을 실제 화면 GoodsRetailCret(유통형)에 적용
- **파일**: `frontend/src/GoodsRetailCret.jsx`
- **내용**: [2026-06-12.10~.11]의 프론트 변경(저장 로딩 문구 "저장 중입니다…" + `_chg` 변경컬럼 추적 배치저장)을 **잘못 외식형 `GoodsCret.jsx`에 적용**했음. 실제 대량 저장 화면은 **유통형 `GoodsRetailCret.jsx`**(메뉴 m_good_retail_cret)였음 — 두 화면 모두 **동일 백엔드 `/api/goods-cret/save`(save_goods_to_shops)** 를 쓰므로 .10/.11의 **백엔드 수정(원자성·신규채번·바코드청크·변경컬럼 묶음 UPDATE)은 유통형에도 이미 적용된 올바른 경로**였고, 빠진 건 프론트뿐. GoodsRetailCret.jsx에 동일 적용: ① `addChg` 헬퍼, ② `handleGoodsCellChange`/`handleGoodsCellDblClick`에서 바뀐 컬럼 키를 `_chg`에 누적(gd_prs_yn→gd_sorder_yn 연동 포함), ③ 저장 성공 시 `_chg` 초기화, ④ `<LoadingOverlay show={!!loading} message={typeof loading==='string'?loading:'조회 중...'} />`. (GoodsCret.jsx의 동일 변경은 같은 백엔드라 유효하므로 유지 — 외식형 대량 저장에도 동일 이점). ⚠ 운영 증상(저장 시 "조회중" 표시 + 1~2분 뒤 10054)은 **유통형 화면에 프론트 변경이 없어 옛 전체-UPDATE 경로로 폴백→타임아웃**된 것. 이 정정본 프론트 빌드·배포 + 브라우저 하드리프레시 후 해소 예상.

### [2026-06-12.11] 유통형 상품 저장 — 변경 컬럼만 추적해 동일값 묶음 UPDATE(9천 건 대량 저장 성능)
- **파일**: `backend/master_data/goods_cret_db.py`, `frontend/src/GoodsCret.jsx`
- **내용**: 셀 더블클릭 일괄적용으로 **컬럼 1개를 9천 행에 동일 값**으로 바꾼 뒤 저장하면, 기존엔 행마다 ~95개 컬럼 전체를 다시 쓰는 UPDATE를 **9천 번** 돌려(=9천 DB 왕복) 타임아웃·부분저장 유발. **변경된 컬럼만 추적**하여 같은 (컬럼,값) 행들을 `UPDATE … WHERE gd_id IN (1000개씩)`으로 묶어 처리 → 9천 건이 **~9개 문장**으로 축소(1초 내 완료, lock 창도 짧아짐). ① 프론트: `handleGoodsCellChange`/`handleGoodsCellDblClick`에서 바뀐 컬럼 키를 행의 `_chg`(중복제거 누적)에 기록(`addChg` 헬퍼 신설, gd_prs_yn→gd_sorder_yn 등 연동 컬럼 포함), 저장 성공 시 `_chg` 초기화. ② 백엔드 `_save_goods_to_shops_impl`: 현재 매장 저장 루프를 재구성 — `_isNew`=전체 INSERT, **`_chg` 있는 기존행=동일(컬럼,값) 그룹으로 묶어 `_exec_partial_update`(IN 청크 일괄 UPDATE)**, `_chg` 없는 행=기존 전체 UPDATE 폴백. 컬럼명은 `update_cols` 화이트리스트로 제한해 SQL 인젝션 차단. 분배(다른 매장)는 기존 MERGE 행별 유지. 혼합 케이스(대량 동일값 + 개별 편집)는 그룹이 자동 분리돼 정확히 처리. [2026-06-12.10]의 원자 트랜잭션 안에서 실행되어 전부/전무도 유지. `ast.parse` 통과. ⚠ **프론트·백엔드 동시 배포 필수** — 백엔드만 배포 시 기존행에 `_chg`가 없어 전체 UPDATE 폴백(느린 경로)으로 동작.

### [2026-06-12.10] 유통형 상품 저장 — 부분 저장(원자성 깨짐) 수정 + 신규채번 성능 + 로딩 문구
- **파일**: `backend/master_data/goods_cret_db.py`, `frontend/src/GoodsCret.jsx`
- **내용**: ① **(최우선) 부분 저장 방지** — 대량 저장이 게이트웨이(Nginx, 504)·쿼리 타임아웃으로 중간에 끊기면 "일부만 저장"되고 나머지는 사라지는 치명적 비원자성 발생. 끝에서 한 번만 `conn.commit()` 하더라도 운영서버 레거시 'SQL Server' 드라이버에서 타임아웃 종료 후 풀 반납 시 rollback이 보장되지 못하면 처리분이 남음. `save_goods_to_shops` 래퍼를 **명시적 트랜잭션**으로 감쌈: `conn.autocommit = False` 강제(드라이버/DSN이 켜져 있어도 행 단위 자동커밋 차단) → 정상 종료 시 impl 내부 `conn.commit()` 1회 → **어떤 예외(타임아웃 포함)든 `except`에서 즉시 `conn.rollback()`**. `finally`에서 encoding·autocommit 원복(pool 영향 차단). 이제 전부 저장 또는 전무. ② **신규 채번 성능** — `_next_gd_id`가 신규 행마다 `SELECT MAX(gd_id)` 스캔을 돌아 round-trip 누적 → 시작번호 1회 조회 후 Python 카운터 증가로 변경(엑셀 일괄저장과 동일 패턴, lock 보유 시간 단축). ③ 로딩 오버레이가 저장/분배 중에도 "조회 중..."으로 표시되던 문제 — `<LoadingOverlay show={!!loading} message={typeof loading==='string' ? loading : '조회 중...'} />`로 `setLoading('저장 중입니다...')`/'분배 중입니다...' 문자열을 그대로 노출. `ast.parse` 통과. ※ 후속 필요: 수천 행을 한 번에 저장하면 원자 트랜잭션이라 타임아웃 시 전체 rollback(데이터는 안전하나 저장 실패)되고 lock 보유도 길어짐 → Nginx `proxy_read_timeout` 상향 또는 배치 write(`executemany`) 검토.

### [2026-06-12.09] 유통형 상품 저장 — 바코드 중복검증 IN 절 2100 파라미터 초과 오류 수정
- **파일**: `backend/master_data/goods_cret_db.py`
- **내용**: 상품 저장 시 `저장 오류: ...이 EXECUTE 문에 매개 변수가 너무 많습니다. 최대 개수는 2100개입니다. (180)` 발생. 원인은 `_check_barcode_conflicts`의 바코드 중복 검사 `gd_barcode IN (?,?,...)` 절 — 저장 대상 바코드 개수만큼 파라미터를 한 번에 바인딩(+ 고정 h_id/s_id/shop_id 3개)하므로, 저장 대상 상품이 약 2,097개를 넘으면 SQL Server의 한 EXECUTE 문 파라미터 상한(2100)을 초과. 셀 더블클릭 일괄적용(해당 행~끝까지 `_dirty`) 등으로 수천 행이 한 번에 저장 대상이 될 때 재현. 다른 저장문(INSERT/UPDATE/MERGE)은 행마다 개별 실행(컬럼 ~106개)이라 무관하고 이 IN 절만 파라미터가 누적되는 유일 지점. **해결**: 바코드 목록을 `BATCH=1000`개씩 끊어 IN 절을 나눠 실행(청크당 최대 1003개 < 2100). 매장별·청크별 충돌 검사 로직·NOLOCK·`_exec_nvarchar_safe` 바인딩 동일 유지, `ast.parse` 통과.

### [2026-06-12.08] (핫픽스) 상품 이미지 라우터 — PIL import 지연 처리로 전체 API 502 방지
- **파일**: `backend/master_data/goods_image_cret_router.py`
- **내용**: [2026-06-12.07]에서 추가한 모듈 최상단 `from PIL import Image, ImageOps`가 **운영서버 venv에 Pillow 미설치 시 import 실패 → 라우터 모듈 로드 실패 → FastAPI 앱 전체 기동 실패 → 로그인 포함 모든 API 502 Bad Gateway** 유발. 옵션 의존성(이미지 업로드 1개 엔드포인트 전용)이 전체 앱을 죽이지 못하도록 **최상단 import 제거 후 `_prepare_image`/`_resize_image` 함수 내부 지연(lazy) import로 변경**. 이제 Pillow가 없어도 앱은 정상 기동(로그인·조회 정상), 이미지 업로드만 명확한 에러(이미지 처리 실패)로 처리됨. ※ 운영 복구하려면 이 수정본 재배포+FastAPI 재시작 필요. 4:3 크롭/리사이즈 기능을 쓰려면 운영 venv에 `pip install pillow` 후 재시작.

### [2026-06-12.07] 상품 이미지 등록 — 업로드 시 4:3 자동 크롭 + 800px 리사이즈(JPEG) 전처리
- **파일**: `backend/master_data/goods_image_cret_router.py`, `frontend/src/GoodsImageCret.jsx`
- **내용**: 기존엔 사용자가 올린 **원본을 그대로 FTP에 저장** → 본사 미리보기(원본)와 매장 표시(매장 측이 4:3 크롭·800px 리사이즈)가 달라 본사 의도와 매장 결과가 어긋났음. CubeStation 매장 수신 로직과 **동일한 Pillow 전처리**를 webCC 업로드에 이식해 본사≡매장 일치 + FTP 용량 절감. ① 라우터에 `from PIL import Image, ImageOps` 추가, 상수 `MAX_FILE_SIZE 300KB→10MB`, `MAX_WIDTH=800/ASPECT_W,H=4,3/JPEG_QUALITY=85` 신설. ② 헬퍼 `_prepare_image`(EXIF 회전 보정 + RGBA/P→RGB + 4:3 중앙 크롭)·`_resize_image`(800px 리사이즈 후 JPEG q85 bytes 반환) 추가(CubeStation `goods_image_cret_router.py`와 동일). ③ `upload_image`: 원본 그대로 업로드 대신 `_resize_image`로 전처리 후 업로드, **서버 파일명 확장자 `.jpg` 강제**(원본 파일명은 `original_name`으로 히스토리 보존), `file_size`는 리사이즈 후 크기로 기록(insert/update 공통). 원본 10MB 초과 시 400. ④ 프론트 안내 문구("원본 10MB 이하, 자동 800×600 JPEG 변환 / 비율 무관 4:3 자동 중앙 크롭")·크기 검증(300KB→10MB) 완화. Pillow 12.1.1 설치 확인, `Image.LANCZOS` 정상, 라우터 `py_compile` 통과. (CubeStation 측은 이미 4:3·800px라 재검사해도 결과 동일 — 영향 없음)

### [2026-06-12.06] 상품 이미지 등록 — 파일 선택 후 로딩(모래시계) 즉시 표시
- **파일**: `frontend/src/GoodsImageCret.jsx`
- **내용**: 파일 선택 후 모래시계 오버레이가 ~1초 늦게 뜨던 문제 개선. 원인은 `setUploading(true)`로 부모 리렌더 시 `DataGrid`(React.memo 미적용)가 매번 새로 그려졌기 때문 — `filteredGoods`가 매 렌더마다 새 배열로 생성되어 그리드가 불필요하게 리렌더되며 오버레이 페인트가 지연됨. ① `filteredGoods`를 `useMemo([goodsList, selectedMinor, imgFilter])`로 참조 안정화 → 업로드 등 무관한 state 변경 시 그리드 리렌더 방지(commit 경량화). ② `setUploading(true)` 직후 `await requestAnimationFrame×2`로 **오버레이가 먼저 페인트된 뒤 fetch 시작**하도록 변경. 참고: OS 파일 탐색기가 닫히고 change 이벤트가 발생하기까지의 지연은 브라우저/OS 영역이라 코드로 제거 불가하나, JS·렌더 측 지연은 제거됨.

### [2026-06-12.05] 상품 이미지 등록 — 업로드 중 모래시계(⏳) + "이미지 등록중입니다" 표시
- **파일**: `frontend/src/LoadingOverlay.jsx`, `frontend/src/GoodsImageCret.jsx`
- **내용**: 이미지 업로드/삭제 진행 중 사용자에게 명확한 진행 표시. 공용 `LoadingOverlay`에 **후방호환 `icon` prop** 추가 — 미지정 시 기존 스피너 그대로(다른 화면 영향 없음), 지정 시 해당 아이콘을 모래시계처럼 회전(`lo-hourglass` 키프레임: 0°→180°→360° 단계 플립, 1.8s). 상품 이미지 등록 화면의 업로드 오버레이에 `icon="⏳"` 전달, 문구를 `이미지 등록중입니다`(삭제 시 `이미지 삭제중입니다`)로 변경. 조회용 오버레이는 기존 스피너 유지.

### [2026-06-12.04] 상품 이미지 등록 — FTP 업로드 550(Could not create directory) 수정 + 오류 메시지 중복 제거
- **파일**: `backend/master_data/goods_image_cret_router.py`, `frontend/src/GoodsImageCret.jsx`
- **내용**: ① 이미지 업로드 시 `550 Could not create directory` 오류 수정. 업로드 폴더가 `{h_id}/{shop_id}`(예: `CC/0001`) 2단계 경로인데 `_ftp_ensure_dir`가 `ftp.mkd("CC/0001")`로 **다단계를 한 번에 생성**하려다, 상위 폴더(h_id)가 없는 첫 업로드에서 FTP 서버가 550 반환(대부분 FTP는 MKD 단일 단계만 가능). → 경로를 `/`로 나눠 **각 단계마다 cwd 시도 → 없으면 mkd 후 진입**하도록 변경(중첩 경로 안전 생성). cwd는 다단계 이동이 되어 기존 폴더/다운로드는 영향 없음. ② 화면 오류 메시지 중복("이미지 업로드 오류: 이미지 업로드 오류: …") 제거 — 백엔드 HTTPException detail이 이미 한국어 접두사를 포함하는데 프론트가 한 번 더 붙이던 것을, 업로드/삭제 catch에서 `e.message`를 그대로 표시(빈값 폴백 포함)하도록 수정.

### [2026-06-12.03] 상품분류 등록 — 소분류 목록 정렬 순서 변경
- **파일**: `backend/master_data/goods_kind_cret_db.py`
- **내용**: `fetch_minor_list`(소분류 조회, PC/모바일 공유)의 ORDER BY를 **`goods_major.sort_no` → `goods_major.gdmj_nm` → `goods_minor.sort_no` → `goods_minor.gdmr_nm`** 순으로 변경(요청 사양). 기존 정렬(대분류 sort_no/gdh_id 우선 + id 기준)에서 중분류 순서·중분류명 기준 그룹핑 후 소분류 순서·소분류명 정렬로 전환. 요청의 `goods_minor.gdmj_Nm`은 `goods_minor`에 없는 컬럼이라 실제 중분류명이 있는 `goods_major.gdmj_nm`으로 적용(이미 LEFT JOIN되어 있어 추가 비용 없음).

### [2026-06-12.02] 상품분류 등록(모바일) — 상위 분류 필수 검증 + 순서 0 삭제 허용
- **파일**: `mobile-frontend/src/GoodsKindCretMobile.jsx`
- **내용**: ① **상위 분류 미선택 시 저장 차단** — 소분류 저장 시 중분류(`gdmj_id`), 중분류 저장 시 대분류(`gdh_id`)가 비어 있으면 `${parentLabel}를 선택하세요.` 경고 후 저장 중단. TABS에 `parentKey`(minor→`gdmj_id`, major→`gdh_id`, higher→null) 추가해 `doSave`에서 `tab.parentKey` 유무로 분기(대분류 탭은 상위 없음). 기존엔 이름만 검증해 상위 분류 없이도 저장되던 것 방지. ② **순서(sort_no) 입력칸의 기본 0 삭제 가능** — 입력 `value={editItem.sort_no ?? 0}`+`onChange Number()||0`이 빈칸을 즉시 0으로 되돌려 0을 못 지우던 문제 → `value ?? ''` / `e.target.value === '' ? '' : Number()`로 변경해 빈칸 유지 가능. 저장 시점에 `row.sort_no`를 빈값/null이면 0으로 정규화해 백엔드(smallint)로 안전 전송.

### [2026-06-12.01] 상품분류 등록(모바일) — 신규 저장이 INSERT 안 되던 버그 수정(_isNew 누락)
- **파일**: `mobile-frontend/src/GoodsKindCretMobile.jsx`
- **내용**: 소/중/대분류 **신규 등록 시 "저장 완료"로 표시되나 실제 row가 INSERT되지 않던** 버그 수정. 백엔드 `save_minor`/`save_major`/`save_higher`는 행의 `_isNew` 플래그로 INSERT/UPDATE를 분기하는데(`is_new = r.get('_isNew', False)`), 모바일 `doSave`가 백엔드로 보내는 row에 `_dirty:true`만 넣고 **`_isNew`를 누락** → 신규 행도 UPDATE 분기로 진입. 신규 행은 `gdmr_id`가 빈값(서버 자동채번)이고 `_orig_gdmr_id`도 없어 `WHERE gdmr_id=''` → 0건 갱신. 그런데 `save_minor`는 `saved += 1`을 무조건 증가시켜 `{"saved":1}`을 반환 → 프론트가 "저장 완료"를 잘못 표시. PC `GoodsKindCret.jsx`는 신규 행에 `_isNew:true`를 세팅(컨트랙트 일치)했으나 모바일만 누락. 수정: `const row = { ...editItem, _dirty: true, _isNew: isNew };`로 컴포넌트 상태의 `isNew`를 그대로 전달. 3개 탭 공통 해결.

## 2026-06-11

### [2026-06-11.09] 매장등록 — QR 오더 유형 라디오 신설(SHOP_QR_TYPE)
- **파일**: `frontend/src/ShopCret.jsx`, `backend/master_data/shop_cret_db.py`
- **내용**: 연동 설정 QR 오더 그룹의 **'QR 오더 사용' 토글 오른쪽**에 **QR 오더 유형 라디오**(`SHOP_QR_TYPE varchar(10)`) 신설 — `찬다`(값 `CHANDA`) / `큐브QR`(값 `CUBEQR`). 토글 → 유형 라디오 → QR등록기능 토글(.05) 순으로 한 flex 행에 정렬, 기존 `.qr-card-toggle`과 동일한 점선 구분선(`margin-left:16px;padding-left:16px;border-left:1px dashed #cfe0fb`)으로 시각 통일. **QR 오더 사용(`qr_order_yn='Y'`)이 켜진 매장에서만 활성**(유형/등록기능 토글과 동일 게이팅 — 끄면 `opacity:.45`·조작불가, 값은 보존). 라디오는 QR 그룹 파란 테마 전용 CSS(`.qr-type-radio`/`.qr-type-opt`, active=`#dbeafe`/`#1e40af`) 사용. 백엔드 `fetch_shop_list` SELECT에 `ISNULL(shop.shop_qr_type,'CHANDA')` 추가(NULL 기존 매장은 기본 찬다 표시), `save_shop_rows`의 `update_cols`에 `shop_qr_type` 추가(INSERT/UPDATE 반영, 저장은 dirty row 전체 전송이라 컬럼 등록만으로 처리).

### [2026-06-11.08] 고객 관리(CustomerCret) 신규 — 개인정보 보호(마스킹+권한) 설계·구현
- **파일**: `backend/mask_utils.py`(신규), `backend/master_data/customer_cret_db.py`(신규), `backend/master_data/customer_cret_router.py`(신규), `backend/master_data/__init__.py`, `frontend/src/CustomerCret.jsx`(신규), `frontend/src/Mdi.jsx`, `docs/고객관리_개인정보보호_설계.md`(신규), `외부적용/db스키마/menu_cc.sql`(사용자 직접 등록)
- **내용**: PB `w_customer_cret`/`d_customer_cret`(CS버전, 개인정보 미보호)를 WebCC로 이식하며 **개인정보 보호**를 적용. `customer`가 이름+전화가 아니라 **주민/사업자번호·계좌·카드·주소·생일·수신동의까지 담은 풀 CRM 마스터**임을 SRD에서 확인 → 보호 방침 확정. **이식 제외**: `cs_rgst_nb`(주민/사업자번호)·`cs_bank_nb`(계좌) — SELECT·INSERT·UPDATE 어디서도 미사용(운영 컬럼 자체는 PB 호환 위해 보존). **마스킹 제외(노출)**: 멤버십 카드번호·생년월일·성별·결혼·기념일. **마스킹 대상**: 이름·전화3종·이메일·주소/우편번호·현금영수증번호·자유텍스트(특기/메모/정보). `mask_utils.py`에 `mask_name/tel/email/addr/postcode/text`+`mask_customer(row,unmask)` 공용화(RFM·영수증 재사용 가능). **마스킹은 백엔드 응답 직렬화 직전**(프론트 마스킹은 devtools 노출이라 금지). **편집-마스킹 구조**: 기본 보기=마스킹 읽기전용, 권한자(A/H/매장관리자)만 [🔒보기↔🔓편집] 토글로 `unmask=Y` 재조회 후 편집/저장 → 마스킹값 저장 사고 원천 차단. **대량노출 방지**: PB의 전체 retrieve+클라Filter() 방식 폐기 → **서버 검색+`TOP 2000`상한**, 전체매장(ALL) 조회 시 검색어 필수. `cs_id` 채번 'C'+5자리(h_id단위, PB ue_dw_validation 규칙). 삭제는 PB대로 미저장 신규행만 로컬제거(기존고객은 '사용'해제=탈퇴 후 저장 안내). **권한**: 화면접근 `ccu_st in(A,P,H,S,U)`(PB는 A/P/H였으나 매장이 자기 고객 관리하도록 S/U 확장), **매장(S)은 `_scope_shop_user`로 세션 h_id/s_id/shop_id 강제 스코핑**(파라미터 조작으로 타 매장 조회·수정 불가, UPDATE WHERE에도 매장조건), 원본 언마스킹은 A/H 또는 `shop_admin_yn='Y'`만(파트너 P·일반매장 S는 마스킹 유지). 화면은 §4/§5/§9/§14/§16 준수(PageToolbar 2열, ClearableInput/DateRangePicker, AbortController, _uid/_dirty·더블클릭 일괄, Alert/Confirm). 메뉴 `m_customer_cret`(부모 `m_cs_mng`, sort 601) 등록. 후속(별도): HTTPS·접속로그·엑셀통제.

### [2026-06-11.07] 생산관리 사용자 매뉴얼 신규 작성 + 디자인 전면 개편
- **파일**: `docs/manual/product/index.html`(신규), `docs/manual/생산관리매뉴얼.html`(개발자용 보존)
- **내용**: 기존 `생산관리매뉴얼.html`이 DB테이블·컬럼·메뉴ID 위주의 개발자용이라, 매장직원용 **쉬운 사용자 매뉴얼**을 신규 작성(코드/DB컬럼/용어 전부 제거, 화면에 보이는 그대로 단계 안내). 구성: ①한눈에보기(하루 흐름·핵심 3단어 생산량/남은수량/로스) ②처음 준비(생산품 등록·폐기원인 등록) ③생산량 입력(PC·모바일) ④마감: 로스입력(폐기·로스 읽는 법) ⑤점간이동(PC·모바일) ⑥FAQ·마감 체크리스트. 실제 화면 코드(`ProductCret`/`ProductEntryCret(Mobile)`/`StockMoveCret(Mobile)`/`StockAdjustEntryListMobile`) 기준으로 동작 반영. **디자인**: Pretendard 폰트, 블루 액센트(#378ADD)+따뜻한 페이퍼 톤, 본문 텍스트 무채색·박스 배경만 컬러(팁=파랑/주의=황색/위험=빨강), 좌측 고정 사이드바(검색 필터)+본문 720px 제한 GitBook/Stripe Docs 스타일. 스크린샷 4컷(모바일 3컷은 `.phone` 클래스로 최대 300px 축소·가운데정렬, PC 1컷은 전체폭): `prod_entry_mobile.png`/`waste_card_mobile.png`/`stock_move_mobile.png`/`stock_move_pc.png`, 미첨부 시 파일명 안내 플레이스홀더 표시. 매뉴얼 위치를 `docs/manual/product/index.html`로 이동하면서 그 자리에 잘못 옮겨졌던 개발자용 원본을 `생산관리매뉴얼.html`로 복원·보존(데이터 손실 방지).

### [2026-06-11.06] 상품 PLU 등록 — 가상분류(PLU분류) 삭제 기능 신설 + 매뉴얼 보완
- **파일**: `frontend/src/GoodsEasyCret.jsx`, `frontend/src/GoodsEasyCret.css`, `backend/master_data/goods_easy_cret_db.py`, `backend/master_data/goods_easy_cret_router.py`, `docs/manual/index.html`
- **내용**: 가상분류(gdtmr)만 삭제 가능한 기능 추가. 우측 설정 패널 [소분류 설정 저장] 아래 **[🗑 가상분류 삭제]** danger 버튼(`isTransform`일 때만 노출) → `ConfirmDialog`(type='error', 🗑️ 삭제 확인 헤더, 포함 PLU 건수 표시) → 확인 시 `DELETE /api/goods-easy-cret/transform-minor`. 백엔드 `delete_transform_minor`는 하위 변환PLU(`goods_transform`) 먼저 삭제 후 분류(`goods_transform_minor`) **하드 삭제**(고아 데이터 방지) — 파일 주석상 gdtmr는 '추가/삭제 자유', 기존 `delete_transform_plu`도 하드삭제라 일관성 유지. 가상분류는 표시용 매핑이라 실제 `goods`·매출엔 영향 없음. 일반소분류(gdmr)는 삭제 불가(버튼 미노출 + 백엔드 gdtmr 테이블만 대상이라 이중 안전). 기존 router에 메서드만 추가라 main.py 등록 불필요. `ConfirmDialog`에 `type={confirmDlg.type}` 전달 누락분 보강. 매뉴얼 7.6 섹션에 추가/삭제 안내 박스 확장 + '저장·삭제 동작'에 PLU 1건 삭제 vs 분류 전체 삭제 구분 단계 추가.

### [2026-06-11.05] 매장등록 — QR등록기능 사용 토글 신설(SHOP_QR_CARD_YN)
- **파일**: `frontend/src/ShopCret.jsx`, `backend/master_data/shop_cret_db.py`
- **내용**: 연동 설정의 QR 오더 그룹에 **'QR등록기능 사용'** on/off 토글 추가(`SHOP_QR_CARD_YN char(1)`, Y=사용=역방향 QR). QR 오더 유형 라디오 오른쪽에 점선 구분선과 함께 배치, 기존 `.detail-toggle` 스타일 재사용. **QR 오더 사용(`qr_order_yn='Y'`)이 켜져 있을 때만 활성**(유형 라디오와 동일 게이팅 — 끄면 `opacity:.45`·조작불가, 값은 보존). 라벨 옆 InfoTip(`?`) 툴팁 추가("미리 만들어놓은 QR카드를 테이블에 등록하는 방식"). 토글 박스(200px)에서 `?` 아이콘이 `overflow:hidden`에 잘리던 것 → 라벨 `overflow:visible`로 해제. 백엔드 `fetch_shop_list` SELECT에 `ISNULL(shop.shop_qr_card_yn,'N')` 추가, `save_shop_rows`의 `update_cols`에 `shop_qr_card_yn` 추가(INSERT/UPDATE 반영).

### [2026-06-11.04] 선불카드 등록 시 충전이력(prepaid_card_entry) 1행 자동 생성 + 스키마 검증
- **파일**: `backend/etcRtv/PrepaidCardRtv_db.py`
- **내용**: 마스터 일괄등록 시 카드 1건당 `prepaid_card_entry` 충전이력 1행을 **같은 트랜잭션**으로 함께 생성. `ppce_no=1`(신규 카드라 첫 순번), `ppce_st='S'`(충전)·`bc_st='C'`(현금), `ppce_amt`/`ppce_crg_cash_amt`=총충전, `ppce_add_amt`=총충전·`ppce_use_amt`=총사용·`ppce_avb_amt`=가용(마스터 총액과 동일), 마일리지 0, `memo='일괄등록(이관)'`. `H:\webCC\외부적용\db스키마\PREPAID_CARD_ENTRY.sql` 대조 검증 — **NOT NULL 누락 발견**(`CRET_USRID`,`CRET_DT`) → `cret_usrid=username`·`cret_dt=GETDATE()` 보강, `b_id`도 채움. PK=`(H_ID,S_ID,PPC_NO,PPCE_NO)`(SHOP_ID 미포함). MEMO는 varchar라 cp949/utf-8 varchar 바인딩으로 한글 정상(ntext 이슈 없음).

### [2026-06-11.03] 선불카드 등록 탭 — 엑셀 헤더/열위치 매핑·양식 확인팝업·도움말
- **파일**: `frontend/src/PrepaidCardRtv.jsx`
- **내용**: ① 엑셀 등록일이 헤더명 불일치로 전부 오늘로 찍히던 문제 — `normalizeDate`를 Date객체(로컬 연월일, 타임존 하루밀림 방지)·엑셀 일련번호(`XLSX.SSF`)·`YYYYMMDD`/`YYYY-MM-DD`/`.`/`/` 문자열까지 처리하도록 견고화하고 today 자동폴백 제거(빈값은 빈값). 날짜 헤더 키워드 자동 인식(`resolveCretField`). ② "헤더명 말고 자리(A,B,C…)로" 요청 반영 — 헤더 인식 시 이름 매핑(순서무관), 미인식 시 **열 위치 순서 매핑**(A=발급매장,B=카드번호,C=총충전,D=총사용,E=가용,F=등록일,G=사용)으로 자동 전환(머릿글 행 자동 스킵). ③ 양식 다운로드 클릭 시 `ConfirmDialog` 확인 추가. ④ 초기화 옆 `❓ 도움말` 버튼 신설 → 안내문을 팝오버(좌측정렬, 바깥클릭 닫힘)로 이동.

### [2026-06-11.02] 선불카드 등록(6번째 탭) 신설 + 백엔드 등록 API
- **파일**: `frontend/src/PrepaidCardRtv.jsx`, `backend/etcRtv/PrepaidCardRtv_db.py`, `backend/etcRtv/PrepaidCardRtv_router.py`
- **내용**: 선불카드현황에 6번째 탭 **'선불카드 등록'** 추가 — **브랜드 이상 권한**(`ccu_st` R/S/U 제외 + CC마스터)만 신규·저장 가능. 편집 그리드(`_uid`/`_is_new`/`_dirty`, §14)에서 신규 버튼으로 행 추가, 발급매장(select)·카드번호·총충전·총사용·가용·등록일·사용여부 입력. 엑셀 업로드/양식 다운로드 지원(타 POS 일괄 이관용). 저장 → `POST /api/etcRtv/prepaidCard/cardCret` → `insert_prepaid_cards`: `prepaid_card`에 `s_id='ALL'`·잔액컬럼 직접 세팅·`ppc_st=''`(정상=PB `values="정상\t/"`)으로 INSERT, 브랜드 매장목록 1회 로드 후 행별 검증(카드번호 중복·매장ID 존재), 성공 카드번호(`inserted_nos`) 반환해 그리드에서 제거.

### [2026-06-11.01] 선불카드현황 툴바 2줄 레이아웃 + CLAUDE.md 준수 정리
- **파일**: `frontend/src/PrepaidCardRtv.jsx`
- **내용**: 상단 5개 기능버튼이 우측 끝에 정렬되지 않던 문제 — `PageToolbar`를 `toolbar-dates-below` wrapper로 감싸 **2줄 레이아웃**(1열 브랜드/매장+버튼 우측끝, 2열 기간 등) 적용(§5). 탭 버튼 `type="button"` 추가(§5). 검색 input/시간대 select에 공용 `INPUT_STYLE` 적용(§4). `showMsg`에 type(success/error/warning) 도입 + `AlertDialog type` 전달(§16). 세부내역 팝업의 `input[type=date]` → `DateRangePicker` 교체(§7).
