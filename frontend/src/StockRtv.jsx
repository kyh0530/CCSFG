import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import { useAbort } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import './page-common.css';

/**
 * StockRtv – 재고 관리 (m_stock_rtv)
 * Tab1: 현재 재고 조회
 * Tab2: 재고 히스토리 (좌측 상품, 우측 stock_book)
 */

const MENU_ID = 'm_stock_rtv';

const CURRENT_COLUMNS = [
  { key: 'gd_id',        label: '상품ID',      width: 80,  align: 'center' },
  { key: 'gd_nm',        label: '상품명',      width: 150, align: 'left' },
  { key: 'gd_barcode',   label: '바코드',      width: 100, align: 'center' },
  { key: 'unit_id',      label: '단위',        width: 50,  align: 'center' },
  { key: 'gd_uc',        label: '판매단가',    width: 80,  align: 'right', type: 'num', noSum: true },
  { key: 'stk_qty',      label: '현재재고',    width: 65,  align: 'right', type: 'num' },
  { key: 'goods_stk_dt', label: '재고적용일',  width: 135, align: 'center', dateFmt: 'YYYY-MM-DD HH:mm' },
  { key: 'stk_bf_qty',   label: '전일재고',    width: 65,  align: 'right', type: 'num' },
  { key: 'stk_bsn_qty',  label: '판매',        width: 55,  align: 'right', type: 'num' },
  { key: 'stk_prs_qty',  label: '구매',        width: 55,  align: 'right', type: 'num' },
  { key: 'stk_pdt_qty',  label: '생산',        width: 55,  align: 'right', type: 'num' },
  { key: 'stk_stkae_qty', label: '조정',       width: 55,  align: 'right', type: 'num' },
  { key: 'stk_live_vrf_qty',  label: '실사',  width: 55,  align: 'right', type: 'num' },
  { key: 'stk_live_vrf_diff', label: '실사보정', width: 60, align: 'right', type: 'num' },
];

const HISTORY_COLUMNS = [
  { key: 'stk_dt',       label: '날짜',      width: 100, align: 'center', dateFmt: 'YYYY-MM-DD' },
  { key: 'stk_qty',      label: '재고',      width: 80,  align: 'right', type: 'num', noSum: true },   // 날마다 남은 수량 — 더하지 않음
  { key: 'stk_bf_qty',   label: '전일재고',  width: 90,  align: 'right', type: 'num', noSum: true },
  { key: 'stk_bsn_qty',  label: '판매',      width: 80,  align: 'right', type: 'num' },
  { key: 'stk_prs_qty',  label: '구매',      width: 80,  align: 'right', type: 'num' },
  { key: 'stk_pdt_qty',  label: '생산',      width: 80,  align: 'right', type: 'num' },
  { key: 'stk_stkae_qty', label: '조정',     width: 80,  align: 'right', type: 'num' },
  { key: 'stk_live_vrf_qty',  label: '실사',      width: 70,  align: 'right', type: 'num' },
  { key: 'stk_live_vrf_diff', label: '실사보정',  width: 70,  align: 'right', type: 'num' },
  { key: 'stk_live_vrf_dt',   label: '실사일시',  width: 135, align: 'center', dateFmt: 'YYYY-MM-DD HH:mm' },
  { key: 'stk_apl_dt',   label: '적용일시',  width: 135, align: 'center', dateFmt: 'YYYY-MM-DD HH:mm' },
];

const StockRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [activeTab, setActiveTab] = useState('current'); // 'current' | 'history'

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });

  // 공통 검색 필터 (프론트 필터링)
  const [searchGdNm, setSearchGdNm] = useState('');
  const [searchBarcode, setSearchBarcode] = useState('');

  // Tab 1: 현재 재고
  const [currentRawData, setCurrentRawData] = useState([]);
  const [currentData, setCurrentData] = useState([]);
  const [currentSearched, setCurrentSearched] = useState(false);

  // Tab 2: 재고 히스토리
  const [historyDates, setHistoryDates] = useState(() => {
    const today = new Date();
    const oneYearAgo = new Date(today);
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
    const fmt = d => d.toISOString().slice(0, 10);
    return { fromDate: fmt(oneYearAgo), toDate: fmt(today) };
  });
  const [selectedGd, setSelectedGd] = useState(null);
  const [historyData, setHistoryData] = useState([]);
  const [historySearched, setHistorySearched] = useState(false);

  const [loading, setLoading] = useState(false);

  /* ── Tab 1: 현재 재고 조회 ── */
  const doCurrentSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) {
      showMsg('본사 정보가 없습니다. 재로그인하세요.', 'warning');
      return;
    }
    if (!filters.s_id) {
      showMsg('브랜드를 선택하세요.', 'warning');
      return;
    }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning');
      return;
    }

    setLoading(true);
    setCurrentSearched(true);
    try {
      const result = await apiFetch('/api/stock-rtv/list', {
        h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id,
      });
      if (!result) return;
      const rows = result.data ?? result;
      setCurrentRawData(Array.isArray(rows) ? rows : []);
    } catch (e) {
      showMsg(`조회 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, user, apiFetch]);

  // 프론트 필터링 (상품ID, 상품명, 바코드)
  const filteredCurrentData = useMemo(() => {
    let data = currentRawData;
    const gnm = searchGdNm.trim().toLowerCase();
    const bar = searchBarcode.trim().toLowerCase();
    if (gnm) data = data.filter(r => (r.gd_id || '').toLowerCase().includes(gnm) || (r.gd_nm || '').toLowerCase().includes(gnm));
    if (bar) data = data.filter(r => (r.gd_barcode || '').toLowerCase().includes(bar));
    return data;
  }, [currentRawData, searchGdNm, searchBarcode]);

  /* ── Tab 2: 재고 히스토리 조회 (좌측 목록은 현재재고 데이터 재활용) ── */
  const doHistorySearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다. 재로그인하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (!historyDates.fromDate || !historyDates.toDate) { showMsg('기간을 선택하세요.', 'warning'); return; }

    setSelectedGd(null);
    setHistoryData([]);

    // 현재재고 데이터가 없으면 먼저 조회
    if (currentRawData.length === 0) {
      setLoading(true);
      try {
        const result = await apiFetch('/api/stock-rtv/list', {
          h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        });
        if (!result) return;
        const rows = result.data ?? result;
        setCurrentRawData(Array.isArray(rows) ? rows : []);
      } catch (e) {
        showMsg(`조회 오류: ${e.message}`, 'error');
        return;
      } finally {
        setLoading(false);
      }
    }
    setHistorySearched(true);
  }, [filters, historyDates, user, apiFetch, currentRawData]);

  // 히스토리 좌측 상품목록 = 현재재고 데이터 기반 + 프론트 필터링
  const filteredHistoryGoods = useMemo(() => {
    let data = currentRawData.map(r => ({ gd_id: r.gd_id, gd_nm: r.gd_nm, unit_id: r.unit_id, stk_qty: r.stk_qty ?? 0 }));
    const gnm = searchGdNm.trim().toLowerCase();
    const bar = searchBarcode.trim().toLowerCase();
    if (gnm) data = data.filter(r => (r.gd_id || '').toLowerCase().includes(gnm) || (r.gd_nm || '').toLowerCase().includes(gnm));
    if (bar) data = data.filter(r => {
      const raw = currentRawData.find(x => x.gd_id === r.gd_id);
      return (raw?.gd_barcode || '').toLowerCase().includes(bar);
    });
    return data;
  }, [currentRawData, searchGdNm, searchBarcode]);

  // 필터 결과가 1건이면 자동 선택
  const handleGdSelectRef = useRef(null);
  useEffect(() => {
    if (activeTab === 'history' && filteredHistoryGoods.length === 1) {
      const gd = filteredHistoryGoods[0];
      if (!selectedGd || selectedGd.gd_id !== gd.gd_id) {
        handleGdSelectRef.current?.(gd);
      }
    }
  }, [activeTab, filteredHistoryGoods, selectedGd]);

  /* ── 상품 선택 시 해당 상품 히스토리만 DB 조회 ── */
  const handleGdSelect = useCallback(async (gd) => {
    setSelectedGd(gd);
    const h_id = filters.h_id || user?.h_id || '';

    try {
      const result = await apiFetch('/api/stock-rtv/history', {
        h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id,
        gd_id: gd.gd_id,
        from_dt: historyDates.fromDate,
        to_dt: historyDates.toDate,
      });
      if (!result) return;

      const list2 = result.data ?? result;
      const sorted = (Array.isArray(list2) ? list2 : [])
        .sort((a, b) => (b.stk_dt || '').localeCompare(a.stk_dt || ''));
      setHistoryData(sorted);
    } catch (e) {
      showMsg(`상세 조회 오류: ${e.message}`, 'error');
    }
  }, [filters, historyDates, user, apiFetch]);
  handleGdSelectRef.current = handleGdSelect;

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    switch (action) {
      case 'search':
        activeTab === 'current' ? doCurrentSearch() : doHistorySearch();
        break;
      case 'close':
        onClose?.();
        break;
      default:
        break;
    }
  }, [activeTab, doCurrentSearch, doHistorySearch, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 도구 모음 (2줄 레이아웃) ── */}
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={handleButton}
        >
          <span className="filter-label">상품</span>
          <ClearableInput value={searchGdNm}
            onChange={e => setSearchGdNm(e.target.value)} onClear={() => setSearchGdNm('')}
            placeholder="상품ID/상품명" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 140 }} />
          <span className="filter-label">바코드</span>
          <ClearableInput value={searchBarcode}
            onChange={e => setSearchBarcode(e.target.value)} onClear={() => setSearchBarcode('')}
            placeholder="바코드" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 100 }} />
          {activeTab === 'history' && (
            <DateRangePicker
              fromDate={historyDates.fromDate}
              toDate={historyDates.toDate}
              onChange={setHistoryDates}
              label="기간"
            />
          )}
        </PageToolbar>
      </div>

      {/* ── 탭 헤더 ── */}
      <div className="tab-header">
        <button type="button" className={`tab-btn ${activeTab === 'current' ? 'active' : ''}`}
          onClick={() => { setActiveTab('current'); setSelectedGd(null); }}>
          현재 재고
        </button>
        <button type="button" className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => { setActiveTab('history'); setSelectedGd(null); setHistoryData([]); }}>
          재고 히스토리
        </button>
      </div>

      {/* ── 콘텐츠 영역 ── */}
      {activeTab === 'current' && (
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
          <DataGrid
            menuId={MENU_ID}
            gridId="stock_rtv_current_grid"
            columns={CURRENT_COLUMNS}
            data={filteredCurrentData}
            showFooter={true}
            excelName="재고현황"
            emptyMessage={currentSearched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          />
        </div>
      )}

      {activeTab === 'history' && (
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', position: 'relative' }}>
          {/* 좌측: 상품 리스트 */}
          <div style={{ width: '30%', borderRight: '1px solid #e5e7eb', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 12, fontWeight: 600, padding: '6px 12px', background: '#f3f4f6', borderBottom: '1px solid #e5e7eb' }}>
              상품 목록 ({filteredHistoryGoods.length})
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
              {historySearched ? (
                filteredHistoryGoods.length > 0 ? (
                  filteredHistoryGoods.map((gd) => (
                    <div
                      key={gd.gd_id}
                      onClick={() => handleGdSelect(gd)}
                      style={{
                        padding: '8px 12px',
                        borderBottom: '1px solid #e5e7eb',
                        cursor: 'pointer',
                        background: selectedGd?.gd_id === gd.gd_id ? '#dbeafe' : 'transparent',
                        fontSize: 12,
                        color: '#1f2937',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ fontWeight: 500 }}>{gd.gd_nm}</div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: gd.stk_qty > 0 ? '#2563eb' : gd.stk_qty < 0 ? '#dc2626' : '#9ca3af' }}>
                          {(gd.stk_qty ?? 0).toLocaleString()}
                        </div>
                      </div>
                      <div style={{ fontSize: 11, color: '#6b7280' }}>ID: {gd.gd_id}</div>
                    </div>
                  ))
                ) : (
                  <div style={{ padding: '12px', textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
                    조회 결과가 없습니다.
                  </div>
                )
              ) : (
                <div style={{ padding: '12px', textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
                  조회 버튼을 눌러 데이터를 조회하세요.
                </div>
              )}
            </div>
          </div>

          {/* 우측: 상품 히스토리 */}
          <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            {selectedGd ? (
              <>
                <div style={{ fontSize: 12, fontWeight: 600, padding: '6px 12px', background: '#f3f4f6', borderBottom: '1px solid #e5e7eb' }}>
                  {selectedGd.gd_nm} - {selectedGd.gd_id} ({historyData.length}건)
                </div>
                <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                  <DataGrid
                    menuId={MENU_ID}
                    gridId="stock_rtv_history_grid"
                    columns={HISTORY_COLUMNS}
                    data={historyData}
                    showFooter={true}
                    emptyMessage="데이터가 없습니다."
                  />
                </div>
              </>
            ) : (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af' }}>
                좌측에서 상품을 선택하세요.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── 로딩 오버레이 ── */}
      <LoadingOverlay show={loading} />

      {/* ── 알림 다이얼로그 ── */}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default StockRtv;
