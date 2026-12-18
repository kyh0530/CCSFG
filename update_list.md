# WebCC 개발 · 수정 이력 (update_list)

> 채팅방에서 진행한 프로그램 수정/개발 내역 기록.
> **최근 내역이 상단** — 날짜별로 묶고, 같은 날짜 안에서도 최근 작업이 위에 오도록 기록.
> 순번: `YYYY-MM-DD.NN` (NN = 그날 작업 순번).

---

## 2026-12-18

### [2026-12-18.01] [CCSFG] 취소원인 등록 — 새 줄에 ID 를 넣으면 저장되지 않고 '저장 완료'만 뜨던 것
- **파일**: `backend/master_data/del_pps_cret_db.py`, `frontend/src/DelPpsCret.jsx`
- **내용**: 사용자 신고(SFGTEST, 취소·반품 분류 탭 신규 저장 안 됨). 서버가 'ID 가 비면 새 줄'로만 판단해, 새 줄에 ID 를 직접 넣으면 UPDATE 로 가서 0건 바뀌고도 성공으로 알렸다(취소·반품 탭도 같음). → 새 줄은 화면 표시(_new)로 INSERT(ID 를 넣었으면 그 ID, 이미 있으면 안내, 비우면 자동 번호), 고칠 줄이 없으면 오류로 알림. ID 칸은 새 줄에서만 입력, 10바이트 한도, 비우면 '(자동)'. 이름·출력 명칭 50바이트·Memo 200바이트 한도(DEL_PPS·DEL_PPS_MINOR varchar). writecheck: 새 줄 INSERT·자동 번호·같은 ID 안내·없는 줄 수정 오류 확인.

## 2026-12-17

### [2026-12-17.04] [CCSFG] DB 백업 파일을 다른 장비로 복사하는 스크립트
- **파일**: `docs/deploy/server/copy_backup.ps1`(신규)
- **내용**: 백업이 DB 와 같은 서버(E 드라이브)에만 있어 서버 고장 때 함께 잃을 수 있음 → 05시 백업 뒤 06:30 에 최신 CUBECENTER_backup_*.bak 하나를 공유 폴더로 복사, 크기 대조, 복사가 성공했을 때만 7일 지난 복사본 삭제, 결과는 copy_backup.log. 받는 주소($To)는 서버에서 채운다. 가짜 파일로 성공·백업 없음·오래된 백업·연결 안 됨 확인(실서버 실행 전).

### [2026-12-17.03] [CCSFG] 배포 전 재점검 — 매장 값이 빈 고객 목록 요청·근태 시각 덜 넣은 입력·조회 중 매장 변경
- **파일**: `backend/master_data/customer_cret_db.py`, `frontend/src/pbdw/PbReport.jsx`, `frontend/src/SuwRtvTerm.jsx`
- **내용**: 2026-12-17.01 변경을 다시 검토해 찾은 것. ① 고객 목록 매장 조건을 바꾸면서 매장이 빈 값이면 브랜드 전체가 나오게 된 것 → 전처럼 결과 없음. ② 기간별 근태조회 출근·퇴근 칸에 날짜만 넣고 시각을 비우면 빈 값으로 바뀌던 것 → 원래 값으로 되돌림. ③ 직원별 근태조회에서 조회 중에 매장을 바꾸면 이전 매장 내역이 뒤늦게 나오던 것 → 조회를 끊음. 사용 가능한 모든 화면 열기와 같은 이름 칸 수정이 닿는 화면 조회 확인.

### [2026-12-17.02] [CCSFG] DB 상태 [지금 접속자] 탭 — 웹에 로그인한 사람 보기 (주인 계정만)
- **파일**: `backend/online_users.py`(신규)·`main.py`·`db_status_router.py`, `frontend/src/DbStatus.jsx`·`fetchUtils.js`
- **내용**: 사용자 지시. 로그인 세션(서버 메모리)에 로그인 시각·IP·기기·지금 화면을 더 적고 `GET /api/db-status/online`(CC·CCSFG·CUBE 외 403)으로 보여 줌 — DB 조회 없음, 세션 토큰은 응답에 없음. 상태 = 5분 안에 사용 '사용 중', 넘으면 '쉬는 중', 30분 지나면 빠짐. 지금 화면은 모든 요청에 붙는 `X-Page-Id` 머리말, IP 는 Nginx 의 X-Real-IP(프록시에서 온 요청만). 30초마다 새로고침 가능. 로컬 확인(미로그인 401).

### [2026-12-17.01] [CCSFG] 신화푸드 회신(47.ECOUNT I/F ~ 117.근태 기초정보 등록) 반영 — 고객관리·입출금관리·근태관리
- **파일**: 공용 `frontend/src/page-common.css`·`DataGrid.jsx`·`pbdw/PbReport.jsx`·`ccsfgMenuMap.js`·`Mdi.jsx`, `backend/pbdw/srd_parser.py`·`srd/`(3개 추가)·`srd_bundle.py` / 근태 `SuwRtvTermAll.jsx`·`SuwRtvTerm.jsx`·`SuwRtvDay.jsx`(신규), `backend/suser_work/suw_rtv_pb_db.py`·`suw_rtv_pb_router.py`(신규), `SuserSalaryAnalysis.jsx`·`suser_salary_analysis_*.py` / 입출금 `ExpensePbCret.jsx`·`ExpenseMinorCret.jsx`(신규)·`ExpenseCret.jsx`, `backend/expense/expense_cret_*.py` / 고객 `CustomerCret.jsx`·`CustomerMinorCret.jsx`·`CustomerPickRtv.jsx`·`CustomerShopTickRtv.jsx`, `backend/master_data/customer_cret_db.py`, `backend/business/customer_rtv_common.py`·`customer_pnt_rtv_db.py` / 매뉴얼 11개 화면·`wizards.json`
- **내용**: 디지털혁신팀 회신(`신화푸드_CubeCenter_메뉴사용조사_2026-12-17.xlsx`, 새 비고 16건 중 95번은 '진행중'). PB 원본(SRW/SRD)과 대조.
  - **88·101·103 선택 표시 없음**: 공용 CSS 가 라디오 동그라미를 숨기고 글자를 `<span>` 으로 감싼 것만 강조 → span 없는 라디오도 강조(같은 모양을 쓰는 다른 화면도 함께).
  - **88·96 가입 매장이 코드로**: PB SQL 에 `shop_id` 칸이 둘(매장명·코드)인데 뒤의 값이 덮어씀 → `srd_parser` 가 둘째 칸을 `shop_id_1` 로(PB 객체 이름과 같음).
  - **89 1만 명 제한 · 97 조회 제한**: 고객 찾기 10만 명·고객 관리 5만 명. 고객 찾기는 쓰는 칸만 읽고 매장명은 한 번에, 매장을 고르면 (H_ID,S_ID,SHOP_ID) 인덱스를 매장까지. 서현궁 1만 7천 명 전부 나옴.
  - **93 매장 선/미수 월별 내역**: 정상(매장 전체 11월 13개 매장 나옴). 서현궁은 2026-11 에 선수금 거래만 있고 PB SQL 도 선수금을 빼서 빈 것 → 안내 문구 추가.
  - **96 구매 상품 합계**: 24-03-01 의 23,520 은 매출이 아니라 포인트 자동 소멸 23,520P. 실제 구매는 23-02-13(784,000원, 그 기간으로 조회하면 8개 상품) → 안내 문구 추가. 포인트 내역 Memo 는 사유라 가리지 않음.
  - **97 고객 관리**: PB d_customer_cret 칸 이름·순서 그대로(기념월일·가입유형·주소2~4·H/S/Shop Id·매장명 추가, '사용'→'탈퇴'), [원본 보기], 분류명(분류는 SHOP_ID 'ALL' 로 저장되는데 고른 매장만 찾아 비던 것).
  - **98 고객 분류**: webCC 칸(유료회원·금액·유효기간·기본회원분류) 숨김(값은 유지), H Id·S Id 추가.
  - **107·108 입출금 계정·분류**: webCC 통합 화면 → PB 화면 두 개(d_expense_cret·d_expense_minor_cret). 전 화면은 [신규]가 없는 함수(setLiveFilter)를 불러 멈추던 결함도 있었음.
  - **110·111·112 근태 조회**: webCC 화면 연결을 빼고 PB 화면 3개. 기간별은 매장 전체 하루 204초 → 2.4초(조인 순서 고정, 1,212건 같음).
  - **113 일용직 근태조회**: 재현 안 됨(브랜드 125개 고르기·조회 정상, 11월 한식사업부 2건). 회신 계정·화면 확인 필요.
  - **115 추가 비용 내역 탭**: PB 에서 꺼진 탭으로 잘못 보고 뺐던 것 → 추가(엑셀등록·양식·매장 ID 내려받기·저장·전체 삭제, INTERFACE_DATA 'SALARY_ETC').
  - 점검: pbdw_check 3개 Seek, perfaudit 16개 GET 문제 2(고객 목록 매장 조건 → 고침), writecheck EXPENSE·EXPENSE_MINOR·SUSER_WORK·INTERFACE_DATA·CUSTOMER 저장 키 Seek + 막는 경로(길이·퇴근<출근·사용 중 삭제), lockaudit N1·N2·N4 0. 로컬 서현궁 조회 확인.
  - 저장 확인(사용자, SFGTEST 로 · SSMS):
    - S-121 입출금 계정·분류 추가·수정·삭제: `SELECT EPS_ID, EPS_NM, EPSMR_ID, EPS_DPS_YN, LIVE_YN, CRET_USRID, CRET_DT, MOD_USRID, MOD_DT FROM EXPENSE WITH(NOLOCK) WHERE H_ID='SFGTEST' AND S_ID='<브랜드>' AND SHOP_ID='ALL' ORDER BY EPS_ID DESC` (분류는 EXPENSE_MINOR) — 새 줄 A+5자리, 삭제면 줄 없음
    - S-122 직원별 근태조회 저장: `SELECT SUW_DT, SUWS_ID, SUW_SHOP_ID, SUW_ABS_YN, MEMO, CRET_USRID, MOD_USRID FROM SUSER_WORK WITH(NOLOCK) WHERE H_ID='SFGTEST' AND S_ID='<브랜드>' AND SHOP_ID='<매장>' AND SUSER_ID='<직원>' AND SUW_DT BETWEEN '<시작>' AND '<끝>'` — 기록 없던 날은 S00015·Q 로 새 줄
    - S-123 기간별 근태조회 저장: 위와 같은 조건으로 `SUW_FM_TM, SUW_TO_TM, SUW_TOT_TM, MEMO` — 분 다시 계산, 메모 '관리자 ID: …'
    - S-124 추가 비용 내역: `SELECT SHOP_ID, IFD_AMT1, IFD_AMT2, IFD_AMT3, IFD_AMT4, CRET_USRID, MOD_USRID FROM INTERFACE_DATA WITH(NOLOCK) WHERE H_ID='SFGTEST' AND IFD_DT='<월 1일>' AND IFD_NO='SALARY_ETC'` — 삭제면 줄 없음
    - S-125 고객 관리 주소2~4: `SELECT CS_2ND_ADS_INFO, CS_3RD_ADS_INFO, CS_4TH_ADS_INFO, MOD_USRID, MOD_DT FROM CUSTOMER WITH(NOLOCK) WHERE H_ID='SFGTEST' AND CS_ID='<고객>'`

## 2026-12-14

### [2026-12-14.03] [CCSFG] 첨부파일 미리보기·다운로드가 'cp949 codec can't decode' 오류로 실패하던 것
- **파일**: `backend/if_ftp_db.py`
- **내용**: 매장 정보 조회에서 한글 이름 첨부파일(예: 신화케이푸드_서현궁백현점.pdf)을 [미리보기]·[다운로드] 하면 오류가 났다. FTP(FileZilla, ccftp)는 cp949 이름으로 요청해도 파일은 보내면서 응답 줄 `150 … "/SHINHWA/SHOP/신화….pdf"` 의 경로를 UTF-8 로 돌려주는데, ftplib 가 응답을 cp949 로 엄격히 읽다 UnicodeDecodeError 로 받기 전체를 실패 처리했다. 응답 줄만 못 읽는 글자를 바꿔 읽는 `_FTP`(getline) 로 연결 — 보내는 명령의 파일 이름 글자 방식(cp949 먼저, 안 되면 utf-8)은 그대로. 공용 첨부 모듈이라 입출금 내역·기안·매장 등록·일용직 첨부 받기·지우기도 같이 바로잡힘. 확인: 한글 이름 3개 받기 OK, 없는 파일은 550 으로 '파일 없음' 안내.

### [2026-12-14.02] [CCSFG] 표를 정렬한 뒤 줄을 누르면 다른 줄이 골라지던 것 (매장 등록 등)
- **파일**: `frontend/src/DataGrid.jsx`, `frontend/src/ShopCret.jsx`
- **내용**: 매장 등록에서 왼쪽 목록을 매장ID로 정렬한 뒤 매장을 누르면 오른쪽에 다른 매장 정보가 나왔다. DataGrid 가 칸 편집(onCellChange)·칸 더블클릭은 정렬 전(원본 data) 번호로 바꿔 넘기면서 줄 클릭(onRowClick·onRowDblClick·키보드 위아래)만 정렬된 자리 번호를 넘겨, 번호로 `data[번호]` 를 찾는 화면(매장 등록·고객 등록·상품 분류·근무 등록 등 19곳)이 정렬 뒤 다른 줄을 골랐다. DataGrid 에서 줄 클릭도 원본 번호로 넘기고(`toOrigIdx`), 화면이 주는 `selectedRowIndex`(원본 번호)는 정렬된 자리로 바꿔 강조한다(`toSortedIdx`) — 화면 수정 없이 모두 바로잡힘. 매장 등록은 누른 줄의 `_uid` 로 찾게 하고, DataGrid 에 없는 `selectedRow` 대신 `selectedRowIndex` 로 강조를 넘김.

### [2026-12-14.01] [CCSFG] 서버 기록 출력에서 줄표 등 글자 때문에 처리가 멈추던 것
- **파일**: `backend/main.py`
- **내용**: 신규 DB 서버 전환 중 실서버 service.log 에서 발견 — CCSFG 로그인 때 `[WARN] cc_user 정보 조회 실패: UnicodeEncodeError: 'cp949' codec can't encode character '\u2014'`. 실서버는 기록 출력이 cp949 라 print 문구의 줄표(—)를 찍다가 예외가 나 그 처리가 중간에 끊겼다(이번 경우는 cc_user 에 없는 주인 계정 안내 줄이라 결과 영향 없음, 일반 계정 로그인은 그 문구를 찍지 않아 영향 없음). 백엔드 시작 때 stdout·stderr 를 errors="backslashreplace" 로 바꿔, 출력할 수 없는 글자는 \uXXXX 로 찍고 처리는 계속되게 함.
  - 확인: cp949 출력에서 줄표가 든 문구를 찍어도 오류 없이 \u2014 로 나옴, main.py 문법 확인. 실서버 반영은 다음 배포 때.

## 2026-12-11

### [2026-12-11.04] [CCSFG] PB 표 머리줄 위·합계 줄 아래 틈으로 데이터가 비치던 것
- **파일**: `frontend/src/pbdw/PbReport.jsx`(PbGridTable)
- **내용**: 사용자 신고(일 매출 현황 캡처). 표를 감싼 스크롤 칸에 안쪽 여백(padding 8px)이 있으면 고정 머리줄(sticky top)·합계 줄(sticky bottom)이 그 여백 안쪽에 붙어 위·아래 8px 틈이 생기고, 스크롤할 때 그 틈으로 데이터가 보였다. 같은 모양으로 PbGrid 를 감싼 화면이 여럿이라 공용 표에서 고침 — 화면이 뜰 때 가장 가까운 스크롤 칸의 위·아래 여백만 0 으로 한다(좌우 여백은 그대로, 화면을 닫으면 되돌림, 엑셀 내보내기 때는 안 함). 처음에는 붙는 위치를 여백만큼 당겼는데(top: -8px) 맨 위·맨 아래에서 머리줄·합계 줄이 8px 흔들려(사용자 지적) 이 방식으로 바꿈.
  - 확인: 로컬 일 매출 현황(서현궁 12-11, 28줄), 창 높이를 줄여 스크롤 0·1·4·8·12px·중간·끝 직전·끝에서 머리줄 위 틈과 합계 줄 아래 틈이 모두 0px(움직임 없음), 맨 위·맨 아래 캡처로도 확인.

### [2026-12-11.03] [CCSFG] 매장 계정이 다른 매장 자료를 받지 못하게 (매장 계정 jj005 점검)
- **파일**: `backend/common_db.py`(`scope_violation`·`require_session_scope`), `backend/main.py`(미들웨어 `_scope_guard`), `backend/business/` stt_bsn_gd·bsn_mst_term_analysis·bsn_mst_month·bsn_ccl_term_analysis·stt_bsn_crg·bsn_freeform·stt_bsn_mst_shop_day·bsn_gap_analisys·bsn_mst_custom_bill_rtv·customer_style_rtv·sorder_bsn_mst_mix `_router.py`, `backend/bsnManagement/bsn_mst_shop_term_router.py`, `CLAUDE.md` §4
- **내용**: 사용자 지시(매장 계정 jj005 = 올킹 구미자작나무로 다시 점검). 로컬에서 그 계정 메뉴 52개·탭 전부 [조회] — 오류 없음(카드승인 입금 현황 503 은 개발 PC 예외). 화면이 부른 조회 주소 92종의 매장만 바꿔 다시 불러 봄.
  - 문제: 주소의 매장을 다른 브랜드 매장(서현궁)으로 바꾸면 상품 분석(ABC·교차·상품별·분류 목록)·기간 대비·월별 분석·반품 조회가 그 매장 자료를 돌려줬다(화면에서는 매장이 잠겨 있어 보통은 안 보임). 매장을 ALL 로 바꾸면 같은 브랜드 다른 매장 매출이 나오는 곳도 있었다(매장별 일자분석·차이 분석·육류빌·매장별 매입비율·결제 분석 부가세·영업일보 기간·방문객 유형 등).
  - 고침 ① 모든 API 앞 공통 검사: 주소의 h_id·s_id·shop_id 가 로그인 범위를 벗어나면 403 (`common_db.scope_violation`, 끄기 `.env WEBCC_SCOPE_GUARD=N`). 'ALL' 은 통과 — 고객·분류처럼 브랜드 공통 자료를 매장 계정도 ALL 로 부르기 때문. 매장 계정 화면이 실제로 부른 주소 674개 중 걸리는 것 0.
  - 고침 ② 매출 조회 API 21곳은 매장 계정의 ALL 까지 막음(`common_db.require_session_scope` = 로그인 확인 + check_session_scope). 앞서 파일마다 넣었던 `_scope` 도움 함수는 이 공통 함수로 합침.
  - 확인: 다른 브랜드 매장 92종 모두 403, 내 매장 모두 정상, ALL 로 나오는 것은 분류·코드·고객·매장 이름 목록과 매장별 분석_본사용 브랜드 합계 2개 탭뿐. 매장 계정으로 고친 화면 13개 다시 열어 정상, 주인 계정 브랜드 전체 조회 11개 화면 403 없음. 주인 계정 전용(DB 상태·개발 이력·SQL 보기·오류 기록·DDL·이상 신호·비즈니스 인사이트) 14개 API 는 매장 계정에서 모두 403, 메뉴에도 없음.
  - 남김: 기안 관리·전자계산서 관리는 매장 계정에 메뉴가 보이지만 서버가 막아 '매장 권한이 없습니다' 안내가 뜸(본사 단위 자료로 설계). 육류빌/식사빌 현황 브랜드 전체 11일 41초(PB SQL 실행 자체, 한 매장은 2.4초) — 오픈 뒤 검토.

### [2026-12-11.02] [CCSFG] 오픈 전 최종 점검 (전체 화면·API·잠금·권한)
- **파일**: `frontend/src/ShopCfgShopDialog.jsx`, `backend/common_db.py`, `backend/db_watch.py`, `backend/.env.example`, `docs/ccsfg-spec.md`(4-1), `CLAUDE.md` §30, `docs/perf-audit.md`·`docs/tools/perfaudit_out.json`(다시 생성)
- **내용**: 사용자 지시(일요일 오픈 전 막바지 점검). 운영 DB 쓰기 없음.
  - 화면: 로컬에서 CCSFG·한식사업부 서현궁으로 메뉴 117개·탭 254개를 열고 [조회]만 눌러 봄(저장·삭제 안 누름) — 오류 창·서버 오류·화면 멈춤 0. 예외 2건은 정상: 카드승인 입금 현황 503(개발 PC 에서 ERP 연결 서버 SH_KRP 안 됨 → 실서버에서 확인), SMS 400(시험 계정에 SMS 환경등록 없음 — 안내 문구가 나옴).
  - 고침: 화면 디자인 관리의 매장 고르기 창 — 인증 DB 에 같은 인증 아이디가 두 번 등록된 매장(2건)이 있어 React 키가 겹침 → 줄마다 다른 키. 풀 연결 때 세션 번호 읽기를 잠금 설정과 분리(실패해도 '잠금 설정 실패' 경고와 섞이지 않게). 막힘 기록 센터 기본값을 CC1 고정 → `WEBCC_CENTER_IDS` 첫 센터. 전환 체크리스트·설정 예시에 `WEBCC_CCSFG_CC_ID=CCSFG` 추가(빠뜨리면 아이디 CCSFG 가 CC1 로 가려 함).
  - API 전수(perfaudit, 실행 없이 계획만): 문제 SQL 21 → 19, 새로 생긴 것 없음. 서버 오류 12·컴파일 실패 3 은 신화푸드 메뉴에 없는 webCC 화면과 점검 방식(빈 결과) 탓, SH_KRP 는 개발 PC 예외.
  - 잠금 정적 점검(lockaudit): 어제와 같음(N1·N2·N4 0). 로그인 확인 없는 API 는 864개 중 5개 — 첫 화면·상태 확인·로그아웃·출퇴근 매장 확인·알림 키(모두 의도).
  - 빌드·백엔드 문법·라우트 중복 정상. 화면 코드: 브라우저 alert/confirm 0(AI 관리 화면의 confirm 은 자체 확인 창 함수).
  - 속도: 영업일보 ART·AK 1.2초(12-10 오전 120초 시간 초과 → 같은 날 고친 것 확인). 통장거래 현황 첫 조회 23초는 '최종 반영 시간'(본사 통장 거래 전체 MAX, PB 그대로)이 디스크에서 처음 읽을 때만 — 다시 0.3초. 고객 포인트 소멸 4초·계좌별 잔액 7.6초(PB SQL, NOLOCK). 일 매출 상세 현황 상품 탭 한 매장 한 달(2만 줄) 34초 — PB 양식 SQL 그대로라 오픈 뒤 검토.

### [2026-12-11.01] [CCSFG] 매뉴얼 전체 점검
- **파일**: `frontend/public/manual/screens/` 19개(m_63·m_bsn_close·m_bsn_close_suw·m_card_info_cret·m_commoncd_mng·m_component_cret·m_cs_pnt_check·m_customer_merge_cret·m_customer_style_cret·m_pos_printer_cret·m_print_event_amt·m_shoppt_cret·m_shop_asset_cret·m_shop_sv_cret·m_shpo_cret·m_van_cret·m_매장정보조회·m_직원현황·m_etax_cret), `frontend/public/manual/quick.html`, `frontend/scripts/gen-manual-menu.mjs`, `backend/manual_history_data.py`
- **내용**: 사용자 지시. 메뉴·설명 페이지·그림 짝, 페이지 절, 링크·앵커, 등록 순서 안내 68단계, 개발 용어, 글자 깨짐, 화면 코드가 설명보다 나중에 바뀐 것을 점검.
  - 고침: 18곳의 메뉴 위치·대메뉴 표시가 「환경관리」였음 → 실제 대메뉴(기본환경관리 11 · 매장관리 7). 고객통합·고객포인트 검증에 「이럴 때 씁니다」가 없어 화면 안내서 한 줄 설명이 비어 있었음. 생성기가 「따라 하기」 아래 작은 제목이 있으면 단계를 못 읽어 봉사료 분석·영업일보 안내서가 비어 있었음. 전자계산서 설명의 '공급가액' 풀이. 화면 안내서 맨 위에 화면 구성 저장.
  - 이상 없음: 깨진 링크·앵커 0, 깨진 글자 0, 위자드 단계 모두 화면·탭 연결. 코드가 나중에 바뀐 64곳은 분리 커밋(11-05)·도움말 연결(12-03)·같은 작업에서 설명도 고친 경우, 또는 화면에 안 보이는 정리라 내용 수정 필요 없음.
  - 남김: 재고관리 3화면(기간별 재고 분석·재고조정 원인등록·재고조정/폐기 등록)은 설명 페이지·그림 없음 — 신화푸드는 재고관리 메뉴가 꺼져 있어 보이지 않음. 31페이지는 「화면 보는 법」 또는 「알아 두세요」 절이 없음(내용이 짧은 등록 화면 위주).

## 2026-12-10

### [2026-12-10.07] [CCSFG] DB 상태 — 막힘·오래 걸린 실행 10일 기록
- **파일**: `backend/db_watch.py`(신규), `backend/main.py`(lifespan), `backend/common_db.py`(`get_db`·`ConnectionPool.spid`), `backend/db_status_router.py`(GET /log), `frontend/src/DbStatus.jsx`([기록 (10일)] 탭), `backend/.env.example`, `CLAUDE.md` §30, `backend/dev_history_data.py`
- **내용**: 사용자 지시 — 직원이 영업시간에 고객 전체를 찾아 DB 가 막히고 매장이 멈춘 적이 있어, 그런 실행을 남기고 당사자에게 알리려 함.
  - 웹 서버가 10초마다 시스템 정보(DMV)만 읽는다(CC1 한 번 약 8ms). 막힘 = 다른 작업을 5초 넘게 기다리게 한 맨 앞 세션, 오래 실행 = 30초 넘게 돈 요청(남을 기다린 시간 제외). 아무것도 끊지 않음.
  - 남기는 것: 시작·끝·걸린 시간, 기다린 수·PC, 막힌 표, PC 이름·IP, SQL 과 그 안의 매장. 웹이면 아이디·주소까지. 전화번호와 고객 검색어는 가림. 예전 프로그램은 DB 계정이 같아 사람 이름은 안 나옴.
  - 저장 `backend/logs/db_watch/날짜.jsonl`, 오늘 포함 10일치만(센터 DB 에 쓰지 않음). 줄을 누르면 자세히 + [알림 글 복사].
  - 센터 = `WEBCC_DB_WATCH_CC`, 비우면 `WEBCC_CCSFG_CC_ID`, 그것도 비면 CC1. 끄기 `WEBCC_DB_WATCH=N`.
  - 확인: 신규 서버에서 우리 접속끼리 만든 막힘·긴 계산이 각각 한 건으로 시작~끝 기록됨.

### [2026-12-10.06] [CCSFG] DB 상태 — 세션 [끊기] (일반 사용자 접속만)
- **파일**: `backend/db_status_db.py`(`_judge`·`kill_session`), `backend/db_status_router.py`(POST /kill), `frontend/src/DbStatus.jsx`, `CLAUDE.md` §30, `backend/dev_history_data.py`
- **내용**: 사용자 지시 — 막힘 사슬(막는 세션)과 '10초 넘게 열린 트랜잭션'에서 KILL. 서버 작업 등 중요한 작업은 제외. 주인 계정(CC·CCSFG·CUBE)만.
  - 끊을 수 있는 것: 프로그램 이름이 없는 접속(포스·예전 프로그램)과 CCSFG-WEB. 나머지(SQLAgent·SSMS·연결 서버·Python·PHP 등)는 보호.
  - 그중에서도 보호: 윈도우 계정·DB 서버에서 직접 실행 / 백업·복원·인덱스·구조 변경 / 저장 프로시저 실행 중(마감·집계) / 쓴 양 50MB 초과(되돌리기 오래 걸림) / 되돌리는 중 / 다른 세션에 막혀 있는 중간 세션(맨 앞을 끊어야 풀림).
  - 끊기 직전에 서버가 세션 번호 + 접속 시각으로 같은 접속인지, 지금도 막거나 10초 넘게 열려 있는지 다시 확인. 누가 무엇을 끊었는지 `backend/logs/db_kill.jsonl`.

### [2026-12-10.05] [CCSFG] 인건비 분석 › 전체 인건비 조회가 오래 걸림
- **파일**: `backend/suser_work/suser_salary_pb_db.py`
- **내용**: 사용자 신고. 원인: PB SQL(d_suser_salary_rtv_all_ff) 10개 부분 중 운용인원 부분이 직원 1만여 명마다 근태(SUSER_WORK 500만 줄)를 한 번씩 찾아, DB 메모리에 없는 첫 조회 때 그 부분만 101초(다시 조회하면 0.4초). 실행 계획은 모두 Seek 라 점검 도구로는 보이지 않았음.
  - 그 달 근태를 기존 인덱스 IX_SUSER_WORK_SUW_SHOP (본사, 파견 매장, 일자)로 한 번만 읽고, 급여·근무 형태·직종 목록과 서버에서 합쳐 원본 SQL 의 급여·운용인원 부분을 대신함. 나머지 계산식은 PB 그대로. 인덱스가 없는 서버는 원본 SQL.
  - 확인: 원본과 145매장 전 칸 비교 — 2021-03·2022-10(5~20일)·2022-12·2023-01·2026-12 다른 값 0. 조회 0.9~2.7초.
  - 참고: 신화 급여 자료(SUSER_SALARY)는 2023-01 이 마지막, 최근 근태는 한 달 수십 건이라 인건비·운용인원은 0 에 가깝게 나옴.

### [2026-12-10.04] [CCSFG] 인건비 분석 — 구분 이름 한 번만·구분 선·요일 (PB 표 모양)
- **파일**: `frontend/src/pbdw/PbReport.jsx`(PbGrid), `frontend/src/SuserSalaryRtv.jsx`, `backend/pbdw/srd_parser.py`·`srd_bundle.py`, 매뉴얼 `m_suser_salary_rtv.html`, `backend/manual_history_data.py`
- **내용**: 사용자 지시(PB 화면 비교). 웹은 '매출액'·'인건비율' 등이 줄마다 반복돼 보기 어려웠음. PB 양식(d_suser_salary_rtv)의 sparse(같은 값 한 번만)·글자 없는 그룹 꼬리(노란 띠)·제목 두 줄(날짜/요일, 토 파랑·일 빨강)을 PbGrid 가 그리게 함. '구 분' 제목은 PB foreground 글자라 `headMerge` 로.
  - sparse 는 PB 에 적힌 다른 표에도 적용: 일 매출 상세 현황 상품(매장·일자·번호·객수), 일 매출 통합 현황(일자), 카카오톡 상품권 세부내역(매장명·일자·번호·영수증 금액), 레시피 분석(단위). 엑셀은 값을 모두 채워 내보냄.

### [2026-12-10.03] [CCSFG] 카카오톡 상품권 현황 매장별 합계 — '사용 총 합계' 칸 제외
- **파일**: `frontend/src/KakaoGiftRtv.jsx`, `backend/dev_history_data.py`
- **내용**: 사용자 지시. PB 양식(d_kakao_bsn_crg_shop_sum compute_7)의 계산식이 주석 처리돼 늘 빈칸인 칸이라 PbGrid `hide` 로 뺌(제목·합계 줄 포함, 엑셀도 같음).

### [2026-12-10.02] [CCSFG] 신화푸드 회신(14.카드사별 분석 ~ 46.DUZON I/F, 화면 구성 저장) 반영
- **파일**: 공용 `frontend/src/useGridConfig.js`·`GridHeaderMenu.jsx`(신규)·`DataGrid.jsx`·`pbdw/PbReport.jsx`·`pbdw/pbExpr.js`·`pbdw/pbFormat.js`·`page-common.css`, `backend/pbdw/srd_parser.py`·`srd/`(PB 양식 29개 추가)·`srd_bundle.py`, `backend/mask_utils.py` / 화면 `SttBsnCrgCard.jsx`·`SttBsnCrg.jsx`·`BsnFreeform.jsx`·`BsnMstShopTerm.jsx`·`BsnAllGraphRtv.jsx`·`KakaoGiftRtv.jsx`·`PrepaidCardRtv.jsx`·`BsnTargetCret.jsx`·`IfErpRtv.jsx`, `backend/business/stt_bsn_crg_card_*.py`·`stt_bsn_crg_*.py`·`bsn_freeform_db.py`, `backend/etcRtv/KakaoGiftRtv_*.py`, `backend/suser_work/suser_salary_pb_db.py` / 메뉴 `db_scripts/ccsfg_menu.sql`·`backend/menu_bundle.py` / 매뉴얼 9개 화면·index.html
- **내용**: 디지털혁신팀 회신(`신화푸드_CubeCenter_메뉴사용조사_20261013 (2026-12-10).xlsx`)과 메일 본문. PB 원본(SRW/SRD)과 대조해 PB 기준으로.
  - **화면 구성 저장(리포트 저장)**: 11-26 에 PB 양식 표(PbGrid)로 바꾼 화면에 저장 기능이 없던 것 → 칸 끌어 옮기기·너비·숨기기·[화면 구성 저장]/[초기화](PB m_dw_menu 이름). DataGrid 는 조회 때 칸 배열을 다시 만드는 화면에서 옮긴 칸이 풀리던 것 고침(칸 key 목록으로 비교). 저장 실패 때 이유 표시.
  - **14 카드사별 분석**: PB 양식 18개로 다시 짬. 웹이 결제 원장을 따로 집계해 카드사 개수·이름·금액이 달랐음 → PB SQL(마감 집계 STT_BSN_CRG).
  - **15 결제 분석**: 기간·일별·온라인 PB 양식(건당 평균 합계). 현금영수증 식별번호는 이미 가려 저장된 값(010****1234)을 또 가려 뒤 4자리가 사라지던 것(`mask_tel`).
  - **16 영업일보**: 양식 엔진 — N-Up(`row_in_detail`, 2단 표 오른쪽이 왼쪽과 같은 줄) · 옆 단이 늘어도 같이 밀지 않음(DR 전년대비·BJ 매출집계) · 글자 칸 자동 높이(DR 특이사항). ART·AK 하위 SQL 120초 초과 → 1초 안팎(`_fast_sql`, 실행 계획 키 탐색).
  - **17 매장별 분석_본사용**: 4개 탭 PB 양식(본사·브랜드·매장 ID, 기타 페이·계좌 이름), 매장정보 검색. **21 통합 영업 분석**: 시간대 표 PB 양식(비율 2칸·건수 합계).
  - **27 선불카드**: 상태 '정상', 생성 시각, PB 에 없는 탭 2개는 주인 계정만. **29 카카오톡 상품권**: PB 양식 4개(정상 = 취소 안 된 것, 대행사 COOP/PAYS, 정산 칸 순서).
  - **36 영업 목표**: 탭 순서 PB. **38 인건비**: '주방' 줄이 없으면 계산을 건너뛰던 것. **45 UNIERP**: 영업일보 탭 뺌.
  - **메뉴 순서**: 같은 SORT_NO 가 겹쳐 섞이던 것(영업분석·고객관리·입출금관리·재고관리·상품관리) → 조사표(PB) 순서로 다시 매김.
  - 안 고친 것: 41 카드승인 입금 현황(ERP 연결 서버 SH_KRP 접속 불가 — PB 도 오류), 40 통장거래(고객 '진행중'), HIS·DSB 일보(PB 도 다른 본사 전용).
  - 확인: 로컬 한식사업부·서현궁 11월 — 카드사별 매출 합계 552,632,020 = 결제 분석 카드 = 매장별 분석 카드결제(전 매장 17,799,608,625 도 같음). perfaudit 문제 SQL 0·서버 오류 0. 화면 구성 저장은 저장 요청을 브라우저에서 가로채 확인(DB 저장은 사용자 확인 필요), 저장 SQL 은 writecheck.

### [2026-12-10.01] [CCSFG] 표 하단 합계 — 둘째 칸 금액 합계가 가려지던 것 (공용 DataGrid)
- **파일**: `frontend/src/DataGrid.jsx`, `frontend/src/SttBsnCrgCard.jsx`·`SttBsnCrg.jsx`·`StockRtv.jsx`·`CustomerVisit.jsx`·`BiGoalForecast.jsx`, `CLAUDE.md` §26, `backend/manual_history_data.py`
- **내용**: 사용자 신고 — 매장별 분석_본사용 › 일별 합산 매출[브랜드] 하단에 총금액 합계가 없음. 원인: '합계 (N건)' 글자가 항상 첫 두 칸을 차지해 둘째 칸 합계를 덮음. 둘째 칸에 합계가 있으면 글자를 첫 칸에만, 첫 칸이 합계 칸이면 값을 보이게 고침. 좁은 첫 칸은 '합계'만(마우스 올리면 건수).
  - 칸 정의 246개를 정적 점검 — 같은 문제 표 18개(매장별 분석_본사용 일별 합산·시간대, 결제 분석 일별·판매유형별, 통합 영업 분석 시간대, 매장별 매입비율, SMS 발송 내역, 이달 목표 달성 예상 등). PB 양식 표(PbGrid) 212개는 해당 없음.
  - 합계가 칸보다 길면 글자를 줄여 본문 칸과 어긋나지 않게. 엑셀 합계 줄은 화면과 같은 규칙(더하지 않는 비율·단가 칸이 0 으로 나오던 것 → 빈칸).
  - 더하면 틀리는 칸은 합계에서 뺌: 카드사별 분석 영업 일수·결제 분석 결제일(날수, PB d_stt_bsn_crg_sum_all·acq·term footer 에도 없음), 재고 이력 재고(날마다 남은 수량), 고객 방문분석 고객수(고유 회원). 이달 목표 달성 예상 '요즘 하루 평균'은 합계 켬.
  - 확인(로컬, 한식사업부 11월): 일별 합산 총금액 19,748,445,950 = 매장별 매출(기간) 합계와 같음.

## 2026-12-07

### [2026-12-07.11] [CCSFG] 안 팔리는 메뉴(판매부진 상품 분석) 조회 오류
- **파일**: `backend/analysis/dead_stock_db.py`
- **내용**: 사용자 신고 — 비즈니스 인사이트 › 안 팔리는 메뉴 [조회] 때 '조회 중 오류가 발생했습니다'. 원인: 기간 날짜를 파이썬 `date` 값 그대로 넘겨, 센터 DB 연결의 옛 ODBC 드라이버('SQL Server')가 바인딩을 못 함(HYC00 '선택 기능을 구현하지 않았습니다'). 날짜를 문자열(YYYY-MM-DD)로 넘기게 고침(2곳). 확인: 일식사업부 백현긴자 3개월 — C등급 20·미판매 20·분포 6·분류 11. 같은 모듈의 다른 A 화면 12개는 [조회] 때 서버 오류(500) 없음(로컬, 기본 기간).

### [2026-12-07.10] [CCSFG] 메뉴 분류 '비즈니스 인사이트' — 주인 계정(CC·CCSFG·CUBE)만
- **파일**: `backend/bi_menu.py`(신규 — 메뉴 정의·`require_owner`), `backend/menu_router.py`(주인 세션이면 메뉴 끝에 붙임), `backend/bi_goal_db.py`·`bi_goal_router.py`, `bi_price_db.py`·`bi_price_router.py`, `bi_newgd_db.py`·`bi_newgd_router.py`, `bi_staff_db.py`·`bi_staff_router.py`(신규), `backend/main.py`, `frontend/src/BiParts.jsx`·`BiStoreCheck.jsx`·`BiGoalForecast.jsx`·`BiPriceEffect.jsx`·`BiNewGoods.jsx`·`BiStaffHour.jsx`(신규), `frontend/src/Mdi.jsx`(PAGE_MAP), 매뉴얼 `frontend/public/manual/screens/m_bi_*.html` 5개
- **내용**: 사용자 지시 — 추천 A(이미 있는 webCC 분석 화면 13개)와 B(새 기능 5개)를 한 메뉴 분류로, 권한은 DDL 관리 버튼과 같은 아이디만.
  - 메뉴는 센터 DB `SYS_MENU` 에 넣지 않고 서버가 주인 세션(`common_db.is_cc_owner`)일 때만 메뉴 트리 끝에 붙인다(DB 쓰기 없음). B 화면 API 도 주인만(`bi_menu.require_owner`, 아니면 403). 일반 사용자에게 열 때는 `ccsfg_menu.sql` 로 옮기고 `require_owner` 를 뺀다.
  - B: 오늘 봐야 할 것(매장 체크 — 대시보드 카드를 날짜 골라 표로) · 이달 목표 달성 예상(BSN_TARGET 목표매출, 남은 날 = 요일별 최근 4주 평균, 목표가 없어도 지난달 대비) · 가격 바꾼 효과(GOODS_HIST 판매가 변경 전·후 4주 하루 평균) · 신메뉴 성적(등록일 기준 새 상품 1~8주, 소분류 평균 대비 판정) · 시간대 인력 점검(STT_BSN_TM × SUSER_WORK 출퇴근, 1명당 매출).
  - A(코드 그대로 메뉴만): 매장 벤치마크·시간대 분석·요일 분석·객단가 추이·기간 비교·날씨별 매출·ABC 메뉴·안 팔리는 메뉴·프로모션 효과·같이 팔리는 상품·고객 재방문·RFM·손익 시뮬레이션. **CCSFG 부하 점검(매장 Seek)은 아직** — 일반 사용자에게 열기 전에 perfaudit 필요.
  - 속도(로컬 신화 한식사업부 전 매장): 목표 0.1초 · 가격 효과 18초 → 0.2초(상품 ID 로 찾을 때 매장 IN 을 빼서 (H,S,GD_ID,BSN_DT) 인덱스) · 인력 0.8초 · 신메뉴 130초 → 약 18초(비교 기준을 28일 상품별 합계 한 번으로, 새 상품 일별은 인덱스에 금액이 없어 17초 — 기본 키 경로는 28초로 더 느려 유지, 서버 10분 기억).
  - 확인한 자료 상태: 신화 SH002 12·11월 목표 0건, 서현궁 11~12월 출퇴근 기록 0건(인원 칸 비고 안내 표시).

### [2026-12-07.09] [CCSFG] 오늘 봐야 할 것 — '취소가 한 사람에게 몰림' 카드 (매장 체크 알림)
- **파일**: `backend/insight_db.py`(`_staff_cancel`, STAFF_* 기준), `frontend/src/InsightCards.jsx`(도움말·'매장 전체 취소' 표기), 매뉴얼 `frontend/public/manual/index.html` 3.10, `backend/manual_history_data.py`, `backend/dev_history_data.py`
- **내용**: 사용자 요청(추천 5번 매장 체크 알림). 어제 취소가 10만원 넘은 매장(큰 순 최대 20곳)만 BSN_MST 를 매장·영업일 키로 열어 결제 담당자별로 묶고, 한 명이 취소 금액 70% 이상·3건 이상·그날 결제 담당자 2명 이상이면 🚨 카드 → 누르면 취소 분석. 취소 조건은 취소 분석 화면(d_bsn_ccl_term_analysis)과 같음. 이름은 SUSER(suser_id·if_id).
  - 마감 누락은 이미 있는 'ℹ️ 마감 자료가 없습니다' 카드로 됨. 포스 시재 불일치는 SH 일보 계산이 매장마다 7~8개 조회라 보류(금일마감시재 입력 여부 확인 뒤).
  - 확인: 실행 계획 BSN_MST·SUSER Clustered Index Seek. 로컬 신화 12-06 — 카드 1장(판교우설화, 4건 모두 '관리자'), API 7초(첫 조회, 이후 5분 캐시).

### [2026-12-07.08] [CCSFG] 날씨 수집 — CCSFG 서버에서 직접 (센터 DB 날씨가 11-15 에서 멈춤)
- **파일**: `backend/weather_collector.py`, `docs/deploy/server/weather_task.ps1`(신규), `docs/deploy/서버_설치_순서.md` 6장, `backend/.env.example`
- **내용**: 사용자 확인 — `SYS_WEATHER_DAILY` 가 2026-11-15 까지만 있음. 개발 PC 에서 기상청 API 만 불러 본 결과(DB 연결 없음) 키는 정상, 다만 같은 요청이 가끔 500 `APPLICATION_ERROR` (11-15 하루는 실패·11-16 은 성공, 기간 묶음도 실패했다 성공) → 수집 예약(webCC 서버 D:\webCC)이 멈춘 것으로 봄. 신규 DB 서버 이전 뒤에도 CCSFG 가 직접 모아야 하므로 CCSFG 서버 예약으로.
  - 수집기: API 호출 3번까지 다시 시도(2·4초 쉼), 오류 기록에 API 키가 든 주소를 남기지 않음, 기본 실행의 확정 자료를 2일 → 7일(며칠 못 돌아도 메움, 저장은 날짜·관측소별 지우고 넣기라 겹쳐도 같음), 저장 센터를 `.env WEBCC_WEATHER_CENTER_IDS` 로 좁힐 수 있게(비우면 `WEBCC_CENTER_IDS`), 기록 파일 `backend/logs/weather_collector.log`(git 제외 폴더)
  - `weather_task.ps1`: 작업 'CCSFG-Weather'(SYSTEM, 매일 06:10·10:00·17:00) 등록 + `-Fill 20261116` 이면 그날~어제 한 번 채움. .env 기상청 키 2개 유무(값은 안 보임)·저장 센터 이름 확인.
  - 확인: 개발 PC 에서 API 만 — 11-16~12-06 서울 21건, 실시간 12-07 10.0℃ 비. DB 저장은 하지 않음(절대금지 0 — 서버에서 사용자가 실행).

### [2026-12-07.07] [CCSFG] '메뉴 성적표' → '상품 성적표'
- **파일**: `frontend/src/SttBsnGd.jsx`(탭 이름·엑셀 파일 이름), `frontend/src/MenuMatrix.jsx`(제목·도움말), 매뉴얼 `frontend/public/manual/screens/m_stt_bsn_gd.html`, `backend/manual_history_data.py`
- **내용**: 사용자 지시 '메뉴 성적표 명칭도 상품 성적표로'. 상품 분석 화면 마지막 탭·제목·엑셀 이름(상품분석_상품성적표_…)을 바꿈. 4칸 이름(대표·인기·고가·비인기 메뉴)과 코드 이름(MenuMatrix·/api/gd-matrix)은 그대로.

### [2026-12-07.06] [CCSFG] 메뉴 성적표 '다시 보기' → '💤 비인기 메뉴'
- **파일**: `frontend/src/MenuMatrix.jsx`, 매뉴얼 `frontend/public/manual/screens/m_stt_bsn_gd.html`, `backend/manual_history_data.py`
- **내용**: 사용자 지시 '돋보기가 어울리지 않음, 비인기메뉴 같은 것으로 — 너무 자극적이지 않지만 이해가 가게'. 4번째 칸 이름·아이콘을 🔍 다시 보기 → 💤 비인기 메뉴, 설명을 '바꾸거나 빼기 검토' → '구성·가격을 살펴보기'.

### [2026-12-07.05] [CCSFG] 휴대폰으로 들어오면 왼쪽 메뉴가 비어 보이던 것
- **파일**: `frontend/src/Mdi.jsx`
- **내용**: 휴대폰(또는 폭 768px 이하)이면 메뉴를 모바일용('M')으로 요청했는데 CCSFG 는 모바일 화면이 없어(App.jsx MOBILE_REDIRECT=false) 메뉴가 0건 → 왼쪽 메뉴가 비고 🎤 도 화면을 못 찾았다(사용자 질문 '모바일에서도 음성 기능이 되는가' 확인 중 발견). 늘 PC 메뉴('P')를 요청. 로컬 휴대폰 흉내(390px·안드로이드 크롬)로 메뉴 표시·🎤 '서현궁 어제 일 매출' 해석 확인. 휴대폰 화면 폭에 맞춘 정리는 하지 않음(PC 화면 그대로).

### [2026-12-07.04] [CCSFG] '오늘 봐야 할 것' 스크롤 맨 아래에서만 보이게 · [모두 보기]
- **파일**: `frontend/src/Mdi.jsx`, `frontend/src/InsightCards.jsx`, `frontend/src/mdi.css`, `frontend/src/page-common.css`(`.dash-scroll`), `backend/insight_db.py`, 매뉴얼 `frontend/public/manual/index.html`(3.10절), `backend/manual_history_data.py`, `CLAUDE.md`(§30)
- **내용**: 사용자 요청 '페이지 스크롤 맨 아래로 내려야만 볼 수 있게 · 외 26건은 어떻게 보나'. 대시보드와 카드를 한 스크롤(.dash-scroll)에 넣고 대시보드 높이를 최소 한 화면으로 — 대시보드가 짧아도 카드는 첫 화면 아래(대리점 화면 맞춤 .dash-wrap-fit 은 그대로). 서버가 카드를 전부 보내고(first = 처음 12장, more = 나머지) [모두 보기 (외 N건)] 로 여러 줄 펼침·[처음 12건만 보기]. 로컬 확인: 첫 화면에 안 보이고 맨 아래로 내리면 보임, 모두 보기 16장 펼침. 데이터가 있는 본사 대시보드(차트 긴 화면)는 주인 계정으로 못 띄워 그 모양은 사용자 확인 필요.

### [2026-12-07.03] [CCSFG] '오늘 봐야 할 것' 매장 계정 제외 · 대시보드 아래로
- **파일**: `frontend/src/Mdi.jsx`, `frontend/src/InsightCards.jsx`, `frontend/src/mdi.css`, `backend/insight_router.py`, `backend/insight_db.py`(주석), 매뉴얼 `frontend/public/manual/index.html`(3.10절), `backend/manual_history_data.py`, `backend/dev_history_data.py`, `CLAUDE.md`(§30)
- **내용**: 사용자 지시 '매장 계정은 보이지 않게 하고 위치도 하단으로 — 민감할 수도 있어서'. 매장 계정(ccu_st S/U)은 화면에서 숨기고 API 도 403(화면을 우회해 불러도 못 봄). 위치는 대시보드 위 → 대시보드 아래(바닥에 붙어 늘 보임, 접기 그대로).

### [2026-12-07.02] [CCSFG] 🎤 말로 화면 찾기 · 오늘 봐야 할 것(이상 신호 카드) · 메뉴 성적표 (PB 없음, 사용자 요청)
- **파일**: `frontend/src/VoiceCommand.jsx`·`voiceParse.js`(신규), `frontend/src/InsightCards.jsx`(신규), `frontend/src/MenuMatrix.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/src/DateRangePicker.jsx`, `frontend/src/SttBsnGd.jsx`, `frontend/src/mdi.css`, `frontend/src/page-common.css`, `backend/insight_db.py`·`insight_router.py`(신규), `backend/menu_matrix_db.py`·`menu_matrix_router.py`(신규), `backend/main.py`, `backend/common_db.py`(`goods_report_shop`), `backend/bsnManagement/bsn_mst_hq_rtv_db.py`, 매뉴얼 `frontend/public/manual/index.html`(3.9·3.10절)·`screens/m_stt_bsn_gd.html`, `backend/manual_history_data.py`, `backend/dev_history_data.py`, `CLAUDE.md`(§4·§30)
- **내용**: 사용자 요청 '1번부터 3번까지 진행'.
  - **말로 화면 찾기**: 탭 바 오른쪽 🎤(마우스 올리면 설명 팝업, 숨은 Ctrl+K). 크롬·엣지 음성 인식(https·localhost) → 규칙 해석(화면·매장·기간, AI 없음). 열면 그 탭만 매장을 바꿔 다시 그리고 툴바 기간 칸에 기간을 넣은 뒤 [조회] — 화면마다 고치지 않음(Mdi `tabVoice`·ScreenContext `voiceTerm`). 해석 테스트 11문장 모두 맞음, 로컬 헤드리스로 '서현궁 어제 일 매출'·'동백궁 어제 일 매출'·'지난주 취소 분석'·'11월 상품 분석' 열림·조회 확인.
  - **오늘 봐야 할 것**: 대시보드 맨 위. 어제 마감(STT_BSN_MST)을 같은 요일 앞 4주 평균과 매장별 비교 → 취소·반품 급증, 매출 급감·급증, 할인율 상승, 마감 없음 카드. 누르면 그 매장·날짜로 일 매출 현황·취소 분석·할인 분석을 열어 조회(창동송도수라간 12-06 취소 1,314,300원 = 취소 분석 합계 일치). perfaudit SEEK.
  - **메뉴 성적표**: 상품 분석 마지막 탭. 판매 비중 × 1개 판매가(또는 1개당 남는 돈 = 공급가 단가 − 원가)로 4칸 + 산점도 + 표. 신화푸드 전 브랜드 원가 0건이라 판매가 기준을 같이 둠(원가 등록률 50% 이상이면 남는 돈 기준으로 시작). perfaudit SEEK. GOODS 찾을 매장 규칙을 `common_db.goods_report_shop` 으로 공통화(상품 합산 조회와 같이 씀).
  - Windows 에서 `VoiceCommand.jsx`·`voiceCommand.js` 이름이 겹쳐 빌드 실패 → 해석 규칙 파일 이름 `voiceParse.js`.

### [2026-12-07.01] [CCSFG] 아주 좁은 창에서 브랜드·매장 콤보 모서리가 각지게 남던 것
- **파일**: `frontend/src/page-common.css`
- **내용**: 2026-12-04.04 매장 찾기 수정 뒤 대시보드 기본 매장 바를 폭별로 캡처(1,600·1,100·850·600px) — 600px(바)·850px(업무 화면 툴바)에서 브랜드·매장 콤보가 위아래로 쌓이면서 이어 붙인 묶음 모양(한쪽 모서리 각짐)이 남았다. 900px 이하에서는 묶음 대신 칸마다 둥근 독립 칸 + 4px 간격. 넓은 화면(1,000px 넘음)은 그대로 한 묶음. 로컬 헤드리스 캡처로 확인.

## 2026-12-04

### [2026-12-04.04] [CCSFG] 창이 좁을 때 툴바 '매장 찾기' 칸이 깨져 보이던 것
- **파일**: `frontend/src/page-common.css`
- **내용**: 사용자 지적 '전체화면을 하지 않으면 매장 찾기가 왜곡되어 보임'. 브랜드·매장 콤보와 한 덩어리(왼쪽 -1px 겹침·왼쪽 모서리 각짐)로 붙어 있어, 창이 좁아 다음 줄로 넘어가면 잘린 칸처럼 보였다(1,000px 창에서 확인). 매장 찾기를 6px 띄운 독립 칸(네 모서리 둥글게)으로, 앞 매장 콤보가 묶음 오른쪽 끝을 둥글게 받게(`:has(+ .toolbar-shop-search)`). 띄움은 앞 칸 오른쪽 여백이라 다음 줄로 넘어가도 줄 첫머리에 맞춰 선다. 로컬 헤드리스 캡처 1,366·1,000·850px 확인.

### [2026-12-04.03] [CCSFG] 서버 업데이트 스크립트 (update_server.ps1)
- **파일**: `docs/deploy/server/update_server.ps1`(신규, 배포 묶음 `server\` 로 들어감), `docs/deploy/서버_설치_순서.md`(2장)
- **내용**: 사용자 요청 '스크립트로 만들어줘'. 서버에서 손으로 치던 업데이트 순서를 한 번에 — 관리자 확인 → 묶음·대상(E:\CCSFG\backend\.env) 확인 → 작업 CCSFG-Backend 멈춤 + 8100 포트 주인만 끔(2026-11-18 502 사고 대책 유지) → robocopy /E(dist 제외) → frontend\dist 만 /MIR → requirements.txt 가 바뀌면 setup_backend.ps1 → 작업 시작 후 /api/health healthy 를 최대 90초 기다림(안 되면 service.log 보는 법 안내, 종료 코드 1). `-FrontOnly` = 화면만(백엔드 안 끔). 묶음 폴더 = 스크립트 위 폴더라 이름을 따로 넣지 않는다. PowerShell 구문 검사 통과(서버 실행은 사용자). 배포 묶음 `ccsfg_20261204_*` 다시 만듦.

### [2026-12-04.02] [CCSFG] 신규 서버 전환일 변경 12-07 → 12-14 (기록 정리)
- **파일**: `docs/ccsfg-spec.md`(§4-1 전환일), `db_scripts/ccsfg_lock_watch.sql`(머리말), 메모리(이전 작업 메모)
- **내용**: 사용자 알림 '전환일이 12월 14일로 변경'. 앞으로 할 일을 적은 문서·메모의 전환일을 12-14 로. 지난 수정 이력(2026-12-03.04·.07 등)의 12-07 은 당시 기록이라 그대로 둠. 신규 서버 전체 백업 작업의 첫 실행 예정(12-07 05:00)은 예약 작업 일정이라 전환일과 별개 — 전환 전 한 번 직접 돌려 백업 파일 확인 권장은 그대로.

### [2026-12-04.01] [CCSFG] 매뉴얼 — 오류 자동 기록·화면 다시 불러오기 안내, 자주 묻는 질문 4개
- **파일**: `frontend/public/manual/index.html`(3.6절, 5장), `frontend/public/manual/quick.html`(맨 위 안내), `backend/manual_history_data.py`
- **내용**: 사용자 지시 '메뉴얼에도 반영'. 2026-12-03.11 기능 중 매장 사용자에게 보이는 것: 오류 안내 창이 관리자에게 저절로 기록됨·'화면을 불러오지 못했습니다' 때 [다시 불러오기](3.6), FAQ — 메뉴 빨리 찾기(초성·☆)·기간이 지난번 것으로 들어가 있는 이유·즐겨찾기/기억한 기간/했어요 표시는 이 컴퓨터에만·처음 등록 순서(도움말). 메뉴 찾기·즐겨찾기(2.1)·기간 기억(3.2)은 12-03 에 반영됨. DB 상태·오류 기록 화면은 주인 계정 전용이라 매뉴얼에 넣지 않고 개발 이력에만.

## 2026-12-03

### [2026-12-03.11] [CCSFG] 화면 오류 자동 기록 · DB 상태(주인 계정) · 메뉴 찾기/즐겨찾기 · 조회 기간 기억
- **파일**: `backend/client_error_router.py`·`client_error_db.py`·`db_status_router.py`·`db_status_db.py`(신규), `backend/main.py`(등록), `frontend/src/errorReport.js`·`screenContext.js`·`menuSearch.js`·`DbStatus.jsx`(신규), `frontend/src/Mdi.jsx`(ScreenContext·전체 오류 받기·메뉴 찾기·즐겨찾기·[DB 상태]), `frontend/src/AlertDialog.jsx`·`PageErrorBoundary.jsx`(오류 기록), `frontend/src/fetchUtils.js`(오류 기록 401 은 세션 만료 처리 안 함), `frontend/src/DevHistory.jsx`([오류 기록] 탭), `frontend/src/DateRangePicker.jsx`·`PageToolbar.jsx`(기간 기억), `frontend/src/mdi.css`, 매뉴얼 `index.html`(2.1·3.2)·`quick.html`, `backend/manual_history_data.py`, `backend/dev_history_data.py`, `CLAUDE.md`
- **내용**: 사용자 지시 '1번부터 4번까지'. ① 오류 자동 기록 — 화면 멈춤·스크립트·비동기·오류 창을 서버 파일(backend/logs/client_errors.jsonl, 센터 DB 안 씀)에, 반복·과다 거름, 주인 계정 [개발 이력] › [오류 기록]. ② DB 상태 — 막힘 사슬·오래 열린 트랜잭션·접속·고객 표 잠금·예약 작업 결과(CC1 0.8초·신규 서버 2초, 읽기만). ③ 메뉴 찾기(이름·초성)·☆ 즐겨찾기. ④ 위쪽 툴바 기간 칸이 화면마다 기간 기억(목록 기간은 다시 계산, 직접 날짜는 같은 날만). 확인: 로컬 CCSFG — 테스트 오류가 [오류 기록]에 보임(로그인 때 실제 비동기 오류도 잡힘), DB 상태 신규 서버 카드·표·예약 작업, 'ㅊㅅ'→일 매출 상세·취소 분석·취소원인, ☆ → 즐겨찾기 묶음, 상품 분석 '어제' 고르고 새로고침 → '어제' 되살아남, 화면 빌드 통과. 발견: 신규 서버 전체 백업 작업이 아직 안 돌았음(첫 실행 12-07 05:00). 보강: 두 요청을 같이 보내고 하나씩 기다리는 화면(본사 대시보드 — 주인 계정은 본사가 없어 400)의 뒤 요청 실패가 잠깐 '처리 안 된 비동기 오류'로 잡혀 → 3초 기다려 그 사이 처리되면(rejectionhandled) 기록 안 함, 진짜 처리 안 된 오류만 남는 것 확인. 지침 §30·§4 표에 새 공용 모듈·규칙(오류 창 type error 는 진짜 오류만, 기간 기억 remember={false} 등).

### [2026-12-03.10] [CCSFG] 등록 순서 안내 [체크 지우기] → [했어요 표시 지우기] + 안내
- **파일**: `frontend/src/HelpPanel.jsx`, `frontend/public/manual/index.html`(3.8절)
- **내용**: 사용자 질문 '체크는 뭐를 하는건가?' → 무엇을 지우는지 헷갈려 이름을 바꾸고 마우스를 올리면 '이 순서의 했어요 표시만 풉니다. 등록한 자료(데이터)는 지우지 않습니다.' 안내.

### [2026-12-03.09] [CCSFG] 지침에 도움말 칸·등록 순서 안내 절(§29) · 최종 확인
- **파일**: `CLAUDE.md`(§29), `backend/stock/*.py` 4개(줄바꿈 LF 로 저장소와 맞춤)
- **내용**: 사용자 지시 '다시 확인하고 지침에 도움말·위자드도 넣고 커밋'. §29: 오른쪽 버튼 [❓ 이 화면 설명] 모든 사용자, 매뉴얼 페이지 = 도움말, 새 등록 화면은 wizards.json 에 단계(PB dddw 근거), 화면 안 탭은 useWizardTab(권한 거르기·조기 return 앞), PageErrorBoundary. 확인: 화면 빌드 통과, 바뀐 백엔드 모듈 import·로컬 health 정상, wizards.json·이력 파일 형식 정상, 브라우저로 오른쪽 버튼 → 설명·위자드 탭 열기 정상. 재고 파일 4개는 작업 폴더가 CRLF·저장소가 LF 라 통째로 바뀐 것처럼 잡혀 LF 로 맞춤(실제 바뀐 줄만 남음).

### [2026-12-03.08] [CCSFG] 포인트 월 소멸 SP 고친 SQL 재검토 — 변수 이름 사고 수정·병렬 유지·안전장치
- **파일**: `db_scripts/ccsfg_customer_point_mng_fix.sql`, `db_scripts/ccsfg_customer_point_mng_orig.sql`·`ccsfg_lock_watch.sql`(BOM)
- **내용**: 사용자 요청 '절대 문제가 생기면 안 됨, 꼼꼼히'. ① 원본과 글자 비교(공백·주석 무시): 소멸 포인트·잔액 계산식, 조인 5개·WHERE, INSERT 칸 23개·값, 잔액 UPDATE 식 같음 확인. 날짜 4줄은 원본 여러 줄을 한 줄로 합친 것(결과 같음). ② 표 변수(@T)는 2008 에서 INSERT…SELECT 병렬 계산 불가 → 무거운 집계가 느려질 수 있어 임시 표로(새벽 일괄 작업이라 웹 #temp 금지 규칙 대상 아님). ③ 그 바꿈 중 일괄 치환으로 @TO_DT 가 #TO_DT 로 바뀐 것을 검토에서 잡아 되돌림(선언·사용 변수 대조로 재확인). ④ 임시 표 이름을 #CS_PNT_MINUS 로(흔한 #T 면 실행 창의 같은 이름 표를 지울 수 있음). ⑤ 원본의 SET XACT_ABORT ON 유지. ⑥ 묶음 1000 → 500명. ⑦ SSMS 가 BOM 없는 UTF-8 을 한글 ANSI 로 읽으면 주석 한글이 줄바꿈을 먹어 다음 줄 코드가 주석이 될 수 있어 db_scripts 새 파일 3개를 BOM 으로 저장. ⑧ 멈췄을 때는 같은 날 안에만 다시 실행(머리말).

### [2026-12-03.07] [CCSFG] 포인트 소멸 작업 전환 할 일 정리
- **파일**: `docs/ccsfg-spec.md` §4-1 8번
- **내용**: 사용자가 CC1 에서 CC18005 의 CS_PNT_MNG_YN 을 'N' 으로 바꿈(프로시저는 아직 원래 것, 두 서버 카탈로그로 확인). 신규 서버: 1월 1일 전 CC18005 'N' + 고친 SP 적용. CC1: 전환(12-07) 뒤 SHINHWA 도 'N' — 안 하면 남은 SHINHWA 자료에 매달 소멸이 돌아 CC1 고객 표를 15분 잠가 다른 본사 포스까지 멈춤.

### [2026-12-03.06] [CCSFG] 조회 성능 인덱스 10개 신규 서버·CC1 적용 확인 (사용자 실행)
- **파일**: (없음 — 사용자가 `db_scripts/ccsfg_perf_index.sql` 실행)
- **내용**: 사용자가 색인 생성 완료. 카탈로그(sys.indexes)로 두 서버 모두 10개 사용 중 확인(IX_SUSER_WORK_SUW_SHOP·IX_BANK_ENTRY_ANUM_DT·IX_SODE_SETTLE_ID·IX_STOCK_BOOK_SHOP_DT 새로 생김). 사용자 확인: 포인트 소멸은 SHINHWA 만, CC18005 는 쓰지 않는 매장.

### [2026-12-03.05] [CCSFG] 포인트 월 소멸 SP 고친 SQL (사용자 적용용) — 묶음 커밋으로 표 잠금 없앰·본사별 잔액 반영·다시 돌려도 안전
- **파일**: `db_scripts/ccsfg_customer_point_mng_fix.sql`(ALTER PROC), `db_scripts/ccsfg_customer_point_mng_orig.sql`(되돌리기용 원래 정의, CC1·신규 서버 같음 — 원본 정의의 'WHE␀N' NUL 1글자는 빼고 저장)
- **내용**: 2026-12-03.04 조사 이어서. 소멸 대상·포인트 계산 SELECT 는 원본 그대로 두고 NOLOCK 으로 먼저 계산(@T) → 고객 1,000명씩 소멸 줄 INSERT + 잔액 UPDATE → COMMIT(묶음 잠금 1천여 개 < 확대 기준 5천). UPDATE 를 본사 반복문 안으로(원본은 밖이라 마지막 본사만 잔액 반영). 그날 이미 소멸 줄이 있는 고객 제외·번호는 그날 최대 번호 뒤로(원본은 다시 돌리면 번호 충돌로 전체 실패). 본사 하나가 실패해도 기록 후 다음 본사. 사용자 확인: CS_PNT_MNG_YN 'Y' 가 CC18005·SHINHWA 2곳인데 한 곳만 쓰는 것이 맞음 → 원본 버그 때문에 CC18005 는 소멸 줄만 쌓이고 잔액은 그대로였음. 수정본은 'Y' 본사 모두 잔액을 줄이므로 쓰지 않는 본사를 'N' 으로 먼저 바꾼 뒤 적용해야 함(파일 머리말 경고). Claude 는 실행하지 않음(DDL·데이터 변경은 사용자).

### [2026-12-03.04] [CCSFG] 고객(CUSTOMER·CUSTOMER_ENTRY) 잠금 원인 조사 · 고객통합 묶음별 커밋 · 웹 연결 이름 · 잠금 조회 SQL
- **파일**: `backend/business/customer_merge_db.py`, `backend/common_db.py`(get_conn: APP=CCSFG-WEB), `db_scripts/ccsfg_lock_watch.sql`(신규, 읽기 전용), 매뉴얼 `screens/m_customer_merge_cret.html`, `backend/manual_history_data.py`, `backend/dev_history_data.py`
- **내용**: 사용자 요청 '고객관리 customer·customer_entry 에서 심하게 걸림'. 카탈로그·DMV(데이터 아님)로 확인: 두 표 트리거 없음, LOCK_ESCALATION=TABLE, RCSI 꺼짐. 서버 시작(2026-07-15) 뒤 누적 CUSTOMER 행잠금 대기 39회·324초(평균 8초)·표 잠금 확대 5회, CUSTOMER_ENTRY 확대 5회. 웹의 두 표 저장은 모두 기본 키로 한 줄씩(확대 불가). 원인: SQL Agent 'CUSTOMER_POINT_MANAGEMENT'(매월 1일 04:00) → SP_CC_CUSTOMER_POINT_MANAGEMENT 실행 5회·최대 908초 — 전체를 트랜잭션 하나로, 소멸 줄 INSERT…SELECT·고객 잔액 UPDATE…FROM 이 한 문장씩이라 두 표가 표 잠금으로 확대된 채 15분. 또 UPDATE CUSTOMER 가 본사 반복문 밖에 있어 소멸 본사가 둘 이상이면 마지막 본사 잔액만 줄어드는 것으로 보임. 신규 서버(CCSFG)에도 같은 SP·작업(사용 중). 포스/웹 가입 SP_CC_CUSTOMER_INSERT 는 평균 2.2초·최대 272초 — 전화 중복 replace(칸)·LEFT(CS_ID)·CUSTOMER_ENTRY MIN(CSE_NO)(H_ID·BSN_DT 색인 없음)이 본사 전체를 훑음(잠금은 짧음, 부하). 오래 열린 트랜잭션 661개(PB·포스 자동 커밋 꺼짐, 최장 20일)는 쓰기·잠금·로그 0 이라 지금은 무해. 웹: 고객통합이 고른 묶음 전부를 한 트랜잭션으로 → 묶음마다 커밋. 연결에 프로그램 이름. 막힐 때 볼 읽기 전용 SQL(막힘 사슬·두 표 잠금·오래 열린 트랜잭션·누적 통계) — 문법 확인은 CC1 에서 DMV 만 읽어 함.

### [2026-12-03.03] [CCSFG] 잠금(DB lock) 재점검 — 재고 STOCK_BOOK 하루치 UPDATE 를 기본 키로·재고 조정 반영 SQL 오류·점검 도구 보강
- **파일**: `backend/stock/stock_helper_db.py`(`update_stock_book_day` 신규·4곳 + 조정 반영 SELECT 별칭), `backend/stock/prs_sorder_cret_db.py`·`stock_adjust_entry_cret_db.py`·`stock_book_day_vrf_cret_db.py`, `docs/tools/lockaudit.py`(인증 DB 표는 인증 DB 기본 키로), `docs/tools/writecheck.py`(executemany·`WC_ROWS`), `docs/lock-audit.md`·`docs/perf-audit.md`(다시 생성), `CLAUDE.md`
- **내용**: 사용자 요청 '전체 검수 + DB lock 최소화 쿼리 점검'. ① lockaudit: 읽기 NOLOCK 빠짐·ISNULL 비교·#임시·SELECT * 0건 유지. W1(저장 WHERE 에 기본 키 앞·중간 빠짐) 28 → 12: STOCK_BOOK(173만 줄, 기본 키 H,S,SHOP,GD_ID,STK_DT 하나뿐 — sys.indexes) 하루치 'WHERE 매장 AND stk_dt' UPDATE 7곳이 매장 전 이력을 U 잠금으로 훑어 잠금 확대 위험 → 그 날 gd_id 를 NOLOCK 으로 찾고 기본 키 전체로(공통 `update_stock_book_day`, writecheck: Clustered Index Seek). 인증 DB(CUBE_ACCDT) SHOP·SHOP_CFG_SNAPSHOT 9건은 센터 DB 키로 본 오탐 → 도구가 인증 DB 키(SHOP_ACCDT_ID…)로 판단. 남은 12건은 쿠폰(DSTC_NO 색인으로 한 줄)·작은 표(재고 조정 2천 줄·키오스크 11줄·프로모션 0줄). W3 7건(인건비 관리 등)은 손으로 확인 — 모두 기본 키 전체. ② 확인 중 `stock_helper_db.apply_stock_adjust_entry` 의 SELECT 가 별칭 gd 인데 goods. 로 불러 컴파일 실패(예외를 삼켜 재고조정/폐기 목록 저장분이 STOCK_BOOK 에 안 들어감) → 바로잡음. ③ perfaudit: SQL 574 · SCAN 0 · HALF-SEEK 21 (11-26 과 같음, 조회는 NOLOCK 이라 잠금 없음 — 고객 포인트 소멸이 비용 최대 11.85, PB 원본 SQL 구조). 컴파일 실패 7·서버 오류 12 는 CCSFG 메뉴에 없는 webCC 화면·개발 PC 연결 서버(SH_KRP) — 지난번과 같은 목록. ④ 저장 중 외부 작업(FTP·AI)은 트랜잭션 밖. ⑤ 색인 제안 10개 중 CC1 에 없는 4개: IX_SUSER_WORK_SUW_SHOP(인건비 파견)·IX_BANK_ENTRY_ANUM_DT(통장거래)·IX_SODE_SETTLE_ID·IX_STOCK_BOOK_SHOP_DT — db_scripts/ccsfg_perf_index.sql, 신규 서버에서 사용자 실행.

### [2026-12-03.02] [CCSFG] 등록 순서 안내를 등록 화면 전부로(15개·68단계) · 화면 탭 열기 8화면 · 화면 오류가 프로그램 전체를 멈추지 않게
- **파일**: `frontend/public/manual/wizards.json`, `frontend/src/HelpPanel.jsx`(단계 글 자동·why·필요할 때만·영역 묶음), `frontend/public/manual/wizard.html`(같음), `frontend/src/screenHelp.js`(useWizardTab 이 setter 를 ref 로), `frontend/src/HsbCret.jsx`·`ShopTmMinorCret.jsx`·`DelPpsCret.jsx`·`CustomerCret.jsx`·`DepartmentEntryCret.jsx`·`SuserWorkSkdCret.jsx`·`GoodsAddFctCret.jsx`(useWizardTab), `frontend/src/PageErrorBoundary.jsx`(신규)·`Mdi.jsx`, `frontend/src/mdi.css`, `backend/dev_history_data.py`, `backend/manual_history_data.py`, `CLAUDE.md`
- **내용**: 사용자 지시 '등록하는 화면은 다 해줘'. 쓸 수 있는 등록 화면 전부를 15개 순서로(매장 열기·포스 설정·상품 등록·세트·예약·선물세트·할인·시간대·취소원인·상품권·선불카드·영수증 이벤트·고객 등록·고객 자료 정리·입출금·기안·전자계산서·직원·근태·마감·CC 사용자·권한). 순서는 PB 원본 화면(.srw)의 DataWindow 가 저장하는 표·목록 칸(dddw)이 읽는 표로 정함(예: 포스 관리 ← VAN·MSR·프린터·테이블 분류·상품 소분류, 카드사 ← VAN, 매장 ← 지사·매장 유형, CC 사용자 ← 권한). 단계 글을 json 에 안 쓰면 그 화면 매뉴얼의 '이럴 때 씁니다'+'따라 하기' 앞 4줄. 탭 열기는 권한 있는 탭만(본사·브랜드 = 관리 권한, 근태 2~4 탭 = 관리자, 저장 안 한 내용 있으면 확인). 확인: 로컬 CCSFG 로 68단계 [화면 열기] 전부 → 맞는 화면·탭(열 수 없는 단계 0). 확인 중 개발 서버 첫 로딩 때 화면 파일을 못 불러와 프로그램 전체가 하얘지는 것을 봄 → 화면마다 오류를 가두는 PageErrorBoundary(그 탭에만 [다시 불러오기], 운영 배포 직후 예전 화면 상태에서도 같은 위험).

### [2026-12-03.01] [CCSFG] 도움말 칸 — 등록 순서 안내(위자드) · 오른쪽 버튼 [❓ 이 화면 설명]
- **파일**: `frontend/src/HelpPanel.jsx`·`screenHelp.js`(신규), `frontend/src/Mdi.jsx`(도움말 칸·메뉴ID 로 화면 열기·BroadcastChannel·주소 ?open=·왼쪽 아래 [도움말]·표 밖 오른쪽 버튼 모든 사용자), `frontend/src/DataGrid.jsx`·`pbdw/PbReport.jsx`(오른쪽 버튼 항목), `frontend/src/GoodsKindCret.jsx`(useWizardTab), `frontend/src/mdi.css`, `frontend/public/manual/wizards.json`·`wizard.html`(신규), `frontend/public/manual/index.html`(3.8절·위 링크), `frontend/public/manual/quick.html`(맨 위 상자), `backend/manual_history_data.py`, `backend/dev_history_data.py`(새 항목 + 11-26 항목의 지난 내용 바로잡음)
- **내용**: 사용자 요청 '매뉴얼에서 등록 같은 작업은 순서를 알려 주며 해당 페이지를 열 수 있게 위자드처럼(상품: 대→중→소분류→상품), 화면에서 오른쪽 버튼으로 바로 매뉴얼 설명'. 위자드 6개(상품·할인·입출금·고객·직원·근태)는 각 화면의 필수 상위 칸(상품 소분류·할인 분류·계정 분류·고객 분류·직원 판매/근태 분류·근태 코드)으로 순서를 정함. 프로그램 안 오른쪽 칸(넓게·닫기)과 매뉴얼 wizard.html 이 같은 wizards.json 을 읽음. 로컬 확인: 오른쪽 버튼 → 상품 등록 설명 표시, 위자드 1·3단계 [화면 열기] → 상품 분류 등록 대분류·소분류 탭, 매뉴얼 페이지 [화면 열기] → 열린 프로그램 탭에 상품 등록, ?open=m_goods_kind_cret&tab=major → 중분류 탭.

## 2026-11-27

### [2026-11-27.01] [CCSFG] 매출분석 13건 PB·신화푸드 엑셀 재점검 — 취소 분석 상품취소·상세의 상품 기준 매장(shop_st) PB 맞춤
- **파일**: `backend/common_db.py`(`pb_shop_st` 신규), `backend/business/bsn_ccl_term_pb_db.py`, `backend/business/bsn_ccl_term_pb_router.py`
- **내용**: 사용자 요청 '엑셀과 다른 게 있는지, 파워빌더 기준으로 전체 점검'. 12개 PB 창(.srw)의 DataWindow·탭·ue_filter·Retrieve 인자·기간 계산·팝업 창(w_bsn_dtl_bsn_mst)을 화면과 대조. 차이 1건: PB 는 상품취소(d_bsn_ccl_term_analysis_goods)·취소 상세(_dtl)에 `dw_shop.shop_st`(uo_ss_shop_dddw_rtv — CC·본사·브랜드·지사·대리점·SV 는 'ALL', 매장 계정만 f_get_shop_id: SHOP.SHOP_ST Y·U 면 그 매장)를 넘겨 `goods.shop_id = :shop_st` 로 상품을 찾는데 우리는 매장 ID 를 넘겨, 본사 공통 상품만 있는 매장에서 상품 정보가 빠질 수 있었다 → `common_db.pb_shop_st` 로 PB 와 같게. 취소 양식 2개는 PB 도 매장 ID(dw_shop.shop_id 두 번)라 그대로. 그 밖에 :shop_st 를 SQL 에서 쓰는 PB 양식 없음(srd grep). 숨김 탭(테이블 매출 분기별·시간대별 상품 분류 2개)은 PB visible=false, 주석 처리 양식 3개 제외. 로컬 서현궁으로 13화면 37탭 조회 오류 없음.

## 2026-11-26

### [2026-11-26.05] [CCSFG] fix. 취소 분석 탭에서 줄을 누르면 화면 전체가 하얘지던 것
- **파일**: `frontend/src/BsnCclTermAnalysis.jsx`, `frontend/src/pbdw/PbReport.jsx`
- **내용**: 실서버 신고(일식사업부 서현긴자). PbGrid `selected` 는 '고른 줄인가' 함수인데 취소 분석이 줄 자료를 그대로 넘겨 클릭 때 `selected is not a function` 으로 React 전체가 멈췄다(2026-11-26.03 에서 생김). 화면은 `(r) => r === sel` 로, PbGrid 는 함수가 아니면 같은 줄인지 비교하게 해 다른 화면이 같은 실수를 해도 하얀 화면이 되지 않게 함. 다른 PbGrid `selected` 사용처는 모두 함수(grep 확인).

### [2026-11-26.04] [CCSFG] 취소 분석 › 취소 양식 '취소 상세사유' 입력·저장 (PB 그대로)
- **파일**: `backend/business/bsn_ccl_term_pb_db.py`(`save_cook_memo`), `backend/business/bsn_ccl_term_pb_router.py`(`POST /api/bsn-ccl-term-pb/memo`), `frontend/src/MemoCretDialog.jsx`(신규 공용), `frontend/src/BsnCclTermAnalysis.jsx`, `frontend/src/BsnFreeform.jsx`(메모 창 → 공용), `frontend/src/pbdw/PbReport.jsx`(onObjectClick 4번째 인자 = 그 줄 자료), `frontend/src/inputLimit.jsx`(주석), `docs/tools/writecheck.py`(`WC_FETCHONE` — 있음 경로 점검), `backend/pbdw/srd/d_bsn_gd_cook_cret.srd`·`srd_bundle.py`, 매뉴얼 `screens/m_bsn_ccl_term_analysis.html`, `backend/manual_history_data.py`
- **내용**: 사용자 요청 'CC 의 취소분석 > 취소양식에서는 취소 상세사유를 입력해서 저장하게'. PB w_bsn_ccl_term_analysis dw_4 clicked(`bsn_gd_cook_memo`) → w_memo_cret('취소 상세사유') → d_bsn_gd_cook_cret 저장과 같게: 매장 ALL 이면 입력 안 함, 빈 사유는 저장 안 함, BSN_GD_COOK 를 (H,S,SHOP,BSN_DT,BSN_NO,BG_NO) 로 찾아 있으면 MEMO·MOD_USRID·MOD_DT 를 기본 키 전체로 UPDATE, 없으면 GDKMJ_ID=상품 ID·GDKMR_ID=''·LIVE_YN='Y'·CRET 로 INSERT, 저장 뒤 '저장되었습니다' + 다시 조회. MEMO varchar(200) → 입력 창 `limitBytes`·`ByteHint` + 서버 `check_varchar_bytes`. PB 공용 창 w_memo_cret 를 `MemoCretDialog.jsx` 로 빼서 영업일보 메모 창도 같이 씀. writecheck: SELECT Seek / INSERT Clustered Index Insert / UPDATE Clustered Index Seek, 빈 사유·200바이트 초과는 함수 예외로 막힘.

### [2026-11-26.03] [CCSFG] 신화푸드 테스트 회신 반영 ③ — 기간별·시간대별·테이블 매출·취소·할인·봉사료 분석 PB 양식 전환 (매출분석 13건 완료)
- **파일**: `backend/business/bsn_mst_term_pb_db.py`·`stt_bsn_tm_pb_db.py`·`bsn_mst_stbmr_pb_db.py`·`bsn_ccl_term_pb_db.py`·`bsn_dst_term_pb_db.py`·`bsn_svc_crg_pb_db.py` + 각 `_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/pbdw_db.py`(`retrieve(arg_types=)`), `backend/pbdw/srd/`·`srd_bundle.py`, `frontend/src/BsnMstTerm.jsx`·`SttBsnTm.jsx`·`BsnMstStbmr.jsx`·`BsnCclTermAnalysis.jsx`·`BsnDstTerm.jsx`(다시 짬), `frontend/src/BsnSvcCrgTermRtv.jsx`, 매뉴얼 `screens/m_bsn_mst_term.html`·`m_stt_bsn_tm.html`·`m_bsn_mst_stbmr.html`·`m_bsn_ccl_term_analysis.html`·`m_bsn_dst_term.html`·`m_bsn_svc_crg_term_rtv.html`
- **내용**: ⑧ 기간별 분석(항목 순서·명칭): 4탭 PB 양식 — PB 창이 GROUP BY 앞에 WHERE 를 붙여 실행하는 양식이라 같은 조건을 인자로 붙이도록 pbdw_db.retrieve 에 arg_types 추가(공용), 매장 전체는 브랜드 매장 IN. 기간 기본 지난달 1일~오늘. 매장 여러 곳·기간순/매장순·소계(webCC) 뺌. ⑨ 시간대별 분석(주문/결제시간 옵션·오전/오후 소계 없음): d_stt_bsn_tm_crg + [결제시간]/[주문시간](sbt_st STS/STO) + 시간대 분류 소계(PB group trailer). PB 의 나머지 2탭은 양식이 비어 있어 안 만듦. ⑩ 테이블 매출분석(객수 합 누락): 3탭 PB 양식(합계 객수 포함). ⑪ 취소 분석: 취소 분석(+줄 고르면 아래 영수증 상품)·상품취소·주문취소 PbGrid, 취소 양식 PbReport(매장 1곳 d_bsn_ccl_term_prt_cret / 전체 _prt_all_rtv, 주문~취소 시간 범위 거르기). webCC '일별/상품별 반품 내역' 탭은 맨 끝에 유지. PB '취소 상세사유' 입력(BSN_GD_COOK 저장)은 저장 화면 절차(§25) 뒤로 미룸. ⑫ 할인 분석(직원할인 항목명·순서): 6탭 PB 양식, [전체 조회]/[서비스만 조회], 기간 기본 7일 전~오늘, 직원명·고객명·고객ID 같음 검색. ⑬ 봉사료 분석(직원 월별 봉사료 지급대장 없음): 분석 탭 PbGrid, 양식 매장별·직원 월별 PB 양식(PbReport) — 서현궁은 지급 등록 자료가 없어 비어 있었는데 웹은 안내 문구만 보여 '없음'으로 보임 → 빈 지급대장 양식도 보이게. 로컬 서현궁 조회 확인.

### [2026-11-26.02] [CCSFG] 신화푸드 테스트 회신 반영 ② — 마감 매출 분석·상품 분석·월별 분석(달력) + PB 양식 계산 칸 정렬
- **파일**: `backend/business/stt_bsn_mst_pb_db.py`·`_router.py`(신규 /api/stt-bsn-mst-pb), `stt_bsn_gd_pb_db.py`·`_router.py`(신규 /api/stt-bsn-gd-pb), `backend/business/__init__.py`, `backend/pbdw/srd/`(d_stt_bsn_mst·d_stt_bsn_gd·gdh·gdmj·gdmr·gd_tm·gd_shop·gd_shop_day·gdmr_day_cross(_shop)·d_bsn_mst_month·d_stt_bsn_mst_week)·`srd_bundle.py`, `frontend/src/SttBsnMst.jsx`, `frontend/src/SttBsnGd.jsx`(다시 짬), `frontend/src/BsnMstMonth.jsx`·`bsn-mst-month.css`, `frontend/src/pbdw/PbReport.jsx`(계산 칸 정렬), 매뉴얼 `screens/m_stt_bsn_mst.html`·`m_stt_bsn_gd.html`·`m_bsn_mst_month.html`
- **내용**: ④ 마감 매출 분석(비고 '봉사료 없음, 항목 순번·명칭 CC 기준'): [마감 매출 조회] 탭 = PB d_stt_bsn_mst(봉사료·칸 순서 PB), 기간 기본 이번 달 1일~오늘·PB 기간 목록, 브랜드 비우면 브랜드별로 나눠 조회. 대리점 이상 webCC 기능은 [마감 삭제]·[엑셀 등록] 탭으로. ⑤ 상품 분석: 상품 분석(d_stt_bsn_gd — 상품원단가·주문할인 칸, 0원 상품 제외, 분류 거르기)·상품 분류 분석(대/중/소분류 양식 — 할인금액·단품·주문할인 칸)·상품 시간대 분석(d_stt_bsn_gd_tm, 조회 기준상품 라디오·상품명/시간대 검색)·매장별 전체 상품(상품별/일자별, 콤마 여러 상품 검색) PB 양식, '선택 분류 제외'(webCC) 뺌. ABC 불일치 원인: PB 양식 sort 가 계산 칸(cal_real_amt D)인데 그리기 엔진이 계산 칸 정렬을 못 해 누적 %·등급이 틀림 → PbReport makeModel 이 계산 칸 값을 먼저 계산해 정렬(공용 — 계산 칸으로 정렬하는 모든 PB 양식에 적용). ⑦ 월별 분석: 날짜 문자열을 toISOString(UTC)로 만들어 하루 밀림 — 주차별 탭 금액이 전부 하루씩 어긋남('데이터 전체 불일치'), 월 탭 마지막 날 누락 가능 → 한국 시간 ymd. 주 번호 PB(DATEPART WK, 45주 등), 탭 이름 PB(월 매출 분석·주차별 매출 분석), 월 탭 아래 요일별 합계·평균·비율·지수(PB d_bsn_mst_month footer, '하단 요일별 합계 없음'). 서현궁 11월 마감 매출과 주차별 일자 금액 일치 확인.

### [2026-11-26.01] [CCSFG] 신화푸드 테스트 회신(매출분석) 반영 ① — 일 매출 현황·일 매출 상세 현황·일 매출 통합 현황 PB 양식 전환
- **파일**: `backend/business/bsn_mst_day_db.py`·`_router.py`(신규 /api/bsn-mst-day), `bsn_dtl_day_pb_db.py`·`_router.py`(신규 /api/bsn-dtl-day-pb), `bm_bg_bc_bd_day_pb_db.py`·`_router.py`(신규 /api/bm-bg-bc-bd-day-pb), `backend/business/__init__.py`, `backend/pbdw/srd/`(d_bm_day·d_bg/bc/bd_day_bsn_no·d_bg/bc/bd_day·d_bm_bg_bc_bd_day)·`srd_bundle.py`, `frontend/src/DayBsnRtv.jsx`·`BsnDtlDay.jsx`·`BmBgBcBdDay.jsx`(다시 짬), `frontend/src/BsnOrderDetailDialog.jsx`(신규 공용 — 주문 상세 정보 창), `frontend/src/pbdw/usePbSpecs.js`(신규 공용 — 양식 배치 훅), `db_scripts/ccsfg_menu.sql`·`backend/menu_bundle.py`(일 매출 통합 현황 정렬 1020→1025), 매뉴얼 `screens/m_54.html`·`m_bsn_dtl_day.html`·`m_bm_bg_bc_bd_day.html`
- **내용**: 신화푸드 디지털혁신팀 회신(2026-11-24, 서현궁 기준, `신화푸드_CubeCenter_메뉴사용조사_20261013 (1).xlsx`) — 공통 '항목명·항목순서·정렬 CC 기준(거의 대부분 틀림)'. 원인: 매출분석 화면이 webCC 에서 가져온 손으로 짠 표(DataGrid)라 PB 와 칸 이름·순서·정렬이 달랐음 → PB DataWindow SQL·양식 그대로(pbdw·PbGrid). ① 일 매출 현황: d_bm_day, 전체취소 내역 포함/제외, 더블클릭 → PB w_bsn_dtl_bsn_mst 상품·결제·할인 탭 창(비고 '팝업 너무 단순화', '리포트 저장 안 됨' → 표마다 오른쪽 버튼 엑셀 전환). ② 일 매출 상세 현황: 탭 순서 PB(상품·결제·할인), 상품 d_bg_day 는 PB SQL 그대로(비고 '상품탭 서현궁 조회값 불일치' — 전에는 webCC 쪽 SQL), 결제·할인은 매장 1곳·하루(PB f_msg 401). ③ 일 매출 통합 현황: d_bm_bg_bc_bd_day + POS 검색 + 더블클릭 주문 상세(그 줄의 영업일로), 슈퍼바이저 담당 매장 제한(PB f_supervisor_merge), 오른쪽 영수증 칸(webCC) 뺌, 메뉴 순서를 일 매출 상세 현황 아래로(SORT_NO 1025 — 운영 DB 행은 사용자 UPDATE 필요). 원장 조건은 seek_shops(§22). 로컬에서 서현궁 11-24 조회·더블클릭 확인.

## 2026-11-20

### [2026-11-20.02] [CCSFG] 날짜 고르기 달력 — 시작일·종료일 칸마다 따로, 년·월 목록·오늘/취소/확인
- **파일**: `frontend/src/DateRangePicker.jsx`(`CalendarPopup`·`DateField`, react-datepicker 사용 뺌), `frontend/src/DateRangePicker.css`(`.dcal*`), `frontend/public/manual/index.html`(3.2), `backend/manual_history_data.py`
- **내용**: 사용자 지시 '달력을 이미지 같이 각각 년월일을 선택하게, 년·월도 각각 드롭다운'. 전에는 한 칸(시작~종료)에서 두 달 달력으로 기간을 골랐음. 이제 시작일·종료일 칸이 따로 있고 칸마다 달력: 위 « ‹ [년▼] [월▼] › », 6주 칸(앞뒤 달 흐리게·일 빨강·토 파랑·고른 기간 옅게), 아래 [오늘]·[취소]·[확인](두 번 누르기·Enter 도 확인, Esc 닫기). 화면 바깥(툴바 잘림) 문제 없게 body 에 띄움. 시작일이 종료일보다 뒤면 종료일도 맞추고 최대 기간(365일) 확인은 그대로. 공용 부품이라 기간을 고르는 모든 화면·단일 날짜(SingleDatePicker)에 같이 적용. 연월만 고르는 MonthPicker 는 그대로. 로컬에서 가입 고객 분석으로 열기·월 바꾸기·고르기·확인·취소 확인.

### [2026-11-20.01] [CCSFG] 조회 쿼리 전체 재점검 (perfaudit·lockaudit) + SMS 고객 조건검색 정리
- **파일**: `backend/crm/marketing_campaign_db.py`(`fetch_filter_customers`), `docs/perf-audit.md`, `docs/lock-audit.md`
- **내용**: 사용자 지시 '전체적인 쿼리 다시 한번 최적화'. 실행 없이(SHOWPLAN·FMTONLY) GET 958건·SQL 568개 점검 — 전체 훑기(SCAN) 0, 반쪽 찾기(HALF-SEEK) 21(11-16 과 같음). CCSFG 메뉴에서 쓰는 것은 ① 인덱스 대기(`db_scripts/ccsfg_perf_index.sql` — 인건비 관리 SUSER_WORK, 고객 포인트 소멸 CUSTOMER 가입일, 급여 SUSER_SALARY, 고객 매장 조건) ② 브랜드 단위 마스터 조회(고객·직원 목록, SUSER 6만 행·비용 0.4 이하)라 SQL 로 더 줄일 것 없음. 나머지(GOODS·수발주·재고·악성재고)는 CCSFG 메뉴에 없는 webCC 화면. 컴파일 실패 7·서버 오류 12 는 점검 환경 탓(연결 서버 SH_KRP, 가짜 0행 결과)·webCC 화면. 잠금 점검: NOLOCK 빠짐·WHERE ISNULL·#임시·SELECT * 0, 키 빠진 UPDATE 28 은 재고(CCSFG 숨김 메뉴)·소규모 표. 고친 것: SMS 고객 조건검색의 `ISNULL(c.csmr_id,'')=?`·`ISNULL(c.cs_bir_md,'') <> ''`·기념일 같은 군더더기 조건 제거(IN 목록·값 있을 때만 붙어 결과 같음, 컴파일 확인).

## 2026-11-19

### [2026-11-19.05] [CCSFG] DDL 관리 '적용 대상 서버'에 CCSFG(신규 DB 서버) 추가할 수 있게 + 없는 서버 이름이 CC1 로 실행되던 위험 제거
- **파일**: `backend/ddl_change_mng_db.py`(`WEBCC_DDL_EXTRA_IDS`·`_server_conn_str`·적용 대상 확인), `backend/.env.example`
- **내용**: 사용자 지시 '적용 대상 서버에 CCSFG 추가 (211.172.247.59, 포트 1198)'. 서버 목록은 .env `WEBCC_CENTER_IDS` 에서 오는데, 여기에 CCSFG 를 넣으면 로그인 센터·AI·풀 연결에도 잡혀 DDL 전용 `WEBCC_DDL_EXTRA_IDS=CCSFG` 를 따로 둠(연결 문자열은 `WEBCC_CENTER_DB_CONN_STR_CCSFG`, 계정·비밀번호는 사용자가 .env 에 직접). 함께 고침: 적용 때 쓰던 `get_center_conn_str` 은 이름이 없으면 첫 센터(CC1) 연결을 돌려줘, 목록에 없는 이름을 보내면 DDL 이 CC1 에 실행되고 다른 이름으로 기록될 수 있었음 → 그 이름의 연결 문자열만 쓰고 화면 목록에 있는 서버만 적용.

### [2026-11-19.04] [CCSFG] DDL 관리 — CUBE 로 열면 'CC 슈퍼 관리자만 접근' 403 나던 것
- **파일**: `backend/ddl_change_mng_router.py`
- **내용**: 대시보드 [DDL 관리] 버튼은 주인 계정(isCcOwner — CC·CCSFG·CUBE)에게 보이는데, 서버는 CC 계정 종류(master/date_pw/admin/bixdev)만 허락해 일반 CC 사용자로 로그인하는 CUBE 는 조회 때 403. 반대로 CC2·CCAK 는 버튼 없이도 API 통과. 서버 확인을 `common_db.is_cc_owner` 로 바꿔 버튼과 같게(2026-11-18 'CUBE 도 CCSFG 와 같게', CLAUDE.md §27 DDL 관리 = 주인 권한). [QR 발행]은 서버를 부르지 않아 해당 없음.

### [2026-11-19.03] [CCSFG] 가입 고객 분석 기본 기간 올해 1월 1일~ → 최근 한 달
- **파일**: `frontend/src/CustomerCretRtv.jsx`, `frontend/src/pbTerm.js`(`recentMonth`), `frontend/public/manual/screens/m_customer_cret_rtv.html`, `backend/dev_history_data.py`, `backend/manual_history_data.py`
- **내용**: 사용자 지시 '가입고객 분석처럼 1월 1일부터인 것은 다른 것도 한 달 정도로'. 쓸 수 있는 화면의 기본 기간을 전수 확인 — 1월 1일부터인 화면은 가입 고객 분석(PB em_fm 'YYYY-01-01') 하나뿐, 나머지는 이번 달 1일~오늘·오늘 하루·7일 전~ 등 한 달 이하. 가입 고객 분석을 '한 달 전 다음날 ~ 오늘' 로(목록의 '올해'로 PB 기간 그대로 볼 수 있음). 선불카드 현황 카드 내역 팝업의 '3개월 전 1일~오늘'은 카드 한 장의 내역이라 그대로 둠.

### [2026-11-19.02] [CCSFG] 매뉴얼 '바뀐 내용'(6장)을 주인 계정만 보게 — [개발 이력] 화면 탭으로 이동
- **파일**: `backend/manual_history_data.py`(신규, 128줄 옮김), `backend/dev_history_router.py`(`GET /api/dev-history/manual`·`_check_owner`), `frontend/src/DevHistory.jsx`(탭 [개발 이력]·[매뉴얼 바뀐 내용]), `frontend/public/manual/index.html`(6장·목차 제거), `CLAUDE.md` §21
- **내용**: 사용자 지시 '매뉴얼에 바뀐 내용은 CUBE 와 같은 권한을 가진 ID(CCSFG 등)만 볼 수 있게'. 매뉴얼은 로그인 없이 열리는 정적 파일이라 숨길 수 없어 6장 표(2026-10-14~11-19, 128줄)를 그대로 백엔드 자료 파일로 옮기고, 서버가 주인 계정(common_db.is_cc_owner — CC·CCSFG·CUBE)만 내주게 함(그 외 403·비로그인 401). 앞으로 바뀐 내용은 `manual_history_data.py` ITEMS 맨 앞에 적음.

### [2026-11-19.01] [CCSFG] 서버 응답 없음(HTTP 502·503·504) 안내를 부드럽게 + 오류 코드 작게 표시
- **파일**: `frontend/src/errorText.js`(규칙 추가·`errorCode`), `frontend/src/Login.jsx`·`Login.css`(로그인 오류 상자), `frontend/public/manual/index.html`(6장)
- **내용**: 사용자 지시 'HTTP 502 로 나오는 거 사용자에게는 좀 더 부드럽게, HTTP 502 도 확인 가능하게'. 2026-11-19 실서버 백엔드가 멈춰 로그인 화면에 'HTTP 502' 만 보였음. 502·503·504(Nginx 가 백엔드에 못 닿음)를 '서버가 잠시 응답하지 않습니다. 점검 중이거나 다시 시작하는 중일 수 있습니다. 1~2분 뒤 다시 시도해 주세요.' 로 바꾸고, 로그인 상자 아래에 '오류 코드: HTTP 502' 를 작게 남김(관리자 전달용). 화면 안 오류 창(AlertDialog)은 같은 문장 + 원문은 '자세히 보기'. 로그인 오류 문장 전반이 쉬운 문장 규칙(friendlyError)을 거치도록 함 — 서버가 만든 한국어 안내(비밀번호 틀림 등)는 그대로.

## 2026-11-18

### [2026-11-18.05] [CCSFG] 간략 매뉴얼 → '화면 안내서' 이름 변경, 화면 그림 + 설명 한 장 구성
- **파일**: `frontend/public/manual/quick.html`(다시 짬), `frontend/scripts/gen-manual-menu.mjs`(`shot` — `public/manual/shots/<메뉴ID>.png|jpg`), `frontend/public/manual/shots/`(신규 폴더), `frontend/src/screenCapture.js`(`captureManualShot`), `frontend/src/sqlView.js`(`openManualShot`·`MANUAL_SHOT_EVENT`), `frontend/src/Mdi.jsx`·`DataGrid.jsx`·`pbdw/PbReport.jsx`(오른쪽 버튼 [🖼 안내서 그림 저장], 왼쪽 메뉴 이름 [화면 안내서]), `frontend/public/manual/index.html`(이름·2.1·6장), `CLAUDE.md` §21
- **내용**: 사용자 지시 '간략 매뉴얼 명칭을 다른 걸로, 첨부 이미지처럼 화면이랑 설명이 같이 나오게'. 화면마다 한 장: 위치(CCSFG · 대메뉴 › 화면)·큰 제목·[자세히 보기] / 왼쪽 화면 그림(누르면 크게) / 오른쪽 '이럴 때 씁니다' 한 줄 + 따라 하기(굵은 머리 + 흐린 설명) + 아래 참고(자세한 설명 링크). 그림은 손으로 캡처하지 않게 주인 계정(CC·CCSFG·CUBE) 오른쪽 버튼에 [🖼 안내서 그림 저장] — 지금 화면 영역만 '<메뉴ID>.png' 로 내려받아 `shots/` 에 넣으면 다음 빌드에 나옴. 그림이 없는 화면은 '화면 그림 준비 중'.
- **그림 117장**: 사용자 지시 '그냥 화면 열어서 조회해서 만들어줘 — 브랜드 한식사업부, 매장 서현궁'. `docs/tools/manual_shots.mjs`(신규, 헤드리스 Edge CDP) 로 로컬에 CCSFG 로그인 → 기본 매장 SHINHWA/SH002/SH2018 → 화면마다 열고 [조회]만 눌러 화면 영역 캡처(저장·삭제 안 누름, 안내 창 Esc). `frontend/public/manual/shots/*.png` 117장(약 7MB), 고객 화면은 가림 상태(김*수·010-****). SMS 는 [조회] 버튼이 없어 연 상태 그대로.

### [2026-11-18.04] [CCSFG] 간략 매뉴얼(화면 위주) 추가 — 매뉴얼 두 가지
- **파일**: `frontend/public/manual/quick.html`(신규), `frontend/scripts/gen-manual-menu.mjs`(`screenBrief` — desc·steps), `frontend/src/Mdi.jsx`(왼쪽 메뉴 [간략 매뉴얼] `QUICK_MANUAL_URL`), `frontend/public/manual/index.html`(서로 연결·2.1·6장), `CLAUDE.md` §21
- **내용**: 사용자 지시 '매뉴얼 기존과 별도로 하나 더, 간략한 버전, 화면 위주로 설명'. 맨 위 공통 사용법 한 상자(열기·보기·저장·엑셀) + 쓸 수 있는 화면(지금 120개)마다 카드: 무엇을 하는 화면인지 한 줄 + 따라 하기 최대 5줄, 대메뉴 바로가기·화면 이름 찾기, 이름을 누르면 자세한 화면 설명. 카드 내용은 손으로 쓰지 않고 `gen-manual-menu.mjs` 가 화면 페이지의 '이럴 때 씁니다' 첫 줄·첫 '따라 하기' 목록을 빌드 때 뽑아 `menu-status.json` 에 넣음(화면 페이지를 고치면 간략판도 따라 바뀜). 120개 중 115개 자동 채움 — 나머지 5개(재고 3·고객통합·고객포인트 검증)는 화면 페이지가 없거나 형식이 달라 이름만.

### [2026-11-18.03] [CCSFG] CUBE 계정도 주인 기능(오른쪽 버튼 [SQL 보기] 등) — CCSFG 와 같게
- **파일**: `backend/common_db.py`(`CC_OWNER_IDS` 에 CUBE, `CC_OWNER_USER_IDS`, `is_cc_owner`), `frontend/src/ccUser.js`(같은 목록·`isCcOwner`), `CLAUDE.md` §27
- **내용**: 사용자 지시 'CUBE 계정으로 로그인해도 오른쪽 버튼 누르면 CCSFG 로 로그인한 것같이(SQL 보기 등)'. CUBE 는 규칙 계정(master·날짜 비밀번호)이 아니라 일반 CC 사용자로 로그인해 `is_cc_user` 가 거짓 → 주인 기능이 막혀 있었다. 주인 판별을 '아이디가 CC·CCSFG·CUBE 이고, CC 계정 종류이거나 CUBE' 로 바꿈 — 판별 함수 하나라 [SQL 보기]·[개발 이력]·DDL 관리·QR 발행 버튼·고객 통합·고객포인트 검증이 모두 같이 열림. CC 계정의 전 본사 조회 범위는 주지 않음(데이터 범위는 CUBE 계정 권한 그대로). 이미 로그인한 CUBE 는 다시 로그인하거나 새로고침하면 반영.

### [2026-11-18.02] [CCSFG] A 분류 PB 대조 ③ — 등록 화면 체크·라디오를 PB 로 (전체조회·세부내역 공용 부품)
- **파일**: `frontend/src/PbListOptions.jsx`(신규 공용 — PB cbx_live 전체조회·cbx_visible 세부내역, `hideDetail`·`filterLive`), `frontend/src/ExpenseCret.jsx`, `VoucherCret.jsx`, `SuserCret.jsx`, `SuserMinorCret.jsx`, `ShopCret.jsx`, `CustomerMinorCret.jsx`, `CcUserCretRtv.jsx`, `SmsSend.jsx`, 매뉴얼 `frontend/public/manual/screens/m_sms.html`·`m_expense_cret.html`·`m_expense_minor_cret.html`·`m_voucher_cret.html`·`m_suser_cret.html`·`m_suser_minor_cret.html`·`m_shpo_cret.html`·`m_customer_minor_cret.html`·`m_env_cret.html`, `docs/ccsfg-compare-a.md`
- **내용**: 사용자 지시 '4번(A 분류 PB 대조 나머지) 진행'. `pb_compare_a.py` 를 다시 돌리고(결과는 임시 파일 — 문서의 판정 절을 덮지 않게) PB 창의 체크박스·라디오를 이름·처음 값·보임(visible)·누를 때 하는 일까지 뽑아 화면에 보이는 것만 맞춤. PB 에서 숨긴 체크(상품 등록·할인 등록·본사 등록·할인 분류·상품 분류의 세부내역 등)는 거짓 경보라 그대로.
  - 입출금 계정·분류 등록: 전체·사용·미사용 라디오 → PB [전체조회](처음 켜짐, 끄면 사용 중만 — 분류·계정 둘 다) + [세부내역](처음 꺼짐 — 메모·수정 칸). '미사용만 보기'는 PB 에 없어 빠짐.
  - 상품권 등록: 같은 방식(서버 live_yn 'A'/'Y'), 세부내역 = 연동ID·Memo·등록/수정 칸(상품권 등록·분류 탭).
  - 직원 등록: 라디오 이름 전체·재직중·퇴직자 → PB 전체조회·근무자·퇴사자(처음 근무자, 동작 같음).
  - 직원 분류 등록: '비활성 포함' → PB '전체조회'(동작 같음).
  - 매장 등록: '활성만'(처음 꺼짐) → PB '전체조회'(처음 켜짐, 결과 같음).
  - 고객 분류 등록: [세부내역] 추가(Memo·등록/수정 칸).
  - CC 사용자 등록: PB '파일저장 조회'(전체·사용·사용안함 = 파일 저장 권한 file_save_yn 으로 거르기) 추가.
  - SMS: '＋ 고객 추가' → PB '고객검색'.
  - 그대로 둔 것: 취소원인 등록(이미 PB — 전체조회 처음 꺼짐), 고객 관리(PB 의 '전체조회'·'탈퇴회원' 체크는 PB 코드상 칸 보이기만 바꾸고 조회에 영향 없음 — 이름과 동작이 다른 PB 복사 코드라 옮기지 않음, 전체·가입·탈퇴·가입일은 이미 있음).
  - 남은 대조(급하지 않음): 자동 표의 '빠진 칸' 대부분은 팝업 양식(d_goods_rtv 등)·PB 숨긴 탭 칸이라 거짓 경보 — `docs/ccsfg-compare-a.md` ② 참고.

### [2026-11-18.01] [CCSFG] 기본환경관리 › 프린터 장치 등록 · MSR 장치 등록 (#167·#168) — 본사 공용
- **파일**: `backend/master_data/table_cret_common.py`(`shop_key`·`auto_id` 추가), `backend/master_data/sys_master_cret_db.py`(PRINTER·CARDREADER 설정·`_fetch_shop`·`shop_scope`), `backend/master_data/sys_master_cret_router.py`(kind printer·cardreader — 브랜드·매장 인자, 계정 범위), `frontend/src/SysMasterCret.jsx`(`cfg.shopScope`), `frontend/src/PrinterCret.jsx`·`CardreaderCret.jsx`(신규), `frontend/src/Mdi.jsx`(m_prt_cret·m_cardreader_cret), 매뉴얼 `frontend/public/manual/screens/m_prt_cret.html`·`m_cardreader_cret.html`
- **내용**: 보류(2026-11-04)였던 두 화면을 개발. 사용자 결정(2026-11-18): 처음엔 '브랜드·매장 고르기'였다가 '장치 등록은 매장이 필요 없음' → **본사 공용**(MSR 도 같이). PB w_printer_cret·w_cardreader_cret(조상 w_ihr_dw1)의 양식 d_printer_cret·d_cardreader_cret 은 장치 ID 만 키인 센터 공용 표지만 운영 DB 는 (H_ID, S_ID, SHOP_ID, ID) 키·NOT NULL(sys.columns 확인, 두 표 0행) → (본사, 'ALL', 'ALL') 로 조회·저장, 화면 매장 칸 숨김(`PageToolbar hideShop`) — CC 계정은 브랜드 칸으로 본사를 고름.
  - PB 그대로: 칸·머리글·순서, 전체조회(처음 켜짐, 끄면 사용 중만)·세부내역(처음 꺼짐 — If Id·Memo·Info·등록/수정 숨김), 이름 필수 'NLine에 이름을 입력하세요!', 빈 ID → 'A'+5자리 최대+1(99999 넘으면 PB 문구), MSR 목록 값(제조사 기본/IBM · 연결방식 K/S · track 2/3)과 새 줄 기본(K·줄바꿈 Y·1.5·사용 Y).
  - 바뀐 점(개발 이력): ID 채번 범위 = 그 본사(PB 는 센터 전체), b_id = ''(CARDREADER NOT NULL), 권한 = 자기 본사만(CC 계정은 전 본사).
  - 공용 틀 재사용: VAN·카드사 등록의 `SysMasterCret` + `table_cret_common.save_rows` 에 매장 키(`shop_key`, scope 인자)와 자동 채번(`auto_id`)을 더함 — 기존 공통코드·VAN·카드사 저장은 그대로(설정 없으면 같은 길).
  - 점검: writecheck 정상 — PRINTER·CARDREADER Clustered Index Insert·Update·Delete(삭제 키 Seek), 막는 경로 5종(이름 없음·길이 초과·숫자 아님·매장 안 고름·같은 ID). 조회·수정이 Scan 으로 나온 것은 두 표가 0행이라 옵티마이저가 고른 것(키 조건 (h,s,shop,id) 모두 같음). 테스트 시트 S-119·S-120.

## 2026-11-17

### [2026-11-17.02] [CCSFG] 화면 시인성 보강 — 표 글자·줄무늬·선택 줄·메뉴 글자
- **파일**: `frontend/src/sfg-theme.css`(맨 끝 '시인성 보강' 묶음), `frontend/src/DataGrid.jsx`(홀수 줄에 `odd` 클래스)
- **내용**: 사용자 지시 '디자인을 좀더 시인성 있게'. 나눔스퀘어 12px 표 글자가 가늘고 줄 구분선(#f0f1f4)·선택 줄 색이 바탕과 거의 같아 읽기 어려웠다.
  - 표(DataGrid): 본문 12.5px·진한 글자, 머리줄 12px 굵게 + 금색 2px 밑선, 줄 구분선 한 단계 진하게, 홀수 줄 옅은 줄무늬(`:where()` 로 우선순위 0 — 소계·취소 등 화면이 준 줄 색이 항상 이김), 마우스 줄·선택 줄 녹색 한 단계 진하게 + 선택 줄 왼쪽 녹색 표시(줄 선택 안 쓰는 표 `no-row-select` 는 없음), 고정 칸도 같은 색, 합계 줄 굵게.
  - 조건 이름(`filter-label`)·목록칸·툴바 버튼 글자 진하게, 왼쪽 메뉴 항목 12.5px·진한 회색, 준비중 메뉴 흐림 50→60%, 열린 화면 탭 글자 진하게.
  - 줄무늬는 DataGrid 가 원본 줄 번호로 `odd` 를 달아 가상 스크롤로 내려도 무늬가 바뀌지 않는다. PB 양식(PbReport·PbGrid)은 PB 원본 글꼴·색을 따르므로 손대지 않음.
  - 확인: 바뀌기 전·후 CSS 로 같은 표 견본을 2배율로 캡처해 비교(로그인 없이).

### [2026-11-17.01] [CCSFG] 로그인 후 본사 대시보드 느림 — 매출 집계 SQL 반쪽 탐색 → (매장, 영업일) 탐색
- **파일**: `backend/dashboard_db.py`(`_sid_condition`·`_RECOMPILE`, 요약·매장 순위·월별 추이·지사/브랜드 비교·결제수단·전일 대비 6개 SQL), `backend/common_db.py`(`build_hq_shop_seek_filter` 신설)
- **내용**: 사용자 지시 '로그인 후 대시보드 화면이 많이 느림'. 본사 대시보드 SQL 6개가 STT_BSN_MST 를 본사(·브랜드) 키로만 찾고 매장·영업일은 한 줄씩 거르고 있었다(실행 계획 HALF-SEEK — 로그인마다 본사 전 매장·전 기간 마감 매출을 읽음, 월별 추이·요약은 기간까지 넓음). perfaudit 는 점검 세션에 본사가 없어 대시보드가 400 으로 빠져 그동안 드러나지 않았다.
  - `common_db.build_hq_shop_seek_filter(conn, h_id, s_id, alias)`: SHOP 목록(PK)으로 '브랜드 = ? AND 매장 IN (…)'(브랜드 없으면 '브랜드 IN (…) AND 매장 IN (…)') 조건을 만든다. 매장이 1,800개를 넘으면 예전처럼 조건 없이.
  - 매장 IN 목록을 인자로 보내면 SQL Server 가 매장을 한 범위로 묶고 영업일은 여전히 거르기만 해서(변수 계획 확인), 6개 SQL 에 `OPTION (RECOMPILE)` — 실제 값으로 계획을 세워 매장마다 (매장, 영업일) 로 찾는다. 대시보드는 요청이 적고 결과는 5분(오늘은 1분) 캐시라 다시 짓는 비용이 작다.
  - 결과는 같다(SHOP 에 없는 매장 ID 의 마감 행만 빠짐). 매장 대시보드·개점 현황은 이미 (매장, 영업일) 탐색이라 그대로.
  - 확인: 값을 넣은 실행 계획(실행 안 함)에서 6개 SQL 모두 STT_BSN_MST SEEK(H_ID·S_ID·SHOP_ID·BSN_DT), 브랜드 지정 5매장 → 5번, 전체 2브랜드×5매장 → 10번 탐색.

## 2026-11-16

### [2026-11-16.07] [CCSFG] 화면 글자 넘침·모양 전체 점검·수정
- **파일**: `frontend/src/pbdw/PbReport.jsx`(한 줄 칸 글자 맞춤 `textWidth`), `frontend/src/pbdw/PbGraph.jsx`(고정 축 눈금 상한), `frontend/src/page-common.css`(`.toolbar-left`·`.toolbar-right`·`.tbtn` 신설), `frontend/src/ClearableInput.jsx`(표준 입력칸 기본), `frontend/src/BmBgBcBdDay.jsx`·`HsbCret.jsx`(검색칸 표준 모양), `frontend/src/DepartmentEntryCret.jsx`(코드 목록 기본값)
- **내용**: 사용자 지시 '디자인 중 글씨의 칸이 넘치거나 그런 것들도 다 수정'. 점검 방법: 개발 PC 에서 임시 하네스 페이지(가짜 사용자 · 모든 API 빈 자료 — 로그인·DB 요청 없음)를 Edge headless 로 열어, 쓸 수 있는 메뉴 118개 화면(1,600·1,366px)과 PB 양식 280개(그럴듯한 가짜 값 3줄 — 매장명·12,345,678·날짜·코드)의 글자마다 실제 그려진 영역이 칸 밖으로 나가거나 잘리는지 재고 화면을 캡처해 눈으로도 확인. 점검 뒤 임시 파일 삭제.
  - ① **PB 양식 금액 끝자리 잘림**: 칸보다 긴 숫자가 오른쪽으로 넘쳐 잘려 '12,345,678' 이 '12,345,67'·'12,345,' 로 보였음(예: 매장별 실적보고 88칸) → 한 줄 칸은 글자 폭을 계산해(캔버스, 캐시) 칸에 맞게 가로로만 줄임(최대 60%), 더 넘치면 잘리되 마우스를 올리면 전체. 모든 PB 양식에 적용(공용 PbReport). 다시 재니 가로 잘림 0(드롭다운 목록 안 6px 숨은 칸 제외).
  - ② **영업 목표 분석 그래프 화면 멈춤**: PB 그래프 고정 최대값(900)보다 값이 훨씬 크면 눈금을 한 칸씩 늘리는 반복이 수십만 번 돌아 화면이 멈췄음 → 더할 눈금이 20칸을 넘으면 자동 눈금.
  - ③ **툴바 버튼 위치**: 1,366px 화면에서 조건이 많은 화면(기간별·시간대별·할인 분석, 육류빌·이익률·상품권·식권 등)의 5개 버튼(신규~닫기)이 아래 줄 왼쪽으로 밀려났음 → 왼쪽 조건 영역이 남는 폭을 차지하고 그 안에서 줄바꿈(지침 §5 '버튼은 1열 오른쪽 끝').
  - ④ **화면 안 작은 버튼 모양**: 33개 화면 81곳이 정의 없는 `className="tbtn"` 을 써서 브라우저 기본 버튼(큰 글씨·회색 테두리)으로 보였음 → `.tbtn` 을 툴바 버튼과 같은 모양으로 정의.
  - ⑤ **입력칸 기본 모양**: `ClearableInput` 에 style 을 안 준 29곳이 기본 입력칸(다른 높이·큰 안내 글자)으로 보였음 → 따로 클래스가 없는 칸은 표준 INPUT_STYLE 을 바탕으로. 일 매출 통합 현황 'POS 검색'·본사 등록 '검색' 칸도 표준으로.
  - ⑥ 기안 관리: 코드 목록 응답 모양이 다르면 화면 전체가 빈 화면으로 멈추던 것 → 빈 목록 기본값.
  - 그대로 둠: 큰 제목·숫자가 칸보다 3~4px 높게 보이는 16곳(지침 §24 — 세로는 글자 위·아래가 잘리지 않게 일부러 보이게 둠).

### [2026-11-16.06] [CCSFG] 통합 테스트 — 버그 6건 수정 · 점검 도구 보강
- **파일**: `backend/master_data/goods_cret_db.py`(`_PREV_ENC`), `backend/business/bsn_day_db.py`·`bsn_dst_term_db.py`·`backend/shop_cfg/cfg_accdt_db.py`(SQL 안 '—'), `backend/analysis/day_of_week_rtv_db.py`, `backend/master_data/shop_cret_db.py`(`fetch_shoppt_list`), `backend/business/etax_cret_db.py`·`frontend/src/EtaxCret.jsx`, `docs/tools/perfaudit.py`·`lockaudit.py`
- **내용**: 사용자 지시 '통합 테스트 한번 더 해주고 수정할게 있으면 반영'. 운영 DB 쓰기 없이: 백엔드 466개 모듈 컴파일·불러오기, 화면 운영 빌드(npm run build), 전체 조회 점검(GET 958 호출), 이번 세션 저장 점검(writecheck 16묶음 87함수 — 막는 경로 전부 안내 문구로 멈춤), 전자계산서 매칭 시험 17건, 잠금 정적 점검.
  - ① **연결 인코딩 오염(운영 영향 큼)**: 상품 등록·상품 분류 등록·AI 번역이 연결 인코딩을 잠시 바꾼 뒤 webCC 의 '실행 드라이브 H: 면 cp949, 아니면 utf-8' 규칙으로 '복원' → E:(개발)·D:(운영)에서는 utf-8 로 바뀐 풀 연결이 다른 화면에 다시 쓰여 한글 조회 실패·깨짐(저장이면 한글이 깨진 채 저장될 수 있음). `_PREV_ENC = common_db._db_encoding()`(연결과 같은 규칙, 확인 cp949). 이것 때문에 전체 점검에서 한글 든 SQL 32개가 실행 계획을 못 받고 있었음.
  - ② **SQL 안의 '—'(cp949 에 없는 글자)**: 서버는 SQL 글자를 cp949 로 보내 그 조회가 통째로 실패 — 일 매출 상세 현황 상품 탭(10-29 추가한 SQL 주석)·할인 분석 매장별 탭·매장 POS 설정 매장 목록. '-' 로 바꿈. `lockaudit.py` N6 점검 추가(지금 0건).
  - ③ **요일 분석 조회 500**: `apply_shop_seek_sql(…, *params)` 인자 개수 오류(10-21부터) → 목록 그대로 넘김. 또 PB 식 브랜드 CASE 로 원장(STT_BSN_MST 87만 줄)을 본사 키로만 찾던 것 → 브랜드 있으면 같음 조건(결과 같음, 점검 Seek).
  - ④ **매장 등록 '매장유형' 목록이 늘 빈 칸**: CC1 에 없는 webCC 테이블 이름(shoppt) → 매장 유형 등록이 쓰는 SHOP_PATTERN(FMTONLY 확인).
  - ⑤ **전자계산서 계산서 등록 저장**: 표에서 몇 칸만 고쳐도 엑셀 칸 전부를 화면 값으로 다시 써서 날짜의 시각이 잘리고, 결제유형·증빙종류가 빈 예전 계산서는 '값 오류' 로 저장 안 됨 → 엑셀등록이 고친 줄(_excel)만 엑셀 칸 전부, 표에서 고친 줄은 고칠 수 있는 칸(등록 매장명·사업자번호·승인번호·품목·사용)만, 코드 검사는 값이 있을 때만. writecheck 3경우 추가, 테스트 시트 S-118. 거르기 No 칸 숫자 안내가 두 번 뜨던 것 한 번으로.
  - ⑥ **점검 도구 맹점**: perfaudit 가 SQL 컴파일 실패·API 서버 오류(500)를 기록만 하고 보고하지 않았음 → `docs/perf-audit.md` 끝에 두 목록. 앞에 주석·';WITH' 가 붙은 조회문도 칸 정보를 받게(전에는 화면 코드가 'NoneType' 으로 멈춰 뒤 SQL 을 못 봄).
  - 그대로 둠: CCSFG 메뉴에 없는 webCC 화면(매장 손익 시뮬레이션·매출 포지셔닝·로스 감사·점검 리포트·장바구니 분석 — CC1 에 표가 없거나 드라이버가 인자 형식을 지원 안 함), 카드승인 입금(연결 서버 SH_KRP 는 개발 PC 에서 연결 안 됨 — 환경), 상품 이미지 내려받기 550(예시 파일 없음).

### [2026-11-16.05] [CCSFG] 쿼리 속도·잠금(LOCK) 전체 점검·개선
- **파일**: `docs/tools/lockaudit.py`(신규 — 정적 점검 도구)·`docs/lock-audit.md`(결과)·`docs/tools/pk_cache.json`(기본 키 카탈로그), `backend/common_db.py`(풀 연결 `SET LOCK_TIMEOUT`·`DEADLOCK_PRIORITY LOW`, `_lock_timeout_ms`), `backend/pbdw/pbdw_db.py`(retrieve READ UNCOMMITTED), `frontend/src/errorText.js`(1222 안내), `backend/stock/giftset_stock_cret_db.py`, `backend/suser_work/suser_env_cret_db.py`·`suser_salary_cret_db.py`, WHERE 의 ISNULL 비교 10곳(`business/department_entry_db.py`·`bsn_freeform_db.py`, `etcRtv/PrepaidCardRtv_db.py`, `expense/expense_entry_rtv_db.py`, `shop_cfg/cfg_accdt_db.py`·`cfg_store.py`), `db_scripts/ccsfg_perf_index.sql`(10번), `backend/.env.example`, 매뉴얼 `index.html` 3.6·6장, `CLAUDE.md` §22
- **내용**: 사용자 지시 '쿼리에 대한 속도 및 LOCK 에 대해 전체적으로 검수 및 개선'.
  - 속도: `perfaudit.py` 전체(GET 958 호출·SQL 524) 다시 — SCAN 0, HALF-SEEK 19(11-12 와 같은 항목, 사유는 11-12.03 · 인덱스 권장 1~9 는 12월 이관 때). 오늘 새 화면(UNIERP·DUZON·전자계산서) 문제 0.
  - 잠금 정적 점검 도구 `lockaudit.py`: 백엔드 SQL 1,472개 + PB 양식 SQL 279개를 읽어 NOLOCK 빠진 읽기·WHERE 의 ISNULL(칸,'') 비교·#임시 테이블·SELECT *·기본 키 앞/중간 칸이 빠진 UPDATE/DELETE(잠금 확대 위험)·일부러 잠그는 읽기(UPDLOCK 채번 5곳)를 찾음. 결과: NOLOCK 빠진 읽기 0(오탐 정리 — 주석·CTE·UPDLOCK 채번), ISNULL 0(WHERE 10곳 고침, CASE 안은 인덱스와 무관해 그대로), #임시 0, SELECT * 0(4곳 고침).
  - 고침 ① PB 양식 SQL 에 NOLOCK 이 빠진 테이블 8개 양식(예: UNIERP 매출현황의 GOODS 120만 줄) → `pbdw_db.retrieve` 가 그 조회만 READ UNCOMMITTED(= 모든 테이블 NOLOCK)로 실행하고 원래 수준으로 되돌림(확인: 조회 뒤 격리 수준 2=READ COMMITTED).
  - 고침 ② 웹 연결 잠금 대기: 지금까지는 POS·PB 가 잡은 잠금을 쿼리 제한(120초)까지 기다리며 그동안 자기가 잡은 잠금을 쥐고 다른 요청을 줄 세웠음 → 풀 연결에 `SET LOCK_TIMEOUT 10000`(10초, `.env WEBCC_DB_LOCK_TIMEOUT_MS`) + `SET DEADLOCK_PRIORITY LOW`(교착 때 웹이 물러나 매장 POS 보호). 넘으면 1222 → 화면 '같은 자료를 다른 곳에서 처리하고 있습니다'(errorText.js). 저장은 rollback 이라 바뀐 것 없음.
  - 고침 ③ 선물세트 물류상품 연결 UPDATE goods: 기본 키의 매장 칸 없이 (본사·브랜드·상품) 으로 고쳐 브랜드 상품 전체를 잠그며 훑던 것 → 그 상품이 있는 매장을 NOLOCK 으로 찾고 기본 키로만 UPDATE(결과 같음, writecheck Clustered Index Seek).
  - 고침 ④ WHERE 의 `ISNULL(칸,'') = ''`/`<> ''` 10곳 → `(칸 IS NULL OR 칸 = '')`/`(칸 IS NOT NULL AND 칸 <> '')` (뜻 같음, 지침 §10). ⑤ 급여체계 설정 SELECT * → 칸 이름(sys.columns, FMTONLY 31·42칸 확인), 급여 정산 쪽에 똑같이 복사돼 있던 조회 함수는 설정 쪽을 부르게 합침(절대금지 5).
  - 그대로 둠: 재고 수불 '그날 줄 표시' UPDATE 7곳(STOCK_BOOK 키가 상품→일자 순이라 매장 장부를 훑음, 매장당 평균 약 2천 줄·잠금은 그날 줄만) → 인덱스 권장 10) IX_STOCK_BOOK_SHOP_DT(12월 이관 때). 작은 표(2천 줄 이하) UPDATE 21곳. PB 양식 SQL 의 ISNULL 비교 27곳(PB 원본 그대로).
  - 함께: 이번 세션 파이썬 고침에서 줄바꿈(LF/CRLF)이 바뀐 파일 18개를 커밋 때 줄바꿈으로 되돌림(내용 변경 없음).

### [2026-11-16.04] [CCSFG] 전자계산서 관리 화면 (PB w_etax_cret, 1차 #43)
- **파일**: `backend/business/etax_cret_db.py`·`etax_cret_router.py`(신규, `/api/etax-cret/list·settle·match-save·excel·reg-save·reg-delete`)·`business/__init__.py`, `frontend/src/EtaxCret.jsx`(신규)·`Mdi.jsx`(PAGE_MAP `m_etax_cret`), `backend/pbdw/srd/d_etax_match_dept.srd`·`d_etax_match_dept_sum.srd`·`d_etax_excel.srd`(신규)·`srd_bundle.py`, 매뉴얼 `screens/m_etax_cret.html`·`index.html`
- **내용**: PB 보이는 탭 둘 — ① 매칭 등록: [매칭정산](보이는 계산서 ↔ 그달 계산서 발행 기안: 사용 중지 업체 해제 → 지운 전표번호 풀기 → 1대1 귀속부서 → 1대1 매장정보 → 다대1 귀속부서 → 다대1 매장정보, PB ue_settle 순서·조건 그대로)·[도움말]·'총 N건 중 M건 매칭(%)', 매칭정산 뒤에만 [저장](ETAX_ENTRY 고친 줄 + DEPARTMENT_ENTRY.etax_no). ② 계산서 등록(입출금 관리자만): [엑셀등록](d_etax_excel 칸 순서, 그달만·사업자번호/사업장명 필수·면세 F/과세 V·계산서 C/세금 T, 승인번호 같으면 고침·매칭된 줄 건너뜀)·[엑셀형식 다운로드]·처리건수, [저장](새 줄 번호 = 본사 최대+1), [삭제](사용 해제 줄은 전표번호 없을 때만 DELETE, 사용 줄은 사용 해제), 사용 칸 두 번 눌러 끝까지. 위쪽 거르기 8칸(! 제외)·매칭검색·사용여부(처음 사용) PB ue_filter_all 그대로.
  - PB 와 다르게 한 것(개발 이력): 다대1 매장정보 단계가 앞 단계 그룹 번호를 같이 써서 이미 붙은 기안을 다른 계산서로 다시 붙이던 것 바로잡음, 짝짓는 칸이 빈 기안은 건너뜀(PB 는 정산이 멈춤), 엑셀등록 확인 문구에서 '실행중인 엑셀 종료' 안내 뺌, 매장 고르기 거르기 뺌(계산서는 매장 'ALL' — PB 는 매장을 고르면 표가 빔), 다른 고침이 있으면 삭제 전 먼저 저장하게 막음, 'No는 슛자만' 오타 바로잡음. 서버가 저장 때 본사·그달·기안 계산서 번호를 다시 확인.
  - 점검: pbdw_check 2개 양식 컬럼 일치·Seek, perfaudit `etax-cret/list` 문제 SQL 0/1, writecheck UPDATE/INSERT/DELETE ETAX_ENTRY·UPDATE DEPARTMENT_ENTRY 키 Seek + 막는 경로 5개(길이·다른 달·숫자·전표번호 있는 줄 삭제), 매칭 로직 DB 없는 시험 17개 통과. 테스트 시트 S-114~S-117.

### [2026-11-16.03] [CCSFG] UNIERP I/F · DUZON I/F 화면 (PB w_if_unierp · w_if_duzon, 1차 #45·#46)
- **파일**: `backend/business/if_erp_db.py`·`if_erp_router.py`(신규, `GET /api/if-erp/list?kind=`)·`business/__init__.py`, `frontend/src/IfErpRtv.jsx`(공용)·`IfUnierpRtv.jsx`·`IfDuzonRtv.jsx`·`Mdi.jsx`(PAGE_MAP `m_if_unierp`·`m_if_duzon`), `backend/pbdw/srd/d_unierp_if_no1~3.srd`·`d_duzon_if_no1.srd`·`d_duzon_if_no2_j153.srd`·`srd_bundle.py`, `docs/tools/perfaudit.py`(VARIANTS), 매뉴얼 `screens/m_if_unierp.html`·`m_if_duzon.html`·`index.html`
- **내용**: PB 그대로 조회 전용 탭 화면 — UNIERP 매출현황(결제)·근태관리·영업일보, DUZON 출고현황(헤더)·출고현황(디테일). PB 양식을 PbGrid 로 그대로, 본사만 필수, 기간 7일 전~오늘·PB 기간 목록, 선택 탭만 조회, 엑셀.
  - PB 와 다르게 한 것(개발 이력): PB UNIERP 탭3 조회가 dw_1 을 다시 조회하는 오타(영업일보 표가 늘 빔) → 웹은 영업일보 양식을 조회. 브랜드 비면 브랜드별로 나눠 조회, 매장 CASE 가 공용 모양인 양식(DUZON 디테일)은 매장 목록 IN.
  - 점검: pbdw_check 5개 양식 컬럼 일치·Seek, perfaudit `if-erp/list` 문제 SQL 0/6.

### [2026-11-16.02] [CCSFG] 매장별 입출금 분석 — 매장별 세부 내역 저장·[통장매칭 정산] (PB ue_save tabpage_3·pb_6) — 2단계 끝
- **파일**: `backend/expense/expense_entry_rtv_db.py`(`save_dtl`·`bankbook_match`), `backend/expense/expense_entry_rtv_router.py`(`POST /shop/dtl-save`·`/shop/bankbook-match`), `frontend/src/ExpenseEntryShopRtv.jsx`, `backend/pbdw/srd/d_bank_entry_cret.srd`(대조용 신규)·`srd_bundle.py`, `frontend/public/manual/screens/m_expense_entry_shop_rtv.html`·`index.html`
- **내용**: ① 저장 — PB 입력 칸(tabsequence) 그대로 PbGrid 입력: 통장·결제예정일(CFM 승인 줄은 PB protect 대로 잠김)·CFM·증빙여부·전자문서번호·통장 일련번호·은행명·계좌번호·예금주 → 고친 줄 UPDATE EXPENSE_ENTRY + mod. 결제예정일·CFM 두 번 누르면 그 줄부터 끝까지 같은 값(입출금 관리자만, 결제예정일은 승인 줄 건너뜀, PB doubleclicked 문구).
  - ② 통장매칭 정산 — PB 그대로: '결제예정' 체크·시작=끝 하루 필수(PB 문구), 그날 통장 거래(입출금 대상) 중 같은 매장·같은 출금액·안 쓴 거래 → 없으면 거래 상대 이름 = 예금주·같은 금액 거래를 짝지어 EXPENSE_ENTRY be_no·epse_bankbook_yn 'Y', BANK_ENTRY be_finish_yn 'Y'·be_finish_id 'EXPENSE_ENTRY'. 건수 확인('총 N건 의 자료가 매칭 되었습니다…') 후 저장. 이미 매칭된 줄은 건드리지 않음.
  - PB 와 다르게 한 것(개발 이력): 두 번째 짝짓기에도 '안 쓴 거래' 조건(PB 는 없어 한 거래가 두 줄에 붙을 수 있음), 서버가 줄 키로 다시 읽어 짝지음, 저장 안 한 고침이 있으면 먼저 저장하라고 막음(PB 는 '반드시 저장 후' 안내만), PB 통장 거래 SQL 의 SHOP_BANKBOOK_ENTRY 조인(표시용 분류명 — pbdw_check 에서 전체 훑음)은 매칭에 안 써서 뺌. 통장 일련번호 숫자·글자 길이 확인.
  - 점검: writecheck(조회는 가짜 값) UPDATE EXPENSE_ENTRY·BANK_ENTRY 키 Seek, 통장 거래 조회 BANK_ENTRY·SHOP·SHOP_BANKBOOK Seek, 막는 경로 4개. 테스트 시트 S-113.

### [2026-11-16.01] [CCSFG] 매장별 입출금 분석 — 매장별 세부 내역 [전표생성] (PB pb_1 · wf_dpte_bill_cret) · 줄 키 응답 누락 수정
- **파일**: `backend/expense/expense_entry_rtv_db.py`(`create_dpte_bills`, `_SHOP_EXTRA` 에 expense_entry_h_id·shop_id), `backend/expense/expense_entry_rtv_router.py`(`POST /api/expense-entry-rtv/shop/dpte-bill`), `frontend/src/ExpenseEntryShopRtv.jsx`, `frontend/public/manual/screens/m_expense_entry_shop_rtv.html`·`index.html`
- **내용**: PB 그대로 — 부서 선택(PB dw_dpt) + CFM '승인' 으로 거른 상태에서, 화면에 보이는 줄 중 기안전표번호 없는 줄마다 DEPARTMENT_ENTRY(키 h·dpte_dt·dpte_no) 1건: 기안일 = 결제예정 시작일(dp_1), 번호 = 그날 MAX+1, s_id 'ALL'·매장·부서·dpte_st 'E'·dpte_cret_st 'E'·명칭/세부명칭 = 계정명·내용 = 메모·금액 = 출금액·확정일/계산서일 = 결제예정일·사업자번호·은행/계좌/예금주/업체·memo = 기안문서번호·sort_no 1, 그 줄 EXPENSE_ENTRY.dpte_bill_no = YYYYMMDD+번호 3자리. PB 문구('조회된 자료가 없습니다.'·'…(CFM = 승인)'·'…부서선택을 해야합니다.'·확인 문구·'기안 전표 생성 자료가 없습니다.'), [전표생성 주의사항] 안내 그대로.
  - PB 와 다르게 한 것(개발 이력): 화면 줄 키로 서버가 다시 읽어 만듦·승인 아닌 줄/번호 있는 줄 건너뜀·UPDATE 에 '번호 없음' 조건(두 번 만들기 방지)·글자 길이 확인·줄마다 계정 범위 확인. PB 안내의 '사업자번호 없으면 불가'는 PB 코드에서 검사하지 않음 → 웹도 막지 않음.
  - 고침: 매장별 세부 내역 응답에 expense_entry_h_id·expense_entry_shop_id 가 빠져 있어 첨부파일 창(2026-11-10)이 본사·매장 키 없이 열렸음 → 응답에 넣음.
  - 점검: writecheck(조회 2개는 가짜 값) SELECT EXPENSE_ENTRY·EXPENSE·DEPARTMENT_ENTRY Seek, INSERT DEPARTMENT_ENTRY, UPDATE EXPENSE_ENTRY Seek, 막는 경로 3개. 테스트 시트 S-112.

## 2026-11-13

### [2026-11-13.17] [CCSFG] 직원 현황 — '직원 권한설정' 탭 (PB d_suser_open_emp_cret, 저장)
- **파일**: `backend/business/suser_dtl_rtv_db.py`(`fetch_open`·`save_open`), `backend/business/suser_dtl_rtv_router.py`(`/open`·`/open/save`), `frontend/src/SuserDtlRtv.jsx`, `frontend/src/pbdw/PbReport.jsx`(PbGrid 입력 칸 `password` 옵션), `backend/pbdw/srd/d_suser_open_emp_cret.srd`(신규)·`srd_bundle.py`, `frontend/public/manual/screens/m_직원현황.html`·`index.html`
- **내용**: PB w_suser_dtl_rtv 탭2 그대로 — 조회 (h, s, shop, 'Y'), 직원 분류 목록 d_suser_minor_dddw_list (h, s, SHOP.DN_SUSER='S' 면 매장 아니면 'ALL', 'B'), 라디오 전체 조회·개점 가능 직원(직원 분류 있음)·일반 직원(PB ue_filter), 입력 칸 사번·직원 분류·POS관리자·비밀번호·근무중(PB tabsequence), 저장 = 고친 줄 UPDATE SUSER (키 h·s·shop·suser_id)+mod, 매장 'ALL' 이면 '매장을 선택하세요.'(PB 401), 본사·브랜드 필수(PB 403·402). 권한 PB open 대로 관리자 A·대리점 P·매장운영 관리자(shop_admin_yn)+CC 계정(서버 403).
  - PB 와 다르게 한 것(개발 이력): 비밀번호(PB 도 가려 보임)를 화면에 보내지 않고 새로 넣은 줄만 바꿈, 글자 길이 확인(check_varchar_bytes), 다른 매장 직원이면 거절.
  - 점검: pbdw_check 칸 수 OK·Seek, writecheck UPDATE SUSER Seek·막는 경로 2개, FMTONLY 조회 함수 OK. 테스트 시트 S-111.

### [2026-11-13.16] [CCSFG] 엑셀 날짜 변환 공용화 · CC 사용자 등록 '파일 저장 권한' (백로그 남은 일)
- **파일**: `frontend/src/excelImport.js`(`excelDateStrict` 추가), `BsnInfoReg.jsx`·`MainExpenseReg.jsx`(→ `excelDate`), `CustomerCret.jsx`·`GiftCouponCret.jsx`·`PrepaidCardRtv.jsx`·`sttBsnMst.jsx`(→ `excelDateStrict`), `backend/shop_mng_db.py`, `frontend/src/CcUserCretRtv.jsx`, `frontend/public/manual/screens/m_env_cret.html`·`index.html`
- **내용**: ① 6개 화면에 복사돼 있던 엑셀 날짜 변환을 `excelImport.js` 로 합침. 화면별 차이가 있어 둘로: `excelDate`(못 읽으면 글자 그대로 — BsnInfoReg·MainExpenseReg·기안 관리, 예전과 같음) / `excelDateStrict`(실제 있는 날짜만, 못 읽으면 '' — 예전 CustomerCret normalizeDate). 바뀐 점: 고객쿠폰·선불카드·마감 매출 엑셀 등록도 '2026-13-45' 같은 없는 날짜를 '' 로(예전엔 그대로 보내 DB 날짜 변환 오류), 마감 매출은 7자리 숫자 같은 애매한 값도 ''. node 로 8가지 입력 확인.
  - ② PB d_cc_user_cret_list·_dtl 의 '파일 저장 권한'(cc_user.file_save_yn, 해제 = 그 계정 모든 화면 엑셀 저장 막음 — fileSavePerm 이 이미 읽고 있었음)을 목록 칸·상세 체크로 추가, 조회·추가·수정에 반영(새 계정 기본 Y). writecheck INSERT·UPDATE CC_USER 키 Seek.

### [2026-11-13.15] [CCSFG] 배포 묶음 ccsfg_20261113_125534 (매뉴얼 31페이지·안내 문구 포함)
- **파일**: `release/ccsfg_20261113_125534.zip`(make_release — 파일 839개, .srd 0·.env 없음)
- **내용**: 2026-11-13.13 묶음(ccsfg_20261113_122249)에 2026-11-13.14(사용자 매뉴얼 31페이지·공통 설명·화면 안내 문구)를 더한 묶음. 앞 묶음을 서버에 올리지 않았으면 이것만 올리면 된다.

### [2026-11-13.14] [CCSFG] 사용자 매뉴얼 — 사용법 페이지 31개 새로 · 공통 설명 갱신 (쓸 수 있는 메뉴 전부 사용법 있음)
- **파일**: `frontend/public/manual/screens/` 신규 31개(m_bm_bg_bc_bd_day · m_stt_bsn_mst · m_bsn_mst_month · m_bsn_mst_term · m_stt_bsn_tm · m_bsn_ccl_term_analysis · m_bsn_dst_term · m_stt_bsn_crg_card · m_bsn_all_graph_rtv · m_bsn_rct_event_rtv · m_customer_cret · m_customer_minor_cret · m_expense_cret · m_expense_minor_cret · m_suw_rtv_term_all · m_suw_rtv_term · m_suw_rtv_day · m_good_cret · m_pos_printer_gd_cret · m_goods_kind_cret · m_goods_vrf · m_hsb_cret · m_suser_cret · m_suser_minor_cret · m_print_form_cret · m_stable_minor_cret · m_discount_cret · m_discount_minor_cret · m_voucher_cret · m_del_pps_cret · m_env_cret), `frontend/public/manual/index.html`(2.1 왼쪽 메뉴 '미사용' 표시·숨김 설명, 3.4 엑셀 막는 설정 이름을 'CC 사용자 권한 등록의 파일저장'으로, 6장), 기존 화면 페이지 '신규</span>을' → '를' 맞춤법, `frontend/src/DiscountCret.jsx`·`frontend/src/SuserMinorCret.jsx`·`frontend/src/PrepaidCardRtv.jsx`(안내 문구)
- **내용**: menu-status 기준 '사용 가능' 115개 중 미사용 3개(재고관리 — 매뉴얼에 싣지 않음)를 빼고 페이지 없던 31개를 화면 코드(탭·고르는 칸·칸 이름·안내 문구·버튼)를 읽어 _template 순서로 작성 → 사용법 페이지 112개. 같은 화면을 쓰는 메뉴(입출금 계정/분류 = ExpenseCret, 직원별/기간별 근태조회 = SuserWorkRtv)는 서로 안내.
  - 화면 안내 문구 정리: 할인 등록의 '할인 마스터 탭' → '할인 등록 탭'(탭 이름 바꾼 뒤 남아 있던 것), 직원 분류 등록 삭제 안내의 '활성 여부(live_yn)를 N' → '사용 체크를 풀고 저장'.

### [2026-11-13.13] [CCSFG] 배포 묶음 ccsfg_20261113_122249 · webCC 기능 유지 결정 · 설치 문서 명령 오타
- **파일**: `release/ccsfg_20261113_122249.zip`(make_release — 파일 810개, PB 양식 묶음 다시 만듦·화면 빌드), `docs/deploy/서버_설치_순서.md`
- **내용**: 사용자 결정(2026-11-13): 선불카드 현황·카카오톡 상품권 현황의 webCC 기능·칸(주문 미연결 사용 포함, 메모·전화번호·결제 포스·마일리지, 선불카드 등록·잔액 조정, 건수합계·정산 세부 추가 칸)은 계속 둔다. 2026-11-12~13 작업(시간대 등록·카카오페이 현황·SMS 환경등록·상품 추가기능·포스 관리·고객쿠폰·A 대조 ② 전체·왼쪽 메뉴 미사용 대메뉴 숨김 등)을 묶음으로. 묶음 점검: .srd 0개, .env 없음(.env.example 만), requirements 변경 없음(서버 setup 불필요).
  - 설치 문서 2장 화면 폴더 robocopy 명령의 `\frontend` 가 제어 문자(\f)로 깨져 있던 것 바로잡음.

### [2026-11-13.12] [CCSFG] CC 사용자 권한 등록 — 화면 보안 등록 PB 두 표·저장 칸 PB 대로, 보안 그룹 '메인화면 파일저장', 권한 검사 (A 대조 ② 마지막)
- **파일**: `backend/sct_dp_cret_db.py`, `backend/sct_dp_cret_router.py`, `frontend/src/SctDpCret.jsx`, `frontend/public/manual/screens/m_sct_dp_cret.html`(신규)
- **내용**: PB w_sct_dp_cret 탭1 = 대메뉴 표(d_sct_dp_cret: 화면ID·사용·화면 명칭) → 고른 대메뉴의 화면 표(d_sct_dp_sub_cret: 화면 명칭·사용·파일저장). webCC 는 한 목록에 '숨김·엑셀차단'(PB 와 반대 뜻) → PB 두 표·'사용/파일저장'으로. PC·모바일 고르기는 webCC 기능이라 남김(모바일 메뉴도 같은 표로 막음).
  - 저장(SECURITY_DISPLAY, 그룹 행 모두 지우고 다시 넣기 — PB 와 같음): PB 처럼 SCTD_ST(숨김 'N'/보임 'Y')·SCTD_LV(1 대메뉴/2 화면) 채움, 파일저장만 막은 행은 보이는 화면만(PB). SCTD_LV_1ST/2ND(PB 메뉴 객체 배열 순번)는 웹 메뉴로 같게 못 만들어 비움 — PB 메뉴 숨김(uo_menu)·웹 메뉴(menu_db)는 live_yn='Y' 만 봄(호환 확인). 오류면 되돌림.
  - 탭2(SECURITY): PB d_security_cret 칸·순서로, '메인화면 파일저장'(sct_mdi_file_save_yn) 추가, '정보' 칸 뺌(값 유지). 글자 길이(check_varchar_bytes·maxBytes)·순서 숫자·ID 중복 확인, 오류면 되돌림.
  - 권한: PB open 처럼 관리자 A·대리점 P·본사 H(+CC 계정)만, 아니면 403 '사용 권한이 없습니다.' + 계정 범위(check_session_scope). 브랜드 없이 본사만으로 조회(PB 와 같음 — 예전엔 브랜드를 요구).
  - 점검: writecheck(SHOWPLAN) SYS_MENU 조회·SECURITY_DISPLAY 삭제/추가·SECURITY 추가/수정/삭제 모두 키 Seek, 막는 경로 4개(명칭 빈칸·길이·순서 숫자·ID 중복) 예외 확인. 테스트 시트 S-110.

### [2026-11-13.11] [CCSFG] 왼쪽 메뉴 — 하위 메뉴가 모두 '미사용'인 대메뉴 숨김 (사용자 지시)
- **파일**: `frontend/src/Mdi.jsx`(메뉴 불러온 뒤 거르기), `frontend/public/manual/index.html`(메뉴 안내 3장·6장)
- **내용**: 사용자 지시 '수발주관리HQ 처럼 전체 메뉴가 미사용이면 대메뉴도 화면에서 안 보이게, 다른 메뉴도 같게'. `/api/menu` 결과에서 하위 메뉴가 하나 이상이고 모두 `ccsfgMenuMap.CCSFG_UNUSED_MENUS` 인 대메뉴를 뺀다. 지금 기준(ccsfg_menu.sql) 숨겨지는 대메뉴: 수발주관리(23)·수발주관리HQ(16)·재고관리(16). 일부만 미사용인 경영관리(3/15)·입출금관리(3/9)·재고관리HQ(6/8)는 그대로 보이고 미사용 메뉴에 '미사용' 표시 유지. 서버·DB 변경 없음(미사용 목록에서 빼면 다시 보임).

### [2026-11-13.10] [CCSFG] 카카오톡 상품권 현황 — 표 칸을 PB 순서·이름으로, 빠진 PB 칸(취소·카드 번호·매장정보) 추가 (A 대조 ② 조회 표 4)
- **파일**: `frontend/src/KakaoGiftRtv.jsx`, `backend/etcRtv/KakaoGiftRtv_db.py`(매장별 합계·세부내역에 `shop.memo AS shop_memo`), `frontend/public/manual/screens/m_kakao_bsn_crg_rtv.html`(신규)
- **내용**: PB 양식(d_kakao_bsn_crg_shop_sum · d_kakao_bsn_crg · d_kakao_stt_bsn_crg · d_kakao_bsn_crg_dtl) 보이는 칸 순서·이름으로. 세부내역: 구분→대행사, 승인 일시→실 승인일자, 적립→상품권 액면가액, 영수증금액→최종 영수증 금액, '취소'(live_yn 'N' → Y)·'매장정보' 추가. 매장별 합계: 머리글 띄어쓰기 PB 대로, '매장정보' 추가. 정산 세부 자료: '카드 번호'·'취소' 추가, PB 에 없는 대행사·POS 액면가액·POS 잔액은 뒤로. 정산 자료: '취소 금액 합계'·'정산금액 합계(POS)'.
  - 이 화면도 webCC 칸(건수합계 등)이 있어 PbGrid 로 통째로 바꾸지 않음. 점검: 바꾼 SQL 2개 FMTONLY 컴파일 OK(SHOP 칸 하나 추가라 계획 변화 없음).

### [2026-11-13.09] [CCSFG] 선불카드 현황 — 탭1~4 표 칸을 PB 순서·이름으로, 빠진 PB 칸 추가 (A 대조 ② 조회 표 3)
- **파일**: `frontend/src/PrepaidCardRtv.jsx`, `backend/pbdw/srd/d_bsn_mst_etc_rtv.srd`(대조용 신규)·`srd_bundle.py`, `frontend/public/manual/screens/m_prepaid_card_rtv.html`(신규)
- **내용**: 이 화면은 webCC 가 PB 에 없는 기능(주문 미연결 사용 포함, 선불카드 메모·전화번호·결제 포스, 마일리지, 선불카드 등록·잔액 조정 탭)을 많이 더해 PbGrid 로 통째로 바꾸지 않고, 표 칸만 PB 양식(d_bsn_mst_etc_rtv · d_prepaid_card_entry_save_rtv · _sum_rtv · d_prepaid_card_rtv) 보이는 칸 순서·이름으로 앞에 두고 webCC 칸은 뒤에 남김.
  - 사용 세부 내역: 빠져 있던 PB 칸 결제No·현/영·상품권·후불·포인트·봉사료·객수 추가(서버는 이미 보내고 있었음), '판매번호' → '판매No'.
  - 적립 세부 내역: 일자→영업일자, PP 카드번호→카드번호, 충전금액→적립금액, 충전일시→적립일시, 가용금액→유효금액. 매장별 합계: 일자→영업일자, 충전합계→적립금액. 카드 발행 현황: 가용금액→가용누적액, 유효일자→가용일자, 칸 순서 PB.
  - 서버·저장 변경 없음. 잔액 조정 도움말의 '충전 세부 내역' → '적립 세부 내역'.

### [2026-11-13.08] [CCSFG] 식권 사용 현황 — 상세·집계 탭 PB 양식 그대로(PbReport) + 식권 고르기 (A 대조 ② 조회 표 전환 2)
- **파일**: `backend/etcRtv/bsn_mlt_rtv_db.py`(`fetch_report`·`fetch_vcr_list`, 예전 탭1·2 손 SQL 삭제), `backend/etcRtv/bsn_mlt_rtv_router.py`(`/gd-term`·`/term` → `/list?kind=`, `/vcr-list` 추가, 계정 범위 확인), `frontend/src/BsnMltRtv.jsx`, `backend/pbdw/srd/d_bsn_mlt_gd_term.srd`·`d_bsn_mlt_term.srd`·`d_bsn_mlt_term_month.srd`·`d_voucher_dddw_list.srd`·`d_voucher_dddw_rtv.srd`(신규)·`srd_bundle.py`(280개), `docs/tools/perfaudit.py`, `frontend/public/manual/screens/m_bsn_mlt_rtv.html`(신규)
- **내용**: 예전 상세 탭은 주문마다 상품을 한 칸('상품내역')에 묶고 PB 의 상품명·단가·수량·금액 칸이 없었음 → PB 표 형식 양식(processing=0, 매장별 합계·전체 합계) 두 개를 SRD SQL 그대로 + PbReport. PB 식권 고르기(dw_ts, d_voucher_dddw_list (h,s,shop,'N'))를 조회 뒤 거르기로(탭1 vcr_id · 탭2 bsn_crg_vcr_id, PB ue_filter). 기간 기본·목록 PB 그대로, 0건 안내 PB 문구. 월 내역 합계(교차표)는 예전 펼침 그대로. '내역' 탭은 PB 숨긴 탭.
  - 점검: pbdw_check 칸 수 OK·Seek 만(3 양식), FMTONLY 함수 실행 OK, perfaudit 문제 0/5.

### [2026-11-13.07] [CCSFG] 상품권 사용 현황 — PB 양식 그대로(PbGrid) (A 대조 ② 조회 표 전환 1)
- **파일**: `backend/etcRtv/BsnVoucherRtv_db.py`·`BsnVoucherRtv_router.py`(다시 씀 — `/collectDetail`·`/issueSum`·`/issueDetail` → `/list?kind=`), `frontend/src/BsnVoucherRtv.jsx`(다시 씀), `backend/pbdw/srd/d_bsn_mst_vcr_rtv.srd`·`d_bsn_voucher_sum_rtv.srd`·`d_bsn_voucher_rtv.srd`(신규)·`srd_bundle.py`(276개), `docs/tools/perfaudit.py`(kind 값), `frontend/public/manual/screens/m_bsn_voucher_rtv.html`(신규)
- **내용**: 예전 화면은 손으로 옮긴 SQL·칸이라 PB 와 칸 구성이 달랐음(회수 내역에 후불·현/영·봉사료·포인트 없음, 발행 합계·세부 발행 내역 칸 다름 — docs/ccsfg-compare-a2.md). PB 세 탭(매장별 회수 내역·매장별 발행 합계·매장별 세부 발행 내역)을 SRD SQL 원본 그대로(pbdw) + PbGrid(칸·순서·합계 줄 PB 그대로). '매장별 회수 합계'는 PB 숨긴 탭. 기간 기본 이번 달 1일~오늘·목록(사용자 선택·오늘·어제·이번달·지난달) PB 그대로, 0건이면 '조회된 자료가 없습니다.', 엑셀 버튼. 계정 범위 확인(check_session_scope) 추가.
  - DB 부하: PB 매장 CASE → 브랜드 매장 목록 IN, 브랜드 비면 브랜드별로. 점검: pbdw_check 칸 수 OK·Seek 만, FMTONLY 함수 실행 OK, perfaudit 문제 0(같이 돌린 SMS 환경등록·매장별 상품 현황 비교형 포함 6 SQL).

### [2026-11-13.06] [CCSFG] A 대조 ② 칸 대조 — 등록 화면 칸 이름을 PB 로 (58칸)
- **파일**: `frontend/src/GoodsCret.jsx`, `PrinterGdCret.jsx`, `HsbCret.jsx`, `SctDpCret.jsx`, `DiscountCret.jsx`, `GoodsKindCret.jsx`, `DelPpsCret.jsx`, `BsnAllGraphRtv.jsx`, `docs/tools/pb_compare_keys.py`(신규), `docs/ccsfg-compare-a2.md`(신규)
- **내용**: PB 창의 보이는 양식(숨긴 탭 제외) 칸 이름을 웹 칸 key 와 맞대는 도구로 ② 14개 화면 대조 → 결과 `docs/ccsfg-compare-a2.md`. 웹 key 가 있고 머리글만 다른 칸을 PB 이름으로(상품 등록 6·프린터 상품 5·본사 등록 14·CC 사용자 권한 8·할인 20·상품 분류 1·취소원인 2·통합 영업 분석 2).
  - 그대로 둔 것: PB 머리글이 서로 바뀐 두 쌍(할인 최소/최대금액, 브랜드 업종/업태 — PB 원본 머리글이 칸과 엇갈림), 뜻이 바뀌는 칸(상품 '포인트 적립안함'·'원산지'(PB '분류2')), PB 자동 머리글(If Id·Cret Usrid…), 한 화면 여러 표에 같은 key 가 있어 PB 이름이 표마다 다를 수 있는 칸.
  - 조회 화면은 칸 구성 자체가 다른 표가 있어 PB 양식(PbGrid)으로 바꿀 차례(백로그): 상품권 사용 현황(회수 내역 후불·현/영·봉사료·포인트, 발행 합계·세부 발행 내역), 식권 사용 현황 상세(상품명·단가·수량·금액), 선불카드 사용 세부(상품권·후불·객수…), 카카오톡 상품권 세부(대행사·잔액·액면가액·취소), CC 사용자 권한 화면 보안 탭.

### [2026-11-13.05] [CCSFG] 매장별 상품 현황 — 상품 히스토리 조회 '전체 비교형'(PB 기본) 추가
- **파일**: `backend/master_data/goods_vrf_db.py`(`fetch_goods_hist_xtab`), `backend/master_data/goods_vrf_router.py`(`GET /api/goods-vrf/hist-xtab`), `frontend/src/GoodsVrf.jsx`, `backend/pbdw/srd/d_vrf_goods_hist_rtv.srd`(신규)·`srd_bundle.py`(274개)
- **내용**: PB w_goods_vrf 탭3 라디오 '리스트형(grid)'(d_vrf_goods_hist_rtv_1) / '전체 비교형'(d_vrf_goods_hist_rtv, 기본 체크). 웹은 리스트형만 있었음 → 비교형 추가, 기본값도 PB 처럼 비교형. PB 교차표(행 상품ID·변경일, 칸 매장별 변경전·변경후, 신규상품 포함)를 SRD SQL 원본 그대로 pbdw 로 받아(by_name) 서버에서 펼침. 같은 칸 여러 건은 ' / ' 로 이음.
  - 점검: pbdw_check Seek 만(칸 수 차이는 교차표라 정상), FMTONLY 로 함수 실행 오류 없음.

### [2026-11-13.04] [CCSFG] A 대조 ② — 체크·라디오 이름·기본값을 PB 로
- **파일**: `frontend/src/KakaoGiftRtv.jsx`, `GoodsVrf.jsx`, `GoodsCret.jsx`, `PrinterGdCret.jsx`, `DiscountCret.jsx`
- **내용**: ② 14개 화면의 PB 체크·라디오·버튼(보이는 것만)을 웹 글자와 맞댐(도구: 스크래치 pbctl).
  - 카카오톡 상품권 세부내역: 라디오 '승인' → PB '정상', 기본값 전체 → PB '정상'(정상 결제만 먼저 보임).
  - 매장별 상품 현황: 전체·사용·미사용 → PB 전체 조회·사용 조회·중지 조회. / 상품 등록: → 전체 상품 조회·사용 상품 조회·중지 상품 조회.
  - 프린터 상품 등록 '사용안함 포함' → PB '전체조회'(뜻·기본 체크 같음). / 할인 등록 '사용만'(기본 해제) → PB '전체조회'(기본 체크, 결과 같음).
  - PB 에서 숨긴 체크(세부내역·전체조회 등: 상품 등록·할인·본사·상품 분류·취소원인·충전유형)는 옮기지 않음.
  - 남은 차이(백로그): 매장별 상품 현황 PB '리스트형(grid) / 전체 비교형' 보기 전환 — 웹은 비교형만.

### [2026-11-13.03] [CCSFG] A 대조 ② — 탭 이름을 PB 로 · 숨긴 탭 판정 · 선불카드 환경 설정 탭 권한
- **파일**: `frontend/src/BsnAllGraphRtv.jsx`, `BsnMltRtv.jsx`, `PrepaidCardRtv.jsx`, `KakaoGiftRtv.jsx`, `GoodsVrf.jsx`, `DiscountCret.jsx`, `DelPpsCret.jsx`, `SctDpCret.jsx`
- **내용**: ② 14개 화면의 PB 탭(이름·visible·실행 중 숨김)을 뽑아 웹과 맞댐.
  - PB 에서 숨긴 탭이라 옮기지 않음(대조표 '빠진 탭' 거짓 경보): 통합 영업 분석 '매장별 세부 발행 내역', 식권 사용 현황 '내역', 상품권 사용 현황 '매장별 회수 합계', 선불카드 충전유형 'xx'.
  - 탭 이름 PB 로: 통합 영업 분석(월별 판매 내역·시간대 분석·상품 분류 분석), 식권(식권사용내역(집계)·월 내역 합계), 선불카드(적립 세부 내역), 카카오톡 상품권(정산 세부 자료), 매장별 상품 현황(상품·상품 분류·상품 히스토리 조회), 할인(할인 등록·할인별 상품 등록), 취소원인(취소, 반품·취소, 반품 분류), CC 사용자 권한(화면 보안 등록·화면 보안 그룹 등록).
  - 선불카드 현황 '매장별 환경 설정' 탭: PB ue_security 처럼 선불카드 관리 권한(ppcard_admin_yn, CC 계정 포함)이 없으면 탭을 숨김(전에는 보이고 저장만 막음).
  - 이미 PB 와 같음: 카카오톡 상품권 정산 탭 SHINHWA 본사만, 본사 등록의 본사·브랜드 탭 관리자·대리점만.
  - 매뉴얼에 예전 탭 이름을 쓴 곳 없음. 칸·버튼(세부내역·전체조회 체크 등)은 다음 차례.

### [2026-11-13.02] [CCSFG] 고객쿠폰 문자 발송 — SMS 환경등록 계정·발신번호 먼저 (사용자 결정)
- **파일**: `backend/crm/sms_env_db.py`(`env_account`·`send_account` — sms_send_router 에서 옮겨 공용), `backend/crm/sms_send_router.py`, `backend/crm/customer_coupon_router.py`
- **내용**: 사용자 결정(2026-11-13): 고객쿠폰도 SMS 환경등록을 먼저 쓴다 · SMS 환경등록이 없으면 예전 방식(cc_user SMS_ID/PW → 세션 매장) 남김. 쿠폰 발행·발송·단가 안내 3곳이 `send_account()` 를 쓰고, 환경등록 계정이면 그 발신번호를 `send_personalized(sender_tel=)` 로 넘김(예전 방식 계정은 지금처럼 surem 기본 발신번호). 매장명([매장명] 머리)은 환경등록의 문자 발송 매장명.

### [2026-11-13.01] [CCSFG] 포스 관리 — PB 칸 + 나머지 옵션 접어 두기 (A 대조 7순위)
- **파일**: `frontend/src/PosCret.jsx`, `frontend/public/manual/screens/m_pos_cret.html`(신규), `frontend/public/manual/index.html`
- **내용**: PB `w_pos_cret` 신화푸드판 = 목록 d_pos_cret(ID·포스 명칭·사용·순서) + 'POS 옵션 설정' d_pos_cret_option1 에 보이는 칸은 포스명·ID·포스 로그인 유형(기본 방식/에스원 근태 연동 방식) 뿐, 나머지 옵션 70여 칸은 visible=0. '추가설정' 탭(d_pos_sub2_cret)·전체조회 체크도 PB 에서 숨김.
  - 사용자 결정 'PB 칸 + 나머지 접어 두기': 목록 칸 PB 그대로, 폼 맨 위 'POS 옵션 설정'(포스명·ID·포스 로그인 유형·사용·순서), webCC 옵션 폼은 '▸ 추가 설정 (관리자용)' 접힌 묶음(기본 접힘). 이름 빈칸 안내를 PB 문구('NLine에 이름을 입력하세요!')로. 저장 SQL 변경 없음.
  - 같은 날 사용자 결정: SMS 환경등록 없는 계정의 예전 발송 방식 남김 · 상품 추가기능 등록의 즐겨찾기 패널·세트하위상품명 일괄변경 남김.

## 2026-11-12

### [2026-11-12.07] [CCSFG] 상품 추가기능 등록 — PB 칸 이름·순서·전체조회 맞춤 (A 대조 6순위)
- **파일**: `frontend/src/GoodsAddFctCret.jsx`, `frontend/public/manual/screens/m_15.html`(신규), `frontend/public/manual/index.html`
- **내용**: A 대조표의 '조리 방식 상품·옵션 상품 탭 없음'은 PB `w_goods_add_fct_cret` 에서 tabpage_2(조리 방식)·3(하위 상품)·4(옵션 상품) 모두 `visible=false` 이고 보이게 하는 코드도 없음 → PB 화면은 '세트 / 코스' 한 탭뿐이라 옮기지 않음.
  - 세트 구성 표(d_goods_special_cret): PB 보이는 칸·이름·순서로 — ID·명칭·세트 분류·사용·순서·상품 출력명(주방)·메인 수량·자동 주문 수량·추가 금액·등록/수정. PB 에서 숨긴 '자동주문(gds_bs_sub_yn)'·'수량(gds_kd_qty)' 칸은 화면에서 뺌(값은 그대로 저장, 자동주문 Y/N 은 자동 주문 수량으로 자동).
  - 세트 상품 표(d_goods_spl_mst_rtv): ID·상품 명칭·구분 (webCC 가 더한 단가·소분류·가상분류 뺌). 분류 표 if_id 이름 '필수선택' → PB '테블릿연동 메인분류'. 라디오 '세트상품' → PB '상품등록'.
  - '사용만'(기본 체크 = 사용 중만) → PB '전체조회'(기본 체크 = 사용 안 하는 줄도). 서버 SQL 은 그대로(값만 반대로 보냄).
  - 남긴 webCC 기능(사용자 결정 대기): 즐겨찾기 패널, 세트하위상품명 일괄변경. 저장 SQL 변경 없음.

### [2026-11-12.06] [CCSFG] SMS — PB 'SMS 환경등록' 탭·발송 탭 '즐겨찾기 문자' (A 대조 4순위)
- **파일**: `backend/crm/sms_env_db.py`(신규), `backend/crm/sms_send_router.py`(`/env`·`/env/verify`·`/env/save`·`/forms`·`/forms/save` 추가, `/shop-login` 없앰, `/shop-balance` 지금 발송 계정만), `backend/crm/sms_send_db.py`(`verify_shop_account` 추가, `shop_login_status` 없앰), `frontend/src/SmsSend.jsx`, `frontend/public/manual/screens/m_sms.html`(신규), `frontend/public/manual/index.html`
- **내용**: PB `w_sms_cret` 탭 = SMS 발송(+특수문자·기타문자 글자판, 즐겨찾기 문자 9칸) · 즐겨찾기 등록(**PB 에서 visible=false — 옮기지 않음**) · 발송 내역 조회 · SMS 환경등록. webCC 화면은 발송·발송내역·'매장계정 로그인'(cc_user.SMS_ID/PW 저장 — PB 에 없음).
  - SMS 환경등록(PB d_sms_cret·ue_sms_check·ue_save 그대로): 매장코드·ID·Password → [검증](SMS 서버 sms_shop (p_id, 매장코드) ID·비밀번호 확인 → 단가·금액, 수신 거부 080-139-5510 고정) → 발신자 전화번호(필수)·문자 발송 매장명 → [저장] = 센터 DB SMS_ENV (로그인 계정, 매장코드) 있으면 UPDATE 없으면 INSERT. PB 문구 그대로.
  - 즐겨찾기 문자(PB dw_fmsg d_sms_form_all_rtv): SMS_FORM (계정, 환경등록 매장코드), 없으면 '자주쓰는 문자 1~9', 더블클릭 → 문자 메시지('문자 발송 내용을 바꾸시겠습니까?'), [저장].
  - 발송·발송 내역·잔액은 SMS 환경등록(매장코드·발신번호·매장명·수신 거부 번호)을 먼저 쓰고(PB gst_sms_env), 없으면 예전 방식(cc_user SMS_ID/PW → 세션 매장). 화면이 보내던 `sms_shop`(아무 매장 계정 지정) 은 더 받지 않음. 고객쿠폰 발송(customer_coupon_router)은 그대로 cc_user 방식.
  - PB 와 다르게 한 것(개발 이력): 비밀번호를 화면에 돌려주지 않음(비우면 저장된 값) · 저장 때 서버가 다시 검증 · 환경등록 여러 행이면 최근 행 · PB 도 저장 안 하는 '기본 발송 문구' 칸 뺌.
  - 점검: writecheck(SHOWPLAN) SMS_ENV INSERT·UPDATE·조회, SMS_FORM INSERT·UPDATE·조회 모두 키 Seek / 막는 경로 4개(발신번호 없음·매장명 길이·문자 길이·변경 없음) 예외 확인. 테스트 시트 S-109.

### [2026-11-12.05] [CCSFG] 시간대 등록 — PB 그대로 다시 만듦 (A 대조 3순위) · PB 양식 글자 칸 편집 마스크 표시
- **파일**: `backend/master_data/shop_tm_minor_cret_db.py`·`shop_tm_minor_cret_router.py`(다시 씀 — `/tab`·`/save`·`/delete`), `frontend/src/ShopTmMinorCret.jsx`(다시 씀), `backend/pbdw/srd/d_shop_tm_cret·d_shop_tm_minor_cret·d_shop_tm_minor_dddw_list.srd`·`srd_bundle.py`(272개), `backend/pbdw/srd_parser.py`(`editmask.mask` 보관), `frontend/src/pbdw/pbFormat.js`(`pbEditMask`)·`PbReport.jsx`, `docs/tools/perfaudit.py`(tab 값), `frontend/public/manual/screens/m_shop_tm_minor_cret.html`(신규)·`index.html` 6장
- **내용**: PB `w_shop_tm_minor_cret` 은 탭 2개(시간 관리 d_shop_tm_cret · 시간 분류 관리 d_shop_tm_minor_cret), 관리자 A·본사 H 만, 두 탭 모두 매장 'ALL'(브랜드 공통). webCC 화면은 시간 분류 한 표 + PB 에 없는 매장 선택·분배였음 → PB 그대로(PbGrid 입력). 저장 규칙: 시간 관리 이름·분류 필수(PB 문구), 시간 분류 이름 필수·새 줄 ID 자동 번호, 키 칸 고치면 그 자리에서(updatekeyinplace), 삭제는 확인 뒤 바로. 세부내역(IF ID·Memo·Info·등록·수정 칸)·전체조회(기본 체크) PB 그대로.
  - PB 와 다르게 한 것(개발 이력): 시간 관리 ID 빈칸·중복을 저장 전에 안내(PB 는 DB 키 오류) / 시간 분류 자동 번호는 숫자 ID 최대 + 1(PB 는 2번째 글자부터 읽어 '10' 다음이 '01' 로 겹침) / 시작·종료 시간 '09:00'·'0900' 도 받아 'HHMMSS' 저장, 시각 범위 확인
  - 공용(PbReport): PB 글자 칸 `editmask.mask` 를 표시에 적용('090000' → '09:00:00'). 대상 글자 칸 9개 — 나머지는 '##'·'####'(그대로)·주민번호 '######-#'(이미 '-'·'*' 가 든 값은 그대로)
  - 점검: writecheck(SHOWPLAN) 저장·삭제 SQL 모두 키 Seek, 막는 경로 7개 예외 확인, 컬럼 SORT_NO smallint → 순서 32767 까지 / pbdw_check 칸 수 OK·Seek / perfaudit 4 SQL 문제 0. 테스트 시트 S-108

### [2026-11-12.04] [CCSFG] 카카오페이 현황 — PB 양식 그대로(PbGrid) (A 대조 5순위)
- **파일**: `backend/etcRtv/KakaoBsnCrgRtv_db.py`, `backend/etcRtv/KakaoBsnCrgRtv_router.py`(`/shopSum`·`/detail` → `/list?kind=`), `frontend/src/KakaoBsnCrgRtv.jsx`, `backend/pbdw/srd/d_kakao_pay_bsn_crg*.srd`·`srd_bundle.py`(269개), `docs/tools/perfaudit.py`(kind 값), `frontend/public/manual/screens/m_kakao_pay_bsn_crg_rtv.html`(신규)·`index.html` 6장
- **내용**: A 대조표의 '주문취소·봉사료 양식 탭 없음'은 PB `w_kakao_pay_bsn_crg_rtv` 에서 두 탭이 `visible=false, enabled=false` 이고 ue_retrieve 도 조회하지 않음 → 옮기지 않음(PB 에서도 안 보임). 대신 보이는 두 탭의 칸이 PB 와 달랐다(세부내역: 이름·순서 다름, PB 에 없는 '취소' 칸, 합계 줄의 승인합계·취소합계 없음) → PB DataWindow 그대로 그리는 PbGrid 로 전환, SQL 도 SRD 원본 실행. 거르기 전체·승인(L)·취소(C)는 PB ue_filter 그대로. 계정 범위 확인(check_session_scope) 추가.
  - DB 부하: PB SQL 은 SHOP 에만 매장 조건 → 결제 원장 BSN_CRG 에 본사·브랜드·매장 조건을 덧붙임(OVERRIDE_SQL, 결과 같음), 매장 'ALL' 은 매장 목록 IN, 브랜드 비면 브랜드별 조회. pbdw_check: 칸 수 OK·Seek 만 / perfaudit(값 바인딩 계획) 4 SQL 문제 0

### [2026-11-12.03] [CCSFG] 조회 쿼리 전수 최적화 (perfaudit 전체 514 SQL)
- **파일**: `backend/bsnManagement/bsn_mst_shop_term_db.py`(`_ledger_seek` — 브랜드별 기간 합계·특정 일자 매장별·일별 합산), `backend/business/receipt_db.py`(`_fetch_goods`), `db_scripts/ccsfg_perf_index.sql`(8·9 추가), `docs/perf-audit.md`·`docs/tools/perfaudit_out.json`(다시 생성)
- **내용**: 사용자 지시 '지금까지 개발한 거 전체 쿼리 최적화'. `docs/tools/perfaudit.py` 로 모든 GET API 를 실행 없이(인자 바인딩과 같은 계획) 점검 — SCAN 0, 문제(HALF-SEEK) 20 → 18.
  - 고침: 매장별 기간 분석 STT_BSN_MST — PB 식 `s_id = CASE WHEN ISNULL(?, '') …` 로 본사까지만 찾던 것을 브랜드·매장 목록 IN 으로(키 H·S·SHOP·BSN_DT, 결과 같음) — 그 화면 SQL 9개 문제 0
  - 고침: 영수증 조회 상품·할인 — `goods.shop_id = CASE WHEN shop.dn_goods='S' …` 를 줄마다 계산해 브랜드 상품을 훑던 것을 매장 설정을 먼저 읽어 값으로(결과 같음) — 문제 0
  - 인덱스 실행 시점(사용자 결정): 운영 중 CC1 에는 만들지 않고 12월 이관 때 새 서버에서 사용 시작 전에(`docs/ccsfg-spec.md` §4-1 6번, 파일 머리말)
  - SQL 로 못 좁혀 인덱스 권장(사용자 실행): 8) SUSER_WORK (H_ID, SUW_SHOP_ID, SUW_DT) — 인건비 관리의 파견 근무 찾기 · 9) SORDER_DEPOSIT_SETTLE (H_ID, SODE_ID) — 마감 관리 수발주 정산(정산 행이 'ALL'·매장별로 섞여 조건을 못 더함, PB w_sorder_deposit_settle 확인)
  - 그대로 둠(이유): 고객 목록 5건 — 2026-10-22 권장 인덱스(IX_CUSTOMER_SHOP 등) 미실행이라 남음 / 상품 목록 8건 — 매장 '전체'면 브랜드 상품 전부가 필요(기초 정보 표는 'ALL' 공통 행) · 발주 조회는 키 전체로 연결되나 값을 모를 때 서버가 한꺼번에 읽는 계획을 고름 / 직원 목록 5건 — 6만 줄 작은 표, 브랜드 전체 명단 / `/api/suser-salary-rtv/list` 는 인건비 분석을 PB 로 바꾼 뒤 쓰는 화면 없음

### [2026-11-12.02] [CCSFG] 로컬 백엔드 자동 다시 읽기 멈춤 — 원인 기록
- **파일**: `CLAUDE.md`(§28 표)
- **내용**: AI 가 백그라운드로 띄운 `uvicorn --reload` 가 파일 변경 뒤 새 코드를 못 읽고 예전 코드로 계속 응답(2026-11-10·12 두 번). 원인 = Windows 에서 uvicorn 0.54 는 다시 읽을 때 예전 작업 프로세스에 Ctrl+C 신호를 보내 끝내는데(supervisors/basereload.py), 콘솔 창이 없는 백그라운드 실행에는 닿지 않음. `--timeout-graceful-shutdown` 로는 안 풀림. → AI 백그라운드 실행은 `--reload` 없이, 고친 뒤 직접 다시 시작. 창으로 띄우는 `로컬실행.bat` 은 그대로(`--reload` 정상)

### [2026-11-12.01] [CCSFG] 근태 기초정보 등록 — PB 그대로 다시 만듦 (A 대조 2순위)
- **파일**: `backend/suser_work/suws_pb_db.py`·`suws_pb_router.py`(신규, `/api/suws-pb/tab`·`/store/missing`·`/save`·`/delete`), `backend/suser_work/__init__.py`, `backend/pbdw/srd/d_suws_cret.srd`·`d_common_suser_env_cret.srd`·`d_suser_env_cret.srd`·`d_suser_env_cret_clone.srd`·`d_common_suser_style_cret.srd`·`d_common_pattern_suser_dddw_list.srd`(신규)·`srd_bundle.py`, `frontend/src/SuserWorkSkdCret.jsx`(다시 씀), `frontend/src/formatUtils.js`(`cssToPbColor` 추가), 매뉴얼 `frontend/public/manual/screens/m_suws_cret.html`(신규)·`index.html`, `backend/dev_history_data.py`, `docs/ccsfg-compare-a.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: 웹이 webCC 일정 등록 한 표뿐이던 것을 PB w_suws_cret 탭 4개로. 일정 등록(SUSER_WORK_SKD — 명칭 필수, ID 비면 'S'+5자리 매장 최대+1, 바탕색·글씨색 더블클릭 색 고르기, 저장된 줄 삭제 불가) · 휴무 조견표 등록(조견표 COMMON 'SUSER_ENV' — 유형 필수·출근일수/인정휴무/만근일수 필수·숫자 / 매장 SUSER_ENV — [신규] = 휴무 유형 없는 매장 가져오기·휴무 유형 필수) · 근태 부가정보(COMMON SUSER_STYLE·ATTB1~4 — ERP ID·명칭 필수) · 인건비 부가정보(EXTRA_SALARY, 저장된 줄 삭제 불가). 2~4 탭은 관리자 A·대리점 P·근태 관리자만(서버도 403). 키 칸을 고치면 원래 키로 찾아 UPDATE(PB updatekeyinplace). 순서 칸 smallint 범위 검사
  - 확인: pbdw_check 6개 양식 cols OK / seek only · writecheck 저장 5경로·삭제 3경로 키 Seek, 막는 경로 6개 예외 · vite build

## 2026-11-10

### [2026-11-10.08] [CCSFG] 인건비 분석 — PB 그대로 다시 만듦 (A 대조 1순위) · 'PB 화면 기준' 원칙
- **파일**: `backend/suser_work/suser_salary_pb_db.py`·`suser_salary_pb_router.py`(신규, `/api/suser-salary-pb/detail`·`/all`), `backend/suser_work/__init__.py`, `backend/pbdw/srd/d_suser_salary_rtv.srd`·`d_suser_salary_rtv_all_ff.srd`(신규)·`srd_bundle.py`(260개), `frontend/src/SuserSalaryRtv.jsx`(다시 씀), 매뉴얼 `frontend/public/manual/screens/m_suser_salary_rtv.html`(신규)·`index.html`, `CLAUDE.md`(핵심 원칙 4), `backend/dev_history_data.py`, `docs/ccsfg-compare-a.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: 웹이 webCC '급여 조회'(직원 급여 정산 목록)였던 것을 PB w_suser_salary_rtv 로. 보이는 탭 2개 — 인건비 내역(d_suser_salary_rtv, 브랜드·매장 필수, 같은 달; PB chg_dayname 계산을 서버 `_recalc` 로: 인건비 합계·인건비율 일일/누적/목표차이·운용인원 합계·객단가·빌단가·좌석/테이블/평/직원당, 합계 칸 = 합 또는 평균; 날짜 칸 제목 MM/DD+요일 색, 기간 밖 날짜 숨김; 매출액~효율성 체크 = 줄 묶음 보이기) · 전체 인건비(d_suser_salary_rtv_all_ff, 위쪽 브랜드·매장은 서버에서 거름, 브랜드·매장명 검색 쉼표 여러 개). PB 의 근태 확인·출금 확인·이체 확인·기간별 내역 탭은 PB 에서 숨긴 탭이라 뺌. 예전 `/api/suser-salary-rtv`(webCC)는 남겨 두되 쓰는 화면 없음
  - 원칙: 사용자 지시 '기본적으로 PB 화면을 기준으로' → CLAUDE.md 핵심 원칙 4 · 메모리
  - 확인: pbdw_check cols OK(인건비 내역은 SYS_NUMBER 숫자 표만 훑음 — PB 동일, all_ff Seek) · plancheck 원장 Seek · `_recalc` 가짜 줄 검산(예 인건비율 26%·누적 24%) · vite build

### [2026-11-10.07] [CCSFG] A 분류(webCC 에서 가져온 화면) PB 대조 — 점검 도구·1차 판정
- **파일**: `docs/tools/pb_compare_a.py`(신규, 소스 파일만 읽음 — DB 안 씀), `docs/ccsfg-compare-a.md`(신규), `docs/ccsfg-dev-backlog.md`
- **내용**: 매출분석 밖 A 33개 화면(입출금 내역 등록은 이미 다시 만듦)을 PB 창의 탭·버튼·DataWindow 칸 머리글과 웹 화면 글자로 비교. 탭을 직접 맞대 판정: 다시 만들 것 7개(인건비 분석은 webCC '급여 조회'로 PB 와 다른 화면 · 근태 기초정보 등록 탭 3 · 시간대 등록 '시간 관리' 탭 · SMS 즐겨찾기·환경등록 · 카카오페이 주문취소·봉사료 양식 · 상품 추가기능 조리 방식·옵션 · 포스 관리 옵션 2탭), 칸만 살펴볼 것 14개, 차이 거의 없음 12개

### [2026-11-10.06] [CCSFG] 매뉴얼 — 매장 등록 사용법 페이지
- **파일**: `frontend/public/manual/screens/m_shpo_cret.html`(신규), `frontend/public/manual/index.html`(6장), `frontend/public/manual/menu-status.json`
- **내용**: 매장 등록(ShopCret.jsx) 사용법 — 고치기·새 매장·주소와 위치(좌표찾기·출퇴근 반경·기상관측소)·첨부파일·화면 보는 법·삭제 주의. 파일 이름은 메뉴 표(ccsfg_menu.sql)의 PB 메뉴 ID `m_shpo_cret` 그대로(4장 메뉴 이름 링크)

### [2026-11-10.05] [CCSFG] 첨부파일 공용 창 넓히기 — 매장 등록 · 일용직 관리 · 매장별 입출금 분석
- **파일**: `backend/if_ftp_db.py`(KINDS SHOP·SUSER_ARBEIT·SUSER_WORK, live_by_count), `backend/if_ftp_router.py`(키 `id`, `_admin_check`, `can_read`), `frontend/src/IfFtpDialog.jsx`, `frontend/src/ShopCret.jsx`, `frontend/src/SuaCret.jsx`, `frontend/src/ExpenseEntryShopRtv.jsx`, 매뉴얼 `screens/m_sua_cret.html`·`m_expense_entry_shop_rtv.html`·`index.html`, `backend/dev_history_data.py`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB w_if_ftp_cret 를 쓰는 화면에 같은 창.
  - 매장 등록(w_shop_cret dw_1 cal_iff_no, SHOP: h_id·s_id·shop_id): 오른쪽 상세 위 [📎 첨부파일 O/-] (화면이 목록+상세 구조라 버튼으로)
  - 일용직 관리(w_sua_cret): 일용직 등록 표 '첨부파일' 칸(SUSER_ARBEIT: s_id·shop_id·sua_id) — PB 그대로 저장 때 파일 2개 이상이면 live_yn 'Y' 아니면 'N', 내려받기·미리보기·지우기는 근태 관리자(suw_admin_yn)만(wf_security, 서버 403 + 창 버튼 막음) / 이체 확인 표(dw_4 d_sua_work_anum_rtv) 첨부 칸(SUSER_WORK: s_id·shop_id·suw_dt·suser_id·suw_no)
  - 매장별 입출금 분석(w_expense_entry_shop_rtv dw_3 세부 내역): 첨부 칸 → EXPENSE_ENTRY (입출금 내역 등록과 같은 파일)
  - 창을 닫으면 PB 는 다시 조회 → 웹은 그 줄 첨부 표시만 바꿈(고치던 내용 보존)
  - 확인: writecheck SHOP·SUSER_ARBEIT(live_yn 포함)·SUSER_WORK 저장 키 Seek · vite build 통과

### [2026-11-10.04] [CCSFG] 자동 로그아웃 1시간 → 30분
- **파일**: `backend/main.py`(SESSION_TIMEOUT_SEC 기본 1800), `backend/.env.example`, `frontend/public/manual/index.html`(1장 로그아웃 안내 2곳·6장 이력)
- **내용**: 사용자 결정 — 고객 개인정보 화면이 있어 '일정 시간 무조작 시 접속 차단'(개인정보 안전성 확보조치) 실무 기준 30분으로. 마지막 요청 뒤 30분(롤링), PC·모바일 공통. 서버 `.env` 에 `WEBCC_SESSION_TIMEOUT_SEC` 가 없어 기본값이 그대로 적용됨(넣으면 그 값 우선). 배포 때 백엔드를 다시 시작하므로 모든 사용자가 다시 로그인
  - `backend/.env.example` 도 1800 으로. ⚠ 실서버 `.env` 는 예시를 복사해 만들어 `WEBCC_SESSION_TIMEOUT_SEC=3600` 줄이 남아 있을 수 있음 → 서버에서 그 줄을 1800 으로 고쳐야 적용(사용자 안내)

### [2026-11-10.03] [CCSFG] 기안 관리 5단계 — 조회 탭 계산서·증빙·송금리스트·인쇄·일괄 다운로드·첨부·계산서 창
- **파일**: `backend/business/department_entry_db.py`(VIEWS·PRINTS·fetch_view·fetch_print·fetch_etax), `backend/business/department_entry_router.py`(/view·/print·/etax), `backend/if_ftp_db.py`(KINDS DEPARTMENT_ENTRY), `backend/if_ftp_router.py`(POST /api/if-ftp/zip 공용), `backend/pbdw/srd/d_etax_excel_cret.srd`(신규)·`srd_bundle.py`(258개), `frontend/src/DepartmentEntryCret.jsx`, 매뉴얼 `frontend/public/manual/screens/m_department_entry_cret.html`·`index.html`, `backend/dev_history_data.py`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB w_department_entry_cret tabpage_1 그대로. 보기 rb_8 기안 조회 · rb_9 계산서 조회(d_department_etax_rtv) · rb_10 증빙 조회(d_ftp_department_entry) · rb_14 송금리스트(d_department_entry_bank_rtv, 결제요청일 하루, 송금처·지급처적요 같음 거르기). 인쇄(pb_prt): 법인별·업체별 체크 → prt / prt_grp / prt_grp_trd / prt_grp_all, 계산서 = d_department_etax_prt — 화면 밖 PbGrid → `pbPrint.printReport`. 증빙 일괄 다운로드(pb_dn): 선택(prt_flag) 줄 첨부를 서버가 zip 으로(`/api/if-ftp/zip`, 이름 = 기안번호_파일, 못 받은 파일 목록 포함, 300건·500MB 한도, FTP 동안 DB 세션 안 잡음). 기안 조회 cal_iff_no → IfFtpDialog(DEPARTMENT_ENTRY), etax_no → 계산서 세부내역 창(w_etax_rtv_pop: 그 계산서 날짜 하루만 불러와 그 계산서만 — PB 는 그 달 전체를 불러와 거름, 결과 같음). 위쪽 거르기는 보기 양식에 있는 칸 조건만(PB 는 없는 칸 조건이 끼면 거르기 실패)
  - 기안 요청·기안 확정 탭 줄의 첨부파일·계산서번호 칸도 같게(PB tabpage_2·3 clicked) — 새 줄은 '먼저 저장', 창을 닫으면 그 줄 첨부 표시만 바꿈(다시 조회하면 고치던 내용이 사라져서)
  - 확인: pbdw_check 9개 양식 cols OK / seek only · 계산서 번호 조회 Seek(plancheck) · writecheck 기안 첨부 저장(DEPARTMENT_ENTRY 키 Seek) · vite build 통과 · 로컬 백엔드 새 경로 등록 확인

### [2026-11-10.02] [CCSFG] 개발 PC 로컬 확인 실행 파일 · 로컬 확인 후 서버 적용 규칙
- **파일**: `로컬실행.bat`(신규, cp949), `docs/tools/run_local.ps1`(신규, UTF-8 BOM), `CLAUDE.md`(핵심 원칙 4 · §28), `docs/deploy/서버_설치_순서.md`
- **내용**: 사용자 지시 '개발시 항상 로컬에서 확인할 수 있게'. `로컬실행.bat` 더블클릭 → 백엔드 8000(uvicorn --reload)·화면 5173(npm run dev) 창 두 개 + 브라우저 http://localhost:5173/ccsfg/ (이미 떠 있으면 그대로). 개발 → 로컬 확인(사용자) → 배포 묶음·서버 적용 순서를 CLAUDE.md §28 로. 로컬도 CC1(운영) DB 라 저장 테스트는 SFGTEST 로만

### [2026-11-10.01] [CCSFG] 기안 관리 4단계 — 고정비 등록 탭 (고정비등록·기안요청·고르기 창·첨부파일)
- **파일**: `backend/business/department_fixed_db.py`(신규), `backend/business/department_entry_router.py`, `backend/business/department_entry_req_db.py`, `backend/if_ftp_db.py`, `backend/pbdw/srd/d_department_entry_fixed_cret.srd`(신규)·`srd_bundle.py`(257개), `frontend/src/DepartmentEntryCret.jsx`, `frontend/src/DepartmentFixedPickDialog.jsx`(신규), `frontend/src/pbdw/PbReport.jsx`, `frontend/src/IfFtpDialog.jsx`(주석), `frontend/public/manual/screens/m_department_entry_cret.html`, `frontend/public/manual/index.html`, `backend/dev_history_data.py`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB w_department_entry_cret tabpage_4 그대로.
  - 고정비등록(rb_4, d_department_fixed_cret): `/api/department-entry/fixed`·`/fixed/verify`·`/fixed/save`. [신규]는 위쪽 업체 필수(ue_new), [고정비 등록검증](pb_2: 부서명→부서ID, 거래처코드→업체, 매장→브랜드, 계정과목·정기 결제일·계산서 발행일), 저장(ue_dw_validation: 검증 필수, dptf_no 본사 MAX+1). 확정(dptf_usable_yn)은 기안 관리자만(서버도 막음). 엑셀 업로드(DW 칸 순서 14칸, 2행부터)·엑셀형식 다운로드(pb_8). 전체조회(cbx_9)
  - 기안요청(rb_5, d_department_entry_cret): [기안요청] → 고르기 창 `DepartmentFixedPickDialog`(w_department_entry_fix_rtv_pop, `/fixed/pick`, '+'/'-' 더블클릭 줄 더하기·지우기, 선택 더블클릭 아래로 같은 값) → ue_fix_cret 로 기안 줄(오늘, 등록 방법 F, 같은 dptf_no_dec 줄은 고침) → [검증]·저장은 기안 요청과 같은 `/req/*`. `department_entry_req_db._vals` 에 dptf_no·dptf_no_dec(칸이 온 줄만)
  - 첨부: `if_ftp_db.KINDS` 에 `DEPARTMENT_FIXED`(department_fixed, dptf_no) — 첨부파일 칸 클릭 → IfFtpDialog
  - PbGrid `onCellDblClick`(입력 칸 아닌 칸 더블클릭) 추가
  - 바로잡음: 결제일 32(말일)·31 처럼 그 달에 없는 날 → PB 는 날짜가 비정상(1900-01-01)이 됨 → 그 달 말일. 엑셀로 넣은 줄 사용 'Y'(PB 는 비어 고르기 창에 안 나옴)
  - 확인: writecheck(DEPARTMENT_FIXED INSERT·UPDATE 키 Seek, 막는 경로 5개 예외, 고정비 기안 저장, 첨부 슬롯) 통과 · pbdw_check 두 양식 cols OK / seek only · vite build 통과

## 2026-11-09

### [2026-11-09.09] [CCSFG] 입출금 내역 등록 — 새 줄 매장명 바로 채움
- **파일**: `backend/expense/expense_entry_pb_db.py`(조회 응답에 고른 매장 이름), `frontend/src/ExpenseEntryCret.jsx`
- **내용**: 사용자 문의 '매장명은 자동으로 들어가는 게 맞는지' — 저장된 줄은 매장 표에서 이름을 가져와 자동(PB 와 같음). 저장 전 새 줄은 PB 가 엑셀 줄만 고른 매장 이름을 채우고 계정 더블클릭 줄은 비워 둠 → 둘 다 고른 매장 이름을 바로 채움('(새 줄)' 표시 대신). 매장 이름 조회 SHOP 키 Seek.

### [2026-11-09.08] [CCSFG] 입출금관리 > 입출금 내역 등록 — PB 그대로 다시 만듦 (공급가·부가세 자동 계산만 webCC 것 남김)
- **파일**: `backend/expense/expense_entry_pb_db.py`·`expense_entry_pb_router.py`(새, GET `/api/expense-entry-pb/day`, POST `/save`), `backend/expense/__init__.py`, `frontend/src/ExpenseEntryCret.jsx`(다시 씀), `backend/pbdw/srd/` d_expense_entry_cret·d_expense_rtv·d_expense_dddw_list·d_expense_minor_dddw_*·d_expense_entry_import_excel + `srd_bundle.py`, 매뉴얼 `frontend/public/manual/screens/m_expense_entry_cret.html`(다시 씀)·`index.html`
- **내용**: 사용자 문의 '원 소스를 반영하지 않은 것 같다' — 이 화면은 기획서 A 분류(webCC 화면 그대로 사용)라 PB 와 화면·규칙이 달랐음(기간 조회·[신규] 빈 줄·삭제·공급가/부가세 등). 사용자 결정: PB 그대로 + webCC 공급가·부가세 자동 계산만 남김.
  - PB w_expense_entry_cret: 하루 단위(날짜 바꾸면 조회), 왼쪽 지출/수입 명칭(d_expense_rtv, 분류 d_expense_minor_dddw_list 로 거름) 더블클릭 → 새 줄(계정의 입금 값, 거래 구분 일반, POS ID = 로그인 아이디), [신규]는 PB 안내만, 전체/입금/출금(조회 인자), 전체조회(취소 줄 보기), [삭제] = 새 줄 지움·저장 줄 취소 체크, 엑셀 등록 A~G(계정명·사업자번호·거래처명·메모·증빙유형·결제유형·금액, PB 오류 문구, 공급가 = 금액·부가세 0), 표 칸 PB 순서(취소·거래 구분·입금·첨부파일·일급여·직원명·직원 전화번호·전자문서번호·은행명·계좌번호·예금주 포함), 하단 합계 = 취소 안 한 줄.
  - 저장(서버): 마감 확인(공용 close_check 'ALL' — 줄의 매장마다), 금액 0·내역 없음 막음(PB 문구), 새 줄 번호 — 화면 줄은 그날 그 매장 가장 작은 번호와 0 중 작은 것 − 1(음수), 엑셀 줄은 그날 브랜드 100번대 최대 + 1(101~). 고친 줄은 키(+자기 매장) UPDATE, 계정 범위 확인.
  - 바로잡음(개발 이력): PB 는 화면 줄 번호를 '불러온 줄 최소 − 1' 로 매겨 POS 줄(1,2…)만 있는 날 여러 줄을 넣으면 기존 번호와 겹쳤음 / 저장 검사(금액·내역)를 불러온 모든 줄에 해서 손대지 않은 옛 줄 때문에 막힐 수 있었음 → 저장하는 줄만 / PB '세부내역' 체크는 없는 칸 이름을 바꿔 아무 동작이 없어 뺌.
  - 기존 webCC 방식 API(/api/expense-entry-cret)는 모바일(ExpenseEntryCretMobile)이 쓰므로 그대로 둠(일자 변경 때 첨부 번호 옮김은 거기에 유지).
  - 점검: writecheck — INSERT 3줄(화면 2·엑셀 1)·UPDATE 키 Seek, 가장 작은 번호 조회 Seek, 막는 경로(금액 0·내역 없음·매장 전체에서 새 줄·마감·글자 길이) 정상. 가짜 자료로 화면 캡처(왼쪽 계정 목록·취소 줄 숨김·합계).

### [2026-11-09.07] [CCSFG] 영수증 이벤트 관리·영수증 금액 이벤트 — 조회 오류 'datetime has no attribute items'
- **파일**: `backend/master_data/print_form_event_db.py`
- **내용**: 위쪽 '영수증 이벤트 사용·기간'(PRINT_FORM B2 줄)을 읽을 때 날짜 값을 줄 전체용 변환 함수(_iso)에 넘겨, 기간이 저장된 브랜드(예: SHINHWA 한식사업부)에서 조회가 오류로 멈춤 → 값 하나용 `_iso_v`. 같은 fetch 를 쓰는 영수증 금액 이벤트(print_form_amt_db)도 같이 해결. 저장된 기간이 없는 SFGTEST 로만 확인해 놓쳤던 것 — 가짜 자료(기간 있음)로 확인.

### [2026-11-09.06] [CCSFG] 배포 묶음 스크립트 — 다른 드라이브에서 실행 오류
- **파일**: `docs/tools/make_release.ps1`, `docs/tools/sync_pb_srd.py`
- **내용**: C:\WINDOWS\system32 에서 실행하면 sync_pb_srd 의 경로 표시(relpath)가 'path is on mount E:' 오류로 멈춤 → 전체 경로로 표시, make_release 는 시작 때 프로젝트 폴더로 이동. 같은 분에 두 번 돌리면 같은 폴더를 써서 압축이 막히던 것 → 폴더 이름에 초까지(yyyyMMdd_HHmmss). C:\Windows\System32 에서 실행해 확인(파일 785개).

### [2026-11-09.05] [CCSFG] 첨부파일 공용 기능 (PB w_if_ftp_cret) — 입출금 내역 등록에 먼저 적용
- **파일**: `backend/if_ftp_db.py`·`backend/if_ftp_router.py`(새 공용, GET `/api/if-ftp/files`·`/file`, POST `/upload`·`/delete`), `backend/main.py`(등록), `backend/master_data/shop_info_rtv_db.py`(FTP 받기를 공용으로 합침), `backend/expense/expense_entry_cret_db.py`(목록에 iff_no, 일자 변경 때 첨부 번호 옮김), `frontend/src/IfFtpDialog.jsx`(새 공용 창), `frontend/src/ExpenseEntryCret.jsx`('첨부파일' 칸), 매뉴얼 `frontend/public/manual/screens/m_expense_entry_cret.html`(새)·`index.html`, `CLAUDE.md` §4 공통 모듈 표
- **내용**: 사용자 문의 '입출금 내역 등록에 첨부파일 기능이 빠짐' — webCC 에서 가져온 화면(기획서 A 분류)이라 PB 의 첨부파일 칸·창이 없었음.
  - PB 공용 창 w_if_ftp_cret 그대로: 한 건에 파일 5칸(IF_FTP iff_file_01~05), FTP 접속 COMMON(h_id, 'IF_FTP', 종류), 폴더 '{본사}/{종류}', 서버 파일 이름 = 첫 '.' 앞 + YYMMDDhhmmssfff + 나머지, 새 IF_FTP 행 = 본사·종류 MAX+1(s·shop 'ALL', live 'Y'), 저장 뒤 그 건의 IFF_NO = 번호 / 파일이 하나도 없으면 NULL, 미리보기·내려받기·삭제(PB 문구).
  - 웹: 그 건의 IFF_NO 는 서버가 DB 에서 읽음(화면 값 안 믿음), 권한 = 그 건의 본사·브랜드·매장이 로그인 범위(check_session_scope), FTP 를 쓰는 동안 센터 DB 연결을 잡지 않음(get_pool_conn 짧게), 이름은 PB 와 같이 cp949(이모지 등은 안내), 50MB 한도, 경로 문자 거절, FTP 에 이미 없는 파일을 지우면 목록에서만 지움(PB 는 실패로 멈춤), 칸에 파일이 있으면 지운 뒤 올리게 함.
  - 종류는 `if_ftp_db.KINDS` 에 한 줄씩 — 지금 EXPENSE_ENTRY. 기안 관리·일용직 관리·매장 등록·매장별 입출금 분석은 다음(백로그).
  - 바로잡음: 입출금 내역에서 일자를 바꿔 저장하면 새 번호로 다시 넣어 첨부 번호가 끊어지던 것 → 새 줄로 옮김.
  - 매장 정보 조회의 FTP 받기(복사본)를 공용 `if_ftp_db.ftp_get` 으로 합침(동작 같음).
  - 점검: writecheck — IF_FTP INSERT·UPDATE·EXPENSE_ENTRY IFF_NO UPDATE 모두 키 Seek, 이름 규칙(점 없음·경로·이모지·길이). 로컬 가짜 FTP(cp949)로 올리기·받기·지우기·이미 없음·폴더 없음·530. API 함수를 가짜 DB 로 불러 흐름 확인(같은 칸 막음·빈 칸·다른 매장 403·저장 안 된 건·잘못된 종류). 첨부 창 2배 캡처.

### [2026-11-09.04] [CCSFG] 실서버 설치 완료 — https·자동 실행, 설치 문서를 실제 내용으로
- **파일**: `docs/deploy/서버_설치_순서.md`(실제 설치 기준으로 다시 씀), `docs/deploy/server/nginx.conf.server247`(새 — 서버 nginx.conf 사본), `docs/deploy/server/nginx-ccsfg-locations.conf`
- **내용**: SERVER247-59 에 E:\CCSFG 로 설치, https://ccsfg.cube-tech.co.kr/ccsfg/ 개통(CC1 사용자 테스트). IDC(AXGATE) 인바운드 80·443 허용, Windows 방화벽 80·443. 해외 IP 인·아웃바운드가 IDC 에서 막혀 Let's Encrypt HTTP 확인·acme-dns 불가 → win-acme DNS 수동 방식(가비아 TXT)으로 발급 — 자동 갱신 안 됨, 다음 갱신 2027-01-03 이후(만료 2027-02 초). Nginx·백엔드를 작업 스케줄러(SYSTEM, 부팅 시·멈추면 1분 뒤 다시)로 자동 실행(원래 Nginx 는 자동 실행 설정 없이 손으로 띄운 상태였음). SYSTEM Nginx 는 `-s reload` 거부 → 검사 후 다시 시작으로 적용.

### [2026-11-09.03] [CCSFG] 실서버 .env — 서버 메모장 한글 깨짐·마스터 비밀번호 필수 검사 바로잡음
- **파일**: `backend/main.py`(`load_dotenv(encoding="utf-8-sig")`), `docs/deploy/server/setup_backend.ps1`, `docs/deploy/서버_설치_순서.md`
- **내용**: 서버(Windows Server 2022) 메모장이 BOM 없는 UTF-8 `.env` 를 ANSI 로 열어 한글 설명이 깨짐 → 설치 스크립트가 `.env.example` 을 BOM 붙은 UTF-8 로 복사, main.py 는 BOM 유무와 상관없이 읽음(utf-8-sig, BOM 파일 읽기 확인). 설치 스크립트가 `WEBCC_MASTER_PASSWORD` 를 필수로 검사하던 것 뺌 — 개발 PC 도 비워 두고 프로그램 기본값을 씀, admin 비밀번호는 비우면 로그인 불가(테스트 서버에 안전).

### [2026-11-09.02] [CCSFG] 실서버 배포 — 묶음 스크립트·서버 설치 스크립트·설치 순서
- **파일**: `docs/tools/make_release.ps1`(새, 개발 PC), `docs/deploy/server/setup_backend.ps1`·`run_backend.bat`(cp949)·`nginx-ccsfg-locations.conf`(새, 서버), `docs/deploy/서버_설치_순서.md`(새), `docs/ccsfg-spec.md` §9-1, `.gitignore`(release/)
- **내용**: 서버 점검 결과(Windows Server 2022·ACP 949·Python 3.14 사용자 설치만·ODBC 17 없음·Nginx C:\WebServer
ginx 80 번·8000 번 다른 python·CC1/인증 DB 접속 됨) 기준.
  - make_release: srd_bundle 다시 생성 → npm run build → backend(*.py·requirements·.env.example, .srd·venv·.env·logs·webCC 배포 스크립트 제외)·dist·server 스크립트 복사 → 금지 파일 검사 → RELEASE.txt(커밋)·zip. 개발 PC 실행 확인(파일 780개, .srd 0).
  - 서버: setup_backend(Python 3.12·ODBC 17 확인, venv·패키지, .env 필수 값 확인(값 표시 안 함), main 불러오기) · run_backend(127.0.0.1:8100, 작업자 1 — 세션이 메모리) · Nginx location(/ccsfg/ alias, /api/ → 8100, 기존 /api 와 겹치는지 먼저 확인).
  - 서비스는 NSSM 으로 등록하는 순서를 문서에.

### [2026-11-09.01] [CCSFG] 실서버 환경 점검 스크립트
- **파일**: `docs/tools/server_env_check.ps1`(새, UTF-8 BOM — Windows PowerShell 5.1 한글)
- **내용**: 신규 웹서버 구축(DB 이관은 2026-12 초, 그 전엔 CC1 사용)에 맞춰 배포 묶음·.env·Nginx 설정을 만들기 전 서버 환경을 읽기 전용으로 모으는 스크립트. Windows·코드페이지·드라이브·Python·ODBC 드라이버·Nginx/Node/Git/IIS·포트(80/443/8000/81)·관련 서비스·DB 포트 접속(CC1·인증 DB, 로그인 안 함)·IP·방화벽·인증서 파일·기존 폴더 → 바탕화면 ccsfg_server_env.txt. 비밀번호·키·환경변수 값은 모으지 않음. 개발 PC 에서 돌려 결과 확인(약 1~2분).

## 2026-11-06

### [2026-11-06.03] [CCSFG] 경영관리 > 기안 관리 (#42) 3단계 — 기안 확정 탭
- **파일**: `backend/business/department_entry_req_db.py`(`fetch_cfm`·`save_cfm`), `backend/business/department_entry_router.py`(GET `/api/department-entry/cfm`, POST `/cfm/save`), `backend/common_db.py`(`is_dpte_admin` 새 공용), `frontend/src/DepartmentEntryCret.jsx`, 매뉴얼 `frontend/public/manual/screens/m_department_entry_cret.html`·`index.html`
- **내용**: PB tabpage_3 (d_department_entry_cfm_cret). 탭은 기안 관리자(cc_user.dpte_admin_yn, PB open) — 서버도 403. 저장 칸은 DataWindow 갱신 칸 그대로(회계 dpte_cfm_yn·자금 dpte_crg_yn·계산서 발행일 etax_dt + 회계/자금 등록자·시각). 회계 = 입출금 관리자(epse_admin_yn), 자금 = 기안 관리자(PB selectionchanged protect). 바꾼 칸만 DB 값과 비교해 UPDATE, 회계·자금을 바꾸면 등록자·시각 = 로그인 아이디·지금(PB itemchanged). 더블클릭 = 그 줄부터 끝까지 같은 값(PB doubleclicked).
  - 바로잡음: PB 는 자금 칸 더블클릭에 권한 확인이 없어 관리자가 아닌 계정도 일괄로 바꿀 수 있었음 → 서버가 권한 확인. 화면에 보여도 저장 안 되는 칸(계정과목·사용 등 PB 에서 입력만 되고 갱신 칸 아님)은 입력 칸을 열지 않음.
  - 점검: writecheck — 확정 UPDATE 키 Seek, 입출금 관리자 아니면 회계 거절, 바뀐 칸 없으면 UPDATE 없음. perfaudit `department-entry` 문제 0. 가짜 자료로 탭 캡처 확인.

### [2026-11-06.02] [CCSFG] 경영관리 > 기안 관리 (#42) 2단계 — 기안 요청 탭
- **파일**: `backend/business/department_entry_req_db.py`(새), `backend/business/department_entry_router.py`(GET `/api/department-entry/req`, POST `/req/verify`·`/req/save`), `frontend/src/DepartmentEntryCret.jsx`, `frontend/src/excelImport.js`(새 공용 — 엑셀 읽기·날짜·빈 양식), `frontend/src/pbdw/PbReport.jsx`(PbGrid 글자 칸 더블클릭 옵션 `dbl`), `backend/pbdw/srd/` d_department_draft_cret · d_trader_cret · d_shop_cret 외 + `srd_bundle.py`, 매뉴얼 `frontend/public/manual/screens/m_department_entry_cret.html`·`index.html`
- **내용**: PB tabpage_2 — 일반(d_department_entry_cret, dpte_st 'D') / 입출금(미검증)(d_department_entry_cret_expense, dpte_st 'E', 불러오면 검증 N).
  - [검증] = PB ue_confirm / ue_confirm_epse 를 서버로: 회계·자금 확정 줄 거절, 거래처ID·계산서 발행일·정기결제(1/10/25/32)·계정과목·결제요청일 필수, 업체(본사 공통 trader, 사업자번호)·부서(이름)·매장(→브랜드)·계정과목(DEPARTMENT_DRAFT 이름 → dd_no) 찾아 채움, 기안요청자 비면 로그인 아이디, 입출금은 결제방식 필수·송금처 = 입출금 사업자번호 앞 10자·검증 후 dpte_st 'D'.
  - [저장] = ue_save·ue_dw_validation: 보이는 줄 중 검증 안 된 줄 있으면 'NLine에 검증 작업을 먼저 하세요.', 서버가 다시 검증, 새 줄 = 오늘 + 그날 본사 MAX(dpte_no)+1, 고친 줄 UPDATE 는 키 + 회계·자금 미확정 조건. 사용 해제한 입출금(E)·수발주(O) 기안은 EXPENSE_ENTRY·SORDER_DEPOSIT 의 dpte_bill_no 지움(wf_delete_bill).
  - [신규]=화면등록(S) 줄, [삭제]=저장 안 된 새 줄만(PB 문구), 엑셀등록=엑셀 2행부터 PB 양식 14칸 순서로 새 줄(등록 유형 엑셀), 엑셀형식 다운로드=빈 양식. 더블클릭(사용·결제방식·기안문서번호·정기결제) = 그 줄부터 끝까지 같은 값.
  - 바꾼 점: 회계·자금 확정 줄은 입력 칸을 열지 않음(PB 는 고친 뒤 검증에서 거절), 정기결제는 목록(1/10/25/32)으로 고름, 사용 해제 줄은 거래처가 틀려도 통과(PB 는 '전표를 삭제 하시겠습니까?' 질문 후 통과), 입출금·수발주 연결 해제는 잠금 없이(NOLOCK) 키를 찾고 기본 키로만 UPDATE(PB 는 본사 범위 UPDATE).
  - 공용: `excelImport.js` 새로 — 같은 엑셀 날짜 변환이 6개 화면에 복사돼 있어 백로그에 합칠 일로 적음. PbGrid 글자 칸 더블클릭은 `dbl: true` 칸만(다른 화면 그대로).
  - 점검: writecheck — INSERT department_entry, UPDATE 키 Seek, EXPENSE_ENTRY 키 UPDATE, 막는 경로(검증 안 됨·금액 글자·글자 길이·정기결제 값·계정과목 없음) 정상, 검증 채움 값 확인. perfaudit `department-entry` 문제 0/8. 가짜 자료로 기안 요청 탭 캡처 확인.

### [2026-11-06.01] [CCSFG] 경영관리 > 기안 관리 (#42) 1단계 — 조회·기안 분석
- **파일**: `backend/business/department_entry_db.py`·`department_entry_router.py`(GET `/api/department-entry/codes`·`/list`·`/month`), `backend/business/__init__.py`, `frontend/src/DepartmentEntryCret.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_department_entry_cret`), `backend/pbdw/srd/` d_department_entry_* · d_department_fixed_cret · d_department_month_rtv · d_department_etax_* · d_ftp_department_entry · d_department_dddw_* · d_cc_user_dddw_* · d_trader_dddw_* + `srd_bundle.py`(242개), 매뉴얼 `frontend/public/manual/screens/m_department_entry_cret.html`·`index.html`
- **내용**: PB w_department_entry_cret(탭 5개 · 6천 줄)을 단계로 나눠 전환. 1단계 = 조회 전용 두 탭.
  - 조회(기안 조회 d_department_entry_rtv): 기안일 기간으로 불러오고 위쪽 칸(업체·부서·매장·기안요청자·결제요청일·계산서발행일·검색 6칸 '!' 제외·정기결제 10일/25일/말일/비정기·회계팀검토·세금계산서 매칭/미매칭·등록방법 6종·자금팀확정)은 PB ue_filter_all 그대로 화면에서 거름. 결제요청일 체크 시 불러오는 기간 = 그 날짜 2달 전 1일 ~ 그 달 말일(PB ue_retrieve).
  - 기안 분석(d_department_month_rtv): 기준 월 - 12개월 ~ 기준 월 말일, 월 제목 PB amt1_t~12_t 와 같이 기준 월 1~12개월 전.
  - 바로잡음: PB 기안 분석은 수발주·임대차 체크를 끄면 입출금 칸에 'X' 를 넣어(cbx_10·11 의 else 가 ls_cret_st4) 입출금 기안까지 빠졌음 → 체크한 방법만 정확히.
  - 권한: 본사 단위 자료라 본사가 같아야 하고 매장 계정(S·U)은 403(check_session_scope 매장 'ALL').
  - 다음 단계: 기안 요청(일반·입출금 미검증·검증·엑셀 등록)·기안 확정(입출금 관리자)·고정비 등록·조회 탭의 계산서/증빙/송금리스트·인쇄·첨부 일괄 다운로드.
  - 점검: writecheck SELECT 전부 정상(DEPARTMENT_ENTRY (H_ID, DPTE_DT) Seek), perfaudit `department-entry` 문제 SQL 0/7, 가짜 자료로 두 탭 화면 캡처 확인(제목·합계·월 제목).

## 2026-11-05

### [2026-11-05.09] [CCSFG] 공통 — 보안그룹·계정별 파일(엑셀) 저장 차단 (PB [파일로 저장] 권한)
- **파일**: `backend/menu_db.py`(`fetch_file_save_perm`), `backend/menu_router.py`(GET `/api/menu/file-save`), `backend/menu_bundle.py`·`docs/tools/gen_menu_bundle.py`(`FILE_SAVE_KEYS` 63개), `frontend/src/fileSavePerm.js`(새 공용), `frontend/src/Mdi.jsx`, `frontend/src/DataGrid.jsx`, `frontend/src/pbdw/pbPrint.js`, `frontend/src/BsnMstMonth.jsx`, `frontend/src/ExpenseEntryShopRtv.jsx`, `frontend/src/SuaCret.jsx`, `frontend/src/SuserWorkMon.jsx`, 매뉴얼 `frontend/public/manual/index.html`(3.4·6장)
- **내용**: PB m_dw_menu [파일로 저장]과 같은 3단계 — ① 계정 `cc_user.file_save_yn='N'` → '사용자 ID에 파일 저장 권한이 없습니다…' ② 화면 `SECURITY_DISPLAY.sctd_file_save_yn='N'`(wf_check_permission) → '○○ 화면에 파일 저장 권한이 없습니다…' ③ 메인 화면 `security.sct_mdi_file_save_yn`(w_mdi_main). Mdi 가 로그인 뒤 권한을 한 번 받아 두고, 표(DataGrid) 엑셀 전환·PB 양식/표 엑셀(pbPrint)·자료를 내보내는 화면 버튼 4곳이 저장 직전 `canSaveFile()`. 빈 양식 내려받기는 대상 아님. PB 는 권한 등록을 메뉴 이름(m_54)으로 저장하고 확인은 'm'+화면 이름(m_bsn_mst_day)으로 해 이름이 다른 메뉴 63개는 막히지 않았음 → 둘 다 본다(PB m_main_menu.srm OpenSheet 에서 생성). CC·CCSFG 등 cc_user 에 없는 계정은 PB 처럼 모두 허용. 점검: writecheck SELECT 2개 Seek(CC_USER·SECURITY·SECURITY_DISPLAY), 가짜 연결로 계정·화면·메인 막음 확인, esbuild 7개 파일 오류 없음.

### [2026-11-05.08] [CCSFG] CC·CCSFG 로그인 메뉴 — DB 에 메뉴 행이 없어도 전체 메뉴
- **파일**: `backend/menu_db.py`(`_bundle_rows`), `backend/menu_bundle.py`(자동 생성, 197행), `docs/tools/gen_menu_bundle.py`
- **내용**: CCSFG 로그인 시 메뉴가 하나도 안 나옴. 코드상 CC·CCSFG 는 같은 master 권한이지만 메뉴를 센터 DB `SYS_MENU`(H_ID='CCSFG')에서 읽어, 그 행이 없는 DB 에서는 빈 메뉴였다(사용자 SSMS 확인 0건). PB 는 메뉴가 프로그램 안(m_main_menu)에 있어 어느 DB 에서도 전체 메뉴 → `ccsfg_menu.sql` 과 같은 정의를 `menu_bundle.py` 로 넣고, DB 행이 없을 때 이것을 쓴다(업종·옵션·화면보안·매장 권한 거르기는 기존과 같음). 가짜 연결 확인: 브랜드 없는 master 대메뉴 13·소메뉴 184. `ccsfg_menu.sql` 을 고치면 `python docs/tools/gen_menu_bundle.py` 로 다시 생성.

### [2026-11-05.07] [CCSFG] webCC 와 저장소·지침 분리
- **파일**: `CLAUDE.md`, git 원격 설정
- **내용**: 사용자 지시 — CCSFG 와 webCC 는 별개 프로그램, 소스를 앞으로 계속 따로 관리. git `origin` 을 `kyh0530/CCSFG.git` 로 바꾸고(GitHub 저장소 kyh0530/CCSFG) 옛 원격은 `webcc` 로 이름 바꿔 push 차단. CLAUDE.md 맨 위에 '별개 프로그램' 절 추가, 제목 CCSFG 로, §19 이력 위치를 이 저장소 `update_list.md` 로 바로잡음(종전 문구는 webCC 경로).

### [2026-11-05.06] [CCSFG] 환경관리 > 고객포인트 검증(#180) · 고객통합(#179) · 화면 디자인 관리(#169)
- **파일**: `backend/business/customer_pnt_check_db.py`·`customer_pnt_check_router.py`(GET `/api/customer-pnt-check/detail`, POST `/recompute`·`/save`), `backend/business/customer_merge_db.py`·`customer_merge_router.py`(GET `/api/customer-merge/preview`, POST `/execute`), `backend/business/__init__.py`, `frontend/src/CustomerPntCheck.jsx`, `frontend/src/CustomerMergeCret.jsx`, `frontend/src/ComponentCret.jsx`, `frontend/src/ShopCfgCret.jsx`(`initialGroup` — 처음 열 그룹), `frontend/src/Mdi.jsx`(PAGE_MAP `m_cs_pnt_check`·`m_customer_merge_cret`·`m_component_cret`), `docs/tools/perfaudit.py`, `backend/pbdw/srd/` d_customer_pnt_check_main·d_customer_entry_pnt_check_detail·d_customer_merge_cret·d_customer_entry_merge_cret·d_component_cret·d_component_img_main·d_pos_dddw_rtv + `srd_bundle.py`(225개), 매뉴얼 `frontend/public/manual/screens/m_cs_pnt_check.html`·`m_customer_merge_cret.html`·`m_component_cret.html`·`index.html`
- **내용**:
  - 고객포인트 검증(PB w_customer_pnt_check — 개발자용, PB 메뉴 suserid CC·창 A/P): 아이디 CC·CCSFG 주인 계정만(is_cc_owner). 고객 찾기는 공용 /api/customer-pick(PB 는 본사 고객 133만 행 전부), 고른 고객의 CUSTOMER 포인트 합계 + CUSTOMER_ENTRY 내역((h, cs_id) 인덱스, 꺼진 줄 적립 0 표시 — PB SQL), [포인트 검수] PB cb_3 계산(첫 줄 누적=유효=적립, 사용 0 인 줄 유효 = 앞 유효 + 적립·누적 같게, 고객 적립 = 마지막 누적·유효 = 마지막 유효)을 고른 고객만, 저장은 바뀐 칸만(꺼진 줄 적립 0 덮어쓰기 방지). 고칠 수 있는 칸을 포인트·사용·Memo 로 좁힘, 내역 새 줄은 뺌(PB 번호 계산이 겹칠 수 있음).
  - 고객통합(PB w_customer_merge_cret — 개발자용): 주인 계정만. [조회] = 미리보기(통합신청 'A' 고객과 전화번호(숫자만)가 같은 사용 중 고객, 전화번호 / 이름+전화번호로 묶기 — PB cb_2·cb_1), 묶음 체크 → [저장] 때 서버가 DB 값으로 다시 계산해 한 트랜잭션(기준 고객 유효·적립 += 나머지 유효, 방문·매출 합산 / 나머지 유효 0·적립 −유효·live N·통합ID / CUSTOMER_ENTRY 매장 ALL·오늘 이동 내역). 바로잡음: 기준 고객이 PB 는 SQL 순서(정해지지 않음) → 통합신청 먼저·고객ID 순, 혼자 묶음 0원 내역 넣던 것 건너뜀, 내역 번호를 그날 그 브랜드 ALL 줄 가장 작은 번호에서(PB 는 줄 하나만 가정), 미리보기 뒤 자료가 바뀌면 다시 보라고 막음, 이동 내역 Memo '고객통합 기준ID'. 후보 조회는 PB 와 같이 본사 고객을 전화번호 식으로 거름(버튼 때 한 번·주인 계정만 — 백로그 성능 메모).
  - 화면 디자인 관리(PB w_component_cret): PB SQL 이 본사·매장 조건 없이 COMPONENT 를 읽는데 센터 DB 에 COMPONENT 표가 없음(POS 로컬 DB 용 — sys.tables 확인) → 같은 일을 하는 '매장 POS 설정 › 화면 버튼'(ShopCfgComponentPanel, CubeStation 화면 디자인)을 그 그룹으로 열도록 연결(ShopCfgCret `initialGroup`).
  - 점검: writecheck 정상(CUSTOMER·CUSTOMER_ENTRY 키·인덱스 Seek Update·Insert, 포인트 검수·통합 계산 단위 확인, 금액 오류·오래된 미리보기 막음), perfaudit 문제 0(주인 계정 전용 API 는 writecheck 계획으로 확인).

### [2026-11-05.05] [CCSFG] 환경관리 > 등록 마감 관리 (#183) + 마감 관리 공용화
- **파일**: `backend/business/bsn_close_db.py`(새 공용 — kind 'bsn'·'suw', 옛 `bsn_close_suw_db.py` 대신), `backend/business/bsn_close_sode_db.py`(발주 미수 마감관리 탭), `backend/business/bsn_close_router.py`(GET `/api/bsn-close/day`·`/month`·`/sode`·`/sode/compute`, POST `/day/save`·`/month/save`·`/sode/save`), `backend/business/bsn_close_suw_router.py`(공용 모듈로), `backend/business/bsn_freeform_db.py`(close_reopen 사용처 주석), `backend/business/__init__.py`, `frontend/src/BsnCloseCret.jsx`(새 공용 화면 틀 — cfg + 추가 탭), `frontend/src/BsnCloseSuw.jsx`(설정만), `frontend/src/BsnClose.jsx`, `frontend/src/BsnCloseSodeTab.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_bsn_close`), `docs/tools/perfaudit.py`(VARIANTS), `backend/pbdw/srd/` d_bsn_close_day_cret·d_bsn_close_month_cret·d_sorder_deposit_settle_cret + `srd_bundle.py`(218개), 매뉴얼 `frontend/public/manual/screens/m_bsn_close.html`·`index.html`
- **내용**: PB w_bsn_close — 근태 마감 관리(#184)와 같은 틀, 바꾸는 칸 bbc_st. 매장별: 상태 드롭다운(자동마감 Y/수동마감 T/마감해제 M — PB values), 매장 정보(shop.memo) 보기, 새 줄 info '등록마감관리', 저장 info CC_COP/CC_CCL, 저장 뒤 f_bsn_close 'M'. 월별: PB d_bsn_close_month_cret 규칙(그 달 본사 전체 줄이 있는 날 — 매장 Y 마감 · M 해제 · 없으면 본사 Y/M 이면 마감, 본사 줄이 그 달에 없으면 매장도 안 보임), 저장 CC_MOP/CC_MCL·해제 날짜마다 본사 'M'. 발주 미수 마감관리(SORDER_DEPOSIT_SETTLE 10만여 행): 본사 정산 줄 조회(집계년월·업체·결제일 거르기 '!' 부정), [마감](PB ue_sode_close) = 업체별 SO_GOODS 발주 금액(정산 업체 trd_deposit_yn·정산 기간 fm/to 규칙) + 매장 정산 금액(형태 C 아닌 것) 계산해 줄에 채움 → [저장], 삭제 체크(live_yn on 'N') 줄이 있으면 저장 막음·[삭제]는 체크 줄 확인 후 바로(PB 문구, '삭제 황목' 오타 바로잡음), 삭제 칸 더블클릭 아래로. 근태 마감 관리를 같은 db 모듈·화면 틀로 옮김(동작 같음, writecheck 다시 돌려 확인). 부하: [마감] 발주 금액 SQL 을 PB(SO_GOODS 790만 행을 본사 조건만으로·문자열 붙인 SQL) 대신 브랜드별 + 발주일 바깥 범위(전달 1일~그달 말일)로 (본사,브랜드,발주일) 인덱스 Seek·값 바인딩 — 결과 같음. 매장 정산 합계는 본사 키만으로 찾는 HALF-SEEK(PB 같은 조건, 비용 1.73 — 백로그). PB [수동 전송](w_shop_trans — 신화 ERP 전송 SP)은 ERP 연동 #45·#46 과 함께 보류. 점검: writecheck 정상(BS_BSN_CLOSE·HEADQUARTERS·SORDER_DEPOSIT_SETTLE 키 Seek, 등록·근태 두 종류), 막는 경로(근태·등록 각 3종 + 발주 미수 3종), [마감] 계산 SO_GOODS·TRADER Seek, perfaudit 12 SQL 중 문제 1(위 HALF-SEEK), 가짜 API 로 브라우저 화면 캡처(매장별·발주 미수).

### [2026-11-05.04] [CCSFG] 환경관리 > 영수증 금액 이벤트(매장) (#172)
- **파일**: `backend/master_data/print_form_amt_db.py`·`print_form_amt_router.py`(GET `/api/print-form-amt/list`, POST `/save`), `backend/master_data/print_form_event_db.py`(`upsert_header` info·순서 인자 — 같이 씀), `backend/master_data/__init__.py`, `backend/common_db.py`(build_bid_filter 사용처 주석), `frontend/src/PrintFormAmtCret.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_print_event_amt`), `backend/pbdw/srd/` d_print_form_event_amt·d_shop_pf_rtv·d_print_form_bf_shop + `srd_bundle.py`(215개), 매뉴얼 `frontend/public/manual/screens/m_print_event_amt.html`·`index.html`
- **내용**: PB w_print_form_amt_cret — PRINT_FORM. 위쪽 사용·기간·결제 금액(info) = B2/-435, 오른쪽 'BF' 문구(영수증 이벤트 관리와 같은 입력·공용 함수), 왼쪽 매장(d_shop_pf_rtv — 본사 사용 중, 지사·매장 거르기) '등록' 체크. 매장 '전체'(본사 등록): 문구 ALL/ALL·위쪽 브랜드(없으면 ALL)/ALL, 저장 때 PB ue_share_shop 처럼 분배 — 이벤트 사용이면 매장마다 B2/-435(사용 = 등록 체크·기간 끝 23:59:59·결제 금액·순서 9999) 고치기/넣기 + 체크 매장 BF 를 본사 문구와 같게(번호별 고치기·넣기, 없는 번호 지우기), 이벤트 안 함이면 목록 매장의 B2/-435·BF 지우기. 특정 매장: 그 매장 줄만. 문구 없으면 PB '이벤트 내역을 입력하세요', 삭제는 줄만 빼고 저장 때 반영(PB). 바로잡음: 분배 조건 PB '바뀐 수 > 1'(하나만 바꾸면 안 나눠짐) → 저장 때마다, 매장 고르고 [신규] 시 PB 는 ALL/ALL 에 넣음 → 그 매장, 등록 체크 표시를 매장 자기 브랜드로(PB 는 위쪽 브랜드라 브랜드 안 고르면 안 보임), 분배·지우기 범위를 왼쪽 목록 매장으로(PB 는 목록 밖 매장 BF 도 지움), 결제 금액 숫자 확인, 분배 전 확인 창에 대상 매장 수 표시. 점검: writecheck 정상(본사 등록·매장 줄 있음/없음·이벤트 끔·특정 매장 — PRINT_FORM 모두 키 Seek), 막는 경로 2종, 매장 목록 SHOP·SUBSIDIARY·PRINT_FORM Seek, 가짜 API 로 브라우저 화면 캡처.

### [2026-11-05.03] [CCSFG] 환경관리 > 영수증 이벤트 관리 (#171)
- **파일**: `backend/master_data/print_form_event_db.py`(출력 유형 인자 — #172 금액 이벤트와 같이 쓸 함수: `fetch`·`save_rows`·`header_vals`·`upsert_header`)·`print_form_event_router.py`(GET `/api/print-form-event/list`, POST `/save`), `backend/master_data/__init__.py`, `frontend/src/PrintFormEventCret.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_63`), `backend/pbdw/srd/` d_print_form_mng·d_print_form_event + `srd_bundle.py`(212개), 매뉴얼 `frontend/public/manual/screens/m_63.html`·`index.html`
- **내용**: PB w_print_form_cret — PRINT_FORM(PK h·s·shop·prtf_id·prtf_no, 6백여 행). 위쪽 '영수증 이벤트 사용·기간' = B2/-433 한 줄(PB ue_confirm·ue_dw_validation — 있으면 UPDATE, 없으면 INSERT 이름 ''·순서 500·memo '영수증 이벤트'), 아래 d_print_form_mng('BE') 문구 줄: 내역(100바이트)·사용·순서·난수발생(prtf_no -101)·줄바꿈·확대/가로/세로(하나만 — PB ue_change), 새 줄 번호 = 그 매장 'BE' 양수 최대+1, 기본값 매장·포장·배달 Y·줄 1·왼쪽 정렬, 삭제 확인 후 바로. 브랜드 필수(PB 402), 전체조회 처음 꺼짐. 보강: 난수발생은 새 줄만(PB 는 저장된 줄도 바꿀 수 있어 키가 바뀜)·매장에 하나, 기간 앞뒤·칸 한도·순서 smallint, 위쪽과 문구 저장을 한 트랜잭션(PB 는 위쪽만 먼저 commit), 매장 계정 자기 매장(PB 권한 검사 없음). 웹의 매장 POS 설정 > 출력물 양식(CubeStation, 인증 DB)과는 다른 표. 점검: writecheck 정상(PRINT_FORM 키 Seek Insert·Update·Delete), 막는 경로 4종, pbdw_check 컬럼 OK·Seek, 가짜 API 로 브라우저 화면 캡처.

### [2026-11-05.02] [CCSFG] 환경관리 > 포스 프린터 관리 (#163)
- **파일**: `backend/master_data/pos_printer_cret_db.py`·`pos_printer_cret_router.py`(GET `/api/pos-printer-cret/list`, POST `/save`), `backend/master_data/__init__.py`, `frontend/src/PosPrinterCret.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_pos_printer_cret`), `backend/pbdw/srd/` d_pos_printer_cret·d_pos_printer_sub_cret + `srd_bundle.py`(210개), 매뉴얼 `frontend/public/manual/screens/m_pos_printer_cret.html`·`index.html`
- **내용**: PB w_pos_printer_cret(조상 w_ihr_dw_dw_vtc) — POS_PRINTER(PK h·s·shop·pprt_id, 1천여 행). 왼쪽 d_pos_printer_cret(PB dw_1 너비 안 칸만), 오른쪽 d_pos_printer_sub_cret(자유 배치)를 '프린터 기초 정보'·'환경 설정' 입력 폼으로(칸 이름·순서·값 목록 PB 그대로: 포트 S/P/D, 속도 9600~115200, 체크 on 값 매장 H·배달 D, 계산서 출력 방법 N/Y/O, 연결된 포스 = 그 매장 POS · 프린터 종류 = PRINTER 표 — 목록에 없는 기존 값도 보이게). 브랜드 필수(PB 402), 전체조회 처음 켜짐, 이름 필수 PB 문구, 삭제 없음(PB 조상 ue_delete 가 f_msg 603 후 끝). 바로잡음: PB 채번 `LEFT(pprt_id,1)='CC'`(항상 거짓) → 늘 P0001 이라 두 번째 새 프린터부터 키 오류 → 그 매장 'P'+4자리 최대+1. 보강: 칸 한도(sys.columns)·smallint·값 목록 밖 값 막기, ID 중복, ID 는 새 줄만, 매장 계정은 자기 매장(PB 는 권한 검사 없음). 웹의 '매장 프린터 가져오기'(프린터 상품 등록 — 인증 DB 매장본 → 같은 POS_PRINTER)와 같은 표. 점검: writecheck 정상(POS_PRINTER 키 Seek Insert·Update, 채번 MAX Seek), 막는 경로 5종, 조회 POS_PRINTER·POS Seek · PRINTER Scan(0행 공용 표), 가짜 API 로 브라우저 화면 캡처(목록·입력 폼).

### [2026-11-05.01] [CCSFG] 환경관리 > 근태 마감 관리 (#184)
- **파일**: `backend/business/bsn_close_suw_db.py`·`bsn_close_suw_router.py`(GET `/api/bsn-close-suw/day`·`/month`, POST `/day/save`·`/month/save`), `backend/business/__init__.py`, `backend/business/bsn_freeform_db.py`(`close_reopen` — PB f_bsn_close 'M' 공용), `frontend/src/BsnCloseSuw.jsx`, `frontend/src/pbdw/PbReport.jsx`(PbGrid 체크 칸 `check: {on, off}`), `frontend/src/Mdi.jsx`(PAGE_MAP `m_bsn_close_suw`), `docs/tools/perfaudit.py`(VARIANTS), `backend/pbdw/srd/` d_bsn_close_day_cret_suw·d_bsn_close_month_cret_suw + `srd_bundle.py`(206개), 매뉴얼 `frontend/public/manual/screens/m_bsn_close_suw.html`·`index.html`
- **내용**: PB w_bsn_close_suw — BS_BSN_CLOSE(10만여 행, PK h·s·shop·bsn_dt). 매장별 마감 관리: 날짜 하나의 매장 줄(브랜드별·매장 목록 IN 으로 PK 탐색), 입력 매장(새 줄)·마감해제(bbc_suw_st 체크 on 'M' / off 'Y')·Memo, 더블클릭 아래 줄까지 같은 값(PB 문구), 새 줄 bbc_st/bbc_suw_st 'M'·bbc_ccu_id·info CC_EOP/CC_ECL, 고친 줄 info 붙이기(200자 오른쪽)·mod, 저장 뒤 PB f_bsn_close 'M'(본사 bsn_close_yn 이면 그날 본사 전체 줄 bbc_st 'M') — 매장 줄과 한 트랜잭션. 월별 마감 현황: 매장 × 1~31일 마감/해제(PB CASE 규칙 그대로 Python), 칸 클릭 해제↔마감, 날짜 머리 클릭 → [마감/해제]+날짜+[전 매장 적용], 바꾼 칸만 INSERT/UPDATE, 해제한 날짜마다 본사 줄 'M'. 권한 A·P·H(CC 포함). 바로잡음: PB 새 줄 중복 확인이 거꾸로(줄 없을 때 막고 있을 때 키 오류) → 줄 있으면 막음, 확인 매장을 위쪽 매장이 아니라 그 줄 매장으로, 월별 본사 해제가 PB 는 반복 뒤 날짜 하나뿐(잘못된 날짜 가능) → 해제한 날짜마다, 월별 [삭제](다른 화면 복사 코드 — 근무 스케줄 삭제) 뺌. 부하: PB 월별 SQL 은 본사 전체 줄을 기간 없이 모두 붙임 → 기간으로 줄여 읽고 결과 같게(본사 줄이 하나도 없으면 매장도 안 보이는 PB 규칙 유지). 점검: writecheck 정상(BS_BSN_CLOSE 키 Seek Insert·Update, HEADQUARTERS Seek, 그 달에 없는 날 건너뜀), 막는 경로 5종, perfaudit 문제 0, 월별·일별 SQL SHOWPLAN(변수) BS_BSN_CLOSE·SHOP 모두 Seek, 가짜 행 렌더 캡처(요일 머리·PB 색).

### [2026-11-04.04] [CCSFG] 환경관리 > 방문객 유형 등록 (#174) · #167·#168 보류
- **파일**: `backend/master_data/customer_style_cret_db.py`·`customer_style_cret_router.py`(GET `/api/customer-style-cret/list`, POST `/save`·`/delete`), `backend/master_data/__init__.py`, `backend/master_data/code_cret_common.py`(사용처 주석), `frontend/src/CustomerStyleCret.jsx`, `frontend/src/CodeTableCret.jsx`(`cfg.liveAllInit` — 전체조회 처음 값, 기존 화면은 그대로 꺼짐), `frontend/src/Mdi.jsx`(PAGE_MAP `m_customer_style_cret`), `backend/pbdw/srd/d_customer_style_cret.srd` + `srd_bundle.py`(204개), 매뉴얼 `frontend/public/manual/screens/m_customer_style_cret.html`·`index.html`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB w_customer_style_cret — d_customer_style_cret(h, s, live_yn), 본사·브랜드 필수(PB 403·402), 매장 항상 'ALL'(브랜드 공통 — PB ue_new·채번 SQL), 전체조회 처음 켜짐. 공용 코드표 틀(code_cret_common·CodeTableCret — 단위·상품 유형·매장 유형과 같음): 이름 필수 PB 문구, ID 비면 'C'+5자리(PB SUBSTRING(css_id, 3, 5)), 새 줄 사용 Y·cret / mod, 삭제 확인 후 바로. 보강: 칸 한도(CSS_ID 10·CSS_NM 50·MEMO/INFO 200·IF_ID 20, SORT_NO smallint), ID 중복 확인, ID 는 새 줄만 입력(PB 는 저장된 줄 ID 도 입력 칸), 매장 계정은 403(PB 는 권한 검사 없음 — 브랜드 공통 자료). 점검: writecheck 정상(CUSTOMER_STYLE 키 Seek Insert·Update·Delete·조회), 막는 경로 4종, pbdw_check 컬럼 OK·Seek, 가짜 행 렌더 캡처. #167 프린터·#168 MSR 은 사용자 결정으로 보류(백로그 ⏸).

### [2026-11-04.03] [CCSFG] 환경관리 > VAN 등록 · 카드사 등록 (#165·#166) + 원본 편집형 저장 공용화
- **파일**: `backend/master_data/table_cret_common.py`(새 공용 — 키 변경 포함 추가·수정·삭제), `backend/master_data/commoncd_cret_db.py`(공용 모듈 사용으로 바꿈, 동작 같음), `backend/master_data/sys_master_cret_db.py`·`sys_master_cret_router.py`(GET `/api/sys-master/{van|card}/list`, POST `/save`), `backend/master_data/__init__.py`, `frontend/src/SysMasterCret.jsx`(공용 화면 틀)·`VanCret.jsx`·`CardInfoCret.jsx`, `frontend/src/pbdw/PbReport.jsx`(PbGrid 목록 칸 최소 너비), `frontend/src/Mdi.jsx`(PAGE_MAP `m_van_cret`·`m_card_info_cret`), `backend/pbdw/srd/` d_van_cret·d_card_info_cret·d_printer_cret·d_cardreader_cret + `srd_bundle.py`(203개), 매뉴얼 `frontend/public/manual/screens/m_van_cret.html`·`m_card_info_cret.html`·`index.html`
- **내용**: PB w_van_cret·w_card_info_cret — 본사 구분 없는 센터 공용 표(VAN 8행·CARD_INFO 81행), 관리자(A)만(PB open). 전체조회(처음 켜짐, 끄면 사용 중만 — PB live_yn 인자)·세부내역(VAN 만, 처음 꺼짐 — If Id·Memo·Info·등록/수정 숨김, 카드사는 PB 에서 숨기는 칸 없음). 키 칸도 입력(원래 키로 찾아 고침). 이름 필수 PB 문구(VAN van_nm / 카드사는 VAN 이 비면 'NLine에 이름을 입력하세요!'), 삭제 확인 후 바로. 카드사 VAN 명칭 드롭다운 = VAN 표(PB d_van_dddw_list). 보강: 카드사명(NOT NULL) 빈 칸 안내, 키 빈 값·중복, 칸 한도·순서 smallint·수수료 decimal(5,2). 공통코드 등록의 저장을 `table_cret_common.save_rows` 로 옮겨 세 화면이 같이 씀(공통코드 writecheck 다시 돌려 같은 결과). PbGrid 목록(select) 칸이 가장 긴 항목 이름만큼 넓어지게(§24 — 'VAN 명칭' 잘림). 점검: writecheck 정상(VAN·CARD_INFO 키 Seek Insert·Update·Delete), 막는 경로 7종, 조회는 작은 표 전체(Scan, 화면이 전부 보여줌), 가짜 행 렌더 캡처. #167 프린터·#168 MSR: 운영 DB PRINTER·CARDREADER 는 H_ID·S_ID·SHOP_ID 가 키·NOT NULL·기본값 없음인데 PB 양식에 이 칸이 없어 PB 저장이 될 수 없는 구조, 두 표 0행 → 진행 방법 사용자 확인.

### [2026-11-04.02] [CCSFG] 환경관리 > 공통코드 등록 (#162)
- **파일**: `backend/master_data/commoncd_cret_db.py`·`commoncd_cret_router.py`(GET `/api/commoncd/codes`·`/patterns`, POST `/codes/save`·`/patterns/save`), `backend/master_data/__init__.py`, `frontend/src/CommoncdCret.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_commoncd_mng`), `backend/pbdw/srd/` d_common_cret·d_common_pattern_cret + `srd_bundle.py`(198개), 매뉴얼 `frontend/public/manual/screens/m_commoncd_mng.html`·`index.html`
- **내용**: PB w_commoncd_cret — 보이는 탭 2개(분류 등록·객체 버튼 등록 숨김). 공통코드등록 d_common_cret(h, s — 브랜드 비면 전체) 모든 칸 입력(키 포함, 서버가 원래 키로 찾아 고침 — PB DataWindow Update 와 같음), Cmnm_id 거르기(포함·대문자), [순위 자동 생성](PB sort_no ue_copy), 삭제는 sys_yn 'Y' 막음(PB 문구) · 저장 때 반영. 공통코드 유형 등록 d_common_pattern_cret(h) 모든 칸 입력, 삭제 없음(PB). 새 줄 s 'ALL'(브랜드 고르면 그 브랜드 — PB 는 빈 값이 되는 버그)·shop 'ALL'·live Y·sys Y(공통코드). 권한 ccu_st 'A'(CC 포함)만. 보강: 본사 칸은 고른 본사로 고정(PB 는 입력 가능), 조회도 본사 필수(PB 는 본사 비면 전 본사), cret/mod 칸은 서버가 넣음, 칸 한도·순서 smallint·키 빈 값·중복 막기. 점검: writecheck 정상(COMMON·COMMON_PATTERN 키 Seek Insert·Update·Delete), 막는 경로 8종, 조회 COMMON Scan(475행, PB SQL 의 CASE 조건 — 작은 표라 그대로)·COMMON_PATTERN Seek, 가짜 행 렌더 캡처.
### [2026-11-04.01] [CCSFG] 환경관리 > 매장 정보 조회 (#153)
- **파일**: `backend/master_data/shop_info_rtv_db.py`·`shop_info_rtv_router.py`(GET `/api/shop-info/list`·`/file`), `backend/master_data/__init__.py`, `frontend/src/ShopInfoRtv.jsx`, `frontend/src/fetchUtils.js`(apiFetchRaw `responseType: 'blob'`), `frontend/src/Mdi.jsx`(PAGE_MAP `m_shop_info_rtv`), `frontend/src/ccsfgMenuMap.js`(`m_매장정보조회` → `m_shop_info_rtv`), `backend/pbdw/srd/d_ftp_shop.srd` + `srd_bundle.py`(196개), 매뉴얼 `frontend/public/manual/screens/m_매장정보조회.html`·`index.html`
- **내용**: PB w_shop_info_cret — 보이는 탭 '매장 기본 문서'(d_ftp_shop: SHOP.iff_no = IF_FTP.iff_no, iff_st 'SHOP'). PB 칸 버튼 [다운로드]·[미리보기] → 첨부파일 이름을 누르면 고르는 창. 서버가 FTP(COMMON h·'IF_FTP'·'SHOP' — CMN_NM IP·VALUE1 포트·VALUE2 ID·VALUE3 비밀번호, PB f_ftp_gets 폴더 '{본사}\\SHOP')에서 받아 내려줌, 접속 정보는 화면에 보내지 않음. 파일 이름 cp949 먼저·안 되면 utf-8, 50MB 한도, 경로 문자 섞인 이름 거절, FTP 받는 동안 센터 DB 연결을 잡지 않음(get_pool_conn 짧게). PB [올리기]는 PB 에서도 '업로드 기능을 사용할 수 없습니다.'라 없음. PB 메뉴는 CC1 센터만 열림 → 웹은 센터로 막지 않고 FTP 정보가 없으면 PB 안내('등록된 FTP 정보가 없습니다…'). PB 는 권한 검사 없음 → 웹은 매장 계정이면 자기 매장만. 사용자 결정(2026-11-04): FTP 까지 구현. 점검: perfaudit 문제 0, pbdw_check d_ftp_shop 컬럼 OK·Seek, 파일 대상 조회 SHOWPLAN(IF_FTP·SHOP·COMMON Seek), 로컬 가짜 FTP(pyftpdlib, cp949·utf-8 서버)로 받기·없는 파일 550·비밀번호 틀림 530·용량 한도 확인, 가짜 행 렌더 캡처.

## 2026-10-29

### [2026-10-29.05] [CCSFG] 환경관리 > 슈퍼바이저 관리 (#161)
- **파일**: `backend/master_data/shop_sv_cret_db.py`·`shop_sv_cret_router.py`(GET `/api/shop-sv/users`·`/shops`·`/list`, POST `/save`), `backend/master_data/__init__.py`, `backend/master_data/shop_asset_cret_db.py`(fetch_shops `all_row` — 매장 목록 같이 씀), `frontend/src/ShopSvCret.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_shop_sv_cret`), `backend/pbdw/srd/` d_shop_sv_cret·d_cc_user_cret_list·d_department_dddw_list + `srd_bundle.py`(195개), 매뉴얼 `frontend/public/manual/screens/m_shop_sv_cret.html`·`index.html`
- **내용**: PB w_shop_sv_cret — 보이는 탭 '관리 매장 등록'(부서·지사 등록 탭 숨김). 왼쪽 슈퍼바이저(ccu_st 'V', 사용 안 함 포함 — PB d_cc_user_cret_list 인자 그대로, 웹은 보이는 칸 본사ID·사용자 ID·사용자 명·사용만 읽음: PB SQL 은 비밀번호 칸까지 읽음), 가운데 본사 사용 중 매장 전체(PB 동적 SQL, 브랜드 조건 없음)에서 고른 슈퍼바이저가 이미 맡은 매장 뺌(ue_drag_end), 오른쪽 d_shop_sv_cret 을 슈퍼바이저로 거름(ue_filter). PB 끌어 놓기 → 매장 눌러 여러 개 고르기 + [관리 매장에 넣기 ▶] → [저장](h·live Y·매장 순서·cret, b_id 는 PB 처럼 비움), [삭제]/[◀ 빼기] 확인 후 바로 저장(ue_delete). 권한 A·P·H(CC 포함)만 '사용 권한이 없습니다.'. 보강: 슈퍼바이저·매장이 그 본사 것인지 확인, 같은 매장 두 번·이미 있음 막기(PB 는 저장 오류), SHOP_SV.CCU_ID varchar(10) 한도, 순서 smallint 범위. 점검: writecheck 정상(SHOP_SV 키 Seek Delete·Insert, CC_USER·SHOP Seek), 막는 경로 6종, perfaudit 문제 0, pbdw_check d_shop_sv_cret 컬럼 OK · SHOP_SV Scan(54행, PK 맨 앞 CCU_ID — 본사 조건으로는 Seek 불가, PB SQL 그대로), 가짜 행 렌더 캡처 확인.

### [2026-10-29.04] [CCSFG] 일 매출 상세 현황 — 상품 탭 고객ID 표시 (고객 요청 메일)
- **파일**: `backend/business/bsn_day_db.py`(fetch_dtl_goods), 매뉴얼 `frontend/public/manual/screens/m_bsn_dtl_day.html`·`index.html`
- **내용**: 상품 탭 '고객ID' 칸이 비어 나온다는 요청(PB d_bg_day 도 bsn_gd.cs_id 만 보여 같음). POS 는 고객을 영수증 머리(bsn_mst.cs_id)에 저장 → 상품 줄 cs_id 가 비면 bsn_mst.cs_id 를 보이게 함. 객수 하위 쿼리(bsn_mst)를 기본 키 LEFT JOIN 하나로 합쳐 객수·고객ID 를 함께 읽음. 점검: perfaudit dtl-goods 2 SQL 문제 0.

### [2026-10-29.03] [CCSFG] 환경관리 > 매장 자산 등록 (#156)
- **파일**: `backend/master_data/shop_asset_cret_db.py`·`shop_asset_cret_router.py`(GET `/api/shop-asset/shops`·`/list`·`/base`, POST `/save`·`/base/save`), `backend/master_data/__init__.py`, `frontend/src/ShopAssetCret.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_shop_asset_cret`), `backend/pbdw/srd/` d_shop_asset_cret·d_common_cret_asset·d_shop_select_rtv + `srd_bundle.py`(192개), `docs/tools/perfaudit.py`, 매뉴얼 `frontend/public/manual/screens/m_shop_asset_cret.html`·`index.html`
- **내용**: PB w_shop_asset_cret — 보이는 탭 2개(지사 등록 숨김). 매장 자산: 왼쪽 매장(PB dw_shop_sel 동적 SQL — 본사·브랜드·지사·사용 중, 매장 'ALL' 이면 '전체 조회' 줄), 오른쪽 본사 자산 전체를 고른 매장으로 거름, '전체조회'(처음 켜짐)·ID/자산명/별칭 같은 값 검색(PB ue_filter). [신규] 매장 필수 → PB ue_base_cret 처럼 기본자산 중 그 매장에 없는 것을 수량 0·금액 0·사용 Y·Info '기본자산'으로 채우고, 채운 게 없으면 빈 줄. 저장 PB ue_dw_validation(ID → 이름 필수 PB 문구, cret/mod), 삭제는 A·P·H·매장관리자만(PB '권한이 없습니다.'). 기본자산: COMMON cmnm 'ASSET', 새 줄 s/shop ALL·cmnp ''·sys Y, 신규·저장·삭제 모두 위 권한만. 보강: 칸 한도(SAT_ID 10·SAT_NM/SAT_AB_NM 100·MEMO/INFO 200·IF_ID 20 / CMN_ID 20·CMN_NM 50 바이트)·숫자 형식(SAT_QTY decimal(10,2)·SAT_AMT decimal(12,2)·SORT_NO smallint)·새 줄 키 중복 확인, 기본자산 명칭 빈 칸 안내를 'ID를'(PB 오타) 대신 '명칭을', 매장 계정은 자기 매장 자산만. 점검: writecheck 정상(SHOP_ASSET·COMMON 키 Seek·Insert·Update·Delete), 막는 경로 7종, pbdw_check·perfaudit 5 SQL 문제 0, 가짜 행 렌더 캡처 확인.

### [2026-10-29.02] [CCSFG] 환경관리 > 매장 유형 등록 (#155) + 코드표 공통에 본사 키 방식
- **파일**: `backend/master_data/shoppt_cret_db.py`·`shoppt_cret_router.py`(GET `/api/shoppt-cret/list`, POST `/save`·`/delete`), `backend/master_data/code_cret_common.py`(`hq_key` — 키가 (본사, ID) 인 표, `delete_code_row` 공통 삭제), `backend/master_data/goods_pattern_cret_db.py`(삭제를 공통 함수로), `backend/master_data/__init__.py`, `frontend/src/ShopptCret.jsx`, `frontend/src/CodeTableCret.jsx`(`hqOnly` — 브랜드 안 고름), `frontend/src/Mdi.jsx`(PAGE_MAP `m_shoppt_cret`), `backend/pbdw/srd/d_shoppt_cret.srd` + `srd_bundle.py`(189개), 매뉴얼 `frontend/public/manual/screens/m_shoppt_cret.html`·`index.html`
- **내용**: PB w_shoppt_cret — 보이는 탭 '매장 유형 등록'(d_shoppt_cret) 하나(부서 등록X·지사 등록 탭은 PB 숨김). 본사 단위(PB retrieve h_id), '전체조회' 끄면 사용 중만(PB ue_filter), PB open 처럼 관리자·대리점·본사 계정(A·P·H, CC 포함)만 — 아니면 403 '사용 권한이 없습니다.'. 저장 PB ue_dw_validation 그대로(이름 필수, ID 비우면 P+5자리 — 같은 본사 최대+1, 새 줄 s_id·shop_id 'ALL', cret/mod), 새 줄 기본값 PB ue_new(사용·판매·발주 Y), [삭제] 확인 후 바로. SHOP_PATTERN 키가 (H_ID, SHOPPT_ID) 라 공통 절차에 본사 키 방식을 더함(찾기·채번·중복 확인 본사로만). 보강: 칸 한도(SHOPPT_ID 10·SHOPPT_NM 50·MEMO 200·IF_ID 20 바이트, SORT_NO smallint)·ID 중복 확인. 점검: writecheck 정상(SHOP_PATTERN 키 Seek·Insert·Update·Delete) + 공통 절차 바뀐 뒤 단위·상품 유형 다시 통과, pbdw_check·perfaudit 문제 0, 가짜 행 렌더 캡처 확인.

### [2026-10-29.01] [CCSFG] 상품관리 > POS PLU 구성 (#147, B 분류 — webCC 상품 PLU 관리 연결 + 공백상품 자동 생성)
- **파일**: `frontend/src/ccsfgMenuMap.js`(PB 메뉴 `m_posplu구성` → `m_goods_easy_cret`), `backend/master_data/goods_easy_cret_db.py`(`ensure_spacer_goods`), `backend/master_data/goods_easy_cret_router.py`(POST `/api/goods-easy-cret/spacer-goods/ensure`), `frontend/src/GoodsEasyCret.jsx`(가상분류 공백 추가가 ensure 호출), 매뉴얼 `frontend/public/manual/screens/m_posplu구성.html`·`index.html`
- **내용**: PB w_goods_easy_cret_plu(2789줄)과 webCC 기준 w_goods_easy_cret(1862줄)·GoodsEasyCret.jsx 대조 — 소분류·PLU 배치, 위치 이동(클릭·끌기)·공백 추가/제거·색상, 소분류별 가로 칸수(3~8, gdmr_wdt_row/gdtmr_wdt_row — d_goods_dp_3~8)·세로 줄수(gdmr_hgt_row), 변환(가상) 소분류(goods_transform), 상품 목록(dw_gd)에서 끌어 넣기·분류/품목명 거르기는 웹에 이미 있음(세로 줄수는 웹이 1~10으로 더 넓음, POS별 분류·매장 복사는 webCC 확장). 다른 점 1가지: PB 는 변환 PLU 저장 때 공백상품이 없으면 wf_spc_gd_cret 로 'SPC' 상품을 만들고, 웹은 '공백상품을 먼저 생성하세요'로 멈췄음 → `ensure_spacer_goods`(PB 규칙: 매장의 가장 작은 소분류·'공백'·단가 0·EA·사용 Y·sort 990·gd_dp_yn/gd_dp_spc_yn Y·봉사료/환경 0, 계정 범위 확인) 추가. PB 는 SPC001(3자리)을 만들고 변환 줄에는 'SPC'+4자리를 넣는 어긋남이 있어 웹은 만든 ID 그대로 씀. 점검: writecheck 정상(GOODS_MINOR Seek, GOODS SPC 최대 Index Seek, GOODS Insert), 분류 없음 막힘(PB 문구).

## 2026-10-28

### [2026-10-28.09] [CCSFG] 상품 예약 등록 2단계 (엑셀로 예약 만들기 · 복원)
- **파일**: `backend/master_data/goods_rst_cret_db.py`(create_from_excel·restore), `backend/master_data/goods_rst_cret_router.py`(POST `/excel/create`·`/restore`), `frontend/src/GoodsRstCret.jsx`(엑셀 예약 창·복원), `backend/pbdw/srd/` d_goods_rst_cret_dtl_excel_external·d_goods_rst_cret_mst_excel·d_goods_rst_excel_cret_dtl + `srd_bundle.py`(188개), 매뉴얼 `frontend/public/manual/screens/m_goods_add_fct_cret.html`·`index.html`
- **내용**: PB w_goods_rst_excel_cret(p_3 → 팝업): 예약일시(지금보다 뒤 — PB 문구)·상품등록 허용여부(I/U, 처음 I — SRD initial) + 엑셀 A~H(PB d_goods_rst_cret_dtl_excel_external 칸 순서, 2행부터) → 필수 칸(PB wf_insert_excel 문구) → 미리 보기 → [저장] = PB ue_save 그대로(매장 ALL 제외 SHOP 확인·그 매장 GOODS_MINOR 확인 PB 문구, 예약 번호 최대+1, 줄 번호 1부터, 반영 N, if_id = 상품ID, MST 백업번호 0·사용 Y·반영 N), 엑셀 형식 다운·매장ID 다운(상품명칭 등록과 같은 `/api/goods-rename/shops`). [복원](PB wf_goods_restore, '복원데이터 보기' 때만 보임): 목록 '복원' 체크 줄마다 `EXEC SP_GOODS_RBK_RESTORE`(백업으로 GOODS 이름·분류·단가·유형·사용·순서 되돌림 + 백업 MST 복원 표시 — 정의문 sys.sql_modules 로 확인), 하나씩 커밋(common_db.exec_long_sp). PB 는 소스에 적힌 관리자 계정으로 따로 접속해 SP 를 실행 → 웹은 평소 연결 — **SP 실행 권한 확인 필요**. 보강: 사용 칸 비면 Y(PB 는 빈 값 → NOT NULL 오류), 예약 번호 채번은 PB 처럼 NOLOCK(§0-2 잠금 금지) + 동시에 만들어 번호가 겹치면 안내, 예약 만들기·복원은 본사·브랜드 계정만. 점검: writecheck 정상(SHOP·GOODS_MINOR·MST Seek, DTL·MST Insert, 복원 SP 컴파일 GOODS 키 Seek·백업 MST Update), 막는 경로 5종, 가짜 행 렌더 캡처 확인.

### [2026-10-28.08] [CCSFG] 상품관리 > 상품 예약 등록 1단계 (#148)
- **파일**: `backend/master_data/goods_rst_cret_db.py`·`goods_rst_cret_router.py`(GET `/api/goods-rst/list`·`/detail`, POST `/save`·`/cancel`), `backend/master_data/__init__.py`, `frontend/src/GoodsRstCret.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_goods_rst_cret`), `frontend/src/ccsfgMenuMap.js`(PB 메뉴 `m_goods_add_fct_cret` 별칭 null → `m_goods_rst_cret` — webCC 상품 추가기능 키와 이름이 같음), `backend/pbdw/srd/` d_goods_rst_cret_mst_list·_mst·_dtl·d_goods_rbk_cret_dtl + `srd_bundle.py`(185개), `docs/tools/perfaudit.py`, 매뉴얼 `frontend/public/manual/screens/m_goods_add_fct_cret.html`·`index.html`
- **내용**: PB w_goods_rst_cret. 브랜드 필수, 예약일(처음 오늘~오늘) → 왼쪽 예약 목록(사용 중), 조회 뒤 첫 예약 자동(PB retrieveend), 예약을 누르면 예약 상품(위쪽 매장으로 거름) — 입력 매장ID·상품ID·상품명·소분류·판매단가·유형·사용·순서(PB 에서 소분류·유형은 SRD 상 일반 입력 칸), [신규]·[저장]·[삭제](확인 후 바로 저장 PB ue_save('D')), 사용 칸 더블클릭 일괄(PB doubleclicked). 저장 검사 PB ue_dw_validation 그대로(매장ID·상품ID·상품명·소분류 필수, 판매단가 0 이상), 새 줄 줄 번호 최대+1·반영 N·사용 Y·cret. [예약 취소](PB wf_goods_rst_cret_mst_delete — MST live_yn N, 반영된 예약 불가), '복원데이터 보기'(d_goods_rbk_cret_dtl, 보기만). PB 에서 목록·예약 정보 칸도 입력 칸이지만 저장 안 됨 → 읽기 전용. **보강**: 반영된 예약은 고치기도 막음(PB 는 신규·삭제만 막았으나 문구는 '신규 및 수정이 불가'), 칸 한도·숫자 형식, 매장 계정은 자기 매장 줄만·취소/삭제는 본사·브랜드 계정만. **2단계 남음**: [+] 엑셀로 예약 만들기(PB w_goods_rst_excel_cret 653줄), [복원](SP_GOODS_RBK_RESTORE — PB 는 소스에 적힌 관리자 계정으로 실행). PB 의 wf_goods_insert(예약을 매장별 상품으로 바로 넣기)는 호출하는 곳이 없어 옮기지 않음. 점검: writecheck 정상(GOODS_RST_CRET_DTL·MST 키 Seek·Insert·Update·Delete), 막는 경로 6종, pbdw_check 4양식·perfaudit 5 SQL 문제 0, 가짜 행 렌더 캡처 확인.

### [2026-10-28.07] [CCSFG] 상품관리 > 상품 유형 등록 (#151) + 코드표 등록 공통화(단위 등록과 합침)
- **파일**: `backend/master_data/code_cret_common.py`(신규 공통 — 이름 필수·접두어+5자리 채번·추가/수정·칸 한도), `backend/master_data/goods_pattern_cret_db.py`·`goods_pattern_cret_router.py`(GET `/api/goods-pattern/list`, POST `/save`·`/delete`), `backend/master_data/unit_cret_db.py`(공통 절차로 바꿈 — 동작 같음, writecheck 다시 통과), `backend/master_data/__init__.py`, `frontend/src/CodeTableCret.jsx`(신규 공통 화면), `frontend/src/GoodsPatternCret.jsx`, `frontend/src/UnitCret.jsx`(공통 화면 사용), `frontend/src/Mdi.jsx`(PAGE_MAP `m_goods_pattern_cret`), `backend/pbdw/srd/d_goods_pattern_cret.srd` + `srd_bundle.py`(181개), `docs/tools/perfaudit.py`, 매뉴얼 `frontend/public/manual/screens/m_goods_pattern_cret.html`·`index.html`
- **내용**: PB w_goods_pattern_cret — w_unit_cret 와 같은 '코드표 등록' 창(브랜드 필수, 창 열면 조회, 전체조회, 이름 필수, ID 비우면 접두어+5자리 채번)이라 CLAUDE.md §4 에 따라 서버 저장 절차·화면을 공통으로 합침(차이는 설정: 테이블·접두어 A/S·PB 채번 SQL 의 SUBSTRING 시작 3/2·칸·SRD initial·삭제 여부). 상품 유형: 생산 유형만(PB SQL), 입력 명칭·사용·순서·생산·Memo·Info·If Id(판매·구매·재료 읽기 전용, PB tabsequence), 새 줄 SRD initial(판매 N·생산 Y·구매 N·재료 N·사용 Y), [삭제] 확인 후 바로 DELETE(PB ue_delete, 새 줄은 화면에서만 — 쓰는 상품은 건드리지 않음 PB 그대로). 보강: 칸 한도(GDSPT_ID 10·GDSPT_NM 50·MEMO·INFO 200·IF_ID 20 바이트, SORT_NO smallint)·ID 중복 확인·저장된 ID 읽기 전용. 점검: writecheck 정상(GOODS_PATTERN·UNIT 키 Seek·Insert·Update·Delete), 막는 경로 상품 유형 3종·단위 3종, pbdw_check·perfaudit 조회 SQL 문제 0, 가짜 행 렌더 캡처 확인.

### [2026-10-28.06] [CCSFG] 상품관리 > 단위 등록 (#150)
- **파일**: `backend/master_data/unit_cret_db.py`·`unit_cret_router.py`(GET `/api/unit-cret/list`, POST `/save`), `backend/master_data/__init__.py`, `frontend/src/UnitCret.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_unit_cret`), `backend/pbdw/srd/d_unit_cret.srd` + `srd_bundle.py`(180개), `docs/tools/perfaudit.py`, 매뉴얼 `frontend/public/manual/screens/m_unit_cret.html`·`index.html`
- **내용**: PB w_unit_cret. 브랜드 필수, 매장은 위쪽 매장 그대로(전체 = 브랜드 공통), 창을 열면 바로 조회, 기본 단위(unit_bs_yn Y)만, '전체조회' = 사용 안 함 포함. [신규] → 저장 때 PB ue_dw_validation 그대로(이름 필수 PB 문구, ID 비우면 A+5자리 채번 — PB SQL 그대로, 99999 면 PB 문구), 새 줄 SRD initial(unit_bs_yn Y·unit_bs_per 1·live_yn Y)·cret, 고친 줄 mod. '기본'(unit_mst_yn) 한 줄만 Y(PB itemchanged). 삭제 없음(PB 부모 창 603). 보강: 칸 한도(UNIT_ID 10·UNIT_NM 30·MEMO 200 바이트), 새 줄 ID 직접 입력 시 중복 확인(PB 는 키 중복 오류), 저장된 ID 읽기 전용. 점검: writecheck 정상(UNIT 키 Seek·Insert·Update), 막는 경로 3종, pbdw_check·perfaudit 조회 2 SQL 문제 0, 가짜 행 렌더 캡처 확인.

### [2026-10-28.05] [CCSFG] 상품관리 > 상품명칭 등록 (#143)
- **파일**: `backend/master_data/goods_rename_cret_db.py`·`goods_rename_cret_router.py`(GET `/api/goods-rename/list`·`/shops`, POST `/save`), `backend/master_data/__init__.py`, `frontend/src/GoodsRenameCret.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_goods_rename_cret`), `backend/pbdw/srd/` d_goods_rename_cret·d_goods_rename_cret_excel_external + `srd_bundle.py`(179개), `docs/tools/perfaudit.py`, 매뉴얼 `frontend/public/manual/screens/m_goods_rename_cret.html`·`index.html`
- **내용**: PB w_goods_rename_cret. 브랜드 필수, 매장전체조회(cbx_live)·전체/사용/중지 상품(rb_1 기본)·조회구분(ddlb_space 스페이스 미포함/만, 상품 ID 공백). 저장 = PB DW update 칸(대표상품명·그룹상품명·분류1~4) — ID·상품명은 PB 에서 입력 칸이어도 update=no 라 웹은 읽기 전용. 엑셀 업로드 PB wf_insert_excel 그대로(A 매장ID·B 상품ID·C~H, 2행부터, 매장 전체·상품 전체로 다시 조회 후 공백·대소문자 무시 매칭 → 수정 M / 에러 E 빨간 줄, 바뀐 줄만, E 있으면 저장 막음 PB 문구), 엑셀 형식 다운·매장ID 다운·엑셀 다운로드. **PB 와 다름**: PB 기본 [삭제]는 DataWindow 줄을 지우고 저장해 GOODS 상품 자체를 지울 수 있음 → 웹은 엑셀 에러 줄만 화면에서 뺌(DB 삭제 없음). 보강: 칸 한도(sys.columns GD_KR_NM 50·GD_UNIT_NM 50·GD_KEEP_DESC 100·GD_ORIGIN_NM 100·GD_REGION_NM 50·GD_REGION_DTL_NM 50 바이트), mod_usrid·mod_dt 기록(PB 없음), 매장 계정은 자기 매장 상품만. 점검: writecheck 정상(GOODS 키 Seek·Update), 막는 경로 2종, pbdw_check·perfaudit 조회 3 SQL 문제 0, 가짜 행 렌더 캡처(에러 줄 빨간 글자) 확인.

### [2026-10-28.04] [CCSFG] 재고관리HQ > 선물세트 재고관리 (#141)
- **파일**: `backend/stock/giftset_stock_cret_db.py`·`giftset_stock_cret_router.py`(GET `/api/giftset-cret/list`·`/goods`, POST `/save`), `backend/stock/__init__.py`, `frontend/src/GiftsetStockCret.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_68`), `backend/pbdw/srd/` d_goods_bom_giftset_cret·d_goods_cret_giftset·d_goods_list_pop_giftset + `srd_bundle.py`(176개), `docs/tools/perfaudit.py`, 매뉴얼 `frontend/public/manual/screens/m_68.html`·`index.html`
- **내용**: PB w_hq_goods_bom_giftset_cret (메뉴 m_68). 보이는 탭 '물류상품등록' 하나(엑셀 등록·재료 기준·발주 분류 탭은 PB 숨김). 위 표 선물세트(GOODS_BOM 본사 공통 줄): [신규](gdb_no 1·gdb_mst_yn Y·s/shop ALL) — 새 줄 검사 PB ue_dw_validation 그대로(재고관리 시작·종료일 필수·시작 ≤ 종료, 이름 필수, ID 넣으면 DB·화면 중복 확인, 비우면 GS+5자리 채번), 고친 줄 DW Update 칸 + mod, [삭제] 확인 후 바로 저장(PB ue_save('D')), 저장된 ID 변경 불가(PB itemchanged). 아래 표 대표 품목(GOODS shop ALL·stk_st W, 고른 선물세트로 거름): [상품 찾기] 팝업(w_new_goods_list_pop_giftset — 브랜드 필수, 사용 상품 기본, 상품명·ID 거르기, 여러 줄 고름) → 연결, [연결 해제] → 저장 때 PB wf_upd_stk_gd_id 그대로 `UPDATE goods SET gd_stk_gd_id, stk_st(W/N), mod WHERE h, s, gd_id`(매장 조건 없음 — PB 주석: 관련 매장 상품 전부). 아래 표·팝업 SQL 은 보이는 칸만 다시 씀(PB 는 GOODS 칸 100여 개), 대표 품목은 IX_GOODS_STK_MAP Seek. 웹 보강: 칸 한도(GD_ID 10·GDB_NM 200·MEMO 200 바이트)·숫자 형식·고친 줄 기간 순서, 매장 계정 저장 403. 점검: writecheck 정상(GOODS_BOM 키 Seek·Insert·Update·Delete, GOODS 본사·브랜드 Seek 후 상품 거름 — PB 와 같은 범위), 막는 경로 7종, pbdw_check·perfaudit 조회 4 SQL 문제 0, 3표 가짜 행 렌더 캡처 확인.

### [2026-10-28.03] [CCSFG] 재고관리HQ > 선물세트 재고분석 (#140, 조회 전용)
- **파일**: `backend/stock/giftset_stock_rtv_db.py`·`giftset_stock_rtv_router.py`(GET `/api/giftset-stock/list`·`/sales`), `backend/stock/__init__.py`, `frontend/src/GiftsetStockRtv.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_hq_goods_bom_giftset_cret`), `backend/pbdw/srd/` d_goods_bom_giftset_rtv·d_goods_bom_giftset_bsn_gd_rtv·d_goods_bom_giftset_bsn_gd_term_rtv + `srd_bundle.py`(173개), `docs/tools/perfaudit.py`(인자 예), 매뉴얼 `frontend/public/manual/screens/m_hq_goods_bom_giftset_cret.html`·`index.html`
- **내용**: PB w_hq_goods_bom_giftset_rtv (메뉴 객체 이름은 m_hq_goods_bom_giftset_cret). PB 에서 보이는 탭 3개: 실시간 재고조회(선물세트별 기초·판매·남은 수량), 판매수량 조회(목록 + 고른 선물세트의 매장·상품별 판매 — 재고관리 시작일~어제 STT_BSN_GD, 오늘 BSN_GD 결제 완료, PB rowfocuschanged·조회 뒤 첫 줄 자동), 기간별 판매조회(기간 이번 달 1일~오늘 + 일자·매장·상품별, 위쪽 브랜드·매장으로 거름 = PB dw_3_shop 필터). '전체 조회'(cbx_1) = 사용 안 함 포함. 숨김 탭 3개(발주 중·대분류 등록, 66판매수량)는 제외. PB 탭 1 저장 코드는 없는 하위 표(dw_1_1)를 가리켜 PB 에서도 동작하지 않아 조회 전용. PB 판매수량 탭 거르기는 표에 없는 칸(gd_nm·gdmr_id·trd_id·stk_st)을 써서 PB 에서 걸러지지 않았음 → 탭 1 주석의 대응(품명 gdb_nm·품번 gd_id)대로 품번·품명 검색만 동작하게. **부하**: pbdw_check 3양식 칸 수 일치·Seek. perfaudit(실제 바인딩): 판매수량 SQL 이 BSN_GD(약 1.9억 행)를 본사·브랜드까지만 찾음(HALF-SEEK) → OVERRIDE_SQL 로 OPTION 에 FORCE ORDER 만 더해 적힌 순서(매장 → BSN_GD 키 4칸)로 조인, 다시 조사 4 SQL 문제 0. 가짜 행 렌더 캡처 확인.

### [2026-10-28.02] [CCSFG] 글꼴 통일 되살리기(복구 때 옛 버전으로 돌아감) · 매뉴얼 페이지 10개 되돌림 · CC 계정 [SQL 보기] 한글 메뉴 화면 오류
- **파일**: `frontend/src/sfg-theme.css`, `frontend/src/Login.css`, `frontend/public/manual/manual.css`, 매뉴얼 `frontend/public/manual/screens/` m_bsn_gap_analisys·m_bsn_mst_shop_term_anls·m_bsn_mst_stbmr·m_bsn_svc_crg_term_rtv·m_customer_bsn_goods_rtv·m_customer_cret_rtv·m_customer_shop_rtv·m_customer_shop_tick_rtv·m_customer_use_style_rtv·m_sorder_bsn_mst_mix_rpt, `frontend/src/sqlView.js`, `backend/sql_view.py`
- **내용**: 사용자 지적 — 10/21 에 통일한 글꼴(대메뉴·선택 탭·로고·사용자 이름·로그인 화면·매뉴얼 제목의 나눔명조 → 나눔스퀘어)이 다시 명조로 보임. 원인: 세 CSS 가 git 에 없는 파일이라 10/26 삭제 사고 뒤 이 세션의 파일 기록(10/21 수정 전)으로 복구됨. 10/21 13:58 빌드본(`frontend/dist`)과 규칙 단위로 대조해 글꼴 외에는 같음을 확인하고 `--sfg-serif`·나눔명조 불러오기를 빼고 `--sfg-font` 로(2026-10-21.03 내용 그대로), manual.css 는 빌드본 사본으로. 같은 방법으로 public 전체를 대조 — 매뉴얼 10개가 10/16 '쉬운 말' 개정 전 양식이거나 10/16 지시로 뺀 빈 '예전 프로그램과 달라진 점' 절이 다시 생긴 옛 버전이라 빌드본으로 되돌림(10/23 이후 고친 2개·이번에 만든 화면은 그대로). 화면 코드: 빌드본 한글 문구 대조 결과 빠진 것 없음(차이 2곳은 10/23 의도 수정). 백엔드: 10/14~10/26 이력에 적힌 파일·함수 이름이 모두 있음. 로그인 화면 캡처로 고딕 확인.
  [SQL 보기] 확인 중 발견: 화면 구분 헤더 `X-Screen-Id` 에 메뉴 ID 를 그대로 넣어, 메뉴 ID 가 한글인 화면(m_인건비관리·m_직원현황 등)에서는 브라우저가 요청 자체를 거절(헤더에 한글 불가) → 아이디 CC·CCSFG 계정은 그 화면 조회가 모두 실패하고 SQL 도 기록 안 됨. 헤더를 인코딩해 보내고 서버가 되돌리게 고침. 메모리 세션으로 점검(로그인·저장 없음, SFGTEST 조회 1건): CCSFG·CC 는 한글·영문 메뉴 모두 조회 200 + SQL 보기 기록 1건, CC2 는 403(주인 계정 아님) 확인.

### [2026-10-28.01] [CCSFG] 인건비 관리 2단계 (인건비 등록 — 책정 급여 고치기·엑셀 등록)
- **파일**: `backend/suser_work/suser_salary_analysis_db.py`(탭 salary, `excel_names`·`save_salary`), `backend/suser_work/suser_salary_analysis_router.py`(POST `/salary/excel-check`·`/salary/save`, 본사 공통 저장 범위 `_hq_scope`), `frontend/src/SuserSalaryAnalysis.jsx`, `docs/tools/perfaudit.py`(탭 값), 매뉴얼 `frontend/public/manual/screens/m_인건비관리.html`·`index.html`
- **내용**: PB w_suser_salary_analysis tabpage_5 (d_suser_salary_cret · d_suser_salary_excel_form). 월(dp_5) 조회 → 책정급여·비고 입력(PB editchanged flag 'M'), 비고 더블클릭 일괄(PB doubleclicked), 사번·이름 거르기(PB sle_1·sle_2). [엑셀등록]: A 사번·B 책정급여(2행부터) → 사번 확인(SUSER (H_ID, IF_ID) 인덱스, PB Ds_suser) → 다시 조회한 표에 채움(있으면 수정 M, 없으면 신규 N, 비고 'excel 입력', 바뀐 줄만 — PB filter flag in M/N/F) → [저장]. 저장: 새 줄 INSERT(s/shop 'ALL', sus_no 100, live_yn 'Y', sus_stt_amt = sus_amt, 나머지 금액 0, cret), 엑셀 줄 UPDATE(같은 금액 규칙·mod), 화면 입력 줄 UPDATE(책정급여·비고·mod). PB 처럼 신규·삭제 버튼 없음(603), [도움말] PB pb_5 문구 요약. 웹 보강: 화면 입력 줄에도 mod 기록, 새 줄인데 그 달 줄이 이미 있으면(재직 조건으로 표에 안 보이던 사람) 고침(PB 는 키 중복 오류), 사번 10·비고 200 바이트(sys.columns)·금액 decimal(12,2) 검사, 매장 계정 저장 403. 점검: writecheck 정상(SUSER_SALARY Seek·Insert·Update, SUSER Seek), 막는 경로 3종(없는 사번·금액 형식·사번 길이), perfaudit 인건비 등록 조회 문제 없음, 가짜 행 렌더 캡처 확인.

## 2026-10-27

### [2026-10-27.04] [CCSFG] 인건비 관리 1단계 (인건비 분석·일별 급여·파견 내역 조회, 인건비 제외 직원 등록)
- **파일**: `backend/suser_work/suser_salary_analysis_db.py`·`suser_salary_analysis_router.py`(GET `/api/suser-salary-analysis/tab`, POST `/except/save`), `backend/suser_work/__init__.py`, `frontend/src/SuserSalaryAnalysis.jsx`, `frontend/src/Mdi.jsx`(PAGE_MAP `m_인건비관리`), `frontend/src/pbdw/PbReport.jsx`(PbGrid `edit.onDblClick` — 체크·목록 칸 더블클릭), `docs/tools/perfaudit.py`(탭 값), 매뉴얼 `frontend/public/manual/screens/m_인건비관리.html`·`index.html`
- **내용**: PB w_suser_salary_analysis (메뉴 #115). 탭: 인건비 분석(d_suser_salary_main, 기간)·일별 급여 내역(d_suser_salary_day_rtv, 월)·파견 내역(d_suw_move_rtv, 월 + 이동 매장 이름 거르기)·인건비 제외 직원(d_common_suser_except_cret, COMMON 'SALARY_EXCEPT_SUSER' 등록·수정·삭제, PB ue_new 기본값·cret/mod, 사용 칸 더블클릭 일괄). PB 의 '추가 비용 내역' 탭은 PB 에서 enabled=false 라 넣지 않음, '인건비 등록'(엑셀)은 2단계. 웹 보강: 사번 필수·중복 안내·칸 한도(sys.columns CMN_ID 20·CMN_NM 50·MEMO 200), 매장 계정 저장 403. **부하**: d_suser_salary_main 하위 쿼리(매출·전일 매출·급여·추가 비용·일용직·파견)가 본사 조건 없이 날짜만으로 STT_BSN_MST·SUSER_WORK·INTERFACE_DATA 를 읽던 것(전 본사 훑음) → OVERRIDE_SQL 로 같은 본사·브랜드·매장 조건 추가(바깥 SHOP 과 같은 범위·같은 키 조인이라 결과 동일), 브랜드가 비면 브랜드별로 나눠 조회. 점검: perfaudit 6 SQL 중 HALF-SEEK 2(인건비 분석 SUSER_WORK [H_ID,S_ID] — 파견은 다른 매장 직원이라 매장으로 줄일 수 없음 · 일별 급여 SUSER 6만 행, 예상 비용 1.63·0.42), writecheck 저장 정상(COMMON DELETE·INSERT·UPDATE 키 Seek)·막는 경로 4종, 4탭 가짜 행 렌더 캡처 확인.

### [2026-10-27.03] [CCSFG] 근태 일정 등록 2단계 (월별 코드·메모·근무표 생성·삭제, 근태 자료 수신, ERP 전송)
- **파일**: `backend/suser_work/suw_cret_db.py`(save_month·save_month_memo·make_month·delete_month_person·receive_caps·erp_send, 월별 조회에 코드 목록), `backend/suser_work/suw_cret_router.py`(POST `/month/save`·`/month/memo`·`/month/make`·`/month/delete`·`/receive`·`/erp`), `backend/common_db.py`(`exec_long_sp` — 긴 SP 실행 공용, 일용직 관리 근태 자료 수신도 이것으로), `backend/business/bsn_freeform_db.py`(`close_do` 에 kind 'SUW'), `frontend/src/SuwCret.jsx`, `frontend/src/pbdw/PbReport.jsx`(PbGrid `onCellClick`, 계산식 배경·글자색 — 칸 배경이 있으면 흰 글자도 보임), 매뉴얼 `frontend/public/manual/screens/m_suw_cret.html`·`index.html`
- **내용**: PB w_suw_cret 2단계 (사용자 결정: 외부 연동 두 버튼 모두 넣기). 월별: rb_5 근태코드 등록(코드 고르고 칸 누르면 찍기·같은 코드면 지우기 → [저장], 근태 관리자만 PB 문구, 줄 없으면 근무 줄 만들고 코드·근무 시각·메모·mod), rb_4 메모 등록(바로 저장, PB 그대로 권한·수정자 없음), [신규] 월간 근무표(wf_suw_auto_cret: 스케줄 없는 직원 기본 스케줄 + 직원×날짜 근무 줄, 매장 필수), [삭제] 고른 직원 그 달(출근 기록 있으면 막음 PB 문구). 일자별: [근태 자료 수신](A·P·H, SHINHWA·CC18005, SP_SHINHWA_MANUAL_SUSER_WORK_BY_CAPS)·[ERP 전송](A·P·H·근태 관리자, SHINHWA, SP_SHINHWA_MANUAL_SUSER_WORK_UP + 근태 마감 f_bsn_close 'F','SUW') — PB 처럼 ERP 연동 본사(erp_if_yn)일 때만 보임. PB 는 근무 줄이 없을 때 예전 표 emp_skd·employee 에도 넣었는데 센터 DB 에 그 표가 없어 웹은 suser_work 만. 점검: writecheck 6함수 정상 종료(SUSER_WORK·SUSER_SCHEDULE·SYS_NUMBER·BS_BSN_CLOSE Seek/Insert/Update/Delete, 근태 코드 표는 같은 값 조건을 더해 Seek), 근태 자료 수신 SP 는 SP 안에서 SHOP·SUSER_WORK 를 훑음(PB 원본 SP), **ERP 전송 SP 는 계획을 만들 때 ERP 연결 서버(SH_DUZON) 접속이 '로그인 제한 시간 만료'로 실패** — ERP 서버 연결 확인 필요. 막는 경로 8종(가짜 연결), 월별 표 색·칸 누르기 렌더 캡처 확인.

### [2026-10-27.02] [CCSFG] 지워진 파일 되살리기 (2026-10-26 16:10 무렵 추적하지 않던 새 파일 전부 삭제됨)
- **원인**: 작업 폴더에서 git 에 올리지 않은(untracked) 파일이 한꺼번에 지워지고(휴지통 없음 — `git clean` 류), 기존 파일 수정분은 모두 스테이징 상태로 바뀜. 이 세션의 명령에는 삭제가 없었다.
- **되살림**: ① Claude Code 파일 기록(file-history) 마지막 백업 165개 ② 빌드 결과물 `frontend/dist`(10/21) 아이콘 2개·매뉴얼 화면 7개(뒤 수정 2건 다시 적용) ③ 대화 기록 재생(격리 폴더에서 쓰기 동작만 다시 적용, 실제와 비교 검증) 32개 — 라우터 8·DB 3(`bsn_gap_analisys`·`bsn_gd_pcost_cret_router`·`bsn_mst_shop_term_anls`·`bsn_mst_stbmr_router`·`bsn_mst_term_avg_rpt_router`·`customer_pnt_rtv`·`customer_tick_rtv`·`stt_bsn_mst_shop_day_router`), 화면 5(`BsnGdPcostCret`·`CustomerPntRtv`·`CustomerTickRtv`·`ExpenseEntryDayRtv`·`ExpenseEntryIdRtv`), `ccsfgMenuMap.js`(기록에 남은 파일 출력으로 대조·보정), `mask_router.py`, `dev_history_data.py`, `docs/ccsfg-dev-backlog.md`, `db_scripts/ccsfg_menu.sql`(빠진 메뉴 21줄을 10/21 빌드 메뉴 목록으로 채움, 번호는 이웃 번호로), 매뉴얼 화면 7, `docs/tools/plancheck.py`·`gen_dev_status.py`, 로그인 배경 그림 ④ 도구로 다시 만듦: PB 양식 srd 163개(코드·기록에 나온 이름 전부)+`srd_bundle.py`, `pb_srd_list.txt`, `menu-status.json`(메뉴 184·사용 가능 90·사용법 42 — 삭제 전과 같음), `docs/perf-audit.md`
- **확인**: 백엔드 import 정상(라우트 188), 프런트 Mdi 묶음 문법 정상, 프런트가 부르는 API 549개 모두 백엔드에 있음, 코드가 쓰는 PB 양식 전부 읽힘, 조회 API 834개 실행 계획 전수 점검 오류 0.
- **주의**: ③ 재생으로 되살린 파일은 일부 마지막 수정이 빠졌을 수 있다(특히 문서). 화면 확인 중 이상이 보이면 알려 주면 대화 기록에서 다시 맞춘다. 같은 일이 없도록 로컬 커밋(또는 폴더 백업)을 권장.

### [2026-10-27.01] [CCSFG] 전체 조회 쿼리 검토 — 느린 조회·Lock 개선, 금액 오류 바로잡음
- **파일**: `backend/analysis/dead_stock_db.py`, `crm/customer_visit_db.py`, `bsnManagement/sssg_analysis_db.py`, `bsnManagement/shop_benchmark_db.py`, `analysis/discount_effect_db.py`, `analysis/shop_positioning_db.py`, `analysis/shop_pnl_sim_db.py`, `business/bsn_dst_term_db.py`, `expense/expense_entry_cret_db.py`, `business/customer_cret_rtv_db.py`(OVERRIDE_SQL), `dashboard_db.py`, `bsnManagement/store_audit_db.py`, `common_db.py`(`ym_bounds` 신규), `label_print/barcode_rule_db.py`·`master_data/goods_add_fct_cret_db.py`(NOLOCK), `master_data/accdt_snapshot_db.py`·`shop_cfg/cfg_accdt_db.py`·`business/bsn_dst_term_db.py`(WHERE 의 `ISNULL(col,'')<>''` → `col IS NOT NULL AND col <> ''`), `db_scripts/ccsfg_perf_index.sql`(인덱스 6·7 추가 요청)
- **내용**: 조회 API 전수 점검(docs/tools/perfaudit.py) 문제 SQL 31 → 19(나머지는 브랜드 목록 화면 본래 동작·인덱스 필요·PB 원본 구조). 고친 것: 악성 재고(기간을 서버 식 DATEADD(?) 로 넘겨 3,230만 행 STT_BSN_GD 를 상품 순으로 브랜드 전체 훑음 → 날짜 값), 고객 방문 분석(매장 '전체' 매장 목록 IN, 이력을 고객별로 줄인 뒤 고객 표 조인, 매장·일자 집계는 등급 거를 때만 고객 표), SSSG·점포 벤치마크(브랜드별로 나눠 매장 목록 IN), 할인 분석 주문할인(할인 표에도 매장·기간 조건), 포지셔닝·손익 시뮬레이터(매장 CASE → 매장 목록, `CONVERT(VARCHAR(6), bsn_dt,112)=?` → 날짜 범위), 경비 내역 목록(매장 목록 IN), 가입 고객 분석 매장별(가입일 함수 제거). **바로잡음(금액 오류)**: SSSG 가 기간을 SB_DT(마감 시각)로 걸러 종료일 매출이 빠지고 자정 넘은 마감은 다음 날로 잡힘 → BSN_DT. SSSG·점포 벤치마크·할인 효과 매장별·대시보드 전일 대비 매장·점검 현황·가입 고객 분석 매장별: SHOP(또는 고객) 조인에 브랜드 조건이 없어 같은 매장 ID 를 쓰는 다른 브랜드가 있으면 금액·건수가 두 번 잡힘 → 브랜드까지 조인. NOLOCK 누락 2곳(ID_ENV 존재 확인·goods_special 갱신의 goods 읽기). 인덱스 요청: BSN_CS_TICK(H_ID, CS_ID, BSN_DT)·SUSER_SALARY(H_ID, SUS_DT, SUS_NO, SUSER_ID) — 사용자 실행. 그대로 둔 것: 고객 포인트 소멸(PB 원본 SQL 구조 — 고치려면 데이터로 결과 비교 필요), 쿠폰 대상 미리보기(브랜드 고객 전체 조건 검색이 본래 동작).

## 2026-10-26

### [2026-10-26.10] [CCSFG] 근태 일정 등록 신규 (1단계 — 조회 4탭 + 일자별 근태 등록 저장)
- **파일**: `backend/suser_work/suw_cret_db.py`·`suw_cret_router.py`(신규, `suser_work/__init__.py` 등록 — GET `/api/suw-cret/tab`, POST `/day/save`), `backend/business/bsn_freeform_db.py`(close_check 에 kind 'SUW' 추가 · 영업일보 '근태 현황' 코드 이름을 공용 `suws_dt_dddw` 로), `frontend/src/SuwCret.jsx`(신규), `frontend/src/Mdi.jsx`(PAGE_MAP m_suw_cret), `backend/pbdw/srd/`(d_suw_day_cret·d_suw_day_cret_new·d_suw_style_rtv·d_suws_cnt_rtv_cross·d_suws_dddw_rtv·d_suser_minor_dddw_rtv + 묶음 재생성), `docs/tools/perfaudit.py`(VARIANTS), 매뉴얼 `frontend/public/manual/screens/m_suw_cret.html`(신규)·`index.html`
- **내용**: PB w_suw_cret 탭 4개. 일자별 근태 등록: 양식은 본사 erp_if_yn(PB sct.erp_if_yn = Headquarters) 로 d_suw_day_cret / _new, 조회 뒤 PB 처리(cal_work_tot_cnt, 빈 코드 → S00014·S00015), 거르기(전체·근무자·비근무·계정 분류). 저장(PB ue_save): 미래 일자·매장 필수·비관리자 마감(f_bsn_close 'C','SUW') 막음, 매장 이동(D) 코드면 이동 매장 필수, 새 줄 INSERT(suw_no 1)·ERP 양식 UPDATE(코드·지각·이동 매장)·_new 양식 UPDATE(+ 시각·근무 분, 시간 수정 불가 코드면 시각 변경 막음, 퇴근<출근 +1일), 보이는 줄 전부 저장(PB). 월별(d_suw_cret)·계정유형별(d_suw_style_rtv) PbGrid, 직원별 근태횟수 교차표 → `pbdw_db.crosstab` + DataGrid. 2단계: 월별 코드·메모 입력, 근무표 생성(wf_suw_auto_cret)·삭제, 근태 자료 수신·ERP 전송(SP). 점검: pbdw_check 5개 Seek(교차표 칸 수 차이는 이름으로 읽음), writecheck 3경로(INSERT·ERP UPDATE·_new UPDATE) Clustered Index Seek/Insert/Update, 막는 경로 7종(가짜 연결), perfaudit 11 SQL 문제 0.

### [2026-10-26.09] [CCSFG] 일용직 관리 2단계 (명단 추가·출금/이체 저장·입금 정산·엑셀·근태 자료 수신)
- **파일**: `backend/suser_work/sua_cret_db.py`(save_dps·save_anum·settle·save_arbeit·save_excel·receive_work), `backend/suser_work/sua_cret_router.py`(POST `/dps/save`·`/anum/save`·`/anum/settle`·`/arbeit/save`·`/excel/save`·`/receive`), `backend/common_shop_db.py`·`backend/main.py`(세션 suw_admin_yn), `frontend/src/SuaCret.jsx`, `frontend/src/pbdw/PbReport.jsx`(PbGrid edit: options·check·date·time·when), 매뉴얼 `frontend/public/manual/screens/m_sua_cret.html`·`index.html`
- **내용**: PB w_sua_cret 2단계. 일자별 명단 [신규](PB ue_new tabpage_6: dp_1 날짜 다시 조회 → 일용직 고르기 → suw_no 999, 계좌·은행·예금주 다 있으면 출금 형태 Y 아니면 H, 근태 관리자 아니면 오늘만)·저장(근무 형태·결제 구분·금액 필수, 출근≤퇴근 PB 문구)·삭제(새 줄만). 출금 확인 저장(형태 필수, 확인이면 출금일 필수·과거 금지, 확인→요청 Y), 출금 형태 '전체'에서만. 이체 확인 저장(내용·요청·진행·완료·통장 번호). [입금 정산](pb_6: 출금일 통장 거래와 내용·금액 1:1 → 같은 내용 합계 순, 웹 보강: 한 거래를 거듭 쓰지 않음, 건수 확인 후 저장). [엑셀 다운로드](pb_2 그대로 6칸, 보이는 줄). [엑셀 업로드](ue_excel A~M, 근무일자=기간 시작일, 매장명으로 매장, 없는 일용직 W+5자리). [근태 자료 수신](SP, SHINHWA·CC18005 만, 600초 — PB 의 소스 내 관리자 접속 대신 평소 연결; 이 탭은 일자 하나라 그 날짜로). 점검: writecheck 6종 Clustered Index Seek/Insert/Update, 막는 경로 14종(가짜 연결), 입력 칸 렌더 캡처 확인.

### [2026-10-26.08] [CCSFG] 일용직 관리 신규 (1단계 — 조회 7탭 + 일용직 등록 저장)
- **파일**: `backend/suser_work/sua_cret_db.py`·`sua_cret_router.py`(신규, `suser_work/__init__.py` 등록 — GET `/api/sua-cret/tab`·`/minor`, POST `/reg/save`), `frontend/src/SuaCret.jsx`(신규), `frontend/src/Mdi.jsx`(PAGE_MAP m_sua_cret), `backend/pbdw/srd/`(d_sua_* 6개 + d_suser_minor_dddw_list), `docs/tools/perfaudit.py`(글자 tab 인자는 VARIANTS 로), 매뉴얼 `frontend/public/manual/screens/m_sua_cret.html`(신규)·`index.html`
- **내용**: PB w_sua_cret 탭 7개(일용직 등록·일자별 명단·근태 확인·출금 확인·이체 확인·기간별 내역·근무 내역 등록) 조회 + PB ue_filter. 출금·이체 확인 탭은 PB open 처럼 ccu_st A·P·H(+CC)만(서버 403). 일용직 등록 저장: 신규(매장 필수)·저장(이름·근무구분 필수 PB 문구, 이름·예금주 trim, ID 'A'+5자리 자동, cret·sua_fm_dt / mod)·삭제(새 줄만, PB 603). 칸 한도 sys.columns. 개인정보: 등록 탭은 입력용이라 원래 값(계정 범위 안), 엑셀은 주민번호·전화·주소 가림(excelMask), 다른 탭은 서버에서 가림. 2단계: 일자별 명단 추가(w_suser_arbeit_list_pop)·저장, 근태 자료 수신(SP_SHINHWA_MANUAL_SUSER_WORK_BY_CAPS_SUA — PB 소스에 접속 비밀번호가 적혀 있어 그 방식은 쓰지 않음), 출금·이체 확인 저장, 입금 정산, 엑셀 다운로드·업로드. 점검: writecheck save_reg 정상 종료(SUSER_ARBEIT Seek·Insert·Update), 막는 경로 8종, pbdw_check 6개·perfaudit 7종 문제 0(SUSER_WORK 500만 행 Seek).

### [2026-10-26.07] [CCSFG] 일용직 근태조회 신규 (조회 전용)
- **파일**: `backend/expense/expense_entry_rtv_db.py`(`fetch_suw_day`), `backend/expense/expense_entry_rtv_router.py`(GET `/api/expense-entry-rtv/suw-day`), `frontend/src/SuwExpenseRtv.jsx`(신규), `frontend/src/Mdi.jsx`(PAGE_MAP m_suw_expense_cret), `backend/pbdw/srd/d_suw_expense_entry_day.srd`, 매뉴얼 `frontend/public/manual/screens/m_suw_expense_cret.html`(신규)·`index.html`
- **내용**: PB w_suw_expense_cret — 보이는 탭 '일자별 일용 근태 조회'(d_suw_expense_entry_day) PbGrid. 브랜드 필수(f_msg 402), 정상 Y·취소 N·전체 A, 기간 ddlb_term. 탭2 '월별 근태 등록'은 PB 숨김, 저장·신규는 PB 가 막아 둠(604·601) → 조회 전용. 일용직 전화·주민번호 꼴 가림(입출금 분석과 같은 `_mask_row`). 점검: pbdw_check 칸 수·Seek, perfaudit 문제 0(EXPENSE_ENTRY Seek).

### [2026-10-26.06] [CCSFG] 매장별 입출금 분석 신규 (1단계 — 조회 5탭·예금주 파일·내역 인쇄)
- **파일**: `backend/expense/expense_entry_rtv_db.py`(`fetch_shop`·`SHOP_DW`, 가림 `_mask_row` 로 묶음), `backend/expense/expense_entry_rtv_router.py`(GET `/api/expense-entry-rtv/shop?kind=`), `frontend/src/ExpenseEntryShopRtv.jsx`(신규), `frontend/src/Mdi.jsx`(PAGE_MAP m_expense_entry_shop_rtv), `backend/pbdw/srd/`(8개 양식 복사·srd_bundle), `docs/tools/perfaudit.py`(VARIANTS), 매뉴얼 `frontend/public/manual/screens/m_expense_entry_shop_rtv.html`(신규)·`index.html`
- **내용**: PB w_expense_entry_shop_rtv — 탭 계정별·일자별·매장별 세부 내역·결제내역·미등록 통장 내역(매장 → 일자 → 세부). 본사만 필수(PB), 브랜드가 비면 브랜드별로 나눠, 매장 'ALL' 은 매장 목록 IN. 세부 내역 '결제예정' 체크 시 기간 = 예정 시작 2개월 전 ~ 예정 끝 달 말일(PB ue_retrieve), 거르기는 PB ue_filter_all 그대로(결제구분·결제여부·CFM·기안전표·통장 매칭, '!' 제외 검색). [예금주 파일생성] 보이는 줄 → 엑셀, [내역 인쇄] 고른 줄부터 인쇄 양식(d_expense_entry_shop_dtl_rtv_print). 일용직 전화·주민번호 꼴 가림(#101 과 같은 처리). 저장(정산 확인·통장매칭 정산·전표생성 — 기안 #42 표에 씀)은 2단계. 점검: pbdw_check 8개 칸 수·Seek, perfaudit 7종 문제 0(EXPENSE_ENTRY·BANK_ENTRY Seek), 인쇄 양식 2배 캡처.

### [2026-10-26.05] [CCSFG] 고객 기본 설정 신규 — '포인트 원인' 등록·수정·삭제
- **파일**: `backend/business/customer_base_mng_db.py`·`customer_base_mng_router.py`(신규, `business/__init__.py` 등록, GET `/api/customer-base-mng/list`·POST `/save`), `frontend/src/CustomerBaseMng.jsx`(신규), `frontend/src/Mdi.jsx`(PAGE_MAP m_customer_base_mng), `backend/pbdw/srd/d_customer_use_style_cret.srd`, 매뉴얼 `frontend/public/manual/screens/m_customer_base_mng.html`(신규)·`index.html`
- **내용**: PB w_customer_base_mng — 보이는 탭 '포인트 원인'(d_customer_use_style_cret, CUSTOMER_USE_STYLE 키 h·s·shop·csus_id). 신규(s·shop 'ALL', live 'Y', 유형 'A'), 저장(명칭 필수 PB 문구, ID 비면 'S'+5자리 자동, cret/mod), 삭제(확인 후 바로). 바로잡음: PB 는 자동 ID 최댓값을 고른 브랜드·매장에서 찾지만 새 줄은 ALL·ALL 에 들어가 번호가 겹칠 수 있음 → (h, ALL, ALL) 에서 찾음. 저장된 줄의 ID(키) 수정은 막음(PB 는 허용, 고객 이벤트 내역이 이 ID 로 이어짐). 칸 한도 sys.columns(ID 10·명칭 50·Memo 200·smallint). 점검: writecheck save 정상 종료(SELECT·INSERT·UPDATE·DELETE 모두 키 Seek), 막는 경로 6종, perfaudit 문제 0(11행 표).

### [2026-10-26.04] [CCSFG] 매장별 분석_본사용 — '매장별 시간대 매출' 탭 복원 + 공용 교차표 값 여러 개
- **파일**: `backend/bsnManagement/bsn_mst_shop_term_db.py`(`fetch_shop_tm`), `backend/bsnManagement/bsn_mst_shop_term_router.py`(GET `/shop-tm`, 계정 범위 검사), `backend/pbdw/pbdw_db.py`(`crosstab` value 목록 지원 — 한 값 동작은 그대로), `backend/pbdw/srd/`(d_bsn_mst_shop_tm_term·_day 복사·srd_bundle), `frontend/src/BsnMstShopTerm.jsx`(PB 3번째 탭 자리, 탭 번호 → 탭 키), 매뉴얼 `frontend/public/manual/screens/m_bsn_mst_shop_term.html`(신규)·`index.html`
- **내용**: docs/ccsfg-compare-bsn.md #17. PB w_bsn_mst_shop_term tabpage_3 — 결제시간 STS(기본)/주문시간 STO, 기간합계(d_bsn_mst_shop_tm_term, 기본)/일자별(_day). 교차표(열 = 시간대 분류 tmmr_nm, 값 10개 매출금액·빌수·객수·취소건수·결제금액·현금·카드·기타·취소금액·할인금액 + 행 합계 crosstabsum)를 칸 이름으로 읽어 펼침. 브랜드가 비면 브랜드별로 나눠 조회(STT_BSN_TM 매장 Seek). 점검: perfaudit 문제 0(STT_BSN_TM 1,442만 행 키 5개 Seek).

### [2026-10-26.03] [CCSFG] 결제 분석 보정 — 탭 이름 PB 로, 현금영수증 조회 탭, 일별 분석 포인트 칸
- **파일**: `backend/business/stt_bsn_crg_db.py`(`fetch_crg_day` 포인트 P·기타, `fetch_cash_rct`), `backend/business/stt_bsn_crg_router.py`(GET `/cash-rct`, 계정 범위 검사), `backend/pbdw/srd/`(d_bsn_crg_cash_rct_rtv·d_stt_bsn_crg_day 복사), `frontend/src/SttBsnCrg.jsx`, 매뉴얼 `frontend/public/manual/screens/m_stt_bsn_crg.html`(신규)·`index.html`
- **내용**: docs/ccsfg-compare-bsn.md #15. 탭 이름 '결제별 합산 분석' → '기간 분석', '결제별 일자 분석' → '일별 분석'(PB). 일별 분석은 PB d_stt_bsn_crg_day 처럼 포인트(P) 금액·횟수, 온라인(O)은 기타에 포함(전에는 온라인 칸이 따로 있고 포인트가 기타에 섞였음). '현금영수증 조회' = d_bsn_crg_cash_rct_rtv PbGrid(브랜드 필수, PB f_msg(402)), 식별번호는 mask_tel 로 가림(고객 화면 cs_cash_rct_nb 와 같은 규칙). webCC 추가 탭(면과세·판매유형별)은 PB 탭 뒤에 그대로. 점검: perfaudit 문제 0(BSN_CRG 5,381만 행·STT_BSN_CRG Seek).

### [2026-10-26.02] [CCSFG] 상품 분석 보정 — ABC 분석·일자별 분류 분석 탭, PB 칸, 시간대 상품명 기준
- **파일**: `backend/business/stt_bsn_gd_db.py`(`fetch_tab_abc`·`fetch_tab_cross`, 탭1·매장별 SQL 상품 정보 칸, 시간대 goods 조건), `backend/business/stt_bsn_gd_router.py`(GET `/tab-abc`·`/tab-cross`), `backend/pbdw/pbdw_db.py`(`crosstab` 공용 펼치기 신규), `backend/pbdw/srd/`(d_stt_bsn_gd* 10개 복사·srd_bundle), `frontend/src/SttBsnGd.jsx`, 매뉴얼 `frontend/public/manual/screens/m_stt_bsn_gd.html`(신규)·`index.html`
- **내용**: docs/ccsfg-compare-bsn.md #5. PB w_stt_bsn_gd 탭 순서로 재배치(웹 전용 세트상품 분석은 맨 끝, 탭 번호 비교 → 탭 키). '상품 ABC 분석' = d_stt_bsn_gd_abc_tp1 PbGrid 그대로(A·B 기준 70·90, 등급 식 cumulativeSum·dec(A)·dec(B)), '일자별 분류 분석' = d_stt_bsn_gdmr_day_cross(_shop) 교차표를 칸 이름으로 읽어 펼침(일자별·합계). 상품 탭·매장별 탭에 대표상품명·그룹상품명·분류1~4·분류ID, 분류 탭 대·중분류 ID. 시간대 탭 상품 이름 조건을 PB 처럼 shop.goods_report_st 로(웹은 dn_goods 였음). PB 시간대 '본사/매장 등록 상품' 라디오는 PB 양식이 그 인자를 쓰지 않아 결과에 영향이 없음 → 넣지 않음. 점검: perfaudit 상품 분석 API 11개 문제 0(STT_BSN_GD·BSN_GD Seek), ABC 등급 렌더링 캡처 확인.

### [2026-10-26.01] [CCSFG] 일 매출 상세 현황 보정 — PB 칸 추가
- **파일**: `backend/business/bsn_day_db.py`(`fetch_dtl_goods`·`fetch_dtl_discount`·`fetch_dtl_charge`), `frontend/src/BsnDtlDay.jsx`, `backend/pbdw/srd/`(d_bg_day·d_bc_day·d_bd_day 복사), 매뉴얼 `frontend/public/manual/screens/m_bsn_dtl_day.html`(신규)·`index.html`
- **내용**: docs/ccsfg-compare-bsn.md #2. PB d_bg_day 보이는 칸 — 할인 비율(dst_per)·전체 할인(bg_dst_yn)·고객ID·주문 순서·Memo·대표상품명·그룹상품명·분류1~4(goods), d_bc_day — 매입사 ID·입금내역(bc_otd_nm)·Memo, d_bd_day — 고객ID. 점검: perfaudit 3개 API 문제 0(BSN_GD·BSN_CRG·BSN_DST Seek, 칸 이름 컴파일 통과).

## 2026-10-23

### [2026-10-23.13] [CCSFG] 상품 이익률 분석 — 표준 원가 저장·정산 버튼 4개 + PbGrid 입력 칸·줄 고르기(공용)
- **파일**: `backend/business/bsn_gd_pcost_cret_db.py`(`save_pcost`·`apply_sales`·`apply_one`·`apply_recipe`), `backend/business/bsn_gd_pcost_cret_router.py`(POST `/pcost/save`·`/apply/sales`·`/apply/one`·`/apply/recipe`), `frontend/src/BsnGdPcostCret.jsx`, `frontend/src/pbdw/PbReport.jsx`(PbGrid `edit`·`onRowClick`·`selected` — 선택 prop, 기존 화면 영향 없음), `docs/tools/writecheck.py`(빈 인자 처리), `CLAUDE.md` §23, 매뉴얼 `m_bsn_gd_pcost_cret.html`·`index.html`
- **내용**: PB w_bsn_gd_pcost_cret tabpage_1 p_1~p_4 clicked SQL 그대로. p_1 GOODS.gd_pcost(키 h,s,매장,gd_id, 빈값 0, 수정자 없음), p_2 GOODS→STT_BSN_GD.sbg_pcost(분류 gdmj·gdmr — PB dw_gd_ts, 화면에 중·소분류 선택 추가·기존 /api/stt_bsn_gd/goods-major·minor 재사용), p_3 고른 줄 원가, p_4 레시피(GOODS_BOM·GOODS_BOM_ENTRY·SO_GOODS) 원가. PB 는 매장 '전체'면 매장 조건이 'ALL' 이 되어 바뀌는 매출이 없음 → p_2~p_4 는 매장 필수 안내, 매장 CASE 는 'shop_id = 매장'으로(같은 뜻, STT_BSN_GD Seek), p_2 에 SHOP 키 조건 명시(같은 뜻). 원가 한도 STT_BSN_GD.SBG_PCOST decimal(10,2)(sys.columns). 권한은 PB 처럼 별도 없음(계정 범위만). 점검: writecheck 4함수 정상 종료(모든 표 Seek·Update), 막는 경로 5종, 고배율 렌더링 캡처로 입력 칸·줄 강조·원가 합계 재계산 확인.

### [2026-10-23.12] [CCSFG] 통장거래 현황 저장 — 거래 고치기·매장별 통장 등록·거래내역 계정분류 창
- **파일**: `backend/business/shop_bankbook_rtv_db.py`(`save_list`·`fetch_book`·`save_book`·`fetch_match`·`fetch_minor`·`fetch_minor_list`·`save_match`·`save_minor`), `backend/business/shop_bankbook_rtv_router.py`(GET `/book`·`/match`·`/minor`·`/minor/list`, POST `/list/save`·`/book/save`·`/match/save`·`/minor/save`), `backend/pbdw/srd/`(d_shop_bankbook_cret·d_shopbook_entry_cret_pop·d_shopbook_minor_cret_pop·d_shop_bankbook_minor_dddw_list 복사, srd_bundle 다시 생성), `frontend/src/ShopBankbookRtv.jsx`(탭1 PbGrid → 편집 DataGrid, 탭 '매장별 통장 등록', [거래내역 계정분류] 버튼), `frontend/src/BankbookMinorPop.jsx`(신규), `docs/tools/writecheck.py`(SHOP_BANKBOOK_MINOR 존재 확인 '있음'), 매뉴얼 `m_shop_bankbook_rtv.html`·`index.html`
- **내용**: PB w_shop_bankbook_rtv ue_save(탭1 d_bank_entry_cret · 탭5 d_shop_bankbook_cret, epse_admin_yn 만, cret/mod 기록)·ue_security(탭2·5 입출금 관리자만), 조상 창 ue_new·ue_delete 비어 있음 → 고치기만. 탭1 수정 칸 = tabsequence(be_nm·be_tr_nm·be_finish_id·be_finish_yn·be_epse_incl_yn), sb_group_nm 은 update 칸이 아니라 읽기 전용. 탭5 updatekeyinplace=yes → 원래 계좌번호로 찾아 바꾸고 같은 매장 중복 계좌번호는 막음, 체크 칸 더블클릭 일괄(PB doubleclicked), 거르기(PB dw_5 ue_filter, '매장정보 검색'은 PB 거르기에 없어 뺌). 팝업 w_shop_bankbook_minor_cret_pop: 신규(h, 'ALL', 'ALL', live 'Y')·저장, 번호는 IDENTITY(sys.columns), 검증 문구 PB ue_dw_validation 그대로, 삭제는 PB 스크립트 없음 → 없음. 팝업 저장은 PB 권한 검사가 없지만 본사 공통 표라 입출금 관리자만(웹 보강). 칸 한도 sys.columns. 점검: writecheck 4함수 정상 종료(BANK_ENTRY·SHOP_BANKBOOK·SHOP_BANKBOOK_ENTRY·SHOP_BANKBOOK_MINOR 키 Seek·Update·Insert), 막는 경로 14종, perfaudit 새 GET 4개 문제 0(팝업 표 2행 SCAN, 통장 421행).

### [2026-10-23.11] [CCSFG] 시재금 현황 '시재금 보유액' 탭 저장
- **파일**: `backend/business/shop_money_rtv_db.py`(`save_keep`), `backend/business/shop_money_rtv_router.py`(POST `/api/shop-money/keep/save`), `frontend/src/ShopMoneyRtv.jsx`(탭3 PbGrid → 고칠 수 있는 DataGrid·[저장]), `frontend/public/manual/screens/m_shop_money_rtv.html`, `frontend/public/manual/index.html`
- **내용**: PB w_shop_money_rtv tabpage_3 d_shop_money_cret — update 칸 shop_bs_amt 하나, 키 (h_id, s_id, shop_id), 수정자 기록 없음(PB 그대로). 권한 PB ue_save: ccu_st 'A'·'P' 또는 dpte_admin_yn 'Y'(CC 계정 통과) — 서버 403 + 화면 [저장] 버튼도 그 계정만. 순서 PB sort(sort_no·매장명), No 칸 고친 줄 '*'. 금액 한도 shop_bs_amt decimal(10,2)(sys.columns) → 99,999,999.99 넘으면 안내. 점검: writecheck save_keep 정상 종료(SHOP Clustered Index Seek·Update), 막는 경로(숫자 아님·한도 초과·키 없음) 가짜 연결로 확인.

### [2026-10-23.10] [CCSFG] 수도광열비 분석 '수도광열비 등록' 탭(저장)
- **파일**: `backend/business/main_expense_rtv_db.py`(`fetch_reg`·`fetch_accounts`·`save_reg`), `backend/business/main_expense_rtv_router.py`(GET `/reg`·`/reg/accounts`, POST `/reg/save`), `frontend/src/MainExpenseReg.jsx`(신규), `frontend/src/MainExpenseRtv.jsx`(탭 연결), `docs/tools/writecheck.py`(SHOP·EXPENSE 존재 확인은 '있음'으로 보고 INSERT 까지 점검), `frontend/public/manual/screens/m_main_expense_rtv.html`, `frontend/public/manual/index.html`
- **내용**: PB w_main_expense_rtv tabpage_2(d_main_expense_entry_cret · EXPENSE_ENTRY). 조회 = 수도광열비 구분 계정의 입출금(브랜드 필수, 매장 'ALL' 은 브랜드 매장 IN 으로 Seek). 고치는 칸 = 계정(d_main_expense_dddw_list)·메모·결제 유형·금액·업체명·사업자번호·은행명·계좌번호·예금주 — 바뀐 칸만 UPDATE(mod_*). [엑셀 등록] PB wf_excel_insert 그대로(매장ID·일자·계정명·업체명·금액·…·메모, 2행부터, 은행 3칸은 옮기지 않음, epse_st 'G'·crg 'X'·biz 'B'·dps 'N'·pos_id=로그인 ID), 매장·계정명 확인 문구 PB 그대로. 순번은 PB(브랜드 전체 음수 MAX−1)가 같은 매장·일자 키와 겹칠 수 있어 (매장, 일자) 안 최소 음수 −1 로. [삭제] 고른 줄 바로 DELETE. 입력 칸 바이트 한도(sys.columns: 메모 200, 업체명·은행·계좌·예금주 50, 사업자번호 15) 화면 maxBytes + 서버 check_varchar_bytes. 점검: perfaudit 문제 0(EXPENSE_ENTRY Seek), writecheck save_reg 정상 종료(UPDATE·INSERT·DELETE Seek), 막는 경로 7종 가짜 연결로 확인.

### [2026-10-23.09] [CCSFG] 메뉴 사용 조사 '미사용' 메뉴 67개 왼쪽 메뉴·매뉴얼에 '미사용' 표시
- **파일**: `frontend/src/ccsfgMenuMap.js`(`CCSFG_UNUSED_MENUS` 67개), `frontend/src/Mdi.jsx`(메뉴 항목 '미사용' 표시·툴팁), `frontend/src/mdi.css`(`.menu-item.unused`·`.menu-unused-badge`), `frontend/scripts/gen-manual-menu.mjs`(unused 읽어 menu-status.json 에 표시), `frontend/public/manual/index.html`(4장 상태 '미사용' 설명, 6장 이력)
- **내용**: 사용자 지시 — E:\_개발업무\신화\CCSFG\신화푸드_CubeCenter_메뉴사용조사_20261013.xlsx '메뉴 사용 조사' 시트 사용여부 = 미사용 67개(경영관리 3·수발주관리 23·수발주관리HQ 16·입출금관리 3·재고관리 16·재고관리HQ 6)를 (대메뉴, 메뉴명)으로 db_scripts/ccsfg_menu.sql 에 맞춤 — 184개 모두 짝지어짐, 미사용 67개 = SQL 의 '2차' 67개와 같음. 왼쪽 메뉴는 🔒 대신 '미사용' 표시(흐리게, 마우스 올리면 조사 안내), 화면이 있는 미사용 3개(기간별 재고 분석·재고조정/폐기 등록·재고조정 원인등록)도 '미사용'. DB(SYS_MENU)는 바꾸지 않음.

### [2026-10-23.08] [CCSFG] 매장별 실적분석 '인건비, 구매비 등록' 탭(저장) + 실적보고 기간 정정
- **파일**: `backend/business/bsn_mst_term_avg_rpt_db.py`(`fetch_info`·`save_info`), `backend/business/bsn_mst_term_avg_rpt_router.py`(GET `/info`, POST `/info/save`), `backend/pbdw/srd/d_bs_bsn_info_cret.srd`·`srd_bundle.py`(142개), `frontend/src/BsnInfoReg.jsx`(신규), `frontend/src/BsnMstTermAvgRpt.jsx`(기간 DateRangePicker·탭2·툴바 저장/삭제), `docs/tools/writecheck.py`(SHOP 존재 확인 = 1), `frontend/public/manual/screens/m_bsn_mst_term_avg_rpt.html`, `backend/dev_history_data.py`
- **내용**: PB tabpage_2 d_bs_bsn_info_cret — 조회(h,s,shop,기간, seek_shops), 고칠 수 있는 칸 bbi_so_amt·bbi_suw_amt·bbi_suw_cnt, 새 줄은 엑셀(A~F, 2행부터)로만, 저장 = 키(h,s,shop,bsn_dt) UPDATE(mod_*)/INSERT(live_yn 'Y', cret_*)/DELETE 한 트랜잭션, 브랜드 없으면 'N Line에 브랜드 ID를 입력하세요.'(PB 문구), 없는 매장·같은 키 새 줄 사전 거절, 숫자·정수·범위 검사, 줄마다 check_session_scope.
  writecheck: UPDATE·INSERT·DELETE·확인 SELECT 모두 BS_BSN_INFO/SHOP Clustered Index Seek·Insert, 함수 정상 종료. perfaudit /info 문제 SQL 0.
  실적보고 기간 정정: PB tab_1 selectionchanged — sct.h_id = SHINHWA 면 ddlb_term·em_to 보임 → 시작~끝(기본 이번 달 1일~오늘).
  사고: 점검 중 즉석 스크립트(값 인자 바인딩, SHOWPLAN ON)로 INSERT 1건을 보냈고 'No results' 로 중단 — autocommit 끔·commit 없음으로 반영 안 됐을 것. 사용자에게 확인 SQL 안내. 재발 방지: writecheck 만 사용(메모리), writecheck 정규식의 백스페이스 문자 문제 수정.

### [2026-10-23.07] [CCSFG] 영업 목표 분석 '목표 등록' 탭(저장 화면) + 엑셀 전환 기본 파일 이름
- **파일**: `backend/business/bsn_target_cret_db.py`(`fetch_reg`·`save_reg`·`fetch_reg_shops`), `backend/business/bsn_target_cret_router.py`(GET `/reg`·`/reg/shops`, POST `/reg/save`, 입출금 관리자만), `backend/pbdw/srd/d_bsn_target_excel*.srd`·`srd_bundle.py`(141개), `frontend/src/BsnTargetReg.jsx`(신규), `frontend/src/BsnTargetCret.jsx`(탭·툴바 저장/삭제), `frontend/src/excelName.js`(신규), `frontend/src/DataGrid.jsx`·`pbdw/PbReport.jsx`(기본 엑셀 이름), `frontend/public/manual/screens/m_bsn_target_cret.html`, `backend/dev_history_data.py`
- **내용**: 사용자 '진행해줘'(S 결과 없이 저장 화면 진행). PB tabpage_3: 조회 d_bsn_target_excel_cret(h,s,shop,연도 01~12, seek_shops), 저장 = 키(h,s,shop,'M',bt_no) UPDATE(mod_*)/INSERT(bt_st 'M', live_yn 'Y', cret_*)/DELETE 한 트랜잭션, 엑셀 등록 = wf_excel_insert_all 그대로(본사 전체 로드 후 0 아닌 칸만 덮고 없으면 새 줄, bt_etc_amt1·2 제외). 검증: 년월 YYYYMM, 금액 ≤ 9,999,999,999.99, 비율 ≤ 999.99, Memo check_varchar_bytes 200, 중복 새 줄 거절, 매장 ID 없음/여러 브랜드 거절, 줄마다 check_session_scope.
  writecheck: UPDATE·SELECT·INSERT·DELETE 모두 BSN_TARGET Clustered Index Seek/Insert, 함수 정상 종료(실행 없음). 막는 경로 5종(년월·비율 범위·숫자·Memo·매장 ID) 예외+rollback 확인. perfaudit bsn-target/reg 문제 SQL 0.
  엑셀 전환 기본 이름: 화면 머리 제목 + 선택 서브 탭 + 오늘 (예: 통장거래 현황-계좌별 잔액 내역 2026-10-23.xlsx) — DataGrid 는 excelName 미지정('export')일 때만.

### [2026-10-23.06] [CCSFG] 모든 리포트 오른쪽 버튼 [엑셀 전환] + 고객관리 엑셀 개인정보 가림
- **파일**: `frontend/src/pbdw/PbReport.jsx`(PbGrid = PbGridTable + 오른쪽 버튼 메뉴, PbReport 메뉴 [엑셀 전환]·[인쇄], CC [SQL 보기]), `frontend/src/pbdw/pbPrint.js`(`htmlTableToExcel`), `frontend/src/excelMask.js`(신규), `frontend/src/DataGrid.jsx`(`excelMask` prop), `backend/mask_utils.py`(`mask_rows_for_export`), `backend/mask_router.py`(신규 POST `/api/mask/export-rows`), `backend/main.py`, 고객 화면 `CustomerCretRtv`·`CustomerShopRtv`·`CustomerUseStyleRtv`·`CustomerMngRtv`·`CustomerShopPntRtv`·`CustomerPickRtv`·`CustomerShopTickRtv`·`CustomerCret`·`SmsSend`.jsx(excelMask), `frontend/public/manual/index.html`(3.3·3.4·6장)
- **내용**: 사용자 지시 — 전체 리포트 화면 우클릭 시 일 매출 현황과 같은 메뉴로 엑셀 저장, 고객관리는 개인정보 '*' 마스킹 후 엑셀. PbGrid 엑셀은 renderToStaticMarkup 으로 같은 표(줄 버튼 칸 제외)를 그려 table_to_sheet. 고객 화면은 행을 서버로 보내 mask_customer_cols 규칙(+화면별 extra: trans_nm·callname·callphone)으로 가린 뒤 내보냄, '*' 든 값은 다시 가리지 않음, 실패 시 내보내기 중단. 마스킹 API 는 로그인 필수(401 확인)·DB 안 씀·10만 줄 상한.
  CCSFG 메뉴 화면 전수: DataGrid/PbGrid/PbReport 없이 직접 그린 화면은 월별 분석(달력)뿐이며 자체 엑셀 메뉴 있음. 화면 내 기존 가리기 함수(CustomerCret·SmsSend)와 서버 규칙 차이는 보고만.

### [2026-10-23.05] [CCSFG] 매출분석 > 일 매출 현황 (#1 보정) — PB 칸 39개 추가·합계 PB 와 같게
- **파일**: `backend/business/bsn_day_db.py`(fetch_day_bsn SELECT 에 PB 칸 추가, 기존 칸은 모바일 DayBsnRtvMobile 용으로 유지), `backend/pbdw/srd/d_bm_day.srd`·`srd_bundle.py`(대조용), `frontend/src/DayBsnRtv.jsx`(COLUMNS = PB d_bm_day 66칸 순서·제목·코드표, cancelField 끔 + rowClassName 취소 표시, LIVE_SUM footerValue), `frontend/public/manual/screens/m_54.html`(신규), `backend/dev_history_data.py`
- **내용**: docs/ccsfg-compare-bsn.md 1번. 추가: 공급가액·면세액·절사·결제 금액·현/영·봉사료·취소 원인(del_pps 하위 쿼리 PB 그대로)·테이블 분류·VAT·테이블 사용중·결제 완료·고객 ID/카드·이전 테이블·변동 원인·판매/결제 담당·주문 POS·전/분리 번호·후불 상태/일·연령대·유형·전송 여부/일자·반품 5칸·Memo·응모번호·등록/수정 4칸. 합계: PB summary 처럼 취소 줄 포함, 단품 할인·객수·주문수·주문상품수는 live_yn='Y' 만. 취소 금액 PB 식(취소 줄 + 단품 할인).
  FMTONLY 68칸 확인. SQL 주석의 '—'(cp949 불가)로 실행 실패하던 것 발견·수정, backend SQL 문자열 전수 점검 결과 다른 곳 없음. 조건·인덱스 변경 없음(BSN_MST (H,S,SHOP,BSN_DT) Seek 그대로).

### [2026-10-23.04] [CCSFG] PB 양식 보고서 — 합계 줄 표 테두리 깨짐 수정 (매장별 실적분석 외)
- **파일**: `frontend/src/pbdw/PbReport.jsx`(`tableFrame`·`frameItems`, PbDw 렌더), `CLAUDE.md` §24
- **내용**: 사용자 보고 — 매장별 실적분석(d_bsn_mst_term_avg_rpt_prt_shinhwa) '총 N 매장' 줄 아래·왼쪽 선이 없어 표가 깨져 보임. 원인: PB 원본 footer 밴드에 왼쪽 세로선(x=18)·아래 가로선이 없음(PB 는 footer 를 페이지 하단에 분리해 그림), 웹은 마지막 줄 바로 아래 이어 그림 + footer 배경색이 표 밖까지 칠해짐.
  공통 보정: detail 밴드의 높이 80% 이상 세로선 중 좌·우 끝 = 표 테두리. 세로선이 있는 header.N·trailer.N·summary·footer 밴드에 테두리 세로선이 없으면 추가(그 밴드 세로선이 테두리 쪽 절반에 있을 때만 — 영업일보 cube_gd·dore_pdt_gd 처럼 두 단 표의 왼쪽 단에만 합계가 있는 양식 보호), 마지막 밴드에 아래 가로선이 없으면 그 밴드 세로선 범위로 추가, 보정한 밴드의 배경색은 테두리 안쪽만.
  확인: 전체 SRD 중 테두리 양식 39개 목록화 → 영향 양식 13개 + 매장별 실적보고·영업 목표·수도광열비 가짜 행 렌더 비교(두 단 표 오른쪽 단 선 추가 없음, 합계 줄 테두리 닫힘).

### [2026-10-23.03] [CCSFG] 경영관리 > 카드승인 입금 현황 (#41) — 일자별 비교 내역 (사용자 결정: PB 그대로)
- **파일**: `backend/business/card_loan_compare_db.py`·`card_loan_compare_router.py`(신규, `/api/card-loan/day`), `backend/business/__init__.py`, `backend/pbdw/srd/d_card_loan_day.srd`·`srd_bundle.py`, `frontend/src/CardLoanCompare.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_card_loan_compare.html`, `backend/dev_history_data.py`
- **내용**: PB w_card_loan_compare 탭1 d_card_loan_day(교차표 processing=4) — `retrieve(by_name=True)` 로 받아 `_pivot`(카드사 이름 순, ' 합계 ' 먼저, 카드사마다 CC·여신·차액, 줄 = 일자·매장, PB sort bsn_dt·shop_nm). 브랜드·매장 필수, 기간 31일(PB daysAfter > 31). 탭2~5 PB 숨김.
  카드사 입금은 ERP 연결 서버 SH_KRP — 현재 CC1 에서 7303(공급자 MSDASQL 데이터 원본 초기화 실패)으로 FMTONLY·SHOWPLAN 도 실패 → 라우터가 연결 서버 오류를 503 + 안내 문구로. 센터 DB 부분은 ERP 를 빈 표로 바꾼 점검용 SQL(코드에 넣지 않음)로 FMTONLY 8칸·SHOWPLAN(값 변수) 확인: STT_BSN_CRG·BSN_CS_TICK·PREPAID_CARD_ENTRY 모두 Clustered Index Seek, 비용 2.6.

### [2026-10-23.02] [CCSFG] 환경관리 > 직원 현황 (#158) — 직원 내역 조회 + pbdw 탭 끝 값 해석 수정
- **파일**: `backend/business/suser_dtl_rtv_db.py`·`suser_dtl_rtv_router.py`(신규, `/api/suser-dtl/list`), `backend/business/__init__.py`, `backend/pbdw/pbdw_db.py`(`retrieve(sql=)`), `backend/pbdw/srd_parser.py`(`_attr` 탭 뒤가 비면 값 그대로), `backend/pbdw/srd/d_suser_dtl_rtv.srd`·`srd_bundle.py`(138개), `frontend/src/SuserDtlRtv.jsx`(신규), `frontend/src/Mdi.jsx`(m_suser_dtl_rtv), `frontend/src/ccsfgMenuMap.js`('m_직원현황' 별칭), `frontend/public/manual/screens/m_직원현황.html`, `backend/dev_history_data.py`
- **내용**: PB w_suser_dtl_rtv 탭1 d_suser_dtl_rtv(h,s,shop) + ue_filter_all(사번=, 이름 포함, ID=, 계정유형=, 고용형태 포함, 직종·직책·재직 =, 근무자(기본)/퇴사자/전체, 입사일·퇴사일 범위 체크 시) 화면 거르기. 탭2 직원 권한설정(d_suser_open_emp_cret)은 §25 S 결과 후, 탭3·4 PB 숨김.
  개인정보: 응답 = visible_columns(비밀번호·주민번호·보안카드·주소·건강보험증 제외) + 전화번호 mask_tel. 브랜드·매장 CASE → 값별 SQL 4가지(같음 조건/조건 없음, 뜻 같음) — FMTONLY 4가지 모두 50칸 일치, perfaudit suser-dtl 문제 SQL 0(SUSER (H,S,SHOP) Seek).
  srd_parser `_attr`: 값 끝 탭만 있는 경우(d_suser_dtl_rtv·d_shop_money_cret 의 cal_iff_no 식) 식이 비어 칸이 빈칸으로 그려지던 것 수정 — 전체 양식에서 빈 식 0개 확인. 가짜 행 2배 캡처 확인.

### [2026-10-23.01] [CCSFG] 경영관리 > 통장거래 현황 (#40) — 통장 거래 내역·계좌별 잔액 내역 조회 + 입출금 관리자 세션
- **파일**: `backend/business/shop_bankbook_rtv_db.py`·`shop_bankbook_rtv_router.py`(신규, `/api/shop-bankbook/list`·`/sum`), `backend/business/__init__.py`, `backend/common_shop_db.py`(epse_admin_yn 별도 조회), `backend/main.py`(세션·/me 에 epse_admin_yn), `backend/common_db.py`(`is_epse_admin`), `backend/pbdw/srd/d_bank_entry_*.srd`·`srd_bundle.py`(136개), `db_scripts/ccsfg_perf_index.sql`(5번 IX_BANK_ENTRY_ANUM_DT), `frontend/src/ShopBankbookRtv.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_shop_bankbook_rtv.html`, `backend/dev_history_data.py`
- **내용**: PB w_shop_bankbook_rtv — 탭1 d_bank_entry_cret(h,s,shop,기간) + ue_filter(계좌번호·은행명·매칭여부·구분·거래내역·거래유형·계좌명·매장정보·입금액·출금액·그룹명, 화면 거르기) + 최종 반영 시간(max(isnull(mod_dt,cret_dt))), 탭2 d_bank_entry_sum_rtv 는 입출금 관리자만(PB ue_security). 탭3·4 PB 숨김, 탭5·저장·계정분류 팝업은 §25 S 결과 후.
  OVERRIDE ① d_bank_entry_cret: PB 화면의 매장 거르기(shop_s_id·shop_shop_id)를 통장 목록(BB) 안 SQL 조건으로(지사는 서버에서 거름) — 매장 계정 데이터 범위 보호, 결과 같음. 응답은 visible_columns + 거르기 칸. ② d_bank_entry_sum_rtv: MINBE·MAXBE 를 (H,BIZ,계좌)별 ROW_NUMBER(BE_DT DESC, BE_NO DESC)=1 + H_ID 조건으로 — 같은 줄을 고름(BE_NO 는 (H,BIZ) 안에서 PK 유일), 예상 비용 26,402 → 40.
  pbdw_check FMTONLY 2개 cols OK, perfaudit shop-bankbook 문제 SQL 0 (BANK_ENTRY 는 본사까지만 찾음 → 인덱스 스크립트 추가). 가짜 행 2배 캡처 확인.

## 2026-10-22

### [2026-10-22.05] [CCSFG] 경영관리 > 시재금 현황 (#39) — 현금흐름·시재금 현황·시재금 보유액 조회
- **파일**: `backend/business/shop_money_rtv_db.py`·`shop_money_rtv_router.py`(신규, `/api/shop-money/flow`·`/now`·`/keep`), `backend/business/__init__.py`, `backend/pbdw/srd/d_shop_money_*.srd`·`srd_bundle.py`(134개), `frontend/src/ShopMoneyRtv.jsx`(신규), `frontend/src/Mdi.jsx`, `docs/tools/perfaudit.py`(VARIANTS), `frontend/public/manual/screens/m_shop_money_rtv.html`, `backend/dev_history_data.py`
- **내용**: PB w_shop_money_rtv ue_retrieve 그대로 — 탭1 d_shop_money_rtv_type1/type2(라디오, 기간 기본 이번 달 1일~어제), 탭2 d_shop_money_rtv(시작일 하루, PB 가 끝 날짜 숨김), 탭3 d_shop_money_cret 의 WHERE 로 보이는 4칸만 SELECT(PB 는 SHOP 칸 100여 개), 탭4는 PB 숨김. 매장정보 검색 = shop_memo 포함 거르기(화면). 보유액 저장은 §25 S 결과 후.
  pbdw_check FMTONLY 4개 cols OK, perfaudit shop-money 문제 SQL 0 (STT_BSN_MST·BSN_MST·BSN_GD·BSN_CS_TICK·EXPENSE_ENTRY·PREPAID_CARD_ENTRY 모두 Seek, 현금흐름 예상 비용 50 — PB 의 줄마다 하위 쿼리 구조). 가짜 행 2배 캡처 확인.

### [2026-10-22.04] [CCSFG] 경영관리 > 수도광열비 분석 (#37) — 현황·매장별 통합 조회
- **파일**: `backend/business/main_expense_rtv_db.py`·`main_expense_rtv_router.py`(신규, `/api/main-expense/year`·`/hq`), `backend/business/__init__.py`, `backend/pbdw/srd/d_main_expense_*.srd`·`srd_bundle.py`(131개), `frontend/src/MainExpenseRtv.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/src/pbdw/PbReport.jsx`(전경 그래프를 폭에 포함), `frontend/src/pbdw/PbGraph.jsx`(축 제목 '(None)' = 없음), `frontend/public/manual/screens/m_main_expense_rtv.html`, `backend/dev_history_data.py`
- **내용**: PB w_main_expense_rtv ue_retrieve 그대로 — 탭1 d_main_expense_rtv(+하위 d_main_expense_grid, 1/1~12/31, 브랜드·매장 필수), 탭3 d_main_expense_hq_rtv(기간, 매장 ALL 허용 → 브랜드 매장 IN, 브랜드 비면 브랜드별). 탭2 등록은 §25 S 결과 후.
  d_main_expense_hq_rtv 는 SELECT·GROUP BY 의 `isnull(epse_crg_cfm_dt, :to_dt)` 가 값 바인딩 시 8120 오류 → OVERRIDE 로 GROUP BY 만 `epse_crg_cfm_dt`. pbdw_check FMTONLY 3개 cols OK, perfaudit main-expense 문제 SQL 0 (EXPENSE_ENTRY (H,S,SHOP,BSN_DT) Seek). 가짜 행 2배 캡처 확인.

### [2026-10-22.03] [CCSFG] 경영관리 > 영업 목표 분석 (#36) — 목표 조회·소모품 분석 조회 + PB 그래프 렌더러
- **파일**: `backend/business/bsn_target_cret_db.py`·`bsn_target_cret_router.py`(신규, `/api/bsn-target/target`·`/repair`), `backend/business/__init__.py`, `backend/pbdw/srd_parser.py`(graph 객체 해석), `backend/pbdw/pbdw_db.py`(`build_report(nested_dw=)`, `_SID_CASE` 에 `CASE WHEN ISNULL(:s_id,'') = ''` 형태 추가), `backend/pbdw/srd/d_bsn_target_*.srd`·`srd_bundle.py`(128개), `frontend/src/pbdw/PbGraph.jsx`(신규), `frontend/src/pbdw/PbReport.jsx`(graph 그리기, nested[객체].dw 로 하위 양식 바꿈), `frontend/src/BsnTargetCret.jsx`(신규), `frontend/src/Mdi.jsx`, `docs/tools/pbdw_check.py`·`perfaudit.py`(bt_no·mm·kind 예시값), `frontend/public/manual/screens/m_bsn_target_cret.html`, `backend/dev_history_data.py`
- **내용**: PB w_bsn_target_cret ue_retrieve 그대로 — 탭1 라디오 매출(d_bsn_target_rtv, 3년)·자재(rtv1 'RES')·인건비(rtv1 'EMP', 하위 양식 grid2 로 바꿈)·소모품(rtv2 'EXP'), 매장 필수, 그래프 계열 기호 SetSeriesStyle(연도-2 ◆, -1 ●, 연도 □). 탭4 누적금액(repair_rtv)·전월대비(repair_rtv1), 월 선택, 매장 ALL 허용(브랜드 매장 목록 IN, 브랜드 비면 브랜드별). 탭 '목표 등록'은 저장 화면이라 §25 S 결과 후, '목표 등록(매장용)'은 PB 숨김.
  DB 부하: 소모품 SQL 의 `CONVERT(CHAR(4), 일자, 121) = :bt_no` 앞에 같은 뜻의 일자 범위 OVERRIDE(grid3·repair 2개) → SO_GOODS 7.9M·EXPENSE_ENTRY·STT_BSN_MST 모두 (H,S,SHOP,일자) Seek. 브랜드가 비면 매장의 브랜드를 찾아 넣음(BSN_TARGET (H,S,SHOP,BT_ST,BT_NO) Seek). pbdw_check FMTONLY 9개 cols OK, perfaudit(값 바인딩 계획) bsn-target 12호출 문제 SQL 0. 가짜 행 2배 캡처로 그래프·표 글자 잘림 없음 확인.

### [2026-10-22.02] [CCSFG] 조회 성능 3차 — 인덱스 반영 확인 · 정해진 브랜드/매장 CASE 를 같음 조건으로 · 매장별 실적분석 입출금
- **파일**: `backend/pbdw/pbdw_db.py`(`simplify_case`·`_SID_CASE`), `backend/common_db.py`(`apply_shop_seek_sql` — 매장을 골랐으면 표를 가리지 않음), `backend/business/bsn_mst_term_avg_rpt_db.py`(입출금 OVERRIDE, 10-21 판단 정정), `docs/perf-audit.md`
- **내용**: 사용자가 `db_scripts/ccsfg_perf_index.sql` 실행(IX_CUSTOMER_SHOP·IX_CUSTOMER_FM_DT·IX_STT_SVC_CRG_SHOP_MM·IX_SUSER_IF_ID 생성 확인). 다시 조사 — 문제 37 → 32: 고객 화면 3개가 새 인덱스로(비용 0.4~2.6), 직원 이름 하위 쿼리(할인 분석 직원할인·할인 주문 비용 34·9.9) 해소.
  - PB 양식: 브랜드를 골랐으면 `X.s_id = CASE ISNULL(:s_id,'') WHEN '' THEN X.s_id ELSE … END` → `X.s_id = :s_id`, 한 매장이면 매장 CASE → `X.shop_id = :shop_id`(어느 표든 같은 뜻). 값 바인딩 때 CASE 를 못 풀어 인덱스를 본사까지만 쓰던 것. 브랜드 빈값·매장 ALL 은 그대로.
  - 일반 SQL 공통 함수도 매장을 골랐으면(ALL 아님) 기초 정보·고객 표까지 `= ?` 로(ALL → 목록 IN 은 지금처럼 원장류만).
  - 매장별 실적분석: 10-21 에는 값을 직접 넣은 계획으로 비교해 'PB SQL 그대로 Seek' 로 판단했으나, 값 바인딩 계획에서 구매비의 입출금(EXPENSE_ENTRY) 부분이 본사·브랜드까지만 찾음 → 그 부분에만 본사·브랜드·매장 조건(결과 같음). 다시 조사 Seek.
  - 남은 31개: 브랜드 전체 고객을 집계·선택하는 화면(포인트 소멸·매장별 가입 현황·고객 선택 미리보기)과 메뉴 밖 webCC 고객 방문 분석, 상품 표(비용 ≤3.1), 마감 원장 소형(≤4.5), 직원 목록(≤1.2) 등 — 읽는 범위가 화면 목적상 브랜드 전체이거나 비용이 작아 그대로.

### [2026-10-22.01] [CCSFG] 조회 성능 전수 조사 2차 — PB 식 매장 CASE 일괄 변환 · 인덱스 SQL · 상품 조인
- **파일**: `backend/common_db.py`(`apply_shop_seek_sql`·`_SEEK_TABLES`·`_alias_tables`·`shop_ids_or_none`), `backend/pbdw/pbdw_db.py`(`apply_shop_seek` 원장류만·`ELSE ISNULL(:shop_id,'ALL')` 형태·`seek_shops_for`), DB 모듈 50여 개(`cur.execute(*apply_shop_seek_sql(...))` 83곳 — analysis·bsnManagement·business·etcRtv·master_data·product·stock·suser_work), `backend/business/customer_use_style_rtv_db.py`·`customer_shop_pnt_rtv_db.py`·`customer_mng_rtv_db.py`·`customer_shop_rtv_db.py`·`customer_shop_tick_rtv_db.py`(고객 원장 seek_shops), `backend/analysis/daypart_analysis_db.py`, `backend/etcRtv/KakaoGiftRtv_db.py`·`KakaoBsnCrgRtv_db.py`·`BsnRctEventRtv_db.py`·`BsnVoucherRtv_db.py`, `backend/stock/prs_sorder_rtv_db.py`·`stock_adjust_rtv_db.py`, `backend/bsnManagement/bsn_mst_hq_rtv_db.py`(`_goods_shop`), `db_scripts/ccsfg_perf_index.sql`(신규), `docs/tools/perfaudit.py`(매장 목록 가짜 5개·표본 경로), `docs/perf-audit.md`, `CLAUDE.md`(§22)
- **내용**: 1차(59개 문제) 뒤 남은 원인 정리.
  - SQL 에 박힌 PB 식 매장 조건 `X.shop_id = CASE ? WHEN 'ALL' …`(4가지 형태)을 실행 직전 매장 목록 IN(한 매장은 `= ?`)으로 바꾸는 `apply_shop_seek_sql` — AST 로 위치를 찾아 83곳 감쌈. 바꿀 `?` 값이 매장 값일 때만, **원장류·SHOP 테이블일 때만** 바꿈(기초 정보 표의 `shop_id='ALL'` 공통 행이 빠지지 않게, SQL 의 FROM/JOIN·쉼표 조인 별칭으로 판별). 같은 판별을 pbdw 매장 치환에도.
  - 매장 'ALL' 이면 조건을 아예 안 붙이던 자체 코드 → 매장 목록 IN: 시간대 분석 3종, 카카오페이·카카오톡 상품권, 영수증 이벤트, 상품권 사용, 수발주 2곳, 재고 조정.
  - 본사 상품 목록: 상품 조인 `GOODS.SHOP_ID = CASE SHOP.goods_report_st …` 를 미리 계산(`_goods_shop`, 같은 값)해 상품 하위 쿼리를 (본사, 브랜드, 매장)으로 찾음 — 예상 비용 107 → 상품 Seek.
  - 결과: 문제 SQL 59 → 37. 1천만 행 이상 원장(BSN_GD 1.9억·BSN_CRG·BSN_MST·STT_BSN_GD·STT_BSN_TM·STT_BSN_CRG·CUSTOMER_ENTRY)은 모두 해결. 남은 것: 고객 표 10·직원 표 6(인덱스 필요), 상품 표 8·마감 원장 8(예상 비용 0.1~4.5, 본사 전체 비교 화면 포함), 소형 표 5.
  - 인덱스 SQL `db_scripts/ccsfg_perf_index.sql`(사용자 실행): CUSTOMER (H_ID,S_ID,SHOP_ID)·(H_ID,CS_BSN_FM_DT), SUSER (H_ID,IF_ID) INCLUDE(SUSER_NM), STT_SVC_CRG (H_ID,S_ID,SHOP_ID,SSC_MM) — ONLINE=ON(2008 Enterprise 확인), 재실행 안전.
  - 검증: 공통 함수 단위 시험(ALL·한 매장·여러 매장·브랜드 빈값·값 불일치·기초 정보 표·쉼표 조인), 백엔드 모듈 387개 import 정상, 상품 목록 `?`·인자 수 일치(16/16·15/15), perfaudit 재실행.

## 2026-10-21

### [2026-10-21.11] [CCSFG] 조회 성능 전수 조사 1차 — 조사 도구·느린 조회 기록·매출 원장 매장 'ALL' Seek / 기간 목록 칸 글자 잘림
- **파일**: `docs/tools/perfaudit.py`(신규), `docs/perf-audit.md`·`docs/tools/perfaudit_out.json`(결과), `backend/sql_view.py`(느린 조회 기록), `backend/.env.example`, `.gitignore`(backend/logs/), `backend/business/bsn_day_db.py`·`bsn_mst_term_db.py`·`bsn_svc_crg_term_rtv_db.py`·`rt_sales_mix_db.py`·`stt_bsn_gd_db.py`, `frontend/src/DateRangePicker.jsx`
- **내용**: 사용자 지시 '조회 오래 걸리는 쿼리 전수 조사·최적화'.
  - 조사 방법의 맹점 확인: plancheck 류는 ? 에 값을 직접 넣어 계획을 봐서 `CASE ? WHEN 'ALL'` 같은 식이 미리 계산돼 Seek 로 보였음. 실제는 값 바인딩이라 다를 수 있음 → `perfaudit.py`: pyodbc.connect 를 바꿔 실행 없이(SHOWPLAN·FMTONLY) 모든 GET API 를 호출, 인자를 지역 변수로 바꾼 계획(값 모르는 계획)으로 큰 테이블 접근을 SCAN / HALF-SEEK(본사·브랜드까지만) / SEEK 로 판정. 문자열 인자는 varchar 로 가는 것 확인(형변환 문제 없음).
  - 1차 결과: GET 738회·SQL 380개 중 59개 문제(BSN_GD 1.9억·BSN_CRG 5,375만·BSN_MST 5,175만·STT_BSN_GD 3,226만·STT_BSN_TM 1,440만·CUSTOMER_ENTRY 1,340만·CUSTOMER 132만 등).
  - 원인 1: `build_shop_filter` 가 매장 'ALL' 이면 조건 없음 → 원장을 본사·브랜드 전 기간 훑음. 매출 원장 21곳을 `build_shop_seek_filter`(브랜드 매장 목록 IN, 결과 동일)로 — 일 매출 현황·기간별 분석 4탭·봉사료 지급·실시간 매출 구성 5곳·상품 분석 10곳. 다시 조사: 해당 SQL 19개 문제 0.
  - 실측용: `.env WEBCC_SQL_TIMING=Y`(개발 서버만) 이면 1초 이상 걸린 GET 의 SQL·실행/받기 시간을 `backend/logs/sql_timing.jsonl` 에 남김([SQL 보기] 기록기 재사용, 한글 값은 * 로 가림).
  - 기간 목록 칸(임의지정·최근3개월·사용자 선택)이 `maxWidth: 90` 고정이라 잘림 → 가장 긴 항목 글자 수로 너비.

### [2026-10-21.10] [CCSFG] PB 양식 렌더러 — 밴드보다 긴 선이 아래로 삐져나오던 것 수정
- **파일**: `frontend/src/pbdw/PbReport.jsx`(ObjView `bandH`), `CLAUDE.md`(§24)
- **내용**: 사용자 화면(매장별 실적보고)에서 맨 아래 합계 줄 밑으로 세로줄이 길게 그려져 표 모양이 깨짐. 원인: PB SRD 에 밴드 높이보다 긴 선이 있는데(footer 밴드 25px, 선은 그 아래까지) PB 는 밴드 밖을 그리지 않고 렌더러는 그대로 그림. 선만 밴드 높이 안으로 자르고, 밴드 밖에 있는 가로선은 안 그림(경계로 끌어오면 없던 선이 생김). 글자 칸은 §24 대로 자르지 않음. 확인: 매장별 실적보고 가짜 자료 2배 캡처 — 삐져나온 선 없음, 영업일보(d_form_sh_new) 다시 그려 표 선 그대로.

### [2026-10-21.09] [CCSFG] 경영관리 매장별 실적분석 신규 전환(실적보고 탭, PB 양식 그대로) / 기안·전자계산서·ERP 연동 유지 결정
- **파일**: `backend/business/bsn_mst_term_avg_rpt_db.py`·`bsn_mst_term_avg_rpt_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/srd/`(d_bsn_mst_term_avg_rpt_prt_shinhwa, 묶음 재생성), `frontend/src/BsnMstTermAvgRpt.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_bsn_mst_term_avg_rpt.html`(신규)·`index.html`, `backend/dev_history_data.py`, `docs/ccsfg-dev-backlog.md`·`ccsfg-dev-status.md`
- **내용**: 메뉴 순서 진행 — 경영관리 #34. PB 인쇄형 양식을 PbReport 로(브랜드 꼬리줄·총 매장 줄), [인쇄]·[엑셀]. 기간 = 시작일 ~ 오늘(PB em_to 숨김). 인건비·구매비 등록 탭은 §25 S 결과 후. DB 부하: 하위 쿼리 12곳에 본사·브랜드·매장 조건을 직접 넣은 SQL 과 PB 원본의 SHOWPLAN 을 비교 — 둘 다 Scan 없음·예상 비용 같음(0.17705/0.17702) → PB 그대로, 바깥 매장 CASE 만 IN. FMTONLY 컬럼 수 일치. 렌더링 확인(§24): 가짜 3매장·2브랜드로 2배 캡처 — 제목·2단 머리줄·꼬리줄·합계 글자 잘림 없음. `vite build`, 경로 401. 사용자 결정: 기안 관리·전자계산서·UNIERP·DUZON I/F 유지(백로그 기록). 테스트 시트 N-67.

### [2026-10-21.08] [CCSFG] 영업분석 상품 이익률 분석 신규 전환(조회 부분, PB 그대로)
- **파일**: `backend/business/bsn_gd_pcost_cret_db.py`·`bsn_gd_pcost_cret_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/srd/`(d_bsn_gd_pcost_cret·_mm_rtv·_wd_rtv, 묶음 재생성), `frontend/src/BsnGdPcostCret.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_bsn_gd_pcost_cret.html`(신규)·`index.html`, `backend/dev_history_data.py`, `docs/ccsfg-dev-backlog.md`·`ccsfg-dev-status.md`
- **내용**: 사용자 지시 — 대분류 메뉴 순서로 진행(매출분석은 모두 열림 → 영업분석 #22 부터). PB `w_bsn_gd_pcost_cret` 보이는 탭 3개(상품별·월별·요일별)를 pbdw + PbGrid 로. 정산 버튼 4개·표준 원가 편집은 STT_BSN_GD·GOODS UPDATE(저장)라 §25 S 결과 뒤로. 매장 CASE → 매장 목록 IN, 권한 `check_session_scope`. 검증: 3양식 FMTONLY 컬럼 수 일치, 매장 IN 바꾼 SQL SHOWPLAN — STT_BSN_GD·GOODS·GOODS_MINOR·SHOP 모두 Clustered Index Seek, `vite build`, 경로 401. 테스트 시트 N-66.

### [2026-10-21.07] [CCSFG] 매출분석 보정 — 마감 매출·기간별·취소·할인 분석 PB 칸·탭 추가, 할인 주문 칸 버그 수정 / 매뉴얼 글꼴
- **파일**: `backend/business/stt_bsn_mst_db.py`·`frontend/src/SttBsnMst.jsx`(전송 일시), `backend/business/bsn_mst_term_db.py`·`frontend/src/BsnMstTerm.jsx`(월별 봉사료·소계), `backend/business/bsn_ccl_term_analysis_db.py`·`frontend/src/BsnCclTermAnalysis.jsx`(상세 칸, `_STB_NM`·`_POS_NM` 상수), `backend/business/bsn_dst_term_db.py`·`bsn_dst_term_router.py`·`frontend/src/BsnDstTerm.jsx`(분류별 할인 분석 탭 `/tab-dstmr`, 사번·POS·봉사료, 결제 금액·후불 키 수정), `backend/pbdw/srd/`(d_bsn_dst_term_dstmr·d_bsn_dst_term_day 참고용, 묶음 재생성), `frontend/public/manual/manual.css`·`index.html`, `backend/dev_history_data.py`, `docs/ccsfg-dev-backlog.md`·`ccsfg-compare-bsn.md`
- **내용**: `docs/ccsfg-compare-bsn.md` 대조 결과의 #4·#8·#11·#12 보정. 할인 주문 분석은 '결제 금액' 칸에 b_real_amt, '후불' 칸에 b_rcb_amt 가 이어져 있던 버그를 PB(d_dst_bm_rtv) 대로 b_rcb_amt·b_tick_amt 로 수정. 분류별 할인 분석은 PB 동적 SQL(GROUP BY 앞에 조건 붙임)을 바인딩 SQL 로. 검증: plancheck — 바꾼 SQL 6개 모두 컴파일 정상·Clustered Index Seek, `vite build` 통과, 새 경로 401. 매뉴얼(`manual.css`) 제목·목차·로고 글꼴도 나눔스퀘어로(사용자 지시). 테스트 시트 N-65.

### [2026-10-21.06] [CCSFG] 근태 조회 3개 webCC 화면 연결 + 근무일지 범위 확인·메모 길이 + 범위 검증 공통화
- **파일**: `frontend/src/ccsfgMenuMap.js`(m_suw_rtv_term_all→m_suser_work_sum, m_suw_rtv_term·m_suw_rtv_day→m_suser_work_rtv), `backend/common_db.py`(`check_session_scope` 신규), `backend/expense/expense_auth.py`·`backend/kiosk_ctrl_router.py`(같은 규칙 복사본 → 공통 사용), `backend/suser_work/suser_work_rtv_router.py`·`suser_work_sum_router.py`(범위 확인 추가), `backend/suser_work/suser_work_rtv_db.py`(메모 `check_varchar_bytes`), `frontend/src/SuserWorkRtv.jsx`(메모 `maxBytes: 200`), `frontend/public/manual/index.html`, `backend/dev_history_data.py`, `docs/ccsfg-dev-backlog.md`·`ccsfg-dev-status.md`
- **내용**: 사용자 결정 — #110~#112 는 PB 대신 webCC 근태 화면 연결(같은 SUSER_WORK). 근무일지는 저장·삭제가 있어 §25 1단계: writecheck — MERGE·DELETE SUSER_WORK 컴파일 정상·Clustered Index Seek, 메모 201바이트 이상 저장 전 차단 확인. 연결하면서 발견한 문제: webCC 근무일지 조회·저장·삭제·출퇴근 합산 조회가 로그인만 확인해 매장 계정이 다른 매장 근태를 고칠 수 있었음 → 계정 범위 확인 추가. 같은 규칙이 `expense_auth.check_scope`·`kiosk_ctrl_router._check_scope` 에 복사돼 있어 `common_db.check_session_scope` 로 합침(규칙 동일, 단위 시험: CC 전체 / 매장 계정 자기 매장만·다른 매장·ALL 403 / 본사 다른 본사 403). 테스트 시트 N-64, S-12~S-14.

### [2026-10-21.05] [CCSFG] 입출금관리 일자별 분석·계정/일자별 분석 신규 전환(PB 그대로)
- **파일**: `backend/expense/expense_entry_rtv_db.py`·`expense_entry_rtv_router.py`(신규), `backend/expense/__init__.py`, `backend/pbdw/srd/`(d_expense_entry_day·d_expense_entry_id·d_expense_entry_day_sum, srd_bundle 재생성), `frontend/src/ExpenseEntryRtv.jsx`(신규 공통 틀)·`ExpenseEntryDayRtv.jsx`·`ExpenseEntryIdRtv.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_expense_entry_day.html`·`m_expense_entry.html`(신규)·`index.html`, `backend/dev_history_data.py`, `docs/ccsfg-dev-backlog.md`·`ccsfg-dev-status.md`
- **내용**: #101 `w_expense_entry_day`(탭 '세부내역')·#103 `w_expense_entry`(탭 '계정별'·'일자별'), 조회 전용(ue_save·update 없음). 인자·조건이 같아 API `/api/expense-entry-rtv/list?kind=day|id|day_sum` 하나와 화면 틀 하나로(§4). PB 대로 브랜드·매장 필수, 전체/입금/출금(epse_dps_yn), 일자별 분석 '전체조회'(live_yn Y = 삭제 포함), 계정/일자별 분석은 PB 가 항상 'Y'(삭제 포함) — 그대로. 권한은 경상비 공용 `expense_auth`(본사·브랜드·매장 범위). 개인정보: 일용직 전화 가운데 가림, `suser_rgst_nb` 는 숫자 13자리일 때만 뒤 7자리 가림(같은 칸을 #102 에서는 '전자문서번호'로 씀). 검증: 3양식 FMTONLY 컬럼 수 일치·SHOWPLAN Seek, 가림 단위 시험, `vite build`, 경로 401 확인. 테스트 시트 N-62~N-63. #102 매장별 입출금 분석은 저장(기안) 있어 보류(§25).

### [2026-10-21.04] [CCSFG] 신규 DB 서버 이전(CC1 → 센터 ID CCSFG) 작업 목록 정리
- **파일**: `docs/ccsfg-spec.md`(§4-1)
- **내용**: 사용자 지시 — 신규 서버 센터 ID 를 `CCSFG` 로 확정, 나중에 바꿀 것 전체 정리. 소스 전체에서 센터 ID·연결 설정(`CC1`, `WEBCC_CENTER_*`, `WEBCC_CC_ID`, `WEBCC_ATTEND_CC_ID`, `WEBCC_CCSFG_CC_ID`) 사용처를 찾아 A 준비(복제·추가 스크립트·방화벽·코드페이지) / B `.env` 6개 키 / C 인증 DB(`CCA_USER.CC_ID`·매장 SVR_KD) / D 소스 5곳(매장 등록 기본 전송 서버, 점검 도구 3개, 파트너 서버 선택, 문구, CC 고정 매핑은 유지) / E 이전 후 확인으로 정리. 지금 바꾼 코드는 없음.

### [2026-10-21.03] [CCSFG] 왼쪽 대메뉴 글꼴 명조 → 나눔스퀘어
- **파일**: `frontend/src/sfg-theme.css`
- **내용**: 사용자 지시 — 대메뉴(매출분석 등)가 나눔명조라 궁서체처럼 보여 어울리지 않음 → 하위 메뉴(일 매출 현황 등)와 같은 본문 글꼴 나눔스퀘어(`--sfg-font`)로. 굵기(700)·크기는 그대로. 2026-10-21 추가: 선택된 화면 탭(`.tab-item.active`)도 같은 이유로 나눔스퀘어로. 이어서 남은 명조 전부(상단 로고, 사용자 이름·아이콘, 로그인 화면 제목·문구 7곳 — `frontend/src/Login.css`)도 나눔스퀘어로 바꾸고 나눔명조 글꼴 불러오기·`--sfg-serif` 를 뺌. `docs/ccsfg-spec.md` §6 글꼴 결정 갱신. 이어서 매뉴얼(`frontend/public/manual/manual.css`) 제목·목차·로고도 나눔스퀘어로 (사용자 지시).

### [2026-10-21.02] [CCSFG] 주인(master) 계정 CCSFG 추가 — CC 와 같은 권한, 접속 DB 만 따로
- **파일**: `backend/common_db.py`(`CC_OWNER_IDS`, `is_cc_owner`), `backend/main.py`(`_master_ids` 에 CCSFG 고정, `_resolve_cc_id_for_rule_account`), `backend/auth_db.py`(`_map_special_cc_id`), `frontend/src/ccUser.js`(`CC_OWNER_IDS`, `isCcOwner`), 안내 문구·주석 `backend/sql_view.py`·`dev_history_router.py`·`frontend/src/Mdi.jsx`·`DevHistory.jsx`·`sqlView.js`·`SqlViewDialog.jsx`, `backend/.env.example`(`WEBCC_CCSFG_CC_ID`), `backend/dev_history_data.py`, `CLAUDE.md`(§21·§27)
- **내용**: 사용자 지시 — CC 는 기존 DB 서버의 master 라, 신규 DB 서버용 master 아이디 CCSFG 를 소스에 추가. 권한(SQL 보기·개발 이력·DDL 관리·QR 발행)은 CC 와 같고, 판별은 `CC_OWNER_IDS = ('CC', 'CCSFG')` 한 곳(백엔드·프론트 각 1개). 로그인은 마스터 비밀번호(`WEBCC_MASTER_PASSWORD`)로, `.env` 마스터 목록과 상관없이 항상. 접속 DB 는 `.env` `WEBCC_CCSFG_CC_ID`(비우면 CC 와 같은 CC1) — 신규 서버 전환 때 이 값과 연결 문자열만 바꾼다. 확인: 판별(CC·ccsfg 예 / CC2·CCSFGX·일반 계정 아니오), 로그인 규칙(바른 비밀번호 master·CC1, 틀리면 401).

### [2026-10-21.01] [CCSFG] 고객관리 고객 선/미수 현황·매장 포인트 현황·고객 포인트 현황 신규 전환(PB 그대로) + 고객 찾기 화면 공통화
- **파일**: `backend/business/customer_rtv_common.py`·`customer_pick_router.py`(신규 공통), `customer_tick_rtv_db.py`·`_router.py`, `customer_shop_pnt_rtv_db.py`·`_router.py`, `customer_pnt_rtv_db.py`·`_router.py`(신규), `customer_bsn_goods_rtv_db.py`·`_router.py`(공통 사용으로 축소), `customer_cret_rtv`·`customer_use_style_rtv`·`customer_shop_rtv`·`customer_mng_rtv`·`customer_shop_tick_rtv` `_router.py`(인증·원본 보기 함수 공통으로), `backend/business/__init__.py`, `backend/common_db.py`(`brand_ids_for_seek`), `backend/business/bsn_gap_analisys_db.py`(같은 함수 사용), `backend/pbdw/srd/`(d_customer_bct_term_list_rtv·d_customer_cse_term_list_rtv·d_customer_1row_pnt_rtv·d_bsn_cs_pnt_shop_rtv·_term_rtv·_term_list_rtv·_sum_rtv, srd_bundle 재생성), `frontend/src/CustomerPickRtv.jsx`(신규 공통), `CustomerTickRtv.jsx`·`CustomerShopPntRtv.jsx`·`CustomerPntRtv.jsx`(신규), `CustomerBsnGoodsRtv.jsx`(공통 틀 사용), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_customer_tick_rtv.html`·`m_customer_shop_pnt_rtv.html`·`m_customer_pnt_rtv.html`(신규)·`index.html`(6장), `backend/dev_history_data.py`, `docs/ccsfg-dev-backlog.md`·`ccsfg-dev-status.md`, `CLAUDE.md`(§4)
- **내용**: 고객관리 B 화면 #94·#95·#96 을 #90~#93 과 같은 방침으로 PB 그대로 옮김(조회 전용 — 세 PB 창 모두 ue_save·update 없음).
  - #94 고객 선/미수 현황(`w_customer_tick_rtv`): 고객 한 줄 + 기간 미수·선수 입출(d_customer_bct_term_list_rtv, 브랜드 빈값 = PB rowfocuschanged 그대로) / 구매 상품 합계. 기간은 위쪽 공통.
  - #96 고객 포인트 현황(`w_customer_pnt_rtv`): 고객 한 줄(d_customer_1row_pnt_rtv) + 포인트 입출 전체(d_customer_cse_term_list_rtv) / 구매 상품 합계. 고객ID 검색·전체/가입/탈퇴(PB sle_id·rb_1~3).
  - #89·#94·#96 은 PB 가 같은 틀(dw_cs + 탭 2개)이라 화면 `CustomerPickRtv.jsx` 와 API `/api/customer-pick`(customers·goods)로 합침 — 화면별 '내역'만 각자 `/entries` (§4 중복 금지). #89 결과는 그대로.
  - #95 매장 포인트 현황(`w_customer_shop_pnt_rtv`): 4탭. 탭3 고객명, 탭4 고객ID(같음)·고객명·결제 카드 수·매출액·적립P·사용P(`>3`·`<1000`·`5`) 검색을 서버가 원래 값으로 거른 뒤 가림. 탭4 6개월(184일) 제한(PB f_msg 201).
  - DB 부하: 탭4 카드 수 하위 쿼리(BSN_MST·BSN_CRG)가 `bm.h_id` 와 기간만 걸어 본사 전체 결제를 훑음 → OVERRIDE_SQL 로 `bm.s_id = :s_id`·`bm.shop_id IN (매장 목록)` 추가(바깥 CUSTOMER_ENTRY 가 같은 브랜드·매장이라 결과 동일), 브랜드 비우면 브랜드별로 나눠 조회.
  - 개인정보: 보이는 칸만(주민·계좌·주소 없음 확인) + 이름·전화 가림, 원본은 권한자, 매장 계정은 자기 매장·자기 매장 고객만.
  - 공통 정리: 고객 화면 라우터 6곳의 `_session`·`_unmask` 복사본 → `customer_rtv_common`, 브랜드 나눔 → `common_db.brand_ids_for_seek`.
  - 검증: 새 양식 7개 FMTONLY 컬럼 수 일치·SHOWPLAN Seek(탭4 바꾼 SQL 포함), 거르기·브랜드 나눔·가림 단위 시험 통과, `vite build` 통과, 경로 9개 401(로그인 필요) 확인. 테스트 시트 N-56~N-61.
  - #99 고객 기본 설정은 저장 화면이라 보류(§25).

## 2026-10-20

### [2026-10-20.05] [CCSFG] 고객관리 매장 선/미수 현황 신규 전환(PB 그대로) + PB 양식 엔진 보강
- **파일**: `backend/business/customer_shop_tick_rtv_db.py`·`customer_shop_tick_rtv_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/srd/`(d_bsn_cs_tick_shop_rtv·_term_rtv·_term_list_rtv·_term_sum_rtv·_month_rtv·_term_list_rtv_pop, srd_bundle 재생성), `backend/pbdw/pbdw_db.py`(`visible_columns` 계산식 참조 칸·extra, `retrieve(by_name=)`), `backend/mask_utils.py`(`mask_customer_cols(extra=)`), `frontend/src/CustomerShopTickRtv.jsx`(신규), `frontend/src/pbdw/PbReport.jsx`(PbGrid `rowAction` — 공용), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_customer_shop_tick_rtv.html`(신규)·`index.html`, `backend/dev_history_data.py`, `docs/ccsfg-compare-customer.md`(결정 기록), `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`, `CLAUDE.md`(§23)
- **내용**: 사용자 결정 (가) — PB `w_customer_shop_tick_rtv`(ccCustomer.pbl) 5탭 PB 그대로(webCC CustomerCredit 미연결 유지): 미수 고객 내역(기간 없음, cs_shop_tick_amt≠0)·매장별 미수 내역(브랜드 필수)·미수 세부 내역(결제수단 체크 S·C·D·O·고객명, 줄마다 [내역보기] → PB 팝업 d_…_list_rtv_pop: h·s·그 줄 매장·일자·bct_no, 브랜드 필수)·고객별 잔액현황(0원 제외 3개·고객명, PB 계산식 cal_bal·cal_pre_amt·cal_tick_amt 를 서버에서도 계산해 거름)·월별 내역(교차표 → 서버 펼침, DataGrid 'N일 미수/입금'·매장별 합계). 거르기는 서버에서 원래 값으로 후 가림. 기간 기본 오늘(탭5 이번 달). 개인정보: 보이는 칸(+계산식 참조 칸·팝업 키)만, 고객명·전화·이관 대상 이름(trans_nm) 가림, 원본 `_can_unmask`, 매장 `_scope_shop_user`·팝업 매장 확인. 엔진: visible_columns 가 보이는 계산식이 참조하는 숨은 칸 포함(기존 고객 화면 보내는 칸 수 변화 없음 확인), 교차표는 SQL 결과 칸 이름으로 읽기(by_name, SRD 칸 4개 ≠ SQL 5개), PbGrid 줄 버튼. SHOWPLAN CUSTOMER·BSN_CS_TICK·SHOP Seek(5탭·팝업), FMTONLY 통과(탭5 결과 칸 이름 확인). 거르기·교차표 단위 시험, 가짜 자료 캡처(내역보기 버튼·결제수단 이름·잔액 계산식).

### [2026-10-20.04] [CCSFG] 고객관리 고객 포인트 소멸 신규 전환(PB 그대로)
- **파일**: `backend/business/customer_mng_rtv_db.py`·`customer_mng_rtv_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/srd/d_customer_mng_rtv.srd`(srd_bundle 재생성), `frontend/src/CustomerMngRtv.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_customer_mng_rtv.html`(신규)·`index.html`, `backend/dev_history_data.py`, `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: 사용자 결정 (가) — PB `w_customer_mng_rtv`(ccCustomer.pbl) 보이는 탭 '소멸 포인트'(d_customer_mng_rtv) PB 그대로(webCC CustomerPoints 미연결 유지). ue_retrieve 대로 조회월 1일~말일·12개월 전 같은 달 1일~말일을 인자로(소멸 예정 P = 1년 전 같은 달 적립분 잔여, 실 소멸 P = '$MINUS_PNT' 기록). 조회월 기본 이번 달(`MonthPicker`). PB ue_setfilter(고객명·전화·ID 포함/'!' 제외, 가입/탈퇴, 가입일 기간)는 화면이 가린 값을 받으므로 서버에서 원래 값으로 거른 뒤 `mask_customer_cols` — Enter/[조회] 때 적용. 가입일 기간은 고른 날짜 포함(PB 는 끝 시각 이전). 보이는 칸만 응답, 원본 `_can_unmask`, 매장(S·U) `_scope_shop_user`. 툴바 2줄(§5). SHOWPLAN CUSTOMER·CUSTOMER_ENTRY·SHOP Seek, FMTONLY 통과. 거르기 단위 시험(이름 포함·'!' 제외·전화·가입/탈퇴·가입일), 가짜 자료 캡처.

### [2026-10-20.03] [CCSFG] 고객관리 고객 방문 분석 신규 전환(PB 그대로) + 고객 화면 공통 함수
- **파일**: `backend/business/customer_shop_rtv_db.py`·`customer_shop_rtv_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/srd/`(d_customer_shop_cs·list·shop·day_rtv, srd_bundle 재생성), `backend/pbdw/pbdw_db.py`(`visible_columns` 공통), `backend/mask_utils.py`(`mask_customer_cols` 공통), `backend/business/customer_cret_rtv_db.py`·`customer_bsn_goods_rtv_db.py`·`customer_use_style_rtv_db.py`(공통 함수로 교체, 동작 동일), `frontend/src/CustomerShopRtv.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_customer_shop_rtv.html`(신규)·`index.html`, `backend/dev_history_data.py`, `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: 사용자 결정 (가) — PB `w_customer_shop_rtv`(ccCustomer.pbl) 4탭 PB 그대로(webCC CustomerVisit 은 CCSFG 메뉴 미연결 유지): 고객별 방문 내역(d_customer_shop_cs_rtv)·방문 세부 내역(_list)·매장별(_shop, % 식)·일자별(_day, 일자 × 매장). PB '방문일수'·'고객수' = 기록 줄 수 그대로. 기간 기본 오늘, 목록 pbTerm A형, 조회는 선택 탭만. 개인정보: 보이는 칸만 + `mask_customer_cols`(이름·전화), 원본 `_can_unmask`, 매장(S·U) `_scope_shop_user`, 카드 번호는 노출 규칙. 엑셀은 PB open 처럼 `dpte_admin_yn='Y'` 계정만. 고객 화면 4개가 따로 갖던 보이는 칸 고르기·접두어 고객 칸 가리기를 `pbdw_db.visible_columns`·`mask_utils.mask_customer_cols` 로 합침(§4, 기존 3화면 보내는 칸 수·가림 결과 동일 확인). SHOWPLAN CUSTOMER·CUSTOMER_ENTRY·SHOP Seek(4탭), FMTONLY 통과. 가짜 자료 캡처로 고객별·매장별 %·일자별 합계 확인.

### [2026-10-20.02] [CCSFG] 고객관리 B 3개 PB ↔ webCC 대조 문서
- **파일**: `docs/ccsfg-compare-customer.md`(신규)
- **내용**: 백로그 #90 고객 방문 분석(`w_customer_shop_rtv` ↔ `CustomerVisit`)·#92 고객 포인트 소멸(`w_customer_mng_rtv` ↔ `CustomerPoints`)·#93 매장 선/미수 현황(`w_customer_shop_tick_rtv` ↔ `CustomerCredit`) 대조. 세 PB 화면 모두 저장 없음(조회 전용). #90 목적·탭 같으나 세는 기준 다름(PB 방문일수·고객수 = 기록 줄 수, webCC = 중복 뺀 수, webCC 는 0원 기록 제외·브랜드 필수), #92 소멸 규칙 다름(PB 조회월 1년 전 같은 달 적립분 / webCC 적립 후 365일·30일 안 추정, 상위 300), #93 PB 탭 5개(결제수단·0원 제외 조건, 월별 교차표)와 webCC 탭 3개(매장 필수) 범위 다름. 제안: 세 화면 PB 그대로 새로 옮기기, webCC 화면은 CCSFG 메뉴에 연결하지 않음(현재도 미연결). 사용자 결정 대기.

### [2026-10-20.01] [CCSFG] 고객관리 고객 이벤트 내역 신규 전환
- **파일**: `backend/business/customer_use_style_rtv_db.py`·`customer_use_style_rtv_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/srd/d_customer_use_style_rtv.srd`(srd_bundle 재생성), `frontend/src/CustomerUseStyleRtv.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_customer_use_style_rtv.html`(신규)·`index.html`, `backend/dev_history_data.py`, `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB `w_customer_use_style_rtv`(ccCustomer.pbl) 보이는 탭 '이벤트 적립 내역'(d_customer_use_style_rtv: customer_entry 적립·사용 + customer_use_style 명칭 + 매장·고객·전화) PbGrid 그대로(정렬 매장·일자·고객명, footer 건수·적립·사용 합). 숨긴 탭 2개 미이식. 기간 기본 이번 달 1일 ~ 오늘, 목록 pbTerm A형. 개인정보: 보이는 detail 칸만 응답(카드번호·결제 금액 등 제외), 칸 이름이 customer_cs_nm·customer_cs_mst_tel 이라 `mask_utils.mask_name`·`mask_tel` 로 가림, 원본은 `_can_unmask` 권한자 요청 때만, 매장(S·U) `_scope_shop_user`. 매장 조건이 `ELSE isnull(:shop_id,…)` 형태라 매장 목록 IN 변환 없이 실행 — SHOWPLAN CUSTOMER·CUSTOMER_ENTRY·CUSTOMER_USE_STYLE·SHOP Seek, FMTONLY 통과. 가짜 자료 캡처로 정렬·일시·합계 확인.

## 2026-10-16

### [2026-10-16.17] [CCSFG] 조회 중단 버튼 (공통)
- **파일**: `frontend/src/fetchUtils.js`(요청 등록·`setActiveScreen`·`abortScreenRequests`·`hasAbortableRequests`), `frontend/src/LoadingOverlay.jsx`(공용 — [⏹ 조회 중단], `noCancel`), `frontend/src/errorText.js`('조회를 중단했습니다.'), `frontend/src/Mdi.jsx`(지금 화면 알림), `frontend/public/manual/index.html`(3.2·6장), `backend/dev_history_data.py`, `CLAUDE.md`(§6)
- **내용**: 사용자 요청 "조회 중 중단할 수 있는 기능". apiFetchRaw 가 요청마다 내부 AbortController 를 만들어 (보낸 화면, GET 여부)와 함께 등록(호출한 쪽 signal 도 따름). 로딩 화면 1.5초 뒤 [⏹ 조회 중단] — 지금 화면의 조회(GET)만 취소, 다른 탭 조회·저장(POST 등)은 그대로(저장 중이면 버튼 숨김 — 서버는 저장했는데 화면은 실패로 보이는 것 방지). 취소는 AbortError('조회를 중단했습니다.') → useAbort 는 null, 오류 창은 '조회를 중단했습니다.'. 서버에서 이미 시작된 DB 조회는 끝날 때까지(최대 120초) 돈다 — 서버 쪽 취소는 미구현(개발 이력 기재). 시험: 가짜 fetch 로 같은 화면 조회만 끊기고 저장·다른 화면 조회는 완료, 빌드 통과. 화면 137곳이 공용 LoadingOverlay 를 써서 따로 고칠 곳 없음.

### [2026-10-16.16] [CCSFG] 고객관리 구매 내역 분석 신규 전환 + PbGrid 그룹 꼬리줄
- **파일**: `backend/business/customer_bsn_goods_rtv_db.py`·`customer_bsn_goods_rtv_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/srd/`(d_customer_rtv·d_customer_1row_rtv·d_customer_entry_rtv·d_customer_entry_goods_rtv, srd_bundle 재생성), `frontend/src/CustomerBsnGoodsRtv.jsx`(신규), `frontend/src/pbdw/PbReport.jsx`(PbGrid trailer.N — 공용), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_customer_bsn_goods_rtv.html`(신규)·`index.html`, `backend/dev_history_data.py`, `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB `w_customer_bsn_goods_rtv`(ccCustomer.pbl) 조회 전용 — 왼쪽 고객 찾기 + 탭1 일자별 구매 내역(d_customer_1row_rtv 고객 한 줄 + d_customer_entry_rtv 방문·적립·사용) / 탭2 구매 상품 합계(d_customer_entry_goods_rtv, 매장별 소계, 기간 기본 오늘). PB 는 고객 목록에 브랜드 고객 전부(67칸, 주민·계좌 포함)를 불러와 화면에서 거름 → `master_data/customer_cret_db.fetch_customer_list`(서버 LIKE 검색·상한 1만·주민/계좌 제외) 재사용, ID·이름·전화·유효 포인트만 `mask_customer` 로 가려 응답. 고객 정보·내역도 보이는 칸만 + 가림, 원본은 `_can_unmask` 권한자 요청 때만, 매장(S·U) 계정은 `_scope_shop_user` + 고객 매장 확인(고객 ID 직접 입력 차단). 한 명만 나오면 자동 선택(PB). 탭2 매장 CASE → 매장 목록 IN. PbGrid 공용: 그룹 꼬리줄(trailer.N, 그룹 소계) 표시. SHOWPLAN CUSTOMER·CUSTOMER_ENTRY·SHOP·GOODS·BSN_GD·BSN_MST 모두 Seek, FMTONLY 통과. 가짜 자료 캡처로 고객 줄·내역·매장 소계·합계 확인.

### [2026-10-16.15] [CCSFG] 고객관리 가입 고객 분석 신규 전환 + PbGrid 체크박스 표시
- **파일**: `backend/business/customer_cret_rtv_db.py`·`customer_cret_rtv_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/srd/`(d_customer_cret_rtv·d_customer_cret_shop_rtv·d_customer_minor_dddw_list·_rtv, srd_bundle 재생성), `frontend/src/CustomerCretRtv.jsx`(신규), `frontend/src/pbdw/PbReport.jsx`(체크박스 ☑/☐ — 공용), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_customer_cret_rtv.html`(신규)·`index.html`, `backend/dev_history_data.py`, `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB `w_customer_cret_rtv`(ccCustomer.pbl) 조회 전용 2탭 — 가입 고객 조회(d_customer_cret_rtv: 가입일 기간·고객 분류(d_customer_minor_dddw_list, 브랜드 공통 분류)·전체/가입/탈퇴) / 매장별 가입 현황(d_customer_cret_shop_rtv, 가입 수·매출·미수·방문과 %). 기간 기본 올해 1월 1일 ~ 오늘, 목록 pbTerm(user·today·yearOfYesterday·monthA·lastMonthA). 개인정보: PB SQL 이 주민/사업자등록번호·계좌번호·주소까지 읽으므로 화면에 보이는 detail 칸(+정렬 키)만 응답, `mask_utils.mask_customer` 로 이름·전화·이메일·메모 가림, 원본은 `customer_cret_router._can_unmask` 권한자 + [원본 보기] 요청 때만, 매장(S·U) 계정 `_scope_shop_user` 매장 고정(webCC 고객관리와 같은 규칙). 분류 칸은 서버가 dddw 이름표(csmr_id → 이름)를 같이 보냄. PbGrid 공용: PB 체크박스 편집 스타일(checkbox.on/off) → ☑/☐(코드표 표시값이 빈칸이던 메일·문자·정보·결혼·탈퇴). SHOWPLAN CUSTOMER·SHOP·CUSTOMER_MINOR Seek(CUSTOMER 는 PK (H_ID, CS_ID) 범위 — PB 와 같음, 인덱스 추가 권장 백로그). 가짜 자료 캡처로 두 탭·체크박스·이름표·합계 확인. #37·#40·#41 은 저장 화면이라 S 결과 대기로 미룸(백로그).

### [2026-10-16.14] [CCSFG] 개발 이력 내용 파일 .json → .py (운영 배포 대상)
- **파일**: `backend/dev_history_data.py`(← `backend/dev_history.json` 변환·삭제), `backend/dev_history_router.py`, `frontend/src/DevHistory.jsx`·`frontend/public/manual/screens/_template.html`(주석), `CLAUDE.md`(§21), `docs/ccsfg-dev-backlog.md`
- **내용**: 사용자 지시 "바꿔줘". 백엔드 배포가 *.py *.txt *.example 만 복사해 dev_history.json 이 운영에 안 올라가던 것 → 같은 내용을 `dev_history_data.py` 의 `ENTRIES` 목록으로(16건). 라우터는 파일을 import 하지 않고 ENTRIES 값만 `ast.literal_eval` 로 읽음(코드 실행 없음, 요청마다 읽어 고치면 재시작 없이 반영 — JSON 때와 같음). 배포 스크립트 수정 없이 PB 양식(srd_bundle.py)·개발 이력 모두 운영 배포 대상이 됨.

### [2026-10-16.13] [CCSFG] 경영관리 매장별 매입비율 신규 전환
- **파일**: `backend/business/sorder_bsn_mst_mix_db.py`·`sorder_bsn_mst_mix_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/srd/d_sorder_bsn_mst_mix_cross_mj.srd`·`d_sorder_bsn_mst_mix_cross.srd`(참고용, srd_bundle 재생성), `frontend/src/SorderBsnMstMix.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_sorder_bsn_mst_mix_rpt.html`(신규)·`index.html`, `backend/dev_history.json`, `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB `w_sorder_bsn_mst_mix_rpt`(ccBussiness_Etc.pbl) 보이는 탭 '매출 매입 비율' — 중분류(d_sorder_bsn_mst_mix_cross_mj, 기본)/소분류(d_sorder_bsn_mst_mix_cross) 라디오(바꾸면 표 비움, PB 와 같음). 두 DW 가 교차표(processing=4, crosstab.dynamic)라 PbGrid 불가 → 서버에서 PB 교차표 정의대로 펼침(columns = gdmr_sort_no·gdmr_nm 정렬, rows = 매장, values = 금액·비율) 후 DataGrid. 하단 PB footer 식(합·avg·sum(sog)/sum(sbg)*100·분류 비율 avg 값 있는 매장). 기간 기본 이번 달 1일 ~ 어제(PB em_to), 목록 pbTerm A형. PB SQL 하위 조회 4곳에 본사·브랜드·매장 조건이 없어 전 본사를 기간만으로 훑던 것 → 매장 목록 IN 을 안쪽에도(결과 동일). 비율 분모 0 → NULLIF(빈칸). PB 숨긴 탭 3개·ue_save(숨긴 탭2 용)·숨긴 상품칸·인쇄 미이식. FMTONLY 결과 칸 11개 PB 와 같음, SHOWPLAN STT_BSN_MST·SO_GOODS·GOODS·GOODS_MINOR·GOODS_MAJOR·EXPENSE·EXPENSE_ENTRY·SHOP 모두 Seek. 펼치기 단위 시험(분류 정렬·빈 칸). 매뉴얼은 쉬운 말·달라진 점 없이, PB 차이는 개발 이력.

### [2026-10-16.12] [CCSFG] 운영 서버에 PB 원본(.srd) 없이 동작 — srd_bundle.py
- **파일**: `backend/pbdw/srd_parser.py`(`_parse` 분리·`build_bundle`·`bundle_stale`·묶음 읽기), `backend/pbdw/srd_bundle.py`(자동 생성, 83개 양식), `docs/tools/sync_pb_srd.py`(복사 후 묶음 자동 생성, `--bundle`), `docs/tools/pb_srd_list.txt`(← `backend/pbdw/srd/_list.txt` 이동), `CLAUDE.md`(§23)
- **내용**: 사용자 지시 "운영 서버에 PB 원본 파일만 없으면 된다". 백엔드 배포가 *.py *.txt *.example 만 복사해 .srd 가 운영에 안 올라가던 문제를, .srd 를 올리는 대신 해석 결과를 압축한 `srd_bundle.py`(zlib+base64 JSON, 원본 해시 포함)로 해결 — 배포 스크립트 변경 없음. `load_spec` 은 .srd 가 있으면(개발 PC) 파일, 없으면(운영) 묶음을 읽음. 개발 서버 시작 시 .srd 와 묶음 해시가 다르면 경고. 목록 파일을 srd 폴더 밖으로 옮겨 운영에 srd 폴더 자체가 생기지 않게 함. 화면으로 가는 배치 사양에 SQL 이 빠지는 것은 그대로. 확인: 83개 양식 .srd 해석 결과 = 묶음 결과 완전 일치, srd 폴더가 없는 상태(운영 흉내)에서 load_spec·exists·public_spec 정상.

### [2026-10-16.11] [CCSFG] [SQL 보기]도 아이디가 정확히 CC 인 계정만
- **파일**: `backend/sql_view.py`, `backend/common_db.py`(주석), `frontend/src/Mdi.jsx`, `frontend/src/sqlView.js`·`SqlViewDialog.jsx`·`ccUser.js`(주석·문구), `CLAUDE.md`(§27)
- **내용**: 사용자 지시 "SQL 보기도 반영". 기록(start_recording)·열람 API(/api/sql-view/recent)·화면 메뉴(setSqlViewContext cc) 모두 CC 계정 4종 → `is_cc_owner`/`isCcOwner`(아이디 CC). 다른 CC 계정(CC2·CCAK 등)은 이제 연결을 감싸지 않고 헤더도 붙지 않음. 시험: 가짜 DB 임시 서버(8199) — 아이디 cc 기록 1건 200, CCTEST(master)·일반 403. 빌드 통과.

### [2026-10-16.10] [CCSFG] 개발 이력은 아이디가 정확히 CC 인 계정만 + 아이디 CC 판별 공통화
- **파일**: `backend/common_db.py`(`is_cc_owner`), `backend/dev_history_router.py`, `backend/dev_history.json`, `frontend/src/ccUser.js`(`isCcOwner`), `frontend/src/Mdi.jsx`, `frontend/src/DevHistory.jsx`, `CLAUDE.md`(§21)
- **내용**: 사용자 지시 "아이디가 정확히 CC 인 계정만 보이게". 개발 이력 링크·API 를 CC 계정 4종 → 아이디 CC(대소문자 무시, CC 계정 종류이면서 username = 'CC')로 좁힘. Mdi 에 따로 있던 아이디 CC 판별(DDL 관리·QR 발행 버튼)도 공통 `ccUser.isCcOwner` 로 바꿈(동작 동일). [SQL 보기]는 CC 계정 4종 그대로. 시험: 가짜 DB 임시 서버(8199) — 아이디 cc 200, CCTEST(master) 403, 일반 403, 비로그인 401. 빌드 통과.

### [2026-10-16.09] [CCSFG] 개발 이력(CC 계정 전용) 신설 + 매뉴얼에서 '예전 프로그램과 달라진 점' 제거
- **파일**: `backend/dev_history.json`·`backend/dev_history_router.py`(신규), `backend/main.py`(라우터 등록), `frontend/src/DevHistory.jsx`(신규), `frontend/src/Mdi.jsx`(왼쪽 메뉴 하단 [개발 이력] — CC 계정만, PAGE_MAP `ccsfg_dev_history`), `frontend/public/manual/screens/*.html` 12개·`_template.html`·`index.html`(6장 레시피 수정 줄 이동), `CLAUDE.md`(§21), `docs/ccsfg-dev-backlog.md`(배포 확인 필요)
- **내용**: 사용자 지시 "매뉴얼에 예전 프로그램과 달라진 점은 쓰지 말고, 개발 이력을 따로 만들어 CC id 로그인 사용자만 보게". 매뉴얼 화면 페이지에서 해당 절 삭제(틀 포함). 그 내용과 레시피 분석 PB SQL 수정 등 15건을 `backend/dev_history.json` 으로 옮김(PB 화면 ID·메뉴 ID·날짜·구분 신규 화면/수정/공통). 매뉴얼은 누구나 여는 정적 파일이라 개발 이력은 서버 API `/api/dev-history`(CC 계정 아니면 403, 비로그인 401, 요청마다 파일 읽음)로만 제공. 화면은 날짜별 카드·구분 선택·검색. 메뉴 DB 에 넣지 않고(운영 DB 쓰기 금지) Mdi 사이드바 하단에 CC 계정(isCcUser)에게만 링크. 시험: 가짜 DB 임시 서버(8199)로 CC 200·일반 403·비로그인 401, 빌드 통과. 발견: 백엔드 배포 robocopy 대상이 *.py *.txt *.example 뿐이라 `pbdw/srd/*.srd`(83개)와 `dev_history.json` 이 운영에 안 올라감 → 백로그(사용자 확인).

### [2026-10-16.08] [CCSFG] 레시피 분석 PB SQL 바로잡기 (사용자 결정 '바르게 수정')
- **파일**: `backend/business/bsn_goods_bom_rtv_db.py`(OVERRIDE_SQL 2개), `frontend/public/manual/screens/m_bsn_goods_bom_rtv.html`, `frontend/public/manual/index.html`(6장), `docs/ccsfg-dev-backlog.md`, `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`
- **내용**: PB d_bsn_goods_bom_rtv_gd/_bom SQL 의 문제 4가지를 pbdw OVERRIDE_SQL 로 고침(배치·칸은 SRD 그대로, 결과 칸 23개 순서 동일 — FMTONLY 확인). ① 판매 STT_BSN_GD(일자별)와 구매 SO_GOODS(건별)를 동시에 LEFT JOIN 해 판매 수량 × 구매 건수로 부풀던 것 → 판매는 상품별, 구매는 재료별로 먼저 합계(둘 다 PK (H,S,SHOP,일자) Seek) 후 조인 ② 탭1 GOODS.SHOP_ID=매장 + GOODS_BOM.SHOP_ID=레시피 기준 매장 모순으로 cc_stk_st S·C 아닌 매장은 항상 0건 → 상품·레시피·분류를 레시피 기준 매장에서(탭2 와 같은 방식), 판매·구매는 고른 매장 ③ 원가: 기간 구매 수량이 있으면 구매 금액 ÷ 수량, 없으면 재료 원가로 '원가' 칸과 투입 금액 계산을 통일(PB 는 원가 칸 0·투입 금액은 재료 원가, 구매 수량 합 0 이면 0 나누기 오류) ④ 탭2 구매를 레시피 기준 매장('ALL' → 늘 비어 있음)이 아닌 고른 매장에서. 같은 재료·같은 양 중복 레시피는 PB 처럼 한 줄(GROUP BY 유지, 판매·구매 MAX). SHOWPLAN 레시피 기준 ALL/매장 두 경우 모두 GOODS·GOODS_BOM·GOODS_BOM_ENTRY·GOODS_MINOR·SHOP·STT_BSN_GD·SO_GOODS Seek. 매뉴얼 '예전 프로그램과 달라진 점'에 쉬운 말로 기재.

### [2026-10-16.07] [CCSFG] 사용자 매뉴얼 전체를 쉬운 말로 다시 씀
- **파일**: `frontend/public/manual/index.html`(1~3장·4장 안내·5장·목차), `frontend/public/manual/screens/*.html` 12개(봉사료 분석·테이블 매출분석·매장별 분석·마감&실시간 차이 분석·기간 대비 분석·매장별 일자분석·영업일보·방문객 유형 분석·상품 영업 분석·육류빌/식사빌 현황·슈퍼바이저 관리·레시피 분석), `screens/_template.html`, `CLAUDE.md`(§21 쉬운 말로 쓰기)
- **내용**: 사용자 지시 "매뉴얼은 최대한 쉽게 알아들을 수 있게, 기존 것 포함". 화면 페이지를 같은 순서(이럴 때 씁니다 → 따라 하기 → 화면 보는 법 → 알아 두세요 → 예전 프로그램과 달라진 점)로 통일, 개발 용어(그리드·조회 조건·필수·공급가액·보안그룹·매장 목록으로 찾도록 바꿈 등)를 쉬운 말로, PB 화면 ID 는 HTML 주석으로. 내용은 기존 확인된 사실만 옮김. 바로잡음: 마감&실시간 차이 분석 '합계 줄 없음' → 2026-10-15 이후 합계 나옴, 봉사료 Memo 길이 안내는 칸에 마우스를 올리면 보임(표 편집 칸). 첫 화면 3장에 엑셀 버튼 화면·기간 목록 설명 추가, 3.5.1 → 3.6 안내 창 / 3.7 인쇄로 번호 정리(위치 이름 #common-* 유지). 화면 페이지는 스크립트 한 번으로 공통 틀 생성, 캡처로 모양 확인.

### [2026-10-16.06] [CCSFG] 영업분석 레시피 분석 신규 전환 + PbGrid 그룹 머리줄·숨김 칸·noSum
- **파일**: `backend/business/bsn_goods_bom_rtv_db.py`·`bsn_goods_bom_rtv_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/srd/`(d_bsn_goods_bom_rtv_gd·_bom, d_so_mr_mj_dddw_rtv·d_so_major_dddw_list·d_so_minor_dddw_list_arg), `frontend/src/BsnGoodsBomRtv.jsx`(신규), `frontend/src/pbdw/PbReport.jsx`(PbGrid 공용), `frontend/src/pbdw/pbExpr.js`(isSelected), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_bsn_goods_bom_rtv.html`(신규)·`index.html`, `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`, `CLAUDE.md`(§26)
- **내용**: PB `w_bsn_goods_bom_rtv`(ccBussiness_Etc.pbl) 조회 전용 2탭 — 상품-재료내역(d_bsn_goods_bom_rtv_gd, 상품 그룹: 판매 수량·총액·투입 금액 합·이익·이익률 / 재료 줄) · 재료-상품내역(d_bsn_goods_bom_rtv_bom, 재료 그룹 / 사용 상품·%). PB ue_retrieve 대로 SHOP.cc_stk_st 'S'·'C' 면 레시피 기준 매장 = 매장, 아니면 'ALL'. 품목명 검색(PB sle_gd_nm, 탭1 만). PB 대분류·중분류 선택칸은 필터 식이 DW 에 없는 칸(gdmr_id·goods_minor_gdmj_id)이라 PB 에서도 미동작 → 미이식(매뉴얼 기재). PbGrid 공용 보강: ① 그룹 머리줄(header.N) 표시 ② PB 가 detail 에 흰 글자로 숨긴 칸은 빈칸 ③ 자동 합계는 그룹 머리줄 값 기준 그룹당 1회·숨김 칸 제외 ④ 밴드 높이 밖 객체는 고르지 않음(footer '선택 줄 수'가 '0' 으로 보이던 것) ⑤ `noSum` 화면 지정(단위가 섞인 투입량·재료량, 반복 값 구매량·구매합계·탭2 판매 수량·총액). pbExpr `isSelected()` = false. SHOWPLAN SHOP·GOODS·GOODS_BOM·GOODS_BOM_ENTRY·GOODS_MINOR·STT_BSN_GD·SO_GOODS 모두 Seek, FMTONLY 통과. 확인 필요(PB 그대로 둠): 탭1 SQL 은 cc_stk_st 가 S·C 아닌 매장이면 항상 0건, 판매(STT_BSN_GD 일자별)·구매(SO_GOODS 건별)를 같이 LEFT JOIN 해 판매 수량이 구매 건수만큼 곱해질 수 있음. 가짜 자료 캡처로 두 탭·그룹 합계 확인, 기존 PbGrid 화면(#23·#24·#32) 합계 변화 없음.

### [2026-10-16.05] [CCSFG] [SQL 보기] 화면마다 마지막 조회만 보관
- **파일**: `backend/sql_view.py`, `frontend/src/SqlViewDialog.jsx`, `CLAUDE.md`(§27)
- **내용**: 사용자 지시 "제일 마지막만 남겨줘, 이전 것은 필요 없음". 사용자별 최근 30건 → 화면(메뉴)마다 마지막 조회 1번만 보관, 새 조회가 오면 그 화면의 이전 기록을 버림. 조회 버튼 한 번에 API 여러 개를 동시에 부르는 화면(병렬 조회)을 위해 시작 시각 2초 안의 요청은 같은 조회로 묶고, 이전 조회가 늦게 끝나 들어오면 버림. 보관 화면 수 최대 30(가장 오래 안 본 화면부터 정리). 기록은 서버 메모리만(재시작 시 사라짐). 묶음·교체·늦은 요청·화면별 조회 단위 시험.

### [2026-10-16.04] [CCSFG] CC 계정 [SQL 보기] (조회 SQL 만) + CC 계정 판별 공통화
- **파일**: `backend/sql_view.py`(신규), `backend/common_db.py`(`CC_AUTH_TYPES`·`is_cc_user`, `get_db` 기록 연결), `backend/main.py`(라우터 등록), CC 목록 공통화 `backend/ai/core/ai_scope.py`·`business/stt_bsn_mst_router.py`·`crm/_crm_common.py`·`ddl_change_mng_router.py`·`etcRtv/PrepaidCardRtv_router.py`·`expense/expense_auth.py`·`kiosk_ctrl_router.py`·`master_data/customer_cret_router.py`·`master_data/gift_coupon_cret_router.py`·`shop_cfg/cfg_accdt_db.py`·`shop_mng_router.py`, `frontend/src/ccUser.js`·`sqlView.js`·`SqlViewDialog.jsx`(신규), `frontend/src/fetchUtils.js`·`Mdi.jsx`·`DataGrid.jsx`(공용), CC 판별 공통화 `GiftCouponCret.jsx`·`HsbCret.jsx`·`PageToolbar.jsx`·`PrepaidCardRtv.jsx`·`ShopCfgCret.jsx`·`SttBsnMst.jsx`·`CustomerCret.jsx`, `CLAUDE.md`(§4·§23·§27 신규)
- **내용**: 사용자 요청 — CC ID 로그인 시 리포트 화면 오른쪽 버튼(엑셀 전환 메뉴)에서 그 리포트의 SQL 보기, **조회만**. 서버: `get_db()` 가 CC 계정 + GET 요청일 때만 연결·커서를 얇게 감싸 SELECT/WITH…SELECT 문을 ? 에 값을 채운 문장·실행 ms 로 기록(저장·SELECT INTO·EXEC·SET 제외), 사용자별 최근 30건 서버 메모리만. `/api/sql-view/recent` 는 CC 계정 본인 기록만(일반 계정 403·비로그인 401). 화면: CC 계정 요청에만 `X-Screen-Id`(지금 메뉴 ID) 헤더 → 화면별 기록, DataGrid 오른쪽 버튼 메뉴에 [🧾 SQL 보기], 표 밖(PB 양식·PbGrid·차트)은 Mdi 공통 오른쪽 버튼 메뉴. 팝업: 최근 순 요청(경로·조건·SQL 수·ms), SQL 별 [복사], '모든 화면' 보기. 일반 계정은 연결을 감싸지 않아 동작 변화 없음. CLAUDE.md §23 'SQL 을 보내지 않는다' 규칙에 CC 예외 명시(사용자 승인). CC 계정 목록(master·date_pw·admin·bixdev)이 백엔드 11파일·프론트 9곳에 복사돼 있던 것을 `common_db`·`ccUser.js` 로 공통화(동작 동일, 모두 `in` 비교). 시험: 판별·값 채우기 단위 시험, 가짜 DB 풀 임시 서버(8199)로 CC 계정 기록·일반 계정 403·비로그인 401·채운 SQL 에 남은 ? 0개 확인(운영 DB 접속 없음), 빌드 통과.

### [2026-10-16.03] [CCSFG] 영업분석 슈퍼바이저 관리 신규 전환 + PbGrid 칸 넘침 처리
- **파일**: `backend/business/sv_visit_entry_rtv_db.py`·`sv_visit_entry_rtv_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/srd/d_sv_visit_entry_rtv.srd`, `frontend/src/SvVisitEntryRtv.jsx`(신규), `frontend/src/pbdw/PbReport.jsx`(PbGrid 공용 — 칸 폭), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_sv_visit_entry_rtv.html`(신규)·`index.html`, `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB `w_sv_visit_entry_rtv`(ccBussiness_Etc.pbl) 조회 전용 — 보이는 탭 '매장 방문 분석'(d_sv_visit_entry_rtv: SUSER_SV_VISIT_ENTRY 방문·퇴점 카드번호, 실 방문·퇴점 일시, 머문시간(분), 메모 + 브랜드·매장·직원 이름) PbGrid 그대로(정렬 방문일·순번·직원ID, footer 건수, 머문시간 자동 합계). PB 숨김 탭2(구매 상품 분석, 조회 코드 없음) 제외. PB 이름 검색 sle_1(ue_filter: '!' 로 시작하면 NOT LIKE)은 PbGrid filter 로 — 건수·합계·엑셀이 거른 행 기준. 브랜드는 PB 에서 필수 검사 주석 → 선택, 비면 본사 전 매장 목록으로 매장 IN(SHOP h_id Seek). 기간 목록은 방문객 유형 분석과 같은 식(pbTerm A형). SHOWPLAN SUSER_SV_VISIT_ENTRY(PK H_ID,SV_DT,SHOP_ID,SV_NO)·SHOP·SUBSIDIARY·SUSER 모두 Seek, FMTONLY 통과. §24: 일시 칸(PB 너비 132px)에서 '2026-10-02 오전 10:05:00' 끝이 잘림 → PbGrid 칸 폭을 PB 너비 최소·넘치면 넓힘(상한 PB×2·240px, 넘으면 … + 마우스 올리면 전체)으로 변경. PbGrid 사용 5개 화면 공통, 가짜 자료 캡처로 #23·#24·#32 확인(기존 화면 모양 변화 없음).

### [2026-10-16.02] [CCSFG] 영업분석 육류빌/식사빌 현황 신규 전환 + 슈퍼바이저 담당 매장 공용 + 매장 CASE 패턴 확대
- **파일**: `backend/business/bsn_mst_custom_bill_rtv_db.py`·`bsn_mst_custom_bill_rtv_router.py`(신규), `backend/business/__init__.py`, `backend/common_db.py`(`supervisor_shop_filter` 신규), `backend/pbdw/pbdw_db.py`(`_SHOP_CASE` 패턴 확대), `backend/pbdw/srd/d_bsn_mst_custom_bill_rtv.srd`, `frontend/src/BsnMstCustomBillRtv.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_bsn_mst_custom_bill_rtv.html`(신규)·`index.html`, `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB `w_bsn_mst_custom_bill_rtv`(ccBussiness_Etc.pbl) 조회 전용 — 매장·판매일자별 전체빌·전체매출, 육류빌(goods_minor.if_id='MAIN' 상품이 든 영수증)·육류매출, 식사 = 전체 - 육류(PB 계산 칸·footer 합계 그대로, PbGrid). 기간 기본 이번 달 1일~오늘, 목록 사용자 선택·오늘·어제·이번달(말일까지)·지난달(pbTerm monthB/lastMonthB). PB 창 f_supervisor_merge 대응 공용 `common_db.supervisor_shop_filter()` — 슈퍼바이저(ccu_st 'V')는 SHOP_SV 담당 매장과 교집합(결과 동일, SHOP_SV PK Seek). webCC 일 매출 상세 현황(BmBgBcBdDay)도 PB 에서 같은 제한을 쓰므로 보정 시 적용 예정. PB 매장 조건 `CASE WHEN :shop_id = 'ALL'`·`CASE :shop_id WHEN 'ALL'` 형식도 매장 목록 IN 으로 바꾸도록 엔진 패턴 확대(SRD 전체 62곳 일치). PB 두 번 클릭(영수증 상세)은 DW 에 bsn_no 칸이 없어 PB 에서도 동작하지 않음 → 미이식(매뉴얼 기재). sct_rtv_st 'R' 칸 숨김은 신화 계정 모두 'F' 라 해당 없음. SHOWPLAN SHOP_SV·SHOP·BSN_MST·BSN_GD·GOODS·GOODS_MINOR 모두 Seek, FMTONLY 통과. 가짜 자료 2배 캡처로 칸·정렬·식사 계산·합계·글자 잘림 없음 확인.

### [2026-10-16.01] [CCSFG] 영업분석 상품 영업 분석 신규 전환 + PB 기간 목록 공용화
- **파일**: `backend/business/bsn_gd_mng_rtv_db.py`·`bsn_gd_mng_rtv_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/srd/d_bsn_gd_mng_gdmr_rtv.srd`, `frontend/src/BsnGdMngRtv.jsx`(신규), `frontend/src/pbTerm.js`(신규 공용), `frontend/src/CustomerStyleRtv.jsx`·`BsnFreeform.jsx`(pbTerm 사용), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_bsn_gd_mng_rtv.html`(신규)·`index.html`, `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB `w_bsn_gd_mng_rtv`(ccBussiness_Etc.pbl) 보이는 탭 1개(d_bsn_gd_mng_gdmr_rtv) 전환 — 분류별 매출·수량·%, 분류 안 최고 매출 상품·최고 수량 상품. PB 상품 선택칸은 ue_retrieve 에서 안 써서 제외, 숨김 탭 3개 제외. DB 부하: PB SQL 은 분류 한 줄마다 품명 상관 하위 쿼리 2개가 기간 전체 STT_BSN_GD 를 재집계 → ①분류 집계 ②상품별 기간 합계 ③상품명 3회 조회로 결과 동일하게 분해(품명 매칭은 서버), 매장 CASE → 매장 목록 IN. SHOWPLAN GOODS·STT_BSN_GD·SHOP·GOODS_MINOR 모두 Seek. 1등 동률 시 PB 는 TOP 1(정렬 없음)이라 미정 → 상품 ID 순(매뉴얼 기재). PB 기간 목록 계산식(창마다 다른 이번달·지난달 식 A/B)을 `pbTerm.js` 로 모아 3개 화면이 공유(계산 결과 동일). 가짜 자료 캡처로 칸·PB 합계·자동 합계 확인.

## 2026-10-15

### [2026-10-15.08] [CCSFG] 모든 리포트 하단 숫자 합계 (비율 제외) + 지침 §26
- **파일**: `frontend/src/sumRule.js`(신규), `frontend/src/DataGrid.jsx`(공용 — 합계 판별), `frontend/src/pbdw/PbReport.jsx`(PbGrid 자동 합계), `frontend/src/BsnGapAnalisys.jsx`·`BsnCclTermAnalysis.jsx`(상세)·`DeadStock.jsx`(C등급)·`StoreAuditReport.jsx`(불합격 TOP) 합계 켬, `frontend/public/manual/index.html`(3.3·6장), `CLAUDE.md`(§26 신규)
- **내용**: 사용자 지시 "모든 리포트 하단에 숫자 데이터 합계, 비율 제외 — 지침에". 조사: DataGrid 합계는 기본 켜짐이나 ① 리포트 표 4개가 꺼 둠 ② type:'num' 비율·단가·평균·번호 칸 67개(예: 상품 분석 %·실 단가, 판매번호, 순번)가 그대로 더해지고 있었음. 공용 판별 규칙(sumRule.js — 제목 우선: 비율·단가·평균·번호 제외, 금액·수량·건수 제목은 더함)으로 DataGrid·PbGrid 를 함께 처리. PbGrid 는 PB 원본 합계 없는 숫자 칸을 자동 합계(percent·나누기·getrow 식 제외). 합계를 끈 채 두는 표: 기간 대비 분석·입출금 손익계산서·매장별 일자분석(사유 지침에 기록). 화면 숫자 칸 1004개로 판별 결과 점검, 방문객 유형 분석 그리드 캡처로 확인.

### [2026-10-15.07] [CCSFG] 영업분석 방문객 유형 분석 신규 전환 + pbdw 매장 Seek·PbGrid footer
- **파일**: `backend/business/customer_style_rtv_db.py`·`customer_style_rtv_router.py`(신규), `backend/business/__init__.py`, `backend/pbdw/pbdw_db.py`(`apply_shop_seek`, `retrieve(seek_shops=)`), `backend/common_db.py`(`shop_ids_for_seek` 분리 — `build_shop_seek_filter` 도 사용), `backend/pbdw/srd/`(d_customer_style_* 4개), `frontend/src/CustomerStyleRtv.jsx`(신규), `frontend/src/pbdw/PbReport.jsx`(PbGrid footer 합계), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_customer_style_rtv.html`(신규)·`index.html`, `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`, `CLAUDE.md`(§23)
- **내용**: PB `w_customer_style_rtv`(ccBussiness_Etc.pbl) 조회 전용 2탭 — 방문 유형 분석(d_customer_style_rtv, 매장 전체 가능) / 구매 상품 분석(d_customer_style_goods_rtv, 매장 1곳 필수·방문 유형 목록 d_customer_style_dddw_list). PB 그리드를 PbGrid 로 그대로(칸·% 식·footer 합계·정렬). 기간 기본 이번 달 1일~오늘, 목록(사용자 선택·오늘·올해·이번달·지난달) PB 계산식 그대로(올해는 어제 기준 연도). DB 부하: PB 매장 CASE 조건을 엔진에서 매장 목록 IN 으로 바꾸는 공용 기능 추가 → SHOWPLAN BSN_MST·BSN_GD·SHOP·CUSTOMER_STYLE·GOODS 모두 Seek, FMTONLY 통과. 가짜 자료 렌더링 캡처로 칸·합계 확인.

### [2026-10-15.06] [CCSFG] 입력 길이 안내 · 오류 창 순화 · 오류 화면 캡처
- **파일**: `frontend/src/inputLimit.jsx`·`errorText.js`·`screenCapture.js`(신규), `frontend/src/AlertDialog.jsx`(공용 — 141개 화면), `frontend/src/DataGrid.jsx`(`col.maxBytes` 선택 옵션), `frontend/src/BsnFreeform.jsx`, `frontend/src/BsnSvcCrgTermRtv.jsx`, `frontend/package.json`(html2canvas 1.4.1), `backend/common_db.py`(`check_varchar_bytes` 문구·조사), `frontend/public/manual/index.html`(3.5·3.5.1·6장), `CLAUDE.md`(§4·§16·§25)
- **내용**: 사용자 신고 — 도레 정보 입력에서 날씨 6자 저장 시 ODBC '문자열이나 이진 데이터는 잘립니다(8152)' 원문 오류. 원인: 2026-10-15.05 길이 검사 코드가 실행 중 백엔드(자동 재시작 아님)에 반영되지 않음 → 백엔드를 --reload 로 재기동. 요청 반영: ① 입력 칸 최대 길이 안내·초과 입력 차단(varchar 바이트, 한글 2) — 도레 날씨 10·기온/미세먼지 100·특이사항 2000, SH/ART 메모 100·2000, 봉사료 지급 메모 200(표 편집 칸 col.maxBytes) ② 오류 창 순화: error 머리말 '❌ 오류'(빨강) → '💬 확인해 주세요'(차분한 회청색), warning '⚠️ 경고' → '💡 안내', DB·서버 원문은 쉬운 문장으로 바꾸고(잘림·중복·참조·교착·시간 초과·연결·로그인·권한) 원문은 '자세히 보기'에 접음, 서버가 만든 한국어 안내는 그대로 ③ 오류 창 [📷 화면 캡처] — 원문을 펼친 채 PNG 다운로드 + 클립보드 복사, 예상 못 한 오류에는 관리자에게 보내라는 안내. 서버 길이 안내 조사 처리('날씨은(는)' → '날씨는') + 넘친 길이 표시. 캡처로 오류 창·입력 안내 모양 확인.

### [2026-10-15.05] [CCSFG] 저장 화면 DB 반영 확인 체계 + 입력 길이 검사
- **파일**: `docs/tools/writecheck.py`(신규), `backend/common_db.py`(`check_varchar_bytes` 신규), `backend/business/bsn_freeform_db.py`·`bsn_freeform_router.py`, `backend/business/bsn_svc_crg_term_rtv_db.py`, `CLAUDE.md`(§25 신규)
- **내용**: 사용자 지시 "등록·수정 화면은 DB 반영 확인 후 다음 개발, 테스트 항목 필수". AI 는 운영 DB 쓰기 금지라 ① writecheck(SHOWPLAN 컴파일만, 실행 안 함·안전장치) ② 사용자 화면 저장 ③ SSMS 확인 SELECT 의 3단계로 정함. 기존 저장 경로 6개(영업일보 SH·ART·ART2 저장, 도레 정보, 마감, 봉사료 지급 추가·수정·삭제) 컴파일 통과·UPDATE/DELETE 키 Seek 확인. 컬럼 대조 중 varchar 바이트 초과 시 저장 전체 실패 위험 발견(WT_ID 10·SB_USER_MEMO 100·MEMO 2000·봉사료 MEMO 200) → 저장 전 바이트 검사로 안내(예: '날씨은(는) 한글 5자…'), 현금실잔액·목표금액 숫자 아님 안내. 테스트 시트에 '등록·수정 DB 반영 확인' 절(S-01~S-10, 확인 SQL 포함) 추가.

### [2026-10-15.04] [CCSFG] 지침 추가 — 리포트·출력물 글자 깨짐 금지 (CLAUDE.md §24)
- **파일**: `CLAUDE.md`
- **내용**: 사용자 지시로 화면 리포트·인쇄·PDF·엑셀 모든 출력물의 글자 잘림·깨짐 방지 규칙을 지침화. 한 줄 칸 세로 자르기 금지(clip-path 가로만), 한글 글꼴·charset 명시, 인쇄 색 유지, 엑셀 xlsx·CSV UTF-8 BOM, 출력물 화면은 인쇄 창과 같은 HTML 고배율 캡처로 확인 후 완료 보고.

### [2026-10-15.03] [CCSFG] PB 양식 인쇄 시 글자 깨짐 수정 (영업일보 등 pbdw 양식 전체)
- **파일**: `frontend/src/pbdw/PbReport.jsx`
- **내용**: 영업일보 인쇄 시 머리줄("영업 일보 업장명: …") 글자가 깨져 보이는 문제(사용자 신고). 원인: PB 원본 칸 높이가 글자 줄 높이보다 낮은 칸이 많은데(예: 10pt 글자에 14px 칸, 전체 SRD 378개) 칸 밖을 위아래까지 잘라 글자 위·아래와 밑줄이 잘림. 한 줄 칸은 가로만 자르고(clip-path) 세로는 넘쳐도 보이게, 줄 높이 1.15 로 변경(여러 줄 칸은 그대로 칸 안에서 자름). SH·BJ·HIS·MPK·DR·ART·CC 기본·AK·KIHA 양식을 인쇄 창과 같은 형태로 고배율 캡처해 잘림 없음 확인.

### [2026-10-15.02] [CCSFG] 매출분석 영업일보 신규 전환 + PB 양식 엔진(pbdw) 신규
- **파일**: `backend/pbdw/`(신규: `srd_parser.py`·`pbdw_db.py`·`pbdw_router.py`·`srd/*.srd` 74개·`_list.txt`), `backend/main.py`(pbdw 라우터), `backend/business/bsn_freeform_db.py`·`bsn_freeform_router.py`(신규), `backend/business/__init__.py`, `frontend/src/pbdw/`(신규: `PbReport.jsx`·`pbExpr.js`·`pbFormat.js`·`pbPrint.js`), `frontend/src/BsnFreeform.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_bsn_freeform.html`(신규)·`index.html`, `docs/tools/sync_pb_srd.py`·`pbdw_check.py`(신규), `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`, `CLAUDE.md`(§4 공통 모듈, §23 신규)
- **내용**: PB `w_bsn_freeform`(ccBsn_stt.pbl) 전체 전환(사용자 결정: 양식 전부·세부 팝업 전부·기간별 탭 포함). 자유 배치 인쇄 양식 12종·하위 양식 약 40개를 손으로 다시 짜지 않고 SRD 원본을 그대로 그리는 공통 엔진을 만듦 — 백엔드는 SRD 해석·원본 SQL 실행(:인자 바인딩, // 주석 제거, 순서 매핑, 하위 양식 nest_arguments), 프론트는 PB 단위 배치·밴드·그룹·sort·sparse·autosize 밀림·계산식(null 전파·for all/group·case 등)·표시 형식(PB 문서 확인: `#,###` 의 0 은 빈칸, hatch 8 = 배경색, 0x080000NN = Windows 시스템 색)·클릭(PB dwo.name 과 같이 SRD 순서상 맨 위). 창 스크립트는 같은 SQL 로 이식: SH 일보 ue_form_sh_new(근무현황·일용직·지출/시재·선수/미수·상품권·봉사료·선불카드·월평균, PB 의 미채움 값(일용직 근무인원·last_mm_sum_amt)도 그대로), ART 제목 이어받기, PTM 분류명 접두, 저장 ue_save(f_bsn_close 'C' 확인 후 update=yes 컬럼만), 마감 p_1(f_bsn_close 'F','ALL' — headquarters.bsn_close_yn='N' 이면 변경 없음), 도레 정보 입력(STT_BSN_MST·BSN_TARGET), 세부 내역 팝업 16종(w_bsn_freeform_sh_popup: 기간 기본값·사입 거르기·근태 dddw). 운영 PB 화면에서 값이 보이는 것에 맞춰 노란 강조 사각형은 값 아래에 깜. PB 저장 키 shop_id 는 조회 SQL 상 ISNULL(if_id, shop_id) 이지만 매장 ID 로 갱신(if_id 가 있으면 PB 는 0건 갱신 오류). DB 부하: SRD 74개 FMTONLY 컬럼 수 전부 일치, SHOWPLAN Scan 은 MPK 양식 고객스타일(신화 미사용 양식) 1곳만 실행 대상(나머지 Scan 2곳 d_so_mr_mj_dddw_rtv·d_trader_dddw_rtv 는 복사만 되고 실행 안 함), SH 스크립트 쿼리 11개 전부 Seek. 렌더링은 SH 실값 모형·전 양식 가짜 자료로 정적 HTML 을 Edge 헤드리스 캡처해 확인.

### [2026-10-15.01] [CCSFG] 매출분석 매장별 일자분석 신규 전환 · 기간 대비 분석 공통 변환 함수 사용
- **파일**: `backend/business/stt_bsn_mst_shop_day_db.py`·`stt_bsn_mst_shop_day_router.py`(신규), `backend/business/__init__.py`, `backend/business/bsn_mst_term_analysis_db.py`, `backend/common_db.py`(사용처 주석), `frontend/src/SttBsnMstShopDay.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_stt_bsn_mst_shop_day.html`(신규)·`index.html`(6장 이력, 기간 대비 분석 포함), `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB `w_stt_bsn_mst_shop_day`(ccBsn_stt.pbl) + `d_stt_bsn_mst_shop_day`(crosstab) 그대로 전환. 행 = 브랜드명·매장명·개점일(ISNULL(shop_open_dt, cret_dt)), 열 = 영업일(yyyy.mm.dd, 자료 있는 날), 값 = sb_real_amt - sb_dst_amt, 행 합계 Grand Total·브랜드 Total 소계·전체 Grand Total, PB sort·sparse 반영. 조회월 1일~말일, 브랜드 빈값 = 본사 전체(PB 브랜드 검사 주석 처리), shop.live_yn='Y'. 보이는 탭 '일자별'만(결제 d_bc_day·할인 d_bd_day 탭 PB 숨김). DB 부하: PB 의 `s_id/shop_id = CASE` 대신 브랜드별 `build_shop_seek_filter` → SHOWPLAN STT_BSN_MST·SHOP·SUBSIDIARY 모두 Clustered Index Seek, FMTONLY 통과. 기간 대비 분석 db 의 자체 Decimal/날짜 변환을 공통 `rows_to_dicts` 로 교체(결과 동일).

## 2026-10-14

### [2026-10-14.12] [CCSFG] 매출분석 기간 대비 분석 신규 전환
- **파일**: `backend/business/bsn_mst_term_analysis_db.py`·`bsn_mst_term_analysis_router.py`(신규), `backend/business/__init__.py`, `frontend/src/BsnMstTermAnalysis.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/m_bsn_mst_term_analysis.html`(신규), `docs/tools/gen_dev_status.py`, `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`
- **내용**: PB `w_bsn_mst_term_analysis`(ccBussiness.pbl) + `d_bsn_mst_term_analysis_week/_month/_year` 그대로 전환. 기준일 하나로 기준 기간(주 일~토 / 월 1일~말일 / 연 1.1~12.31, PB ue_retrieve 계산) 을 정하고 STT_BSN_MST 합계를 비교 기간(주간: 전주·전월·전년 / 월간: 전월·전년 / 연간: 전년·전전년, PB 와 같이 SQL DATEADD) 과 나란히 표시. 증감율 행은 판매횟수·판매총액·매출금액 3칸, 위아래 줄 비교(PB compute 그대로). 월간·연간 DataWindow 는 상세 높이 540 이라 4번째 묶음이 PB 화면에 보이지 않아 3개 기간만 전환. 연간 3번째 줄 제목은 PB 가 '전월' 이지만 자료가 2년 전이라 '전전년' 으로 표시(매뉴얼에 적음). DB 부하: PB 의 SHOP 조인 + `shop_id = CASE` 대신 `build_shop_seek_filter`(매장 목록 IN) → SHOWPLAN 결과 기간별 STT_BSN_MST Clustered Index Seek, FMTONLY 로 바인딩 확인.

### [2026-10-14.11] CCSFG 매출분석 신규 3화면(테이블 매출분석·매장별 분석·마감&실시간 차이 분석) + DB 부하 점검 체계
- **파일**: `backend/business/bsn_mst_stbmr_*`·`bsn_mst_shop_term_anls_*`·`bsn_gap_analisys_*`(신규 db·router), `backend/business/__init__.py`, `backend/business/bsn_svc_crg_term_rtv_db.py`, `backend/common_db.py`(`build_shop_seek_filter`), `frontend/src/BsnMstStbmr.jsx`·`BsnMstShopTermAnls.jsx`·`BsnGapAnalisys.jsx`(신규), `frontend/src/PageToolbar.jsx`(`hideShop`), `frontend/src/Mdi.jsx`, `frontend/public/manual/screens/*`(3개)·`index.html`, `docs/tools/gen_dev_status.py`·`plancheck.py`(신규), `docs/ccsfg-dev-status.md`, `docs/ccsfg-dev-backlog.md`, `CLAUDE.md`(§22)
- **내용**:
  - DB 부하: 시스템 카탈로그로 원장 인덱스 확인(PK = H,S,SHOP,BSN_DT…). 매장 'ALL' 조회가 브랜드 전 기간을 훑는 문제 → 브랜드 매장 목록 IN 으로 바꾸는 `build_shop_seek_filter` 추가, 봉사료 분석에도 적용. 실행 계획(SHOWPLAN, 실행 안 함)으로 신규·봉사료 쿼리 모두 Seek 확인 — 예외 STT_SVC_CRG(인덱스 없음, PB 동일) 백로그 기록. 절차를 CLAUDE.md §22 로.
  - 테이블 매출분석(PB w_bsn_mst_stbmr): 테이블 분류 / 테이블(매장 1곳·결제 완료) / 일자별 분류 합계. 테이블 분류 사용 매장(shop_stbmr_st='Y')을 매장 목록 단계에서 거름. 숨김 탭4 제외. FMTONLY 로 일자별 ORDER BY 오류(8127) 발견·수정.
  - 매장별 분석(PB w_bsn_mst_shop_term_anls): 일별순판매현황 교차표(행 영업일자 × 매장별 순매출 A·객수 B·객단가 C, SUM A·B), KOR/JPN(JPN 매장명 SHOP_IF_NM), 매장 계정 차단(화면·서버 403). 순매출 = SB_VOS_AMT(PB 그대로). 툴바 매장 선택 숨김 옵션 `hideShop` 추가(기본 꺼짐).
  - 마감&실시간 차이 분석(PB w_bsn_gap_analisys): 영수 총 금액 ≠ 마감 금액인 날. 원장을 먼저 (매장, 일자) 합산 후 비교, 브랜드 빈값이면 브랜드별 조회. 합계 줄 없음(PB 동일).
  - 매뉴얼 사용법 페이지 3개·변경 이력, 현황 문서 재생성(화면 열림 51 / 미개발 66) 및 생성 도구 저장소 이동, 신규 화면 설명이 고정 문구로 나가던 생성기 오류 수정.

### [2026-10-14.10] CCSFG 개발 현황 문서 + 메뉴 이름 충돌 수정(상품 예약 등록)
- **파일**: `docs/ccsfg-dev-status.md`(신규), `frontend/src/ccsfgMenuMap.js`, `frontend/src/Mdi.jsx`, `frontend/scripts/gen-manual-menu.mjs`
- **내용**:
  - 기 개발 / 미개발 현황 문서: 1차 117 중 화면 열림 48(webCC 연결 47 + 신규 1, 41%), 미개발 69(C 55·B 14, 하16·중42·상11), 기반 작업 10개 영역, 보정·대조 과제, 공통·운영 과제, 확인 필요 사항. 숫자는 메뉴 SQL·menu-status.json·기획서 분류표에서 자동 집계.
  - 집계 중 발견: PB 메뉴 객체 `m_goods_add_fct_cret` 는 '상품 예약 등록'(w_goods_rst_cret)인데 webCC PAGE_MAP 의 같은 키가 '상품 추가기능 등록' 화면이라 잘못 열림 → 별칭 값 null(연결 안 함) 지원 추가, resolvePage·매뉴얼 생성 규칙 동일하게. 전 메뉴 PB 화면 ↔ 연결 화면 기계 대조 결과 불일치는 이 1건. 사용 가능 52 → 51.

### [2026-10-14.09] CCSFG 사이트 경로 /webcc/ → /ccsfg/ (0단계 명칭 변경) + 매뉴얼에서 '요청 시' 메뉴 제외
- **파일**: `frontend/vite.config.js`, `frontend/src/App.jsx`, `frontend/src/Login.jsx`·`Mdi.jsx`·`prefShop.js`·`GoodsAddFctCret.jsx`·`GoodsEasyCret.jsx`, `frontend/package.json`, `backend/main.py`, `frontend/public/manual/index.html`, `CLAUDE.md`, `docs/ccsfg-spec.md`, `docs/deploy/nginx-ccsfg.conf`
- **내용**:
  - vite base `/ccsfg/`, 개발 프록시 `/ccsfg/api`. 아이콘·매뉴얼 링크는 base 기준이라 자동으로 따라감. 옛 주소 `/webcc/` 는 404.
  - 세션 쿠키 `webcc_session` → `ccsfg_session`, 브라우저 저장소 키 `webcc_*` → `ccsfg_*` (같은 PC·도메인에서 webCC 와 로그인·저장값이 섞이지 않게). 예전 webCC 저장 비밀번호 키는 로그인 화면에서 계속 삭제. CSS 클래스 이름(webcc-sidebar 등)은 webCC 와 비교·이식을 위해 유지.
  - 로그인 후 모바일(또는 768px 미만 창)이면 `/webcc-mobile/` 로 보내던 코드 끔 — CCSFG 는 모바일 없음.
  - 패키지 이름 ccsfg-frontend. 매뉴얼 접속 주소·CLAUDE.md 하위 경로·기획서·Nginx 초안 갱신.
  - 매뉴얼 4장: 사용자 요청으로 '요청 시'(2차·화면 없음) 메뉴를 표에서 제외, 상태는 사용 가능/준비중 두 가지.
  - 확인: 새 주소 200, 옛 주소 404, 매뉴얼·API 프록시 200, 백엔드 재기동(쿠키 이름 변경으로 기존 로그인은 풀림).

### [2026-10-14.08] CCSFG 사용자 매뉴얼 신설 + 메뉴 안내 자동 생성 + 매뉴얼 반영 지침
- **파일**: `frontend/public/manual/index.html`·`manual.css`·`screens/_template.html`·`screens/m_bsn_svc_crg_term_rtv.html`(신규), `frontend/scripts/gen-manual-menu.mjs`(신규), `frontend/package.json`(predev·prebuild), `frontend/src/Mdi.jsx`(MANUAL_URL), `CLAUDE.md`(§21), `docs/ccsfg-dev-backlog.md`
- **내용**:
  - webCC 매뉴얼(회사 홈페이지 링크) 대신 CCSFG 전용 매뉴얼을 사이트 안에 함께 배포(`BASE_URL/manual/index.html`). B 테마, 목차 찾기. 1~3장 시작하기·화면 구성·공통 사용법(코드로 확인한 동작만: 그리드 우클릭 메뉴 이름, 1시간 자동 로그아웃, 매장 계정 잠금 등), 5장 FAQ, 6장 변경 이력.
  - 4장 메뉴 안내는 `gen-manual-menu.mjs` 가 메뉴 SQL·PAGE_MAP·별칭·사용법 페이지를 읽어 `menu-status.json` 생성 → `npm run dev`/`build` 때 자동 실행. 현재 184개 중 사용 가능 52, 사용법 페이지 1.
  - 봉사료 분석 사용법 페이지 작성, 화면별 페이지 템플릿.
  - 사용자 지시로 CLAUDE.md §21 추가: 화면 추가·수정 시 매뉴얼 반영 필수(자동/직접 구분, 작성 원칙).
  - 발견: PB 보안그룹 파일 저장 차단(sctd_file_save_yn)이 웹 그리드에 없음 → 백로그 공통 과제로 기록.

### [2026-10-14.07] CCSFG 업무 화면 틀 B 테마 적용 + 탭 아이콘 경로 수정
- **파일**: `frontend/src/Mdi.jsx`, `frontend/src/sfg-theme.css`, `frontend/index.html`
- **내용**:
  - 탭 아이콘이 안 보이던 원인: index.html 의 `/webcc/favicon.ico` 에 Vite 가 base 를 한 번 더 붙여 `/webcc/webcc/...` 로 요청(webCC 원본부터). `/favicon.ico` 로 바꿔 base 가 한 번만 붙게 함(`/ccsfg/` 변경 후에도 그대로 맞음).
  - 사이드바 로고 CubeCenter → SFG 워드마크 + `CUBE-CENTER · 센터ID`. 날씨 위젯(webCC 전용, PB 없음) 표시·조회 끔(`SHOW_WEATHER`).
  - B 테마(시안 확정안)를 실제 틀에 적용: 사이드바 로고 영역을 다크 그린 띠(금색 밑줄)로 — 시안의 상단 띠 역할. 화면 맨 위 별도 띠는 모든 업무 화면(height:100vh)이 잘려서 채택 안 함. 메뉴 영역 아이보리·대메뉴 나눔명조·선택 메뉴 흰 카드+금색 마름모, 열린 화면 탭 금색 강조, 조회 버튼 안쪽 금색 테두리, 그리드 머리·합계 줄 베이지+금색 선. 기존 v1(어두운 녹색 사이드바) 규칙 교체. `vite build` 통과, 로그인 후 화면은 사용자 확인 대기.

### [2026-10-14.06] CCSFG 탭 아이콘(favicon) 제작
- **파일**: `frontend/public/favicon.ico`(교체), `frontend/public/favicon-512.png`·`apple-touch-icon.png`(신규), `frontend/index.html`
- **내용**: 로그인 B안과 같은 결로 CI 다크 그린(#184221) 둥근 사각형 + 금색(#C9B48A) 가는 테두리 + 아이보리 세리프 'S'. 16~256px 다중 크기 ICO(16px 은 테두리 생략해 선명하게) + 512px PNG + 애플 터치 아이콘. 캐시 갱신용으로 링크 버전 v=3. 공식 로고 수령 시 교체.

### [2026-10-14.05] CCSFG 브라우저 탭 제목 WebCC → CCSFG
- **파일**: `frontend/index.html`
- **내용**: 사용자 요청으로 `<title>`을 CCSFG 로 변경. 탭 아이콘(favicon)은 아직 webCC 아이콘 — 공식 로고 수령 후 교체 예정. 봉사료 분석은 SFGTEST 에 봉사료 데이터가 없어 조회 확인 보류.

### [2026-10-14.04] CCSFG 미개발 메뉴 백로그 + 매출분석 > 봉사료 분석 신규 전환
- **파일**: `docs/ccsfg-dev-backlog.md`(신규), `backend/business/bsn_svc_crg_term_rtv_db.py`·`_router.py`(신규), `backend/business/__init__.py`, `backend/common_db.py`(`rows_to_dicts` 공통 추가), `backend/suser_work/suser_common_db.py`·`_router.py`(staff-list: 사번 IF_ID·`include_retired`), `frontend/src/BsnSvcCrgTermRtv.jsx`(신규), `frontend/src/Mdi.jsx`, `docs/ccsfg-spec.md`
- **내용**:
  - 1차 미개발 70개(C 56 + B 14)를 대메뉴·난이도 순으로 정리한 백로그 작성(상태 표시), A 보정 목록 포함.
  - 봉사료 분석(PB `w_bsn_svc_crg_term_rtv`): 탭1 분석(`d_bsn_svc_crg_term_rtv`, 봉사료 상품 gd_ref_id='SVC_CRG' 판매 내역·화면 컬럼만 조회), 탭2 양식 인쇄 3종(매장별 확인란 4칸 / 봉사료 지급대장 / 친필서명 확인서 빈 양식), 탭3 지급 등록(`stt_svc_crg` 추가·수정·삭제, 직원 불러오기, 원천징수액 5.5%, 월 봉사료 합계·지급 합계·잔액). PB 숨김 탭4 제외. 메뉴ID `m_bsn_svc_crg_term_rtv`.
  - PB 와 다른 점: 매장별 양식 기간은 화면에 표시(PB 는 숨긴 채 탭1 기간 사용), 같은 월·직원 중복 등록을 서버에서도 막음(PB 는 화면 안에서만).
  - 공통화: 행 변환 `common_db.rows_to_dicts()` 신설(신규 화면부터 사용), 직원 선택은 기존 `/api/suser/staff-list` 확장(IF_ID 추가, 퇴사자 포함 옵션 — 기존 호출 영향 없음).
  - 확인: `vite build`, `py_compile`, SQL 은 `SET FMTONLY ON`(데이터 미조회)으로 테이블·컬럼 확인, 미로그인 401 확인. 화면 동작은 사용자 확인 대기. 난이도 하→중 수정.

### [2026-10-14.03] CCSFG 운영 웹서버 Nginx 설정 초안 + webCC 대상 배포 스크립트 차단
- **파일**: `docs/deploy/nginx-ccsfg.conf`(신규), `backend/deploy_backend.ps1`, `backend/deploy_backend.bat`, `frontend/deploy_frontend.bat`, `docs/ccsfg-spec.md`
- **내용**: 신규 서버도 webCC와 같은 Nginx로 결정 → webCC 운영 nginx.conf 의 webCC 블록만 추려 CCSFG 전용 초안 작성(/ccsfg 정적 + /api 프록시, 80→443, gzip·캐시, proxy_read_timeout 150s, 도메인·인증서 ★미정). webCC 에서 가져온 배포 스크립트 3개가 webCC 운영 서버(222.108.98.193, Z: 공유)로 복사하게 되어 있어 CCSFG 에서 실행 시 webCC 운영이 덮어써질 위험 → 첫 줄에서 종료하도록 차단. 스크립트에 서버 비밀번호 평문 포함 사실 기획서에 기록. 기획서 §9-1 운영 웹서버 추가.

### [2026-10-14.02] CCSFG DB 연결 확인 + 한글 인코딩을 Windows 코드페이지 기준으로
- **파일**: `backend/common_db.py`, `backend/.env.example`, `docs/ccsfg-spec.md`
- **내용**: `.env` 연결 문자열로 인증 DB(CUBE_ACCDT)·CC1 센터 DB(CUBECENTER) 접속 확인(SELECT 1만, SQL Server 10.0.1600 = 2008 RTM). 확인 중 `get_conn()`이 실행 드라이브로 인코딩을 골라(H:=cp949, 그 외=utf-8) E: 개발 PC에서 한글 리터럴 쿼리 실패·파라미터 깨짐 발견 → `{SQL Server}` 드라이버가 따르는 Windows 코드페이지 기준 `_db_encoding()`으로 변경(949→cp949, 65001→utf-8, `.env WEBCC_DB_ENCODING` 강제 가능). 기존 webCC 두 환경 결과는 동일. 변경 후 varchar·nvarchar·파라미터 한글 왕복 확인, 백엔드 재기동. webCC 에도 같은 문제 가능(E: 등 H: 외 드라이브의 한국어 Windows).

### [2026-10-14.01] CCSFG 로컬 개발 환경 구성 (.env·venv·requirements)
- **파일**: `backend/requirements.txt`(신규), `backend/.env.example`, `docs/ccsfg-spec.md` (+ 로컬 전용 `backend/.env`, `backend/venv` — git 제외)
- **내용**: webCC `.env` 복사본을 CCSFG 개발용으로 수정 — 문자 실발송 끔(SUREM N), AI 매출 브리핑 푸시 작업 끔(BRIEF_PUSH N), AI 끔·API 키 주석, 메뉴 템플릿 CCSFG. backend 에 requirements.txt 가 없어 import 기준으로 작성(AI 패키지 제외), Python 3.12 venv 설치. uvicorn 기동·`/api/health`·Vite 프록시 확인. 신화 센터ID = CC1(신규 서버 후 CCSFG 예정) 기획서 반영.

## 2026-10-13

### [2026-10-13.09] CCSFG 로그인 화면 B안 적용 + backend .env 양식
- **파일**: `frontend/src/Login.jsx`, `frontend/src/Login.css`(신규), `frontend/src/assets/login-bg.svg`(신규), `frontend/src/sfg-theme.css`, `backend/.env.example`(신규)
- **내용**:
  - 로그인 화면을 확정 시안(로그인 B안)으로 교체. 왼쪽 CI 다크 그린 + 금색 선 배경(떠오르는 해·빛줄기·뻗어 나가는 줄기), 홈페이지 소개 문구·세 사업 영역, 오른쪽 메뉴판식 로그인 카드. 로그인·아이디 저장·비밀번호 변경 로직은 webCC 그대로.
  - 뺀 기능: 비밀번호 저장(localStorage 평문 저장 — 남아 있던 값도 삭제), 모바일 접속 QR·PWA 설치 안내(모바일 범위 밖), 시계·상태 표시.
  - 전역 글꼴을 홈페이지와 같게 나눔스퀘어(본문)·나눔명조(제목)로, 금색 토큰 추가(sfg-theme.css).
  - `.env.example`: 인증 DB·센터 DB(신화 센터만)·메뉴 템플릿 키·관리자 계정·쓰지 않는 webCC 기능 끔(AI·브리핑 알림·문자 발송). 개발 PC·운영 서버가 각자 .env 를 갖는 방식 설명.
  - `vite build` 통과, 개발 서버로 로그인 화면 표시 확인(백엔드 미연결이라 로그인 동작은 미확인).

### [2026-10-13.08] CCSFG 디자인 시안 v2: 로그인 B안 확정, 메인·세부 화면 B 테마
- **파일**: `docs/design/ccsfg-design-v2.html`(신규), `docs/ccsfg-spec.md`
- **내용**: gosfg.co.kr(CI #184221·#A5A099, 베이지 #C8C0B5, 나눔스퀘어·나눔명조) 기준 시안. 로그인 A(중후·성장 그래프)/B(고급 외식·떠오르는 해와 뻗어 나가는 줄기) 중 사용자 선택으로 B 확정. 메인(PB w_mdi_main 구성: 매장별 월 순매출·결제수단 비중·상품 TOP5·일자별 매출·공지)과 세부(일 매출 현황)를 B 테마로 — 녹색은 상단 띠·주요 버튼만, 작업 영역은 밝게. 시안만 작성, 실제 화면(Login.jsx 등) 적용 전.

### [2026-10-13.07] CCSFG 메뉴: 본사 수발주·재고 유형으로 대메뉴 숨김 (PB uo_menu 규칙)
- **파일**: `backend/menu_db.py`, `docs/ccsfg-spec.md`
- **내용**: PB `uo_menu.wf_add_lv1`과 같게 `Headquarters.SORDER_ENV_ST`·`STOCK_ENV_ST`로 수발주관리·수발주관리HQ·재고관리·재고관리HQ 대메뉴를 끄는 `_env_hidden_tops()` 추가(기본값 B/N, 관리자 'A' 예외 동일). 사용자 조회 결과 SHINHWA·SFGTEST 모두 H/H → 수발주관리·재고관리 숨김으로 신화 회신과 일치. 기획서에 확인 결과와 2차 중 실제 요청 가능 범위(28개, 설정상 안 보이는 39개) 반영.

### [2026-10-13.06] CCSFG 메뉴: PB 메뉴 트리 등록 SQL + 템플릿 키 분리 + 권한 숨김 값 PB 규약으로 수정
- **파일**: `db_scripts/ccsfg_menu.sql`(신규), `frontend/src/ccsfgMenuMap.js`(신규), `frontend/src/Mdi.jsx`, `backend/menu_db.py`, `backend/menu_router.py`, `backend/sct_dp_cret_db.py`, `docs/ccsfg-spec.md`
- **내용**:
  - PB `cube_center.pbl/m_main_menu.srm`에서 메뉴 트리를 뽑아 SYS_MENU 등록 스크립트 생성 (H_ID='CCSFG', 대메뉴 13 + 소메뉴 184 = 1차 117 + 2차 67, 이름·순서·구분선 PB 그대로, 제외 메뉴 7개·About 뺌). 재실행 안전(CCSFG 행만 지우고 다시 넣음). 사용자 실행 대상.
  - MENU_ID = PB 메뉴 객체명 — PB 보안그룹 숨김(`SECURITY_DISPLAY.SCTD_MENU_NM`, `uo_menu.sru`)을 그대로 재사용하기 위함. webCC 화면 키와 다른 10개는 `CCSFG_MENU_ALIAS`, 대메뉴 아이콘 3개는 `CCSFG_ICON_ALIAS`로 연결(`Mdi.jsx resolvePage`).
  - 메뉴 템플릿 키를 `menu_db.menu_template_h_id()`(.env `WEBCC_MENU_H_ID`, 기본 CCSFG, 호출 시점에 읽음)로 모아 메뉴 트리·권한 등록이 같이 사용.
  - 권한 등록 숨김 값: webCC는 숨김=`live_yn='N'`으로 저장해 메뉴 트리(`'Y'`=숨김)와 반대였음 → PB `w_sct_dp_cret` 규약(`'Y'`=숨김)으로 수정. webCC에도 같은 문제(엑셀만 막은 메뉴가 트리에서 사라짐).
  - 기획서 §5: 메뉴 결정, 권한 규약, PB 대메뉴 자동 비활성 규칙(`Headquarters.SORDER_ENV_ST`·`STOCK_ENV_ST`) — 신화 "수발주·재고 조회 안 됨"의 원인으로 추정, 확인 SQL 추가.
  - `vite build`, 백엔드 `py_compile` 통과. DB 미연결로 실제 메뉴 표시는 미확인.

### [2026-10-13.05] CCSFG 매출분석 A 13개 PB 대조
- **파일**: `docs/ccsfg-compare-bsn.md`(신규)
- **내용**: PB 화면·DataWindow(탭 숨김, 조회 조건, detail 보이는 컬럼)를 webCC 화면 컬럼과 대조. 13개 모두 A 유지. 보정 큰 화면: 일 매출 현황(컬럼 39개 누락), 상품 분석(ABC 분석·일자별 분류 분석 탭 없음). 탭 누락: 할인 분석(분류별), 결제 분석(현금영수증 조회), 매장별 분석_본사용(매장별 시간대 매출). 시간대 분석 PB 탭 2·3은 숨김이라 대상 아님.

### [2026-10-13.04] CCSFG 기획서: 상품 등록 분기값 확인 결과 반영
- **파일**: `docs/ccsfg-spec.md`
- **내용**: 사용자 조회 결과 SHINHWA·SFGTEST 사용 중 계정 전원 `cc_user.ccu_rtv_st='F'`(외식형), 브랜드 전원 `subsidiary.S_GOODS_ST='S'`. 상품 등록은 `w_goods_cret`(webCC `GoodsCret`)만 전환하고 화면 내부 유통형(`sct_rtv_st='R'`)·`s_goods_st<>'S'` 분기는 제외. 142번 난이도 상→중. 권한 구분(ccu_st H/B/R/S/V)·브랜드(사업부) 구성 메모.

### [2026-10-13.03] CCSFG 기획서: PB 원본 소스 위치·상품 등록 분기 근거 반영
- **파일**: `docs/ccsfg-spec.md`
- **내용**: PB export(`C:\CUBE\CUBE-C-SFG\export`, PBL별 폴더, UTF-16 LE) 위치·읽는 법을 §2-1에 추가. 1차 117개 화면이 export에 모두 있음을 확인하고 대조표에 PBL 열 추가. 상품 등록 분기 근거를 `m_main_menu.srm`·`w_login.srw`에서 확인(`sct_rtv_st` = `cc_user.ccu_rtv_st`, `s_goods_st` = `subsidiary.S_GOODS_ST`)하고, 같은 값으로 화면 내부가 갈리는 화면 목록과 확인용 조회 SQL을 §3-3에 추가.

### [2026-10-13.02] CCSFG 착수: 기획서 작성 + SFG 디자인 토큰 적용 + 일 매출 현황 시안
- **파일**: `docs/ccsfg-spec.md`(신규), `frontend/src/sfg-theme.css`(신규), `frontend/src/main.jsx`, `docs/design/ccsfg-sample-day-bsn.html`(신규)
- **내용**: 이 시점부터 이 저장소는 CCSFG(신화푸드 전용) 이력. `docs/ccsfg-handoff.md` §7 첫 작업 진행.
  - webCC 구조 분석 + 1차 117개 메뉴를 webCC 화면과 대조 → A 가져오기 47 / B 참고 재전환 14 / C 신규 56. 대조표·DB(SQL Server 2008 제약)·메뉴 템플릿 키 분리·개발 순서·확인 필요 사항을 `ccsfg-spec.md`로 정리.
  - SFG C.I. 토큰(`--sfg-*`)과 webCC 색 덮어쓰기를 `sfg-theme.css` 한 파일에 둠. webCC `mdi.css`·`page-common.css`는 고치지 않음(파일 단위 비교·이식용). `html` 접두로 우선순위를 올려 나중에 로드되는 page-common.css 를 이김.
  - 일 매출 현황(`DayBsnRtv`) 정적 시안: 실제 CSS를 불러오는 HTML, 예시 데이터. `vite build` 통과.

### [2026-10-13.01] 상단 매장 콤보 옆 "매장 찾기" 입력창 (PC 전 화면 + 모바일)
- **파일**: `frontend/src/ShopSearchBox.jsx`(신규), `frontend/src/PageToolbar.jsx`, `frontend/src/page-common.css`, `frontend/src/mdi.css`, `mobile-frontend/src/MobileToolbar.jsx`
- **내용**:
  - 파트너·관리자·본사·브랜드 계정은 매장이 많아 콤보로만 찾기 어렵다는 요청. 매장 콤보 오른쪽에 입력창을 두고 이름·코드·초성(예: `ㄱㄴ` → 강남점)으로 찾아 고른다. 띄어쓰기·대소문자 무시, 코드가 정확히 같으면 맨 위, 앞쪽에서 일치할수록 위.
  - 표시 대상: 매장이 잠기지 않은 계정 전체(파트너·관리자·본사·브랜드·지사·슈퍼바이저·CC 마스터). 매장·업로드 계정(ccu_st S/U)은 콤보가 잠겨 있으므로 표시 안 함 — 기존 잠금 규칙과 같은 기준.
  - PC: 공통 툴바 `PageToolbar` 에 붙여 업무 화면 113개와 대시보드 "기본 매장" 바에 화면 수정 없이 적용. ↑↓·Enter·Esc 지원, 한글 조합 중 Enter 두 번 처리 방지. 멀티 선택 화면(`multiShop`: `BsnMstTerm`·`DayBsnRtv`·`RtSalesMix`·`SttBsnGd`)은 고를 때마다 체크 선택/해제, 목록은 열린 채 유지.
  - 모바일: `MobileToolbar` 필터 패널의 브랜드·매장 줄 아래에 같은 입력창. 누르거나 키보드 [검색]을 누르면 그 매장 선택. 찾는 규칙(`filterShops`)은 PC 와 같은 코드의 복사본(별도 빌드라 import 불가, 두 파일 주석에 동시 수정 안내).
  - 찾는 범위는 이미 받아 둔 매장 목록(지금 고른 브랜드·지사)뿐이라 API·DB 호출은 늘지 않음. 백엔드 변경 없음.
  - 좁은 폭(POS 업무영역 약 750px)에서 찾기 칸 때문에 우측 버튼이 잘리지 않도록 `.toolbar-filters` 를 줄바꿈 허용(`flex-wrap`)으로 바꿈 — 넓은 화면은 그대로 한 줄. 포커스된 입력칸(z-index 1)이 × 지우기 버튼을 가리던 것도 CSS 로 보정.
  - 확인: 빌드 없이 캡처 하네스(가짜 API 매장 61개)로 PC 1300·1024·750px(지사 포함)·기본 매장 바·멀티 선택, 모바일 393px 캡처 및 Enter 선택 결과(shop_id) 확인. 모바일 eslint 지적은 기존 9건 그대로(신규 0).

## 2026-10-12

### [2026-10-12.15] 지사(b_id) 조건 공통화 — `common_db.build_bid_filter` (매장 누락·매출 누락 6곳)
- **파일**: `backend/common_db.py`, `backend/analysis/day_of_week_rtv_db.py`, `backend/bsnManagement/shop_benchmark_db.py`, `backend/bsnManagement/sssg_analysis_db.py`, `backend/master_data/del_pps_cret_db.py`, `backend/master_data/shop_tm_minor_cret_db.py`, `backend/master_data/shop_master_cret_db.py`
- **내용**:
  - 규칙(사용자 확인): **매출 테이블의 b_id 는 NULL**, 지사는 조회용으로 **SHOP.b_id 에만** 있다. 그래서 지사는 항상 매장(SHOP) 기준으로 거른다.
  - `build_bid_filter(b_id, col, via_shop_of)` 추가 (`build_shop_filter` 와 같은 사용법). 지사 미선택('' / 'ALL')이면 조건 없음, 선택이면 SHOP 쿼리는 `AND shop.b_id = ?`, 매출 테이블은 `AND EXISTS (SHOP 같은 매장의 b_id = ?)`.
  - 기존 `b_id = CASE ISNULL(?, '') WHEN '' THEN b_id ELSE ? END` 는 지사를 안 골라도 `b_id = b_id` 가 되어 NULL 행이 통째로 빠졌다. 운영 데이터 확인 결과 SHOP.b_id NULL 매장이 여러 브랜드에 있음(J154/JHQ 25개 전부, CC2TEST 10개 중 9개 등).
  - 화면별 변화: 취소/반품 등록·시간대 소분류 등록(좌측 매장 선택 패널)·매장마스터 수신관리 = 지사 없는 매장이 다시 나옴 / 점포 벤치마크 = 매출 b_id 비교를 SHOP(b) 기준으로 바꿔 매장이 나옴 / SSSG = 지사를 고르면 0건이던 것이 그 지사 매장으로 나옴 / 요일 분석 = 10-12.14 의 임시 `_bid_filter` 를 공통 함수로 교체.
  - 가짜 연결로 9개 쿼리의 바인딩 개수·cp949 점검 완료(지사 '' / 'B01' 두 경우).

### [2026-10-12.14] 요일·공휴일 매출 분석 — 요일 일부(목·일)만 나오는 문제 수정
- **파일**: `backend/analysis/day_of_week_rtv_db.py`
- **내용**: 비포블루밍 강남점 10월 조회 시 목·일·공휴일(10-09)만 나오고 총매출 1,315만(마감 매출 조회는 3,003만). 지사 조건이 `m.b_id = CASE ISNULL(?, '') WHEN '' THEN m.b_id ELSE ? END` 라 지사를 고르지 않아도 `m.b_id = m.b_id` 가 되어 `stt_bsn_mst.b_id` 가 NULL 인 날이 통째로 빠진 것으로 판단(화면 숫자와 빠진 날 합계가 정확히 맞음). 마감 매출 조회(`stt_bsn_mst_db`)처럼 매장(SHOP)의 지사로 거르도록 `_bid_filter` 를 두고 요약·히트맵·객수 3개 조회가 같이 씀(지사 미지정이면 조건 없음, 지정이면 `EXISTS SHOP.b_id`). 바인딩 개수·cp949 점검 완료. 같은 비교식이 `bsnManagement/shop_benchmark_db.py`(매장 벤치마크) 2곳에 남아 있음 — 미수정.

### [2026-10-12.13] goods_tablet DDL — 주석 줄여 4000자 이하로 (DDL 변경관리 적용 구문 오류)
- **파일**: `backend/master_data/goods_tablet_ddl.sql`
- **내용**: DDL 변경관리 [적용] 이 CC1·CC2·CCG·CCHM 모두 `'R' 근처의 구문이 잘못되었습니다` 로 실패. DDL 이 4,643자라 `DDL_CHANGE_MST.DDL_SQL`(nvarchar(max)) 을 한 번에 읽을 때 레거시 드라이버가 4096자 경계에서 값을 깨뜨린 것으로 판단(메모리 "nvarchar(max) 4000자씩 나눠 읽기"에 미수정 위험으로 적혀 있던 곳). 사용자 결정으로 DDL 쪽 주석을 줄여 2,427자로 맞춤(컬럼 40개·타입·PK 동일). `ddl_change_mng_db.py` 나눠 읽기 수정은 하지 않음 — 4,000자 넘는 DDL 은 여전히 같은 오류가 난다.

### [2026-10-12.12] goods_tablet DDL — DDL 변경관리 붙여넣기 저장 오류(cp949) 수정
- **파일**: `backend/master_data/goods_tablet_ddl.sql`
- **내용**: CC 계정으로 DDL 변경관리에 붙여 넣어 저장하면 `'cp949' codec can't encode character '—'` 로 실패. 주석의 긴 줄표(`—`) 5곳이 원인(로컬 연결 cp949 — 10-12.11 과 같은 이유). `-` 로 바꾸고 파일 전체가 cp949 로 인코딩되는지 확인. 사용처 주석을 PC 화면·고친 칸만 저장·세트 구성품 품절 판정까지 반영하고, 이 파일에 cp949 밖 문자를 넣지 말라는 주의 줄 추가.

### [2026-10-12.11] 태블릿(QR) 상품 관리 PC 조회 오류 수정 — SQL 주석의 em dash(cp949 인코딩 실패)
- **파일**: `backend/master_data/goods_tablet_cret_db.py`
- **내용**: 조회 시 `'cp949' codec can't encode character '—'` 로 실패. 10-12.04 에서 목록 SQL 에 넣은 주석의 `—`(U+2014)가 원인 — 로컬(H:) 연결은 `setencoding('cp949')` 라 cp949 에 없는 문자가 SQL 텍스트에 있으면 쿼리 전송 자체가 실패한다(운영 D: 는 utf-8 이라 통과). 주석을 `:` 로 바꿈. backend 전체 SQL 문자열(docstring 제외) AST 전수 검사 결과 남은 것 0건.

### [2026-10-12.10] 세트상품 옵션 매핑설정 — 등록현황에 '세트상품 기준' 보기 추가
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`
- **요청**: 등록/수정 탭에서 아메리카노가 '4건'으로 보이는데, 그 4건이 각각 어떤 단품으로 등록됐는지 세트상품 기준으로 보고 싶다(등록현황은 목표단품 기준뿐).
- **내용**:
  - 등록현황 탭 상단에 **보기 기준** [목표단품 기준 | 세트상품 기준] 버튼. 세트상품 기준이면 좌측=세트상품 목록(등록조합 수), 우측=그 세트상품의 매장·옵션조합·목표단품 ID·목표단품명·사용. 우측 행 클릭 시 기존처럼 [등록/수정]으로 불러와 수정. 검색칸 안내 문구도 기준에 맞춰 바뀜. 엑셀 저장 파일명 `키오스크_옵션조합_매핑_세트상품기준`.
  - 등록/수정 탭 세트상품 목록의 **'N건' 배지를 누르면** 등록현황이 세트상품 기준으로 열리고 그 세트상품이 선택됨(배지 클릭은 행 선택을 일으키지 않음).
  - 두 보기의 묶기·검색을 `groupMapList`·`filterGroups` 한 쌍으로 같이 쓰게 정리(기존 목표단품 묶기 코드를 대체, 동작 같음).
- **확인**: 백엔드 변경 없음(이미 조회하는 매핑 목록에 세트상품·옵션조합·목표단품이 다 있음). esbuild 번들 + 헤드리스 Chrome 1400×820 캡처로 배지 클릭 → 세트상품 기준(아메리카노 4건, 목표단품 4개) 표시 확인. 빌드 없음.

### [2026-10-12.09] 운정점 키오스크 옵션 미기록 — 진단 SQL 작성
- **파일**: `db_scripts/kiosk_opt_unjeong_check.sql`(신규, 조회 전용)
- **근거**: 기존 POS(PB cubepos)의 마감 업로드도 옵션 코드를 연동 ID 로 바꾼다(`H:\CUBE\Export.pbl\cubepos\cptransdw2.pbl\d_upload_bsn_gd_gds.srd` 40~45행). 운정점 HOT 연동 ID 도 본사 기준 020001 → 코엑스점과 같은 원인일 수 있음. 단 08-25 이후 정상이면 다른 원인 가능성도 있어 데이터로 판별.
- **쿼리 구성**: 매장코드는 매장명 '운정'으로 자동 지정. A 일자별 옵션코드(HOT·ICED·020001), B 일자별 판매라인·옵션있는라인·파인 콜라다 코드(C00004 면 그날 CDPos 전송), C 09-20~30 마감 자료와 옵션행, D 운정점 연동 ID≠자기 코드 상품, E 09-16 옵션조합별 라인수.
- **수정(같은 날)**: B 가 `SUM(CASE WHEN EXISTS(...))` 라 SQL Server Msg 130(집계 안 하위 쿼리 불가) → 옵션 있는 라인을 먼저 묶어 LEFT JOIN 하는 방식으로 바꿈.
- **결과(운정점=INC06)**: 08-13~24 HOT 0·020001 하루 2~33행(그 밖의 날 020001 0) → 코엑스점과 같은 연동 ID 원인, 020001 147행 전부 HOT. 같은 기간 파인 콜라다 판매도 C00004. 09-24~26 은 판매·마감 자료는 있고 옵션행만 0. 09-16 잔여는 옵션 없이 기록된 25라인·32잔(POS02·POS03).
- **보정 스크립트 확장**: `bsn_gd_gds_hot_ifid_fix.sql` 을 매장별로 쓰게 바꿈(운정점 INC06 / 08-13~08-24 / 147행 기본값). 되돌림용 표가 이미 있으면 아직 안 담긴 행만 추가하도록 (2) 수정.
- **실행(사용자)**: 코엑스점 3,557행·운정점 보정 실행 완료(10-12). 남은 것: 운정점 09-24~26 옵션 재전송(매장 PC), 09-16 잔여 POS02·POS03 단말 확인.
- **확인(운정점 재실행)**: 08-13~24 HOT 복원, 020001 전 기간 0. 09-24~26 은 아직 0(재전송 전), 연동 ID 5건 그대로(브랜드 일괄 정리 전).
- **운정점 09-24~26 재전송(사용자, 10-12)**: 매장 POS 에서 3일 매출 다시 전송 → 본사 옵션행 888·1,325·1,103행, HOT 75·153·97, 020001 0 으로 복원 확인.

### [2026-10-12.08] 마감 매출 조회 — 빌단가 합계행을 평균으로
- **파일**: `frontend/src/SttBsnMst.jsx`
- **내용**: 합계행의 빌단가가 일자별 빌단가를 더한 값(예: 233,566)으로 나오던 것을 **기간 매출 금액 합계 ÷ 빌수 합계**(예: 30,033,940 ÷ 1,424 = 21,091)로 변경. PB 원본(`d_stt_bsn_mst` compute_45)은 `avg(cal_real_amt / sb_ord_cnt for all)` 일자별 단순 평균이지만, 아직 마감 안 된 날·휴무일(빌수 0)이 평균을 끌어내리고 매장·일자별 빌수 차이를 반영하지 못해 가중 평균으로 함. 매출·빌수 열을 숨겨도 값이 맞도록 DataGrid 합계(보이는 열만 집계)가 아닌 조회 data 에서 직접 계산(`footerValue` + ref). 엑셀 다운로드 합계행도 같은 값.

### [2026-10-12.07] 태블릿 상품 관리 — 고친 칸만 저장 · QR 세트 구성품 품절 반영
- **파일**: `backend/master_data/goods_tablet_cret_db.py`, `backend/master_data/goods_tablet_cret_router.py`, `backend/shop_direct/qr_db.py`, `frontend/src/GoodsTabletCret.jsx`, `frontend/src/goodsSaveUtils.js`, `frontend/src/GoodsCret.jsx`, `frontend/src/GoodsRetailCret.jsx`, `mobile-frontend/src/GoodsTabletCretMobile.jsx`, `docs/manual/index.html`(7.14)
- **내용** (사용자 결정 3건):
  - **고친 칸만 저장**: 저장 시 목록에 보이는 상품명·순서·단가·사용(상품 등록 값)을 `goods_tablet` 에 복사하지 않는다. 행마다 `_chg`(고친 컬럼 키) 에 든 컬럼만 MERGE (UPDATE SET·INSERT 컬럼 모두 `_chg` 기준, 컬럼명은 화이트리스트). 안 고친 칸은 NULL → 상품 등록 값을 따름. 태블릿명·배지·순서를 비우면 NULL 로 저장해 다시 상품 등록 값을 따른다. `_chg` 없는 옛 화면 요청·숫자 아닌 순서는 400(커밋 전이라 롤백). PC·모바일 모두 저장 요청에 상품ID + 고친 칸만 보냄.
  - **`addChg` 공용화**: GoodsCret·GoodsRetailCret 에 똑같이 복사돼 있던 변경 컬럼 누적 함수를 `goodsSaveUtils.js` 로 옮겨 세 화면이 import (동작 변화 없음). 모바일은 별도 프로젝트라 화면 안에 같은 규칙으로 둠.
  - **QR 세트 구성품 품절**: `/api/shop-direct/qr/menu` 의 `set_items[]` 에 `sold_out`·`prep`(true/false) 추가 — 구성품이 태블릿 상품 관리 S(품절)/P(준비중) 이거나 품절상품 관리 P(품절)/W(준비중) 이면 세트 안에서도 못 고르게. CubeStation 태블릿 세트 구성(`tablet_order_db.apply_set_soldout`)과 같은 필드명·같은 기준(품절상품 관리 값은 구성품에만, 본 상품은 tablet.gd_status 만). goods_tablet 조인은 QR 쪽 별도 조회로 둠 — 세트상품 등록과 공용인 `fetch_spl_detail` 에 넣으면 DDL 미적용 센터에서 세트상품 등록까지 깨짐.
  - **`tablet` 값 정리**: 고친 칸만 저장하므로 행이 있어도 칸이 NULL 일 수 있어, `tablet.gd_status` 는 NULL 이면 'N'(DDL 규칙), `badge`·`gdt_nm` 빈 값은 null 로 통일. `sort_no`·`live_yn` 은 그대로 null 허용.
  - **메뉴명**: PC 메뉴는 사용자가 `menu_cc.sql` 에서 "태블릿(QR) 상품 관리"로 바꿈 → 매뉴얼 7.14 제목 맞춤. 모바일 메뉴 행·화면 제목은 "태블릿 상품 관리" 그대로.
- **cubeQR 팀 전달 필요**: `set_items[].sold_out/prep` 신규, `tablet.badge`·`gdt_nm` 은 null 가능, `tablet.gd_status` 는 항상 N/S/P/B.

### [2026-10-12.06] 코엑스점 HOT 옵션 코드 보정 SQL 작성 (미실행)
- **파일**: `db_scripts/bsn_gd_gds_hot_ifid_fix.sql`(신규, 사용자 검토 후 직접 실행)
- **근거**: 매장 PC 확인(L5) 08-26~09-30 HOT(021001) 2,766행·에스프레소(020001) 옵션 0행, 본사 같은 기간 020001 2,765행 → 본사 020001 행은 전부 연동 ID 때문에 바뀐 HOT.
- **내용**: 코엑스점(INC07) 08-26 이후 `bsn_gd_gds.gds_id` 020001 → 021001 되돌림. 사전 확인(연동 ID 비었는지·대상 행수·PK 충돌 0), 되돌림용 키 기록(`bak_bsn_gd_gds_hot_20261012`), 예상 행수와 다르면 ROLLBACK. 연동 ID 를 먼저 비우고 매장 반영(L6)을 확인한 뒤 실행해야 함(안 그러면 마감마다 020001 이 다시 쌓임).
- **수정(같은 날)**: 1차 실행이 `@expected=0` 으로 설계대로 ROLLBACK(실제 3,557행 = 09-30까지 2,765 + 10월분). 1-a 주석을 "020001 이 아닌지"로 고침(webCC 는 비운 연동 ID 를 자기 코드로 채움), (2) 되돌림용 표 생성을 이미 있으면 건너뛰게 바꿔 다시 실행해도 안전하게 함. 운영 SQL Server 가 `CONCAT` 미지원이라 PRINT 를 `+ CONVERT(varchar, …)` 로 바꿈.

### [2026-10-12.05] 키오스크 HOT 옵션 미기록(코엑스점) — 원인 확인: HOT 연동코드(if_id)=020001 로 전송 코드 변환
- **파일**: `db_scripts/kiosk_opt_hot_missing_check.sql`(실행 결과 주석 + 8번 연동코드 점검 쿼리 추가, 조회 전용)
- **결과(코엑스점 INC07, 사용자 실행)**: HOT(021001) 옵션행 08-25까지 하루 52~90행 → 08-26부터 0행, 같은 기간 020001(에스프레소)이 하루 약 17행 → 약 77행으로 증가. 본사 상품 HOT 의 연동 ID(`goods.if_id`) = `020001`.
- **원인**: CubeStation 마감 전송(`kiosk_settle_trans.py:384-398`)이 옵션행의 옵션코드·기본품목코드를 매장 상품의 `IF_ID` 로 바꿔 올린다. HOT 이 에스프레소 코드로 올라가 키오스크 옵션조합 매핑(등록 조합은 021001)과 맞지 않음. 08-26 = CDPos 전환일. 키오스크 라인의 옵션 누락은 이전과 같은 수준이라 [2026-10-01.01] 가설 ②(키오스크 기본 구성품 미선택)는 해당 없음.
- **8번 결과**: 연동 ID 채워진 코엑스점 상품 4건 중 옵션 집계에 걸리는 건 HOT 1건. HOT·파인 콜라다·시트러스 브리오슈 3건이 2026-09-09 16:11:38.033 같은 시각, 수정자 INC07 로 한 번에 저장됨.
- **주의**: CubeStation '매장 등록 상품 마감 시 CC 전송'(`goods_upload_trans.py`, CubeStation update_list [2026-08-31.06])은 본사 상품코드를 `upper(IF_ID)` 로 잡아 UPSERT → 연동 ID 가 잘못 들어간 상품이 미전송 상태면 다른 본사 상품(예: 020001 에스프레소)을 덮어쓸 수 있음.
- **매장 로컬(코엑스점 PC) 결과**: 온도 그룹 필수·HOT 기본구성 N·품절 아님. 키오스크 온도 대상 라인 중 온도 옵션 없는 라인이 08-15~10-11 매일 0건 → 매장엔 HOT 정상. 09-22~28 로컬 옵션행 수 = 본사 수, 마감 자동 전송(F). L5(소급 보정 판단)·L6(로컬 연동 ID) 쿼리 추가.
- **09-09 저장 확인**: 16:11:38.033 에 INC07 상품 거의 전부가 함께 저장됨(다른 매장 없음). webCC 상품 저장·엑셀 등록은 연동 ID 가 비면 자기 코드로 채우므로(`goods_cret_db.py:548-549`, `goods_excel_cret_db.py:281-282`) 대부분 연동 ID=자기 코드, 이미 값이 있던 HOT·파인 콜라다·시트러스 브리오슈만 다른 코드가 남음 → HOT 의 020001 은 9/9 이전(08-09 등록 때로 추정)부터 있던 값. 브랜드 전 매장 점검용 9번 쿼리 추가.
- **매장 goods 확인**: 연동 ID≠자기 코드 4건이 본사와 같고, 4건 모두 `GD_DN_YN` 이 비어 있음 → CubeStation 매장상품 업로드를 켜면 본사 020001·004421·004416·C00004 를 덮어씀(본사 이름이 그대로라 아직 안 켜진 상태). 파인 콜라다는 매장에서 따로 사용 N·품절 P 로 바꿔 둔 상태라 본사에서 고치면 되살아남.
- **브랜드 전체 확인(사용자 실행)**: HOT 연동 ID=020001 이 ALL(08-08 INCADMIN 등록)과 전 매장에 분배돼 있음. 파인 콜라다→C00004·야구공빵 세트 004240→C00005·시트러스 브리오슈→004416·(예비)004417→004421 도 전 매장 공통(INCADMIN 08-11·08-13 일괄 수정).
- **정정**: 실시간 매출 전송도 판매 라인 GD_ID 를 연동 ID 로 바꿈(CubeStation `realtime_trans_db.py:115`). 8번 쿼리 주석의 "실시간 전송은 바꾸지 않음"을 고침. CDPos 매장에서는 시트러스 브리오슈 판매가 본사에 004416(예비)로 쌓였을 수 있음.
- **판매 라인 확인(사용자 실행, 08-26~ 전 매장)**: 연동 ID 로 코드가 바뀐 매장은 코엑스점뿐(파인 콜라다 90라인 → C00004). 다른 매장은 자기 코드 그대로, 004416(예비) 판매 0 → 시트러스 브리오슈 오집계 없음.
- **남은 것**: 운정점 재실행(@unj), HOT 연동 ID 정리(ALL+전 매장), 나머지 4개 상품은 인크에 연동 ID 용도 확인 후 결정, 보정 SQL 실행([2026-10-12.06]).

### [2026-10-12.04] 태블릿 상품 관리 PC 화면 추가
- **파일**: `frontend/src/GoodsTabletCret.jsx`(신규), `frontend/src/Mdi.jsx`, `backend/master_data/goods_tablet_cret_db.py`, `mobile-frontend/src/GoodsTabletCretMobile.jsx`, `외부적용/db스키마/menu_cc.sql`(CP949), `docs/manual/index.html`(7.14)
- **내용**: cubeQR 요청서 요청 3(선택)의 PC 화면. 모바일과 같은 API(`/api/goods-tablet-cret` list·save)를 쓰는 표 화면으로, 상태·사용·순서·태블릿명·배지를 편집한다(품절상품 관리와 같은 구성: 브랜드·매장 바꾸면 자동 조회, 사용/미사용·분류·검색은 화면에서 거름, 상태·사용 더블클릭 = 아래로 일괄 적용).
  - **배지**: 칸을 누르면 배지 설정 창(글자 최대 8자·자주 쓰는 글자·배경색 10가지·미리보기). 규칙은 CubeStation 태블릿 상품 옵션 배지 편집기와 같게(`텍스트|#색상`, 마지막 `|` 뒤가 `#` 일 때 색상, 색상 없으면 회색, 흰 배경은 진한 글자). 모바일 미리보기도 같은 규칙으로 맞춤(10-12.01 에서 첫 `|`·초록 기본색이던 것). 이모지 버튼은 넣지 않음(레거시 드라이버의 4바이트 문자 저장 위험).
  - **분류연동 표시**: 목록 SQL 에 `gdmr_tablet_use_yn`(소분류 QR·태블릿 연동) 추가 — 상품은 연동했는데 분류가 미연동이면 cubeQR 메뉴에 안 나오는 것을 칸과 상단 빨간 건수로 안내. 모바일은 이 필드를 쓰지 않음.
  - **1024 대응**: 편집 칸(상태·사용·순서·배지)을 앞쪽에 둬 POS 에서 좌측 메뉴를 펼쳐도(업무 영역 약 790px) 배지까지 보이게. 캡처 하네스로 790px·1400px·배지 창·배지 적용 흐름 확인.
  - **메뉴**: `m_good_tablet_cret` P 행을 상품관리(`m_gd_mng`) 품절상품 관리 다음(1155, 그룹 3)에 추가, 모바일과 같이 QR·태블릿 브랜드 노출. 운영 SYS_MENU 반영은 사용자가 스크립트 실행.

### [2026-10-12.03] 메뉴 — 태블릿 상품 관리(모바일)를 QR 주문 브랜드에도 표시
- **파일**: `외부적용/db스키마/menu_cc.sql` (CP949 유지)
- **내용**: `m_good_tablet_cret`(M) 가 `TABLET_YN='Y'` 만 마킹돼 QR 만 쓰는 브랜드에는 메뉴가 안 보였다. cubeQR 메뉴 조회(10-12.01)가 이 화면의 배지·품절·순서·숨김을 읽게 되어 `QR_ORDER_YN='Y'` 도 마킹 (§17 OR 패턴 — QR 또는 태블릿 켠 브랜드에 노출). 운영 SYS_MENU 반영은 사용자가 스크립트 실행. PC 화면은 아직 없어 P 행 없음.

### [2026-10-12.02] goods_tablet DDL — CubeStation 태블릿 상품 옵션 기능 컬럼 전부 추가
- **파일**: `backend/master_data/goods_tablet_ddl.sql`
- **내용**: 태블릿 매장도 webCC 에서 설정하도록 합칠 때를 대비해(사용자 지시), CubeStation 매장 로컬 `goods_tablet`(`CubeStation/backend/goods_tablet_cret_db.py`, CubeOrder 가 읽음)의 기능 컬럼을 webCC DDL 에 모두 넣음. 운영 미적용 테이블이라 CREATE 문만 고침(DDL 미실행).
  - **추가**: 태블릿 분류 `gdmr_id`, 번역명 `gdt_eng_nm/chn/jpn`, 주문서 출력명 `gdt_prt_nm`, 설명 팝업 `gd_desc_yn` + `gdt_desc`·`gdt_desc_eng/chn/jpn`(HTML), 판매 요일 `use_sun~use_sat`·공휴일 `use_hol`, 시간대 `use_time_from/to`, 수량 `min_qty`·`max_qty`·`click_qty`·`first_qty`, 후불 `first_order_yn`·`add_order_yn`, 주문 완료 문구 `order_msg`.
  - **규칙**: 모든 옵션 컬럼 NULL 허용, NULL 이면 goods 값 또는 CubeStation 기본값(요일·첫/추가주문 Y, 수량 0, 설명 N). `goods` 에 같은 이름이 있는 표시용 문자열은 `gdt_` 접두(`gdt_nm` 과 같은 이유). 설명은 NVARCHAR(MAX) 대신 4000 (레거시 드라이버 4096자 경계 잘림). CubeStation 컬럼 대응표를 DDL 주석에 기록.
  - **영향 없음**: 태블릿 상품 관리 저장·목록과 cubeQR 메뉴 API 는 기존 5개 컬럼(gdt_nm·badge·gd_status·sort_no·live_yn)만 쓰고 이름도 그대로. 새 컬럼은 아직 읽거나 쓰는 화면·API 없음.
  - **제외**: 태블릿 전용 분류(tablet_category·tablet_category_gd)·일일 품절수량·설명 강제 표시는 별도 테이블·매장 설정이라 이 테이블에 넣지 않음.

### [2026-10-12.01] cubeQR 메뉴 직접 조회 — 메뉴·상품 이미지 API + 태블릿 표시명 컬럼 gdt_nm
- **파일**: `backend/shop_direct/qr_router.py`, `backend/shop_direct/qr_db.py`, `backend/master_data/goods_add_fct_cret_db.py`, `backend/master_data/goods_image_cret_router.py`, `backend/master_data/goods_tablet_cret_db.py`, `backend/master_data/goods_tablet_ddl.sql`, `mobile-frontend/src/GoodsTabletCretMobile.jsx`, `docs/manual/index.html`(12.13)
- **내용**: cubeQR 팀 요청서(Claude Docs "cubeQR 메뉴 직접 조회 — webCC 작업 요청")에 따라 cubeQR 이 사본 저장(어드민 새로고침) 대신 매장 토큰으로 webCC 를 직접 읽도록 API 2개 추가. 인증은 기존 table-board 와 같은 `require_app("CUBEQR")`.
  - **`GET /api/shop-direct/qr/menu`** (`fetch_qr_menu`): `{ok, categories, goods, set_items}`. 노출 = 상품 "QR 연동"(`goods.tablet_use_yn='Y'`)·사용·판매·특별표시 아님 + 소분류 QR 연동, `goods_tablet` 은 LEFT JOIN 덮어쓰기(숨김 `live_yn='N'` 만 제외, 행 없으면 `tablet: null`). 품절·0원은 거르지 않음. 상품설명 = `goods.memo` + `gd_desc_eng/chn/jpn`. **요청서와 다른 점**: 분류도 `live_yn='Y'`·`gdmr_bsn_yn` 판매인 것만(삭제·판매중지 분류가 QR 에 나오지 않도록, CubeStation 태블릿 메뉴 `tablet_order_db` 와 같은 기준).
  - **세트 구성**: 세트상품 등록과 같은 `fetch_spl_detail(live_yn='Y')` 를 그대로 호출해 내려준 상품의 세트만 거름(사용안함 구성품 제외·정렬 동일). 구성품 번역명 `gds_eng_nm/chn/jpn` 을 이 함수 SELECT 에 추가(이미 조인하던 구성품 goods 에서 — 세트상품 등록 화면 응답에도 3필드가 늘지만 화면·저장은 쓰지 않음).
  - **`GET /api/shop-direct/qr/goods-image?gd_id=`**: FTP `{h_id}/{shop_id}/` 의 `goods.gd_img_path`, 비어 있으면 `sys_file_dtl.server_file_nm`. 상품·이미지·파일 없음 → 404, Content-Type 은 파일 앞부분으로 판별, 크기 조절 없음. FTP 받는 동안 센터 DB 를 잡지 않도록 `get_pool_conn` 으로 조회만 짧게. 공용 `_ftp_download` 의 디버그용 FTP 루트 목록(NLST)·출력 제거(호출마다 루트 폴더를 읽던 것).
  - **태블릿 표시명 `gd_nm` → `gdt_nm`**: `goods.gd_nm` 과 구분(요청서 결정 1). DDL·목록·저장·모바일 화면 함께 변경. 비우면 NULL 저장(상품명 복사 안 함). 모바일 배지 입력에 `추천|#FF6B6B` 안내·미리보기·20자 제한.
  - **DDL 미실행**: `goods_tablet` 이 운영 센터 DB(CC1·CC2·CCG·CCHM)에 없어 지금 모바일 태블릿 상품 관리도 500. `backend/master_data/goods_tablet_ddl.sql` 을 사용자가 각 센터에 실행해야 함.
- **배포 순서**: DDL → webCC 백엔드 → cubeQR 팀에 알림 → cubeQR 배포.

## 2026-10-08

### [2026-10-08.02] 마감 매출 조회 — 삭제 기간 최대 1개월(31일) 제한
- **파일**: `backend/business/stt_bsn_mst_db.py`, `backend/business/stt_bsn_mst_router.py`, `frontend/src/SttBsnMst.jsx`, `docs/manual/index.html`
- **내용**: 08.01 로 삭제가 그날 매출 원장까지 지우게 되어 한 번에 지우는 양을 제한 (사용자 지시). 선택한 행의 가장 이른 일자 ~ 가장 늦은 일자가 31일을 넘으면 삭제하지 않는다. 화면은 확인창 전에 막고(`DEL_MAX_DAYS`), 백엔드도 아무것도 지우기 전에 `ValueError` → 400 으로 다시 막는다(`_DEL_MAX_DAYS`). 오늘(영업 중) 매출 삭제는 사용자 결정대로 막지 않음.

### [2026-10-08.01] 마감 매출 조회 — 삭제 시 그날 매출 원장·마감 집계 전체 함께 삭제
- **파일**: `backend/business/stt_bsn_mst_db.py`, `backend/business/stt_bsn_mst_router.py`, `frontend/src/SttBsnMst.jsx`, `docs/manual/index.html`(3.4 선택 행 삭제 안내)
- **내용**: [삭제]가 `STT_BSN_MST` 만 지워 원장(`BSN_MST`·`BSN_GD`·`BSN_CRG`)이 남고, 실시간·상품별 화면과 숫자가 어긋나던 것을 바꿈 (2026-08-11.01 의 "STT_BSN_MST 만" 범위를 넓힘). 이제 선택한 매장·일자의 매출 테이블 11종을 같이 지운다.
  - **대상**: `BSN_GD_GDS → BSN_DST → BSN_CRG → BSN_GD → BSN_MST → STT_BSN_GD·CRG·DST·TM·STBMR → STT_BSN_MST`(맨 마지막). POS 가 본사 서버로 올리는 매출 테이블 전체가 근거 — CubeStation `realtime_trans.py`(BSN 4종)·`kiosk_settle_trans.py`(STT 6종 + BSN_GD_GDS), PB 본사 `w_stock_shop_all_rtv.srw` `ue_delete`(주석 처리된 옛 매출 삭제)와 CubeStation `bsn_delete_db.py` 범위와 같음.
  - **제외**: 외상(`BSN_CS_TICK`)·기타 결제(`BSN_ETC_CRG`)·고객 포인트·선불카드·재고(`STOCK_BOOK`) — CubeStation 매출삭제와 같은 범위. 매장 POS 쪽 DB 는 건드리지 않음.
  - **잠금·속도**: 테이블마다 `DELETE TOP (1000)` 반복 + 묶음마다 커밋(행 잠금이 테이블 잠금으로 번지는 것 방지). 같은 매장의 연속된 일자는 한 구간으로 묶어 지움(엑셀 등록분 대량 선택 대비). `STT_BSN_MST` 를 마지막에 지워, 중간에 실패해도 조회 화면에 행이 남아 다시 삭제하면 남은 것만 지워진다.
  - **화면**: 확인창에 함께 지워지는 범위·지워지지 않는 것·POS 재전송 시 다시 올라올 수 있음을 안내, 완료 메시지에 함께 지운 주문·상품·결제·할인 건수 표시. 서버 로그에 삭제자·건수 기록.

## 2026-10-06

### [2026-10-06.08] 생산품등록 — [신규] 추가 방식 라디오 + 하단 생산품·판매상품 건수
- **파일**: `frontend/src/ProductCret.jsx`
- **내용**:
  - `+ 제목 줄`·`+ 빈 줄` 버튼을 없애고 모든 추가를 [신규] 하나로. 툴바에 **'신규 추가 방식'** 라디오(생산품 / 제목 줄 / 빈 줄)를 두고, 고른 종류를 [신규] 누를 때 선택한 줄 아래에 추가한다. 라벨과 라디오는 `toolbar-radio-group` 한 그룹으로 감쌈(BsnMstTerm '정렬:' 과 같은 방식).
  - 툴바 2줄째 순서: [📦 매장상품 가져오기] → 신규 추가 방식 → 안내 문구.
  - 그리드 하단 합계 줄 표시: `합계 (N건)` + 생산품명 칸 아래 `생산품 n건(미사용 n) · 판매상품 n건`. 건수는 ref 로 읽는다 — 컬럼 정의를 다시 만들면 `useGridConfig` 가 그리드 설정을 초기화·재조회하기 때문.

### [2026-10-06.07] cubeQR 매장 직접 호출 — 좌석 현황(table-status) 엔드포인트 추가
- **파일**: `backend/shop_direct/qr_router.py`
- **내용**: cubeQR 어드민 [좌석 현황]을 webCC 실시간 판매 분석 [테이블] 탭과 같은 화면으로 바꾸면서, 같은 데이터를 매장 QR 토큰으로 받을 수 있게 `GET /api/shop-direct/qr/table-status` 를 추가. `business/rt_sales_mix_db.fetch_table_status` 를 그대로 호출해 `{ok, enabled, shop_nm, minors, seats, summary}` 를 준다(숨김 분류 제외·미분류 가상 분류·공백 칸·요약 기준 모두 [테이블] 탭과 동일). 인증은 기존 table-board 와 같은 `require_app("CUBEQR")` + `get_qr_shop_db`. 기존 `table-board`(주문 판단용)는 그대로. DDL 없음.
- **배포 순서**: cubeQR 보다 먼저 배포(cubeQR 2026-10-06 #08 이 이 엔드포인트를 부른다).

### [2026-10-06.06] 생산품등록 — 순서 10 단위 + [매장상품 가져오기] 생산 체크 팝업
- **파일**: `backend/product/product_cret_db.py`, `backend/product/product_cret_router.py`, `frontend/src/ProductCret.jsx`, `frontend/src/ProductSelectDialog.jsx`
- **내용**:
  - **순서 10 단위**: 화면 순서 번호를 10, 20, 30 … 으로 매기고 저장도 이 번호로 한다. 번호를 입력하면 그 번호 자리로 옮긴다 — 15 는 10번과 20번 사이, 0 은 맨 위. 옮긴 뒤 바로 10 단위로 다시 매긴다(올릴 때는 같은 번호 줄 앞, 내릴 때는 뒤에 놓아 입력한 번호를 그대로 차지). 번호를 바꾸지 않고 빠져나오면 순서 변경으로 치지 않는다.
  - **[📦 매장상품 가져오기]**: 매장 상품 목록 팝업에서 체크를 켜고 끄면 `goods.GD_PDT_YN` 을 즉시 저장하고 생산표에 판매상품 줄을 추가·제거한다. 여러 줄을 골라 [선택 체크]/[선택 해제], '체크한 상품만' 보기 지원. 새로 켠 상품은 순서가 비어(9999) 맨 아래에 붙는다. 누른 순서대로 반영되도록 요청을 줄 세워 보낸다.
  - **판매상품 줄 [삭제]** = 생산 체크 해제(확인 후 즉시 저장, 상품은 그대로). 기존에는 "상품등록에서 해제하라"는 안내만 띄웠다.
  - **백엔드**: `POST /api/product-cret/goods-pdt` (`set_goods_pdt_yn`) — 상태가 실제로 바뀌는 상품만 PK UPDATE(200개씩 IN), 켜기·끄기 모두 `GD_PDT_SORT_NO` 를 비운다. **goods.MOD_DT·MOD_USRID 미변경**(생산등록은 POS 마스터 다운로드와 무관 — 사용자 확인).
  - **공용 팝업 재사용**: 새 창을 만들지 않고 `ProductSelectDialog`(상품 조회 공용 창, `/api/label-print/products/list`)에 체크 방식을 옵션으로 추가 — `title`·`checkedIds`·`onCheckChange`·`searchOnOpen`. 이 props 를 안 넘기는 기존 사용처(LabelPrint·GoodsKioskOptMapCret·PrinterGdCret·PromotionGoodsModal)는 동작 그대로. 체크 상태는 생산표의 판매상품 줄로 알 수 있어 조회 API 는 고치지 않음.

### [2026-10-06.05] 선불카드 조회 > 사용 세부 내역 — '주문 미연결 사용 포함' 체크 추가
- **파일**: `backend/etcRtv/PrepaidCardRtv_db.py`, `backend/etcRtv/PrepaidCardRtv_router.py`, `frontend/src/PrepaidCardRtv.jsx`, `frontend/src/page-common.css`
- **내용**: POS 결제 창에서 선불카드 금액은 차감됐지만 주문이 저장·전송되지 않아 어느 화면에도 안 보이던 사용 건을, 체크하면 같은 목록에 주황색 행으로 함께 보여준다. 판매 구분 칸에 `주문 없음`(연결 주문 없음) / `주문 취소됨`(연결 주문·결제가 취소됐는데 카드 금액은 남음, 판매번호 표시)으로 구분하고, 체크박스 옆에 미연결 건수·금액을 표시(예: `미연결 1건 · 30,000원`). 체크를 바꾸면 이미 조회한 상태에서는 바로 다시 조회.
  - 판정: 사용 행(`prepaid_card_entry.PPCE_ST<>'S'`, 미취소 `PPCE_CCL_ST∉(C,D)`, 잔액 조정 `BC_ST='J'` 제외) 중 살아있는 주문이 가리키지 않는 것. 연결 규칙은 PB `f_bsn_apv_set_join_prepaid_card_entry` 와 동일 — 결제 방식 `bsn_crg.BC_ST='S'·BC_CARD_NB=카드·BC_APV_NB=ppce_no`, 할인 방식 매장 `bsn_dst.DST_ID='PPC001'·MEMO=카드·BD_BA_BSN_NO=ppce_no`. 기준은 PB POS 선불카드 조회의 '미승인'(`d_pptc_entry_rtv_pptc_unreceived`). 서버 사용 행의 `bsn_no` 는 갱신되지 않아(PB 2023-11 보류) 쓸 수 없음.
  - 행마다 서브쿼리 대신 사용 행·연결 키를 각각 1회 조회 후 Python 에서 대조(`fetch_prepaid_usage_orphan`). 체크 시에만 실행.
  - 함께 수정: '사용 순번'(ppce_no) 칸 추가, 합계 줄에서 판매번호를 더하던 것 제외(`noSum`). 강조 클래스 `grid-row-warn` 은 page-common.css 공용.

### [2026-10-06.04] AI 관리 > 사용량 통계 — '일자·매장별' 보기 추가
- **파일**: `backend/ai/mng/ai_mng_db.py`, `backend/ai/mng/ai_mng_router.py`, `frontend/src/AiMngStat.jsx`
- **내용**: 사용자 "매장별도 일자 매장별". `stat(kind='shopday')` — 시작월~끝월로 거른 뒤 `DATE(req_dt)`·매장으로 묶어 최근 날짜부터, 같은 날은 비용 큰 매장부터. 날짜 × 매장이라 줄 상한을 일자별 보기(day·shopday)만 2,000줄로(나머지 500). 화면은 매장별 칸을 공통 `SHOP_KEY_COLS` 로 묶어 재사용, '이번달 사용(원·건)'은 월 한도 값이라 매장별에만. DDL 없음.

### [2026-10-06.03] AI 관리 > 사용량 통계 — '일자·엔진별' 보기 추가
- **파일**: `backend/ai/mng/ai_mng_db.py`, `backend/ai/mng/ai_mng_router.py`, `frontend/src/AiMngStat.jsx`
- **내용**: 사용자 "월·엔진별 말고 일자별도 드롭다운에 추가". `stat(kind='day')` — 시작월~끝월(yyyymm 인덱스)로 거른 뒤 요청 시각 `DATE(req_dt)`·기능·엔진·모델로 묶어 최근 날짜부터. 화면은 월·엔진별과 같은 칸에 첫 칸만 '일자'(공통 `ENGINE_COLS` 로 묶음). DDL 없음.

### [2026-10-06.02] 생산품등록 — 생산표 순서 바꾸기(끌기·순서 입력) + 묶음 제목 줄·빈 줄
- **파일**: `backend/product/product_cret_db.py`, `backend/product/product_cret_router.py`, `backend/product/product_entry_cret_db.py`, `backend/product/product_entry_cret_router.py`, `backend/shop_direct/product_entry_router.py`, `frontend/src/ProductCret.jsx`, `frontend/src/ProductEntryCret.jsx`, `frontend/src/productLineUtils.js`(신규), `frontend/src/page-common.css`, `mobile-frontend/src/ProductEntryCretMobile.jsx`, `mobile-frontend/src/VirtualList.jsx`
- **배경**: 운영 매장에서 생산 순서를 바꿀 수 없다는 요청. 매장 화이트보드 생산표는 `<마리또조>` 같은 묶음 제목과 빈 칸으로 나뉘어 있다. 생산 체크한 판매상품은 지금까지 `goods.SORT_NO`(POS 상품 버튼 순서)로 정렬돼, 생산 순서를 바꾸려면 POS 화면 배치를 바꿔야 했다.
- **DDL (사용자 실행)**: `ALTER TABLE GOODS ADD GD_PDT_SORT_NO smallint NULL` (적용 완료) / `ALTER TABLE PRODUCT ADD PRD_LINE_KD char(1) NULL` (NULL=생산품, 'T'=제목 줄, 'B'=빈 줄)
- **내용**:
  - **생산품등록 화면**: PRODUCT 생산품 + 생산 체크 판매상품 + 제목·빈 줄을 한 목록으로 보여 준다. ⠿ 손잡이로 끌어 옮기거나 '순서' 칸에 숫자를 넣으면 그 번째 줄로 옮긴다. `+ 제목 줄`·`+ 빈 줄`·신규는 선택한 줄 아래에 추가. 판매상품 줄은 순서만 바꿀 수 있다(이름·단가는 상품등록, 빼기는 '생산' 체크 해제).
  - **저장**: 생산품·제목·빈 줄은 PRODUCT, 판매상품은 `goods.GD_PDT_SORT_NO`만 PK UPDATE. **goods.MOD_DT·MOD_USRID 는 바꾸지 않는다** — POS 마스터 수신(CubeStation master_sync)과 태블릿 메뉴 새로고침이 MOD_DT 로 변경을 감지하는데, 생산 순서는 POS 로 내려가지 않는 값이다. 순서를 바꾸면 위치 번호와 저장값이 다른 줄을 모두 1..N 으로 다시 저장한다(옛 0/9999 정리).
  - **조회·저장 매장 선택 필수로 변경**: 생산표 순서는 매장별. 기존 '전체(ALL)' 조회는 매장 구분 없이 섞여 보였고, ALL 저장은 `shop_id='ALL'` 로 UPDATE 해 실제로는 아무 행도 저장되지 않던 문제도 함께 막음(라우터 400).
  - **정렬식 공용화**: 줄 종류·정렬식·판매상품 조건을 `product_cret_db.py` 상수(`PRD_LINE_KD_SQL`·`PRD_SORT_SQL`·`GD_PDT_SORT_SQL`·`GD_PDT_WHERE_SQL`)로 한 곳에 두고 생산품등록·생산수량 등록이 같이 쓴다. 판매상품 정렬은 `goods.sort_no` → `ISNULL(goods.gd_pdt_sort_no, 9999)`.
  - **생산수량 등록 PC·모바일**: 정한 순서대로 나오고 제목 줄·빈 줄도 생산표처럼 보인다. PC 는 `_isSubtotal` 로 합계·건수 제외 + 헤더 정렬 잠금, 모바일은 검색할 때 제목·빈 줄 숨김.
  - **POS(CubeStation·CDPos) 매장 직접 호출**: 순서는 반영, 제목·빈 줄은 넣지 않음(`fetch_producible_goods(include_lines=False)` 기본값) — 배포된 POS 가 제목 줄을 상품으로 보고 수량칸을 띄우지 않도록.
  - **공용 모듈**: 모바일 `VirtualList` 가 `itemHeight` 에 함수 `(item, idx) => 높이` 도 받도록 확장(다른 사용처 StockAdjustEntryListMobile 은 숫자라 기존 계산 그대로). PC 생산표 줄 판정·줄 스타일은 `productLineUtils.js`, 줄·끌기 CSS 는 `page-common.css`(`grid-line-title`·`grid-line-blank`·`grid-drag-handle`·`grid-drop-before/after`).
  - 생산 조회(ProductEntryRtv)·삭제 검사는 `product_entry` 기록에서 출발하므로 수량이 없는 제목·빈 줄은 영향 없음.

### [2026-10-06.01] 모바일 테이블 QR카드 등록 — 테이블명 옆에 분류·테이블ID 한 줄 표시
- **파일**: `mobile-frontend/src/StableQrCretMobile.jsx`
- **내용**: 사용자 "테이블ID를 테이블명 옆으로 보내고, 테이블명 옆에 분류명도 나오게". 카드 머리를 두 줄(이름 / ID)에서 한 줄 `테이블명 [분류] ID … 연결 상태` 로 바꿔 카드 높이가 약 15px 줄었다. 이름이 길면 이름만 말줄임(…)이고 분류·ID는 그대로 보인다. 분류가 없는 테이블은 분류 칸을 빼고, 이름이 비어 ID 를 이름 자리에 쓰는 경우 ID 를 반복하지 않는다.
  - 분류명: 목록 API 는 `stbmr_id` 만 주므로 PC 테이블 등록과 같은 `/api/stable-cret/stbmr-options` 를 조회 때 함께 불러(`Promise.all` + 같은 AbortController) ID → 이름으로 붙인다. 백엔드 수정 없음.
  - 검증: 하네스(가짜 fetch) + esbuild 번들 + 헤드리스 Chrome 393px 캡처로 연결/미연결·긴 이름·분류 없음 행 확인.

## 2026-10-02

### [2026-10-02.19] PC 테이블 등록 — QR카드 연결 현황 컬럼 (QR등록기능 쓰는 매장만)
- **파일**: `backend/master_data/stable_cret_db.py`, `frontend/src/StableCret.jsx`
- **내용**: 사용자 "PC 테이블등록 화면에서 QR 연동현황을 볼 수 있나? 매장에 QR 연동하는 곳만 필요하니 컬럼만". [사용] 뒤에 보기 전용 **[QR카드]** 컬럼 — 연결된 카드 코드(모바일과 같은 `발행일3-난수8-검증1` 모양, 초록), 없으면 '미연결'(회색), 공백 칸은 '-'. 연결·해제는 지금처럼 모바일 [테이블 QR카드 등록](카메라 스캔)에서만.
  - QR 매장 판정: `fetch_list` SELECT 에 `shop_qr_card_on` 추가 — 매장 등록 [QR등록기능 사용](`SHOP.SHOP_QR_CARD_YN='Y'`) + QR 오더 사용(`QR_ORDER_YN='Y'`) + 유형이 매장비서(`SHOP_QR_TYPE='STORESEC'`) 아님. 매장 등록 화면이 이 스위치를 켤 수 있는 조건과 같다. 바인딩 파라미터 추가 없는 상관 서브쿼리(매장 PK)라 API 호출도 늘지 않음. 값이 'Y' 인 매장만 컬럼이 나온다.
  - 저장(`save_list`)은 `stb_qr_code`·`shop_qr_card_on` 을 쓰지 않으므로 이 화면에서 저장해도 카드 연결은 그대로.
  - 그리드 컬럼 설정을 저장해 둔 사용자는 새 컬럼([공백]·[QR카드])이 맨 뒤에 붙는다(useGridConfig 규칙).
  - 검증: `py_compile`, 가짜 커서로 목록 SQL 바인딩 6=6 확인. 하네스 캡처로 QR 매장(컬럼 표시·코드/미연결/공백 '-')과 일반 매장(컬럼 없음) 확인.

### [2026-10-02.18] 테이블 공백 칸 — QR카드 등록 목록에서 제외(필터 반대로 돼 있던 것 수정) · PC 테이블 등록에 [공백] 체크 컬럼
- **파일**: `backend/master_data/stable_cret_db.py`, `backend/master_data/stable_cret_router.py`, `mobile-frontend/src/StableQrCretMobile.jsx`, `frontend/src/StableCret.jsx`
- **내용**: 사용자 "stb_dp_spc_yn=Y 는 공백이다. 화장실은 테이블 화면을 그리기 위한 공백이니 QR 테이블 연동에는 안 나오게" + "테이블 등록 화면에 사용 체크 앞에 공백 체크 컬럼".
  ① **버그 수정**: [2026-09-08.07] 에서 넣은 모바일 QR카드 등록 목록 필터가 `stb_dp_spc_yn='N'` 을 빼고 있었다(‘N’=미표시로 잘못 해석). 실제 뜻은 POS 스키마 주석 `'화면 공백 여부(가상)'` — **'Y' 가 공백 칸**이고, CubeStation 은 일반 테이블을 등록할 때 **'N' 을 기본으로 넣는다**(`CubeStation/backend/stable_db.py`). 그래서 POS 에서 등록한 일반 테이블이 목록에서 빠지고 공백 칸(화장실)은 나오고 있었다. 조건을 `(stb_dp_spc_yn IS NULL OR stb_dp_spc_yn <> 'Y')` 로 바꾸고 파라미터 이름도 `hide_dp_n` → `hide_space` 로 바꿨다(이름이 뜻과 반대라서). 실시간 테이블 현황(rt_sales_mix)의 'Y'=장식 칸 해석과 이제 같다.
  ② PC 테이블 등록 그리드 [사용] 앞에 **[공백]** 체크 컬럼(`stb_dp_spc_yn`, 체크='Y'/해제='N'). 더블클릭 일괄 적용도 기존 체크 컬럼처럼 동작. 저장: 신규는 'Y'/'N'(기본 'N'), 기존 행은 화면이 'Y'/'N' 을 보낼 때만 UPDATE — 한 번도 안 건드린 NULL 행은 다른 칸을 고쳐 저장해도 NULL 그대로(NULL 바인딩 대신 SET 절을 분기).
  - 배포 순서 무관: 파라미터 이름이 바뀌어 옛 모바일+새 백엔드, 새 모바일+옛 백엔드 모두 필터 없이 전체가 나올 뿐 오류는 없다. 둘 다 올라가야 공백 칸이 빠진다.
  - 검증: `py_compile` 통과, 가짜 커서로 목록(hide_space N/Y)·저장(신규 Y/값없음, 기존 Y/NULL) SQL 의 `?` 개수와 파라미터 개수 일치 확인. PC·모바일 화면 esbuild 문법 검사 통과.

### [2026-10-02.17] 모바일 실시간 판매 분석 — KPI 카드 2×2 → 한 줄 4개
- **파일**: `mobile-frontend/src/RtSalesMixMobile.jsx`
- **내용**: 사용자 "KPI height 가 너무 크다, 가시성이 약해". 2×2 카드(약 150px)를 4개 한 줄(약 60px)로 바꿔 아래 판매 순위가 더 보이게 했다. 상품·결제·시간대·테이블 네 탭 공통(`KpiGrid`). 값 18→15px, 라벨·값은 넘치면 …, 보조줄은 최대 두 줄. 좁은 칸에 맞게 시간대 탭 라벨 '현재까지 실매출'→'누적 실매출', '누적 영수건수'→'영수건수' (? 도움말 설명은 그대로).

### [2026-10-02.16] 모바일 메뉴 — 리포트 이름 옆 '실시간' / '마감' 배지
- **파일**: `mobile-frontend/src/DataModeBadge.jsx`(신규), `mobile-frontend/src/App.jsx`, `mobile-frontend/src/FavoriteMenuSection.jsx`
- **내용**: 사용자 "실시간으로 나오는 것과 마감해서 나오는 것을 헷갈려한다. 메뉴 그룹은 내가 나누고, 리포트마다 실시간·마감 작은 배지 — 화면이 아니라 메뉴에". 매출 리포트 14개가 읽는 테이블을 백엔드 쿼리에서 확인해 분류했다.
  - 실시간(영수증 원장 bsn_*): 일 매출현황, 실시간 판매 분석, 취소 조회, 결제 조회(메뉴 ID 는 `m_stt_bsn_crg` 지만 실제로는 bsn_mst+bsn_crg), 전매장 실시간 현황.
  - 마감(집계 stt_bsn_*): 기간매출 조회, 상품 조회, 할인 조회, ABC 상품 분석, 판매부진상품 분석, 요일·공휴일 분석, 날씨매출 분석, 시간대별 심층분석, 본사 기간매출 조회.
  - 분류표와 배지는 `DataModeBadge.jsx` 한 곳(`REPORT_DATA_MODE`). 좌측 메뉴(App.jsx)·즐겨찾기 목록(FavoriteMenuSection.jsx)에서 메뉴 이름 오른쪽(★ 앞)에 `<DataModeBadge menuId=… />` → 배지가 세로로 줄 맞춰 보임. 실시간=빨간 점 붉은 배지, 마감=회색 배지. 표에 없는 메뉴(등록 화면 등)는 배지 없음.
  - 처음엔 화면 제목 옆(MobileToolbar)에 붙였다가 사용자 지적으로 메뉴로 옮김 (헤더 쪽 변경은 되돌림, 배포 전).
  - 새 리포트를 만들거나 화면이 읽는 테이블을 바꾸면 분류표도 같이 고칠 것.

### [2026-10-02.15] 모바일 상품 조회 — 상품 행 누르면 뜨던 상세 시트 제거
- **파일**: `mobile-frontend/src/SttBsnGdMobile.jsx`
- **내용**: 사용자 "클릭했을 때 나오는 세부내역은 값이 대부분 없으니 제거". 상품 행을 누르면 열리던 바텀시트(매출 요약·주문/수량·세금/할인·채널/결제·기타)와 그 전용 컴포넌트(DetailSection·DetailRow)·스타일을 지웠다. 상품 행은 누름 동작 없음, 분류별 보기에서 분류 행을 눌러 그 분류 상품만 보는 기능은 유지.
  - 시트에서만 쓰던 계산값(실단가·수량 비중·할인 합계)도 빼고 비중 계산만 남김. 매출합계 ? 도움말에서 "공급가액·부가세액은 행을 누르면 확인"·수량%·실단가 설명을 지우고 비중 설명을 상품·분류 공통으로 고침.
  - 하네스 캡처로 상품 행 눌러도 시트 안 뜸·분류 눌러 좁히기 정상 확인.

### [2026-10-02.14] 모바일 상품 조회 — 카드 → 그리드 · 분류별(대/중/소) 매출 보기 추가
- **파일**: `mobile-frontend/src/SttBsnGdMobile.jsx`, `mobile-frontend/src/MobileDataGrid.jsx`
- **내용**: 사용자 "카드가 너무 커서 보기 불편, 그리드로. 상품분류별 매출도 보고 싶다".
  ① 상품 카드(한 화면에 2개 남짓)를 공용 `MobileDataGrid` 표로 바꿨다. 상품명(아래 줄 소분류) · 수량 · 매출액 · 비중(막대). 헤더를 누르면 정렬(처음은 매출액 큰 순), 행을 누르면 기존 상세 시트. 위 정렬 칩은 헤더 정렬로 대체.
  ② [상품별 | 분류별] 전환 + 분류별에서 [대분류/중분류/소분류] 선택. 분류 행을 누르면 그 분류 상품만 상품별로 보여주고 위에 "분류명 ✕" 칩으로 해제.
  ③ 분류별 집계는 이미 받은 상품 행을 화면에서 묶는다 → **백엔드 변경·추가 DB 조회 없음**. 상단 분류·0원 제외·합계 바와 숫자가 맞는다. 중·대분류 이름은 기존 분류 드롭다운 목록(goods-higher / 대분류 미선택 때 받은 goods-major)에서 찾는다. PC 분류별 탭 API(tab2-class)는 단계 바꿀 때마다 DB 를 다시 조회하고 상단 분류·0원 제외가 안 맞아 쓰지 않았다.
  ④ 버그 수정: 상단 분류를 서버로 넘기던 것을 빼고 화면에서 거른다 (PC 상품조회 탭1과 동일, 메모리 `project_sttbsngd_class_filter`). 넘기면 쿼리의 LEFT JOIN ON절 때문에 선택 분류 밖 상품이 '미등록 상품'·미분류로 섞여 나왔다. 비중은 거른 뒤 보이는 상품 기준으로 계산.
  ⑤ 버그 수정: 기본 날짜를 `toISOString`(UTC)으로 만들어 오전 9시 전에는 오늘이 어제로 잡히던 것을 로컬 날짜로.
  ⑥ `MobileDataGrid` 에 선택 옵션 추가(기존 사용 화면 동작 그대로): 컬럼 `render(row)`·`firstDir`, `defaultSort`·`fit`(좌우 스크롤 없이 폭 맞춤·… 처리)·`fontSize`·`bottomSpacer`.
  - 빌드 없이 하네스(가짜 API + esbuild + 헤드리스 Chrome 393px)로 상품별·소/중분류·분류 눌러 좁히기·대분류 필터·상세 시트 캡처 확인.

### [2026-10-02.13] CLAUDE.md — 같은 로직 중복 구현 금지·공통 모듈 원칙 추가
- **파일**: `CLAUDE.md`
- **내용**: 사용자 "CubeStation 의 공통 모듈 우선 원칙을 webCC 에 맞게 각색해서 추가". CubeStation CLAUDE.md 절대 금지 7번을 바탕으로, 절대 금지 원칙 5번(요약)과 §4 하위 절 "같은 로직 중복 구현 금지 → 공통 모듈"(상세)을 추가.
  - webCC 에 맞게 바꾼 점: 확인 범위를 `backend/`·`frontend/src/`·`mobile-frontend/src/` 로, 백엔드·PC·모바일 공통 모듈 위치 표 추가. PC·모바일은 따로 빌드해 JS 를 공유할 수 없으므로 둘이 같이 쓰는 규칙·계산은 백엔드에 한 번(바코드 자동생성 예). 다른 저장소(CubeStation·신화)와 겹치는 로직은 원본을 정하고 복사본에 원본 주석(`receipt_parser.py` 예).
  - 사례: ❌ 순매출 공식이 14개 파일에 따로 있어 하나씩 고친 일과 객단가 추이 `sbt_st='STS'` 누락(2026-10-01.03), ✅ `PanelFold.jsx`(2026-09-30.33)·`goodsSaveUtils.js`.

### [2026-10-02.12] AI 관리 > 프롬프트 — 저장된 샘플 목록 제거 · 샘플 테스트는 지원하는 기능만
- **파일**: `frontend/src/AiMngPrompt.jsx`, `backend/ai/mng/ai_mng_router.py`
- **내용**: 사용자 "샘플 목록은 사용 안 할 것 같다. 제거".
  ① 화면에서 [저장된 샘플](추가·삭제)·[샘플 목록 불러오기]·처음 열 때 샘플로 테스트 칸 채우기를 뺐다 (샘플 목록 조회 호출도 없앰). 테스트 원문은 직접 넣는다.
  ② `/prompt/kinds` 가 `testable`(샘플 테스트 지원 기능 = `_TESTERS`)을 넘기고, 지원하지 않는 기능(AI 매출 브리핑)은 샘플 테스트 칸 자체를 숨김. 저장 안내도 "[사용 시작]을 누르면 적용됩니다"로.
  백엔드의 샘플 API(`/sample/*`)와 공통 DB 샘플 표는 그대로 둠 (화면만 안 씀, DDL 없음).

### [2026-10-02.11] AI 매출 브리핑 — 날씨는 위치를 믿을 수 있을 때만 (관측소 6곳 밖 매장은 지난 날짜 날씨 생략)
- **파일**: `backend/ai/brief/brief_weather.py`, `backend/ai/brief/brief_sections.py`, `backend/ai/brief/brief_db.py`, `backend/ai/brief/brief_store.py`, `docs/AI_매출브리핑_설계.md`
- **내용**: 사용자 "관측소 6곳에 해당하지 않으면 날씨가 안 나오는 게 좋겠다" (수원·파주 매장에 서울 관측소 날씨가 나가던 것).
  ① 지난 날짜 실측 날씨(일일 보고 날씨·날씨 영향·비 오는 날 메뉴 등): `station_for` — 매장 좌표가 있으면 지정 관측소(없으면 가장 가까운 곳)가 `WX_STN_MAX_KM`(기본 20km) 안일 때만, 좌표가 없으면 매장 등록에서 관측소를 직접 고른 매장만. 미지정을 서울(108)로 보던 것 폐지 (`shop_info` 가 `stn_set` 을 넘김).
  ② 오늘 예보: 매장 좌표 → 그 동네 격자는 그대로(정확), 좌표가 없으면 위 관측소 격자, 그것도 없으면 예보 생략 (예전엔 서울).
  ③ [브리핑 설정] > 브리핑 내용에 "지난 날씨 쓰는 거리"(5~50km) 추가. 측정 예: 코엑스·가산·다산 → 서울, 수원(약 35km)·파주 운정 → 생략, 광주 → 광주.

### [2026-10-02.10] AI 매출 브리핑 — 실제 이력 점검 반영 (비교 없을 때 끝인사·본사 날씨·새 매장 영업 시작·지난 날짜 '오늘'·시간대 말)
- **파일**: `backend/ai/brief/brief_core.py`, `backend/ai/brief/brief_sections.py`, `docs/AI_매출브리핑_설계.md`
- **내용**: 사용자 "내용 점검" (brief 377~380 등).
  ① 비교할 지난 기록이 없을 때(새 매장·새 브랜드, 휴일 비교) 끝인사 흐름을 '비슷(flat)'이 아닌 `none` 으로 — 비포블루밍 본사가 비교도 없는데 "꾸준한 매출로 안정적인 모습"이라고 했다(방향 "지난주와 비슷하다"). none 은 평가 없이 응원만(본사 전용 방향 2개, rule 에도 한 줄).
  ② 본사 브리핑은 날씨를 넣지 않음 — 매장 위치가 없어 늘 서울 예보·서울 관측소였다(전국 매장 브랜드면 틀린 말). 지난 날짜 본사 실측 날씨 조회도 생략.
  ③ 새 매장 영업 시작: 오늘 예상(같은 요일 기록·최소 영업 14일)을 못 만들면 어제 보고(하루 매출·인기 메뉴, 일일 보고 단락)로 대신 — 강남점이 어제 매출이 있는데 "들려 드릴 매출 기록이 없습니다" 안내를 들었다.
  ④ 일일 보고 끝인사 rule 에 "그날은 data_day 로 부르고 그날을 돌아보며 다음 영업을 응원" — 끝인사에서 지난 날을 '오늘'이라 불렀다(강남점 10/1). 금지할 말은 적지 않음(따라 씀).
  ⑤ 시간대 말 보정 확대: '오늘 아침 …' → '오늘 …', '저녁 마감 보고'·'아침 브리핑' → '마감 보고'·'브리핑' (첫 80자, 뒤에 숫자가 오는 시각 '오늘 오후 2시'는 그대로).

### [2026-10-02.09] AI 관리 — [브리핑 설정] 탭 추가 (AI 매출 브리핑 전체 설정값 보기·고치기)
- **파일**: `frontend/src/AiMngBriefConfig.jsx`(신규), `frontend/src/AiMng.jsx`, `backend/ai/mng/ai_mng_router.py`, `backend/ai/brief/brief_store.py`, `backend/ai/brief/brief_core.py`, `docs/AI_매출브리핑_설계.md`
- **내용**: 사용자 "ai_brief_config 도 설정 화면이 필요하겠다" (음료 분류 낱말을 SQL 로 고쳐야 했던 것).
  ① 화면: AI 관리 > [브리핑 설정] — 묶음별 카드(날짜와 다시 만들기 / 브리핑 내용 / 음성 / 알림 / 상품 분류 낱말). 바꾼 칸은 노란 표시 + 상단 "바꾼 설정 n개 [저장][되돌리기]", 칸마다 기본값·[기본값으로], DB 에 행이 없으면 "지금 기본값으로 동작 중". 음성 모델을 바꾸면 그 모델에 없는 목소리는 첫 목소리로. 낱말은 글자 수(200자) 표시.
  ② 백엔드: `GET /api/ai-mng/brief-config/list` · `POST /brief-config/save` (CC 마스터). 화면에 내는 키·이름·범위·설명은 코드 `brief_store.CFG_SPEC`, 값만 DB (`config_save` = INSERT … ON DUPLICATE KEY UPDATE, 저장 즉시 캐시 비움). 검증 `brief_core.clean_config` — 숫자 범위, 시각 HH:MM(00:00~10:00), 낱말 쉼표 정리·중복 제거·20자/200자, 음성 모델(엔진·모델 탭에 있고 사용 중)·목소리 짝. 화면에 없는 키는 저장 거부.
  ③ 안 쓰는 값은 화면에서 뺌: BIZ_HOURS_SRC(미결), GEN_LEAD_MIN(배치 없앤 뒤 안 씀), HISTORY_DAYS(카드가 쓰지 않음). HOLIDAY_AHEAD_DAYS 를 코드 기본값(10)에 추가.
  DDL 없음 (기존 테이블). PC 빌드 + 백엔드 배포 필요.

### [2026-10-02.08] SMS 발송내역 — 수신번호 가운데 4자리 마스킹 · 누르면 전체 번호
- **파일**: `backend/crm/sms_send_router.py`, `frontend/src/SmsSend.jsx`
- **내용**: 사용자 "알림톡 내역 전체 조회에서는 중간 4자리 * 처리, 클릭했을 때 전화번호 보이게 / 다른 행을 누르면 앞의 것은 다시 가려지게 / 클릭마다 백엔드 확인은 비효율".
  ① 고객 정보관리(`CustomerCret`)와 같은 방식: 원본 열람 권한자(`can_unmask`: 본사·관리자·파트너·매장관리자·고객관리권한)는 `/api/sms-send/history` 가 원본을 주고 화면이 가운데를 가림(010-****-7440). 비권한자는 서버가 `mask_tel` 로 가린 값만 받음. 응답에 `can_unmask` 추가.
  ② 화면: 상세 보기에서 행을 누르면(방향키 이동 포함) 그 한 행만 하이픈 붙은 전체 번호를 파란 글씨로, 다른 행을 누르면 앞 행은 다시 가려짐. 클릭 때 서버 호출 없음. 엑셀은 화면 그대로(가린 번호, 선택 행만 전체).
  ③ 처음엔 클릭마다 1건 원본을 조회하는 API(`/history-tel`)로 만들었다가 사용자 지적으로 뺌.

### [2026-10-02.07] AI 매출 브리핑 — 영업 시작 '평소 나간 양'을 참고치로 (컵 선택 0원 상품 제외·음료는 하루 잔 수)
- **파일**: `backend/ai/brief/brief_sections.py`, `backend/ai/brief/brief_core.py`, `db_scripts/ai_brief_prep_alter.sql`, `docs/AI_매출브리핑_설계.md`
- **내용**: 사용자 "과거 데이터의 수량을 그대로 준비하라고 하니 브리핑이 이상하다" (실제 이력 brief_id 137, 가산점).
  ① 원인: `h_prep_forecast` 가 수량 순만 봐서 0원 줄(다회용컵 296·★★★★★★★★ 93·투고컵 71 — 결제 244건보다 많은 음료마다 붙는 컵 선택)이 1~3위. 다른 메뉴 단락(`amt > 0`)과 달리 금액을 안 걸렀다. 또 AI 가 단락 이름 '오늘 준비'를 보고 평균을 "챙기시고 미리 준비해두세요" 지시로 바꿨다.
  ② 수정: 금액 0 이하·기호뿐인 이름·`skip_kw`(다회용컵·투고컵·쇼핑백·빨대·보증금 등, data_params 로 변경 가능) 제외. 음료(CAT_KW_DRINK 소분류)는 메뉴별 잔 수 대신 하루 음료 잔 수 + 많이 나간 음료 이름(`drink_n` 2), 음료 외 메뉴만 수량(`menu_n` 3, `top_n` 은 안 씀). 수량은 어림수(`about_qty` 296→300). 데이터 `rule` 에 "지시하지 말고 평소 이 정도 나갔다고, 더하거나 다시 어림하지 않는다"(DB 프롬프트 수정 없이 동작).
  ③ 같은 브리핑에서 본 것: 판매 줄어드는 메뉴는 지난주 0개면 제외(파인 콜라다 42→0 — 판매 중단일 가능성, 메뉴판 제안이 엉뚱). AI 가 금지한 시간대 인사("좋은 아침입니다")를 쓰면 "안녕하세요"로 바꿈(`fix_time_greeting`, 앞부분만).
  ④ 설치 스크립트 기본값: 이름 '오늘 예상'·말투 '오늘 흐름을 미리 알려 주는 차분한 톤'·`{"weeks": 4, "drink_n": 2, "menu_n": 3}` (이미 설치한 DB 는 브리핑 단락 화면에서 바꾼다).
  ⑤ 배포 후 실측(brief 138 다산점): 컵·기호 줄은 빠지고 음료 하루 잔 수·이름으로 나왔으나 AI 가 여전히 "10개쯤 준비하시면 좋겠습니다". rule 에 금지 표현('준비하세요')을 적은 게 오히려 따라 쓰게 만듦 → 해야 할 것만 적는 문장("사실과 예상으로만, 권유·할 일을 붙이지 않는다")으로 바꾸고, data_params 의 `rule` 로 배포 없이 바꿀 수 있게 함.

### [2026-10-02.06] AI 매출 브리핑 — 단계별 걸린 시간 기록 · 만드는 동안 대기 안내 + 잔잔한 배경음
- **파일**: `db_scripts/ai_brief_timing_alter.sql`(신규), `db_scripts/ai_brief_mariadb_create.sql`, `backend/ai/brief/brief_core.py`, `backend/ai/brief/brief_store.py`, `mobile-frontend/src/briefPlayer.js`, `mobile-frontend/src/BriefCard.jsx`, `mobile-frontend/src/BriefMobile.jsx`, `mobile-frontend/public/brief_wait.mp3`(신규), `mobile-frontend/tools/make_brief_wait_bgm.py`(신규)
- **내용**: 사용자 "브리핑은 버튼을 누를 때 만들어지니 성능을 신경 쓰자 / 운전 중 듣는 경우가 많으니 기다리는 동안 안내 멘트와 잔잔한 배경음".
  ① 시간 기록: 새 표 대신 `ai_brief_log` 에 `db_ms`(센터 DB 집계)·`ai_ms`·`tts_ms`·`total_ms` 컬럼 추가(사용자 결정, 스크립트 실행 필요). 브리핑 저장과 따로 UPDATE(`save_timing`, mod_dt 유지)라 컬럼이 없어도 브리핑은 영향 없음. 확인 SQL(시점별 평균·오래 걸린 10건)은 스크립트 아래.
  ② 대기 안내: 안내 음성 공통 파일에 WAIT "브리핑을 만들고 있어요. 잠시만 기다려 주세요." 추가(목소리별 1회).
  ③ 배경음: 저작권 없는 자체 합성 로파이 루프(Fmaj7-Em7-Dm9-Cmaj7, 72BPM, 53초, 417KB, 최대 -15dBFS — iOS 는 코드로 소리 크기를 못 줄여 파일을 작게). 생성 스크립트 `tools/make_brief_wait_bgm.py`(numpy+lameenc) — 마음에 안 들면 같은 이름 파일로 바꾸면 끝(상업 이용 허락된 음원).
  재생: [듣기] 후 0.7초 안에 응답이 오면(저장된 브리핑) 아무 소리 없이 바로 재생, 늦으면 같은 재생기에서 안내 → 배경음 반복 → 브리핑으로 이어짐(화면이 꺼져도 소리가 끊기지 않게 한 재생기). 실패·안내만이면 배경음 멈추고 안내 음성.

### [2026-10-02.05] AI 매출 브리핑 — 영업 시작(매장)을 '어제 보고'에서 '오늘 준비'로
- **파일**: `backend/ai/brief/brief_sections.py`, `db_scripts/ai_brief_prep_alter.sql`(신규)
- **내용**: 사용자 "매장 아침 브리핑은 어제 판매 보고 말고 과거 데이터로 prep 할 수 있게 예측성 데이터". 새 집계 함수 `prep_forecast` — 휴일·매출 없는 날을 뺀 최근 4주 같은 요일로 오늘 예상 매출(중앙값)·범위·결제 건수, 많이 나갈 메뉴 준비량(같은 요일 평균 수량, 음료 분류면 '잔'), 가장 바쁜 시간, 요즘 흐름(최근 2주 vs 그 전 2주 ±10% 이상), 오늘이 휴일이면 주의 한 마디. 예: "오늘 목요일은 약 320만 원 안팎의 매출이 예상됩니다… 많이 나갈 메뉴는 아메리카노 약 120잔, 카페 라떼 약 55잔…".
  DB 스크립트(사용자 실행): 단락 PREP_FORECAST '오늘 준비' 추가(우선 3·맨 앞), 하루 매출·인기 메뉴·기록 알림·날씨 영향은 영업 시작에서 빼고 일일 보고에만(어제 매출은 어제 날짜를 골라 일일 보고로), '오늘 전망'은 사용 안 함. 본사 브리핑·지난달 결산·지난주 요약·제안 단락은 그대로.

### [2026-10-02.04] AI 매출 브리핑 — 지난주 같은 요일이 휴일이면 비교 문장을 바꾸고 휴일 아닌 날과도 비교
- **파일**: `backend/ai/brief/brief_sections.py`, `backend/ai/brief/brief_core.py`
- **내용**: 사용자 "지난주 같은 요일이 공휴일이면 '지난주 같은 요일은 휴일이라…'처럼 다르게". 지금까지는 매출 문장 뒤에 한 마디만 붙였다.
  `holiday_ref`: 지난주 같은 요일이 휴일(주말에 겹친 추석 등 포함)이고 다룬 날은 아니면 → 비교 문장 자체를 "약 365만 원으로 **추석 휴일이었던 지난주 같은 요일보다** 82% 늘었습니다" + "**휴일이 아니었던 2주 전 같은 요일보다는** 11% 늘었습니다"(2주 전도 휴일이면 3주 전, 둘 다 없으면 "휴일과 비교한 것이라 차이가 크게 보일 수 있습니다"). 하루 매출(영업 시작·중간·마감·일일 — 중간 보고는 같은 시각까지)·본사 전체 매출·매장 순위 문장.
  끝인사 흐름(`closing_trend`)은 휴일 아닌 날 비교(`vs_alt_pct`)로 판단 — 휴일 때문에 줄어 보인 날을 '아쉬웠다'로 다독이지 않게. 다룬 날 자체가 휴일이면 '비슷'. 휴일 조회 범위를 28일 전부터로.

### [2026-10-02.03] AI 매출 브리핑 화면 — 본사 아이디로 매장 빈칸(본사 전체) 조회가 "매장을 선택하세요"로 막히던 것
- **파일**: `mobile-frontend/src/BriefMobile.jsx`
- **내용**: 공통 조회줄 `MobileToolbar` 가 [조회] 때 매장 선택을 필수로 검사해, 본사 아이디로 매장을 골랐다가 본사 전체(매장 빈칸)로 돌아가 조회하면 막혔다. 브리핑 화면은 매장 빈칸 = 본사(브랜드) 브리핑이고 브랜드 검사는 자체 `load` 에서 하므로 `skipValidation` 지정.

### [2026-10-02.02] AI 매출 브리핑 — 본사 끝인사 반복·지난 날짜 '어제/오늘'·매장명 섞임·숫자 대상 바뀜·메뉴명 마침표
- **파일**: `backend/ai/brief/brief_core.py`, `backend/ai/brief/brief_sections.py`, `backend/ai/brief/brief_store.py`
- **내용**: 사용자가 준 실제 브리핑 이력(본사·코엑스점 10건)에서 확인.
  ① 끝인사 반복("매장들과 함께 이 흐름/추세를 이어가시길…"): 방향 문장(guide)에 따라 쓸 만한 표현이 들어 있어 AI 가 옮겼다 → 방향은 '무엇을 전할지'만, 시점·흐름마다 2~4개 중 무작위. 최근 끝인사(`recent_closings`, 최근에 만든 브리핑의 마지막 두 문장 5개)를 AI 입력에 넣고 같은 표현·문장 틀 금지. 최근 문장의 숫자는 검증 허용 목록에서 제외.
  ② 지난 날짜 일일 보고에서 그날을 '어제/오늘'이라고 함(9/28 "어제는 7개 매장…", 9/25 "오늘은 추석") → 입력 `data_day`(어제/오늘/9월 28일) + 프롬프트 "그날을 어제·오늘이라 하지 않는다".
  ③ '다산점(에스프레소바)'의 괄호를 AI 가 지우다 다른 매장 '다산점'과 섞임 → 이름을 미리 말하기 좋게(`speak_nm`: 괄호 → 띄어 쓰기, 끝 마침표 '아메리카노.' 제거, 'INC)' 같은 앞 꼬리 제거) — 매장명·메뉴명 모두. 프롬프트 "이름은 그대로, 줄이거나 합치지 않는다".
  ④ 부진 지점 "3주 연속… 36% 감소"를 AI 가 "어제는 36% 감소"로 바꿈 → 문장을 "코엑스점은 최근 한 주 매출이 3주 전보다 36% 줄었습니다"로 기간을 붙이고, 프롬프트 "숫자는 원래 대상·기간과 함께 옮긴다".
  (정규식 패치 중 `\1` 이 제어문자로 들어간 줄을 발견해 고침 — 제어문자 검사 통과)

### [2026-10-02.01] AI 관리 > 엔진·모델 — 저장·취소 버튼을 위로
- **파일**: `frontend/src/AiMngEngine.jsx`, `db_scripts/ai_brief_mariadb_create.sql`
- **내용**: 사용자 요청 — 모델·기능 편집의 [저장]·[취소]를 아래에서 각 머리 줄(모델은 [모델 추가] 옆, 기능은 오른쪽 끝)로 옮김 (편집 중일 때만). 기능 표가 넓으면 칸이 늘어나 오른쪽 버튼이 화면 밖으로 밀려서 두 칸을 반반으로 고정(`minWidth: 0`, 표는 안에서 스크롤). 설치 스크립트의 SALES_BRIEF 메모·시점 설명 예전 이름(아침·점심 후·마감) → 영업 시작·중간 보고·마감 보고·일일 보고.

---

## 2026-10-01

### [2026-10-01.27] AI 매출 브리핑 — 제안 문장을 기본 문구 그대로 읽지 않고 매번 새 표현으로
- **파일**: `backend/ai/brief/brief_core.py`
- **내용**: 사용자 "'요즘 반응이 좋으니 재료를 넉넉히 준비하고 잘 보이는 곳에 올려보세요'가 여러 날 똑같이 나와 고정인 줄 알았다" — 제안 단락(SUG_MENU_UP 등)의 기본 문구를 AI 가 "말투만 입혀" 전하라는 지시 + 낮은 온도(0.2)로 거의 그대로 읽었다. 프롬프트 v0 [구성]을 "뜻은 그대로, 문장은 그대로 읽지 말고 매번 새로운 표현으로"로 바꾸고, DB 의 예전 프롬프트 버전이어도 지키도록 AI 입력의 제안 단락마다 `suggestion_rule` 을 넣음. AI 를 못 쓴 날(기본 문장)은 기본 문구 그대로.

### [2026-10-01.26] AI 매출 브리핑 — 중간 보고: 설정 시각 전 차단·'몇 시 몇 분까지 집계' 말하기, 만든 시각 보존 버그
- **파일**: `backend/ai/brief/brief_core.py`, `backend/ai/brief/brief_router.py`, `backend/ai/brief/brief_sections.py`, `backend/ai/brief/brief_store.py`, `mobile-frontend/src/briefPlayer.js`, `mobile-frontend/src/BriefCard.jsx`, `mobile-frontend/src/BriefMobile.jsx`
- **내용**: 사용자 "중간 보고를 일찍 만들면 다시 들어도 같은 내용 → 설정한 중간 보고 시각 전에는 막자 / 다시 들을 때 오해 없게 몇 시까지 집계한 건지 말해 달라".
  ① `/make`: 오늘 중간 보고는 설정 탭 수신 시각(없으면 시점 기본 14:30, `slot_open_dt`) 전이면 만들지 않고 NOT_YET 안내("중간 보고는 오후 2시 30분부터…, 그 전에는 영업 시작 브리핑", 안내 음성 공통 파일 추가). 오늘 기본 종류도 영업 중이라도 그 시각 전이면 영업 시작.
  ② 집계 시각: 하루 매출 문장 "오늘 오후 2시 35분까지"(분까지, `time_txt`), 템플릿 인사 "오늘 ○시 ○분까지 집계한 매출로 드리는 중간 보고입니다", AI 입력 `data_until{time_txt, rule}` + 프롬프트 줄, AI 가 빠뜨리면 첫 문장 뒤에 코드가 넣음(`ensure_until`). 화면: 브리핑 상자 제목 옆·카드 "오후 7:35 기준".
  ③ 버그: `ai_brief_log.mod_dt` 가 ON UPDATE 라 재생·평가·알림·음성만 붙이기 때마다 바뀌어 "중간·마감 보고 60분 뒤 다시 만들기" 시계가 계속 초기화됐다 → 그런 갱신은 `mod_dt = mod_dt`(keep_mod), 브리핑을 만들 때는 mod_dt = 집계 기준 시각으로 명시.

### [2026-10-01.25] AI 매출 브리핑 — 비교할 과거 데이터가 없으면 비교 문장을 아예 뺀다
- **파일**: `backend/ai/brief/brief_sections.py`
- **내용**: 사용자 "과거 데이터가 없으면 브리핑에서 빼라" — 지난주·전주·전달·작년 데이터가 없을 때 "지난주 같은 요일 기록은 없습니다" 같은 문장이 나갔다. `cmp_txt` 는 빈 글자, `amt_cmp` 로 "약 132만 원입니다"처럼 금액만, 비교 값(`vs_*_pct`·`cmp_txt`·지난주 금액 0원)은 AI 입력에서 제거(`drop_none_cmp`)해 AI 도 언급 못 하게. 하루 매출·지난주 요약·지난달 결산(작년 없으면 그 문장만 빠짐)·본사 전체 매출. 비교가 없으면 휴일 한 마디도 생략, 끝인사는 '비슷' 흐름.

### [2026-10-01.24] AI 매출 브리핑 — 평가에 선택 메시지 + AI 관리 피드백 탭에서 모아 보기
- **파일**: `db_scripts/ai_brief_trial_feedback.sql`(신규), `db_scripts/ai_brief_mariadb_create.sql`, `backend/ai/brief/brief_store.py`, `backend/ai/brief/brief_router.py`, `backend/ai/mng/ai_mng_router.py`, `mobile-frontend/src/BriefFeedback.jsx`(신규), `mobile-frontend/src/BriefCard.jsx`, `mobile-frontend/src/BriefMobile.jsx`, `frontend/src/AiMngBriefFeedback.jsx`(신규), `frontend/src/AiMng.jsx`
- **내용**: 👍/👎만으로는 "왜 별로인지" 알 수 없어 선택 메시지(300자)를 받는다. 모바일: 평가를 누르면 바로 저장 + 아래 메시지 칸(👎 "어떤 점이 아쉬웠나요?" / 👍 "좋았던 점…", [보내기]/[건너뛰기], iOS 확대 막으려 16px) — 카드·브리핑 화면 공용 `BriefFeedback.jsx`.
  저장: 새 표 `ai_brief_feedback`(사람마다 1행 — 본사·매장이 같은 브리핑을 들어서, 사용자 구분·매장명 스냅샷, 확인 상태·관리자 메모). `ai_brief_log.feedback_st` 도 그대로 갱신. 표가 없으면 평가는 저장되고 메시지만 오류.
  PC AI 관리: 탭 "수정 피드백" → "피드백" + [상품 번역 수정 | 매출 브리핑 평가] 전환. 브리핑 평가: 평가일 기간·평가·메시지 있는 것만·확인 안 한 것만, 줄을 누르면 들려준 문장·들어간 단락·만든 방식(AI/기본 문장·모델·프롬프트 버전), [확인함·메모 저장]·[선택 확인함]·[다시 새로]. API `/api/ai-mng/brief-feedback/list·review`.

### [2026-10-01.23] AI 매출 브리핑 — 무료 체험 (SALES_BRIEF_TRIAL)
- **파일**: `db_scripts/ai_brief_trial_feedback.sql`(신규), `backend/ai/brief/brief_core.py`, `backend/ai/brief/brief_router.py`, `mobile-frontend/src/BriefCard.jsx`, `mobile-frontend/src/BriefMobile.jsx`
- **내용**: 사용자 "다국어 20회 무료 사용처럼 브리핑도". AI 기능 사용이 꺼진 매장은 공통 기반 체험 방식(`AiJob.open(allow_trial=True)` + `ai_feature` `SALES_BRIEF_TRIAL` 행: ITEM·ONCE·20)으로 들을 수 있다. **새로 만드는 브리핑 1건 = 1회** — 문장 단계에서 1 차감, 음성·음성만 붙이기·안내 음성·미리듣기·다시 듣기는 차감 없음, AI 호출 실패면 돌려줌. 다 쓰면 새로 만들지 않고 TRIAL_END 안내(대리점 이름·연락처, 안내 음성 공통 파일 추가) — 체험 중 만든 브리핑은 다시 듣기 가능.
  `/status` 에 trial·trial_remain·trial_msg, `/make` 응답에 남은 횟수. 카드 제목 아래 금색 "무료 체험 n회 남음/무료 체험 종료", 브리핑 화면 위 안내 상자. 모델·프롬프트는 본 기능 것, 사용량·횟수는 체험 코드로 따로 쌓임. 횟수는 AI 관리 > 엔진·모델 > 기능에서 조정.
  **체험 행은 처음에 사용 안 함(use_yn='N')으로 넣는다** (사용자 — 지금 당장 열지 않음). 꺼져 있으면 체험 없이 지금처럼 AI 사용 매장만. 열 때 AI 관리 > 엔진·모델 > 기능 > SALES_BRIEF_TRIAL > 사용.

### [2026-10-01.22] AI 매출 브리핑 — 프롬프트 [자유롭게 할 것] + 그날 맥락·날씨·최근 시작 문장
- **파일**: `backend/ai/brief/brief_core.py`, `backend/ai/brief/brief_sections.py`, `backend/ai/brief/brief_store.py`
- **내용**: 사용자 제안 프롬프트를 다듬어 코드 기본 프롬프트(v0)에 추가 — 인사·잇는 말·맺음말·공감은 매번 새로, 그날 맥락·날씨·시점에 맞는 분위기(시점 말투: 영업 시작=하루를 여는 / 중간 보고=남은 영업 준비 / 마감 보고=하루 정리 / 일일 보고=그날 돌아보기, '좋은 아침'·'점심' 같은 시간대 인사 금지 — 매장 유형이 달라서), 단락 순서는 지키고 강조·풀이는 자유, 좋은 숫자는 함께 기뻐하고 나쁜 숫자는 사장님(본사면 매장) 탓으로 들리지 않게, 최근 시작 문장과 겹치지 않게, 매니저 말투. **자유는 표현에만** — 날씨·휴일은 분위기로만, 매출 오르내림의 원인으로 말하지 않음.
  AI 입력 추가: `day_context`(요일·주말·계절·월초/월말·휴일·연휴·명절 — 지난 날짜는 그날, 휴일 달력 `holiday` 는 여기 안으로 옮김) · `weather`(오늘 예보 한 줄 / 지난 날짜는 센터 DB 실측 SUNNY·CLOUDY·RAIN·HEAVY_RAIN·SNOW) · `recent_openings`(이 대상 최근 14일 브리핑 첫 문장 5개, ix_ai_brief_log_target). recent_openings 의 숫자는 숫자 검증 허용 목록에서 뺌. 센터 DB 자료는 `ctx.prefetch_context()` 로 연결 안에서 미리.
  DB 프롬프트 버전이 없어("코드 기본 사용중") 배포만 하면 적용. 화면에서 버전을 만든 뒤에는 그 버전에 같은 문단을 넣어야 함.

### [2026-10-01.21] AI 관리 프롬프트 탭 — 기능 공통 안내 문구
- **파일**: `frontend/src/AiMngPrompt.jsx`
- **내용**: DB 버전이 없을 때 안내가 "코드 기본 프롬프트로 **번역하고** 있습니다"로 나와 매출 브리핑에는 맞지 않았다(번역 기능 때 문구) → "동작하고 있습니다".

### [2026-10-01.20] AI 매출 브리핑 — 안내 음성 공통 파일 (매출 없음·마감 전·실시간 매출 없음·AI 연결 실패 등)
- **파일**: `backend/ai/brief/brief_core.py`, `backend/ai/brief/brief_router.py`, `backend/ai/core/ai_tts_ko.py`, `mobile-frontend/src/briefPlayer.js`, `mobile-frontend/src/BriefCard.jsx`, `mobile-frontend/src/BriefMobile.jsx`
- **내용**: 사용자 "미리듣기처럼 에러 나는 것들을 공통화해서 파일로 저장". 안내 7종 `brief_core.NOTICES` — NO_SALES(매출 기록 없음·전송 확인) / NO_LIVE(중간 보고인데 오늘 매출 안 올라옴) / NOT_CLOSED(마감 전 마감 보고) / AI_FAIL(AI 연결·통신 실패) / BUSY(만드는 중) / VOICE_FAIL(음성 실패 → 글) / QUOTA(월 사용량 소진 → 글). 매장 이름·호칭 없는 공통 문구라 목소리마다 한 번만 만들어 `brief_audio/_notice/{모델}_{목소리}_{코드}_{문구지문}.mp3` 로 모든 매장이 같이 씀 (문구를 고치면 지문이 바뀌어 저절로 새로).
  미리 만들기 `ensure_notices` — 음성 합성이 되는 때(브리핑 음성 생성·목소리 저장·미리듣기 뒤) 백그라운드로 없는 것만 → 나중에 AI·통신이 안 될 때도 소리 안내. 목소리당 약 380자 ≈ 8원, 처음 만든 매장 한도에서. 잔액 없음 등 실패면 조용히 멈춤.
  `/make`: 마감 보고를 마감 전에 누르면 **만들지 않고** NOT_CLOSED 안내 (이전엔 그 시각까지로 만들었음), BUSY·실패는 오류(409/500) 대신 200 + notice 코드. 브리핑 결과에도 notice(N→NO_LIVE/NO_SALES, Q→QUOTA, 음성 없음→VOICE_FAIL). 새 `GET /api/ai-brief/notice` (범위 확인, 파일 없으면 그때 만들어 보고 안 되면 404). 화면은 `playNotice` 로 재생, 파일이 없으면 소리 없이 글만 (오류 문구 안 띄움). 음성용 "POS" → "포스".

### [2026-10-01.19] AI 매출 브리핑 — 공휴일(sys_holiday) 반영
- **파일**: `backend/ai/brief/brief_db.py`, `backend/ai/brief/brief_sections.py`, `backend/ai/brief/brief_core.py`
- **내용**: 사용자 "프롬프트에서 sys_holiday 를 참고하자". 센터 DB `sys_holiday`(holiday_date·holiday_nm·is_weekend·holiday_type, h_id 없음)를 브리핑 1건에 한 번 범위 조회(비교일 7일 전 ~ 앞으로 `HOLIDAY_AHEAD_DAYS` 10일, 설정 행 없어도 기본값).
  ① 매출 비교(하루 매출·본사 전체 매출): 비교하는 두 날 중 한쪽만 **평일 휴일**이면 "어제는 개천절 휴일이라 평소와 차이가 있을 수 있습니다 / 지난주 같은 요일은 대체공휴일이라 비교에 차이가 …" 를 say 에 덧붙임 (주말에 겹친 휴일·둘 다 휴일이면 말 안 함). 본사 전체 매출의 "어제" 고정 → 날짜 말(일일 보고면 9월 28일).
  ② AI 입력 `holiday`: today(오늘이 휴일) · upcoming(다가오는 쉬는 묶음 최대 2개, 영업 시작·마감 보고) + rule. 휴일 사이가 주말뿐이면 한 묶음(개천절 토 + 대체공휴일 월 = "10월 3일 토요일부터 10월 5일 월요일까지 개천절 연휴"), 평일 휴일이 끼면 앞뒤 주말까지 넓힘(설날 2/14~2/18), 토요일 휴일만 있으면 그날 하루. '어린이날/부처님오신날' → '어린이날과 부처님오신날'. 프롬프트 v0 에 휴일 줄 추가, 템플릿도 오늘 휴일(인사 뒤)·다가오는 휴일(끝인사 앞) 문장.
  사용자가 준 2025~2026 실제 데이터로 시점·날짜 10가지 확인, 숫자 검증 통과.

### [2026-10-01.18] AI 관리 — 브리핑 단락 탭 (단락 보기·고치기)
- **파일**: `frontend/src/AiMngBrief.jsx`(신규), `frontend/src/AiMng.jsx`, `backend/ai/mng/ai_mng_router.py`, `backend/ai/brief/brief_store.py`, `backend/ai/brief/brief_core.py`
- **내용**: 사용자 "지정한 단락은 webCC 에서 볼 수 없나?" → 보기+수정 선택. 지금까지 단락(웹서버 MariaDB `ai_brief_section`, 37개)은 SQL 로만 볼 수 있었다.
  PC AI 관리에 [브리핑 단락] 탭: 시점·분석/제안·대상·사용·검색 필터 + 목록(사용 안 함은 회색 줄) + 오른쪽 편집. 고칠 수 있는 칸은 이름·사용·나가는 시점(체크)·업종·발동 조건 값·집계 파라미터·우선순위·표시 순서·재발동 금지·최소 영업 일수·말투·기본 문구·메모. 코드·분석/제안·대상·집계 함수·발동 종류는 코드와 짝이라 보기만.
  API `/api/ai-mng/brief-section/list·save` (CC 마스터만). 저장 검증 `brief_core.clean_section` — 시점·업종은 마스터에 있는 값만, 요일(MON~SUN)·날씨(RAIN·SNOW·HEAT>=n·COLD<=n)·이름=값 형식, 지표/추세 조건은 **값만** 바꿀 수 있음(이름 바꾸면 코드가 못 읽어 조용히 기본값이 되므로 거부), 파라미터 JSON, 문구 { } 짝. 저장 즉시 캐시 비움 → 다음 브리핑부터 적용.

### [2026-10-01.17] AI 매출 브리핑 — 다시 만든 음성이 휴대폰 캐시 때문에 예전 소리로 나오던 것
- **파일**: `backend/ai/brief/brief_router.py`
- **내용**: `/api/ai-brief/audio` 가 `Cache-Control: max-age=86400` 이라 휴대폰이 하루 동안 저장본을 서버에 묻지 않고 재생했다. 중간·마감 보고는 60분 뒤 같은 brief_id(같은 주소)로 다시 만들어지므로 새 음성이 있어도 예전 음성이 나올 수 있었다 → `private, no-cache`(매번 바뀌었는지 확인). 이미 하루 캐시로 받아 둔 오늘 음성은 이력 행을 지워 새 brief_id 로 다시 만들도록 사용자에게 SQL 안내 (실행은 사용자).

### [2026-10-01.16] AI 매출 브리핑 — 끝인사(칭찬·격려·응원)를 AI 가 매번 새로
- **파일**: `backend/ai/brief/brief_core.py`
- **내용**: 사용자 "끝마침 인사 — 화이팅, 매출이 오르면 잘했다, 떨어지면 좀 더 노력해 보자 / 고정 문구 말고 그때마다 다르게".
  코드는 흐름만 판단(`closing_trend`: 대표 비교 `vs_last_week_pct` — 오름·내림·비슷, 개업 후 최고 기록)해 방향(`_CLOSING_GUIDE` 시점×흐름, 본사 별도)과 무작위 말투(`_CLOSING_TONES`)를 AI 입력 `closing` 으로 넘기고, 문장은 AI 가 매번 새로 쓴다. 지시를 데이터 안(`closing.rule`)에도 적어 DB 에 저장된 예전 프롬프트 버전이어도 동작. 프롬프트 v0 [구성]에 끝인사 줄 추가.
  AI 를 못 쓸 때(한도 소진·검증 실패)만 준비 문장(`_CLOSING`, 무작위). 영업 시작 인사의 "오늘도 힘내세요"는 끝인사와 겹쳐 뺐다. 이미 저장된 브리핑·음성은 그대로.

### [2026-10-01.15] AI 매출 브리핑 — 대시보드 카드 도움말 제거
- **파일**: `mobile-frontend/src/BriefCard.jsx`
- **내용**: 사용자 요청으로 카드 제목 옆 도움말(ⓘ, `MobileInfoTip`)과 안내 문구(`TIP`) 제거. 제목줄 배치("날짜 골라 듣기 ›" 오른쪽 정렬)는 그대로.

### [2026-10-01.14] AI 매출 브리핑 — 숫자 읽기 자연스럽게 (음성 숫자 한글 변환·시각 12시간제·객단가 천 단위)
- **파일**: `backend/ai/core/ai_tts_ko.py`(신규), `backend/ai/core/ai_tts.py`, `backend/ai/brief/brief_sections.py`
- **내용**: 사용자 "숫자를 읽는 게 부자연스럽다" — 음성 엔진이 '19시'→십구 시, '1만 원'→일만 원, '40개'→사십 개로 읽었다.
  ① `ai_tts_ko.to_speech()`: 음성 엔진에 보낼 때만 숫자를 한글 발음으로 (화면 글은 그대로). 고유어 단위(시각·시간·개·잔·명·번·배·곳 …)는 '저녁 일곱 시·마흔 개·스물한 명', 금액 단위는 값으로 합쳐 '만 오천 원·일억 오천만', %·도·mm·월(유월·시월)·영하, 한자어 단위는 띄어 '삼십삼 건'. `synthesize(lang='ko')` 기본 적용, 글자 수·요금은 실제 보낸 글 기준.
  ② 화면 글: `hour_txt`/`range_txt` 24시간제 → 때 붙인 12시간제('저녁 7시', '오후 2시부터 5시까지', 자정 넘으면 '새벽 1시'). `won()` 1만~10만 원은 천 단위('약 1만 1천 원' — 객단가가 '약 1만 원'으로 뭉개지던 것).
  이미 만든 음성 파일은 그대로 (오늘 중간·마감 보고는 60분 뒤 다시 만들 때, 지난 날짜는 처음 듣는 날부터 적용).

### [2026-10-01.13] AI 매출 브리핑 — 실패 기록이 사용량 통계에 실패로 안 잡히던 것
- **파일**: `backend/ai/brief/brief_core.py`
- **내용**: AI 관리 > 사용량 통계에서 음성 실패 3건이 "엔진 빈칸·호출 3·실패 0" 으로 보였다. 실패 기록에 `engine_cd`·`fail_cnt` 를 안 넣었기 때문 → 음성 실패는 `_log_tts_fail()`(모델 행에서 엔진 조회, fail_cnt=1), 문장 AI 실패도 fail_cnt=1. 요금은 그대로 0.

### [2026-10-01.12] AI 매출 브리핑 — 음성만 실패할 때 문장 요금 중복 방지·쉬운 오류 문구
- **파일**: `backend/ai/core/ai_tts.py`, `backend/ai/brief/brief_core.py`, `backend/ai/brief/brief_router.py`
- **내용**: OpenAI 키 설정 직후 잔액 없음(429 insufficient_quota)으로 미리듣기 실패 → 확인 중 발견.
  ① 글은 있고 음성이 없는 브리핑은 키만 있으면 [듣기]마다 `run_brief` 로 문장 AI(Claude)부터 다시 만들어, 음성이 계속 실패하는 동안 누를 때마다 문장 요금이 빠졌다 → `attach_voice()` 로 **문장은 그대로 두고 음성만 붙인다** (실패해도 글·이력 유지, TTS 실패 기록만).
  ② 미리듣기·브리핑 화면에 OpenAI 영어 원문 오류(결제 URL 포함)가 그대로 나왔다 → `ai_tts.user_message()` 로 잔액 없음/설정 문제/잠시 바쁨/연결 실패/준비 안 됨 쉬운 문구, 원문은 서버 로그·사용량 기록에만. 브리핑은 "음성을 만들지 못해 글로만 보여 드립니다. + 사유".
  가짜 의존성 테스트: 잔액 없음 3회 → 문장 재생성 0회 / 충전 후 음성만 붙음 / 이후 저장본 재생.

### [2026-10-01.11] AI 매출 브리핑 — 대시보드 카드 프리미엄 디자인·애니메이션
- **파일**: `mobile-frontend/src/BriefCard.jsx`
- **사용자 요청**: 대시보드 상단 매출 브리핑 카드를 특화된 프리미엄 디자인으로, 애니메이션 추가.
- **내용**: 짙은 에메랄드 그라데이션 카드 + 금색 AI 배지 + 날짜·"오늘의 장사를 목소리로". 가운데 둥근 재생 버튼과 재생 진행 링(SVG). 애니메이션 — 카드 등장, 배경 빛 흐름·빛줄기, 대기 중 버튼 숨쉬기 파동, 재생 중 음파 막대, 만드는 중 금색 회전 링·점 깜빡임·"AI가 매출을 분석하고 있어요" 반짝임, 문장 펼침. 휴대폰 '동작 줄이기' 설정이면 애니메이션 끔. 종류 칩(영업 시작·중간 보고·마감 보고)은 유리 느낌, 도움말(?) 툴팁. 헤드리스 Chrome 캡처(대기·만드는 중)로 확인.

### [2026-10-01.10] AI 매출 브리핑 — 배치 대신 "날짜 골라 듣기", 시점 이름 변경, 알림은 체크한 시각에만
- **파일**: `backend/ai/brief/brief_core.py`·`brief_router.py`·`brief_sections.py`·`brief_store.py`·`brief_push.py`(신규)·`__init__.py`, `backend/ai/brief/brief_batch.py`(삭제), `backend/ai/__init__.py`, `backend/main.py`(lifespan), `mobile-frontend/src/BriefMobile.jsx`·`BriefCard.jsx`·`briefPlayer.js`·`App.jsx`, `mobile-frontend/public/sw-push.js`, `db_scripts/ai_brief_ondemand_alter.sql`(신규)·`ai_brief_mariadb_create.sql`·`ai_brief_section_seed.sql`, `docs/AI_매출브리핑_설계.md`
- **사용자 요청**: ① DB 스케줄(배치)은 관리 포인트가 많다 → "지난 브리핑" 탭을 "브리핑 듣기"로, 날짜(최근 1개월)를 골라 재생을 누르면 그때 음성 생성 ② 과거는 그날의 브리핑 하나, 오늘만 3종류 ③ 매장 유형이 다양하니 아침·점심·저녁 대신 영업 시작·중간 보고·마감 보고 ④ 설정의 "브리핑 도착 알림" 제거 — 시점을 하나라도 체크하면 푸시.
- **생성**: `POST /api/ai-brief/make` — 저장본이 있으면 그대로(재생 비용 없음), 없으면 지금 생성(10~30초). 지난 날짜는 새 시점 `DAY`(일일 보고, 그날 하루 데이터 · "9월 28일 매출은…"), 오늘은 MORNING/LUNCH/CLOSE 중 선택, 처음 골라 둘 것은 매장 영업 상태(개점 전·영업 중·마감)로. 오늘의 중간·마감 보고는 60분 지나면 다시 만들고, 음성 없이 저장된 건 음성을 만들 수 있게 되면 다시 만든다. 다른 요청이 만드는 중이면 409. 음성 30일 정리는 /make 뒤 하루 한 번.
- **알림**: 작업 스케줄러 대신 webCC 서버 안 1분 확인(`brief_push`, main.py lifespan). 설정에서 시점을 하나라도 체크해 저장하면 그 휴대폰을 기기로 등록하고 체크한 시각에 "○○ 브리핑을 들어 보세요" 알림. DB 원자적 선점(gen_st 'R' 자리 행)으로 한 번만. 알림을 누르면 그 날짜·종류가 골라진 화면이 열림. `.env WEBCC_BRIEF_PUSH=N` 이면 끔. 별도 `/push` API·도착 알림 칸 삭제.
- **이름**: 시점 영업 시작/중간 보고/마감 보고/일일 보고, 인사말·단락 문구에서 아침·오전·오후 제거.
- **DB**: `ai_brief_ondemand_alter.sql` — 시점 이름 변경, DAY 시점 추가, 단락 27개를 일일 보고에 연결(오늘 예보로 판단하는 제안 3개 제외), MAX_PAST_DAYS·REGEN_MIN 설정. 생성·시드 스크립트도 같은 최종 상태로.
- **확인**: 가짜 데이터로 일일 보고·오늘 3종 문장, 저장본 재사용/다시 만들기 판단 6가지, 알림 시각·중복·늦음 처리 확인. py_compile·FastAPI 라우트·모바일 esbuild 번들, 헤드리스 Chrome 캡처(듣기 오늘·지난 날짜·설정). 빌드 없음.

### [2026-10-01.09] AI 매출 브리핑 — 목소리 선택을 성별·목소리 타입 드롭다운으로, 중성 목소리 제거
- **파일**: `backend/ai/core/ai_tts.py`, `mobile-frontend/src/BriefMobile.jsx`
- **사용자 요청**: 모바일 목소리 선택을 여성/남성 드롭다운 + 목소리 타입 드롭다운으로, 중성 제거.
- **수정**: 목소리 목록을 (ID, 성별 F/M, 타입)으로 나누고 `/api/ai-brief/meta` 가 `gender`·`gender_nm`·`type_nm` 을 함께 준다. OpenAI 중성(alloy) 제거 → 여성 4(밝은·차분한·따뜻한·부드러운)·남성 3(차분한·낮은·힘 있는). 설정 화면은 라디오 목록 대신 [성별] [목소리 타입 ▶ 미리듣기] 두 줄 — 성별을 바꾸면 그 성별 첫 목소리로. 예전에 고른 목소리가 목록에 없으면 기본 목소리로 보여 주고 저장한다 (서버도 없는 목소리는 엔진 기본으로 생성). 헤드리스 Chrome 캡처로 확인.

### [2026-10-01.08] AI 매출 브리핑 — 목소리 미리듣기 실패 사유 표시, 음성 준비 상태 안내
- **파일**: `backend/ai/core/ai_tts.py`, `backend/ai/brief/brief_router.py`, `mobile-frontend/src/BriefMobile.jsx`
- **증상**: 설정 화면 목소리 미리듣기가 "재생하지 못했습니다"만 뜸 (AI 관리 상태 칩 "OpenAI 설정 필요" — 음성 엔진 tts-1 이 OpenAI 키·패키지를 씀).
- **수정**: `ai_tts.readiness()` — 음성 모델·사용 여부·키·패키지를 호출 없이 점검. `/api/ai-brief/meta` 에 `tts_ready`·`tts_reason` 추가. 설정 화면은 준비 안 됐으면 목소리 칸에 "지금은 브리핑이 글로만 나갑니다" 안내(본사·CC 계정은 사유까지, 매장은 문의 안내)하고 미리듣기 버튼을 막는다. 미리듣기가 실패하면 서버가 준 사유를 보여 준다.

### [2026-10-01.07] 푸시 구독 — 해시로 못 찾아도 기기를 찾고, 그래도 중복이면 "이미 등록됨"으로 처리
- **파일**: `backend/notify_setting_db.py`
- **경위**: .06(해시 파라미터 NVARCHAR 변환) 배포 후에도 같은 중복 오류(2601)가 남 → 해시 비교만으로는 원인을 확정할 수 없음 (실제 DB 계산열 정의가 문서와 다를 가능성).
- **수정**: `_find_sub_id()` 신설 — ① 해시 계산열로 찾고 ② 못 찾으면 그 사용자 기기들 안에서 endpoint 본문 직접 비교. 조회·등록(UPDATE)·해제(DELETE)는 찾은 PK id 로. 그래도 INSERT 가 고유 인덱스 중복이면 롤백 후 "이미 등록됨"(성공)으로 돌려준다 — 알림 종류·시간은 사용자 단위 update_alert_settings 가 맞춘다. 재고 알림 다시 켜기·구독 해제도 같은 함수를 써서 함께 해결. 브리핑 알림의 만료 구독 정리(`brief_core.push_brief`)도 해시 대신 읽은 행 id 로 삭제. py_compile·가짜 커서로 자리표시자·흐름 확인.
- **확인**: 사용자 조회 결과 계산열 정의는 `CONVERT(varbinary(32), hashbytes('SHA2_256', [endpoint]))`, endpoint `nvarchar(max)` — 문서와 같음. .06 의 NVARCHAR 해시로 이론상 맞아야 하므로 .06 배포 반영 여부가 의심되나, .07 은 해시와 무관하게 동작.

### [2026-10-01.06] 푸시 구독 — 같은 휴대폰으로 다시 구독하면 중복 오류(2601) 나던 것 수정
- **파일**: `backend/notify_setting_db.py`, `backend/stock_alert.py`, `backend/ai/brief/brief_core.py`, `mobile-frontend/src/BriefMobile.jsx`
- **증상**: 모바일 AI 매출 브리핑 설정 > "브리핑 도착 알림" 켜기에서 `UX_push_sub_usrid_endpoint` 고유 인덱스 중복 오류 (이미 알림 설정을 한 휴대폰).
- **원인**: 기기 찾기 조건 `endpoint_hash = HASHBYTES('SHA2_256', ?)` — 연결이 문자열을 utf-8 varchar 로 보내는데 계산열 `endpoint_hash` 는 NVARCHAR 컬럼의 해시라 값이 달라 늘 "등록된 기기 없음" → INSERT → 중복. 기존 알림 설정 화면에서 재고 알림을 다시 켤 때와 만료 구독 삭제(stock_alert)도 같은 이유로 안 맞고 있었다.
- **수정**: 6곳 모두 `HASHBYTES('SHA2_256', CAST(? AS NVARCHAR(4000)))` 로 NVARCHAR 해시 비교. 화면 오류 문구에 "알림 설정 오류" 가 두 번 붙던 것 정리. py_compile·esbuild 문법 확인, DB 실행 없음.

### [2026-10-01.05] AI 매출 브리핑 — 알림 표를 못 읽어도 대시보드 카드가 사라지지 않게
- **파일**: `backend/ai/brief/brief_router.py`
- **증상**: 모바일 대시보드에 브리핑 카드가 안 보임. `/api/ai-brief/meta` 는 정상인데 목소리 목록이 비어 있음 → 1단계 처음 판 생성 스크립트를 실행해 이후 추가한 `ai_brief_push`·`ai_brief_weather` 표와 음성 모델 행이 없는 상태로 추정. 상태 API 가 `ai_brief_push` 를 읽다 503 → 카드는 오류면 그리지 않음.
- **수정**: 상태 API 에서 알림 수신 여부 조회 실패는 "알림 꺼짐"으로 보고 나머지를 그대로 돌려준다. 근본 조치는 최신 `ai_brief_mariadb_create.sql` 재실행(두 번 실행해도 안전) + 점심 시점 상한 UPDATE(사용자 실행).

### [2026-10-01.04] AI 매출 브리핑 2~6단계 — 집계·AI 문장화·음성·배치·모바일 화면
- **파일**: `backend/ai/brief/`(신규 8: `__init__`·`brief_router`·`brief_core`·`brief_sections`·`brief_db`·`brief_store`·`brief_weather`·`brief_batch`), `backend/ai/core/ai_tts.py`(신규), `backend/ai/core/ai_guard.py`, `backend/ai/core/ai_config.py`, `backend/ai/__init__.py`, `backend/ai/mng/ai_mng_router.py`, `frontend/src/AiMngEngine.jsx`, `mobile-frontend/src/BriefCard.jsx`·`BriefMobile.jsx`·`briefPlayer.js`(신규), `mobile-frontend/src/App.jsx`·`DashboardShopMobile.jsx`·`DashboardHQMobile.jsx`, `mobile-frontend/public/sw-push.js`, `db_scripts/ai_brief_mariadb_create.sql`(보강), `db_scripts/ai_brief_section_seed.sql`(신규), `docs/AI_매출브리핑_설계.md`
- **사용자 지시**: "ai 브리핑은 남은 개발도 진행" — 1단계 확인 대신 나머지 단계 진행.
- **집계(2)**: 단락 집계 함수 25개 레지스트리(`data_query` 키 — DB 에 SQL 저장 안 함). 단락 37개 시드 = 기획서 7장 분석(매장 13·본사 4) + 8장 제안(공통 8·카페·베이커리·일반음식점·주점 각 3). 모든 센터 SQL 은 SELECT·NOLOCK·매장/날짜 키 Seek, #temp 없음. 순매출은 사용자 확정 공식. 영업시간·마감은 판매 데이터로 추정, 업종 분류는 소분류명 낱말(`CAT_KW_*`). 기상청 단기예보 수집(기존 키)·위경도→격자 변환·MariaDB 캐시 추가, 과거 날씨는 센터 `SYS_WEATHER_DAILY`.
- **AI(3)**: 세션 없는 배치용 `AiJob.for_batch()`(범위 검사 생략·CC 면제 없음). 프롬프트 v0 `SALES_BRIEF/MAIN`(DB 버전 관리). AI 문장은 입력에 없는 숫자·길이·기호를 검사해 실패하면 단락별 템플릿 문장으로. 공용 통장이 바닥나면 AI·음성 없이 글만.
- **음성(4)**: `ai_tts`(OpenAI tts-1 기본, Google 뉴럴·표준 선택 — 엔진 미결이라 설정값 `TTS_MODEL_ID`). 브리핑당 1회 생성해 `brief_audio` 폴더에 저장, 세션 확인 API 로만 재생(Range 지원), 30일 지나면 파일만 삭제. AI 관리 > 엔진·모델에 TTS 엔진·글자 단가 입력 추가.
- **배치·알림(5)**: Windows 작업 스케줄러 5분마다(`python -m ai.brief.brief_batch`). 아침은 04:00 이후 전일 마감 확인(마감 전이면 수신 10분 전까지 대기), 점심·마감은 수신 10분 전 생성, 수신 시각에 푸시. 겹침 방지 파일 잠금 + 이력 행 선점. 알림은 사용자가 켠 경우만(`ai_brief_push`), 기기는 기존 `push_subscription` 재사용(인증 DB 변경 없음). 알림 클릭 시 브리핑 화면으로(`sw-push.js` 메시지 / `?open=_ai_brief`).
- **화면(6)**: 대시보드(매장·본사) 맨 위 카드 — 브리핑 듣기(가장 최근 시점), 시점 칩, 재생 속도 1.0/1.25/1.5, 문장 펼치기, 도움됐어요/별로예요, 알림 받기 안내. AI 기능 꺼진 매장은 카드 없음. 특수 화면 `_ai_brief` — 지난 7일 브리핑 다시 듣기(보관 지난 건 글만), 설정(켜기·시점별 시각·목소리 미리듣기·업종·도착 알림), 본사는 매장을 골라 그 매장 브리핑. 재생기는 앱 전체 1개라 대시보드 새로고침에도 끊기지 않음. 화면에 금액·한도 비노출.
- **확인**: py_compile·FastAPI 라우트 등록·프롬프트 자리표시자 검사 통과. 가짜 데이터로 업종 5×시점 3×매장/본사 단락 집계 예외 0, 성공(A)·검증 실패→템플릿(T)·한도 소진(Q) 흐름과 음성 파일 저장 확인. 모바일 esbuild 번들 + 헤드리스 Chrome 캡처(카드·꺼짐·지난 브리핑·설정). 실제 DB·AI·음성 호출은 설치 후 시범 매장에서. 빌드 없음.
- **남은 사용자 작업**: MariaDB 스크립트 2개 실행 → 백엔드 배포 → 작업 스케줄러 등록 → 모바일 빌드·배포 → 시범 매장 AI 기능 켜기 (상세: `docs/AI_매출브리핑_설계.md` 5절).

### [2026-10-01.03] 순매출 공식 통일 — 할인 미차감 집계를 쓰던 기존 화면 수정
- **파일**: `backend/dashboard_db.py`, `backend/analysis/abc_menu_db.py`·`dead_stock_db.py`·`atv_trend_db.py`·`daypart_analysis_db.py`·`wthr_sales_db.py`·`shop_positioning_db.py`·`bsn_all_graph_db.py`·`cust_retention_db.py`·`rfm_analysis_db.py`, `backend/bsnManagement/sssg_analysis_db.py`, `backend/crm/customer_salesmix_db.py`·`customer_profile_db.py`·`marketing_campaign_db.py`, `frontend/src/CustomerSalesMix.jsx`(툴팁 문구)
- **근거**: 사용자 확정(2026-10-01) — 매출 = `b_real_amt - b_dst_amt`, 마감매출 = `sb_real_amt - sb_dst_amt` (상품 `sbg_*`·시간대 `sbt_*`·원장 상품 `bg_*` 도 같은 원리). `*_real_amt` 에는 일반(주문)할인이 빠져 있지 않다.
- **수정**: 대시보드 시간대·인기상품(마감판), ABC 메뉴, 판매부진(ABC 등급), 객단가 추이, 데이파트, 날씨별 매출, 상권 포지셔닝, 통합영업분석 탭1, SSSG, 고객 유지율·RFM(M)·고객 매출믹스·고객 360 구매상품·쿠폰 VIP 대상(최소금액 조건)을 순매출로. 반환 컬럼명(별칭)은 그대로, 프론트 이중 차감 없음 확인.
- **같이 고친 결함**: ① 객단가 추이 시간대 쿼리에 `sbt_st='STS'` 누락 → VAT 포함·제외 2행이 함께 더해져 금액 약 1.9배·건수 2배였음 (대시보드·데이파트와 같게 STS 만). ② 날씨별 매출이 일별 합계를 매장 목록과 `ON 1=1` 로 붙여 여러 매장 조회 시 합계가 매장 수만큼 부풀던 것 → 매출을 '일자 × 관측소'로 묶어 그 관측소 날씨와 조인 (모바일은 매장 ALL 허용이라 실제 영향 있었음).
- **그대로 둔 것**: PB 그리드처럼 real·dst 를 따로 보여주고 프론트/cal_ 컬럼에서 이미 차감하는 화면(일별·기간·비교·매장별 기간·본사 실시간·상품별 등), 할인 분석(할인율 분모), 영수증 상세, 네이버 매출 연동, 푸드코트 정산, 취소 분석, 손익 시뮬레이터.
- **판단 보류(사용자 결정 필요)**: 프로모션 효과 분석(`discount_effect_db` — 같은 값을 할인율 분모와 매출 지표에 함께 씀), 카카오 선물·바우처·선불카드 조회의 "매출 금액" 칸(PB 정산 대조 화면).
- **보고만(범위 밖 결함)**: SSSG 기간 조건이 `sb_dt`(마감 시각)·매장 조인에 h_id/s_id 없음, 할인 효과 매장 조인에 s_id 없음, CRM 원장 쿼리들에 취소 제외 조건 없음.
- **확인**: 수정 .py 14개 py_compile 통과, 가짜 커서로 SQL 자리표시자 수·파라미터 수 일치 확인. DB 실행 없음, 빌드 없음.

### [2026-10-01.02] AI 매출 브리핑 1단계 — DB 테이블 생성 스크립트 (MariaDB 공통 DB)
- **파일**: `db_scripts/ai_brief_mariadb_create.sql`(신규), `docs/AI_매출브리핑_설계.md`(신규)
- **근거**: 기획서 `docs/webcc-ai-briefing-spec.md` 0장 — 6단계 중 1단계(DB)만, 단계마다 보고·확인 후 다음 단계.
- **사용자 결정**: ① 테이블은 센터 SQL Server·매장 마스터(shop) ALTER 대신 **웹서버 MariaDB `webcc_ai`** (센터·신화 DDL 없음, 배치는 운영 DB 읽기만) ② 비용은 **공용 통장(AI_AMT) 차감** — `ai_feature` `SALES_BRIEF`(주 claude-haiku-4-5 / 보조 gpt-4o-mini, SHOP_AI, AMT) ③ 단락 DATA_QUERY 는 SQL 문이 아니라 **코드 등록 집계 함수 키 + 파라미터 JSON**.
- **테이블 8개**: `ai_brief_slot`(시점, 시드 MORNING/LUNCH/CLOSE) · `ai_brief_section`(단락, 시드는 2단계) · `ai_brief_biz_type`(업종 CAFE/BAKERY/REST/PUB) · `ai_brief_target`(매장·본사 설정 — 기획서 매장 마스터 컬럼 대체, 본사=브랜드 `shop_id='ALL'`) · `ai_brief_target_slot`(시점별 사용·시각, 행 없으면 기본값) · `ai_brief_log`(키 영업일+대상+시점, 문장·요금·음성·푸시·청취·피드백) · `ai_brief_log_section`(재발동 금지 판정 인덱스) · `ai_brief_config`(음성 보관 30일 등).
- AI 사용 여부는 컬럼을 만들지 않고 인증 DB `SHOP_AI_YN` 재사용. 실행은 사용자(HeidiSQL), 두 번 실행해도 안전. 코드 변경 없음.

### [2026-10-01.01] 키오스크 HOT 옵션 미기록(코엑스·운정) 문의 — 원인 판별용 진단 SQL 작성
- **파일**: `db_scripts/kiosk_opt_hot_missing_check.sql`(신규, 조회 전용)
- **접수**: 인케이코리아 — 코엑스점 08-26~ HOT(021001)만 옵션행 없음(ICED·원두 정상), 운정점 08-13~08-24 HOT 없음(08-25 복구)·09-24~26 옵션 전체 없음(09-27 복구)·평일 1~20잔 잔여.
- **코드로 확인한 가설**: ① 옵션행(`bsn_gd_gds`)은 CDPos 실시간 전송에 없고 CubeStation 마감 전송(`kiosk_settle_trans._trans_bsn_gd_gds`, 09-15 빌드부터)에서만 올라감. 자동 전송은 `shop.SHOP_STT_TRS_ST='F'` 일 때뿐이라 마감 전송을 안 한 날은 옵션행이 통째로 빠짐 → 운정 09-24~26. ② CubeKiosk 세트 선택창 재작성(CubeKiosk update_list [2026-08-11.06]) 이후 기본 구성품 자동선택은 필수 그룹(`goods_special_minor.IF_ID='M'`)의 `GDS_BS_YN='Y'` 만 → 온도 그룹이 필수가 아니면 HOT 을 안 눌러도 담겨 HOT 이 안 남음 → 코엑스·운정 HOT.
- **가설 ② 코드 근거**: CubeKiosk `SetSelectModal.jsx` 구버전(git `b579169`)은 그룹 필수 여부와 무관하게 `GDS_BS_YN='Y'` 를 자동 선택했으나, 현재는 `if (!isReq(g)) continue;`(119~121행)로 비필수 그룹을 건너뜀. 비필수 그룹은 무선택으로 담기 통과. 키오스크 주문 내용은 로그에 남지 않아 HOT 미기록분은 원천 복원 불가.
- **쿼리 구성**: (본사) 일자별 HOT/기타/빈코드 옵션행, 코엑스 전·후 옵션코드 분포, 매핑 대상 음료의 단말별 옵션없는 라인, 온도 그룹 필수(IF_ID)·기본구성(GDS_BS_YN) 매장 비교, HOT 상품 표시상태·연동코드, 운정 09-22~28 마감자료 도착 여부, 운정 09-16 옵션조합별 라인수. (매장 로컬 MariaDB) 온도 그룹 설정·일일 품절·키오스크 온도없는 라인·09-22~28 로컬 옵션행과 마감 전송 표시.

## 2026-09-30

### [2026-09-30.34] 로그인 화면 — 우측 하단 모바일 접속 QR 추가
- **파일**: `frontend/src/Login.jsx`
- **내용**: 사용자 요청 — PC 로그인 화면 우측 하단에 작은 QR 카드(88px, "모바일 접속 / 휴대폰 카메라로 스캔")를 두어 휴대폰으로 스캔하면 모바일 웹(`/webcc-mobile/`)으로 바로 접속.
  - 주소는 **지금 접속한 서버 주소 + `/webcc-mobile/`**. 단 www 없는 `cube-tech.co.kr` 로 들어온 경우 **`www.cube-tech.co.kr`** 로 바꿔서 연결(www 없이는 모바일이 안 열림 — 사용자 확인). 개발 PC(localhost·127.0.0.1)는 휴대폰이 접속할 수 없으므로 운영 주소 `https://www.cube-tech.co.kr/webcc-mobile/`. 마우스를 올리면 주소 표시.
  - QR 은 기존 `qrcode` 패키지를 동적 import(ShopCret 과 같은 방식) — 로그인 첫 로딩에 포함되지 않고, 실패하면 QR 만 숨김.
  - 폭 820px 이하에서는 숨김(로그인 카드와 겹침 방지). 폭 768 미만·모바일 기기는 원래 `App.jsx` 가 모바일로 바로 넘기므로 PC 에서만 보임.
- **확인**: esbuild 번들 + 헤드리스 Chrome 1019×720·1024×650 캡처 — 로그인 카드와 겹치지 않음. 빌드 없음, 백엔드 변경 없음.

### [2026-09-30.33] 세트상품 등록 — 1024×768 POS 화면 대응 (세트 구성 헤더 깨짐, 상단·상품 목록 접기) + 접기 기능 공용화
- **파일**: `frontend/src/GoodsAddFctCret.jsx`, `frontend/src/PanelFold.jsx`(신규), `frontend/src/page-common.css`, `frontend/src/GoodsEasyCret.jsx`, `frontend/src/GoodsEasyCret.css`
- **증상**: 매장 POS(1024×768)에서 우측 하단 세트 구성 헤더의 `도움말`·`사용만`·`즐겨찾기`·`적용`·`삭제`가 한 글자씩 세로로 쪼개짐(한글은 글자마다 줄을 끊을 수 있어 flex 항목이 1글자 폭까지 찌그러짐). 상단 세트상품 목록은 2줄밖에 안 보임.
- **수정**:
  - **세트 구성 헤더**: 줄바꿈 허용(flex-wrap) + 항목마다 한 줄 유지(nowrap). 폭이 좁으면 1줄 제목(길면 말줄임, 마우스 올리면 전체)·도움말 / 2줄 사용만·즐겨찾기·적용·삭제(오른쪽 정렬), 넓으면 예전처럼 한 줄. 즐겨찾기 선택 폭 최대 140px. 즐겨찾기 조회 ON 화면 헤더·툴바 "즐겨찾기 조회" 글자도 같은 처리.
  - **상단 접기**: 상품PLU 관리와 같은 손잡이 `[상단 접기 ▲]` — 화면 제목·조회조건 2열(세트상품/분류등록·검색·즐겨찾기 조회·일괄변경)을 숨기고 1열(브랜드·매장+버튼)만 남김. 1024 캡처 기준 세트상품 목록 2줄 → 4줄.
  - **상품 목록 접기**: 좌측 헤더 `[« 접기]`(헤더 전체 클릭), 접으면 40px 세로 띠 `» 상품 목록 펼치기`. 세트 구성 칸이 넓어져 헤더가 한 줄로 돌아오고 보이는 열이 늘어남.
  - 접힘 상태 2가지는 브라우저 localStorage `webcc_set_panels` 에 기억(POS 에서 매번 다시 접지 않게).
  - **공용화**: 상품PLU 관리 안에만 있던 상단 접기 CSS·`[접기]` 버튼·접힌 세로 띠를 `page-common.css`(`.top-fold-*`, `.fold-btn`, `.fold-head`, `.fold-rail*`) + `PanelFold.jsx`(`TopFoldToggle`, `FoldedRail` — `side='left'` 는 » 아이콘)로 옮기고 상품PLU 관리도 이것을 쓰게 바꿈(동작·모양 변경 없음, 상품 마스터 띠 초록색만 PLU CSS 에 남김).
- **확인**: esbuild 번들 + 헤드리스 Chrome 1024×650(POS 브라우저 본문) 캡처 — 수정 전 헤더 쪼개짐 재현 → 수정 후 기본/상단 접기/상품 목록까지 접기/즐겨찾기 ON 4가지 정상. 상품PLU 관리 기본·상단+설정 접기 캡처 이전과 같음. 빌드 없음, 백엔드 변경 없음.

### [2026-09-30.32] 배달영수증 템플릿 — [테스트] 탭 추가 (매장 전송 영수증으로 편집 중 템플릿 파싱 테스트)
- **파일**: `backend/bm_template_config_router.py`, `backend/bm_template_config_db.py`, `backend/receipt_parser.py`(신규, CubeStation 복사본), `backend/receipt_cleaner.py`(신규, CubeStation 복사본), `frontend/src/BmTemplateConfig.jsx`, `frontend/src/BmTemplateConfig.css`, `db_scripts/bm_template_sample_create.sql`(신규)
- **내용**: 사용자 요청 — 배민 영수증 양식이 바뀌면 매장 DB 를 받아 CubeStation 에서 고쳐 테스트한 뒤 webCC 에 다시 입력하던 작업을 없앰. 매장 CubeStation 템플릿 화면 [테스트] 탭의 [webCC 전송]으로 올라온 영수증 원문(`CUBE_ACCDT.BM_TEMPLATE_SAMPLE`)을 webCC 에서 바로 파싱 테스트 (CubeStation 쪽은 `H:\a.dev\CubeStation\update_list.md [2026-09-30.02]`).
  - 신규 테이블 `BM_TEMPLATE_SAMPLE`(원문 NVARCHAR(MAX)·매장 인증ID/사업자번호/매장명·BM_PK·실패사유) — `db_scripts/bm_template_sample_create.sql` 사용자 실행 필요.
  - API: `GET /api/bm-template/samples`(목록 TOP 200, 원문 제외) · `GET /sample`(원문 → 클린 텍스트) · `POST /sample/delete`(물리 삭제 — 고객 주소·전화번호 포함 원문) · `POST /test-parse` · `POST /batch-test`(최근 50건).
  - 테스트는 **저장 전 편집 내용** 기준: 서버에 저장된 활성 템플릿 전체에서 편집 중 템플릿만 화면 내용으로 바꿔 끼우고 매장과 같은 순서(detect_priority, sort_no, tpl_id)로 자동 매칭 → 다른 템플릿이 먼저 잡히면 "저장된 다른 템플릿"으로 표시. 사용여부 OFF 면 매장처럼 매칭 대상에서 제외하고 안내. 테스트 payload 는 저장과 같은 `buildPayload()` 사용(저장하면 매장에 내려갈 내용 그대로 파싱).
  - 파서 `receipt_parser.py`·`receipt_cleaner.py` 는 CubeStation 원본 그대로 복사(상단 주석 2줄만 추가) — 파서 수정은 CubeStation 에서 하고 다시 복사.
  - 결과 화면(필드·상품·합계 불일치·상품영역 원문·코드포인트·판별 로그)은 CubeStation 테스트 탭과 같은 구성, 일괄 테스트에 매장명·합계 불일치 표시 추가.
  - 검증: 로컬 CubeStation DB 템플릿 5개 × 영수증 100건을 매장 경로(CubeStation 파서)와 이 경로(편집 중 템플릿 끼워넣기)로 각각 파싱 → 500건 결과 전부 일치. 감지 키워드를 비우면 해당 템플릿 매칭 0건(편집 반영)·사용여부 OFF 제외 확인. py_compile·esbuild 통과. 운영 DB 는 조회·실행하지 않음.

### [2026-09-30.31] AI 한도 — 매장 화면에는 원 대신 사용 비율(%)로 표시
- **파일**: `backend/ai/translate/ai_translate_router.py`, `frontend/src/aiUtils.js`, `frontend/src/AiTranslateDialog.jsx`, `docs/AI_공통기반_설계.md`
- **내용**: 사용자 요청 — 매장 화면에 "0원 / 3,000원" 이 보이면 구독료를 더 낸 매장이 "왜 3천원밖에 못 쓰냐"고 문의할 것. 내부 계산은 원 그대로 두고 화면 수치만 바꿈.
  - 라우터 `_client_quota`: 금액 한도(AMT)를 매장 계정에게는 `unit='PCT'`, used/remain = 사용·남은 비율(%)로만 내보냄(원 금액은 응답에도 넣지 않음). 예외로 무제한인 매장은 "(한도 없음)" 만. 본사(CC) 계정은 원 그대로("이 매장 이번 달 ○원 / 3,000원"), 건수(ITEM) 한도·무료 체험은 그대로.
  - 화면: "이번 달 AI 사용량 4.4% · 남은 95.6%"(조금이라도 썼으면 "0.1% 미만"), 소진 문구 "이번 달 AI 사용량을 모두 썼습니다".
  - 검증: 변환 시험(132원→4.42%, 0.4원→0.01%, 초과→100%, 무제한, 본사 원 그대로, 건수 그대로), esbuild·py_compile.

### [2026-09-30.30] AI 한도 표시 — 본사(CC) 계정은 "이 매장 사용량 / 매장 한도"를 함께 표시
- **파일**: `backend/ai/core/ai_guard.py`, `backend/ai/translate/ai_translate_router.py`, `frontend/src/aiUtils.js`
- **내용**: 사용자 질문 — 자동전환 화면에 "이번 달 AI 사용 0원 (한도 없음)" 이 보여 매장이 악용할 수 있지 않나. 확인 결과 CC2(본사 마스터) 계정이라 한도 면제로 나온 것이고, 매장·브랜드 계정은 매장 한도(현재 월 3,000건 → 금액 한도 SQL 후 월 3,000원)가 적용된다(예외 한도 설정도 CC 마스터만).
  - 다만 "0원 (한도 없음)" 이 오해를 부르므로, 본사 계정일 때 "본사 계정이라 한도 없이 사용 · 이 매장 이번 달 ○원 / 3,000원 (본사 사용분은 매장 한도에서 빠지지 않음)" 으로 표시. `AiJob` 이 CC 에게도 매장 한도(`store_limit`)를 계산해 두고 `quota()` 가 `cc`·`store_limit` 을 돌려준다. 차감 규칙은 그대로(CC 는 기록만).
  - 검증: 가짜 DB 로 매장 계정(140원/3,000원)·본사 계정(한도 없음, 매장 사용량 140원 표시, 매장 한도에서 안 빠짐)·매장 한도 초과 시 차단 확인, 기존 시험 45·11건.

### [2026-09-30.29] AI 번역 창 — 결과를 "번역 성공 N건 / 변경 M건" 으로 표시
- **파일**: `frontend/src/AiTranslateDialog.jsx`
- **내용**: 안내 문구 "매장 POS·키오스크로 내려갑니다" → "매장 POS 에서 마스터 수신 시 반영됩니다"(사용자 요청 — 실제로는 POS 마스터 수신 때 반영). 안내 문구에서 "마음에 들지 않는 번역은 상품등록(분류등록) 화면에서 칸을 직접 고쳐 저장하면 다음부터 같은 메뉴는 고친 번역을 씁니다." 문장 제거(사용자 요청). 사용자 요청. 번역 창 요약 첫 줄과 완료 알림을 "번역 성공 {바뀐 행 + 지금과 같아 그대로 둔 행}건 / 변경 {실제로 저장한 행}건" 으로 바꿈(같은 행이 있으면 "(지금과 같은 N건은 그대로 둠)" 덧붙임). 재사용·AI 번역·제외·한도 부족·실패는 둘째 줄에 그대로. 알림창은 줄바꿈(pre-wrap) 표시.

### [2026-09-30.28] AI 다국어 — 다시 번역해도 결과가 같으면 저장하지 않음
- **파일**: `backend/ai/translate/ai_translate_router.py`, `frontend/src/AiTranslateDialog.jsx`, `docs/AI_공통기반_설계.md`
- **내용**: 사용자 요청 — 프롬프트를 바꿔 "이미 있는 번역도 다시 번역해서 바꾸기"를 할 때 새 번역이 저장된 번역과 같으면 DB 를 고치지 않기.
  - 지금은 결과가 같아도 행을 다시 쓰고 `mod_dt` 를 바꿔, 바뀐 것 없는 상품까지 매장 POS·키오스크로 다시 내려갈 수 있었다.
  - 번역 직전에 원문과 함께 읽어 둔 현재 번역값과 칸별로 비교(앞뒤 공백 무시)해 **다른 칸만** UPDATE, 모든 칸이 같은 행은 UPDATE 하지 않음. 추가 조회 없음(메모리 비교), UPDATE 가 줄어 오히려 빠름.
  - 응답 `stats.same`(그대로 둔 행 수) → 번역 창 "지금과 같아 그대로 둔 N개". 사용량 기록 `upd_cnt`·무료 체험 행 차감은 원래대로 실제로 바뀐 행 기준(같은 행은 체험 개수에서 빠짐). AI 요금은 번역을 했으므로 그대로 든다.

### [2026-09-30.27] AI 다국어 — 생과일(주스)·용어 보정 프롬프트 버전
- **파일**: `backend/ai/translate/ai_translate_core.py`, `db_scripts/ai_prompt_goods_trans_main_fix2.sql`(신규, 웹서버 MariaDB 에서 사용자 실행)
- **내용**: [2026-09-30.26] 버전으로 강남점 재번역 → 지난번 오역(샤인봉봉·초코에빠진딸기·자몽톡·생귤탱귤·보냉·아이스팩·HOT/ICE·생크림 등)은 모두 교정. 새 문제만 보정.
  - "鲜榨는 주스에만" 규칙의 부작용으로 끝에 붙은 '생과일'(=생과일주스)을 과일로 봄 → 딸기생과일 `Fresh Strawberry`/鲜草莓. 규칙 11 을 "메뉴명 끝의 생과일은 생과일주스 → Juice·鲜榨…汁·フレッシュ…ジュース" 로 보정.
  - 사르르 `Sareur` → 용어 `Silky · 丝滑 · とろける`. 번역마다 바뀌던 표기 고정: 히비스커스 洛神花, 라즈베리 树莓, 멜론 哈密瓜, 벨지안 ベルギー, 메종 梅森.
  - 코드 기본 프롬프트와 글자 단위로 같은 작성중 버전 + 샘플 6건 SQL. 생성기 출력 경로의 역슬래시가 제어문자(`\a`)로 바뀌어 한 번 실패 → 슬래시 경로로 수정(저장소 파일 영향 없음).

### [2026-09-30.26] AI 다국어 — 합친 프롬프트 오역 보정 + 설명 원문 없음 제외 표시
- **파일**: `backend/ai/translate/ai_translate_core.py`, `backend/ai/translate/ai_translate_router.py`, `db_scripts/ai_prompt_goods_trans_main_fix.sql`(신규, 웹서버 MariaDB 에서 사용자 실행)
- **내용**: 강남점 상품 250개를 합친 프롬프트(MAIN)로 재번역한 결과 검토. 크기별 이름 통일·용어표는 의도대로 동작.
  - 남은 오역: 샤인봉봉 → `Shine Muscat Bingsu`/刨冰/ピンス(봉봉을 빙수로 착각), 초코에빠진딸기 → `Obsessed`/沉溺, 자몽톡얼그레이 → `Talk`/对话, 생귤탱귤 鲜榨(주스 용어), 조각미니보냉 → `Mini Cake Slice`(보냉가방), 아이스팩 ja アイスパック, HOT/ICE 옵션 zh·ja 영어 그대로, 생크림 표기 섞임, 곶감 蜜饯柿子, 토퍼 装饰顶饰, 고깔 尖帽, 크럼블 ラムブル.
  - 코드 기본 프롬프트 보강: [공통 규칙] 9 뜻 확인·비슷한 소리 금지(샤인봉봉·초코에빠진딸기), 10 소리·느낌 말(톡·팡팡·사르르)은 뜻 지어내지 않기, 11 鲜榨 는 주스에만 / [메뉴명] 영어 옵션(HOT·ICE)도 번역·연하게·소품 쓰임새 / [용어] 생크림 鲜奶油·生クリーム, 살구 杏子, 곶감 柿饼, 보냉 保冷袋, 아이스팩 保冷剤, 토퍼 蛋糕插牌, 고깔 派对帽, 크럼블 クランブル, 누아제트·플뢰르(원두 이름), 깔끔한 清爽·すっきり.
  - DB 에서 사용중인 버전은 자동으로 안 바뀌므로 같은 내용을 새 작성중 버전으로 넣는 SQL 생성(코드 기본과 글자 단위 일치 확인) + 샘플 14건(상품명 13·설명 1).
  - 번역 창 "번역하지 않는 상품 243개" — 상품설명 원문(Memo)이 없는 상품이 제외로 세어진 것. 설명 원문 없음은 제외 개수에서 뺌(목록엔 "원문 없음"으로 보임).
  - 검증: 자리표시자 검사, SQL 따옴표·문장 수, 기존 시험 45·11건.

### [2026-09-30.25] AI 프롬프트 — 기능당 하나로 합침 (상품 다국어 3개 → GOODS_TRANS 하나)
- **파일**: `backend/ai/translate/ai_translate_core.py`, `backend/ai/core/ai_prompt.py`, `backend/ai/mng/ai_mng_db.py`, `backend/ai/mng/ai_mng_router.py`, `frontend/src/AiMngPrompt.jsx`, `db_scripts/ai_prompt_goods_trans_improve*.sql`(사용 중지 안내), `docs/AI_공통기반_설계.md`, `CLAUDE.md`
- **내용**: 사용자 결정 — 상품 다국어 프롬프트를 상품명·분류명·상품설명 3개로 나눌 필요 없이 기능당 하나로(앞으로 경상비 OCR·음성 상품등록도 기능마다 하나).
  - 코드 기본 프롬프트를 `GOODS_TRANS` / `MAIN` 하나로: [번역 대상] + [공통 규칙] + [메뉴명]/[메뉴 분류명]/[메뉴 설명] + [출력] + [용어]. v1~v3 에서 다듬은 규칙·용어표를 모두 옮김. 대상은 코드가 `{{target}}`(메뉴명/메뉴 분류명/메뉴 설명)으로 알려주고 필수 자리표시자로 검사.
  - 버전 번호를 **기능 단위**로 매김(예전 종류별 v3 보다 크게 → 저장본 기준 버전과 어긋나지 않음), 사용 시작하면 기능의 다른 사용중 버전(예전 NAME/MINOR/DESC 포함) 모두 종료. 종류별 "같은 번호 맞추기" 불필요.
  - [기본 프롬프트로 v1 만들기] → [기본 프롬프트로 시작]: 새 버전을 사용 시작하면서 이전 버전 번역 저장본을 쓰지 않음(예전 오역 저장본 `Vinyl Bag` 등이 재번역 때 다시 쓰이지 않게).
  - 샘플은 기능별 한 목록. 세부 종류는 샘플 테이블 `prompt_kd`(NAME/MINOR/DESC)에 두고 화면에선 한 줄 표기(`[분류] 홀케이크`, `[설명] ...`). 샘플 테스트는 종류별로 나눠 50개씩 같은 프롬프트로 호출 후 입력 순서대로 합침(최대 100줄). 테스트용 상품명 영문 길이 30 → 200(센터 컬럼과 같게).
  - 캐시·사용량 기록·피드백의 종류 구분(`NAME:en` 등)은 그대로.
  - 예전 종류별 프롬프트 SQL(v1~v3)은 머리말에 "더 이상 쓰지 않음" 표시(샘플 추가 부분만 쓸모).
  - 검증: 앱 import, 자리표시자 검사(target 빠지면 거부), 줄 해석·만들기, 가짜 엔진으로 종류별 나눠 호출(상품명 62→50+12, 분류 2, 설명 1)·순서 합치기·꼬리표 조합, 기존 시험 45·11건 통과, esbuild.

### [2026-09-30.24] AI 사용 한도 건수 → 금액(원, 모든 AI 기능 공통) · 자동전환 화면 분류 검색조건
- **파일**: `backend/ai/core/ai_guard.py`, `backend/ai/core/ai_common_db.py`, `backend/ai/core/ai_config.py`, `backend/ai/translate/ai_translate_router.py`, `backend/ai/mng/ai_mng_db.py`, `frontend/src/aiUtils.js`, `frontend/src/AiTranslateDialog.jsx`, `frontend/src/GoodsAiTrans.jsx`, `frontend/src/AiMngEngine.jsx`, `frontend/src/AiMngStat.jsx`, `frontend/src/AiMngGrant.jsx`, `db_scripts/ai_quota_amount_alter.sql`(신규, 웹서버 MariaDB 에서 사용자 실행), `docs/AI_공통기반_설계.md`, `CLAUDE.md`, `외부적용/db스키마/goods.sql`
- **내용**:
  - **금액 한도** — 사용자 요청: OCR·음성 등 AI 기능이 늘어나니 건수 대신 토큰 기준으로, 월 3천원 정도. 토큰 수를 그대로 한도로 잡으면 모델마다 요금이 6~8배 달라 금액을 맞출 수 없어, 토큰을 모델 단가로 계산한 **금액(원)** 을 뺀다. `quota_unit='AMT'` 기능은 모두 **매장당 한 통장**(버킷 `ai_usage_month.feature_cd='AI_AMT'`, 새 컬럼 `used_amt`, 한도 = `ai_feature` `AI_AMT` 행 월 3,000원). 호출 전엔 남은 금액만 보고, 요금(cost_usd × `WEBCC_AI_KRW_PER_USD` 기본 1,400)은 `AiJob.log()` 가 기록할 때 더함(마지막 1건만큼 넘을 수 있음, 40개 묶음 ≈ 2~15원). CC 마스터·프롬프트 테스트는 빼지 않음. 무료 체험(반영 행 20개)은 그대로. 화면 문구 "이번 달 AI 사용 132원 / 3,000원 · 남은 2,868원", 관리 화면 기능 목록에 단위 열·AI_AMT 안내, 매장 통계에 이번달 사용(원), 예외 한도 입력 안내.
  - 전환 SQL `ai_quota_amount_alter.sql`: `used_amt` 컬럼 + `AI_AMT` 행 + `GOODS_TRANS` → AMT. 백엔드 배포 후 실행(그 전엔 건수 한도 그대로). 이번 달 이미 쓴 건수는 금액으로 옮기지 않음(0원부터).
  - **분류 검색조건** — 상품 탭 조회 때 소분류 목록(`/list?kind=minor`)도 받아 "분류명 (개수)" 드롭다운(목록에 상품이 있는 분류만, 분류 없음 포함). 고른 분류가 번역 대상 범위([지금 목록 N개 번역]). 백엔드 변경 없음.
  - `GD_ENG_NM` 은 cc2 만 `varchar(30)` → 사용자가 200 으로 늘림(설계 문서·DDL 파일 반영). 컬럼 정보 1시간 캐시.
  - 검증: 금액 한도 가짜 DB 시험 20건(공용 한도·버킷 공유·차감·넘침·CC·테스트 제외·ITEM 그대로), 기존 시험(45·11건), py_compile·esbuild, 헤드리스 캡처로 분류 드롭다운·금액 문구 확인.

### [2026-09-30.23] AI 다국어 — 크기·조각·포장 꼬리표 분리 + 프롬프트 v3 (용어 통일)
- **파일**: `backend/ai/translate/ai_translate_core.py`, `frontend/src/AiMngPrompt.jsx`, `db_scripts/ai_prompt_goods_trans_improve_v3.sql`(신규, 웹서버 MariaDB 에서 사용자 실행), `docs/AI_공통기반_설계.md`
- **내용**: v2 로 비포블루밍 강남점 상품 250여 개를 번역한 결과 검토.
  - **크기별 이름 불일치** — 같은 케이크가 `(조각)`·`(1호)`·`(3호)`·`(미니)` 로 따로 AI 에 가서 묶음마다 다르게 번역됨(베리머치 → `Berry Murch`/`Berry Much`, `ベリームルチ`/`ベリーマッチ`, 망고맹고 `Mango Mango`/`Mango Mengo`, 조각 → ja `切片`/`カット`/`ケーキ`). 프롬프트로는 못 막으므로 **꼬리표 분리에 추가**: `(조각)`→Slice/切块/カット, `(미니)`·끝 " 미니"→Mini/迷你/ミニ, `(1호~5호)`·끝 " 1호"→No.1/1号/No.1, `(포장)`·`(테이크아웃)`→To Go/外带/テイクアウト. 본체만 AI·캐시로 보내 한 번만 번역 → 모든 크기에서 같은 이름 + 호출 수 감소. 앞에 오는 "1호 홀케이크"·"미니 홀케이크", 붙여 쓴 "딸기미니", `(1개입)`·`(소형)` 등은 떼지 않음. 상품명에만 적용(분류명은 그대로).
  - **프롬프트 v3** — 세 종류 공통 `[용어]` 표: 딸기 いちご·무화과 いちじく·밤 栗 표기 통일, 보늬밤 渋皮栗, 샤인=샤인머스캣(闪耀 금지), 초당옥수수 超甜玉米(初糖 금지), 호지 ほうじ茶, 그레이=Earl Grey, 수원=Orchard, 빙수 刨冰·ピンス(冰粥 금지), 양쯔깐루 杨枝甘露, 한가위 中秋, 어버이날 父母の日, 비닐봉투 Plastic Bag, 초코레터링판 チョコプレート. 상품명 규칙 추가: 원문에 없는 蛋糕·다른 품종 금지(누아제트에 蛋糕, 천혜향→Ponkan), 영어 말장난 이름 살리기, 옵션 문구(Switch to Oat Milk), ja 切片 금지. 분류명은 v2 + 용어표, 상품설명은 v0 + 용어표(같은 번호). 샘플 16건 추가.
  - 샘플 테스트 한도 30 → 50개 (샘플이 30개를 넘어 새 샘플이 잘리던 문제, 응답 ≈ 2천 토큰 < max_tokens 4000).
  - 검증: 꼬리표 분리 24가지 경우 시험, 기존 시험 묶음(45·11·4건) 통과, py_compile·esbuild, SQL 따옴표·문장 수·자리표시자 검사. **백엔드 배포 후** v3 사용 시작 → 덮어쓰기로 재번역해야 꼬리표 분리가 적용됨.

### [2026-09-30.22] AI 관리 > 프롬프트 — "일부 적용(A/B)" 기능 제거
- **파일**: `frontend/src/AiMngPrompt.jsx`, `frontend/src/AiMng.jsx`, `backend/ai/core/ai_prompt.py`, `backend/ai/core/ai_common_db.py`, `backend/ai/core/__init__.py`, `backend/ai/mng/ai_mng_db.py`, `backend/ai/mng/ai_mng_router.py`, `docs/AI_공통기반_설계.md`, `CLAUDE.md`
- **내용**: 사용자 요청 — 프롬프트 화면이 복잡해서 실제 요청 n% 에만 새 버전을 쓰던 기능을 뺌. 확인은 샘플 테스트로 충분.
  - 화면: `% 일부 적용`(비율 입력 포함)·`일부 적용 멈춤` 버튼, 시험중 상태 표시 제거. `종료` 는 사용중 버전에만. 남은 흐름 = 작성 → 샘플 테스트 → 사용 시작 / 되돌리기.
  - 서버: 상태 변경 API 에서 `test`·`draft` 동작과 `traffic_pct` 인자 제거(activate/retire 만). 요청마다 쓰는 프롬프트는 사용중(ACTIVE) 만 읽고, 없으면 코드 기본(v0) — TEST 확률 선택 코드 삭제.
  - `ai_prompt.traffic_pct` 컬럼은 DDL 없이 그대로 두고 쓰지 않음. 지금 TEST 상태 행은 없음(작성중·사용중만).
  - 검증: py_compile·라우터 import, esbuild 문법, 프롬프트 선택(사용중 있음 → 그 버전 / 없음·DB 장애 → v0) 시험. 서버 반영은 백엔드·프론트 배포 필요.

### [2026-09-30.21] AI 다국어 — 프롬프트 v2 (직역 완화) SQL
- **파일**: `db_scripts/ai_prompt_goods_trans_improve_v2.sql` (신규, 웹서버 MariaDB `webcc_ai` 에서 사용자 실행)
- **내용**: v1([2026-09-30.19]) 로 강남점 분류 18개를 다시 번역한 결과 목표 5건은 모두 교정됐지만, "원문 단어를 빠뜨리지 않는다" 규칙 때문에 직역이 생김 — 생과일주스 `鲜果果汁`(果 겹침)·`生フルーツジュース`, 옵션내용 `选项内容`·`オプション内容`, 조각케이크 `ケーキスライス`. 사용자 결정: 첫 매장이라 직접 수정하지 않고 프롬프트로 교정.
  - 상품명·분류명: "현지 메뉴판 표기 우선, 군더더기(내용/류/메뉴) 생략, 같은 뜻 글자 겹침 금지" 규칙을 앞에 두고, 단어 누락 금지는 "재료·종류·크기처럼 뜻을 가르는 단어" 로 좁힘. v1 의 나머지 규칙(케이크 호수·홀케이크·일반어 금지·구분 기호 유지)은 그대로.
  - 샘플 5건 추가(분류 3·상품명 2), 상품설명은 내용 그대로 번호만 맞춤(v1 과 같은 이유). 작성중으로 넣고 재실행 안전. 자리표시자 검사·따옴표·문장 수·상품설명 v0 일치 확인. 코드 변경·배포 없음.

### [2026-09-30.20] AI 패키지 목록 파일 — 옛 pip 에서 한글 주석 읽기 오류 수정
- **파일**: `backend/requirements_ai.txt`
- **내용**: pip 24.x 는 BOM 없는 요구사항 파일을 시스템 인코딩(cp949)으로 읽어 한글 주석에서 `UnicodeDecodeError` 로 설치가 실패했다 (개발 PC Python 3.12 / pip 24.3.1. 서버 pip 25.3 은 정상). 파일 맨 앞에 UTF-8 BOM 을 붙여 pip 가 UTF-8 로 알아보게 함 — 내용 변경 없음, pip 24.3.1 에서 `--dry-run` 으로 읽힘 확인.

### [2026-09-30.19] AI 다국어 — 케이크·분류 표기 프롬프트 개선 SQL (샘플 10건 + 새 버전 작성중)
- **파일**: `db_scripts/ai_prompt_goods_trans_improve.sql` (신규, 웹서버 MariaDB `webcc_ai` 에서 사용자 실행)
- **내용**: 비포블루밍 강남점 분류 18개 무료 체험 번역에서 나온 어색한 결과를 고치는 프롬프트 새 버전.
  - 문제: 1호/3호 홀케이크 → `1 Size Cake`·`1号ケーキ`(일본 号 = 지름 3cm 단위라 크기가 다르게 읽힘), 홀케이크 zh `整体蛋糕`(整体=전체), 굿즈 zh `商品`(모든 상품), 티에이드 zh `茶饮`(차 음료 전체), 마카롱/케이크쿠키 → `Macaron & Cookie`(케이크 누락·`/`→`&`).
  - 상품명·분류명 규칙 추가: 단어 누락 금지·구분 기호 유지, 뜻이 넓은 일반어 금지, 케이크 호수는 en `No.1`·zh `1号`·ja `No.1`, 홀케이크 `整个蛋糕`. 샘플 10건(분류 7·상품명 3)에 기대 번역을 메모·`expect_json` 으로 넣음.
  - 상품설명은 내용 그대로 **번호만 맞춘 새 버전** — 이전 번역 저장본을 버리는 기준(`ai_feature.cache_min_ver`)이 기능 하나에 하나라, 한 종류만 올리면 번호가 낮은 종류의 저장본이 계속 버려진다. 세 종류를 같은 번호(기능 최고 버전+1)로 함께 넣는다.
  - 작성중(DRAFT)으로만 넣으므로 SQL 만으로는 번역이 바뀌지 않음 → AI 관리 > 프롬프트에서 샘플 테스트 비교 후 사용 시작. 재실행해도 중복 없음(원문·변경메모 꼬리표로 확인).
  - 프롬프트 문구는 코드 기본(v0)을 가져와 규칙만 끼운 생성 스크립트로 만들고 자리표시자 검사(`ai_prompt.validate`) 통과 확인, 상품설명은 v0 과 글자 단위 일치 확인. 코드 변경·배포 없음.

### [2026-09-30.18] 공통 — 화면 상단(제목 위 공백·제목·라인 아래) 간격 축소
- **파일**: `frontend/src/mdi.css`, `frontend/src/Mdi.jsx`
- **내용**: 1024×768 POS 등 세로가 좁은 화면에서 업무 영역을 넓히려고 모든 업무 화면 상단 여백을 줄임.
  - 탭 바 ↔ 제목: `.webcc-container` 위 여백 20px → 8px.
  - 제목 ↔ 라인: `.page-header` `padding-bottom` 10px → 6px, 제목 `line-height` 1.3.
  - 라인 ↔ 매장선택·공통버튼: `.page-header` `margin-bottom` 20px → 4px (툴바 `padding-top` 10 포함 30 → 14px).
    PageToolbar 가 없는 화면도 본문이 라인 아래 4px 에 붙는다.
  - 대시보드는 같은 컨테이너를 쓰므로 대시보드 영역에 `paddingTop: 12`(border-box)·CC 마스터 버튼 `top` 10 → 22 로 보정해 예전 위치 그대로.
  - 합계: 제목 영역 약 76px → 41px.

### [2026-09-30.17] 상품PLU 관리 — POS 선택·POS별 분류 설정 한 묶음으로 표시
- **파일**: `frontend/src/GoodsEasyCret.jsx`, `frontend/src/GoodsEasyCret.css`
- **내용**: [POS별 분류 설정]과 [타매장 PLU 복사]가 같은 노란 버튼이라 한 기능처럼 보이던 것을 정리.
  `POS` 라벨·POS 선택(190→140px)·도움말(?)·[POS별 분류 설정]을 한 테두리 묶음(`.plu-pos-group`, 매장/포장 묶음과 같은 톤)으로 감싸고,
  버튼은 파란 테두리(`.plu-pos-btn`)로 바꿈. [타매장 PLU 복사]는 노란색 그대로 따로 둔다.
  이어서 묶음 안 `POS` 라벨은 제거(드롭다운에 "전체 POS"가 보여 중복), 좌우 여백 3px 로 맞춤. 도움말(?)은 묶음 맨 앞으로 이동.
- **확인**: JSX(esbuild) 구문 검사 통과. 빌드 없음.

### [2026-09-30.16] 상품PLU 관리 — 1024×768 POS 화면 대응 (패널·상단 접기, 상품명 줄바꿈, 매장/포장 조회조건)
- **파일**: `frontend/src/GoodsEasyCret.jsx`, `frontend/src/GoodsEasyCret.css`, `backend/master_data/goods_easy_cret_db.py`
- **배경**: POS 해상도(1024×768)에서 설정하기에 화면이 좁음. 설정 패널 접기 아이콘(◀)을 모르는 운영자가 많음.
- **수정**:
  - **상품 마스터 접기** 추가, 설정 패널과 같은 방식으로 통일. 헤더 우측에 글자 버튼 `[접기 »]`, 접히면 40px 세로 띠에
    `« 설정 펼치기` / `« 상품 마스터 펼치기` 세로 글씨(띠 전체가 버튼). 사용법 안내는 상품 마스터 하단 줄로 옮김.
  - **상단 접기**: 툴바 아래 구분선 가운데 손잡이 `[상단 접기 ▲]` ↔ `[상단 펼치기 ▼]`. 접으면 화면 제목(Mdi `.page-header`, `:has` 로 이 탭만)과
    조회조건 2열을 숨기고 1열(브랜드·매장 + 조회/저장/닫기)만 남긴다. 공통 파일(Mdi·PageToolbar) 수정 없음.
  - 접힘 상태 3가지(상단·상품 마스터·설정)는 브라우저 localStorage `webcc_plu_panels` 에 기억 (POS 에서 매번 다시 접지 않게).
  - **상품명 말줄임(...) 제거**: 띄어쓰기 단위 여러 줄 줄바꿈(`keep-all` + 긴 단어만 글자 단위), 버튼 높이를 넘는 부분만 잘리고 가격 줄은 항상 표시.
  - **매장/포장 체크박스**(조회조건): POS 매장·포장 주문 화면에 보이는 상품만 미리보기. 둘 다 체크 = 전체(기본), 둘 다 해제는 막음.
    규칙은 CubeStation `cd_pos_menu_db._sale_filter` 와 동일 — 매장=`ISNULL(GD_BSN_H_YN,'Y')='Y'`, 포장=`ISNULL(GD_BSN_P_YN,'Y')='Y'`.
    드래그·삭제·브러시·공백생성이 `pluItems` 배열 인덱스로 동작하므로, 화면은 걸러진 **원본 인덱스 배열(pluView)** 로 그려 편집 대상이 어긋나지 않게 함.
    조건 변경 시 선택 해제(숨은 상품이 선택된 채 삭제되지 않게), 끌어다 놓은 상품이 조건에 안 맞아 숨으면 토스트 안내, 하단 정보줄에 "매장 판매 N건 (전체 M건)".
  - 백엔드: PLU 조회 2종(`fetch_goods_plu_list`, `fetch_transform_plu_list`)·상품 마스터 조회에 `gd_bsn_h_yn`·`gd_bsn_p_yn` 추가 (조회 컬럼만, 저장 로직 변경 없음).
- **확인**: JSX(esbuild)·파이썬 구문 검사 통과. 운영 DB 무접속, 빌드 없음. **백엔드 배포 필요**(예전 백엔드면 매장/포장 체크가 걸러지지 않을 뿐 화면은 정상).

### [2026-09-30.15] 프린터상품 등록 — 기존 등록 상품이 안 보이던 문제 (프린터 드롭다운·코드 비교)
- **파일**: `frontend/src/PrinterGdCret.jsx`, `backend/master_data/printer_gd_cret_db.py`
- **증상**: 강남점 조회 시 "조회 결과가 없습니다." — 기존 등록 상품이 보이지 않음.
- **원인(정적 분석)**: 조회는 매장 전체 프린터상품을 받아 오지만, 화면이 **드롭다운에서 고른 프린터로만** 걸러 보여 준다.
  - 드롭다운은 사용 중인 주문서 프린터(`PPRT_ODR_YN='Y'`)만 읽어, 사용 안 함·주문서 출력 안 함으로 바뀐 프린터나
    본사 `pos_printer` 에 없는 코드에 걸린 상품은 **어느 항목을 골라도 보이지 않았다**. [매장 프린터 가져오기](2026-09-22.02)로
    매장 코드(P00001~)가 들어오면 옛 코드에 걸린 상품이 이 상태가 되기 쉽다.
  - 첫 프린터가 자동 선택되는데, 그 프린터에 상품이 없으면 다른 프린터에 있어도 안내 없이 빈 화면.
  - 코드 비교가 `===`(대소문자·공백 구분). PB `ue_filter` 는 `upper(pprt_id) = upper(is_pprt_id)`.
- **수정**:
  - 백엔드 `fetch_printer_list`: 매장 프린터 전부 + `pprt_odr_yn`·`live_yn` 을 돌려준다(화면이 판단).
  - 드롭다운 = 사용 중인 주문서 프린터 + **상품이 걸려 있는 나머지 프린터**("- 사용 안 함 프린터 / 주문서 출력 안 함 / 프린터 목록에 없음" 표시).
    조회 후 항목마다 건수(`· N건`) 표시, 빈 값 항목을 "-- 선택 --" → "전체 프린터"로(원래도 전체 표시였음).
  - 코드 비교는 PB 와 같게 대소문자·앞뒤 공백 무시(`prtKey`).
  - 고른 프린터에 상품이 없고 다른 프린터에 있으면 "다른 프린터에 N건" 안내.
  - 상품 추가·[신규]는 사용 중인 주문서 프린터에만(PB 드롭다운 'O' 와 동일). 나머지 프린터는 확인·사용 끄기·삭제만.
  - 매장을 바꾸면 앞 매장 조회 결과를 비운다(앞 매장 프린터·건수가 새 드롭다운에 섞이지 않게).
- **남은 확인**: 브랜드 공통(`shop_id='ALL'`)으로 등록된 프린터상품은 이 화면이 매장 선택을 강제해 여전히 볼 수 없다
  (PB 는 매장 ALL 조회 허용, CubeStation 은 `shop.dn_pos_printer_gd='B'` 매장만 ALL 행을 받음). 사용자에게 진단 SQL 전달 후 결정.
- **확인**: JSX(esbuild)·파이썬 구문 검사 통과. 운영 DB 무접속, 빌드 없음. **백엔드 배포 필요**(예전 백엔드여도 화면은 기존처럼 동작).

### [2026-09-30.15] 상품 다국어 자동전환 — 그리드 합계줄 추가
- **파일**: `frontend/src/GoodsAiTrans.jsx`
- **내용**: 사용자 요청. `showFooter` 켜고 번역 칸마다 `footerValue` 로 "채움 n / 전체"(지금 목록 기준, 다 채우면 초록·아니면 빨강) 표시. 상품설명 칸은 원문(Memo)이 있는 상품만 전체로 셈. 값은 ref 로 읽음 — columns 배열이 바뀌면 useGridConfig 가 컬럼 설정을 초기화하고 저장 설정을 다시 불러오므로(useGridConfig.js:31-44) 번역할 때마다 columns 를 새로 만들지 않게 함.
- **검증**: esbuild 문법 검사, 가짜 fetch 헤드리스 캡처로 합계줄 확인.

### [2026-09-30.14] 상품 다국어 자동전환 — 번역 준비율 카드(KPI) 제거
- **파일**: `frontend/src/GoodsAiTrans.jsx`, `docs/AI_공통기반_설계.md`
- **내용**: 사용자 요청(HMR 확인 중). 전체·번역 필요·영/중/일 준비율 카드 5개와 카드 전용 계산(rates·needCnt)·Card 컴포넌트 제거. 상태 안내 줄 → 목록 순서로 단순화.

### [2026-09-30.13] 메뉴 "상품 다국어 자동전환" 신규 + 무료 체험 20개 + 번역 버튼 일원화
- **파일**: `frontend/src/GoodsAiTrans.jsx`(신규), `frontend/src/AiTranslateDialog.jsx`, `frontend/src/aiUtils.js`, `frontend/src/Mdi.jsx`,
  `frontend/src/GoodsCret.jsx`·`GoodsRetailCret.jsx`·`GoodsKindCret.jsx`(번역 버튼 제거), `backend/ai/core/ai_guard.py`·`ai_allow.py`·`ai_common_db.py`,
  `backend/ai/translate/ai_translate_router.py`·`ai_translate_db.py`, `backend/ai/mng/ai_mng_db.py`,
  `db_scripts/ai_common_mariadb_create.sql`, `db_scripts/ai_common_mariadb_alter_trial.sql`(신규), `db_scripts/menu_goods_ai_trans.sql`(신규), `외부적용/db스키마/menu_cc.sql`,
  `docs/AI_공통기반_설계.md`, `CLAUDE.md`
- **내용**: 사용자 결정 — AI 를 안 쓰는 매장의 흥미를 끌어 유료 구독(오프라인 관리)으로 이어지게 별도 메뉴로 뺌.
  · 메뉴: 상품관리 > 상품PLU 관리(1140) 바로 아래 1145 "상품 다국어 자동전환"(`m_goods_ai_trans`), 전 업종·전 매장 공개('ALL','N','N','N'). 센터 DB 에 `menu_goods_ai_trans.sql` 사용자 실행 필요.
  · 화면: 상품/분류 탭, 번역 준비율 카드(전체·번역 필요·영/중/일 준비율), 빈 칸 표시(설명은 원문 없으면 "원문 없음"), "번역 안 된 것만" 기본, [지금 목록 N개 번역] → 기존 번역 창 재사용. 조회 전용(번역 칸 수정은 상품등록·분류등록에서).
  · 무료 체험: AI 기능 사용이 꺼진 매장도 매장당 1회 20개 실제 반영(사용자 결정). `ai_feature` 에 `quota_period`(MONTH/ONCE) 추가 + `GOODS_TRANS_TRIAL`(NONE·ROW·ONCE·20) 행. 반영 **행 수**로 셈(캐시 재사용분 포함 — 프랜차이즈가 캐시로 전체를 무료로 받지 못하게). 체험 대상은 'AI 기능 사용 꺼짐'으로 막힌 경우만(DENY·긴급 차단 제외). 한도 단위가 다른 reserve/refund 는 차감 없이 통과하도록 `AiJob.reserve(n, unit)` 로 일반화, 매장당 1회 버킷 yyyymm='000000', 기록 feature_cd 는 체험 코드로 분리.
  · 신청 기능 없이 안내만(사용자 결정): 체험 소진·체험 불가 시 "사용하려면 설치 대리점(이름, 전화)에 연락하세요" — 인증 DB SHOP.P_ID(없으면 HEADQUARTERS.P_ID) → partner `ISNULL(p_tool_nm, p_nm)`·`p_tel`.
  · 상품등록·유통형 상품등록·상품분류 등록의 [AI 다국어] 버튼·번역 창 제거(사용자 결정 — 새 메뉴로 일원화). 외식형 분배 체크 버그 수정과 분류 중·일 컬럼은 유지.
  · `quota_period` 컬럼이 없는 DB 에서도 동작하도록 기능 조회는 1054(컬럼 없음) 시 'MONTH' 로 다시 읽음. 이미 만든 MariaDB 는 `ai_common_mariadb_alter_trial.sql` 실행 필요.
- **검증**: 체험 판정·한도 가짜 DB 테스트 11건(체험 전환, 1회 버킷, 행 단위 20개 예약·환불, 소진, DENY 불가, 체험 행 없음 안내, 켜진 매장 일반 모드) 통과, 번역 핵심 하네스 45건 재통과, py_compile·import main·esbuild 통과, 새 화면 가짜 fetch 헤드리스 캡처로 레이아웃 확인.

### [2026-09-30.12] AI 사용 허용 판정 — 인증 DB 사업자번호에 대시 섞인 옛 행 대응
- **파일**: `backend/ai/core/ai_allow.py`, `docs/AI_공통기반_설계.md`
- **내용**: 사전 확인 결과 인증 DB `SHOP.SHOP_ID`(사업자번호)에 숫자와 대시가 섞인 행이 있음(사용자 확인). 기존 판정은 숫자 정확 일치만 해서 이런 매장이 AI 사용 허용에서 빠짐. 기존 webCC 규칙(`cfg_accdt_db._BIZ_SCOPE_SQL`: 기호 빼고 숫자 비교)과 같게 판정하되 풀스캔을 피하려고 두 단계로 변경 — 1단계 숫자 정확 일치(PK 선두 인덱스 탐색), 못 찾으면 2단계 앞 3자리 범위 `LIKE '123%'`(인덱스 범위 탐색) 안에서 기호 섞인 행만 REPLACE 비교(범위 조회 상한 200). varchar(10) 에 대시까지 넣다 뒷자리가 잘린 옛 행은 숫자가 모자라 맞출 수 없음 → AI 관리 > 예외·한도로 개별 허용.
- **검증**: 가짜 커서로 숫자형·대시형·꺼짐·브랜드 여러 매장 경우 확인, py_compile 통과.

### [2026-09-30.11] AI 번역 사전 확인 SQL — 인증 DB 확인을 CUBE_ACCDT 명시로 수정
- **파일**: `db_scripts/ai_translate_check.sql`
- **내용**: 사용자가 스크립트 전체를 센터 DB 에서 실행해 B 구간(`SHOP`)이 센터 DB SHOP 을 봄 → `shop_ai_yn_len` NULL, 숫자아닌사업자번호 831(센터 매장코드). B 구간을 `CUBE_ACCDT.dbo.SHOP` 으로 명시하고, 숫자 아닌 사업자번호가 있으면 모양을 보는 B-3 추가.
  A 구간 결과(1개 센터): 번역 컬럼 길이가 코드 가정과 일치(GD_ENG_NM varchar(30), 중·일 200자, GD_DESC_* nvarchar 500자, 분류 50), 정렬 Korean_Wansung_CI_AS(Windows 정렬 — nvarchar 바인딩 인덱스 문제 없음), 본사 1곳 상품 6,826개 중 정규화 키 625개(약 9%) → 캐시 재사용 효과 큼, 사업자번호 미등록 매장 0.

### [2026-09-30.10] 인증 사이트 인증 등록 화면에 "AI 기능 사용" 추가
- **파일**: `H:\a.dev\accdt\auth_list.php`(별도 저장소), `docs/AI_공통기반_설계.md`
- **내용**: 사용자 요청. 새 매장 인증을 낼 때 연동 설정 카드(QR 유형 아래)에서 AI 기능 사용을 함께 켤 수 있게 함. 매장 상세(auth_detail.php)와 같은 규칙으로 본사(`$is_super` = p_id 'CUBE' = role admin)만 켤 수 있고, 협력사에게는 꺼진 상태로 보이며 서버에서도 본사가 아니면 항상 'N' 저장. INSERT shop 에 `shop_ai_yn` 컬럼·값 추가 (컬럼 33 = 고정값 4 + 자리표시자 29, 값 29개 일치 확인).
- **검증**: php -l 통과.

### [2026-09-30.09] AI 공통 DB 스크립트 — webcc_ai 계정 생성 오류 대응
- **파일**: `db_scripts/ai_common_mariadb_create.sql`
- **내용**: 사용자 보고 "DB 는 만들어졌는데 계정 생성이 오류". `CREATE USER IF NOT EXISTS` 는 MariaDB 10.1.3 이상 전용이라 버전과 관계없이 동작하는 `GRANT ... IDENTIFIED BY`(없으면 생성·있으면 비밀번호 변경, 재실행 안전)로 교체. 비밀번호 자리표시자를 한글 '여기에_비밀번호' → ASCII 'ChangeMe_2026!' 로 바꾸고 한글 비밀번호 금지 안내(접속 프로그램별 인코딩 차이로 로그인 실패 위험). 확인용 SQL 에 계정 확인·원인별 에러 코드(1064/1227/1819/1396) 대응 추가. 실제 오류 메시지는 아직 받지 못함.

### [2026-09-30.08] AI 공통 기반 문서화 — 설계 문서 · CLAUDE.md §20 · 모바일 AI 설계 갱신
- **파일**: `docs/AI_공통기반_설계.md`(신규), `CLAUDE.md`, `docs/모바일_AI_매출비서_설계.md`
- **내용**: 앞으로 늘어날 AI 기능(메뉴판 사진·음성·영수증 등록)을 같은 틀로 만들도록 구조·공통 DB·AI 사용 허용·요청 흐름·비용 절감·프롬프트 개선 절차·새 기능 추가 절차·설치 순서·장애 대응을 문서화.
  CLAUDE.md §20 "AI 기능 공통 규칙"(기능 코드는 core 만 사용, 프롬프트·모델은 DB / 출력 스키마·검증은 코드 / API 키는 .env) 추가. 모바일 AI 매출비서 설계에 공통 기반으로 대체되는 항목 명시.

### [2026-09-30.07] AI 관리 화면 신규 (CC 전용) — 사용량 통계 · 프롬프트 버전 · 엔진·모델 · 예외·한도 · 수정 피드백
- **파일**: `backend/ai/mng/ai_mng_router.py`·`ai_mng_db.py`(신규), `frontend/src/AiMng.jsx`·`AiMngStat.jsx`·`AiMngPrompt.jsx`·`AiMngEngine.jsx`·`AiMngGrant.jsx`·`AiMngFeedback.jsx`(신규),
  `frontend/src/Mdi.jsx`(PAGE_MAP·CC_ONLY_MENUS `m_ai_mng`), `frontend/src/formatUtils.js`(`fmtUsd`·`usdToWon` 추가), `db_scripts/menu_ai_mng.sql`(신규), `외부적용/db스키마/menu_cc.sql`(CP949 행 추가)
- **내용**: 프롬프트·엔진을 DB 로 관리하며 쓰면서 개선하는 화면(사용자 요청).
  프롬프트는 새 버전 복사 → 바꾼 이유 필수 저장 → 샘플 테스트(사용중 버전과 나란히, 상품 DB 미반영·비용은 `result_st='T'`) → 일부 적용(A/B 1~50%) → 사용 시작/종료/되돌리기, 사용 시작 때 이전 버전 캐시 무시(`cache_min_ver`) 선택.
  통계는 월·매장·대리점(인증 DB partner 이름 병합)·프롬프트 버전별(사용자 수정률·건당 비용). 수정 피드백은 공용 캐시 승격(ADMIN·검수완료)/무시.
  API 는 `_require_cc_master` 로 403 이중 방어. 메뉴는 기본환경관리 1360 (센터 DB 에 `menu_ai_mng.sql` 사용자 실행 필요). menu_cc.sql 은 CP949 왕복·기존 줄 무변경·CRLF 유지 검증.
- **검증**: esbuild 문법 검사, 프롬프트 탭 가짜 fetch 하네스 + 헤드리스 Chrome 캡처로 레이아웃 확인.

### [2026-09-30.06] 분류 다국어 번역 + 분류등록 중·일 분류명 컬럼
- **파일**: `backend/master_data/goods_kind_cret_db.py`, `frontend/src/GoodsKindCret.jsx`
- **내용**: 키오스크 분류 탭 다국어. 소분류 그리드에 `분류명(중국어)`·`분류명(일본어)`(GOODS_MINOR.GDMR_CHN_NM/JPN_NM nvarchar(50)) 추가, 소분류 탭에 [🌐 AI 다국어] 버튼(`/api/ai-translate/minor`).
  조회는 SQL_WCHAR 디코딩 utf-16-le 로 잠시 전환. 저장·분배는 기존 저장문을 건드리지 않고 중·일 두 컬럼만 별도 UPDATE(전용 커서 + `setencoding(utf-16-le)` + `_exec_nvarchar_safe`) —
  기존 문장까지 utf-16-le 로 바꾸면 채번 등에서 pyodbc5 ntext 바인딩 버그(8180)가 날 수 있어서(메모리 feedback_nvarchar_chn_jpn). 행에 두 키가 없으면(예전 화면) 건드리지 않음.

### [2026-09-30.05] 상품 AI 다국어 자동 번역 (키오스크용) — 외식형·유통형 상품등록
- **파일**: `backend/ai/translate/ai_translate_router.py`·`ai_translate_db.py`·`ai_translate_core.py`(신규), `backend/master_data/goods_cret_router.py`,
  `frontend/src/aiUtils.js`·`AiTranslateDialog.jsx`(신규), `frontend/src/GoodsCret.jsx`, `frontend/src/GoodsRetailCret.jsx`
- **내용**: 버튼 한 번에 상품명(영·중·일)·상품설명(원문 MEMO → GD_DESC_*)을 번역해 DB 에 바로 반영(사용자 결정). AI 사용이 켜진 매장만(인증 DB SHOP_AI_YN), 매장당 월 3,000건(캐시 재사용 제외).
  서버가 원문을 다시 읽고, 정규화 키·온도/사이즈 꼬리표 분리("아메리카노(ICE)" → 본체만 번역 후 "Americano (Iced)")·브랜드/공용 캐시로 재사용, 캐시 미스만 한도 예약 → GPT-4o-mini(주)/Claude Haiku 4.5(보조) 구조화 출력 → 코드 검증(한글 잔존·URL 거부, 영문 ASCII, sys.columns 길이) → `GD_ENG_NM varchar(30)` 초과분 1회 재요청 후 단어 경계 자르기.
  UPDATE 는 번역 컬럼만 PK 로, 빈 칸만 모드는 실제로 바뀐 행만 mod_dt 갱신(POS 증분 수신), 덮어쓰기는 원문 일치 조건. AI 호출 중 센터 DB 풀 연결을 잡지 않도록 `get_pool_conn` 을 두 번 짧게 사용.
  번역 창은 월 사용량·키오스크 반영 범위(DN_GOODS) 경고·진행률·취소·결과 요약, 결과로 그리드 로컬 패치(_dirty/_chg 없이 — 이후 저장·분배가 옛 값으로 덮지 않게). 미저장 원문·번역 변경이 있으면 저장 먼저 요구.
  상품 저장(`/api/goods-cret/save`) 응답 뒤 BackgroundTasks 로 번역 칸 수정분을 AI 수정 피드백·브랜드 캐시에 기록(공통 DB 장애여도 저장 무관).
- **검증**: 하네스 45건(꼬리표·정규화·검증·자르기·제외·프롬프트·캐시 적중·한도 부족·재요청) 통과, esbuild 문법 검사, 번역 창 헤드리스 캡처(허용/불가). 실제 번역 실행은 운영 DB 쓰기라 사용자가 시범 매장에서 확인 필요.

### [2026-09-30.04] 외식형 상품등록 — 분배 체크만 바꿔도 전체 컬럼 UPDATE 되던 문제
- **파일**: `frontend/src/GoodsCret.jsx`
- **내용**: 분배(flag)는 goods 컬럼이 아닌 화면 선택값인데 셀 변경·더블클릭 일괄적용 때 `_dirty` 와 `_chg=['flag']` 가 서서 [저장] 시 `_chg` 화이트리스트와 안 겹쳐 전체 컬럼 UPDATE 경로(goods_cret_db.py:599-604, 684-691)로 갔다.
  AI 번역 직후 그리드 옛 값이 번역을 덮을 수 있는 경로라 유통형(GoodsRetailCret.jsx:750-755)과 같이 flag 는 값만 바꾸도록 수정.

### [2026-09-30.03] AI 공통 기반 (backend/ai/core) 신규
- **파일**: `backend/ai/__init__.py`, `backend/ai/core/`(ai_config·ai_common_db·ai_engine·provider_openai·provider_anthropic·ai_prompt·ai_scope·ai_allow·ai_guard·ai_cache·ai_feedback·ai_errors), `backend/main.py`, `backend/requirements_ai.txt`(신규)
- **내용**: 앞으로 늘어날 AI 기능을 공통으로 관리하는 기반(사용자 요청). 기능 코드는 SDK·MariaDB·인증 DB 를 직접 부르지 않고 core 만 쓴다.
  AiJob 관문(소속 범위: kiosk_ctrl·stt_bsn_mst 규칙 통합 → 기능 on/off → AI 사용 허용 → 한도 원자적 예약/환불 → 사용량 기록, 실패 시 JSONL 대체), 엔진(DB 모델·파라미터·프롬프트, 주→보조 폴백, 동시 호출 제한, 당시 단가로 비용 계산),
  프롬프트 버전(ACTIVE/TEST 비율/코드 기본 v0 폴백, 자리표시자 검사), 캐시(공용/브랜드, 검수본 보호), 수정 피드백.
  SDK 시그니처는 scratchpad venv 에 anthropic 1.9.0·openai 3.20.0 을 설치해 확인 — anthropic 1.x 는 `temperature` 인자가 없어 `extra_body` 로 전송, `output_config.format` 사용. Claude Haiku 3.5 는 2026-02-19 단종이라 `claude-haiku-4-5` 사용.
  패키지·환경변수는 함수 안/요청 시점에 읽어 미설치 상태에서도 main 기동 확인(`import main` → AI 경로 24개 등록).

### [2026-09-30.02] 매장별 "AI 기능 사용" 스위치 관리 — 인증 사이트 + 매장 POS 설정
- **파일**: `H:\a.dev\accdt\auth_detail.php`(별도 저장소), `backend/shop_cfg/cfg_accdt_db.py`, `backend/shop_cfg/shop_cfg_cret_router.py`, `frontend/src/ShopCfgToolsDialog.jsx`
- **내용**: AI 사용 허용을 키오스크 라이선스와 분리해 인증 DB `SHOP.SHOP_AI_YN` 하나로 관리(사용자 결정, 초기값 모두 꺼짐).
  인증 사이트 매장 상세 "추가 기능"에 스위치 추가 — 본사가 무료로 켜 주는 기능이라 본사 관리자(admin)만 편집, 대리점은 상태만 보임(저장 단계에서도 관리자 재확인).
  webCC 는 매장 목록·상세에 `ai_yn` 추가, `GET/POST /api/shop-cfg-cret/ai-yn`(CC 마스터 + assert_shop_allowed), 도구 창 CC 전용 "AI 기능 사용" 탭, 변경 이력은 SHOP_CFG_LOG(`ACT_ST='AI'`), 변경 즉시 AI 허용 캐시 무효화.
- **검증**: php -l 통과, py_compile·esbuild 통과. ⚠ 인증 DB ALTER 를 먼저 실행한 뒤 배포(먼저 배포하면 매장 POS 설정 목록 조회 실패).

### [2026-09-30.01] AI 공통 DB·허용 컬럼 DDL 및 확인 SQL (사용자 실행용)
- **파일**: `db_scripts/cube_accdt_shop_ai_yn_alter.sql`, `db_scripts/ai_common_mariadb_create.sql`, `db_scripts/ai_translate_check.sql`(모두 신규), `외부적용/db스키마/CUBE_ACCDT.SHOP.sql`
- **내용**: 인증 DB `SHOP.SHOP_AI_YN varchar(1) NULL DEFAULT 'N'`(기존 행 채우기 없음 = 메타데이터 변경만, SHOP INSERT 는 accdt/auth_list.php 한 곳이고 컬럼 목록 명시라 영향 없음 확인).
  웹서버 MariaDB `webcc_ai` + localhost 전용 계정 + 공통 테이블 9개(ai_model·ai_feature·ai_prompt·ai_prompt_sample·ai_grant·ai_usage_month·ai_usage_log·ai_cache·ai_feedback) + 초기 데이터(모델 2, 기능 GOODS_TRANS 한도 3000, 샘플 30).
  프롬프트는 SQL 에 넣지 않고 AI 관리 화면 [기본 프롬프트로 v1 만들기]로 코드 기본을 옮긴다(두 곳에 두면 어긋남). Claude 는 DDL 을 실행하지 않음.

## 2026-09-29

### [2026-09-29.01] cubeQR 테이블 전광판 조회 API (매장 토큰)
- **파일**: `backend/shop_direct/qr_router.py`, `backend/shop_direct/qr_db.py`(신규)
- **배경**: cubeQR 첫 운영매장(후불·테이블 QR)에서 턴오버와 이전 손님 주문 차단을 하려면 매장 POS 테이블 상태가 필요하다.
  CubeStation 이 테이블이 바뀔 때마다 CC STABLE 에 즉시 올리고(CubeStation update_list [2026-09-29.03]),
  cubeQR 이 webCC 로 읽는 구조다(사용자 결정 "webCC 허브").
- **내용**: `GET /api/shop-direct/qr/table-board?table_id=`
  - 인증: `require_app("CUBEQR")` + `get_qr_shop_db`. 매장 토큰의 매장만 조회된다.
  - STABLE 런타임 컬럼을 준다: 점유·BSN_DT/NO·계산완료·금액·객수·사용중 POS·첫/마지막 주문시각·주문상품(`상품명@수량`).
  - `bsn_dt` 는 'YYYYMMDD' 로 준다. 점유 안 된 테이블은 BSN 을 비운다(이전 전표 번호가 남아 있을 수 있음).
  - PK(H_ID,S_ID,SHOP_ID,STB_ID) 범위 조회 + `WITH(NOLOCK)`. 스키마 변경 없음.
- **검증**: 가짜 커서로 변환 확인(영업일 형식·금액·비점유 BSN 비움). 라우트 등록 확인. CC 실DB 조회는 하지 않았다(직접 접속 금지 규칙).

## 2026-09-28

### [2026-09-28.11] 개발 폴더 이전(H:\ → H:\a.dev\) 경로 반영
- **파일**: `CLAUDE.md`, `mobile-frontend/CLAUDE.md`, `backend/deploy_backend.ps1`, `mobile-frontend/gen_icons.py`,
  `mobile-twa/post-init-check.ps1`, `mobile-twa/regen_icons.py`, `mobile-twa/regen_splash.py`, `mobile-twa/twa-manifest.json`,
  `mobile-twa/nginx-assetlinks.conf`, `backend/kiosk_ctrl_db.py`, `backend/shop_cfg/cfg_schema.py`, `backend/shop_cfg/cfg_schema_device.py`,
  `backend/shop_cfg/cfg_schema_grid.py`, `backend/shop_cfg/cfg_schema_pos.py`, `backend/shop_cfg/pos_common_cret_db.py`,
  `frontend/src/ShopCfgCdposPreview.jsx`
- **내용**: 개발 PC 프로젝트 폴더를 `H:\` 루트에서 `H:\a.dev\` 로 옮겼다. 그래서 `H:\webCC`·`H:\CubeStation`·`H:\CDPos` 경로를 `H:\a.dev\...` 로 바꿨다.
  - 배포·아이콘 스크립트: 로컬 원본 경로. `twa-manifest.json` 은 keystore 경로.
  - 서버 쪽 경로 `D:\webCC\...` 는 그대로.
  - `.py`·`.jsx` 는 주석의 참조 경로만 바꿨다. 동작 코드 변경은 없다.
  - 문서도 같은 방식으로 바꿨다: `docs/` 2개, `mobile-twa/BUBBLEWRAP_INIT_GUIDE.md`·`KEYSTORE_INFO.txt`, `수정지침_상품이미지_4_3_크롭.md`, `외부적용/` 4개.

### [2026-09-28.10] 매장 설정 > 태블릿 '직원 호출 사유 고르기' — 상품등록호출(G) 선택지 추가
- **파일**: `backend/shop_cfg/cfg_schema_device.py`
- **내용**: CubeStation 태블릿 직원호출에 **G(상품등록호출)** 모드가 추가됐다. 원인을 매장 goods(GD_ST='C')로 등록하고, 원인별·테이블분류(층)별 프린터로 출력하는 방식이다.
  - `CALL_REASON_YN` 을 Y/N 토글에서 3값 라디오로 바꿨다: Y 단순호출 / G 상품등록호출 / N 사용안함.
    - CubeStation 이 5분마다 이 값을 받아 매장 값을 덮어쓰므로, 본사에서도 G 를 고를 수 있어야 매장에서 설정한 G 가 되돌아가지 않는다.
    - 기존 저장값 Y/N 은 그대로 호환된다.
  - `CALL_TYPES`(호출 버튼 종류)는 G 일 때 잠근다(`dep ne G`). CubeStation 화면과 같은 동작이다.
  - 원인·출력 프린터 등록은 매장 CubeStation 태블릿 설정에서만 한다. 툴팁으로 안내한다.
- **확인**: 스키마 모듈 import 로 필드 파싱만 확인했다. 화면 확인·빌드는 하지 않았고, 운영 DB 에는 접속하지 않았다.

### [2026-09-28.09] 상품 PLU 관리 > POS별 분류 설정 — [매장 POS 가져오기] 추가, POS별 [전체]/[해제]를 표 헤더로 이동, 안내문 간결화
- **파일**: `frontend/src/PosGoodsMinorDialog.jsx`, `frontend/src/GoodsEasyCret.jsx`, `frontend/src/DataGrid.jsx`, `frontend/src/ShopSnapshotImportDialog.jsx`
- **내용**: 사용자 요청 "POS별 분류 설정은 서버(본사)에 POS가 있어야만 등록 가능 → POS 등록의 매장 POS 가져오기를 이 화면에도".
  - 설정 창 검색줄 오른쪽에 **[매장 POS 가져오기]** — POS 등록(PosCret)과 같은 `ShopPosImportDialog`·같은 API(`/api/pos-cret/shop-pos-preview`·`shop-pos-import`, 로그인만 확인) 재사용, 백엔드 변경 없음.
    팝업은 부모(GoodsEasyCret)가 설정 창의 형제로 띄워 배경 클릭이 설정 창 닫기로 번지지 않게 함. 가져온 뒤 `reloadPosList` 로 사용중 POS 목록만 다시 읽음.
  - POS 가 0대여도 툴바 [POS별 분류 설정] 을 열 수 있게(`disabled={!searched}`), 0대면 창에 안내 띠 표시.
  - 설정 창 행 구성을 "저장값 조회(onKeys)" 와 "행 만들기" 로 나눔 — 가져오기로 POS 가 늘어도 **이미 고친 체크는 유지**하고 새 POS 열만 저장값으로 채움. 닫힐 때 비워 다시 열 때 지난 체크가 섞이지 않게 함.
  - 사용자 요청 "POS별 전체|해제를 grid 헤더 POS 명 아래로" — 가운데 POS 칩 줄을 없애고 각 POS 열 헤더 둘째 줄에 [전체][해제] + 체크 수(n/전체, 0이면 '전체노출'). 기기 종류는 헤더 툴팁.
    DataGrid 에 선택 속성 **`headerExtra`**(라벨 아래 줄, 클릭이 정렬로 번지지 않음) 추가 — label 은 문자열 유지(엑셀 헤더·숨김 컬럼 메뉴 보호), 다른 화면 영향 없음.
    columns 가 바뀌면 useGridConfig 가 너비 초기화 + 그리드 설정 API 재호출하므로, 체크 수는 context 로 받아 columns 는 POS 목록이 바뀔 때만 새로 만듦.
  - 안내문 사용자 문구로 간결화: "POS별로 체크가 하나도 없으면 전체 분류가 보입니다. / POS에서 마스터 수신 시 매장 POS에 반영됩니다." 저장 완료 메시지도 같은 표현.
  - `ShopImportButton` 에 `title`(툴팁) 전달 추가.
- **확인**: 하네스 캡처 3종 — 기본(헤더 버튼·체크 수), POS01 [전체] 후 POS04 추가(POS01 18/18 유지·POS04 저장값 3/18·변경표시 유지), POS 0대(안내 띠). 빌드 없음, 운영 DB 무접속.

### [2026-09-28.08] POS 등록 — 주변장치 포트·속도 드롭다운(1행 2열) + 전화 수신기·진동벨 항목 추가, 폼 2열 고정
- **파일**: `frontend/src/PosCret.jsx`, `docs/manual/index.html`
- **내용**: 사용자 요청 "주변장치 포트/속도 전부 DDLB, 포트/속도 1행 2열".
  - 'CDD / 스캐너 / 라벨' · '저울 / 재고' 묶음을 **주변장치**(장치별 소제목) + '라벨 / 재고' 로 재구성.
    장치마다 [사용 | 종류·제조사] 한 줄, [포트 | 속도] 한 줄(`newRow`). 카드리더·바코드 스캐너·전화 수신기(CID)·진동벨(호출벨)·저울.
  - 포트 COM1~COM20(값 1~20), 속도 4800~115200 드롭다운 — CubeStation `PosConfig.jsx` PORT_OPTIONS·BAUD_OPTIONS(= `cfg_schema_pos._PORT/_BAUD`)와 같은 값.
    포트·속도 0 은 화면에서만 '(선택)', 목록 밖 값(예: 저울 2400)은 '(기존값)' 으로 보존.
  - 본사 pos 표(UPDATE_COLS)에 있지만 화면에 없던 **전화 수신기(CID)**·**진동벨** 항목 추가 — 제조사(배달정보/부르미, 링크맨/벨텍 등)·수신유형·기지국 ID·회수 기능은
    CubeStation 연결 장비 탭 선택지 그대로. 이름 'CDD' → 카드리더, 'CDD ID' → 장비 ID.
  - 폼 전체를 1행 2열 고정(화면 폭 무관, 최대 폭 900px) — 앞 작업의 auto-fill(넓으면 3~4열)은 짝 항목이 어긋나 되돌림.
- **확인**: 하네스 캡처 본문 800px·1400px 두 폭 — 장치별 포트·속도 한 줄, COM3/9600 등 표시, 0 → (선택), 2400 → (기존값). 빌드 없음, 운영 DB 무접속.

### [2026-09-28.07] POS 상태·화면 유형 코드를 CubeStation 코드표로 통일 (B=후불제(하단) 등) + 매장 POS 설정 판매 방식 저장 막힘 수정
- **파일**: `frontend/src/PosCret.jsx`, `backend/shop_cfg/cfg_schema_pos.py`, `docs/manual/index.html`
- **내용**: 사용자 확인 "pos_st = B 후불제(하단)". 기준 CubeStation `PosConfig.jsx` POS_ST_OPTIONS / POS_RUN_ST_OPTIONS.
  - PosCret POS 상태: R 후불제·F·K·P → F 선불제 / B 후불제(하단) / R 후불제(우측) / K KDS / I DID (+ PB 시절 P 프린터 서버 유지). 목록에 'B' 가 코드로만 보이던 것 해결.
  - PosCret 동작상태: F_ST_1 '후불제 메인'·F_ST_2 '선불제 메인' 두 개(이름도 틀림) → CubeStation 13개(일체형2·CDPOS·CRPOS(유통형)·분리형·일체형1·유통형·배달형·키오스크·유통키오스크·태블릿).
  - 매장 POS 설정 POS별 설정 '판매 방식' 선택지가 B/F 뿐이라 R·K·I 인 POS 는 "선택할 수 없는 값" 으로 **저장이 막혔음** → F·B·R·K·I 로 확장.
  - 목록 상태 열 폭을 '후불제(하단)' 기준으로(78), 목록 기본 폭 284.
- **확인**: 판매 방식 검증 F·B·R·K·I 통과(X 차단), 하네스 캡처로 목록·폼 표시 확인.
- 참고: 같은 시간대 다른 세션이 `cfg_schema_pos.py` LIVE_YN 라벨('이 POS 사용' → '사용')과 매뉴얼을 함께 고침 — 이 항목의 변경 아님.

### [2026-09-28.06] POS 등록 — POS 해상도(1024×768) 배치 정리 + Y/N 칸을 실제 정의대로(토글·선택·입력)
- **파일**: `frontend/src/PosCret.jsx`, `docs/manual/index.html`
- **증상**: 매장 POS 에서 webCC 를 여는 최소 해상도(1024×768)에서 좌측 목록 370px 고정 + 우측 2열·라벨 130px 고정이라
  입력칸이 60px 로 찌그러져 값이 잘리고(POS ID "P(") 드롭다운이 화살표만 보임.
- **배치**: 좌측 목록 기본 272px + 드래그 폭 조절(200~560, 메모리 '리사이즈 패널' 패턴). 목록 열은 POS ID·POS명·상태만
  (순번·사용은 폼에 있고, 사용 안 함은 취소선). 우측은 `repeat(auto-fill, minmax(230px, 1fr))` — 1024 에서 2열, 넓으면 3~4열.
  라벨 100px·두 줄 허용, 넓은 칸(POS명·메모·정보)은 한 줄 전체.
- **Y/N 칸 34개**: 모두 Y/N 선택으로 그려 두었으나 매장 POS 설정의 pos 표 정의(`/api/shop-cfg-cret/schema` POS_DEV·SHOP_OPT, CubeStation 기준)와 대조하니
  상당수가 여러 값 코드(예: 결제 종료 시점 A/Y/N/O, 돈통 열기 X/S/C/B, 계산서 자동출력 N/Y/H/D/P/F)이거나 매수 입력(매장용 전표 출력)이고,
  이름도 틀린 칸이 있었음(pos_fgt_yn '무료증정' → 지문인식기 사용, pos_cdd_yn 'CDD 사용' → 카드리더 사용, pos_bill_prt_st '주방전표 출력' → 계산서 자동출력 방식).
  → 정의를 화면에서 받아 **type yn = on/off 토글(공용 ToggleSwitch), 선택지 있음 = 그 선택지, 그 밖 = 입력칸**, 이름·설명(tip)도 정의를 따름.
  사본을 두지 않고 매장 POS 설정 정의를 원본으로 사용(두 벌 방지). 정의를 못 받으면 _yn 칸만 토글, 나머지는 기존 Y/N 선택.
  토글은 값이 Y/N 일 때만 — 목록에 없는 옛 값은 선택칸에 "(기존값)" 으로 남겨 건드리지 않으면 그대로 저장.
  POS 상태·동작상태·KDS·로그인 방식 등 PosCret 고유 선택지는 그대로.
- **확인 필요(미변경)**: `pos_login_st` 를 PosCret 은 '로그인 방식(기본/에스원 근태 연동)', 매장 POS 설정 정의는 '로그인 대소문자 확인(토글)'로 서로 다르게 정의.
- **확인**: esbuild 하네스 + 헤드리스 Chrome 으로 본문 폭 800px(1024 화면에서 좌측 메뉴 제외) 캡처 — 2열 배치, 값 잘림 없음, 코드값이 올바른 이름으로
  (H→매장판매만, A→자동, C→현금 결제 후, S→실승인만 등), 토글 표시 확인. 빌드 없음, 운영 DB 무접속.

### [2026-09-28.05] 권한 결함(토큰 API·계정 범위) + 매장 POS 설정 배포·가져오기 목록 + POS 가져오기 비교 + 입출금 문구
- **파일**: `backend/shop_cfg/shop_cfg_cret_router.py`, `backend/shop_cfg/cfg_accdt_db.py`, `backend/shop_cfg/cfg_store.py`,
  `frontend/src/ShopCfgCret.jsx`, `frontend/src/ShopCfgCopyDialog.jsx`,
  `backend/master_data/customer_cret_router.py`, `backend/master_data/customer_cret_db.py`,
  `backend/master_data/pos_cret_db.py`, `frontend/src/ShopPosImportDialog.jsx`,
  `frontend/src/ExpenseCret.jsx`, `frontend/src/ExpenseEntryCret.jsx`, `frontend/src/PrinterGdCret.jsx`, `docs/manual/index.html`
- **① 다운로드 토큰 API 권한**: 화면(도구 > 다운로드 토큰)은 CC 마스터에게만 보였지만 `POST /api/shop-cfg-cret/token` 에는 검사가 없어
  매장 범위 안의 누구나 토큰을 거둬들일(매장 설정 수신 중단) 수 있었음 → `is_cc_master` 아니면 DB 접속 전 403.
- **② 계정 범위**
  - 매장 POS 설정: 매장(S)·업로드(U)·브랜드(B)·지사(R) 계정이 본사 계정과 같게 본사 전 매장을 다룰 수 있었음 →
    B·R = 자기 브랜드(`s.S_ID` 또는 매장본 `snap.S_ID`), S·U = 자기 브랜드 + 로그인 매장과 사업자번호가 같은 매장
    (인증 DB 매장 키가 사업자번호라 센터 DB `shop.shop_biz_no` 를 세션에 한 번 읽어 둠, `_login_shop_biz`).
    목록(`fetch_shop_list`)과 상세·저장·배포·가져오기 판정(`assert_shop_allowed`)에 같은 규칙. 사업자번호 없는 매장은 빈 목록 + 안내.
    지사 계정은 인증 DB 에 지사 정보가 없어 브랜드까지만.
  - 고객 일괄등록: 매장 고정이 S 에만 걸려 U 는 빠져 있었고, 신규 행은 행별 가입매장을 그대로 써 매장 계정이 다른 매장에 고객을 만들 수 있었음 →
    S·U 모두 고정(`_scope_shop_user`), `save_customers(lock_shop=True)` 면 신규 가입매장을 로그인 매장으로 고정. 수정은 기존대로 매장 조건 적용.
- **③ 매장 POS 설정 [배포]**: 새로 READY 로 올린 건이 0이어도 "배포했습니다" → 0이면 "새로 내려보낼 설정이 없습니다(이미 배포해 대기 중이거나 저장한 내용 없음)".
- **④ [가져오기] 목록**: 템플릿은 종류별로 저장되는데 목록은 전체라 고른 뒤 "가져올 설정이 없습니다" → `list_templates(gid)` 로 그 설정 종류가 든 템플릿만.
  [다른 매장]은 webCC 저장 이력(cfg_st) 있는 매장만 → 매장본을 올린 매장(`has_snap`)도 포함. 템플릿 업종 코드(FOOD 등)를 외식형·유통형·키오스크형으로 표시.
- **⑤ POS 가져오기 미리보기**: 이름만 비교해 기기 설정이 달라도 '동일'(기본 제외) → 가져오기가 덮어쓰는 `UPDATE_COLS` 전부를 비교(`_cmp_value`:
  숫자 칸은 정수, 나머지는 공백 제거 문자열 — char 공백·Decimal 차이로 같은 값을 변경으로 보지 않게). '변경 N'(다른 칸 수) 표시, 사용 칸 Y/N → 사용/사용안함.
- **⑥ 입출금**: 계정 등록 안내줄 "등록된 계정 1건" → 실제 규칙 "사용 중인 매장 전용 계정 1건"(중간점 제거). 저장·삭제 중에도 로딩 문구가 "조회 중..."이던 것
  (LoadingOverlay 는 message 속성만 읽음) → 입출금 계정·내역 등록, 프린터상품 등록에서 문구 전달.
- **매뉴얼**: 8.17 계정별 범위 표(브랜드·지사·매장 계정), 가져오기 목록, 배포 안내 / 8.4 '변경 N', 이름만 비교 경고 삭제 / 13.1 매장 계정 가입매장 고정.
- **확인**: 가짜 DB 테스트 23건(토큰 403·계정별 범위 SQL·허용 판정·템플릿 거르기·POS 비교) + 고객 매장 고정 확인 + 이전 30건 재실행, 백엔드 import, JSX 7개 구문 통과. 운영 DB 무접속, 빌드 없음.

### [2026-09-28.04] 매뉴얼 작업 중 발견한 결함 5건 수정 + 세트상품 추가금 플래그 복구 SQL
- **파일**: `backend/shop_cfg/cfg_store.py`, `backend/shop_cfg/shop_cfg_cret_db.py`, `frontend/src/ShopCfgCret.jsx`,
  `backend/master_data/printer_gd_cret_db.py`, `backend/master_data/printer_gd_cret_router.py`, `frontend/src/PrinterGdCret.jsx`,
  `backend/master_data/accdt_snapshot_db.py`, `frontend/src/ExpensePnlRtv.jsx`, `frontend/src/CustomerCret.jsx`,
  `db_scripts/fix_goods_special_uc_reapl.sql`(신규), `docs/manual/index.html`
- **① 매장 POS 설정 — 새 매장(매장본·배포본 없음)은 [가져오기] 후에도 저장 거부**: 설계(09-09.07)는 "가져오기 후 저장"인데
  저장이 base 없으면 무조건 거부. CubeStation 적용 방식(`shop_cfg_recv_db.APPLY_MODE`: shop·pos·cube_env = 선언 옵션 컬럼만 UPDATE,
  kiosk_cfg·tablet_cfg = PK UPSERT)을 확인해, 새 매장은 **옵션 칸만 담은 최소 행**으로 저장하도록 변경(`cfg_store.fresh_base`).
  가져오기 원본 매장 행은 바탕으로 쓰지 않음(매장명·사업자번호·남의 POS 목록 유출 방지).
  - 키: shop=`local_shop_id`(없으면 SHOP1), kiosk_cfg `pos_id='ALL'`, tablet_cfg `h_id='',s_id='',shop_id='ALL'`(매장 기본값 행 규칙).
  - POS 표 옵션 30개는 `pos_id` 없는 '모든 POS 공통' 행 → 매장이 `WHERE shop_id` 로 전 POS UPDATE. 매장이 POS 목록을 올리면
    `expand_pos_wildcard` 가 단말별로 펼침(base_payloads·fetch_detail·참조 자료) — 배포본 우선 규칙 때문에 [POS별 설정] 단말 목록이 비는 것 방지.
  - 핸드폰 자동검색 3개(`POS_SCN_VALUE` 20자리, 자리마다 T/D/M 기능)는 전체 문자열을 모르면 다른 자리를 지우므로 저장하지 않고 안내.
  - [POS별 설정]은 고른 단말 행이 base 에 실제로 있어야 저장(공통 행에 마스터 POS 등이 전 POS 로 걸리는 것 방지).
  - 매장이 설정을 올린 뒤 배포본 shop 행의 설치 기본값(SHOP1)을 실제 매장 아이디로 자동 교정(매장 적용 전 shop_id 대조 통과).
  - 화면: 새 매장 안내문 교체, 저장 전 "화면 값이 그대로 매장에 적용" 경고 확인, 저장 못 한 항목 알림.
- **② 프린터상품 등록**: 저장 UPDATE 가 요청의 프린터(‑‑ 선택 ‑‑ 이면 빈 값)로 걸려 0건 반영인데 "저장 완료" → 행마다의 `pprt_id` 사용,
  프린터별 채번, 0행 UPDATE 는 오류, 실패 시 전체 롤백. 사용 안 함으로 숨은 같은 상품 재추가는 중복 대신 안내.
  [신규]는 빈 행 대신 상품 추가 창을 연다(상품ID 편집 불가 빈 행 방지). 체크박스 '사용조회' → '사용안함 포함'(동작 그대로, 라우터 설명 반대로 적힌 것 교정).
- **③ 매장 POS/프린터 가져오기**: 사업자번호 후보 1곳 + 매장코드 불일치면 자동 선택도, 고를 목록도 없어 진행 불가 → 후보 1곳이면 선택하고
  기존 매장코드 불일치 안내 + 가져오기 경고 확인(force)으로 진행.
- **④ 매장 손익계산서**: 공급가 기준 안내문 "영수증은 부가세를 나누지 않아 입력 금액 그대로"가 webCC 입력분(증빙 무관 ÷1.1)과 불일치 →
  "각 내역의 공급가 칸 금액으로 계산, POS에서 부가세 없이 입력한 내역은 입력 금액 그대로"로 교정.
- **⑤ 고객 일괄등록 엑셀**: '동의안함'·'미동의'가 '동의'로 시작해 Y 로 읽히던 것 → 부정 표현 먼저 판정(`readYN`). 성별 남/여 외 값을 그대로 두어
  CS_SEX varchar(1) 초과로 1,000건 묶음 실패 가능 → 미입력. 날짜·성별·Y/N 을 못 읽으면 조용히 바꾸지 않고 불러온 직후 "N행 칸 '원래값' → 처리" 목록으로 알림.
- **⑥ 세트상품 기존 데이터**([2026-09-18.07] 이전 저장분): 추가금액 ≠ 0 인데 `gds_uc_reapl_yn='N'` 인 구성 복구 SQL. 저장 코드와 같이
  goods_special·goods 의 mod_dt 를 갱신해 매장 포스가 다시 받게 함. 확인 조회 → BEGIN TRAN → 수동 COMMIT. **운영 DB 는 사용자가 직접 실행.**
- **매뉴얼**: 8.17 새 매장 안내, 7.13 프린터(선택 없이 저장, [신규], 사용안함 포함, 중복 안내), 13.1 읽지 못한 값 알림으로 갱신.
- **확인**: 가짜 DB 테스트 — 매장 POS 설정 22건(새 매장 매장옵션·키오스크·태블릿, POS별 설정 차단, POS 목록 도착 후 펼침·단말값 보존,
  shop_id 교정, 기존 매장 동작 불변), 프린터 저장·가져오기 후보 8건, Y/N·성별 판정 node 검사, 백엔드 import, JSX 구문 모두 통과. 운영 DB 무접속, 빌드 없음.

### [2026-09-28.03] 사용자 매뉴얼 v1.7 → v1.8 — 09-18 ~ 09-28 개발분 반영
- **파일**: `docs/manual/index.html`, `docs/manual/images/image121.png`(로그인 화면 스크린샷 교체)
- **내용**: 커밋 대기분(09-18 ~ 09-28) 기준으로 매뉴얼 보완. 화면 문구는 코드 원문 기준으로 확인(조사 4건 + 직접 대조), 운영 DB 무접속.
  - **새 절**: 7.13 프린터상품 등록(매장 프린터 가져오기), 8.17 매장 POS 설정(설정 종류 7개, 저장과 배포, 매장 선택 범위, 가져오기와 도구, 프린터·출력물 양식·화면 버튼, 스탬프(금액) 적립과 CubeStation 선배포 경고), 15장 입출금관리(15.1 ~ 15.4), 모바일 12.17 입출금 등록. FAQ 15 → 16장, 변경 이력 16 → 17장.
  - **보완**: 1.2 로그인(밝은 테마 캡처, [LOGIN] 버튼명), 1.3 탭 전체 닫기, 1.5 대시보드 기본 매장 + CC 아이디 전용 버튼, 2.1 기본 매장 안내, 7.2 [신규] 간편등록 창과 [화면 보임], 7.3 양식 매장코드와 신규 화면 보임, 7.8 구성 순서 직접 입력과 추가금 자동 적용·삭제 주의·사용안함 상품 숨김, 8.4 POS 등록 전면 재작성(POS ID 직접 입력, 매장 POS 가져오기), 11.4·11.5 CC 전용, 13장 원본 열람 권한(대리점 포함), 13.1 일괄등록(기본/추가 컬럼, 빈 값 규칙, 저장 전 중복 검사), 13.2 분류ID 형식.
  - **바로잡음(기존 오기)**: 7.8 "순서 칸 직접 입력 불가", 8.4 동작상태 선택지·"약 40여 개" 설명, 13.1 탭 2개 → 3개(수동포인트관리), 13.2 분류ID `C`+5자리 → `C01~`, 7.8 체크박스명 [사용중만] → [사용만].
  - 스탬프 라벨은 [2026-09-28.01·02] 변경 후 이름(스탬프 사용 기준 / 스탬프 발급 금액)으로 기재.
- **조사 중 발견한 코드 결함(→ [2026-09-28.04] 에서 수정, 매뉴얼도 갱신)**:
  - 매장 POS 설정: 매장본·배포본이 없는 신규 매장은 옵션표 4종을 [가져오기]해도 저장 거부(`shop_cfg_cret_db.save_detail` base 없음) — 화면 안내문("[가져오기]로 불러오세요")과 불일치.
  - 프린터상품 등록: 프린터 "-- 선택 --" 상태에서 수정·저장하면 UPDATE 가 화면 선택값(빈 값)으로 걸려 반영 0건인데 "저장 완료" 표시(`printer_gd_cret_db.save_printer_gd`). [신규] 빈 행은 상품ID 입력 불가. [사용조회] 체크=전체/해제=사용만(라벨과 반대 느낌, 라우터 설명도 반대).
  - 매장 가져오기 공용 팝업: 사업자번호 후보 1곳 + 매장코드 불일치면 후보 선택 드롭다운이 안 나와 진행 불가.
  - 매장 손익계산서: 공급가 기준 안내문 "영수증은 부가세를 나누지 않아 입력 금액 그대로"가 09-22.05 이후 계산(증빙 무관 ÷1.1)과 불일치.
  - 고객 일괄등록: 날짜 오류는 경고 없이 빈칸 처리, "동의안함"도 Y 로 읽힘.
- **확인**: HTML 태그 짝 오류 0, 목차 157항목과 본문 앵커 불일치 0, 중복 id 0, 깨진 내부 링크 0, 제어문자 0. 새 절 4곳을 헤드리스 Chrome 으로 캡처해 표시 확인. 로그인 스크린샷은 esbuild 하네스 + 헤드리스 Chrome 으로 새로 캡처(빌드 없음).

### [2026-09-28.02] 매장 POS 설정 — '스탬프 사용 횟수' 라벨을 '스탬프 사용 기준 [N] 장 모이면 1회 사용'으로 변경
- **파일**: `backend/shop_cfg/cfg_schema.py`, `docs/스탬프_금액적립_CubeStation_CDPos_전달사항.md`
- **내용**: `CBE_CS_STR_MEM_STAMP_USE_CNT`의 PB 라벨 '스탬프 사용 횟수'가 "몇 번 쓰는지"로 읽혀, "N장 모이면 쓸 수 있다"는 뜻이 보이도록 사용자 요청으로 변경. 라벨은 '스탬프 사용 기준', 단위는 '장 모이면 1회 사용'(S·K 공통), 툴팁에 "쓸 때마다 그 장수만큼 차감"을 추가. 전달 명세서에 CubeStation 로컬 설정 화면도 같은 라벨을 쓰도록 반영. 동작 변화 없음.

### [2026-09-28.01] 매장 POS 설정 — 스탬프(금액) 모드 라벨 '스탬프 1장당 결제금액' → '스탬프 발급 금액'
- **파일**: `backend/shop_cfg/cfg_schema.py`, `docs/스탬프_금액적립_CubeStation_CDPos_전달사항.md`
- **내용**: 적립 방식 K(스탬프(금액))일 때 `CBE_CS_STR_MEM_STAMP_USE_AMT` 항목에 보이는 라벨(`label_by`)을 사용자 요청으로 변경. 전달 명세서의 라벨 표기도 같게 맞춤(CubeStation 로컬 설정 화면도 같은 라벨 사용). 동작 변화 없음.

## 2026-09-27

### [2026-09-27.01] 매장 POS 설정 — 고객 관리 적립 방식에 '스탬프(금액)' 추가 (반찬가게: 3만원당 1장, 10장 → 상품 1개 무료)
- **파일**: `backend/shop_cfg/cfg_schema.py`, `frontend/src/ShopCfgOptionTable.jsx`, `docs/스탬프_금액적립_CubeStation_CDPos_전달사항.md`(신규)
- **내용**:
  - 적립 방식에 **K 스탬프(금액)** 추가하고, 기존 S는 '스탬프(수량)'로 라벨 변경. **새 컬럼·DDL 없이** 기존 cube_env 컬럼을 K 모드에서 다른 뜻으로 쓴다(사용자 결정).
    - `CBE_CS_STR_MEM_STAMP_USE_AMT`: K 모드에서는 스탬프 1장당 결제금액(예 30000). S 모드에서는 기존대로 할인금액.
    - `USE_CNT`: 한 번 사용에 필요한 장수(예 10).
    - 사용 방식은 기존 `CBS_CS_USE_PNT_ST` 사용: D 할인 = 장바구니 상품 1개 무료 / N 선물 = 차감만.
  - 코드를 `T`로 하지 않은 근거: `T`는 결제유형별 적립(PB `f_make_customer_entry.srf:127`)으로 이미 쓰이고 있다.
  - 스탬프 항목 2개를 S·K 모두에서 활성. K일 때 `STAMP_USE_AMT` 라벨이 '스탬프 1장당 결제금액'으로 바뀜. 적립 방식·사용 방식·스탬프 항목에 초보자용 툴팁 추가.
  - 설정 표 렌더러(`ShopCfgOptionTable`)에 두 기능 추가. 기존 `eq`/`ne` 동작은 그대로.
    - `dep.in`: 값이 목록 중 하나일 때 활성.
    - `label_by`: 다른 항목 값에 따라 라벨 교체.
  - 매장 POS 반영(CubeStation 적립 계산·반품 회수, CDPos 상품 1개 무료 선택·스탬프 개수 표시)은 전달 명세서로 작성.
    - ⚠ PB와 CubeStation 모두 모르는 적립 코드는 기본 적립률(A)로 적립한다(PB `case else`). 그래서 **CubeStation을 먼저 배포한 뒤 K 설정을 배포**해야 한다.
- **확인**:
  - 백엔드: `cfg_schema` 단위 확인(K 통과, 잘못된 코드·음수 차단, 정렬·기본값 유지).
  - 화면: 빌드 없이 esbuild 하네스 + 헤드리스 Chrome으로 적립 방식 A·S·K·T 네 경우의 활성/라벨을 캡처해 확인. 운영 DB 접속 없음.

## 2026-09-24

### [2026-09-24.04] 매장 POS 설정 — 프린터 설정·출력물 양식·화면 버튼을 CubeStation 화면 구성으로 개편 + 표 저장 시 매장 적용 실패 결함 수정
- **파일**: `frontend/src/ShopCfgCret.jsx`, `frontend/src/ShopCfgPrinterPanel.jsx`(+`.css`, 신규), `frontend/src/ShopCfgPrintFormPanel.jsx`(+`.css`, 신규), `frontend/src/ShopCfgComponentPanel.jsx`(+`.css`, 신규), `frontend/src/ShopCfgCdposPreview.jsx`(신규), `frontend/src/ShopCfgOptRows.jsx`(+`.css`, 신규), `frontend/public/pos.image/*`(POS 스크린샷 23개, 신규), `backend/shop_cfg/shop_cfg_cret_db.py`, `backend/shop_cfg/cfg_store.py`, `backend/shop_cfg/cfg_schema.py`, `backend/shop_cfg/cfg_schema_grid.py`
- **내용(화면)**: 세 그룹이 컬럼만 늘어놓은 단순 표였던 것을 CubeStation 화면과 같은 구성으로 바꿨다. 근거: `H:\CubeStation\frontend\src\pages\PosPrinterCret.jsx`, `PrintFormSetting.jsx`, `ComponentDesignCret.jsx`.
  - 프린터 설정: 목록 ↔ 상세 전환. 상세는 섹션 옵션표(기본 정보/포트 설정/출력 옵션/기타 설정). 포트유형별 입력 전환, 출력 유형(매장 H·포장 P·배달 D), 매장 값과 다른 항목에 주황 표시.
  - 출력물 양식: [출력물/마감지] 탭 + 양식 종류 버튼, 항목 카드(드래그 순서·사용 토글) | 속성 | 실시간 미리보기 3패널. 마감지는 표.
  - 화면 버튼: POS 선택·운영만·POS 간 복사, POS 유형별 스크린샷 위 영역 클릭(그룹버튼·결제조회·CDPOS 실제 배치 미리보기 포함), 간단모드(카드)/고급모드(표), 드래그 순서, 중분류 표시.
  - 참조 자료는 `/detail` 응답 `refs`로 내림: POS 목록(매장 설정본), 프린터 기종·기능 카탈로그(POS 공용 마스터), 미리보기 매장정보.
  - 뺀 것(매장 PC 전용 기능): 프린터·출력물 TEST 인쇄, 프린터 서버 에러판정 시간, 출력물 포맷(CUBE기본/G스타일) 일괄 교체(→ [가져오기]의 표준 템플릿으로 대체). 출력물 시스템 항목 이름은 매장 로컬 `common`(PRINT_FORM_DTL)에만 있어 항목명·번호로 표시.
- **내용(결함 수정)**: 매장은 표 설정을 `shop_id 범위 DELETE → 첫 행 컬럼으로 INSERT` 로 적용한다(CubeStation `shop_cfg_recv_db._apply_replace`). 그런데 webCC 표 저장이
  ① `shop_id` 를 걸러내 행이 매장에 붙지 않았고 ② 신규 행에 NOT NULL 인 `cret_usrid`·`cret_dt` 가 없어 INSERT 가 실패할 수 있었고 ③ 첫 행이 신규면 다른 행의 좌표·이미지 컬럼이 통째로 빠질 수 있었다.
  → `cfg_store.local_shop_id`(매장본에서 로컬 매장 아이디) + `finalize_grid_rows`(컬럼 모양 통일·shop_id·등록자/일·NOT NULL 기본값) 추가, `save_rows` 에서 적용.
  - 선택지 값을 CubeStation 실제 코드로 교정(프린터 출력방법 Y/S, 포트유형 I, 출력유형 H/P/D, 계산서 출력방법 N/O/Y/Q). 선택지 밖 옛 값은 길이만 확인하고 통과(막으면 그 매장은 저장 불가). 화면 버튼 `cpt_fct` 필수 해제(기능 빈 행이 실제로 있음).
- **확인**: 빌드 없이 esbuild 하네스 + 헤드리스 Chrome으로 세 화면 캡처 확인(가짜 응답, 운영 DB 무접속). 백엔드 검증·보정 로직은 샘플 행으로 단위 확인.

### [2026-09-24.03] 고객 등록 — 분류 빈 값 자동 지정 + 일괄등록 고객ID·전화번호 중복 검사(중복 시 전체 저장 중단)
- **파일**: `backend/master_data/customer_minor_cret_db.py`, `backend/master_data/customer_cret_db.py`,
  `backend/master_data/customer_cret_router.py`, `frontend/src/CustomerCret.jsx`
- **내용**:
  - **분류 자동 지정**: 신규 고객(일괄등록·단건 [신규] 공통)의 분류가 비어 있으면 저장 시 백엔드가 채움.
    ① 사용 중 기본분류(`customer_minor.csmr_bs_yn='Y'`) → ② 없으면 사용 중 첫 분류(순서·ID 순) →
    ③ 브랜드에 사용 중 분류가 없으면 `customer_minor`에 기본분류 1행 INSERT(이름 '기본', shop_id='ALL', 적립율 0, ID는 기존 채번 규칙 C01~).
    헬퍼 `get_or_create_default_minor` — 저장 호출당 1회만 조회, 고객 저장과 같은 트랜잭션. 기존 고객 수정(UPDATE)은 손대지 않음.
    일괄등록 분류 컬럼 안내문 '비우면 기본분류'.
  - **중복 검사**: 새 API `POST /api/customer-cret/bulk-check`. 저장 확인창 전에 전체 목록을 한 번에 검사하고, 1건이라도 있으면
    오류창에 행번호·사유(최대 15줄)를 보여주고 **아무것도 저장하지 않음** (저장은 1,000건 청크 커밋이라 시작 전에 막아야 전체 차단 가능).
    - 목록 안: 같은 고객ID / 같은 전화번호 2행 이상.
    - 기존 고객: 고객ID는 본사 전체(PK `H_ID+CS_ID`, IN 1,000개씩 PK seek), 전화번호는 같은 브랜드의 사용 중(`live_yn='Y'`) 고객.
      전화번호는 숫자만 비교(010-1234-5678 = 01012345678). `CS_MST_TEL` 인덱스가 없어 브랜드 고객 번호를 1회 읽어 Python 대조.
    - 권한: 원본 열람 권한자만(결과에 기존 고객 이름·ID 포함).

### [2026-09-24.02] 고객관리 일괄등록 — 기본 컬럼 10개로 축소, 성별 미입력 시 '여' 자동저장 제거
- **파일**: `frontend/src/CustomerCret.jsx`
- **내용**:
  - 기본 컬럼을 사용자 지정 10개로 정리: 가입매장ID·고객ID·고객명·전화번호·메일동의·문자동의·개인정보·총적립P·총사용P·가용P.
    분류·카드번호·성별·생년·월일·전화1·총매출금액·총방문횟수·최종방문일·사용여부는 추가 컬럼으로 이동(선택 시 제자리에 끼워짐,
    엑셀에 해당 머리글이 있으면 자동으로 켜짐 — 기존 동작 그대로). 양식·입력안내 시트도 같은 기준으로 생성.
  - 성별 기본값 `'F'` → `''`(미입력). 성별이 추가 컬럼으로 빠지면서 화면에 안 보인 채 전원 '여'로 저장되는 문제 방지.
    엑셀 성별 칸이 비어 있을 때도 '' 저장. 분석 화면(`customer_salesmix_db._sex_label`)은 빈 값을 '기타'로 집계.
  - 일괄등록 행은 모두 신규(INSERT)라 숨긴 컬럼이 기존 고객 값을 덮어쓰는 일은 없음. 숨긴 컬럼 저장값: 분류·카드·전화1·생년월일 빈 값,
    총매출·방문횟수 0, 최종방문일 NULL, 사용여부 Y.

### [2026-09-24.01] 매장 POS 설정 — 매장 선택 목록 계정별 범위(CCG 전용 서버·파트너 선택 서버) + 최근 인증 등록순 정렬
- **파일**: `backend/shop_cfg/cfg_accdt_db.py`, `frontend/src/ShopCfgShopDialog.jsx`
- **내용**: CCG 는 특정 파트너 전용 서버인데 CC 마스터 권한으로 인증 DB 전 매장이 보이던 문제. 사용자 규정대로 조회 범위 정리.
  - **CC·CC2 등**: 기존대로 전체.
  - **CCG**: CCG 서버 매장만 (`_SERVER_SCOPED_IDS`, 로그인 아이디 기준). 서버 판정은 인증 등록 때 고르는 큐브센터 `SHOP.SVR_KD`, 비어 있는 옛 매장은 ASP 등록 센터 `SHOP_CC_ID` 로 보완. 설치 대리점 필터는 CCG 서버 안에서 사용 가능.
  - **파트너(대리점)**: 기존 "자기 p_id 매장 전체" → "로그인 때 선택한 서버(세션 cc_id = SVR_KD 값) AND 자기 p_id" 로 좁힘. 서버 선택 전이면 기존처럼 p_id 만.
    근거: `accdt/config_webcc.php` ACCDT_SVR_KD_LIST(CC1/CC2/CCG/CCHM)가 webCC WEBCC_CENTER_IDS 와 일치하도록 관리됨.
  - 목록(`fetch_shop_list`)과 상세·저장·배포·가져오기 권한(`assert_shop_allowed`)에 같은 규칙 적용 → 목록엔 보이는데 저장이 막히는 불일치 없음. 범위 안내문도 서버 포함해 표시.
  - 정렬: 매장명순 → **인증 등록일 최신순**(`SHOP_ACCDT_CRET_DT DESC`, 인증 사이트 등록 시 GETDATE — `accdt/auth_list.php` INSERT). 각 행에 "인증등록 YYYY-MM-DD" 표시. 300건 상한은 그대로라 최근 300건이 보임.

## 2026-09-23

### [2026-09-23.10] 대시보드 DDL 관리·QR 발행 버튼 — CC 아이디 전용으로 제한
- **파일**: `frontend/src/Mdi.jsx`
- **내용**: CC 마스터 계정(`master/date_pw/admin/bixdev`) 전체에 보이던 [🛠️ DDL 관리]·[🔳 QR 발행] 버튼을 로그인 아이디 `CC`에만 보이도록 변경(`isCcOwner`, 대소문자 무시). CC2·CCAK·CCG 등에는 숨김.
  기본 매장 바 우측/대시보드 우상단 두 위치 모두 적용. 백엔드 DDL API 권한(`_require_cc_master`)은 기존 그대로(CC 마스터 전체 허용).

### [2026-09-23.09] 대시보드 "기본 매장" 선택 → 새로 여는 화면에 자동 선택 (대리점·admin 전용)
- **파일**: `frontend/src/PrefShopBar.jsx`(신규), `frontend/src/prefShop.js`(신규), `frontend/src/Mdi.jsx`, `frontend/src/App.jsx`, `frontend/src/PageToolbar.jsx`, `frontend/src/mdi.css`, `CLAUDE.md`
- **내용**: 대리점·admin 계정은 화면을 열 때마다 브랜드·매장을 다시 골라야 해서 불편하다는 요청.
  - 메인 대시보드 상단에 크고 굵은 "🏪 기본 매장" 바를 추가. 브랜드·지사·매장 선택은 `PageToolbar`를 그대로 재사용했다(`hideButtons` prop 신규, 기본 false라 기존 화면 영향 없음). 계정 잠금 규칙, 대리점 다본사 브랜드, CC 마스터 `[본사명]` 표시도 그대로 적용된다.
  - `Mdi.jsx`가 업무 화면에 넘기는 `user`를 기본 매장 값(h_id/s_id/b_id/shop_id)으로 덮어쓴 `pageUser`로 교체했다. 약 110개 화면이 filters 초기값을 `user`에서 가져오므로 화면 파일은 수정하지 않았다. 권한 판단은 `ccu_st` 기준이라 영향이 없고, 대시보드 종류 판정·메뉴·날씨는 원본 user를 쓴다.
  - 대상 계정: 대리점(`auth_type=partner`/`ccu_st=P`)과 CC 마스터(`master/date_pw/admin/bixdev`). 매장이 잠긴 `ccu_st` S/U는 제외.
  - 기억 범위는 이번 로그인 동안만(sessionStorage `webcc_prefShop`, username·cc_id 일치 검사). F5 새로고침은 유지되고, 로그아웃·세션만료·서버선택 취소·세션 없음(/me 실패) 시 삭제된다.
  - CC 마스터 버튼(DDL/QR)은 바가 있으면 바 우측으로 옮기고, 없으면 기존처럼 우상단에 둔다. 대시보드 본문은 flex:1 박스로 감싸 바 높이만큼 넘치지 않게 했다.
  - 예외: PosCret·SuserMinorCret·ShopMasterCret·ShopCret는 원래 `user.shop_id`를 무시하므로 브랜드만 자동 선택된다. BmBgBcBdDay 드릴다운은 initParams가 우선한다.
  - CLAUDE.md: 핵심 원칙에 "모든 설명 한국어(사고 과정·서브에이전트 포함)"와 "작업 전 지침·메모리 확인"을 추가하고, §5에 "filters 초기값은 반드시 user에서"를 추가했다.

### [2026-09-23.08] 고객관리 — 파트너(P) 계정에 관리자와 동일한 전체 권한 (엑셀 일괄등록 "권한 없음" 해결)
- **파일**: `backend/master_data/customer_cret_router.py`, `backend/crm/_crm_common.py`, `frontend/src/CustomerCret.jsx`,
  `docs/고객관리_개인정보보호_설계.md`
- **내용**: ccg 계정으로 고객 엑셀 일괄등록 시 "엑셀 등록은 관리자만 가능합니다" 표시. 원인: 원본 열람·편집 권한(`can_unmask`)이
  `ccu_st in ('A','H')`만 허용해 파트너(P)를 막고 있었음(설계서 "파트너 마스킹 유지"). 사용자 규정("admin·partner 계정은 모든 권한")에 따라
  `('A','H','P')`로 확장. 고객 등록 화면 + CRM 공통 헬퍼(360·포인트·외상·쿠폰·방문·문자발송이 공유) 모두 반영 → 파트너도 원본 열람·편집·일괄등록·
  포인트 조정·쿠폰 발행·문자 발송 가능. PB 원본도 엑셀 저장은 `ccu_st in('A','P')` 허용이었음. 설계서 확정 항목도 함께 갱신.

### [2026-09-23.07] 상단 탭 바 — 우측 끝에 전체 닫기(휴지통) 버튼 추가
- **파일**: `frontend/src/Mdi.jsx`, `frontend/src/mdi.css`
- **내용**: 열린 화면 탭 줄 오른쪽 끝에 휴지통 아이콘 버튼 추가 → 누르면 확인창("열린 화면 N개를 모두 닫으시겠습니까? 저장하지 않은 내용은 사라집니다.", ConfirmDialog warning) 후 모든 탭을 닫고 대시보드로 복귀.
  탭이 많아 가로 스크롤돼도 버튼이 밀려나지 않도록 가로 스크롤을 탭 바(`.webcc-tab-bar`)에서 새 탭 목록 영역(`.webcc-tab-list`)으로 옮기고, 버튼은 스크롤 영역 밖에 고정. 열린 탭이 없으면 버튼 숨김.
  아이콘은 PageToolbar 삭제 버튼과 같은 모양. 색상은 기본 빨강(#ef4444), 마우스 올리면 진한 빨강(#dc2626) + 연한 빨강 배경.

### [2026-09-23.06] 로그인 화면 — 상단 로고를 파비콘 이미지로 교체
- **파일**: `frontend/src/Login.jsx`
- **내용**: 상단 "CC" 로고(파랑→초록 그라데이션 박스 + 고정폭 글꼴 대문자)를 `public/favicon.ico` 이미지로 교체(`<img src="/webcc/favicon.ico?v=2">`, index.html 파비콘 링크와 같은 주소라 캐시 공유).
  브라우저 탭 아이콘과 로그인 로고가 같은 모양이 되고, 파비콘을 바꾸면 로그인 로고도 같이 바뀜. 그림자는 투명 모서리를 따라가도록 `drop-shadow` 사용. 모바일은 40px.

### [2026-09-23.05] 로그인 화면 — 어두운 테마 → 밝은 테마
- **파일**: `frontend/src/Login.jsx`
- **내용**: 사용자 요청(화면이 너무 어둡다)으로 배경을 짙은 남색(#131a2b)에서 흰색에 가까운 #f5f7fb 로 변경.
  흰 바탕에 어두운 카드만 남으면 어색해 로그인 카드·입력박스·체크박스·글자색·비밀번호 변경 창·오류/완료 메시지·모바일 앱 설치 배너도 밝은 톤으로 함께 맞춤.
  브랜드 색(파란 LOGIN 버튼, CC 로고, 초록 포인트)은 유지. 초록 글자는 흰 바탕 가독성 위해 #00c896 → #00b386 로 약간 진하게.

### [2026-09-23.04] 상품 엑셀 등록 — 양식 다운로드 매장코드에 상단 선택 매장 채움
- **파일**: `frontend/src/GoodsExcelCret.jsx`
- **내용**: 양식 예시행(2·3행)의 매장코드가 고정값('ALL'/'001')이던 것을 상단에서 선택한 매장으로 채움. 전체 선택 시 'ALL'(본사상품).
  입력안내 시트 예시 칸도 같은 값. 고객 일괄등록 양식([2026-09-23.02])과 동일하게 맞춤.

### [2026-09-23.03] 유통형 상품 신규 등록 — 화면보임(gd_dp_yn) 기본값 N → Y (전 경로 통일)
- **파일**: `frontend/src/goodsRetailDefaults.js`, `frontend/src/GoodsRetailCretDialog.jsx`, `mobile-frontend/src/GoodsRetailCretMobile.jsx`,
  `backend/master_data/goods_excel_cret_db.py`
- **내용**: 사용자 요청으로 유통형도 신규 상품의 화면보임을 기본 **Y**로 변경 ([2026-07-30.02]의 N 기본값을 되돌림).
  - PC 공용 기본값 `buildRetailNewRow`(간편등록 창이 사용) · 모바일 `buildNewItem` → `gd_dp_yn: 'Y'`.
  - 엑셀 일괄 등록: 브랜드 업종이 RETAIL이면 `GD_DP_YN`을 N으로 낮추던 분기 삭제 → 외식·유통 모두 Y.
    분기 전용이던 `fetch_bsn_type`(SUBSIDIARY 업종 조회)와 `_apply_defaults`의 `bsn_type` 인자도 함께 삭제. 시트에 값이 있으면 그 값이 우선하는 건 그대로.
  - 이미 등록된 상품의 값은 바꾸지 않음 (신규 등록 기본값만 변경).

### [2026-09-23.02] 고객관리 일괄등록 — 최종방문일 추가, 기본/추가 컬럼 선택, 양식에 선택 매장 채움
- **파일**: `frontend/src/CustomerCret.jsx`, `backend/master_data/customer_cret_db.py`
- **내용**:
  - **최종방문일**(customer.CS_VST_DT, datetime) 기본 컬럼 추가. 신규 INSERT 에만 반영(`NULLIF(?, '')` → 비우면 NULL, 등록일로 채우지 않음).
    엑셀 머리글 별칭: 최종방문일/최종방문일자/최근방문일/마지막방문일/마지막방문(고객 목록 그리드 헤더).
  - 상품엑셀등록(GoodsExcelCret)처럼 **기본 컬럼 + 추가 컬럼(클릭 선택)** 구조로 변경. 기념연도·기념월일·e메일·전화2·우편번호·주소·
    세부주소·특기사항·memo·적립없음·가입일자는 기본 양식에서 빼고 추가 컬럼으로 이동. 추가 컬럼은 원래 순서 자리에 끼워짐.
    입력 전엔 컬럼 선택 패널+파일 끌어놓기, 입력 후엔 그리드 위 한 줄 칩으로 토글. 엑셀에 추가 컬럼이 있으면 자동으로 켜짐.
    값이 들어 있는 추가 컬럼은 끌 수 없게 막음(숨긴 채 저장되는 것 방지). [초기화] 버튼 추가(기존엔 저장 외에 행을 비울 방법 없었음).
  - 양식 다운로드: 머리글 `가입매장` → `가입매장ID`, 예시행에 **상단 선택 매장** 채움(전체면 빈칸 — 기존엔 가짜 '001'). 비워두면 업로드 시
    선택 매장으로 채워지는 기존 동작을 양식 메모·입력안내 시트에 안내. 머리글 색상(필수 빨강)·메모·입력안내 시트는 상품 양식과 동일 형식.
  - 날짜 파싱(`normalizeDate`)에 실재 날짜 검증 추가 — 2026-13-45 같은 값이 그대로 가면 SQL 변환 오류로 1,000건 청크 전체가 실패.

### [2026-09-23.01] 유통형 상품 간편등록 — [화면 보임] 체크 추가 (기본 체크)
- **파일**: `frontend/src/GoodsRetailCretDialog.jsx`, `frontend/src/goodsRetailDefaults.js`, `backend/master_data/goods_cret_db.py`
- **내용**:
  - 간편등록 창 하단 '사용' 줄에 `화면 보임`(goods.gd_dp_yn) 체크박스 추가. 신규 등록은 **기본 체크(Y)** 로 저장
    (유통형 공용 기본값 `buildRetailNewRow` 는 N 그대로 두고 창에서 덮어씀. 모바일 유통형 등록은 여전히 N).
  - 수정 모드: 바뀐 항목(TRACKED)에 포함 — 체크를 바꿨을 때만 `_chg` 로 전송, 확인창에 `화면보임 보임 → 안 보임` 식으로 표시.
  - 바코드 조회 API(`fetch_goods_by_barcode`)에 `gd_dp_yn` 컬럼 추가 — 없으면 목록에 없는 기존 상품을 불러올 때 체크가 항상 꺼져 보임.
    (백엔드 배포 전에는 목록에 없는 상품이 '안 보임'으로 표시되지만, 손대지 않으면 저장 대상이 아니라 값이 바뀌지 않음)

## 2026-09-22

### [2026-09-22.10] 프린터상품 등록 — 저장/삭제 시 "저장 오류: [object Object]" 수정
- **파일**: `frontend/src/PrinterGdCret.jsx`, `frontend/src/fetchUtils.js`
- **내용**:
  - 원인: 저장·삭제가 `apiFetch(url, {payload}, {method:'POST'})` 형태로 호출해 payload가 2번째 인자(params = 쿼리스트링)로 들어감.
    `rows` 배열이 URL에 `[object Object]` 로 붙고 body가 비어, FastAPI `SaveRequest` 검증 실패(422) → 저장이 한 번도 실행되지 않음.
    DB에는 아무것도 기록되지 않았음(요청이 라우터 함수에 도달하기 전 거부).
  - 수정: `apiFetch(url, null, { method:'POST', body: JSON.stringify(payload) })` 로 변경 (저장·삭제 둘 다).
  - 공통 `apiFetchRaw`: 422의 `detail`이 배열(객체)이면 `loc: msg` 문자열로 풀어 표시 — 다른 화면에서도 "[object Object]" 대신 원인이 보이게.
  - 같은 호출 형태의 BbsCret/PrsSorderCret/StockBookUserCret 는 스칼라 값만 보내는 경우라 해당 없음.

### [2026-09-22.09] 손익 추이 리포트 — 주요 비율(원가율 등) 표시
- **파일**: `frontend/src/ExpensePnlTrend.jsx`
- **내용**: 타이틀 아래 비율 줄 추가 — **원가율** · 기준월 금액 큰 판관비 분류 3개 비율(예: 인건비·임차·관리비·수도광열비) ·
  **판관비율** · **영업이익률** (· 영업외가 있으면 경상이익률). 칸마다 금액과 **전월 대비 %p**, 비용률은 오르면 빨강 ▲ / 이익률은
  오르면 초록 ▲ (색만으로 구분하지 않게 ▲▼ 병기). 칸 스타일은 analysis 리포트 KPI 카드 규칙(상단 색 막대 = 분류 색) 준수.
  '매출 1만원의 행방' 목록에도 원 옆에 % 표시. 가짜 데이터 하네스 캡처로 화면 확인.

### [2026-09-22.08] 손익 추이 리포트 신설 (워터폴 · 매출 1만원의 행방 · 6개월 금액/비율 추세)
- **파일**: `frontend/src/ExpensePnlTrend.jsx`(신규), `frontend/src/Mdi.jsx`, `db_scripts/menu_expense.sql`,
  `외부적용/db스키마/menu_cc.sql`
- **내용**:
  - 목적: 표 형식 [매장 손익계산서]는 숫자 대조·엑셀용으로 두고, 흐름·추세를 한눈에 보는 그림 리포트를 별도로 둠(사용자 제안).
    백엔드 변경 없이 같은 API(`/api/expense-pnl-rtv/pnl`, 6개월 + 전년 동월) 사용. 부가세 포함/공급가 기준 전환 동일.
  - 구성: ① 워터폴 — 매출 → 매출원가(분류) → 매출총이익 → 판관비(분류별) → 영업이익 (→ 영업외 → 경상이익), 적자는 0 아래로.
    ② 매출 1만원의 행방 — 남는 돈·분류별 원 단위 100% 막대 + 목록, 지난달·작년 같은 달의 1만원당 남은 돈 비교.
    ③ 6개월 매출·영업이익(금액) ④ 6개월 영업이익률·상위 3개 비용 분류 비율(%).
  - 차트 규칙(dataviz 스킬): 금액과 비율은 눈금이 달라 **차트를 나눔**(이중 축 금지). 분류 색은 분류 순서로 고정(금액 순위 무관),
    8번째 분류부터 '기타'. 기본 팔레트 흰 배경 검증 통과(청록·노랑·분홍은 대비 3:1 미만 → 값·이름 글자 병기).
    막대 ≤24px·라운드 4px, 선 2px, 격자 실선. 값 표기는 축과 같은 만원(쉼표)으로 통일.
  - 메뉴: `m_expense_pnl_trend` '손익 추이 리포트' 725. 사용자가 `menu_cc.sql` 묶음을 내역 0 / 손익계산서 1 / 계정 2 로 바꾼 것에 맞춰
    추이 리포트도 1(손익계산서와 한 묶음). `menu_expense.sql` 도 같은 묶음 + 이미 등록된 행의 묶음 보정 UPDATE.
  - 검증: 가짜 데이터 하네스를 scratchpad 에서 esbuild 번들 → 헤드리스 Chrome 캡처로 흑자·적자 두 경우 화면 확인(겹침·잘림 없음).
    운영 DB·실제 로그인 화면 미확인.

### [2026-09-22.07] 기본마스터 손익 구분 — 이미 복사해 둔 브랜드·매장 분류까지 채우기
- **파일**: `db_scripts/expense_master_init.sql`
- **내용**: 기본마스터 분류 INSERT 에는 이미 손익 구분(매입=C, 입금=X, 나머지=S)이 있었으나, 손익 구분이 생기기 전에
  [기본마스터 불러오기]로 복사한 브랜드 공통·매장 전용 분류는 비어 있어 '자동'(지출=판관비) 처리 → '매입'이 매출원가가
  아닌 판관비로 잡히는 문제. 채우기 UPDATE 범위를 원본(ALL/ALL/ALL)에서 **STD01~STD08 코드 전체(비어 있는 것만)**로 확대.
  STD 코드는 webCC 기본마스터 복사로만 생겨 PB 분류는 해당 없음, 화면에서 지정한 값은 유지. 확인용 쿼리에 손익 구분·미지정 분류 목록 추가.

### [2026-09-22.06] 모바일 입출금 등록 폼 배치 정리
- **파일**: `mobile-frontend/src/ExpenseEntryCretMobile.jsx`
- **내용**:
  - 순서: 날짜 / 계정 / **내역**(계정 바로 다음) / [입출금 | 합계 금액] / [공급가액 | 부가세] / [결제수단 | 증빙] 한 줄씩.
  - 결제수단·증빙: 버튼 나열 → ▼ 드롭다운. 입출금: 입력칸 높이의 지출/입금 세그먼트.
  - 공급가액 칸 추가(수정 가능): 공급가액을 고치면 합계는 그대로, 부가세 = 합계 − 공급가액 (PC 와 동일 규칙).
  - 세금계산서·계산서·지출증빙 선택 시 나오는 거래처명·사업자번호도 한 줄 배치. 쓰지 않게 된 칩 스타일 제거.
  - 하단 버튼 [닫기] [저장], 삭제는 수정 시에만 헤더 우측 휴지통 아이콘(삭제 확인 다이얼로그는 그대로).

### [2026-09-22.05] 입출금 내역 등록 입력 방식 개선 (PC·모바일) — 합계 기준·입출금 선택·칸 순서
- **파일**: `frontend/src/ExpenseEntryCret.jsx`, `frontend/src/ExpenseCret.jsx`, `frontend/src/DataGrid.jsx`,
  `mobile-frontend/src/ExpenseEntryCretMobile.jsx`, `backend/expense/expense_entry_cret_db.py`
- **내용**:
  - 비용구분(`epse_st`) 입력 제거 (PC·모바일). 저장값은 기존값 또는 PB 기본 `G`(일반) 유지 — 필요할 때 다시 노출.
  - 금액은 **합계 입력이 기준**: 합계 → 공급가 = 합계 ÷ 1.1(반올림), 부가세 = 합계 − 공급가 (증빙과 무관, 사용자 지시).
    면세는 사용자가 부가세를 0으로 지움. 공급가·부가세를 고치면 **합계는 고정**, 나머지 하나만 맞춰짐.
    모바일은 부가세 칸 항상 표시 + "면세는 부가세를 지우세요" 안내.
  - **입출금을 전표마다 선택**: 계정을 고르면 계정의 기본 입출금으로 채우고, 한 계정 안에서도 입금·지출 자유.
    백엔드는 보낸 `epse_dps_yn`(Y/N)을 그대로 저장, 없으면 계정 기본값. 손익계산서는 전표 입출금 기준으로 부호 처리(기존 로직).
    계정 등록 화면의 계정 칸 이름은 '기본 입출금'.
  - PC 칸 순서: 일자 · 계정 · 분류 · 입출금 · **내역**(메모→내역) · 합계 · 공급가 · 부가세 · 결제 · 증빙 · 거래처명 · 사업자번호 · 등록처 …
    (사용자가 그리드 설정을 저장했다면 저장된 순서가 우선). 모바일도 '메모' → '내역'.
  - 선택하는 칸 표시: DataGrid 에 컬럼 옵션 `selectArrow: true` 추가 — 편집 가능한 select 셀에 ▼ 와 빈 값이면 흐린 '선택'.
    **켠 컬럼만 적용**(다른 화면 영향 없음). 입출금 내역·계정 등록의 select 칸에 적용. 모바일 계정 선택칸도 ▼ 직접 표시.
  - 검증: 가짜 DB 테스트 73건 통과(전표 입출금 선택 4건 추가), esbuild 검사 통과. 운영 DB·브라우저 미실행.

### [2026-09-22.04] 입출금(경상비) → 매장 손익계산서 연동 구조 + PC 매장 손익계산서 화면
- **파일**: `backend/expense/expense_pnl_rtv_db.py`(신규), `backend/expense/expense_pnl_rtv_router.py`(신규),
  `backend/expense/__init__.py`, `backend/expense/expense_cret_db.py`, `frontend/src/ExpensePnlRtv.jsx`(신규),
  `frontend/src/ExpenseCret.jsx`, `frontend/src/ExpenseEntryCret.jsx`, `frontend/src/Mdi.jsx`,
  `mobile-frontend/src/ExpenseEntryCretMobile.jsx`, `db_scripts/menu_expense.sql`, `db_scripts/expense_master_init.sql`,
  `외부적용/db스키마/menu_cc.sql`
- **내용**:
  - 목적: 입력한 경상비가 손익계산서로 이어지는 구조. 기존 구조는 분류가 자유 묶음이라 매출원가/판관비/영업외를
    구분할 수 없었고, 준비금 같은 입금 계정이 손익에 섞일 수 있었음.
  - 손익 구분: **분류(EXPENSE_MINOR) 단위**, 기존 컬럼 `EPSMR_TTL_ST char(1)` 사용(PB 에 코드표만 있고 미사용 —
    사용자 확인, DDL 없음). `C`=매출원가 `S`=판관비 `I`=영업외수익 `E`=영업외비용 `X`=손익 제외.
    비어 있으면 지출→S, 입금→X (다른 본사가 PB 로 만든 기존 분류도 설정 없이 동작). [입출금 계정 등록] 분류 목록에
    '손익 구분' 칸, 계정 목록에 '손익계산서' 칸(읽기 전용) 추가. 기본마스터 분류 8개에 구분 지정(매입=C, 입금=X, 나머지=S)
    + 이전 버전 스크립트를 이미 실행한 경우 비어 있는 구분만 채우는 UPDATE.
  - 매장 손익계산서(`m_expense_pnl_rtv`, 입출금관리 720): 매출액(POS 순매출 `sb_real_amt - sb_dst_amt`, AI 매출비서와
    같은 정의) − 매출원가 = 매출총이익 − 판관비 = 영업이익 + 영업외수익 − 영업외비용 = 경상이익, 손익 제외는 참고 행.
    기준월 포함 6개월 + 전월 대비 + 매출 대비 % + 전년 동월, 분류 소계·계정 상세, 부가세 포함/공급가 기준 전환
    (공급가 = 매출 − `sb_tax_amt`, 경상비는 `epse_amt`). 부호: 비용 항목은 지출+/입금−, 수익·제외 항목은 입금+/지출−.
    귀속월 = 입력 일자(BSN_DT)의 달. 매장 전체(브랜드 합산)·지사 필터 지원.
  - 쿼리: 6개월 구간과 전년 동월 구간 두 번만 읽음(bsn_dt 범위 조건). 경상비는 CTE 로 월·매장·계정 묶은 뒤
    계정·분류를 매장 전용 우선/브랜드 공통 순 OUTER APPLY 로 찾아 월·손익 항목 단위로 재집계(#temp 없음).
  - 매출원가: 사용자 지시로 현재 경상비 '매출원가' 분류만. 입고 등록은 `COGS_PROVIDERS` 에 SORDER 월 합계 함수를
    추가하면 매출원가 한 줄로 들어가도록 연결 지점만 둠(테스트로 동작 확인).
  - 메뉴명: 사용자가 `menu_cc.sql` 을 PB 명칭(입출금관리 / 입출금 내역 등록 / 입출금 계정 등록 / 모바일 입출금 등록)으로
    바꾼 것에 맞춰 `menu_expense.sql`·화면 안내문·모바일 제목 통일. `menu_expense.sql` 은 이전 이름으로 실행된 행의
    이름도 맞춤.
  - 검증: 가짜 DB 테스트 70건 통과(범위·채번·저장 매핑·손익 부호·기본값·구간·전년 동월·원가 연결 지점),
    백엔드 라우트 9개, 새 JSX esbuild 검사 통과. 운영 DB·브라우저 미실행.

### [2026-09-22.03] 경상비관리 신설 - 계정 등록(PC) · 내역 등록(PC) · 경상비 등록(모바일)
- **파일**: `backend/expense/`(신규 패키지: `__init__.py`, `expense_auth.py`, `expense_cret_db.py`,
  `expense_cret_router.py`, `expense_entry_cret_db.py`, `expense_entry_cret_router.py`), `backend/main.py`,
  `frontend/src/ExpenseCret.jsx`(신규), `frontend/src/ExpenseEntryCret.jsx`(신규), `frontend/src/Mdi.jsx`,
  `mobile-frontend/src/ExpenseEntryCretMobile.jsx`(신규), `mobile-frontend/src/App.jsx`,
  `db_scripts/menu_expense.sql`(신규), `db_scripts/expense_master_init.sql`(신규), `외부적용/db스키마/menu_cc.sql`
- **내용**:
  - 목적: 여러 본사에서 경상비 입력 요청(인케이코리아 손익 시뮬레이터 요청 포함). 새 테이블 없이 PB 경비관리
    3테이블(`EXPENSE_MINOR` 분류 / `EXPENSE` 계정 / `EXPENSE_ENTRY` 내역, DDL `외부적용/db스키마/EXPENSE*.sql`) 재사용.
    매장 사장은 POS보다 모바일 입력이 편해 모바일 입력을 주 경로로 둠. CubeStation 연동은 이번 범위 제외.
  - 메뉴: 대분류 `m_eps_mng` '경상비관리'(700, 전체 리프레시 스크립트에서 주석으로 비워 두었던 자리).
    PC `m_expense_entry_cret` 경상비 내역 등록(710) · `m_expense_cret` 경상비 계정 등록(750, 구분선),
    모바일 `m_expense_entry_cret` 경상비 등록(710). **DB 반영은 `db_scripts/menu_expense.sql` 을 직접 실행**.
  - 계정 범위: 매장근무 스케줄(SUSER_WORK_SKD)과 같은 규칙. 매장=전체면 `SHOP_ID='ALL'`(브랜드 공통),
    매장에 사용중 계정이 1건이라도 있으면 그 매장은 자기 계정만 사용. 분류도 같은 규칙
    (PB POS 가 두 테이블을 같은 SHOP_ID 범위로 받아 감).
  - [기본마스터 불러오기]: `H_ID/S_ID/SHOP_ID='ALL'` 행을 현재 범위 신규 행으로 복사, 저장해야 확정.
    **원본 데이터는 `db_scripts/expense_master_init.sql` 을 직접 실행**(분류 8 · 계정 19, 판관비 16항목 + 식자재 구매·기타 경비·기타 입금).
    코드: 기본마스터 STD01~/STD001~, 신규 채번 M0001~/E0001~(브랜드 전체 MAX+1) — 자리수가 달라 겹치지 않음.
  - 코드값 근거: PB CubePos 원본(`H:\CUBE\Export.pbl\cubepos\cpexpense*.pbl`, CC 측 경비 화면 원본은 없음).
    입출금 Y=입금/N=지출(계정에서 복사), 결제 C/D/H/O/P/X(외상 R 은 계좌정보 필수라 제외), 비용구분 G/P/T/R/X/S,
    증빙 B/T/F/A. 저장 검증은 `w_expense_mgmt.ue_save` 그대로(금액·계정 필수, T/F/A 거래처명·사업자번호, T 부가세).
    실반영 = 공급가 + 부가세.
  - POS 충돌 방지: webCC 입력분은 `pos_id='WEBCC'/'MOBILE'`, `eps_no` 9001번부터. POS 업로드
    (`d_upload_cc_expense_entry`)가 전체 PK 로 덮어쓰므로 같은 번호를 쓰면 POS 전표와 충돌. 순번은 매장·일자·9001 이상
    범위만 `UPDLOCK, HOLDLOCK`. webCC 는 자기 행만 수정·삭제, POS 행은 조회만.
  - 삭제: 계정은 내역에서 쓴 적이 있으면 `LIVE_YN='N'`(PB POS 가 변경일 기준 증분 수신이라 물리 삭제 미전달),
    분류는 쓰는 계정이 있으면 거부. 권한: 매장 사용자(ccu_st S/U)는 자기 매장만, 브랜드 공통 저장 불가.
  - 검증: 백엔드 import/라우트 8개 확인, 가짜 DB 로직 테스트 49건 통과, 새 JSX esbuild 번들 검사 통과
    (npm run build 미실행). 운영 DB 로는 실행하지 않음.

### [2026-09-22.02] 프린터상품 등록 - [매장 프린터 가져오기] (매장이 올린 프린터 → 본사 pos_printer)
- **파일**: `backend/master_data/accdt_snapshot_db.py`(신규), `backend/master_data/printer_gd_cret_db.py`,
  `backend/master_data/printer_gd_cret_router.py`, `backend/master_data/pos_cret_db.py`,
  `backend/shop_cfg/shop_cfg_dn_router.py`(주석), `frontend/src/ShopSnapshotImportDialog.jsx`(신규),
  `frontend/src/ShopPrinterImportDialog.jsx`(신규), `frontend/src/ShopPosImportDialog.jsx`,
  `frontend/src/PrinterGdCret.jsx`, `frontend/src/PosCret.jsx`
- **내용**:
  - 목적: 프린터상품(`pos_printer_gd`)은 마스터 수신으로 매장에 내려가 **PPRT_ID 로** 매장 프린터에 붙는다
    (CubeStation `master_sync.py` POS_PRINTER_GD, PK `SHOP_ID+PPRT_ID+PPG_NO`). 본사 프린터 코드가 매장 실제
    코드와 같아야 주문서가 맞게 나가므로, 매장 POS 설정의 프린터 목록을 본사 `pos_printer` 로 옮겨 적는다.
    프린터상품 등록의 프린터 드롭다운은 본사 `pos_printer` 에서 `PPRT_ODR_YN='Y'` 인 것만 읽는다.
  - 안전성: 본사 `pos_printer` 자체는 **마스터 수신 대상이 아니다**(`master_sync.py` TABLES 에 없음, 매장 등록
    수신 항목에도 `dn_pos_printer_gd` 만 있음). 연결 포트·통신 속도까지 옮겨도 매장 설정을 덮지 않는다.
  - 컬럼: `외부적용/db스키마/POS_PRINTER.sql`(사용자 제공) 기준 40개를 명시 목록(`PRINTER_COLS`)으로 옮긴다.
    PK `(H_ID,S_ID,SHOP_ID,PPRT_ID)`, 외래키 없음. 매장 로컬에만 있는 `PPRT_CALL_NB`/`PPRT_CALL_COURT_ID`/
    `PPRT_SVR_YN`/`PPRT_REMAIN_QTY` 는 본사 테이블에 없어 제외. DDL 대조로 누락·초과 0 확인.
    `B_ID` 는 화면 드롭다운이 아니라 본사 `shop` 에서 읽는다. 본사에만 있는 프린터는 지우지 않는다.
  - 미리보기 상태(신규/변경/동일)는 이름만이 아니라 `pprt_nm/pos_id/prt_id/pprt_odr_yn/live_yn` 을 비교한다.
    이름만 보면 주문서 출력 여부가 바뀐 것을 "동일" 로 빼 버려 드롭다운에 계속 안 나온다.
  - **공용화**: 매장 찾기(사업자번호 → 인증 매장 후보 → 매장본 SHOP 의 `shop_cc_id` 로 매장코드 확인) 와
    가져오기 직전 재검증을 `pos_cret_db` 에서 `accdt_snapshot_db`(`resolve_shop_snapshot`,
    `load_checked_snapshot_rows`) 로 옮겨 POS·프린터가 함께 쓴다. POS 쪽 동작·문구는 그대로.
    팝업도 `ShopSnapshotImportDialog`(틀) + `ShopPosImportDialog`/`ShopPrinterImportDialog`(spec 래퍼) 로 나눴다.
    툴바 버튼 스타일(`.pos-import-btn` 인라인)은 `ShopImportButton` 으로 옮겨 두 화면이 공유.
  - 화면: 프린터상품 등록 2열에 [매장 프린터 가져오기]. 가져온 뒤 프린터 드롭다운을 다시 읽는다.
    프린터가 없으면 드롭다운에 "등록된 프린터 없음" 표시.

### [2026-09-22.01] 업체 일러스트(.ai) 카드 디자인 → QR 발행 화면용 SVG 변환 도구
- **파일**: `frontend/tools/ai_to_card_svg.py`(신규)
- **배경**: 업체 본사(BRACIA)가 자체 디자인을 입힌 QR 카드 100장을 의뢰했는데 파일이
  `.ai`(Illustrator) 였다. QR 발행 화면은 배경으로 SVG 만 받는다. 이런 의뢰가 반복될 것이라
  일회성 변환이 아니라 저장소 도구로 만들었다.
- **내용**:
  - `.ai` 는 "PDF 호환 파일"로 저장돼 있으면 속이 PDF 다(이번 파일 `%PDF-1.6`,
    Illustrator 30.8). PyMuPDF 로 열어 **벡터 그대로 SVG 로 변환**, 글꼴로 남은 글자는
    윤곽선으로 바꾼다(`text_as_path=True`) → 인쇄소 글꼴 경고 재발 방지.
  - 좌표를 pt → mm 로 바꾼다(`scale(25.4/72)`). 화면이 mm 기준으로 QR 자리·판 격자를 계산한다.
  - **QR 자리(`id="qr-slot"`, 41×41mm)와 흰 여백 사각형(3mm)을 넣는다.** 업체 디자인에는
    QR 자리 표시가 없고 배경이 **투명**이라, 흰 바탕이 없으면 투명·색 원단에서 QR 이 안 읽힌다.
    흰 원단이면 보이지 않는다.
  - 표준 카드(78×109mm)면 표준 QR 위치(18.5, 49.6)와 도련 2mm 재단선 가이드를 넣는다.
    그 밖의 크기는 디자인이 비어 있는 가장 큰 가로띠 가운데에 둔다. `--slot x,y` 로 직접 지정 가능.
  - **QR 자리에 디자인이 겹치면 알려주고 종료코드 1.** 카드 밖으로 나가면 오류.
  - 아트보드 전체를 자르는 `clipPath` 와 Inkscape 전용 속성을 제거한다. 판에 70장 반복되면
    `clip_1` 같은 id 가 70번 겹치기 때문이다. 결과 SVG 의 id 는 `qr-slot` 하나뿐.
- **BRACIA 파일 분석**: 78×109mm(저희 규격 그대로), 글꼴 0개(이미 윤곽선), 사진 0개, 벡터 53개,
  단색 #231F20. 문구 끝 y 41.82mm ~ 로고 시작 y 98.28mm 가 비어 있고 그 가운데가
  **(39.0, 70.05)mm** — 기본 디자인 QR 중심 (39.0, 70.1)과 0.05mm 차이라 표준 위치를 그대로 썼다.
  결과: `H:\download\bracia_order_QR_card.svg` (91.7KB).
- **검증**: 변환한 SVG 를 발행 화면 로직(`analyzeBg`)에 넣어 **경고 없이 통과**
  (재단 74×105/도련 2·QR 자리 41mm·10열×7행 70장). 100장 발행 → **2판(70+30)**,
  판 SVG 를 XML 파싱해 **좌표 오류 0건·간격 6.000mm·판 안쪽**, 판에서 뽑은 QR **100/100 디코드**.
  ZIP 9.58MB(판1 6.7MB — 업체 로고·문구 패스가 기본 디자인보다 무거움).
- **확인 필요(인쇄소)**:
  - 디자인이 **흰색·투명 배경**이라 판 위에서 카드 경계가 안 보인다. 칼선을 격자 정보로
    잡는지, [재단선 점선 표시]를 켜 달라는지 확인.
  - 원단이 흰색인지 투명인지. 투명이면 흰 잉크 밑칠 여부.

## 2026-09-18

### [2026-09-18.07] 세트상품 등록 — 즐겨찾기로 불러온 추가금액 상품의 "추가금 적용" 플래그 미설정 수정
- **파일**: `frontend/src/GoodsAddFctCret.jsx`, `backend/master_data/goods_add_fct_cret_db.py`
- **증상**: 즐겨찾기 [적용]으로 추가금액이 있는 구성품을 불러와 저장해도 `GDS_UC_REAPL_YN` 이 'N' 그대로.
  CubeStation 포스는 이 값이 'Y' 일 때만 구성품 추가금을 받으므로(`cd_pos_order_router.py`)
  **추가금 없이 판매되는 문제**.
- **원인**: PB `w_goods_add_fct_cret` 는 구성(dw_1_1)·즐겨찾기(dw_1_bookmark) 두 그리드 모두
  `ue_autodata` 에서 `gds_uc <> 0 → gds_uc_reapl_yn='Y'`, `gds_bs_sub_qty <> 0 → gds_bs_sub_yn='Y'` 를
  자동 설정한다(두 DataWindow 모두 이 컬럼은 visible=0). webCC 는 구성 그리드에만 규칙이 있고
  즐겨찾기 그리드엔 빠져 있어, 즐겨찾기에 금액을 넣으면 플래그가 'N' 으로 저장됨 →
  [적용]이 그 'N' 을 그대로 복사.
- **수정**:
  - 프론트: PB 규칙을 공용 `autoFlags()` 로 빼서 구성·즐겨찾기 그리드에 모두 적용.
    즐겨찾기 [적용] 시 플래그를 복사하지 않고 금액·수량에서 다시 결정(이미 잘못 저장된 즐겨찾기 대비).
    기준을 `> 0` 에서 PB 와 같은 `≠ 0` 으로 변경(음수 추가금 = 할인 옵션도 'Y').
  - 백엔드: `_uc_reapl_yn()` 헬퍼로 구성 저장·즐겨찾기 저장·즐겨찾기 적용 API 모두 클라이언트 값 대신
    금액으로 결정. 숨은 컬럼이라 서버에서 강제해도 사용자 의도를 바꾸는 일이 없다.
- **기존 데이터**: 이미 'N' 으로 저장된 구성은 다시 저장해야 고쳐진다. 점검용 SQL 은 사용자에게 안내.

### [2026-09-18.06] 사용자 매뉴얼 v1.6 → v1.7 — 변경 이력 반영
- **파일**: `docs/manual/index.html`
- **내용**: 오늘 매뉴얼·화면을 고쳤는데 「16. 변경 이력」은 v1.6(2026-09-08)에 머물러 있었다.
  - 16장에 **v1.7(2026-09-18) 블록**을 v1.6 위에 추가: 1.3 좌측 메뉴 맨 아래 [매뉴얼] 링크([2026-09-18.05]),
    8.15 할인쿠폰 등록 [입력 방식]/[엑셀 방식] 분리([2026-09-18.04]) + 발행·사용 현황 권종 목록·사용률 정리([2026-09-18.02]).
  - 1.3 화면 구성 표에 **매뉴얼** 행 추가(사이드바 맨 아래, 새 창, 접으면 아이콘만).
  - 사이드바 버전 v1.6 → v1.7, 하단 최종 업데이트 2026-09-08 → 2026-09-18.
- **검증**: HTML 태그 균형 오류 0, 목차·본문 앵커 불일치 0, 중복 id 0.

### [2026-09-18.05] 좌측 메뉴 하단에 사용자 매뉴얼 링크 추가
- **파일**: `frontend/src/Mdi.jsx`, `frontend/src/mdi.css`
- **내용**: 사이드바 메뉴 목록 아래에 **[매뉴얼]** 링크를 고정했다(`https://www.cube-tech.co.kr/manual/webcc`,
  새 창). 메뉴 목록과 따로 두어(`sidebar-footer`, flex-shrink:0) 메뉴가 길어 스크롤돼도 항상 보인다.
  대분류 메뉴와 같은 모양(`menu-parent`)이고, 사이드바를 접으면 책 아이콘만 표시된다.

### [2026-09-18.04] 할인쿠폰 등록 — 매뉴얼에 [입력 방식] 추가 + 화면 안내문구 바로잡기
- **파일**: `docs/manual/index.html`(8.15 할인쿠폰 등록), `frontend/src/GiftCouponCret.jsx`
- **매뉴얼**: ② 쿠폰 등록을 엑셀 전용 설명에서 **등록 방식 2가지**로 다시 썼다.
  - 방식 비교표(입력 방식=순차 번호 / 엑셀 방식=난수·엑셀 목록) + **②-1 입력 방식**(고정 번호 + 일련번호
    시작~끝 + 금액 + 사용기간(선택), 단계별 절차, 일련번호 자릿수 규칙 예시표, 카드자릿수 확인 경고,
    20자리·20,000장 제한, 권종별 “만들기 → 저장” 반복) + **②-2 엑셀 방식**(기존 내용 이동) +
    **②-3 공통**(쿠폰번호 공백·하이픈 자동 제거, 중복 번호 처리, 목록 직접 수정).
  - 오늘 화면 변경과 어긋난 부분 정정: ③ 의 “상단 요약 카드(발행/사용/미사용/사용률/기간만료)” 설명을
    권종 목록 + 합계줄 사용률 설명으로 교체([2026-09-18.02] KPI 제거 반영).
    ① 의 권종 이름 예시 “10,000원 → 1만원권” → 실제 화면 값 “할인쿠폰 10,000원”.
- **화면 안내문구 수정**: 목록이 있을 때 입력 방식 영역의 안내가 “다른 번호 범위를 만들려면
  [목록 비우기] 후 다시 입력하세요”였는데, 그대로 따르면 **저장하지 않은 목록을 날린다**(만원권 500장
  만들고 → 비우기 → 오천원권 입력). 실제로는 [저장]하면 저장된 번호가 목록에서 빠지고 목록이 비면
  범위 입력칸이 자동으로 다시 나타나므로 “다른 번호 범위는 [저장]하면 입력칸이 다시 나타납니다”로 바꿨다.
  매뉴얼에도 [목록 비우기]는 미저장 목록을 지운다는 경고를 넣었다.

### [2026-09-18.03] 공통 — 툴바 2열 좁은 화면 줄바꿈 + DataGrid 합계줄 직접 지정(footerValue)
- **파일**: `frontend/src/page-common.css`, `frontend/src/DataGrid.jsx`
- **툴바 (page-common.css)**: POS 해상도(약 1,000px)에서 툴바 2열 조건의 한글 라벨이
  "발/행/묶/음" 처럼 한 글자씩 세로로 쪼개지고 오른쪽 입력이 잘리던 문제.
  - 원인: `.toolbar-extra` 가 `display:flex` 인데 `flex-wrap` 이 없어, 넘치면 줄바꿈 대신 항목이
    줄어든다. 한글은 글자마다 줄을 끊을 수 있어 라벨이 1글자 폭까지 찌그러진다.
    (바깥 `.toolbar-left` 는 이미 `flex-wrap:wrap` 인데 안쪽만 빠져 있었다.)
  - 수정: `.toolbar-extra` 에 `flex-wrap:wrap` + 세로 간격 `gap: 6px 12px`,
    `.filter-label` 과 `.toolbar-radio-group label` 에 `white-space:nowrap`.
  - 영향: `toolbar-dates-below` 화면 51개 중 2열에 라벨을 쓰는 **34개**. 넓은 화면에서는 한 줄에
    다 들어가므로 달라지는 것이 없고, 좁을 때만 다음 줄로 넘어간다. 모바일은 이 CSS 를 공유하지 않음.
  - 한계: 라벨과 입력이 **형제 요소로 떨어져 있는** 화면(`<span className="filter-label">X</span><select/>`,
    73곳)은 줄이 넘어가는 위치에 따라 라벨만 윗줄 끝에 남을 수 있다(글자 쪼개짐보다는 낫다).
    신경 쓰이는 화면은 라벨+입력을 nowrap 묶음으로 감싸면 된다(할인쿠폰 등록의 `TB_GROUP` 참고).
- **DataGrid footerValue**: 열 정의에 `footerValue: (totals, liveCount) => 표시값` 을 주면 합계줄에
  그 값을 그대로 쓴다(화면·엑셀 내보내기 모두). 비율처럼 **합산·단순평균이 틀리는 열**용.
  예) 사용률 = 사용 합계 ÷ 발행 합계. 행별 % 를 더하거나(`type:'num'`) 평균 내면(`footerType:'avg'`)
  1,000장 중 50% + 10장 중 0% 가 각각 50%·25% 로 나오지만 정답은 49.5%.
  지정하지 않은 열은 종전과 동일하게 동작한다.

### [2026-09-18.02] 할인쿠폰 등록 — 발행·사용 현황 KPI 제거, 권종 요약에 사용률 추가
- **파일**: `frontend/src/GiftCouponCret.jsx`
- **KPI 카드 제거**(운영 요청): 발행·사용·미사용·금액이 바로 아래 권종별 요약 그리드(합계줄)와
  같은 값이라 중복. POS 처럼 세로가 짧은 화면에서 상세 목록 자리를 빼앗던 것도 해소.
  사라진 값 중 **사용률**은 요약 그리드로 옮겼고, **기간만료 건수**는 KPI 에만 있던 값이라 지금은 표시하지 않는다.
- **권종별 요약에 사용률 열**: 미사용 수량 뒤. 행은 권종별 `사용 ÷ 발행`, 합계줄은 전체
  `사용 합계 ÷ 발행 합계`(DataGrid `footerValue`, [2026-09-18.03]). 표시는 `fmtPct`(소수 1자리).
- **요약 그리드 높이 — 최소 1행 보장**: 앞선 수정([2026-09-18.01])에서 행 수에 맞춰 줄였더니
  가로 스크롤바가 1행을 가렸다. 이 그리드는 열이 POS 폭보다 넓어 가로 스크롤바가 항상 생기는데,
  그 두께를 12px 로 잡은 게 원인(전역 스크롤바 스타일이 없어 Windows 기본 최대 17px).
  머릿줄 36 + 행 29×n + 스크롤바 17 + 합계줄 38 + 여유 8 → 1행 128px(실측 필요 약 117px), 최대 3행 186px.
- 안 쓰게 된 `fmtW` import 제거, `fmtPct` 추가.

### [2026-09-18.01] 할인쿠폰 등록 — POS 해상도(약 1,000×650)에서 화면 깨짐 수정
- **파일**: `frontend/src/GiftCouponCret.jsx`
- **증상**: POS 에서 발행·사용 현황 탭을 열면 ① 툴바 2열의 "권종/발행묶음/등록일" 라벨이
  한 글자씩 세로로 쪼개지고 날짜 선택이 오른쪽으로 잘림 ② 상세 목록이 합계 줄만 남고 안 보임.
- **원인**:
  - ① 공용 `.toolbar-extra` 가 `display:flex` 인데 `flex-wrap` 이 없고 `.filter-label` 에
    `white-space:nowrap` 이 없다. 넘치면 줄바꿈 대신 항목이 줄어드는데, 한글은 글자 단위로
    끊을 수 있어 라벨이 1글자 폭까지 찌그러진다.
  - ② 세로 공간을 KPI + 권종별 요약(고정 150px) + 버튼줄이 다 먹어 상세 그리드가 0에 가까워짐.
- **수정**(이 화면 한정, 공용 CSS 는 건드리지 않음):
  - 툴바 2열 children 을 `TB_ROW`(flex-wrap) 로 감싸고 라벨+입력을 `TB_GROUP`(nowrap) 묶음으로
    만들어 **묶음 사이에서만** 줄이 넘어가게 했다. 셀렉트 폭도 170→150, 190→170 으로 줄임.
  - 탭3 을 `overflowY:auto` 로 바꿔 작은 화면에서는 탭 전체가 세로 스크롤. 각 영역은
    `flexShrink:0`, 상세 목록만 `flex:1 1 0; minHeight:300` 으로 최소 높이 보장.
  - 권종별 요약 높이를 고정 150px → 행 수 기준(1행 109px, 최대 3행 167px, 넘으면 요약 안에서 스크롤).
- **공용 CSS 원인**: 같은 문제가 2열에 라벨을 쓰는 34개 화면에도 있어 [2026-09-18.03] 에서 공용으로 수정함.

### [2026-09-15.11] 실시간 테이블 현황 — 좁은 칸도 큰 칸과 같은 구성으로
- **파일**: `frontend/src/RtSalesMix.jsx`
- **내용**: 칸이 작으면 가운데 요약(이름·경과·금액·첫 상품 외 N)으로 떨어지던 것을 없애고,
  자리가 차 있으면 **크기와 상관없이 같은 구성**(머리줄 이름·금액 + 시각/경과 + 주문 줄)으로 그린다.
  칸마다 모양이 달라 눈이 두 번 적응해야 했다(사용자 지적).
  대신 낮거나 좁은 칸은 여백과 글자만 조인다 — 머리 글자 13→12, 주문 11→10, 여백 축소,
  폭이 130 미만이면 인원 배지와 주문 시각을 접고 경과만 남긴다.
  요약형은 이름과 금액이 한 줄에 못 들어가는 폭(96px 미만), 원형 칸, 빈자리에만 쓴다.
  주문 줄이 칸을 넘치면 잘리고 전체는 마우스를 올리면 보인다.

### [2026-09-15.10] 실시간 테이블 현황 — 칸 안에 주문 내역 펼치기, 우측 상세 제거
- **파일**: `frontend/src/RtSalesMix.jsx`, `mobile-frontend/src/RtSalesMixMobile.jsx`
- **내용**:
  - **주문 상품 문자열을 풀어서 보여준다**. `STB_ODR_GD_NM` 은 `상품명@수량` 을 `@@` 로 이은
    값인데(CubeStation `tablet_order_db._build_stb_gd_list`, PB `sf_bsn_gd_list` 와 같은 형식)
    그대로 찍어서 `5500 찬스반찬@1@@8000 찬스반찬@2` 처럼 보이고 있었다. `parseOrders` 로 갈라
    상품명은 왼쪽, 수량은 오른쪽에 붙여 매장 계산대(cdpos) 화면과 같은 모양으로 줄을 만든다.
  - **칸이 넉넉하면 계산대 화면처럼 그린다**. 머리줄(테이블명·인원·금액) + 첫 주문 시각과 경과
    `22:17 [0:28]` + 주문 줄 목록. 좁은 칸은 기존대로 가운데 요약만(첫 상품 + 외 N).
  - **오른쪽 상세 패널을 없앴다**(사용자 지시). 칸 안에 이미 다 보여 누를 이유가 없어졌다.
    보드가 카드 전체 폭을 쓰게 되어 축소율이 올라가고 글씨도 함께 커진다.
    좌석 선택 상태(`sel`)와 클릭 핸들러도 같이 걷어냈다.
  - **글씨가 작아 안 보이던 문제**는 축소율을 글자에 그대로 곱하던 것이 원인이었다.
    `f(px) = max(px, px × scale)` 로 바꿔 기준 크기 아래로는 줄지 않게 하고, 기준값도 키웠다
    (이름 13→14 계열, 금액 11→13, 상태·인원 10→11).
  - 모바일 목록도 같은 파서로 주문을 줄 단위로 펼친다. 최신 차수(`STB_ODR_ADD_GD_NM`)는
    전체 목록에 이미 포함돼 중복이라 표시하지 않는다.

### [2026-09-15.09] 설정 배포 종류에서 STABLE 을 뺀 이유를 코드에 명시
- **파일**: `backend/shop_cfg/cfg_store.py`
- **내용**:
  - `KIND_ORDER` 에 STABLE(테이블/좌석, `stable` + `stable_minor`)이 없는 것은 의도인데
    근거가 어디에도 없어, 재해복구 백업의 9종에 맞춘다며 되살릴 여지가 있었다.
    `POS_GOODS_MINOR` 제외 주석 옆에 이유를 함께 적었다.
  - 근거①(주): `stable` / `stable_minor` 는 이미 **매장 마스터 수신 항목**이라 본사에서
    매장으로 내려간다. 설정 배포까지 끼면 같은 테이블을 두 경로가 서로 덮는다
    — `POS_GOODS_MINOR` 를 뺀 것과 같은 이유.
  - 근거②: 순수 마스터도 아니다. 매장 POS 가 5분마다 좌석 현황을 덮어쓰고
    (`business/rt_sales_mix_db.py:359`), 같은 행에 `STB_USE_YN`/`STB_CRG_YN`/`BSN_NO`/
    `BSN_DT` 등 영업 중 값이 들어 있다(`외부적용/db스키마/stable.sql`).
    매장 복원은 DELETE 후 INSERT 라 내려보내면 영업 중인 좌석 상태까지 날아간다.
  - STABLE 은 재해복구 백업(`CUBECENTER.SHOP_CFG_SNAPSHOT`, 9종) 쪽에만 있는 종류이고
    설정 배포(`CUBE_ACCDT` 판, 8종)와는 무관하다. `UP_KINDS = set(DN_KINDS)` 라
    올리는 것도 이미 거부된다 — 코드 변경 없이 주석만 추가.

### [2026-09-15.08] 매장 선택 - 매장이 올린 설정의 소속으로도 찾도록 (인증DB 원본은 불변)
- **파일**: `backend/shop_cfg/cfg_accdt_db.py`, `backend/shop_cfg/cfg_store.py`,
  `backend/shop_cfg/shop_cfg_dn_router.py`, `frontend/src/ShopCfgShopDialog.jsx`
- **내용**:
  - `[2026-09-15.07]` 의 근본 원인 해결. 인증DB `SHOP.H_ID/S_ID/SHOP_CC_ID` 가 NULL 인 매장은
    본사 계정 조회에서 영구히 빠진다.
  - **인증 발급 코드(H:\accdt) 확인 결과, NULL 이 정상 상태였다.** 그 3개 컬럼은 "매장 소속" 이
    아니라 **ASP 자동등록의 결과** 를 담는 자리다. 인증 INSERT 에는 컬럼 자체가 없고
    (`auth_list.php` INSERT shop), `shop_asp_yn='Y'` 로 ASP 등록에 성공했을 때만
    Phase C 가 `UPDATE shop SET h_id, s_id, shop_cc_id, shop_asp_cret_dt` 로 채운다.
    코엑스점은 `SHOP_ASP_YN='N'` 이라 애초에 그 경로를 안 탔다.
  - ⚠ **처음 만든 "업로드 시 인증DB 채우기" 는 폐기**. `auth_detail.php` 가 `shop_cc_id` 로
    "이미 ASP 등록됨" 을 판정한다(`:168` 등록 거부, `:664` `$asp_done` 으로 등록 UI 제거).
    우리가 매장 로컬 값으로 채우면 실제로는 ASP 미등록인 매장의 등록 경로가 막힌다.
  - 대신 **우리 테이블인 매장본 스냅샷**(`SHOP_CFG_SNAPSHOT`, `SRC_ST='SHOP'`, `BACKUP_KIND='SHOP'`)
    의 소속으로 찾는다. `_SNAP_JOIN` / `_HQ_SCOPE_SQL` 신설 -
    `(s.H_ID = ? OR (인증DB 가 비었고 AND snap.H_ID = ?))`. PK 로 조인해 인덱스 seek.
    `assert_shop_allowed` 도 같은 규칙으로 맞춰 "목록엔 보이는데 저장이 막히는" 어긋남을 막았다.
  - 업로드 시 스냅샷에 적는 참조값(`H_ID`/`S_ID`)도 인증 등록이 비어 있으면 본문의 로컬 `shop` 행
    값을 쓰도록 변경(`_owner_from_shop_payload`). 이게 채워져야 위 조인이 작동한다.
  - `count_unassigned` 도 "인증DB·스냅샷 **둘 다** 비어 아직 소속을 알 수 없는" 건수만 세도록 수정.
    안내 문구도 "등록 누락" 이 아니라 "중앙 매출연동 없이 인증받아 아직 소속을 알 수 없음 /
    매장이 영업을 시작하면 자동으로 보임" 으로 교체.
  - `cfg_store.save_kind` 가 **내용이 같으면 UPDATE 를 통째로 건너뛰어** 설정이 안정된 매장은
    참조값이 영영 안 채워지는 구멍이 있었다. `_fill_blank_meta()` 신설 - unchanged 분기에서도
    비어 있는 `H_ID`/`S_ID` 만 메운다(값이 있으면 불변).
  - **적용 범위 = 앞으로 설치할 매장** (사용자 결정). 기존 매장 소급 보정은 만들지 않는다.
    CubeStation 이 자체 변경 감지(`SRC_MAX_DT`)로 업로드를 생략하면 서버가 끼어들 자리가 없고,
    이미 쌓인 스냅샷 행은 `H_ID` 가 NULL 이다.
    → **운영 대응**: 안 보인다는 문의가 오면 매장에 CubeStation 설정을 하나 바꾸라고 안내한다.
      본문이 달라지면 업로드가 일어나고 참조값이 채워진다.
  - 인증DB `SHOP` 은 어떤 경로로도 건드리지 않는다.

### [2026-09-15.07] 매장 선택 팝업 - "소속 본사 미등록이라 안 보임" 을 구분해 안내
- **파일**: `backend/shop_cfg/cfg_accdt_db.py`, `backend/shop_cfg/shop_cfg_cret_router.py`,
  `frontend/src/ShopCfgShopDialog.jsx`
- **내용**:
  - 증상: 매장 POS 설정 > 매장 선택에서 사업자번호(4148503974, 인크커피 스타필드 코엑스점)를 넣어도 0건.
    원인은 인증DB `CUBE_ACCDT.dbo.SHOP` 의 `H_ID`/`S_ID` 가 **NULL** 이라 본사 계정 범위 조건
    (`fetch_shop_list` 의 `s.H_ID = ?`) 에 걸러진 것. 대리점(`P_ID='HUMAN'`)이 인증만 등록하고
    본사·브랜드를 비워 둔 상태이고, ASP 미연동 매장(`SHOP_ASP_YN='N'`)에서 흔한 형태다.
  - 화면은 "조회 결과가 없습니다 / 하나만 넣어보세요" 만 보여줘 사업자번호를 잘못 넣은 줄 알고 헤매게 된다.
    `count_unassigned()` 신설 - 결과 0건 + 본사 계정일 때만, 소속 본사가 비어 빠진 매장의 **건수만** 센다.
    목록은 내려주지 않는다(다른 본사 매장이 섞일 수 있음). 검색 조건이 없으면 전 매장 스캔이 되므로
    사업자번호·매장명 중 하나라도 있을 때만 센다.
  - 팝업은 건수가 있으면 "조건에 맞는 매장이 N곳 있지만 이 계정에서는 보이지 않습니다 / 소속 본사 미등록"
    으로 바꿔 안내하고 마스터·대리점 계정 조회를 유도한다.
  - **미결**: 본사 계정이 이런 매장을 실제로 다룰 수 있게 할지는 별도 결정 대기.
    스냅샷 메타 컬럼 `H_ID`/`S_ID` 는 업로드 시 인증DB SHOP 값을 복사할 뿐이라(`accdt_token_auth.py:77-94`
    → `shop_cfg_dn_router.py:301-305`) 똑같이 NULL. 실제 본사 매장코드는 매장본 `BACKUP_KIND='SHOP'`
    **본문 안의 로컬 `shop.shop_cc_id`** 에 있다(`pos_cret_db.py:280-300` 이 같은 값을 이미 사용).
    업로드 시점에 본문에서 꺼내 인증DB SHOP 의 빈 값만 채우는 방식이 후보.

### [2026-09-15.06] 매장설정 본문을 4000자씩 나눠 읽도록 변경 (4096 경계 손상)
- **파일**: `backend/shop_cfg/cfg_store.py`
- **내용**:
  - 앞 수정(긴 컬럼을 SELECT 맨 뒤로)으로 **잘림은 해소**(15,089자 전부 도착)됐으나, 이번엔 같은 4096 경계에서
    `Invalid control character at char 4094` 로 JSON 이 깨짐. 제어문자가 섞여 들어옴.
  - 레거시 `SQL Server` 드라이버가 nvarchar(max) 를 4096바이트씩 끊어 넘기며 경계를 잘못 처리하는 것으로 판단.
    `_read_long_text()` 신설 - `DATALENGTH/2` 로 길이를 재고 `SUBSTRING` 으로 **4000자씩 직접 잘라 읽어** 이어 붙인다.
    `load_kind` / `load_common` / `load_template` 세 곳 적용.
  - 연결 인코딩(`common_db.get_conn`)은 건드리지 않음 - 전역 인코딩 변경은 과거 로그인 장애를 낸 전례가 있음.
  - 남은 가능성: 값이 **저장될 때** 이미 깨졌을 수 있음. 이 수정 후에도 같은 위치에서 실패하면 쓰기 경로
    (`save_kind` 의 DATA_TEXT 바인딩)를 봐야 한다.

### [2026-09-15.05] 매장설정 본문(DATA_TEXT)이 4096자에서 잘리는 문제 수정
- **파일**: `backend/shop_cfg/cfg_store.py`
- **내용**:
  - 매장 POS 가져오기에서 `Expecting ',' delimiter: line 1 column 4095` JSON 오류. 본문이 4096자쯤에서 잘려 있었다.
  - 원인: 레거시 `SQL Server` ODBC 드라이버는 `nvarchar(max)` 를 스트림으로 준다. SELECT 목록에서 그 컬럼 **뒤에**
    다른 컬럼이 오면 남은 조각을 버린다. `load_kind` 는 DATA_TEXT 가 21개 중 2번째였다.
    (정상 동작하던 `ddl_change_mng_db.py:246` 은 긴 컬럼이 맨 뒤였다)
  - `load_kind`·`load_common` 의 SELECT 에서 **DATA_TEXT 를 맨 뒤로** 이동. 재발 방지 주석 추가.
    같은 함수를 쓰는 매장POS설정 화면·매장 다운로드 경로의 잠재 버그도 함께 해소.
  - `unpack()` 에 오류 메시지 보강: 받은 길이와 '본문이 중간에서 끊겼을 수 있다'를 함께 알려 원인 파악이 되게 함.

### [2026-09-15.04] 매장 POS 가져오기 - 사업자번호 중복 대응 (분할번호/매장코드 매칭)
- **파일**: `backend/master_data/pos_cret_db.py`, `backend/master_data/pos_cret_router.py`, `frontend/src/ShopPosImportDialog.jsx`
- **내용**:
  - 사업자번호가 같은 매장이 여럿(인증DB 는 사업자번호+`SHOP_ID_SPLIT_NO` 로 구분)이라 사업자번호만으로는 매장이 갈리지 않음.
    본사 `shop` 테이블에는 분할번호 컬럼이 없어, **매장본 SHOP 스냅샷의 로컬 `shop.shop_cc_id`(= 본사 매장코드)**
    로 정확히 맞추도록 보강(`_snapshot_shop_key`). CubeStation master_sync 가 본사 조회 시 SHOP_ID 로 쓰는 값이라 확실.
  - 후보마다 `match_st` 판정: `match`(매장코드 일치) / `other`(같은 사업자번호의 다른 매장) / `unknown`(매장이 아직 안 올림).
    일치가 하나면 자동 선택, 아니면 사용자가 고른다. 드롭다운에 **사업자번호-분할번호 · 매장명 · 매장코드 · 일치여부** 표시.
  - 매장코드가 다른 매장을 가져오려면 화면 확인 + `force` 플래그. 서버도 저장 직전에 스냅샷을 다시 읽어 검증(화면 값 불신).
  - 매장을 직접 고른 뒤에도 후보 목록을 유지해 다른 매장으로 다시 바꿀 수 있게 수정.

### [2026-09-15.01] POS 등록 - POS ID 직접 입력/변경 + 매장 POS 설정 가져오기
- **파일**: `backend/master_data/pos_cret_db.py`, `backend/master_data/pos_cret_router.py`, `frontend/src/PosCret.jsx`, `frontend/src/ShopPosImportDialog.jsx`(신규)
- **내용**:
  - 본사에 POS 등록이 안 돼 있어 POS별 분류 설정을 못 쓰는 문제. POS 는 매장에서 만드는 데이터라
    본사로 자동 등록되지 않는다(`master_sync.TABLES` 에 `pos` 없음 = 본사 pos 는 매장으로 내려가지도 않음).
  - **POS ID 직접 입력/변경 허용**. 신규는 비워 두면 기존처럼 자동 채번, 입력하면 그 값을 쓴다
    (매장 POS ID 와 같아야 포스별 분류가 매장에서 먹기 때문). 기존 행은 `_orig_pos_id` 를 함께 보내
    rename 처리하고, 포스별 분류(`POS_GOODS_MINOR`)의 pos_id 도 같은 트랜잭션에서 옮겨 고아 행을 막는다.
    길이(10자)·중복 검증은 화면과 서버 양쪽. `OBJECT_ID` 로 테이블 존재 확인 후 실행(미생성 센터 DB 대비).
  - **[매장 POS 가져오기] 신설**. CubeStation 이 개점/마감에 인증 DB 로 올린 매장본 POS 스냅샷
    (`SHOP_CFG_SNAPSHOT`, `BACKUP_KIND='POS'`, `SRC_ST='SHOP'`)을 읽어 본사 `pos` 로 등록/갱신.
    매장 키가 달라(본사=h_id/s_id/shop_id, 인증DB=인증아이디) **사업자번호**로 잇고, 후보가 여럿이면 화면에서 고른다.
    신규/변경/동일 상태를 보여주고 동일 행은 기본 제외. 값은 화면이 아니라 서버가 인증 DB 에서 다시 읽는다.
    API: `GET /api/pos-cret/shop-pos-preview`, `POST /api/pos-cret/shop-pos-import`.
  - 기존 INSERT/UPDATE 에 두 번 복사돼 있던 정수컬럼 변환 목록을 `_INT_COLS` + `_col_value()` 로 정리.

### [2026-09-15.03] 라벨 인쇄 — 커스텀 라벨 디자이너 신설 (DB 변경 없음)
- **파일**: `frontend/src/LabelDesigner.jsx`(신규), `frontend/src/labels/DynamicLayout.jsx`(신규), `frontend/src/labels/labelFields.js`(신규), `frontend/src/labels/index.js`, `frontend/src/LabelPrint.jsx`, `backend/label_print/templates_db.py`, `backend/label_print/templates_router.py`, `backend/label_print/label_print_db.py`
- **내용**: 매장마다 라벨지 크기도, 상품명·바코드·금액·원산지의 자리도 달라서 요청이 올 때마다 템플릿 컴포넌트를 새로 만들어 주던 방식을 끝내고, **사용자가 직접 라벨 크기를 정하고 항목을 끌어다 배치**하는 디자이너를 `바코드 라벨출력 관리(m_barcode_label_mng)` **2번째 탭**으로 신설. 메뉴 등록·`main.py` 라우터 등록 불필요.
  **① DB 변경 0건** — `db_scripts/label_print_create.sql:33-43` 주석에 이미 mm 좌표 객체 스키마(`{field,x,y,w,h,size,bold,align,render,format,prefix,suffix}`)와 `DynamicLayout` 도입 계획이 적혀 있었고 시드 2건도 객체 배열이라, 기존 `required_fields`/`optional_fields`(각 NVARCHAR 2000)를 그대로 쓴다. `text`(고정 문구)·`lines`(최대 줄 수)·`bcText`(바코드 숫자 표시) 세 키만 추가.
  **② 소유·편집 권한도 무-DDL** — `LABEL_TEMPLATE` 에 소유자 컬럼이 없어, **`shared_yn='N'` + `LABEL_TEMPLATE_SHOP` 활성 row 가 정확히 1건이고 그게 내 `(h_id,s_id,shop_id)`** 일 때만 편집 가능으로 판정(`_owner_flags`/`_assert_owner`). 상단 매장이 특정 매장이면 그 매장 전용, `ALL` 이면 브랜드 전체 노출·본사만 편집. 기본 제공(`shared_yn='Y'`)과 여러 매장 배포본은 읽기 전용이고 **[복제]** 로만 가져다 쓴다. 노출 쿼리(`fetch_templates_for_user`)는 손대지 않아도 이 규칙대로 동작.
  **③ 렌더러 `DynamicLayout`** — `printLabels()` 의 props 규약 `{data, extraData, width_mm, height_mm}` 을 지키려고 배치 배열을 **`extraData._layout`** 으로 넘긴다(`labelPrintUtils.js` 무수정). 요소는 `position:absolute` + mm 좌표, 바코드는 `PriceTagSimple` 과 동일한 JsBarcode 설정(CODE128/width 1.3). **값이 비면 요소를 아예 그리지 않아** "원산지: " 만 남는 일이 없고, 인쇄 탭의 기존 '선택 항목' 체크박스가 그대로 동작한다.
  **④ 캔버스** — `DynamicLayout` 을 mm 단위로 실제 렌더한 뒤 `transform: scale(zoom)` 으로 확대하고 그 위에 투명 드래그 손잡이를 겹친다. 화면과 인쇄 결과가 픽셀 단위로 일치하고 미리보기 코드 중복이 없다. 드래그는 외부 라이브러리 없이 `LabelPrint.jsx:129` 의 패널 리사이즈 패턴을 X·Y 로 확장(0.5mm 눈금 맞춤, 방향키 미세이동, Delete 삭제, 언마운트 시 리스너 정리).
  **⑤ 2000자 한도 관리** — 기본값과 같은 키는 직렬화에서 제외(`compactElement`)하고, 우측 하단에 **용량 게이지**를 두어 한도에 닿으면 저장을 막는다. 백엔드도 `json.dumps(separators=(',',':'))` 후 길이를 검사해 초과 시 400.
  **⑥ API 3개 추가** — `GET /templates/designer-list`(editable 플래그 포함), `POST /templates/save`(신규는 `LABEL_TEMPLATE` + `LABEL_TEMPLATE_SHOP` 단일 트랜잭션, `SCOPE_IDENTITY()` 로 채번), `POST /templates/delete`(`live_yn='N'` soft delete, SHOP row 는 보존). 전부 `def` + `Depends(get_db)` + `WITH(NOLOCK)`, 권한 위반은 403.
  **⑦ 인쇄 탭 연동 수정** — 디자인 저장 후 인쇄 탭으로 돌아오면 템플릿 목록을 다시 읽도록 `activeTab` 을 조회 조건에 추가(안 하면 새로 만든 디자인이 안 보였음). 좌측 '텍스트 크기' 패널과 인쇄 전 검증은 `PriceTagSimple` 일 때만 적용(디자인 템플릿은 항목마다 크기를 가짐). 썸네일·미리보기는 `ScaledLabel` 로 통일해 큰 라벨이 패널을 넘치면 자동 축소. 같은 항목을 두 번 배치했을 때 체크박스 React key 가 겹치던 것도 `Set` 으로 정리.
  **⑧ 신규 저장 채번은 `OUTPUT INSERTED`** — 처음엔 `INSERT` 후 별도 execute 로 `SELECT SCOPE_IDENTITY()` 를 했는데 **NULL 이 나와 저장이 400 으로 실패**했다. 레거시 `SQL Server` ODBC 드라이버에서는 execute 가 나뉘면 배치(=스코프)가 끊겨 `SCOPE_IDENTITY()` 가 비는 것. 같은 문제를 이미 겪고 해결해 둔 `master_data/goods_image_cret_db.py:148-160` 의 주석·패턴대로 `OUTPUT INSERTED.template_id` 로 교체. (`autocommit=False` 라 실패분은 `conn.rollback()` 으로 되돌아가 찌꺼기 행은 남지 않음)
  **⑨ Delete 키로 선택 항목 삭제** — 캔버스 div 에 `tabIndex`+`onKeyDown` 을 달았더니 키가 먹지 않았다. 드래그 시작에서 `e.preventDefault()` 를 부르는 바람에 mousedown 의 기본 포커스 이동까지 막혀 캔버스가 포커스를 못 받은 것. 문서 레벨 `keydown` 리스너로 옮기고, `INPUT/SELECT/TEXTAREA`·contentEditable 이거나 다이얼로그가 떠 있으면 비켜가도록 했다. 방향키 0.5mm 미세이동도 같은 리스너에서 처리. 디자인 탭을 벗어나면 컴포넌트가 언마운트되므로 리스너도 함께 정리된다.
  **⑩ 읽기 전용인 이유를 화면이 설명** — 「기존에 저장된 걸 왜 못 고치나」 문의. 규칙상 막히는 경우가 세 가지(기본 제공 `shared_yn='Y'` / 여러 매장 배포 / **소유 매장과 지금 보고 있는 매장이 다름**)인데 화면이 🔒 만 보여줘 구분이 안 됐다. 특히 **상단 매장을 `전체`로 두고 만든 디자인을 특정 매장에서 열면** 읽기 전용이 되는데 이유를 알 길이 없었다. `fetch_designer_templates` 가 `shop_cnt`·`owner_shop_id` 를 함께 내려주고, 프론트 `lockReason()` 이 경우별 한 줄 안내를 만들어 캔버스 위 노란 띠 + [복제해서 고치기] 버튼으로 보여준다. 저장·삭제 시 경고 문구도 같은 이유를 쓴다. 좌측 그룹 이름도 `기본 제공 (읽기 전용)` → `읽기 전용 (복제해서 사용)` 로 정정(브랜드 배포본도 들어오므로).
  **⑪ 공용 모듈 정리** — `FIELD_LABELS`/`USER_INPUT_FIELDS`/`fieldKeysOf`/`PX_PER_MM` 를 `labels/labelFields.js` 로 추출해 인쇄 탭·디자인 탭이 공유(화면 내 재정의 금지 규약). 팔레트에 쓸 `gd_prt_nm`(출력용 상품명)·`gd_unit_std_nm`(규격) 2개 컬럼을 `label_print_db.py` 상품 조회 SELECT 에 추가.

### [2026-09-15.02] DataGrid — 키보드 상하 이동 시 선택 행 따라 스크롤
- **파일**: `frontend/src/DataGrid.jsx`
- **내용**: 세트상품 등록(`GoodsAddFctCret`)의 세트메인상품 그리드에서 방향키로 행을 옮기면 선택행·하단 세트구성은 바뀌는데 그리드 스크롤이 그대로라 선택행이 화면 밖으로 사라지던 문제. `handleGridKeyDown`에서 행이 바뀔 때 `scrollRowIntoView(nextRow)` 호출 추가. 가상 스크롤이라 `rowIdx * rowHeight`로 위치를 계산하고, `thead`가 `position:sticky`(`page-common.css`)라 아래로 벗어날 때는 헤더 높이(`thead.offsetHeight`)를 더해 보정한다. DataGrid 공통 수정이라 방향키 이동을 쓰는 모든 화면에 적용.

### [2026-09-15.01] 네이버 매출연동 — 결제수단 분류 한 줄 변경 + 포인트 처리 보강
- **파일**: `backend/naver/bills_db.py`
- **내용**: cubenp 변경요청(`H:\WORK\naver\작업\webCC_변경요청_20260914.md`) + **규격서 v2.8 §6②·§6③** 반영. 요청 2건 모두 `bills_db.py` 한 파일 안에서 끝나고 라우터·SQL·인증은 변경 없음. **운영 DB 무변경(조회 전용 유지)**.
  **① 카드 계열 미승인 건 `CASH` → `OTHER`** — `_payment_method()`. `BC_ST='D'`(신용카드)인데 `BA_NO` 가 없는 건(단말기 임의결제·가승인)을 `OTHER` 로 내린다. 단말기 임의결제가 사업주 매출 통계에서 **실제 현금 매출과 섞이지 않게** 하려는 것. 카드로 보내지 않는다는 원칙(§6③ 어뷰징 차단)은 그대로. 현금·수표(`C`/`B`)·POS 자체 상품권(`G/V/E` 미승인)·간편결제 임의등록(`P` 미승인)은 **그대로 `CASH`**. 판정 순서도 조정 — 기존엔 `BC_KD_ST='X'`(카드 집계 제외행) 검사가 먼저라 `D`+`X` 행이 `CASH` 로 빠졌는데, `D` 를 먼저 보고 `실승인 AND X 아님`일 때만 `CARD`, 아니면 `OTHER` 가 되도록 함.
  **② 포인트/적립금을 `billDiscounts` + `menuDiscounts` 양쪽에 기재** — 네이버 매출 API 가이드 v0.9 의 "한 건을 양쪽에 나눠 적되 셈은 한 번" 방식. 기존엔 `billDiscounts` 에만 넣고 `discountAmount`/`paidAmount` 는 손대지 않아 **`paidAmount` 에 포인트가 포함된 채 나가고 있었다**(Σ`payments` 와 불일치). 수정 후: `discountAmount = B_GD_DST_AMT + B_DST_AMT + 포인트`, `paidAmount = B_REAL_AMT − B_DST_AMT − 포인트` → 규격서 검산식 `paidAmount = Σ(price×count) − discountAmount` 성립. 메뉴 배분은 `_distribute()` 신설 — **메뉴 결제대상 금액 비율 · 원단위 절삭 · 잔액은 최고가 메뉴(동률이면 배열 마지막)에 흡수**. 메뉴별 `paidAmount` 에서도 배분액을 빼 Σ메뉴 == bill.paidAmount 유지. v2.8 §6②(a) 대로 `billDiscounts` 쪽 포인트 항목에는 `discountPercentage` 도 채운다(상품총액 대비, 예: 10,000원에 포인트 2,000 → `20.0`). 메뉴쪽 분배분은 문서 표에 없어 넣지 않음. 상품총액은 `Σ(price×count) + Σ(옵션 totalPrice)` — 옵션이 붙은 매출에서도 검산식이 성립하도록 옵션 금액을 포함한다.
  **③ 결제액 0원이어도 `payments` 를 비우지 않음** — 전액 포인트 사용(§6②(b))·서비스/외상 0원 매출(§6①) 모두 해당. `payments` 가 비면 `paymentMethodType='OTHER'`, `paidAmount=0` 한 건을 넣는다. `paymentId` 는 포인트 결제행의 `BC_NO` 사용(없으면 0), 환불 전표면 `status='REFUNDED'`.
  **정합 검증 로그** 3종을 `_build_bill()` 에 둠(응답은 그대로 내고 어긋난 건만 WARNING): ① Σ`payments` vs `paidAmount` ② 검산식 `상품총액 − discountAmount` vs `paidAmount` ③ `bsn_gd` 라인 합(옵션 포함, `BG_REAL_AMT − BG_DST_AMT`) vs 전표 금액. ③은 `bsn_gd` 와 `bsn_mst` 가 어긋난 매출을 잡는 용도.
  **검증**(DB 미접속): 규격서 v2.8 의 예시를 그대로 재현 — §6②(a) 부분사용(10,000/포인트2,000/카드8,000, `discountPercentage` 20.0 포함), (b) 전액사용 0원, 분배 `4,000·6,000·11,000 / 2,100 → 400·600·1,100`, **오차 예시 `333·333·334 / 100 → 33·33·34`**(절삭 99, 잔액 1 을 최고가 C 가 흡수), 포인트+메뉴할인 동시(`menuDiscounts` 2건 / `billDiscounts` 1건 / `discountAmount` 3,000), §6③ 카드 한 줄, 옵션 포함 매출, 0원 매출, 환불 건. 전 케이스에서 검산식·Σ`payments` 일치. 결제수단 매핑과 `BC_ST` 15종×`BA_NO` 2종 = 30조합이 허용 열거값(`CASH`/`CARD`/`DIGITAL_WALLET`/`GIFT_VOUCHER`/`OTHER`) 밖으로 나가지 않음 확인. 인증 경계(503/401/400 5케이스)·커서 왕복·앱 로드 회귀 통과.
  **미확정**: 분배 규칙을 포인트에만 적용했고 POS 주문할인(`bsn_dst` `BG_NO=0`)은 종전대로 `billDiscounts` 에만 둠 — v2.8 §6② 가 포인트 기준으로만 서술돼 있어 literal 적용. 검산식은 양쪽 해석 모두 성립하므로 확장이 필요하면 `_build_bill()` 한 곳만 고치면 됨. cubenp 확인 필요.

## 2026-09-14

### [2026-09-14.10] SQL 주석의 em-dash 제거 (로컬 cp949 커넥션 전송 오류)
- **파일**: `backend/master_data/goods_easy_cret_db.py`, `backend/stock/prs_sorder_cret_db.py`
- **내용**:
  - 상품PLU관리 소분류 조회가 `'cp949' codec can't encode character '—'` 로 실패. 직전 작업에서 추가한 SQL 주석의 em-dash(`—`)가 원인. `common_db.get_conn` 은 로컬(H:)에서 `setencoding('cp949')` 이라 SQL 텍스트에 cp949 에 없는 문자가 있으면 쿼리가 cp949 로 전송 불가. 운영(D:, utf-8)에서는 통과해 **로컬에서만 터진다**.
  - 해당 주석을 ASCII 하이픈으로 교체. 더해 backend 전체의 실행 SQL 문자열(`execute()` 인자·`sql=` 변수) 1,244개를 AST 로 전수 검사해 같은 결함이 있던 `prs_sorder_cret_db.py` 입고단가 주석도 함께 수정. 재검사 결과 0건.

### [2026-09-14.09] 상품PLU관리 — POS별 분류 노출 설정에 대/중/소분류 검색조건 추가
- **파일**: `backend/master_data/goods_easy_cret_db.py`, `frontend/src/PosGoodsMinorDialog.jsx`
- **내용**:
  - 분류가 수십~수백 개인 매장에서 원하는 분류를 찾기 어려워 다이얼로그 상단에 **대분류 → 중분류 → 소분류** 캐스케이딩
    드롭다운과 [조건 지우기] · 표시건수(`N / M개 표시`)를 추가. 기존 분류명·분류ID 검색어와 함께 적용된다.
  - 드롭다운 목록은 **조회된 분류 행에서 직접 생성** — 분류 API를 추가로 부르지 않고, 실제 쓰이는 분류만 나온다.
    상위를 바꾸면 하위 선택은 지운다.
  - 이를 위해 `fetch_minor_list` 가 상위 분류를 함께 반환하도록 `goods_major`·`goods_higher` LEFT JOIN 추가
    (`gdmj_id/gdmj_nm/gdh_id/gdh_nm`). 조인 키는 같은 파일 `fetch_goods_master_list` 와 동일한 `h_id/s_id/shop_id` 패턴.
  - 가상분류(gdtmr)는 대·중분류에 속하지 않아 빈 값으로 내리며, 대/중분류를 고르면 목록에서 빠진다(표시건수로 확인 가능).

### [2026-09-14.08] 할인쿠폰 등록 — 쿠폰 등록 탭을 [입력 방식]/[엑셀 방식] 둘로 분리
- **파일**: `frontend/src/GiftCouponCret.jsx`
- **배경**: 운영 피드백. 한 화면에 엑셀 드롭존·양식 다운로드·직접 입력·번호 범위 생성이 모두
  펼쳐져 있어 무엇부터 해야 할지 헷갈린다는 지적.
- **내용**: 탭2 상단에 등록 방식 선택 버튼 2개를 두고 아래 영역을 방식별로 갈랐다. **첫 화면은
  [입력 방식]**(직접 입력)으로 연다.
  - **입력 방식**: 번호 범위 생성 패널 + [한 건씩 입력(빈 줄 추가)].
    범위 입력부는 **목록을 만들기 전에만** 보인다. 목록이 생긴 뒤에는 화면이 복잡해서
    [한 건씩 입력]만 남긴다(운영 요청). 다른 범위를 만들려면 [목록 비우기] 후 다시 입력.
  - **엑셀 방식**: 드래그앤드롭 존 + [양식 다운로드] + 텍스트 서식 경고
  - 불러온 목록(검증 그리드)은 두 방식 **공용**. 목록이 비어 있으면 입력 영역이 화면을 채우고,
    목록이 생기면 입력 영역이 위에 얇게 붙어 이어서 더 만들 수 있다.
  - 상단 [신규] 버튼도 선택한 방식에 맞춰 동작(입력 방식→빈 줄 추가 / 엑셀 방식→파일 선택).
  - 기존 [범위 추가] 토글·`showRange` 상태 제거(방식 선택이 대신함), [다시 불러오기]는 엑셀 방식
    영역의 [엑셀 파일 선택]로 흡수, [초기화]는 [목록 비우기]로 이름 변경.
  - 부수 수정: 빈 화면/목록 화면에 각각 있던 `<input type="file">` 두 개를 탭 최하단 **한 개**로
    통합. 방식 전환·목록 유무와 무관하게 같은 자리에 있어 ref 가 갈리지 않는다.

### [2026-09-14.08] 세트상품 등록 — 사용안함 상품은 세트 구성에서 숨김
- **파일**: `backend/master_data/goods_add_fct_cret_db.py`
- **배경**: 세트 구성품은 좌측 상품 목록에서 끌어다 등록한 상품이다. 그런데 나중에 상품등록에서
  그 상품을 사용안함(`live_yn='N'`)으로 내려도 세트 구성에는 그대로 남아, 팔지도 않는 상품이
  구성 목록에 계속 보였다. 좌측 상품 목록(`fetch_goods_all`)과 세트 마스터(`fetch_spl_master`)는
  이미 `live_yn='Y'` 로 거르고 있어 상세만 기준이 달랐다.
- **내용**: `fetch_spl_detail` 에 원본 상품(`goods`) LEFT JOIN(`gds_id = gd_id`) 추가 후
  `g.gd_id IS NULL OR g.live_yn='Y'` 조건으로 필터. 상품이 아예 삭제돼 짝이 없는 행은
  화면에서 정리할 수 있도록 계속 보여준다. JOIN 은 goods 클러스터형 PK
  (H_ID, S_ID, SHOP_ID, GD_ID) 시크라 부하 없음.


### [2026-09-14.07] 할인쿠폰 등록 — 번호 범위 일괄생성 방식 추가 (엑셀 외 두 번째 등록 방식)
- **파일**: `frontend/src/GiftCouponCret.jsx`
- **배경**: 운영 요청. 업체가 발행한 카드는 난수가 없고 일련번호가 1씩 순차 증가한다.
  실제 예시는 `5240 26 05 000001` = 고정4 + 발행년도2 + 권종2 + 일련번호6 구조인데, 이 조합은
  특정 매장 전용이라 그대로 굳히면 다른 업체에 못 쓴다. → **고정번호(자릿수 무관) + 일련번호(자릿수 무관)**
  두 조각으로만 일반화해서, 시작~끝 번호로 n장을 한 번에 만든다.
- **내용**: 탭2(쿠폰 등록)에 등록 방식을 하나 더 추가. 빈 화면에서는 엑셀 드롭존 아래 "또는" 구분선 +
  범위 입력 박스로, 목록이 있을 때는 상단 [범위 추가] 버튼으로 같은 패널을 연다.
  - 입력: 고정 번호 + 일련번호 시작~끝 + 권종 금액(수기) + **사용시작일·사용종료일(선택 입력)**.
    금액은 행마다 들어가므로 기존 로직대로 해당 금액의 권종이 없으면 저장 시 자동 생성된다.
    사용기간은 생성된 행에 **행 값**으로 들어가므로 우선순위상 상단 [기본 사용기간]보다 앞선다
    (행 값 > 상단 기본값 > 권종 기간). 비우면 종전대로 상단 기본값·권종 기간이 적용된다.
  - **일련번호 자릿수는 입력한 시작·끝 문자열 중 긴 쪽**을 따른다(`Math.max(from.length, to.length, String(toN).length)`).
    `000001~000100` → 6자리(앞의 0 유지), `1~100` → 3자리. 자릿수를 별도로 묻지 않아도 의도대로 나온다.
  - 실시간 미리보기: 번호 범위 아래에 **총 n장 발행 / 카드자릿수 n자리 / 권종금액 n원** 을
    색 배지 + 큰 숫자로 띄운다. 발행 규모를 좌우하는 값이라 한 줄 텍스트로는 잘못 보기 쉬워서
    부각했다(운영 요청). 금액 미입력이면 그 자리에 노란 배지로 입력 안내. 확인 다이얼로그도 같은 표기.
  - 검증: 숫자만 / 끝번호 < 시작번호 차단 / **총 자릿수 20 초과 차단**(`DSTC_NO varchar(20)`) /
    금액 필수 / 기존 목록 포함 20,000건 상한 / 생성 후 확인 다이얼로그
  - 생성분은 기존 목록 **뒤에 붙인 뒤** `applyRows` 로 한 번에 중복확인·검증한다. 저장은 엑셀과
    완전히 같은 경로(`/coupon-save`, 1,000건 청크)라 **백엔드 변경 없음**.
- **검증**: 운영 예시(`52402605`+`000001~000100`) 100장 생성 시 첫/끝 번호·장수·중복없음 확인.
  자릿수 생략(`1~100`→11자리), 자릿수 증가 경계(`99999~100000`→`099999`/`100000`), 역전, 20자리 초과 모두 차단 확인.

### [2026-09-14.06] 매장 손익 시뮬레이터 — 영업이익 ↔ 매출 양방향 입력
- **파일**: `frontend/src/ShopPnlSim.jsx`, `frontend/src/ShopPnlSim.css`
- **내용**:
  - **목표를 영업이익 / 매출 둘 중 편한 쪽으로 입력**할 수 있게 바꿨다. 기존에는 영업이익만
    입력할 수 있어 "그래서 매출이 얼마 나와야 하나"가 화면에 안 보였다.
    목표 설정 카드 첫 칸에 `영업이익으로 입력 / 매출로 입력` 전환 탭(`pnl-mode-tabs`)을 두고,
    - **영업이익 기준**: 입력한 이익 ÷ 이익률 = **필요 월매출**
    - **매출 기준**: 입력한 매출 × 이익률 = **예상 영업이익**
    을 입력칸 바로 아래 계산 줄(`pnl-derive`)로 **조회 전에도 항상** 표시한다.
    기준을 바꾸면 현재 계산값을 그대로 넘겨받아(`switchMode`) 숫자가 튀지 않는다.
  - 상태는 `inputMode`(`profit`/`revenue`) + `targetProfit` + `targetRevenue`로 나누고,
    `needRevenue`·`goalProfit` 파생값을 한 곳에서 계산해 비교카드·비용표·구조바가 모두
    같은 기준을 쓰도록 했다. 이익률 슬라이더를 움직이면 기준에 따라 반대쪽 값이 재계산된다.
  - 업종 선택·초기 로딩 시 `avg_monthly_sales`를 `targetRevenue` 기본값으로도 세팅.
  - 비용표 헤더에 `필요매출/목표매출 N원` 배지 추가, 컬럼명도 기준에 따라 전환.
  - 비용 구조 카드 라벨 정정: 라벨은 "필요매출 기준"이라면서 합계는 실매출로 계산하고 있었다.
    → 제목 `(목표 비율)`, 합계 항목 `비용 합계 (실매출)` / `영업이익 (실매출)`로 표기.

### [2026-09-14.05] 실시간 테이블 현황 — 모바일 1열 목록·상태 필터, 주문 상품 노출
- **파일**: `mobile-frontend/src/RtSalesMixMobile.jsx`, `frontend/src/RtSalesMix.jsx`
- **내용**:
  - **모바일을 바둑판에서 1열 목록으로 바꿨다**. 폭이 좁아 한 줄에 3칸밖에 안 들어가고
    글씨도 작아 알아보기 어려웠다. 한 줄에 테이블 하나씩 놓고 이름·상태·금액·인원·경과·
    담당·고객·합석·주문상품·메모를 모두 펼친다(눌러서 펼치던 동작 제거).
    배치가 없는 목록이라 공백 칸(`STB_DP_SPC_YN='Y'`)은 아예 뺀다.
    왼쪽 색 막대로 상태를 구분하고, 2·3시간 초과는 막대 색으로 표시한다.
  - **상단에 전체 / 사용중 / 공석 필터 추가. 기본은 사용중**(사용자 지시). 각 칸에 건수를 함께
    보여준다. '사용중'은 결제완료(정리 대기)를 포함한다 — 자리는 아직 차 있기 때문.
    분류 칩과 같은 알약 모양이라 두 줄이 섞여 보여서, 상태 필터만 **분절형(세그먼트) 컨트롤**로
    다시 만들었다 — 회색 트랙 안 3등분 고정, 선택 칸만 흰 배경+그림자, 앞에 상태 색 점.
    분류는 매장이 등록한 만큼(5개 등) 늘어나 줄바꿈되지만 상태는 항상 셋이라 폭이 고정된다.
  - **주문 중인 상품(`STB_ODR_GD_NM`)을 PC·모바일 모두 바로 보이게 했다**(사용자 지시).
    모바일은 목록 행에 그대로 펼치고, PC는 칸 안 네 번째 줄에 한 줄로 줄여 넣었다.
    PC 칸이 너무 작으면(렌더 높이 64px 미만) 생략하고 마우스를 올리면 전체가 보인다.
    네 줄이 들어가도록 격자 칸 높이를 90 → 112(논리 px)로 키웠다. 좌표 배치는 POS 값 그대로.

### [2026-09-14.04] 실시간 테이블 현황 — 상세를 배치도 우측으로, 범례는 툴팁으로
- **파일**: `frontend/src/RtSalesMix.jsx`
- **내용**:
  - **상세 패널을 배치도 아래에서 오른쪽으로 옮겼다**(2단 그리드).
    매장 POS 가 보통 1024x768 이라 세로가 귀하다. 칸을 눌러도 아래로 스크롤할 필요가 없다.
    폭은 위 KPI 카드 1칸과 같게 맞췄다 — KPI 줄이 `repeat(5, 1fr)` + gap 10 이므로
    `calc((100% - 40px) / 5)`. 퍼센트 트랙은 gap 을 빼지 않으니 두 줄의 오른쪽 끝이 딱 맞는다.
    좁은 폭에 맞춰 상세도 세로형으로 다시 짰다 — 테이블명 + 상태 배지, 금액을 크게,
    항목은 `auto-fit minmax(70px, 1fr)` 로 폭 따라 열 수가 바뀌고,
    주문 내역은 길면 패널 안에서만 스크롤(`maxHeight:150`).
  - **자동 격자의 열 수를 실제 보드 폭에서 정한다**. 논리 캔버스가 폭에 맞춰 축소되는 구조라
    열을 10칸으로 고정해 두면 상세 패널이 붙은 1024 화면에서 칸이 60px 아래로 줄어 글씨가
    안 보였다. `layoutSeats(..., autoCols)` 로 열 수를 받아 칸을 100px 안팎으로 유지한다.
    `STBMR_WDT_ROW` 가 지정된 분류는 그 열 수를 그대로 쓴다(POS 설정이 우선).
  - **색 범례를 화면에서 빼고 제목 옆 툴팁으로 넣었다**(사용자 지시). 기존 툴팁 설명은 지웠다.
    보드 위 한 줄을 통째로 회수해 배치도에 세로 공간을 더 줬다.
  - **보드 카드 머리를 한 줄로 합쳤다**. 제목 / 부제(`매장 · 테이블 20개`) / 분류 선택이
    세 줄로 쌓여 세로를 먹고 있었다. `ChartCard` 는 부제를 제목 아래로, children 을 그 아래로
    내리는 구조라 이 카드만 `ChartCard` 를 쓰지 않고 한 줄 헤더를 직접 짰다
    (제목+도움말 왼쪽, 부제 이어서, 분류 칩은 `marginLeft:auto` 로 오른쪽 끝).
    카드 뼈대는 그대로 `st.card` 를 쓴다. 나머지 세 탭의 `ChartCard` 는 손대지 않았다.

### [2026-09-14.03] 실시간 테이블 현황 — 바둑판 배치의 공백 칸을 빈자리로
- **파일**: `frontend/src/RtSalesMix.jsx`, `mobile-frontend/src/RtSalesMixMobile.jsx`
- **내용**:
  - **바둑판(격자) 배치에서 공백 칸(`STB_DP_SPC_YN='Y'`)을 그리지 않는다**. 자리는 순서대로
    잡아 두므로 그 칸만 비어 보인다. 벽·화장실이 회색 상자로 보이던 것을 없앴다.
    **좌표 배치에서는 그대로 남긴다** — 거기서는 벽·입구가 도면의 일부다
    (CubeStation `table_layout_db.py` 주석의 "자유형=장식 / 바둑판형=빈 칸"과 같은 기준).
    `layoutSeats` 가 `mode`('free'/'grid')를 함께 돌려주도록 바꿔 화면이 분기한다.
    모바일 카드 그리드는 항상 바둑판이라 공백 칸을 빈 슬롯으로 그린다(칸은 차지해 순서 유지).
  - **공백 칸은 테이블 수에 넣지 않는다**. 배치 카드 부제가 `laid.length`(공백 포함)를 세고 있어
    KPI [전체 테이블]과 어긋났다. 공백을 뺀 `테이블 N개`로 바꿔 백엔드 `summary` 기준과 맞췄다.
    백엔드 집계(`fetch_table_status`)는 처음부터 공백 칸을 빼고 있었다 — 화면 라벨만 틀렸다.

### [2026-09-14.02] 실시간 테이블 현황 — 자동 새로고침 제거 (수동 조회로)
- **파일**: `frontend/src/RtSalesMix.jsx`, `mobile-frontend/src/RtSalesMixMobile.jsx`
- **내용**: 테이블 탭의 1분 주기 자동 새로고침을 없앴다(사용자 지시). 최신 상태가 필요하면
  [조회] 버튼을 누른다. `setInterval`·`document.hidden` 분기·화면 체크박스·`silent` 조회
  경로를 모두 걷어냈고, 안내 문구도 "화면이 저절로 바뀌지는 않습니다"로 바꿨다.
  결과적으로 webCC 전 화면이 다시 수동 조회로 통일된다 (`KioskCtrlMobile` 의 기존 관행).
  마지막으로 읽은 시각을 보여주는 [갱신 hh:mm:ss] 표시는 남겨 뒀다.

### [2026-09-14.01] 매장 등록 — 실시간 테이블 현황 토글을 직원 출퇴근 옆으로
- **파일**: `frontend/src/ShopCret.jsx`
- **내용**: 연동 설정에서 half 폭 별도 줄로 떨어져 있던 [실시간 테이블 현황] 토글을
  체크 4열 그리드 안 [직원 출퇴근] 바로 다음 칸으로 옮겼다(사용자 요청). 손으로 짜둔
  토글 마크업을 없애고 같은 파일의 `renderCheck` 헬퍼를 쓰도록 바꿔, 나머지 항목과
  폭·간격·비활성 처리가 자동으로 같아진다.

## 2026-09-11

### [2026-09-11.04] 실시간 테이블 현황 — PC 배치도 탭 + 모바일 실시간 판매 분석 신설
- **파일**: `db_scripts/stable_realtime_alter.sql`(신규), `db_scripts/menu_rt_sales_mix_mobile.sql`(신규),
  `외부적용/db스키마/menu_cc.sql`,
  `backend/business/rt_sales_mix_db.py`, `backend/business/rt_sales_mix_router.py`,
  `backend/master_data/shop_cret_db.py`,
  `frontend/src/RtSalesMix.jsx`, `frontend/src/ShopCret.jsx`, `frontend/src/formatUtils.js`,
  `mobile-frontend/src/RtSalesMixMobile.jsx`(신규), `mobile-frontend/src/MobileInfoTip.jsx`(신규),
  `mobile-frontend/src/App.jsx`, `mobile-frontend/src/formatUtils.js`,
  `docs/실시간테이블현황_CubeStation_전달사항.md`(신규)
- **내용**:
  - **CubeStation 이 `stable` 을 5분마다 센터로 올려보내기 시작**하는 것에 맞춰 본사에서
    좌석 점유를 보는 화면을 만들었다. 전송은 DB-to-DB 로 이미 해결되므로 **수신 API 는 만들지 않았다**.
    이력도 쌓지 않는다 — `STABLE` 은 현재 상태만 덮어쓰는 표다(사용자 확정).
  - **매장별 스위치 `SHOP.SHOP_STB_TRN_YN`** (사용자 제시). `'Y'` 인 매장에만 탭이 보이고,
    매장 등록 > **연동 설정**의 [직원 출퇴근] 다음에 on/off 토글을 뒀다.
    `shop_cret_db.py` 조회 SELECT + 저장 허용 컬럼 목록에 추가.
  - **PC — 새 화면이 아니라 기존 `m_rt_sales_mix`(실시간 판매 분석)에 4번째 탭**으로 붙였다.
    매장 선택이 바뀔 때 `/table-shops` 로 켠 매장을 판정해 탭 자체를 넣고 뺀다.
    화면이 `multiShop` 이라 탭 안에 매장 칩을 두고 1곳씩 그린다(배치도는 매장 단위).
  - **배치도 렌더링은 CubeStation `table_layout_db.py` 좌표 규약을 그대로 따랐다** —
    논리 캔버스 1000×630, `STB_SHAPE` `'R'`/`'C'`, 분류의 `STBMR_WDT_ROW` 0=자유형·N=N열 격자,
    색상은 좌석 우선 분류 상속. COLORREF(0x00BBGGRR) → CSS 변환 `pbColorToCss` 를
    PC·모바일 `formatUtils.js` 에 공용으로 추가(CubeStation `colorUtils.js` 와 같은 규칙).
    ★ **좌표가 비어 있으면 자동으로 바둑판으로 떨어진다** — 좌표 전송 전에도 화면이 동작한다.
  - **점유 판정은 CubeStation `stable_board_db._fetch_seats` 와 같은 규칙**.
    `STB_USE_YN='Y'`=사용중 / +`STB_CRG_YN='Y'`=정리 대기 / 그 외 공석,
    `STB_DP_SPC_YN='Y'`(벽·입구 등 장식 칸)는 그림에만 남기고 집계에서 뺀다.
    숨김 분류(`STBMR_DP_YN='N'`)의 좌석은 POS 보드와 마찬가지로 감춘다.
    분류가 아직 안 내려온 좌석은 `LEFT JOIN` + 가상 '미분류'로 모아 잃어버리지 않게 했다.
  - **모바일은 실시간 판매 분석 메뉴를 새로 만들었다**(상품·결제·시간대 3탭 이식 + 테이블 탭).
    백엔드 API 는 PC 와 100% 공유. 테이블은 배치도 대신 **3열 카드 그리드**이고
    카드를 누르면 주문 내역이 펼쳐진다. `SYS_MENU` 모바일 행(`PLATFORM_ST='M'`, SORT 135)은
    `db_scripts/menu_rt_sales_mix_mobile.sql` + `menu_cc.sql`(CP949 유지)에 함께 넣었다.
  - **webCC 최초의 주기 조회 화면**이다. 지금까지는 `KioskCtrlMobile` 처럼 수동 [조회]가 관행이었다.
    테이블 탭에서만 1분 간격으로 돌고, 탭을 떠나거나 `document.hidden` 이면 멈춘다.
    원본이 5분 주기로 바뀌므로 그보다 촘촘히 볼 이유가 없어 1분으로 잡았다.
  - 모바일 `InfoTip` 이 화면마다 복사돼 있던 것을 **`MobileInfoTip.jsx` 공용 컴포넌트로 뽑았다**.
    기존 8개 화면은 건드리지 않았고 신규 화면부터 이걸 쓴다.
- **사용자 실행 필요(DDL)**: `db_scripts/stable_realtime_alter.sql` 을 센터 DB 5곳(CC1/CC2/CC-AK/CCG/CCHM)에.
  `SHOP.SHOP_STB_TRN_YN` + `STABLE` 좌표 7컬럼(`STB_X/Y/W/H/SHAPE/ROOM_YN/CS_CNT`).
  실행 전에는 매장 등록 조회와 테이블 탭이 "컬럼 없음" 오류를 낸다.
- **CubeStation 인계**: `docs/실시간테이블현황_CubeStation_전달사항.md`.
  런타임 컬럼 17개 + 좌표 7개 전송 추가, 대상은 `SHOP_STB_TRN_YN='Y'` 매장만.
  ⚠ `STB_SUSER_NM` 이 로컬 `varchar(50)` vs 센터 `varchar(10)` 이라 긴 이름에서 잘림/오류 소지.
  별건으로 `shop_cfg` 의 `KIND_ORDER` 에 `"STABLE"` 이 없어 CubeStation 의 STABLE 백업
  업로드가 400 으로 거부되고 있는 것도 문서에 적어 뒀다(이번 범위 밖).

### [2026-09-11.03] POS별 상품분류 수신 플래그를 DN_GOODS_TRANSFORM 공유로 확정 + 라벨 변경
- **파일**: `frontend/src/ShopCret.jsx`, `frontend/src/ShopMasterCret.jsx`,
  `backend/master_data/goods_easy_cret_db.py`,
  `docs/POS별_상품분류_CubeStation_수신_전달사항.md`
- **내용**:
  - **새 컬럼(`DN_POS_GOODS_MINOR`)을 만들지 않고 기존 `SHOP.DN_GOODS_TRANSFORM` 을 공유**한다
    (사용자 확정). `POS_GOODS_MINOR.GDMR_ID` 에는 일반 소분류와 가상분류
    (`GOODS_TRANSFORM_MINOR.GDTMR_ID`)가 섞여 들어가므로, 둘이 다른 시점에 내려가면
    매장에 없는 분류를 가리키는 행이 생긴다. 한 플래그로 묶으면 그 어긋남이 구조적으로 없다.
  - **라벨 변경** `PLU상품` → `PLU상품, POS별분류`. 매장 등록의 다운로드 설정과
    매장마스터 수신관리 그리드 두 곳. 한 스위치가 두 가지를 함께 켜고 끈다는 것을 이름에서
    드러냈다. 상품PLU관리의 매장 복사 경고 문구도 같은 이름으로 맞췄다.
  - ⚠ **인계 문서가 새 컬럼을 만들라고 안내하고 있던 것을 수정**. `master_sync.py` 추가안의
    `dn_col` 을 `DN_GOODS_TRANSFORM` 으로 바꾸고 `DN_COLS_DEFAULT` 추가 지시를 뺐다.
    센터 `SHOP` 에 컬럼을 더할 필요도 없어졌다. 수신 그룹은 그대로 독립으로 둔다
    (플래그만 공유하고 실패는 서로 옮지 않게).
  - 설정 배포(`shop_cfg`)와는 무관하다. `DN_*` 는 센터 DB 컬럼이고 로컬 `shop` 에는
    `DN_DEL_PPS_MINOR` 하나뿐이라 설정 배포가 내려보내는 로컬 `shop` 행과 겹치지 않는다.

### [2026-09-11.02] 출퇴근 조회 · 출퇴근 기록관리 — 상단 조건에 시프트 드롭다운 추가
- **파일**: `backend/suser_work/suser_common_db.py`, `backend/suser_work/suser_common_router.py`,
  `backend/suser_work/suser_work_rtv_db.py`, `backend/suser_work/suser_work_rtv_router.py`,
  `backend/suser_work/suser_work_cret_db.py`, `backend/suser_work/suser_work_cret_router.py`,
  `frontend/src/SuserWorkRtv.jsx`, `frontend/src/SuserWorkCret.jsx`
- **내용**: 두 화면 모두 그리드에 시프트 배지는 보이는데 조건으로 거를 수가 없어,
  특정 시프트(오픈/마감 등) 근무만 뽑아보려면 엑셀로 받아 필터해야 했다. 상단 조건에 시프트 드롭다운 추가.
- **공용 목록 API**: `GET /api/suser/shift-list` + `fetch_shift_list()` 신설 (직원·직원분류 목록과 같은 위치).
  - 매장 선택 시 자기 매장 + 본사(ALL), 매장 미선택(ALL)이면 브랜드 전체 매장 시프트
  - 같은 `SUWS_ID`가 매장별로 중복 등록될 수 있어 `GROUP BY SUWS_ID`로 1건씩만 반환
  - 배정 팔레트(`fetch_shift_master`)와 달리 `SUWS_DP_YN` 조건은 걸지 않는다 — 캘린더에 더 이상
    표시하지 않는 시프트라도 과거 기록 조회에는 필요하기 때문 (`LIVE_YN='Y'`만 적용)
- **조회 필터**: `fetch_work_list`, `fetch_work_day_list`에 `suws_id` 파라미터 추가
  (`AND (? = '' OR w.SUWS_ID = ?)` — 빈값이면 전체). 라우터도 Query 파라미터 추가.
- **화면**: 직원 드롭다운 오른쪽에 [시프트] 배치. 표시는 `명칭 (약어)` 형식이고 값은 SUWS_ID.
  브랜드·매장을 바꾸면 목록을 다시 읽고 선택값은 초기화한다. 기록관리 화면은 조건 변경 시 자동 재조회.
  출퇴근 조회의 목록 로드는 직원·직원분류와 함께 `Promise.all` + `apiFetchRaw`(공유 AbortController) 유지.

### [2026-09-11.01] 매장 POS 설정 — POS별 설정 추가 (pos 126컬럼 전부 배치 완료)
- **파일**: `backend/shop_cfg/cfg_schema_pos.py`(신규), `cfg_schema.py`, `cfg_store.py`,
  `shop_cfg_cret_db.py`, `shop_cfg_cret_router.py`, `frontend/src/ShopCfgCret.jsx`,
  `docs/shop_cfg_api.md`
- **내용**:
  - **POS별 설정 그룹 추가**(80항목). 화면 유형·연결 장비(카드리더/스캐너/전화수신기/진동벨/
    저울/인출기/지폐계수기/보안장비)·창 좌표·인수번호 등 단말에만 해당하는 값.
  - **단말 하나를 골라 그 행만 고친다**(`row_select`). 매장 옵션은 같은 `pos` 표의 매장 공통
    항목을 모든 행에 똑같이 쓰지만, POS별 설정은 고른 행 외에는 손대지 않는다.
    화면에 POS 드롭다운을 두고 전환 시 저장 안 된 변경이 있으면 먼저 묻는다.
  - **pos 126컬럼 전부 배치 완료** — POS별 80 + 매장 옵션 30 + 제외 16(키·운행상태·감사) = 126.
    빠진 컬럼 0, 두 그룹 간 중복 0, 길이 불일치 0. 전수 대조로 확인.
    ※ 매장 옵션에서 빠져 있던 CID 수신 전화번호 4개(`SPOS_BCL_RCV_NM1~4`)를 여기 넣었다.
      전화 수신기에 물린 번호라 단말별 값이 맞다.
  - ⚠ **선택지에 '(선택)' 빈 값이 있는 숫자 항목이 저장에서 터지던 것 수정**. 포트·속도처럼
    비워둘 수 있는 숫자 선택지에서 `int('')` 로 예외가 났다. 빈 값은 NULL 로 처리한다.
    테스트로 잡았고 매장 옵션·키오스크의 같은 모양 항목에도 함께 적용된다.
  - `pos_goods_minor` 는 설정 배포에서 제외 확정(사용자 지시). 상품PLU관리가 센터 DB로
    관리하고, 매장 수신 플래그는 별도로 두지 않고 **`SHOP.DN_GOODS_TRANSFORM` 에 통합**한다
    (가상분류와 같은 시점에 내려가야 분류 코드가 맞물린다). 인계문서에 명시.
    이 컬럼은 센터 DB에만 있고 로컬 `shop` 에는 없어 설정 배포와 겹치지 않는다.
- **현황**: 드롭다운 7종 — 매장 옵션(138) / POS별 설정(80) / 태블릿(41) / 키오스크(52) /
  프린터(표) / 출력물 양식(표) / 화면 버튼(표). 계획한 설정 화면은 모두 완료.

## 2026-09-10

### [2026-09-10.12] 매장 POS 설정 — 프린터·출력물 양식·화면 버튼 추가, 설정 도구(이력·템플릿·토큰)
- **파일**: `backend/shop_cfg/cfg_schema_grid.py`(신규), `cfg_schema.py`, `cfg_store.py`,
  `cfg_accdt_db.py`, `shop_cfg_cret_db.py`, `shop_cfg_cret_router.py`,
  `frontend/src/ShopCfgToolsDialog.jsx`(신규), `ShopCfgCret.jsx`, `docs/shop_cfg_api.md`
- **내용**:
  - ⚠ **POS_GOODS_MINOR 를 설정 배포 범위에서 제외**. 상품PLU관리 > [POS별 분류 설정]이
    이미 센터 DB `POS_GOODS_MINOR` + 매장 마스터 수신으로 같은 매장 테이블을 채운다
    (2026-09-10.06). 설정 배포까지 끼면 두 경로가 서로 덮으므로 원본을 하나로 둔다.
    `KIND_ORDER` 와 인계문서에서 뺐다.
  - **표로 다루는 설정 3종 추가** — 프린터(`pos_printer`) / 출력물 양식(`print_form`) /
    화면 버튼(`component`). 행이 여럿이라 옵션표가 아니라 그리드로 편집한다.
    같은 드롭다운에서 고르고 저장·배포·가져오기 경로는 옵션과 동일.
    컬럼·보존컬럼 전수 대조 통과(50/36/42 컬럼 모두 커버, 길이 불일치 0).
  - **화면 버튼은 좌표를 다루지 않는다**(설계 확정안). 영역을 드롭다운으로 고르면 그 영역
    버튼만 표에 나오고 기능·표시명·순서·보임만 바꾼다. 영역 코드는 사람이 읽는 이름으로
    보이게 매핑(`CPT_ID_LABELS`, 근거 `cd_pos_buttons_db.py:47-66`).
    좌표·이미지·색상은 표에 두지 않고 원본을 보존한다.
    버튼 번호(`CPT_NO`)는 저장 시 1부터 새로 매긴다 — 자동 증가 대리키라 다른 매장에서
    가져오면 겹칠 수 있는데, 어디서도 참조하지 않아 안전하다.
  - ⚠ **중복 검사 키를 표마다 명시**(`dup_key`). 기본키를 그대로 쓰면 매장코드처럼 표에 없는
    컬럼이 섞여 검사가 조용히 건너뛰어진다. 실제로 출력물 양식의 순번 중복이 안 잡히던 것을
    테스트로 확인하고 고쳤다. 화면 버튼은 번호를 새로 매기므로 중복 검사 대상이 아니다.
  - **설정 도구 팝업 신설** — 배포·적용 이력 / 표준 템플릿 저장 / 다운로드 토큰.
    자주 쓰지 않는 셋을 툴바에 늘어놓지 않고 한 곳에 모았다. 뒤 둘은 CC 마스터만.
    토큰은 재발급·회수만 제공하고 값은 화면에 내려주지 않는다(발급은 CubeStation 이 한다).
    처리 즉시 인증 캐시를 끊어 60초를 기다리지 않게 했다.
  - **위험 항목 저장 전 재확인**. 시험용 현금 결제·관리자 비밀번호·동전통 오류 무시처럼
    잘못 만지면 매장이 안 도는 항목이 바뀌었으면 항목 이름을 보여주고 한 번 더 묻는다.
    항목표에도 ⚠ 표시.
- **남은 것**: POS별 설정(pos 단말 항목). 나머지 설정은 모두 이 화면에서 다룬다.

### [2026-09-10.11] 상품PLU관리 — POS별 분류 도움말 두 문장 추가 제거
- **파일**: `frontend/src/GoodsEasyCret.jsx`
- **내용**: 도움말의 "마스터 업데이트 시 기기 반영" · "해제한 분류는 미사용으로 남음" 두 문장 제거(사용자 요청). 도움말은 조회조건 · 설정 없음 · 체크 후 저장 안내만 남김.

### [2026-09-10.10] 상품PLU관리 — POS 선택 시 "설정 없음 → 전체 분류 노출" 인라인 상태 문구 제거
- **파일**: `frontend/src/GoodsEasyCret.jsx`
- **내용**: 설정 없는 POS 를 골랐을 때 툴바에 뜨던 문구를 제거. 같은 내용이 ? 도움말 안에 있어 중복. 안 쓰게 된 `posNoSetting` 도 정리하고 도움말 본문의 해당 언급을 고침. 도움말도 사용자 요청으로 간추림: 기기 종류 설명·'전체 POS'·화면 표시 안내·키오스크 예시 네 줄 제거.

### [2026-09-10.09] QR 카드 발행 — 카드 배경을 매장이 만든 SVG 로 교체 가능
- **파일**: `frontend/src/QrCardIssue.jsx`
- **배경**: 매장이 QR 카드 인쇄를 직접 하고 싶어 함. 단 **QR 생성은 우리(CC)가 하고 매장은
  배경 이미지만 디자인**하는 방식으로 정리(사용자 확인). 그래서 기존 CC 발행 화면에
  배경 SVG 선택 기능만 붙였다. 새 화면·매장 계정 접근·cubeQR 어드민 수정은 하지 않았다.
- **내용**:
  - 우측 패널에 **[SVG 파일 선택] / [기본으로]** 추가. 고른 파일은 **서버에 저장하지 않고**
    그때그때 메모리에서만 쓴다(사용자 확인). `batch.json` 에 쓴 배경 이름이 남는다.
  - 카드 크기가 디자인마다 다르므로 **모듈 상수였던 `CARD`·`SHEET` 를 함수로 전환**
    (`readCard` / `computeSheet`). 판 격자(열×행·여백)를 배경마다 다시 계산한다.
    발행 시점의 카드·격자를 `batch` 에 박아 둬서, 발행 뒤 배경을 바꿔도 이미 만든 판이
    흐트러지지 않는다.
  - `analyzeBg()` 가 배경을 검사해 **못 쓰면 오류, 쓸 수는 있지만 확인이 필요하면 경고**를 낸다.
    · 오류: viewBox 없음 / QR 자리 사각형 못 찾음 / 판에 한 장도 안 들어감
    · 경고: QR 자리가 41mm 아님(1칸=1mm 깨짐) · `<text>` 남아 있음(인쇄소 글꼴 문제) ·
      도련 표시 없음 · 파일이 큼
  - **보안**: 남의 SVG 를 미리보기로 문서에 그대로 넣기 때문에 `stripUnsafe()` 로
    `<script>`·`<foreignObject>`·`on*` 이벤트 속성·`javascript:` 링크를 먼저 제거한다.
  - QR 자리 찾는 규칙은 기존과 동일 — `id="qr-slot"` 우선, 없으면 41×41mm 사각형.
    화면에 이 규칙과 "글자는 윤곽선으로 변환" 안내를 적어 뒀다.
- **검증**:
  - 기본 디자인 **회귀 없음** — 150장 → 3판, 좌표 오류 0건·간격 6.000mm·QR 디코드 80/80,
    카드 78×109(재단 74×105/도련 2)·10열×7행 70장 그대로.
  - 규격이 다른 매장 디자인(60×90mm, 도련 없음, `id="qr-slot"` 사용)으로 시험 →
    **13열×9행 117장** 격자로 자동 재계산, QR 41칸·1칸 1.0000mm 유지, 판 SVG 정상 생성.
    `<script>`·`onclick` 이 든 SVG 를 넣어 **둘 다 제거되는 것 확인**.
- **작업 중 발견해 고친 것**: 패치 스크립트가 정규식 `\b` 를 파이썬 이스케이프로 해석해
  소스에 **제어문자(0x08)** 가 한 자 들어가 있었다. 이 때문에 재단선 가이드 인식이 깨져
  도련이 0 으로 잡혔다. 이번에 수정하고, 이번 세션에서 손댄 10개 파일 전체를 제어문자
  기준으로 재검사(모두 정상).

### [2026-09-10.08] 매장 POS 설정 — 태블릿·키오스크 설정 추가, 한 화면에서 드롭다운으로 전환
- **파일**: `backend/shop_cfg/cfg_schema_device.py`(신규), `cfg_schema.py`(그룹 구조로 전환),
  `cfg_store.py`, `shop_cfg_cret_db.py`, `shop_cfg_cret_router.py`,
  `frontend/src/ShopCfgCret.jsx`, `ShopCfgOptionTable.jsx`, `ShopCfgCopyDialog.jsx`,
  `외부적용/db스키마/menu_cc.sql`(메뉴명, CP949 유지), `db_scripts/menu_shop_cfg.sql`
- **내용**:
  - **메뉴를 종류별로 만들지 않고 화면 안 드롭다운으로 고른다**(사용자 지시). 설정 종류마다
    메뉴를 두면 매장을 고르는 수고를 반복하게 된다. 메뉴명은 `매장 옵션 설정` →
    `매장 POS 설정` 으로 변경(이미 등록된 곳은 UPDATE 문 포함).
  - **항목 정의를 그룹 구조로 전환**. `GROUPS` = 매장 옵션(138) / 태블릿(41) / 키오스크(52).
    `schema_payload(gid)`·`validate(form, gid)`·`kinds_of(gid)` 등 전부 그룹 인자를 받는다.
    파일이 커지지 않도록 장비 두 종은 `cfg_schema_device.py` 로 분리.
  - **키/타입/길이/기본값은 실물 DDL 에서 그대로**(`전체table.sql`). kiosk_cfg 55컬럼 중 52,
    tablet_cfg 46컬럼 중 41 선언(키·감사 컬럼 제외). 컬럼 존재·길이 전수 대조 통과.
    라벨과 선택지는 `KioskCfgForm.jsx`·`TabletCfgCret.jsx` 에서 이식.
  - ⚠ **태블릿 THEME 기본값 'light' 가 선택지에 없어 검증에서 막히던 것 수정**. DDL 기본값이
    'light' 인데 CubeStation 화면 선택지에는 없다. 기존 매장 값이 저장 불가가 되므로
    `기본(밝게)` 로 선택지 맨 앞에 추가(색상 프리셋은 두지 않아 색 넷을 덮지 않는다).
  - `cfg_store` 의 폼↔페이로드 변환을 종류 일반화. `KIND_TABLES`·`KIND_ROW_KEY` 로
    테이블과 '적용 중인 행' 판정을 데이터로 뺐다. 키오스크·태블릿은 전체값('ALL') 행과
    개별 지정 행이 함께 있을 수 있어 **개별 행 우선**으로 읽고, 저장은 **모든 행에 같은 값**
    을 덮는다(매장 단위 설정이라 단말별로 갈라지면 안 됨).
  - 화면: 색상 선택 컨트롤(color picker + hex 입력), 숫자 뒤 단위 표시,
    위험 항목 ⚠ 표시, 테마 고르면 색상 넷 자동 반영(`derive`) 추가.
  - 검증: 세 그룹 폼↔페이로드 왕복, 미표시 컬럼 보존, 선택지·길이·숫자 검증,
    전 그룹 기본값이 자기 선택지 안에 있는지 전수 확인 — 모두 통과.
- **남은 것**: POS·프린터 설정, 화면 버튼·출력물 양식(같은 드롭다운에 추가 예정).

### [2026-09-10.07] 상품PLU관리 — POS 선택 hover 문구를 클릭형 도움말(HelpPopover)로 교체
- **파일**: `frontend/src/HelpPopover.jsx`(신규 공용), `frontend/src/GoodsEasyCret.jsx`
- **내용**:
  - 툴바 POS 선택·[POS별 분류 설정] 버튼에 걸어 둔 hover(title) 문구를 없애고, POS 선택 옆에 **? 마크**를 두어
    클릭하면 도움말 팝오버가 열리게 함. 내용: POS 선택 조회조건 의미 / **설정 없음 → 전체 분류 노출** 규칙 /
    POS별 분류 설정·마스터 업데이트 반영·해제는 미사용으로 남음. ("설정 없음 → 전체 분류 노출" 상태 표시는 .10 에서 제거)
  - `HelpPopover.jsx` 신규 공용 컴포넌트: ? 마크 클릭 → body 포털 + fixed 팝오버(바깥 클릭/ESC/✕ 닫기, 화면 밖 보정).
    GoodsAddFctCret 의 SortHelpPopover 와 같은 방식이며 hover 툴팁(InfoTip)과 달리 태블릿에서도 열 수 있음.
    소제목/목록 스타일(`HelpPopover.H/H0/UL`)을 함께 내보내 화면마다 재정의하지 않게 함.

### [2026-09-10.06] 상품PLU관리 — POS별 분류 노출 설정(POS_GOODS_MINOR) + 툴바 POS 조회조건
- **파일**: `db_scripts/pos_goods_minor_create.sql`(신규), `외부적용/db스키마/POS_GOODS_MINOR.sql`(신규), `backend/master_data/goods_easy_cret_db.py`, `backend/master_data/goods_easy_cret_router.py`, `frontend/src/GoodsEasyCret.jsx`, `frontend/src/PosGoodsMinorDialog.jsx`(신규), `docs/POS별_상품분류_CubeStation_수신_전달사항.md`(신규)
- **내용**:
  - 운영매장 요청: POS/태블릿/키오스크 키맵 분리, 키오스크 현장에서 분류 ON/OFF 재지정 없이 마스터 업데이트만으로 반영.
    매장 DB `pos_goods_minor`(posdb `전체table.sql:3282`)가 이미 POS별 분류 화이트리스트 역할(CubeStation `pos_option_db.fetch_pos_display_gdmr`, 행 없으면 전체 노출)이라
    본사에 같은 표를 만들고 webCC 에서 등록하도록 함.
  - 본사 `POS_GOODS_MINOR` 신설 DDL(사용자 직접 실행). PK `(H_ID,S_ID,SHOP_ID,POS_ID,GDMR_ID)`.
    GDMR_ID 에는 일반 소분류·가상분류(gdtmr_id)를 혼용(매장과 동일, FK 없음). Filtered index 없음.
  - API `GET/POST /api/goods-easy-cret/pos-goods-minor`. 저장은 체크된 셀만 받아 서버에서 기존 행과 비교 —
    신규 INSERT / 미사용→사용 UPDATE / 해제는 **DELETE 대신 LIVE_YN='N'** + MOD_DT 갱신.
    CubeStation `master_sync.py` 가 CRET_DT/MOD_DT 증분 upsert 만 하므로 삭제는 매장에 전파되지 않기 때문. 변화 없는 행은 건드리지 않음.
    저장 전 사용중 POS·실존 분류 검증(400).
  - 화면: 툴바 2열에 [POS] 조회조건(선택 POS 에 노출되는 분류만 표시, 설정 없으면 "설정 없음 → 전체 분류 노출" 안내)
    + [🖥 POS별 분류 설정] 매트릭스 다이얼로그(행=분류, 열=POS 체크박스, POS별 전체/해제, 분류 검색, `_uid` 매칭, 저장 후 확인창).
    POS 목록은 `/api/pos-cret/list` 재사용(live_yn='N' → 사용중만). 보조 조회 실패 시 토스트만 띄우고 소분류 화면은 유지.
  - CubeStation 수신 코드는 이번에 수정하지 않음(사용자가 CubeStation 팀에 직접 지시) → 전달용 명세 문서 작성
    (master_sync TABLES 추가안·local_defaults SHOP_ID·DN_POS_GOODS_MINOR 기본 'S'·soft delete 규칙·로컬 편집과의 우선순위).

### [2026-09-10.05] 매장 옵션 설정 — 매장 선택을 상주 패널에서 팝업으로, 조회 범위 안내 추가
- **파일**: `frontend/src/ShopCfgShopDialog.jsx`(신규), `ShopCfgShopList.jsx`(삭제),
  `frontend/src/ShopCfgCret.jsx`, `backend/shop_cfg/cfg_accdt_db.py`,
  `backend/shop_cfg/shop_cfg_cret_router.py`
- **내용**:
  - 매장 검색은 화면에 들어와 한 번 쓰고 거의 안 쓰는데 좌측 260px 을 상시 점유하고 있었다.
    팝업으로 옮기고 툴바의 매장 이름 버튼으로 연다. 본문 폭 전부를 설정표가 쓴다.
  - 직전에 고른 매장을 sessionStorage 에 **행 전체**로 저장하도록 변경. 기존에는 id 만 저장하고
    좌측 목록이 조회한 rows 에서 찾아 복원했는데, 목록이 팝업으로 빠지면 복원이 끊긴다.
    이어받을 매장이 없으면 진입 시 팝업을 먼저 띄운다.
  - **조회 범위 안내 추가**(`scope_notice`). 권한 범위 때문에 안 보이는 경우를 "결과 없음"
    으로만 보여줘 원인을 찾을 수 없었다. `/shops` 응답에 `scope_kind`·`scope_notice` 를 실어
    "본사 OOO 소속 매장만 보입니다" / "이 계정에는 조회 범위가 지정되어 있지 않습니다" 를 표시.
    CC 마스터가 아닌 계정은 인증 DB `SHOP.H_ID`(NULL 허용)가 비어 있으면 아무것도 못 본다.
  - 결과 0건일 때 "사업자번호와 매장명은 둘 다 맞아야 나옵니다" 안내 추가 (두 조건은 AND).
  - 팝업 하단에 [선택] 버튼과 조회 건수 추가. 한 번 클릭은 고르기만 하고 두 번 클릭이나
    [선택] 버튼이 확정한다(오선택 방지). 건수는 항상 보이고, 상한(300건)에 걸리면
    경고를 옆에 덧붙인다(기존에는 경고가 건수를 가렸다).

### [2026-09-10.04] 선불카드 — 선불카드 관리자(ppcard_admin_yn) 권한 3개 탭 적용 + 세션 누락 수정
- **파일**: `backend/common_shop_db.py`, `backend/main.py`, `backend/etcRtv/PrepaidCardRtv_router.py`, `frontend/src/PrepaidCardRtv.jsx`
- **내용**:
  - **세션 누락 수정(선행 필수)**: `cc_user.ppcard_admin_yn` 이 로그인 세션·`/api/auth/me` 에 실리지 않아
    프론트 `user.ppcard_admin_yn` 이 항상 undefined 였음. 그 결과 이 값을 보던 **카드 발행 현황(사용/중지)·
    매장별 환경설정 저장이 사실상 아무도 못 하는 상태**였다. `fetch_cc_user_info` 조회 + 세션 병합 키(2곳) +
    `/api/auth/me` 응답에 추가.
    - 조회는 **메인 SELECT 가 아니라 별도 try/except** 로 한다. 컬럼이 없는 센터 DB 가 있으면 메인 SELECT 실패 =
      로그인 전체 장애가 되기 때문(`sms_id`/`sms_pw` 와 같은 이유·같은 방식). 실패 시 `'N'` 으로 떨어져 권한만 닫힌다.
  - **권한 규칙**
    | 탭 | 필요 권한 |
    |---|---|
    | 매장별 환경설정 | 선불카드 관리자 |
    | 선불카드 등록 | 브랜드 이상 **+** 선불카드 관리자 |
    | 잔액 조정 | 브랜드 이상 **+** 선불카드 관리자 |
    | 카드 발행 현황(사용/중지) | 선불카드 관리자 (기존 규칙, 이제 실제 동작) |
    - CC 마스터 계정(master/date_pw/admin/bixdev)은 `cc_user` 에 없어 권한 컬럼 자체가 없으므로 모든 검사를 통과시킴.
      (기존 프론트 `ppcard_admin_yn !== 'Y'` 비교는 CC 계정도 막았음 → `canPpcard` 로 통일)
  - **서버 검사 추가**: 화면 버튼만 막으면 API 직접 호출로 우회되므로 `cardCret`·`cardAdjust`·`shopConfigSave`·
    `cardSave` 에 `_require_ppcard_admin` 적용. 등록·조정은 `_require_brand_level` 도 함께.
  - 매장별 환경설정 탭은 권한 없으면 토글 편집 자체를 막고 상단에 조회 전용 안내 표시.
    등록·조정 탭 안내 문구도 어느 권한이 없는지 구분해 표기.


### [2026-09-10.03] 선불카드 잔액 조정 — 행 삭제(선택 행 / 오류 행 일괄)
- **파일**: `frontend/src/PrepaidCardRtv.jsx`
- **내용**: 조정 저장은 전체 성공 아니면 전부 롤백이라 엑셀 수백 행 중 1행만 잘못돼도 저장이 막히는데,
  그 행을 화면에서 뺄 수단이 없었음(등록 탭은 잘못된 행을 서버가 스킵하므로 문제가 안 됐던 부분).
  - 행 클릭 후 상단 **삭제** 버튼 → 그 행만 제거 (조정 탭에서만 삭제 버튼 활성).
  - 저장 불가 행(미등록·사용중지·필수값 누락·감액 후 음수)이 있으면 정보 바에 **오류 행 제거 (n)** 버튼 노출 → 일괄 제거.
  - 저장 시 검증 실패 메시지에 "전체가 함께 처리되므로 모두 해결해야 저장된다"는 안내와 오류 행 제거 버튼 유도 문구 추가.


### [2026-09-10.02] 선불카드 잔액 조정 — 엑셀 일괄 등록 + 잔액 일괄 조회
- **파일**: `backend/etcRtv/PrepaidCardRtv_db.py`, `backend/etcRtv/PrepaidCardRtv_router.py`, `frontend/src/PrepaidCardRtv.jsx`
- **내용**:
  - 잔액 조정 탭에 **엑셀 불러오기 / 양식 다운로드** 추가. 열 순서 `A=처리매장 B=카드번호 C=조정금액 D=조정사유`,
    헤더명이 인식되면 순서 무관하게 이름으로 매핑(등록 탭과 같은 2단 매핑 방식).
    조정금액은 부호로 증액/감액을 구분하며 엑셀 음수표기 `(10,000)` 과 유니코드 −(U+2212) 도 감액으로 인식.
    양식에는 이관 예시(−행 + +행 한 쌍)를 넣어 두 줄로 이관하는 사용법을 그대로 보여줌.
  - **잔액 일괄 조회 API 신설** `POST /api/etcRtv/prepaidCard/cardInfoBulk` (IN 절 500개 단위).
    엑셀 수백 행을 불러올 때 행마다 `/cardInfo` 를 부르면 요청이 행 수만큼 나가므로 카드번호를 모아 한 번에 조회.
    화면의 [잔액 조회] 버튼도 행별 호출에서 일괄 호출로 교체.
  - **저장 건수 상한 1,000건**(`ADJ_MAX_ROWS`, 프론트·백엔드 양쪽 검증). 조정은 전체 행 단일 트랜잭션이라
    행 수가 곧 트랜잭션이 잡는 행 잠금 수가 되고, 그대로 두면 잠금 승격(lock escalation) 위험.
    (상품 대량저장 락 승격 사례와 같은 이유)
  - **쓰기 전 사전 검증** 추가 — 카드 마스터를 NOLOCK 으로 일괄 조회해 미등록·사용중지·잔액부족을 먼저 거른다.
    같은 카드가 여러 행에 나오면 입력 순서대로 잔액을 누적 시뮬레이션해 감액 가능 여부 판정.
    실제 검증은 트랜잭션 안 UPDLOCK 조회가 여전히 권위. 수백 행을 쓰다 마지막에 전부 롤백하는 긴 트랜잭션 방지.


### [2026-09-10.01] 선불카드 조회 — 잔액 조정 탭 신설 (기존 카드 증액/감액)
- **파일**: `backend/etcRtv/PrepaidCardRtv_db.py`, `backend/etcRtv/PrepaidCardRtv_router.py`, `frontend/src/PrepaidCardRtv.jsx`
- **내용**:
  - 기존 선불카드 등록 탭은 INSERT 전용(중복 카드는 스킵)이고 카드 발행 현황 저장은 사용여부·메모·특기사항만
    UPDATE 하므로 기존 카드 금액을 고칠 화면이 없었음. 현업 요청(카드 잔액 이관)은 별도 이관 기능 대신
    −행 + +행 두 줄 조정으로 처리하기로 함.
  - 수불 처리는 CubeStation `backend/prepaid_db.py` 의 `charge_prepaid`/`use_prepaid` 와 동일 순서:
    마스터 `prepaid_card` UPDLOCK 조회(존재·중지·잔액 검증) → `MAX(ppce_no)+1` → `prepaid_card_entry` INSERT
    (증액 `ppce_st='S'`, 감액 `'U'`, 조정 후 누적 add/use/avb 스냅샷) → 마스터 누적액 UPDATE(증액 시 `ppc_avb_dt` 5년 연장).
    결제구분 `bc_st='J'`(조정) 신규 코드 — 현금 C/카드 D/온라인 O/간편 P/선불결제 S 와 구분, 결제수단 금액·`ppce_crg_amt` 는 0.
    (bsn_crg 의 `'A'`=간편결제와 겹치지 않도록 A 회피)
  - 요청 행 전체 단일 트랜잭션 — 한 건이라도 실패(미등록·중지·잔액부족)하면 전부 롤백하고 `errors` 반환.
    이관(−/+ 두 행) 부분 반영 방지.
  - API: `GET /api/etcRtv/prepaidCard/cardInfo`(카드 잔액 단건), `POST /cardAdjust`.
    백엔드에서도 등록 탭과 같은 권한(CC 계정 또는 브랜드 이상, R/S/U 불가) 검사.
    `ppcard_admin_yn` 은 세션·`/api/auth/me` 에 없어 프론트에서 항상 undefined → 기존 탭4/5 저장이 사실상 막혀 있는
    상태로 보임(이번 범위 외, 별도 확인 필요).
  - 화면: 카드번호 입력 시 현재 가용금액 자동 조회(행별 AbortController), 조정금액(+증액/−감액)·조정사유(필수)·
    조정일자(영업일, SingleDatePicker). 충전 세부 내역·카드 상세 팝업 결제구분에 `J→'조정'` 표시 추가.

## 2026-09-09

### [2026-09-09.08] 매장 POS 설정 2단계 — 수수신 API·토큰 + POS 공용 마스터
- **파일**: `db_scripts/shop_cfg_token_alter.sql`, `db_scripts/menu_pos_common.sql`,
  `backend/shop_cfg/accdt_token_auth.py`, `shop_cfg_dn_router.py`,
  `pos_common_cret_router.py`, `pos_common_cret_db.py`, `cfg_store.py`(공용 저장 2함수 추가),
  `__init__.py`, `frontend/src/PosCommonCret.jsx`, `frontend/src/Mdi.jsx`,
  `외부적용/db스키마/menu_cc.sql`(1줄, CP949 유지), `docs/shop_cfg_api.md`(신규 인계문서)
- **내용**:
  - **CubeStation 수수신 API 5종** (`/api/shop-cfg`): `check`(폴링) `download`(배포본)
    `ack`(적용 보고) `upload`(매장본 수신) `ping`.
    - 인증은 인증 DB 매장 테이블의 `SHOP_CFG_TOKEN` + `(SHOP_ACCDT_ID, SHOP_ID)` 헤더.
      기존 `shop_token_auth.py` 는 센터 DB `SHOP_API_TOKEN` 을 봐서 비연동 매장이 항상 401 이라
      쓸 수 없다. 기존 파일은 손대지 않고 `accdt_token_auth.py` 를 새로 만듦(인증 계약 분리).
      60초 캐시는 `shop_token_auth.py:75-104` 구조 복제.
    - **토큰 발급 API 는 만들지 않는다**. CubeStation 이 매장 인증 적용 시 이미 인증 DB를
      직접 UPDATE 하므로(`shop_base_accdt_db.py:287-300`) 거기서 자동 발급하게 안내
      (기존 토큰 설계 원칙 — deterministic 위조 방지).
    - `check` 는 **쓰기를 하지 않는다**. 전 매장 5분 폴링이 그대로 인증 DB 쓰기 부하가 되므로
      접속 기록은 `download`/`ack` 에서만 남긴다. 요약 테이블 PK 1행 시크로 끝난다.
    - `download` 는 `APPLY_ST='READY'` 인 것만, 참조 관계 순서(`shop`→`pos`→나머지)로 정렬해
      내려보낸다. 8MB 초과분은 `skipped` 로 빼고 나눠 받도록 안내.
    - 인증 조회가 `WHERE SHOP_ACCDT_ID=? AND SHOP_ID=?` 인데 PK가 `SHOP_ID` 로 시작해
      뒷부분을 훑으므로 `IX_SHOP_ACCDT_ID` 인덱스를 ALTER 스크립트에 포함(필수).
  - **POS 공용 마스터 화면**(`m_pos_common_cret`, 기본환경관리 1350, CC 마스터 전용):
    프린터 기종(`printer`)·기능 카탈로그(`component_entry`)는 운영 중인 모든 POS 가 같은
    목록을 쓰므로 매장별 설정에서 빼고 `SHOP_CFG_COMMON` 에 한 벌만 둔다. 매장 수만큼
    복제하지 않으므로 항목 하나 추가에 전 매장 행을 다시 쓰는 일이 없다.
    - 씨앗은 손으로 넣지 않는다. 기준 매장 CubeStation 이 `/upload` 로 한 번 올리면 초안으로
      들어오고 CC 마스터가 확인 후 배포 (표준 템플릿과 같은 사상, 운영 DB 직접 INSERT 금지).
    - 그리드 컬럼 정의도 백엔드가 준다. 길이·필수·PK중복·숫자 검증은 서버에서.
      화면에 안 보이는 컬럼(`cret_usrid` 등)은 저장 시 원본을 보존 — 매장 복원에 필요.
  - **인계문서 `docs/shop_cfg_api.md`** 작성. CubeStation 쪽 수정 9건을 파일·줄번호와 함께 명시
    (복원 순서·종류 매핑 확장, 평문 JSON 분기, 의사키 처리, 토큰 자동발급 등).
- **실행 필요**: `db_scripts/shop_cfg_token_alter.sql`(CUBE_ACCDT),
  `db_scripts/menu_pos_common.sql`(각 센터 DB)

### [2026-09-09.07] 매장 POS 설정 등록 (webCC → CubeStation 다운로드) 1단계 — 매장 옵션
- **파일**: `db_scripts/shop_cfg_create.sql`, `db_scripts/menu_shop_cfg.sql`,
  `backend/shop_cfg/` (`__init__.py`, `cfg_accdt_db.py`, `cfg_schema.py`, `cfg_store.py`,
  `shop_cfg_cret_db.py`, `shop_cfg_cret_router.py`), `backend/main.py`(라우터 등록 2줄),
  `frontend/src/ShopCfgCret.jsx`, `ShopCfgShopList.jsx`, `ShopCfgOptionTable.jsx`,
  `ShopCfgCopyDialog.jsx`, `frontend/src/Mdi.jsx`(2줄),
  `외부적용/db스키마/menu_cc.sql`(1줄, CP949 유지), `docs/매장POS설정_webCC관리_설계.md`
- **내용**: 대리점이 신규 POS 설치 시 매장 로컬 CubeStation 에서만 가능하던 옵션 설정을
  webCC 에서 만들고 매장이 내려받게 하는 기능의 1단계(매장 옵션 7탭, 138항목).
  - **저장 위치는 CUBE_ACCDT**. 센터 DB(CUBECENTER)가 아니다 — ASP(중앙 매출연동)를 쓰지 않는
    매장은 센터 SHOP 에 아예 없어서 전 매장을 한 곳에서 다룰 수 없다.
    접속은 `ddl_change_mng_db.py:33-38` 의 `WEBCC_AUTH_DB_CONN_STR` 패턴 재사용.
  - **매장 키는 SHOP_ACCDT_ID**(인증 아이디, 매장마다 유일). ⚠ `CUBE_ACCDT.dbo.SHOP.SHOP_ID`
    컬럼은 매장코드가 아니라 **사업자번호**다 — CubeStation 이
    `WHERE SHOP_ACCDT_ID=%s AND SHOP_ID=%s` 에 `(accdt_id, biz_no)` 를 바인딩한다
    (`auto_update.py:171`, `tablet_license.py:131`, `cdpos_auto_update.py:304` 등 4곳 동일).
  - **백업과 배포를 한 테이블에서 관리**. `SHOP_CFG_SNAPSHOT` 을 CUBE_ACCDT 로 옮기고
    `SRC_ST` 를 PK에 더해 매장본(SHOP)/배포본(WEBCC)을 별도 행으로 둔다. 두 방향이 서로
    다른 행을 쓰므로 덮어쓰기 충돌이 없고, 비연동 매장도 백업 대상이 된다(기존은 shop_cc_id
    없으면 백업 불가 — `config_backup_trans.py:202-205`). 화면에서 두 값 비교도 가능.
  - **직렬화는 CubeStation `config_backup_trans.py` 와 바이트 호환**
    (`{"<로컬테이블>": [{"<소문자컬럼>": 값}]}`, 값 변환은 `_conv`:47-65 동일 규칙).
    그래야 매장 쪽 복원 코드(`config_restore_db.py`)를 거의 안 고치고 쓴다.
    본문은 평문 JSON 기본, 200KB 초과분만 gzip+base64.
  - **배포본은 항상 완전한 행**. 매장 복원이 DELETE→INSERT 라 편집 항목만 보내면 나머지
    컬럼이 날아간다. base(기존 배포본 → 매장본) 위에 편집분을 덮어 저장한다.
    base 가 없으면 저장을 거부하고 [가져오기]를 먼저 하도록 안내.
  - **항목 정의는 백엔드 `cfg_schema.py` 가 유일한 원본**. JSON 저장이라 DB 타입 검증이
    없으므로 길이·선택지 검증을 서버가 하고, 화면은 `/schema` 로 받아 그린다.
    두 벌로 두면 갈라진다(CubeStation `PosOptionCret.jsx` 가 `ShopOptionCret.jsx` 상수를
    복사해 두 벌로 존재하는 전례). 타입·길이 근거는 `H:\CubeStation\참조\posdb\전체table.sql`,
    키·소속은 `shop_option_db.py:29-151` + `customer_option_db.py:20-42`, 라벨·선택지는
    `ShopOptionCret.jsx:45-350`. 컬럼 존재·길이 138건 전수 대조 완료.
  - **가상 항목은 실컬럼으로 환원**. 핸드폰 자동검색 4/8/11자리는 실제 컬럼이 아니라
    `pos.POS_SCN_VALUE` 20자 문자열의 해당 자리(`customer_option_db.py:50-60`)라,
    저장 시 문자열로 합성해 `pos` 행에 담는다. 의사키를 새로 만들지 않는다.
  - **복사 제외 항목**: 결제 대행사 식별자·매장비서 연동 자격·통신 포트/속도·프린터 지정 등
    매장 고유값 7건은 `copy: False` 로 표시해 가져오기에서 뺀다.
  - 권한: CC 마스터=전체 / 파트너=자기 대리점 매장 / 그 외=자기 본사 매장.
  - 메뉴: 매장관리 > POS 등록(1240) 아래 1242, menu_group=1 로 한 덩어리.
- **남은 것**: 2단계 다운로드 API(`/check`·`/download`·`/ack`)와 토큰, 3~5단계 나머지 설정 화면.
  CubeStation 수신 로직은 별도 저장소 작업. 설계·API 규격은 `docs/매장POS설정_webCC관리_설계.md`.

### [2026-09-09.06] 키오스크 옵션 기록 중단(코엑스점) — 원인 확정: CDPos 매출 전송에 BSN_GD_GDS 누락
- **파일**: `db_scripts/bsn_gd_gds_option_check_step2.sql`(원인 확정 주석 추가)
- **원인**: 코엑스점은 8/26 CubePOS → CDPos 전환. CDPos(CubeStation)의 매출 전송
  `H:\CubeStation\backend\realtime_trans.py::_transfer_one`이 본사로 올리는 테이블은
  `BSN_MST`/`BSN_GD`/`BSN_CRG`/`BSN_DST` 4개뿐이고 `BSN_GD_GDS`(옵션·세트 구성행)가 빠져 있음.
  삭제 목록(`for tbl in [...]`)·INSERT 모두 동일. 본사 DB에 매출을 INSERT 하는 코드는 이 파일 한 곳뿐.
  매장 로컬에는 정상 기록됨(`kiosk_db.py` → `common_bsn_insert.insert_bsn_gd_gds`, GD_ID=부모/GDS_ID=옵션).
  ⇒ 기록 누락이 아니라 **전송 누락**. 매장에는 있고 본사에만 없음. 전환일과 증상 시작일이 정확히 일치.
- **조치**: webCC 쪽 수정 없음(조회 화면은 정상). 수정은 **CubeStation 팀에서 진행**(2026-09-09 인계).
  전송 추가 시 주의: `fetch_bsn_gd`처럼 `GD_ID`·`GDS_ID` **둘 다** `goods.if_id` 본사코드 변환을 태워야
  하고, 재전송 중복 방지를 위해 삭제 목록에도 `BSN_GD_GDS`를 넣어야 함.
- **영향**: CDPos 전환 매장은 전환일부터 본사에 옵션행이 없어 키오스크 옵션조합 매핑·세트상품 분석이
  비어 보인다. [2026-09-09.03] 반품 승계 수정도 옵션행이 올라온 뒤에야 효과가 보임.
  8/26 이후 누락분은 매장 로컬에 남아 있으면 재전송으로 보정 가능(별도 판단).

### [2026-09-09.05] 키오스크 옵션 기록 중단(코엑스점) — 1차 진단 결과 반영 + 2차 진단 SQL
- **파일**: `db_scripts/bsn_gd_gds_option_check.sql`(결과 주석 추가), `db_scripts/bsn_gd_gds_option_check_step2.sql`(신규, 조회 전용)
- **1차 결과**: 코엑스점(INC07) 옵션행이 8/25까지는 하루 800~1,100행, 8/26부터 0행. 같은 기간 매출
  라인은 정상 발생. 부모코드 오기록(`GD_ID=GDS_ID`)은 전 기간 0건이라 과거 데이터 정정 건([2026-08-20.07])과
  무관하고, 다른 매장(INC06)은 8/26 이후에도 옵션행이 정상이라 브랜드 전체 문제도 아님.
  → "옵션행 자체가 안 들어옴"으로 확정. webCC(조회 쪽) 문제가 아니라 매장 단말/상품 구성 쪽 원인.
- **2차 진단 구성**: ① 일자별·주문단말별 매출 라인수와 옵션 유무(`bg_ord_pos_id` + `pos.pos_nm`) —
  단말 교체·키오스크 미사용 판별. ② 옵션 상품코드가 판매 라인으로 직접 찍히는지 — 키오스크가 옵션을
  별도 라인으로 기록하도록 바뀌었는지 판별. ③ 8/26~8/27 실제 영수증(1차 3번은 `TOP 60`이 8/25에서 잘려
  못 봤음). ④ `goods_special` 현황을 문제 매장 vs 정상 매장으로 비교. ⑤ 주요 기본품목의 `gd_spl_st`
  (세트 구분이 풀리면 키오스크 옵션 화면이 안 뜸). ⑥ `pos` 단말 구성·버전. ⑦ 옵션행 `IF_ID`/`CRET_USRID`
  비교(기록 주체 변경 여부).

### [2026-09-09.04] 키오스크 옵션 기록 중단(코엑스점) — 원인 판별용 진단 SQL 작성
- **파일**: `db_scripts/bsn_gd_gds_option_check.sql`(신규, 조회 전용)
- **내용**: "8/25까지는 온도·원두가 남는데 8/26부터 하루도 안 남는다"는 접수 건. webCC는 조회만 하는
  쪽이라 코드 정적 분석만으로는 판별 불가 → 운영DB DML 금지 원칙(CLAUDE.md 0번)에 따라 SELECT 전용
  진단 스크립트만 작성하고 실행은 사용자에게 요청. 증상이 같아 보이는 두 원인을 갈라내는 것이 목적:
  ① 옵션행(`BSN_GD_GDS`)이 아예 안 들어옴 → 키오스크 전송 또는 `goods_special`(세트 구성) 변경 문제.
  ② 옵션행은 있는데 `GD_ID`에 부모(기본품목) 대신 옵션코드(`GDS_ID`)가 들어감 → 리포트가
  `GD_ID`=기본품목 전제로 조인하므로 옵션이 사라진 것처럼 보임. 같은 증상의 과거 데이터를
  `db_scripts/bsn_gd_gds_update.sql`로 정정한 이력이 있어([2026-08-20.07]), 그 정정 실행 시점 이후
  새로 쌓인 데이터만 다시 어긋났을 가능성이 있음(POS 쪽 기록 로직은 그대로이므로).
  쿼리 구성: 매장코드 확인 / 일자별 옵션행수·부모코드 오기록수 / 같은 기간 매출 라인수 / 8·25 vs 8·26
  실제 행 대조 / 브랜드 전 매장 비교(코엑스점만인지) / `goods_special` 최근 변경분.

### [2026-09-09.03] 상품 합산 조회(키오스크 옵션조합 매핑) — 반품이 기본품목에 음수로 남던 문제 수정
- **파일**: `backend/bsnManagement/bsn_mst_hq_rtv_db.py`
- **내용**: 매핑 적용 시 판매는 목표 단품으로 넘어가는데 반품은 기본품목에 남아 수량이 음수가 된다는
  접수 건. 반품은 원주문과 **별개 전표**(`bsn_mst.b_rtn_st='C'`, 원주문 = `b_rtn_bsn_dt`/`b_rtn_bsn_no`)로
  기록되고 옵션(`bsn_gd_gds`)은 원주문 전표에만 남아, 반품 라인의 옵션조합이 비어 매핑 대상에서 빠지는
  것이 원인. `_inherit_return_options` 신설 — 옵션이 없는 반품 라인에 ① 같은 전표의 같은 상품 라인
  → ② 원주문 전표의 같은 상품 라인 순으로 **옵션조합만** 승계(수량·금액은 손대지 않음). 원주문이 조회
  기간 밖이면(어제 판매 → 오늘 반품) 필요한 전표만 매장·기간·전표번호로 좁혀 **한 번에** 추가 조회
  (전표별 N+1 조회 금지). 원주문에 같은 상품이 서로 다른 옵션조합으로 여러 라인이면 어느 라인의
  반품인지 원장에 근거가 없어 `_pick_opt_set`(많이 팔린 조합 → 옵션 수 많은 조합)으로 하나를 고른다.
- **함께 고친 것**:
  ① 옵션행을 상품코드가 아니라 **라인번호(BG_NO)** 기준으로 기본품목 라인에 붙이도록 변경 — 한 전표에
  같은 기본품목이 여러 라인(아이스 1잔 + 핫 1잔)이면 두 라인의 옵션이 한 덩어리로 섞여 매핑이
  어긋나던 문제. 상품코드로 라인이 특정되면 기존 동작 그대로라 회귀 없음.
  ② `BSN_GD_GDS.GD_ID`가 부모품목이 아니라 옵션코드로 잘못 기록된 데이터([2026-08-20.07])도
  라인번호로 부모 라인을 찾아 매핑되도록 보완.
  ③ 상품 마스터 조회의 `GD_ID IN (...)`를 1,000건씩 나눠 실행 — 기간·매장이 넓으면 판매 상품 수가
  SQL Server 파라미터 상한(2100)을 넘어 조회 자체가 실패할 수 있었음.
- **검증**: DB 접속 없이 가짜 커서로 5개 시나리오 확인(같은 날 반품 / 전날 판매·다음날 반품 /
  한 전표 2라인 분리 / 부모코드 오기록 복구 / 옵션 없는 일반 판매 무변화) 전부 통과.

### [2026-09-09.02] 매장근무 스케쥴 등록 — 상단 조회 옵션(사용여부·구분) 추가
- **파일**: `frontend/src/SuserWorkSkdCret.jsx`
- **내용**: 코드가 늘어나면 목록에서 원하는 항목을 찾기 어렵다는 요청으로 툴바 2열에 조회 옵션 추가.
  ① 사용여부 라디오(전체/사용/미사용) — `LIVE_YN='Y'` 만 사용, NULL·'N' 은 미사용으로 판정.
  ② 구분 드롭다운(전체 + 기존 `OPT_ST`: 시간제/전일/입사/퇴사/이동/시스템/기타).
  ③ 우측에 `표시건수 / 전체건수` 표기.
- **필터링 부작용 처리**: 서버 재조회 없이 프론트 필터(`filteredData` useMemo)로 처리하고,
  CLAUDE.md §14 규칙대로 `filteredRef.current` 를 `filteredData` 로 바꿔 셀 편집이 `_uid` 기준으로
  원본 행에 반영되게 함. 삭제 대상도 배열 인덱스(`data[selectedIdx]`) 대신 `selectedUid` 로 찾도록 변경
  (그리드 정렬·필터 시 다른 행이 지워지는 문제 예방). 필터 변경 시 선택 해제, 신규 행 추가 시에는
  필터를 전체로 되돌려 새 행이 숨지 않게 함.
- **스타일**: `toolbar-radio-group` + `filter-label` + 공용 `INPUT_STYLE` 사용(로컬 select 스타일 재정의 없음).

### [2026-09-09.01] 세트상품 등록 — 구성 순서 도움말·순서 직접입력·삭제 경고
- **파일**: `frontend/src/GoodsAddFctCret.jsx`
- **배경**: 세트 구성의 노출 순서가 **세트 분류 순 → 구성 순서**라는 규칙을 매장·운영에서 모르는
  경우가 많아, 다른 분류 사이로 행을 끌어 옮겼다가 저장 후 제자리로 돌아가는 것을 버그로 인식.
  근거: `goods_add_fct_cret_db.py.fetch_spl_detail` 의 `ORDER BY gsm.sort_no, gsm.gdsmr_nm, gs.sort_no, gs.gds_nm`.
- **도움말 버튼**: 세트 구성 헤더에 `❓ 도움말` 추가(`SortHelpPopover`). 순서 규칙, 순서 바꾸는
  두 가지 방법, 저장 후 삭제 시 주의사항을 안내. 구성 패널이 `overflow:hidden` 이라 body 포털 +
  `position:fixed` 로 띄운다.
- **순서 직접 입력**: 구성 그리드의 `sort_no` 를 `editable` 로 변경(드래그 외에 숫자 입력 가능).
  빈 값·문자는 0으로 보정. 저장 전에도 실제 순서를 보이게 하려고 `filteredSplDetail` 을
  백엔드 ORDER BY와 동일한 기준(세트 분류 순 → 구성 순서 → 상품명)으로 클라이언트 정렬.
  분류가 아직 없는 신규 행은 맨 아래 유지(끌어다 놓은 자리에 그대로 보이도록).
- **드래그 순서 변경**: 같은 세트 분류 안에서만 허용하고, 다른 분류로 놓으면 토스트로 이유 안내.
  기존에는 분류를 무시하고 그룹 전체를 10 단위로 재부여해 저장 후 순서가 어긋났다.
- **삭제 규칙**(요청): 저장 전 행은 그대로 제거, **이미 저장된 행은 경고 확인 후 삭제**.
  경고 문구 — 매장 포스에는 삭제가 반영되지 않으니 매장에서도 빼려면 `[사용]` 체크 해제 후 저장.
  행 삭제는 재조회 대신 해당 행만 화면에서 제거(편집 중이던 다른 행 유실 방지). 툴바 [삭제]
  (구성 전체)에도 같은 경고 적용, 저장 전 행만 있으면 경고 없이 제거.
- **행 선택 추적 방식 변경**: 배열 인덱스 → `_uid`. 순서 편집·정렬로 인덱스가 밀리면 엉뚱한 행이
  지워지던 문제 방지(§14 `_uid` 규칙).

---

## 2026-09-08

### [2026-09-08.14] 직원 근무표 관리 — 엑셀 일괄등록(업로드) + 근무표 일괄 저장 API
- **파일**: `frontend/src/SuserWorkMonImport.jsx`(신규), `frontend/src/SuserWorkMon.jsx`,
  `backend/suser_work/suser_work_mon_db.py`, `backend/suser_work/suser_work_mon_router.py`,
  `docs/manual/index.html`
- **배경**: 고객사(인케이코리아 인사총무팀) 요청. 직원 수가 많아 캘린더에서 한 명씩 클릭·드래그로
  배정하기 어려우니, 외부에서 작성한 스케줄을 업로드하거나 붙여넣어 일괄 적용하고 싶다는 요구.
- **일괄등록 창**: 화면의 [엑셀 전환]으로 내려받은 파일을 그대로 다시 올리는 흐름.
  - 입력: 엑셀 파일(드래그 또는 선택). ※ 붙여넣기 입력은 요청에 따라 제거(2026-09-09), 파일 업로드만 지원
  - 머리글 행은 날짜(1,2,3...)가 7개 이상 연속되는 행을 자동 탐색 → 제목 행이 있어도 인식
  - 직원 매칭: 내보내기에 **직원ID 열을 맨 오른쪽에 추가**해 정확히 매칭. 열이 없으면 직원명
    (`홍길동 (정)` → `홍길동`)으로 찾고, 동명이인이면 그 행은 건너뛰고 경고
  - 시프트 매칭: 약어(SUWS_PRT_NM)/명칭(SUWS_NM)/코드 중 아무거나, 공백·대소문자 무시
  - '근무자', '시간합' 등 합계 행과 요약 열은 자동 제외
  - 미리보기: 배정/해제/직원 수 + 직원별 요약표 + 무시된 값 경고. **빈칸=해제** 옵션(기본 ON)
  - [화면에 적용] → 캘린더에 먼저 반영(드래그 배정과 같은 미저장 상태) → [저장]으로 확정.
    적용 시 현재 근무표와 **실제로 달라지는 칸만** 변경 목록에 넣어 불필요한 UPDATE/DELETE를 막는다
- **일괄 저장 API**: `POST /api/suser-work-mon/bulk-assign` + `save_month_assignments()` 신설.
  기존 저장은 셀 1건당 API 1회라 한 달치(직원 30명 × 31일 ≈ 930건)를 올리면 요청이 900번 넘게 나간다.
  한 요청에 모아 처리하고 1,000건마다 중간 커밋(락 최소화), 프론트는 2,000건씩 분할 전송(서버 상한 5,000).
  시프트 시작·종료 시각은 클라이언트 값을 믿지 않고 서버에서 마스터를 조회해 채운다(매장 우선, 없으면 본사 ALL).
  기존 드래그 배정 저장도 이 API로 교체 — 단건 `/assign`, `/remove`는 호환용으로 유지.
- **해제 안전장치**: 배정 해제는 기존 `remove_shift`와 동일하게 `SUW_FM_TM IS NULL` 조건 —
  **이미 출근을 찍은 날은 지워지지 않는다**.
- **매뉴얼**: 9.3 직원 근무표 관리에 '엑셀 일괄등록' 절 추가.

### [2026-09-08.13] 유통형 상품등록 — [신규] 버튼을 바코드 기반 간편등록 창으로 교체
- **파일**: `frontend/src/GoodsRetailCretDialog.jsx`(신규), `frontend/src/goodsRetailDefaults.js`(신규),
  `frontend/src/GoodsRetailCret.jsx`
- **배경**: [신규]를 누르면 47컬럼 그리드 맨 위에 빈 행이 생겨 "어디를 채워야 하는지 모르겠다"는
  사용자 피드백. 참고 원본은 `H:/CubeKiosk/frontend/src/components/GoodsRegPopup.jsx`
  (무인매장 입고 화면의 상품등록 팝업).
- **내용**: [신규] → 간편등록 창. 바코드를 스캔·입력하고 Enter 치면 `/api/goods-cret/by-barcode`로
  조회해 **있으면 불러와 수정, 없으면 신규 등록**. 입력 항목은 바코드·분류·상품명·판매단가·매입단가·
  부가세·재고관리 유형·안전재고·사용여부 8가지로 압축하고 나머지 50여 컬럼은 코드 기본값 처리.
  하단은 `[저장 및 계속]`(폼 비우고 바코드 포커스) / `[저장 및 닫기]` 2개. **그리드 인라인 편집은 그대로 유지.**
- **⚠ 기존 값 보호 (이 작업의 핵심)**: 백엔드는 `_chg`(바뀐 컬럼 목록)가 없으면
  `_update_bind`로 100개 넘는 컬럼을 통째로 덮어쓴다(`goods_cret_db.py:679-691`).
  그런데 `by-barcode`는 20개 필드만 반환(`:138-170`)하므로 그대로 저장하면 원산지·메모·판매기간·
  포인트 설정이 NULL로 날아간다. → **수정 경로는 사용자가 실제로 바꾼 항목만 `_chg`에 담아 전송**,
  바뀐 게 없으면 저장 자체를 거부. 부분 UPDATE는 `is_own_shop`일 때만 동작하므로
  `row.shop_id = target_shop_ids[0]`을 강제(`:647-652`).
- **저장**: 기존 `saveGoodsChunked` 재사용(1건). `reserve-ids` 사전 채번으로 응답 유실 후 재시도해도
  같은 gd_id로 들어가 중복 등록이 안 된다. 실패 시 채번된 번호를 창에 돌려줘 재시도 멱등 유지.
- **그리드 반영**: 신규는 맨 위에 추가(대·중분류 ID도 심어 분류 필터에 걸려 사라지지 않게 — 기존
  `doNew`의 누락 버그). 수정은 해당 행만 patch하되 목록에서 따로 고쳐둔 미저장 변경(`_chg`)은 보존.
  목록에 없는 상품 수정은 **행을 넣지 않고** 재조회 안내(20필드짜리 불완전 행이 [분배]되면 2차 사고).
  저장 직후 스냅샷(`savedSnapshot`)을 해제해야 새 행이 보인다.
- **바코드 입력**: USB 리더기(키보드+Enter) + 수기 입력. Enter는 화면 상태가 아니라 입력칸 DOM 값을
  직접 읽는다(React 배칭 회피). blur/[조회] 버튼도 트리거하되 `lastLookedUpRef`로 중복 조회 차단.
  버튼은 `onMouseDown` 차단으로 blur 조회가 먼저 튀지 않게 함. **F2**로 바코드 칸 복귀(다른 칸에
  포커스가 있을 때 스캔하면 그 칸에 값이 박히는 사고 방지). 한글 IME 감지 경고. 카메라 스캔은 제외.
- **재사용**: `CategorySelectDialog`(창 전용 인스턴스 — 화면 상단 분류 필터와 분리),
  `saveGoodsChunked`, `/api/barcode-rule/generate`(CLAUDE.md §18), `Toast`/`AlertDialog`/`ConfirmDialog`,
  `INPUT_STYLE`, `numFmt`. **백엔드 변경 없음.**

### [2026-09-08.12] 유통형 상품 신규행 기본값 6종 보정 (NULL 등록 방지)
- **파일**: `frontend/src/goodsRetailDefaults.js`, `frontend/src/GoodsRetailCret.jsx`
- **내용**: PC 유통형 `doNew`의 기본값 세트에만 빠져 있어 NULL/0으로 등록되던 값을 채웠다.
  `gd_prs_yn='Y'`, `gd_sorder_yn='Y'`, `gd_sorder_uc=0`, `gd_safety_stk_qty=0`,
  `gd_barcode2=null`, `tablet_use_yn='N'`,
  판매기간 `gd_bsn_fm_dt='2000-01-01 00:00:00'` / `gd_bsn_to_dt='2099-12-31 00:00:00'`.
- **근거**: 해당 컬럼은 모두 `goods_cret_db.py`의 `insert_cols`에 포함돼 있고, `_val`(`:508-519`)이
  없는 키를 숫자면 0·문자면 NULL로 바인딩한다. 모바일 `GoodsRetailCretMobile.buildNewItem`(`:211-242`)과
  외식형 `GoodsCret`(`:439`)에는 있는데 PC 유통형에만 없어 화면마다 등록 결과가 달랐다.
- **함께**: 기본값 세트·재고관리/VAT 선택지·마진율 계산식을 `goodsRetailDefaults.js`로 추출.
  그리드와 간편등록 창이 같은 상수를 참조해 선택지가 어긋나지 않게 했다.


### [2026-09-08.11] 상품 PLU 관리 — 타매장 PLU 복사 기능 추가
- **파일**: `backend/master_data/goods_easy_cret_db.py`, `backend/master_data/goods_easy_cret_router.py`,
  `frontend/src/PluShopCopyDialog.jsx`(신규), `frontend/src/GoodsEasyCret.jsx`, `frontend/src/GoodsEasyCret.css`
- **배경**: 같은 브랜드에서 매장이 신규 오픈하면 PLU(POS 상품버튼) 구성을 처음부터 다시 만들어야 했다.
  기존 매장이나 본사 기준(`shop_id='ALL'`) 구성을 통째로 가져올 방법이 없어 소분류·상품·색상·순서를
  손으로 재입력하고 있었다.
- **내용**: 툴바에 [📋 타매장 PLU 복사] 추가. 2단계 대화상자 —
  ① 원본매장(ALL 가능)/받을매장(1곳) 선택 → ② 무엇이 바뀌는지 미리보기 후 [전송].
  - 신규 엔드포인트 3개: `GET /shop-sel`, `GET /copy-preview`(쓰기 없음), `POST /copy-execute`
  - 복사 범위는 **원본 매장 `goods_transform.gd_id` 집합**(= PLU분류 버튼에 올라간 상품)으로 한정.
    매장 상품 전체 복사는 상품등록 화면의 분배 기능이 담당하므로 중복 제공하지 않음.
  - `goods`: 없으면 INSERT, 있으면 상품명·단가·화면표시 속성(색/글자/순서/소분류)만 UPDATE.
    재고·부가옵션·프린터·세금·바코드·영업요일 등 매장 고유 설정은 SET 절에서 제외.
  - 분류(대/중/소): 복사 대상 상품이 참조하는 것만 역추적해 없으면 생성(`goods_kind_cret_db._upsert_*` 재사용),
    이미 있는 소분류는 화면설정(색·칸수·줄수·글자크기·순서)만 원본에 맞춤.
  - `goods_transform` / `goods_transform_minor`: 받을매장 것을 전부 DELETE 후 원본 그대로 INSERT(전체 교체).
    `gdtmr_id`·`gdmr_id`·`gdt_no`는 **재채번하지 않고 원본 값 유지** — 전체 교체라 PK 충돌이 없고,
    재채번하면 실행마다 번호가 달라져 멱등성이 깨진다.
- **설계 근거**:
  - 컬럼 목록을 하드코딩하지 않고 `sys.columns`에서 읽어 `INSERT..SELECT` 생성 → 컬럼 추가 시 NOT NULL 누락 방지.
    상품명·다국어명이 파이썬을 거치지 않아 인코딩 문제도 없음(그래서 `setencoding('utf-16-le')` 전환을 하지 않는다.
    전환하면 문자 파라미터가 ntext로 바인딩돼 varchar 비교가 깨지고(8180) `_upsert_*`까지 영향).
  - 락 승격 방지: goods INSERT는 IN 1000개 청크마다 커밋, UPDATE는 500건마다 커밋,
    `goods_transform` 삭제는 `DELETE TOP(500)` 루프. 가상PLU 삭제+등록만 원자성이 중요해 한 트랜잭션.
  - 전 단계 멱등(NOT EXISTS / 변경분만 UPDATE / 전체 교체) → 중간 실패 후 재실행해도 중복이 안 생김.
  - 원본 `shop_id='ALL'`은 **등호 바인딩**. `CASE ISNULL(?,'ALL')` 패턴은 'ALL'을 전매장 합산으로 해석하므로
    여기선 금지(풀스캔 유발). 이 기능의 'ALL'은 실제 저장된 본사 기준 row의 shop_id 값이다.
  - 받을매장 상품은 `live_yn` 무관 전체를 읽는다. 중지된 같은 `gd_id`를 '없는 상품'으로 보면 INSERT에서 PK 위반.
  - `ccu_st in ('S','U')`(매장/업로드전용 계정)는 버튼 숨김 + 서버 403 차단.
- **주의**: 원본에 PLU분류가 0건이면 받을매장 것을 지우지 않고 건너뛴다(서버에서 재확인).
  받을매장의 POS 수신 설정이 '본사'/'수신안함'이면 미리보기에 경고 배너 표시(차단은 안 함).

### [2026-09-08.10] 모바일 유통형 상품등록 — 키오스크 옵션 제약(KIOSK_YN='Y') 해제
- **파일**: `외부적용/db스키마/menu_cc.sql` (214행)
- **내용**: 모바일(`PLATFORM_ST='M'`) `m_good_retail_cret` 만 `KIOSK_YN='Y'` 로 등록돼 있었다.
  §17 OR 패턴상 이 값은 `유통 브랜드 AND 키오스크 옵션 ON` 을 뜻해서, 키오스크를 안 쓰는 유통
  브랜드는 모바일에서 유통형 상품등록 메뉴 자체가 안 보였다. PC(139행)는 원래 `'N'` 이라
  모바일만 조건이 달랐던 것. `'N'` 으로 통일.
- **근거**: 운영 조회 결과 유통 브랜드 18곳 중 `KIOSK_YN='N'` 이 1곳 → 해당 브랜드가 실제 피해.
  상품등록은 키오스크와 무관한 기능이라 제약을 둘 이유가 없음.
- **반영**: `SYS_MENU` 전체 리프레시 스크립트이므로 아래 UPDATE 1건만 실행해도 동일.
  ```sql
  UPDATE SYS_MENU SET KIOSK_YN = 'N'
   WHERE H_ID='ALL' AND S_ID='ALL' AND PLATFORM_ST='M' AND MENU_ID='m_good_retail_cret';
  ```


### [2026-09-08.09] 상품등록 화면(외식형/유통형) 노출을 접속 ID 기준으로 전환
- **파일**: `backend/menu_db.py`, `backend/menu_router.py`, `backend/common_shop_db.py`,
  `backend/shop_mng_db.py`, `frontend/src/CcUserCretRtv.jsx`
- **배경**: `m_good_cret`(상품 등록, `BSN_TYPES='FOOD'`) / `m_good_retail_cret`(유통형 상품 등록,
  `BSN_TYPES='RETAIL'`) 의 노출이 **소속 브랜드의 `SUBSIDIARY.BSN_TYPE`** 하나로만 결정되고 있었다.
  Mdi 의 메뉴 로딩 `useEffect` 의존성이 `[user]` 뿐이라 툴바에서 브랜드를 바꿔도 메뉴가 재조회되지
  않아, 외식·유통 브랜드를 함께 관리하는 계정은 둘 중 하나를 볼 수 없었다.
- **내용**: 이미 존재하던 `cc_user.ccu_rtv_st`(세션 키 `sct_rtv_st`, `'F'`외식형 / `'R'`유통형 /
  `'A'`전체사용)를 메뉴 업종 필터에 연결. `menu_db._resolve_user_bsn_type()` 이 F/R/A 를
  `FOOD`/`RETAIL`/`ALL` 로 변환하고, SQL 업종 조건을 **접속 ID 지정 > 브랜드 업종** 순으로 바꿨다.
  `'A'` 는 업종 조건 자체를 통과시켜 두 화면 모두 노출. 세션에 브랜드가 없는 관리자·마스터 경로
  (필터 우회 분기)에도 F/R 지정 시에만 동일 조건을 적용.
- **하위호환**: `common_shop_db.fetch_cc_user_info` / `shop_mng_db` 의
  `ISNULL(ccu_rtv_st, 'F')` → `ISNULL(ccu_rtv_st, '')` 로 변경. 기존값 `'F'` 디폴트를 두면
  `ccu_rtv_st` 가 NULL 인 **유통 브랜드 사용자 전원이 외식형으로 굳어져 유통형 상품등록이 사라진다.**
  빈값 = 미지정 = 종전대로 브랜드 업종 기준이라 기존 사용자 동작 변화 없음.
  (`sct_rtv_st === 'R'` 만 보는 `BmBgBcBdDay.jsx` 는 `'F'`/`''` 둘 다 false 라 영향 없음)
- **CC사용자 등록**: `CcUserCretRtv.jsx` **기본 정보** 섹션에 `상품등록 유형` 드롭다운 추가
  (브랜드 업종 따름 / 외식형 / 유통형 / 전체) + 그리드 컬럼 `상품등록유형` 추가 + 신규행 기본값 `''`.
  `shop_mng_db` 의 cc_user INSERT/UPDATE 에 `ccu_rtv_st` 컬럼이 빠져 있어 함께 추가(기존엔 조회만 됐음).
- **적용 시점**: 메뉴는 로그인 시 세션값으로 필터되므로, 값을 바꾼 사용자는 **재로그인해야 반영**된다.


### [2026-09-08.08] QR 카드 글자를 아웃라인(패스)으로 변환 — 인쇄소 글꼴 경고 해결
- **파일**: `frontend/tools/outline_card_svg.py`(신규),
  `frontend/src/assets/table-qr-card-78x109mm-bleed-outlined.svg`(신규),
  `frontend/src/assets/table-qr-card-78x109mm-bleed.svg`(삭제), `frontend/src/QrCardIssue.jsx`
- **증상**: 인쇄소에서 판 SVG 를 Illustrator 로 열면 *"이 문서는 사용할 수 없는 글꼴이나 문자를
  사용하고 있거나 원래 지정한 포맷과 다른 글꼴이나 문자를 사용하고 있습니다 / sans-serif"* 경고가
  뜨고 글자가 다른 글꼴로 대체됐다. 카드 SVG 가 Pretendard 를 **이름으로만** 참조하는데
  인쇄소 PC 에 그 글꼴이 없어서다.
- **해결**: 글자를 미리 **벡터 패스로 변환(아웃라인)**. 인쇄소 요청은 "이미지화"였지만
  래스터 이미지로 만들면 인쇄 품질이 떨어지므로 벡터 패스로 처리했다 — 글꼴 없이도 모양이
  그대로 나오면서 해상도 손실이 없다.
  - `frontend/tools/outline_card_svg.py`: fontTools 로 Pretendard 글리프를 뽑아 `<text>` →
    `<path>` 변환. 디자이너에게 새 SVG 를 받을 때마다 한 번 돌리면 된다.
    C2PA 메타데이터·시안 안내문구·글꼴 속성도 같이 제거. `--badge` 로 배지 패스만 뽑을 수 있다.
  - QR 중앙 cubeQR 배지는 화면 코드가 런타임에 그리므로, 배지 패스를 상수(`BADGE.path`)로
    넣고 배지 중심으로 `translate` 해서 쓴다.
  - 결과 SVG 에 `<text>` 0개 · `font-family` 0개 · `<metadata>` 0개.
- **위치 정확도 검증**: 변환 전/후 카드를 같은 조건(780px = 1mm당 10px)으로 렌더해 글자
  경계상자를 비교 → **x0/x1/y0/y1 차이가 전부 0~1px(0.1mm)**. letter-spacing 과
  text-anchor="middle" 계산이 브라우저와 일치함을 확인. 잉크 픽셀 수가 1~2% 준 것은
  글꼴 힌팅 유무에 따른 안티에일리어싱 차이라 인쇄에는 영향 없다.
- **판 재검증**: 150장 → 3판, 좌표 오류 0건 · 간격 6.000mm · 판에서 뽑은 QR 디코드 79/80.
- **용량 영향**: 한글 글리프가 패스로 들어가면서 판 1장 **534KB → 2.16MB**(카드 1장 약 30KB).
  100장 주문 = 2판 ≈ 4.4MB 라 실사용엔 문제없다. 화면 [발행 결과]에 **ZIP 크기(대략)** 를
  표시하도록 추가.
  - `<defs>`+`<use>` 로 카드 도안을 한 번만 정의하면 판이 460KB 로 줄지만, 지금 고치는 문제가
    바로 Illustrator 호환이라 **평면 구조를 유지**했다.
- **비고**: 새 디자인 SVG 에는 `id="qr-slot"` 이 원래 없다. 앞서 넣어 둔 41×41mm 크기 기반
  슬롯 탐색 폴백이 이 경우를 받아 준다.

### [2026-09-08.07] 모바일 테이블 QR카드 등록 — 미표시 테이블(STB_DP_SPC_YN='N') 제외
- **파일**: `backend/master_data/stable_cret_db.py`, `backend/master_data/stable_cret_router.py`,
  `mobile-frontend/src/StableQrCretMobile.jsx`
- **내용**: `fetch_list` 에 `hide_dp_n` 파라미터 추가. `'Y'` 면
  `AND (stb_dp_spc_yn IS NULL OR stb_dp_spc_yn <> 'N')` 조건이 붙어 미표시로 지정한 테이블이 빠진다.
  모바일 [테이블 QR카드 등록] 화면만 `'Y'` 로 호출하고, **PC 테이블등록 화면은 편집 대상이라
  전부 보여야 하므로 기본값 `'N'`(안 뺌) 유지** — 기존 동작 변화 없음.
- **NULL 처리**: `STB_DP_SPC_YN` 은 `varchar(1) NULL` 에 기본값이 NULL 이라 대부분의 행이 NULL 이다.
  `stb_dp_spc_yn <> 'N'` 만 쓰면 3값 논리 때문에 **NULL 행이 통째로 사라진다.**
  `IS NULL OR` 를 같이 둬서 NULL·빈값은 '미지정'으로 보고 남긴다.
  (`live_yn` 은 NOT NULL 이라 NULL 체크가 불필요한 것과 다른 경우다.)
- **비고**:
  - 컬럼명 확인: `STABLE` 에 `DP_YN` 이라는 컬럼은 없다. 스키마
    (`외부적용/db스키마/stable.sql`)의 표시·사용 관련 컬럼은 `LIVE_YN`(NOT NULL, 이미 'Y'만 조회),
    `STB_USE_YN`, `STB_DP_SPC_YN` 뿐이고 이 중 **`STB_DP_SPC_YN`** 으로 확인받았다.
  - `save_list` 는 고정 컬럼 목록으로만 INSERT/UPDATE 하므로, SELECT 에 `stb_dp_spc_yn` 을
    추가해도 PC 화면 저장이 이 값을 덮어쓰지 않는다.
  - SQL 은 f-string 으로 조립하지만 삽입되는 건 하드코딩된 조건문 2가지뿐이고,
    바인딩 파라미터(6개)는 그대로다.
- **검증**: `py_compile` 통과. `fetch_list` 를 가짜 커서로 실행해 `hide_dp_n` `N`/`Y` 두 경우의
  생성 SQL·파라미터를 확인(조건절만 붙고 파라미터 동일). 모바일 `eslint` 통과.

### [2026-09-08.06] cubeQR URL 을 전용 서브도메인(qr.cube-tech.co.kr)으로 변경
- **파일**: `frontend/src/QrCardIssue.jsx`, `frontend/src/ShopCret.jsx`,
  `db_scripts/stable_qr_code_alter.sql`(주석), `backend/master_data/stable_cret_db.py`(주석)
- **배경**: cubeQR 이 `www.cube-tech.co.kr` 하위 경로에서 전용 서브도메인 `qr.cube-tech.co.kr`
  (별도 인증서)로 이전. 서브도메인이라 `/qr-` 접두어가 중복이어서 함께 제거(cubeQR 팀 확정).
- **내용(기능 영향 2곳)**:
  - `QrCardIssue.jsx` `DEFAULT_BASE`: `https://www.cube-tech.co.kr/qr-app` →
    **`https://qr.cube-tech.co.kr`**. 링크는 `${base}/q/{코드}` 로 조립되므로 접두어만 뺐다.
  - `ShopCret.jsx` `ADMIN_QR_URLS.CUBEQR`: `.../qr-admin/login` →
    **`https://qr.cube-tech.co.kr/admin/login`**.
  - 나머지 2곳은 주석의 예시 URL 갱신(기능 무관).
- **손대지 않은 것**:
  - `QR_VERSION`·`EXPECT_MODULES`·`SLOT_SIZE_MM` — **41칸 유지가 인쇄 설계의 목적**이라 그대로.
    URL 이 49자 → 41자로 짧아져 자동이면 버전 5(37칸)로 떨어지지만, 버전 6 고정이라 41칸 유지.
    이 이유를 코드 주석에 명시했다(예전 주석은 "URL 49자라서 버전 6"이라 오해 소지가 있었다).
  - **DB 마이그레이션 불필요** — `STABLE.STB_QR_CODE` 는 코드 12자만 저장하고 URL 을 담지 않는다.
  - **CORS 무관** — cubeQR 은 서버 간 호출(`shop_direct/qr_router.py`, `X-Shop-App` 토큰 인증)이라
    브라우저 Origin 이 아니다. `main.py` 의 `allow_origins` 는 손댈 필요 없다.
  - `www.cube-tech.co.kr` 이 남은 다른 곳(webcc/·webcc-mobile/·nginx.conf·CORS·FTP)은 webCC 자체
    호스팅이라 이번 변경과 무관.
- **검증**: 새 URL(41자)로 150장 발행 → **버전 6 고정으로 41칸 유지, 1칸 = 1.0000mm**(자동이면
  37칸/1.1081mm 였음). 판 3장 좌표 오류 0건·간격 6.000mm·판에서 뽑은 QR 디코드 80/80.
  백엔드 `normalize_qr_code` 에 **6가지 표기**(새 URL·소문자·**구 URL**·쿼리 포함·코드만·하이픈
  표기)를 넣어 150코드 × 6 = **900건 전량 통과** → **이미 인쇄된 구 URL 카드도 그대로 등록된다.**

### [2026-09-08.05] QR 카드 납품물을 낱장에서 910×900mm 인쇄 판(조판)으로 변경
- **파일**: `frontend/src/QrCardIssue.jsx`
- **배경**: 인쇄소와 합의된 납품 형태가 낱장 SVG 가 아니라 **910×900mm 전체 판**이고,
  카드 사이를 **가로·세로 6mm** 씩 띄워야 한다.
- **간격 기준(사용자 확인)**: **도련 포함 78×109mm 사각형끼리 6mm**. 따라서 재단선(74×105)
  끼리는 10mm 가 된다. → 격자 **10열 × 7행 = 판당 70장**, 판 여백 좌우 38mm·상하 50.5mm.
  (재단선끼리 6mm 로 잡으면 11열×8행 88장이 되지만, 합의는 도련 기준.)
- **내용**:
  - 카드 SVG 를 통째로 만들던 것을 **알맹이(`<svg>` 안쪽)만 만들도록 분리**(`splitBg`,
    `buildCardBody`). 판은 이 알맹이를 `<g transform="translate(x,y)">` 로 격자에 앉힌다
    (`buildSheetSvg`). 카드마다 반복되면 지저분한 `<title>` 은 떼고 판에 하나만 붙인다.
  - **ZIP 에는 판 SVG 만** 넣는다(사용자 확인) — `sheet-01.svg`, `sheet-02.svg` … + `index.csv`
    + `batch.json` + `_proof.html`. 낱장 파일은 넣지 않는다.
  - `index.csv` 에 **`sheet,row,col`** 컬럼 추가 → 어느 판 몇 행 몇 열의 카드인지 추적 가능.
    화면 그리드에도 `판`·`판 위치` 컬럼 추가.
  - 툴바 장수 옆에 **"→ 3판 (마지막 판 60장, 10칸 빔)"** 처럼 판 수를 미리 보여준다.
    우측 패널에 판 규격(판 크기·격자·간격·여백) 요약 추가. `batch.json` 에도 판 정보 기록.
  - **화면 미리보기는 기존대로 카드 1장 기준**(사용자 요청) — 디자인 확인용.
- **검증**: 200장 발행 → 3판(70+70+60). 판 SVG 를 XML 파싱해 변환행렬을 합성한 결과
  **카드 좌표 오류 0건**, 가로·세로 간격이 정확히 **6.000mm**, 전 카드가 판 안쪽(0~910, 0~900).
  판에서 뽑아낸 QR 디코드 79/80(기존과 같은 디텍터 오차). ZIP CRC·`Expand-Archive` 통과.
  판 1장 SVG 534KB, 200장 ZIP 1.51MB.

### [2026-09-08.04] QR 카드 배경을 도련(재단여유) 포함 78×109mm 로 교체
- **파일**: `frontend/src/assets/table-qr-card-78x109mm-bleed.svg`(신규),
  `frontend/src/assets/table-qr-card-74x105mm.svg`(삭제), `frontend/src/QrCardIssue.jsx`
- **배경**: 인쇄소가 재단 여유분(도련)을 요구해 디자인이 74×105mm → **78×109mm(사방 2mm 도련,
  재단 후 74×105mm)** 로 커졌다. 원본은 `외부적용/table-qr-card-peach-soft-78x109mm-bleed.svg`.
- **새 배경의 구조 차이 때문에 조립 코드를 손봐야 했다**:
  - 카드 내용 전체가 `<g transform="translate(2 2)">` 로 감싸여 있다 → 배지를 문서 끝에 붙이면
    2mm 어긋난다. **QR 과 배지를 슬롯 자리에 함께 끼워 넣도록** 변경(같은 그룹이라 도련 이동을
    똑같이 따라가고, 바로 뒤에 오므로 QR 위에 그려진다).
  - 슬롯 사각형에 `id="qr-slot"` 이 없다 → id 없으면 **41×41mm 사각형을 슬롯으로** 찾도록 보완
    (cubeQR `gen_qr_cards.py`의 `load_background` 와 같은 규칙).
  - **C2PA 서명 메타데이터 8KB** 와 "QR 코드 배치 영역 41×41mm" 시안 안내문구를 제거
    (`sanitizeBg`). 안 지우면 카드 한 장이 16KB로 불어나고 인쇄용으로도 부적절하다.
    → 배경 9,882B → 1,665B, 카드 1장 8KB.
  - `toPreview`·미리보기 비율·`batch.json` 을 viewBox 에서 읽은 실제 치수 기준으로 일반화.
- **재단선 점선은 기본 제외**: 새 배경 맨 뒤에 재단 위치 점선 가이드가 들어 있는데, 재단 오차로
  카드에 남을 수 있어 납품물에서는 뺀다. 화면의 **[재단선 점선 표시]** 체크박스로 켤 수 있다
  (검수·인쇄소 요청 시). 선택값은 `batch.json` 의 `trim_guide` 에 기록.
- **검증**: 200장 생성 → 카드 SVG 를 XML 파싱해 변환행렬을 합성한 결과 QR 절대위치 **(18.5, 49.6)
  41mm·1모듈 1.0000mm**, 재단 영역(2,2)-(76,107) 안쪽. **QR 중심과 배지 중심이 200장 전부 일치**
  (도련 이동이 배지에도 제대로 적용됨). 디코드 199/200 으로 교체 전과 동일. 재단선 켠 경우도 정상.

### [2026-09-08.03] 사용자 매뉴얼(docs/manual/index.html) 보완 - v1.5 → v1.6
- **파일**: `docs/manual/index.html`
- **배경**: 매뉴얼 최종 반영이 2026-08-12(커밋 f06bebd)이라 그 이후 개발분과, 그 전부터 누락돼 있던 화면이 함께 빠져 있었다. `외부적용/db스키마/menu_cc.sql`의 전체 메뉴 목록과 매뉴얼 목차를 대조해 누락 화면을 찾고, `update_list.md` 2026-08-13~09-08 항목으로 변경 내용을 채웠다.
- **신규 절(10개 + 신규 장 1개)**:
  - 3.14 실시간 판매 분석 / 4.13 폐기율 분석 / 4.14 재고 로스 감사 / 4.15 생산 준비 가이드
  - 7.12 세트상품 옵션 매핑설정(포함매칭 설명 포함) / 8.15 할인쿠폰 등록 / 8.16 온라인결제 등록
  - 9.10 직원별 출퇴근 조회 / 10.10 점간이동 등록 / 11.4 DB 변경관리 / 11.5 QR 카드 발행
  - **14장 생산관리 신설**(14.1 생산수량 등록·14.2 생산 조회·14.3 생산품 등록) → 기존 FAQ 14 → 15로 이동
  - 모바일 8절 추가: 12.9 출퇴근 · 12.10 폐기 일괄등록 · 12.11 점간이동 · 12.12 생산수량 · 12.13 태블릿 상품 관리 · 12.14 매장 체크리스트 · 12.15 테이블 QR카드 등록 · 12.16 알림 설정
- **기존 절 보완**: 1.5 대시보드(개점 현황·CC 전용 버튼) 신설 / 3.1 결제 POS 컬럼·매장 다중선택 / 3.4 엑셀 등록·선택삭제(권한·중복 건너뜀) / 3.8 매장 다중선택·정렬 토글·소계 계산식 / 5.1 3탭 + 키오스크 옵션조합 매핑 적용 / 7.1·7.2 저울단가·중량금액단가·다국어 설명 / 7.3 신규·수정 판별 규칙(작성한 항목만 반영, 사용여부 유지, 청크 진행률) / 7.8 드래그 정렬·소분류·가상분류·[사용중만] 위치 / 7.9 분류구분 라디오 / 7.10 탭 3개 + 저울 바코드 설정 / 8.1 QR 오더 유형(찬다·큐브QR·매장비서) / 9.1 시프트 배지·퇴근X·기기번호 / 13.1 일괄등록 권한 안내
- **정정(기존 매뉴얼 오류)**:
  - 3.3 "일 분류별 매출현황" → **일 매출 통합현황**(영수증 단위 통합 + 우측 영수증 패널)
  - 3.4 "기간별 매출 조회" → **마감 매출 조회**, 탭 목록도 실제(조회/엑셀 등록) 로 교체
  - 3.7 "월별 조회" → **달력 조회(월별)**
  - 3.11 "배달 조회" → **할인 조회**(5탭). 모바일 12.2 표의 '배달 조회' 도 동일 수정
  - 12.1 "하단 탭 메뉴" → ☰ **좌측 슬라이드 메뉴**(2026-09-08.02 에서 `BottomNav.jsx` 미사용 확인)
- **표기 원칙(사용자 요청)**: 매뉴얼에는 **테이블명·컬럼명을 쓰지 않는다.** 기존에 남아 있던 내부 명칭 표기도 전부 화면 용어로 교체(브랜드(S_ID)/시프트 코드/구분/사번/GPS 원본 보존 문구/논리삭제 설명 등). 검증: 대문자_스네이크 토큰 0건, `<code>` 안 소문자_스네이크 0건.
- **부가**: 배지 스타일 3종 추가(`.badge.new`/`.badge.bakery`/`.badge.staff`), 목차·버전(v1.6)·최종 업데이트일(2026-09-08) 갱신. **16장 「변경 이력」 신설** — v1.6 변경 요약(각 절 링크)을 처음엔 최상단에 뒀다가 진입 화면이 무거워진다는 지적에 따라 FAQ 다음 맨 뒤로 옮기고 목차에도 등록.
- **검증**: HTML 태그 균형 검사(HTMLParser) 오류 0, 목차 앵커 ↔ 본문 id 불일치 0, 중복 id 0. 최종 3,014행.

### [2026-09-08.02] 사용하지 않는 소스 파일 8개 삭제
- **삭제 파일**:
  - 백업/구버전 잔재 — `frontend/index.html.260211`, `frontend/src/Mdi.jsx.260214`,
    `frontend/public/favicon_old.ico`
  - 모바일 고아 파일 — `mobile-frontend/src/DayBsnRtv.jsx`(`DayBsnRtvMobile.jsx`로 대체됨),
    `mobile-frontend/src/BsnAllGraphMobile.jsx`(초기 커밋 이후 한 번도 연결된 적 없음),
    `mobile-frontend/src/BottomNav.jsx`, `mobile-frontend/src/App.css`,
    `mobile-frontend/src/react.svg`(Vite 템플릿 잔재)
- **판정 방법**: 엔트리(`frontend/src/Main.jsx`, `mobile-frontend/src/main.jsx`)에서 import 그래프를
  따라가 도달하지 못하는 파일 + 저장소 전체에서 참조 0인 파일. 윈도우 대소문자 무시와
  부수효과 import(`import './x.css'`)까지 처리해야 오탐이 없다.
  - `frontend/src` 160개, 백엔드 271개는 **전부 사용 중** — 삭제 대상 없음.
  - 백엔드 라우터 126개 중 114개가 `main.py`에 직접 등록돼 있지 않지만 전부 각 패키지
    `__init__.py`를 통해 등록된다. 고아 아님.
- **확인**: 삭제 후 양쪽 프론트 모두 고아 0, 모바일 `eslint` 신규 오류 없음(기존 지적만 남음).
  8개 모두 git 추적 중이라 필요하면 `git checkout -- <경로>`로 되돌릴 수 있다.

### [2026-09-08.01] QR 카드 발행 화면 신설 (CC 슈퍼 관리자 전용)
- **파일**: `frontend/src/QrCardIssue.jsx`(신규), `frontend/src/zipUtils.js`(신규),
  `frontend/src/assets/table-qr-card-74x105mm.svg`(신규), `frontend/src/Mdi.jsx`
- **배경**: 사전제작 QR 카드(역방향 QR) 발행은 cubeQR 저장소의 개발자 CLI
  `scripts/gen_qr_cards.py`로만 가능했다. 실제로 발행하는 사람은 CC 슈퍼 관리자 한 명뿐이라
  webCC 안에서 바로 만들 수 있게 옮겼다. 등록(테이블 바인딩)은 기존대로 모바일 앱 담당.
- **위치**: 사이드바 메뉴 없이 대시보드 우상단 **[🛠️ DDL 관리] 옆 [🔳 QR 발행]** 버튼으로 연다.
  DDL 관리와 동일하게 `isCcMaster`(auth_type master/date_pw/admin/bixdev)일 때만 노출.
  버튼 스타일은 `CC_MASTER_BTN_STYLE` 상수로 뽑아 두 버튼이 공유.
- **내용**:
  - 발행일·장수(최대 2,000)·QR 주소를 입력해 카드 코드 생성 → 74×105mm 카드 SVG를 만들고
    `{NNNN}_{code}.svg` + `index.csv` + `batch.json` + `_proof.html`(검수 대지)를 ZIP 한 개로 저장.
    인쇄소 납품물은 ZIP 안의 SVG. 코드 목록만 필요하면 [코드 CSV] 버튼.
  - **서버를 타지 않는다** — 코드 생성·QR 렌더·ZIP 묶기가 전부 브라우저에서 끝나므로 신규 API도,
    발행 이력 테이블도 없다. 코드 앞 3자에 발행일이 박혀 충돌 범위가 하루로 좁혀지는 기존 설계라
    발행대장(레지스트리)이 원래 불필요하다(사용자 확인).
  - QR 렌더는 이미 설치돼 있던 `qrcode` 패키지를 동적 import(`ShopCret.jsx`와 같은 방식).
    오류정정 H + 버전 6 고정 → 41모듈이 41mm 슬롯에 들어가 **1모듈 = 정확히 1.0000mm**.
    QR 주소를 길게 바꿔 버전 6에 안 들어가면 자동 버전으로 내려가고 슬롯에 맞춰 축소한다.
  - `zipUtils.js`: JSZip 등 외부 의존성을 늘리지 않으려고 store(무압축) 방식 ZIP 생성기를 직접 작성.
    `createZip(files)` / `downloadBlob(blob, name)`.
  - 카드 배경 SVG는 cubeQR `assets/cards/table-qr-card-74x105mm.svg` 사본. `id="qr-slot"` 사각형을
    찾아 그 자리에 QR을 넣고 중앙에 cubeQR 배지를 얹는다(가림 면적 QR의 3.6%).
- **코드 규약(변경 없음, 3곳이 반드시 동일)**: 발행일 3자 + 난수 8자 + 검증문자 1자 = 12자
  Crockford Base32. webCC `master_data/stable_cret_db.py`의 `normalize_qr_code`,
  cubeQR `scripts/gen_qr_cards.py`, 이 화면 — 한쪽만 바꾸면 이미 인쇄된 카드가 전부 등록 불가가 된다.
- **검증**: 200장 발행 시뮬레이션 → 코드 200개 전부 유일·자체검증 통과, QR 41모듈 일정,
  SVG path가 QR 매트릭스로 정확히 되읽힘. 생성한 ZIP은 파이썬 `zipfile` CRC 검사와 윈도우
  `Expand-Archive` 모두 통과(203개 파일). 코드 200개 × 4형태(URL·코드·하이픈표기·소문자 URL)를
  백엔드 `normalize_qr_code`에 넣어 **800건 전량 일치**, 1글자 오타 검출률 96.9%.
  카드에 배지를 얹은 상태로 실제 디코딩(OpenCV) 시 **199/200** — 같은 조건에서 기존 CLI(segno)가
  193/200이라, 새 생성기가 인쇄 검증을 마친 기존 방식보다 못하지 않음을 확인.

### [2026-09-07.11] 좌측 사이드바 메뉴가 많으면 맨 아래 메뉴가 잘리던 문제 수정
- **파일**: `frontend/src/mdi.css`, `frontend/src/Mdi.jsx`
- **원인**:
  ① `.mdi-menu`가 `flex:1; overflow-y:auto`였지만 flex 아이템 기본값 `min-height:auto` 때문에
     내용 높이 아래로 줄어들지 않아 스크롤이 아예 생기지 않았고, 부모 `.webcc-sidebar`의
     `overflow:hidden`에 잘려서 맨 아래 메뉴가 안 보였다.
  ② `.menu-children.open`의 `max-height:600px`이라 매장관리처럼 하위 메뉴가 20개 가까운
     그룹은 펼쳐도 아랫부분이 잘렸다.
- **내용**:
  - `.mdi-menu`에 `min-height:0` + `flex:1 1 0` 추가 → 사이드바 높이에 맞춰 정상 스크롤.
  - 로고/날씨/프로필/'메뉴' 라벨 영역에 `flex-shrink:0` → 메뉴가 길어져도 상단이 눌리지 않음.
  - `.menu-children.open` max-height `600px → 1600px`.
  - 스크롤바 4px→6px, 불투명도 상향 + hover 강조, Firefox `scrollbar-width:thin` 대응.
    `scrollbar-gutter:stable`로 스크롤바 등장 시 글자 밀림 방지.
  - `Mdi.jsx`: 대분류를 펼쳤을 때 하위 메뉴가 화면 아래로 넘치면 펼침 애니메이션(0.25s) 후
    `scrollBy`로 자동 스크롤(대분류 제목은 위로 안 넘어가는 선까지만).

### [2026-09-07.10] 모바일 출퇴근 기기 식별 — 지문해시에서 기기 고유번호(UUID)로 전환
- **파일**: `db_scripts/attend_device_uuid_alter.sql`(신규), `mobile-frontend/src/AttendMobile.jsx`,
  `backend/suser_work/attend_router.py`, `backend/suser_work/attend_db.py`,
  `backend/suser_work/suser_work_sum_db.py`, `backend/suser_work/suser_work_rtv_db.py`,
  `frontend/src/SuserWorkRtv.jsx`
- **배경**: 기존 `SUW_FM_DEV`는 UA + 언어 + 화면크기 + 타임존을 FNV-1a로 해시한 값이라
  ① 같은 폰도 브라우저·OS 업데이트하면 값이 바뀌고 ② 다른 폰도 기종·버전이 같으면 값이 겹친다.
  즉 기기 식별자가 아니라 '기기 환경 지문'이라 대리출석 판별에 쓸 수 없었다.
- **적용**: 근태 화면 최초 접속 때 `crypto.randomUUID()`로 UUID를 발급해 폰 저장소
  (`localStorage['webcc_attend_devid']`)에 보관하고, 출퇴근마다 `dev_id`로 전송 → `SUW_FM_DEVID`/`SUW_TO_DEVID`에 저장.
  보안 컨텍스트가 아니면 `crypto.getRandomValues`로 v4 UUID를 직접 조립, 저장소가 막히면 빈 값으로 진행(기존 지문만 기록).
- **지문해시 방식 폐기**: 신뢰할 수 없는 값이 리포트에 섞이면 오히려 오판을 부르므로 완전히 걷어냈다.
  - 모바일: `buildDeviceFingerprint()` 삭제, `device` 전송 중단
  - 백엔드: `AttendPunch.device` 제거(구버전 앱이 보내도 pydantic이 무시), `SUW_FM_DEV`/`SUW_TO_DEV` 기록 중단
  - 출퇴근 조회: `출근기기`/`퇴근기기` 컬럼 제거, `출근기기번호`/`퇴근기기번호`(UUID)만 표시
  - 직원별 출퇴근 조회: '등록 핸드폰수'는 **기기번호만** COUNT(DISTINCT)
  - 기존 `SUW_FM_DEV`/`SUW_TO_DEV` 컬럼과 과거 데이터는 그대로 둔다(감사기록 보존, DROP 안 함).
    기기번호 도입 전 기간을 조회하면 등록 핸드폰수가 0으로 나온다 — 기존 사용 매장에는 별도 안내 필요.
- **한계**: 폰 저장소를 지우거나 시크릿 모드로 들어오면 새 번호가 발급된다. 기존 데이터는 소급 불가.
- **적용 순서 주의**: ① DB 스크립트 실행 → ② 백엔드 재시작 → ③ 프론트/모바일 배포.
  컬럼 없이 백엔드만 올리면 출퇴근 INSERT가 'Invalid column name'으로 실패한다.

### [2026-09-07.09] 직원별 출퇴근 조회 — 신규 화면 (기간 합산 리포트)
- **파일**: `backend/suser_work/suser_work_sum_db.py`(신규), `backend/suser_work/suser_work_sum_router.py`(신규),
  `frontend/src/SuserWorkSum.jsx`(신규), `db_scripts/menu_suser_work_sum.sql`(신규),
  `backend/suser_work/__init__.py`, `frontend/src/Mdi.jsx`, `외부적용/db스키마/menu_cc.sql`
- **배경**: 기존 출퇴근 조회(`m_suser_work_rtv`)는 하루 한 줄짜리 일별 명세라, 조회기간 동안
  직원이 며칠·몇 시간 일했는지 한눈에 보려면 엑셀로 받아 직접 집계해야 했다.
- **메뉴**: `m_suser_work_sum` '직원별 출퇴근 조회' — 근태관리 > 출퇴근 조회(801) 바로 아래 802.
  `menu_cc.sql`(전체 리프레시)과 `db_scripts/menu_suser_work_sum.sql`(한 줄만 추가, 재실행 안전) 양쪽에 등록.
- **집계 항목**: 매장명·직원명·직원분류·총근무일수·총근무시간(H:MM + 분)·퇴근 누락수·등록 핸드폰수·
  최초 출근일·마지막 출근일. 조회조건은 기간/직원분류/직원으로 기존 출퇴근 조회와 동일.
  - **총근무일수** = 실제 출근한 날(`SUW_FM_TM` 있음)의 `COUNT(DISTINCT SUW_DT)` — 하루 2회 출퇴근도 1일
  - **총근무시간** = 출근 기록 있는 행의 `SUW_TOT_TM` 합(분). 화면엔 `205시간45분` 형식으로 표시
    (시간은 천단위 콤마. 집계·엑셀 계산용으로 분 단위 컬럼도 함께 제공)
  - **퇴근 누락수** = 출근은 있는데 퇴근이 비었고 근무일이 **지난 날짜**인 건수
    (오늘 근무 중인 건은 제외 — [2026-09-07.08]의 '퇴근X'와 같은 기준). 1건 이상이면 빨강
  - **등록 핸드폰수** = 출퇴근에 사용된 서로 다른 단말기 수. `SUW_FM_DEV`/`SUW_TO_DEV`가
    `"<지문해시>|<User-Agent>"` 형식이라 `'|'` 앞 해시만 `COUNT(DISTINCT)`. 2대 이상이면 주황(대리출석 확인용).
    출근/퇴근 구분 없이 기간 전체 기록 대상(출근 여부 조건 없음). 지문해시에 User-Agent가 섞여 있어
    브라우저·OS 업데이트만으로도 다른 기기로 잡힐 수 있다는 점을 **화면 상단 안내문**으로 고정 표시
- **SQL**: 임시테이블 없이 CTE 3단(`base` 필터 → `agg` 집계 → `dev` 기기수) + 최종 조인.
  기기수는 한 행에 출근/퇴근 기기 2개가 있어 `CROSS APPLY (VALUES ...)`로 펼친 뒤 별도 CTE에서 집계
  (같은 CTE에서 하면 다른 합계가 2배가 된다). 전 구간 `WITH(NOLOCK)`.
- **참고**: 근무표에 배정만 되고 한 번도 출근하지 않은 직원도 총근무일수 0으로 표시된다(누락 파악용).

### [2026-09-07.08] 출퇴근 조회 — 지난 날짜 퇴근 미기록은 '근무중' 대신 '퇴근X'
- **파일**: `frontend/src/SuserWorkRtv.jsx`
- **내용**: 퇴근을 안 찍은 기록이 며칠·몇 달 지난 뒤에도 `근무중`으로 보여 실제 근무 중인 직원과 구분이 안 됐다.
  근무일 기준으로 **오늘(또는 미래)이면 `근무중`**, **지난 날짜면 `퇴근X`(빨강 볼드)** 로 분리(`noCheckoutText`).
  출근시간이 없는 행(근무표 배정만 된 상태)은 그대로 빈칸. 엑셀 저장에도 같은 문구가 들어간다.
- **함께 수정**: 신규 행의 기본 근무일이 `toISOString()`(UTC) 기준이라 **오전 9시 이전에는 전날 날짜**로
  들어가던 것을 로컬 날짜(`todayStr`)로 교정.

### [2026-09-07.07] 출퇴근 화면 시프트 배지 표시 + "출근 안 했는데 근무중" 버그 수정
- **파일**: `frontend/src/shiftUtils.jsx`(신규), `frontend/src/SuserWorkRtv.jsx`, `frontend/src/SuserWorkCret.jsx`,
  `frontend/src/SuserWorkMon.jsx`, `frontend/src/SuserWorkWeek.jsx`, `frontend/src/DataGrid.jsx`,
  `backend/suser_work/suser_work_rtv_db.py`, `backend/suser_work/attend_db.py`
- **① 시프트 배지**: 근무표에 등록한 색상(`SUWS_DP_COLOR`/`SUWS_DP_COLOR_TEXT`, PB BGR 정수)을 그대로 쓰는
  공용 모듈 `shiftUtils.jsx` 신설(`bgrToHex`, `getShiftColors`, `ShiftBadge`, `shiftBadgeColumn`).
  월간/주간 캘린더에 3중 복사되어 있던 색상 변환 로직을 여기로 합치고(CLAUDE.md §4),
  **출퇴근 조회**(`SuserWorkRtv`)에 시프트 컬럼을 신설, **출퇴근 기록 관리**(`SuserWorkCret`)의
  기존 텍스트 시프트 컬럼을 배지로 교체. 배지 툴팁에 시프트명·근무표 시간(08:00~17:00) 표시.
- **② 조회 SQL**: `fetch_work_list`에 `SUSER_WORK_SKD` OUTER APPLY 추가(매장 것 우선, 없으면 본사 'ALL' 폴백 —
  기록관리 화면과 동일 규칙). `SUWS_ID/SUWS_FM_TM/SUWS_TO_TM` + 시프트명·색상 반환.
- **③ "근무중" 오표시 수정 (핵심)**: 근무표에서 시프트만 배정하면 `SUSER_WORK`에 출근시간이 빈 행이 먼저 생기는데
  (`assign_shift`), 화면·API가 이 행을 "출근했으나 미퇴근"으로 오인했다.
  - 조회 화면: 퇴근 컬럼의 `근무중`은 **출근시간이 있을 때만** 표시(없으면 빈칸 = 아직 출근 전).
  - `attend_db.check_in`: 중복 출근 체크에 `SUW_FM_TM IS NOT NULL` 추가.
    이 조건이 없어 **근무표가 배정된 직원은 모바일에서 "이미 출근 상태입니다"로 출근 자체가 막혔다.**
    또한 배정행이 있으면 새 회차를 만들지 않고 **그 행을 채우도록** 변경 → 시프트와 실제 출퇴근이 한 행으로 유지되어
    조회 화면에서 근무 행에도 배지가 보인다.
  - `attend_db.check_out`: 퇴근 대상 행 조회에도 `SUW_FM_TM IS NOT NULL` 추가(배정행에 퇴근만 찍히는 것 방지).
  - `attend_db.fetch_today_status`: `started_only=True` 로 실제 출근한 행만 보고 NONE/IN/OUT 판정
    (배정만 된 직원이 모바일에서 '근무중'으로 보이던 문제).
- **④ DataGrid 공통**: 엑셀 저장·Ctrl+C 시 `format` 결과가 JSX면 원본 값으로 되돌리는 `plainFmt` 도입 +
  엑셀 저장에도 `row` 를 넘기도록 수정. 배지·토글 스위치처럼 JSX를 반환하던 컬럼이
  엑셀에 `[object Object]`로 나가거나(`PrepaidCardRtv` 탭5 토글) `row.gd_id` 접근으로
  터지던 것(`GoodsKioskOptMapCret`)까지 같이 해결.

### [2026-09-07.06] 할인쿠폰(무기명 금액쿠폰) 등록 — 신규 화면 + 엑셀 일괄등록
- **파일**: `backend/master_data/gift_coupon_cret_db.py`(신규), `backend/master_data/gift_coupon_cret_router.py`(신규),
  `frontend/src/GiftCouponCret.jsx`(신규), `db_scripts/discount_coupon_gift_index.sql`(신규),
  `backend/master_data/__init__.py`, `backend/master_data/discount_cret_db.py`, `backend/master_data/discount_cret_router.py`,
  `backend/crm/customer_coupon_db.py`, `frontend/src/Mdi.jsx`, `외부적용/db스키마/menu_cc.sql`
- **배경**: 영업팀(그린하우스) 요청. 만원권·오천원권 등 **인쇄된 실물 할인쿠폰**의 일련번호를
  큐브센터에 등록하고 발행·사용 현황을 조회해야 한다. 기존 고객쿠폰(`m_customer_coupon`)은
  고객 1명당 1장을 시스템이 채번하는 구조라 맞지 않는다(무기명 + 번호를 외부에서 받아옴).
- **데이터 모델**: 새 테이블 없이 기존 스키마 재사용(POS 가 이미 이 스키마로 쿠폰을 상환).
  - 권종 = `DISCOUNT` (`dstmr_id='_GIFT'`, `shop_id='ALL'`, `dst_st='C'`(금액할인), `dst_otd_st='U'`(무기명),
    `dst_bs_st='Y'`(주문 단위 적용), `dst_dp_yn='N'`(POS 할인메뉴 미표시),
    `if_id='GIFT_{금액}'`, `dst_id='G'+숫자4자리`). 고객쿠폰 `'R'+4`·할인등록 `'S'+5` 와 충돌 없음.
    채번은 `dst_id LIKE 'G[0-9][0-9][0-9][0-9]'` 로 좁혀 MAX+1 한다. `LEFT/LEN` 으로만 거르면
    레거시 `GA001` 같은 값이 문자열 MAX 로 잡혀 `int()` 파싱이 깨지고 G0001 부터 다시 매겨 충돌한다.
  - 발행 = `DISCOUNT_COUPON` (`cs_id='_GIFT'` 무기명 고정, `dstc_no`=인쇄번호, `info`=발행묶음키)
  - 권종 조회 키는 `(dstmr_id, shop_id, dst_amt)`. `if_id` 는 할인 등록 화면에서 자유 편집되는
    필드라 보조 라벨로만 쓴다.
  - `DST_AMT/DST_TRD_AMT/DST_MIN_AMT/DST_MAX_AMT/DST_SYS_YN` 은 NOT NULL·DEFAULT 없음 →
    전부 명시(같은 누락으로 Msg 515 가 2회 있었음: [2026-06-22.05], 할인등록 건).
- **화면(3탭)**: ① 권종 등록(금액 입력 시 권종코드·이름 자동) ② 쿠폰 등록(엑셀 드래그앤드롭 +
  직접 입력, 상태/확인필요 검증 그리드, 1,000건 청크 전송) ③ 발행·사용 현황(KPI + 권종별
  수량·금액 요약 + 발행묶음별 조회·일괄 등록취소).
- **엑셀 양식 4열**: `쿠폰번호`·`쿠폰금액`(필수) + `사용시작일`·`사용종료일`(**선택, 미입력 가능**).
  없는 금액의 권종은 저장 시 자동 생성. 사용기간 우선순위는
  **행 값 > 화면 상단 [기본 사용기간] > 권종에 등록된 기간 > 기본상수(2000-01-01~2099-12-31)**.
  헤더명 인식 실패 시 열 위치(A=번호, B=금액, C=시작일, D=종료일)로 매핑. 날짜는 엑셀 날짜셀·
  `YYYY-MM-DD`·`YYYYMMDD` 를 모두 받는다(PrepaidCardRtv 의 `normalizeDate` 규칙 재사용).
  `cellDates:true` 는 날짜 서식 셀만 Date 로 바꾸므로 번호 열에는 영향이 없음을 실측 확인.
- **엑셀 14자리 번호 보존**: `XLSX.read`/`sheet_to_json` 에 **`raw` 옵션을 주지 않는다**.
  `xlsx@0.18.5` 는 `raw` 미지정 시 `raw=true` 로 동작해 숫자 셀을 JS number 그대로 주지만,
  `raw:false` 를 주면 12자리 이상이 `toPrecision(6)` 을 타서 `5.24026E+13` 으로 파괴된다(실측 확인).
  더해서 `Number.isSafeInteger`·`/E\+/` ·자릿수 검증으로 이미 깨진 값을 걸러내고,
  양식 시트에 "번호 열은 텍스트 서식으로 저장" 안내를 넣었다.
- **성능**: 번호 중복검사는 `dst_id` 무관하게 `(h_id,s_id)` 전역 + `IN` 1,000개 배치(전량 로드 금지).
  `DISCOUNT_COUPON` PK 가 `(H_ID,S_ID,SHOP_ID,DST_ID,CS_ID,DSTC_NO)` 라 번호만으로는 seek 가
  끊기므로 보조 인덱스 스크립트를 별도 제공(`db_scripts/discount_coupon_gift_index.sql`).
  → **2026-09-08 DB 변경관리(DDL)에 등록 완료.** 센터별 적용(승인·실행)은 그 화면에서 진행.
  레거시 `{SQL Server}` 드라이버 때문에 **필터드 인덱스는 쓰지 않는다**. 저장은 행별 execute +
  1,000건 배치 커밋(executemany 금지).
- **기존 화면 회귀 방지(같이 수정)**:
  - `customer_coupon_db.fetch_issued` 에 `dc.cs_id <> '_GIFT'` 추가. 이 함수는 `dst_id` 가 비면
    쿠폰 조건이 통째로 빠지는데 라우터·화면 기본값이 모두 빈값이라, 안 막으면 **고객 쿠폰
    사용현황 탭에 쿠폰 전량이 섞이고 KPI 가 오염**된다.
  - `discount_cret_db.fetch_discount_list` 에 `d.dstmr_id <> '_GIFT'` 추가. 할인 등록 화면에서
    권종을 저장하면 `dstmr_id`/`if_id` 가 지워지고 `dst_sys_yn='Y'` 로 덮여 쿠폰 매칭이 깨진다.
  - `discount_cret_db.delete_discount` 에 자식 `discount_coupon` 존재 시 삭제 차단 가드 추가
    (FK 가 없어 지금까지는 발행분이 그대로 고아가 됐다). 라우터는 400 으로 사유를 그대로 노출.
- **UI**: 탭3 상단 [등록일] 기간선택은 체크 여부와 무관하게 항상 렌더링하고 미체크 시 흐리게
  비활성화(`opacity`+`pointerEvents:none`). 조건부 렌더링하면 체크할 때마다 툴바 폭이 흔들린다.
- **권한**: 금액 유가증권이므로 등록·등록취소는 브랜드 이상 권한만(지사 R·매장 S·업로드 U 제외).
  선불카드 등록(PrepaidCardRtv)과 동일 기준. 조회는 전 계정 허용.
- **`discount_minor` 시드**: 권종이 `dstmr_id='_GIFT'` 로 저장되므로 상위 분류 1건을 멱등 시드하되
  **`live_yn='N'`** 으로 만든다. 할인쿠폰 전용 내부 마커라 할인 등록 화면의 분류 드롭다운
  (`discount_cret_db.fetch_minor_list` 는 `live_yn='Y'` 만 조회)에 노출될 이유가 없다.
  존재 확인은 `live_yn` 과 무관해서 멱등성은 그대로다.
- **쿠폰번호 정리(trim)**: 엑셀·손입력 모두 앞뒤 공백 + 중간 공백·하이픈을 제거한 뒤 저장·중복확인한다
  (`5240-2610-000001` → `52402610000001`). 프론트 `cleanCouponNo`, 백엔드 `clean_dstc_no` 가 같은 규칙.
  중복확인·무효화도 같은 규칙을 써야 키가 어긋나지 않는다. 정리 후 같아지는 행은 파일 내 중복으로 잡힌다.
- **`DST_BS_ST` 코드**: PB `d_discount_cret.srd` 기준 `N`=공용사용 / `M`=단품사용 / `Y`=주문사용.
  금액 쿠폰은 단품이 아니라 주문 전체에 적용되므로 `Y` 를 쓴다(고객쿠폰 `_DCPN` 은 `N` 유지).
- **`DST_OTD_ST` 코드**: 기존 값은 `N`=사용안함 / `SUSER`=직원할인 / `Y`=연동할인 / `C`=고객쿠폰(고객 특정)
  인데, 할인쿠폰은 무기명이라 **`U` 를 신설**해 쓴다. `_DCPN`(고객쿠폰)은 종전대로 `C` 유지.
  `naver/bills_db.py` 의 `is_coupon` 은 `dst_otd_st=='C' and dstmr_id=='_DCPN'` 이라 영향 없음.
- **이번 범위 밖(POS 협의 안건)**: **`DST_OTD_ST='U'`(무기명 쿠폰) 인식** / 영수증 잔액 미표시 / 정산 출력 금액별 수량 / 총매출 제외 /
  포인트 적립 제외 / **번호만으로 권종을 찾는 조회 API**(현재 `shop-direct/coupon/use` 는
  `dst_id`+`dstc_no` 를 둘 다 요구) / **`mark_coupon_used` 가 `live_yn`·유효기간을 보지 않아
  등록취소·만료 쿠폰도 POS 에서 그대로 사용 처리됨**(화면 확인창에 그 경고를 표시해 둠).

### [2026-09-07.05] 테이블 QR카드 등록 — 모바일 신규 화면 + STABLE.STB_QR_CODE 신설
- **파일**: `db_scripts/stable_qr_code_alter.sql`(신규), `backend/master_data/stable_cret_db.py`,
  `backend/master_data/stable_cret_router.py`, `mobile-frontend/src/StableQrCretMobile.jsx`(신규),
  `mobile-frontend/src/BarcodeScanner.jsx`, `mobile-frontend/src/App.jsx`, `외부적용/db스키마/menu_cc.sql`
- **배경**: cubeQR 역방향 QR(사전제작 카드) 운영을 위해 webCC 쪽 절반이 비어 있었음. `STB_QR_CODE` 컬럼도,
  카드를 테이블에 연결하는 UI 도 없었다(저장소 전체 grep 0건). QR 주문기(에폭시 스티커 74×105mm)는 매장·테이블을
  모르는 채 인쇄소에 100장 단위로 선발주하므로, 매장 설치 시점에 카드를 테이블에 붙이는 화면이 필요하다.
- **DB(사용자 직접 실행)**: `STABLE.STB_QR_CODE VARCHAR(32) NULL` + 필터드 인덱스 `IX_STABLE_QR_CODE`.
  인덱스는 필수 — 바인딩 시 "같은 코드를 쓰던 다른 테이블 해제" UPDATE 가 이 컬럼으로 조회하므로 없으면 STABLE 풀스캔.
  적용 대상: CC1, CC2, CC-AK, CCG, CCHM 각 1회.
- **백엔드**: 모바일 규칙(새 라우터 파일 금지)에 따라 기존 `stable-cret` 라우터에 엔드포인트 2개 추가.
  - `fetch_list` SELECT 에 `stb_qr_code` 추가 → **이것만으로 cubeQR 동기화가 동작**(cubeQR `admin_sync_tables` 가 이미 이 키를 읽음)
  - `normalize_qr_code()` — 스캔값(URL 또는 코드) → 12자 정규화 + 검증문자 확인. `/q/` 뒤만 추출, 대문자화,
    하이픈·공백 제거, I·L→1 / O→0 치환. 실패 시 `ValueError` → 400
  - `bind_qr_code()` — 같은 h_id 안에서 같은 코드를 쓰던 다른 테이블을 먼저 NULL 로 만든 뒤(카드 이동, "최신 바인딩 우선")
    대상 테이블에 저장. 응답 `released > 0` 이면 화면이 "카드를 옮겼습니다" 안내
  - `unbind_qr_code()` — 연결 해제
  - `POST /qr-bind` (body `{stb_id, qr_code}`) / `POST /qr-unbind` (body `{stb_id}`), 스코프는 쿼리스트링
  - ⚠ **`save_list` 는 의도적으로 건드리지 않음.** PC StableCret 이 보내는 dirty 행에는 `stb_qr_code` 가 없어서,
    save 에 컬럼을 넣으면 테이블명만 고쳐 저장해도 카드 연결이 지워진다
- **카드 코드 규약(cubeQR `scripts/gen_qr_cards.py` 와 동일 — 한쪽만 바꾸면 발행된 카드 전부 등록 불가)**:
  Crockford Base32 12자 = 발행일 3자 + 난수 8자 + 검증문자 1자. 예 `07SA7K3M9P2X` (표기 `07S-A7K3M9P2-X`)
- **모바일 화면**: `m_stable_qr_cret` 「테이블 QR카드 등록」. MobileToolbar + 카드 리스트, 요약바(전체·미연결·연결됨) 탭 필터,
  행별 [📷 카드 스캔]·[⌨ 직접입력]·[해제]. 조회는 `live_yn:'N'`(활성만 — CASE 로직상 이름과 의미가 반대라 주석 표기).
  카드 실물에 코드가 인쇄되지 않으므로 직접입력은 예외 경로이고, 실질 폴백은 스캐너의 [사진으로 스캔] 모드.
  하단에 "cubeQR 어드민에서 [↻ 테이블 새로고침]을 눌러야 반영" 안내.
- **BarcodeScanner**: 선택적 `square` prop 추가. 기존 `qrbox` 가 1D 바코드용 가로형(폭75%×높이45%)이라 정사각 QR 에
  맞지 않았음. `square` 면 `min(vw,vh)*0.7` 정사각. 안내 문구도 '바코드'/'QR' 로 분기. 기존 호출자 6곳 영향 없음
  (기본 false). 카메라 시작 effect 의존성에 `square` 추가.
- **메뉴(사용자 직접 실행)**: `menu_cc.sql:217` 에 한 줄 추가.
  `('ALL','ALL','M','m_stable_qr_cret','테이블 QR카드 등록','N','m_shop_mng',1011,0,'Y','ALL','Y','N','N')`
  — QR 전용이라 `QR_ORDER_YN='Y'`(§17 규칙). 파일 전체 실행 대신 이 줄만 INSERT 해도 된다.
  매장별 `SHOP_QR_CARD_YN` 단위 게이팅은 SYS_MENU 로 불가하여 브랜드 단위까지만 제한.
- **검증**: 백엔드 `py_compile` 통과. `normalize_qr_code` 단위테스트 11/11(정상 6형태 + 거부 5종).
  cubeQR 생성기 ↔ webCC 검증기 교차검증 8,000건 전량 일치. 1글자 오타 검출률 96.7%(이론 31/32).
  모바일 `eslint` 신규 2파일 0 error, `npm run build` 성공 + `StableQrCretMobile` 청크 생성 확인.
- **비고**: 카메라는 HTTPS 필수(`BarcodeScanner.jsx:66`). 운영 `https://www.cube-tech.co.kr/webcc-mobile/` 은 충족.
  프론트 변경이므로 **재빌드 후 `dist/` 를 `D:\webCC\mobile-frontend\dist\` 로 복사** 필요.
  cubeQR 쪽 상세는 `H:\CubeQR\update_list.md` 2026-09-07 #01.

## 2026-08-20

### [2026-08-20.07] BSN_GD_GDS 부모/자식 GD_ID 데이터 정합 스크립트 작성(미실행)
- **파일**: `db_scripts/bsn_gd_gds_update.sql`(신규, 미실행)
- **내용**: [2026-08-15.xx] 세트상품 부모/자식 컬럼(GD_ID=부모/기본품목, GDS_ID=하위/옵션) 조사 과정에서, POS 매출 등록 시 일부 케이스(H_ID='INC')에서 `bsn_gd_gds.GD_ID`가 정상적으로 `bsn_gd.GD_ID`로 채워지지 않고 `GDS_ID`와 동일 값으로 남는 데이터 오류를 발견. 원본 백업(`SELECT INTO bak_20260814`) 후 `SHOP`·`bsn_gd` 조인으로 `GD_ID`를 올바른 값으로 맞추는 UPDATE 스크립트를 작성. 운영 DB DML 직접 실행 금지 원칙(CLAUDE.md 0번)에 따라 Claude는 실행하지 않고 스크립트만 작성 — 사용자가 직접 검토 후 실행 예정.

### [2026-08-20.06] 매장직송 입고(CDPos 매입등록) — 월별 입고 요약(달력 배지) API 신설
- **파일**: `backend/shop_direct/sorder_router.py`, `backend/stock/prs_sorder_cret_db.py`
- **내용**: CDPos 매입등록(PRS_CRET) 화면의 입고일 달력에서 날짜별로 입고장이 몇 건 있는지 배지로 보여주기 위해 `GET /api/shop-direct/sorder/month-summary` 엔드포인트 신설(`ym=YYYY-MM` 파라미터, `verify_shop_token` 인증 재사용). `fetch_sorder_month_summary`는 `sorder` 테이블을 h_id/s_id/shop_id + `[월초, 다음달초)` 반개구간으로 `GROUP BY` 집계(WITH NOLOCK)해 `{so_dt, so_cnt}` 목록만 반환. 기존에 품목수·수량까지 `OUTER APPLY`로 뽑던 방식은 배지가 실제 쓰지 않는 값까지 입고장 건수만큼 `so_goods`를 반복 조회하는 낭비였음(달력 표시 지연 원인) — 단일 테이블 `GROUP BY`로 축소. 품목수·수량이 다시 필요해지면 `so_goods`를 한 번에 조인해 집계할 것(APPLY 반복 금지).

### [2026-08-20.05] 고객 일괄등록 — 엑셀 불러오기 권한 안내 문구 추가
- **파일**: `frontend/src/CustomerCret.jsx`
- **내용**: 일괄등록 탭에서 `canUnmask`(전체관리자A/본사H/매장관리자/고객관리자 dpte_admin_yn) 권한이 없으면 버튼이 비활성화되는데, 이유를 알기 어렵다는 문의가 있어 버튼 옆 안내문을 조건부로 변경. 권한자에겐 기존 사용법 안내, 비권한자에겐 빨간 글씨로 "엑셀 등록은 관리자만 가능합니다. 고객관리자 권한이 있어야 합니다." 표시.

### [2026-08-20.04] DB 변경관리(DDL) 진입 방식 변경 — 사이드바 메뉴 철회, 대시보드 버튼으로 전환
- **파일**: `외부적용/db스키마/menu_cc.sql`, `db_scripts/ddl_change_mst_create.sql`, `frontend/src/Mdi.jsx`, `frontend/src/DashboardHQ.jsx`, `frontend/src/DdlChangeMng.jsx`
- **내용**: [2026-08-20.02]에서 SYS_MENU(`menu_cc.sql`)에 등록하고 `Mdi.jsx`의 `CC_ONLY_MENUS`로 사이드바에 노출하던 방식을, CC(개발자) 전용 도구라는 성격에 맞게 사이드바 메뉴 자체를 없애고 **DashboardHQ.jsx 상단에 "DDL 관리" 버튼**을 추가해 클릭 시 바로 화면이 열리는 방식으로 변경.
  - `menu_cc.sql`에 추가했던 `m_ddl_change_mng` 행을 원상복구(이전 상태와 byte-identical 확인 후 반영), `Mdi.jsx`의 `CC_ONLY_MENUS`에서도 제거.
  - `Mdi.jsx`의 `PAGE_MAP['m_ddl_change_mng']`(탭 콘텐츠 매핑)는 사이드바 메뉴 트리(`menus` state)와 독립적으로 동작하므로 그대로 유지 — `DashboardHQ`에 새로 전달한 `onOpenDdlMng` prop이 `openSheet({id:'m_ddl_change_mng', name:...})`를 직접 호출해 탭을 연다.
  - `DashboardHQ.jsx`는 `user.auth_type`이 CC 마스터 로그인(master/date_pw/admin/bixdev)일 때만 헤더에 버튼을 노출(`main.py`의 `_auth_rule_based`와 동일 기준). 백엔드 `_require_cc_master` 403 방어는 기존 그대로 유지.

### [2026-08-20.03] 외상·선불 관리(customer_credit_db) — BCT_ST 조건값 오류 수정
- **파일**: `backend/crm/customer_credit_db.py`
- **내용**: 외상 미수 상세 조회 WHERE절이 `bct_st = 'I'`(입금)로 되어 있어 실제로는 반대 의미(외상 발생 건)를 조회해야 하는 로직이 뒤집혀 있었음. PB 원본(`w_bsn_order.srw`) 기준 `BCT_ST`는 `'O'`=외상 발생/판매, `'I'`=입금이 정답이라, 미수 발생 건 조회 조건을 `t.bct_st = 'O'`로 수정하고 상단 주석도 정정. 이 화면은 아직 미가동 상태라 실데이터로 드러나지 않았던 버그.

### [2026-08-20.02] DB 변경관리(DDL 등록) 화면 신설 — CC 슈퍼관리자 전용, 다중 센터 자동 적용
- **파일**: `db_scripts/ddl_change_mst_create.sql`(신규, 미실행), `backend/ddl_change_mng_db.py`(신규), `backend/ddl_change_mng_router.py`(신규), `backend/main.py`, `frontend/src/DdlChangeMng.jsx`(신규), `frontend/src/Mdi.jsx`, `외부적용/db스키마/menu_cc.sql`
- **내용**: PowerBuilder로 산발적으로 하던 DB 스키마 변경(DDL)을 WebCC로 이관. CC 마스터 로그인(`auth_type`: master/date_pw/admin/bixdev) 전용 메뉴에서 DDL을 등록(DRAFT)→승인(APPROVED)/반려(REJECTED)한 뒤, 승인 건에 한해 적용 대상 센터(CC1/CC2/CCG/CCHM 등)를 체크박스로 선택하면 백엔드가 해당 센터의 CUBECENTER DB에 각각 접속해 DDL을 직접 실행하고 서버별 성공/실패를 기록.
  - 등록/이력 테이블(`DDL_CHANGE_MST`/`DDL_CHANGE_DTL`)은 센터 DB마다 두지 않고, 전 센터 공용 인증DB인 CUBE_ACCDT(`WEBCC_AUTH_DB_CONN_STR`) 한 곳에만 생성 — 실행 대상(센터별 `CUBECENTER`)과 등록소(CUBE_ACCDT)를 분리.
  - 적용 시 DDL을 `GO` 단독 라인 기준 배치로 나눠 순차 실행, 서버 1곳 실패해도 나머지는 계속 진행. 각 서버 결과는 `DDL_CHANGE_DTL`에 PENDING→SUCCESS/FAILED로 기록.
  - 메뉴 노출은 `Mdi.jsx`의 `CC_ONLY_MENUS`(기존 `m_delivery_templete` 패턴 재사용)로 클라이언트 필터링 + 라우터 전체에 `_require_cc_master`로 서버단 403 이중 방어(DDL 원문이 민감정보라 메뉴 숨김만으론 부족하다고 판단).
  - `DDL_CHANGE_MST`/`DDL_CHANGE_DTL` 테이블 자체는 사용자가 CUBE_ACCDT에 직접 생성 예정이라 AI가 DDL 실행하지 않음. `menu_cc.sql`(CP949) 항목 추가는 iconv 왕복검증 후 바이트 단위로 안전 삽입(CRLF 보존, 기존 라인 무변경 diff 확인).

### [2026-08-20.01] 상품등록/엑셀등록 — 키오스크 다국어 상품설명 컬럼 추가
- **파일**: `frontend/src/GoodsCret.jsx`, `frontend/src/GoodsExcelCret.jsx`, `backend/master_data/goods_cret_db.py`, `backend/master_data/goods_excel_cret_db.py`
- **내용**: 키오스크 다국어 기능에 상품명(GD_ENG_NM/GD_CHN_NM/GD_JPN_NM)만 있고 상품설명 컬럼이 없어 `GD_DESC_ENG`/`GD_DESC_CHN`/`GD_DESC_JPN` 3컬럼을 기존 다국어 상품명과 동일 패턴으로 추가. GoodsCret 그리드 컬럼+신규행 기본값, goods_cret_db SELECT/insert_cols(UPDATE·`_chg` 화이트리스트 겸용), GoodsExcelCret OPTIONAL_COLS+HEADER_MAP, goods_excel_cret_db ALLOWED 세트. DB 컬럼(GD_DESC_ENG/CHN/JPN)은 사용자가 직접 서버에 생성 예정이라 DDL 미실행.

## 2026-08-19

### [2026-08-19.01] 매장 등록(ShopCret) — 매장비서(StoreSec) 연동을 QR 오더 유형에 별도 항목으로 추가
- **파일**: `frontend/src/ShopCret.jsx`
- **내용**: 매장비서(넥스트뱅크) 배달연동은 `H:\CubeStation\docs\integration\storesec\README.md` 규약상 기존 `qr_order_yn`/`SHOP_QR_API_TOKEN` 컬럼을 그대로 재사용하고 `SHOP_QR_TYPE`은 비워두는 방식이라, 화면상으로는 "QR 오더 사용" 토글만 보여 운영자가 매장비서 연동인지 실제 QR 오더인지 구분할 수 없었음(현재 값이 CHANDA/CUBEQR 둘 뿐이라 빈 값도 화면에는 찬다 admin QR로 표시되던 부수 버그 포함).
  ① QR 오더 유형 라디오에 `STORESEC`(매장비서) 옵션 추가 — 저장 컬럼은 기존 `shop_qr_type` 그대로.
  ② 유형이 매장비서일 때 토글 라벨을 "매장비서 연동 사용"으로, admin QR 블록 대신 매장비서 안내 문구(admin QR 없음, 토큰을 넥스트뱅크에 전달)로 분기 표시. "QR등록기능(테이블 QR카드)" 토글도 매장비서 유형에서는 숨김.
  ③ CubeStation 쪽 `qr_sync_ws_client.py`(`_use_chanda_gateway`)·`qr_token_bootstrap.py`는 `SHOP_QR_TYPE`을 `=='CHANDA'` 단순 비교로만 쓰고 매장비서 판별은 로컬 레지스트리 `BM_IF_ST='M'`을 쓰므로, `STORESEC` 값 추가는 기존 로직에 영향 없음(확인 후 진행). DB 스키마 변경 없음.

## 2026-08-15

### [2026-08-15.18] 키오스크 옵션조합 매핑 리포트 — 완전일치 → 포함매칭으로 변경
- **파일**: `backend/master_data/goods_kiosk_opt_map_db.py`, `backend/bsnManagement/bsn_mst_hq_rtv_db.py`, `frontend/src/GoodsKioskOptMapCret.jsx`
- **내용**: 실제 영수증(아메리카노 ICED+다크오리진+샷추가+연하게) 검증 중, 기존 매칭이 `frozenset` 완전일치라 "샷추가"/"연하게"처럼 목표단품 코드에 영향 없는 선택형 옵션이 하나라도 더/덜 붙으면 매칭이 깨지는 문제 확인. 옵션마다 있음/없음 경우의 수(2ⁿ)를 전부 등록해야 하는 비현실적 구조였음.
  ① `fetch_map_dict_for_report`: 반환 구조를 `{(shop_id,base_gd_id,opt_set): target}` 완전일치 dict에서 `{(shop_id,base_gd_id): [(opt_set,target), ...]}` (조합 원소 수 내림차순 정렬) 리스트로 변경.
  ② `_fetch_goods_list_merged`: 신규 헬퍼 `_match_target`으로 "등록된 옵션조합 ⊆ 실제 판매 옵션조합"(부분집합) 매칭 적용 — 등록 안 한 다른 옵션이 더 붙어있어도 무시하고 매칭. 후보가 여러 개면 정렬 덕분에 가장 구체적인(원소 수 많은) 조합이 우선 매치.
  ③ 관리화면에 "포함매칭 — 핵심 옵션 조합 1개만 등록하면 충분합니다" 안내 문구 추가.
- **주의**: 매장별 매핑도 없고 ALL 매핑도 없을 때만 원본 기본품목 코드로 폴백하는 우선순위(매장별 → ALL → 원본)는 그대로 유지.

### [2026-08-15.17] 세트상품 등록 — 세트상품 마스터에 "소분류"/"가상분류" 컬럼 추가
- **파일**: `backend/master_data/goods_add_fct_cret_db.py`, `frontend/src/GoodsAddFctCret.jsx`
- **내용**: 단가 다음에 "소분류"(`goods_minor`)·"가상분류" 두 컬럼 추가. 처음엔 `goods.gdmr_id = goods_transform_minor.gdtmr_id`로 조인했는데 실제로는 항상 빈 값 — `goods`와 `goods_transform`(PLU 가상상품)은 별개 테이블이라 `goods.gdmr_id`가 `goods_transform_minor`를 직접 가리키지 않음. 올바른 경로는 `goods_transform.GD_ID`가 실제상품(`goods.gd_id`)을 참조하고, 그 `goods_transform` 행의 `GDMR_ID`가 `goods_transform_minor.GDTMR_ID`를 가리키는 구조(`GoodsEasyCret.jsx` 관리 대상) → `fetch_spl_master`를 `goods_transform` JOIN `goods_transform_minor` OUTER APPLY(TOP 1, gd_id 기준. 상품 1개가 여러 가상PLU에 매핑될 수 있어 제한)로 수정.

### [2026-08-15.16] 세트상품 등록 — 세트 구성 저장/삭제/즐겨찾기 적용 시 goods.mod_dt 갱신 누락 수정
- **파일**: `backend/master_data/goods_add_fct_cret_db.py`, `backend/master_data/goods_add_fct_cret_router.py`
- **내용**: `save_spl_detail`·`delete_spl_detail`·`apply_bookmark_to_detail` 3곳 모두 `goods_special` 변경 후 `goods.gd_spl_st`(세트/코스/정상상품 구분)를 자동 재계산해 UPDATE하면서 `mod_usrid`/`mod_dt`는 갱신하지 않던 문제. 매장 POS가 `mod_dt` 기준으로 변경분을 수신하는 구조라 세트 구성만 바뀌고 `goods.mod_dt`가 그대로면 매장에 반영이 안 됨 → 세 UPDATE문에 `mod_usrid = ?, mod_dt = GETDATE()` 추가. `delete_spl_detail`은 `username` 파라미터가 없어서 새로 추가하고 라우터(`/spl/detail/delete`)에서 `_get_username(request)` 반환값을 전달하도록 수정.

### [2026-08-15.15] 세트상품 등록 — 세트상품 마스터/세트 구성 컬럼 정리 + 세트 구성 행 드래그 정렬
- **파일**: `frontend/src/GoodsAddFctCret.jsx`, `frontend/src/page-common.css`
- **내용**:
  - 세트상품 마스터 그리드(우측 상단): 출력명·소분류 컬럼 제거, "구분" 컬럼을 맨 마지막으로 이동(세트/코스 직접 선택 편집은 추후 작업 — `goods_special` 저장/삭제 시 `goods.gd_spl_st`를 자동 재계산하는 로직과 충돌해 별도 검토 필요).
  - 세트 구성 상세 그리드(dw_1_1): "세트 단가"를 "세트 분류" 바로 다음으로 이동, "영수증 출력명"을 "사용" 다음으로 이동.
  - 행 드래그 앤 드롭으로 순서를 바꾸도록 변경. 드롭 시 그룹(같은 `gd_id`) 내에서 재배치 후 `sort_no`를 10 단위(10,20,30…)로 재부여해 `_dirty` 처리, 새 행 추가(좌측 드래그/더블클릭/즐겨찾기 적용)도 그룹 내 최대값+10으로 순번 부여하도록 통일. 드롭 대상 행 표시용 `.drag-over-row` CSS 추가. "순서" 컬럼은 편집 불가(읽기전용)로 다시 표시(값 확인용, 실제 변경은 드래그로만).
  - 등록ID·등록일·수정ID·수정일 4개 컬럼은 `ProductCret.jsx` 등에서 쓰던 `grayStyle`(`cellStyle: () => ({ color: '#999' })`) 패턴을 적용해 회색 시스템값으로 표시.

### [2026-08-15.14] 세트상품 등록 — "사용만" 체크박스 위치 이동 + 반대로 동작하던 필터 SQL 수정
- **파일**: `frontend/src/GoodsAddFctCret.jsx`, `backend/master_data/goods_add_fct_cret_db.py`
- **내용**: 상단 공용 툴바에 있던 "사용만" 체크박스가 실제로는 세트상품 탭의 "세트 구성" 그리드와 분류등록 탭의 "특상 소분류" 그리드에만 적용되는데, 위치가 툴바라 오해 소지가 있다는 지적. 세트상품 탭은 기존 "세트 구성" 헤더(즐겨찾기·적용·삭제 옆)로, 분류등록 탭은 그리드에 헤더가 없어 "특상 소분류 목록" 헤더를 새로 만들어 그 안으로 이동. 옮기는 과정에서 백엔드 SQL 버그 발견: `fetch_spl_detail`·`fetch_spl_minor_cret`의 `live_yn = CASE ? WHEN 'Y' THEN live_yn ELSE 'Y' END` 패턴이 THEN/ELSE가 뒤바뀌어 있어 체크(기본값 'Y')하면 오히려 미사용 포함 전체가 보이고, 해제해야 사용중만 보이는 반대 동작이었음 → `CASE ? WHEN 'Y' THEN 'Y' ELSE live_yn END`로 수정(체크='사용중만', 해제=전체).

### [2026-08-15.13] 일 매출현황 — 봉사료 컬럼 제거, 결제 POS 컬럼 추가
- **파일**: `frontend/src/DayBsnRtv.jsx`, `backend/business/bsn_day_db.py`
- **내용**: 부가세 다음에 있던 봉사료(`b_svc_crg_amt`) 컬럼 삭제, 같은 자리에 결제 POS 컬럼 추가. `bsn_mst.b_crg_pos_id`를 `pos` 테이블과 서브쿼리 조인해 `pos_nm`으로 표시(POS 미등록 시 ID 그대로 fallback) — `bm_bg_bc_bd_day_db.py`의 `b_crg_pos_id` 조회 패턴과 동일하게 맞춤.

### [2026-08-15.12] 키오스크 옵션조합 매핑관리 — 세트상품 목록에 등록된 조합 수 컬럼 표시
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`
- **내용**: 등록화면(탭1) 좌측 세트상품 목록에서 이미 매핑이 몇 건 등록돼 있는지 알 수 없던 문제 → `mapList`를 `base_gd_id` 기준으로 집계한 `baseComboCountMap`을 만들어 표시. 처음엔 상품명 옆 인라인 배지로 넣었으나 가시성이 낮다는 지적에 따라 **ID/상품명 사이에 "등록조합" 전용 컬럼**으로 변경(뱃지 스타일, 0건은 "-"). 현재 상단에서 선택한 매장 범위(mapList와 동일 스코프) 기준.

### [2026-08-15.11] 키오스크 옵션조합 매핑관리 — 목표단품 팝업 재오픈 시 이전 검색조건 초기화
- **파일**: `frontend/src/ProductSelectDialog.jsx`, `frontend/src/GoodsKioskOptMapCret.jsx`
- **내용**: [목표단품 선택] 버튼으로 팝업을 다시 열면 직전에 검색했던 조건(검색어/기간/분류)과 결과·선택 상태가 그대로 남아있던 문제. 공용 `ProductSelectDialog`는 `show`로만 표시를 껐다 켤 뿐 컴포넌트가 계속 마운트돼 있어 state가 유지되는 구조라, 다른 화면(LabelPrint 등)에 영향 없도록 옵트인 prop `resetOnOpen`(기본 false)을 추가 — true면 `show`가 false→true로 바뀔 때마다 검색조건/결과/선택을 초기화. 키오스크 옵션조합 매핑관리 화면의 목표단품 팝업 호출부에만 `resetOnOpen` 적용.

### [2026-08-15.10] 키오스크 옵션조합 매핑관리 — 목표단품 선택 버튼 위치를 "만들고 있는 조합" 타이틀 옆으로 이동
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`
- **내용**: 플로팅 요약카드 안에서 [목표단품 선택] 버튼이 목표단품 배지 뒤(구분선 다음)에 있어 눈에 잘 안 띈다는 지적 → "🧩 만들고 있는 조합" 타이틀 바로 다음(구분선 앞)으로 이동.

### [2026-08-15.09] 키오스크 옵션조합 매핑관리 — 매핑 적용 결과 확인 위치 안내 문구 추가
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`
- **내용**: 여기서 등록한 매핑이 실제로 어디에 반영되는지 화면만 봐서는 알 수 없다는 지적 → 유틸리티 버튼 줄 아래에 "매핑 적용 결과는 본사 상품 합산 리포트 → 상품 합산 조회 탭의 '키오스크 옵션조합 매핑 적용' 체크박스에서 확인할 수 있습니다" 안내 문구 추가.

### [2026-08-15.08] 키오스크 옵션조합 매핑관리 — 신규/삭제 버튼 설명 문구 추가
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`
- **내용**: 유틸리티 버튼 줄의 빈 공간(양식다운로드/엑셀업로드 왼쪽)에 안내 문구 추가 — "신규: 지금 만들고 있는 조합을 지웁니다(저장된 데이터는 그대로) · 삭제: 이미 저장된 조합을 삭제합니다(등록현황에서 불러온 경우)". 신규=작업중 초기화, 삭제=저장된 것 제거라는 차이가 헷갈릴 수 있어 명시.

### [2026-08-15.07] 키오스크 옵션조합 매핑관리 — 조합 요약을 플로팅 카드로 분리 + 세부옵션 클릭 토글
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`
- **내용**: "작업중인 조합" 요약이 툴바처럼 보여 다른 UI와 안 섞이고 초보자도 알아보기 쉽게 만들어달라는 요청.
  ① 유틸리티 버튼(양식 다운로드/엑셀 업로드)을 얇은 상단 줄로 분리하고, 그 아래에 "🧩 만들고 있는 조합" 카드를 별도 배치 — 흰 배경·둥근 모서리·그림자(`boxShadow`)로 아래 목록 영역과 시각적으로 분리되는 플로팅 카드 스타일. 목표단품/세트상품/옵션 각각에 작은 라벨을 붙여 초보자가 무엇을 고르는 중인지 바로 알 수 있게 구성.
  ② "매장: INC07" 같은 매장 표시는 카드에서 제거(요청).
  ③ 세부옵션 리스트 클릭 동작을 "추가만"(`addOption`)에서 "토글"(`toggleOption`)로 변경 — 이미 선택된 옵션 행을 다시 클릭하면 해제됨(기존엔 요약 카드의 배지 × 클릭으로만 해제 가능했음). 안내문구에도 "다시 클릭하면 해제됩니다" 추가.

### [2026-08-15.06] 키오스크 옵션조합 매핑관리 — "새로 만들기" 버튼을 툴바 "신규" 버튼으로 통합
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`
- **내용**: 상단바에 따로 있던 "새로 만들기"(`resetCombo`) 버튼을 제거하고, 그 기능을 PageToolbar 표준 "신규" 버튼에 통합. 기존엔 툴바 "신규"가 목표단품 팝업(`openTargetPopup`)을 열었는데, 이제 작업중인 조합을 초기화(`resetCombo`)하도록 변경 — 목표단품 선택은 요약바의 [목표단품 선택] 버튼으로 별도 수행.

### [2026-08-15.05] 키오스크 옵션조합 매핑관리 — 목표단품 먼저 선택 강제 제거, 세트상품/세부옵션부터 골라도 되게 변경
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`
- **내용**: "세트상품을 목표상품에 등록하는 것"이라는 관점에서 보면 세트상품이 먼저고 목표단품은 나중에 정해도 되는 흐름이 자연스럽다는 재검토 → 목표단품을 먼저 선택해야만(`selectedCombo` 존재 조건) 본문의 세트상품/세부옵션 리스트가 보이던 게이팅을 제거.
  ① `pickBaseSet`(세트상품 선택): 기존엔 `!selectedCombo`면 "먼저 목표단품을 선택하세요" 경고 후 중단 → 이제 `pickTargetItem`과 동일하게 기존 조합 있으면 갱신, 없으면 세트상품만 채운 새 조합을 바로 시작.
  ② 본문 2열(세트상품/세부옵션) 리스트를 감싸던 `{!selectedCombo ? 안내문구 : ...}` 조건 제거 — 탭1 진입 시 항상 두 리스트가 보임(세부옵션은 세트상품을 아직 안 골랐으면 데이터 의존성상 당연히 빈 상태, "먼저 왼쪽에서 세트상품을 선택하세요" 안내는 유지).
  ③ 상단바 목표단품 배지: `selectedCombo` 존재 여부가 아니라 `selectedCombo?.target_gd_nm` 존재 여부로 표시 조건 변경(세트상품만 고르고 목표단품 미지정 상태에서 빈 배지가 뜨는 것 방지). 저장 시 유효성 검증(목표단품→세트상품→옵션 순 체크)은 그대로 유지 — 화면 탐색 순서와 저장 필수조건은 별개.

### [2026-08-15.04] 키오스크 옵션조합 매핑관리 — 매장 ALL 조회 시 등록현황에도 특정매장 매핑 안 섞이게 수정
- **파일**: `backend/master_data/goods_kiosk_opt_map_db.py`(fetch_map_list), `backend/master_data/goods_kiosk_opt_map_router.py`
- **내용**: [2026-08-15.03]에서 상품목록(`fetch_goods_master_list`)은 고쳤는데, 등록현황(탭2, `fetch_map_list`)엔 여전히 "shop_id='ALL'이면 매장 무관 전체 매핑 조회"(엑셀 업로드 검토용으로 넣어둔 `CASE ISNULL(?,'ALL') WHEN 'ALL' THEN shop_id ELSE ?` 패턴)가 남아있어, 상단에서 브랜드="인크커피"+매장="전체" 조회 시 실제로는 `shop_id='INC07'`(특정 매장)에 저장된 매핑까지 같이 나오는 버그. `fetch_goods_master_list`와 동일하게 `shop_id`를 리터럴 그대로 매칭(`WHERE ... AND m.shop_id = ?`)하도록 마스터/상세 쿼리 모두 단순화 — 이제 ALL로 조회하면 실제 `shop_id='ALL'`(본사 공통)로 저장된 매핑만 나옴. 라우터 파라미터 설명도 갱신.

### [2026-08-15.03] 키오스크 옵션조합 매핑관리 — 매장 ALL 조회 시 매장별 상품 섞이지 않게 수정
- **파일**: `backend/master_data/goods_kiosk_opt_map_db.py`(fetch_goods_master_list)
- **내용**: [2026-08-14.04]에서 "매장 미선택 시에도 상품을 고를 수 있어야 한다"는 요구로 `shop_id='ALL'`일 때 브랜드 전체 매장 상품을 `gd_id` 기준 `ROW_NUMBER()`로 중복 제거해 보여주도록 만들었는데, 사용자가 재검토 후 "ALL로 조회하면 매장에 속한(=특정 매장에만 있는) 상품은 안 보이게" 요청 — ALL 매핑은 실제로 모든 매장에 존재하는 진짜 공통 상품만 참조해야 의미가 있으므로. `shop_id`를 항상 리터럴 그대로(`ALL`이든 특정 매장이든) `WHERE g.shop_id = ?`로 정확히 매칭하는 단일 쿼리로 단순화 — 두 분기·`ROW_NUMBER` 서브쿼리 제거. 결과적으로 ALL 조회 시 `goods.shop_id`가 실제로 `'ALL'`인 본사 공통 상품만 나옴(매장별 상품은 특정 매장을 선택해야 보임).

### [2026-08-15.02] 키오스크 옵션조합 매핑관리 — 탭1/탭2 모두 2열(좌우) 레이아웃으로 변경
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`
- **내용**: 상하 분할이 보기 불편하다는 피드백으로 좌우 2열로 재배치.
  ① 탭1(등록/수정): "세트상품(기본품목) 선택"(좌) / "세부옵션 선택"(우) — 기존 상하 50%/50%를 좌우 50%/50%로 변경.
  ② 탭2(등록현황): 기존 단일 평면 그리드(조합 1건=1행, 매장/기본품목/옵션조합/목표단품/사용)를 목표단품 기준 마스터-디테일 2열로 재구성 — 좌측(40%)은 `target_gd_id` 기준으로 그룹핑한 목표단품 목록(구성수 포함), 우측(60%)은 좌측에서 선택한 목표단품에 매핑되는 조합들(매장/세트상품/옵션조합/사용)만 표시. 우측 행 클릭 시 기존과 동일하게 탭1로 불러와 수정. 목표단품 하나에 여러 조합(다른 세트상품·매장)이 걸릴 수 있는 구조를 더 명확히 보여줌.

### [2026-08-15.01] 키오스크 옵션조합 매핑관리 — 세부옵션을 goods_special로 한정 + 선택 순서를 목표단품→세트상품으로 변경
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`, `backend/master_data/goods_kiosk_opt_map_db.py`, `backend/master_data/goods_kiosk_opt_map_router.py`
- **내용**: 실사용 화면 스크린샷(세트상품 등록)으로 실제 데이터 구조 확인 — 키오스크가 파는 "기본품목"(예: 아메리카노)은 실제로 이미 `GOODS.GD_SPL_ST='S'`인 세트상품이고, 옵션(예: ICED)은 `goods_special.GDS_ID`. 직원용 POS 완결형 단품(예: 003030 I아메리카노(D))과는 별개 개념임을 확인. 또한 같은 옵션코드(예: 021000 ICED)가 여러 세트상품에 재사용된다는 것도 확인 — DTL의 PK가 이미 `(...,BASE_GD_ID,MAP_NO,OPT_GDS_ID)`라 컬럼 추가 없이 구분 가능함을 사용자와 함께 검증.
  ① `fetch_goods_special_list`(신규) + `/api/goods-kiosk-opt-map/goods-special`: 특정 기본품목(세트상품)의 `goods_special` 구성상품만 조회(`live_yn='Y'`만, 취소/미사용 옵션 제외). "세부옵션 선택" 리스트를 전체 상품이 아니라 이 결과로 한정 — 실제 키오스크에서 나올 수 없는 조합을 등록하는 실수 방지.
  ② `fetch_goods_master_list`에 `gd_spl_st` 컬럼 추가(두 분기 모두) — 프론트에서 세트상품(`GD_SPL_ST='S'`)만 걸러 "세트상품 선택" 리스트로 사용.
  ③ 화면 흐름을 목표단품(TARGET_GD_ID, 팝업) → 세트상품(BASE_GD_ID, 본문 상단 리스트, gd_spl_st='S'만) → 세부옵션(OPT_GDS_ID, 본문 하단 리스트, goods_special 구성만) 순서로 변경 — 이전엔 기본품목 팝업이 먼저였으나, "집계하고 싶은 상품(target)을 먼저 정하고 그게 어떤 세트+옵션 조합에서 오는지 찾는" 사용자 작업 흐름에 맞춤. 세트상품 변경 시 이전에 고른 옵션은 초기화(다른 세트의 구성일 수 있으므로).

## 2026-08-14

### [2026-08-14.09] ProductSelectDialog — 단일선택 모드(singleSelect) 옵션 추가
- **파일**: `frontend/src/ProductSelectDialog.jsx`, `frontend/src/GoodsKioskOptMapCret.jsx`
- **내용**: 공용 `ProductSelectDialog`는 Ctrl/Shift/드래그로 여러 상품을 한 번에 고르는 다중선택이 기본인데, 키오스크 옵션조합 매핑관리의 "기본품목 선택"은 정의상 1개만 골라야 함(여러 개 고르면 의미 없음). 기존 3개 사용처(`LabelPrint.jsx`/`PrinterGdCret.jsx`/`PromotionGoodsModal.jsx`)에 영향 없이 고치기 위해, 기본값 `false`인 신규 선택적 prop `singleSelect`를 추가 — `true`일 때만 Ctrl/Shift 토글과 드래그 범위선택을 막아 항상 0~1건만 선택되게 하고 안내문구도 바꿈. 세 화면 모두 이 prop을 넘기지 않아 기존 동작 그대로 유지되는 것 확인. `GoodsKioskOptMapCret.jsx`의 기본품목 팝업에만 `singleSelect` 적용.

### [2026-08-14.08] 세트상품 분석(SttBsnGd 탭5) — 직접판매수량 0인 옵션류 상품이 목록에 나오던 버그 수정
- **파일**: `backend/business/stt_bsn_gd_db.py`(fetch_tab5_gds)
- **내용**: HOT/ICED/샷추가/오트밀크 등 "요청"(옵션) 분류 상품들이 하위ID 없이 판매수량 0·매출금액 0인 채로 목록에 그대로 나오는 문제. 이 상품들은 다른 상품의 옵션(하위상품)으로만 쓰여도 `stt_bsn_gd`에 자기 자신의 집계 행이 생기지만, 직접(단독) 판매수량(SBG_REAL_QTY)은 0으로 유지됨. 세트상품 분석은 "실제 판매된 상품 + 그 구성"을 보는 화면이므로 직접판매수량이 0인 행은 노이즈 → 서브쿼리 A의 GROUP BY 뒤에 `HAVING SUM(stt_bsn_gd.SBG_REAL_QTY) <> 0` 추가해 제외.

### [2026-08-14.07] 세트상품 분석(SttBsnGd 탭5) — 하위상품 행마다 상품 합계가 반복되어 Footer 합계가 부풀려지던 버그 수정
- **파일**: `frontend/src/SttBsnGd.jsx`
- **내용**: [2026-08-14.05]에서 매장 GROUP BY 문제는 고쳤지만, 매장 1곳만 선택해도 세트상품 1건이 하위상품 개수만큼 여러 행으로 나오는 구조(하위ID별 1행)는 그대로라 상품 단위 합계(실단가/판매 수량/매출 금액)가 매 행마다 반복 출력됨 → `showFooter` 합계가 하위상품 개수배로 부풀려짐(스크린샷: 하위 3개인 상품이 775,200원을 3번 합산). `insertGroupSubtotals` 옆에 `blankRepeatedGroupValues(data, groupKey, blankKeys)` 유틸 추가 — `tab5Filtered`에서 같은 `gd_id`가 연속될 때 `gd_uc`/`sbg_real_qty`/`cal_sbg_real_amt`를 첫 행에만 남기고 이후 행은 빈 문자열로 비움(빈 문자열은 Footer 합산 시 `Number('')‖0`으로 0 처리되고 셀 표시도 공백 처리되는 DataGrid 기존 규칙 재사용). 하위ID/수량/금액(하위상품 자체 합계) 컬럼은 그대로 유지.

### [2026-08-14.06] 키오스크 옵션조합 매핑관리 — 기본품목 선택 팝업을 공용 ProductSelectDialog로 교체
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`
- **내용**: [2026-08-14.04]에서 인라인으로 새로 만든 "기본품목 선택 팝업"(대/중/소분류 버튼+검색+그리드)이 CLAUDE.md 공용모듈 우선 원칙 위반이라는 지적. 조사 결과 이미 `ProductSelectDialog.jsx`(+ `CategorySelectDialog.jsx`)가 `PromotionGoodsModal.jsx`/`PrinterGdCret.jsx`/`LabelPrint.jsx`에서 쓰이는 정식 상품검색 팝업으로 존재해 그걸로 교체. 자체 조회 버튼·기간필터·가상스크롤·다중선택이 포함된 큰 팝업이라 "조회 버튼이 없다"던 문제도 함께 해결됨.
  - 처음엔 `CategorySelectDialog`만 재사용하고 상품 그리드는 직접 만든 `goodsAll`(매장 미선택시 전체매장 gd_id 중복제거) 기반으로 유지하려 했으나, 사용자가 "프로모션에서 쓰는 큰 팝업처럼" 요청 → `ProductSelectDialog` 전체를 그대로 사용하는 것으로 최종 결정.
  - 트레이드오프: `ProductSelectDialog`는 `/api/label-print/products/list`에 결합되어 있고 이 API는 `shop_id='ALL'`을 "전체매장"이 아니라 문자 그대로 "본사공통상품"만 필터링함 — 매장 미선택 시 본사공통 상품만 뜬다(직접 구현했던 전체매장 중복제거 로직과 다름). 탭1 본문의 목표단품/세부옵션 리스트는 여전히 자체 `/goods-master`(전체매장 중복제거 지원) 사용이라 거기엔 영향 없음.

### [2026-08-14.05] 세트상품 분석(SttBsnGd 탭5) — 매장 ALL 조회 시 상품·하위상품이 매장별로 쪼개져 따로따로 나오던 버그 수정
- **파일**: `backend/business/stt_bsn_gd_db.py`(fetch_tab5_gds)
- **내용**: 탭5는 두 서브쿼리(A=stt_bsn_gd 상품합계, B=bsn_gd_gds 하위상품합계) 모두 `GROUP BY`에 `shop_id`가 포함되어 있어, 매장을 'ALL'(또는 멀티매장)로 조회하면 같은 상품+같은 하위상품 조합이 매장 수만큼 별도 행으로 쪼개져 나왔음(화면엔 매장 컬럼이 없어 사용자 눈엔 "상품명 옆에 하위ID가 안 붙고 따로따로 리포팅"되는 것처럼 보임). tab1(fetch_tab1_gd)은 애초에 `GROUP BY`에 shop_id를 넣지 않아 매장 선택과 무관하게 상품 단위로 정상 합산되는 것과 대조. A·B 서브쿼리의 SELECT/GROUP BY/조인 조건에서 shop_id를 모두 제거해 tab1과 동일하게 상품+하위상품 단위로 매장을 합산하도록 수정.
- **부수 확인**: `db스키마/bsn_gd_gds.sql` 파일 하단 주석("gds_id=부모, gd_id=하위")은 `bsn_mst_hq_rtv_db.py`(_fetch_goods_list_merged, 최근 수정분)의 반대 취지 주석·조인 전제(GD_ID=기본/부모품목, GDS_ID=옵션/하위상품)와 모순됨. 후자가 실제 조인 로직(A.gd_id=B.bgg_id)의 근거로 이미 검증되어 쓰이고 있어 이번 수정도 그 전제를 따름 — DDL 파일 주석이 오기일 가능성이 있으니 필요 시 스키마 문서 쪽을 확인/정정 권장.

### [2026-08-14.04] 키오스크 옵션조합 매핑관리 — 탭+팝업 구조로 재설계 (기본품목 팝업, 탭1 등록/수정·탭2 등록현황)
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`, `frontend/src/GoodsAddFctCret.jsx`(레이아웃 참고, 수정 없음)
- **내용**: [2026-08-14.03]의 좌(상품목록)/우(조합목록) 3분할 안이 화면이 좁아 불편하다는 피드백 → 기본품목은 검색 팝업(대/중/소분류+검색, `GoodsAddFctCret.jsx` 좌측 패널과 동일한 필터 UX)으로 분리하고, 본문은 탭 2개로 재구성.
  ① 탭1(등록/수정): 상단바에 기본품목 배지+[기본품목 선택](팝업 오픈) 버튼, 선택 후 본문 상단=목표단품(POS 완결형) 선택 리스트(클릭=지정, 이미 지정된 행은 `✓` 표시), 본문 하단=세부옵션 선택 리스트(클릭=누적 추가, 이미 추가된 행은 `✓` 표시). 상단바에 기본품목+옵션 배지들(×로 제거)+목표단품이 실시간 조합 형태로 표시.
  ② 탭2(등록현황): 등록된 조합 그리드(세트상품명=기본품목명 검색). 행 클릭 시 해당 조합을 탭1로 그대로 불러와 수정 상태로 전환(`selectExistingCombo`) — 신규/수정 모두 같은 탭1 작업 흐름 재사용.
  ③ 엑셀 업로드/양식 다운로드는 탭1 상단바에 유지.
- 설계 논의: `GOODS_KIOSK_OPT_MAP`(마스터=기본품목+목표단품+map_no)/`GOODS_KIOSK_OPT_MAP_DTL`(상세=옵션코드, 여러 행) 스키마를 컬럼분할·JSON 저장 대안과 비교 검토 후 현행(여러 행) 유지로 확정 — 매핑 dict는 리포트 조회 시 1회만 로드해 캐싱하므로 DTL 행 구조가 분석 성능에 영향 없고, 오히려 정규화된 행 구조가 향후 임시 분석 SQL 작성 시 인덱스를 탈 수 있어 유리하다는 결론.

### [2026-08-14.03] 키오스크 옵션조합 매핑관리 — UI 전면 재설계(좌/우 클릭식 조합구성) + 매장 미선택(ALL) 저장 지원
- **파일**: `frontend/src/GoodsKioskOptMapCret.jsx`, `backend/master_data/goods_kiosk_opt_map_db.py`, `backend/bsnManagement/bsn_mst_hq_rtv_db.py`
- **내용**: DDL 실행 후 실제 화면(HMR)으로 확인해보니 [2026-08-14.02]에서 만든 "그리드 직접 편집 + 옵션 체크리스트 팝업" UI가 불편하다는 피드백. `GoodsAddFctCret.jsx`(세트상품 등록)의 좌/우 분할 패턴을 참고해 전면 재설계.
  ① UI: 좌측 = 전체 상품 목록(대/중/소분류 캐스케이딩 `/api/goods-cret/gdh·gdmj·gdmr` 재사용 + 상품명/ID 검색), 우측 상단 = 등록된 조합(세트) 목록(세트상품명 검색), 우측 하단 = 선택한 조합의 옵션(구성품) 목록. 좌측 상품 클릭 → 상단 "선택 상품" 배지 표시 → [기본품목 지정]/[옵션 추가]/[목표단품 지정] 버튼으로 "작업 중인 조합" 바에 배지 형태로 조립 → 저장. 우측 목록 클릭 시 기존 조합을 그대로 불러와 수정. 그리드 직접 타이핑·모달 팝업 방식은 제거.
  ② 매장 선택 필수 요건 제거: "매장 선택 안 해도 됨, 안 하면 shop_id='ALL'로 저장"이라는 요청에 따라 프론트 검증(`ALL 불가`) 삭제, `save_map`도 `row_shop_id`가 비어있으면 무조건 `'ALL'` 기본값으로 저장하도록 변경(기존엔 `'ALL'`이면 스킵하던 로직 제거).
  ③ `fetch_goods_master_list`(좌측 상품목록): `shop_id='ALL'`일 때는 특정 매장 상품만 보여주는 게 아니라 브랜드 전체 매장의 상품을 `gd_id` 기준 `ROW_NUMBER() OVER(PARTITION BY gd_id ...)`로 중복 제거해 보여주도록 분기 — 매장을 안 골라도 상품을 고를 수 있어야 하므로.
  ④ `bsn_mst_hq_rtv_db.py::_fetch_goods_list_merged`: 매핑 dict 조회 시 `(매장,base,옵션집합)` 매장별 매핑을 먼저 찾고, 없으면 `('ALL',base,옵션집합)` 브랜드 전체 공통 매핑으로 폴백하도록 수정 — 매장별 매핑 없이 등록된 공통 매핑도 리포트에서 정상 매칭되도록.

### [2026-08-14.02] 키오스크 옵션조합 → POS 완결형 단품코드 매핑 (신규 화면 + 본사 상품 합산 리포트 확장)
- **파일**: `backend/master_data/goods_kiosk_opt_map_db.py`(신규), `backend/master_data/goods_kiosk_opt_map_router.py`(신규), `backend/master_data/__init__.py`, `frontend/src/GoodsKioskOptMapCret.jsx`(신규), `frontend/src/Mdi.jsx`, `backend/bsnManagement/bsn_mst_hq_rtv_db.py`, `backend/bsnManagement/bsn_mst_hq_rtv_router.py`, `frontend/src/BsnMstHqRtv.jsx`
- **내용**: 인케이코리아 문의 — POS는 온도·원두까지 포함한 완결형 단품코드(예 A103=아메리카노·아이스·디카페인)로 상품을 개별 생성하는데, 키오스크는 기본품목(아메리카노) 선택 후 옵션(온도/원두)을 순차 선택하는 구조라 판매가 "기본품목+옵션조합"으로 기록돼 매장(키오스크 운영 여부)마다 상품별 집계가 어긋난다는 요청. 조사 결과 세트상품(`goods_special`/`bsn_gd_gds`)은 반대로 매출이 새 세트코드에 집계되는 구조라 부적합했고, 매출은 항상 `BSN_GD`(기본품목) 행에만 찍히고 옵션은 `BSN_GD_GDS`(수량/부가금액만, 매출 없음)에 별도 기록되는 구조임을 확인. N:1(기본품목+옵션 여러 개 → 단품 1개) 매핑이 필요해 기존 `GOODS.GD_UPP_ST/GD_UPP_GD_ID`(1:1 레거시 컬럼)로는 표현 불가 → 별도 매핑 테이블 신설.
  ① 신규 테이블 `GOODS_KIOSK_OPT_MAP`(마스터: 기본품목+조합번호→목표단품)/`GOODS_KIOSK_OPT_MAP_DTL`(상세: 조합 구성 옵션코드) — Claude는 운영 DB DDL 실행 불가(CLAUDE.md 원칙 0)라 DDL은 `db_scripts/goods_kiosk_opt_map_create.sql`에 작성만 해둠(SYS_MENU 등록 템플릿 포함), 아직 미실행 상태.
  ② `goods_kiosk_opt_map_db.py`/`_router.py`: 매핑 CRUD(`fetch_map_list`/`save_map`/`delete_map`, MERGE+삭제 후 재입력 패턴은 `goods_add_fct_cret_db.py::save_spl_detail` 참고) + 리포트용 매핑 dict 로더(`fetch_map_dict_for_report`). `/api/goods-kiosk-opt-map/*`.
  ③ `GoodsKioskOptMapCret.jsx`("키오스크 옵션조합 매핑관리", `m_goods_kiosk_opt_map`): 그리드 CRUD + 엑셀 양식 다운로드/업로드(`xlsx` 라이브러리로 프론트에서 파싱, `GoodsExcelCret.jsx`와 동일 패턴) — 인케이코리아가 회신할 [매장/기본품목코드/옵션조합/목표단품코드] 매핑표를 그대로 업로드해 일괄 반영하도록 설계.
  ④ `bsn_mst_hq_rtv_db.py`: 기존 "탭3 상품 합산 조회"(`fetch_goods_list`)에 `merge_kiosk_opt` 옵션 추가. `False`(기본)면 기존 SQL 집계 그대로(회귀 없음). `True`면 `BSN_GD`+`BSN_GD_GDS` raw 행을 그대로 가져와(#temp 금지, CTE·Python 집계 원칙) `(shop_id,bsn_dt,bsn_no,gd_id)` 단위로 옵션조합을 모아 매핑 dict와 대조 → 매핑되면 목표단품코드로, 안되면 기존 기본품목 코드로 그대로 집계(원장 데이터는 절대 수정하지 않고 조회 시점에만 적용). 신규 함수 `_fetch_goods_list_merged`.
  ⑤ `BsnMstHqRtv.jsx` 탭3에 "키오스크 옵션조합 매핑 적용" 체크박스 추가.
  ⑥ SYS_MENU 등록 완료(사용자가 `외부적용/db스키마/menu_cc.sql`에 직접 추가) — `m_goods_kiosk_opt_map` / '세트상품 옵션 매핑설정' / 부모 `m_gd_mng` / sort_no 1190 / group 5. `GOODS_KIOSK_OPT_MAP`/`_DTL` 테이블 DDL(`db_scripts/goods_kiosk_opt_map_create.sql`)은 아직 미실행.

### [2026-08-14.01] 모바일 매장 대시보드 — 전일 마감 매출 → 당일 실시간 매출 전환
- **파일**: `backend/dashboard_db.py`, `backend/dashboard_router.py`, `mobile-frontend/src/DashboardShopMobile.jsx`
- **내용**: 모바일 대시보드(`DashboardShopMobile.jsx`) 기본 조회일이 "어제"였던 이유는 데이터 소스인 `stt_bsn_mst`/`stt_bsn_gd`가 마감(정산) 시점에만 채워지는 집계 테이블이라 당일 행이 마감 전엔 존재하지 않았기 때문. 모바일 화면만 원장 테이블(`bsn_mst`/`bsn_gd`, 거래 즉시 기록)에서 직접 집계하는 "실시간" 경로를 추가해 기본 조회일을 오늘로 전환. PC 대시보드(`DashboardShop.jsx`, 동일 API 공유)는 `live` 파라미터를 보내지 않아 기존 마감 데이터 기준 그대로 유지.
  ① `dashboard_db.py`: `fetch_dash_today_summary_live`/`fetch_dash_hourly_live`/`fetch_dash_top_products_live` 신규 추가 — `bsn_mst`/`bsn_gd`를 `live_yn='Y' AND ISNULL(B_CRG_CHG_YN,'N')<>'Y'` 필터로 집계(`backend/bsnManagement/bsn_mst_hq_rtv_db.py`의 기존 "실시간 매장별 조회" 관례 재사용). 전일대비 왜곡 방지를 위해 "전일 같은 시각까지의 누적 매출"을 별도 계산. 시간대별 차트는 매장별 커스텀 시간대(`SHOP_TM`) 매칭 로직을 재현할 수 없어 정시(0~23시) 단순 집계로 근사. `fetch_dash_weekly`에는 `days` 선택 인자를 추가(기본 7일 유지)해 실시간 모드에서 마감된 6일 + 당일 실시간 포인트로 7일 추이 구성.
  ② `dashboard_router.py`: `/api/dashboard/shop`에 `live` 쿼리 파라미터 추가, `bsn_dt`가 오늘 날짜일 때만 실시간 경로로 분기. 실시간 모드는 캐시를 사용하지 않아 새로고침 버튼이 항상 최신값을 반환.
  ③ `DashboardShopMobile.jsx`: 기본 날짜를 `mobileUtils.today()`(KST 로컬 기준, 기존 UTC 기준 버그도 함께 정리)로 변경, 오늘 날짜 조회 시 `live=1` 전송. "마감 매출"→"실시간 매출" 라벨, 툴팁, "전일대비"→"전일 동시간 대비" 배지 문구, 하단 "HH:MM 기준" 캡션을 조건부로 전환해 실시간/마감 데이터를 혼동하지 않도록 처리.

## 2026-08-13

### [2026-08-13.06] 프로모션 등록 — 신규 행 미리보기 ID가 실제 채번값과 어긋나던 문제 수정
- **파일**: `frontend/src/PromotionCret.jsx`
- **내용**: `promotion` 테이블은 브랜드(h_id+s_id) 단위 마스터라 `shop_id`는 항상 `'ALL'`로 저장되고(→ `promotion_cret_db.py` `_gen_next_pmt_id`도 매장 무관 브랜드 전체 기준 채번), 실제 매장 배정은 `promotion_shop` 매핑 테이블이 담당하는 구조. 그런데 프론트 `doNew()`는 특정 매장을 선택한 상태에서 화면에 로드된 `data`(그 매장에 배정된 프로모션만 담긴 부분집합, INNER JOIN 결과)를 기준으로 다음 ID를 미리 계산해 보여주고 있어, 저장 시 서버가 채번하는 실제 ID(브랜드 전체 기준 max+1)와 어긋나 보이는 문제가 있었음. 클라이언트에서 실제 ID를 미리 계산하지 않도록 변경 — 신규 행에는 내부 식별용 임시 키(`__NEW_{uid}__`)만 부여하고, 저장 전까지 ID 컬럼은 `(자동채번)`으로 표시(DataGrid `format` 활용). 저장 후 재조회(`doSearch`)되면 서버가 채번한 실제 ID로 자연스럽게 교체됨. `promotion_shop` 매핑용 키(`pmtShopsRef`)·선택 행 매칭 등 내부 로직은 기존과 동일하게 `pmt_id` 값을 그대로 키로 사용하므로 백엔드(`save_promotions`의 `id_remap`) 변경 불필요.

### [2026-08-13.05] 쉬운상품등록 — 드래그로 PLU 추가 시 gdt_nm 항상 NULL 처리
- **파일**: `backend/master_data/goods_easy_cret_db.py`
- **내용**: `save_transform_plu` 신규 PLU INSERT 시 `gdt_nm`에 프론트가 넘긴 `item.gd_nm`(마스터 상품명 스냅샷)을 그대로 저장하던 것을 항상 `NULL`로 변경. `gdt_nm`은 조회 쿼리(`fetch_transform_plu_list`)에서 비어있으면 `goods.gd_nm`으로 자동 대체되는 표시명 override 필드인데, PLU 화면에 이름을 직접 편집하는 UI가 없어 드래그/더블클릭으로 추가할 때마다 원본 상품명이 그대로 override로 굳어지고 있었음(→ 이후 실제 상품명을 바꿔도 PLU에는 반영 안 됨). NULL로 두면 조회 시 항상 `goods.gd_nm`을 따라가 실제 상품명과 동기화됨.

### [2026-08-13.04] 상품 이미지 등록 — 가상분류 선택 시 상품 안 보이는 버그 수정
- **파일**: `frontend/src/GoodsImageCret.jsx`
- **내용**: [2026-08-13.03]에서 분류구분 라디오 추가 후 "가상분류" 선택 시 그리드가 항상 비어 보이는 문제 발견. 원인은 `doSearch`의 기존 상품 중복 제거 로직 — 같은 상품(gd_id)이 실제분류(goods_minor)와 가상분류(goods_transform)에 동시에 매핑돼 백엔드가 두 행을 내려주는데, 프론트가 `gd_id` 단독 기준으로 중복 제거하면서 SQL UNION ALL 순서상 항상 먼저 나오는 실제분류 행만 남기고 가상분류 행을 통째로 버리고 있었음(라디오 추가 전에도 잠재하던 버그, 단일 소분류 버튼 목록에 섞여 있어 드러나지 않았음). 중복 제거 키를 `gd_id` → `gd_id+gdmr_id` 조합으로 변경해 같은 상품이 실제/가상 두 분류 모두에서 보이도록 수정.

### [2026-08-13.03] 상품 이미지 등록 — 분류구분(상품분류/가상분류) 라디오 추가
- **파일**: `frontend/src/GoodsImageCret.jsx`
- **내용**: 상단 조건 영역에 "분류구분"(상품분류/가상분류) 라디오 그룹 추가. 백엔드 `goods_image_cret_db.fetch_minor_list`가 이미 `goods_minor`(flag='gdmr')·`goods_transform_minor`(flag='gdtmr')를 UNION해 내려주고 있어, 프론트에서 `flag` 기준으로 소분류 버튼 목록(`filteredMinors`)과 상품 그리드(`filteredGoods`, `minorIdsByKind`)를 함께 필터링하도록 구성 — 백엔드 변경 없음. 라디오 전환 시 선택된 소분류·상품·이미지 미리보기 초기화.

### [2026-08-13.02] 상품 엑셀 등록 — 신규/수정 안내 박스 추가
- **파일**: `frontend/src/GoodsExcelCret.jsx`
- **내용**: [2026-08-13.01]에서 "매장코드+상품ID가 기존 상품과 일치하면 작성한 컬럼만 업데이트" 되도록 검증 로직을 바꿨는데, 화면만 봐서는 이 규칙을 알기 어려워 업로드 전 화면 상단(기본 컬럼 카드 위)에 신규/수정 조건을 색으로 구분한 안내 박스 추가. `_status` 배지 색상(신규=초록/수정=파랑)과 동일한 톤으로 통일 — 신규: "상품ID 비우면 자동 채번, 상품명·분류코드 필수" / 수정: "엑셀에 작성한 컬럼만 반영, 나머지 값 유지".

### [2026-08-13.01] 상품 엑셀 등록 — 기존 상품은 작성한 컬럼만 업데이트 (다국어명 등)
- **파일**: `frontend/src/GoodsExcelCret.jsx`, `backend/master_data/goods_excel_cret_db.py`
- **내용**: 엑셀 대량 등록 화면에서 매장코드+상품ID가 **기존 상품과 일치하면 "수정"**으로 인식하는데도, 신규 등록과 동일하게 상품명·분류코드를 필수로 요구해 다국어명(영어/중국어/일본어)만 채운 엑셀로는 업데이트가 불가능했던 문제를 해결. 신규 상품(매칭 안 되는 행)은 기존 방식 그대로 상품명·분류코드 필수 유지.
  ① 프론트 `parseExcel`: `isExisting` 판정을 검증보다 먼저 계산해 기존 상품 행은 상품명/분류코드 필수 체크를 건너뜀. 초기 행 필터도 `r.GD_NM` 단독 조건이라 상품명 없는 행이 통째로 걸러지던 것을 `r.GD_NM || (SHOP_ID && GD_ID)` 로 완화.
  ② 사용여부(`LIVE_YN`) 기본값 `'Y'` 적용을 **신규 행에만** 한정 — 기존엔 엑셀에 사용여부 컬럼이 없어도 항상 `'Y'`가 채워져 전송돼, 다국어명만 고치려 해도 매번 사용중 상태로 강제 복귀되던 부수 버그를 함께 수정.
  ③ 백엔드 `bulk_save_goods`: 분류코드(GDMR_ID) 필수+유효성 검사를 INSERT/UPDATE 분기보다 먼저 무조건 실행하던 순서를 변경 — 값이 있으면 그대로 검증하되, 없을 때는 신규 행에서만 오류 처리. UPDATE는 원래부터 엑셀에 실제로 있는 컬럼만 SET하는 구조라 백엔드 쿼리 자체는 변경 없음.



### [2026-08-11.07] 상품 대량 저장/분배 — goods 테이블 락 승격 제거 (MERGE HOLDLOCK 폐지 + 청크 커밋 + 저장 멱등화)
- **파일**: `backend/master_data/goods_cret_db.py`, `backend/master_data/goods_cret_router.py`, `backend/master_data/goods_excel_cret_db.py`, `backend/master_data/goods_excel_cret_router.py`, `frontend/src/goodsSaveUtils.js`(신규), `frontend/src/GoodsCret.jsx`, `frontend/src/GoodsRetailCret.jsx`, `frontend/src/GoodsExcelCret.jsx`
- **내용**: [2026-08-11.06]의 Nginx 타임아웃 상향은 504 화면 오류만 없앨 뿐 락 문제는 그대로여서 근본 개선을 진행. **운영 DB 실측으로 문제 확정** — `sys.dm_db_index_operational_stats` 기준 goods PK의 **락 승격(index_lock_promotion_count) 13,229회**(시도 53,350회), `sys.dm_os_wait_stats`의 **`LCK_M_IX` 최대 대기 168,738ms(2분 49초)**, `LCK_M_S` 총 25.6분·최대 38.5초. 즉 대량 저장 중 goods가 테이블 전체 락으로 승격돼 POS·PB 등 NOLOCK 미사용 세션이 실제로 수 분간 멈췄음. (webCC 화면은 전 SELECT가 WITH(NOLOCK)이라 영향 없음 → 그동안 드러나지 않았음)
  ① **분배 경로의 `MERGE ... WITH(HOLDLOCK)` 제거** — HOLDLOCK은 매칭 확인을 위해 키 범위 락을 잡는데, goods 클러스터형 PK가 `(H_ID,S_ID,SHOP_ID,GD_ID)`라 해당 매장 상품 구간 전체가 트랜잭션 내내 잠기는 효과. `_fetch_existing_gd_ids()`로 대상 매장의 기존 gd_id를 **NOLOCK 1회 조회**해 두고 '있으면 UPDATE·없으면 INSERT'로 분기(엑셀 등록이 쓰던 prefetch 패턴과 동일). 범위 락 소멸 + 왕복 횟수 감소.
  ② **청크 커밋(SAVE_CHUNK=1000)** — 기존엔 [2026-06-12.10]의 원자성 보장 때문에 전체를 한 트랜잭션으로 묶어 커밋이 맨 끝 1회뿐이었고, 그래서 첫 행의 락이 마지막 행까지 유지(락 보유 시간 = 저장 전체 시간)됐음. 1,000건마다 커밋해 락 보유를 초 단위로 단축. `_exec_partial_update`의 IN 청크에도 적용. 엑셀 등록(`bulk_save_goods`)에도 동일 적용.
  ③ **저장 멱등화(①②로 낮아진 원자성 보완)** — 청크 커밋은 '전부 아니면 전무'를 포기하므로, 대신 **같은 요청을 다시 보내도 결과가 같도록** 만듦. 비멱등의 유일한 원천이던 **신규 gd_id 채번을 저장 전으로 분리**: `reserve_gd_ids()` + `POST /api/goods-cret/reserve-ids`. 화면이 저장 전에 번호를 받아 행에 채우고 즉시 state 반영 → 응답을 못 받아 재시도해도 같은 gd_id로 들어가고, 백엔드가 존재 여부로 INSERT/UPDATE를 가르므로 **중복 등록 없음**. 저장 분기에서 `_isNew` 플래그 의존을 제거하고 존재 여부 판정으로 대체(재시도 시 PK 충돌 대신 UPDATE). 저장 실패 메시지에 "다시 저장하면 중복 없이 이어집니다" 안내 추가. ⚠ 기존 코드에 있던 잠재 버그도 함께 수정 — 분배 시 대상 매장 루프가 자기 매장보다 먼저 돌면 `_prepare`가 gd_id를 먼저 채워 `new_ids`에 안 잡히던 문제(신규 행 채번 결과가 화면에 반영되지 않음)를 첫 채번 시점 기록으로 변경.
  ④ **프론트 청크 전송** — 공용 `goodsSaveUtils.js` 신설(`saveGoodsChunked`, `reserveGdIds`, `goodsChunkSize`). 3개 화면(외식형·유통형·엑셀등록)이 공유. 요청 1건이 몇 초로 짧아져 **504가 원천 소멸**(Nginx 600초에 의존하지 않음)하고 `저장 중입니다... (1,000/7,814)` 진행률 표시. 매장 수가 많을수록 청크를 잘게(`2000/매장수`, 50~500) 조정. 저장·분배는 조회와 별도 `saveCtrlRef` AbortController 사용(`apiFetch`는 호출마다 이전 요청을 취소해 청크 전송이 끊기므로).
  ⑤ 부수 수정 — 엑셀 등록의 `fetch_existing_gd_ids_grouped`에 `shop_ids` 필터 추가(청크마다 브랜드 전체 상품을 다시 읽지 않도록), 엑셀 저장 API에 `row_offset` 추가(청크 분할 후에도 오류 메시지의 '몇 행'이 실제 엑셀 행과 일치).
  ※ 3번 항목(`ALTER TABLE goods SET (LOCK_ESCALATION = DISABLE)`)은 사용자 판단으로 **보류** — ①②로 승격이 사라지는지 운영 지표를 지켜본 뒤 결정. 확인 방법: 위 두 DMV를 재측정해 `index_lock_promotion_count` 증가가 멈췄는지 확인(누적값이므로 SQL Server 재시작 전까지는 기존 수치가 유지됨 → 증가분으로 판단).
  ⚠ **프론트·백엔드 동시 배포 필요** — 백엔드만 배포하면 화면이 `reserve-ids`를 호출하지 않아 저장 중 채번 폴백 경로로 동작(멱등성 미확보). 프론트만 배포하면 `/api/goods-cret/reserve-ids`가 404. `ast.parse`·esbuild 문법 검사 통과.

### [2026-08-11.06] 상품등록·엑셀등록·분배 504 게이트웨이 타임아웃 — Nginx /api 대기시간 상향
- **파일**: `외부적용/nginx.conf`, `외부적용/서버설정/nginx_api_timeout_적용.md`(신규)
- **내용**: 상품등록/상품엑셀등록/매장 분배에서 **`HTTP 504`가 뜨는데 DB에는 정상 저장**되는 증상. 원인은 Nginx `location /api` 블록에 프록시 타임아웃 지시어가 전혀 없어 **`proxy_read_timeout` 기본값 60초**가 적용된 것 — 수천 건(예: 7,814건 × 매장 2곳 분배) 저장이 60초를 넘기면 Nginx가 먼저 연결을 끊고 504를 반환하고, FastAPI는 그대로 실행을 마쳐 커밋까지 하므로 "화면은 오류, DB는 저장됨"이 됨. 즉 504는 저장 실패가 아니라 게이트웨이 대기 초과. **조치**: `/api` 블록에 `proxy_read_timeout 600s` / `proxy_send_timeout 600s` / `proxy_connect_timeout 75s` / `send_timeout 600s` / `client_body_timeout 600s` / `client_max_body_size 100M`(81번 포트 서버 블록엔 없어 엑셀 업로드 1M 제한이던 것도 함께 해소) / `proxy_request_buffering off` 추가. **`외부적용/nginx.conf`에 운영 중인 실제 설정 파일을 받아 위 변경을 직접 반영** — 서버 `D:/nginx/nginx-1.28.1/conf/nginx.conf`로 덮어쓰면 되는 상태(적용 절차·`nginx -t` → `nginx -s reload`는 `외부적용/서버설정/nginx_api_timeout_적용.md`). 변경 3곳: ① 443 블록(www.cube-tech.co.kr) `/api` 타임아웃 ② 81 블록(localhost) `/api` 타임아웃 ③ 81 블록 서버 레벨 `client_max_body_size 100M`(443에만 있고 81에는 없어 기본 1M이었음 → 81 경유 대용량 엑셀·상품 이미지 업로드 시 413). 로그인 전용 `location = /api/auth/login`은 응답이 빨라 미변경. ⚠ 로컬에 nginx가 없어 `nginx -t` 문법 검사는 미실시 — 서버에서 확인 필요. 백엔드 `QUERY_TIMEOUT=120초`는 **SQL 문 1개당** 제한이라 짧은 문장을 반복하는 대량 저장에는 걸리지 않으므로 그대로 두고, 필요 시 `WEBCC_DB_QUERY_TIMEOUT`로 조정. 프론트 `fetchUtils.js`에는 자체 타임아웃이 없어 Nginx 상향만으로 해결됨. ※ 후속 권장: 10분 대기는 lock 보유도 길어지므로 저장/분배를 1,000건 청크+배치 커밋(고객 일괄등록·선불카드 패턴)으로 분할.

### [2026-08-11.05] 기간별 분석 — 정렬 토글(기간순/매장순) + 그룹 소계행
- **파일**: `frontend/src/BsnMstTerm.jsx`, `backend/business/bsn_mst_term_db.py`
- **내용**: 매장 2곳 이상 조회 시 그룹 소계행(`_isSubtotal`)을 자동 삽입. 툴바에 정렬 라디오 추가 — **기간순**(기본, 주차/요일/월/분기별 소계) / **매장순**(매장별 소계). PB 원본 `w_bsn_mst_term.ue_sort_all` 의 TERM/SHOP 버튼과 동일 정렬키(`week_num, shop_sort_no, shop_shop_nm` ↔ `shop_sort_no, shop_shop_nm, week_num`). 소계행 계산: 금액·건수는 단순 합산, **빌 평균은 소계매출÷소계빌수**, **회전율은 그룹 평균**(배수라 합산 불가), 최초/최종판매일은 MIN/MAX. 이에 맞춰 빌평균·회전율 컬럼에 `noSum` 지정(footer 합계 제외)하고 회전율은 소계가 소수로 나오므로 공용 `fmtDec1` 적용(마감 매출 조회 [2026-08-11.03]과 동일). 백엔드는 소계 그룹키·매장 식별을 위해 `sbm.shop_id` 를 SELECT/GROUP BY 에 추가 — 매장명이 같은 매장이 한 행으로 합쳐지던 문제도 함께 해소.

### [2026-08-11.04] 기간별 분석 — 매장 다중 선택 지원
- **파일**: `frontend/src/BsnMstTerm.jsx`, `backend/business/bsn_mst_term_db.py`
- **내용**: 상단 매장 드롭다운을 체크박스 멀티선택으로 전환(`PageToolbar`의 `multiShop` prop, 일 매출현황 `DayBsnRtv.jsx` 선례와 동일). 백엔드는 기존 스칼라 2회 바인딩(`shop_id = CASE ISNULL(?,'ALL') ... END`)을 공용 `common_db.build_shop_filter()` 로 교체해 `'ALL'`(조건 없음) / 단일(`= ?` seek 유지) / 멀티(`IN (?,?)`) 를 모두 처리. `_build_select()` 에 `shop_cond` 파라미터를 추가하고 주별·요일별·월별·분기별 4개 조회 함수의 파라미터를 `[h_id, s_id] + shop_params + [fm_dt, to_dt]` 순서로 정리.

### [2026-08-11.03] 마감 매출 조회 — 봉사료 컬럼 제거, 회전율 소수점 1자리 표기
- **파일**: `frontend/src/SttBsnMst.jsx`, `frontend/src/formatUtils.js`
- **내용**: 조회 그리드에서 `sb_svc_crg_amt`(봉사료) 컬럼 삭제. 회전율(`sb_tb_trv_per`)은 `type:'num'` 기본 렌더가 `Math.round` 라 정수로 잘려 보이던 것을 `#.#` 로 표기하도록 `format` 지정 + 합계 제외(`noSum`). 배수라서 합계가 무의미. 화면 안에 포맷 함수를 선언하지 않도록(CLAUDE.md §11) 공용 `formatUtils.js` 에 `fmtDec1`(소수점 1자리, 빈값은 공백) 추가하고 import. 엑셀 등록 탭 미리보기의 회전율에도 같은 포맷 적용(엑셀 양식 컬럼 자체는 유지 — 봉사료도 등록 항목으로는 남겨둠).

### [2026-08-11.02] 마감 매출 엑셀 등록 — 레거시 ODBC 드라이버 날짜 바인딩 오류(HYC00) 수정
- **파일**: `backend/business/stt_bsn_mst_db.py`
- **내용**: 운영 서버의 레거시 `SQL Server` ODBC 드라이버가 ODBC 3.0 의 `SQL_TYPE_DATE` 를 구현하지 않아 `datetime.date` 를 바인딩하면 `HYC00 선택 기능을 구현하지 않았습니다 (SQLBindParameter)` 발생. `_bind_dt()` 헬퍼로 `date → datetime`(자정, `SQL_TIMESTAMP`) 변환 후 바인딩하도록 3곳 수정 — 기존 등록 여부 조회(`fetch_existing_keys`), INSERT 의 `BSN_DT`, DELETE 의 날짜 범위.

### [2026-08-11.01] 마감 매출 조회 — 엑셀 일괄 등록 / 선택 행 삭제 추가 (대리점 이상 권한)
- **파일**: `frontend/src/SttBsnMst.jsx`, `backend/business/stt_bsn_mst_db.py`, `backend/business/stt_bsn_mst_router.py`
- **내용**: 조회 전용이던 마감 매출 화면(PB `w_stt_bsn_mst`)에 **`STT_BSN_MST` 테이블만** 대상으로 하는 등록/삭제 기능을 추가. 원장(`BSN_MST`)·상품별 집계(`STT_BSN_GD`) 등 다른 테이블은 건드리지 않는다.
  - **권한**: CC마스터(`auth_type` master/admin/date_pw/bixdev) · 관리자(`ccu_st='A'`) · 대리점(`ccu_st='P'`)만. 프론트는 탭 자체를 숨기고, 백엔드 `_require_manage()` 가 403으로 재차 차단(이중 방어). 대리점(P)은 `_check_hq_scope()` 로 `HEADQUARTERS.P_ID` 가 일치하는 담당 본사만 처리 가능 — 파라미터 조작 방지.
  - **탭 구성**: 「마감 매출 조회」 / 「엑셀 등록」 2탭(`tab-header`/`tab-btn` 공통 스타일). 권한 없으면 탭 바 미노출 → 기존 조회 화면과 완전히 동일.
  - **삭제**: 조회 그리드 맨 앞 `[선택]` 체크박스 컬럼(`type:'checkbox'`) → 툴바 [삭제]. 체크박스 더블클릭 시 그 행부터 끝까지 일괄 토글(PB `doubleclicked` 관행, CLAUDE.md §14). `BSN_DT` 가 datetime 이라 `>= 일자 AND < 일자+1` 하루 범위로 비교. 기존 `dw_1` 컬럼 설정에 `_sel` 이 없어 맨 뒤로 밀리는 것을 막으려고 권한자용 `gridId='dw_1_sel'` 로 분리 저장.
  - **엑셀 등록**: 양식 다운로드(헤더 메모 + 예시행 + 입력안내 시트) → 드래그&드롭 업로드 → 미리보기 검증 → 툴바 [저장]. 양식 컬럼은 조회 화면 컬럼 전체 + 매출금액 계산 원본(`SB_REAL_AMT`·`SB_TRD_AMT`)·면세/환경분담금. 조회 화면 헤더 「매장」은 매장 주문수(`SB_SHOP_CNT`)여서 매장코드와 헷갈리지 않도록 엑셀 헤더를 「매장 주문수/포장 주문수/배달 주문수」로 풀어 씀.
  - **중복 처리**: 이미 있는 (매장, 일자)는 **덮어쓰지 않고 건너뛰고** 사유를 표시 — 마감 매출은 되돌리기 어려워 삭제를 먼저 거치도록 유도. 엑셀 안의 중복도 첫 행만 등록.
  - **컬럼 정의 근거**: `pb.export/d_stt_bsn_mst.srd` 의 `retrieve=` SELECT 와 `column=(type=...)` 정의에서 실제 테이블 컬럼·타입을 추출(금액 decimal / 건수 long / 플래그 char(1) / 일시 datetime). 엑셀에 없는 숫자 컬럼은 0, 문자 컬럼은 NULL, 플래그는 기본값(`SB_STT_YN='Y'`, `SB_MOD_YN='N'`, `SB_TRN_YN='N'`, `LIVE_YN='Y'`)으로 INSERT.
  - **성능**: 행마다 SELECT 하지 않고 엑셀의 매장·기간 범위로 기존 키를 1회 조회(`IN` 200개씩 분할), INSERT/DELETE 는 500건 단위 배치 커밋(고객 일괄등록과 같은 패턴). 오류 목록은 200건까지만 반환하고 나머지는 요약.

---

## 2026-08-10

### [2026-08-10.02] 바코드 라벨출력 관리 — 3번째 탭 「저울 바코드 설정」 신설 (CubeStation IdEnvCret 이식)
- **신규 파일**: `backend/label_print/scale_env_db.py`, `backend/label_print/scale_env_router.py`, `frontend/src/ScaleBarcodeEditor.jsx`
- **수정 파일**: `backend/label_print/__init__.py`, `frontend/src/LabelPrint.jsx`
- **내용**: CubeStation `frontend/src/pages/IdEnvCret.jsx`(PB `w_id_env_cret`) + `backend/id_env_cret_*.py` 를 webCC 본사 화면으로 이식. 저울이 출력한 바코드의 상품코드·금액·단가·수량 **자릿수 정의**(`ID_ENV`, `IDE_ST='G'`)를 본사에서 세팅하면 CubeStation `master_sync` 가 매장 `id_env` 로 내려주고 POS 가 `GD_UC_ST='W'/'H'` 해석에 사용한다([2026-08-10.01] 단가체계 W/H 와 한 세트).
  - **스코프·채번 차이 대응**: CubeStation 로컬은 PK 가 `IDE_NO` 단독이지만 webCC 는 `(H_ID,S_ID,SHOP_ID,IDE_NO)`. `IDE_NO=1` 은 자동바코드 규칙(`barcode_rule_db`)이 선점하고 **같은 컬럼을 다른 의미로 쓰므로**(`IDE_FM_AMT`=시작값 vs 금액시작자리, `IDE_CP`=난수자릿수 vs 바코드 전체자릿수) 저울 행은 `IDE_ST='G'` 로 찾아 UPDATE, 신규는 `MAX(IDE_NO)+1`(최소 2)로 채번.
  - **API**: `GET /api/scale-env/get`, `POST /api/scale-env/save` (`(h_id,s_id,shop_id)` 스코프). 자릿수 검증 실패는 400.
  - **화면 추가 기능**(CubeStation 원본에 없던 것): ① **자릿수 맵** — 위치 1..N 을 영역별 색상으로 표시하고 **겹치는 자리를 빨강으로 경고**(PB `mid()` 1-based 기준 그대로). ② **샘플 바코드 확인** — 입력값을 백엔드 `parse_scale_barcode` 와 동일 로직으로 잘라 상품코드/금액/단가/수량/유효기한을 미리 보여주고, 길이 게이트·예외 바코드·PRE-FIX 불일치 사유를 표시. ③ **바코드 전체 자릿수(`IDE_CP`)** 편집 — 원본은 미노출인데 POS 길이 게이트가 이 값을 쓴다. ④ **사용(`LIVE_YN`) 체크** — POS `fetch_scale_env` 가 `LIVE_YN='Y'` 행만 읽으므로 필수.
  - 화면 상단에 「WebCC 설정은 **상품수신방식**[매장관리 - 매장등록 - 다운로드 설정 - 상품수신]을 설정하면 CDPOS에 수신됩니다」 안내 한 줄 추가 — 설정 위치를 메뉴 경로로 안내 (내부적으로는 `SHOP.DN_GOODS` 가 본사/매장 스코프를 결정. 컬럼명은 소스 주석에만 두고 화면에는 노출하지 않음).
  - **저장은 상단 툴바 [저장] 버튼**으로 통일 — 저울 탭과 **기존 자동생성 규칙 탭(`BarcodeRuleEditor`)** 양쪽 모두 화면 내부 💾 저장 버튼 제거. `forwardRef` + `useImperativeHandle({ doSave })` 로 부모 `LabelPrint` 에 노출(`SuserWorkMon` 과 같은 패턴). 툴바 [저장]은 설정 탭 2개에서만 활성, 라벨 인쇄 탭에서는 비활성. 화면 내부 진행 표시가 없어져 헤더 뱃지 옆에 「저장 중…」 추가.
  - **완료 메시지는 공통 `AlertDialog`(`type='success'` → ✅ 완료)로 통일** — 두 탭이 쓰던 `Toast`(이 화면들만 쓰던 방식)를 제거하고 다른 화면들의 `showMsg('저장되었습니다.', 'success')` 관행에 맞췄다(CLAUDE.md §16). 라벨 인쇄 탭의 장바구니 알림은 성격이 달라 `Toast` 유지.
  - 화면 문구는 전부 초보자 기준으로 작성 — DB 컬럼명·코드값(`GD_UC_ST='H'` 등) 대신 화면에 보이는 이름(`[중량금액단가]`)을 쓰고, 전문 용어(PRE-FIX)에는 쉬운 말 힌트를 덧붙였다.
- **⚠ DB 스키마 변경 있음** — CC `ID_ENV` 에 저울 전용 컬럼 4개 추가 (매장 로컬 `id_env` 에만 있던 컬럼. 타입은 로컬과 동일, 전부 NULL 허용). PB 버전관리(`wf_ver_2.6002`)에 반영.
  ```sql
  ALTER TABLE ID_ENV ADD IDE_PRE_FIX    VARCHAR(10) NULL   -- 저울회사 PRE-FIX
  ALTER TABLE ID_ENV ADD IDE_FM_PRE_FIX SMALLINT    NULL   -- PRE-FIX 시작자리
  ALTER TABLE ID_ENV ADD IDE_FM_EXPIRY  SMALLINT    NULL   -- 유통기한 시작자리
  ALTER TABLE ID_ENV ADD IDE_TO_EXPIRY  SMALLINT    NULL   -- 유통기한 종료자리
  ```
  `IDE_PRE_FIX` 는 선택 항목이 아니다 — POS `parse_scale_barcode` 는 PRE-FIX 가 비면 `is_scale=False` 로 저울 해석 자체를 하지 않는다. 또 CubeStation `_replace_by_key_to_local` 이 `IDE_ST='G'` 행을 DELETE→INSERT 하므로, 이 컬럼 없이 CC 행을 만들면 다음 상품수신 때 매장의 기존 PRE-FIX 가 NULL 로 덮인다.
- **비고**: `IDE_PRE_FIX`(10자)·`IDE_AVB_ID`(100자)·`MEMO`(200자) 길이 상한, `IDE_CP` decimal(2,0)(≤99) 은 프론트/백엔드 양쪽 검증. 백엔드 라우터 추가라 **FastAPI 재시작 필요**.

### [2026-08-10.03] 상품등록(유통형) — 단가 체계 컬럼 추가
- **파일**: `frontend/src/GoodsRetailCret.jsx`
- **내용**: 그리드에 `gd_uc_st`(단가 체계) 컬럼이 아예 없어 유통형에서는 저울단가 지정이 불가했다(신규행 기본값 `'N'` 만 있었음). 외식형과 같은 5개 옵션(기본/배달,포장 구분/시간별/저울단가/중량금액단가)으로 추가. 위치는 판매단가·매입단가·마진율 묶음 뒤(원산지 앞). 초보자용 `headerTip` 으로 각 옵션 설명 + 저울단가는 [바코드 라벨출력 관리]의 저울 바코드 설정이 필요하다는 안내 포함. 백엔드는 공유 엔드포인트(`/api/goods-cret/save`)가 이미 `gd_uc_st` 를 SELECT/INSERT/UPDATE 하고 있어 수정 불필요.

### [2026-08-10.01] 상품등록(외식형) — 단가 체계에 저울단가(W)·중량금액단가(H) 추가
- **파일**: `frontend/src/GoodsCret.jsx`
- **내용**: `gd_uc_st`(단가 체계) 드롭다운 옵션에 `W`=저울단가, `H`=중량금액단가 2개를 추가. 기존 N(기본)/Y(배달,포장 구분)/T(시간별)만으로는 저울 연동 상품 구분이 불가했다. 라벨 길이에 맞춰 컬럼 width 80 → 100.

## 2026-07-31

### [2026-07-31.17] 본사 대시보드 개점 현황 — 1열(반폭) 배치 + 「전일도 미개점」 태그 제거
- **파일**: `frontend/src/DashboardHQ.jsx`, `frontend/src/page-common.css`
- **내용**: 개점 현황 패널이 차트 그리드 2열을 모두 차지하던 것(`gridColumn: 1 / -1`)을 **1열만 사용**하도록 변경 — 「매장별 매출 순위 TOP 10」과 나란히 배치된다. 상태 컬럼의 「전일도 미개점」 보조 태그 제거(요약 칩의 「전일 개점」은 유지). 반폭에 맞춰 개점/마감 시간 헤더를 `개점`/`마감`으로 줄이고 컬럼 폭 축소(62/62/64), 브랜드·매장명은 가로 스크롤 대신 말줄임(`td.ellip`) 처리하고 `title` 툴팁으로 전체 이름 확인 가능.

### [2026-07-31.16] 개점 현황 — 미마감(영업중) 판정 오류 수정 (`SB_DT IS NULL` → `SB_DT > CRET_DT`)
- **파일**: `backend/dashboard_db.py`
- **내용**: 아직 마감하지 않은 매장이 전부 「마감완료」로 표시되고 「영업중」이 항상 0개로 나오던 문제. 화면에 마감 시간이 일괄 `00:00`으로 찍히는 것에서 확인됨 — **`STT_BSN_MST.SB_DT`는 개점 시점에 NULL 이 아니라 자정(영업일 00:00) 값으로 채워진다.** 따라서 `SB_DT IS NULL`로는 미마감을 가려낼 수 없었음. **마감 완료 = `SB_DT > CRET_DT`(마감 시각이 개점 시각보다 뒤)** 로 판정 기준 변경, 그 외(자정 기본값·NULL)는 영업중으로 처리. `close_dt`도 같은 조건일 때만 반환하여 미마감 매장의 마감 시간 칸은 비게 함(`00:00` 오표시 제거). 본사·파트너 대시보드 공용 함수라 양쪽 모두 반영됨.

### [2026-07-31.15] 본사 대시보드 개점 현황 — 항상 당일 기준 + 매장 목록(개점/마감 시간)으로 변경
- **파일**: `backend/dashboard_db.py`, `backend/dashboard_router.py`, `frontend/src/DashboardHQ.jsx`, `frontend/src/page-common.css`
- **내용**: [2026-07-31.14]에서 `/hq/charts`에 얹었던 개점 현황을 **별도 엔드포인트 `GET /api/dashboard/hq/open-status`로 분리하고 서버에서 항상 `date.today()`로 조회**. 상단 조회일자(기본 어제)를 바꿔도 개점 현황은 재조회되지 않는다(프론트도 `bsnDt` 의존성 없는 별도 fetch, 캐시 60초). 매출 차트는 종전대로 선택 일자 기준. ② 화면 구성 변경 — 브랜드별 합계 표와 개점률 게이지 제거, **매장 목록을 그대로 나열**(브랜드·매장·개점 시간·마감 시간·상태). `fetch_open_rows`에 `open_dt`(CRET_DT)·`close_dt`(SB_DT)를 추가해 시간을 표시하고, 상태는 영업중/마감완료/미개점(+전일도 미개점) 배지로 구분. ③ 패널 제목 앞에 조회 기준일 뱃지(`2026-07-31 매장 개점 현황`) 표시 — 상단 일자와 다르다는 점이 한눈에 보이게. ④ 요약 칩(운영 매장/개점/영업중/미개점)을 **클릭 가능한 필터**로 만들어 매장 수가 많아도 미개점만 골라볼 수 있게 함(이미 받은 데이터를 클라이언트에서 필터링, 추가 조회 없음). 파트너 대시보드는 자체 날짜 선택(기본 오늘)을 그대로 유지.

### [2026-07-31.14] 본사 대시보드에 「매장 개점 현황」 패널 추가 + 개점 조회 로직 공용화
- **파일**: `backend/dashboard_db.py`, `backend/dashboard_router.py`, `backend/dashboard_partner_db.py`, `backend/dashboard_partner_router.py`, `frontend/src/DashboardHQ.jsx`, `frontend/src/OpenBar.jsx`(신규), `frontend/src/DashboardPartner.jsx`, `frontend/src/page-common.css`
- **내용**: [2026-07-31.13]에서 파트너 전용으로 만든 개점 현황을 **본사 계정 로그인에도** 제공. ① 개점 조회 SQL을 `dashboard_db.fetch_open_rows(conn, bsn_dt, p_id=/h_id=/s_id=)`로 공용화 — 스코프만 파트너(`headquarters.p_id`)/본사(`shop.h_id[+s_id]`)로 갈리고, **매장 단위 원본 행 1회 조회 → 브랜드별·전체 집계는 Python**(`summarize_open_rows`, `group_open_rows_by_brand`). 파트너 쪽 중복 SQL은 제거하고 이 함수를 호출하도록 변경(응답 형식 동일, 화면 무변경). 여전히 `shop` 기준 LEFT JOIN + 전일~기준일 2일 범위로 `(h_id, s_id, shop_id, bsn_dt)` Seek. ② `/api/dashboard/hq/charts`(및 하위호환 `/hq`)에 `open` 항목 추가 — 기존 4개 병렬 쿼리에 `fetch_dash_hq_open_status` 1개를 더해 `max_workers=5`로 실행하므로 왕복·지연 증가 없음. 미개점 매장 목록은 **최대 100건**만 반환하고 전체 건수(`not_open_total`)를 함께 내려 화면에 "전체 N개 중 100개 표시"로 명시(무언의 잘림 방지). ③ `DashboardHQ.jsx` 차트 그리드 최상단에 전체폭 패널 추가 — 요약 칩 5개(운영 매장/개점(개점률)/영업중/미개점/전일 개점) + 좌측 브랜드별 개점률 표 + 우측 미개점 매장 목록(전일 개점 여부 배지로 "어제는 열었는데 오늘 안 연 매장" 식별). ④ 개점률 게이지 바를 `OpenBar.jsx` 공용 컴포넌트로 분리해 본사·파트너 대시보드가 공유. ⑤ 「운영 매장」 카드 보조문구 `금일 매출 발생 기준` → **`금월 매출 발생 기준`** 으로 정정 — `fetch_dash_hq_summary`의 `active_shops`는 `bsn_dt BETWEEN 월초 AND 기준일` 범위 집계라 라벨이 실제 산출식과 달랐고, 새 개점 현황 숫자와 나란히 보이면 혼동을 유발함.

### [2026-07-31.13] 파트너 계정 전용 대시보드 신설 (담당 매장 개점 현황)
- **파일**: `backend/dashboard_partner_db.py`(신규), `backend/dashboard_partner_router.py`(신규), `backend/main.py`, `frontend/src/DashboardPartner.jsx`(신규), `frontend/src/Mdi.jsx`, `frontend/src/page-common.css`
- **내용**: 파트너(`ca_security` 인증, `ccu_st='P'`)로 로그인해도 본사 대시보드(`DashboardHQ`)가 그대로 떠서, **담당 본사 여러 곳 중 `headquarters.p_id`로 찾은 첫 번째 본사 1곳의 매출만** 보이던 문제. 파트너 관점에 맞는 전용 대시보드를 신설했다. ① `GET /api/dashboard/partner/open-status?bsn_dt=` — `headquarters.p_id = 세션 p_id`인 **담당 본사 전체**의 본사·브랜드별 매장 개점 현황 집계. 개점 판정은 `STT_BSN_MST`에 해당 영업일 행 + `CRET_DT`(개점 시간) 존재, `SB_DT`(마감 시간) NULL이면 영업중(미마감). ② 쿼리는 `shop`을 기준으로 `stt_bsn_mst`를 전일~기준일 2일 범위로 LEFT JOIN해 **(h_id, s_id, shop_id, bsn_dt) 복합키 Seek**을 유도(담당 본사가 많아도 `bsn_dt` 단독 스캔 없음). 매장수·개점·영업중·전일개점을 한 쿼리로 뽑고 KPI 합계는 Python 집계(추가 쿼리 없음). 대시보드 TTL 캐시(`dashboard_router._cache_*`, 당일 60초) 재사용. ③ 화면은 KPI 카드 5개(담당 매장/당일 개점/영업중/미개점/전일 개점 + 증감)와 본사·브랜드별 개점률 표(게이지 바·합계행). ④ `Mdi.jsx`는 `auth_type==='partner' || ccu_st==='P'`이면 `DashboardPartner`로 분기(매장/본사 분기보다 우선). ⑤ 레이아웃은 **화면 높이 고정(`dash-wrap-fit`)** — 헤더·KPI 카드는 고정하고 표 영역만 내부 스크롤해서 페이지(바깥) 스크롤바가 생기지 않게 함. `.dash-wrap`이 `height:100%` + padding 인데 `box-sizing`이 content-box라 40px 넘치던 것도 함께 해결(모디파이어 클래스에만 적용해 본사·매장 대시보드에는 영향 없음). ⑥ **버그 수정**: `/api/auth/select-server`가 파트너에게도 `cc_user` 정보를 병합해서, 동명(同名) `cc_user`가 있으면 파트너 본인의 `p_id`/`ccu_st`/`h_id`가 그 본사 값으로 덮어써졌음 — 로그인 경로(`main.py` 로그인 핸들러)에 이미 있던 파트너 병합 제외 처리를 서버 선택 경로에도 동일 적용.

### [2026-07-31.12] 전역 — 숫자 고정폭(tabular-nums) 적용 (PC·모바일 공통)
- **파일**: `frontend/src/index.css`, `frontend/src/page-common.css`, `mobile-frontend/src/index.css`
- **내용**: 기존에는 `page-common.css`의 `td.num`·`td.center`에만 `font-variant-numeric: tabular-nums`가 걸려 있어서, 출퇴근 기록 관리의 ID(휴대폰번호)처럼 **일반 텍스트 컬럼에 담긴 숫자**는 글자마다 폭이 달라(1 vs 0·8) 11자리로 자릿수가 같아도 길이가 들쭉날쭉했음. "숫자는 어떤 화면이든 폭이 동일해야 한다"는 기준에 따라 **`body`에 전역 적용**으로 격상 — 그리드·KPI 카드·툴바·다이얼로그까지 상속된다. 폼 컨트롤(`input/select/textarea/button`)은 폰트 속성을 상속하지 않아 별도 규칙 추가(입력 중 숫자도 동일 폭). 모바일(`mobile-frontend/src/index.css`)에도 같은 규칙 적용. `.data-grid`에 잠시 넣었던 중복 선언은 제거하고 전역 상속으로 일원화. 폰트 자체는 변경 없음(`system-ui` → Windows Segoe UI / 한글 맑은 고딕). 숫자 글리프 폭만 고정되므로 한글·영문 렌더링과 레이아웃에는 영향 없음.

### [2026-07-31.11] 출퇴근 기록 관리(보정) — 보정출근/보정퇴근이 실제 기록과 같으면 빈칸 표시
- **파일**: `frontend/src/SuserWorkCret.jsx`
- **내용**: 조회 매핑에 `corrDisp(corrected, real)` 헬퍼 적용 — `_FM_DISP`/`_TO_DISP`가 `_REAL_FM`/`_REAL_TO`와 같으면(=보정한 적 없음) 빈칸으로 둔다. 모바일 출퇴근 기록은 보정값과 실제값이 동일하게 저장되어 두 컬럼이 항상 같은 값으로 중복 표시됐고, 실제로 보정된 건이 눈에 띄지 않았음. 비교는 화면과 동일하게 `HH:MM` 단위. **DB의 `SUW_FM_TM`/`SUW_TO_TM` 원본과 저장 payload는 그대로** — 표시만 감추므로 다른 셀(메모 등)을 수정해 저장해도 보정 시간이 지워지지 않는다. 총시간 재계산도 원본 값 기준이라 영향 없음.

### [2026-07-31.10] 출퇴근 기록 관리(보정) — 「직원분류」 조회 조건 + 근태분류 컬럼 + 시프트명 ALL 폴백
- **파일**: `frontend/src/SuserWorkCret.jsx`, `backend/suser_work/suser_work_cret_db.py`, `backend/suser_work/suser_work_cret_router.py`
- **내용**: ⓪ 그리드에서 「회차」(`SUW_NO`) 컬럼 제거 — 저장·삭제 키로는 계속 쓰이므로 행 데이터에는 그대로 유지(백엔드 응답·payload 무변경). 직원명 옆에 「근태분류」(`SUSERMR_NM`) 컬럼 추가 — `SUSER.SUSERMR_EMP_ID` 기준 `SUSER_MINOR`를 `OUTER APPLY TOP 1`(매장 우선 → 없으면 `SHOP_ID='ALL'`, `LIVE_YN='Y'`만)로 조회. ① 툴바 근무일 옆에 「직원분류」 드롭다운 추가(`/api/suser/minor-list?st=E` 재사용, 브랜드·매장 변경 시 재로드+선택 초기화). `fetch_work_day_list`에 `susermr_emp_id` 파라미터 신설 → `AND (? = '' OR u.SUSERMR_EMP_ID = ?)`. 기존 자동조회 effect 의존성에 분류를 추가해 선택 즉시 재조회. ② 시프트 마스터 조인을 `LEFT JOIN ... sk.SHOP_ID = w.SHOP_ID`에서 **`OUTER APPLY TOP 1` (매장 우선 → 없으면 `SHOP_ID='ALL'`)** 로 변경. [2026-07-31.08]에서 근무표 관리가 매장 스케줄 없으면 ALL 스케줄로 배정하도록 바뀌었는데, 이 화면은 매장 스코프로만 조인해서 그렇게 배정된 건의 시프트/근무표시작·종료가 빈칸으로 보였음. APPLY라 매장·ALL 양쪽에 같은 `SUWS_ID`가 있어도 행 중복 없음.

### [2026-07-31.09] 매장근무 스케쥴 등록 — 상단에 본사(전체)/매장 스케줄 적용 규칙 안내 스트립 추가
- **파일**: `frontend/src/SuserWorkSkdCret.jsx`
- **내용**: 툴바와 그리드 사이에 항시 표시되는 안내 스트립 추가(`LabelPrint.jsx`의 💡 안내 스트립과 동일 스타일). 문구: 매장을 '전체'로 두고 등록하면 전 매장 공통 사용, 단 매장에 등록된 스케줄이 1건이라도 있으면 그 매장은 본사(전체) 스케줄을 쓰지 않고 자기 매장 스케줄만 사용. [2026-07-31.08]에서 `fetch_shift_master`에 구현한 매장 우선·ALL 폴백 규칙을 등록 화면에서 사용자가 알 수 있게 명시한 것.

### [2026-07-31.08] 직원 근무표 관리 — 시프트 마스터를 매장 우선 → 없으면 본사(ALL) 폴백
- **파일**: `backend/suser_work/suser_work_mon_db.py`
- **내용**: `fetch_shift_master`가 `SHOP_ID = CASE ISNULL(?,'ALL') ...` 로 선택 매장 것만 조회하던 것을, **매장에 유효(`LIVE_YN='Y'`, `SUWS_DP_YN='Y'`) 스케줄이 1건이라도 있으면 매장 것, 한 건도 없으면 본사(`SHOP_ID='ALL'`) 공통 스케줄**을 쓰도록 변경. 매장별 스케줄을 따로 안 만든 매장에서 시프트 팔레트가 비어 배정이 불가능하던 문제 해소. 쿼리는 `SHOP_ID IN (?, 'ALL')`로 두 스코프를 1회 조회한 뒤 Python에서 선택(#temp·중복 실행 없음, CLAUDE.md §10). 응답에 `SHOP_ID` 추가. 배정 저장(`assign_shift`)은 직원 매장 기준으로 `SUWS_ID`만 기록하므로 ALL 스케줄을 배정해도 그대로 동작.

### [2026-07-31.07] 직원 근무표 관리 — 조회 조건에 「직원분류」 추가 (월간·주간 공통)
- **파일**: `frontend/src/SuserWorkSchedule.jsx`, `frontend/src/SuserWorkMon.jsx`, `frontend/src/SuserWorkWeek.jsx`, `backend/suser_work/suser_work_mon_db.py`, `backend/suser_work/suser_work_mon_router.py`
- **내용**: 두 탭이 공유하는 상단 툴바(`SuserWorkSchedule`)에 「직원분류」 드롭다운 추가. 목록은 [2026-07-31.04]에서 만든 공용 엔드포인트 `/api/suser/minor-list?st=E` 재사용, 브랜드/매장 변경 시 재로드 + 선택 초기화. 선택값은 `susermrEmpId` prop으로 월간(`SuserWorkMon`)·주간(`SuserWorkWeek`)에 내려가 `/api/suser-work-mon/staff` 파라미터로 전달되고, `fetch_staff_for_calendar`가 `AND (? = '' OR SUSERMR_EMP_ID = ?)`로 캘린더 행(직원)을 필터. 두 탭의 stale 판단 시그니처(`loadedSigRef`/`searchSig`)에도 분류를 포함시켜, 분류 변경 시 활성 탭이 자동 재조회된다(기존 월/주 이동과 동일 동작).

### [2026-07-31.06] 출퇴근(근무일지) 조회 — 잔업·야간·지각·조퇴 컬럼 숨김
- **파일**: `frontend/src/SuserWorkRtv.jsx`
- **내용**: 그리드에서 `SUW_OT_TM`(잔업)·`SUW_NIGHT_TM`(야간)·`SUW_LTE_YN`/`SUW_LTE_MM`(지각)·`SUW_LVE_YN`/`SUW_LVE_MM`(조퇴) 6개 컬럼 제거. 현재 운영에서 쓰지 않는 항목. 나중에 니즈가 생기면 되살릴 수 있도록 `COLUMNS` 안에 **주석 블록으로 보존**했고, 백엔드 `fetch_work_list`는 계속 내려주므로 주석만 해제하면 복구된다(서버 수정·재시작 불필요). 신규 행 기본값(`SUW_LTE_YN:'N'` 등)과 저장 MERGE 대상 컬럼은 그대로 유지 — 화면에서 안 보일 뿐 기존 값이 덮이지 않는다. 남는 편집 컬럼은 결근·메모.

### [2026-07-31.05] 출퇴근(근무일지) 조회 — 직원분류명 조인에서 사용안함(LIVE_YN='N') 분류 제외
- **파일**: `backend/suser_work/suser_work_rtv_db.py`
- **내용**: `fetch_work_list`의 직원분류명 `OUTER APPLY`에 `AND m.LIVE_YN = 'Y'` 추가(LIVE_YN은 NOT NULL이라 NULL 체크 없음. 같은 이유로 `fetch_suser_minor_list`의 NULL 체크도 제거). 매장별로 중복 등록된 옛 분류를 `LIVE_YN='N'`으로 막아둬도 자기 매장 우선 규칙 때문에 그 명칭이 그대로 표시되던 문제(같은 `SUSERMR_ID`가 매장마다 다른 명칭 — 조회 조건은 '바리스타'인데 그리드에는 '정직원'·'바리스타 정직원'이 섞여 표시) 수정. 이제 매장 분류가 'N'이면 본사(`SHOP_ID='ALL'`) 공통 분류명이 표시된다. 드롭다운 목록(`fetch_suser_minor_list`)·직원등록 옵션(`suser_cret_db.fetch_suser_options`)은 이미 `LIVE_YN` 필터가 있어 수정 불필요.

### [2026-07-31.04] 출퇴근(근무일지) 조회 — 상단에 「직원분류」 조회 조건 추가
- **파일**: `backend/suser_work/suser_common_db.py`, `backend/suser_work/suser_common_router.py`, `backend/suser_work/suser_work_rtv_db.py`, `backend/suser_work/suser_work_rtv_router.py`, `frontend/src/SuserWorkRtv.jsx`
- **내용**: 툴바 2열 「직원」 앞에 「직원분류」 드롭다운 추가. `fetch_work_list`에 `susermr_emp_id` 파라미터 신설하고 `AND (? = '' OR u.SUSERMR_EMP_ID = ?)`로 `SUSER.SUSERMR_EMP_ID`(근태분류)를 직접 필터. 목록용 공용 엔드포인트 `GET /api/suser/minor-list?h_id&s_id&shop_id&st=E`(`fetch_suser_minor_list`, st: E=근태 / B=판매) 신설 — `SUSERMR_ST`가 `'A'`(전체)이거나 요청 구분과 일치, 유효(`LIVE_YN`) 분류만, 매장 지정 시 자기 매장+본사(`SHOP_ID='ALL'`), 매장별 중복 등록 대비 `GROUP BY SUSERMR_ID, SUSERMR_NM`. 직원 드롭다운은 선택 분류에 속한 직원만 남도록 `staffOptions`로 축소(분류 변경 시 선택 직원 초기화) — 이를 위해 `fetch_staff_list`에 `SUSERMR_EMP_ID` 반환 추가. 직원·분류 두 목록은 병렬 호출이라 `apiFetchRaw` + 공유 AbortController 사용(CLAUDE.md §9). **주의**: 분류 마스터를 본사(ALL) 공통이 아니라 매장별로 각각 등록한 브랜드는 매장마다 같은 `SUSERMR_ID`가 다른 의미일 수 있어, 전체매장(ALL) 조회 + 분류 조건 조합 시 다른 매장의 동일 ID도 함께 걸린다.

### [2026-07-31.03] 출퇴근(근무일지) 조회 — 출근IP·퇴근IP 컬럼 제거
- **파일**: `frontend/src/SuserWorkRtv.jsx`, `backend/suser_work/suser_work_rtv_db.py`
- **내용**: 그리드 `SUW_FM_IP`(출근IP)·`SUW_TO_IP`(퇴근IP) 컬럼 삭제. 사용처가 이 화면뿐이라 `fetch_work_list` SELECT 목록에서도 함께 제거해 응답 크기 축소. 모바일 출퇴근 기록 시 IP 저장(`attend_db.py`)과 테이블 컬럼은 그대로 유지 — 필요 시 다시 노출 가능.

### [2026-07-31.02] 직원등록 — 입사일/퇴사일/보건증 발급·만료일이 저장 후 빈칸으로 보이는 문제 수정
- **파일**: `backend/master_data/suser_cret_db.py`, `frontend/src/SuserCret.jsx`
- **내용**: `SUSER`의 `_DT` 컬럼은 `datetime`이라 `_cv()`의 `isoformat()`이 `'2026-07-31T00:00:00'`을 반환 → `<input type="date">`는 `YYYY-MM-DD` 형식만 인식하므로 값이 있어도 **빈칸으로 렌더링**되어 "저장해도 값이 안 바뀐다"로 보였음(실제 DB 저장은 정상). ① `fetch_suser_list`의 `SUSER_FM_DT`·`SUSER_TO_DT`·`SUSER_HCARD_FM_DT`·`SUSER_HCARD_TO_DT`를 `CONVERT(varchar(10), col, 23)`으로 날짜만 반환. ② 프론트 `renderInput`에 `toDateInput()` 헬퍼 추가(ISO 문자열·`YYYYMMDD` 모두 `YYYY-MM-DD`로 정규화)하여 `type:'date'` 입력에 적용.

### [2026-07-31.01] 출퇴근(근무일지) 조회 — 매장명·직원분류명 컬럼 추가 + 매장 미선택(본사) 조회 허용
- **파일**: `backend/suser_work/suser_work_rtv_db.py`, `backend/suser_work/suser_work_rtv_router.py`, `backend/suser_work/suser_common_db.py`, `frontend/src/SuserWorkRtv.jsx`
- **내용**:
  ① **매장명** — `fetch_work_list`에 `SHOP` LEFT JOIN(`h_id,s_id,shop_id`) 추가, `SHOP_ID`·`SHOP_NM`(매장 미등록 시 `SHOP_ID` 폴백) 반환. 그리드 첫 컬럼에 「매장명」 배치.
  ② **직원분류명** — `SUSER.SUSERMR_EMP_ID`(근태분류, 출퇴근 대상 판정에 쓰는 값 — `main.py:640`·`suser_work_mon_db.py:62`)로 `SUSER_MINOR`를 `OUTER APPLY TOP 1` 조회해 `SUSERMR_NM` 반환. 분류 마스터가 자기 매장/본사(`shop_id='ALL'`) 양쪽에 있을 수 있어 자기 매장 우선(`ORDER BY CASE`), LEFT JOIN 대신 APPLY로 행 중복 방지.
  ③ **본사(전체 매장) 조회** — 프론트 `doSearch`의 `shop_id==='ALL'` 차단 제거(SQL은 이미 `CASE ISNULL(?,'ALL')` 패턴 지원). 정렬 `SHOP_ID, SUW_DT, SUSER_NM, SUW_NO`. 저장은 행의 `SHOP_ID` 기준으로 MERGE(상단이 ALL이어도 행별 매장에 저장), 삭제는 선택 행의 `SHOP_ID` 전송. 매장 지정이 불가능한 **신규 등록만** 매장 선택 필수로 유지.
  ④ **직원 드롭다운** — 매장별로 `SUSER_ID`가 중복될 수 있어(매장마다 S00001) ALL 조회 시 다른 매장 동일 ID가 섞이는 문제 → option value를 `"매장|직원"` 복합키로 바꾸고 `suser_shop_id` 파라미터 추가. `fetch_staff_list`에 `SHOP_NM` 추가(ALL일 때 「직원명 (매장명)」 표기), 정렬 `SHOP_ID, SUSER_NM`.

## 2026-07-30

### [2026-07-30.07] 상품 엑셀등록 — 상품등록 화면 「엑셀 전환」 헤더 3종 매핑 추가
- **파일**: `frontend/src/GoodsExcelCret.jsx`
- **내용**: 상품등록(`GoodsCret.jsx`)·유통형 상품등록(`GoodsRetailCret.jsx`)에서 우클릭 「엑셀 전환」으로 내려받은 파일을 그대로 엑셀등록에 올리는 실사용 경로 대응. `DataGrid.exportExcel()`은 헤더로 컬럼 `label`을 쓰는데(`DataGrid.jsx:648`), 대부분은 `HEADER_MAP_NOSPACE`(공백 제거 매칭)로 통과하나 이름 형태가 다른 3종은 매핑 실패로 **값이 조용히 유실**됐음. `HEADER_MAP`에 별칭 추가: `상품 인쇄 명칭`·`인쇄 명칭`→`GD_PRT_NM`, `Memo(상품설명)`·`Memo`·`상품설명`→`MEMO`, `상품명(영어)`→`GD_ENG_NM`, `상품명(중국어)`→`GD_CHN_NM`, `상품명(일본어)`→`GD_JPN_NM`. 5개 키 모두 `OPTIONAL_COLS`에 이미 있어 업로드 시 미리보기 컬럼이 자동 활성화되고, 백엔드 `ALLOWED`(`goods_excel_cret_db.py:21`)에도 포함되어 있어 백엔드 수정 불필요.

### [2026-07-30.08] 상품등록(외식·유통) — 매장 고정 계정 패널 숨김 조건 확대 + 매장 선택 시 패널 자동 접기
- **파일**: `frontend/src/GoodsCret.jsx`, `frontend/src/GoodsRetailCret.jsx`
- **내용**: ① `isShopUser` 판정을 `ccu_st === 'S'` → `['S','U'].includes(ccu_st)`로 변경. `PageToolbar`의 매장 드롭다운 잠금 조건(`locked.shop_id = ['S','U']`, `PageToolbar.jsx:83`)과 일치시킴 — 'U'(업로드전용)도 매장이 자기 매장으로 고정되는데 기존에는 좌측 매장 선택 패널이 노출됐음(`SctDpCret.jsx:34`가 이미 같은 패턴 사용). ② 상단 매장이 특정 매장이면 좌측 패널을 자동으로 접고, '전체(ALL)'로 돌아오면 자동으로 펼치는 `useEffect(…, [filters.shop_id])` 추가. 특정 매장 선택 시에는 분배가 불가해 패널이 자리만 차지하기 때문. 자동 처리 후 사용자가 헤더를 눌러 수동으로 여닫는 동작은 그대로 유지됨. `shopPanelOpen` 초기값도 `user.shop_id` 기준으로 계산해 첫 프레임 깜빡임 방지.

### [2026-07-30.07] 유통형 상품등록 — 분배 기능 추가 (백엔드 무변경)
- **파일**: `frontend/src/GoodsRetailCret.jsx`
- **내용**: 외식형(`GoodsCret.jsx`)과 동일한 분배 기능을 유통형에 이식. [2026-07-30.06]에서 제거했던 좌측 매장 패널을 분배 대상 선택용으로 복원. 추가 항목: 그리드 `flag`(분배) 체크박스 컬럼(맨 앞), `SHOP_COLUMNS`의 `use_yn`(등록) 체크박스, `doDistribute()`, 「전체 선택/해제」·「분배」 버튼, `toggleAllShops`/`handleShopCellChange`, 신규 행 기본값 `flag:'Y'`. CLAUDE.md §14대로 **상단에서 특정 매장을 고르면** `flag` 컬럼과 분배 버튼을 숨김(분배 대상이 자기 매장뿐). 좌측 패널에 `전체(ALL)` 행은 계속 표시하지 않음([2026-07-30.05]).
- **백엔드**: 수정 없음. `/api/goods-cret/save`가 이미 `target_shop_ids: List[str]`를 받아 `save_goods_to_shops()`에서 매장별로 등록/수정하며, 명시적 트랜잭션·매장별 바코드 중복검증까지 포함(`goods_cret_router.py:147-174`, `goods_cret_db.py:320`). 유통형 `doSave`도 원래 같은 엔드포인트를 사용 중이라 분배는 `target_shop_ids`만 바꿔 넘기면 됨.
- **부가 수정**: `flag`는 goods 테이블 컬럼이 아닌 화면 전용 선택값이므로, 분배 체크 시 `_dirty`/`_chg`를 세우지 않도록 `handleGoodsCellChange`·`handleGoodsCellDblClick`에 분기 추가. 기존 외식형 방식대로면 분배 체크만 해도 행이 dirty가 되어 [저장] 시 해당 행이 **전체 컬럼 UPDATE**로 처리됨(백엔드 `_changed_cols`가 `_chg`를 화이트리스트로 걸러 `flag`만 남으면 빈 목록 → 전체 UPDATE 경로). 유통형은 대량(수천 건) 등록 화면이라 불필요한 UPDATE 부하를 차단.

### [2026-07-30.06] 유통형 상품등록 — 좌측 매장 패널 완전 제거
- **파일**: `frontend/src/GoodsRetailCret.jsx`
- **내용**: [2026-07-30.05]에서 읽기 전용 목록으로 남겨둔 좌측 매장 패널을 통째로 삭제. 분배 기능이 없어 저장 대상은 상단 툴바 선택값(`doSave`의 `isShopSelected ? [shop_id] : ['ALL']`)만으로 결정되므로 목록 자체가 정보 가치가 없었음. 제거 항목: `SHOP_COLUMNS`, `shopData`/`shopPanelOpen` state, `shopPanelWidth`, `isShopUser`(패널 숨김 용도로만 사용), 패널 JSX 및 flex 래퍼. **`/api/goods-cret/shop-sel` 호출도 제거**되어 조회 시 API 3건 → 2건(서버 부하 감소). 상품 그리드가 전체 폭을 사용. 외식형(`GoodsCret.jsx`)은 분배 대상 선택에 패널이 필요하므로 유지.

### [2026-07-30.05] 상품등록(외식·유통) — 좌측 매장 패널의 '전체(ALL)' 행 제거 + 유통형 패널 읽기전용화
- **파일**: `frontend/src/GoodsCret.jsx`, `frontend/src/GoodsRetailCret.jsx`
- **내용**: ① **공통** — 상단 매장이 'ALL'일 때 좌측 패널 맨 앞에 `{shop_id:'ALL', shop_nm:'전체(ALL)'}` 행을 주입하던 로직 삭제(DB가 ALL 행을 주더라도 `filter`로 제외). 상단이 이미 '전체'라 중복 표기였음. 외식형 `doDistribute()`는 체크된 **실매장** 대상으로 동작하고, 본사 공통(`shop_id='ALL'`) 저장은 [저장] 버튼(`doSave`)이 담당하므로 기능 손실 없음. 다만 기존에 ALL 행이 기본 체크(`use_yn:'Y'`)여서 매장 미선택 상태로 [분배]를 누르면 ALL로 분배되던 동작은 사라지고 '분배할 매장을 선택하세요.' 안내로 바뀜. ② **유통형만** — 분배 기능이 없어 좌측 체크박스가 저장 대상에 전혀 관여하지 않았으므로(`doSave`는 상단 툴바 값만 사용) 매장 패널을 읽기 전용 목록으로 정리: `SHOP_COLUMNS`에서 `use_yn`(등록) 체크박스 컬럼 제거, 「전체 선택/해제」 버튼·`toggleAllShops`·`handleShopCellChange`·`onCellChange` 삭제, 패널 헤더 '매장 선택' → '매장 목록'.

### [2026-07-30.03] 상품 엑셀등록 — 신규 INSERT `GD_DP_YN` 기본값을 브랜드 업종별로 분기
- **파일**: `backend/master_data/goods_excel_cret_db.py`
- **내용**: `fetch_bsn_type(conn, h_id, s_id)` 헬퍼 신설(`SUBSIDIARY.BSN_TYPE`, NULL·미등록 시 `'FOOD'`). `_apply_defaults(row, bsn_type)`에 인자를 추가해 `BSN_TYPE='RETAIL'`이면 `GD_DP_YN` 기본값을 `'Y'` → `'N'`으로 적용. `bulk_save_goods()`에서 행 루프 **밖에서 1회만** 조회(과부하 방지). 엑셀 시트에 `GD_DP_YN` 값이 있으면 기존대로 그 값이 우선(기본값은 빈 칸일 때만). UPDATE 경로는 무관. 업종 판정은 로그인 계정이 아니라 **툴바에서 선택된 저장 대상 브랜드** 기준이라 파트너·마스터 계정도 정상 동작(라우터가 `validate_s_id`로 `(h_id,s_id)` 존재를 이미 검증). 참고: `외부적용/db스키마/SUBSIDIARY.sql`에는 `BSN_TYPE`이 누락되어 있으나 운영 DB에는 존재(`menu_db.py`·`hsb_cret_db.py`에서 사용 중).

### [2026-07-30.02] 유통형 상품등록(PC·모바일) — 신규 행 `gd_dp_yn`(화면보임) 기본값 Y → N
- **파일**: `frontend/src/GoodsRetailCret.jsx`, `mobile-frontend/src/GoodsRetailCretMobile.jsx`
- **내용**: 신규 행 기본값에서 `gd_dp_yn`을 `'Y'` → `'N'`으로 변경. PC는 `doNew()`, 모바일은 `buildNewItem()`. 유통형은 POS 화면에 상품 버튼을 띄우지 않고 바코드 스캔으로 판매하는 방식이라 화면보임 기본 해제가 맞음. 외식형(`GoodsCret.jsx`, `GoodsCretMobile.jsx`)은 `'Y'` 유지. 백엔드는 `gd_dp_yn` 기본값 로직이 없어(프론트 값 그대로 INSERT) 수정 불필요.

### [2026-07-30.01] 유통형 상품등록 — 영어·중국어·일본어 상품명 컬럼 추가
- **파일**: `frontend/src/GoodsRetailCret.jsx`
- **내용**: 그리드에 `gd_eng_nm`(상품명(영어))·`gd_chn_nm`(상품명(중국어))·`gd_jpn_nm`(상품명(일본어)) 편집 컬럼 추가. 배치 순서는 외식형(`GoodsCret.jsx`)과 동일하게 `trd_id`(거래처ID) 뒤, `gd_if_nm`(연동 상품명) 앞. 신규 행 기본값에도 빈 문자열 3개 추가. 백엔드는 이미 `goods_cret_db.py`의 조회 SELECT(91·114행)와 저장 허용 컬럼 목록(387·399행)에 3컬럼이 포함되어 있어 수정 불필요(NVARCHAR 디코딩도 `setdecoding(SQL_WCHAR, utf-16-le)`로 처리 중).

## 2026-07-29

### [2026-07-29.01] 상품분류 등록 — 상위분류 선택 필수 검증
- **파일**: `frontend/src/GoodsKindCret.jsx`, `backend/master_data/goods_kind_cret_router.py`
- **내용**: 중분류 저장/분배 시 **대분류(`gdh_id`)**, 소분류 저장/분배 시 **중분류(`gdmj_id`)** 미선택 행이 있으면 차단. 프론트는 `getActiveInfo()`에 `parentKey/parentLabel` 추가 + `findNoParentRow()` 헬퍼로 `doSave`(dirty+flag 합집합)·`doDistribute`(flag='Y')에서 검증하고 해당 행 이름과 함께 AlertDialog 안내. 백엔드도 `_check_parent()`로 `/save`·`/distribute` 진입 시 400 반환(프론트 우회 방어). 대분류 탭은 상위가 없어 검증 대상 아님.

## 2026-07-24

### [2026-07-24.12] 생산 준비 가이드 — A4 인쇄 버튼(주방 프린트 시트)
- **파일**: `frontend/src/BakeryPrepGuide.jsx`
- **내용**: 품목별 권장 생산량 카드 헤더에 `🖨 인쇄` 버튼. 클릭 시 새 창에 **A4 문서 포맷**(@page 14mm, 전체폭 테두리 표) 프린트 시트 생성 후 `window.print()`. 컬럼: 품목·요일평균·전일판매·**권장(편집한 최종값)**·완료체크. 대상일(요일)·참조주수·매장·출력시각 표기. 팝업 차단 시 안내. (열전사/영수증 아님 — 일반 A4 프린터용)

### [2026-07-24.11] 생산 준비 가이드 — 예상 생산판매가 KPI + Z·수동 편집 컬럼(매장별 조정) + 계산식 도움말
- **파일**: `backend/analysis/bakery_report_db.py`, `frontend/src/BakeryPrepGuide.jsx`
- **내용**:
  1. **KPI '예상 투입원가'(원가) → '예상 생산판매가'(판매가)**: 백엔드 `fetch_prep_guide`가 goods.gd_uc 조회, `total_sale = 권장 × 판매가` 반환(기존 total_cost 대체). 프론트는 편집 반영해 실시간 재계산.
  2. **품목별 권장에 편집 컬럼 배치**: 권장 = (요일평균 + Z×σ) × 보정. 백엔드가 상품별 `z`(기본 0.5)·`boost`(매진1.05/폐기0.90)·`uc` 노출 → 프론트에서 **Z 칸**(입력 시 권장 자동 재계산)·**수동 칸**(최종 수량 override) 편집 가능. 비우면 기본 계산값. 권장 총생산·예상 생산판매가 KPI도 편집 반영 실시간 합산(useMemo).
  3. **'ⓘ 계산식·입력 도움말' 버튼**: 클릭 시 인라인 패널로 계산식(요일평균·σ·Z·보정)과 Z/수동 입력법 안내.
- **검증**: 백엔드 파싱 OK, BakeryPrepGuide·PrepGuideMobile esbuild 통과(모바일은 조회 전용이라 영향 없음).

### [2026-07-24.10] 폐기율 분석 — 파레토를 2개 차트로 교체 + 로스과다 배지 + 툴팁 컬럼명 제거
- **파일**: `backend/analysis/bakery_report_db.py`, `frontend/src/BakeryWasteRtv.jsx`, `frontend/src/BakeryLossAudit.jsx`
- **내용**:
  - **파레토 제거 → 2개 차트**: 파레토가 하단 표(품목·폐기금액 내림차순)와 내용이 겹쳐 대체. ① **요일별 생산·판매·폐기**(recharts 그룹막대, 시간 축 = 언제 버리나) ② **총생산 대비 소진**(투입=생산±이동 중 판매/폐기/로스 비중 합성막대 + 생산比%). 백엔드에 `fetch_weekday_breakdown`(요일별 집계, stk_st M/Y 필터) 추가, kpi에 `tot_loss` 추가, 응답 `pareto`→`weekday`.
  - **'로스 과다' 배지 추가**: `_status`에 양수 로스율(투입 대비) 8% 초과 시 빨강 배지(누수 의심). 배지 기준 도움말 패널에도 반영.
  - **툴팁 DB 컬럼명 제거**: 사용자 화면이므로 `(gd_uc)`(WasteRtv 2곳)·`(stkm_st='Y')`(LossAudit) → 판매가·확정 등 일반어로.
- **검증**: 백엔드 파싱 OK, BakeryWasteRtv·BakeryLossAudit esbuild transform 통과.

### [2026-07-24.09] 폐기율 분석 리포트 개선 5건 + InfoTip 스크롤바 제거(공용)
- **파일**: `backend/analysis/bakery_report_db.py`, `frontend/src/BakeryWasteRtv.jsx`, `frontend/src/InfoTip.jsx`
- **내용**:
  1. **폐기금액을 판매가(gd_uc) 기준으로 변경** — `fetch_period_flow`의 `waste_amt = waste × gd_uc`(기존 원가). KPI 재구성: 폐기율(수량)·**폐기금액(판매가)**·소진율·조기매진·총생산 (기존 원가기준 폐기율/기회손실 제거). 로스금액은 원가 유지.
  2. **파레토 미표시 수정** — 차트 카드를 `height:300 + flex column + 차트 flex:1 minHeight:0`(DaypartAnalysis 패턴)으로 변경해 ResponsiveContainer 높이 확보. 폐기 없을 때 안내문.
  3. **소진 구성막대 '판매' 파란색**(`#3b82f6`, §12 판매색). 범례·툴팁 문구도 파랑 기준으로.
  4. **InfoTip 툴팁 스크롤바 제거**(공용) — bubble의 `maxHeight/overflowY:auto` → `overflow:visible`. 내용에 맞춰 표시(flip으로 넓은 쪽 배치). 전 화면 공통 적용.
  5. **품목별 소진내역에 '배지 기준' 도움말 버튼** — 클릭 시 인라인 패널로 진단 배지 기준(과잉생산/주의/과소생산/입력점검/양호) 안내. 스크롤 없는 확장 패널.
- **검증**: 백엔드 파싱 OK, BakeryWasteRtv·InfoTip esbuild transform 통과.

### [2026-07-24.08] 빵집 생산·폐기 관리 리포트 3종 신규 구현 (폐기율·로스감사·Prep Guide)
- **파일**: `backend/analysis/bakery_report_db.py`(신규), `backend/analysis/bakery_report_router.py`(신규), `backend/analysis/__init__.py`, `frontend/src/BakeryWasteRtv.jsx`·`BakeryLossAudit.jsx`·`BakeryPrepGuide.jsx`(신규), `frontend/src/Mdi.jsx`, `mobile-frontend/src/PrepGuideMobile.jsx`(신규), `mobile-frontend/src/App.jsx`
- **배경**: 수동재고관리(빵집형) 매장의 하루 사이클(생산→판매→이동→폐기) 데이터로 비즈니스 인사이트 리포트 제작. 목업(`외부적용/생산관리/bakery-reports-mockup.html` 및 WebCC 스타일 아티팩트) 검토 후 구현. 손실 3종(폐기=과잉생산 / 로스=누수 / 기회손실=과소생산) 프레임.
- **공용 백엔드** `bakery_report_db.fetch_period_flow()`: 기간·상품별 **생산(stock_book.stk_pdt_qty)·판매(BSN_GD 실판매)·이동(stk_move_in/out)·폐기(stock_adjust_entry)** 집계 + 파생(투입=생산±이동순, **로스=투입−판매−폐기**, 폐기율·소진율·폐기원가·기회손실). 3개 리포트 공유.
- **리포트**(모두 `/api/bakery-report/*`, analysis 라우터 자동등록):
  - **폐기율 분석**(`m_bakery_waste_rtv`, `/waste`): KPI 5(폐기율 원가기준·폐기원가·기회손실·소진율·조기매진) + 폐기원가 **파레토**(recharts) + 품목별 소진구성 막대·진단태그.
  - **재고 로스 분석**(`m_bakery_loss_audit`, `/loss`): KPI 5(로스율·양수/음수 로스·이동 미확정·정합률) + 상품별 로스 **부호 해석** + 점간이동 내역(미확정 우선). stock_move 조회.
  - **생산 준비 가이드**(`m_bakery_prep_guide`, `/prep`): 대상일 **요일 기준 최근 12주 판매**로 권장=요일평균+Z×σ(Z=0.5), 매진+5%/폐기−10% 보정, 로스율 임계 초과 품목 **보류**. PC + **모바일**(`PrepGuideMobile`, 아침 주방용) 공유 엔드포인트.
- **등록**: PC는 `Mdi.jsx` lazy+맵 3건, 모바일은 `App.jsx` PAGE_MAP 1건(`m_bakery_prep_guide`). 메뉴 SQL(menu_cc.sql, m_analysis 편입, BSN_TYPES='ALL')은 사용자가 CP949로 직접 추가.
- **검증**: 백엔드 AST 파싱 OK, db 4개 함수 확인. 프론트 4개 jsx **esbuild transform 통과**. (npm build는 미실행)
- **한계/추후**: 조기매진 정확한 매진시각(intraday), Prep Guide 카테고리별 Z·날씨보정(weather 테이블 존재), 로스감사 매장별 비교(ALL 모드)는 v2.

### [2026-07-24.07] 기간별 재고조회(StockTermRtv)에 생산수량(stk_pdt_qty) 컬럼 추가
- **파일**: `backend/stock/stock_term_rtv_db.py`, `frontend/src/StockTermRtv.jsx`
- **배경**: 기간별 재고조회에 기초·구매·출고(판매)·조정·기말은 있으나 생산(STK_PDT_QTY)이 빠져 있었음. ([2026-07-23.01] StockRtv 두 탭 생산 추가와 동일 맥락)
- **내용**: 백엔드 `fetch_stock_term_list`의 기간합계 B 서브쿼리에 `SUM(STK_PDT_QTY)` 추가, 외부 SELECT에 `ISNULL(B.stk_pdt_qty,0) AS pdt_qty` 추가(파라미터 변화 없음). 프론트 COLUMNS에 생산수량(`pdt_qty`, type:'num')을 **구매수량 뒤·출고수량 앞**에 삽입 — 재고흐름 순서(기초→구매→생산→출고→조정→기말).
- **검증**: 백엔드 AST 파싱 OK.

### [2026-07-24.06] 판매수량 집계 bsn_dt 정확일치→범위 수정 (시간부 datetime 대비)
- **파일**: `backend/stock/stock_adjust_entry_list_db.py`, `backend/stock/stock_helper_db.py`
- **배경**: 모바일 빵집 폐기화면에서 판매수량이 0으로 안 보임. 원인은 판매 집계의 `bg.bsn_dt = ?` **정확일치** — bsn_dt가 시간부 datetime이면 자정 매칭만 되어 하루치 전부 탈락. (CONVERT(date) 진단쿼리는 판매가 나오는데 화면은 0인 증상)
- **내용**: `fetch_loss_list`의 `bsn_day` CTE와 `apply_stock_bsn`의 BSN_GD 집계 WHERE를 `bg.bsn_dt = ?` → `bg.bsn_dt >= ? AND bg.bsn_dt < DATEADD(day,1,?)` 범위형으로 변경(인덱스 활용, 시간 유무 무관). 파라미터 dt 2회 바인딩. (M 포함 로직은 원래 정상 — bsn_day엔 stk_st 필터 없음)
- **검증**: 2개 파일 AST 파싱 OK. **백엔드 재배포/재시작 필요.**

### [2026-07-24.05] 재고조정(cret) 폐기 반영에 수동관리(M) 포함 — 자동/수동 복사본 필터 정합
- **파일**: `backend/stock/stock_adjust_entry_cret_db.py`
- **배경**: 폐기수량→`stock_book.stk_stkae_qty` 반영 함수 `apply_stock_adjust_entry`가 복사본 2개인데 필터가 달랐음. 모바일 빵집(`/list/save`→stock_helper_db)은 stk_st 필터 없어 M 반영되나, PC·모바일 Cret(`/cret/save`→cret_db)은 `g.stk_st='Y'`라 **수동관리(M) 폐기가 stock_book에 안 들어감**.
- **내용**: cret_db `apply_stock_adjust_entry` 2단계 집계 WHERE를 `g.stk_st='Y'` → `ISNULL(g.stk_st,'N') IN ('Y','M')`로 확장. PC·모바일 Cret도 수동관리 폐기가 반영되어 모바일 빵집화면과 동작 일치. P(대표)/B(BOM)는 특수처리 없어 이번엔 제외.
- **검증**: AST 파싱 OK.

### [2026-07-24.04] 수동관리(M) 상품 판매 stock_book 반영 — 재고조정/폐기 저장 시 apply_stock_bsn 신설
- **파일**: `backend/stock/stock_helper_db.py`, `backend/stock/stock_adjust_entry_list_router.py`, `backend/stock/stock_adjust_entry_cret_router.py`
- **배경**: 수동관리(goods.stk_st='M') 상품은 POS/레거시가 판매를 stock_book에 안 채워 `stk_bsn_qty`가 영영 0. 재고조정/폐기(=일 마감) 저장 시점에 그날 판매를 stock_book에 반영하고 재고를 차감할 필요.
- **내용**:
  - **`apply_stock_bsn(conn, h_id, s_id, shop_id, stk_dt, username)` 신설** (stock_helper_db) — 형제 apply_* 패턴 동일. ① `cc_stk_st` 게이트(N+force N이면 -2 skip) ② 그날 **BSN_GD `SUM(bg_qty)`**(취소 제외: `bg_odr_st<>'D'`, bsn_mst·bsn_gd `live_yn<>'N'` — 폐기화면 판매배지와 동일 정의)를 **goods.stk_st='M'** 상품만 집계 ③ stock_book `stk_bsn_qty` 덮어쓰기(SET=) + 판매 증분만큼 `stk_qty`·`goods.stk_qty` **차감** + 이후일자 cascade. **멱등**(delta 방식 → 재저장·POS취소 시 정확히 차감/복원).
  - **호출 배선**: 두 저장 라우터의 `apply_stock_adjust_entry` 옆에 추가. `/stock-adjust-entry-list/save`(모바일 빵집폐기), `/stock-adjust-entry-cret/save`(PC `StockAdjustEntryCret` + 모바일 `StockAdjustEntryCretMobile` 공유) → **3개 화면 커버**. cret 라우터는 -2 정상 skip이라 실패처리 안 함.
  - **전제**: 매장 `cc_stk_st='C'`(CubeCenter정산) + 상품 `stk_st='M'`. 자동관리(Y)는 대상 아님(POS/레거시 담당, 덮어쓰기 방지). 판매단위=재고단위 1:1 가정(환산 미적용, 생산 apply와 동일).
- **검증**: 3개 파일 AST 파싱 OK.

### [2026-07-24.03] 상품등록 '재고관리' 옵션 도움말(InfoTip) 추가 + DataGrid 헤더 headerTip 지원
- **파일**: `frontend/src/DataGrid.jsx`, `frontend/src/GoodsCret.jsx`, `frontend/src/GoodsRetailCret.jsx`
- **배경**: 상품등록 그리드의 '재고관리'(stk_st) 셀렉트에 관리안함/자동/수동/대표/BOM 5종이 있으나 각 옵션이 어떻게 작동하는지 사용자가 알기 어려움.
- **내용**:
  - **DataGrid 공통 기능 추가**: 컬럼 정의에 `headerTip`(+`headerTipWidth`) 지정 시 헤더 라벨 옆에 InfoTip(?) 아이콘 렌더. 클릭은 `stopPropagation`으로 정렬 토글과 분리. 기존 그리드 영향 없음(미지정 시 비표시). `import InfoTip`.
  - **GoodsCret(외식형)·GoodsRetailCret(유통형)** stk_st 컬럼에 `headerTip` 추가 — 관리안함/자동(판매·입고 자동증감)/수동(생산·폐기·실사 날짜별 직접입력, 빵집형)/대표(대표상품 묶음)/BOM(레시피 원재료 차감) 설명 + "생산·폐기·이동 반영은 매장 [재고관리방식] ON 시 동작" 주의. 컬럼폭 90→96(? 아이콘 여유). 문구는 매뉴얼 `docs/manual/index.html:816` 설명과 일치.
  - 모바일 상품등록은 재고관리가 Y/N 단순 토글이라 대상 아님.

### [2026-07-24.02] 빵집 일괄 폐기(모바일) — 생산 소스 stock_book으로 환원 (판매만 원장 직접)
- **파일**: `backend/stock/stock_adjust_entry_list_db.py`, `mobile-frontend/src/StockAdjustEntryListMobile.jsx`
- **배경**: 생산 배지가 0으로 보인 원인은 코드가 아니라 **매장 재고관리방식(`shop.cc_stk_st`) 옵션 OFF**. 옵션을 켜면 생산/폐기/이동 저장 시 `apply_stock_*` 헬퍼가 `stock_book`에 정상 반영됨. 따라서 [.01]의 생산=PRODUCT_ENTRY 직접집계는 되돌리고 `stock_book`으로 환원.
- **내용**: `fetch_loss_list`에서 `pe_day`(PRODUCT_ENTRY) CTE 제거, 생산(`stk_pdt_qty`)을 다시 `sb_day`(stock_book)에서 참조. **판매만 `bsn_day`(BSN_GD 직접집계) 유지** — stock_book엔 판매반영 프로세스가 없어 신뢰 불가. 남은수량 = 생산(SB) − 판매(BG) − (이동출−입). 파라미터 바인딩 15개.
- **참고(운영 설정)**: `goods.stk_st`(재고관리) N=안함/Y=자동/**M=수동(일자별 손관리, 빵집용)**. `shop.cc_stk_st`(재고관리방식) N/S/**C=CubeCenter정산(권장)**/D. apply 게이트는 `cc_stk_st`가 'N'이 아니거나 `shop_cc_stock_force_yn='Y'`면 동작. 옵션 켜기 **전** 저장분은 stock_book 미반영 → 해당일 생산내역 재저장 필요.
- **검증**: 백엔드 AST 파싱 OK.

### [2026-07-24.01] 빵집 일괄 폐기 등록(모바일) — 판매 원장 직접 집계 + 폐기금액 표시 + 초기화 확인창
- **파일**: `backend/stock/stock_adjust_entry_list_db.py`, `mobile-frontend/src/StockAdjustEntryListMobile.jsx`
- **배경**: 판매 배지가 `stock_book.stk_bsn_qty`에서만 읽히는데 판매반영 프로세스가 없어 항상 0.
- **내용**:
  - **판매 배지 = BSN_GD 직접 집계**: `fetch_loss_list` 에 `bsn_day` CTE 추가. `bsn_gd`+`bsn_mst` JOIN 후 당일 실판매수량 `SUM(bg_qty)` (취소 제외: `bg_odr_st<>'D'` AND `bsn_gd/bsn_mst live_yn<>'N'`) — `bsn_mst_hq_rtv_db`의 실판매 정의와 동일. (생산은 [.02]에서 stock_book으로 환원)
  - **상품단가를 상품명 옆으로** 이동, **폐기 상품 총 금액(폐기수량×원가 gd_prs_uc, 원가 0이면 판매단가 gd_uc)을 카드 우측 끝**에 표시(폐기>0 빨강, 0이면 '—').
  - **하단 합계바에 '폐기 총금액' 추가** (기존 폐기수량·로스수량과 함께).
  - **[↺ 0] 버튼**: 즉시 초기화 → **ConfirmDialog('전체 로스수량을 초기화 하시겠습니까?')** 확인 후 실행.

## 2026-07-23

### [2026-07-23.01] 재고관리(StockRtv) 두 탭에 생산(stk_pdt_qty) 컬럼 추가
- **파일**: `backend/stock/stock_rtv_db.py`, `frontend/src/StockRtv.jsx`
- **배경**: 현재재고/재고히스토리 조회에 판매·구매·조정은 있으나 생산 수량이 빠져 있었음. `STOCK_BOOK.STK_PDT_QTY`(생산)가 존재하나 미노출.
- **내용**:
  - **백엔드** `fetch_stock_list`(현재재고): SELECT·OUTER APPLY TOP 1 목록에 `stk_pdt_qty` 추가. `fetch_stock_history`(히스토리): SELECT에 `ISNULL(sb.stk_pdt_qty,0) as stk_pdt_qty` 추가.
  - **프론트** `CURRENT_COLUMNS`·`HISTORY_COLUMNS` 각각 구매(`stk_prs_qty`) 바로 뒤에 생산(`stk_pdt_qty`, `type:'num'`) 컬럼 삽입.
- **근거**: 생산 컬럼명은 `외부적용/stock/STOCK_BOOK.sql`의 `STK_PDT_QTY`, 타 화면(`stock_adjust_entry_list_db.py` 등)에서 생산으로 사용 확인.

## 2026-07-21

### [2026-07-21.05] 근무일지 조회(SuserWorkRtv)에 모바일 출퇴근 위치·기기 컬럼 추가
- **파일**: `backend/suser_work/suser_work_rtv_db.py`, `frontend/src/SuserWorkRtv.jsx`
- **배경**: 모바일 출퇴근(지오펜싱, `attend_db.py`)은 출근/퇴근 시 매장과의 거리·GPS오차·기기지문·IP를 `SUSER_WORK`에 기록(`SUW_FM_*`/`SUW_TO_*`, DDL `db_scripts/attend_mobile_ddl.sql`)하나, 근무일지 조회 리포트엔 노출되지 않아 대리출석 색출·위치 확인이 불가.
- **내용**:
  - **백엔드** `fetch_work_list` SELECT에 `SUW_FM_DIST/ACC/DEV/IP`, `SUW_TO_DIST/ACC/DEV/IP` 8개 컬럼 추가. 기존 값 변환 루프(datetime→isoformat, Decimal→int/float)가 INT·문자열도 그대로 처리.
  - **프론트** COLUMNS(MEMO 뒤)에 출근거리(m)·출근GPS오차(m)·출근기기·출근IP + 퇴근 4종 추가. 거리·GPS오차는 `type:'num'`이되 합산 무의미하여 `noSum:true`. 기기 컬럼(`SUW_*_DEV`)은 `"<지문해시>|<User-Agent>"` 형식으로, 그리드는 말줄임되어 지문해시가 우선 보이고 엑셀엔 User-Agent까지 전체가 담김.
  - 저장(MERGE)·삭제는 해당 컬럼 미터치 → 지각/메모 수정 시 위치·기기 기록 보존.
- **검증**: 백엔드 컬럼명은 `attend_mobile_ddl.sql`·`attend_db.py`의 INSERT/UPDATE 컬럼과 일치. `noSum`은 DataGrid 합계/푸터 제외 정상 동작 확인.

## 2026-07-20

### [2026-07-20.17] 매장계정 로그인 실패 처리 개선 — 세션만료 오표시 수정(401→400) + 사용중지(live_yn=N) 별도 메시지
- **파일**: `backend/crm/sms_send_router.py`, `backend/crm/sms_send_db.py`
- **배경**: 매장계정 탭에서 특정 ID 로그인 시 항상 "세션이 만료되었습니다" 경고가 뜸. 원인은 `/shop-login`이 로그인 실패 시 **401**을 반환하는데, 프론트 `fetchUtils`가 **모든 401을 webCC 세션 만료로 처리**(`webcc:session-expired` 이벤트, `fetchUtils.js:55`)하기 때문. 실제로는 그 ID의 SMS_SHOP 계정 로그인 실패(비번 틀림 또는 `live_yn='N'` 사용중지).
- **내용**:
  - **상태코드 401→400**: 매장계정 로그인 실패는 webCC 인증과 무관한 업무 오류 → 400으로 변경(세션만료 오탐 제거). 나머지 401 2건(`Not authenticated`=실제 세션없음)은 정상 유지.
  - **실패 사유 구분**: `sms_send_db.shop_login_status(sms_id, sms_pw)` 신설 — live_yn 필터 없이 id·pw 일치행 조회 후 `'ok'`(활성)/`'disabled'`(live_yn<>'Y')/`'invalid'`(불일치) 판정(중복행 대비 활성 우선 ORDER BY). 라우터가 **`disabled`면 "사용 중지된 계정입니다. 관리자에게 문의하세요."**, `invalid`면 "전송 ID/비밀번호가 올바르지 않습니다." 표시. 발송용 `shop_login`(활성계정만)은 그대로 유지, 라우터 미사용 import 정리.
- **검증**: 백엔드 import OK(sms_send_db/sms_send_router).

### [2026-07-20.16] 사용자 매뉴얼 좌측 목차 상단에 검색(필터) 기능 추가 — 본문 전체 텍스트 대상
- **파일**: `docs/manual/index.html`
- **내용**: 사이드바 상단에 <strong>메뉴 검색 입력창</strong> 추가(sticky, 스크롤해도 상단 고정). **검색 대상은 목차 라벨뿐 아니라 각 항목이 가리키는 본문 섹션의 전체 텍스트**(로드 시 앵커 id→다음 앵커 전까지의 textContent를 인덱싱). 라벨 또는 본문 내용에 검색어가 있으면 해당 목차 항목 표시, 일치 하위가 있는 섹션 헤더는 유지(맥락). 라벨 직접 일치 시 `<mark>` 하이라이트, × 클리어 버튼·ESC 초기화, 결과 없음 안내. 순수 정적 JS(DOMContentLoaded 핸들러에 통합), 다크 사이드바 테마 스타일. 태그 균형·JS 문법 검증 완료.

### [2026-07-20.15] 사용자 매뉴얼 13.9 고객 쿠폰 섹션 전면 갱신(현재 개발상태 반영)
- **파일**: `docs/manual/index.html`
- **배경**: 쿠폰 발행이 많이 개발됨(발송방법 알림톡/문자 선택·비용안내 확인창·미발송 재발송·조건검색/CSV 대상선택·적용매장 패널). 기존 매뉴얼은 "요일·시간대 설정", "휴면·VIP 세그먼트" 등 **실제 화면과 불일치**.
- **내용**: 13.9 섹션을 실제 3탭 기준으로 재작성. ① 쿠폰 마스터 — 실제 컬럼(쿠폰명/유형(금액·율%)/할인율·할인액/최소구매·최대할인/기간/사용/발급·사용) 표 + 적용매장 패널 설명(요일·시간대 언급 제거). ② 고객 발행 — 쿠폰선택→[＋고객 추가](조건검색: 고객명·전화·생일·기념일·가입일·방문일·구매금액·방문횟수·가용포인트·SMS동의 / CSV) → 발송방법(알림톡·문자) 선택 → [🎟️ 발행] 비용안내 확인창 → 고유 쿠폰번호. [🔔 미발송 재발송] 안내. 발송=수신동의자·권한자만, **발신계정·비용은 [SMS 발송]과 동일 매장 SMS 계정**(13.10 링크). ③ 사용현황 — KPI(발급·사용·미사용·사용률·만료·알림톡발송)·내역·조회전용. 태그 균형 검증 완료.

### [2026-07-20.14] 사용자 매뉴얼에 SMS 발송 섹션(13.10) 추가
- **파일**: `docs/manual/index.html`
- **내용**: 배포용 매뉴얼(HTML 정식)에 **13.10 SMS 발송(문자·알림톡)** 섹션 신설. 3개 탭(SMS 발송/발송내역/매장계정)별 사용법, SMS/LMS 자동분류(80byte) 표, 발송 옵션(광고문구·예약·금일제외·미동의제외) 표, 발송 상태·실패사유 설명, 수신번호 마스킹 원본발송·발신번호 사전등록 필수·발송권한 주의(note/warn/tip/danger). 사이드바 목차 링크(#c-sms)·FAQ Q11(전량실패=미등록발신번호)·Q12(버튼 비활성=권한) 추가. 버전 v1.4→v1.5, 최종업데이트 2026-07-20. 태그 균형 검증 완료.

### [2026-07-20.13] SMS 발송내역 — 실패사유(errcode) 표시 + 비용은 성공건만 합계
- **파일**: `frontend/src/smsErrCode.js`(신규), `frontend/src/SmsSend.jsx`
- **배경**: 발송내역 상태가 '실패'인데 사유가 없어 원인 파악 불가. 비용 합계가 실패·대기 포함 전건 합산이라 실제 과금과 불일치(사용자 요청).
- **내용**:
  - **실패사유**: SureM/이동통신사 리포트 에러코드 매핑 모듈 `smsErrCode.js` 신설(슈어엠 `error코드집.xlsx` 153코드 반영, 표시전용). 상세 그리드에 '실패사유' 컬럼 추가 → 실패행만 `smsErrText(errcode)` 표기(예: 90667='미등록 발신번호로 발송하여 실패'). 파생 `histRowsView`에서 계산.
  - **비용 성공분만 합계**: 상세 비용 컬럼을 `billcost`(성공?unitcost:'')로 교체 → DataGrid 푸터 자동합계가 성공건만 집계(실패/대기/미수신은 공란). 일자별 요약 `cost`도 성공 버킷만 누적.
  - 90667 원인 확인: `backend/.env`의 `WEBCC_SUREM_SENDER_TEL`이 placeholder `<사전등록 발신번호>`로 미치환 → 쿠폰 발신번호가 미등록번호로 나가 실패(발신번호 실등록·env 치환 필요, 별도 조치).
- **검증**: 프론트 esbuild 번들 OK.

### [2026-07-20.12] 고객360 거래·포인트 이력 — 일시 컬럼을 cse_dt 로, 잔여P 뒤 메모 컬럼 추가
- **파일**: `frontend/src/CustomerProfile360.jsx`, `backend/crm/customer_profile_db.py`
- **내용**: 거래·포인트 이력(dw_entries) 표시 컬럼 조정(사용자 요청). ① 일시 컬럼 key `cse_bsn_dt`(POS영수증일시 COALESCE) → `cse_dt`(적립/입력 일시)로 변경. 표시값은 `ISNULL(ce.cse_dt, COALESCE(ce.cse_bsn_dt, ce.bsn_dt))` — cse_dt 우선, NULL(수동적립 등)이면 거래일 폴백. ② 잔여P(`cse_avb_pnt`) 뒤에 `memo`(customer_entry.MEMO varchar(200)) 컬럼 추가(라벨 '메모', width 180). 백엔드 entries SELECT에 `cse_dt`, `ce.memo` 추가. **필터·정렬·방문일수 계산의 `COALESCE(cse_bsn_dt, bsn_dt)` 로직은 그대로 유지**(수동적립(M) 누락 방지 목적, 표시용 컬럼만 별도 추가).

### [2026-07-20.11] 매장계정 탭 — 잔액 정보를 '가용 잔액'만 표시(충전/사용 누적·손실 제거)
- **파일**: `frontend/src/SmsSend.jsx`
- **내용**: tab3 계정 패널 잔액 카드 4개(가용 잔액·충전 누적·사용 누적·손실) 중 **가용 잔액만** 남김. 누적/손실은 사용자에게 '돈을 많이 썼다'는 부담감만 주어 제외(사용자 요청). 단일 카드로 폭 조정(`balGrid` minmax 180~300)·값 폰트 22로 강조. `refreshBalance`/`shop_balance` 반환값은 그대로(가용 잔액만 사용).
- **검증**: 프론트 esbuild 번들 OK(2.4mb).

### [2026-07-20.10] 매장계정 탭(tab3) 로그인 = cc_user.SMS_ID/PW 에 저장 (브라우저 저장 폐지) + 발송계정 일원화
- **파일**: `backend/crm/sms_send_router.py`, `frontend/src/SmsSend.jsx`
- **배경**: [2026-07-20.09]로 발송계정 소스를 `cc_user.SMS_ID/SMS_PW`로 정했으나, 그 값을 **채우는 경로**가 관리자 UPDATE뿐이었음. 사용자 요청: **tab3 '매장 SMS 계정 로그인'에서 로그인하면 그 계정을 내 WebCC 로그인(cc_user)에 저장** → 다음 접속 자동 적용. 기존 localStorage(브라우저) 저장은 DB 방식이라 무의미·충돌 소지 → 폐지.
- **내용**:
  - **`/shop-login` 저장 기능**: `ShopLoginRequest.save` 추가. 로그인 성공 시 ① `session['sms_id']/['sms_pw']` **즉시 반영**(서버 메모리 세션 → 이 세션의 SMS/쿠폰 발송이 바로 이 계정 사용) → ② `save=true`면 `UPDATE cc_user SET sms_id,sms_pw WHERE ccu_id`(로그인 세션의 센터DB=`get_db`, **백엔드 API 정상경로**). 컬럼 미존재·rule계정(cc_user에 없음)이면 rowcount=0/예외 → `saved=false`로 로그인은 성공 처리(세션엔 이미 반영). 응답에 `saved` 플래그.
  - **`/send` 계정 일원화**: 발송계정을 `session_shop_account(session, h_id)`로 해석(= /config·쿠폰과 동일). 프론트가 `sms_shop` 명시 시 그 매장으로 override(재검증). 세션 계정이 잡히면 발신번호·귀속·잔액체크 일관 적용.
  - **프론트**: localStorage(`LS`)·`applyRemember`·마운트 자동로그인 useEffect **전부 제거**. 자동 적용은 `/config`가 내려주는 `d.shop`(cc_user 계정)로 대체. `doShopLogin`이 `save` 전송, 성공 시 `saved`면 '내 로그인 계정에 저장됨' 안내. 체크박스 문구 '로그인 자동 저장 (이 브라우저에 저장)' → **'내 로그인 계정에 저장 (다음 접속에도 자동 적용)'**(기본 체크). 안내문구도 [고객쿠폰] 포함·cc_user 저장 기준으로 수정.
  - 효과: 사용자가 tab3에서 한 번 로그인하면 그 SMS 매장계정이 cc_user에 저장되어, 이후 SMS/알림톡/쿠폰 발송이 세션 shop_id와 무관하게 항상 그 계정으로 발송·차감·귀속.
- **주의**: SMS_ID/SMS_PW 평문 저장(레지스트리 관례 수준). cc_user 저장은 앱 API 경로라 §0(운영DB 직접조작 금지) 위반 아님.
- **검증**: 백엔드 import OK, 프론트 esbuild 번들 OK(2.4mb).

### [2026-07-20.09] SMS 계정을 cc_user.SMS_ID/SMS_PW 명시 매핑으로 — 세션 shop_id 의존 제거
- **파일**: `backend/common_shop_db.py`, `backend/main.py`, `backend/crm/sms_send_db.py`, `backend/crm/customer_coupon_router.py`, `backend/crm/sms_send_router.py`
- **배경**: [2026-07-20.08]은 발송 계정을 **세션 `shop_id`** 로 잡았으나, 브랜드관리자·본사 등 세션 `shop_id`가 `ALL`/빈값이면 `SMS_SHOP` 계정을 못 찾음(쿠폰 `-2`). WebCC 사용자↔SMS 매장계정 매핑을 **명시**하기 위해 `cc_user`에 `SMS_ID`/`SMS_PW` 2개 컬럼 추가(사용자가 DDL 실행: `ALTER TABLE CC_USER ADD SMS_ID VARCHAR(20) NULL; ADD SMS_PW VARCHAR(20) NULL`).
- **내용**:
  - **세션 로드**: `fetch_cc_user_info`가 `cc_user.SMS_ID/SMS_PW`를 **별도 try/except SELECT**로 읽어 세션 dict에 실음(컬럼 없어도 로그인 안전). `main.py` 세션 병합 키에 `"sms_id","sms_pw"` 추가(값 있을 때만 병합).
  - **계정 해석 헬퍼**: `sms_send_db.session_shop_account(session, h_id)` 신설 — ① 세션의 `sms_id/sms_pw`로 `shop_login()` (명시 매핑 우선, `SMS_SHOP.shop_id`와 무관하게 계정 특정) → ② 없으면 세션 `(p_id, shop_id)`로 `shop_account()` 폴백(구 방식) → 둘 다 없으면 None.
  - **발송 경로 전환**: 쿠폰(`post_issue`/`post_send`/`_do_send`)·SMS(`/config`)·`/send-rate`가 모두 `session_shop_account()` 결과의 `p_id/shop_id`로 발송·단가·잔액 조회. 계정이 잡히면 세션 shop_id가 ALL이어도 정상 발송.
  - 효과: cc_user에 SMS 계정을 넣어두면 그 사용자의 SMS/알림톡/쿠폰 발송이 항상 지정 매장계정으로 나감. 미설정 사용자는 기존(세션 매장) 동작 유지.
- **주의**: SMS_ID/SMS_PW는 `SMS_SHOP`(SMS DB)의 로그인값과 동일해야 함. 평문 저장(레지스트리 관례와 동일 수준).
- **검증**: 백엔드 import OK(sms_send_db/routers/common_shop_db/main), DDL은 사용자 실행 완료.

### [2026-07-20.08] SMS/알림톡 발송 계정 = WebCC 접속 ID의 매장 SMS 계정으로 통일
- **파일**: `backend/crm/customer_coupon_router.py`, `backend/crm/sms_send_router.py`, `frontend/src/SmsSend.jsx`
- **배경**: 쿠폰 발송이 `shop_id='ALL'`로 SP 호출 → `SMS_SHOP(CUBET,'ALL')` 없어서 `-2`(계정없음) 실패(TRACKING_SP 확인). 발송은 **WebCC 접속 ID의 매장 계정**(`SMS_SHOP(session.p_id, session.shop_id)`)으로 나가야 함.
- **내용**:
  - **쿠폰**: `_do_send`에 `shop_id` 인자 추가 → `send_personalized`를 **`(session.p_id, session.shop_id)`** 로 호출('ALL' 제거). `post_issue`·`post_send`가 `session.get('shop_id')` 전달. `/send-rate`도 세션 매장 단가·잔액 조회.
  - **SMS 발송 화면**: `/config`가 **세션 매장 SMS 계정(`shop_account(session.p_id, session.shop_id)`)** 을 `shop`으로 반환 → 프론트가 마운트 시 자동으로 그 계정 사용(발신번호·귀속·잔액·단가). 수동 매장계정 로그인은 override로 유지.
  - 효과: 로그인한 매장의 발신번호·잔액으로 SMS/알림톡/문자 발송, 매장에 귀속·차감.
- **전제/주의**: **WebCC 세션의 shop_id가 `SMS_SHOP.shop_id`와 일치**해야 계정이 잡힘(예: 테스트1=매장코드 PDW → SMS_SHOP(CUBET,'PDW')). 브랜드관리자 등 세션 shop_id가 'ALL'/빈값이면 계정 없음 → 해당 매장/계정 매핑 필요.
- **검증**: 백엔드 import OK(`_do_send` shop_id·config shop 반환), 프론트 esbuild OK.

### [2026-07-20.07] SMS 발송내역 정정 — 일자 포맷 버그·조회 테이블(suredata_log)·RESULT 코드 관대화
- **파일**: `frontend/src/SmsSend.jsx`, `backend/crm/sms_send_db.py`
- **배경**: 타 세션이 추가한 '일자별 요약'에서 **일자가 `2026--0-7-`로 깨짐**, 리포트가 대기 큐(`SUREData`)만 조회. cube_sms 원본(`d_suredata_shop_cnt_rtv`) 재확인 결과 **완료건은 `suredata_log`** 에 있고 **RESULT는 2/4(cube)** 를 씀(SureM v5.4.9 매뉴얼은 Y/N — 버전차).
- **내용**:
  - **일자 버그**: 요약 그룹 키를 `sms_dt`(ISO datetime "2026-07-20T…"를 yyyymmdd로 오해)에서 **`INTIME(char14) 앞8자리`(yyyymmdd)** 로 교정(cube_sms `CONVERT(date, LEFT(intime,8))` 동일) → `dayFmt` 정상.
  - **조회 테이블**: `fetch_history`·`fetch_today_sent_phones`를 **`SUREData`(대기·진행) + `suredata_log`(완료 아카이브) 통합**으로. daemon이 완료건을 log로 이동하므로 둘 다 봐야 내역이 온전. INTIME 범위(sargable), seqno 중복제거, log 없으면 skip.
  - **RESULT 코드 관대화**: 프론트 `RESULT_LB`·`bucketOf` 에 **2=성공/4=실패**와 Y/N 둘 다 인식. 금일제외는 `result NOT IN ('4','N')`(실패만 재발송 허용).
  - CLAUDE.md 점검: 타 세션 코드는 DataGrid props·formatUtils·모듈상수 등 규칙 준수(구조상 문제 없음), 버그는 일자·데이터소스 로직뿐 → 수정 완료.
  - **발송내역 기본 뷰를 '일자별 요약'으로** 변경(기존 '상세').
- **검증**: 백엔드 import OK, 프론트 esbuild OK.

### [2026-07-20.06] 고객쿠폰 발송 — 알림톡/문자 선택 + 비용안내 확인 + 알림톡도 CDPOS SP로 통일
- **파일**: `backend/crm/surem_send_db.py`, `backend/crm/customer_coupon_router.py`, `frontend/src/CustomerCoupon.jsx`
- **내용**:
  - **쿠폰 알림톡도 CDPOS SP로 전환**: `send_personalized`가 원본 `SP_SMS_SEND_SUREM_CC`(비원자·reqtime='' 소지) 대신 **`SP_SMS_SEND_SUREM_CDPOS`** 호출(원자적 트랜잭션·reqtime 보정·에러 TRACKING_SP 기록). `autocommit=True` + 수동 commit 제거. **item별 kind 우선**(`it.get('kind') or kind`) 지원.
  - **발송방법 선택(알림톡/문자)**: 쿠폰 발행 페이지에 라디오 추가. `문자(S)` 선택 시 `_do_send`가 쿠폰 본문 길이로 **SMS(S)/LMS(M) 자동분류**(`classify_kind`), 알림톡(T)은 templatecode/yellowid 사용. 백엔드 `/issue`는 이미 kind 파라미터 지원.
  - **비용안내 + 확인 다이얼로그**: `GET /api/customer-coupon/send-rate`(매장 SMS 계정 `(p_id,'ALL')` 단가·잔액, `shop_account` 재사용) 조회. 발행+발송 확인 시 **발송방법·예상비용(건수×단가, 대상 상한)·매장잔액·잔액부족/DRY-RUN 경고**를 ConfirmDialog에 표시. 발송 후 잔액 갱신.
- **검증**: 백엔드 import OK(coupon `/send-rate` 노출, send_personalized CDPOS/autocommit/item.kind), 프론트 esbuild OK. 실발송은 CDPOS SP 생성 + WEBCC_SUREM_* 설정 필요.

### [2026-07-20.05] SMS 대량발송 — 벌크 SP(SP_SMS_SEND_SUREM_CDPOS_BULK) + 소량/대량 자동 분기
- **파일**: `backend/crm/sp_sms_send_surem_cdpos.sql`(벌크 SP 추가·사용자 실행), `backend/crm/surem_send_db.py`, `backend/crm/sms_send_router.py`
- **배경**: 건별 SP는 수신자 1명당 원격 SMS서버 왕복 1회 → **1만 건이면 왕복 1만회로 수 분·HTTP 타임아웃(504)·재시도 중복 위험**. (락 문제는 아님 — 건별 autocommit·단일행 락)
- **내용**:
  - **벌크 SP `SP_SMS_SEND_SUREM_CDPOS_BULK`**: 콤마구분 수신번호 목록(`@CALLPHONES varchar(max)`)을 받아 서버측 XML split(모든 SQL 버전 호환) → `SUREData` **일괄 INSERT + SMS_SHOP 1회 차감(건수×단가)**, 단일 트랜잭션, `@RET_NO/@RET_MSG/@SENT_CNT` OUTPUT, 에러는 TRACKING_SP 기록. 대량 모드는 수신자명(CALLNAME) 미포함.
  - **surem_send_db**: `send_campaign_bulk(phones, chunk=1000)` + `_exec_sp_bulk` 추가 — **1,000건 청크**로 벌크 SP 호출(왕복=청크수, 락시간 최소화). dry-run·반환형태는 `send_campaign`과 동일.
  - **router**: `SMS_BULK_THRESHOLD`(env `WEBCC_SMS_BULK_THRESHOLD`, 기본 200) 초과면 `send_campaign_bulk`, 이하면 기존 건별 `send_campaign`(수신자명·건별결과 유지). 응답에 `bulk` 플래그.
  - 효과: 1만 건 = 왕복 10회(~수 초) → 타임아웃 회피. 잔액 차감은 청크 단위 원자적.
- **검증**: 백엔드 import OK, 벌크 EXEC 17개 `?`(SP 입력 17)·라우터 분기·임계값 확인. 사용자는 벌크 SP도 SMS DB에 생성(같은 `.sql` 파일).

### [2026-07-20.04] 파트너 로그인 p_id 오염 수정 — 동명 cc_user 병합이 ca_security.P_ID 덮어씀
- **파일**: `backend/main.py`
- **증상**: 파트너 `pdw`(ca_security P_ID=**CUBE**)로 로그인하면 cubeQR 파트너 어드민에 `pdw (**HUMAN**)`로 표시되고 산하 매장이 비어 나옴.
- **원인**: `/api/auth/login`이 파트너에게도 `fetch_cc_user_info(username)` 결과를 무조건 병합. 그 함수의 `p_id`는 cc_user 자신이 아니라 **소속 headquarters의 설치파트너 p_id**(`common_shop_db.py`) → **동명 `cc_user 'pdw'`(HUMAN 본사 소속)** 가 있어 파트너 본인 p_id(CUBE)가 HUMAN으로 덮어써짐(h_id/shop_id 등도 오염). 이 값이 응답 `user.p_id`로 나가 cubeQR JWT/화면까지 전파.
- **수정**: `is_partner = (auth_type=='partner')` 이면 cc_user 병합을 **건너뜀**(파트너 식별자는 `ca_security.P_ID` + 기존 headquarters h_id 보충으로 확정). 일반 cc_user 로그인 경로는 무변경.
- **검증**: `ast.parse` 구문 OK. 백엔드 재시작 후 파트너 재로그인 시 `pdw (CUBE)` 표시·산하 매장 조회 확인 필요.

### [2026-07-20.03] SMS 발송내역 — '일자별 요약' 보기 추가(상세 ↔ 요약 토글)
- **파일**: `frontend/src/SmsSend.jsx`
- **배경**: 발송내역이 건별 상세만 나와, 일자별로 몇 건 보냈는지 한눈에 보고 싶다는 요청.
- **내용**: 발송내역 탭 상단에 **[상세] / [일자별 요약]** 토글 신설. 요약은 **이미 조회된 상세 데이터(`histRows`)를 클라이언트에서 일자별로 집계**(추가 DB 조회 없음 → 상세와 숫자 정확히 일치).
  - 일자 = `sms_dt`(발송일) 우선, 없으면 `intime` 앞 8자리. 최신 일자 상단 정렬.
  - 컬럼: **일자 · 총건수 · 성공 · 실패 · 대기 · 미수신 · 비용**. 상태 버킷은 `Y`성공/`N`실패/`6`미수신/그외(0·1·R)=대기 → `총건수 = 성공+실패+미수신+대기`(유실 없음). 건수·비용은 `type:'num'`이라 DataGrid **푸터가 자동 총합**.
  - 요약 그리드는 `gridId="dw_hist_sum"`(레이아웃 저장 분리), 엑셀명 `SMS발송내역_일자요약`. 상단에 `N일 · 총 M건` 표기.
- **검증**: esbuild 번들 OK(에러 없음). 서버/DB 무변경(프론트 집계만).

### [2026-07-20.02] SMS 실발송 정합 — WebCC 전용 SP(SP_SMS_SEND_SUREM_CDPOS) + SUREData 조회 교정
- **파일**: `backend/crm/sp_sms_send_surem_cdpos.sql`(신규·사용자 실행용), `backend/crm/surem_send_db.py`, `backend/crm/sms_send_db.py`, `backend/crm/sms_send_router.py`, `frontend/src/SmsSend.jsx`
- **배경**: 실발송 시 **잔액만 차감되고 발송 실패·조회 안 됨**. 원본 SP(`SP_SMS_SEND_SUREM_CC`)·테이블 DDL·**SureM DB_EXE daemon 규격**(`H:\WORK\SMS(슈어엠)\db_exe_java\Configure.xml`·Create_Query) 확보로 원인 규명:
  - 발송은 **`SUREData`(발송 큐, RESULT='0'대기→daemon 픽업)** 에 INSERT. `suredata_log`가 아님(완료건은 daemon이 `SUREData_log`로 이동). RESULT 코드는 **0대기/1전송중/Y성공/N실패/6미수신**(2/4 아님).
  - 원본 SP 트랜잭션 부실(성공 COMMIT 주석·에러 `COMMIT;ROLLBACK;`·INSERT가 TRY밖·BEGIN TRAN 없음) → 차감·큐INSERT 비원자적. PB의 TRACKING_SP 우회는 PB의 SP OUTPUT 수신 한계 때문(WebCC는 OUTPUT 정상).
- **내용**:
  - **신규 SP `SP_SMS_SEND_SUREM_CDPOS`**: SureM 규격대로 `SUREData` INSERT(RESULT='0') + `SMS_SHOP` 차감을 **단일 트랜잭션**(BEGIN TRAN/COMMIT, 실패 시 ROLLBACK → 부분차감 없음), 결과 `@RET_NO/@RET_MSG` OUTPUT 반환. 잔액부족(-1)/계정없음(-2)은 side-effect 없이 반환. **에러 3경로(계정없음/잔액부족/SQL오류)는 `TRACKING_SP`에도 기록**(`SP_SMS_TRACKING_SP_INSERT` 재사용)해 추후 발송에러 확인 가능(성공건은 SUREData에 남음). **운영 DB DDL이라 사용자가 직접 실행**(§0), `.sql` 참고파일 제공.
  - **surem_send_db**: `_exec_sp(sp_name=)` 인자화 → `send_campaign`만 CDPOS SP 호출(쿠폰 `send_personalized`는 기존 `_CC` 유지). CDPOS SP가 자체 트랜잭션 관리 → send_campaign SMS연결 `autocommit=True` + 수동 commit 제거. ret_msg NVARCHAR(2000).
  - **sms_send_db**: `fetch_history`·`fetch_today_sent_phones`를 `suredata_log`→**`SUREData`**, 수신번호는 `callphone`(reqphone=발신 오류 수정), 날짜는 **`LEFT(INTIME,8)`**(SMS_DT datetime이라 char(8) 비교 불가) 기준. 금일제외는 오늘 INTIME·`RESULT<>'N'`(대기·전송중·성공=이미 큐 → 제외, 실패만 재발송 허용).
  - **router**: 예약 `_to_reqtime` → `yyyymmddHHMM+'00'`(14자, `SUREData.REQTIME char(14)`). 즉시는 이미 `'00000000000000'`.
  - **프론트**: `RESULT_LB`=0대기/1전송중/Y성공/N실패/6미수신, 발송내역 '번호'→'수신번호(callphone)', intime/senttime는 char(14) yyyymmddHHMMSS 포맷터.
- **검증**: 백엔드 import OK, 프론트 esbuild OK, reqtime 14자·SP명 플러밍 확인. 실발송은 사용자가 CDPOS SP 실행+백엔드 재시작 후 본인번호 1건으로 확인.

### [2026-07-20.01] SMS 발송 — 탭3 '매장계정' 신설(SMS_SHOP 로그인·잔액/단가 표시·매장별 발송)
- **파일**: `backend/crm/sms_send_db.py`, `backend/crm/sms_send_router.py`, `frontend/src/SmsSend.jsx`
- **내용**: cube_sms(PB)의 매장별 모델처럼, 매장 SMS 계정(`SMS_SHOP.sms_id/sms_pw`)으로 로그인해 그 매장의 **단가·잔액·발신번호**를 확보하고 그 계정 기준으로 발송하도록 탭 ③ 신설.
  - **백엔드 db**: `shop_login(sms_id, sms_pw)`(SMS_SHOP 평문 일치·live_yn='Y', sms_pw 미반환), `shop_account(p_id, shop_id)`(발송 재검증·서버 권위), `shop_balance`(잔액 새로고침), `unit_cost_for(account, kind)`(kind→s_*_uc, LMS=s_lms_uc). 모두 원격 SMS DB(`_open_sms_conn`).
  - **백엔드 라우터**: `POST /shop-login`(성공 시 계정정보, 실패 401, SMS DB 미설정 400), `GET /shop-balance`. **`/send` 확장**: body `sms_shop:{p_id,shop_id}` 있으면 `shop_account`로 재검증 후 **발신번호(shop_tel_nb)·귀속(p_id,shop_id)을 서버 값으로 강제**(클라 위조 방지) + 실발송 설정 시 `잔액 < 예상비용(건수×매장단가)`면 400. 응답에 estimated_cost/shop_avb 추가.
  - **프론트**: 탭 ③ '매장계정' — 미로그인 시 전송ID/비밀번호 + **'로그인 자동 저장'** 체크(체크 시 `localStorage`에 저장, `Login.jsx`의 ID/PW 저장 패턴 재사용 = **PB 레지스트리 대응**, 마운트 시 자동 로그인). 로그인 후 매장명/코드/발신번호 + **잔액·충전/사용/손실 누적 카드 + 단가표(SMS/LMS/MMS/알림톡/친구톡)** + 잔액 새로고침/로그아웃. **발송탭 연동**: 로그인 상태면 발신번호=매장 발신번호(읽기전용)·상단에 잔액/예상비용 표시·발송 body에 `sms_shop` 포함(그 매장 귀속)·발송 성공 후 잔액 새로고침.
  - ⚠ '자동 저장'은 sms_pw를 localStorage 평문 저장(PB 레지스트리와 동일 수준, 사용자 선택). SMS DB(`WEBCC_SMS_DB_CONN_STR`) 미설정 시 로그인/잔액 불가.

### [2026-07-19.02] 고객 조회 팝업 — 추가 결과 피드백(담음 카운트·플래시·담김 표시)
- **파일**: `frontend/src/CustomerSelectDialog.jsx`, `frontend/src/CustomerCoupon.jsx`, `frontend/src/SmsSend.jsx`
- **내용**: 고객 조회 팝업(`CustomerSelectDialog`)이 부모의 대상 그리드를 가려서 [선택 추가]·더블클릭 시 **추가됐는지 알 수 없던** 문제. 팝업은 SMS·고객쿠폰 공용이라 팝업에 피드백 추가 → 두 화면 동시 적용. ① 하단에 **담음 N명**(부모 cart 총수, `cartCount` prop) 실시간 표시, ② 추가 시 **`✓ N명 담음 · 중복 M 제외`** 플래시(1.8s), ③ 이미 담긴 행은 그리드에서 **초록 배경 + `✓` + `담김` 뱃지**(`addedIds` prop) 표시, ④ [선택 추가] 후 선택 하이라이트 초기화. 부모 `addCustomers`는 실제 추가/중복 건수(`{added, dup}`)를 반환하도록 수정(cart 기준 dedup 계산).
- **파일**: `frontend/src/SmsSend.jsx`(신규), `backend/crm/sms_send_router.py`(신규), `backend/crm/sms_send_db.py`(신규), `backend/crm/surem_send_db.py`(예약 `result` 인자 추가·후방호환), `backend/crm/__init__.py`(라우터 등록), `frontend/src/Mdi.jsx`(lazy import + PAGE_MAP)
- **내용**: PB `w_sms_cret.srw`의 SMS 발송 탭을 React+FastAPI로 이식. 고객 조회는 기존 `CustomerSelectDialog`(=`/api/customer-coupon/filter-preview`) **재사용**, 실제 발송은 기존 `surem_send_db.send_campaign`(SP `SP_SMS_SEND_SUREM_CC`) **재사용**.
  - **발송(POST `/api/sms-send/send`)**: SMS/LMS 자동분류(본문 80byte, 한글 등 non-ASCII 2·ASCII 1 → ≤80 `S`, >80 `M` — PB 80byte 규칙), 광고문구 wrap `(광고)…무료거부{번호}`(무료거부 미입력 시 400), 예약발송(`result='R'`, reqtime `yyyymmddHHMMSS00`, 미래시각만), 금일 발송성공(`result='2'`) 번호 제외, 미동의(cs_sms_rcv_yn≠Y) cs_id 제외. **수신번호는 팝업의 마스킹 전화를 신뢰하지 않고 cs_id로 `customer` 서버 재조회(`resolve_recipients`)** → 원본만 발송. 수동입력/엑셀 번호는 항상 허용. SureM 미설정 시 **dry-run**(미발송, 계획 건수만).
  - **발송내역(GET `/api/sms-send/history`)·금일제외**: 원격 SMS DB(`WEBCC_SMS_DB_CONN_STR`)의 `suredata_log` 조회. 미설정 시 빈 결과(무해). ⚠ `suredata_log.sms_dt`는 char(8) `yyyymmdd` 가정 — 실 DB가 date/datetime이면 `CAST(sms_dt AS date)` 비교로 교체 필요.
  - **설정(GET `/api/sms-send/config`)**: 발신번호 `HEADQUARTERS.SMS_TEL_NB` + 무료거부번호 `WEBCC_SUREM_REJECT_NB`(env) 프리필(화면 편집 가능).
  - **surem_send_db 변경**: `_exec_sp`/`send_campaign`에 `result=''` 인자 추가(기본값 유지) → 예약 지원. `send_personalized`(쿠폰 알림톡 경로)는 **무변경**.
  - **인증**: CRM 공통(`get_session`/`require_access`/`can_unmask`/`scope_shop_user`). 발송은 `can_unmask` 권한자만. `p_id`는 세션에서만.
  - **메뉴**: 프론트 `MENU_ID='m_customer_sms'`(Mdi.jsx PAGE_MAP 동일). 메뉴행은 `외부적용/db스키마/menu_cc.sql`에 `m_customer_sms`(부모 `m_cs_mng`, ALL/N/N/N)로 추가됨 — 운영 `SYS_MENU` 반영은 사용자가 직접 실행.

---

## 2026-07-16

### [2026-07-16.17] 고객 쿠폰 발행 탭 — 상단 행 컨트롤 높이 통일(정렬 정리)
- **파일**: `frontend/src/CustomerCoupon.jsx`
- **내용**: 발행 탭 상단 행이 컨트롤별 높이가 제각각(쿠폰발행 버튼 36, 나머지 28)이고 `flex-end` 정렬이라 위쪽이 삐뚤빼뚤 → **모든 컨트롤 `height:30`으로 통일**(쿠폰 선택 select, ＋고객 추가, 전체 삭제, 발송방법 라디오 그룹, 🔔 알림톡(SMS) 발송, 🎟️ 쿠폰 발행) + 행 정렬 `alignItems:'flex-end'`→`'center'`. 체크박스 라벨은 텍스트라 세로 가운데 정렬로 자연 정렬.

### [2026-07-16.16] 고객 쿠폰 발행 탭 — 쿠폰 선택 드롭다운 위 '쿠폰' 라벨 제거
- **파일**: `frontend/src/CustomerCoupon.jsx`
- **내용**: 발행 탭 쿠폰 선택 드롭다운 위의 '쿠폰' 라벨(`st.sect`)이 드롭다운 placeholder('쿠폰 선택…')와 중복이라 제거. 래퍼 div도 함께 제거해 `<select>`를 상단 행의 직접 플렉스 자식으로 두고, 인접 버튼(28px)과 정렬되도록 `height:28` 지정.

### [2026-07-16.15] 고객 쿠폰 발행 탭 — '알림톡(SMS) 발송' 버튼 배경 추가(버튼처럼 보이게)
- **파일**: `frontend/src/CustomerCoupon.jsx`
- **내용**: 발행 탭의 `🔔 알림톡(SMS) 발송` 버튼이 흰색 아웃라인(`ghostBtn`)이라 버튼처럼 안 보인다는 지적 → 채움 스타일 `st.sendBtn`(앰버 `#f59e0b`, 흰 글자, 테두리 없음) 신규 추가·적용. 초록 발행/파랑 고객추가와 구분되는 🔔 알림 계열 색.

### [2026-07-16.14] 고객 쿠폰 재발송 팝업 — 발송방법 라벨/라디오 배경 구조 정리 + 하단 버튼 높이 통일
- **파일**: `frontend/src/CustomerCoupon.jsx`
- **내용**: 재발송 미리보기 팝업 하단.
  - **발송방법 배경 구조**: '발송방법' **제목은 그룹 밖(bg 없음)**, **알림톡/문자 라디오만 회색 pill 배경 유지**하도록 발행탭과 동일 구조로 정리(제목에 배경이 있어 선택이 헷갈린다는 지적 반영). `[2026-07-16.12]`의 '그룹 전체 transparent' 를 대체.
  - **버튼 높이 통일**: [닫기](`ghostBtn` 기본 28)와 [발송](`issueBtn` 36) 높이가 달라 → 둘 다 `height:36`으로 통일.

### [2026-07-16.13] 고객 쿠폰 발행 탭 — 발송방법 라디오 위치 고정 + 버튼/체크박스 명칭 수정
- **파일**: `frontend/src/CustomerCoupon.jsx`
- **내용**: 사용자 요청 3건.
  - **발송방법 라디오 위치 고정**: 알림톡/문자 선택 시 선택된 항목이 넓어져(체크 span의 이중 padding + 텍스트 폭 차이) 주변 텍스트 위치가 흔들리던 것 → 각 `<label>`에 `minWidth:60 + inline-flex + justify-center`로 폭 고정해 어느 쪽을 선택해도 그룹 폭 불변. 발행 탭·재발송 팝업 양쪽 적용.
  - **버튼명 수정**: `🔔 미발송 재발송` → `🔔 알림톡(SMS) 발송`.
  - **체크박스 명칭 수정**: `발행 후 발송(동의자만)` → `쿠폰 발행 후 알림톡(SMS) 발송 (SMS 동의자만)`.

### [2026-07-16.12] 고객 쿠폰 발송 — 문자(SMS/LMS) 본문 상단에 [매장명] 발신자 표기 + 재발송 팝업 발송방법 배경 제거
- **파일**: `backend/crm/customer_coupon_router.py`, `frontend/src/CustomerCoupon.jsx`
- **내용**:
  - **문자 상단 매장명(사용자 요청)**: 문자(SMS/LMS)는 발신자 식별이 없어 고객이 어느 매장인지 모름 → 본문 **맨 위에 `[매장명]` 추가**. `_do_send`에 `shop_nm` 인자 추가, `kind != 'T'`(문자)일 때만 `f"[{shop_nm}]\n" + 본문` 프리펜드 후 `classify_kind` 재계산. **알림톡(T)은 SureM 템플릿(CS_BASE_COUPON) 고정이라 미적용**. 매장명은 발송 SMS 계정(`session_shop_account`)의 `shop_ab_nm`(약칭)>`shop_nm` 순. `post_send`·`post_issue` 두 호출부에서 `shop_nm=_acct_shop_nm(acct)` 전달. PB `wf_send_talk`의 `gst_sms_env.shop_ab_nm`과 동일 개념.
  - **재발송 팝업 UI**: 좌측 하단 '발송방법' **라벨만** 회색 배경 밖으로 빼고(제목엔 bg 없음), **알림톡/문자 라디오는 회색 pill 배경(`toolbar-radio-group` `#f3f4f6`) 유지**. 최초엔 그룹 전체를 transparent로 뺐다가, 제목까지 배경이 들어가 선택이 헷갈린다는 지적으로 발행탭과 동일하게 '제목=그룹 밖, 라디오=그룹 안' 구조로 수정.
- **파일**: `frontend/src/CustomerCoupon.jsx`, `backend/crm/customer_coupon_router.py`, `backend/crm/customer_coupon_db.py`
- **내용**: `[2026-07-16.10]`의 재발송이 건수만 확인 후 바로 발송하던 것을, **대상 고객 목록을 먼저 보여주는 미리보기 모달**로 개선(사용자 요청). [🔔 미발송 재발송] 클릭 → 대상 목록 모달(고객ID/명·전화(마스킹)·수신동의·쿠폰번호·발행일·만료일 + 행별 발송/제외 표시) + 요약(미발송 N / 발송가능 M / 제외 / 예상비용 / DRY-RUN 경고) → 모달 내 발송방법(알림톡/문자) 선택 → **[M명에게 발송]** 버튼으로 실행.
  - **백엔드**: `[2026-07-16.10]`의 `count_unsent`/`GET /unsent-count`를 **`fetch_unsent_list`/`GET /unsent-list`로 대체**(목록 + 요약 반환, PII 마스킹, `sendable`='동의+번호' 플래그 포함). 발송조건(`sendable`)은 `_do_send`와 동일.
  - **프론트**: `RESEND_COLS` + `resendDlg` 상태 + 모달 렌더 추가. `askResend`(건수확인)→`openResendPreview`(목록조회+모달)로 교체, `doResend`는 모달의 dst_id로 발송·모달 닫기. 발송가능 0명이면 발송 버튼 비활성화.
  - **참고**: 라우터 `/send`는 별도 수정분(`session_shop_account`로 cc_user SMS 계정 매핑) 반영 상태 유지.
- **파일**: `frontend/src/CustomerCoupon.jsx`, `backend/crm/customer_coupon_router.py`, `backend/crm/customer_coupon_db.py`
- **내용**: 쿠폰 발행 시 '발행 후 발송' 체크를 깜박하면(발행분은 `dstc_kakao_yn='N'`) 고객에게 알림톡/문자를 **다시 보낼 방법이 없던 문제** 해결. 백엔드에 이미 있던 `/send`(미발송·미사용·수신동의분에 재발송 후 `dstc_kakao_yn='Y'` 마킹)를 프론트에 노출.
  - **프론트(발행 탭)**: 발송방법(알림톡/문자) 라디오를 상시 노출로 변경(발행-후-발송과 재발송 공용), **[🔔 미발송 재발송]** 버튼 추가. 클릭 시 `/unsent-count`로 대상 수를 먼저 조회해 `미발송 발행분 N건 / 발송 대상(동의·번호) M명 / 예상비용·잔액`을 ConfirmDialog로 안내 후 `/send` 호출. 결과는 성공/실패 건수 표시, DRY-RUN(SureM 미설정)도 안내. 발송 후 잔액 갱신.
  - **백엔드**: `count_unsent(conn,h,s,dst_id)` + `GET /api/customer-coupon/unsent-count` 추가 — 재발송 전 미리보기용(미발송 수 + 실제 발송가능 수). 발송조건은 `_do_send`와 동일(`cs_sms_rcv_yn='Y'` + 전화번호 존재). require_access 게이트, 발송 자체는 기존 `/send`가 can_unmask 게이트.
  - **참고**: '발송됨' 플래그(`dstc_kakao_yn`)는 채널 무관 공용이라 재발송 성공분은 마킹되어 중복발송 방지. 알림톡/문자 모두 지원.
- **파일**: `backend/crm/customer_coupon_db.py` (INSERT별 진단 라벨 추가)
- **내용**: `[2026-07-16.08]`의 축소 후에도 8152 지속. 각 INSERT에 실패 위치·값 길이를 붙이는 진단 라벨을 추가해 재현 → 오류가 **`discount_shop` INSERT**에서 `s_id='CUBETECH'(len=8)`일 때 발생함을 확인. `d_discount_shop_cret.srd` 상 `discount_shop.s_id`가 **char(6)** 이라 8자 브랜드 s_id가 잘림. 같은 계열 `DISCOUNT`/`DISCOUNT_COUPON`/`promotion_shop`의 s_id는 varchar(10)이라 정상 → **discount_shop만의 스키마 불일치**.
  - **조치(코드)**: 원인 규명용 라벨 유지(except 경로에서만 동작). 코드로는 s_id를 줄일 수 없음(POS 브랜드 매칭 키).
  - **조치(운영 DDL, 사용자 실행)**: `ALTER TABLE discount_shop ALTER COLUMN s_id varchar(10) NOT NULL;` (PK 구성 컬럼이라 필요 시 PK 드롭→확장→재생성). REDT(s_id 4자)는 통과, CUBETECH(8자)에서만 재현된 것이 char(6) 가설과 일치. AI는 운영 DDL 미실행 — SQL만 안내.
  - **결과**: 사용자가 운영 DB의 `discount_shop.s_id` 컬럼을 확장하여 저장 정상 확인. 이후 진단용 상세 라벨(값·길이 덤프)은 **어느 테이블 단계에서 실패했는지만 표시하는 간결한 라벨**로 정리(except 경로 전용, 성공 경로 무영향).

### [2026-07-16.08] 고객 쿠폰 저장 시 discount_shop INSERT 8152(데이터 잘림) 오류 수정
- **파일**: `backend/crm/customer_coupon_db.py` (`_sync_coupon_shops`)
- **내용**: 쿠폰 마스터 저장 시 `discount_shop` INSERT에서 SQL 8152(문자열/이진 데이터 잘림) 발생. 원인은 `[2026-07-16.05]`에서 PB가 신규행에 넣지 않는 컬럼(`dsts_nm`,`sort_no`,`memo`,`mod_usrid`,`mod_dt`)까지 값을 채워 넣은 것(그 중 하나가 실제 컬럼 길이/타입을 초과). **PB `ue_check`/`ue_dw_validation`이 실제로 채우는 컬럼만**(`h_id, s_id, shop_id, dst_id, live_yn, cret_usrid, cret_dt=GETDATE()`) INSERT하도록 축소 — 나머지는 PB와 동일하게 NULL. 운영 PB가 이미 이 컬럼 조합으로 정상 INSERT해온 값이므로 길이 안전.

### [2026-07-16.07] 고객 쿠폰 — 신규 쿠폰 ID 직접 입력 허용(미입력 시 자동채번)
- **파일**: `frontend/src/CustomerCoupon.jsx`, `backend/crm/customer_coupon_db.py`
- **내용**: 쿠폰 생성 시 ID(`dst_id`)를 사용자가 직접 입력할 수 있게 함. 미입력(또는 기본값 `'(신규)'` 유지) 시에는 기존처럼 `R####` 자동 채번.
  - **프론트**: `MASTER_COLS`의 `dst_id` 컬럼을 `editable: (r) => !!r._is_new`로 변경 — **신규 행만** 편집 가능(기존 쿠폰은 PK라 편집 불가). 기본값 `'(신규)'` 유지 → 그대로 두면 자동채번.
  - **백엔드**: `save_coupon_master`의 신규 INSERT 분기에서 클라이언트 `dst_id`가 비었거나 `'(신규)'`면 `_next_coupon_id` 자동채번, 아니면 입력값 사용. 입력값은 **10자 이하 검증**(`DISCOUNT.DST_ID varchar(10)`) + **중복 검증**(discount, shop_id='ALL') 후 사용, 실패 시 rollback + 400. 적용 매장(discount_shop) 동기화는 확정된 dst_id로 동작하므로 커스텀 ID도 정상 처리.

### [2026-07-16.06] 고객 쿠폰 — 최초 등록 시 상위 분류(discount_minor `_DCPN`) 1건 자동 시드
- **파일**: `backend/crm/customer_coupon_db.py`
- **내용**: 쿠폰 마스터(discount)는 `dstmr_id='_DCPN'` 로 저장되는데 그 **상위 분류가 discount_minor에 없으면** 분류 조회/POS 매핑이 비므로, **최초 쿠폰 등록(신규 INSERT) 시 자동으로 1건 시드**. `_ensure_dcpn_minor()` 추가 — 존재 여부 확인 후 없을 때만 INSERT(멱등), `save_coupon_master`에서 신규 행이 있을 때 루프 전 1회 호출.
  - **시드 값**: `SHOP_ID='ALL'`, `DSTMR_ID='_DCPN'`, `DSTMR_NM='자동생성쿠폰'`, `LIVE_YN='Y'`, `CRET_USRID=사용자`, `CRET_DT=now`. `SORT_NO`는 기존 분류 뒤(`MAX(sort_no)+1`) 배치. `B_ID/IF_ID/MEMO/INFO/MOD_USRID/MOD_DT`는 미지정(NULL) — 사용자가 제시한 운영 표준 행(REDT)과 동일 형태. (예시행의 `SORT_NO=4`는 REDT 기존 분류 3건 뒤이므로 `MAX+1` 규칙과 일치.)
- **근거**: discount_minor 스키마는 `backend/master_data/discount_minor_cret_db.py`(할인분류 등록)의 컬럼/INSERT 패턴, 마커 `_DCPN`은 동일 파일 `DCPN_MARKER`.

### [2026-07-16.05] 고객 쿠폰(CustomerCoupon) — 쿠폰 마스터 탭에 '적용 매장(discount_shop)' 선택·저장 추가 (PB 누락분)
- **파일**: `frontend/src/CustomerCoupon.jsx`, `backend/crm/customer_coupon_db.py`, `backend/crm/customer_coupon_router.py`
- **내용**: PB `w_discount_coupon_cret` tabpage_1 의 `dw_1_shop`(매장 목록)+`dw_dst_shop`(discount_shop 매핑)이 React 포팅에서 빠져 있어, 쿠폰이 **어느 매장에서 사용 가능한지 지정·저장하는 기능이 없던 것**을 추가. 형제 화면 `PromotionCret`(promotion/promotion_shop)과 동일 패턴으로 구현.
  - **백엔드 DB**: `fetch_coupon_shop_list`(브랜드 매장목록, shop.live_yn='Y'), `fetch_coupon_shop_map`(discount_shop live_yn='Y' 전체 매핑), `_sync_coupon_shops`(dst_id 기준 DELETE→체크 매장만 INSERT, live_yn='Y') 추가. `save_coupon_master`에 행별 `_shops`(체크된 매장ID 목록) 처리 — 신규/수정 쿠폰은 마스터 저장 후 매핑 동기화, `_shop_only` 행(매장만 변경)은 마스터 미변경·매핑만 동기화. 신규 쿠폰의 서버채번 `dst_id`로 매핑되어 링크 문제 없음.
  - **백엔드 라우터**: `GET /api/customer-coupon/shop-list`(b_id 선택 필터), `GET /api/customer-coupon/shop-map` 추가(둘 다 require_access + scope_shop_user). 저장은 기존 `/master-save` 재사용(권한 can_unmask 동일).
  - **프론트**: 쿠폰 마스터 탭을 좌(적용 매장 패널)+우(마스터 그리드) 2분할로 변경. 조회 시 매장목록·매핑을 병렬(apiFetchRaw+공유 AbortController) 로드해 `couponShopsRef`(_uid→Set<shop_id>) 구성. 쿠폰 행 선택 시 체크 동기화(PB rowfocuschanged→ue_shop_check), 체크 토글/전체선택은 dirty 추적, 신규 쿠폰은 전체 매장 기본 체크(PB ue_insert). 저장 시 마스터 변경분 ∪ 매장매핑 변경분을 `_shops`와 함께 전송. 매장 사용자(`ccu_st='S'`)에게는 패널 숨김.
- **근거**: PB `w_discount_coupon_cret.srw`(ue_shop_check/dw_1_shop.ue_check/ue_save), 데이터윈도우 `d_discount_shop_cret.srd`(테이블 `discount_shop`: PK h_id/s_id/shop_id/dst_id + live_yn), `d_shop_goods_rtv.srd`. discount_shop 스키마는 SRD 컬럼 정의 기준(운영 기존 테이블, 신규 생성 아님).

### [2026-07-16.04] 매출현황 — 고객포인트(`b_pnt_bsn_amt`) 컬럼 추가 + 영수증 결제수단 `M`코드 '기타'→'고객포인트 사용'
- **파일**: `frontend/src/DayBsnRtv.jsx`, `backend/business/bsn_day_db.py`, `backend/business/receipt_db.py`
- **내용**: 사용자 요청 2건.
  - **일 매출현황(DayBsnRtv)**: 결제수단 그룹에 `b_pnt_bsn_amt`(헤더 '고객포인트') 컬럼 추가. 프론트 COLUMNS는 `선불카드(b_etc_amt)` 뒤·`현금받은금액(b_rcv_amt)` 앞에 삽입, 백엔드 `fetch_day_bsn` SELECT에 `ISNULL(bsn_mst.b_pnt_bsn_amt,0)` 추가. `bsn_mst.b_pnt_bsn_amt`는 `b_pnt_amt`(간편결제/포인트)와 별개 컬럼(PB `d_bm_day.srd` dbname 확인, 헤더 '포인트 판매').
  - **영수증(BmBgBcBdDay 우측)**: `receipt_db.py`의 `_fetch_payments`가 `bc_st='M'`(고객포인트)를 처리하지 않아 `else`로 빠져 '기타'로 표기되던 것을 '고객포인트 사용'으로 표기. 근거: PB `f_make_receipt.srf` `choose case bc_st … case 'M'`(포인트 결제) 및 `bsn_day_db.py` bc_st 매핑 주석(`M=고객포인트`).
- **파일**: `frontend/src/GoodsCret.jsx`, `frontend/src/GoodsRetailCret.jsx`, `mobile-frontend/src/GoodsCretMobile.jsx`, `mobile-frontend/src/GoodsRetailCretMobile.jsx`, `backend/master_data/goods_excel_cret_db.py`
- **내용**: 상품등록 5개 경로(외식형·유통형·모바일 외식·모바일 유통·엑셀 일괄)에서 신규 행 생성 시 `gd_kds_yn` 기본값을 `N→Y`로 변경(사용자 요청, KDS 출력 기본 사용). jsx 4곳은 doNew의 신규행 defaults 객체, 엑셀은 백엔드 `_apply_defaults()`의 INSERT 기본값 딕셔너리(`GD_KDS_YN`). 엑셀 기본값은 INSERT 분기에서만 적용되어 기존 상품 UPDATE에는 영향 없음.

### [2026-07-16.02] 상품 저장 시 바코드 후행/선행 공백 자동 trim (재발 방지)
- **파일**: `backend/master_data/goods_cret_db.py`, `frontend/src/GoodsExcelCret.jsx`, `backend/master_data/goods_excel_cret_db.py`
- **내용**: `[2026-07-16.01]`의 근본원인(바코드 공백)이 앞으로 다시 유입되지 않도록 저장 경로에서 바코드를 trim.
  - **외식형/유통형 저장(goods_cret_db.py)**: `_save_goods_to_shops_impl`의 값 변환 헬퍼 `_val`에 `_trim_cols = {gd_barcode, gd_barcode2}` 추가 → INSERT/전체UPDATE/부분UPDATE 모두 trim된 값으로 기록.
  - **엑셀 등록 프론트(GoodsExcelCret.jsx)**: 엑셀 파싱 후 행 생성 시 `GD_BARCODE`를 `String(...).trim()`으로 정규화(셀 서식/복붙 공백 차단).
  - **엑셀 등록 백엔드(goods_excel_cret_db.py)**: 프론트 우회 대비 방어선으로, 행 처리 루프에서 `GD_BARCODE`/`GD_BARCODE2` 문자열을 strip 후 INSERT/UPDATE.

### [2026-07-16.01] 상품등록 — 바코드 후행공백 시 "자기 자신과 중복" 오판으로 저장 불가 수정
- **파일**: `backend/master_data/goods_cret_db.py` (`_check_barcode_conflicts`)
- **내용**: 유통형/외식형 상품등록 저장 시, 레거시(PB) 데이터의 `gd_barcode`에 **후행 공백**이 있는 상품(예: `'8809044422104 '`)은 **그 1건만 수정해도** "바코드 [...]가 이미 사용 중입니다. 기존 상품: (자기 자신)" 에러로 저장이 막히던 버그 수정.
  - **원인**: 자기 자신 gd_id를 충돌 제외하는 매핑(`self_ids_by_bc`)의 **키는 `strip()`된 바코드**인데, 기존 goods 조회 결과는 **DB 원본값(공백 포함)**으로 조회. SQL Server의 `IN` 비교는 후행 공백을 무시해 자기 행을 찾아오지만, 파이썬 `dict.get(원본공백값)`은 stripped 키와 불일치(miss) → 자기 자신을 중복으로 오판. **SQL 비교(공백·대소문자 무시) vs 파이썬 비교(엄격)의 규칙 불일치**가 근본 원인.
  - **수정**: 정규화 헬퍼 `_nbc`(바코드=strip), `_nid`(gd_id=strip+upper, SQL 기본 CI 대조 반영) 추가. `self_ids_by_bc` 생성/조회, `existing_gd_id` 비교를 모두 정규화 값으로 통일. 에러 메시지에 걸린 **입력 상품 정보**도 함께 노출(디버깅 편의) + 표시 바코드/ID도 strip 처리.
  - **참고 데이터정합**: 근본적으론 `goods.gd_barcode`의 후행 공백을 정리하는 게 좋음(스캔/조회 오작동 방지). AI는 운영 DB UPDATE 불가 → 정리 SQL은 사용자에게 별도 안내.


### [2026-07-10.02] 직원 근무표 — 매장선택·조회/저장/닫기 툴바를 탭 밖 공유 툴바로 이동
- **파일**: `frontend/src/SuserWorkSchedule.jsx`, `frontend/src/SuserWorkMon.jsx`, `frontend/src/SuserWorkWeek.jsx`
- **내용**: 근무표(월간/주간) 탭 화면에서 **PageToolbar(매장선택 + 조회/저장/닫기 버튼)가 각 탭(SuserWorkMon·SuserWorkWeek) 안에 중복** 배치돼 있던 것을, 사용자 요청대로 **탭 페이지 밖 부모(SuserWorkSchedule)의 단일 공유 툴바**로 hoisting. 공통 조회 화면과 달리 두 탭이 동일 매장/기간 컨텍스트를 공유하는 구조 반영.
  - **부모(SuserWorkSchedule)**: `filters`·`hasSearched`(최초 조회 여부)·월간 네비(`year`/`month`)·주간 네비(`weekStart`) 상태를 위로 lifting. `toolbar-dates-below` 2줄 툴바로 렌더 — 1열=브랜드/지사/매장+조회/저장/닫기, 2열=활성 탭에 따라 월(◀ 2026년 7월 ▶)/주(주 범위 라벨) 네비 자동 교체. 조회/저장 버튼은 활성 탭 ref(`useImperativeHandle`)로 위임(`search`→`doSearch`, `save`→`doSave`, `close`→`onClose`).
  - **자식(월간/주간)**: `forwardRef`로 전환, `doSearch`/`doSave`를 부모에 노출. 자체 PageToolbar·`filters`·네비 상태·`onButton` 제거하고 `filters`·`hasSearched`·`active`·`year`/`month`(월간)·`weekStart`(주간)를 props로 수신. 기존 2개 자동조회 useEffect(월변경 + initRef 필터변경)를 **단일 stale-감지 effect**로 통합: `active && hasSearched && 유효매장`이고 로드된 시그니처(`s_id|shop_id|year|month`)가 바뀐 경우에만 재조회 → 탭 전환·매장/월 변경 시 활성 탭만 자동 갱신, 비활성 탭은 활성화 시점에 갱신(중복 API 호출 방지, CLAUDE.md §1/§9). `doSearch` 시작 시 시그니처를 낙관적으로 기록해 조회버튼 imperative 호출과 effect의 이중 조회 차단.
  - 최초 진입 시엔 `hasSearched=false`라 자동조회 없이 "매장을 선택하고 조회하세요" 유지(기존 UX 보존). 시프트 팔레트·드래그/셀 배정·저장·엑셀 로직은 변경 없음.

### [2026-07-10.01] 세트상품 등록 — 좌측 상품 드래그 3종 버그 수정 (가상스크롤 오행/모달알림/포커스·스크롤)
- **파일**: `frontend/src/GoodsAddFctCret.jsx`
- **내용**: 세트상품 좌측 상품목록 → 우측(마스터/구성) 드래그&드롭 관련 3가지 개선.
  - **① 스크롤 내린 뒤 드래그하면 다른 상품이 적용되던 버그**: 기존은 목록 래퍼 div를 통째로 `draggable` + `onMouseDown`에서 `tbody`의 보이는 `tr` DOM 인덱스(`rows.indexOf(tr)`)로 행을 역산 → **가상 스크롤**(DataGrid는 `startIdx`부터 window만 렌더) 특성상 스크롤 시 `filteredGoods[idx]`가 어긋나 엉뚱한 상품이 잡힘. 각 행을 개별 `draggable`로 바꾸고(`rowProps=goodsRowProps`) `onDragStart`에서 **행 객체를 클로저로 직접 캡처** → 인덱스 계산 제거로 근본 해결. (DiscountCret의 `goodsRowProps` 패턴 준용)
  - **② 드롭 시 버튼으로 닫는 모달 알림 → 자동 소멸 토스트**: 마스터 드롭 성공/중복 메시지가 `AlertDialog`(버튼 클릭해야 닫힘)라 흐름을 끊음. 공용 `Toast.jsx`(비차단·자동 소멸)로 교체. `addToDetail`·`addToBookmark`의 드래그·드롭 경고도 토스트로 통일(저장/삭제/조회 오류는 기존 AlertDialog 유지).
  - **③ 드롭 후 포커스 + 스크롤 동작**: 드래그 중인 행에 `selected` 하이라이트 부여(`rowClassName`을 `selectedGoods._uid`로 매칭 — 정렬에도 안전). 마스터/구성 그리드에 드롭으로 행 추가 시 `pendingScrollRef` 플래그 + 길이 변화 `useEffect`로 해당 그리드 `.data-grid-scroll`을 맨 아래(신규 행)로 스크롤 → 방금 추가한 행이 바로 보이도록. 마스터는 신규 행 선택(`selectedSplMaster`)으로 포커스도 함께.

## 2026-07-09

### [2026-07-09.05] 상품등록 신규 시 `gd_uc_mod_yn` 기본값 N→Y (단가 수정 허용)
- **파일**: `frontend/src/GoodsCret.jsx`, `frontend/src/GoodsRetailCret.jsx`, `mobile-frontend/src/GoodsCretMobile.jsx`, `backend/master_data/goods_excel_cret_db.py`
- **내용**: 상품등록 4개 경로(외식형·유통형·모바일·엑셀일괄)에서 신규 행 생성 시 `gd_uc_mod_yn`(단가 수정)·`gd_dst_yn`(할인 수정)을 기본 `Y`로 요청받음. `gd_dst_yn`은 이미 4곳 모두 `Y`라 무변경, `gd_uc_mod_yn`만 `N→Y`로 변경. jsx 3곳은 doNew의 신규행 defaults 객체, 엑셀은 백엔드 `_apply_defaults()`의 INSERT 기본값 딕셔너리(`GD_UC_MOD_YN`).

### [2026-07-09.04] 모바일 앱 아이콘 전체 CC 통일 (스플래시 + 런처 + 웹) — 빨강 큐브 → 파란 'CC'
- **파일**: `mobile-twa/app/src/main/res/drawable-*/splash.png`(5), `mobile-twa/app/src/main/res/mipmap-*/{ic_maskable,ic_launcher}.png`(10), `mobile-twa/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml`, `mobile-frontend/public/icons/{icon-192,icon-512,apple-touch-icon,badge-72}.png`, `mobile-twa/regen_splash.py`(신규), `mobile-twa/regen_icons.py`(신규), `mobile-frontend/gen_icons.py`(소스 교체)
- **내용**: 안드로이드 앱(TWA) 스플래시가 못생기다는 지적에서 출발. 원인은 Bubblewrap이 앱 아이콘(꽉 찬 빨강 정사각형 큐브)을 **여백 없이** `@drawable/splash`로 생성 → 흰 배경 위 큰 빨강 네모. 사용자 결정으로 **앱 전체를 PC 프론트 favicon**(`frontend/public/favicon.ico` — 파란 #1F5FD1 라운드 사각형 + 흰 'CC')으로 통일.
  - **스플래시**(`splash.png` 5종): favicon을 캔버스의 42%로 축소 + 은은한 그림자, 흰 배경(`#FFFFFF` 유지) → `regen_splash.py`.
  - **런처 아이콘**: `ic_maskable`(적응형 배경, 108dp 5종) = 풀블리드 파란 + **CC 64%**(원/스퀘어클/parallax 안전영역 대응). `ic_launcher.xml`(adaptive) 을 기존 `흰 배경+8.5dp inset` → `background=@mipmap/ic_maskable`(풀블리드)로 수정해 마스크가 파란 전체를 클립하도록 함(기존엔 흰 바탕에 파란 사각형이 뜨는 문제). `ic_launcher.png`(구형 폴백 5종) = 라운드 favicon. → `regen_icons.py`.
  - **웹(PWA)**: `icon-192/512`, `apple-touch-icon`(192) = 풀블리드 파란 + CC 64%(불투명 RGB; icon-512는 manifest `any maskable`, apple-touch는 iOS 자체 라운드·투명 비허용). `badge-72`(96) = 알림배지용 CC 흰색 모노크롬 실루엣. 소스를 기존 `외부적용/기획/app_icon.png`(빨강 큐브) → favicon 으로 교체한 `gen_icons.py`. **웹 빌드/배포는 미실행**(피드백 준수) — 소스 PNG만 교체, 배포 시 반영.
  - 기존 파일은 모두 백업(`mobile-twa/_res_backup/`, `mobile-frontend/_icons_backup/` — res/public 안에 두면 Android 리소스 머저가 `.bak`을 거부해 밖으로 이동). **주의**: `bubblewrap build`/`update`는 twa-manifest iconUrl(운영 웹 icon-512)에서 런처·스플래시를 재생성해 덮어씀 → **gradle 직접 빌드**로 res/ 유지하거나, 빌드 직전 `regen_splash.py`+`regen_icons.py` 재실행.
  - **빌드 완료**: `build.gradle` versionCode 2→3 / versionName 1.0.2→1.0.3 상향 후 `gradlew assembleRelease`·`bundleRelease`(JDK17 `C:\jdk17`, SDK `C:\...\Android\Sdk`, build-tools 36.0.0). 업로드 키(`android.keystore`)로 서명한 산출물: `mobile-twa/webcc_mobile_v1.0.3.apk`(apksigner, 사이드로드/테스트용), `mobile-twa/webcc_mobile_v1.0.3.aab`(jarsigner, Play Store 업로드용). APK 내부 이미지 색상 검증으로 스플래시·적응형 런처(maskable)·구형 런처 모두 파란 CC 반영, 옛 빨강 큐브 없음 확인. mobile-frontend 웹 아이콘은 사용자가 이미 배포함.
  - **Play Store 스토어 등록 아이콘**(`mobile-twa/store_icon.png`, 512×512): 스토어 페이지·검색결과에 보이는 로고는 AAB와 **별개 자산**이라 앱 업데이트로 안 바뀜 → CC 버전(풀블리드 파란+CC 64%, 불투명)으로 재생성(기존 빨강은 `store_icon.png.bak` 백업, `store_assets/store_icon_512_CC.png`에도 복사). Play Console > 스토어 등록정보 > 그래픽 > 앱 아이콘에서 **수동 교체 필요**.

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
