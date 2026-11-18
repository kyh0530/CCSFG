# CCSFG 미개발 메뉴 목록 (개발 백로그)

> 기준: `docs/ccsfg-spec.md` §3-1 대조표(1차 117개), `docs/ccsfg-compare-bsn.md`. 작성 2026-10-14.
> 상태: ☐ 미착수 · ◐ 진행 중 · ☑ 완료(PB 대조·화면 확인까지). 화면을 만들면 이 표의 상태와 `Mdi.jsx` `PAGE_MAP`(PB 메뉴ID)을 같이 갱신한다.

## 요약

| 구분 | 개수 | 뜻 |
|---|---|---|
| C 신규 전환 | 56 | webCC에 없음 → PB SRW/SRD로 새로 만듦 |
| B 참고 재전환 | 14 | webCC에 관련 화면은 있으나 PB와 다름 → PB 기준으로 다시 만듦 |
| **미개발 합계** | **70** | 메뉴에서 🔒(준비중) 또는 webCC 화면이 열리는 상태 |
| A 가져옴(보정 필요) | 47 | 메뉴에서 열림. PB와 컬럼·탭 차이 보정 — 매출분석 13개 대조 완료(아래 2장) |

**개발 순서**: 메뉴 순서(매출분석 → … → 기본환경관리)대로, 같은 대메뉴 안에서는 난이도 하 → 중 → 상. 상(9개)은 연동·로직 확인이 필요해 대메뉴 마지막에 둔다.

## 1. 미개발 메뉴 (B + C)

### 매출분석 (7)

| 상태 | No | 메뉴 | PB 화면 | PBL | 구분 | 난이도 | 참고 webCC / 비고 |
|---|---|---|---|---|---|---|---|
| ◐ | 13 | 봉사료 분석 | `w_bsn_svc_crg_term_rtv` | ccBussiness | C | 중 | **개발 완료·사용자 확인 대기** (`BsnSvcCrgTermRtv.jsx`, `/api/bsn-svc-crg`). PB 분석 결과 탭 3개(분석·양식 인쇄 3종·지급 등록 CRUD)라 하→중 |
| ◐ | 6 | 기간 대비 분석 | `w_bsn_mst_term_analysis` | ccBussiness | B | 중 | **개발 완료·사용자 확인 대기** (BsnMstTermAnalysis.jsx, `/api/bsn-mst-term-analysis`, 주간·월간·연간 3탭, 연간 3번째 줄 제목 PB '전월' → '전전년'(자료는 2년 전)) |
| ◐ | 10 | 테이블 매출분석 | `w_bsn_mst_stbmr` | ccBussiness | C | 중 | **개발 완료·사용자 확인 대기** (BsnMstStbmr.jsx, `/api/bsn-mst-stbmr`, 탭 3개(PB 숨김 탭4 제외)) |
| ◐ | 18 | 매장별 일자분석 | `w_stt_bsn_mst_shop_day` | ccBsn_stt | B | 중 | **개발 완료·사용자 확인 대기** (SttBsnMstShopDay.jsx, `/api/stt-bsn-mst-shop-day`, PB crosstab 그대로 신규 — 보이는 탭 '일자별' 1개, 결제·할인 탭 PB 숨김) |
| ◐ | 19 | 매장별 분석 | `w_bsn_mst_shop_term_anls` | ccBussiness | C | 중 | **개발 완료·사용자 확인 대기** (BsnMstShopTermAnls.jsx, `/api/bsn-mst-shop-term-anls`, 교차표·KOR/JPN, 매장 계정 차단) |
| ◐ | 20 | 마감&실시간 차이 분석 | `w_bsn_gap_analisys` | ccBsn_stt | C | 중 | **개발 완료·사용자 확인 대기** (BsnGapAnalisys.jsx, `/api/bsn-gap-analisys`) |
| ◐ | 16 | 영업일보 | `w_bsn_freeform` | ccBsn_stt | C | 상 | **개발 완료·사용자 확인 대기** (BsnFreeform.jsx, `/api/bsn-freeform`, PB 양식 엔진 `pbdw`(SRD 그대로 그리기) 신규. 양식 탭1 6종·탭2 5종(+PTM), SH 세부 내역 16종, 시재·특이사항 입력·저장(마감 확인), 마감(f_bsn_close), 인쇄·엑셀, 도레 정보 입력. SHINHWA 계정 PB 화면과 대조 필요) |

### 영업분석 (6)

| 상태 | No | 메뉴 | PB 화면 | PBL | 구분 | 난이도 | 참고 webCC / 비고 |
|---|---|---|---|---|---|---|---|
| ◐ | 31 | 방문객 유형 분석 | `w_customer_style_rtv` | ccBussiness_Etc | C | 하 | **개발 완료·사용자 확인 대기** (CustomerStyleRtv.jsx, `/api/customer-style`, PB 그리드 2탭 PbGrid, 매장 CASE→IN Seek) |
| ◐ | 22 | 상품 이익률 분석 | `w_bsn_gd_pcost_cret` | ccBussiness_Etc | C | 중 | **완료·확인 대기** (BsnGdPcostCret.jsx, `/api/bsn-gd-pcost` — 조회 3탭 + 상품원가 저장·매출정산·선택 상품정산·레시피 상품정산, 2026-10-23) |
| ◐ | 23 | 상품 영업 분석 | `w_bsn_gd_mng_rtv` | ccBussiness_Etc | C | 중 | **개발 완료·사용자 확인 대기** (BsnGdMngRtv.jsx, `/api/bsn-gd-mng`, PbGrid. PB 품명 상관 하위 쿼리(분류 수×2회) → 3회 조회로 결과 동일하게 분해, 1등 동률 시 상품 ID 순) |
| ◐ | 24 | 육류빌/식사빌 현황 | `w_bsn_mst_custom_bill_rtv` | ccBussiness_Etc | C | 중 | **개발 완료·사용자 확인 대기** (BsnMstCustomBillRtv.jsx, `/api/bsn-custom-bill`, PbGrid, 매장 CASE→IN Seek, 슈퍼바이저 담당 매장 `supervisor_shop_filter`. PB 두 번 클릭 영수증 상세는 DW 에 bsn_no 없어 미동작 → 미이식) |
| ◐ | 32 | 슈퍼바이저 관리 | `w_sv_visit_entry_rtv` | ccBussiness_Etc | C | 중 | **개발 완료·사용자 확인 대기** (SvVisitEntryRtv.jsx, `/api/sv-visit`, PbGrid + 이름 필터('!' 제외), 브랜드 선택 안 하면 본사 전 매장, 숨김 탭 '구매 상품 분석' 제외. SUSER_SV_VISIT_ENTRY PK (H_ID, SV_DT, SHOP_ID, SV_NO) Seek) |
| ◐ | 33 | 레시피 분석 | `w_bsn_goods_bom_rtv` | ccBussiness_Etc | C | 중 | **개발 완료·사용자 확인 대기** (BsnGoodsBomRtv.jsx, `/api/goods-bom`, PbGrid 그룹 머리줄, 품목명 검색 탭1. PB 분류 선택칸 미동작 → 미이식. **PB SQL 바로잡음(2026-10-16 사용자 결정)**: 판매·구매 먼저 합계(곱해짐 제거), 탭1 상품·레시피를 레시피 기준 매장에서(0건 해결), 원가 = 구매 평균 단가 없으면 재료 원가로 통일(0 나누기 제거), 탭2 구매를 고른 매장에서 — `bsn_goods_bom_rtv_db.py` OVERRIDE_SQL, 결과가 PB 와 다름) |

### 경영관리 (11)

| 상태 | No | 메뉴 | PB 화면 | PBL | 구분 | 난이도 | 참고 webCC / 비고 |
|---|---|---|---|---|---|---|---|
| ◐ | 39 | 시재금 현황 | `w_shop_money_rtv` | ccBussiness_Etc | C | 하 | **조회 3탭·시재금 보유액 저장 완료·확인 대기** (ShopMoneyRtv.jsx, `/api/shop-money`). 저장 = S-26~ (2026-10-23) |
| ◐ | 34 | 매장별 실적분석 | `w_bsn_mst_term_avg_rpt` | ccBussiness_Etc | C | 중 | **실적보고·인건비/구매비 등록 완료·확인 대기** (BsnMstTermAvgRpt.jsx·BsnInfoReg.jsx, `/api/bsn-term-avg-rpt`). S-19~S-21 |
| ◐ | 35 | 매장별 매입비율 | `w_sorder_bsn_mst_mix_rpt` | ccBussiness_Etc | C | 중 | **개발 완료·사용자 확인 대기** (SorderBsnMstMix.jsx, `/api/sorder-mix`, PB 교차표 서버 펼침 → DataGrid, 하위 조회 매장 조건 추가로 Seek, 0 나누기 → 빈칸. 숨긴 탭 3개·ue_save(숨긴 탭용) 미이식) |
| ◐ | 36 | 영업 목표 분석 | `w_bsn_target_cret` | ccBussiness_Etc | C | 중 | **목표 조회·소모품 분석·목표 등록 완료·확인 대기** (BsnTargetCret.jsx·BsnTargetReg.jsx, `/api/bsn-target`). 목표 등록 S-15~S-18 |
| ◐ | 37 | 수도광열비 분석 | `w_main_expense_rtv` | ccBussiness_Etc | C | 중 | **현황·매장별 통합 조회·수도광열비 등록 완료·확인 대기** (MainExpenseRtv.jsx·MainExpenseReg.jsx, `/api/main-expense`). 등록 = S-22~ (2026-10-23). 순번: PB 음수 규칙 유지 — webCC 입출금 등록(expense_entry_cret_db, 9001부터)과 채번 방식이 달라 공통화 보류(사용자 판단) |
| ◐ | 40 | 통장거래 현황 | `w_shop_bankbook_rtv` | ccBussiness_Etc | C | 중 | **조회 2탭 + 거래 고치기·매장별 통장 등록·계정분류 창 완료·확인 대기** (ShopBankbookRtv.jsx·BankbookMinorPop.jsx, `/api/shop-bankbook`). 저장 = S-28~ (2026-10-23). 인덱스 IX_BANK_ENTRY_ANUM_DT 실행 요청 |
| ◐ | 41 | 카드승인 입금 현황 | `w_card_loan_compare` | ccBussiness_Etc | C | 중 | **일자별 비교 내역 완료·확인 대기** (CardLoanCompare.jsx, `/api/card-loan`). 카드사 입금 = ERP 연결 서버 SH_KRP — CC1 에서 7303 오류(연결 서버 점검 필요, 사용자 결정: PB 그대로) |
| ◐ | 42 | 기안 관리 | `w_department_entry_cret` | ccBussiness_Etc | C | 상 | **1단계(조회·기안 분석)·2단계(기안 요청, S-98)·3단계(기안 확정, S-99) 완료(2026-11-06) · 4단계 고정비 등록(S-102~104)·5단계 조회 탭 계산서/증빙/송금리스트·인쇄·일괄 다운로드·첨부(S-105) 완료(2026-11-10)** (DepartmentEntryCret.jsx, `/api/department-entry`). 기안 요청·확정 탭 줄의 첨부파일·계산서번호도 같이 완료. 남음: 없음(사용자 확인 대기) |
| ◐ | 43 | 전자계산서 관리 | `w_etax_cret` | ccBussiness_Etc | C | 상 | **완료·확인 대기** (EtaxCret.jsx, `/api/etax-cret` — 매칭 등록(매칭정산·저장)·계산서 등록(엑셀등록·저장·삭제), S-114~117, 2026-11-16). 외부 연동 없음(홈택스 자료는 엑셀로 올림) |
| ◐ | 45 | UNIERP I/F | `w_if_unierp` | ccBussiness_Etc | C | 상 | **완료·확인 대기** (IfErpRtv.jsx·IfUnierpRtv.jsx, `/api/if-erp/list` — PB 조회 3탭, 2026-11-16). ERP 연동 유지(2026-10-21 사용자 결정) |
| ◐ | 46 | DUZON I/F | `w_if_duzon` | ccBussiness_Etc | C | 상 | **완료·확인 대기** (IfErpRtv.jsx·IfDuzonRtv.jsx, `/api/if-erp/list` — PB 조회 2탭, 2026-11-16). ERP 연동 유지(2026-10-21 사용자 결정) |

### 고객관리 (10)

| 상태 | No | 메뉴 | PB 화면 | PBL | 구분 | 난이도 | 참고 webCC / 비고 |
|---|---|---|---|---|---|---|---|
| ◐ | 88 | 가입 고객 분석 | `w_customer_cret_rtv` | ccCustomer | C | 중 | **개발 완료·사용자 확인 대기** (CustomerCretRtv.jsx, `/api/customer-cret-rtv`, PbGrid 2탭. 보이는 칸만 응답(주민·계좌·주소 제외)+mask_customer, 원본 보기 권한자만, 매장 계정 매장 고정. CUSTOMER 인덱스 (H_ID, CS_ID) 뿐 → (H_ID, CS_BSN_FM_DT) 추가 권장) |
| ◐ | 89 | 구매 내역 분석 | `w_customer_bsn_goods_rtv` | ccCustomer | C | 중 | **개발 완료·사용자 확인 대기** (CustomerBsnGoodsRtv.jsx, `/api/customer-bsn-goods`, 고객 목록 서버 검색(fetch_customer_list 재사용)·가림, PbGrid 그룹 꼬리줄 추가) |
| ◐ | 90 | 고객 방문 분석 | `w_customer_shop_rtv` | ccCustomer | B→C | 중 | **개발 완료·사용자 확인 대기** (CustomerShopRtv.jsx, `/api/customer-shop`, PB 그대로 4탭 PbGrid — webCC CustomerVisit 대신(사용자 결정, docs/ccsfg-compare-customer.md), 개인정보 가림, 엑셀 dpte_admin 만) |
| ◐ | 91 | 고객 이벤트 내역 | `w_customer_use_style_rtv` | ccCustomer | C | 중 | **개발 완료·사용자 확인 대기** (CustomerUseStyleRtv.jsx, `/api/customer-use-style`, PbGrid, 보이는 칸만 + 이름·전화 가림, 숨긴 탭 2개 미이식) |
| ◐ | 92 | 고객 포인트 소멸 | `w_customer_mng_rtv` | ccCustomer | B→C | 중 | **개발 완료·사용자 확인 대기** (CustomerMngRtv.jsx, `/api/customer-mng`, PB 그대로 PbGrid — webCC CustomerPoints 대신, 거르기는 서버에서 원래 값으로 후 가림) |
| ◐ | 93 | 매장 선/미수 현황 | `w_customer_shop_tick_rtv` | ccCustomer | B→C | 중 | **개발 완료·사용자 확인 대기** (CustomerShopTickRtv.jsx, `/api/customer-shop-tick`, PB 그대로 5탭 — webCC CustomerCredit 대신, [내역보기] 팝업, 월별 교차표 서버 펼침) |
| ◐ | 94 | 고객 선/미수 현황 | `w_customer_tick_rtv` | ccCustomer | B→C | 중 | **개발 완료·사용자 확인 대기** (CustomerTickRtv.jsx → 공통 CustomerPickRtv, `/api/customer-tick`·`/api/customer-pick`, PB 그대로 2탭) |
| ◐ | 95 | 매장 포인트 현황 | `w_customer_shop_pnt_rtv` | ccCustomer | B→C | 중 | **개발 완료·사용자 확인 대기** (CustomerShopPntRtv.jsx, `/api/customer-shop-pnt`, PB 그대로 4탭, 탭4 카드 수 하위 쿼리 매장 조건 추가(결과 동일)·브랜드별 나눔) |
| ◐ | 96 | 고객 포인트 현황 | `w_customer_pnt_rtv` | ccCustomer | B→C | 중 | **개발 완료·사용자 확인 대기** (CustomerPntRtv.jsx → 공통 CustomerPickRtv, `/api/customer-pnt`·`/api/customer-pick`, 고객ID 검색·전체/가입/탈퇴) |
| ◐ | 99 | 고객 기본 설정 | `w_customer_base_mng` | ccCustomer | C | 중 | **개발 완료·확인 대기** (CustomerBaseMng.jsx, `/api/customer-base-mng`, 포인트 원인 CRUD — S-38~, 2026-10-26) |

### 입출금관리 (3)

| 상태 | No | 메뉴 | PB 화면 | PBL | 구분 | 난이도 | 참고 webCC / 비고 |
|---|---|---|---|---|---|---|---|
| ◐ | 101 | 일자별 분석 | `w_expense_entry_day` | ccexpense | C | 중 | **개발 완료·사용자 확인 대기** (ExpenseEntryDayRtv.jsx → 공통 ExpenseEntryRtv, `/api/expense-entry-rtv`, PbGrid, 일용직 전화·주민번호 꼴 가림) |
| ◐ | 102 | 매장별 입출금 분석 | `w_expense_entry_shop_rtv` | ccexpense | C | 중 | **완료·확인 대기** (ExpenseEntryShopRtv.jsx, `/api/expense-entry-rtv/shop` — 1단계 조회 5탭·예금주 파일·내역 인쇄(2026-10-26), 2단계 전표생성 S-112·세부 내역 저장·통장매칭 정산 S-113(2026-11-16)) |
| ◐ | 103 | 계정/일자별 분석 | `w_expense_entry` | ccexpense | C | 중 | **개발 완료·사용자 확인 대기** (ExpenseEntryIdRtv.jsx → 공통 ExpenseEntryRtv, 2탭, PB 대로 삭제 내역 포함 — 확인 필요) |

### 근태관리 (7)

| 상태 | No | 메뉴 | PB 화면 | PBL | 구분 | 난이도 | 참고 webCC / 비고 |
|---|---|---|---|---|---|---|---|
| ◐ | 110 | 전체 근태현황 | `w_suw_rtv_term_all` | ccsuser_work | B→A | 중 | **webCC 화면 연결·사용자 확인 대기** (사용자 결정 2026-10-21, ccsfgMenuMap → m_suser_work_sum(직원별 출퇴근 조회), 범위 확인 추가) |
| ◐ | 111 | 직원별 근태조회 | `w_suw_rtv_term` | ccsuser_work | B→A | 중 | **webCC 화면 연결·사용자 확인 대기** (사용자 결정 2026-10-21, ccsfgMenuMap → m_suser_work_rtv(근무일지 조회/수정), 범위 확인 추가) |
| ◐ | 112 | 기간별 근태조회 | `w_suw_rtv_day` | ccsuser_work | B→A | 중 | **webCC 화면 연결·사용자 확인 대기** (사용자 결정 2026-10-21, ccsfgMenuMap → m_suser_work_rtv(근무일지 조회/수정), 범위 확인 추가) |
| ◐ | 113 | 일용직 근태조회 | `w_suw_expense_cret` | ccsuser_work | C | 중 | **개발 완료·확인 대기** (SuwExpenseRtv.jsx, `/api/expense-entry-rtv/suw-day`, 조회 전용, 2026-10-26) |
| ◐ | 114 | 일용직 관리 | `w_sua_cret` | ccsuser_work | C | **상** | **완료·확인 대기** (SuaCret.jsx, `/api/sua-cret` — 1단계 조회 7탭 + 일용직 등록 저장 S-41~43, 2단계 명단 추가·출금·이체 저장·입금 정산·엑셀 다운로드·업로드·근태 자료 수신 S-44~, 2026-10-26). 근태 자료 수신은 SP 실행 권한 확인 필요 |
| ◐ | 116 | 근태 일정 등록 | `w_suw_cret` | ccsuser_work | B | **상** | **완료·확인 대기** (SuwCret.jsx, `/api/suw-cret` — 1단계 조회 4탭 + 일자별 저장 S-51~54, 2단계 월별 코드·메모·근무표 생성·삭제·근태 자료 수신·ERP 전송 S-55~, 2026-10-27). webCC SuserWorkSchedule(근무표)와는 표·규칙이 달라 새 화면. ERP 연결 서버(SH_DUZON) 응답·SP 권한 확인 필요 |
| ◐ | 115 | 인건비 관리 | `w_suser_salary_analysis` | ccsuser_work | B | 상 | **완료·확인 대기** (SuserSalaryAnalysis.jsx, `/api/suser-salary-analysis` — 1단계 조회 3탭 + 인건비 제외 직원 S-58~59 (2026-10-27), 2단계 인건비 등록 고치기·엑셀 S-60~61 (2026-10-28)). PB '추가 비용 내역' 탭은 PB 에서 꺼져 있어 제외 |

### 재고관리HQ (2)

| 상태 | No | 메뉴 | PB 화면 | PBL | 구분 | 난이도 | 참고 webCC / 비고 |
|---|---|---|---|---|---|---|---|
| ◐ | 140 | 선물세트 재고분석 | `w_hq_goods_bom_giftset_rtv` | cchqstock | C | 상 | **완료·확인 대기** (GiftsetStockRtv.jsx, `/api/giftset-stock`, 조회 전용 3탭, 2026-10-28). 판매수량 SQL FORCE ORDER(BSN_GD Seek) |
| ◐ | 141 | 선물세트 재고관리 | `w_hq_goods_bom_giftset_cret` | cchqstock | C | 상 | **완료·확인 대기** (GiftsetStockCret.jsx, `/api/giftset-cret` — 선물세트 저장·대표 품목 연결 S-62~63, 2026-10-28) |

### 상품관리 (5)

| 상태 | No | 메뉴 | PB 화면 | PBL | 구분 | 난이도 | 참고 webCC / 비고 |
|---|---|---|---|---|---|---|---|
| ◐ | 143 | 상품명칭 등록 | `w_goods_rename_cret` | ccgoods | C | 하 | **완료·확인 대기** (GoodsRenameCret.jsx, `/api/goods-rename` — 화면 수정·엑셀 업로드 S-64~65, 2026-10-28) |
| ◐ | 150 | 단위 등록 | `w_unit_cret` | ccgoods | C | 하 | **완료·확인 대기** (UnitCret.jsx, `/api/unit-cret` — S-66, 2026-10-28) |
| ◐ | 151 | 상품 유형 등록 | `w_goods_pattern_cret` | ccgoods | C | 하 | **완료·확인 대기** (GoodsPatternCret.jsx → 공통 CodeTableCret.jsx, `/api/goods-pattern` — S-67, 2026-10-28) |
| ◐ | 148 | 상품 예약 등록 | `w_goods_rst_cret` | ccgoods | C | 중 | **완료·확인 대기** (GoodsRstCret.jsx, `/api/goods-rst` — 1단계 예약 상품 저장·예약 취소 S-68~69, 2단계 엑셀 예약 만들기·복원 S-70~71, 2026-10-28). 복원 SP 실행 권한 확인 필요 |
| ◐ | 147 | POS PLU 구성 | `w_goods_easy_cret_plu` | ccgoods | B | 상 | **연결·확인 대기** (별칭 `m_posplu구성` → GoodsEasyCret, _plu 기능 대조 완료 + 공백상품 자동 생성 S-72, 2026-10-29) |

### 매장관리 (5)

| 상태 | No | 메뉴 | PB 화면 | PBL | 구분 | 난이도 | 참고 webCC / 비고 |
|---|---|---|---|---|---|---|---|
| ◐ | 155 | 매장 유형 등록 | `w_shoppt_cret` | ccshop | C | 하 | **완료·확인 대기** (ShopptCret.jsx → 공통 CodeTableCret.jsx, `/api/shoppt-cret` — S-73, 2026-10-29) |
| ◐ | 156 | 매장 자산 등록 | `w_shop_asset_cret` | ccshop | C | 하 | **완료·확인 대기** (ShopAssetCret.jsx, `/api/shop-asset` — S-74~75, 2026-10-29) |
| ◐ | 158 | 직원 현황 | `w_suser_dtl_rtv` | ccsuser | C | 하 | **완료·확인 대기** (SuserDtlRtv.jsx, `/api/suser-dtl` — 직원 내역 조회 + 직원 권한설정 저장 S-111, 2026-11-13) |
| ◐ | 161 | 슈퍼바이저 관리 | `w_shop_sv_cret` | ccshop | C | 하 | **완료·확인 대기** (ShopSvCret.jsx, `/api/shop-sv` — S-76~77, 2026-10-29) |
| ◐ | 153 | 매장 정보 조회 | `w_shop_info_cret` | ccshop | C | 중 | **완료·확인 대기** (ShopInfoRtv.jsx, `/api/shop-info` — FTP 첨부 문서, S-78, 2026-11-04) |

### 기본환경관리 (14)

| 상태 | No | 메뉴 | PB 화면 | PBL | 구분 | 난이도 | 참고 webCC / 비고 |
|---|---|---|---|---|---|---|---|
| ◐ | 162 | 공통코드 등록 | `w_commoncd_cret` | ccenvmng | C | 하 | **완료·확인 대기** (CommoncdCret.jsx, `/api/commoncd` — S-79~80, 2026-11-04) |
| ◐ | 165 | VAN 등록 | `w_van_cret` | ccenvmng | C | 하 | **완료·확인 대기** (VanCret.jsx, `/api/sys-master/van` — S-81, 2026-11-04) |
| ◐ | 166 | 카드사 등록 | `w_card_info_cret` | ccenvmng | C | 하 | **완료·확인 대기** (CardInfoCret.jsx, `/api/sys-master/card` — S-82, 2026-11-04) |
| ◐ | 167 | 프린터 장치 등록 | `w_printer_cret` | ccperipheral | C | 하 | **완료·확인 대기 (2026-11-18, 본사 공용 — 사용자 결정, S-119)** (PrinterCret.jsx, `/api/sys-master/printer`). 이전: 보류(2026-11-04) — 운영 DB PRINTER 는 H_ID·S_ID·SHOP_ID 키·NOT NULL·기본값 없음, PB 양식에 이 칸이 없어 PB 저장 불가 구조·0행. 웹은 POS 공용 마스터(프린터 기종)가 있음 |
| ◐ | 168 | MSR 장치 등록 | `w_cardreader_cret` | ccperipheral | C | 하 | **완료·확인 대기 (2026-11-18, S-120)** (CardreaderCret.jsx, `/api/sys-master/cardreader`). 이전: 보류(2026-11-04) — CARDREADER 도 #167 과 같은 구조(본사·매장 키 없이 저장 불가)·0행 |
| ◐ | 174 | 방문객 유형 등록 | `w_customer_style_cret` | ccCustomer | C | 하 | **완료·확인 대기** (CustomerStyleCret.jsx, `/api/customer-style-cret` — S-83, 2026-11-04) |
| ◐ | 184 | 근태 마감 관리 | `w_bsn_close_suw` | ccshop | C | 하 | **완료·확인 대기** (BsnCloseSuw.jsx, `/api/bsn-close-suw` — S-84~85, 2026-11-05) |
| ◐ | 163 | 포스 프린터 관리 | `w_pos_printer_cret` | ccshop | C | 중 | **완료·확인 대기** (PosPrinterCret.jsx, `/api/pos-printer-cret` — 센터 POS_PRINTER, S-86, 2026-11-05) |
| ◐ | 171 | 영수증 이벤트 관리 | `w_print_form_cret` | ccprintform | C | 중 | **완료·확인 대기** (PrintFormEventCret.jsx, `/api/print-form-event` — S-87, 2026-11-05) |
| ◐ | 172 | 영수증 금액 이벤트(매장) | `w_print_form_amt_cret` | ccprintform | C | 중 | **완료·확인 대기** (PrintFormAmtCret.jsx, `/api/print-form-amt` — S-88~89, 2026-11-05) |
| ◐ | 180 | 고객포인트 검증 | `w_customer_pnt_check` | ccCustomer | C | 중 | **완료·확인 대기** (CustomerPntCheck.jsx, `/api/customer-pnt-check` — CC·CCSFG 주인 계정 전용, S-93, 2026-11-05) |
| ◐ | 183 | 등록 마감 관리 | `w_bsn_close` | ccshop | C | 중 | **완료·확인 대기** (BsnClose.jsx, `/api/bsn-close` — S-90~92, 2026-11-05). [수동 전송](w_shop_trans, 신화 ERP SP)은 #45·#46 과 함께 보류. 성능 메모: 발주 미수 [마감]의 매장 정산 합계 SORDER_DEPOSIT_SETTLE HALF-SEEK(본사 키, PB 같은 조건·비용 작음) |
| ◐ | 169 | 화면 디자인 관리 | `w_component_cret` | ccComponent | C | 상 | **연결 완료** — 센터 DB 에 COMPONENT 표 없음(PB 화면은 POS 로컬용) → 매장 POS 설정 › 화면 버튼(ShopCfgCret initialGroup COMPONENT)으로 엶 (ComponentCret.jsx, S-95, 2026-11-05) |
| ◐ | 179 | 고객통합 | `w_customer_merge_cret` | ccCustomer | C | 상 | **완료·확인 대기** (CustomerMergeCret.jsx, `/api/customer-merge` — 미리보기→실행, CC·CCSFG 주인 계정 전용, S-94, 2026-11-05). 성능 메모: 후보 조회가 본사 고객을 전화번호 식으로 거름(PB 동일) |

## 2. A(가져옴) 중 보정 필요 — 매출분석 대조 결과

`docs/ccsfg-compare-bsn.md` 기준. 나머지 대메뉴의 A 34개는 해당 대메뉴 개발 때 같은 방식으로 대조한다.

| 상태 | No | 메뉴 | 보정 내용 |
|---|---|---|---|
| ◐ | 1 | 일 매출 현황 | **보정 완료·확인 대기** (2026-10-23 PB 66칸·합계 규칙) |
| ◐ | 2 | 일 매출 상세 현황 | **보정 완료·확인 대기** (2026-10-26 PB 칸 15개 — 상품 11·결제 3·할인 1) |
| ◐ | 5 | 상품 분석 | **보정 완료·확인 대기** (2026-10-26 ABC·일자별 분류 분석 탭, 상품 정보 칸, 시간대 상품명 기준 PB 로. '본사/매장 등록 상품' 라디오는 PB 에서 효과 없음 → 미이식) |
| ◐ | 12 | 할인 분석 | **보정 완료·확인 대기** (2026-10-21 분류별 할인 분석 탭, 사번·POS·봉사료, 결제 금액·후불 칸 버그 수정) |
| ◐ | 15 | 결제 분석 | **보정 완료·확인 대기** (2026-10-26 현금영수증 조회 탭(식별번호 가림), 일별 분석 포인트 칸, 탭 이름 PB) |
| ◐ | 17 | 매장별 분석_본사용 | **보정 완료·확인 대기** (2026-10-26 매장별 시간대 매출 탭 복원) |
| ◐ | 4·8·11 | 마감 매출 분석·기간별 분석·취소 분석 | **보정 완료·확인 대기** (2026-10-21 전송 일시 / 월별 봉사료 / 취소 상세 칸) |

## 3. 공통 과제 (화면 틀·공통 부품)

| 상태 | 과제 | 내용 |
|---|---|---|
| ◐ | A 분류(webCC 화면) PB 대조 | **① 7개 완료(2026-11-13) · ② 탭·체크 이름 PB 로(2026-11-13)** · 1차 판정(2026-11-10) — `docs/ccsfg-compare-a.md`(도구 `docs/tools/pb_compare_a.py`). 다시 만들 것 7개(순서): ~~인건비 분석~~(2026-11-10 완료) · ~~근태 기초정보 등록~~(2026-11-12 완료, S-107) · ~~시간대 등록~~(2026-11-12 완료, S-108) · ~~SMS~~(2026-11-12 완료 — 환경등록·즐겨찾기 문자, S-109) · ~~카카오페이 현황~~(2026-11-12 완료 — 주문취소·봉사료 양식은 PB 에서도 숨긴 탭) · ~~상품 추가기능 등록~~(2026-11-12 완료 — 조리·옵션 탭은 PB 숨긴 탭) · ~~포스 관리~~(2026-11-13 완료 — PB 칸 + 나머지 접어 두기). 나머지는 칸·버튼 살펴보기 |
| ☑ | 매장별 상품 현황 전체 비교형 보기 | 2026-11-13 완료 — 상품 히스토리 조회 PB 기본 '전체 비교형'(교차표) 추가 (웹은 리스트형만 있었음) |
| ☑ | A 대조 ② 조회 표 PB 양식 전환 | `docs/ccsfg-compare-a2.md` — ~~상품권 사용 현황~~(2026-11-13 완료), ~~식권 사용 현황~~(2026-11-13 완료), ~~선불카드 현황~~(2026-11-13 칸 PB 맞춤 — webCC 기능 있어 PbGrid 전환 안 함), ~~카카오톡 상품권 현황~~(2026-11-13 칸 PB 맞춤), ~~CC 사용자 권한 화면 보안 탭~~(2026-11-13 완료, S-110): 칸 구성이 PB 와 달라 PbGrid 로 |
| ◐ | 첨부파일 공용 창 넓히기 | PB w_if_ftp_cret 을 쓰는 화면 중 웹에 있는 기안 관리(DEPARTMENT_ENTRY)·일용직 관리(SUSER_ARBEIT, 기능관리자만·첨부 수에 따라 live_yn)·매장 등록(SHOP)·매장별 입출금 분석(EXPENSE_ENTRY) 에 붙이기 — `if_ftp_db.KINDS` 에 종류 한 줄 + 화면에 `IfFtpDialog` (2026-11-09 입출금 내역 등록, 2026-11-10 기안 관리 DEPARTMENT_FIXED·DEPARTMENT_ENTRY·매장 등록 SHOP·일용직 SUSER_ARBEIT·SUSER_WORK·매장별 입출금 분석 EXPENSE_ENTRY 완료 — S-106) |
| ☑ | 엑셀 날짜 변환 공용화 | **2026-11-13 완료** — excelImport.excelDate / excelDateStrict (화면별 차이 때문에 둘). 원래 내용: 같은 `excelDate`(엑셀 일자 → YYYY-MM-DD)가 BsnInfoReg·CustomerCret·GiftCouponCret·MainExpenseReg·PrepaidCardRtv·SttBsnMst 에 각각 복사돼 있음 → 그 화면을 고칠 때 `frontend/src/excelImport.js` 로 합친다 (2026-11-06 기안 요청 개발 중 확인) |
| ◐ | 보안그룹별 파일(엑셀) 저장 차단 | **완료·확인 대기 (2026-11-05, S-96)** — `fileSavePerm.js` + `/api/menu/file-save`, 계정·화면·메인 3단계. 남은 일 없음 — 2026-11-13 CC 사용자 권한 등록 '메인화면 파일저장'·CC 사용자 등록 '파일 저장 권한' 칸 추가. 원래 내용: | PB 는 `SECURITY_DISPLAY.sctd_file_save_yn='N'` 이면 화면의 파일 저장을 막는다(`wf_check_permission`, 키 = `m` + 화면 윈도우명). 웹 DataGrid 의 [엑셀 전환]에는 아직 없음 → 공통 부품에 적용 필요 (2026-10-14 매뉴얼 작성 중 확인) |
| ☐ | 성능: STT_SVC_CRG 인덱스 | 봉사료 지급 등록 조회가 기본 키(AUTO_PK)만 있는 STT_SVC_CRG 를 전체 훑음(PB 동일). 인덱스 (H_ID, S_ID, SHOP_ID, SSC_MM) 추가 권장 — DDL 이라 사용자 실행 (2026-10-14 실행 계획 확인) |

## 확인·결정 필요 (2026-10-16)
- **저장 화면이라 S-01~S-11 결과 대기 (§25)**: #41 카드승인 입금 현황(등록 DW·ue_save), #22. (#34·#37·#39·#40 저장은 2026-10-23 개발 — S-15~ 확인 대기)
- **고객 개인정보 권한 함수 중복**: `master_data/customer_cret_router.py`(_can_unmask·_scope_shop_user — 매장 고정 S·U)와 `crm/_crm_common.py`(can_unmask·scope_shop_user — 매장 고정 S 만)가 따로 있음. 가입 고객 분석은 고객관리 쪽을 사용. 합칠지·U 를 고정할지 사용자 결정 필요(§4 '차이는 임의로 통일하지 말고 질문').
