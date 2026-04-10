/**
 * PrsSorderCretMobile – 매장 입고 등록 (모바일)
 * 바코드 스캔 + 상품 검색 → 수량 입력 → 저장
 * 백엔드 API: 기존 prs-sorder-cret 라우터 공유
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt, today } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';

/* ── 바코드 스캐너 (동적 import, 미사용 시 번들 제외) ── */
let Html5Qrcode = null;
const loadScanner = async () => {
  if (!Html5Qrcode) {
    const mod = await import('html5-qrcode');
    Html5Qrcode = mod.Html5Qrcode;
  }
  return Html5Qrcode;
};

const PrsSorderCretMobile = ({ user, onBack, onMenuOpen }) => {
  /* ── 공통 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ date: today() });
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 데이터 ── */
  const [goodsRaw, setGoodsRaw] = useState([]);    // 상품 마스터
  const [headers, setHeaders] = useState([]);        // 기존 입고 헤더
  const [selectedHeader, setSelectedHeader] = useState(null);
  const [details, setDetails] = useState([]);        // 입고 상세
  const uidRef = useRef(0);

  /* ── 검색 ── */
  const [searchText, setSearchText] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const searchInputRef = useRef(null);

  /* ── 바코드 스캐너 ── */
  const [scanning, setScanning] = useState(false);
  const scannerRef = useRef(null);
  const scannerDivId = 'barcode-reader';

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); stopScanner(); }, []);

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

    setLoading(true);
    setSelectedHeader(null);
    setDetails([]);
    try {
      const [gRes, hRes] = await Promise.all([
        apiFetchRaw('/api/prs-sorder-cret/goods-list', { h_id, s_id, shop_id }, opts),
        apiFetchRaw('/api/prs-sorder-cret/header-list', { h_id, s_id, shop_id, so_dt: dates.date }, opts),
      ]);
      setGoodsRaw(Array.isArray(gRes) ? gRes : []);
      const hList = Array.isArray(hRes) ? hRes : [];
      setHeaders(hList);
      // 첫 번째 헤더 자동 선택
      if (hList.length > 0) {
        setSelectedHeader(hList[0]);
        await loadDetail(h_id, s_id, shop_id, dates.date, hList[0].so_no, opts);
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

  /* ── 상세 로드 ── */
  const loadDetail = async (h_id, s_id, shop_id, so_dt, so_no, opts = {}) => {
    try {
      const res = await apiFetchRaw('/api/prs-sorder-cret/detail-list',
        { h_id, s_id, shop_id, so_dt, so_no }, opts);
      const rows = (Array.isArray(res) ? res : []).map(r => ({
        ...r,
        sog_amt: (r.sog_si_qty || r.sog_qty || 0) * (r.sog_uc || 0),
        _uid: ++uidRef.current,
      }));
      setDetails(rows);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('상세 조회 오류: ' + e.message, 'error');
    }
  };

  /* ── 헤더 선택 ── */
  const selectHeader = useCallback(async (h) => {
    setSelectedHeader(h);
    setLoading(true);
    try {
      await loadDetail(filters.h_id, filters.s_id, filters.shop_id, dates.date, h.so_no);
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  /* ── 신규 헤더 ── */
  const doNewHeader = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id || !shop_id || shop_id === 'ALL') { showMsg('브랜드/매장을 선택하세요.', 'warning'); return; }

    setLoading(true);
    try {
      const res = await apiFetchRaw('/api/prs-sorder-cret/create-header',
        { h_id, s_id, shop_id, so_dt: dates.date }, { method: 'POST' });
      if (res && res.so_no) {
        const newH = { so_no: res.so_no, so_st: 'I', so_amt: 0, memo: '' };
        setHeaders(prev => [...prev, newH]);
        setSelectedHeader(newH);
        setDetails([]);
        showMsg(`입고 No.${res.so_no} 생성`, 'success');
      }
    } catch (e) {
      showMsg('생성 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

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
  const addGoods = useCallback((gd, qty = 1) => {
    const existing = details.find(d => d.gd_id === gd.gd_id);
    if (existing) {
      // 이미 있으면 수량 +1
      setDetails(prev => prev.map(d =>
        d.gd_id === gd.gd_id
          ? { ...d, sog_si_qty: (d.sog_si_qty || 0) + qty, sog_amt: ((d.sog_si_qty || 0) + qty) * (d.sog_uc || 0), _dirty: true }
          : d
      ));
      showMsg(`${gd.gd_nm} 수량 +${qty}`, 'info');
    } else {
      const newRow = {
        gd_id: gd.gd_id, gd_nm: gd.gd_nm, unit_id: gd.unit_nm || gd.unit_id,
        sog_si_qty: qty, sog_uc: gd.gd_sorder_uc || 0,
        sog_amt: qty * (gd.gd_sorder_uc || 0),
        gd_tax_st: gd.gd_tax_st || 'V', memo: '',
        _uid: ++uidRef.current, _dirty: true,
      };
      setDetails(prev => [...prev, newRow]);
    }
    setSearchText('');
    setShowSearch(false);
  }, [details]);

  /* ── 바코드로 상품 찾기 ── */
  const findByBarcode = useCallback((barcode) => {
    const gd = goodsRaw.find(g => g.gd_barcode === barcode);
    if (gd) {
      addGoods(gd, 1);
    } else {
      showMsg(`바코드 ${barcode}에 해당하는 상품이 없습니다.`, 'warning');
    }
  }, [goodsRaw, addGoods]);

  /* ── 바코드 스캐너 시작/중지 ── */
  const startScanner = useCallback(async () => {
    try {
      const Cls = await loadScanner();
      const scanner = new Cls(scannerDivId);
      scannerRef.current = scanner;
      setScanning(true);

      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 100 }, aspectRatio: 1.0 },
        (decodedText) => {
          findByBarcode(decodedText.trim());
          // 연속 스캔: 스캐너 유지
        },
        () => {} // 무시
      );
    } catch (e) {
      setScanning(false);
      showMsg('카메라 접근 오류: ' + e.message, 'error');
    }
  }, [findByBarcode]);

  const stopScanner = useCallback(async () => {
    try {
      if (scannerRef.current) {
        await scannerRef.current.stop();
        scannerRef.current.clear();
        scannerRef.current = null;
      }
    } catch (e) { /* ignore */ }
    setScanning(false);
  }, []);

  /* ── 수량 변경 ── */
  const changeQty = useCallback((uid, delta) => {
    setDetails(prev => prev.map(d => {
      if (d._uid !== uid) return d;
      const newQty = Math.max(0, (d.sog_si_qty || 0) + delta);
      return { ...d, sog_si_qty: newQty, sog_amt: newQty * (d.sog_uc || 0), _dirty: true };
    }));
  }, []);

  /* ── 수량 직접 입력 ── */
  const setQty = useCallback((uid, val) => {
    const qty = Math.max(0, Number(val) || 0);
    setDetails(prev => prev.map(d => {
      if (d._uid !== uid) return d;
      return { ...d, sog_si_qty: qty, sog_amt: qty * (d.sog_uc || 0), _dirty: true };
    }));
  }, []);

  /* ── 행 삭제 ── */
  const removeRow = useCallback((uid) => {
    setDetails(prev => prev.filter(d => d._uid !== uid));
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    if (!selectedHeader) { showMsg('입고 헤더를 선택하세요.', 'warning'); return; }
    if (details.length === 0) { showMsg('입고 상품이 없습니다.', 'warning'); return; }

    const zeroQty = details.find(d => (d.sog_si_qty || 0) <= 0);
    if (zeroQty) { showMsg(`${zeroQty.gd_nm} - 수량을 입력하세요.`, 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${details.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const body = {
            so_dt: dates.date, so_no: selectedHeader.so_no, memo: '',
            detail_list: details.map(d => ({
              gd_id: d.gd_id, sog_qty: d.sog_si_qty, sog_si_qty: d.sog_si_qty,
              sog_uc: d.sog_uc, gd_tax_st: d.gd_tax_st || 'V', memo: d.memo || '',
            })),
          };
          const res = await fetch(
            `/api/prs-sorder-cret/save?h_id=${filters.h_id}&s_id=${filters.s_id}&shop_id=${filters.shop_id}`,
            { method: 'POST', headers: { 'Content-Type': 'application/json' },
              credentials: 'include', body: JSON.stringify(body) }
          );
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            showMsg(err.detail || '저장 실패', 'error'); return;
          }
          showMsg('저장 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedHeader, details, dates, filters, doSearch]);

  /* ── 합계 ── */
  const totalAmt = useMemo(() => details.reduce((s, d) => s + (d.sog_amt || 0), 0), [details]);
  const totalQty = useMemo(() => details.reduce((s, d) => s + (d.sog_si_qty || 0), 0), [details]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%',
                  background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>

      {/* ── 툴바 ── */}
      <MobileToolbar
        user={user} title="입고 등록" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="single" dates={dates} onDateChange={setDates}
        buttons={{ search: true, save: true, new: true }}
        onSave={doSave} onNew={doNewHeader}
      />

      {/* ── 바코드 스캐너 영역 ── */}
      {scanning && (
        <div style={st.scannerWrap}>
          <div id={scannerDivId} style={{ width: '100%' }} />
          <button type="button" onClick={stopScanner} style={st.scannerCloseBtn}>
            스캔 닫기
          </button>
        </div>
      )}

      {/* ── 액션 바: 바코드 + 검색 ── */}
      <div style={st.actionBar}>
        <button type="button" onClick={scanning ? stopScanner : startScanner}
          style={{ ...st.actionBtn, background: scanning ? '#ef4444' : BRAND, color: '#fff' }}>
          {scanning ? '■ 스캔중지' : '📷 바코드'}
        </button>
        <button type="button" onClick={() => { setShowSearch(!showSearch); setTimeout(() => searchInputRef.current?.focus(), 100); }}
          style={{ ...st.actionBtn, background: '#2563eb', color: '#fff' }}>
          🔍 검색
        </button>
        {selectedHeader && (
          <div style={{ fontSize: 12, color: '#6b7280', marginLeft: 'auto' }}>
            No.{selectedHeader.so_no}
          </div>
        )}
      </div>

      {/* ── 상품 검색 패널 ── */}
      {showSearch && (
        <div style={st.searchPanel}>
          <input
            ref={searchInputRef}
            type="text"
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
            placeholder="상품ID / 상품명 / 바코드"
            style={st.searchInput}
          />
          {filteredGoods.length > 0 && (
            <div style={st.searchResults}>
              {filteredGoods.map(gd => (
                <div key={gd.gd_id} onClick={() => addGoods(gd, 1)} style={st.searchItem}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{gd.gd_nm}</div>
                  <div style={{ fontSize: 11, color: '#6b7280' }}>
                    {gd.gd_id} · {numFmt(gd.gd_sorder_uc || 0)}원 · 재고 {gd.stk_qty ?? '-'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── 헤더 선택 (2건 이상) ── */}
      {headers.length > 1 && (
        <div style={st.headerBar}>
          {headers.map(h => (
            <button type="button" key={h.so_no}
              onClick={() => selectHeader(h)}
              style={{ ...st.headerChip, ...(selectedHeader?.so_no === h.so_no ? st.headerChipActive : {}) }}>
              No.{h.so_no}
            </button>
          ))}
        </div>
      )}

      {/* ── 입고 상세 리스트 ── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        {!selectedHeader ? (
          <div style={st.emptyMsg}>
            {headers.length === 0 ? '조회 후 [신규] 버튼으로 입고를 시작하세요.' : '입고 헤더를 선택하세요.'}
          </div>
        ) : details.length === 0 ? (
          <div style={st.emptyMsg}>바코드 스캔 또는 검색으로 상품을 추가하세요.</div>
        ) : (
          details.map(d => (
            <div key={d._uid} style={st.card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: '#1f2937' }}>{d.gd_nm}</div>
                  <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>
                    {d.gd_id} · {d.unit_id} · @{numFmt(d.sog_uc)}
                  </div>
                </div>
                <button type="button" onClick={() => removeRow(d._uid)} style={st.removeBtn}>✕</button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', marginTop: 10, gap: 8 }}>
                <button type="button" onClick={() => changeQty(d._uid, -1)} style={st.qtyBtn}>−</button>
                <input
                  type="number"
                  value={d.sog_si_qty || 0}
                  onChange={e => setQty(d._uid, e.target.value)}
                  style={st.qtyInput}
                />
                <button type="button" onClick={() => changeQty(d._uid, 1)} style={{ ...st.qtyBtn, background: BRAND, color: '#fff' }}>+</button>
                <div style={{ marginLeft: 'auto', fontWeight: 700, fontSize: 15, color: '#1f2937' }}>
                  {numFmt(d.sog_amt)}원
                </div>
              </div>
            </div>
          ))
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {/* ── 하단 합계 바 ── */}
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

      {loading && <div style={st.loadingOverlay}><div style={st.spinner} /></div>}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))} />
    </div>
  );
};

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
  scannerWrap: {
    position: 'relative', background: '#000',
  },
  scannerCloseBtn: {
    position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)',
    padding: '8px 24px', borderRadius: 20, background: 'rgba(0,0,0,0.7)',
    color: '#fff', border: 'none', fontSize: 13, fontWeight: 600, cursor: 'pointer',
    zIndex: 10,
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
  headerBar: {
    display: 'flex', gap: 6, padding: '6px 12px', background: '#fff',
    borderBottom: '1px solid #e5e7eb', overflowX: 'auto',
  },
  headerChip: {
    padding: '4px 12px', borderRadius: 16, border: '1px solid #d1d5db',
    background: '#fff', fontSize: 12, fontWeight: 500, cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  headerChipActive: {
    background: BRAND, color: '#fff', borderColor: BRAND,
  },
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
    width: 60, height: 36, textAlign: 'center', fontSize: 16, fontWeight: 700,
    border: '1px solid #d1d5db', borderRadius: 8,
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

export default PrsSorderCretMobile;
