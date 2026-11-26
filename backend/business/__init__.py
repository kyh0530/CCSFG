from business.bsn_day_router import router as bsn_day_router #일매출현황
from business.bm_bg_bc_bd_day_router  import router as bm_bg_bc_bd_day_router #일 매출 통합현황
from business.receipt_router  import router as receipt_router  #bm_bg_bc_bd_day_router 여기서 영수증을 보여줄 때 사용
from business.stt_bsn_mst_router  import router as stt_bsn_mst_router #마감 매출 분석
from business.stt_bsn_mst_compare_router  import router as stt_bsn_mst_compare_router #기간 대비 분석
from business.bsn_mst_month_router  import router as bsn_mst_month_router #월달력 분석
from business.bsn_mst_term_router  import router as bsn_mst_term_router #기간별 분석
from business.stt_bsn_tm_router  import router as stt_bsn_tm_router #시간대별 분석
from business.bsn_ccl_term_analysis_router  import router as bsn_ccl_term_analysis_router #취소/반품 분석
from business.bsn_dst_term_router  import router as bsn_dst_term_router #할인분석
from business.stt_bsn_crg_card_router  import router as stt_bsn_crg_card_router #카드사별 분석
from business.stt_bsn_crg_router  import router as stt_bsn_crg_router #결제 분석
from business.stt_bsn_gd_router  import router as stt_bsn_gd_router #카드사별 분석
from business.rt_sales_mix_router  import router as rt_sales_mix_router #실시간 판매 분석
from business.bsn_svc_crg_term_rtv_router import router as bsn_svc_crg_term_rtv_router #[CCSFG] 봉사료 분석
from business.bsn_mst_stbmr_router import router as bsn_mst_stbmr_router #[CCSFG] 테이블 매출분석
from business.bsn_mst_shop_term_anls_router import router as bsn_mst_shop_term_anls_router #[CCSFG] 매장별 분석
from business.bsn_gap_analisys_router import router as bsn_gap_analisys_router #[CCSFG] 마감&실시간 차이 분석
from business.bsn_mst_term_analysis_router import router as bsn_mst_term_analysis_router #[CCSFG] 기간 대비 분석
from business.stt_bsn_mst_shop_day_router import router as stt_bsn_mst_shop_day_router #[CCSFG] 매장별 일자분석
from business.bsn_freeform_router import router as bsn_freeform_router #[CCSFG] 영업일보
from business.customer_style_rtv_router import router as customer_style_rtv_router #[CCSFG] 방문객 유형 분석
from business.bsn_mst_day_router import router as bsn_mst_day_router #[CCSFG] 일 매출 현황 (PB d_bm_day, 2026-11-26)
from business.bsn_dtl_day_pb_router import router as bsn_dtl_day_pb_router #[CCSFG] 일 매출 상세 현황 (PB d_bg/bc/bd_day, 2026-11-26)
from business.bm_bg_bc_bd_day_pb_router import router as bm_bg_bc_bd_day_pb_router #[CCSFG] 일 매출 통합 현황 (PB, 2026-11-26)
from business.stt_bsn_mst_pb_router import router as stt_bsn_mst_pb_router #[CCSFG] 마감 매출 분석 조회 (PB d_stt_bsn_mst, 2026-11-26)
from business.stt_bsn_gd_pb_router import router as stt_bsn_gd_pb_router #[CCSFG] 상품 분석 PB 탭 (2026-11-26)
from business.bsn_mst_term_pb_router import router as bsn_mst_term_pb_router #[CCSFG] 기간별 분석 (PB, 2026-11-26)
from business.stt_bsn_tm_pb_router import router as stt_bsn_tm_pb_router #[CCSFG] 시간대별 분석 (PB, 2026-11-26)
from business.bsn_mst_stbmr_pb_router import router as bsn_mst_stbmr_pb_router #[CCSFG] 테이블 매출분석 (PB, 2026-11-26)
from business.bsn_ccl_term_pb_router import router as bsn_ccl_term_pb_router #[CCSFG] 취소 분석 (PB, 2026-11-26)
from business.bsn_dst_term_pb_router import router as bsn_dst_term_pb_router #[CCSFG] 할인 분석 (PB, 2026-11-26)
from business.bsn_svc_crg_pb_router import router as bsn_svc_crg_pb_router #[CCSFG] 봉사료 분석 PB 양식 (2026-11-26)
from business.bsn_gd_mng_rtv_router import router as bsn_gd_mng_rtv_router #[CCSFG] 상품 영업 분석
from business.bsn_mst_custom_bill_rtv_router import router as bsn_mst_custom_bill_rtv_router #[CCSFG] 육류빌/식사빌 현황
from business.sv_visit_entry_rtv_router import router as sv_visit_entry_rtv_router #[CCSFG] 슈퍼바이저 관리
from business.bsn_goods_bom_rtv_router import router as bsn_goods_bom_rtv_router #[CCSFG] 레시피 분석
from business.sorder_bsn_mst_mix_router import router as sorder_bsn_mst_mix_router #[CCSFG] 매장별 매입비율
from business.customer_cret_rtv_router import router as customer_cret_rtv_router #[CCSFG] 가입 고객 분석
from business.customer_bsn_goods_rtv_router import router as customer_bsn_goods_rtv_router #[CCSFG] 구매 내역 분석
from business.customer_use_style_rtv_router import router as customer_use_style_rtv_router #[CCSFG] 고객 이벤트 내역
from business.customer_base_mng_router import router as customer_base_mng_router #[CCSFG] 고객 기본 설정
from business.customer_shop_rtv_router import router as customer_shop_rtv_router #[CCSFG] 고객 방문 분석
from business.customer_mng_rtv_router import router as customer_mng_rtv_router #[CCSFG] 고객 포인트 소멸
from business.customer_shop_tick_rtv_router import router as customer_shop_tick_rtv_router #[CCSFG] 매장 선/미수 현황
from business.customer_pick_router import router as customer_pick_router #[CCSFG] 고객 찾기 공통(구매 내역 분석·고객 선/미수 현황·고객 포인트 현황)
from business.customer_tick_rtv_router import router as customer_tick_rtv_router #[CCSFG] 고객 선/미수 현황
from business.customer_shop_pnt_rtv_router import router as customer_shop_pnt_rtv_router #[CCSFG] 매장 포인트 현황
from business.customer_pnt_rtv_router import router as customer_pnt_rtv_router #[CCSFG] 고객 포인트 현황
from business.bsn_gd_pcost_cret_router import router as bsn_gd_pcost_cret_router #[CCSFG] 상품 이익률 분석
from business.bsn_mst_term_avg_rpt_router import router as bsn_mst_term_avg_rpt_router #[CCSFG] 매장별 실적분석
from business.bsn_target_cret_router import router as bsn_target_cret_router #[CCSFG] 영업 목표 분석
from business.main_expense_rtv_router import router as main_expense_rtv_router #[CCSFG] 수도광열비 분석
from business.shop_money_rtv_router import router as shop_money_rtv_router #[CCSFG] 시재금 현황
from business.shop_bankbook_rtv_router import router as shop_bankbook_rtv_router #[CCSFG] 통장거래 현황
from business.suser_dtl_rtv_router import router as suser_dtl_rtv_router #[CCSFG] 직원 현황
from business.if_erp_router import router as if_erp_router #[CCSFG 2026-11-16] UNIERP·DUZON I/F
from business.etax_cret_router import router as etax_cret_router #[CCSFG 2026-11-16] 전자계산서 관리
from business.card_loan_compare_router import router as card_loan_compare_router #[CCSFG] 카드승인 입금 현황
from business.bsn_close_suw_router import router as bsn_close_suw_router #[CCSFG] 근태 마감 관리
from business.bsn_close_router import router as bsn_close_router #[CCSFG] 등록 마감 관리
from business.customer_pnt_check_router import router as customer_pnt_check_router #[CCSFG] 고객포인트 검증
from business.customer_merge_router import router as customer_merge_router #[CCSFG] 고객통합
from business.department_entry_router import router as department_entry_router #[CCSFG] 기안 관리


routers = [bsn_day_router,
           bm_bg_bc_bd_day_router,
           stt_bsn_mst_router,
           receipt_router,
           stt_bsn_mst_compare_router,
           bsn_mst_month_router,
           bsn_mst_term_router,
           stt_bsn_tm_router,
           bsn_ccl_term_analysis_router,
           bsn_dst_term_router,
           stt_bsn_crg_card_router,
           stt_bsn_crg_router,
           stt_bsn_gd_router,
           rt_sales_mix_router,
           bsn_svc_crg_term_rtv_router,
           bsn_mst_stbmr_router,
           bsn_mst_shop_term_anls_router,
           bsn_gap_analisys_router,
           bsn_mst_term_analysis_router,
           stt_bsn_mst_shop_day_router,
           bsn_freeform_router,
           customer_style_rtv_router,
           bsn_mst_day_router,
           bsn_dtl_day_pb_router,
           bm_bg_bc_bd_day_pb_router,
           stt_bsn_mst_pb_router,
           stt_bsn_gd_pb_router,
           bsn_mst_term_pb_router,
           stt_bsn_tm_pb_router,
           bsn_mst_stbmr_pb_router,
           bsn_ccl_term_pb_router,
           bsn_dst_term_pb_router,
           bsn_svc_crg_pb_router,
           bsn_gd_mng_rtv_router,
           bsn_mst_custom_bill_rtv_router,
           sv_visit_entry_rtv_router,
           bsn_goods_bom_rtv_router,
           sorder_bsn_mst_mix_router,
           customer_cret_rtv_router,
           customer_bsn_goods_rtv_router,
           customer_use_style_rtv_router,
           customer_base_mng_router,
           customer_shop_rtv_router,
           customer_mng_rtv_router,
           customer_shop_tick_rtv_router,
           customer_pick_router,
           customer_tick_rtv_router,
           customer_shop_pnt_rtv_router,
           customer_pnt_rtv_router,
           bsn_gd_pcost_cret_router,
           bsn_mst_term_avg_rpt_router, bsn_target_cret_router, main_expense_rtv_router, shop_money_rtv_router, shop_bankbook_rtv_router, suser_dtl_rtv_router, card_loan_compare_router, bsn_close_suw_router, bsn_close_router, customer_pnt_check_router, customer_merge_router, department_entry_router,
                     if_erp_router,
                     etax_cret_router,
          ]
