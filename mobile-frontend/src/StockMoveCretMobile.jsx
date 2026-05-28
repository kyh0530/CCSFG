/**
 * 점간이동 등록 (모바일) - 메뉴: m_stock_move_cret
 *
 * F+Y 즉시완료 모드: 입고매장 선택 → 상품 검색해서 추가 → 이동수량 입력 → 저장.
 * 출고매장은 상단 매장 필터 그대로 사용.
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar from './MobileToolbar';
import { BRAND, today } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';

const StockMoveCretMobile = ({ user, onBack, onMenuOpen }) => {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ date: today() });
  const [toShopId, setToShopId] = useState('');
  const [toShopList, setToShopList] = useState([]);
  const [goodsRaw, setGoodsRaw] = useState([]);
  const [details, setDetails] = useState([]);
  const [searchText, setSearchText] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const searchInputRef = useRef(null);
  const uidRef = useRef(0);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const unwrap = (res) => Array.isArray(res) ? res : (res?.data || []);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const { h_id, s_id, shop_id } = filters;
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('출고매장을 선택하세요.', 'warning'); return; }

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    setLoading(true); setSearched(true);
    try {
      const [shopRes, goodsRes, listRes] = await Promise.all([
        apiFetchRaw('/api/stock-move-cret/to-shop-list', { h_id, s_id, shop_id }, opts),
        apiFetchRaw('/api/stock-move-cret/goods-list',   { h_id, s_id, shop_id }, opts),
        apiFetchRaw('/api/stock-move-cret/list',
          { h_id, s_id, shop_id, stkm_dt: dates.date }, opts),
      ]);
      const shops = unwrap(shopRes);
      setToShopList(shops);
      const firstShop = toShopId || (shops[0]?.shop_id || '');
      if (!toShopId) setToShopId(firstShop);
      setGoodsRaw(unwrap(goodsRes));

      const target = firstShop;
      setDetails(unwrap(listRes)
        .filter(r => !target || r.stkm_to_shop_id === target)
        .map(r => ({
          ...r,
          stkm_qty: Number(r.stkm_qty || 0),
          stkm_uc:  Number(r.stkm_uc  || 0),
          _uid: ++uidRef.current, _existing: true,
        })));
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, toShopId]);

  /* ── 검색 결과 ── */
  const filteredGoods = useMemo(() => {
    if (!searchText.trim()) return [];
    const s = searchText.trim().toLowerCase();
    return goodsRaw.filter(g =>
      (g.gd_id || '').toLowerCase().includes(s) ||
      (g.gd_nm || '').toLowerCase().includes(s) ||
      (g.gd_barcode || '').toLowerCase().includes(s)
    ).slice(0, 20);
  }, [goodsRaw, searchText]);

  /* ── 추가 ── */
  const addGoods = useCallback((gd) => {
    setDetails(prev => {
      const exists = prev.find(d => d.gd_id === gd.gd_id);
      if (exists) {
        return prev.map(d => d.gd_id === gd.gd_id
          ? { ...d, stkm_qty: (d.stkm_qty || 0) + 1, _dirty: true }
          : d
        );
      }
      return [{
        gd_id: gd.gd_id, gd_nm: gd.gd_nm,
        unit_id: gd.unit_nm || gd.unit_id,
        gd_barcode: gd.gd_barcode || '',
        stk_qty: gd.stk_qty || 0,
        stkm_qty: 1,
        stkm_uc: gd.gd_prs_uc ?? gd.gd_uc ?? 0,
        memo: '',
        _uid: ++uidRef.current, _dirty: true,
      }, ...prev];
    });
    setSearchText('');
    setShowSearch(false);
  }, []);

  /* ── 수량 변경 ── */
  const changeQty = useCallback((uid, delta) => {
    setDetails(prev => prev.map(d =>
      d._uid === uid ? { ...d, stkm_qty: Math.max(0, (d.stkm_qty || 0) + delta), _dirty: true } : d
    ));
  }, []);
  const setQty = useCallback((uid, val) => {
    const q = Math.max(0, Number(val) || 0);
    setDetails(prev => prev.map(d =>
      d._uid === uid ? { ...d, stkm_qty: q, _dirty: true } : d
    ));
  }, []);
  const removeRow = useCallback((uid) => {
    setDetails(prev => prev.filter(d => d._uid !== uid));
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    if (!toShopId) { showMsg('입고매장을 선택하세요.', 'warning'); return; }
    const valid = details.filter(d => (d.stkm_qty || 0) > 0);
    if (valid.length === 0) { showMsg('이동수량 1 이상인 행이 없습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dates.date}\n점간이동 ${valid.length}건 (즉시 완료)\n저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const body = {
            stkm_dt: dates.date,
            to_shop_id: toShopId,
            b_id: filters.b_id || null,
            detail_list: valid.map(d => ({
              gd_id: d.gd_id, gd_nm: d.gd_nm,
              unit_id: d.unit_id || 'EA',
              stkm_qty: d.stkm_qty || 0,
              stkm_uc:  d.stkm_uc  || 0,
              memo: d.memo || '',
            })),
          };
          const res = await fetch(
            `/api/stock-move-cret/save?h_id=${filters.h_id}&s_id=${filters.s_id}&shop_id=${filters.shop_id}`,
            { method: 'POST', headers: { 'Content-Type': 'application/json' },
              credentials: 'include', body: JSON.stringify(body) }
          );
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            showMsg(err.detail || '저장 실패', 'error'); return;
          }
          showMsg('점간이동 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [details, filters, dates, toShopId, doSearch]);

  /* ── 합계 ── */
  const totalQty = useMemo(() => details.reduce((s, d) => s + (d.stkm_qty || 0), 0), [details]);
  const totalAmt = useMemo(
    () => details.reduce((s, d) => s + (d.stkm_qty || 0) * (d.stkm_uc || 0), 0),
    [details]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%',
                  background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar
        user={user} title="점간이동 등록" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="single" dates={dates} onDateChange={setDates}
        buttons={{ search: true, save: true }}
        onSave={doSave}
      />

      {/* 입고매장 선택 */}
      <div style={st.shopBar}>
        <span style={{ fontSize: 11, color: '#6b7280', flexShrink: 0 }}>입고매장</span>
        <select value={toShopId} onChange={e => setToShopId(e.target.value)} style={st.shopSelect}>
          <option value="">선택</option>
          {toShopList.map(s => <option key={s.shop_id} value={s.shop_id}>{s.shop_nm}</option>)}
        </select>
        <button type="button" onClick={() => {
          if (!searched) { showMsg('먼저 [조회] 버튼을 누르세요.', 'warning'); return; }
          setShowSearch(s => !s);
          setTimeout(() => searchInputRef.current?.focus(), 100);
        }} style={{ ...st.actionBtn, background: '#2563eb', color: '#fff' }}>
          🔍 상품
        </button>
      </div>

      {/* 검색 패널 */}
      {showSearch && (
        <div style={st.searchPanel}>
          <input ref={searchInputRef} type="text" value={searchText}
            onChange={e => setSearchText(e.target.value)}
            placeholder="상품ID / 상품명 / 바코드" style={st.searchInput} />
          {filteredGoods.length > 0 && (
            <div style={st.searchResults}>
              {filteredGoods.map(gd => (
                <div key={gd.gd_id} onClick={() => addGoods(gd)} style={st.searchItem}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{gd.gd_nm}</div>
                  <div style={{ fontSize: 11, color: '#6b7280' }}>
                    {gd.gd_id} · {numFmt(gd.gd_prs_uc || 0)}원 · 재고 {gd.stk_qty ?? '-'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        {!searched ? (
          <div style={st.emptyMsg}>조회 버튼을 누른 뒤 상품을 추가하세요.</div>
        ) : details.length === 0 ? (
          <div style={st.emptyMsg}>🔍 상품 버튼으로 상품을 추가하세요.</div>
        ) : (
          details.map(d => (
            <div key={d._uid} style={st.card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: '#1f2937' }}>{d.gd_nm}</div>
                  <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <span>{d.gd_id}</span>
                    <span>{d.unit_id}</span>
                    {d.stk_qty !== undefined && (
                      <span style={{ color: '#0891b2', fontWeight: 600 }}>재고 {numFmt(d.stk_qty)}</span>
                    )}
                  </div>
                </div>
                <button type="button" onClick={() => removeRow(d._uid)} style={st.removeBtn}>✕</button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', marginTop: 8, gap: 6 }}>
                <span style={{ fontSize: 12, color: '#9ca3af', flexShrink: 0 }}>이동수량</span>
                <button type="button" onClick={() => changeQty(d._uid, -1)} style={st.qtyBtn}>−</button>
                <input type="number" inputMode="numeric" value={d.stkm_qty || 0}
                  onChange={e => setQty(d._uid, e.target.value)}
                  onFocus={e => e.target.select()}
                  style={st.qtyInput} />
                <button type="button" onClick={() => changeQty(d._uid, 1)}
                  style={{ ...st.qtyBtn, background: BRAND, color: '#fff' }}>+</button>
                <div style={{ marginLeft: 'auto', fontWeight: 700, fontSize: 14, color: '#1f2937', whiteSpace: 'nowrap' }}>
                  {numFmt((d.stkm_qty || 0) * (d.stkm_uc || 0))}원
                </div>
              </div>
            </div>
          ))
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {details.length > 0 && (
        <div style={st.summaryBar}>
          <div style={{ fontSize: 13, color: '#6b7280' }}>
            {details.length}품목 · 수량 {numFmt(totalQty)}
          </div>
          <div style={{ fontWeight: 800, fontSize: 18, color: '#1f2937' }}>
            {numFmt(totalAmt)}원
          </div>
        </div>
      )}

      {loading && (
        <div style={st.loadingOverlay}>
          <div style={st.spinner} />
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      )}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))} />
    </div>
  );
};

export default StockMoveCretMobile;

const st = {
  shopBar: {
    display: 'flex', gap: 8, padding: '8px 12px', background: '#fff',
    borderBottom: '1px solid #e5e7eb', alignItems: 'center',
  },
  shopSelect: {
    flex: 1, padding: '7px 8px', border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 13, color: '#111827', background: '#fefdfa', boxSizing: 'border-box',
    WebkitAppearance: 'none', appearance: 'none', minWidth: 0,
  },
  actionBtn: {
    padding: '7px 12px', borderRadius: 8, border: 'none',
    fontSize: 12, fontWeight: 600, cursor: 'pointer', flexShrink: 0,
  },
  searchPanel: { padding: '8px 12px', background: '#fff', borderBottom: '1px solid #e5e7eb' },
  searchInput: {
    width: '100%', padding: '10px 12px', border: '1px solid #d1d5db',
    borderRadius: 8, fontSize: 14, boxSizing: 'border-box',
  },
  searchResults: {
    maxHeight: 200, overflowY: 'auto', marginTop: 4,
    border: '1px solid #e5e7eb', borderRadius: 8, background: '#fff',
  },
  searchItem: { padding: '10px 12px', borderBottom: '1px solid #f3f4f6', cursor: 'pointer' },
  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  removeBtn: {
    background: 'none', border: 'none', fontSize: 18, color: '#9ca3af',
    cursor: 'pointer', padding: '0 4px',
  },
  qtyBtn: {
    width: 36, height: 36, borderRadius: 8, border: '1px solid #d1d5db',
    background: '#f3f4f6', fontSize: 18, fontWeight: 700,
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
  },
  qtyInput: {
    width: 70, height: 36, textAlign: 'center', fontSize: 16, fontWeight: 700,
    border: '1px solid #d1d5db', borderRadius: 8, background: '#fefdfa',
  },
  summaryBar: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '10px 16px', background: '#fff', borderTop: '1px solid #e5e7eb',
    paddingBottom: 'calc(10px + env(safe-area-inset-bottom))', flexShrink: 0,
  },
  emptyMsg: { textAlign: 'center', padding: 40, color: '#9ca3af', fontSize: 13 },
  loadingOverlay: {
    position: 'absolute', inset: 0, background: 'rgba(255,255,255,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
  },
  spinner: {
    width: 40, height: 40, border: '4px solid #e5e7eb', borderTop: `4px solid ${BRAND}`,
    borderRadius: '50%', animation: 'spin 0.8s linear infinite',
  },
};
