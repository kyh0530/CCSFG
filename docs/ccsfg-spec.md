# CCSFG 기획서 (ccsfg-spec)

> 신화푸드(SFG) 전용 Cube-Center 웹 전환 프로젝트의 개발 기준 문서.
> 근거: `docs/ccsfg-handoff.md`(결정 사항), `docs/ccsfg-menu-scope.md`(신화푸드 회신 메뉴 목록), webCC 소스 분석(2026-10-13, 커밋 `246564e`), PB 원본 `C:\CUBE\CUBE-C-SFG\export`.
> 결정이 바뀌면 이 문서를 먼저 고치고 개발한다.

## 1. 목표와 원칙

- PB 12.0 Cube-Center 중 **신화푸드가 쓰는 화면을 웹으로 그대로 옮긴다.** 신규 기능 개발이 아니다.
- webCC(`E:\PROJECTS\webCC`)를 출발점으로 하되 **별도 저장소로 관리**한다. 자동 병합은 하지 않고, 필요하면 파일 단위로 비교해서 옮긴다.
- 기준은 **PB 원본 화면**이다. webCC 화면이 PB와 다르게 바뀐 부분(탭 추가·삭제, 리포트형 재구성)은 PB 쪽으로 맞춘다.
- 지금은 **로컬 개발**만 한다. 웹서버(운영 환경)는 다음 주에 구성한다.

## 2. 기술 스택과 구조 (webCC 분석 결과)

| 구분 | 내용 |
|---|---|
| 백엔드 | Python FastAPI, 포트 8000, pyodbc(동기), `backend/main.py`에 라우터 등록 |
| 프론트(PC) | React 18 + Vite 6, `frontend/`, 개발 서버 5173 (`/api` → 8000 프록시) |
| 프론트(모바일) | `mobile-frontend/` 별도 빌드 — CCSFG 범위 밖(신화푸드 요청 없음) |
| 그리드·차트·엑셀 | 자체 `DataGrid.jsx`, recharts, xlsx-js-style |
| 화면 등록 | `frontend/src/Mdi.jsx`의 `PAGE_MAP` = `{ 메뉴ID: 컴포넌트 }`. 메뉴 트리는 DB `SYS_MENU`에서 읽고, `PAGE_MAP`에 없는 메뉴는 🔒(준비중)으로 표시 |
| 화면 단위 | 화면 1개 = `{화면}.jsx` + `{화면}_router.py` + `{화면}_db.py` (CLAUDE.md §1) |
| 백엔드 폴더 | 업무별 하위 폴더: `business/`(매출) · `analysis/` · `bsnManagement/` · `crm/` · `master_data/`(기준정보) · `etcRtv/` · `stock/` · `suser_work/`(근태) · `expense/` 등 |
| 인증·세션 | 세션 쿠키 + `_get_current_session`, 계정·권한은 센터 DB `CC_USER`·보안그룹(`SECURITY_DISPLAY`) |
| DB 연결 | `.env`의 `WEBCC_CENTER_IDS`, `WEBCC_CENTER_DB_CONN_STR_{센터ID}` 로 센터별 연결 문자열. `get_db()`가 풀 연결을 빌려 주고 쿼리 타임아웃 120초 |

**작성 규칙**은 webCC의 `CLAUDE.md`를 그대로 따른다(WITH(NOLOCK), `#temp` 금지, PageToolbar·DataGrid·LoadingOverlay·AlertDialog 사용, useAbort 등). CCSFG에서 추가하는 규칙은 다음과 같다.

1. 화면 머리 주석에 **PB 원본 화면ID와 DataWindow 이름**을 적는다. 예: `PB: w_bsn_mst_day / d_bsn_mst_day`
2. **메뉴ID**는 PB 메뉴 객체명(`m_` + 화면명)을 쓴다. webCC와 메뉴ID가 다른 화면(예: `m_env_cret` ↔ `w_cc_user_cret`)은 `SYS_MENU`의 CCSFG 메뉴ID에 맞춰 `PAGE_MAP` 키를 정한다.
3. PB에 없는 webCC 전용 기능(AI·대시보드 리포트 등)은 CCSFG 메뉴에 넣지 않는다. 소스에서 지우지는 않는다(비교·이식이 쉽도록).

### 2-1. PB 원본 소스

- 위치: **`C:\CUBE\CUBE-C-SFG\export`** — PBL별 폴더(`ccBussiness.pbl\` 등 28개), 객체마다 파일 1개(`.srw` 화면, `.srd` DataWindow, `.sru` 사용자 객체, `.srm` 메뉴, `.srf` 함수, `.srs` 구조체)
- 인코딩: **UTF-16 LE**. grep 등 일반 도구로는 한글·문자열 검색이 안 되므로 UTF-16으로 읽어서 검색한다(Python `open(p,'rb').read().decode('utf-16')`).
- 메뉴: `cube_center.pbl\m_main_menu.srm` (메뉴 항목 548개, 메뉴 클릭 시 분기 로직 포함)
- 로그인·권한 변수(`sct.*`): `ccsuser.pbl\w_login.srw`, 구조체 `security.srs`
- 1차 117개 화면의 PBL 위치는 §3-1 표의 **PBL** 열 참고.

## 3. 전환 범위와 분류

1차 117개 화면을 webCC와 대조해 세 가지로 나눴다.

| 구분 | 뜻 | 할 일 | 개수 |
|---|---|---|---|
| **A** 가져오기 | webCC에 같은 PB 화면을 옮긴 화면이 있음 | PB 원본과 컬럼·조건·탭을 대조하고, 다른 부분만 고침 | **47** |
| **B** 참고 재전환 | webCC에 관련 화면은 있으나 PB와 구조·범위가 다름 | webCC 화면의 SQL·부품을 참고해서 PB 기준으로 다시 만듦 | **14** |
| **C** 신규 전환 | webCC에 해당 화면 없음 | PB SRW/SRD로 새로 전환 | **56** |

난이도별 분포:

| 구분 | 하 | 중 | 상 | 계 |
|---|---|---|---|---|
| A | 29 | 18 | 0 | 47 |
| B | 0 | 12 | 2 | 14 |
| C | 16 | 31 | 9 | 56 |

난이도 기준: **하** = 조회 1그리드·단순 코드 등록, **중** = 탭 여러 개·마스터/디테일·등록+분배, **상** = 계산 로직·외부 연동·신화 전용 로직·인쇄 양식.

> 분류는 webCC 소스의 PB 화면ID 주석과 `PAGE_MAP` 메뉴ID로 자동 대조한 뒤 화면 머리 주석으로 확인한 결과다. 117개 PB 화면(상품 등록 3개 포함 119개 객체)은 모두 PB export에서 확인했다. **화면별로 PB SRW/SRD와 컬럼·조건을 대조하는 2단계에서 A↔B가 바뀔 수 있다.**

### 3-1. 1차 117개 대조표

| No | 대메뉴 | 메뉴명 | PB 화면ID | PBL | 구분 | webCC 화면 | 난이도 | 비고 |
|---|---|---|---|---|---|---|---|---|
| 1 | 매출분석 | 일 매출 현황 | `w_bsn_mst_day` | ccBussiness | **A** | `DayBsnRtv` | 하 |  |
| 2 | 매출분석 | 일 매출 상세 현황 | `w_bsn_dtl_day` | ccBussiness | **A** | `BsnDtlDay` | 하 |  |
| 3 | 매출분석 | 일 매출 통합 현황 | `w_bm_bg_bc_bd_day` | ccBussiness | **A** | `BmBgBcBdDay` | 하 |  |
| 4 | 매출분석 | 마감 매출 분석 | `w_stt_bsn_mst` | ccBsn_stt | **A** | `SttBsnMst` | 하 |  |
| 5 | 매출분석 | 상품 분석 | `w_stt_bsn_gd` | ccBsn_stt | **A** | `SttBsnGd` | 중 | webCC에서 탭 추가(세트상품 분석 등) → PB 탭 구성과 대조 |
| 6 | 매출분석 | 기간 대비 분석 | `w_bsn_mst_term_analysis` | ccBussiness | **B** | `SttBsnMstCompare` | 중 | webCC는 PB `w_stt_bsn_mst_compare_rtv` 기준이라 신화 PB 화면과 다름 |
| 7 | 매출분석 | 월별 분석(달력) | `w_bsn_mst_month` | ccBussiness | **A** | `BsnMstMonth` | 하 |  |
| 8 | 매출분석 | 기간별 분석 | `w_bsn_mst_term` | ccBussiness | **A** | `BsnMstTerm` | 하 |  |
| 9 | 매출분석 | 시간대별 분석 | `w_stt_bsn_tm` | ccBsn_stt | **A** | `SttBsnTm` | 하 |  |
| 10 | 매출분석 | 테이블 매출분석 | `w_bsn_mst_stbmr` | ccBussiness | **C** | — | 중 |  |
| 11 | 매출분석 | 취소 분석 | `w_bsn_ccl_term_analysis` | ccBussiness | **A** | `BsnCclTermAnalysis` | 하 |  |
| 12 | 매출분석 | 할인 분석 | `w_bsn_dst_term` | ccBussiness | **A** | `BsnDstTerm` | 하 |  |
| 13 | 매출분석 | 봉사료 분석 | `w_bsn_svc_crg_term_rtv` | ccBussiness | **C** | — | 중 |  |
| 14 | 매출분석 | 카드사별 분석 | `w_stt_bsn_crg_card` | ccBsn_stt | **A** | `SttBsnCrgCard` | 하 | webCC 메뉴ID `m_stt_bsn_crg_acq` — PB ID와 같은 화면인지 확인 |
| 15 | 매출분석 | 결제 분석 | `w_stt_bsn_crg` | ccBsn_stt | **A** | `SttBsnCrg` | 하 |  |
| 16 | 매출분석 | 영업일보 | `w_bsn_freeform` | ccBsn_stt | **C** | — | 상 | 자유 양식 일보(인쇄 레이아웃) |
| 17 | 매출분석 | 매장별 분석_본사용 | `w_bsn_mst_shop_term` | ccBussiness | **A** | `BsnMstShopTerm` | 중 | webCC에서 PB 탭3(매장별 시간대 매출)을 뺐음 → 복원 |
| 18 | 매출분석 | 매장별 일자분석 | `w_stt_bsn_mst_shop_day` | ccBsn_stt | **B** | BsnMstShopTerm 탭3 | 중 | 매장별 매출(일) 탭 재사용 검토 |
| 19 | 매출분석 | 매장별 분석 | `w_bsn_mst_shop_term_anls` | ccBussiness | **C** | — | 중 |  |
| 20 | 매출분석 | 마감&실시간 차이 분석 | `w_bsn_gap_analisys` | ccBsn_stt | **C** | — | 중 |  |
| 21 | 영업분석 | 통합 영업 분석 | `w_bsn_all_graph_rtv` | ccBussiness_Etc | **A** | `BsnAllGraphRtv` | 중 | webCC에서 리포트형으로 바뀌었는지 확인 |
| 22 | 영업분석 | 상품 이익률 분석 | `w_bsn_gd_pcost_cret` | ccBussiness_Etc | **C** | — | 중 |  |
| 23 | 영업분석 | 상품 영업 분석 | `w_bsn_gd_mng_rtv` | ccBussiness_Etc | **C** | — | 중 |  |
| 24 | 영업분석 | 육류빌/식사빌 현황 | `w_bsn_mst_custom_bill_rtv` | ccBussiness_Etc | **C** | — | 중 | 신화 전용으로 추정 |
| 25 | 영업분석 | 상품권 사용 현황 | `w_bsn_voucher_rtv` | ccBussiness_Etc | **A** | `BsnVoucherRtv` | 하 |  |
| 26 | 영업분석 | 식권 사용 현황 | `w_bsn_mlt_rtv` | ccBussiness_Etc | **A** | `BsnMltRtv` | 하 |  |
| 27 | 영업분석 | 선불카드 현황 | `w_prepaid_card_rtv` | ccBussiness_Etc | **A** | `PrepaidCardRtv` | 하 |  |
| 28 | 영업분석 | 영수증 이벤트 현황 | `w_bsn_rct_event_rtv` | ccBussiness_Etc | **A** | `BsnRctEventRtv` | 하 |  |
| 29 | 영업분석 | 카카오톡 상품권 현황 | `w_kakao_bsn_crg_rtv` | ccBussiness_Etc | **A** | `KakaoGiftRtv` | 하 |  |
| 30 | 영업분석 | 카카오페이 현황 | `w_kakao_pay_bsn_crg_rtv` | ccBussiness_Etc | **A** | `KakaoBsnCrgRtv` | 하 |  |
| 31 | 영업분석 | 방문객 유형 분석 | `w_customer_style_rtv` | ccBussiness_Etc | **C** | — | 하 |  |
| 32 | 영업분석 | 슈퍼바이저 관리 | `w_sv_visit_entry_rtv` | ccBussiness_Etc | **C** | — | 중 |  |
| 33 | 영업분석 | 레시피 분석 | `w_bsn_goods_bom_rtv` | ccBussiness_Etc | **C** | — | 중 |  |
| 34 | 경영관리 | 매장별 실적분석 | `w_bsn_mst_term_avg_rpt` | ccBussiness_Etc | **C** | — | 중 |  |
| 35 | 경영관리 | 매장별 매입비율 | `w_sorder_bsn_mst_mix_rpt` | ccBussiness_Etc | **C** | — | 중 |  |
| 36 | 경영관리 | 영업 목표 분석 | `w_bsn_target_cret` | ccBussiness_Etc | **C** | — | 중 | 등록 + 분석 |
| 37 | 경영관리 | 수도광열비 분석 | `w_main_expense_rtv` | ccBussiness_Etc | **C** | — | 중 |  |
| 38 | 경영관리 | 인건비 분석 | `w_suser_salary_rtv` | ccsuser_work | **A** | `SuserSalaryRtv` | 중 | webCC 급여 조회 — PB 인건비 분석과 컬럼 대조 |
| 39 | 경영관리 | 시재금 현황 | `w_shop_money_rtv` | ccBussiness_Etc | **C** | — | 하 |  |
| 40 | 경영관리 | 통장거래 현황 | `w_shop_bankbook_rtv` | ccBussiness_Etc | **C** | — | 중 |  |
| 41 | 경영관리 | 카드승인 입금 현황 | `w_card_loan_compare` | ccBussiness_Etc | **C** | — | 중 |  |
| 42 | 경영관리 | 기안 관리 | `w_department_entry_cret` | ccBussiness_Etc | **C** | — | 상 | 기안·결재 흐름 |
| 43 | 경영관리 | 전자계산서 관리 | `w_etax_cret` | ccBussiness_Etc | **C** | — | 상 | 전자계산서 외부 연동 여부 확인 |
| 45 | 경영관리 | UNIERP I/F | `w_if_unierp` | ccBussiness_Etc | **C** | — | 상 | ERP 연동 — 유지 여부 확인(지침 §15) |
| 46 | 경영관리 | DUZON I/F | `w_if_duzon` | ccBussiness_Etc | **C** | — | 상 | ERP 연동 — 유지 여부 확인(지침 §15) |
| 88 | 고객관리 | 가입 고객 분석 | `w_customer_cret_rtv` | ccCustomer | **C** | — | 중 |  |
| 89 | 고객관리 | 구매 내역 분석 | `w_customer_bsn_goods_rtv` | ccCustomer | **C** | — | 중 |  |
| 90 | 고객관리 | 고객 방문 분석 | `w_customer_shop_rtv` | ccCustomer | **B** | `CustomerVisit` | 중 | webCC는 리포트형(KPI·차트)으로 재구성 |
| 91 | 고객관리 | 고객 이벤트 내역 | `w_customer_use_style_rtv` | ccCustomer | **C** | — | 중 |  |
| 92 | 고객관리 | 고객 포인트 소멸 | `w_customer_mng_rtv` | ccCustomer | **B** | `CustomerPoints` | 중 | 소멸 임박 그리드만 겹침 |
| 93 | 고객관리 | 매장 선/미수 현황 | `w_customer_shop_tick_rtv` | ccCustomer | **B** | `CustomerCredit` | 중 | webCC 외상·선불 관리 탭과 범위 비교 |
| 94 | 고객관리 | 고객 선/미수 현황 | `w_customer_tick_rtv` | ccCustomer | **B** | `CustomerCredit` | 중 | 〃 |
| 95 | 고객관리 | 매장 포인트 현황 | `w_customer_shop_pnt_rtv` | ccCustomer | **B** | `CustomerPoints` | 중 | webCC 포인트 관리(리포트형)와 범위 비교 |
| 96 | 고객관리 | 고객 포인트 현황 | `w_customer_pnt_rtv` | ccCustomer | **B** | `CustomerPoints` | 중 | 〃 |
| 97 | 고객관리 | 고객 관리 | `w_customer_cret` | ccCustomer | **A** | `CustomerCret` | 중 |  |
| 98 | 고객관리 | 고객 분류 등록 | `w_customer_minor_cret` | ccCustomer | **A** | `CustomerMinorCret` | 하 |  |
| 99 | 고객관리 | 고객 기본 설정 | `w_customer_base_mng` | ccCustomer | **C** | — | 중 |  |
| 100 | 고객관리 | SMS | `w_sms_cret` | ccCustomer | **A** | `SmsSend` | 중 | 문자 발송 모듈(SUREM) 사용 여부 확인 |
| 101 | 입출금관리 | 일자별 분석 | `w_expense_entry_day` | ccexpense | **C** | — | 중 | webCC는 손익계산서·추이로 재설계 → 참고만 |
| 102 | 입출금관리 | 매장별 입출금 분석 | `w_expense_entry_shop_rtv` | ccexpense | **C** | — | 중 | 〃 |
| 103 | 입출금관리 | 계정/일자별 분석 | `w_expense_entry` | ccexpense | **C** | — | 중 | 〃 |
| 104 | 입출금관리 | 입출금 내역 등록 | `w_expense_entry_cret` | ccexpense | **A** | `ExpenseEntryCret` | 중 | 2026-11-09 PB 그대로 다시 만듦(공급가·부가세 자동 계산만 webCC) — API `/api/expense-entry-pb` |
| 107 | 입출금관리 | 입출금 계정 등록 | `w_expense_cret` | ccexpense | **A** | `ExpenseCret` | 하 |  |
| 108 | 입출금관리 | 입출금 분류 등록 | `w_expense_minor_cret` | ccexpense | **A** | `ExpenseCret` | 하 | 계정 화면 안에 분류 포함 |
| 110 | 근태관리 | 전체 근태현황 | `w_suw_rtv_term_all` | ccsuser_work | **B** | `SuserWorkSum` | 중 | webCC 근태는 모바일 출퇴근 기준으로 재설계 → PB와 같은 SUSER_WORK 테이블인지 확인 |
| 111 | 근태관리 | 직원별 근태조회 | `w_suw_rtv_term` | ccsuser_work | **B** | `SuserWorkRtv` | 중 | 〃 |
| 112 | 근태관리 | 기간별 근태조회 | `w_suw_rtv_day` | ccsuser_work | **B** | `SuserWorkRtv` | 중 | 〃 |
| 113 | 근태관리 | 일용직 근태조회 | `w_suw_expense_cret` | ccsuser_work | **C** | — | 중 | 일용직 |
| 114 | 근태관리 | 일용직 관리 | `w_sua_cret` | ccsuser_work | **C** | — | 중 | 일용직 |
| 115 | 근태관리 | 인건비 관리 | `w_suser_salary_analysis` | ccsuser_work | **B** | `SuserSalaryCret` | 상 | 급여 계산 로직 대조 |
| 116 | 근태관리 | 근태 일정 등록 | `w_suw_cret` | ccsuser_work | **B** | `SuserWorkSchedule` | 중 | 근무표(월간·주간)와 PB 일정 등록 비교 |
| 117 | 근태관리 | 근태 기초정보 등록 | `w_suws_cret` | ccsuser_work | **A** | `SuserWorkSkdCret` | 하 | SUWS_* 컬럼 동일 |
| 140 | 재고관리HQ | 선물세트 재고분석 | `w_hq_goods_bom_giftset_rtv` | cchqstock | **C** | — | 상 | 신화 전용 GOODS_BOM 재고 |
| 141 | 재고관리HQ | 선물세트 재고관리 | `w_hq_goods_bom_giftset_cret` | cchqstock | **C** | — | 상 | 신화 전용 GOODS_BOM 재고 |
| 142 | 상품관리 | 상품 등록 | `w_goods_cret` (분기 확정) | ccgoods | **A** | `GoodsCret` | 중 | 신화 계정 전원 `ccu_rtv_st='F'`(외식형) → `w_goods_cret`만 전환. `w_r_goods_cret`·`w_r_goods_free_cret` 제외 |
| 143 | 상품관리 | 상품명칭 등록 | `w_goods_rename_cret` | ccgoods | **C** | — | 하 |  |
| 144 | 상품관리 | 프린터 상품 등록 | `w_pos_printer_gd_cret` | ccshop | **A** | `PrinterGdCret` | 하 |  |
| 145 | 상품관리 | 상품 분류 등록 | `w_goods_kind_cret` | ccgoods | **A** | `GoodsKindCret` | 중 | `s_goods_st <> 'S'` 분기 제외(신화 브랜드 전원 `'S'`) |
| 146 | 상품관리 | 매장별 상품 현황 | `w_goods_vrf` | ccgoods | **A** | `GoodsVrf` | 하 |  |
| 147 | 상품관리 | POS PLU 구성 | `w_goods_easy_cret_plu` | ccgoods | **B** | `GoodsEasyCret` | 상 | webCC는 `w_goods_easy_cret` 기준, 대상은 `_plu` |
| 148 | 상품관리 | 상품 예약 등록 | `w_goods_rst_cret` | ccgoods | **C** | — | 중 |  |
| 149 | 상품관리 | 상품 추가기능 등록 | `w_goods_add_fct_cret` | ccgoods | **A** | `GoodsAddFctCret` | 중 |  |
| 150 | 상품관리 | 단위 등록 | `w_unit_cret` | ccgoods | **C** | — | 하 |  |
| 151 | 상품관리 | 상품 유형 등록 | `w_goods_pattern_cret` | ccgoods | **C** | — | 하 |  |
| 152 | 매장관리 | 매장 등록 | `w_shop_cret` | ccshop | **A** | `ShopCret` | 중 |  |
| 153 | 매장관리 | 매장 정보 조회 | `w_shop_info_cret` | ccshop | **C** | — | 중 | PB에서 CC1 외에는 "오픈 준비중" → 신화 센터 확인 |
| 154 | 매장관리 | 본사 등록 | `w_hsb_cret` | ccshop | **A** | `HsbCret` | 중 |  |
| 155 | 매장관리 | 매장 유형 등록 | `w_shoppt_cret` | ccshop | **C** | — | 하 |  |
| 156 | 매장관리 | 매장 자산 등록 | `w_shop_asset_cret` | ccshop | **C** | — | 하 |  |
| 157 | 매장관리 | 포스 관리 | `w_pos_cret` | ccshop | **A** | `PosCret` | 중 |  |
| 158 | 매장관리 | 직원 현황 | `w_suser_dtl_rtv` | ccsuser | **C** | — | 하 |  |
| 159 | 매장관리 | 직원 등록 | `w_suser_cret` | ccsuser | **A** | `SuserCret` | 중 |  |
| 160 | 매장관리 | 직원 분류 등록 | `w_suser_minor_cret` | ccsuser | **A** | `SuserMinorCret` | 하 |  |
| 161 | 매장관리 | 슈퍼바이저 관리 | `w_shop_sv_cret` | ccshop | **C** | — | 하 |  |
| 162 | 기본환경관리 | 공통코드 등록 | `w_commoncd_cret` | ccenvmng | **C** | — | 하 |  |
| 163 | 기본환경관리 | 포스 프린터 관리 | `w_pos_printer_cret` | ccshop | **C** | — | 중 | webCC 프린터 설정은 CUBE_ACCDT 기반(다른 테이블) |
| 164 | 기본환경관리 | 시간대 등록 | `w_shop_tm_minor_cret` | ccenvmng | **A** | `ShopTmMinorCret` | 하 |  |
| 165 | 기본환경관리 | VAN 등록 | `w_van_cret` | ccenvmng | **C** | — | 하 |  |
| 166 | 기본환경관리 | 카드사 등록 | `w_card_info_cret` | ccenvmng | **C** | — | 하 |  |
| 167 | 기본환경관리 | 프린터 장치 등록 | `w_printer_cret` | ccperipheral | **C** | — | 하 |  |
| 168 | 기본환경관리 | MSR 장치 등록 | `w_cardreader_cret` | ccperipheral | **C** | — | 하 |  |
| 169 | 기본환경관리 | 화면 디자인 관리 | `w_component_cret` | ccComponent | **C** | — | 상 | webCC `ShopCfgComponentPanel`은 CUBE_ACCDT 기반 — 참고만 |
| 170 | 기본환경관리 | 선불카드 충전유형 등록 | `w_prepaid_card_rate_cret` | ccBussiness_Etc | **A** | `PrepaidCardRateCret` | 하 |  |
| 171 | 기본환경관리 | 영수증 이벤트 관리 | `w_print_form_cret` | ccprintform | **C** | — | 중 |  |
| 172 | 기본환경관리 | 영수증 금액 이벤트(매장) | `w_print_form_amt_cret` | ccprintform | **C** | — | 중 |  |
| 173 | 기본환경관리 | 테이블 분류 등록 | `w_stable_minor_cret` | ccstable | **A** | `StableMinorCret` | 하 |  |
| 174 | 기본환경관리 | 방문객 유형 등록 | `w_customer_style_cret` | ccCustomer | **C** | — | 하 |  |
| 175 | 기본환경관리 | 할인 등록 | `w_discount_cret` | ccdst_vcr | **A** | `DiscountCret` | 중 |  |
| 176 | 기본환경관리 | 할인 분류 등록 | `w_discount_minor_cret` | ccdst_vcr | **A** | `DiscountMinorCret` | 하 |  |
| 177 | 기본환경관리 | 상품권 등록 | `w_voucher_cret` | ccdst_vcr | **A** | `VoucherCret` | 중 |  |
| 178 | 기본환경관리 | 취소원인 등록 | `w_del_pps_cret_new` | ccenvmng | **A** | `DelPpsCret` | 하 |  |
| 179 | 기본환경관리 | 고객통합 | `w_customer_merge_cret` | ccCustomer | **C** | — | 상 | 고객 데이터 병합(변경 범위 큼) |
| 180 | 기본환경관리 | 고객포인트 검증 | `w_customer_pnt_check` | ccCustomer | **C** | — | 중 | PB에서 suserid=CC만 열림 → 유지 여부 확인 |
| 181 | 기본환경관리 | CC 사용자 등록 | `w_cc_user_cret` | ccsuser | **A** | `CcUserCretRtv` | 중 | webCC 메뉴ID `m_env_cret` |
| 182 | 기본환경관리 | CC 사용자 권한 등록 | `w_sct_dp_cret` | ccsuser | **A** | `SctDpCret` | 중 |  |
| 183 | 기본환경관리 | 등록 마감 관리 | `w_bsn_close` | ccshop | **C** | — | 중 |  |
| 184 | 기본환경관리 | 근태 마감 관리 | `w_bsn_close_suw` | ccshop | **C** | — | 하 |  |

### 3-2. 2차 (미사용 67개)

- 사업부가 요청하면 전환한다. 목록은 `docs/ccsfg-menu-scope.md` 참고.
- **메뉴 트리에는 처음부터 넣는다.** `PAGE_MAP`에 없으면 🔒(준비중)으로 보이므로 별도 처리는 필요 없다.
- 수발주·재고 화면은 webCC에 일부 있다(`PrsSorderCret`·`StockRtv`·`StockMoveCret` 등). 전환할 때 A/B 분류를 다시 한다.
- 신화푸드 계정에서 수발주관리·재고관리가 "아예 조회되지 않음" → 권한이 아니라 **본사 설정값(`SORDER_ENV_ST='H'`·`STOCK_ENV_ST='H'`)으로 대메뉴가 꺼진 것**으로 확인(§5).
  - 따라서 2차 67개 중 **수발주관리 23개(No 49~71)·재고관리 16개(No 118~133)는 신화푸드 설정에서는 메뉴에 나오지 않는다.** 본사 설정을 바꾸지 않는 한 전환할 필요가 없다.
  - 실제로 요청이 올 수 있는 2차는 **28개**: 경영관리 3(No 44·47·48), 수발주관리HQ 16(No 72~87), 입출금관리 3(No 105·106·109), 재고관리HQ 6(No 134~139).

### 3-3. PB 분기 화면 (handoff §4)

| 메뉴 | PB 분기 | CCSFG 처리 |
|---|---|---|
| 상품 등록 | `sct_rtv_st='R'`이면 → `s_goods_st='S'`일 때 `w_r_goods_cret`, 아니면 `w_r_goods_free_cret` / 그 외 `w_goods_cret` | 아래 SQL로 SHINHWA 값을 확인하고, 실제로 열리는 화면 하나만 전환 |
| 업체 발주 관리(2차) | `h_id='SHINHWA'`이면 `w_new_trader_goods_hq_cret_ii` | 2차 전환 시 `_ii`만 전환 |
| 매장 정보 조회 | `gs_cc_id <> 'CC1'`이면 "오픈 준비중" 메시지 후 종료 | 신화푸드가 쓰는 센터ID 확인 후 결정 |
| 고객포인트 검증 | `sct.suserid <> 'CC'`이면 "권한이 없습니다" | 관리자 전용으로 유지할지 확인 |

**분기 값의 출처** (`ccsuser.pbl/w_login.srw` 로그인 SQL):

| PB 변수 | DB 값 | 기본값 |
|---|---|---|
| `sct.sct_rtv_st` | `cc_user.ccu_rtv_st` — **사용자(계정)별** 값 | `'F'` |
| `sct.s_goods_st` | `subsidiary.S_GOODS_ST` — 브랜드별 상품관리 유형 | `'S'`(매장) |

- `sct_rtv_st`는 상품 등록 외에도 **여러 화면 안에서 조회 방식을 바꾼다**: `w_bsn_mst_day`, `w_bsn_dtl_day`, `w_bm_bg_bc_bd_day`, `w_bsn_mst_shop_term`, `w_stt_bsn_gd`, `w_bsn_mst_custom_bill_rtv`, `w_goods_add_fct_cret`, `w_goods_kind_cret`(`s_goods_st`), 공용 `uo_goods_all_dddw_rtv`. 신화푸드 계정의 값이 정해지면 **그 분기만 전환**하고 나머지는 뺀다.
- **확인 결과 (2026-10-13)** — SHINHWA·SFGTEST 사용 중 계정(`live_yn='Y'`) 전원 `ccu_rtv_st='F'`(외식형), 브랜드 전원 `S_GOODS_ST='S'`(매장).
  - 상품 등록은 **`w_goods_cret` 하나만** 전환한다. webCC `GoodsCret`(외식형)가 이 화면을 옮긴 것이다.
  - 화면 안의 `sct_rtv_st = 'R'`(유통형) 분기와 `s_goods_st <> 'S'` 분기는 **전환하지 않는다.** 나중에 값이 바뀌면 그때 추가한다.
  - 계정 권한 구분(`ccu_st`)은 본사 H · 브랜드 B · 지사 R · 매장 S · 슈퍼바이저 V가 쓰이고, 관리자 A · 협력사 P · 업로드전용 U는 없다. 권한별로 화면·매장 범위가 달라지므로 화면 검수는 H·R·S 계정으로 나눠서 한다.
  - 신화 브랜드는 사업부 단위다: 일식·한식·중식·카페·돈블랑·관리본부 사업부(SH001~SH006), 올킹(JJ01), 신화 테스트(TEST). SFGTEST는 브랜드 1개(SFGTEST).
- 확인용 SQL (사용자 직접 실행, 조회 전용):

```sql
SELECT h_id, ccu_id, ccu_nm, ccu_st, sct_id, ISNULL(ccu_rtv_st, 'F') AS ccu_rtv_st
  FROM cc_user WITH(NOLOCK)
 WHERE h_id IN ('SHINHWA', 'SFGTEST') AND live_yn = 'Y'
 ORDER BY h_id, ccu_id;

SELECT h_id, s_id, s_nm, ISNULL(S_GOODS_ST, 'S') AS s_goods_st
  FROM subsidiary WITH(NOLOCK)
 WHERE h_id IN ('SHINHWA', 'SFGTEST');
```

## 4. DB

| 항목 | 내용 |
|---|---|
| 서버 | CUBECENTER, **SQL Server 2008 RTM** (Enterprise) |
| 본사코드 | 운영 `SHINHWA` / 개발·테스트 `SFGTEST` |
| 센터ID | 현재 **`CC1`** (2026-10-14 확인). **신규 서버 도입 후 `CCSFG`로 변경 예정** → 그때 `.env`의 `WEBCC_CENTER_IDS`·`WEBCC_CENTER_DB_CONN_STR_<센터ID>` 키 이름과, 코드 안 CC1 고정 분기(PB `gs_cc_id <> 'CC1'` 등)를 함께 점검 |
| 로컬 개발 | `SFGTEST` 데이터로만 개발·검증한다. `SHINHWA`는 조회 확인만 |
| ODBC 드라이버 | **ODBC Driver 17** 권장. 18은 2008을 공식 지원하지 않고 암호화가 기본이라 연결이 실패할 수 있음. webCC `.env`의 연결 문자열 형식을 먼저 확인 |
| 문자 인코딩 | `common_db._db_encoding()`이 **Windows 코드페이지**로 결정(949→cp949, UTF-8 설정→utf-8). webCC의 드라이브 기준(H:=cp949)은 E: 개발 PC에서 한글이 깨져 2026-10-14 변경. `.env WEBCC_DB_ENCODING`으로 강제 가능. 운영 서버 구성 시 그 서버의 코드페이지 확인 |

**SQL Server 2008에서 안 되는 문법은 쓰지 않는다.** webCC 백엔드는 이미 2008에 맞춰 작성되어 있다(`STRING_AGG`·`STRING_SPLIT` 대체 주석 확인).

- 금지: `OFFSET … FETCH`, `STRING_AGG`, `STRING_SPLIT`, `IIF`, `CONCAT`, `FORMAT`, `TRY_CONVERT`, `LAG`/`LEAD`, `SUM() OVER (ORDER BY …)` 누적합, `EOMONTH`, `DATEFROMPARTS`, JSON 함수, `DROP … IF EXISTS`, `CREATE OR ALTER`
- 대체: `ROW_NUMBER()` 페이징, `FOR XML PATH` 문자열 합치기, `CASE`, `+` 연결, `CONVERT(…, 스타일)`, 누적 계산은 Python에서

운영 DB 원칙은 CLAUDE.md 0번을 그대로 따른다. AI는 운영 DB를 변경하지 않으며, 메뉴 등록 같은 DB 작업은 SQL 스크립트(`db_scripts/`)로 만들어 사용자가 직접 실행한다.

### 4-1. 센터 이전 (CC1 → CCSFG)

- 방식(2026-11-19 사용자 정정): **CC1 은 그대로 두고(다른 본사 매장이 계속 씀), 신규 서버 CCSFG 는 `h_id='SHINHWA'` 자료만 옮겨 새로 구축**한다. ~~CC1 CUBECENTER 전체 복제(2026-10-14)~~ 는 폐기.
- **전환일: 2026-12-14 오픈부터 CCSFG 접속** (2026-12-04 사용자 변경 — 처음 확정은 2026-11-19 의 12-07. 그 전까지 웹은 CC1). 신규 DB 서버 = 웹서버와 같은 기계 SERVER247-59(211.172.247.59) SQL Server 포트 1198 — 서버 .env 연결은 `SERVER=127.0.0.1,1198` 권장. 신규 서버에 DB(스키마)를 만든 뒤부터는 CC1 과 테이블 구조가 따로 가므로, DDL 관리에서 두 서버에 같이 적용하려면 `.env WEBCC_DDL_EXTRA_IDS=CCSFG` + `WEBCC_CENTER_DB_CONN_STR_CCSFG` 를 넣는다(전환 뒤 CCSFG 가 WEBCC_CENTER_IDS 에 들어가면 EXTRA 줄은 지워도 됨)
- 전체 복제가 아니므로 **저절로 따라가지 않는 것**을 옮길 때 챙긴다:
  - 본사 칸(H_ID)이 없는 공통 표(VAN·카드사·공통코드 등 전 본사 공용) — 확인 SQL: `SELECT t.name FROM sys.tables t WHERE NOT EXISTS (SELECT 1 FROM sys.columns c WHERE c.object_id = t.object_id AND c.name = 'H_ID') ORDER BY t.name`
  - `SYS_MENU H_ID='CCSFG'` 행(`db_scripts/ccsfg_menu.sql`, 메뉴 행이 없으면 프로그램 내장 메뉴를 쓰므로 필수는 아님)·`SECURITY_DISPLAY`(신화 보안그룹)
  - **옮기는 대상(2026-11-19 사용자 결정): `SHINHWA` + 테스트 본사 `SFGTEST` + `CUBE`** — CUBE 계정(큐브개발용, 일반 CC 사용자, 지금 로그인 시 h_id SHINHWA)도 인증 DB 센터를 CCSFG 로. 저장 확인(§25)은 전환 뒤에도 SFGTEST 로
  - 그 사이 CC1 에 적용한 DDL·인덱스가 신규 서버에도 있는지
- 이전 후 체크리스트
  1. CCSFG 운영 `.env`: `WEBCC_CENTER_IDS=CCSFG`, `WEBCC_CENTER_DB_CONN_STR_CCSFG=<새 서버>` (CC1 항목 제거) + **`WEBCC_CCSFG_CC_ID=CCSFG`**(아이디 CCSFG 의 접속 센터, 비우면 CC1 로 가려 함 — 2026-12-11 점검) · `WEBCC_DDL_EXTRA_IDS` 줄 삭제 → 백엔드 다시 켜기. [DB 상태] › [기록 (10일)] 오른쪽 위가 '● CCSFG 살펴보는 중' 인지 확인
  2. 인증 DB `CCA_USER.CC_ID`가 **SHINHWA·SFGTEST 계정과 CUBE 계정만** `CCSFG`로 바뀌었는지 확인 (로그인 시 센터 결정 — 다른 본사 계정은 CC1 그대로)
  3. 코드 안 `CC1` 고정 분기 점검 (PB 원본 `gs_cc_id <> 'CC1'` → 매장 정보 조회 등, `main.py`의 규칙 계정 센터 매핑)
  4. 새 서버의 Windows 코드페이지 확인 → 한글 인코딩(§4 문자 인코딩)
  5. 이전 후 CC1에 남은 `SYS_MENU H_ID='CCSFG'` 행은 해가 없음. 정리는 선택
  6. **조회 성능 인덱스 `db_scripts/ccsfg_perf_index.sql` (2026-11-12 기준 9개) — 결정(2026-11-12 사용자): 운영 중인 CC1 에는 만들지 않고, 이관 때 새 서버에 복원한 뒤 매장이 새 서버를 쓰기 시작하기 전에 실행한다.** 재실행 안전 · 파일 맨 아래 '확인' SELECT 로 9개 확인. 새 서버가 Standard 판이면 `ONLINE = ON, ` 을 지우고 실행(쓰는 사람이 없을 때라 잠금 문제 없음)
  7. **SQL Server 메모리 상한 다시 정하기** — 2026-11-19 웹서버(SERVER247-59) 응답 멈춤 때 같은 서버의 SQL Server 가 메모리 약 26GB(서버 93%)를 잡고 있어, 사용자가 `max server memory` 를 26624MB 로 제한했다(이관 전이라 20480MB 로 더 낮추기 권장). 이관 뒤 이 서버가 운영 DB 가 되면 '전체 메모리 − 웹 백엔드·Windows 몫(약 6GB)' 으로 다시 정한다: `EXEC sp_configure 'max server memory (MB)', <값>; RECONFIGURE;` (사용자 실행)
  8. **고객 포인트 월 소멸 작업** (SQL Agent `CUSTOMER_POINT_MANAGEMENT` → `SP_CC_CUSTOMER_POINT_MANAGEMENT`, 매월 1일 04:00, 두 서버에 다 있음 — 2026-12-03 조사: 트랜잭션 하나로 두 고객 표를 표 전체 잠금 최대 15분)
     - **신규 서버(1월 1일 전)**: `UPDATE HEADQUARTERS SET CS_PNT_MNG_YN = 'N' WHERE H_ID = 'CC18005' AND CS_PNT_MNG_YN = 'Y'` (CC18005 = 쓰지 않는 매장, 사용자 2026-12-03) → `db_scripts/ccsfg_customer_point_mng_fix.sql` 실행(묶음 커밋·본사별 잔액, 되돌리기 `ccsfg_customer_point_mng_orig.sql`). 손으로 EXEC 하지 않는다(실행일 기준 소멸)
     - **CC1(전환 뒤)**: `UPDATE HEADQUARTERS SET CS_PNT_MNG_YN = 'N' WHERE H_ID = 'SHINHWA' AND CS_PNT_MNG_YN = 'Y'` — 안 하면 옮겨 간 SHINHWA 자료에 매달 소멸이 돌아 CC1 CUSTOMER 표를 15분 잠가 다른 본사 포스까지 멈춤. CC1 의 CC18005 는 2026-12-03 사용자가 'N' 으로 바꿈. 전환 전에 하면 12월 소멸이 빠지므로 반드시 전환 뒤
- CCSFG에서 DB를 바꾸는 작업은 모두 `db_scripts/`에 재실행 안전한 스크립트로 남긴다.

## 5. 메뉴 구성

**결정 (2026-10-13)**

- 메뉴 트리는 `SYS_MENU`에서 읽는다. webCC와 같은 DB를 쓰므로 CCSFG 메뉴는 **별도 템플릿 키 `H_ID='CCSFG', S_ID='ALL'`**(PC)로 등록한다. webCC 메뉴(`'ALL'`)와 서로 영향이 없다. DB 에 이 행이 없으면(신규 DB 서버 등) 프로그램에 넣어 둔 같은 메뉴(`backend/menu_bundle.py`, `docs/tools/gen_menu_bundle.py` 로 생성)를 쓴다 — PB 처럼 CC·CCSFG 는 어느 DB 에서도 전체 메뉴(2026-11-05).
  - 코드: `menu_db.menu_template_h_id()` 한 곳(.env `WEBCC_MENU_H_ID`, 기본 `CCSFG`)을 메뉴 트리(`menu_router.py`)와 권한 등록(`sct_dp_cret_db.py`)이 같이 쓴다.
  - DB: **`db_scripts/ccsfg_menu.sql`** — PB `m_main_menu.srm`에서 자동 추출. 대메뉴 13개 + 소메뉴 184개(1차 117 + 2차 67). 사용자 직접 실행.
- **MENU_ID = PB 메뉴 객체명 그대로**(`m_54`, `m_인건비관리` 등).
  - 이유: PB는 보안그룹별 숨김 메뉴를 `SECURITY_DISPLAY.SCTD_MENU_NM`에 **PB 메뉴 객체명**으로 저장한다(`uo_menu.sru`). 같은 이름을 쓰면 신화푸드가 PB에서 설정해 둔 권한을 **옮기지 않고 그대로** 쓴다.
  - webCC에서 가져온 화면(A)은 `PAGE_MAP`에 webCC 키로 등록돼 있으므로, 이름이 다른 10개는 `frontend/src/ccsfgMenuMap.js`(`CCSFG_MENU_ALIAS`)로 잇는다. **새로 만드는 화면은 `PAGE_MAP`에 PB 메뉴ID로 바로 등록**한다.
- 메뉴 이름·순서·구분선(`menu_group`)은 PB 그대로. 제외 메뉴(본사 공지사항, 출고 등록, 수불 현황, 테이블 등록, A4 프린터 설정, 수동 업데이트, 화면 디자인 임시 등록)와 About은 넣지 않는다.
- 화면이 없는 메뉴는 🔒(준비중)으로 보인다.

**권한(SECURITY_DISPLAY) 규약 — PB 기준**

| 값 | 뜻 |
|---|---|
| 행 없음 | 메뉴 보임 |
| `live_yn='Y'` | 메뉴 숨김 (PB `w_sct_dp_cret` 저장, `uo_menu` 조회) |
| `sctd_file_save_yn='N'` | 엑셀·파일 저장 막음 (`wf_check_permission`, 화면 윈도우명 `w_`→`m_`로 조회). 웹: `fileSavePerm.js`·`/api/menu/file-save` 가 메뉴ID 와 화면 윈도우 키(`menu_bundle.FILE_SAVE_KEYS`) 둘 다 확인 (2026-11-05) |

- webCC 권한 등록 화면은 숨김을 반대(`live_yn='N'`)로 저장하고 있었다. webCC 메뉴 트리(`menu_db`)는 PB와 같이 `'Y'`를 숨김으로 읽으므로 **둘이 어긋나 있었다**(엑셀만 막은 메뉴가 트리에서 사라짐). CCSFG에서는 PB 규약으로 고쳤다. **webCC에도 같은 문제가 있으므로 알린다.**
- 파일 저장 권한 키는 `m_` + 화면 윈도우명(예: `m_bsn_mst_day`)이라 메뉴ID(`m_54`)와 다를 수 있다. 엑셀 막기를 화면에 적용할 때 이 키로 조회한다(화면 전환 단계에서 처리).

**대메뉴 자동 비활성화 — PB `uo_menu.wf_add_lv1`** (권한과 별개, 본사 설정값으로 결정)

| 대메뉴 | 숨김 조건 (`Headquarters` 값) |
|---|---|
| 수발주관리HQ | `SORDER_ENV_ST`가 `H`·`T`가 아니면 |
| 수발주관리 | `SORDER_ENV_ST`가 `S`·`B`·`T`가 아니면 |
| 재고관리HQ | (`SORDER_ENV_ST<>'T'`이고) `STOCK_ENV_ST<>'H'`이면 — 관리자(`ccu_st='A'`) 제외 |
| 재고관리 | (`SORDER_ENV_ST<>'T'`이고) `STOCK_ENV_ST='H'`이면 — 관리자 제외 |

- **확인 (2026-10-13)**: SHINHWA·SFGTEST 모두 `SORDER_ENV_ST='H'`, `STOCK_ENV_ST='H'` → **수발주관리·재고관리 숨김, 수발주관리HQ·재고관리HQ 보임**. 신화푸드 회신("수발주관리, 재고관리는 아예 조회가 되지 않음")과 일치한다. 권한 문제가 아니다.
- CCSFG 메뉴 트리에 같은 규칙을 넣었다: `menu_db._env_hidden_tops()` (관리자 `ccu_st='A'` 예외도 PB와 동일).

```sql
SELECT h_id, ISNULL(SORDER_ENV_ST, 'B') AS sorder_env_st, ISNULL(STOCK_ENV_ST, 'N') AS stock_env_st
  FROM Headquarters WITH(NOLOCK)
 WHERE h_id IN ('SHINHWA', 'SFGTEST');
```

## 6. 디자인 (SFG C.I.)

**확정 (2026-10-13)** — 시안 `docs/design/ccsfg-design-v2.html`
- **로그인 = B안**: 왼쪽 CI 다크 그린 바탕에 금색 가는 선(떠오르는 해·빛줄기·뻗어 나가는 줄기·능선 — 사업 번창과 확장), 홈페이지 소개 문구("고객과 함께 성장하는 기업")와 세 사업 영역(외식 서비스 / 호텔·연회 / 제조·유통). 오른쪽은 메뉴판식 이중 테두리 로그인 카드.
- **메인·세부 = B 테마**: 깊은 녹색은 상단 띠·주요 버튼·선택 표시에만, 작업 영역은 아이보리·흰색으로 밝게. 금색(`#C9B48A`) 가는 선, 나눔명조 제목, 카드·KPI 이중 테두리.
- 글꼴은 홈페이지와 같게 본문 나눔스퀘어, 제목 나눔명조(gosfg.co.kr CSS 확인). 아래 토큰의 Pretendard 대신 적용.
- 미정: 공식 로고 파일, 비밀번호 저장 체크박스 제외 여부(B안은 제외), 브랜드명 표시 유지 여부.


- 출처: https://gosfg.co.kr/ci — 공식 컬러 RGB(24,66,33) · RGB(165,160,153) · Black
- **브랜드 색은 틀에만 쓴다**: 사이드바, 주요 버튼(조회), 선택 메뉴, 활성 탭. 그리드·데이터 영역은 중립색을 유지한다.
- 금액·수량 열은 오른쪽 정렬 + `tabular-nums`. webCC `index.css`가 이미 전역에 적용하고 있다.

| 토큰 | 값 | 용도 |
|---|---|---|
| `--sfg-primary` | `#184221` | 사이드바 바탕, 조회 버튼, 강조선 |
| `--sfg-primary-hover` | `#10301A` | 버튼 hover |
| `--sfg-primary-soft` | `#E8EFE9` | 그리드 선택 행, 활성 탭 |
| `--sfg-gray` | `#A5A099` | 보조 버튼, 아이콘 |
| `--sfg-bg` | `#F7F6F4` | 바탕 |
| `--sfg-border` | `#DCD9D4` | 테두리 |
| `--sfg-text` | `#1A1A1A` | 본문 |
| `--sfg-danger` | `#B42318` | 취소·마이너스 금액 |
| `--sfg-font` | `'Pretendard', 'Malgun Gothic', sans-serif` | 글꼴 |

**적용 방식.** 토큰과 덮어쓰기 규칙을 `frontend/src/sfg-theme.css` 한 파일에 모으고, webCC의 `mdi.css`·`page-common.css`는 고치지 않는다. 그래야 webCC CSS 수정 사항을 파일 단위로 비교해서 그대로 가져올 수 있다.

- 로고 원본(SVG/AI)과 지정 글꼴은 신화푸드에 요청한 상태다. 받으면 사이드바 로고와 `--sfg-font`에 반영한다.
- Pretendard는 webCC `mdi.css`에서 Google Fonts로 불러오는데, Pretendard는 Google Fonts에 없어서 실제로는 시스템 글꼴로 표시된다. 로컬 웹폰트 파일로 넣을지는 글꼴 회신을 받은 뒤 정한다.

## 7. 개발 순서

| 단계 | 내용 | 산출물 |
|---|---|---|
| 0. 환경 | `.env` 준비, venv·`npm install`, 로컬 기동, 명칭 변경(`/webcc/` → `/ccsfg/`, 세션 쿠키 등), 저장소 원격 정리 | 로컬에서 로그인·메뉴까지 동작 |
| 1. 틀 | SFG 디자인 토큰, CCSFG 메뉴 템플릿(`SYS_MENU`), 로고 | `sfg-theme.css`, `db_scripts/ccsfg_menu.sql` |
| 2. 매출분석 A (13개) | PB와 대조·보정. 신화푸드가 가장 많이 쓰는 영역부터 | 대조 체크리스트 + 수정 |
| 3. 나머지 A (34개) | 영업분석·고객·입출금·근태·상품·매장·기본환경 순 | 〃 |
| 4. B (14개) | 근태·고객 포인트/선미수·기간 대비·PLU | 재전환 화면 |
| 5. C 하·중 (47개) | 대메뉴 단위로 묶어서 전환 | 신규 화면 |
| 6. C 상 (9개) | 영업일보, 기안, 전자계산서, ERP I/F 2종, 선물세트 2종, 화면 디자인 관리, 고객통합 | 신규 화면 + 연동 확인 |
| 7. 검수 | 신화푸드 사용자 테스트(SFGTEST) → 운영 반영 | |

각 화면은 **PB 화면과 같은 조건으로 조회한 결과가 일치하는지** 확인한 뒤 완료로 본다.

## 8. 확인 필요 사항

| # | 항목 | 누구에게 | 막히는 단계 |
|---|---|---|---|
| 1 | ~~로컬용 `backend/.env`~~ → **완료**(2026-10-14, webCC .env 복사 후 CCSFG용 수정) | — | — |
| 2 | 센터ID → **CC1** 확인(신규 서버 후 CCSFG). `SFGTEST` 로그인 계정 | 내부 | 0 |
| 3 | ~~PB 원본 export~~ → **확보**: `C:\CUBE\CUBE-C-SFG\export` (§2-1) | — | — |
| 4 | ~~상품 등록·화면 내 분기값~~ → **확인 완료** (§3-3 확인 결과) | — | — |
| 5 | ~~수발주·재고 메뉴 비활성 원인~~ → **확인 완료**: 본사 설정값 H/H (§5) | — | — |
| 6 | ERP I/F(UNIERP·DUZON)·전자계산서 유지 여부와 연동 방식 | 신화푸드 | 6 |
| 7 | 로고 원본, 지정 글꼴 | 신화푸드 | 1 |
| 8 | 운영 서버 도메인·SSL 인증서 (웹서버는 **Nginx 확정**, §9-1) — 다음 주 구성 | 내부 | 7 |

## 9-1. 운영 웹서버 (신규 서버)

**결정 (2026-10-14)**: webCC와 같은 **Nginx**(Windows) + FastAPI(uvicorn, 8000번) 구성. webCC와 별도 서버.

| 항목 | 내용 |
|---|---|
| Nginx 설정 초안 | `docs/deploy/nginx-ccsfg.conf` — webCC 운영 `nginx.conf`(저장소의 `mobile-frontend/nginx.conf`)에서 webCC 블록만 추려 CCSFG 전용으로. 홈페이지(PHP)·81번 기존 서비스·모바일 블록 제외 |
| 주소 | `https://<도메인>/ccsfg/` (도메인 루트는 `/ccsfg/`로 이동), API `/api` → `127.0.0.1:8000` |
| 추가한 것 | gzip, 빌드 파일 캐시, `proxy_read_timeout 150s`(DB 쿼리 타임아웃 120초보다 길게) |
| 미정 (★) | 도메인, SSL 인증서 경로, 배포 폴더(초안 `D:/CCSFG/frontend/dist`) |
| 선행 작업 | ~~vite base `/webcc/` → `/ccsfg/`~~ **완료**(2026-10-14) |
| 백엔드 서비스 | webCC는 `D:\webcc\backend\python-service.exe`(서비스 래퍼)로 uvicorn을 서비스 등록 → 같은 방식으로 CCSFG 서비스 등록 |
| 배포 스크립트 | 저장소의 `backend/deploy_backend.ps1`·`.bat`, `frontend/deploy_frontend.bat`은 **webCC 운영 서버 대상**이라 실행 첫 줄에서 **차단**해 둠(2026-10-14). 신규 서버 정보가 정해지면 CCSFG용으로 다시 작성 — 서버 비밀번호는 스크립트에 넣지 않는다 |
| `.env` | 운영 서버용을 따로 작성 (§4-1 체크리스트, `backend/.env.example`) |
| 실서버 구축 (2026-11-09) | 웹서버 SERVER247-59(Windows Server 2022, 211.172.247.59) 구축 완료, **DB 이관은 2026-12 초 — 그 전엔 CC1 사용**. 설치 순서 `docs/deploy/서버_설치_순서.md`, 환경 점검 `docs/tools/server_env_check.ps1`, 배포 묶음 `docs/tools/make_release.ps1`, 서버 스크립트 `docs/deploy/server/`(setup_backend.ps1·run_backend.bat·nginx-ccsfg-locations.conf). 백엔드 8100 번(8000 은 다른 python 사용 중), 기존 Nginx `C:\WebServer
ginx` 80 번에 location 추가 |

## 9. 저장소 운영

- **현재 `origin`이 webCC GitHub(`cubetech2014/webCC`)를 가리킨다.** 이대로 push하면 webCC 저장소에 올라간다. CCSFG 저장소를 만들기 전까지 push하지 않는다.
  - 권장: `git remote rename origin webcc` → CCSFG 저장소 생성 후 `git remote add origin <CCSFG 주소>`
- `CLAUDE.md`·`update_list.md`는 webCC 내용 그대로다. CCSFG 작업 이력은 이 저장소의 `update_list.md`에 이어서 적고, `CLAUDE.md`는 0단계 명칭 변경 때 CCSFG용으로 고친다(서버 환경, 이력 파일 경로, `/ccsfg/`).
- webCC 수정 사항을 가져올 때는 `E:\PROJECTS\webCC`와 파일 단위로 비교한다. 공통 부품(`DataGrid`·`PageToolbar`·`fetchUtils` 등)을 CCSFG에서 고쳐야 하면 webCC에도 같은 문제가 있는지 알린다.
