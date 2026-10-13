/**
 * 생산내역 등록 (모바일)
 *
 * 일자 선택 → 생산가능 품목 전체 리스트(0수량) → 생산량 입력만으로 저장.
 * 카드 UI: 상품명, 단가, 전일생산/판매/폐기, 생산량 ± 입력
 * 목록 순서·묶음 제목 줄·빈 줄은 PC [생산품등록]에서 정한 생산표 그대로 (line_kd 'T'/'B').
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar from './MobileToolbar';
import { BRAND, today } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import VirtualList from './VirtualList';

const ITEM_HEIGHT = 84;  // 카드 1행 슬롯 (padding+headerRow+inputRow+marginBottom)
const TITLE_HEIGHT = 30; // 묶음 제목 줄 (생산품등록의 '제목' 줄)
const BLANK_HEIGHT = 16; // 빈 줄
const rowHeight = (r) => (r.line_kd === 'T' ? TITLE_HEIGHT : r.line_kd === 'B' ? BLANK_HEIGHT : ITEM_HEIGHT);

const ProductEntryCretMobile = ({ user, onBack, onMenuOpen }) => {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ date: today() });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [rows, setRows] = useState([]);
  const [searchText, setSearchText] = useState('');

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
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;

    setLoading(true);
    setSearched(true);
    try {
      const res = await apiFetchRaw('/api/product-entry-cret/list',
        { h_id, s_id, shop_id, prd_dt: dates.date },
        { signal: ctrl.signal });
      const data = unwrap(res).map((r, i) => ({
        ...r,
        prd_qty:        Number(r.prd_qty        || 0),
        prd_uc:         Number(r.prd_uc         || 0),
        prev_prd_qty:   Number(r.prev_prd_qty   || 0),
        prev_bsn_qty:   Number(r.prev_bsn_qty   || 0),
        prev_stkae_qty: Number(r.prev_stkae_qty || 0),
        _uid: i + 1,
      }));
      setRows(data);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  /* ── 검색 필터 ── */
  const visibleRows = useMemo(() => {
    if (!searchText.trim()) return rows;
    const s = searchText.trim().toLowerCase();
    return rows.filter(r => !r.line_kd && (
      (r.prd_id || '').toLowerCase().includes(s) ||
      (r.prd_nm || '').toLowerCase().includes(s)
    ));
  }, [rows, searchText]);

  /* ── 수량 변경 ── */
  const changeQty = useCallback((uid, delta) => {
    setRows(prev => prev.map(r => {
      if (r._uid !== uid) return r;
      const nq = Math.max(0, (r.prd_qty || 0) + delta);
      return { ...r, prd_qty: nq, _dirty: true };
    }));
  }, []);

  const setQty = useCallback((uid, val) => {
    const qty = Math.max(0, Number(val) || 0);
    setRows(prev => prev.map(r =>
      r._uid === uid ? { ...r, prd_qty: qty, _dirty: true } : r
    ));
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    const positive = rows.filter(r => (r.prd_qty || 0) > 0);
    if (positive.length === 0) {
      showMsg('생산량을 입력한 행이 없습니다.', 'warning'); return;
    }
    setConfirmDlg({
      show: true,
      message: `${dates.date}\n생산내역 ${positive.length}건을 저장하시겠습니까?\n(0수량 행은 제외)`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const body = {
            prd_dt: dates.date,
            rows: positive.map(r => ({
              prd_id: r.prd_id,
              prd_qty: r.prd_qty || 0,
              prd_uc:  r.prd_uc  || 0,
            })),
          };
          const res = await fetch(
            `/api/product-entry-cret/save?h_id=${filters.h_id}&s_id=${filters.s_id}&shop_id=${filters.shop_id}`,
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
  }, [rows, filters, dates, doSearch]);

  /* ── 합계 ── */
  const totalQty = useMemo(() => visibleRows.reduce((s, r) => s + (r.prd_qty || 0), 0), [visibleRows]);
  const totalAmt = useMemo(
    () => visibleRows.reduce((s, r) => s + (r.prd_qty || 0) * (r.prd_uc || 0), 0),
    [visibleRows]);
  const inputCount = useMemo(() => visibleRows.filter(r => (r.prd_qty || 0) > 0).length, [visibleRows]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%',
                  background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar
        user={user} title="생산내역 등록" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="single" dates={dates} onDateChange={setDates}
        buttons={{ search: true, save: true }}
        onSave={doSave}
      />

      <div style={st.actionBar}>
        <input type="text" value={searchText} onChange={e => setSearchText(e.target.value)}
          placeholder="🔍 품목 검색"
          style={st.searchInput} />
        <div style={{ fontSize: 12, color: '#6b7280', marginLeft: 'auto', whiteSpace: 'nowrap' }}>
          {dates.date}
        </div>
      </div>

      <VirtualList
        items={!searched ? [] : visibleRows}
        itemHeight={rowHeight}
        overscan={6}
        scrollResetKey={`${searched}|${searchText}|${dates.date}|${filters.shop_id}`}
        containerStyle={{ flex: 1, overflowY: 'auto', padding: '4px 12px 0', WebkitOverflowScrolling: 'touch' }}
        emptyComponent={
          <div style={st.emptyMsg}>
            {!searched ? '조회 버튼을 눌러 데이터를 조회하세요.' : '생산가능 품목이 없습니다.'}
          </div>
        }
        footer={<div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />}
        renderItem={(r) => (
          r.line_kd === 'B' ? <div key={r._uid} style={{ height: BLANK_HEIGHT }} />
          : r.line_kd === 'T' ? (
            <div key={r._uid} style={st.lineTitle}>
              <span style={st.lineTitleBar} />{r.prd_nm}
            </div>
          ) : (
            <div key={r._uid} style={{
              ...st.card,
              ...((r.prd_qty || 0) > 0 ? { borderLeft: `3px solid ${BRAND}` } : {}),
            }}>
              {/* 1단: 칩 + 품명 + 단가 + 전일 통계 (한 줄) */}
              <div style={st.headerRow}>
                <span style={{
                  fontSize: 10, padding: '1px 5px', borderRadius: 4, flexShrink: 0,
                  background: r.src === 'P' ? '#fef3c7' : '#dbeafe',
                  color: r.src === 'P' ? '#92400e' : '#1e40af', fontWeight: 600,
                }}>{r.src === 'P' ? '반' : '판'}</span>
                <span style={st.prdNm}>{r.prd_nm}</span>
                <span style={st.unitTag}>{r.unit_id}</span>
                <span style={st.priceTag}>{numFmt(r.prd_uc)}원</span>
                <span style={st.prevInline} title="전일 생산/판매/폐기">
                  <span style={{ color: '#374151' }}>{numFmt(r.prev_prd_qty)}</span>
                  <span style={st.prevDot}>·</span>
                  <span style={{ color: '#2563eb' }}>{numFmt(r.prev_bsn_qty)}</span>
                  <span style={st.prevDot}>·</span>
                  <span style={{ color: '#dc2626' }}>{numFmt(r.prev_stkae_qty)}</span>
                </span>
              </div>

              {/* 2단: 생산량 입력 + 금액 */}
              <div style={st.inputRow}>
                <button type="button" onClick={() => changeQty(r._uid, -1)} style={st.qtyBtn}>−</button>
                <input
                  type="number" inputMode="numeric" value={r.prd_qty || 0}
                  onChange={e => setQty(r._uid, e.target.value)}
                  onFocus={e => e.target.select()}
                  style={st.qtyInput}
                />
                <button type="button" onClick={() => changeQty(r._uid, 1)}
                  style={{ ...st.qtyBtn, background: BRAND, color: '#fff' }}>+</button>
                <div style={{ marginLeft: 'auto', fontWeight: 700, fontSize: 14, color: '#1f2937', whiteSpace: 'nowrap' }}>
                  {numFmt((r.prd_qty || 0) * (r.prd_uc || 0))}원
                </div>
              </div>
            </div>
          )
        )}
      />

      {searched && visibleRows.length > 0 && (
        <div style={st.summaryBar}>
          <div style={{ fontSize: 13, color: '#6b7280' }}>
            입력 {inputCount}품목 · 수량 {numFmt(totalQty)}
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

export default ProductEntryCretMobile;

const st = {
  actionBar: {
    display: 'flex', gap: 8, padding: '8px 12px', background: '#fff',
    borderBottom: '1px solid #e5e7eb', alignItems: 'center',
  },
  searchInput: {
    flex: 1, padding: '7px 10px', border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 13, boxSizing: 'border-box',
  },
  card: {
    background: '#fff', borderRadius: 10, padding: '6px 10px 8px',
    marginBottom: 5, boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
  },
  lineTitle: {
    height: TITLE_HEIGHT, boxSizing: 'border-box', padding: '0 4px 6px',
    display: 'flex', alignItems: 'flex-end', gap: 6,
    fontSize: 13, fontWeight: 800, color: '#1f2937',
    overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
  },
  lineTitleBar: {
    width: 3, height: 13, borderRadius: 2, background: BRAND, flexShrink: 0, marginBottom: 1,
  },
  headerRow: {
    display: 'flex', alignItems: 'center', gap: 6,
    minHeight: 22, marginBottom: 4,
  },
  prdNm: {
    fontWeight: 600, fontSize: 14, color: '#1f2937',
    flex: 1, minWidth: 0,
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  unitTag: { fontSize: 10, color: '#9ca3af', flexShrink: 0 },
  priceTag: { fontSize: 11, color: '#111827', fontWeight: 600, flexShrink: 0 },
  prevInline: {
    fontSize: 11, fontWeight: 600, flexShrink: 0,
    background: '#f9fafb', borderRadius: 5, padding: '1px 6px',
    display: 'inline-flex', alignItems: 'center', gap: 3,
  },
  prevDot: { color: '#cbd5e1', fontWeight: 400 },
  inputRow: {
    display: 'flex', alignItems: 'center', gap: 5,
  },
  qtyBtn: {
    width: 30, height: 30, borderRadius: 6, border: '1px solid #d1d5db',
    background: '#f3f4f6', fontSize: 16, fontWeight: 700,
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
    flexShrink: 0,
  },
  qtyInput: {
    width: 60, height: 30, textAlign: 'center', fontSize: 15, fontWeight: 700,
    border: '1px solid #d1d5db', borderRadius: 6, background: '#fefdfa',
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
