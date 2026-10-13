import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
/* 대시보드/로그인/공통 다이얼로그는 초기 진입에 필수 → eager import.
   업무 화면은 메뉴 선택 시점에 동적 로딩 → React.lazy 로 분할. */
import DashboardShopMobile from './DashboardShopMobile';
import DashboardHQMobile from './DashboardHQMobile';
import FavoriteMenuSection from './FavoriteMenuSection';
import DataModeBadge from './DataModeBadge';
import LoginMobile from './LoginMobile';
import AttendMobile from './AttendMobile';
import { useAbort, apiFetchRaw } from './fetchUtils';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { setBriefOpenTab, setBriefOpen, briefOpenFromUrl, stopBrief } from './briefPlayer';

const DayBsnRtvMobile = lazy(() => import('./DayBsnRtvMobile'));
const RtSalesMixMobile = lazy(() => import('./RtSalesMixMobile'));
const SttBsnMstMobile = lazy(() => import('./SttBsnMstMobile'));
const AbcMenuMobile = lazy(() => import('./AbcMenuMobile'));
const SttBsnCrgMobile = lazy(() => import('./SttBsnCrgMobile'));
const SttBsnGdMobile = lazy(() => import('./SttBsnGdMobile'));
const DeadStockMobile = lazy(() => import('./DeadStockMobile'));
const DayOfWeekRtvMobile = lazy(() => import('./DayOfWeekRtvMobile'));
const WthrSalesMobile = lazy(() => import('./WthrSalesMobile'));
const BsnCclTermMobile = lazy(() => import('./BsnCclTermMobile'));
const BsnDstTermMobile = lazy(() => import('./BsnDstTermMobile'));
const BsnMstHqRtvMobile = lazy(() => import('./BsnMstHqRtvMobile'));
const BsnMstShopTermMobile = lazy(() => import('./BsnMstShopTermMobile'));
const StoreAuditMobile = lazy(() => import('./StoreAuditMobile'));
const GoodsCretMobile = lazy(() => import('./GoodsCretMobile'));
const GoodsRetailCretMobile = lazy(() => import('./GoodsRetailCretMobile'));
const GoodsKindCretMobile = lazy(() => import('./GoodsKindCretMobile'));
const DaypartAnalysisMobile = lazy(() => import('./DaypartAnalysisMobile'));
const GoodsSoldoutMngMobile = lazy(() => import('./GoodsSoldoutMngMobile'));
const PrsSorderCretMobile = lazy(() => import('./PrsSorderCretMobile'));
const StockRtvMobile = lazy(() => import('./StockRtvMobile'));
const StockHistoryRtvMobile = lazy(() => import('./StockHistoryRtvMobile'));
const StockAdjustEntryCretMobile = lazy(() => import('./StockAdjustEntryCretMobile'));
const StockAdjustEntryListMobile = lazy(() => import('./StockAdjustEntryListMobile'));
const PrepGuideMobile = lazy(() => import('./PrepGuideMobile'));
const StockMoveCretMobile = lazy(() => import('./StockMoveCretMobile'));
const ProductEntryCretMobile = lazy(() => import('./ProductEntryCretMobile'));
const StockBookDayVrfMobile = lazy(() => import('./StockBookDayVrfMobile'));
const StockBookUserMobile = lazy(() => import('./StockBookUserMobile'));
const NotifySettingMobile = lazy(() => import('./NotifySettingMobile'));
const KioskCtrlMobile = lazy(() => import('./KioskCtrlMobile'));
const GoodsTabletCretMobile = lazy(() => import('./GoodsTabletCretMobile'));
const StableQrCretMobile = lazy(() => import('./StableQrCretMobile'));
const ExpenseEntryCretMobile = lazy(() => import('./ExpenseEntryCretMobile'));
const BriefMobile = lazy(() => import('./BriefMobile'));

/**
 * App.jsx – webCC 모바일 앱 루트
 *
 * 구조:
 *   로그인 → 대시보드 전체화면 표시
 *   대시보드 헤더 ☰ 버튼 → 왼쪽 슬라이드 메뉴
 *   메뉴 소분류 선택 → 서브 화면 (뒤로가기로 대시보드 복귀)
 *   서브 화면에서도 ☰ 버튼으로 메뉴 접근 가능
 */

/* ── 모바일 화면 컴포넌트 매핑 ──
   새 모바일 화면 추가 시 여기에 등록
   key: SYS_MENU.MENU_ID, value: import한 컴포넌트 */
const PAGE_MAP = {
  m_day_bsn_rtv: DayBsnRtvMobile,
  m_rt_sales_mix: RtSalesMixMobile,
  m_stt_bsn_mst: SttBsnMstMobile,
  m_abc_menu_rtv: AbcMenuMobile,
  m_stt_bsn_crg: SttBsnCrgMobile,
  m_stt_bsn_gd: SttBsnGdMobile,
  m_dead_stock: DeadStockMobile,
  m_day_of_week_rtv: DayOfWeekRtvMobile,
  m_wthr_sales: WthrSalesMobile,
  m_bsn_ccl_term: BsnCclTermMobile,
  m_bsn_dst_term: BsnDstTermMobile,
  m_bsn_mst_hq_rtv: BsnMstHqRtvMobile,
  m_bsn_mst_shop_term_rtv: BsnMstShopTermMobile,
  m_StoreAudit_cret: StoreAuditMobile,
  m_good_cret: GoodsCretMobile,
  m_good_retail_cret: GoodsRetailCretMobile,
  m_goods_kind_cret: GoodsKindCretMobile,
  m_daypart_analysis: DaypartAnalysisMobile,
  m_goods_soldout_mng: GoodsSoldoutMngMobile,
  m_prs_sorder_cret: PrsSorderCretMobile,
  m_stock_rtv: StockRtvMobile,
  m_stock_history_rtv: StockHistoryRtvMobile,
  m_stock_book_day_vrf: StockBookDayVrfMobile,
  m_stock_book_user_cret: StockBookUserMobile,
  m_stock_adjust_entry_cret: StockAdjustEntryCretMobile,
  m_stock_adjust_entry_cret2: StockAdjustEntryListMobile,
  m_bakery_prep_guide: PrepGuideMobile,
  m_stock_move_cret: StockMoveCretMobile,
  m_product_entry_cret: ProductEntryCretMobile,
  m_kiosk_hw_mng: KioskCtrlMobile,
  m_good_tablet_cret: GoodsTabletCretMobile,
  m_stable_qr_cret: StableQrCretMobile,
  m_expense_entry_cret: ExpenseEntryCretMobile,
  _notify_setting: NotifySettingMobile,
  _ai_brief: BriefMobile,              // AI 매출 브리핑 (대시보드 카드·브리핑 도착 알림에서 연다)
};

const BRIEF_PAGE = { id: '_ai_brief', name: 'AI 매출 브리핑' };

/* ── 대분류별 아이콘 ── */
const MENU_ICONS = {
  m_business:   '📊',  m_analisis: '🔍',  m_analysis: '🔍',
  m_bsn_mng:    '💼',  m_newsorder:'📦',  m_cs_mng:   '👥',
  m_eps_mng:    '💳',  m_suser_work:'⏰', m_stock:    '📋',
  m_product:    '🔧',  m_gd_mng:   '🏷️',  m_env_mng:  '⚙️',
  m_shop_mng:   '🏪',
};

/* ── 색상 ── */
const BRAND = '#00c896';
const MENU_COLORS = [
  '#00c896','#2563eb','#f59e0b','#ef4444','#8b5cf6',
  '#ec4899','#06b6d4','#84cc16','#f97316','#6366f1',
];

/* PWA standalone 판별 (앱 모드에서만 뒤로가기 처리) */
const isStandalone = window.matchMedia('(display-mode: standalone)').matches
                  || window.navigator.standalone;

const App = () => {
  const [user, setUser]               = useState(null);
  const [checking, setChecking]       = useState(true);
  const [menus, setMenus]             = useState([]);
  const [menuOpen, setMenuOpen]       = useState(false);
  const [activePage, setActivePage]   = useState(() => {
    // 브리핑 알림을 눌러 앱이 새로 열린 경우 (?open=_ai_brief&d=날짜&slot=종류) — 아래 뒤로가기 처리가 주소를 지우기 전에 읽는다
    const fromPush = briefOpenFromUrl(window.location.href);
    if (fromPush) { setBriefOpen(fromPush); return BRIEF_PAGE; }
    // 새로고침 시 이전 화면 복원
    try {
      const saved = sessionStorage.getItem('webcc_activePage');
      return saved ? JSON.parse(saved) : null;
    } catch { return null; }
  });
  const [expandedGroup, setExpandedGroup] = useState(null);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [favorites, setFavorites] = useState([]);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [sessionExpired, setSessionExpired] = useState(false);
  const { apiFetch } = useAbort();

  // 세션 만료 이벤트 리스너 (fetchUtils에서 401 감지 시 dispatch)
  useEffect(() => {
    const onExpired = () => setSessionExpired(true);
    window.addEventListener('webcc:session-expired', onExpired);
    return () => window.removeEventListener('webcc:session-expired', onExpired);
  }, []);

  /* ── PWA 뒤로가기: refs (popstate 핸들러에서 최신 상태 참조용) ── */
  const activePageRef = useRef(activePage);
  const showExitRef = useRef(false);
  const userRef = useRef(user);
  userRef.current = user;
  const loginBackRef = useRef(0);          // 로그인 화면 뒤로가기 타임스탬프
  const [toastMsg, setToastMsg] = useState('');


  // activePage 변경 시 sessionStorage에 저장
  useEffect(() => {
    if (activePage) {
      sessionStorage.setItem('webcc_activePage', JSON.stringify(activePage));
    } else {
      sessionStorage.removeItem('webcc_activePage');
    }
  }, [activePage]);

  /* ── 세션 체크 ── */
  useEffect(() => {
    apiFetch('/api/auth/me')
      .then(u => { if (u) setUser(u); })
      .catch(() => {})  // 미인증 시 LoginMobile 표시
      .finally(() => setChecking(false));
  }, []);

  /* ── 메뉴 + 즐겨찾기 로드 (동일 useAbort에서 순차 호출 금지 → apiFetchRaw 사용) ── */
  useEffect(() => {
    if (!user) return;
    const ccu_st = user.ccu_st || '';
    const ctrl = new AbortController();
    const opts = { signal: ctrl.signal };
    Promise.all([
      apiFetchRaw('/api/menu', { platform: 'M', ccu_st }, opts),
      apiFetchRaw('/api/menu/favorites', null, opts),
    ]).then(([menuData, favData]) => {
      setMenus(Array.isArray(menuData) ? menuData : []);
      setFavorites(Array.isArray(favData) ? favData : []);
    }).catch(e => {
      if (e.name === 'AbortError') return;
      setMenus([]); setFavorites([]);
    });
    return () => ctrl.abort();
  }, [user]);

  /* ── 즐겨찾기 토글 (★ 클릭) ── */
  const toggleFavorite = useCallback(async (e, menuId, menuNm) => {
    e.stopPropagation();
    try {
      const result = await apiFetch('/api/menu/favorites', null, {
        method: 'POST',
        body: JSON.stringify({ menu_id: menuId }),
      });
      if (!result) return; // aborted
      if (result.action === 'added') {
        setFavorites(prev => [...prev, {
          menu_id: menuId, menu_nm: menuNm, sort_no: prev.length + 1,
        }]);
      } else {
        setFavorites(prev => prev.filter(f => f.menu_id !== menuId));
      }
    } catch (err) {
      console.error('즐겨찾기 토글 실패:', err);
    }
  }, [apiFetch]);

  /* ── ref 즉시 동기화 래퍼 (useEffect 지연 없이 즉시 반영) ── */
  const setActivePageSync = useCallback((val) => {
    activePageRef.current = val;
    setActivePage(val);
  }, []);
  const setShowExitSync = useCallback((val) => {
    showExitRef.current = val;
    setShowExitConfirm(val);
  }, []);

  /* ── 메뉴 선택 → 서브 화면 ── */
  const openMenu = useCallback((child) => {
    setActivePageSync(child);
    setMenuOpen(false);
    setExpandedGroup(null);
  }, []);

  /* ── AI 매출 브리핑 화면 열기 (대시보드 카드: tab='list' | 'settings') ── */
  const openBrief = useCallback((tab) => {
    setBriefOpenTab(tab);
    openMenu(BRIEF_PAGE);
  }, [openMenu]);

  /* ── 알림을 눌렀는데 앱이 이미 열려 있으면 서비스워커가 메시지로 알려준다 (sw-push.js) ── */
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    const onMsg = (e) => {
      if (e.data?.type !== 'webcc-open' || e.data.page !== BRIEF_PAGE.id) return;
      const args = briefOpenFromUrl(e.data.url || '') || { tab: 'list' };
      setBriefOpen(args);
      setActivePageSync(null);            // 이미 브리핑 화면이면 새 날짜·종류로 다시 열리게
      setTimeout(() => openMenu(BRIEF_PAGE), 0);
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, [openMenu, setActivePageSync]);

  /* ── 일반 브라우저: ?open= 주소를 지워 새로고침 때 다시 열리지 않게 ── */
  useEffect(() => {
    if (window.location.search.includes('open=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    }
  }, []);

  /* ── 대시보드로 돌아가기 ── */
  const goHome = useCallback(() => {
    setActivePageSync(null);
    setMenuOpen(false);
    setExpandedGroup(null);
  }, []);

  /* ── PWA 앱 전용 뒤로가기 처리 (웹 브라우저에서는 무시) ──
     1. 서브 화면 → 대시보드로 이동
     2. 대시보드 → 종료 오버레이
     3. 종료 오버레이 → 오버레이 제거
     ──
     pushState 대신 forward()로 히스토리 복원 (Android PWA 차단 회피) */
  useEffect(() => {
    if (!isStandalone) return;

    // 1. 앱 진입 시 URL에 안전한 쿠션(#main)을 만들어 둡니다.
    if (window.location.hash !== '#main') {
      window.history.replaceState(null, '', window.location.pathname);
      window.history.pushState(null, '', '#main');
    }

    const popHandler = () => {
      // forward()로 인해 다시 #main으로 돌아왔을 때 발생하는 이벤트는 무시
      if (window.location.hash === '#main') return;

      // 로그인 화면: 첫 번째 → 토스트, 2초 내 두 번째 → 앱 종료
      if (!userRef.current) {
        const now = Date.now();
        if (now - loginBackRef.current < 2000) {
          window.history.go(-1); // 남은 히스토리까지 소비 → 앱 종료
          return;
        }
        loginBackRef.current = now;
        window.history.forward();
        setToastMsg('두 번 더 누르면 앱이 종료됩니다.');
        setTimeout(() => setToastMsg(''), 2000);
        return;
      }

      // 뒤로가기 시 pushState 대신 forward()로 원위치 (Android PWA 차단 회피)
      window.history.forward();

      if (showExitRef.current) {
        setShowExitSync(false);              // 3. 오버레이 제거
      } else if (activePageRef.current) {
        goHome();                            // 1. 서브 → 대시보드
      } else {
        setShowExitSync(true);               // 2. 대시보드 → 오버레이
      }
    };

    window.addEventListener('popstate', popHandler);
    return () => window.removeEventListener('popstate', popHandler);
  }, []);

  /* ── 종료/로그아웃 오버레이 ── */
  const doLogout = useCallback(() => {
    stopBrief();
    sessionStorage.clear();
    apiFetchRaw('/api/auth/logout', null, { method: 'POST' })
      .catch(() => {})
      .finally(() => { setUser(null); setShowExitConfirm(false); });
  }, []);

  const exitDialog = showExitConfirm ? (
    <div style={st.exitOverlay}>
      <div style={st.exitDialog}>
        <div style={st.exitIcon}>{isStandalone ? '👋' : '🔓'}</div>
        <div style={st.exitTitle}>
          {isStandalone ? '앱을 종료하시겠습니까?' : '로그아웃 하시겠습니까?'}
        </div>
        <div style={st.exitDesc}>
          {isStandalone
            ? '로그아웃 후 로그인 화면으로 이동합니다.'
            : '현재 세션이 종료되고 로그인 화면으로 이동합니다.'}
        </div>
        <div style={st.exitBtnRow}>
          <button type="button" style={st.exitBtnCancel} onClick={() => {
            setShowExitConfirm(false);
          }}>
            취소
          </button>
          <button type="button" style={st.exitBtnConfirm} onClick={doLogout}>
            {isStandalone ? '종료' : '로그아웃'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  /* ── 로딩 ── */
  if (checking) return (
    <div style={st.root}>
      <div style={st.loadingWrap}>
        <div style={st.spinner} />
        <span style={{ color: '#9ca3af', fontSize: 14 }}>로딩 중...</span>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    </div>
  );
  if (!user) return (
    <div style={st.root}>
      <LoginMobile onSuccess={(u) => setUser(u)} />
      {toastMsg && (
        <div style={st.toast}>{toastMsg}</div>
      )}
    </div>
  );

  // 근태 전용 계정(SUSER_ATTEND)은 다른 화면 진입 불가 — AttendMobile만 노출
  if (user?.role === 'SUSER_ATTEND') return (
    <div style={st.root}>
      <AttendMobile user={user} onLogout={() => setUser(null)} />
      {toastMsg && <div style={st.toast}>{toastMsg}</div>}
    </div>
  );

  const shopName = user.shop_nm || user.ccu_nm || user.username || '';

  /* ════════════════════════════════════════
     슬라이드 메뉴 (공통 - 오버레이)
  ════════════════════════════════════════ */
  const slideMenu = (
    <>
      {/* 배경 오버레이 */}
      {menuOpen && (
        <div style={st.overlay} onClick={() => setMenuOpen(false)} />
      )}
      {/* 슬라이드 패널 */}
      <div style={{
        ...st.slidePanel,
        transform: menuOpen ? 'translateX(0)' : 'translateX(-100%)',
      }}>
        {/* 패널 헤더 */}
        <div style={st.panelHeader}>
          <div>
            <div style={st.panelShopName}>{shopName}</div>
            <div style={st.panelUserId}>{user.username}</div>
          </div>
          <button style={st.panelCloseBtn} onClick={() => setMenuOpen(false)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* 홈(대시보드) 바로가기 */}
        <div style={st.panelHomeBtn} onClick={goHome}>
          <span style={{ fontSize: 18 }}>🏠</span>
          <span style={{ fontSize: 14, fontWeight: 600, color: '#111827' }}>홈 (대시보드)</span>
        </div>

        {/* 알림 설정 */}
        <div style={st.panelHomeBtn} onClick={() => openMenu({ id: '_notify_setting', name: '알림 설정' })}>
          <span style={{ fontSize: 18 }}>🔔</span>
          <span style={{ fontSize: 14, fontWeight: 600, color: '#111827' }}>알림 설정</span>
        </div>
        <div style={st.panelDivider} />

        {/* ★ 즐겨찾기 섹션 */}
        <FavoriteMenuSection
          favorites={favorites}
          setFavorites={setFavorites}
          activePage={activePage?.id || null}
          onMenuClick={(menuId) => {
            // menus에서 해당 child 객체 찾기
            let found = null;
            for (const g of menus) {
              const c = g.children?.find(ch => ch.id === menuId);
              if (c) { found = c; break; }
            }
            if (found) openMenu(found);
          }}
        />

        {/* 메뉴 목록 */}
        <div style={st.panelScroll}>
          {menus.length === 0 ? (
            <div style={st.menuEmpty}>등록된 메뉴가 없습니다.</div>
          ) : (
            menus.map((group, gi) => {
              const isOpen     = expandedGroup === group.id;
              const color      = MENU_COLORS[gi % MENU_COLORS.length];
              const icon       = MENU_ICONS[group.id] || '📁';
              const childCount = group.children?.length || 0;

              return (
                <div key={group.id}>
                  {/* 대분류 */}
                  <div
                    style={st.panelGroup}
                    onClick={() => setExpandedGroup(isOpen ? null : group.id)}
                  >
                    <div style={st.panelGroupLeft}>
                      <span style={{ ...st.panelGroupIcon, background: `${color}18` }}>
                        {icon}
                      </span>
                      <div>
                        <div style={st.panelGroupName}>{group.name}</div>
                        <div style={st.panelGroupCount}>{childCount}개</div>
                      </div>
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                      stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                      style={{
                        transition: 'transform 0.2s ease',
                        transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                      }}>
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </div>

                  {/* 소분류 */}
                  {isOpen && group.children?.length > 0 && (
                    <div style={{
                      ...st.panelChildList,
                      background: '#f9fafb',
                      borderLeft: `3px solid ${color}`,
                      marginLeft: 16,
                      borderRadius: '0 0 0 8px',
                    }}>
                      {group.children.map(child => {
                        const hasComp = !!PAGE_MAP[child.id];
                        const isActive = activePage?.id === child.id;
                        return (
                          <div
                            key={child.id}
                            style={{
                              ...st.panelChildItem,
                              ...(isActive ? { background: '#f0fdf9' } : {}),
                            }}
                            onClick={() => openMenu(child)}
                          >
                            <span style={{
                              ...st.panelChildDot,
                              background: isActive ? BRAND : (hasComp ? color : '#d1d5db'),
                            }} />
                            <span style={{
                              ...st.panelChildName,
                              color: isActive ? BRAND : (hasComp ? '#111827' : '#9ca3af'),
                              fontWeight: isActive ? 700 : 500,
                            }}>
                              {child.name}
                            </span>
                            <DataModeBadge menuId={child.id} />
                            {!hasComp && <span style={st.panelChildBadge}>준비 중</span>}
                            {/* ★ 즐겨찾기 토글 */}
                            <span
                              onClick={(e) => toggleFavorite(e, child.id, child.name)}
                              onTouchStart={(e) => e.stopPropagation()}
                              style={{
                                fontSize: 18, lineHeight: 1,
                                width: 32, height: 32,
                                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                cursor: 'pointer', flexShrink: 0,
                                color: favorites.some(f => f.menu_id === child.id)
                                  ? '#fbbf24' : '#d1d5db',
                              }}
                            >
                              {favorites.some(f => f.menu_id === child.id) ? '★' : '☆'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
        </div>

        {/* 로그아웃 */}
        <div style={st.panelFooter}>
          <button style={st.logoutBtn} onClick={() => {
            setMenuOpen(false);
            setShowExitSync(true);
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            로그아웃
          </button>
        </div>
      </div>
    </>
  );

  /* ════════════════════════════════════════
     ★ 대시보드 + 서브 화면을 모두 렌더링, display:none으로 전환
     → 대시보드가 언마운트되지 않아 API 재호출 없음 (PC Mdi.jsx 동일 패턴)
  ════════════════════════════════════════ */
  const isShopUser = user.ccu_st === 'S' || user.ccu_st === 'U';
  const PageComp = activePage ? PAGE_MAP[activePage.id] : null;
  const isComingSoon = activePage && !PageComp;

  return (
    <div style={st.root}>

      {/* ── 대시보드: 서브 화면이 없을 때만 보임, 항상 마운트 유지 ── */}
      <div style={{
        flex: 1, minHeight: 0, overflow: 'hidden',
        display: activePage ? 'none' : 'flex',
        flexDirection: 'column',
      }}>
        {isShopUser
          ? <DashboardShopMobile user={user} onMenuOpen={() => setMenuOpen(true)} onOpenBrief={openBrief} />
          : <DashboardHQMobile user={user} onMenuOpen={() => setMenuOpen(true)} onOpenBrief={openBrief} />
        }
      </div>

      {/* ── 등록된 서브 화면: 해당 화면 활성 시만 보임 ── */}
      {PageComp && (
        <div style={{
          flex: 1, minHeight: 0, overflow: 'hidden',
          display: 'flex', flexDirection: 'column',
        }}>
          <Suspense fallback={
            <div style={st.loadingWrap}>
              <div style={st.spinner} />
              <span style={{ color: '#9ca3af', fontSize: 13 }}>화면 로딩 중...</span>
            </div>
          }>
            <PageComp
              user={user}
              onBack={goHome}
              onMenuOpen={() => setMenuOpen(true)}
            />
          </Suspense>
        </div>
      )}

      {/* ── 미등록 화면 (준비 중) ── */}
      {isComingSoon && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={st.subHeader}>
            <button style={st.headerBtn} onClick={() => setMenuOpen(true)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <span style={st.subHeaderTitle}>{activePage.name}</span>
            <button style={st.headerBtn} onClick={goHome}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
          <div style={st.subBody}>
            <div style={st.comingSoon}>
              <div style={st.comingSoonIcon}>🚧</div>
              <div style={st.comingSoonTitle}>준비 중</div>
              <div style={st.comingSoonDesc}>
                <strong>{activePage.name}</strong> 화면을 준비하고 있습니다.
              </div>
              <button style={st.comingSoonBtn} onClick={goHome}>홈으로</button>
            </div>
          </div>
        </div>
      )}

      {slideMenu}

      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />

      <AlertDialog
        show={sessionExpired}
        message={'세션이 만료되었습니다.\n다시 로그인해 주세요.'}
        type="warning"
        onClose={() => { setSessionExpired(false); setUser(null); }}
      />

      {exitDialog}

    </div>
  );
};

export default App;

/* ════════════════════════════════════════════
   스타일
════════════════════════════════════════════ */
const st = {
  root: {
    display: 'flex', flexDirection: 'column',
    position: 'fixed', top: 0, bottom: 0, left: 0, right: 0,
    background: '#f4f6f9',
    fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
    maxWidth: 480, margin: '0 auto', overflow: 'hidden',
  },
  loadingWrap: {
    flex: 1, display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', gap: 12,
  },
  spinner: {
    width: 32, height: 32, borderRadius: '50%',
    border: '3px solid #e5e7eb', borderTopColor: BRAND,
    animation: 'spin 0.8s linear infinite',
  },

  /* ── 오버레이 ── */
  overlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,0.4)',
    zIndex: 9000,
  },

  /* ── 슬라이드 패널 ── */
  slidePanel: {
    position: 'fixed', top: 0, left: 0, bottom: 0,
    width: '80%', maxWidth: 320,
    background: '#fff',
    zIndex: 9001,
    display: 'flex', flexDirection: 'column',
    transition: 'transform 0.28s ease',
    boxShadow: '4px 0 24px rgba(0,0,0,0.15)',
  },

  /* ── 패널 헤더 ── */
  panelHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '20px 16px 16px',
    paddingTop: 'calc(20px + env(safe-area-inset-top))',   // iOS 노치/상태바 겹침 방지
    background: `linear-gradient(135deg, #00a87e 0%, #007a5e 100%)`,
    flexShrink: 0,
  },
  panelShopName: { fontSize: 16, fontWeight: 700, color: '#fff' },
  panelUserId: { fontSize: 11, color: 'rgba(255,255,255,0.7)', marginTop: 2 },
  panelCloseBtn: {
    width: 32, height: 32, borderRadius: 8,
    background: 'rgba(255,255,255,0.2)', border: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', color: '#fff', padding: 0,
  },

  /* ── 홈 바로가기 ── */
  panelHomeBtn: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '14px 16px', cursor: 'pointer',
  },
  panelDivider: {
    height: 1, background: '#e5e7eb', margin: '0 16px',
  },

  /* ── 패널 하단 (로그아웃) ── */
  panelFooter: {
    padding: '12px 16px', paddingBottom: 'calc(12px + env(safe-area-inset-bottom))',
    borderTop: '1px solid #e5e7eb', flexShrink: 0,
  },
  logoutBtn: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
    width: '100%', padding: '10px 0',
    background: '#fff', border: '1px solid #e5e7eb', borderRadius: 10,
    fontSize: 13, fontWeight: 600, color: '#ef4444',
    cursor: 'pointer',
  },

  /* ── 패널 스크롤 ── */
  panelScroll: {
    flex: 1, overflowY: 'auto',
    WebkitOverflowScrolling: 'touch',
    padding: '8px 0',
  },

  /* ── 대분류 ── */
  panelGroup: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '12px 16px', cursor: 'pointer',
  },
  panelGroupLeft: { display: 'flex', alignItems: 'center', gap: 10 },
  panelGroupIcon: {
    width: 32, height: 32, borderRadius: 8,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 15,
  },
  panelGroupName: { fontSize: 13, fontWeight: 600, color: '#111827' },
  panelGroupCount: { fontSize: 10, color: '#9ca3af', marginTop: 1 },

  /* ── 소분류 ── */
  panelChildList: { paddingBottom: 4, paddingTop: 4 },
  panelChildItem: {
    display: 'flex', alignItems: 'center', gap: 8,
    padding: '6px 8px 6px 26px', cursor: 'pointer',
    borderRadius: 6, margin: '0 6px',
  },
  panelChildDot: { width: 6, height: 6, borderRadius: '50%', flexShrink: 0 },
  panelChildName: {
    fontSize: 13, flex: 1, minWidth: 0,
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  panelChildBadge: {
    fontSize: 9, color: '#9ca3af', background: '#f3f4f6',
    padding: '2px 6px', borderRadius: 8, fontWeight: 500, flexShrink: 0,
  },

  menuEmpty: {
    textAlign: 'center', color: '#9ca3af', fontSize: 13, padding: '40px 0',
  },

  /* ── 서브 화면 헤더 ── */
  subHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '10px 12px', background: '#fff',
    paddingTop: 'calc(10px + env(safe-area-inset-top))',   // iOS 노치/상태바 겹침 방지
    borderBottom: '1px solid #e5e7eb', flexShrink: 0,
  },
  headerBtn: {
    width: 36, height: 36, borderRadius: 10,
    background: '#f3f4f6', border: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', color: '#374151', padding: 0,
  },
  subHeaderTitle: {
    fontSize: 16, fontWeight: 700, color: '#111827',
  },
  subBody: {
    flex: 1, overflowY: 'auto',
    WebkitOverflowScrolling: 'touch',
  },

  /* ── 준비 중 ── */
  comingSoon: {
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', padding: '80px 20px', textAlign: 'center',
  },
  comingSoonIcon: { fontSize: 48, marginBottom: 16 },
  comingSoonTitle: { fontSize: 20, fontWeight: 700, color: '#111827', marginBottom: 8 },
  comingSoonDesc: { fontSize: 14, color: '#6b7280', lineHeight: 1.5, marginBottom: 24 },
  comingSoonBtn: {
    background: BRAND, color: '#fff', border: 'none', borderRadius: 10,
    padding: '10px 24px', fontSize: 14, fontWeight: 600, cursor: 'pointer',
  },

  /* ── 종료 확인 오버레이 (PWA 앱 전용, zIndex 최상위) ── */
  exitOverlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,0.7)', zIndex: 99999,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  exitDialog: {
    background: '#fff', borderRadius: 20, padding: '32px 24px 24px',
    width: 300, textAlign: 'center',
    boxShadow: '0 16px 48px rgba(0,0,0,0.3)',
  },
  exitIcon: { fontSize: 40, marginBottom: 12 },
  exitTitle: { fontSize: 18, fontWeight: 800, color: '#111827', marginBottom: 8 },
  exitDesc: { fontSize: 13, color: '#6b7280', marginBottom: 24, lineHeight: 1.4 },
  exitBtnRow: { display: 'flex', gap: 10 },
  exitBtnCancel: {
    flex: 1, padding: '13px 0', borderRadius: 12,
    background: '#f3f4f6', border: 'none',
    fontSize: 15, fontWeight: 700, color: '#374151', cursor: 'pointer',
  },
  exitBtnConfirm: {
    flex: 1, padding: '13px 0', borderRadius: 12,
    background: '#ef4444', border: 'none',
    fontSize: 15, fontWeight: 700, color: '#fff', cursor: 'pointer',
  },

  /* ── 토스트 (로그인 화면 뒤로가기) ── */
  toast: {
    position: 'fixed', bottom: 100, left: 20, right: 20,
    background: '#fff', color: '#111827',
    padding: '16px 24px', borderRadius: 16,
    fontSize: 16, fontWeight: 700, textAlign: 'center',
    boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
    border: '1px solid #e5e7eb',
    zIndex: 99999,
  },
};
