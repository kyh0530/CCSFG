/**
 * StockHistoryRtvMobile – 재고 히스토리 조회 (모바일)
 * 상품 선택 → 기간별 STOCK_BOOK 일자별 카드 리스트
 */
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt, monthStart, today } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';

const StockHistoryRtvMobile = ({ user, onBack, onMenuOpen }) => {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => {
    const t = new Date();
    const y = new Date(t);
    y.setFullYear(y.getFullYear() - 1);
    const fmt = d => d.toISOString().slice(0, 10);
    return { fromDate: fmt(y), toDate: fmt(t) };
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [goodsList, setGoodsList] = useState([]);
  const [searchText, setSearchText] = useState('');
  const [selectedGd, setSelectedGd] = useState(null);
  const [historyData, setHistoryData] = useState([]);

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  /* ── 조회: 상품 목록 로드 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id) { showMsg('브랜드를 선택하��요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;

    setLoading(true);
    setSearched(true);
    setSelectedGd(null);
    setHistoryData([]);
    try {
      const res = await apiFetchRaw('/api/stock-rtv/list',
        { h_id, s_id, shop_id }, { signal: ctrl.signal });
      setGoodsList(Array.isArray(res) ? res : (res?.data ?? []));
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
      setGoodsList([]);
    } finally {
      setLoading(false);
    }
  }, [filters, user]);

  /* ── 프론트 필터 ── */
  const filteredGoods = useMemo(() => {
    if (!searchText.trim()) return goodsList;
    const s = searchText.trim().toLowerCase();
    return goodsList.filter(r =>
      (r.gd_id || '').toLowerCase().includes(s) ||
      (r.gd_nm || '').toLowerCase().includes(s) ||
      (r.gd_barcode || '').toLowerCase().includes(s)
    );
  }, [goodsList, searchText]);

  /* ── 상품 선택 → 히스토리 로드 ── */
  const handleGdSelect = useCallback(async (gd) => {
    setSelectedGd(gd);
    setLoading(true);
    try {
      const h_id = filters.h_id || user?.h_id || '';
      const res = await apiFetchRaw('/api/stock-rtv/history', {
        h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        gd_id: gd.gd_id,
        from_dt: dates.fromDate, to_dt: dates.toDate,
      });
      const rows = Array.isArray(res) ? res : (res?.data ?? []);
      setHistoryData(rows.sort((a, b) => (b.stk_dt || '').localeCompare(a.stk_dt || '')));
    } catch (e) {
      showMsg('히스토리 조회 오류: ' + e.message, 'error');
      setHistoryData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%',
                  background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>

      <MobileToolbar
        user={user} title="재고 히스토리" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="range" dates={dates} onDateChange={setDates}
      >
        <div style={fs.row}>
          <input type="text" value={searchText}
            onChange={e => setSearchText(e.target.value)}
            placeholder="상품ID / 상품명 / 바코드"
            style={{ flex: 1, padding: '8px 10px', border: '1px solid #d1d5db',
                     borderRadius: 8, fontSize: 13, background: '#fff' }} />
        </div>
      </MobileToolbar>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {!selectedGd ? (
          /* ── 상품 선택 리스트 ── */
          <div style={{ flex: 1, overflowY: 'auto', padding: '4px 12px 0', WebkitOverflowScrolling: 'touch' }}>
            {!searched ? (
              <div style={st.emptyMsg}>조회 버튼을 눌러 데이터를 조회하세요.</div>
            ) : filteredGoods.length === 0 ? (
              <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
            ) : (
              <>
                <div style={{ fontSize: 12, color: '#6b7280', padding: '4px 0 8px', fontWeight: 500 }}>
                  상품을 선택하세요 ({filteredGoods.length}건)
                </div>
                {filteredGoods.map((r, idx) => (
                  <div key={r.gd_id || idx} onClick={() => handleGdSelect(r)}
                    style={{ ...st.card, cursor: 'pointer' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{r.gd_nm}</div>
                        <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>{r.gd_id}</div>
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 16,
                                    color: (r.stk_qty || 0) > 0 ? '#1f2937' : '#9ca3af' }}>
                        {numFmt(r.stk_qty || 0)}
                      </div>
                    </div>
                  </div>
                ))}
              </>
            )}
            <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
          </div>
        ) : (
          /* ── 히스토리 상세 ── */
          <>
            <div style={st.historyHeader}>
              <button type="button" onClick={() => { setSelectedGd(null); setHistoryData([]); }}
                style={st.backBtn}>← 목록</button>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{selectedGd.gd_nm}</div>
                <div style={{ fontSize: 11, color: '#6b7280' }}>
                  {selectedGd.gd_id} · 현재고 {numFmt(selectedGd.stk_qty || 0)}
                </div>
              </div>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '4px 12px 0', WebkitOverflowScrolling: 'touch' }}>
              {historyData.length === 0 ? (
                <div style={st.emptyMsg}>해당 기간 내 데이터가 없습니다.</div>
              ) : (
                historyData.map((r, idx) => (
                  <div key={idx} style={st.card}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ fontWeight: 600, fontSize: 13, color: '#374151' }}>
                        {(r.stk_dt || '').slice(0, 10)}
                      </div>
                      <div style={{ fontWeight: 800, fontSize: 16, color: '#1f2937' }}>
                        {numFmt(r.stk_qty || 0)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 12, marginTop: 6, fontSize: 11, color: '#6b7280' }}>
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
          </>
        )}
      </div>

      {loading && <div style={st.loadingOverlay}><div style={st.spinner} /></div>}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

const st = {
  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  historyHeader: {
    display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px',
    background: '#fff', borderBottom: '1px solid #e5e7eb', flexShrink: 0,
  },
  backBtn: {
    background: 'none', border: 'none', fontSize: 13, fontWeight: 600,
    color: BRAND, cursor: 'pointer', padding: '4px 0',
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

export default StockHistoryRtvMobile;
