/**
 * ccsfgMenuMap.js – CCSFG 메뉴ID(PB 메뉴 객체명) → webCC 화면 메뉴ID 별칭
 *
 * CCSFG 의 SYS_MENU.MENU_ID 는 PB 메뉴 객체명(m_54 등)을 그대로 쓴다
 *   (PB 보안그룹 숨김 데이터 SECURITY_DISPLAY.SCTD_MENU_NM 재사용 — docs/ccsfg-spec.md §5).
 * webCC 에서 가져온 화면(A 분류)은 Mdi.jsx PAGE_MAP 의 webCC 키로 등록돼 있으므로,
 * 이름이 다른 메뉴만 여기서 이어 준다. 화면을 새로 만들면 PAGE_MAP 에 PB 메뉴ID 로 바로 등록한다.
 * 값이 null 이면 PAGE_MAP 에 같은 키가 있어도 연결하지 않는다(이름 충돌 차단).
 * 생성: db_scripts/ccsfg_menu.sql 과 같은 추출 스크립트 (PB m_main_menu.srm)
 * 사용: Mdi.jsx resolvePage()
 */
export const CCSFG_MENU_ALIAS = {
  'm_54': 'm_day_bsn_rtv',                          // 일 매출 현황
  'm_stt_bsn_crg_card': 'm_stt_bsn_crg_acq',        // 카드사별 분석
  'm_bsn_mst_shop_term': 'm_bsn_mst_shop_term_rtv', // 매장별 분석_본사용
  'm_sms': 'm_customer_sms',                        // SMS
  'm_expense_minor_cret': 'm_expense_cret',         // 입출금 분류 등록
  'm_suws_cret': 'm_suser_work_skd_cret',           // 근태 기초정보 등록
  // [2026-10-21 사용자 결정] 근태 조회는 PB 대신 webCC 화면 연결 (같은 SUSER_WORK 테이블, 화면 구성은 webCC)
  'm_suw_rtv_term_all': 'm_suser_work_sum',      // 전체 근태현황 → 직원별 출퇴근 조회(기간 합산, 조회 전용)
  'm_직원현황': 'm_suser_dtl_rtv',             // [2026-10-23] 직원 현황 (PB 메뉴 ID 가 한글) → SuserDtlRtv
  'm_인건비관리': 'm_suser_salary_analysis',  // [2026-10-27] 인건비 관리 (PB 메뉴 ID 가 한글) → SuserSalaryAnalysis
  'm_posplu구성': 'm_goods_easy_cret',          // [2026-10-29] POS PLU 구성 (PB w_goods_easy_cret_plu) → webCC 상품 PLU 관리(GoodsEasyCret, _plu 기능 포함) + 공백상품 자동 생성
  'm_매장정보조회': 'm_shop_info_rtv',            // [2026-11-04] 매장 정보 조회 (PB w_shop_info_cret, 메뉴 ID 가 한글) → ShopInfoRtv (FTP 첨부 문서)
  'm_suw_rtv_term': 'm_suser_work_rtv',          // 직원별 근태조회 → 근무일지 조회/수정(하루 한 줄)
  'm_suw_rtv_day': 'm_suser_work_rtv',           // 기간별 근태조회 → 〃
  'm_15': 'm_goods_add_fct_cret',                   // 상품 추가기능 등록
  // null = 연결 안 함(준비중). PB 메뉴 객체명이 webCC 의 다른 화면 키와 이름이 같아 잘못 열리는 경우
  'm_goods_add_fct_cret': 'm_goods_rst_cret',      // 상품 예약 등록(PB w_goods_rst_cret) ≠ webCC 상품 추가기능 화면 → GoodsRstCret (2026-10-28)
  'm_shpo_cret': 'm_shop_cret',                     // 매장 등록
  'm_print_form_cret': 'm_prepaid_card_rate_cret',  // 선불카드 충전유형 등록
  'm_del_pps_cret': 'm_del_pps_cret_new',           // 취소원인 등록
};

/* 대메뉴 아이콘: PB 대메뉴ID 중 webCC 아이콘 키와 다른 것 (Mdi.jsx menuIcons) */
export const CCSFG_ICON_ALIAS = {
  'm_경영관리': 'm_bsn_mng',    // 경영관리
  'm_hq_sorder': 'm_newsorder', // 수발주관리HQ
  'm_stock_hq': 'm_stock',      // 재고관리HQ
};

/**
 * [2026-10-23 사용자 지시] 신화푸드 메뉴 사용 조사(E:\_개발업무\신화\CCSFG\신화푸드_CubeCenter_메뉴사용조사_20261013.xlsx)에서
 * 사용여부 = 미사용 인 메뉴 67개 — 왼쪽 메뉴에 "미사용" 표시(Mdi.jsx), 매뉴얼 메뉴 표 상태 "미사용"(scripts/gen-manual-menu.mjs 가 이 목록을 읽음).
 * db_scripts/ccsfg_menu.sql 의 "2차" 메뉴와 같은 목록이다. 조사 결과가 바뀌면 여기만 고친다.
 */
export const CCSFG_UNUSED_MENUS = new Set([
  // 경영관리
  'm_shop_lease_cret',   // 경영관리 매장 임대차 관리
  'm_new_trader_goods_hq_cret_iii',   // 경영관리 ECOUNT I/F
  'm_hq_add_info_cret',   // 경영관리 본사 추가 정보
  // 수발주관리
  'm_39',   // 수발주관리 발주 등록
  'm_42',   // 수발주관리 수주 등록
  'm_44',   // 수발주관리 매장 입고 등록
  'm_45',   // 수발주관리 무발주 구매 등록
  'm_pbox_cret',   // 수발주관리 물류박스 관리
  'm_47',   // 수발주관리 업체별 내역
  'm_49',   // 수발주관리 매장별 내역
  'm_50',   // 수발주관리 일별 세부 내역
  'm_48',   // 수발주관리 품목별 내역
  'm_51',   // 수발주관리 품목 입고 분석
  'm_52',   // 수발주관리 품목 단가 추이
  'm_sorder_deposit_cret0',   // 수발주관리 수금 등록
  'm_sorder_deposit_rtv',   // 수발주관리 수금 현황
  'm_sorder_deposit_rtv_shop',   // 수발주관리 미수금 내역
  'm_sorder_deposit_settle0',   // 수발주관리 업체별 미수금 마감
  'm_sorder_deposit_rtv_shop_month',   // 수발주관리 월별 분석
  'm_new_trader_goods_cret',   // 수발주관리 발주 품목 등록
  'm_58',   // 수발주관리 규격 / 단위 등록
  'm_60',   // 수발주관리 택배사 등록
  'm_59',   // 수발주관리 구매업체 등록
  'm_new_trader_goods_only_cret',   // 수발주관리 업체 발주 관리
  'm_61',   // 수발주관리 수발주 환경설정
  'm_sorder_env_shop_cret',   // 수발주관리 매장별 환경설정
  // 수발주관리HQ
  'm_hq_sorder_odr_cret',   // 수발주관리HQ 발주 등록
  'm_62',   // 수발주관리HQ 수주 등록
  'm_65',   // 수발주관리HQ 발주 입고 등록
  'm_66',   // 수발주관리HQ 무발주 입고 등록
  'm_업체별일괄입고',   // 수발주관리HQ 업체별 입고 등록
  'm_74',   // 수발주관리HQ 업체별 내역
  'm_75',   // 수발주관리HQ 매장별 내역
  'm_76',   // 수발주관리HQ 일별 세부 내역
  'm_77',   // 수발주관리HQ 품목별 내역
  'm_78',   // 수발주관리HQ 품목 입고 분석
  'm_79',   // 수발주관리HQ 품목 단가 추이
  'm_83',   // 수발주관리HQ 수금 현황
  'm_89',   // 수발주관리HQ 업체별 미수금 마감
  'm_90',   // 수발주관리HQ 월별 분석
  'm_92',   // 수발주관리HQ 발주 품목 등록
  'm_sorder_env_trd_cret',   // 수발주관리HQ 업체별 환경설정
  // 입출금관리
  'm_repair_entry_cret',   // 입출금관리 수선 내역 등록
  'm_so_goods_pre_cret',   // 입출금관리 구매 요청 등록
  'm_repair_goods_cret',   // 입출금관리 수선 계정 등록
  // 재고관리
  'm_stock_cret',   // 재고관리 재고 조회
  'm_stock_day_rtv',   // 재고관리 일별 실사 입력
  'm_stock_term_rtv',   // 재고관리 기간별 재고 분석
  'm_점간이동등록',   // 재고관리 점간 이동 등록
  'm_stock_adjust_entry_cret',   // 재고관리 재고조정/폐기 등록
  'm_stock_adjust_id_cret',   // 재고관리 재고조정 원인등록
  'm_stock_book_term_cret',   // 재고관리 월재고 실사 입력
  'm_stock_book_term_rtv',   // 재고관리 월재고 실사 조회
  'm_재고상품관리',   // 재고관리 재고 품목 관리
  'm_bom_cret',   // 재고관리 레시피 품목 관리
  'm_매장구매내역조회',   // 재고관리 매장 구매 조회
  'm_stock_pdt_cret',   // 재고관리 생산 품목 등록
  'm_재고조정원인등록',   // 재고관리 수수료 마감 / 조회
  'm_상품수수료등록',   // 재고관리 상품 수수료 등록
  'm_57',   // 재고관리 규격 / 단위 등록
  'm_55',   // 재고관리 구매업체 등록
  // 재고관리HQ
  'm_재고현황',   // 재고관리HQ 재고 현황
  'm_hq_stock_ana',   // 재고관리HQ 재고 분석
  'm_hq_stock_book_mng',   // 재고관리HQ 재고 실사 
  'm_hq_stock_goods_parent_cret',   // 재고관리HQ 대표 품목 관리
  'm_hq_goods_bom_cret',   // 재고관리HQ 판매 품목 관리
  'm_hq_stock_goods_cret',   // 재고관리HQ 재고 품목 관리
]);
