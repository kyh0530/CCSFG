# WebCC 개발 · 수정 이력 (update_list)

> 채팅방에서 진행한 프로그램 수정/개발 내역 기록.
> **최근 내역이 상단** — 날짜별로 묶고, 같은 날짜 안에서도 최근 작업이 위에 오도록 기록.
> 순번: `YYYY-MM-DD.NN` (NN = 그날 작업 순번).

---

## 2026-06-12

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
