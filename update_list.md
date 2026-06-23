# WebCC 개발 · 수정 이력 (update_list)

> 채팅방에서 진행한 프로그램 수정/개발 내역 기록.
> **최근 내역이 상단** — 날짜별로 묶고, 같은 날짜 안에서도 최근 작업이 위에 오도록 기록.
> 순번: `YYYY-MM-DD.NN` (NN = 그날 작업 순번).

---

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
