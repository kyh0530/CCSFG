/**
 * StockRtvMobile – 현재 재고 조회 (모바일)
 * GOODS.STK_QTY 기준 카드 리스트
 */
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import BarcodeScanner from './BarcodeScanner';

const StockRtvMobile = ({ user, onBack, onMenuOpen }) => {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [rawData, setRawData] = useState([]);
  const [searchText, setSearchText] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [summaryFilter, setSummaryFilter] = useState('all'); // 'all' | 'safetyLow'

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;

    setLoading(true);
    setSearched(true);
    try {
      const res = await apiFetchRaw('/api/stock-rtv/list',
        { h_id, s_id, shop_id }, { signal: ctrl.signal });
      setRawData(Array.isArray(res) ? res : (res?.data ?? []));
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
      setRawData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, user]);

  const textFiltered = useMemo(() => {
    if (!searchText.trim()) return rawData;
    const s = searchText.trim().toLowerCase();
    return rawData.filter(r =>
      (r.gd_id || '').toLowerCase().includes(s) ||
      (r.gd_nm || '').toLowerCase().includes(s) ||
      (r.gd_barcode || '').toLowerCase().includes(s)
    );
  }, [rawData, searchText]);

  const totals = useMemo(() => ({
    cnt: textFiltered.length,
    stk: textFiltered.reduce((s, r) => s + (r.stk_qty || 0), 0),
    safetyLow: textFiltered.filter(r => (r.gd_safety_stk_qty || 0) > 0 && (r.stk_qty || 0) <= (r.gd_safety_stk_qty || 0)).length,
  }), [textFiltered]);

  const filteredData = useMemo(() => {
    if (summaryFilter === 'safetyLow') {
      return textFiltered.filter(r => (r.gd_safety_stk_qty || 0) > 0 && (r.stk_qty || 0) <= (r.gd_safety_stk_qty || 0));
    }
    return textFiltered;
  }, [textFiltered, summaryFilter]);

  /* ── 바코드 스캔 결과 → 검색창에 채워서 자동 필터 ── */
  const handleScanResult = useCallback((barcode) => {
    setScannerOpen(false);
    const bc = (barcode || '').trim();
    if (!bc) return;
    if (!searched) {
      showMsg('먼저 [조회] 버튼으로 재고를 로드하세요.', 'warning');
      return;
    }
    // 바코드 완전 일치 상품이 있는지 확인 후 검색창에 채움
    const hit = rawData.find(r => (r.gd_barcode || '').trim() === bc);
    setSearchText(bc);
    if (!hit) {
      showMsg(`바코드 ${bc}에 해당하는 상품이 없습니다.`, 'warning');
    }
  }, [rawData, searched]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%',
                  background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>

      <MobileToolbar
        user={user} title="재고 조회" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
      >
        <div style={fs.row}>
          <input type="text" value={searchText}
            onChange={e => setSearchText(e.target.value)}
            placeholder="상품ID / 상품명 / 바코드"
            style={{ flex: 1, padding: '8px 10px', border: '1px solid #d1d5db',
                     borderRadius: 8, fontSize: 13, background: '#fff', minWidth: 0 }} />
          <button type="button" onClick={() => setScannerOpen(true)}
            style={st.scanBtn} aria-label="바코드 스캔">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="7" width="20" height="10" rx="1" />
              <line x1="6" y1="10" x2="6" y2="14" />
              <line x1="9" y1="10" x2="9" y2="14" />
              <line x1="12" y1="10" x2="12" y2="14" />
              <line x1="15" y1="10" x2="15" y2="14" />
              <line x1="18" y1="10" x2="18" y2="14" />
            </svg>
          </button>
          {searchText && (
            <button type="button" onClick={() => setSearchText('')}
              style={st.clearBtn} aria-label="검색어 지우기">✕</button>
          )}
        </div>
      </MobileToolbar>

      {searched && filteredData.length > 0 && (
        <div style={st.summaryBar}>
          <div style={{ ...st.summaryItem, cursor: 'pointer', padding: '2px 8px', borderRadius: 6,
                        background: summaryFilter === 'all' ? '#e0f2fe' : 'transparent' }}
            onClick={() => setSummaryFilter('all')}>
            <span style={{ ...st.summaryLabel, color: summaryFilter === 'all' ? '#0369a1' : '#6b7280' }}>품목</span>
            <span style={{ ...st.summaryValue, color: summaryFilter === 'all' ? '#0369a1' : '#1f2937' }}>{numFmt(totals.cnt)}</span>
          </div>
          <div style={st.summaryDivider} />
          <div style={{ ...st.summaryItem, cursor: 'pointer', padding: '2px 8px', borderRadius: 6,
                        background: summaryFilter === 'safetyLow' ? '#fef2f2' : 'transparent' }}
            onClick={() => setSummaryFilter('safetyLow')}>
            <span style={{ ...st.summaryLabel, color: summaryFilter === 'safetyLow' ? '#dc2626' : '#6b7280' }}>안전재고 미달</span>
            <span style={{ ...st.summaryValue, color: totals.safetyLow > 0 ? '#ef4444' : '#1f2937' }}>{numFmt(totals.safetyLow)}</span>
          </div>
          <div style={st.summaryDivider} />
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>총재고수량</span>
            <span style={st.summaryValue}>{numFmt(totals.stk)}</span>
          </div>
        </div>
      )}

      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        {!searched ? (
          <div style={st.emptyMsg}>조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : filteredData.length === 0 ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          filteredData.map((r, idx) => (
            <div key={r.gd_id || idx} style={st.card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14, color: '#1f2937' }}>{r.gd_nm}</div>
                  <div style={{ fontSize: 11, lineHeight: '16px', color: '#6b7280', marginTop: 2, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                    <span>{r.gd_id}</span>
                    <span>{r.unit_id}</span>
                    {r.gd_barcode && <span style={{ color: '#2563eb', fontFamily: 'monospace' }}>{r.gd_barcode}</span>}
                    <span>판매 {numFmt(r.gd_uc || 0)}원</span>
                    {(r.gd_safety_stk_qty || 0) > 0 && <span style={{ color: '#ef4444', fontWeight: 600 }}>안전재고 {numFmt(r.gd_safety_stk_qty)}</span>}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 800, fontSize: 18,
                                color: (r.stk_qty || 0) > 0 ? '#1f2937' : (r.stk_qty || 0) < 0 ? '#dc2626' : '#9ca3af' }}>
                    {numFmt(r.stk_qty || 0)}
                  </div>
                  <div style={{ fontSize: 10, color: '#9ca3af' }}>현재재고</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12, marginTop: 8, fontSize: 11, color: '#6b7280' }}>
                <span>전일 {numFmt(r.stk_bf_qty || 0)}</span>
                <span style={{ color: '#2563eb' }}>판매 {numFmt(r.stk_bsn_qty || 0)}</span>
                <span style={{ color: BRAND }}>구매 {numFmt(r.stk_prs_qty || 0)}</span>
                <span style={{ color: '#f59e0b' }}>조정 {numFmt(r.stk_stkae_qty || 0)}</span>
              </div>
            </div>
          ))
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {loading && <div style={st.loadingOverlay}><div style={st.spinner} /></div>}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
      <BarcodeScanner show={scannerOpen} onScan={handleScanResult} onClose={() => setScannerOpen(false)} title="재고 바코드 스캔" />
    </div>
  );
};

const st = {
  summaryBar: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16,
    padding: '8px 12px', background: '#fff', borderBottom: '1px solid #e5e7eb', flexShrink: 0,
  },
  summaryItem: { display: 'flex', alignItems: 'center', gap: 4 },
  summaryLabel: { fontSize: 11, color: '#6b7280' },
  summaryValue: { fontSize: 14, fontWeight: 700, color: '#1f2937' },
  summaryDivider: { width: 1, height: 16, background: '#e5e7eb' },
  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  scanBtn: {
    flexShrink: 0, width: 38, height: 34,
    background: '#2563eb', color: '#fff', border: 'none', borderRadius: 8,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', padding: 0,
  },
  clearBtn: {
    flexShrink: 0, width: 30, height: 34,
    background: '#fff', color: '#6b7280',
    border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 13, cursor: 'pointer', padding: 0,
  },
  emptyMsg: { textAlign: 'center', padding: 40, color: '#9ca3af', fontSize: 13 },
  loadingOverlay: {
    position: 'absolute', inset: 0, background: 'rgba(255,255,255,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
  },
  spinner: {
    width: 32, height: 32, border: '3px solid #e5e7eb', borderTop: `3px solid ${BRAND}`,
    borderRadius: '50%', animation: 'spin 0.8s linear infinite',
  },
};

export default StockRtvMobile;
