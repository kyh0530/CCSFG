/**
 * StockBookUserMobile – 월별 실사 등록 (모바일)
 * stock_book_user 테이블, 재고 미반영. 바코드 스캔 → 수량 입력 → 저장
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt, today } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import BarcodeScanner from './BarcodeScanner';

const StockBookUserMobile = ({ user, onBack, onMenuOpen }) => {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  // 실사월
  const [sbuYm, setSbuYm] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  const [searched, setSearched] = useState(false);
  const [data, setData] = useState([]);
  const [header, setHeader] = useState(null);
  const isClosed = header?.sbu_stt_yn === 'Y';

  const [slotNo, setSlotNo] = useState(null);
  const [slotUsers, setSlotUsers] = useState([]);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [searchText, setSearchText] = useState('');

  const uidRef = useRef(0);
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  // 무한스크롤
  const PAGE_SIZE = 50;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef(null);
  const scrollAreaRef = useRef(null);

  const inputColKey = slotNo ? `sbu_input_qty${slotNo}` : null;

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
      // 헤더
      const hRes = await apiFetchRaw('/api/stock-book-user-cret/header', {
        h_id, s_id, shop_id, sbu_yyyymm: sbuYm,
      }, opts);
      const hdr = hRes?.data || null;
      setHeader(hdr);

      // 슬롯 유저 추출
      const users = [];
      if (hdr) {
        for (let i = 1; i <= 6; i++) {
          const usrid = hdr[`sbu_input_usrid${i}`] || '';
          const nm = hdr[`sbu_input_nm${i}`] || '';
          if (usrid) users.push({ no: i, usrid, nm });
        }
      }
      setSlotUsers(users);

      // 슬롯 확인
      const slotRes = await apiFetchRaw('/api/stock-book-user-cret/slot-status', {
        h_id, s_id, shop_id, sbu_yyyymm: sbuYm,
      }, opts);
      if (slotRes?.code === 1) {
        showMsg(slotRes.message, 'warning');
        setSlotNo(null);
      } else {
        setSlotNo(slotRes?.slot_no || null);
      }

      // 상세
      const dRes = await apiFetchRaw('/api/stock-book-user-cret/detail', {
        h_id, s_id, shop_id, sbu_yyyymm: sbuYm,
      }, opts);
      const rows = unwrap(dRes);
      setData(rows.map(r => ({
        ...r,
        gap_qty: (r.sbu_qty || 0) - (r.sbu_bf_qty || 0),
        _uid: ++uidRef.current,
      })));
      setSearched(true);

      if (hdr?.sbu_stt_yn === 'Y') {
        showMsg('마감 완료된 자료입니다. 수정 불가.', 'warning');
      }
      if (!hdr) {
        showMsg('실사 내역이 없습니다. CC에서 [신규] 생성 후 진행하세요.', 'info');
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, sbuYm, user]);

  /* ── 상품 필터 ── */
  const filteredData = useMemo(() => {
    if (!searchText.trim()) return data;
    const s = searchText.trim().toLowerCase();
    return data.filter(r =>
      (r.gd_id || '').toLowerCase().includes(s) ||
      (r.gd_nm || '').toLowerCase().includes(s) ||
      (r.gd_barcode || '').toLowerCase().includes(s)
    );
  }, [data, searchText]);

  /* ── 렌더 대상 (50건씩) ── */
  const visibleData = useMemo(
    () => filteredData.slice(0, visibleCount),
    [filteredData, visibleCount],
  );

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    if (scrollAreaRef.current) scrollAreaRef.current.scrollTop = 0;
  }, [searchText, data]);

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

  /* ── 바코드 스캔 ── */
  const handleScanResult = useCallback((barcode) => {
    setScannerOpen(false);
    const bc = (barcode || '').trim();
    if (!bc) return;
    setSearchText(bc);
  }, []);

  /* ── 수량 변경 ── */
  const changeInput = useCallback((uid, val) => {
    if (!inputColKey || isClosed) return;
    const qty = Math.max(0, Number(val) || 0);
    setData(prev => prev.map(r => {
      if (r._uid !== uid) return r;
      const upd = { ...r, [inputColKey]: qty, _dirty: true };
      const total = (upd.sbu_input_qty1 || 0) + (upd.sbu_input_qty2 || 0)
                  + (upd.sbu_input_qty3 || 0) + (upd.sbu_input_qty4 || 0)
                  + (upd.sbu_input_qty5 || 0) + (upd.sbu_input_qty6 || 0);
      upd.sbu_qty = total;
      upd.gap_qty = total - (upd.sbu_bf_qty || 0);
      return upd;
    }));
  }, [inputColKey, isClosed]);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    if (isClosed) { showMsg('마감 완료된 자료입니다.', 'warning'); return; }
    if (!slotNo) { showMsg('슬롯이 할당되지 않았습니다.', 'warning'); return; }
    const dirtyRows = data.filter(d => d._dirty);
    if (dirtyRows.length === 0) { showMsg('수정된 항목이 없습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건 저장하시겠습니까?\n(재고에는 반영되지 않습니다)`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading(true);
        try {
          await apiFetchRaw('/api/stock-book-user-cret/save', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, sbu_yyyymm: sbuYm,
          }, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              detail_list: dirtyRows.map(d => ({
                gd_id: d.gd_id, input_qty: d[inputColKey] || 0,
              })),
            }),
          });
          showMsg('저장 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, slotNo, inputColKey, isClosed, filters, sbuYm, doSearch]);

  const dirtyCount = data.filter(d => d._dirty).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9',
                  fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar user={user} title="월마감 실사" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="none"
        buttons={{ search: true }}
      >
        <div style={fs.row}>
          <span style={{ fontSize: 12, color: '#6b7280', whiteSpace: 'nowrap' }}>실사월</span>
          <input type="month" value={sbuYm} onChange={e => setSbuYm(e.target.value)}
            style={{ fontSize: 13, padding: '4px 8px', border: '1px solid #d1d5db',
                     borderRadius: 8, flex: 1, maxWidth: 150 }} />
        </div>
      </MobileToolbar>

      {/* 상태 + 검색 바 */}
      <div style={{ padding: '6px 12px', background: isClosed ? '#fef2f2' : '#fff',
        borderBottom: '1px solid #e5e7eb', display: 'flex', gap: 8, alignItems: 'center' }}>
        {isClosed && <span style={{ fontSize: 11, color: '#b91c1c', fontWeight: 600 }}>마감</span>}
        {slotNo && !isClosed && (
          <span style={{ fontSize: 11, color: BRAND, fontWeight: 600, whiteSpace: 'nowrap' }}>
            슬롯{slotNo}
          </span>
        )}
        <div style={{ flex: 1, position: 'relative' }}>
          <input type="text" value={searchText} onChange={e => setSearchText(e.target.value)}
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
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>상품수</span>
            <span style={st.summaryValue}>{numFmt(visibleData.length)}<span style={{ fontSize: 10, fontWeight: 400, color: '#9ca3af' }}>/{numFmt(filteredData.length)}</span></span>
          </div>
          <div style={st.summaryDivider} />
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>수정</span>
            <span style={{ ...st.summaryValue, color: dirtyCount > 0 ? '#ef4444' : '#6b7280' }}>{dirtyCount}</span>
          </div>
          {slotUsers.length > 0 && (
            <>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>실사자</span>
                <span style={{ fontSize: 11, color: '#6b7280' }}>
                  {slotUsers.map(u => u.nm || u.usrid).join(', ')}
                </span>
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
          <div style={st.empty}>
            {header ? '조회 결과가 없습니다.' : 'CC에서 [신규] 생성 후 진행하세요.'}
          </div>
        ) : (
          visibleData.map(row => {
            const myInput = inputColKey ? (row[inputColKey] || 0) : 0;
            const gap = row.gap_qty || 0;
            const disabled = !slotNo || isClosed;
            return (
              <div key={row._uid} style={st.card}>
                {/* 상단: 상품정보 */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: '#1f2937' }}>{row.gd_nm}</div>
                  <div style={{ fontSize: 11, lineHeight: '16px', color: '#6b7280', marginTop: 2, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                    <span>{row.gd_id}</span>
                    {row.gd_barcode && <span style={{ color: '#2563eb', fontFamily: 'monospace' }}>{row.gd_barcode}</span>}
                    <span>{row.unit_nm}</span>
                    <span>판매 {numFmt(row.gd_prs_uc || 0)}원</span>
                    <span>기준 <b style={{ color: '#1f2937' }}>{numFmt(row.sbu_bf_qty || 0)}</b></span>
                  </div>
                </div>

                {/* 하단: -/수량/+ 버튼 + 차액 */}
                <div style={{ display: 'flex', alignItems: 'center', marginTop: 10, gap: 6 }}>
                  <button type="button" onClick={() => changeInput(row._uid, myInput - 1)}
                    disabled={disabled} style={st.qtyBtn}>−</button>
                  <input type="number" inputMode="numeric"
                    value={myInput || ''}
                    onChange={e => changeInput(row._uid, e.target.value)}
                    onFocus={e => e.target.select()}
                    disabled={disabled}
                    style={st.qtyInput} />
                  <button type="button" onClick={() => changeInput(row._uid, myInput + 1)}
                    disabled={disabled}
                    style={{ ...st.qtyBtn, background: disabled ? '#f3f4f6' : BRAND, color: disabled ? '#9ca3af' : '#fff' }}>+</button>
                  <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                    <div style={{ fontSize: 10, color: '#9ca3af' }}>차액</div>
                    <div style={{ fontSize: 16, fontWeight: 700,
                      color: gap < 0 ? '#ef4444' : gap > 0 ? '#2563eb' : '#6b7280' }}>
                      {gap > 0 ? '+' : ''}{numFmt(gap)}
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

      {/* 하단 저장 버튼 */}
      {dirtyCount > 0 && !isClosed && (
        <div style={st.bottomBar}>
          <button type="button" onClick={doSave} style={st.saveBtn}>
            저장 ({dirtyCount}건)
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

export default StockBookUserMobile;
