import React, { useState, useEffect } from 'react';
import { useAbort, apiFetchRaw } from './fetchUtils';
import './mdi.css';
import './weather_widget.css';  // 날씨

/* ── 업무 화면 컴포넌트 매핑 ── */
import DashboardShop from './DashboardShop';
import DashboardHQ from './DashboardHQ';
/*판매관리*/ 
import DayBsnRtv from './DayBsnRtv';
import BsnDtlDay from './BsnDtlDay';
import bmBgBcBdDay from './bmBgBcBdDay';
import sttBsnMst from './sttBsnMst';
import SttBsnMstCompare from './SttBsnMstCompare';
import BsnMstMonth from './BsnMstMonth';
import BsnMstTerm from './BsnMstTerm';
import SttBsnTm from './SttBsnTm';
import BsnCclTermAnalysis from './BsnCclTermAnalysis';
import BsnDstTerm from './BsnDstTerm';
import SttBsnCrgCard from './SttBsnCrgCard';
import SttBsnGd from './SttBsnGd';
import SttBsnCrg from './SttBsnCrg';
/*영업관리*/
import BsnAllGraphRtv from './BsnAllGraphRtv';
import AbcMenuReport from './AbcMenuReport';
import DeadStock from './DeadStock';
import DayOfWeekRtv from './DayOfWeekRtv';
import WthrSales from './WthrSales';
/*본사경영분석*/
import SssgAnalysis from './SssgAnalysis';
import BsnMstHqRtv from './BsnMstHqRtv';
import BsnMstShopTerm from './BsnMstShopTerm';
import RfmAnalysis from './RfmAnalysis';
import DaypartAnalysis from './DaypartAnalysis';
import ShopBenchmark from './ShopBenchmark';
import StoreAuditReport from './StoreAuditReport';
import ShopPnlSim from './ShopPnlSim';
import ShopPositioning from './ShopPositioning';
import CustRetentionAnalysis from './CustRetentionAnalysis';
import AtvTrendAnalysis from './AtvTrendAnalysis';
import PromoEffectAnalysis from './PromoEffectAnalysis';

import CcUserCretRtv from './CcUserCretRtv';
/*기타 조회*/
import PrepaidCardRtv from './PrepaidCardRtv';
import BsnVoucherRtv from './BsnVoucherRtv';
import BsnMltRtv from './BsnMltRtv';
import BsnRctEventRtv from './BsnRctEventRtv';
import KakaoBsnCrgRtv from './KakaoBsnCrgRtv';
import KakaoGiftRtv from './KakaoGiftRtv';
import FoodcourtSttRtv from './FoodcourtSttRtv';
/*기준정보*/
import GoodsCret from './GoodsCret';
import GoodsRetailCret from './GoodsRetailCret';
import GoodsKindCret from './GoodsKindCret';
import GoodsEasyCret from './GoodsEasyCret';
import GoodsVrf from './GoodsVrf';
import GoodsSoldoutMng from './GoodsSoldoutMng';
import PrinterGdCret from './PrinterGdCret';
import GoodsAddFctCret from './GoodsAddFctCret';
import ShopCret from './ShopCret';
import ShopMasterCret from './ShopMasterCret';
import HsbCret from './HsbCret';
import PosCret from './PosCret';
import SuserCret from './SuserCret';
import SuserMinorCret from './SuserMinorCret';
import DiscountMinorCret from './DiscountMinorCret';
import DiscountCret from './DiscountCret';
import DelPpsCret from './DelPpsCret';
import StableCret from './StableCret';
import StableMinorCret from './StableMinorCret';
import VoucherCret from './VoucherCret';
import ShopTmMinorCret from './ShopTmMinorCret';
import GoodsImageCret from './GoodsImageCret';
import PromotionCret from './PromotionCret';
import GoodsExcelCret from './GoodsExcelCret';
import LabelPrint from './LabelPrint';
import BmTemplateConfig from './BmTemplateConfig';
import SctDpCret from './SctDpCret';
import BbsCret from './BbsCret';
/*근태관리*/
import SuserWorkRtv from './SuserWorkRtv';
import SuserSalaryRtv from './SuserSalaryRtv';
import SuserSalaryCret from './SuserSalaryCret';
import SuserScheduleCret from './SuserScheduleCret';
import SuserEnvCret from './SuserEnvCret';
import SuserWorkSkdCret from './SuserWorkSkdCret';
import SuserWorkMon from './SuserWorkMon';
/*재고관리*/
import StockRtv from './StockRtv';
import StockTermRtv from './StockTermRtv';
import PrsSorderRtv from './PrsSorderRtv';
import StockAdjustRtv from './StockAdjustRtv';
import StockAdjustIdCret from './StockAdjustIdCret';
import PrsSorderCret from './PrsSorderCret';
import StockAdjustEntryCret from './StockAdjustEntryCret';
import StockBookDayVrfCret from './StockBookDayVrfCret';
import StockBookUserCret from './StockBookUserCret';

/* CC 아이디 전용 메뉴 (auth_type이 rule-based인 경우만 표시) */
const CC_ONLY_MENUS = new Set(['m_delivery_templete']);

const PAGE_MAP = {
  m_day_bsn_rtv: DayBsnRtv,
  m_bsn_dtl_day: BsnDtlDay,
  m_bm_bg_bc_bd_day: bmBgBcBdDay,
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
  m_shop_perfomance: ShopBenchmark,
  m_shop_audit_entry_rtv: StoreAuditReport,
  m_shop_pnl_sim: ShopPnlSim,
  m_shop_positioning: ShopPositioning,
  m_cust_retention: CustRetentionAnalysis,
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
  m_goods_easy_cret: GoodsEasyCret,
  m_goods_vrf: GoodsVrf,
  m_goods_soldout_mng: GoodsSoldoutMng,
  m_pos_printer_gd_cret: PrinterGdCret,
  m_goods_add_fct_cret: GoodsAddFctCret,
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
  m_shop_tm_minor_cret: ShopTmMinorCret,
  m_goods_image_cret: GoodsImageCret,
  m_promotion_cret: PromotionCret,
  m_delivery_templete: BmTemplateConfig,
  m_sct_dp_cret: SctDpCret,
  m_good_excel_cret: GoodsExcelCret,
  m_barcode_label_mng: LabelPrint,
  m_bbs_cret: BbsCret,
  m_suser_work_rtv: SuserWorkRtv,
  m_suser_salary_rtv: SuserSalaryRtv,
  m_suser_salary: SuserSalaryCret,
  m_suser_schedule: SuserScheduleCret,
  m_suser_env: SuserEnvCret,
  m_suser_work_skd_cret: SuserWorkSkdCret,
  m_suser_work_mon: SuserWorkMon,
  m_stock_rtv: StockRtv,
  m_stock_term_rtv: StockTermRtv,
  m_prs_sorder_rtv: PrsSorderRtv,
  m_stock_adjust_rtv: StockAdjustRtv,
  m_stock_adjust_id_cret: StockAdjustIdCret,
  m_prs_sorder_cret: PrsSorderCret,
  m_stock_adjust_entry_cret: StockAdjustEntryCret,
  m_stock_book_day_vrf: StockBookDayVrfCret,
  m_stock_book_user_cret: StockBookUserCret,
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

  // ★ [최적화] 대시보드 컴포넌트 판별 (매장 vs 본사)
  const isShopDashboard = user?.shop_id && user.shop_id !== 'ALL';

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

        <nav className="mdi-menu">
          {menus.map(p => (
            <div key={p.id} className="menu-group">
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
      </aside>

      {/* ── 메인 영역 ── */}
      <main className="webcc-main">
        <div className="webcc-tab-bar">
          {openTabs.map(tab => (
            <div key={tab.id}
                 className={`tab-item ${activeTabId === tab.id ? 'active' : ''}`}
                 onClick={() => setActiveTabId(tab.id)}>
              <span className="tab-label">{tab.name}</span>
              <span className="tab-close-x" onClick={(e) => closeSheet(e, tab.id)}>×</span>
            </div>
          ))}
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
          }}>
            {isShopDashboard
              ? <DashboardShop user={user} />
              : <DashboardHQ user={user} />
            }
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
                    <PageComponent user={user} onClose={() => closeSheet(null, tab.id)} />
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
    </div>
  );
};

export default MDI;