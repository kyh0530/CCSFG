import React, { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import { useAbort, apiFetchRaw, setActiveScreen } from './fetchUtils';
import ConfirmDialog from './ConfirmDialog';
import PrefShopBar from './PrefShopBar';
import { loadPrefShop, savePrefShop } from './prefShop';
import { CCSFG_MENU_ALIAS, CCSFG_ICON_ALIAS, CCSFG_UNUSED_MENUS } from './ccsfgMenuMap';
import { isCcUser, isCcOwner as isCcOwnerUser } from './ccUser';
import { setSqlViewContext, SQL_VIEW_EVENT, openSqlView, MANUAL_SHOT_EVENT, openManualShot } from './sqlView';
import { HELP_EVENT, HELP_CHANNEL, openScreenHelp, openWizardHelp, requestScreenTab } from './screenHelp';   // [2026-12-03] 도움말 칸
import HelpPanel from './HelpPanel';
import VoiceCommand from './VoiceCommand';   // [2026-12-07] 🎤 말로 화면 찾기
import InsightCards from './InsightCards';   // [2026-12-07] 오늘 봐야 할 것 (이상 신호)
import PageErrorBoundary from './PageErrorBoundary';
import ClearableInput from './ClearableInput';
import { matchMenu, loadFav, saveFav } from './menuSearch';   // [2026-12-03] 메뉴 찾기·즐겨찾기
import { ScreenContext } from './screenContext';
import { installGlobalErrorReport } from './errorReport';
import { captureManualShot } from './screenCapture';
import SqlViewDialog from './SqlViewDialog';
import AlertDialog from './AlertDialog';
import { setFileSavePerm, setFileSaveScreen, FILE_SAVE_DENIED_EVENT } from './fileSavePerm';
import './mdi.css';
import './page-common.css';  // 오른쪽 버튼 메뉴(context-menu) — [SQL 보기]
import './weather_widget.css';  // 날씨

/* ── 업무 화면 컴포넌트 매핑 ──
   대시보드는 초기 진입에 항상 렌더 → eager import.
   나머지 화면은 탭 열 때 동적 로딩 → React.lazy 로 분할.
   Vite/Rollup이 자동으로 화면별 청크를 생성한다. */
import DashboardShop from './DashboardShop';
import DashboardHQ from './DashboardHQ';
import DashboardPartner from './DashboardPartner';

/*판매관리*/
const DayBsnRtv = lazy(() => import('./DayBsnRtv'));
const BsnDtlDay = lazy(() => import('./BsnDtlDay'));
const bmBgBcBdDay = lazy(() => import('./bmBgBcBdDay'));
const sttBsnMst = lazy(() => import('./sttBsnMst'));
const SttBsnMstCompare = lazy(() => import('./SttBsnMstCompare'));
const BsnMstMonth = lazy(() => import('./BsnMstMonth'));
const BsnMstTerm = lazy(() => import('./BsnMstTerm'));
const SttBsnTm = lazy(() => import('./SttBsnTm'));
const BsnCclTermAnalysis = lazy(() => import('./BsnCclTermAnalysis'));
const BsnSvcCrgTermRtv = lazy(() => import('./BsnSvcCrgTermRtv'));  // [CCSFG] 봉사료 분석 (PB w_bsn_svc_crg_term_rtv)
const BsnMstStbmr = lazy(() => import('./BsnMstStbmr'));  // [CCSFG] 테이블 매출분석 (PB w_bsn_mst_stbmr)
const BsnMstShopTermAnls = lazy(() => import('./BsnMstShopTermAnls'));  // [CCSFG] 매장별 분석 (PB w_bsn_mst_shop_term_anls)
const BsnGapAnalisys = lazy(() => import('./BsnGapAnalisys'));  // [CCSFG] 마감&실시간 차이 분석 (PB w_bsn_gap_analisys)
const BsnMstTermAnalysis = lazy(() => import('./BsnMstTermAnalysis'));  // [CCSFG] 기간 대비 분석 (PB w_bsn_mst_term_analysis)
const SttBsnMstShopDay = lazy(() => import('./SttBsnMstShopDay'));  // [CCSFG] 매장별 일자분석 (PB w_stt_bsn_mst_shop_day)
const BsnFreeform = lazy(() => import('./BsnFreeform'));  // [CCSFG] 영업일보 (PB w_bsn_freeform)
const CustomerStyleRtv = lazy(() => import('./CustomerStyleRtv'));  // [CCSFG] 방문객 유형 분석 (PB w_customer_style_rtv)
const BsnMstCustomBillRtv = lazy(() => import('./BsnMstCustomBillRtv'));  // [CCSFG] 육류빌/식사빌 현황 (PB w_bsn_mst_custom_bill_rtv)
const SvVisitEntryRtv = lazy(() => import('./SvVisitEntryRtv'));  // [CCSFG] 슈퍼바이저 관리 (PB w_sv_visit_entry_rtv)
const BsnGoodsBomRtv = lazy(() => import('./BsnGoodsBomRtv'));
const SorderBsnMstMix = lazy(() => import('./SorderBsnMstMix'));  // [CCSFG] 매장별 매입비율 (PB w_sorder_bsn_mst_mix_rpt)
const CustomerCretRtv = lazy(() => import('./CustomerCretRtv'));  // [CCSFG] 가입 고객 분석 (PB w_customer_cret_rtv)
const CustomerBsnGoodsRtv = lazy(() => import('./CustomerBsnGoodsRtv'));  // [CCSFG] 구매 내역 분석 (PB w_customer_bsn_goods_rtv)
const CustomerUseStyleRtv = lazy(() => import('./CustomerUseStyleRtv'));  // [CCSFG] 고객 이벤트 내역 (PB w_customer_use_style_rtv)
const CustomerBaseMng = lazy(() => import('./CustomerBaseMng'));  // [CCSFG] 고객 기본 설정 (PB w_customer_base_mng)
const CustomerShopRtv = lazy(() => import('./CustomerShopRtv'));  // [CCSFG] 고객 방문 분석 (PB w_customer_shop_rtv)
const CustomerMngRtv = lazy(() => import('./CustomerMngRtv'));  // [CCSFG] 고객 포인트 소멸 (PB w_customer_mng_rtv)
const CustomerShopTickRtv = lazy(() => import('./CustomerShopTickRtv'));  // [CCSFG] 매장 선/미수 현황 (PB w_customer_shop_tick_rtv)
const CustomerTickRtv = lazy(() => import('./CustomerTickRtv'));  // [CCSFG] 고객 선/미수 현황 (PB w_customer_tick_rtv)
const CustomerShopPntRtv = lazy(() => import('./CustomerShopPntRtv'));  // [CCSFG] 매장 포인트 현황 (PB w_customer_shop_pnt_rtv)
const CustomerPntRtv = lazy(() => import('./CustomerPntRtv'));  // [CCSFG] 고객 포인트 현황 (PB w_customer_pnt_rtv)
const BsnGdPcostCret = lazy(() => import('./BsnGdPcostCret'));  // [CCSFG] 상품 이익률 분석 (PB w_bsn_gd_pcost_cret)
const BsnMstTermAvgRpt = lazy(() => import('./BsnMstTermAvgRpt'));  // [CCSFG] 매장별 실적분석 (PB w_bsn_mst_term_avg_rpt)
const BsnTargetCret = lazy(() => import('./BsnTargetCret'));  // [CCSFG] 영업 목표 분석 (PB w_bsn_target_cret)
const MainExpenseRtv = lazy(() => import('./MainExpenseRtv'));  // [CCSFG] 수도광열비 분석 (PB w_main_expense_rtv)
const ShopMoneyRtv = lazy(() => import('./ShopMoneyRtv'));  // [CCSFG] 시재금 현황 (PB w_shop_money_rtv)
const ShopBankbookRtv = lazy(() => import('./ShopBankbookRtv'));  // [CCSFG] 통장거래 현황 (PB w_shop_bankbook_rtv)
const SuserDtlRtv = lazy(() => import('./SuserDtlRtv'));  // [CCSFG] 직원 현황 (PB w_suser_dtl_rtv)
const CardLoanCompare = lazy(() => import('./CardLoanCompare'));  // [CCSFG] 카드승인 입금 현황 (PB w_card_loan_compare)
const DevHistory = lazy(() => import('./DevHistory'));
const DbStatus = lazy(() => import('./DbStatus'));  // [CCSFG 2026-12-03] DB 상태 (주인 계정, 메뉴 DB 없음)  // [CCSFG] 개발 이력 (CC 계정 전용, 메뉴 DB 없음)  // [CCSFG] 레시피 분석 (PB w_bsn_goods_bom_rtv)
const BsnGdMngRtv = lazy(() => import('./BsnGdMngRtv'));  // [CCSFG] 상품 영업 분석 (PB w_bsn_gd_mng_rtv)
const BsnDstTerm = lazy(() => import('./BsnDstTerm'));
const SttBsnCrgCard = lazy(() => import('./SttBsnCrgCard'));
const SttBsnGd = lazy(() => import('./SttBsnGd'));
const SttBsnCrg = lazy(() => import('./SttBsnCrg'));
const RtSalesMix = lazy(() => import('./RtSalesMix'));
/*영업관리*/
const BsnAllGraphRtv = lazy(() => import('./BsnAllGraphRtv'));
const AbcMenuReport = lazy(() => import('./AbcMenuReport'));
const DeadStock = lazy(() => import('./DeadStock'));
const DayOfWeekRtv = lazy(() => import('./DayOfWeekRtv'));
const WthrSales = lazy(() => import('./WthrSales'));
const BiStoreCheck = lazy(() => import('./BiStoreCheck'));  // [CCSFG 2026-12-07] 비즈니스 인사이트 (주인 계정만 — bi_menu.py)
const BiGoalForecast = lazy(() => import('./BiGoalForecast'));  // [CCSFG 2026-12-07] 비즈니스 인사이트 (주인 계정만 — bi_menu.py)
const BiPriceEffect = lazy(() => import('./BiPriceEffect'));  // [CCSFG 2026-12-07] 비즈니스 인사이트 (주인 계정만 — bi_menu.py)
const BiNewGoods = lazy(() => import('./BiNewGoods'));  // [CCSFG 2026-12-07] 비즈니스 인사이트 (주인 계정만 — bi_menu.py)
const BiStaffHour = lazy(() => import('./BiStaffHour'));  // [CCSFG 2026-12-07] 비즈니스 인사이트 (주인 계정만 — bi_menu.py)
/*본사경영분석*/
const SssgAnalysis = lazy(() => import('./SssgAnalysis'));
const BsnMstHqRtv = lazy(() => import('./BsnMstHqRtv'));
const BsnMstShopTerm = lazy(() => import('./BsnMstShopTerm'));
const RfmAnalysis = lazy(() => import('./RfmAnalysis'));
const DaypartAnalysis = lazy(() => import('./DaypartAnalysis'));
const ShopBenchmark = lazy(() => import('./ShopBenchmark'));
const StoreAuditReport = lazy(() => import('./StoreAuditReport'));
const ShopPnlSim = lazy(() => import('./ShopPnlSim'));
const ShopPositioning = lazy(() => import('./ShopPositioning'));
const BakeryWasteRtv = lazy(() => import('./BakeryWasteRtv'));
const BakeryLossAudit = lazy(() => import('./BakeryLossAudit'));
const BakeryPrepGuide = lazy(() => import('./BakeryPrepGuide'));
const CustRetentionAnalysis = lazy(() => import('./CustRetentionAnalysis'));
const CustomerSalesMix = lazy(() => import('./CustomerSalesMix'));
const CustomerProfile360 = lazy(() => import('./CustomerProfile360'));
const CustomerPoints = lazy(() => import('./CustomerPoints'));
const CustomerCredit = lazy(() => import('./CustomerCredit'));
const MarketBasket = lazy(() => import('./MarketBasket'));
const CustomerCoupon = lazy(() => import('./CustomerCoupon'));
const CustomerVisit = lazy(() => import('./CustomerVisit'));
const SmsSend = lazy(() => import('./SmsSend'));
const AtvTrendAnalysis = lazy(() => import('./AtvTrendAnalysis'));
const PromoEffectAnalysis = lazy(() => import('./PromoEffectAnalysis'));

const CcUserCretRtv = lazy(() => import('./CcUserCretRtv'));
/*기타 조회*/
const PrepaidCardRtv = lazy(() => import('./PrepaidCardRtv'));
const BsnVoucherRtv = lazy(() => import('./BsnVoucherRtv'));
const IfUnierpRtv = lazy(() => import('./IfUnierpRtv'));   // [CCSFG 2026-11-16] PB w_if_unierp
const IfDuzonRtv = lazy(() => import('./IfDuzonRtv'));     // [CCSFG 2026-11-16] PB w_if_duzon
const EtaxCret = lazy(() => import('./EtaxCret'));         // [CCSFG 2026-11-16] PB w_etax_cret
const BsnMltRtv = lazy(() => import('./BsnMltRtv'));
const BsnRctEventRtv = lazy(() => import('./BsnRctEventRtv'));
const KakaoBsnCrgRtv = lazy(() => import('./KakaoBsnCrgRtv'));
const KakaoGiftRtv = lazy(() => import('./KakaoGiftRtv'));
const FoodcourtSttRtv = lazy(() => import('./FoodcourtSttRtv'));
/*기준정보*/
const GoodsCret = lazy(() => import('./GoodsCret'));
const GoodsRetailCret = lazy(() => import('./GoodsRetailCret'));
const GoodsKindCret = lazy(() => import('./GoodsKindCret'));
const GoodsEasyCret = lazy(() => import('./GoodsEasyCret'));
const GoodsAiTrans = lazy(() => import('./GoodsAiTrans'));  // 상품 다국어 자동전환 (AI)
const GoodsVrf = lazy(() => import('./GoodsVrf'));
const GoodsSoldoutMng = lazy(() => import('./GoodsSoldoutMng'));
const GoodsTabletCret = lazy(() => import('./GoodsTabletCret'));  // 태블릿 상품 관리 (태블릿·cubeQR 메뉴 옵션)
const PrinterGdCret = lazy(() => import('./PrinterGdCret'));
const GoodsAddFctCret = lazy(() => import('./GoodsAddFctCret'));
const GoodsKioskOptMapCret = lazy(() => import('./GoodsKioskOptMapCret'));
const ShopCret = lazy(() => import('./ShopCret'));
const ShopMasterCret = lazy(() => import('./ShopMasterCret'));
const HsbCret = lazy(() => import('./HsbCret'));
const PosCret = lazy(() => import('./PosCret'));
const SuserCret = lazy(() => import('./SuserCret'));
const SuserMinorCret = lazy(() => import('./SuserMinorCret'));
const DiscountMinorCret = lazy(() => import('./DiscountMinorCret'));
const DiscountCret = lazy(() => import('./DiscountCret'));
const DelPpsCret = lazy(() => import('./DelPpsCret'));
const StableCret = lazy(() => import('./StableCret'));
const StableMinorCret = lazy(() => import('./StableMinorCret'));
const VoucherCret = lazy(() => import('./VoucherCret'));
const GiftCouponCret = lazy(() => import('./GiftCouponCret'));
const OnlineCrgCodeCret = lazy(() => import('./OnlineCrgCodeCret'));
const PrepaidCardRateCret = lazy(() => import('./PrepaidCardRateCret'));
const ShopAuditCret = lazy(() => import('./ShopAuditCret'));
const CustomerCret = lazy(() => import('./CustomerCret'));
const CustomerMinorCret = lazy(() => import('./CustomerMinorCret'));
const ShopTmMinorCret = lazy(() => import('./ShopTmMinorCret'));
const GoodsImageCret = lazy(() => import('./GoodsImageCret'));
const PromotionCret = lazy(() => import('./PromotionCret'));
const GoodsExcelCret = lazy(() => import('./GoodsExcelCret'));
const LabelPrint = lazy(() => import('./LabelPrint'));
const BmTemplateConfig = lazy(() => import('./BmTemplateConfig'));
const DdlChangeMng = lazy(() => import('./DdlChangeMng'));
const QrCardIssue = lazy(() => import('./QrCardIssue'));
const SctDpCret = lazy(() => import('./SctDpCret'));
const BbsCret = lazy(() => import('./BbsCret'));
/*근태관리*/
const SuserWorkRtv = lazy(() => import('./SuserWorkRtv'));
const SuserWorkSum = lazy(() => import('./SuserWorkSum'));
const SuserSalaryRtv = lazy(() => import('./SuserSalaryRtv'));
const SuserSalaryCret = lazy(() => import('./SuserSalaryCret'));
const SuserScheduleCret = lazy(() => import('./SuserScheduleCret'));
const SuserEnvCret = lazy(() => import('./SuserEnvCret'));
const SuserWorkSkdCret = lazy(() => import('./SuserWorkSkdCret'));
const SuserWorkSchedule = lazy(() => import('./SuserWorkSchedule'));
const SuserWorkCret = lazy(() => import('./SuserWorkCret'));
/*경상비관리*/
const ExpenseEntryCret = lazy(() => import('./ExpenseEntryCret'));
const ExpenseCret = lazy(() => import('./ExpenseCret'));
const ExpenseMinorCret = lazy(() => import('./ExpenseMinorCret'));  // [CCSFG] 입출금 분류 등록 (PB w_expense_minor_cret)
const ExpensePnlRtv = lazy(() => import('./ExpensePnlRtv'));
const ExpensePnlTrend = lazy(() => import('./ExpensePnlTrend'));
const ExpenseEntryDayRtv = lazy(() => import('./ExpenseEntryDayRtv'));  // [CCSFG] 일자별 분석 (PB w_expense_entry_day)
const ExpenseEntryShopRtv = lazy(() => import('./ExpenseEntryShopRtv'));  // [CCSFG] 매장별 입출금 분석 (PB w_expense_entry_shop_rtv)
const SuwExpenseRtv = lazy(() => import('./SuwExpenseRtv'));  // [CCSFG] 일용직 근태조회 (PB w_suw_expense_cret)
const SuaCret = lazy(() => import('./SuaCret'));  // [CCSFG] 일용직 관리 (PB w_sua_cret)
const SuwRtvTermAll = lazy(() => import('./SuwRtvTermAll'));  // [CCSFG] 전체 근태현황 (PB w_suw_rtv_term_all)
const SuwRtvTerm = lazy(() => import('./SuwRtvTerm'));  // [CCSFG] 직원별 근태조회 (PB w_suw_rtv_term)
const SuwRtvDay = lazy(() => import('./SuwRtvDay'));  // [CCSFG] 기간별 근태조회 (PB w_suw_rtv_day)
const SuwCret = lazy(() => import('./SuwCret'));  // [CCSFG] 근태 일정 등록 (PB w_suw_cret)
const SuserSalaryAnalysis = lazy(() => import('./SuserSalaryAnalysis'));  // [CCSFG] 인건비 관리 (PB w_suser_salary_analysis)
const GiftsetStockRtv = lazy(() => import('./GiftsetStockRtv'));  // [CCSFG] 선물세트 재고분석 (PB w_hq_goods_bom_giftset_rtv)
const GiftsetStockCret = lazy(() => import('./GiftsetStockCret'));  // [CCSFG] 선물세트 재고관리 (PB w_hq_goods_bom_giftset_cret)
const GoodsRenameCret = lazy(() => import('./GoodsRenameCret'));  // [CCSFG] 상품명칭 등록 (PB w_goods_rename_cret)
const UnitCret = lazy(() => import('./UnitCret'));  // [CCSFG] 단위 등록 (PB w_unit_cret)
const GoodsPatternCret = lazy(() => import('./GoodsPatternCret'));  // [CCSFG] 상품 유형 등록 (PB w_goods_pattern_cret)
const GoodsRstCret = lazy(() => import('./GoodsRstCret'));  // [CCSFG] 상품 예약 등록 (PB w_goods_rst_cret)
const ShopptCret = lazy(() => import('./ShopptCret'));  // [CCSFG] 매장 유형 등록 (PB w_shoppt_cret)
const ShopAssetCret = lazy(() => import('./ShopAssetCret'));  // [CCSFG] 매장 자산 등록 (PB w_shop_asset_cret)
const ShopSvCret = lazy(() => import('./ShopSvCret'));  // [CCSFG] 슈퍼바이저 관리 (PB w_shop_sv_cret)
const ShopInfoRtv = lazy(() => import('./ShopInfoRtv'));  // [CCSFG] 매장 정보 조회 (PB w_shop_info_cret)
const CommoncdCret = lazy(() => import('./CommoncdCret'));  // [CCSFG] 공통코드 등록 (PB w_commoncd_cret)
const VanCret = lazy(() => import('./VanCret'));  // [CCSFG] VAN 등록 (PB w_van_cret)
const CardInfoCret = lazy(() => import('./CardInfoCret'));  // [CCSFG] 카드사 등록 (PB w_card_info_cret)
const PrinterCret = lazy(() => import('./PrinterCret'));  // [CCSFG] 프린터 장치 등록 (PB w_printer_cret)
const CardreaderCret = lazy(() => import('./CardreaderCret'));  // [CCSFG] MSR 장치 등록 (PB w_cardreader_cret)
const CustomerStyleCret = lazy(() => import('./CustomerStyleCret'));  // [CCSFG] 방문객 유형 등록 (PB w_customer_style_cret)
const BsnCloseSuw = lazy(() => import('./BsnCloseSuw'));  // [CCSFG] 근태 마감 관리 (PB w_bsn_close_suw)
const PosPrinterCret = lazy(() => import('./PosPrinterCret'));  // [CCSFG] 포스 프린터 관리 (PB w_pos_printer_cret)
const PrintFormEventCret = lazy(() => import('./PrintFormEventCret'));  // [CCSFG] 영수증 이벤트 관리 (PB w_print_form_cret)
const PrintFormAmtCret = lazy(() => import('./PrintFormAmtCret'));  // [CCSFG] 영수증 금액 이벤트(매장) (PB w_print_form_amt_cret)
const BsnClose = lazy(() => import('./BsnClose'));  // [CCSFG] 등록 마감 관리 (PB w_bsn_close)
const CustomerPntCheck = lazy(() => import('./CustomerPntCheck'));  // [CCSFG] 고객포인트 검증 (PB w_customer_pnt_check)
const CustomerMergeCret = lazy(() => import('./CustomerMergeCret'));  // [CCSFG] 고객통합 (PB w_customer_merge_cret)
const DepartmentEntryCret = lazy(() => import('./DepartmentEntryCret'));  // [CCSFG] 기안 관리 (PB w_department_entry_cret)
const ComponentCret = lazy(() => import('./ComponentCret'));  // [CCSFG] 화면 디자인 관리 → 매장 POS 설정 화면 버튼 (PB w_component_cret)
const ExpenseEntryIdRtv = lazy(() => import('./ExpenseEntryIdRtv'));  // [CCSFG] 계정/일자별 분석 (PB w_expense_entry)
/*재고관리*/
const StockRtv = lazy(() => import('./StockRtv'));
const StockTermRtv = lazy(() => import('./StockTermRtv'));
const PrsSorderRtv = lazy(() => import('./PrsSorderRtv'));
const StockAdjustRtv = lazy(() => import('./StockAdjustRtv'));
const StockAdjustIdCret = lazy(() => import('./StockAdjustIdCret'));
const PrsSorderCret = lazy(() => import('./PrsSorderCret'));
const StockAdjustEntryCret = lazy(() => import('./StockAdjustEntryCret'));
const StockBookDayVrfCret = lazy(() => import('./StockBookDayVrfCret'));
const StockBookUserCret = lazy(() => import('./StockBookUserCret'));
const StockMoveCret = lazy(() => import('./StockMoveCret'));
/*생산관리*/
const ProductCret = lazy(() => import('./ProductCret'));
const ProductEntryCret = lazy(() => import('./ProductEntryCret'));
const ProductEntryRtv = lazy(() => import('./ProductEntryRtv'));
const ShopCfgCret = lazy(() => import('./ShopCfgCret'));  // 매장 옵션 설정 (CUBE_ACCDT)
const PosCommonCret = lazy(() => import('./PosCommonCret'));  // POS 공용 마스터 (CUBE_ACCDT)
const AiMng = lazy(() => import('./AiMng'));  // AI 관리 (CC 전용, 공통 DB MariaDB)

/* [CCSFG] 메뉴ID(PB 메뉴 객체명) → 화면. webCC 키와 이름이 다른 메뉴는 ccsfgMenuMap.js 별칭으로 찾는다 */
const resolvePage = (menuId) => (menuId in CCSFG_MENU_ALIAS
  ? PAGE_MAP[CCSFG_MENU_ALIAS[menuId]]   // 별칭 우선. null 이면 연결 안 함(준비중)
  : PAGE_MAP[menuId]);

/* [CCSFG] 날씨 위젯 (webCC 전용) 끔 */
const SHOW_WEATHER = false;

/* CC 아이디 전용 메뉴 (auth_type이 rule-based인 경우만 표시) */
const CC_ONLY_MENUS = new Set(['m_delivery_templete', 'm_pos_common_cret', 'm_ai_mng']);

const PAGE_MAP = {
  m_shop_cfg_cret: ShopCfgCret,
  m_pos_common_cret: PosCommonCret,
  m_ai_mng: AiMng,
  m_day_bsn_rtv: DayBsnRtv,
  m_bsn_dtl_day: BsnDtlDay,
  m_bm_bg_bc_bd_day: bmBgBcBdDay,
  m_rt_sales_mix: RtSalesMix,
  m_stt_bsn_mst: sttBsnMst,
  m_bsn_all_graph_rtv: BsnAllGraphRtv,
  m_env_cret: CcUserCretRtv,
  m_stt_bsn_mst_compare_rtv: SttBsnMstCompare,
  m_bsn_mst_month: BsnMstMonth,
  m_bsn_mst_term: BsnMstTerm,
  m_bsn_mst_shop_term_rtv: BsnMstShopTerm,
  m_stt_bsn_tm: SttBsnTm,
  m_bsn_ccl_term_analysis: BsnCclTermAnalysis,
  m_bsn_svc_crg_term_rtv: BsnSvcCrgTermRtv,   // [CCSFG] PB 메뉴ID 그대로
  m_bsn_mst_stbmr: BsnMstStbmr,               // [CCSFG]
  m_bsn_mst_shop_term_anls: BsnMstShopTermAnls, // [CCSFG]
  m_bsn_gap_analisys: BsnGapAnalisys,         // [CCSFG]
  m_bsn_mst_term_analysis: BsnMstTermAnalysis, // [CCSFG]
  m_stt_bsn_mst_shop_day: SttBsnMstShopDay,   // [CCSFG]
  m_bsn_freeform: BsnFreeform,                // [CCSFG]
  m_customer_style_rtv: CustomerStyleRtv,     // [CCSFG]
  m_bsn_mst_custom_bill_rtv: BsnMstCustomBillRtv, // [CCSFG]
  m_sv_visit_entry_rtv: SvVisitEntryRtv,       // [CCSFG]
  m_bsn_goods_bom_rtv: BsnGoodsBomRtv,         // [CCSFG]
  m_sorder_bsn_mst_mix_rpt: SorderBsnMstMix,   // [CCSFG]
  m_customer_cret_rtv: CustomerCretRtv,        // [CCSFG]
  m_customer_bsn_goods_rtv: CustomerBsnGoodsRtv, // [CCSFG]
  m_customer_use_style_rtv: CustomerUseStyleRtv, // [CCSFG]
  m_customer_base_mng: CustomerBaseMng, // [CCSFG]
  m_customer_shop_rtv: CustomerShopRtv,        // [CCSFG]
  m_customer_mng_rtv: CustomerMngRtv,          // [CCSFG]
  m_customer_shop_tick_rtv: CustomerShopTickRtv, // [CCSFG]
  m_customer_tick_rtv: CustomerTickRtv, // [CCSFG]
  m_customer_shop_pnt_rtv: CustomerShopPntRtv, // [CCSFG]
  m_customer_pnt_rtv: CustomerPntRtv, // [CCSFG]
  m_bsn_gd_pcost_cret: BsnGdPcostCret, // [CCSFG] 조회만 (정산·원가 저장은 §25 S 결과 후)
  m_bsn_mst_term_avg_rpt: BsnMstTermAvgRpt, // [CCSFG] 실적보고만 (인건비·구매비 등록은 §25 S 결과 후)
  m_bsn_target_cret: BsnTargetCret, // [CCSFG] 목표 조회·소모품 분석 (목표 등록은 §25 S 결과 후)
  m_main_expense_rtv: MainExpenseRtv, // [CCSFG] 현황·매장별 통합 조회 (등록은 §25 S 결과 후)
  m_shop_money_rtv: ShopMoneyRtv, // [CCSFG] 현금흐름·시재금 현황·보유액 조회 (보유액 저장은 §25 S 결과 후)
  m_shop_bankbook_rtv: ShopBankbookRtv, // [CCSFG] 거래 내역·계좌별 잔액 조회 (저장·통장 등록은 §25 S 결과 후)
  m_suser_dtl_rtv: SuserDtlRtv, // [CCSFG] 직원 내역 조회 (직원 권한설정 저장은 §25 S 결과 후)
  m_card_loan_compare: CardLoanCompare, // [CCSFG] 일자별 비교 내역 (카드사 입금은 ERP 연결 서버 SH_KRP)
  m_bsn_gd_mng_rtv: BsnGdMngRtv,              // [CCSFG]
  m_bsn_dst_term: BsnDstTerm,
  m_stt_bsn_crg_acq: SttBsnCrgCard,
  m_stt_bsn_gd: SttBsnGd,
  m_stt_bsn_crg: SttBsnCrg,  
  m_abc_menu_rtv: AbcMenuReport,
  m_deadstock_menu_rtv: DeadStock,
  m_day_of_week: DayOfWeekRtv,
  m_weather_bsn: WthrSales,
  m_bi_store_check: BiStoreCheck,  // [CCSFG] 비즈니스 인사이트
  m_bi_goal_forecast: BiGoalForecast,  // [CCSFG] 비즈니스 인사이트
  m_bi_price_effect: BiPriceEffect,  // [CCSFG] 비즈니스 인사이트
  m_bi_new_goods: BiNewGoods,  // [CCSFG] 비즈니스 인사이트
  m_bi_staff_hour: BiStaffHour,  // [CCSFG] 비즈니스 인사이트
  m_sssgAnalysis: SssgAnalysis, 
  m_bsn_mst_hq_rtv: BsnMstHqRtv,
  m_rfm_analysis: RfmAnalysis,
  m_daypart_analysis: DaypartAnalysis,
  m_bakery_waste_rtv: BakeryWasteRtv,
  m_bakery_loss_audit: BakeryLossAudit,
  m_bakery_prep_guide: BakeryPrepGuide,
  m_shop_perfomance: ShopBenchmark,
  m_shop_audit_entry_rtv: StoreAuditReport,
  m_shop_pnl_sim: ShopPnlSim,
  m_shop_positioning: ShopPositioning,
  m_cust_retention: CustRetentionAnalysis,
  m_customer_salesmix: CustomerSalesMix,
  m_customer_profile: CustomerProfile360,
  m_customer_points: CustomerPoints,
  m_customer_credit: CustomerCredit,
  m_market_basket: MarketBasket,
  m_customer_coupon: CustomerCoupon,
  m_customer_visit: CustomerVisit,
  m_customer_sms: SmsSend,
  m_atv_trend: AtvTrendAnalysis,
  m_promo_effect: PromoEffectAnalysis,
  m_prepaid_card_rtv: PrepaidCardRtv,
  m_bsn_voucher_rtv: BsnVoucherRtv,
  m_if_unierp: IfUnierpRtv,
  m_if_duzon: IfDuzonRtv,
  m_etax_cret: EtaxCret,
  m_bsn_mlt_rtv: BsnMltRtv,
  m_bsn_rct_event_rtv: BsnRctEventRtv,
  m_kakao_bsn_crg_rtv: KakaoGiftRtv,
  m_kakao_pay_bsn_crg_rtv: KakaoBsnCrgRtv,
  m_foodcourt_stt_rtv: FoodcourtSttRtv,
  m_good_cret: GoodsCret,
  m_good_retail_cret: GoodsRetailCret,
  m_goods_kind_cret: GoodsKindCret,
  m_customer_cret: CustomerCret,
  m_customer_minor_cret: CustomerMinorCret,
  m_goods_easy_cret: GoodsEasyCret,
  m_goods_ai_trans: GoodsAiTrans,
  m_goods_vrf: GoodsVrf,
  m_goods_soldout_mng: GoodsSoldoutMng,
  m_good_tablet_cret: GoodsTabletCret,
  m_pos_printer_gd_cret: PrinterGdCret,
  m_goods_add_fct_cret: GoodsAddFctCret,
  m_goods_kiosk_opt_map: GoodsKioskOptMapCret,
  m_suser_cret: SuserCret,
  m_suser_minor_cret: SuserMinorCret,
  m_shop_cret: ShopCret,
  m_shop_master_cret: ShopMasterCret,
  m_hsb_cret: HsbCret,
  m_pos_cret: PosCret,
  m_discount_minor_cret: DiscountMinorCret,
  m_discount_cret: DiscountCret,
  m_del_pps_cret_new: DelPpsCret,
  m_stable_cret: StableCret,
  m_stable_minor_cret: StableMinorCret,
  m_voucher_cret: VoucherCret,
  m_gift_coupon_cret: GiftCouponCret,
  m_online_crg_code_cret: OnlineCrgCodeCret,
  m_prepaid_card_rate_cret: PrepaidCardRateCret,
  m_shop_audit_cret: ShopAuditCret,
  m_shop_tm_minor_cret: ShopTmMinorCret,
  m_goods_image_cret: GoodsImageCret,
  m_promotion_cret: PromotionCret,
  m_delivery_templete: BmTemplateConfig,
  ccsfg_db_status: DbStatus,       // [CCSFG 2026-12-03] 사이드바 하단 [DB 상태](주인 계정만) — 메뉴 DB 없음
  ccsfg_dev_history: DevHistory,   // [CCSFG] 사이드바 하단 [개발 이력](CC 계정만)이 openSheet 로 직접 호출 — 메뉴 DB 없음
  m_ddl_change_mng: DdlChangeMng,  // 사이드바 메뉴 없음 — 대시보드 우상단 "DDL 관리" 버튼이 openSheet로 직접 호출
  m_qr_card_issue: QrCardIssue,    // 사이드바 메뉴 없음 — 대시보드 우상단 "QR 발행" 버튼이 openSheet로 직접 호출
  m_sct_dp_cret: SctDpCret,
  m_good_excel_cret: GoodsExcelCret,
  m_barcode_label_mng: LabelPrint,
  m_bbs_cret: BbsCret,
  m_suser_work_rtv: SuserWorkRtv,
  m_suser_work_sum: SuserWorkSum,
  m_suser_salary_rtv: SuserSalaryRtv,
  m_suser_salary: SuserSalaryCret,
  m_suser_schedule: SuserScheduleCret,
  m_suser_env: SuserEnvCret,
  m_suser_work_skd_cret: SuserWorkSkdCret,
  m_suser_work_mon: SuserWorkSchedule,
  m_suser_work_cret: SuserWorkCret,
  m_expense_entry_cret: ExpenseEntryCret,
  m_expense_cret: ExpenseCret,
  m_expense_minor_cret: ExpenseMinorCret, // [CCSFG]
  m_expense_pnl_rtv: ExpensePnlRtv,
  m_expense_pnl_trend: ExpensePnlTrend,
  m_expense_entry_day: ExpenseEntryDayRtv, // [CCSFG]
  m_expense_entry_shop_rtv: ExpenseEntryShopRtv, // [CCSFG]
  m_suw_expense_cret: SuwExpenseRtv, // [CCSFG]
  m_sua_cret: SuaCret, // [CCSFG]
  m_suw_cret: SuwCret, // [CCSFG]
  m_suw_rtv_term_all: SuwRtvTermAll, // [CCSFG]
  m_suw_rtv_term: SuwRtvTerm, // [CCSFG]
  m_suw_rtv_day: SuwRtvDay, // [CCSFG]
  m_suser_salary_analysis: SuserSalaryAnalysis, // [CCSFG] 인건비 관리 (PB 메뉴 m_인건비관리 — ccsfgMenuMap 별칭) 1단계
  m_hq_goods_bom_giftset_cret: GiftsetStockRtv, // [CCSFG] 선물세트 재고분석 (PB 메뉴 이름은 cret, 여는 창은 조회 w_hq_goods_bom_giftset_rtv)
  m_68: GiftsetStockCret, // [CCSFG] 선물세트 재고관리 (PB 메뉴 m_68 → w_hq_goods_bom_giftset_cret)
  m_goods_rename_cret: GoodsRenameCret, // [CCSFG] 상품명칭 등록
  m_unit_cret: UnitCret, // [CCSFG] 단위 등록
  m_goods_pattern_cret: GoodsPatternCret, // [CCSFG] 상품 유형 등록
  m_goods_rst_cret: GoodsRstCret, // [CCSFG] 상품 예약 등록 (PB 메뉴 m_goods_add_fct_cret — ccsfgMenuMap 별칭) 1단계
  m_shoppt_cret: ShopptCret, // [CCSFG] 매장 유형 등록
  m_shop_asset_cret: ShopAssetCret, // [CCSFG] 매장 자산 등록
  m_shop_sv_cret: ShopSvCret, // [CCSFG] 슈퍼바이저 관리
  m_shop_info_rtv: ShopInfoRtv, // [CCSFG] 매장 정보 조회 (메뉴 m_매장정보조회 → ccsfgMenuMap)
  m_commoncd_mng: CommoncdCret, // [CCSFG] 공통코드 등록
  m_van_cret: VanCret, // [CCSFG] VAN 등록
  m_card_info_cret: CardInfoCret, // [CCSFG] 카드사 등록
  m_prt_cret: PrinterCret, // [CCSFG] 프린터 장치 등록 (2026-11-18 브랜드·매장 골라 저장)
  m_cardreader_cret: CardreaderCret, // [CCSFG] MSR 장치 등록
  m_customer_style_cret: CustomerStyleCret, // [CCSFG] 방문객 유형 등록
  m_bsn_close_suw: BsnCloseSuw, // [CCSFG] 근태 마감 관리
  m_bsn_close: BsnClose, // [CCSFG] 등록 마감 관리
  m_cs_pnt_check: CustomerPntCheck, // [CCSFG] 고객포인트 검증 (CC·CCSFG 계정만)
  m_customer_merge_cret: CustomerMergeCret, // [CCSFG] 고객통합 (CC·CCSFG 계정만)
  m_department_entry_cret: DepartmentEntryCret, // [CCSFG] 기안 관리 (1단계: 조회·기안 분석)
  m_component_cret: ComponentCret, // [CCSFG] 화면 디자인 관리 (매장 POS 설정 › 화면 버튼)
  m_pos_printer_cret: PosPrinterCret, // [CCSFG] 포스 프린터 관리
  m_63: PrintFormEventCret, // [CCSFG] 영수증 이벤트 관리 (PB 메뉴 ID m_63)
  m_print_event_amt: PrintFormAmtCret, // [CCSFG] 영수증 금액 이벤트(매장)
  m_expense_entry: ExpenseEntryIdRtv, // [CCSFG]
  m_stock_rtv: StockRtv,
  m_stock_term_rtv: StockTermRtv,
  m_prs_sorder_rtv: PrsSorderRtv,
  m_stock_adjust_rtv: StockAdjustRtv,
  m_stock_adjust_id_cret: StockAdjustIdCret,
  m_prs_sorder_cret: PrsSorderCret,
  m_stock_adjust_entry_cret: StockAdjustEntryCret,
  m_stock_book_day_vrf: StockBookDayVrfCret,
  m_stock_book_user_cret: StockBookUserCret,
  m_stock_move_cret: StockMoveCret,
  m_product_cret: ProductCret,
  m_product_entry_cret: ProductEntryCret,
  m_product_entry_rtv: ProductEntryRtv,
};

/* ── 메뉴 ID → SVG 아이콘 매핑 ── */
const menuIcons = {
  m_business: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/>
    </svg>
  ),
  m_analisis: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="7"/>
      <line x1="16.5" y1="16.5" x2="22" y2="22"/>
      <polyline points="8 13 10 10 12 12 14 8"/>
    </svg>
  ),
  m_analysis: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="7"/>
      <line x1="16.5" y1="16.5" x2="22" y2="22"/>
      <polyline points="8 13 10 10 12 12 14 8"/>
    </svg>
  ),
  m_bsn_mng: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2"/>
    </svg>
  ),
  m_newsorder: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 10V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16v-2"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>
    </svg>
  ),
  m_cs_mng: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/>
    </svg>
  ),
  m_eps_mng: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 10h20"/><path d="M6 14h2"/><path d="M12 14h6"/>
    </svg>
  ),
  m_suser_work: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
    </svg>
  ),
  m_stock: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 002 2h16a2 2 0 002-2v-6l-3.45-6.89A2 2 0 0016.76 4H7.24a2 2 0 00-1.79 1.11z"/>
    </svg>
  ),
  m_product: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/>
    </svg>
  ),
  m_gd_mng: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>
    </svg>
  ),
  m_env_mng: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>
    </svg>
  ),
  m_shop_mng: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
    </svg>
  ),
};

const defaultIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/>
  </svg>
);

/* 사이드바 하단 사용자 매뉴얼 링크 */
// [CCSFG] 사용자 매뉴얼은 CCSFG 사이트 안에 함께 배포 (frontend/public/manual, 규칙 CLAUDE.md §21)
const MANUAL_URL = `${import.meta.env.BASE_URL}manual/index.html`;
const QUICK_MANUAL_URL = `${import.meta.env.BASE_URL}manual/quick.html`;   // [2026-11-18] 화면 안내서(화면 그림 + 짧은 설명) — 두 번째 매뉴얼
const manualIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z"/>
  </svg>
);

/* CC 마스터(개발자) 전용 버튼 — 대시보드 우상단의 DDL 관리 / QR 발행이 함께 쓴다 */
const CC_MASTER_BTN_STYLE = {
  display: 'flex', alignItems: 'center', gap: 6,
  padding: '6px 12px', border: '1px solid #7c3aed', borderRadius: 6,
  background: '#ede9fe', color: '#6d28d9', fontSize: 12, fontWeight: 700,
  cursor: 'pointer', boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
};

const ChevronIcon = ({ open }) => (
  <svg
    width="14" height="14" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    className={`menu-chevron ${open ? 'open' : ''}`}
  >
    <polyline points="9 18 15 12 9 6" />
  </svg>
);

/* ── 사이드바 접기/펼치기 아이콘 ── */
const SidebarToggleIcon = ({ collapsed }) => (
  <svg
    width="18" height="18" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
    style={{
      transition: 'transform 0.3s ease',
      transform: collapsed ? 'rotate(180deg)' : 'rotate(0deg)',
    }}
  >
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <line x1="9" y1="3" x2="9" y2="21" />
    <polyline points="14 9 12 12 14 15" />
  </svg>
);


/* ── sessionStorage 키 ── */
const SS_TABS = 'ccsfg_openTabs';
const SS_ACTIVE = 'ccsfg_activeTab';

const loadSavedTabs = () => {
  try {
    const raw = sessionStorage.getItem(SS_TABS);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
};
const loadSavedActive = () => sessionStorage.getItem(SS_ACTIVE) || null;

const MDI = ({ user, onLogout }) => {
  const { apiFetch } = useAbort();
  const [menus, setMenus] = useState([]);
  /* [2026-12-03] 메뉴 찾기(이름·초성) · 즐겨찾기(☆, 이 PC 계정별) */
  const [menuQuery, setMenuQuery] = useState('');
  const [favIds, setFavIds] = useState(() => loadFav(user?.username));
  const toggleFav = (id) => setFavIds((p) => {
    const n = p.includes(id) ? p.filter((x) => x !== id) : [...p, id];
    saveFav(user?.username, n);
    return n;
  });
  const [openTabs, setOpenTabs] = useState(loadSavedTabs);
  const [activeTabId, setActiveTabId] = useState(loadSavedActive);
  const [expandedMenu, setExpandedMenu] = useState(null);
  const [weather, setWeather] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [closeAllConfirm, setCloseAllConfirm] = useState(false);
  // [CCSFG] CC 계정 [SQL 보기] — 지금 화면 메뉴 ID 를 렌더 중에 알려 둔다(새 화면이 처음 조회할 때부터 그 화면으로 기록되도록, 화면 effect 보다 먼저)
  const ccSql = isCcOwnerUser(user);   // 아이디가 정확히 CC·CCSFG 인 계정만 (2026-10-16 사용자 지시)
  setSqlViewContext({ cc: ccSql, screen: ccSql ? (activeTabId || '') : '' });
  setActiveScreen(activeTabId || '');   // [조회 중단] — 지금 화면에서 보낸 요청만 취소하도록 (fetchUtils)
  // [CCSFG] 파일(엑셀) 저장 권한 — 지금 화면(메뉴 ID·제목). 메뉴 ID 가 없으면 메인 화면 (fileSavePerm.js)
  setFileSaveScreen(activeTabId || '', openTabs.find(t => t.id === activeTabId)?.name || '');
  const [fileSaveMsg, setFileSaveMsg] = useState('');
  useEffect(() => {
    const ctrl = new AbortController();
    setFileSavePerm(null);
    apiFetchRaw('/api/menu/file-save', {}, { signal: ctrl.signal })
      .then((d) => { if (d) setFileSavePerm(d); })
      .catch((err) => { if (err.name !== 'AbortError') console.error('파일 저장 권한 로드 실패:', err); });
    const onDenied = (e) => setFileSaveMsg(String(e.detail || ''));
    window.addEventListener(FILE_SAVE_DENIED_EVENT, onDenied);
    return () => { ctrl.abort(); window.removeEventListener(FILE_SAVE_DENIED_EVENT, onDenied); };
  }, [user]);
  const [sqlOpen, setSqlOpen] = useState(false);
  const [sqlMenu, setSqlMenu] = useState(null);   // 공통 오른쪽 버튼 메뉴 위치 (표(DataGrid) 밖: PB 양식·차트 등)
  useEffect(() => {   // [2026-12-03] 모든 사용자 — [❓ 이 화면 설명]. SQL 보기·그림 저장은 아래 메뉴에서 ccSql 일 때만
    const onOpen = () => { setSqlMenu(null); setSqlOpen(true); };
    const onCtx = (e) => {
      if (e.defaultPrevented) return;                                    // DataGrid 등 자체 메뉴가 있는 곳
      const el = e.target instanceof Element ? e.target : null;
      if (!el || !el.closest('.page-content') || el.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (String(window.getSelection?.() || '')) return;                  // 글자 선택 중이면 브라우저 메뉴(복사)
      e.preventDefault();
      setSqlMenu({ x: e.clientX, y: e.clientY });
    };
    window.addEventListener(SQL_VIEW_EVENT, onOpen);
    document.addEventListener('contextmenu', onCtx);
    return () => { window.removeEventListener(SQL_VIEW_EVENT, onOpen); document.removeEventListener('contextmenu', onCtx); };
  }, []);
  // [2026-11-18] 화면 안내서 그림 저장 — 지금 화면을 '<메뉴ID>.png' 로 (메뉴가 닫힌 뒤 찍도록 잠깐 기다림) → frontend/public/manual/shots/ 에 넣는다
  const activeIdRef = useRef(activeTabId);
  activeIdRef.current = activeTabId;
  useEffect(() => {
    if (!ccSql) return undefined;
    const onShot = () => setTimeout(() => {
      captureManualShot(activeIdRef.current)
        .then(({ fileName }) => setFileSaveMsg(`'${fileName}' 를 저장했습니다.
이 파일을 frontend/public/manual/shots/ 폴더에 넣으면 화면 안내서에 그림이 나옵니다.`))
        .catch((e) => setFileSaveMsg(`그림 저장 실패: ${e.message}`));
    }, 200);
    window.addEventListener(MANUAL_SHOT_EVENT, onShot);
    return () => window.removeEventListener(MANUAL_SHOT_EVENT, onShot);
  }, [ccSql]);
  /* ── [2026-12-03] 오른쪽 도움말 칸 (HelpPanel.jsx) — 화면 설명 · 등록 순서 안내 ── */
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpMode, setHelpMode] = useState('screen');
  const [docMenu, setDocMenu] = useState(null);       // 설명을 볼 메뉴 (처음 = 지금 화면)
  const [wizardId, setWizardId] = useState('');
  useEffect(() => { setDocMenu(activeTabId); }, [activeTabId]);   // 다른 화면으로 가면 설명도 따라감
  useEffect(() => {
    const on = (e) => {
      const d = e.detail || {};
      setHelpMode(d.mode === 'wizard' ? 'wizard' : 'screen');
      if (d.mode === 'wizard') setWizardId(d.id || '');
      else setDocMenu(activeIdRef.current);
      setHelpOpen(true);
    };
    window.addEventListener(HELP_EVENT, on);
    return () => window.removeEventListener(HELP_EVENT, on);
  }, []);

  /* ── [2026-12-03] 화면 오류 자동 기록 — 스크립트 오류·처리 안 된 비동기 오류 (화면 그리다 멈춤은 PageErrorBoundary, 오류 창은 AlertDialog) ── */
  const openTabsRef = useRef(openTabs);
  openTabsRef.current = openTabs;
  useEffect(() => {
    installGlobalErrorReport(() => {
      const id = activeIdRef.current || '';
      return { screen: id, screenNm: (openTabsRef.current || []).find((x) => x.id === id)?.name || '' };
    });
  }, []);

  // 대시보드 "기본 매장" (대리점·admin 전용) — 새로 여는 화면의 브랜드·매장 초기값으로 사용
  const [prefShop, setPrefShop] = useState(() => loadPrefShop(user));

  /* ── 메뉴 스크롤 영역 / 현재 펼쳐진 대분류 DOM 참조 ── */
  const menuNavRef = useRef(null);
  const expandedGroupRef = useRef(null);

  /* ── 대분류를 펼쳤을 때 하위 메뉴가 화면 아래로 잘리면 자동 스크롤 ──
     (하위 메뉴가 많은 그룹은 펼쳐도 아래쪽이 안 보여서 스크롤을 놓치기 쉬움) */
  useEffect(() => {
    if (!expandedMenu || sidebarCollapsed) return;
    // 펼침 애니메이션(max-height 0.25s)이 끝난 뒤 실제 높이로 계산
    const timer = setTimeout(() => {
      const nav = menuNavRef.current;
      const el = expandedGroupRef.current;
      if (!nav || !el) return;
      const navRect = nav.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      if (elRect.bottom <= navRect.bottom) return;          // 이미 다 보임
      // 아래를 최대한 보이게 하되, 대분류 제목이 위로 넘어가지 않는 선까지만
      const delta = Math.min(elRect.bottom - navRect.bottom, elRect.top - navRect.top);
      if (delta > 0) nav.scrollBy({ top: delta, behavior: 'smooth' });
    }, 280);
    return () => clearTimeout(timer);
  }, [expandedMenu, sidebarCollapsed]);

  /* ── 탭 상태 → sessionStorage 동기화 ── */
  useEffect(() => {
    try {
      sessionStorage.setItem(SS_TABS, JSON.stringify(openTabs.map(t => ({ id: t.id, name: t.name }))));
    } catch {}
  }, [openTabs]);

  useEffect(() => {
    try {
      if (activeTabId) sessionStorage.setItem(SS_ACTIVE, activeTabId);
      else sessionStorage.removeItem(SS_ACTIVE);
    } catch {}
  }, [activeTabId]);

  /* ── 기본 매장 → sessionStorage 동기화 (이번 로그인 동안만 유지) ── */
  useEffect(() => { savePrefShop(user, prefShop); }, [prefShop]);

  /* ── 날씨 API 호출 (로그인 시 1회) ──
     [CCSFG] 날씨 위젯은 webCC 전용 기능(PB 없음) → 조회·표시하지 않음 */
  useEffect(() => {
    if (!SHOW_WEATHER) return undefined;
    const ctrl = new AbortController();
    (async () => {
      try {
        const data = await apiFetchRaw('/api/weather/today', {}, { signal: ctrl.signal });
        if (!data) return;
        setWeather(data);
      } catch (err) {
        if (err.name !== 'AbortError') console.error('날씨 로드 실패:', err);
      }
    })();
    return () => ctrl.abort();
  }, [user]);

  useEffect(() => {
    (async () => {
      try {
        // [CCSFG 2026-12-07] 모바일 화면이 없어(App.jsx MOBILE_REDIRECT=false) 휴대폰도 PC 화면을 쓴다 → 메뉴도 늘 PC('P').
        //   전에는 휴대폰이면 'M' 을 달라고 해서 메뉴가 하나도 오지 않았다(왼쪽 메뉴 비어 보임, 🎤 도 화면을 못 찾음)
        const platform = 'P';
        const data = await apiFetch('/api/menu', { platform, ccu_st: user?.ccu_st || '' });
        if (!data) return; // aborted
        let menuData = Array.isArray(data) ? data : [];
        // CC 아이디 전용 메뉴 필터링 (rule-based 로그인이 아닌 경우 제거)
        if (!isCcUser(user)) {
          menuData = menuData.map(p => ({
            ...p,
            children: (p.children || []).filter(c => !CC_ONLY_MENUS.has(c.id)),
          })).filter(p => p.children?.length > 0 || !p.parent_yn);
        }
        // [CCSFG 2026-11-13 사용자 지시] 하위 메뉴가 모두 '미사용'(ccsfgMenuMap.CCSFG_UNUSED_MENUS)인 대메뉴는 왼쪽 메뉴에서 숨김
        //   (예: 수발주관리HQ). 하위 메뉴가 하나라도 사용이면 그대로 보이고, 미사용 메뉴는 지금처럼 '미사용' 표시.
        menuData = menuData.filter(p => !(p.children?.length && p.children.every(c => CCSFG_UNUSED_MENUS.has(c.id))));
        setMenus(menuData);
      } catch (err) {
        console.error("메뉴 로드 실패:", err);
      }
    })();
  }, [user]);

  const openSheet = (menu) => {
    if (!openTabs.find(tab => tab.id === menu.id)) {
      setOpenTabs([...openTabs, menu]);
    }
    setActiveTabId(menu.id);
  };

  /* ── [2026-12-03] 메뉴ID 로 화면 열기 — 도움말 칸 위자드 [화면 열기] · 매뉴얼 창(BroadcastChannel) · 주소 ?open= ── */
  const findMenu = useCallback((id) => {
    for (const p of menus || []) {
      if (p.id === id) return { menu: p, parent: null };
      const c = (p.children || []).find((x) => x.id === id);
      if (c) return { menu: c, parent: p };
    }
    return null;
  }, [menus]);
  const menuInfo = useCallback((id) => {
    const f = findMenu(id);
    if (!f) return null;
    return { name: f.menu.name, path: f.parent ? `${f.parent.name} › ${f.menu.name}` : f.menu.name,
      ok: !!resolvePage(id) && !CCSFG_UNUSED_MENUS.has(id) };
  }, [findMenu]);
  const openSheetRef = useRef(openSheet);
  openSheetRef.current = openSheet;
  const openMenuById = useCallback((id, tab) => {
    const info = menuInfo(id);
    if (!info?.ok) return false;
    openSheetRef.current(findMenu(id).menu);
    if (tab) requestScreenTab(id, tab);
    return true;
  }, [menuInfo, findMenu]);
  const openMenuRef = useRef(openMenuById);
  openMenuRef.current = openMenuById;
  useEffect(() => {   // 매뉴얼(다른 브라우저 탭)의 [화면 열기] — 열었으면 ok 로 답한다
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const ch = new BroadcastChannel(HELP_CHANNEL);
    ch.onmessage = (e) => {
      const m = e.data || {};
      if (m.type !== 'open') return;
      const ok = openMenuRef.current(m.menu, m.tab);
      ch.postMessage({ type: 'ack', nonce: m.nonce, ok });
      if (ok) { try { window.focus(); } catch { /* 브라우저가 막을 수 있음 */ } }
    };
    return () => ch.close();
  }, []);
  const openParamDone = useRef(false);
  useEffect(() => {   // 주소 ?open=메뉴ID&tab= (매뉴얼에서 프로그램 창이 없을 때) — 메뉴를 읽은 뒤 한 번
    if (openParamDone.current || !menus?.length) return;
    openParamDone.current = true;
    try {
      const q = new URLSearchParams(window.location.search);
      const id = q.get('open');
      if (!id) return;
      openMenuRef.current(id, q.get('tab') || '');
      window.history.replaceState(null, '', window.location.pathname);
    } catch { /* 무시 */ }
  }, [menus]);

  const closeSheet = (e, id) => {
    if (e) e.stopPropagation();
    const remainTabs = openTabs.filter(tab => tab.id !== id);
    setOpenTabs(remainTabs);
    if (activeTabId === id) {
      setActiveTabId(remainTabs.length > 0 ? remainTabs[remainTabs.length - 1].id : null);
    }
  };

  /* ── 열린 화면 전체 닫기 (탭 바 우측 휴지통) → 대시보드로 복귀 ── */
  const closeAllSheets = () => {
    setCloseAllConfirm(false);
    setOpenTabs([]);
    setActiveTabId(null);
  };

  // ★ [최적화] 대시보드 컴포넌트 판별 (파트너 vs 매장 vs 본사)
  //   파트너는 담당 본사가 여러 개(headquarters.p_id) → 매출 대신 매장 개점 현황을 본다.
  //   auth_type='partner'(ca_security 인증)가 우선, 하위호환으로 ccu_st='P'도 인정.
  const isPartnerDashboard = user?.auth_type === 'partner' || user?.ccu_st === 'P';
  const isShopDashboard = !isPartnerDashboard && user?.shop_id && user.shop_id !== 'ALL';
  // CC 마스터(개발자) 로그인 계정 — 규칙 기반 로그인(CC/CC2/CCAK 등). main.py의 _auth_rule_based와 동일 기준.
  // 매장 고정 계정(ccu_st S/U)이어도 DashboardShop이 뜰 수 있어, 대시보드 종류와 무관하게 판정한다.
  const isCcMaster = isCcUser(user);

  /* ── 대시보드 "기본 매장" (대리점·admin 계정 전용) ──
     여기서 고른 브랜드·지사·매장으로 user 를 덮어써(pageUser) 업무 화면에 넘긴다.
     화면들은 filters 초기값을 user.h_id/s_id/b_id/shop_id 에서 가져오므로 화면 수정 없이 자동 선택된다.
     · 권한 판단은 ccu_st 기준이라 shop_id 를 덮어써도 권한에 영향 없음
     · 대시보드 선택(isShopDashboard)·메뉴·날씨는 원본 user 그대로 사용
     · 매장이 잠긴 계정(ccu_st S/U)은 고를 수 없으므로 제외 (PageToolbar 잠금 규칙과 동일) */
  const canPrefShop = (isPartnerDashboard || isCcMaster) && !['S', 'U'].includes(user?.ccu_st || '');
  const prefActive = canPrefShop && !!prefShop?.s_id;   // 브랜드까지 골라야 적용
  const pageUser = useMemo(() => (
    prefActive
      ? { ...user, h_id: prefShop.h_id, s_id: prefShop.s_id, b_id: prefShop.b_id || '', shop_id: prefShop.shop_id || 'ALL' }
      : user
  ), [user, prefActive, prefShop]);

  /* ── [2026-12-07] 🎤 말로 화면 찾기 — 연 탭에 매장·기간을 넣어 다시 그리고 [조회] 를 누른다 ──
     tabVoice[메뉴ID] = { nonce, user, term } : user = 말한 매장으로 덮어쓴 pageUser, term = 기간(ScreenContext → DateRangePicker)
     화면마다 고치지 않는다 — 화면은 원래대로 user 에서 매장을, 툴바 기간 칸이 term 을 받고, [조회] 는 툴바 버튼을 누른다 */
  const [tabVoice, setTabVoice] = useState({});
  const voiceMenus = useMemo(() => {
    const out = [];
    for (const p of menus || []) for (const c of p.children || []) {
      if (resolvePage(c.id) && !CCSFG_UNUSED_MENUS.has(c.id)) out.push({ id: c.id, name: c.name, path: `${p.name} › ${c.name}` });
    }
    return out;
  }, [menus]);
  const canVoiceShop = !['S', 'U'].includes(user?.ccu_st || '') && !!pageUser?.h_id;
  const getVoiceShops = useCallback(async () => {
    if (!canVoiceShop) return null;
    const subs = (await apiFetchRaw('/api/business/subsidiaries', { h_id: pageUser.h_id })) || [];
    const lists = await Promise.all(subs.filter((b) => b.h_id === pageUser.h_id).map((b) =>
      apiFetchRaw('/api/business/shops', { h_id: b.h_id, s_id: b.s_id, b_id: '' })
        .then((d) => (d || []).map((x) => ({ ...x, h_id: b.h_id, s_id: b.s_id })))
        .catch(() => [])));
    return lists.flat();
  }, [canVoiceShop, pageUser?.h_id]);
  const runVoice = useCallback(({ id, term, shop }) => {
    const base = pageUser || user;
    const u = shop && canVoiceShop ? { ...base, h_id: shop.h_id, s_id: shop.s_id, b_id: '', shop_id: shop.value } : base;
    const nonce = Date.now();
    setTabVoice((prev) => ({ ...prev, [id]: { nonce, user: u, term: term || null } }));
    if (!openMenuRef.current(id)) return;
    // 화면이 다시 그려지고 매장·기간이 들어간 뒤 툴바 [조회] — 버튼이 켜질 때까지 최대 8초
    const t0 = Date.now();
    const tryClick = () => {
      const b = document.querySelector(`[data-tab="${CSS.escape(id)}"] .page-content button.toolbar-btn.search`);
      if (b && !b.disabled) { b.click(); return; }
      if (Date.now() - t0 < 8000) setTimeout(tryClick, 300);
    };
    setTimeout(tryClick, 1500);
  }, [pageUser, user, canVoiceShop]);

  const handlePrefShopChange = (f) => setPrefShop({
    h_id: f.h_id || '', s_id: f.s_id || '', b_id: f.b_id || '', shop_id: f.shop_id || 'ALL',
  });

  // DDL 관리·QR 발행 버튼은 CC 아이디 전용 — CC2·CCAK·CCG 등 다른 CC 마스터 계정에는 숨김
  // (세션 username 은 입력 그대로 저장되므로 대소문자 무시 비교)
  const isCcOwner = isCcOwnerUser(user);

  // CC 아이디 전용 버튼 — 기본 매장 바가 있으면 바 우측, 없으면 대시보드 우상단
  const ccMasterButtons = isCcOwner && (
    <>
      <button
        type="button"
        onClick={() => openSheet({ id: 'm_ddl_change_mng', name: 'DB 변경관리(DDL)' })}
        title="DB 변경관리(DDL) 등록/승인/적용 — CC 전용"
        style={CC_MASTER_BTN_STYLE}
      >
        🛠️ DDL 관리
      </button>
      <button
        type="button"
        onClick={() => openSheet({ id: 'm_qr_card_issue', name: 'QR 카드 발행' })}
        title="사전제작 테이블 QR 카드 발행 (인쇄소 발주용) — CC 전용"
        style={CC_MASTER_BTN_STYLE}
      >
        🔳 QR 발행
      </button>
    </>
  );

  /* [2026-12-03] 메뉴 찾기 결과 · 즐겨찾기 묶음 */
  const menuHits = useMemo(() => {
    if (!menuQuery.trim()) return [];
    const out = [];
    (menus || []).forEach((p) => (p.children || []).forEach((c) => {
      if (matchMenu(c.name, menuQuery) || matchMenu(p.name, menuQuery)) out.push({ c, p });
    }));
    return out.slice(0, 60);
  }, [menus, menuQuery]);
  const favMenus = useMemo(() => favIds.map((id) => {
    for (const p of menus || []) { const c = (p.children || []).find((x) => x.id === id); if (c) return { c, p }; }
    return null;
  }).filter(Boolean), [favIds, menus]);
  const renderMenuItem = (c, parentName) => (
    <div key={`${parentName || ''}${c.id}`}
         className={`menu-item ${activeTabId === c.id ? 'active' : ''}${!resolvePage(c.id) ? ' not-ready' : ''}${CCSFG_UNUSED_MENUS.has(c.id) ? ' unused' : ''}${parentName ? ' menu-item-flat' : ''}`}
         title={CCSFG_UNUSED_MENUS.has(c.id) ? '신화푸드 메뉴 사용 조사(2026-10-13)에서 미사용으로 답한 메뉴입니다.' : undefined}
         onClick={() => openSheet(c)}>
      <span className="menu-item-dot" />
      <span className="menu-item-name">{parentName && <span className="menu-item-parent">{parentName} › </span>}{c.name}</span>
      {CCSFG_UNUSED_MENUS.has(c.id)
        ? <span className="menu-unused-badge">미사용</span>
        : (!resolvePage(c.id) && <span className="menu-not-ready-icon">🔒</span>)}
      <span role="button" tabIndex={-1} className={`menu-fav-star${favIds.includes(c.id) ? ' on' : ''}`}
            title={favIds.includes(c.id) ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기 (메뉴 맨 위에 고정)'}
            onClick={(e) => { e.stopPropagation(); toggleFav(c.id); }}>{favIds.includes(c.id) ? '★' : '☆'}</span>
    </div>
  );

  return (
    <div className="webcc-mdi-layout">
      {/* ── 좌측 사이드바 ── */}
      <aside className={`webcc-sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <div className="sidebar-logo">
          {!sidebarCollapsed && (
            <>
              {/* [CCSFG] SFG 워드마크 (공식 로고 수령 시 교체) */}
              <span className="logo-text-wrap sfg-logo">
                <span className="sfg-wordmark">SFG</span>
                <span className="logo-server">CUBE-CENTER{user.cc_id ? ` · ${user.cc_id.toUpperCase()}` : ''}</span>
              </span>
            </>
          )}
          <button
            className="sidebar-toggle-btn"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            title={sidebarCollapsed ? '메뉴 펼치기' : '메뉴 접기'}
          >
            <SidebarToggleIcon collapsed={sidebarCollapsed} />
          </button>
        </div>

        {/* ── 날씨 위젯 ── */}
        {SHOW_WEATHER && weather && weather.avg_ta != null && (
          <div className="sidebar-weather">
            <span className="weather-icon">
              {{ SUNNY: '☀️', CLOUDY: '☁️', RAIN: '🌧️', SNOW: '❄️', HEAVY_RAIN: '⛈️' }[weather.weather_cd] || '☀️'}
            </span>
            {!sidebarCollapsed && (
              <>
                <span className="weather-region">{weather.stn_nm || '서울'}</span>
                <span className="weather-temp">{weather.avg_ta}℃</span>
                <span className="weather-desc">{weather.weather_nm}</span>
                <span className="weather-date">({weather.source === 'realtime' ? '현재날씨' : '어제날씨'})</span>
              </>
            )}
          </div>
        )}

        {!sidebarCollapsed && (
          <div className="user-profile">
            <div className="user-info">
              <span className="user-avatar">{(user.username || '?')[0].toUpperCase()}</span>
              <div className="user-name-wrap">
                <span className="user-name">{user.ccu_nm || user.username}</span>
                {user.ccu_nm && <span className="user-id">{user.username}</span>}
                {user.ccu_st && <span className="user-role">{{A:'관리자',P:'파트너',H:'본사',B:'브랜드',R:'지사',S:'매장',U:'업로드전용',V:'슈퍼바이저'}[user.ccu_st] || user.ccu_st}</span>}
              </div>
            </div>
            <button onClick={onLogout} className="mini-logout-btn">로그아웃</button>
          </div>
        )}
        {sidebarCollapsed && (
          <div className="user-profile collapsed-profile">
            <span className="user-avatar" title={user.ccu_nm || user.username}>
              {(user.username || '?')[0].toUpperCase()}
            </span>
            <button onClick={onLogout} className="mini-logout-btn collapsed-logout" title="로그아웃">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
              </svg>
            </button>
          </div>
        )}

        {!sidebarCollapsed && <div className="sidebar-section-label">메뉴</div>}
        {!sidebarCollapsed && (
          <div className="menu-search">
            <ClearableInput value={menuQuery} onChange={(e) => setMenuQuery(e.target.value)} onClear={() => setMenuQuery('')}
              placeholder="메뉴 찾기 (예: 취소, ㅊㅅ)" className="placeholder-faint"
              onKeyDown={(e) => {
                if (e.key === 'Escape') setMenuQuery('');
                if (e.key === 'Enter') { const h = menuHits.find((x) => resolvePage(x.c.id)) || menuHits[0]; if (h) { openSheet(h.c); setMenuQuery(''); } }
              }}
              style={{ height: 28, fontSize: 12, width: '100%' }} />
          </div>
        )}

        <nav className="mdi-menu" ref={menuNavRef}>
          {!sidebarCollapsed && menuQuery.trim() && (
            <div className="menu-group menu-search-result">
              {menuHits.length
                ? menuHits.map(({ c, p }) => renderMenuItem(c, p.name))
                : <div className="menu-search-empty">찾는 메뉴가 없습니다.</div>}
            </div>
          )}
          {!sidebarCollapsed && !menuQuery.trim() && favMenus.length > 0 && (
            <div className="menu-group menu-fav-group">
              <div className="menu-fav-title">★ 즐겨찾기</div>
              {favMenus.map(({ c }) => renderMenuItem(c))}
            </div>
          )}
          {!(menuQuery.trim() && !sidebarCollapsed) && menus.map(p => (
            <div key={p.id} className="menu-group"
                 ref={expandedMenu === p.id ? expandedGroupRef : null}>
              {sidebarCollapsed ? (
                /* ── 접힌 상태: 아이콘만 표시, 클릭 시 펼침 ── */
                <div
                  className={`menu-parent collapsed-parent ${expandedMenu === p.id ? 'expanded' : ''}`}
                  onClick={() => {
                    setSidebarCollapsed(false);
                    setExpandedMenu(p.id);
                  }}
                  title={p.name}
                >
                  <span className="menu-icon">{menuIcons[p.id] || menuIcons[CCSFG_ICON_ALIAS[p.id]] || defaultIcon}</span>
                </div>
              ) : (
                /* ── 펼친 상태: 기존과 동일 ── */
                <>
                  <div
                    className={`menu-parent ${expandedMenu === p.id ? 'expanded' : ''}`}
                    onClick={() => setExpandedMenu(expandedMenu === p.id ? null : p.id)}
                  >
                    <div className="menu-parent-left">
                      <span className="menu-icon">{menuIcons[p.id] || menuIcons[CCSFG_ICON_ALIAS[p.id]] || defaultIcon}</span>
                      <span className="menu-label">{p.name}</span>
                    </div>
                    <ChevronIcon open={expandedMenu === p.id} />
                  </div>
                  <div className={`menu-children ${expandedMenu === p.id ? 'open' : ''}`}>
                    {p.children.map((c, i, arr) => (
                      <React.Fragment key={c.id}>
                        {i > 0 && c.menu_group !== undefined
                               && c.menu_group !== arr[i - 1].menu_group && (
                          <div className="menu-divider" />
                        )}
                        {/* [2026-10-23 사용자 지시] 메뉴 사용 조사 '미사용' 메뉴는 🔒 대신 '미사용' 표시 · [2026-12-03] ☆ 즐겨찾기 (renderMenuItem) */}
                        {renderMenuItem(c)}
                      </React.Fragment>
                    ))}
                  </div>
                </>
              )}
            </div>
          ))}
        </nav>

        {/* ── 사이드바 하단: 사용자 매뉴얼 (새 창) ── */}
        <div className="sidebar-footer">
          {/* [CCSFG] 개발 이력 — 아이디가 정확히 CC·CCSFG 인 계정(isCcOwner)에게만. 서버도 아니면 403 (dev_history_router.py) */}
          {isCcOwner && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => openSheet({ id: 'ccsfg_dev_history', name: '개발 이력' })}
              onKeyDown={(e) => { if (e.key === 'Enter') openSheet({ id: 'ccsfg_dev_history', name: '개발 이력' }); }}
              className={`menu-parent sidebar-manual-link${sidebarCollapsed ? ' collapsed-parent' : ''}`}
              title="개발 이력 — 예전 프로그램과 달라진 점 (아이디 CC·CCSFG 전용)"
            >
              <div className="menu-parent-left">
                <span className="menu-icon">🛠</span>
                {!sidebarCollapsed && <span className="menu-label">개발 이력</span>}
              </div>
            </div>
          )}
          {/* [2026-12-03] DB 상태 — 막힘·오래 열린 트랜잭션·예약 작업 (주인 계정만, 서버도 403) */}
          {isCcOwner && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => openSheet({ id: 'ccsfg_db_status', name: 'DB 상태' })}
              onKeyDown={(e) => { if (e.key === 'Enter') openSheet({ id: 'ccsfg_db_status', name: 'DB 상태' }); }}
              className={`menu-parent sidebar-manual-link${sidebarCollapsed ? ' collapsed-parent' : ''}`}
              title="DB 상태 — 지금 막힘·오래 열린 트랜잭션·예약 작업 결과 (주인 계정 전용, 읽기만 함)"
            >
              <div className="menu-parent-left">
                <span className="menu-icon">🩺</span>
                {!sidebarCollapsed && <span className="menu-label">DB 상태</span>}
              </div>
            </div>
          )}
          {/* [2026-12-03] 도움말 칸 — 등록 순서 안내(위자드) · 이 화면 설명 */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => openWizardHelp()}
            onKeyDown={(e) => { if (e.key === 'Enter') openWizardHelp(); }}
            className={`menu-parent sidebar-manual-link${sidebarCollapsed ? ' collapsed-parent' : ''}`}
            title="도움말 — 등록 순서 안내 · 이 화면 설명 (오른쪽 칸)"
          >
            <div className="menu-parent-left">
              <span className="menu-icon">❓</span>
              {!sidebarCollapsed && <span className="menu-label">도움말</span>}
            </div>
          </div>
          <a
            href={MANUAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`menu-parent sidebar-manual-link${sidebarCollapsed ? ' collapsed-parent' : ''}`}
            title="사용자 매뉴얼 (새 창)"
          >
            <div className="menu-parent-left">
              <span className="menu-icon">{manualIcon}</span>
              {!sidebarCollapsed && <span className="menu-label">매뉴얼</span>}
            </div>
          </a>
          <a
            href={QUICK_MANUAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`menu-parent sidebar-manual-link${sidebarCollapsed ? ' collapsed-parent' : ''}`}
            title="화면 안내서 — 화면 그림과 짧은 설명 (새 창)"
          >
            <div className="menu-parent-left">
              <span className="menu-icon">{manualIcon}</span>
              {!sidebarCollapsed && <span className="menu-label">화면 안내서</span>}
            </div>
          </a>
        </div>
      </aside>

      {/* ── 메인 영역 ── */}
      <main className="webcc-main">
        <div className="webcc-tab-bar">
          {/* 탭 목록만 가로 스크롤 — 전체닫기 버튼은 탭이 많아도 우측 끝에 고정 */}
          <div className="webcc-tab-list">
            {openTabs.map(tab => (
              <div key={tab.id}
                   className={`tab-item ${activeTabId === tab.id ? 'active' : ''}`}
                   onClick={() => setActiveTabId(tab.id)}>
                <span className="tab-label">{tab.name}</span>
                <span className="tab-close-x" onClick={(e) => closeSheet(e, tab.id)}>×</span>
              </div>
            ))}
          </div>
          <VoiceCommand menus={voiceMenus} getShops={canVoiceShop ? getVoiceShops : null} onRun={runVoice} />
          {openTabs.length > 0 && (
            <button
              type="button"
              className="tab-close-all-btn"
              onClick={() => setCloseAllConfirm(true)}
              title="열린 화면 전체 닫기"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M8 7V3.5A1.5 1.5 0 019.5 2h5A1.5 1.5 0 0116 3.5V7" />
              </svg>
            </button>
          )}
        </div>

        <div className="webcc-container">
          {/*
            ★ [핵심 최적화] 대시보드를 항상 마운트 상태로 유지한다.
            기존: openTabs.length === 0 ? <Dashboard/> : <탭목록/>
              → 탭 열 때마다 대시보드 언마운트 → 탭 닫을 때 다시 마운트 → API 재호출
            변경: 대시보드 + 탭 컨텐츠를 모두 렌더링, display:none으로 숨김/표시만 전환
              → 컴포넌트 상태(데이터)가 유지되어 API 재호출 없음
          */}

          {/* 대시보드: 탭이 없을 때만 보이고, 탭이 열려도 언마운트되지 않음 */}
          <div style={{
            display: openTabs.length === 0 ? 'flex' : 'none',
            flexDirection: 'column',
            height: '100%',
            position: 'relative',
            // .webcc-container 위 여백을 업무 화면용으로 8px 로 줄였으므로 대시보드는 12px 더해 예전(20px) 위치 유지
            paddingTop: 12,
            boxSizing: 'border-box',
          }}>
            {/* 기본 매장 선택 바 (대리점·admin 전용) — CC 마스터 버튼은 바 우측에 */}
            {canPrefShop && (
              <PrefShopBar
                user={user}
                pref={prefShop}
                active={prefActive}
                onChange={handlePrefShopChange}
                onClear={() => setPrefShop(null)}
                rightSlot={ccMasterButtons}
              />
            )}
            {/* CC 아이디 전용 — 기본 매장 바가 없으면 대시보드 종류와 무관하게 우상단에 노출 */}
            {isCcOwner && !canPrefShop && (
              <div style={{
                position: 'absolute', top: 22, right: 16, zIndex: 20,   // 대시보드 paddingTop 12 반영 (예전 10)
                display: 'flex', alignItems: 'center', gap: 6,
              }}>
                {ccMasterButtons}
              </div>
            )}
            {/* 바 아래 남은 높이만 대시보드에 할당 (dash-wrap height:100% 넘침 방지) */}
            {/* [2026-12-07] .dash-scroll — 대시보드와 아래 '오늘 봐야 할 것' 을 한 스크롤에 (page-common.css) */}
            <div className="dash-scroll" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              {isPartnerDashboard
                ? <DashboardPartner user={user} />
                : isShopDashboard
                  ? <DashboardShop user={user} />
                  : <DashboardHQ user={user} />
              }
              {/* [2026-12-07] 오늘 봐야 할 것 — 어제 마감을 같은 요일 4주 평균과 비교, 카드를 누르면 그 매장·날짜로 화면 열기
                  사용자 지시(민감할 수 있음): 매장 계정(ccu_st S/U)에는 보이지 않고(서버도 403), 대시보드를 맨 아래까지 내려야 보인다 */}
              {!isPartnerDashboard && !['S', 'U'].includes(user?.ccu_st || '') && <InsightCards user={pageUser} onOpen={runVoice} />}
            </div>
          </div>

          {/* 업무 탭 컨텐츠 */}
          {openTabs.map(tab => {
            const PageComponent = resolvePage(tab.id);
            return (
              <div
                key={tab.id}
                data-tab={tab.id}
                style={{
                  display: activeTabId === tab.id ? 'flex' : 'none',
                  flexDirection: 'column',
                  height: '100%',
                }}
              >
                <div className="page-header"><h2>{tab.name}</h2></div>
                <div className="page-content" style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                  {PageComponent ? (
                    <ScreenContext.Provider value={{ screen: tab.id, screenNm: tab.name, user: user?.username || '', voiceTerm: tabVoice[tab.id]?.term || null }}>{/* [2026-12-03] 화면 정보 — 오류 기록·조회 기간 기억 */}
                    <PageErrorBoundary name={tab.id} title={tab.name}>{/* [2026-12-03] 화면 하나가 멈춰도 프로그램 전체가 하얘지지 않게 */}
                    <Suspense fallback={
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6b7280' }}>
                        화면 로딩 중...
                      </div>
                    }>
                      <PageComponent key={tabVoice[tab.id]?.nonce || 0} user={tabVoice[tab.id]?.user || pageUser} onClose={() => closeSheet(null, tab.id)} />
                    </Suspense>
                    </PageErrorBoundary>
                    </ScreenContext.Provider>
                  ) : (
                    <div style={{
                      flex: 1, display: 'flex', flexDirection: 'column',
                      alignItems: 'center', justifyContent: 'center',
                      padding: 40, color: '#6b7280', textAlign: 'center',
                    }}>
                      <div style={{ fontSize: 48, marginBottom: 16 }}>🚧</div>
                      <div style={{ fontSize: 18, fontWeight: 600, color: '#374151', marginBottom: 8 }}>
                        화면 준비 중입니다
                      </div>
                      <div style={{ fontSize: 13, color: '#9ca3af', lineHeight: 1.6 }}>
                        현재 개발이 진행 중인 화면입니다.<br />
                        빠른 시일 내에 만나보실 수 있도록 하겠습니다.
                      </div>
                      <div style={{
                        marginTop: 20, padding: '6px 14px', borderRadius: 6,
                        background: '#f3f4f6', fontSize: 11, color: '#9ca3af',
                        fontFamily: 'monospace',
                      }}>
                        {tab.id}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {helpOpen && (
        <HelpPanel mode={helpMode} setMode={setHelpMode} docMenu={docMenu} setDocMenu={setDocMenu}
          wizardId={wizardId} setWizardId={setWizardId} menuInfo={menuInfo} onOpenMenu={openMenuById}
          onClose={() => setHelpOpen(false)} />
      )}

      <ConfirmDialog
        show={closeAllConfirm}
        type="warning"
        message={`열린 화면 ${openTabs.length}개를 모두 닫으시겠습니까?\n저장하지 않은 내용은 사라집니다.`}
        confirmLabel="모두 닫기"
        onConfirm={closeAllSheets}
        onCancel={() => setCloseAllConfirm(false)}
      />

      {/* [CCSFG] 표 밖 영역 오른쪽 버튼 — [❓ 이 화면 설명](모든 사용자, 2026-12-03) · CC 주인 [SQL 보기]·[안내서 그림 저장] */}
      {sqlMenu && (
        <>
          <div className="context-menu-overlay" onClick={() => setSqlMenu(null)} onContextMenu={(e) => { e.preventDefault(); setSqlMenu(null); }} />
          <div className="context-menu" style={{ left: sqlMenu.x, top: sqlMenu.y }}>
            <div className="context-menu-item" onClick={() => { setSqlMenu(null); openScreenHelp(); }}>❓ 이 화면 설명</div>
            {ccSql && (<>
              <div className="context-menu-divider" />
              <div className="context-menu-item" onClick={openSqlView}>🧾 SQL 보기</div>
              <div className="context-menu-item" onClick={() => { setSqlMenu(null); openManualShot(); }}>🖼 안내서 그림 저장</div>
            </>)}
          </div>
        </>
      )}
      <SqlViewDialog show={sqlOpen} onClose={() => setSqlOpen(false)} />
      <AlertDialog show={!!fileSaveMsg} message={fileSaveMsg} type="warning" onClose={() => setFileSaveMsg('')} />
    </div>
  );
};

export default MDI;