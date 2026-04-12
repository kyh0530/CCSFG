/**
 * StockBookDayVrfMobile – 일별 실사 등록 (모바일)
 * 바코드 스캔 → 전일수량 표시 → 실사수량 입력 → 저장(재고 즉시 반영)
 * 백엔드 API: stock_book_day_vrf_cret 라우터 공유
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt, today } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import BarcodeScanner from './BarcodeScanner';

const StockBookDayVrfMobile = ({ user, onBack, onMenuOpen }) => {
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

  const [searched, setSearched] = useState(false);
  const [data, setData] = useState([]);
  const [slotNo, setSlotNo] = useState(null);
  const [slotUsers, setSlotUsers] = useState([]);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const searchInputRef = useRef(null);

  const uidRef = useRef(0);
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  // 무한스크롤
  const PAGE_SIZE = 50;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef(null);
  const scrollAreaRef = useRef(null);

  // 합계 바 필터 모드: 'all' | 'vrf' | 'dirty'
  const [filterMode, setFilterMode] = useState('all');

  const inputColKey = slotNo ? `stk_user_input${slotNo}` : null;

  const unwrap = (res) => {
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.data)) return res.data;
    return [];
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

    setLoading(true);
    setSearched(false);
    try {
      // 슬롯 확인
      const slotRes = await apiFetchRaw('/api/stock-book-day-vrf-cret/slot-status', {
        h_id, s_id, shop_id, stk_dt: dates.date,
      }, opts);
      let mySlot = null;
      if (slotRes?.code === 1) {
        showMsg(slotRes.message, 'warning');
        setSlotNo(null);
      } else {
        mySlot = slotRes?.slot_no || null;
        setSlotNo(mySlot);
      }

      // 데이터 조회
      const res = await apiFetchRaw('/api/stock-book-day-vrf-cret/list', {
        h_id, s_id, shop_id, stk_dt: dates.date,
      }, opts);
      const rows = unwrap(res);
      setData(rows.map(r => {
        const total = (r.stk_user_input1 || 0) + (r.stk_user_input2 || 0) + (r.stk_user_input3 || 0)
                    + (r.stk_user_input4 || 0) + (r.stk_user_input5 || 0);
        const origInput = mySlot ? (r[`stk_user_input${mySlot}`] || 0) : 0;
        return {
          ...r,
          vrf_total: r.stk_live_vrf_qty != null ? r.stk_live_vrf_qty : total,
          vrf_diff: r.stk_live_vrf_diff != null ? r.stk_live_vrf_diff : (total > 0 ? total - (r.bf_qty || 0) : 0),
          _origInput: origInput,
          _uid: ++uidRef.current,
        };
      }));

      // 슬롯 유저 추출
      if (rows.length > 0) {
        const users = [];
        for (let i = 1; i <= 5; i++) {
          const usrid = rows[0][`stk_input_usrid${i}`] || '';
          if (usrid) users.push({ no: i, usrid });
        }
        setSlotUsers(users);
      }
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

  /* ── 상품 필터 ── */
  const filteredData = useMemo(() => {
    let list = data;
    // 합계 바 필터
    if (filterMode === 'vrf') {
      list = list.filter(r => r.stk_live_vrf_qty != null && r.stk_live_vrf_qty !== 0);
    } else if (filterMode === 'dirty') {
      list = list.filter(r => r._dirty);
    }
    // 검색 필터
    if (searchText.trim()) {
      const s = searchText.trim().toLowerCase();
      list = list.filter(r =>
        (r.gd_id || '').toLowerCase().includes(s) ||
        (r.gd_nm || '').toLowerCase().includes(s) ||
        (r.gd_barcode || '').toLowerCase().includes(s)
      );
    }
    return list;
  }, [data, searchText, filterMode]);

  /* ── 렌더 대상 (50건씩) ── */
  const visibleData = useMemo(
    () => filteredData.slice(0, visibleCount),
    [filteredData, visibleCount],
  );

  /* ── 필터 변경 시 visibleCount 리셋 + 스크롤 맨 위로 ── */
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    if (scrollAreaRef.current) scrollAreaRef.current.scrollTop = 0;
  }, [searchText, data, filterMode]);

  /* ── IntersectionObserver 로 페이지 추가 로드 ── */
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    if (visibleCount >= filteredData.length) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        setVisibleCount(c => Math.min(c + PAGE_SIZE, filteredData.length));
      }
    }, { root: scrollAreaRef.current || null, rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [visibleCount, filteredData.length]);

  /* ── 바코드 스캔 → 해당 상품 포커스 ── */
  const handleScanResult = useCallback((barcode) => {
    setScannerOpen(false);
    const bc = (barcode || '').trim();
    if (!bc) return;
    setFilterMode('all');
    setSearchText(bc);
    setShowSearch(false);
  }, []);

  /* ── 수량 변경 ── */
  const changeInput = useCallback((uid, val) => {
    if (!inputColKey) return;
    const qty = Math.max(0, Number(val) || 0);
    setData(prev => prev.map(r => {
      if (r._uid !== uid) return r;
      const upd = { ...r, [inputColKey]: qty, _dirty: true };
      const total = (upd.stk_user_input1 || 0) + (upd.stk_user_input2 || 0)
                  + (upd.stk_user_input3 || 0) + (upd.stk_user_input4 || 0)
                  + (upd.stk_user_input5 || 0);
      upd.vrf_total = total;
      upd.vrf_diff = total - (upd.bf_qty || 0);
      return upd;
    }));
  }, [inputColKey]);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    if (!slotNo) { showMsg('슬롯이 할당되지 않았습니다.', 'warning'); return; }
    const dirtyRows = data.filter(d => d._dirty);
    if (dirtyRows.length === 0) { showMsg('수정된 항목이 없습니다.', 'warning'); return; }
    setFilterMode('dirty');

    // 금일 거래 있는 상품 체크
    const conflictRows = dirtyRows.filter(d =>
      (d.stk_bsn_qty || 0) !== 0 || (d.stk_prs_qty || 0) !== 0 || (d.stk_stkae_qty || 0) !== 0
    );
    const msg = conflictRows.length > 0
      ? `${dirtyRows.length}건 저장 + 재고 반영하시겠습니까?\n\n⚠️ 금일 거래가 있는 상품 ${conflictRows.length}건이 포함되어 있습니다.\n(${conflictRows.map(d => d.gd_nm).slice(0, 3).join(', ')}${conflictRows.length > 3 ? ' 외 ' + (conflictRows.length - 3) + '건' : ''})`
      : `${dirtyRows.length}건 저장 + 재고 반영하시겠습니까?`;

    setConfirmDlg({
      show: true, type: conflictRows.length > 0 ? 'warning' : 'confirm',
      message: msg,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading(true);
        try {
          const res = await apiFetchRaw('/api/stock-book-day-vrf-cret/save', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, stk_dt: dates.date,
          }, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              detail_list: dirtyRows.map(d => ({
                gd_id: d.gd_id, input_qty: d[inputColKey] || 0, bf_qty: d.bf_qty || 0,
              })),
            }),
          });
          if (res?.code === 0) showMsg('저장 완료', 'success');
          setFilterMode('vrf');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, slotNo, inputColKey, filters, dates, doSearch]);

  /* ── 개별 원복 ── */
  const doCancelOne = useCallback((row) => {
    if (!slotNo) return;
    const inputVal = row[inputColKey] || 0;
    if (inputVal === 0) return;

    // 아직 저장 전(_dirty이고 DB에는 이전 값이 없는 경우) → 로컬만 0으로
    const dbVal = row._origInput;
    if (dbVal === 0 || dbVal == null) {
      // DB에 저장된 값이 없으므로 로컬 state만 초기화
      changeInput(row._uid, 0);
      // _dirty도 제거 (원래 0이었으니)
      setData(prev => prev.map(d => d._uid === row._uid ? { ...d, _dirty: false } : d));
      return;
    }

    // DB에 이미 저장된 값이 있으면 API 호출 + 확인
    setConfirmDlg({
      show: true, type: 'error',
      message: `${row.gd_nm}\n실사 원복하시겠습니까?\n재고가 역반영됩니다.`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading(true);
        try {
          await apiFetchRaw('/api/stock-book-day-vrf-cret/cancel', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
            stk_dt: dates.date, slot_no: slotNo,
          }, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ gd_ids: [row.gd_id] }),
          });
          showMsg('원복 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg('원복 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [slotNo, inputColKey, filters, dates, doSearch]);

  const dirtyCount = data.filter(d => d._dirty).length;
  const vrfCount = data.filter(d => d.stk_live_vrf_qty != null && d.stk_live_vrf_qty !== 0).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9',
                  fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar user={user} title="실사 등록" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="single" dates={dates} onDateChange={setDates}
        buttons={{ search: true }}
      />

      {/* 슬롯 + 검색 바 */}
      <div style={{ padding: '6px 12px', background: '#fff', borderBottom: '1px solid #e5e7eb',
        display: 'flex', gap: 8, alignItems: 'center' }}>
        {slotNo && (
          <span style={{ fontSize: 11, color: BRAND, fontWeight: 600, whiteSpace: 'nowrap' }}>
            슬롯{slotNo}
          </span>
        )}
        <div style={{ flex: 1, position: 'relative' }}>
          <input type="text" value={searchText} onChange={e => { setSearchText(e.target.value); setFilterMode('all'); }}
            placeholder="상품ID/명/바코드"
            style={{ width: '100%', fontSize: 13, padding: '6px 28px 6px 8px', border: '1px solid #d1d5db',
                     borderRadius: 8, outline: 'none', boxSizing: 'border-box' }} />
          {searchText && (
            <button type="button" onClick={() => setSearchText('')}
              style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                       background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                       fontSize: 16, color: '#9ca3af', lineHeight: 1 }}>✕</button>
          )}
        </div>
        <button type="button" onClick={() => setScannerOpen(true)}
          style={st.iconBtn}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 7V5a2 2 0 012-2h2M17 3h2a2 2 0 012 2v2M21 17v2a2 2 0 01-2 2h-2M7 21H5a2 2 0 01-2-2v-2"/>
            <line x1="7" y1="12" x2="17" y2="12"/>
          </svg>
        </button>
      </div>

      {/* 합계 바 */}
      {searched && (
        <div style={st.summaryBar}>
          <div style={{ ...st.summaryItem, ...st.summaryClickable, ...(filterMode === 'all' ? st.summaryActive : {}) }}
            onClick={() => setFilterMode('all')}>
            <span style={st.summaryLabel}>상품수</span>
            <span style={st.summaryValue}>{numFmt(visibleData.length)}<span style={{ fontSize: 10, fontWeight: 400, color: '#9ca3af' }}>/{numFmt(data.length)}</span></span>
          </div>
          <div style={st.summaryDivider} />
          <div style={{ ...st.summaryItem, ...st.summaryClickable, ...(filterMode === 'vrf' ? st.summaryActive : {}) }}
            onClick={() => setFilterMode(f => f === 'vrf' ? 'all' : 'vrf')}>
            <span style={st.summaryLabel}>실사완료</span>
            <span style={{ ...st.summaryValue, color: vrfCount > 0 ? BRAND : '#6b7280' }}>{vrfCount}</span>
          </div>
          <div style={st.summaryDivider} />
          <div style={{ ...st.summaryItem, ...st.summaryClickable, ...(filterMode === 'dirty' ? st.summaryActive : {}) }}
            onClick={() => setFilterMode(f => f === 'dirty' ? 'all' : 'dirty')}>
            <span style={st.summaryLabel}>수정</span>
            <span style={{ ...st.summaryValue, color: dirtyCount > 0 ? '#ef4444' : '#6b7280' }}>{dirtyCount}</span>
          </div>
          {slotUsers.length > 0 && (
            <>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>실사자</span>
                <span style={{ fontSize: 11, color: '#6b7280' }}>{slotUsers.map(u => u.usrid).join(', ')}</span>
              </div>
            </>
          )}
        </div>
      )}

      {/* 카드 리스트 */}
      <div ref={scrollAreaRef} style={{ flex: 1, overflowY: 'auto', padding: '8px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        {!searched ? (
          <div style={st.empty}>조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : filteredData.length === 0 ? (
          <div style={st.empty}>조회 결과가 없습니다.</div>
        ) : (
          visibleData.map(row => {
            const myInput = inputColKey ? (row[inputColKey] || 0) : 0;
            const hasConflict = (row.stk_bsn_qty || 0) !== 0 || (row.stk_prs_qty || 0) !== 0 || (row.stk_stkae_qty || 0) !== 0;
            const diff = row.vrf_diff || 0;
            return (
              <div key={row._uid} style={{ ...st.card, borderLeft: hasConflict ? '3px solid #fbbf24' : 'none' }}>
                {/* 상단: 상품정보 + 원복 */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, color: '#1f2937' }}>{row.gd_nm}</div>
                    <div style={{ fontSize: 11, lineHeight: '16px', color: '#6b7280', marginTop: 2, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                      <span>{row.gd_id}</span>
                      {row.gd_barcode && <span style={{ color: '#2563eb', fontFamily: 'monospace' }}>{row.gd_barcode}</span>}
                      <span>{row.unit_nm}</span>
                      <span>판매 {numFmt(row.gd_uc || 0)}원</span>
                      <span>전일 <b style={{ color: '#1f2937' }}>{numFmt(row.bf_qty || 0)}</b></span>
                      {(row.stk_bsn_qty || 0) !== 0 && <span style={{ color: '#d97706' }}>판매 {numFmt(row.stk_bsn_qty)}</span>}
                      {(row.stk_prs_qty || 0) !== 0 && <span style={{ color: '#2563eb' }}>구매 {numFmt(row.stk_prs_qty)}</span>}
                      {(row.stk_stkae_qty || 0) !== 0 && <span style={{ color: '#7c3aed' }}>조정 {numFmt(row.stk_stkae_qty)}</span>}
                    </div>
                  </div>
                  {myInput > 0 && (
                    <button type="button" onClick={() => doCancelOne(row)} style={st.removeBtn}>✕</button>
                  )}
                </div>

                {/* 하단: -/수량/+ 버튼 + 차액 */}
                <div style={{ display: 'flex', alignItems: 'center', marginTop: 10, gap: 6 }}>
                  <button type="button" onClick={() => changeInput(row._uid, myInput - 1)}
                    disabled={!slotNo} style={st.qtyBtn}>−</button>
                  <input type="number" inputMode="numeric"
                    value={myInput || ''}
                    onChange={e => changeInput(row._uid, e.target.value)}
                    onFocus={e => e.target.select()}
                    disabled={!slotNo}
                    style={st.qtyInput} />
                  <button type="button" onClick={() => changeInput(row._uid, myInput + 1)}
                    disabled={!slotNo}
                    style={{ ...st.qtyBtn, background: BRAND, color: '#fff' }}>+</button>
                  <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                    <div style={{ fontSize: 10, color: '#9ca3af' }}>차액</div>
                    <div style={{ fontSize: 16, fontWeight: 700,
                      color: diff < 0 ? '#ef4444' : diff > 0 ? '#2563eb' : '#6b7280' }}>
                      {diff > 0 ? '+' : ''}{numFmt(diff)}
                    </div>
                  </div>
                </div>

              </div>
            );
          })
        )}
        {visibleCount < filteredData.length && (
          <div ref={sentinelRef} style={st.loadMore}>불러오는 중...</div>
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {/* 하단 저장 버튼 (dirty 있을 때만) */}
      {dirtyCount > 0 && (
        <div style={st.bottomBar}>
          <button type="button" onClick={doSave} style={st.saveBtn}>
            저장 ({dirtyCount}건) + 재고 반영
          </button>
        </div>
      )}

      <BarcodeScanner show={scannerOpen} onScan={handleScanResult} onClose={() => setScannerOpen(false)} />
      {loading && <div style={st.loadingOverlay}><div style={st.spinner} /></div>}
      <ConfirmDialog show={confirmDlg.show} type={confirmDlg.type} message={confirmDlg.message}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

const st = {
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
    background: '#fefdfa',
  },
  iconBtn: {
    width: 36, height: 36, border: '1px solid #d1d5db', borderRadius: 8,
    background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
    color: '#6b7280', cursor: 'pointer',
  },
  summaryBar: {
    display: 'flex', alignItems: 'center', padding: '6px 12px',
    background: '#fff', borderBottom: '1px solid #e5e7eb', gap: 12,
  },
  summaryItem: { display: 'flex', flexDirection: 'column', alignItems: 'center' },
  summaryClickable: { cursor: 'pointer', padding: '4px 8px', borderRadius: 8 },
  summaryActive: { background: '#e0f2fe' },
  summaryLabel: { fontSize: 10, color: '#9ca3af' },
  summaryValue: { fontSize: 14, fontWeight: 700, color: '#1f2937' },
  summaryDivider: { width: 1, height: 24, background: '#e5e7eb' },
  empty: { textAlign: 'center', color: '#9ca3af', fontSize: 13, padding: 40 },
  loadMore: { textAlign: 'center', color: '#9ca3af', fontSize: 12, padding: 16 },
  bottomBar: {
    padding: '8px 12px', paddingBottom: 'calc(8px + env(safe-area-inset-bottom))',
    background: '#fff', borderTop: '1px solid #e5e7eb',
  },
  saveBtn: {
    width: '100%', padding: '12px 0', border: 'none', borderRadius: 10,
    background: BRAND, color: '#fff', fontSize: 15, fontWeight: 700, cursor: 'pointer',
  },
  loadingOverlay: {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)', zIndex: 9999,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  spinner: {
    width: 36, height: 36, border: '3px solid #fff', borderTopColor: BRAND,
    borderRadius: '50%', animation: 'spin 0.8s linear infinite',
  },
};

export default StockBookDayVrfMobile;
