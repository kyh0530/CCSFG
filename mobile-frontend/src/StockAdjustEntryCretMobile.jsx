/**
 * StockAdjustEntryCretMobile – 재고조정/폐기 등록 (모바일)
 *
 * 구조: 입고등록(PrsSorderCretMobile)과 동일 패턴
 *   - 조정일 선택 + 조회 → 기존 조정 내역 로드
 *   - 바코드 스캔 / 상품 검색 → 상품 추가
 *   - 조정원인(드롭다운) + 조정수량(±, 음수=감소) + 단가 → 금액 자동 계산
 *   - 저장 → stock_adjust_entry INSERT + stock_book/goods.stk_qty 반영
 *
 * 백엔드 API: /api/stock-adjust-entry-cret/* (기존 PC와 공유)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt, today } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import BarcodeScanner from './BarcodeScanner';

const StockAdjustEntryCretMobile = ({ user, onBack, onMenuOpen }) => {
  /* ── 공통 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ date: today() });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 데이터 ── */
  const [details, setDetails] = useState([]);
  const [stkaOptions, setStkaOptions] = useState([]);  // 조정원인 드롭다운
  const uidRef = useRef(0);

  /* ── 검색 ── */
  const [searchText, setSearchText] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [goodsRaw, setGoodsRaw] = useState([]);
  const searchInputRef = useRef(null);

  /* ── 바코드 스캐너 ── */
  const [scannerOpen, setScannerOpen] = useState(false);

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  /* ── 응답 언랩 ── */
  const unwrap = (res) => {
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.data)) return res.data;
    return [];
  };
  const unwrapOne = (res) => {
    if (res && res.data && typeof res.data === 'object' && !Array.isArray(res.data)) return res.data;
    return res;
  };

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    const params = { h_id, s_id, shop_id };

    setLoading(true);
    setSearched(true);
    setDetails([]);
    try {
      const [stkaRes, goodsRes, listRes] = await Promise.all([
        apiFetchRaw('/api/stock-adjust-entry-cret/stka-list', params, opts),
        apiFetchRaw('/api/stock-adjust-entry-cret/goods-list', params, opts),
        apiFetchRaw('/api/stock-adjust-entry-cret/list',
          { ...params, stkae_dt: dates.date }, opts),
      ]);
      const opts2 = unwrap(stkaRes).map(r => ({ value: r.stka_id, label: r.stka_nm }));
      setStkaOptions(opts2);
      setGoodsRaw(unwrap(goodsRes));
      setDetails(unwrap(listRes).map(r => ({
        ...r,
        stkae_amt: (r.stkae_qty || 0) * (r.stkae_uc || 0),
        _uid: ++uidRef.current,
        _existing: true,
      })));
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

  /* ── 화면 표시용 (live_yn 필터) ── */
  const visibleDetails = useMemo(
    () => details.filter(d => (d.live_yn || 'Y') !== 'N'),
    [details],
  );

  /* ── 상품 검색 필터 ── */
  const filteredGoods = useMemo(() => {
    if (!searchText.trim()) return [];
    const s = searchText.trim().toLowerCase();
    return goodsRaw.filter(r =>
      (r.gd_id || '').toLowerCase().includes(s) ||
      (r.gd_nm || '').toLowerCase().includes(s) ||
      (r.gd_barcode || '').toLowerCase().includes(s)
    ).slice(0, 20);
  }, [goodsRaw, searchText]);

  /* ── 상품 추가 ── */
  const addGoods = useCallback((gd) => {
    const existing = details.find(d => d.gd_id === gd.gd_id && (d.live_yn || 'Y') !== 'N');
    if (existing) {
      showMsg(`${gd.gd_nm} - 이미 등록된 품목입니다.`, 'warning');
      return;
    }
    const newRow = {
      gd_id: gd.gd_id, gd_nm: gd.gd_nm,
      unit_id: gd.unit_nm || gd.unit_id,
      gd_barcode: gd.gd_barcode || '',
      gd_uc: gd.gd_uc || 0,
      stk_qty: gd.stk_qty ?? 0,
      stka_id: stkaOptions[0]?.value || '',
      stkae_qty: 1,
      stkae_uc: gd.gd_prs_uc ?? 0,
      stkae_amt: 1 * (gd.gd_prs_uc ?? 0),
      memo: '',
      live_yn: 'Y',
      _uid: ++uidRef.current, _dirty: true,
    };
    setDetails(prev => [newRow, ...prev]);
    setSearchText('');
    setShowSearch(false);
  }, [details, stkaOptions]);

  /* ── 바코드 스캔 결과 — 백엔드 /goods-by-barcode로 1건 조회 ── */
  const handleScanResult = useCallback(async (barcode) => {
    setScannerOpen(false);
    const bc = (barcode || '').trim();
    if (!bc) return;

    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';

    setLoading(true);
    try {
      const res = await apiFetchRaw('/api/stock-adjust-entry-cret/goods-by-barcode',
        { h_id, s_id, shop_id, gd_barcode: bc });
      const gd = res && (res.data ?? res);
      if (gd && gd.gd_id) {
        addGoods(gd);
      } else {
        showMsg(`바코드 ${bc}에 해당하는 상품이 없습니다.`, 'warning');
      }
    } catch (e) {
      showMsg('바코드 조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, user, addGoods]);

  /* ── 조정원인 변경 ── */
  const changeStka = useCallback((uid, val) => {
    setDetails(prev => prev.map(d =>
      d._uid === uid ? { ...d, stka_id: val, _dirty: true } : d
    ));
  }, []);

  /* ── 수량 변경 (음수 허용 = 재고 감소) ── */
  const changeQty = useCallback((uid, delta) => {
    setDetails(prev => prev.map(d => {
      if (d._uid !== uid) return d;
      const newQty = (d.stkae_qty || 0) + delta;
      return { ...d, stkae_qty: newQty, stkae_amt: newQty * (d.stkae_uc || 0), _dirty: true };
    }));
  }, []);

  const setQty = useCallback((uid, val) => {
    const qty = Number(val) || 0;  // 음수 허용
    setDetails(prev => prev.map(d => {
      if (d._uid !== uid) return d;
      return { ...d, stkae_qty: qty, stkae_amt: qty * (d.stkae_uc || 0), _dirty: true };
    }));
  }, []);

  /* ── 단가 변경 ── */
  const setUc = useCallback((uid, val) => {
    const uc = Math.max(0, Number(val) || 0);
    setDetails(prev => prev.map(d => {
      if (d._uid !== uid) return d;
      return { ...d, stkae_uc: uc, stkae_amt: (d.stkae_qty || 0) * uc, _dirty: true };
    }));
  }, []);

  /* ── 행 삭제 (soft delete) ── */
  const removeRow = useCallback((uid) => {
    setDetails(prev => {
      const row = prev.find(d => d._uid === uid);
      if (!row) return prev;
      if (row._existing) {
        return prev.map(d =>
          d._uid === uid ? { ...d, live_yn: 'N', _dirty: true } : d
        );
      }
      return prev.filter(d => d._uid !== uid);
    });
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    const dirtyDetails = details.filter(d => d._dirty && d.gd_id);
    if (dirtyDetails.length === 0) { showMsg('변경 사항이 없습니다.', 'warning'); return; }
    const activeDirty = dirtyDetails.filter(d => (d.live_yn || 'Y') !== 'N');
    const noQty = activeDirty.find(d => d.stkae_qty === 0);
    if (noQty) { showMsg(`${noQty.gd_nm} - 수량을 입력하세요.`, 'warning'); return; }
    const noStka = activeDirty.find(d => !d.stka_id);
    if (noStka) { showMsg(`조정원인 미선택: ${noStka.gd_nm}`, 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyDetails.length}건 저장 + 재고 반영하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const body = {
            stkae_dt: dates.date,
            detail_list: dirtyDetails.map(d => ({
              gd_id: d.gd_id, stkae_qty: d.stkae_qty || 0,
              stkae_uc: d.stkae_uc || 0, stka_id: d.stka_id || '',
              unit_id: d.unit_id || 'EA', memo: d.memo || '',
            })),
          };
          const res = await fetch(
            `/api/stock-adjust-entry-cret/save?h_id=${filters.h_id}&s_id=${filters.s_id}&shop_id=${filters.shop_id}`,
            { method: 'POST', headers: { 'Content-Type': 'application/json' },
              credentials: 'include', body: JSON.stringify(body) }
          );
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            showMsg(err.detail || '저장 실패', 'error'); return;
          }
          showMsg('저장 + 재고 반영 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [details, dates, filters, doSearch]);

  /* ── 합계 ── */
  const totalAmt = useMemo(() => visibleDetails.reduce((s, d) => s + (d.stkae_amt || 0), 0), [visibleDetails]);
  const totalQty = useMemo(() => visibleDetails.reduce((s, d) => s + (d.stkae_qty || 0), 0), [visibleDetails]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%',
                  background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>

      {/* ── 툴바 ── */}
      <MobileToolbar
        user={user} title="재고조정/폐기" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="single" dates={dates} onDateChange={setDates}
        buttons={{ search: true, save: true }}
        onSave={doSave}
      />

      {/* ── 액션 바: 바코드 + 검색 ── */}
      <div style={st.actionBar}>
        <button type="button" onClick={() => {
          if (!searched) {
            showMsg('먼저 [조회] 버튼으로 상품을 로드하세요.', 'warning');
            return;
          }
          setScannerOpen(true);
        }}
          style={{ ...st.actionBtn, background: BRAND, color: '#fff' }}>
          📷 바코드
        </button>
        <button type="button" onClick={() => {
          if (!searched) { showMsg('먼저 [조회] 버튼으로 상품을 로드하세요.', 'warning'); return; }
          setShowSearch(!showSearch);
          setTimeout(() => searchInputRef.current?.focus(), 100);
        }}
          style={{ ...st.actionBtn, background: '#2563eb', color: '#fff' }}>
          🔍 검색
        </button>
        <div style={{ fontSize: 12, color: '#6b7280', marginLeft: 'auto' }}>
          {dates.date}
        </div>
      </div>

      {/* ── 상품 검색 패널 ── */}
      {showSearch && (
        <div style={st.searchPanel}>
          <div style={{ position: 'relative' }}>
            <input
              ref={searchInputRef}
              type="text"
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              placeholder="상품ID / 상품명 / 바코드"
              style={{ ...st.searchInput, paddingRight: 32 }}
            />
            {searchText && (
              <button type="button" onClick={() => setSearchText('')}
                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)',
                         background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                         fontSize: 16, color: '#9ca3af', lineHeight: 1 }}>✕</button>
            )}
          </div>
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

      {/* ── 조정 상세 리스트 ── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        {!searched ? (
          <div style={st.emptyMsg}>조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : visibleDetails.length === 0 ? (
          <div style={st.emptyMsg}>바코드 스캔 또는 검색으로 상품을 추가하세요.</div>
        ) : (
          visibleDetails.map(d => (
            <div key={d._uid} style={st.card}>
              {/* 상품 정보 */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: '#1f2937' }}>{d.gd_nm}</div>
                  <div style={{ fontSize: 11, lineHeight: '16px', color: '#6b7280', marginTop: 2, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                    <span>{d.gd_id}</span>
                    {d.gd_barcode && <span style={{ color: '#2563eb', fontFamily: 'monospace' }}>{d.gd_barcode}</span>}
                    <span>{d.unit_id}</span>
                    <span>판매 {numFmt(d.gd_uc || 0)}원</span>
                    <span style={{ color: '#f59e0b', fontWeight: 600 }}>재고 {numFmt(d.stk_qty ?? 0)}</span>
                  </div>
                </div>
                <button type="button" onClick={() => removeRow(d._uid)} style={st.removeBtn}>✕</button>
              </div>

              {/* 조정원인 드롭다운 */}
              <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 11, color: '#9ca3af', flexShrink: 0 }}>원인</span>
                <select value={d.stka_id || ''} onChange={e => changeStka(d._uid, e.target.value)}
                  style={st.stkaSelect}>
                  <option value="">선택</option>
                  {stkaOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>

              {/* 수량 + 단가 + 금액 */}
              <div style={{ display: 'flex', alignItems: 'center', marginTop: 8, gap: 6 }}>
                <button type="button" onClick={() => changeQty(d._uid, -1)} style={st.qtyBtn}>−</button>
                <input
                  type="number"
                  inputMode="numeric"
                  value={d.stkae_qty || 0}
                  onChange={e => setQty(d._uid, e.target.value)}
                  onFocus={e => e.target.select()}
                  style={st.qtyInput}
                />
                <button type="button" onClick={() => changeQty(d._uid, 1)} style={{ ...st.qtyBtn, background: BRAND, color: '#fff' }}>+</button>
                <span style={st.ucLabel}>단가</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={numFmt(d.stkae_uc || 0)}
                  onChange={e => setUc(d._uid, e.target.value.replace(/[^0-9]/g, ''))}
                  onFocus={e => e.target.select()}
                  style={st.ucInput}
                />
                <div style={{ marginLeft: 'auto', fontWeight: 700, fontSize: 15, color: '#1f2937', whiteSpace: 'nowrap' }}>
                  {numFmt(d.stkae_amt)}원
                </div>
              </div>
            </div>
          ))
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {/* ── 하단 합계 바 ── */}
      {visibleDetails.length > 0 && (
        <div style={st.summaryBar}>
          <div style={{ fontSize: 13, color: '#6b7280' }}>
            {visibleDetails.length}품목 · 수량 {numFmt(totalQty)}
          </div>
          <div style={{ fontWeight: 800, fontSize: 18, color: '#1f2937' }}>
            {numFmt(totalAmt)}원
          </div>
        </div>
      )}

      {loading && <div style={st.loadingOverlay}><div style={st.spinner} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></div>}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))} />
      <BarcodeScanner show={scannerOpen} onScan={handleScanResult} onClose={() => setScannerOpen(false)} title="재고조정 바코드 스캔" />
    </div>
  );
};

export default StockAdjustEntryCretMobile;

/* ── 스타일 ── */
const st = {
  actionBar: {
    display: 'flex', gap: 8, padding: '8px 12px', background: '#fff',
    borderBottom: '1px solid #e5e7eb', alignItems: 'center',
  },
  actionBtn: {
    padding: '8px 14px', borderRadius: 8, border: 'none',
    fontSize: 13, fontWeight: 600, cursor: 'pointer',
  },
  searchPanel: {
    padding: '8px 12px', background: '#fff', borderBottom: '1px solid #e5e7eb',
  },
  searchInput: {
    width: '100%', padding: '10px 12px', border: '1px solid #d1d5db',
    borderRadius: 8, fontSize: 14, boxSizing: 'border-box',
  },
  searchResults: {
    maxHeight: 200, overflowY: 'auto', marginTop: 4,
    border: '1px solid #e5e7eb', borderRadius: 8, background: '#fff',
  },
  searchItem: {
    padding: '10px 12px', borderBottom: '1px solid #f3f4f6', cursor: 'pointer',
  },
  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  removeBtn: {
    background: 'none', border: 'none', fontSize: 18, color: '#9ca3af',
    cursor: 'pointer', padding: '0 4px',
  },
  stkaSelect: {
    flex: 1, padding: '7px 8px', border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 12, color: '#111827', background: '#fefdfa', boxSizing: 'border-box',
    WebkitAppearance: 'none', appearance: 'none', minWidth: 0,
  },
  qtyBtn: {
    width: 36, height: 36, borderRadius: 8, border: '1px solid #d1d5db',
    background: '#f3f4f6', fontSize: 18, fontWeight: 700,
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
  },
  qtyInput: {
    width: 60, height: 36, textAlign: 'center', fontSize: 16, fontWeight: 700,
    border: '1px solid #d1d5db', borderRadius: 8,
    background: '#fefdfa',
  },
  ucLabel: {
    fontSize: 11, color: '#9ca3af', marginLeft: 6, flexShrink: 0,
  },
  ucInput: {
    width: 80, flexShrink: 0, height: 36, textAlign: 'right',
    fontSize: 14, fontWeight: 600, color: '#1f2937',
    border: '1px solid #d1d5db', borderRadius: 8, padding: '0 8px',
    boxSizing: 'border-box',
    background: '#fefdfa',
  },
  summaryBar: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '10px 16px', background: '#fff', borderTop: '1px solid #e5e7eb',
    paddingBottom: 'calc(10px + env(safe-area-inset-bottom))',
    flexShrink: 0,
  },
  emptyMsg: {
    textAlign: 'center', padding: 40, color: '#9ca3af', fontSize: 13,
  },
  loadingOverlay: {
    position: 'absolute', inset: 0, background: 'rgba(255,255,255,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
  },
  spinner: {
    width: 32, height: 32, border: '3px solid #e5e7eb', borderTop: `3px solid ${BRAND}`,
    borderRadius: '50%', animation: 'spin 0.8s linear infinite',
  },
};
