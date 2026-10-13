import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import { useAbort, apiFetchRaw } from './fetchUtils';
import ConfirmDialog from './ConfirmDialog';
import PrefShopBar from './PrefShopBar';
import { loadPrefShop, savePrefShop } from './prefShop';
import './mdi.css';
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
const ExpensePnlRtv = lazy(() => import('./ExpensePnlRtv'));
const ExpensePnlTrend = lazy(() => import('./ExpensePnlTrend'));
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
  m_bsn_dst_term: BsnDstTerm,
  m_stt_bsn_crg_acq: SttBsnCrgCard,
  m_stt_bsn_gd: SttBsnGd,
  m_stt_bsn_crg: SttBsnCrg,  
  m_abc_menu_rtv: AbcMenuReport,
  m_deadstock_menu_rtv: DeadStock,
  m_day_of_week: DayOfWeekRtv,
  m_weather_bsn: WthrSales,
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
  m_expense_pnl_rtv: ExpensePnlRtv,
  m_expense_pnl_trend: ExpensePnlTrend,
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
const MANUAL_URL = 'https://www.cube-tech.co.kr/manual/webcc';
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
const SS_TABS = 'webcc_openTabs';
const SS_ACTIVE = 'webcc_activeTab';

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
  const [openTabs, setOpenTabs] = useState(loadSavedTabs);
  const [activeTabId, setActiveTabId] = useState(loadSavedActive);
  const [expandedMenu, setExpandedMenu] = useState(null);
  const [weather, setWeather] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [closeAllConfirm, setCloseAllConfirm] = useState(false);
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

  /* ── 날씨 API 호출 (로그인 시 1회) ── */
  useEffect(() => {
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
        const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
                         || window.innerWidth <= 768;
        const platform = isMobile ? 'M' : 'P';
        const data = await apiFetch('/api/menu', { platform, ccu_st: user?.ccu_st || '' });
        if (!data) return; // aborted
        let menuData = Array.isArray(data) ? data : [];
        // CC 아이디 전용 메뉴 필터링 (rule-based 로그인이 아닌 경우 제거)
        const isCcUser = ['master', 'date_pw', 'admin', 'bixdev'].includes(user?.auth_type);
        if (!isCcUser) {
          menuData = menuData.map(p => ({
            ...p,
            children: (p.children || []).filter(c => !CC_ONLY_MENUS.has(c.id)),
          })).filter(p => p.children?.length > 0 || !p.parent_yn);
        }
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
  const isCcMaster = ['master', 'date_pw', 'admin', 'bixdev'].includes(user?.auth_type);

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

  const handlePrefShopChange = (f) => setPrefShop({
    h_id: f.h_id || '', s_id: f.s_id || '', b_id: f.b_id || '', shop_id: f.shop_id || 'ALL',
  });

  // DDL 관리·QR 발행 버튼은 CC 아이디 전용 — CC2·CCAK·CCG 등 다른 CC 마스터 계정에는 숨김
  // (세션 username 은 입력 그대로 저장되므로 대소문자 무시 비교)
  const isCcOwner = isCcMaster && (user?.username || '').trim().toUpperCase() === 'CC';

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

  return (
    <div className="webcc-mdi-layout">
      {/* ── 좌측 사이드바 ── */}
      <aside className={`webcc-sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <div className="sidebar-logo">
          {!sidebarCollapsed && (
            <>
              <span className="logo-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>
                </svg>
              </span>
              <span className="logo-text-wrap">
                CubeCenter
                {user.cc_id && <span className="logo-server">{user.cc_id.toLowerCase()}</span>}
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
        {weather && weather.avg_ta != null && (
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

        <nav className="mdi-menu" ref={menuNavRef}>
          {menus.map(p => (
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
                  <span className="menu-icon">{menuIcons[p.id] || defaultIcon}</span>
                </div>
              ) : (
                /* ── 펼친 상태: 기존과 동일 ── */
                <>
                  <div
                    className={`menu-parent ${expandedMenu === p.id ? 'expanded' : ''}`}
                    onClick={() => setExpandedMenu(expandedMenu === p.id ? null : p.id)}
                  >
                    <div className="menu-parent-left">
                      <span className="menu-icon">{menuIcons[p.id] || defaultIcon}</span>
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
                        <div className={`menu-item ${activeTabId === c.id ? 'active' : ''}${!PAGE_MAP[c.id] ? ' not-ready' : ''}`}
                             onClick={() => openSheet(c)}>
                          <span className="menu-item-dot" />
                          {c.name}
                          {!PAGE_MAP[c.id] && <span className="menu-not-ready-icon">🔒</span>}
                        </div>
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
          <a
            href={MANUAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`menu-parent sidebar-manual-link${sidebarCollapsed ? ' collapsed-parent' : ''}`}
            title="webCC 사용자 매뉴얼 (새 창)"
          >
            <div className="menu-parent-left">
              <span className="menu-icon">{manualIcon}</span>
              {!sidebarCollapsed && <span className="menu-label">매뉴얼</span>}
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
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              {isPartnerDashboard
                ? <DashboardPartner user={user} />
                : isShopDashboard
                  ? <DashboardShop user={user} />
                  : <DashboardHQ user={user} />
              }
            </div>
          </div>

          {/* 업무 탭 컨텐츠 */}
          {openTabs.map(tab => {
            const PageComponent = PAGE_MAP[tab.id];
            return (
              <div
                key={tab.id}
                style={{
                  display: activeTabId === tab.id ? 'flex' : 'none',
                  flexDirection: 'column',
                  height: '100%',
                }}
              >
                <div className="page-header"><h2>{tab.name}</h2></div>
                <div className="page-content" style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                  {PageComponent ? (
                    <Suspense fallback={
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6b7280' }}>
                        화면 로딩 중...
                      </div>
                    }>
                      <PageComponent user={pageUser} onClose={() => closeSheet(null, tab.id)} />
                    </Suspense>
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

      <ConfirmDialog
        show={closeAllConfirm}
        type="warning"
        message={`열린 화면 ${openTabs.length}개를 모두 닫으시겠습니까?\n저장하지 않은 내용은 사라집니다.`}
        confirmLabel="모두 닫기"
        onConfirm={closeAllSheets}
        onCancel={() => setCloseAllConfirm(false)}
      />
    </div>
  );
};

export default MDI;