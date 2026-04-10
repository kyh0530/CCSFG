/**
 * StockRtvMobile – 현재 재고 조회 (모바일)
 * GOODS.STK_QTY 기준 카드 리스트
 */
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';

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

  const filteredData = useMemo(() => {
    if (!searchText.trim()) return rawData;
    const s = searchText.trim().toLowerCase();
    return rawData.filter(r =>
      (r.gd_id || '').toLowerCase().includes(s) ||
      (r.gd_nm || '').toLowerCase().includes(s) ||
      (r.gd_barcode || '').toLowerCase().includes(s)
    );
  }, [rawData, searchText]);

  const totals = useMemo(() => ({
    cnt: filteredData.length,
    stk: filteredData.reduce((s, r) => s + (r.stk_qty || 0), 0),
  }), [filteredData]);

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
                     borderRadius: 8, fontSize: 13, background: '#fff' }} />
        </div>
      </MobileToolbar>

      {searched && filteredData.length > 0 && (
        <div style={st.summaryBar}>
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>품목</span>
            <span style={st.summaryValue}>{numFmt(totals.cnt)}</span>
          </div>
          <div style={st.summaryDivider} />
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>총재고</span>
            <span style={st.summaryValue}>{numFmt(totals.stk)}</span>
          </div>
        </div>
      )}

      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        {!searched ? (
          <div style={st.emptyMsg}>조회 버튼을 눌러 데이터를 조회하세���.</div>
        ) : filteredData.length === 0 ? (
          <div style={st.emptyMsg}>���회 결과가 없습���다.</div>
        ) : (
          filteredData.map((r, idx) => (
            <div key={r.gd_id || idx} style={st.card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14, color: '#1f2937' }}>{r.gd_nm}</div>
                  <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>
                    {r.gd_id} · {r.unit_id}{r.gd_barcode ? ` · ${r.gd_barcode}` : ''}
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
