/*
EXEC sp_helpindex 'bsn_mst'

-- 인덱스 목록 (더 가벼운 쿼리)
SELECT i.name, i.type_desc
FROM sys.indexes i
WHERE i.object_id = OBJECT_ID('bsn_mst')

-- 테이블 행 수 (대략적)
SELECT SUM(rows) FROM sys.partitions
WHERE object_id = OBJECT_ID('bsn_gd') AND index_id IN (0,1)
-- 176828295

*/
-- select * From SYS_MENU with(Nolock)

 delete from SYS_MENU
;
/* 대분류 */
INSERT INTO SYS_MENU (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn)
VALUES 
('ALL', 'ALL', 'P', 'm_business', '매출조회', 'Y', NULL, 100, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_analysis', '비즈니스 인사이트', 'Y', NULL, 200, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_bsn_mng', '본사경영분석', 'Y', NULL, 300, 0, 'N'),
('ALL', 'ALL', 'P', 'm_etc_rtv', '기타조회', 'Y', NULL, 400, 0, 'N'), /*상품권, 식권, 선불카드 등 영업분석에 것들*/
/*('ALL', 'ALL', 'P', 'm_sorder', '수발주관리', 'Y', NULL, 500, 0, 'Y'),*/
/*('ALL', 'ALL', 'P', 'm_cs_mng', '고객관리', 'Y', NULL, 600, 0, 'Y'),*/
/*('ALL', 'ALL', 'P', 'm_eps_mng', '입출금관리', 'Y', NULL, 700, 0, 'Y'),*/
/*('ALL', 'ALL', 'P', 'm_suser_work', '근태관리', 'Y', NULL, 800, 0, 'Y'),*/
/*('ALL', 'ALL', 'P', 'm_stock', '재고관리', 'Y', NULL, 900, 0, 'Y'),*/
/*('ALL', 'ALL', 'P', 'm_product', '생산관리', 'Y', NULL, 1000, 0, 'N'),*/
('ALL', 'ALL', 'P', 'm_gd_mng', '상품관리', 'Y', NULL, 1100, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_shop_mng', '매장관리', 'Y', NULL, 1200, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_env_mng', '기본환경관리', 'Y', NULL, 1300, 0, 'Y'),

/*소분류 menu_group 가 다르면 중간에 선이 그어짐 */
/*판매관리*/
('ALL', 'ALL', 'P', 'm_day_bsn_rtv', '일 매출현황', 'N', 'm_business', 110, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_bsn_dtl_day', '일 매출 상세현황', 'N', 'm_business', 120, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_bm_bg_bc_bd_day', '일 매출 통합현황', 'N', 'm_business', 130, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_stt_bsn_mst', '마감 매출 조회', 'N', 'm_business', 140, 1, 'Y'),
('ALL', 'ALL', 'P', 'm_stt_bsn_gd', '상품 조회', 'N', 'm_business', 141, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_stt_bsn_mst_compare_rtv', '기간 대비 조회', 'N', 'm_business', 145, 1, 'Y'),
('ALL', 'ALL', 'P', 'm_bsn_mst_month', '달력 조회', 'N', 'm_business', 150, 1, 'Y'),
('ALL', 'ALL', 'P', 'm_bsn_mst_term', '기간별 조회', 'N', 'm_business', 160, 1, 'Y'),
('ALL', 'ALL', 'P', 'm_stt_bsn_tm', '시간대별 조회', 'N', 'm_business', 170, 1, 'Y'),
('ALL', 'ALL', 'P', 'm_bsn_ccl_term_analysis', '취소/반품 조회', 'N', 'm_business', 180, 2, 'Y'),
('ALL', 'ALL', 'P', 'm_bsn_dst_term', '할인 조회', 'N', 'm_business', 190, 2, 'Y'),
('ALL', 'ALL', 'P', 'm_stt_bsn_crg_acq', '카드사별 조회', 'N', 'm_business', 195, 3, 'Y'),
('ALL', 'ALL', 'P', 'm_stt_bsn_crg', '결제 조회', 'N', 'm_business', 197, 3, 'Y'),

/*영업관리*/
('ALL', 'ALL', 'P', 'm_shop_pnl_sim', '매장 손익 시뮬레이터', 'N', 'm_analysis', 205, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_shop_positioning', '동종업계 매출비교 분석', 'N', 'm_analysis', 207, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_bsn_all_graph_rtv', '통합 영업 분석', 'N', 'm_analysis', 210, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_abc_menu_rtv', 'ABC 상품 분석', 'N', 'm_analysis', 220, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_deadstock_menu_rtv', '판매부진 상품 분석', 'N', 'm_analysis', 230, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_day_of_week', '요일 · 공휴일 매출 분석', 'N', 'm_analysis', 240, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_weather_bsn', '날씨 매출 분석', 'N', 'm_analysis', 250, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_rfm_analysis', '고객 세분화 분석(RFM)','N','m_analysis',260,0, 'Y'),
('ALL', 'ALL', 'P', 'm_daypart_analysis', '시간대별 심층분석', 'N', 'm_analysis', 270, 0, 'Y'),


/*본사경영관리*/
('ALL', 'ALL', 'P', 'm_bsn_mst_hq_rtv', '전매장 실시간 현황', 'N', 'm_bsn_mng', 305, 0, 'N'),
('ALL', 'ALL', 'P', 'm_bsn_mst_shop_term_rtv', '본사 기간매출 조회', 'N', 'm_bsn_mng', 307, 0, 'N'),
('ALL', 'ALL', 'P', 'm_shop_audit_entry_rtv', '매장점검 체크리스트 분석', 'N', 'm_bsn_mng', 310, 0, 'N'),
('ALL', 'ALL', 'P', 'm_sssgAnalysis', '매장간 매출 성장률 분석', 'N', 'm_bsn_mng', 320, 0, 'N'),
('ALL', 'ALL', 'P', 'm_shop_perfomance', '매장간 벤치마크 비교 분석', 'N', 'm_bsn_mng', 320, 0, 'N'),

/*수발주관리*/
/*
('ALL', 'ALL', 'P', 'm_new_sorder_odr_cret', '발주등록', 'N', 'm_sorder', 1210, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_new_sorder_rcv_cret', '수주등록', 'N', 'm_sorder', 1220, 0, 'N'),
('ALL', 'ALL', 'P', 'm_new_sorder_si_cret', '입고등록', 'N', 'm_sorder', 1230, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_new_prs_sorder_cret', '무발주 구매등록', 'N', 'm_sorder', 1240, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_new_sorder_trd_rtv', '업체별 내역조회', 'N', 'm_sorder', 1250, 1, 'Y'),
('ALL', 'ALL', 'P', 'm_new_sorder_shop_rtv', '매장별 내역조회', 'N', 'm_sorder', 1260, 1, 'N'),
('ALL', 'ALL', 'P', 'm_new_sorder_day_dtl_rtv', '일자별 내역조회', 'N', 'm_sorder', 1270, 1, 'Y'),
('ALL', 'ALL', 'P', 'm_new_sorder_goods_rtv', '품목별 내역조회', 'N', 'm_sorder', 1280, 1, 'Y'),
*/
/*기타조회*/
('ALL', 'ALL', 'P', 'm_prepaid_card_rtv', '선불카드 조회', 'N', 'm_etc_rtv', 410, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_bsn_voucher_rtv', '상품권내역 조회', 'N', 'm_etc_rtv', 420, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_bsn_mlt_rtv', '식권내역 조회', 'N', 'm_etc_rtv', 430, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_bsn_rct_event_rtv', '영수증이벤트 조회', 'N', 'm_etc_rtv', 440, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_kakao_bsn_crg_rtv', '카카오선물하기 조회', 'N', 'm_etc_rtv', 450, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_kakao_pay_bsn_crg_rtv', '카카오페이 조회', 'N', 'm_etc_rtv', 460, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_foodcourt_stt_rtv', '푸드코드마감 조회', 'N', 'm_etc_rtv', 470, 0, 'N'),

/*상품관리*/
('ALL', 'ALL', 'P', 'm_good_cret', '상품 등록', 'N', 'm_gd_mng', 1110, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_good_excel_cret', '상품엑셀 등록', 'N', 'm_gd_mng', 1115, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_goods_kind_cret', '상품분류 등록', 'N', 'm_gd_mng', 1120, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_goods_vrf', '매장별 등록상품 조회', 'N', 'm_gd_mng', 1130, 1, 'N'),
('ALL', 'ALL', 'P', 'm_goods_easy_cret', '상품PLU 관리', 'N', 'm_gd_mng', 1140, 2, 'Y'),
('ALL', 'ALL', 'P', 'm_goods_soldout_mng', '품절상품 관리', 'N', 'm_gd_mng', 1150, 3, 'Y'),
('ALL', 'ALL', 'P', 'm_pos_printer_gd_cret', '프린터상품 등록', 'N', 'm_gd_mng', 1160, 3, 'Y'),
('ALL', 'ALL', 'P', 'm_goods_add_fct_cret', '세트상품 등록', 'N', 'm_gd_mng', 1170, 3, 'Y'),
('ALL', 'ALL', 'P', 'm_goods_image_cret', '상품이미지 등록', 'N', 'm_gd_mng', 1180, 3, 'Y'),
('ALL', 'ALL', 'P', 'm_promotion_cret', '프로모션 등록', 'N', 'm_gd_mng', 1190, 4, 'Y'),

/*매장관리*/
('ALL', 'ALL', 'P', 'm_shop_cret', '매장 등록', 'N', 'm_shop_mng', 1210, 0, 'Y'),
('ALL', 'ALL', 'P', 'm_shop_master_cret', '매장마스터 수신관리', 'N', 'm_shop_mng', 1220, 0, 'N'),
('ALL', 'ALL', 'P', 'm_hsb_cret', '본사 등록', 'N', 'm_shop_mng', 1230, 0, 'N'),
('ALL', 'ALL', 'P', 'm_pos_cret', 'POS 등록', 'N', 'm_shop_mng', 1240, 1, 'Y'),
('ALL', 'ALL', 'P', 'm_suser_cret', '매장직원 등록', 'N', 'm_shop_mng', 1250, 2, 'Y'),
('ALL', 'ALL', 'P', 'm_suser_minor_cret', '매장직원분류 등록', 'N', 'm_shop_mng', 1260, 2, 'Y'),
('ALL', 'ALL', 'P', 'm_discount_cret', '할인 등록', 'N', 'm_shop_mng', 1270, 3, 'Y'),
('ALL', 'ALL', 'P', 'm_discount_minor_cret', '할인분류 등록', 'N', 'm_shop_mng', 1280, 3, 'Y'),
('ALL', 'ALL', 'P', 'm_del_pps_cret_new', '취소/반품원인 등록', 'N', 'm_shop_mng', 1290, 1, 'Y'),
('ALL', 'ALL', 'P', 'm_stable_cret', '테이블 등록', 'N', 'm_shop_mng', 1291, 4, 'Y'),
('ALL', 'ALL', 'P', 'm_stable_minor_cret', '테이블분류 등록', 'N', 'm_shop_mng', 1292, 4, 'Y'),
('ALL', 'ALL', 'P', 'm_voucher_cret', '상품권 등록', 'N', 'm_shop_mng', 1293, 1, 'Y'),
('ALL', 'ALL', 'P', 'm_shop_tm_minor_cret', '시간대 등록', 'N', 'm_shop_mng', 1295, 5, 'Y'),

/*기본환경관리*/
('ALL', 'ALL', 'P', 'm_env_cret', 'CC사용자 등록', 'N', 'm_env_mng', 1310, 0, 'N'),
('ALL', 'ALL', 'P', 'm_sct_dp_cret', 'CC사용자권한 등록', 'N', 'm_env_mng', 1320, 0, 'N'),
('ALL', 'ALL', 'P', 'm_prepaid_card_rate_cret', '선불카드충전유형 등록', 'N', 'm_env_mng', 1330, 1, 'N'),
('ALL', 'ALL', 'P', 'm_card_info_cret', '카드사 등록', 'N', 'm_env_mng', 1340, 2, 'N'),
('ALL', 'ALL', 'P', 'm_delivery_templete', '배달탬플릿 등록', 'N', 'm_env_mng', 9000, 3, 'N'),

/*모바일*/
('ALL', 'ALL', 'M', 'm_business', '매출조회', 'Y', NULL, 100, 0, 'Y'),
('ALL', 'ALL', 'M','m_analysis', '비즈니스 인사이트', 'Y', NULL, 200, 0, 'Y'),
('ALL', 'ALL', 'M','m_bsn_mng', '본사경영분석', 'Y', NULL, 300, 0, 'N'),
('ALL', 'ALL', 'M','m_newsorder', '수발주관리', 'Y', NULL, 400, 0, 'Y'),
('ALL', 'ALL', 'M','m_stock', '재고관리', 'Y', NULL, 800, 0, 'Y'),
('ALL', 'ALL', 'M','m_shop_mng', '매장관리', 'Y', NULL, 1000, 0, 'Y'),

('ALL', 'ALL', 'M', 'm_day_bsn_rtv', '일 매출현황', 'N', 'm_business', 110, 0, 'Y'),
('ALL', 'ALL', 'M', 'm_stt_bsn_mst', '기간매출 조회', 'N', 'm_business', 140, 1, 'Y'),
('ALL', 'ALL', 'M', 'm_stt_bsn_gd', '상품 조회', 'N', 'm_business', 141, 1, 'Y'),
('ALL', 'ALL', 'M', 'm_bsn_ccl_term', '취소 분석', 'N', 'm_business', 180, 0, 'Y'),
('ALL', 'ALL', 'M', 'm_bsn_dst_term', '할인 조회', 'N', 'm_business', 190, 0, 'Y'),
('ALL','ALL','M','m_stt_bsn_crg','결제 조회','N','m_business',197,0,'Y'),

('ALL', 'ALL', 'M', 'm_abc_menu_rtv', 'ABC 상품 분석', 'N', 'm_analysis', 220, 0, 'Y'),
('ALL','ALL','M','m_dead_stock','판매부진상품 분석','N','m_analysis',230,0, 'Y'),
('ALL','ALL','M','m_day_of_week_rtv','요일·공휴일 분석','N','m_analysis',240,0, 'Y'),
('ALL','ALL','M','m_wthr_sales','날씨매출 분석','N','m_analysis',250,0, 'Y'),
('ALL','ALL','M','m_daypart_analysis','시간대별 심층분석','N','m_analysis',260,0, 'Y'),

('ALL','ALL','M','m_bsn_mst_hq_rtv','전매장 실시간 현황','N','m_bsn_mng',305,0, 'N'),
('ALL','ALL','M','m_bsn_mst_shop_term_rtv','본사 기간매출 조회','N','m_bsn_mng',307,0, 'N'),

('ALL', 'ALL', 'M', 'm_good_cret', '상품 등록', 'N', 'm_shop_mng', 1001, 0, 'Y'),
('ALL', 'ALL', 'M', 'm_goods_kind_cret', '상품분류 등록', 'N', 'm_shop_mng', 1002, 0, 'Y'),
('ALL', 'ALL', 'M', 'm_goods_soldout_mng', '픔절상품 관리', 'N', 'm_shop_mng', 1003, 0, 'Y'),
('ALL', 'ALL', 'M', 'm_StoreAudit_cret', '매장 체크리스트', 'N', 'm_shop_mng', 1010, 0, 'Y');




