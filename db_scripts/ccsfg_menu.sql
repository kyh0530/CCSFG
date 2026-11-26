/* =============================================================
   CCSFG 메뉴 등록 (SYS_MENU, 템플릿 키 H_ID='CCSFG', S_ID='ALL', PC)
   -------------------------------------------------------------
   생성: PB 원본 C:\CUBE\CUBE-C-SFG\export\cube_center.pbl\m_main_menu.srm 에서 자동 추출
         (docs/ccsfg-spec.md §5, 범위 docs/ccsfg-menu-scope.md)
   · MENU_ID = PB 메뉴 객체명 그대로 (m_54, m_인건비관리 …)
       → PB가 쓰던 SECURITY_DISPLAY.SCTD_MENU_NM(보안그룹별 숨김 메뉴)을 그대로 재사용하기 위함
   · 메뉴 이름·순서·구분선(menu_group) = PB 메뉴 그대로. 1차·2차 모두 등록
       (화면이 아직 없는 메뉴는 웹에서 🔒 준비중으로 표시)
   · 제외: PB 숨김 메뉴, 범위 문서의 제외 메뉴(A4 프린터 설정·수동 업데이트·화면 디자인 임시 등록·
           테이블 등록·수불 현황·본사 공지사항·출고 등록), About
   · webCC 메뉴(H_ID='ALL')와 키가 달라 서로 영향 없음.
   · 재실행 안전: CCSFG 템플릿 행을 지우고 다시 넣는다 (CCSFG 행만 대상).
   · 실행 대상: 센터 DB(CUBECENTER). 사용자가 직접 실행.
   ============================================================= */
SET NOCOUNT ON;
BEGIN TRAN;

DELETE FROM SYS_MENU
 WHERE H_ID = 'CCSFG' AND S_ID = 'ALL' AND PLATFORM_ST = 'P';


/* ── 매출분석 ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_business', N'매출분석', 'Y', NULL, 1000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_54', N'일 매출 현황', 'N', N'm_business', 1010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #1 A → m_day_bsn_rtv
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_dtl_day', N'일 매출 상세 현황', 'N', N'm_business', 1020, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #2
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bm_bg_bc_bd_day', N'일 매출 통합 현황', 'N', N'm_business', 1025, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #3 A → m_bm_bg_bc_bd_day
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stt_bsn_mst', N'마감 매출 분석', 'N', N'm_business', 1030, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #4 A → m_stt_bsn_mst
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stt_bsn_gd', N'상품 분석', 'N', N'm_business', 1040, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #5 A → m_stt_bsn_gd
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_mst_term_analysis', N'기간 대비 분석', 'N', N'm_business', 1050, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #6
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_mst_month', N'월별 분석(달력)', 'N', N'm_business', 1060, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #7 A → m_bsn_mst_month
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_mst_term', N'기간별 분석', 'N', N'm_business', 1070, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #8 A → m_bsn_mst_term
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stt_bsn_tm', N'시간대별 분석', 'N', N'm_business', 1080, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #9 A → m_stt_bsn_tm
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_mst_stbmr', N'테이블 매출분석', 'N', N'm_business', 1090, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #10
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_ccl_term_analysis', N'취소 분석', 'N', N'm_business', 1100, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #11 A → m_bsn_ccl_term_analysis
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_dst_term', N'할인 분석', 'N', N'm_business', 1110, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #12 A → m_bsn_dst_term
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_svc_crg_term_rtv', N'봉사료 분석', 'N', N'm_business', 1120, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #13
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stt_bsn_crg_card', N'카드사별 분석', 'N', N'm_business', 1130, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #14 A → m_stt_bsn_crg_acq
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stt_bsn_crg', N'결제 분석', 'N', N'm_business', 1140, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #15 A → m_stt_bsn_crg
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_freeform', N'영업일보', 'N', N'm_business', 1150, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #16
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_mst_shop_term', N'매장별 분석_본사용', 'N', N'm_business', 1160, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #17 A → m_bsn_mst_shop_term_rtv
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stt_bsn_mst_shop_day', N'매장별 일자분석', 'N', N'm_business', 1170, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #18
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_mst_shop_term_anls', N'매장별 분석', 'N', N'm_business', 1180, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #19
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_gap_analisys', N'마감&실시간 차이 분석', 'N', N'm_business', 1190, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #20

/* ── 영업분석 ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_analisis', N'영업분석', 'Y', NULL, 2000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_all_graph_rtv', N'통합 영업 분석', 'N', N'm_analisis', 2010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #21
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_mst_custom_bill_rtv', N'육류빌/식사빌 현황', 'N', N'm_analisis', 2010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #24
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_gd_pcost_cret', N'상품 이익률 분석', 'N', N'm_analisis', 2020, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #22
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_voucher_rtv', N'상품권 사용 현황', 'N', N'm_analisis', 2020, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #25 A → m_bsn_voucher_rtv
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_gd_mng_rtv', N'상품 영업 분석', 'N', N'm_analisis', 2030, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #23
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_mlt_rtv', N'식권 사용 현황', 'N', N'm_analisis', 2030, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #26 A → m_bsn_mlt_rtv
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_prepaid_card_rtv', N'선불카드 현황', 'N', N'm_analisis', 2040, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #27 A → m_prepaid_card_rtv
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_rct_event_rtv', N'영수증 이벤트 현황', 'N', N'm_analisis', 2050, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #28 A → m_bsn_rct_event_rtv
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_kakao_bsn_crg_rtv', N'카카오톡 상품권 현황', 'N', N'm_analisis', 2060, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #29 A → m_kakao_bsn_crg_rtv
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_kakao_pay_bsn_crg_rtv', N'카카오페이 현황', 'N', N'm_analisis', 2070, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #30 A → m_kakao_pay_bsn_crg_rtv
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_style_rtv', N'방문객 유형 분석', 'N', N'm_analisis', 2080, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #31
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_sv_visit_entry_rtv', N'슈퍼바이저 관리', 'N', N'm_analisis', 2090, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #32
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_goods_bom_rtv', N'레시피 분석', 'N', N'm_analisis', 2130, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #33

/* ── 경영관리 ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_경영관리', N'경영관리', 'Y', NULL, 3000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_mst_term_avg_rpt', N'매장별 실적분석', 'N', N'm_경영관리', 3010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #34
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_sorder_bsn_mst_mix_rpt', N'매장별 매입비율', 'N', N'm_경영관리', 3020, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #35
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_target_cret', N'영업 목표 분석', 'N', N'm_경영관리', 3030, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #36
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_main_expense_rtv', N'수도광열비 분석', 'N', N'm_경영관리', 3040, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #37
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_suser_salary_rtv', N'인건비 분석', 'N', N'm_경영관리', 3050, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #38 A → m_suser_salary_rtv
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_shop_money_rtv', N'시재금 현황', 'N', N'm_경영관리', 3060, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #39
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_shop_bankbook_rtv', N'통장거래 현황', 'N', N'm_경영관리', 3070, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #40
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_card_loan_compare', N'카드승인 입금 현황', 'N', N'm_경영관리', 3080, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #41
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_department_entry_cret', N'기안 관리', 'N', N'm_경영관리', 3090, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #42
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_etax_cret', N'전자계산서 관리', 'N', N'm_경영관리', 3100, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #43
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_shop_lease_cret', N'매장 임대차 관리', 'N', N'm_경영관리', 3110, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #44
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_if_unierp', N'UNIERP I/F', 'N', N'm_경영관리', 3120, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #45
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_if_duzon', N'DUZON I/F', 'N', N'm_경영관리', 3130, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #46
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_new_trader_goods_hq_cret_iii', N'ECOUNT I/F', 'N', N'm_경영관리', 3140, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #47
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_hq_add_info_cret', N'본사 추가 정보', 'N', N'm_경영관리', 3150, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #48

/* ── 수발주관리 ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_newsorder', N'수발주관리', 'Y', NULL, 4000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_39', N'발주 등록', 'N', N'm_newsorder', 4010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #49
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_42', N'수주 등록', 'N', N'm_newsorder', 4020, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #50
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_44', N'매장 입고 등록', 'N', N'm_newsorder', 4030, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #51
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_45', N'무발주 구매 등록', 'N', N'm_newsorder', 4040, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #52
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_pbox_cret', N'물류박스 관리', 'N', N'm_newsorder', 4050, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #53
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_47', N'업체별 내역', 'N', N'm_newsorder', 4060, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #54
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_49', N'매장별 내역', 'N', N'm_newsorder', 4070, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #55
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_50', N'일별 세부 내역', 'N', N'm_newsorder', 4080, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #56
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_48', N'품목별 내역', 'N', N'm_newsorder', 4090, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #57
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_51', N'품목 입고 분석', 'N', N'm_newsorder', 4100, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #58
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_52', N'품목 단가 추이', 'N', N'm_newsorder', 4110, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #59
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_sorder_deposit_cret0', N'수금 등록', 'N', N'm_newsorder', 4120, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #60
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_sorder_deposit_rtv', N'수금 현황', 'N', N'm_newsorder', 4130, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #61
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_sorder_deposit_rtv_shop', N'미수금 내역', 'N', N'm_newsorder', 4130, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #62
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_sorder_deposit_settle0', N'업체별 미수금 마감', 'N', N'm_newsorder', 4140, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #63
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_sorder_deposit_rtv_shop_month', N'월별 분석', 'N', N'm_newsorder', 4150, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #64
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_new_trader_goods_cret', N'발주 품목 등록', 'N', N'm_newsorder', 4160, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #65
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_58', N'규격 / 단위 등록', 'N', N'm_newsorder', 4170, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #66
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_60', N'택배사 등록', 'N', N'm_newsorder', 4180, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #67
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_59', N'구매업체 등록', 'N', N'm_newsorder', 4190, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #68
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_new_trader_goods_only_cret', N'업체 발주 관리', 'N', N'm_newsorder', 4200, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #69
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_61', N'수발주 환경설정', 'N', N'm_newsorder', 4210, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #70
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_sorder_env_shop_cret', N'매장별 환경설정', 'N', N'm_newsorder', 4220, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #71

/* ── 수발주관리HQ ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_hq_sorder', N'수발주관리HQ', 'Y', NULL, 5000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_hq_sorder_odr_cret', N'발주 등록', 'N', N'm_hq_sorder', 5010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #72
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_62', N'수주 등록', 'N', N'm_hq_sorder', 5020, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #73
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_65', N'발주 입고 등록', 'N', N'm_hq_sorder', 5030, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #74
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_66', N'무발주 입고 등록', 'N', N'm_hq_sorder', 5040, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #75
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_업체별일괄입고', N'업체별 입고 등록', 'N', N'm_hq_sorder', 5050, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #76
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_74', N'업체별 내역', 'N', N'm_hq_sorder', 5060, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #77
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_75', N'매장별 내역', 'N', N'm_hq_sorder', 5070, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #78
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_76', N'일별 세부 내역', 'N', N'm_hq_sorder', 5080, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #79
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_77', N'품목별 내역', 'N', N'm_hq_sorder', 5090, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #80
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_78', N'품목 입고 분석', 'N', N'm_hq_sorder', 5100, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #81
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_79', N'품목 단가 추이', 'N', N'm_hq_sorder', 5110, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #82
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_83', N'수금 현황', 'N', N'm_hq_sorder', 5120, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #61
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_89', N'업체별 미수금 마감', 'N', N'm_hq_sorder', 5130, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #84
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_90', N'월별 분석', 'N', N'm_hq_sorder', 5140, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #64
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_92', N'발주 품목 등록', 'N', N'm_hq_sorder', 5150, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #86
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_sorder_env_trd_cret', N'업체별 환경설정', 'N', N'm_hq_sorder', 5160, 6, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #87

/* ── 고객관리 ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_cs_mng', N'고객관리', 'Y', NULL, 6000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_cret_rtv', N'가입 고객 분석', 'N', N'm_cs_mng', 6010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #88
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_bsn_goods_rtv', N'구매 내역 분석', 'N', N'm_cs_mng', 6020, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #89
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_shop_rtv', N'고객 방문 분석', 'N', N'm_cs_mng', 6030, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #90
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_use_style_rtv', N'고객 이벤트 내역', 'N', N'm_cs_mng', 6040, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #91
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_mng_rtv', N'고객 포인트 소멸', 'N', N'm_cs_mng', 6050, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #92
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_shop_tick_rtv', N'매장 선/미수 현황', 'N', N'm_cs_mng', 6060, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #93
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_cret', N'고객 관리', 'N', N'm_cs_mng', 6060, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #97 A → m_customer_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_tick_rtv', N'고객 선/미수 현황', 'N', N'm_cs_mng', 6070, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #94
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_minor_cret', N'고객 분류 등록', 'N', N'm_cs_mng', 6070, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #98 A → m_customer_minor_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_shop_pnt_rtv', N'매장 포인트 현황', 'N', N'm_cs_mng', 6080, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #95
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_base_mng', N'고객 기본 설정', 'N', N'm_cs_mng', 6080, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #99
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_pnt_rtv', N'고객 포인트 현황', 'N', N'm_cs_mng', 6090, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #96
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_sms', N'SMS', 'N', N'm_cs_mng', 6090, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #100 A → m_customer_sms

/* ── 입출금관리 ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_eps_mng', N'입출금관리', 'Y', NULL, 7000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_expense_entry_day', N'일자별 분석', 'N', N'm_eps_mng', 7010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #101
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_expense_entry_shop_rtv', N'매장별 입출금 분석', 'N', N'm_eps_mng', 7010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #102
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_expense_entry_cret', N'입출금 내역 등록', 'N', N'm_eps_mng', 7020, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #104 A → m_expense_entry_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_expense_entry', N'계정/일자별 분석', 'N', N'm_eps_mng', 7030, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #103
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_so_goods_pre_cret', N'구매 요청 등록', 'N', N'm_eps_mng', 7030, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #106
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_expense_cret', N'입출금 계정 등록', 'N', N'm_eps_mng', 7040, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #107 A → m_expense_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_repair_entry_cret', N'수선 내역 등록', 'N', N'm_eps_mng', 7050, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #105
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_expense_minor_cret', N'입출금 분류 등록', 'N', N'm_eps_mng', 7050, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #108 A → m_expense_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_repair_goods_cret', N'수선 계정 등록', 'N', N'm_eps_mng', 7090, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #107

/* ── 근태관리 ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_suser_work', N'근태관리', 'Y', NULL, 8000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_suw_rtv_term_all', N'전체 근태현황', 'N', N'm_suser_work', 8010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #110
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_suw_rtv_term', N'직원별 근태조회', 'N', N'm_suser_work', 8020, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #111
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_suw_rtv_day', N'기간별 근태조회', 'N', N'm_suser_work', 8030, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #112
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_suw_expense_cret', N'일용직 근태조회', 'N', N'm_suser_work', 8040, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #113
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_sua_cret', N'일용직 관리', 'N', N'm_suser_work', 8050, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #114
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_인건비관리', N'인건비 관리', 'N', N'm_suser_work', 8060, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #115
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_suw_cret', N'근태 일정 등록', 'N', N'm_suser_work', 8070, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #116
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_suws_cret', N'근태 기초정보 등록', 'N', N'm_suser_work', 8080, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #117

/* ── 재고관리 ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stock', N'재고관리', 'Y', NULL, 9000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stock_cret', N'재고 조회', 'N', N'm_stock', 9010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #118
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stock_term_rtv', N'기간별 재고 분석', 'N', N'm_stock', 9010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #120
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stock_day_rtv', N'일별 실사 입력', 'N', N'm_stock', 9020, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #119
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stock_adjust_id_cret', N'재고조정 원인등록', 'N', N'm_stock', 9020, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #123
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stock_book_term_rtv', N'월재고 실사 조회', 'N', N'm_stock', 9030, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #125
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_점간이동등록', N'점간 이동 등록', 'N', N'm_stock', 9040, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #121
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_재고상품관리', N'재고 품목 관리', 'N', N'm_stock', 9040, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #126
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stock_adjust_entry_cret', N'재고조정/폐기 등록', 'N', N'm_stock', 9050, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #122
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bom_cret', N'레시피 품목 관리', 'N', N'm_stock', 9050, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #127
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_매장구매내역조회', N'매장 구매 조회', 'N', N'm_stock', 9060, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #128
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stock_book_term_cret', N'월재고 실사 입력', 'N', N'm_stock', 9070, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #124
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stock_pdt_cret', N'생산 품목 등록', 'N', N'm_stock', 9070, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #129
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_재고조정원인등록', N'수수료 마감 / 조회', 'N', N'm_stock', 9080, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #130
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_상품수수료등록', N'상품 수수료 등록', 'N', N'm_stock', 9090, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #131
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_57', N'규격 / 단위 등록', 'N', N'm_stock', 9100, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #66
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_55', N'구매업체 등록', 'N', N'm_stock', 9110, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #68

/* ── 재고관리HQ ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stock_hq', N'재고관리HQ', 'Y', NULL, 10000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_재고현황', N'재고 현황', 'N', N'm_stock_hq', 10010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #134
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_hq_stock_ana', N'재고 분석', 'N', N'm_stock_hq', 10020, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #135
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_hq_stock_book_mng', N'재고 실사 ', 'N', N'm_stock_hq', 10030, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #136
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_hq_stock_goods_parent_cret', N'대표 품목 관리', 'N', N'm_stock_hq', 10040, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #137
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_hq_goods_bom_cret', N'판매 품목 관리', 'N', N'm_stock_hq', 10050, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #138
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_hq_stock_goods_cret', N'재고 품목 관리', 'N', N'm_stock_hq', 10060, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 2차 #139
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_hq_goods_bom_giftset_cret', N'선물세트 재고분석', 'N', N'm_stock_hq', 10070, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #140
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_68', N'선물세트 재고관리', 'N', N'm_stock_hq', 10080, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #141

/* ── 상품관리 ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_gd_mng', N'상품관리', 'Y', NULL, 11000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_good_cret', N'상품 등록', 'N', N'm_gd_mng', 11010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #142 A → m_good_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_goods_rename_cret', N'상품명칭 등록', 'N', N'm_gd_mng', 11020, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #143
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_pos_printer_gd_cret', N'프린터 상품 등록', 'N', N'm_gd_mng', 11030, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #144
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_goods_kind_cret', N'상품 분류 등록', 'N', N'm_gd_mng', 11030, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #145 A → m_goods_kind_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_goods_vrf', N'매장별 상품 현황', 'N', N'm_gd_mng', 11040, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #146 A → m_goods_vrf
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_posplu구성', N'POS PLU 구성', 'N', N'm_gd_mng', 11050, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #147
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_goods_add_fct_cret', N'상품 예약 등록', 'N', N'm_gd_mng', 11060, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #148
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_15', N'상품 추가기능 등록', 'N', N'm_gd_mng', 11070, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #149 A → m_goods_add_fct_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_unit_cret', N'단위 등록', 'N', N'm_gd_mng', 11080, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #150
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_goods_pattern_cret', N'상품 유형 등록', 'N', N'm_gd_mng', 11090, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #151

/* ── 매장관리 ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_env_mng', N'매장관리', 'Y', NULL, 12000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_shpo_cret', N'매장 등록', 'N', N'm_env_mng', 12010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #152 A → m_shop_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_매장정보조회', N'매장 정보 조회', 'N', N'm_env_mng', 12020, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #153
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_hsb_cret', N'본사 등록', 'N', N'm_env_mng', 12030, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #154 A → m_hsb_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_shoppt_cret', N'매장 유형 등록', 'N', N'm_env_mng', 12040, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #155
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_shop_asset_cret', N'매장 자산 등록', 'N', N'm_env_mng', 12050, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #156
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_pos_cret', N'포스 관리', 'N', N'm_env_mng', 12060, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #157 A → m_pos_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_직원현황', N'직원 현황', 'N', N'm_env_mng', 12070, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #158
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_suser_cret', N'직원 등록', 'N', N'm_env_mng', 12080, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #159 A → m_suser_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_suser_minor_cret', N'직원 분류 등록', 'N', N'm_env_mng', 12090, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #160 A → m_suser_minor_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_shop_sv_cret', N'슈퍼바이저 관리', 'N', N'm_env_mng', 12100, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #161

/* ── 기본환경관리 ── */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_shop_mng', N'기본환경관리', 'Y', NULL, 13000, 0, 'Y', 'ALL', 'N', 'N', 'N');
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_commoncd_mng', N'공통코드 등록', 'N', N'm_shop_mng', 13010, 0, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #162
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_pos_printer_cret', N'포스 프린터 관리', 'N', N'm_shop_mng', 13020, 1, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #163
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_shop_tm_minor_cret', N'시간대 등록', 'N', N'm_shop_mng', 13030, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #164 A → m_shop_tm_minor_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_van_cret', N'VAN 등록', 'N', N'm_shop_mng', 13040, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #165
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_card_info_cret', N'카드사 등록', 'N', N'm_shop_mng', 13050, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #166
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_prt_cret', N'프린터 장치 등록', 'N', N'm_shop_mng', 13060, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #167
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_cardreader_cret', N'MSR 장치 등록', 'N', N'm_shop_mng', 13070, 2, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #168
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_component_cret', N'화면 디자인 관리', 'N', N'm_shop_mng', 13080, 3, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #169
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_print_form_cret', N'선불카드 충전유형 등록', 'N', N'm_shop_mng', 13090, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #170 A → m_prepaid_card_rate_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_63', N'영수증 이벤트 관리', 'N', N'm_shop_mng', 13100, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #171
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_print_event_amt', N'영수증 금액 이벤트(매장)', 'N', N'm_shop_mng', 13110, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #172
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_stable_minor_cret', N'테이블 분류 등록', 'N', N'm_shop_mng', 13120, 4, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #173 A → m_stable_minor_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_style_cret', N'방문객 유형 등록', 'N', N'm_shop_mng', 13130, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #174
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_discount_cret', N'할인 등록', 'N', N'm_shop_mng', 13140, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #175 A → m_discount_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_discount_minor_cret', N'할인 분류 등록', 'N', N'm_shop_mng', 13150, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #176 A → m_discount_minor_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_voucher_cret', N'상품권 등록', 'N', N'm_shop_mng', 13160, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #177 A → m_voucher_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_del_pps_cret', N'취소원인 등록', 'N', N'm_shop_mng', 13170, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #178 A → m_del_pps_cret_new
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_customer_merge_cret', N'고객통합', 'N', N'm_shop_mng', 13180, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #179
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_cs_pnt_check', N'고객포인트 검증', 'N', N'm_shop_mng', 13190, 5, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #180
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_env_cret', N'CC 사용자 등록', 'N', N'm_shop_mng', 13200, 6, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #181 A → m_env_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_sct_dp_cret', N'CC 사용자 권한 등록', 'N', N'm_shop_mng', 13210, 6, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #182 A → m_sct_dp_cret
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_close', N'등록 마감 관리', 'N', N'm_shop_mng', 13220, 6, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #183
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
     VALUES ('CCSFG', 'ALL', 'P', N'm_bsn_close_suw', N'근태 마감 관리', 'N', N'm_shop_mng', 13230, 6, 'Y', 'ALL', 'N', 'N', 'N');  -- 1차 #184

COMMIT TRAN;

/* 확인 */
SELECT PARENT_ID, COUNT(*) AS cnt
  FROM SYS_MENU WITH(NOLOCK)
 WHERE H_ID = 'CCSFG' AND S_ID = 'ALL' AND PLATFORM_ST = 'P'
 GROUP BY PARENT_ID
 ORDER BY MIN(SORT_NO);
