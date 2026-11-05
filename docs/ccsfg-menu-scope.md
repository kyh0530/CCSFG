# CCSFG 메뉴 전환 범위

출처: 신화푸드 디지털혁신팀 회신 (2026-10-13), 원본 `m_main_menu.srm` 기준.
회신 파일: `E:\_개발업무\신화\CCSFG\신화푸드_CubeCenter_메뉴사용조사_20261013.xlsx` — 2026-10-13 이 문서와 184행 대조 결과 대메뉴·메뉴명·사용여부·화면ID 모두 일치(비고 칸은 모두 비어 있음).

- 1차 전환: **사용 117개**
- 2차(요청 시): **미사용 67개** — 사업부 요청이 있으면 전환해야 하므로 메뉴 트리는 전체 구조로 설계
- 수발주관리·수발주관리HQ·재고관리는 신화푸드 계정에서 "아예 조회가 되지 않음" → 권한(CC 사용자 권한 등록)으로 막힌 것으로 추정, 확인 필요

## 1차 전환 대상 (사용)

| No | 대메뉴 | 메뉴명 | PB 화면ID |
|---|---|---|---|
| 1 | 매출분석 | 일 매출 현황 | `w_bsn_mst_day` |
| 2 | 매출분석 | 일 매출 상세 현황 | `w_bsn_dtl_day` |
| 3 | 매출분석 | 일 매출 통합 현황 | `w_bm_bg_bc_bd_day` |
| 4 | 매출분석 | 마감 매출 분석 | `w_stt_bsn_mst` |
| 5 | 매출분석 | 상품 분석 | `w_stt_bsn_gd` |
| 6 | 매출분석 | 기간 대비 분석 | `w_bsn_mst_term_analysis` |
| 7 | 매출분석 | 월별 분석(달력) | `w_bsn_mst_month` |
| 8 | 매출분석 | 기간별 분석 | `w_bsn_mst_term` |
| 9 | 매출분석 | 시간대별 분석 | `w_stt_bsn_tm` |
| 10 | 매출분석 | 테이블 매출분석 | `w_bsn_mst_stbmr` |
| 11 | 매출분석 | 취소 분석 | `w_bsn_ccl_term_analysis` |
| 12 | 매출분석 | 할인 분석 | `w_bsn_dst_term` |
| 13 | 매출분석 | 봉사료 분석 | `w_bsn_svc_crg_term_rtv` |
| 14 | 매출분석 | 카드사별 분석 | `w_stt_bsn_crg_card` |
| 15 | 매출분석 | 결제 분석 | `w_stt_bsn_crg` |
| 16 | 매출분석 | 영업일보 | `w_bsn_freeform` |
| 17 | 매출분석 | 매장별 분석_본사용 | `w_bsn_mst_shop_term` |
| 18 | 매출분석 | 매장별 일자분석 | `w_stt_bsn_mst_shop_day` |
| 19 | 매출분석 | 매장별 분석 | `w_bsn_mst_shop_term_anls` |
| 20 | 매출분석 | 마감&실시간 차이 분석 | `w_bsn_gap_analisys` |
| 21 | 영업분석 | 통합 영업 분석 | `w_bsn_all_graph_rtv` |
| 22 | 영업분석 | 상품 이익률 분석 | `w_bsn_gd_pcost_cret` |
| 23 | 영업분석 | 상품 영업 분석 | `w_bsn_gd_mng_rtv` |
| 24 | 영업분석 | 육류빌/식사빌 현황 | `w_bsn_mst_custom_bill_rtv` |
| 25 | 영업분석 | 상품권 사용 현황 | `w_bsn_voucher_rtv` |
| 26 | 영업분석 | 식권 사용 현황 | `w_bsn_mlt_rtv` |
| 27 | 영업분석 | 선불카드 현황 | `w_prepaid_card_rtv` |
| 28 | 영업분석 | 영수증 이벤트 현황 | `w_bsn_rct_event_rtv` |
| 29 | 영업분석 | 카카오톡 상품권 현황 | `w_kakao_bsn_crg_rtv` |
| 30 | 영업분석 | 카카오페이 현황 | `w_kakao_pay_bsn_crg_rtv` |
| 31 | 영업분석 | 방문객 유형 분석 | `w_customer_style_rtv` |
| 32 | 영업분석 | 슈퍼바이저 관리 | `w_sv_visit_entry_rtv` |
| 33 | 영업분석 | 레시피 분석 | `w_bsn_goods_bom_rtv` |
| 34 | 경영관리 | 매장별 실적분석 | `w_bsn_mst_term_avg_rpt` |
| 35 | 경영관리 | 매장별 매입비율 | `w_sorder_bsn_mst_mix_rpt` |
| 36 | 경영관리 | 영업 목표 분석 | `w_bsn_target_cret` |
| 37 | 경영관리 | 수도광열비 분석 | `w_main_expense_rtv` |
| 38 | 경영관리 | 인건비 분석 | `w_suser_salary_rtv` |
| 39 | 경영관리 | 시재금 현황 | `w_shop_money_rtv` |
| 40 | 경영관리 | 통장거래 현황 | `w_shop_bankbook_rtv` |
| 41 | 경영관리 | 카드승인 입금 현황 | `w_card_loan_compare` |
| 42 | 경영관리 | 기안 관리 | `w_department_entry_cret` |
| 43 | 경영관리 | 전자계산서 관리 | `w_etax_cret` |
| 45 | 경영관리 | UNIERP I/F | `w_if_unierp` |
| 46 | 경영관리 | DUZON I/F | `w_if_duzon` |
| 88 | 고객관리 | 가입 고객 분석 | `w_customer_cret_rtv` |
| 89 | 고객관리 | 구매 내역 분석 | `w_customer_bsn_goods_rtv` |
| 90 | 고객관리 | 고객 방문 분석 | `w_customer_shop_rtv` |
| 91 | 고객관리 | 고객 이벤트 내역 | `w_customer_use_style_rtv` |
| 92 | 고객관리 | 고객 포인트 소멸 | `w_customer_mng_rtv` |
| 93 | 고객관리 | 매장 선/미수 현황 | `w_customer_shop_tick_rtv` |
| 94 | 고객관리 | 고객 선/미수 현황 | `w_customer_tick_rtv` |
| 95 | 고객관리 | 매장 포인트 현황 | `w_customer_shop_pnt_rtv` |
| 96 | 고객관리 | 고객 포인트 현황 | `w_customer_pnt_rtv` |
| 97 | 고객관리 | 고객 관리 | `w_customer_cret` |
| 98 | 고객관리 | 고객 분류 등록 | `w_customer_minor_cret` |
| 99 | 고객관리 | 고객 기본 설정 | `w_customer_base_mng` |
| 100 | 고객관리 | SMS | `w_sms_cret` |
| 101 | 입출금관리 | 일자별 분석 | `w_expense_entry_day` |
| 102 | 입출금관리 | 매장별 입출금 분석 | `w_expense_entry_shop_rtv` |
| 103 | 입출금관리 | 계정/일자별 분석 | `w_expense_entry` |
| 104 | 입출금관리 | 입출금 내역 등록 | `w_expense_entry_cret` |
| 107 | 입출금관리 | 입출금 계정 등록 | `w_expense_cret` |
| 108 | 입출금관리 | 입출금 분류 등록 | `w_expense_minor_cret` |
| 110 | 근태관리 | 전체 근태현황 | `w_suw_rtv_term_all` |
| 111 | 근태관리 | 직원별 근태조회 | `w_suw_rtv_term` |
| 112 | 근태관리 | 기간별 근태조회 | `w_suw_rtv_day` |
| 113 | 근태관리 | 일용직 근태조회 | `w_suw_expense_cret` |
| 114 | 근태관리 | 일용직 관리 | `w_sua_cret` |
| 115 | 근태관리 | 인건비 관리 | `w_suser_salary_analysis` |
| 116 | 근태관리 | 근태 일정 등록 | `w_suw_cret` |
| 117 | 근태관리 | 근태 기초정보 등록 | `w_suws_cret` |
| 140 | 재고관리HQ | 선물세트 재고분석 | `w_hq_goods_bom_giftset_rtv` |
| 141 | 재고관리HQ | 선물세트 재고관리 | `w_hq_goods_bom_giftset_cret` |
| 142 | 상품관리 | 상품 등록 | `w_r_goods_cret, w_r_goods_free_cret, w_goods_cret` |
| 143 | 상품관리 | 상품명칭 등록 | `w_goods_rename_cret` |
| 144 | 상품관리 | 프린터 상품 등록 | `w_pos_printer_gd_cret` |
| 145 | 상품관리 | 상품 분류 등록 | `w_goods_kind_cret` |
| 146 | 상품관리 | 매장별 상품 현황 | `w_goods_vrf` |
| 147 | 상품관리 | POS PLU 구성 | `w_goods_easy_cret_plu` |
| 148 | 상품관리 | 상품 예약 등록 | `w_goods_rst_cret` |
| 149 | 상품관리 | 상품 추가기능 등록 | `w_goods_add_fct_cret` |
| 150 | 상품관리 | 단위 등록 | `w_unit_cret` |
| 151 | 상품관리 | 상품 유형 등록 | `w_goods_pattern_cret` |
| 152 | 매장관리 | 매장 등록 | `w_shop_cret` |
| 153 | 매장관리 | 매장 정보 조회 | `w_shop_info_cret` |
| 154 | 매장관리 | 본사 등록 | `w_hsb_cret` |
| 155 | 매장관리 | 매장 유형 등록 | `w_shoppt_cret` |
| 156 | 매장관리 | 매장 자산 등록 | `w_shop_asset_cret` |
| 157 | 매장관리 | 포스 관리 | `w_pos_cret` |
| 158 | 매장관리 | 직원 현황 | `w_suser_dtl_rtv` |
| 159 | 매장관리 | 직원 등록 | `w_suser_cret` |
| 160 | 매장관리 | 직원 분류 등록 | `w_suser_minor_cret` |
| 161 | 매장관리 | 슈퍼바이저 관리 | `w_shop_sv_cret` |
| 162 | 기본환경관리 | 공통코드 등록 | `w_commoncd_cret` |
| 163 | 기본환경관리 | 포스 프린터 관리 | `w_pos_printer_cret` |
| 164 | 기본환경관리 | 시간대 등록 | `w_shop_tm_minor_cret` |
| 165 | 기본환경관리 | VAN 등록 | `w_van_cret` |
| 166 | 기본환경관리 | 카드사 등록 | `w_card_info_cret` |
| 167 | 기본환경관리 | 프린터 장치 등록 | `w_printer_cret` |
| 168 | 기본환경관리 | MSR 장치 등록 | `w_cardreader_cret` |
| 169 | 기본환경관리 | 화면 디자인 관리 | `w_component_cret` |
| 170 | 기본환경관리 | 선불카드 충전유형 등록 | `w_prepaid_card_rate_cret` |
| 171 | 기본환경관리 | 영수증 이벤트 관리 | `w_print_form_cret` |
| 172 | 기본환경관리 | 영수증 금액 이벤트(매장) | `w_print_form_amt_cret` |
| 173 | 기본환경관리 | 테이블 분류 등록 | `w_stable_minor_cret` |
| 174 | 기본환경관리 | 방문객 유형 등록 | `w_customer_style_cret` |
| 175 | 기본환경관리 | 할인 등록 | `w_discount_cret` |
| 176 | 기본환경관리 | 할인 분류 등록 | `w_discount_minor_cret` |
| 177 | 기본환경관리 | 상품권 등록 | `w_voucher_cret` |
| 178 | 기본환경관리 | 취소원인 등록 | `w_del_pps_cret_new` |
| 179 | 기본환경관리 | 고객통합 | `w_customer_merge_cret` |
| 180 | 기본환경관리 | 고객포인트 검증 | `w_customer_pnt_check` |
| 181 | 기본환경관리 | CC 사용자 등록 | `w_cc_user_cret` |
| 182 | 기본환경관리 | CC 사용자 권한 등록 | `w_sct_dp_cret` |
| 183 | 기본환경관리 | 등록 마감 관리 | `w_bsn_close` |
| 184 | 기본환경관리 | 근태 마감 관리 | `w_bsn_close_suw` |

## 2차 후보 (미사용)

| No | 대메뉴 | 메뉴명 | PB 화면ID |
|---|---|---|---|
| 44 | 경영관리 | 매장 임대차 관리 | `w_shop_lease_cret` |
| 47 | 경영관리 | ECOUNT I/F | `w_new_trader_goods_hq_cret_iii` |
| 48 | 경영관리 | 본사 추가 정보 | `w_hq_add_info_cret` |
| 49 | 수발주관리 | 발주 등록 | `w_new_sorder_odr_cret, w_new_sorder_rtn_cret` |
| 50 | 수발주관리 | 수주 등록 | `w_new_sorder_rcv_cret` |
| 51 | 수발주관리 | 매장 입고 등록 | `w_new_sorder_si_cret` |
| 52 | 수발주관리 | 무발주 구매 등록 | `w_new_prs_sorder_cret` |
| 53 | 수발주관리 | 물류박스 관리 | `w_pbox_cret` |
| 54 | 수발주관리 | 업체별 내역 | `w_new_sorder_trd_rtv` |
| 55 | 수발주관리 | 매장별 내역 | `w_new_sorder_shop_rtv` |
| 56 | 수발주관리 | 일별 세부 내역 | `w_new_sorder_day_dtl_rtv` |
| 57 | 수발주관리 | 품목별 내역 | `w_new_sorder_goods_rtv` |
| 58 | 수발주관리 | 품목 입고 분석 | `w_new_sorder_goods_si_rtv` |
| 59 | 수발주관리 | 품목 단가 추이 | `w_new_trader_goods_progress_rtv` |
| 60 | 수발주관리 | 수금 등록 | `w_sorder_deposit_cret` |
| 61 | 수발주관리 | 수금 현황 | `w_sorder_deposit_rtv` |
| 62 | 수발주관리 | 미수금 내역 | `w_sorder_deposit_rtv_shop` |
| 63 | 수발주관리 | 업체별 미수금 마감 | `w_sorder_deposit_settle` |
| 64 | 수발주관리 | 월별 분석 | `w_sorder_deposit_rtv_shop_month` |
| 65 | 수발주관리 | 발주 품목 등록 | `w_new_trader_goods_cret` |
| 66 | 수발주관리 | 규격 / 단위 등록 | `w_unit_all_cret` |
| 67 | 수발주관리 | 택배사 등록 | `w_parcel_servive_cret` |
| 68 | 수발주관리 | 구매업체 등록 | `w_trader_cret` |
| 69 | 수발주관리 | 업체 발주 관리 | `w_new_trader_goods_hq_cret_ii, w_new_trader_goods_hq_cret` |
| 70 | 수발주관리 | 수발주 환경설정 | `w_sorder_env_cret` |
| 71 | 수발주관리 | 매장별 환경설정 | `w_sorder_env_shop_cret` |
| 72 | 수발주관리HQ | 발주 등록 | `w_hq_sorder_odr_cret, w_new_sorder_rtn_cret` |
| 73 | 수발주관리HQ | 수주 등록 | `w_hq_sorder_rcv_cret` |
| 74 | 수발주관리HQ | 발주 입고 등록 | `w_hq_sorder_si_cret` |
| 75 | 수발주관리HQ | 무발주 입고 등록 | `w_hq_prs_sorder_cret` |
| 76 | 수발주관리HQ | 업체별 입고 등록 | `w_hq_trader_sorder_si_cret` |
| 77 | 수발주관리HQ | 업체별 내역 | `w_hq_sorder_trd_rtv` |
| 78 | 수발주관리HQ | 매장별 내역 | `w_hq_sorder_shop_rtv` |
| 79 | 수발주관리HQ | 일별 세부 내역 | `w_hq_sorder_day_dtl_rtv` |
| 80 | 수발주관리HQ | 품목별 내역 | `w_hq_sorder_goods_rtv` |
| 81 | 수발주관리HQ | 품목 입고 분석 | `w_trd_sorder_goods_si_rtv` |
| 82 | 수발주관리HQ | 품목 단가 추이 | `w_trd_goods_progress_rtv` |
| 83 | 수발주관리HQ | 수금 현황 | `w_sorder_deposit_rtv` |
| 84 | 수발주관리HQ | 업체별 미수금 마감 | `w_hq_sorder_deposit_settle` |
| 85 | 수발주관리HQ | 월별 분석 | `w_sorder_deposit_rtv_shop_month` |
| 86 | 수발주관리HQ | 발주 품목 등록 | `w_hq_goods_cret` |
| 87 | 수발주관리HQ | 업체별 환경설정 | `w_hq_sorder_env_cret` |
| 105 | 입출금관리 | 수선 내역 등록 | `w_repair_entry_cret` |
| 106 | 입출금관리 | 구매 요청 등록 | `w_so_goods_pre_cret` |
| 109 | 입출금관리 | 수선 계정 등록 | `w_repair_goods_cret` |
| 118 | 재고관리 | 재고 조회 | `w_stock_cret` |
| 119 | 재고관리 | 일별 실사 입력 | `w_stock_day_rtv` |
| 120 | 재고관리 | 기간별 재고 분석 | `w_stock_term_rtv` |
| 121 | 재고관리 | 점간 이동 등록 | `w_stock_move_cret` |
| 122 | 재고관리 | 재고조정/폐기 등록 | `w_stock_adjust_entry_cret` |
| 123 | 재고관리 | 재고조정 원인등록 | `w_stock_adjust_id_cret` |
| 124 | 재고관리 | 월재고 실사 입력 | `w_sbt_cret` |
| 125 | 재고관리 | 월재고 실사 조회 | `w_stock_book_term_rtv` |
| 126 | 재고관리 | 재고 품목 관리 | `w_sgoods_cret` |
| 127 | 재고관리 | 레시피 품목 관리 | `w_bom_cret` |
| 128 | 재고관리 | 매장 구매 조회 | `w_purchase_rtv` |
| 129 | 재고관리 | 생산 품목 등록 | `w_stock_pdt_cret` |
| 130 | 재고관리 | 수수료 마감 / 조회 | `w_goods_cms_stt_cret` |
| 131 | 재고관리 | 상품 수수료 등록 | `w_goods_cms_cret` |
| 132 | 재고관리 | 규격 / 단위 등록 | `w_unit_all_cret` |
| 133 | 재고관리 | 구매업체 등록 | `w_trader_cret` |
| 134 | 재고관리HQ | 재고 현황 | `w_hq_stock_book_rtv` |
| 135 | 재고관리HQ | 재고 분석 | `w_hq_stock_book_analisys` |
| 136 | 재고관리HQ | 재고 실사 | `w_hq_stock_book_mng` |
| 137 | 재고관리HQ | 대표 품목 관리 | `w_hq_stock_goods_parent_cret` |
| 138 | 재고관리HQ | 판매 품목 관리 | `w_hq_goods_bom_cret` |
| 139 | 재고관리HQ | 재고 품목 관리 | `w_hq_stock_goods_cret` |
