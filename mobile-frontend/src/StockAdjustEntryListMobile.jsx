/**
 * 빵집 일괄 폐기 등록 (모바일)  - 메뉴 ID: m_stock_adjust_entry_cret2
 *
 * 기존 StockAdjustEntryCretMobile(바코드/검색 1건씩 추가)와 분리된 화면.
 * 재고관리 대상 상품(stk_st IN ('M','Y')) 전체 리스트를 일자 기준으로 펼쳐서
 * 폐기수량만 일괄 입력.
 *
 * 컬럼: 상품명, 단가, 생산량, 판매량, 남은수량, 폐기량(입력), 로스수량(자동)
 *   남은수량 = 생산 - 판매 - 점간이동순(=출-입)
 *   로스수량 = 남은수량 - 폐기량  → stk_calc_qty 저장
 *   판매 = BSN_GD 당일 실판매 집계 / 생산·이동·로스 = stock_book (백엔드)
 *     ※ stock_book 반영은 매장 재고관리방식(cc_stk_st='C' 등) ON일 때 apply 헬퍼가 채움
 *   폐기금액 = 폐기수량 × 원가(gd_prs_uc, 0이면 gd_uc), 하단에 총 폐기금액 표시
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar from './MobileToolbar';
import { BRAND, today } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import VirtualList from './VirtualList';

const ITEM_HEIGHT = 84;  // 카드 1행 슬롯

const StockAdjustEntryListMobile = ({ user, onBack, onMenuOpen }) => {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ date: today() });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [rows, setRows] = useState([]);
  const [stkaOptions, setStkaOptions] = useState([]);
  const [globalStka, setGlobalStka] = useState('');   // 상단 일괄 폐기원인 (전 상품 적용)
  const [searchText, setSearchText] = useState('');
  const [hideZero, setHideZero] = useState(false);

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
    const opts = { signal: ctrl.signal };

    setLoading(true); setSearched(true);
    try {
      const [listRes, stkaRes] = await Promise.all([
        apiFetchRaw('/api/stock-adjust-entry-list/list',
          { h_id, s_id, shop_id, stkae_dt: dates.date }, opts),
        apiFetchRaw('/api/stock-adjust-entry-list/stka-list',
          { h_id, s_id, shop_id }, opts),
      ]);
      const data = unwrap(listRes).map((r, i) => ({
        ...r,
        gd_uc:        Number(r.gd_uc        || 0),
        gd_prs_uc:    Number(r.gd_prs_uc    || 0),
        bsn_qty:      Number(r.bsn_qty      || 0),
        pdt_qty:      Number(r.pdt_qty      || 0),
        move_in_qty:  Number(r.move_in_qty  || 0),
        move_out_qty: Number(r.move_out_qty || 0),
        remain_qty:   Number(r.remain_qty   || 0),
        stkae_qty:    Number(r.stkae_qty    || 0),
        loss_qty:     Number(r.loss_qty     || 0),
        stka_id:      r.stka_id || '',
        memo:         r.memo || '',
        _uid: i + 1,
      }));
      setRows(data);
      const opts2 = unwrap(stkaRes).map(o => ({ value: o.stka_id, label: o.stka_nm }));
      setStkaOptions(opts2);

      // 상단 폐기원인 초기값: 기존 등록된 행 중 가장 많이 쓰인 원인 → 없으면 첫 옵션
      if (!globalStka) {
        const cnt = {};
        data.forEach(r => { if (r.stka_id) cnt[r.stka_id] = (cnt[r.stka_id] || 0) + 1; });
        const sorted = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
        setGlobalStka(sorted[0]?.[0] || opts2[0]?.value || '');
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  /* ── 필터링 ── */
  const visibleRows = useMemo(() => {
    let list = rows;
    if (hideZero) list = list.filter(r => (r.remain_qty || 0) !== 0 || (r.stkae_qty || 0) !== 0);
    const s = searchText.trim().toLowerCase();
    if (s) {
      list = list.filter(r =>
        (r.gd_id || '').toLowerCase().includes(s) ||
        (r.gd_nm || '').toLowerCase().includes(s) ||
        (r.gd_barcode || '').toLowerCase().includes(s)
      );
    }
    return list;
  }, [rows, hideZero, searchText]);

  /* ── 수량 변경 ── */
  const changeQty = useCallback((uid, delta) => {
    setRows(prev => prev.map(r =>
      r._uid === uid ? { ...r, stkae_qty: Math.max(0, (r.stkae_qty || 0) + delta), _dirty: true } : r
    ));
  }, []);
  const setQty = useCallback((uid, val) => {
    const q = Math.max(0, Number(val) || 0);
    setRows(prev => prev.map(r =>
      r._uid === uid ? { ...r, stkae_qty: q, _dirty: true } : r
    ));
  }, []);

  /* ── 남은수량 일괄 적용 (모든 행의 폐기량 = 남은수량) ── */
  const applyRemainAll = useCallback(() => {
    setRows(prev => {
      const targets = prev.filter(r => (r.remain_qty || 0) > 0);
      if (targets.length === 0) {
        showMsg('남은수량이 있는 상품이 없습니다.', 'warning');
        return prev;
      }
      return prev.map(r => {
        if ((r.remain_qty || 0) <= 0) return r;
        if (r.stkae_qty === r.remain_qty) return r;
        return { ...r, stkae_qty: r.remain_qty, _dirty: true };
      });
    });
  }, []);

  /* ── 일괄 초기화 (모든 폐기량 0) ── */
  const clearAll = useCallback(() => {
    setRows(prev => prev.map(r =>
      (r.stkae_qty || 0) > 0 ? { ...r, stkae_qty: 0, _dirty: true } : r
    ));
  }, []);
  /* ── 저장 ── */
  const doSave = useCallback(() => {
    const dirty = rows.filter(r => r._dirty);
    if (dirty.length === 0) {
      showMsg('변경된 내용이 없습니다.', 'warning'); return;
    }
    const positive = dirty.filter(r => (r.stkae_qty || 0) > 0);
    if (positive.length > 0 && !globalStka) {
      showMsg('상단에서 폐기원인을 먼저 선택하세요.', 'warning'); return;
    }

    setConfirmDlg({
      show: true,
      message: `${dates.date}\n폐기원인: ${stkaOptions.find(o => o.value === globalStka)?.label || '-'}\n폐기 ${positive.length}건 저장하시겠습니까?\n(로스수량은 자동 계산됩니다)`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const body = {
            stkae_dt: dates.date,
            detail_list: dirty.map(r => ({
              gd_id: r.gd_id,
              stkae_qty: Number(r.stkae_qty || 0),
              stkae_uc:  Number(r.gd_prs_uc || 0),
              // 폐기수량 > 0 인 행은 상단 globalStka 일괄 적용, 0건은 기존값 유지(0행이 살아있을 가능성용)
              stka_id:   (r.stkae_qty || 0) > 0 ? globalStka : (r.stka_id || globalStka || ''),
              unit_id:   r.unit_id || 'EA',
              memo:      r.memo || '',
              remain_qty: Number(r.remain_qty || 0),
            })),
          };
          const res = await fetch(
            `/api/stock-adjust-entry-list/save?h_id=${filters.h_id}&s_id=${filters.s_id}&shop_id=${filters.shop_id}`,
            { method: 'POST', headers: { 'Content-Type': 'application/json' },
              credentials: 'include', body: JSON.stringify(body) }
          );
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            showMsg(err.detail || '저장 실패', 'error'); return;
          }
          showMsg('폐기/로스 저장 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [rows, filters, dates, doSearch, globalStka, stkaOptions]);

  /* ── 합계 ── */
  const totalStkae = useMemo(() => visibleRows.reduce((s, r) => s + (r.stkae_qty || 0), 0), [visibleRows]);
  const totalStkaeAmt = useMemo(
    () => visibleRows.reduce((s, r) => s + (r.stkae_qty || 0) * (r.gd_prs_uc || r.gd_uc || 0), 0),
    [visibleRows]);
  const totalLoss = useMemo(
    () => visibleRows.reduce((s, r) => s + ((r.remain_qty || 0) - (r.stkae_qty || 0)), 0),
    [visibleRows]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%',
                  background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar
        user={user} title="폐기 등록(일괄)" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="single" dates={dates} onDateChange={setDates}
        buttons={{ search: true, save: true }}
        onSave={doSave}
      />

      {/* 상단 폐기원인 (전 상품 일괄 적용) */}
      <div style={st.stkaBar}>
        <span style={st.stkaBarLabel}>폐기원인</span>
        <select value={globalStka} onChange={e => setGlobalStka(e.target.value)} style={st.stkaSelectTop}>
          <option value="">선택</option>
          {stkaOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <button type="button" onClick={applyRemainAll}
          disabled={!searched}
          style={{ ...st.bulkBtn, opacity: searched ? 1 : 0.5 }}
          title="모든 상품의 폐기량을 남은수량으로 채움">
          = 남은 일괄
        </button>
        <button type="button"
          onClick={() => setConfirmDlg({
            show: true,
            message: '전체 로스수량을 초기화 하시겠습니까?',
            onOk: () => { setConfirmDlg(prev => ({ ...prev, show: false })); clearAll(); },
          })}
          disabled={!searched}
          style={{ ...st.bulkBtnGhost, opacity: searched ? 1 : 0.5 }}
          title="모든 폐기량을 0으로 초기화">
          ↺ 0
        </button>
      </div>

      <div style={st.actionBar}>
        <input type="text" value={searchText} onChange={e => setSearchText(e.target.value)}
          placeholder="🔍 상품 검색" style={st.searchInput} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#374151', whiteSpace: 'nowrap' }}>
          <input type="checkbox" checked={hideZero} onChange={e => setHideZero(e.target.checked)} />
          0행숨김
        </label>
      </div>

      <VirtualList
        items={!searched ? [] : visibleRows}
        itemHeight={ITEM_HEIGHT}
        overscan={6}
        scrollResetKey={`${searched}|${searchText}|${hideZero}|${dates.date}|${filters.shop_id}`}
        containerStyle={{ flex: 1, overflowY: 'auto', padding: '4px 12px 0', WebkitOverflowScrolling: 'touch' }}
        emptyComponent={
          <div style={st.emptyMsg}>
            {!searched ? '조회 버튼을 눌러 데이터를 조회하세요.' : '해당 조건의 상품이 없습니다.'}
          </div>
        }
        footer={<div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />}
        renderItem={(r) => {
          const loss = (r.remain_qty || 0) - (r.stkae_qty || 0);
          const lossColor = loss > 0 ? '#dc2626' : loss < 0 ? '#0891b2' : '#6b7280';
          // 폐기 상품 총 금액 = 폐기수량 × 원가(gd_prs_uc), 원가 0이면 판매단가(gd_uc)
          const stkaeAmt = (r.stkae_qty || 0) * (r.gd_prs_uc || r.gd_uc || 0);
          return (
              <div key={r._uid} style={{
                ...st.card,
                ...((r.stkae_qty || 0) > 0 ? { borderLeft: `3px solid #dc2626` } : {}),
              }}>
                {/* 1단: 품명 + 단가(품명 옆) ······ 폐기금액(우측 끝) */}
                <div style={st.headerRow}>
                  <div style={st.nameGroup}>
                    <span style={st.gdNm}>{r.gd_nm}</span>
                    <span style={st.priceTag}>{numFmt(r.gd_uc)}원</span>
                    <span style={st.unitTag}>{r.unit_id}</span>
                  </div>
                  <span style={{ ...st.stkaeAmtTag, color: stkaeAmt > 0 ? '#dc2626' : '#d1d5db' }}>
                    {stkaeAmt > 0 ? `${numFmt(stkaeAmt)}원` : '—'}
                  </span>
                </div>

                {/* 2단: 폐기 입력 + 생/판/남/로스 (라벨 포함) + 남은 채우기 */}
                <div style={st.inputRow}>
                  <button type="button" onClick={() => changeQty(r._uid, -1)} style={st.qtyBtn}>−</button>
                  <input
                    type="number" inputMode="numeric" value={r.stkae_qty || 0}
                    onChange={e => setQty(r._uid, e.target.value)}
                    onFocus={e => e.target.select()}
                    style={st.qtyInput}
                  />
                  <button type="button" onClick={() => changeQty(r._uid, 1)}
                    style={{ ...st.qtyBtn, background: '#dc2626', color: '#fff' }}>+</button>

                  <div style={st.statGroup} title="생산·판매·남은·로스">
                    <span style={st.statItem}>
                      <span style={st.statLabel}>생</span>
                      <span style={{ ...st.statValue, color: '#374151' }}>{numFmt(r.pdt_qty)}</span>
                    </span>
                    <span style={st.statItem}>
                      <span style={st.statLabel}>판</span>
                      <span style={{ ...st.statValue, color: '#2563eb' }}>{numFmt(r.bsn_qty)}</span>
                    </span>
                    <span style={st.statItem}>
                      <span style={st.statLabel}>남</span>
                      <span style={{ ...st.statValue, color: '#f59e0b' }}>{numFmt(r.remain_qty)}</span>
                    </span>
                    <span style={st.statItem}>
                      <span style={st.statLabel}>로</span>
                      <span style={{ ...st.statValue, color: lossColor }}>{numFmt(loss)}</span>
                    </span>
                  </div>

                  <button type="button"
                    onClick={() => setQty(r._uid, r.remain_qty)}
                    style={st.remainBtn}>
                    = 남은
                  </button>
                </div>
              </div>
          );
        }}
      />

      {searched && visibleRows.length > 0 && (
        <div style={st.summaryBar}>
          <div style={{ display: 'flex', gap: 12, fontSize: 13, color: '#6b7280' }}>
            <span>폐기 <b style={{ color: '#dc2626' }}>{numFmt(totalStkae)}</b></span>
            <span>로스 <b style={{ color: totalLoss > 0 ? '#dc2626' : '#0891b2' }}>{numFmt(totalLoss)}</b></span>
          </div>
          <div style={{ fontWeight: 800, fontSize: 16, color: '#dc2626' }}>
            폐기 총금액 {numFmt(totalStkaeAmt)}원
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

export default StockAdjustEntryListMobile;

const st = {
  actionBar: {
    display: 'flex', gap: 8, padding: '8px 12px', background: '#fff',
    borderBottom: '1px solid #e5e7eb', alignItems: 'center',
  },
  searchInput: {
    flex: 1, padding: '7px 10px', border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 13, boxSizing: 'border-box',
  },
  stkaBar: {
    display: 'flex', alignItems: 'center', gap: 6,
    padding: '6px 12px', background: '#fff7ed',
    borderBottom: '1px solid #fed7aa',
  },
  stkaBarLabel: {
    fontSize: 11, fontWeight: 700, color: '#9a3412', flexShrink: 0,
  },
  stkaSelectTop: {
    flex: 1, padding: '6px 8px', border: '1px solid #fdba74', borderRadius: 6,
    fontSize: 13, fontWeight: 600, color: '#9a3412', background: '#fff',
    boxSizing: 'border-box', WebkitAppearance: 'none', appearance: 'none', minWidth: 0,
  },
  bulkBtn: {
    padding: '5px 9px', borderRadius: 6, border: '1px solid #d97706',
    background: '#f59e0b', color: '#fff', fontSize: 11, fontWeight: 700,
    cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap',
  },
  bulkBtnGhost: {
    padding: '5px 8px', borderRadius: 6, border: '1px solid #cbd5e1',
    background: '#fff', color: '#475569', fontSize: 11, fontWeight: 600,
    cursor: 'pointer', flexShrink: 0,
  },
  card: {
    background: '#fff', borderRadius: 10, padding: '6px 10px 8px',
    marginBottom: 5, boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
  },
  headerRow: {
    display: 'flex', alignItems: 'center', gap: 6,
    minHeight: 22, marginBottom: 4,
  },
  nameGroup: {
    display: 'flex', alignItems: 'baseline', gap: 5,
    flex: 1, minWidth: 0,
  },
  gdNm: {
    fontWeight: 600, fontSize: 14, color: '#1f2937',
    minWidth: 0, flexShrink: 1,
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  unitTag: { fontSize: 10, color: '#9ca3af', flexShrink: 0 },
  priceTag: { fontSize: 11, color: '#6b7280', fontWeight: 600, flexShrink: 0 },
  stkaeAmtTag: { fontSize: 13, fontWeight: 700, flexShrink: 0, marginLeft: 'auto', whiteSpace: 'nowrap' },
  inputRow: {
    display: 'flex', alignItems: 'center', gap: 5,
  },
  statGroup: {
    display: 'flex', alignItems: 'center', gap: 4, flex: 1,
    background: '#f9fafb', borderRadius: 6, padding: '3px 6px',
    minWidth: 0, justifyContent: 'space-around',
  },
  statItem: {
    display: 'inline-flex', alignItems: 'baseline', gap: 2,
    fontSize: 11, lineHeight: 1, minWidth: 0,
  },
  statLabel: { color: '#9ca3af', fontWeight: 500, fontSize: 10 },
  statValue: { fontWeight: 700, fontSize: 12 },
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
  remainBtn: {
    marginLeft: 'auto', padding: '5px 8px', borderRadius: 6,
    border: '1px solid #fbbf24', background: '#fffbeb',
    color: '#92400e', fontSize: 11, fontWeight: 600, cursor: 'pointer',
    flexShrink: 0,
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
