import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';

/**
 * StockAdjustEntryCret – 재고조정/폐기 등록
 * 좌측: 상품 검색 + 목록 / 우측: 조정 내역
 */

const MENU_ID = 'm_stock_adjust_entry_cret';

const GOODS_COLUMNS = [
  { key: 'gd_nm',      label: '품명',   width: 160, align: 'left' },
  { key: 'gd_prs_uc',  label: '단가',   width: 65,  align: 'right', type: 'num', noSum: true },
  { key: 'unit_nm',    label: '규격',   width: 50,  align: 'center' },
  { key: 'stk_qty',    label: '현재고', width: 50,  align: 'right', type: 'num' },
  { key: 'gd_id',      label: 'ID',     width: 60,  align: 'center' },
];

const DETAIL_COLUMNS = [
  { key: 'stkae_no',   label: 'No',       width: 36,  align: 'center', type: 'num', noSum: true },
  { key: 'gd_id',      label: '상품ID',   width: 70,  align: 'center' },
  { key: 'gd_nm',      label: '상품명',   width: 140, align: 'left' },
  { key: 'unit_nm',    label: '규격',     width: 40,  align: 'center' },
  { key: 'stka_id',    label: '조정원인', width: 80,  align: 'center', editable: true, type: 'select', options: [] },
  { key: 'stkae_qty',  label: '조정수량', width: 65,  align: 'right', type: 'num', editable: true },
  { key: 'stkae_uc',   label: '단가',     width: 65,  align: 'right', type: 'num', editable: true, noSum: true },
  { key: 'stkae_amt',  label: '금액',     width: 75,  align: 'right', type: 'num' },
  { key: 'memo',       label: '메모',     width: 120, align: 'left', editable: true },
];


const StockAdjustEntryCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });

  const [stkaeDt, setStkaeDt] = useState(() => new Date().toISOString().slice(0, 10));
  const [goodsRaw, setGoodsRaw] = useState([]);
  const [searchGd, setSearchGd] = useState('');
  const searchInputRef = useRef(null);

  const [details, setDetails] = useState([]);
  const detailUidRef = useRef(0);
  const detailFilteredRef = useRef([]);

  // 조정원인 목록
  const [stkaOptions, setStkaOptions] = useState([]);
  const [columns, setColumns] = useState(DETAIL_COLUMNS);

  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  // 좌측 패널 리사이즈
  const [goodsWidth, setGoodsWidth] = useState(420);
  const resizingRef = useRef(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(420);

  const onResizeStart = useCallback((e) => {
    e.preventDefault();
    resizingRef.current = true;
    startXRef.current = e.clientX;
    startWidthRef.current = goodsWidth;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev) => {
      if (!resizingRef.current) return;
      const diff = ev.clientX - startXRef.current;
      const next = Math.min(800, Math.max(200, startWidthRef.current + diff));
      setGoodsWidth(next);
    };
    const onUp = () => {
      resizingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [goodsWidth]);

  // 상품 필터링
  const filteredGoods = useMemo(() => {
    if (!searchGd.trim()) return goodsRaw;
    const s = searchGd.trim().toLowerCase();
    return goodsRaw.filter(r =>
      (r.gd_id || '').toLowerCase().includes(s) ||
      (r.gd_nm || '').toLowerCase().includes(s) ||
      (r.gd_barcode || '').toLowerCase().includes(s)
    );
  }, [goodsRaw, searchGd]);

  // 상품 1건이면 자동 등록 (수량은 0, 포커스만)
  const autoAddTriggered = useRef(false);
  useEffect(() => {
    if (searchGd.trim() && filteredGoods.length === 1 && !autoAddTriggered.current) {
      autoAddTriggered.current = true;
      addGoodsToDetail(filteredGoods[0]);
      setSearchGd('');
      setTimeout(() => { searchInputRef.current?.focus(); autoAddTriggered.current = false; }, 50);
    } else if (filteredGoods.length !== 1) {
      autoAddTriggered.current = false;
    }
  }, [filteredGoods]);

  // 포커싱
  const pendingFocusUidRef = useRef(null);
  const pendingFocusRowIdx = useRef(null);

  const focusQtyCell = useCallback((rowIdx) => {
    setTimeout(() => {
      const grid = document.querySelector('[data-grid-id="stk_adj_detail"]');
      if (!grid) return;
      const rows = grid.querySelectorAll('tbody tr');
      const targetRow = rows[rowIdx];
      if (!targetRow) return;
      const qtyColIdx = columns.findIndex(c => c.key === 'stkae_qty');
      const qtyCell = targetRow.querySelectorAll('td')[qtyColIdx];
      if (qtyCell) { qtyCell.click(); const inp = qtyCell.querySelector('input'); if (inp) inp.focus(); }
    }, 100);
  }, [columns]);

  const handleAlertClose = useCallback(() => {
    setAlertMsg('');
    if (pendingFocusRowIdx.current !== null) {
      focusQtyCell(pendingFocusRowIdx.current);
      pendingFocusRowIdx.current = null;
    }
  }, [focusQtyCell]);

  useEffect(() => {
    if (!pendingFocusUidRef.current) return;
    const idx = details.findIndex(d => d._uid === pendingFocusUidRef.current);
    if (idx >= 0) {
      pendingFocusUidRef.current = null;
      focusQtyCell(idx);
    }
  }, [details, focusQtyCell]);

  /* ── 상품 추가 ── */
  const addGoodsToDetail = useCallback((gd) => {
    const existingIdx = details.findIndex(d => d.gd_id === gd.gd_id);
    if (existingIdx >= 0) {
      pendingFocusRowIdx.current = existingIdx;
      showMsg(`${gd.gd_nm} - 이미 등록된 품목입니다. 수량을 수정하세요.`, 'warning');
      return;
    }
    const uid = ++detailUidRef.current;
    const newRow = {
      gd_id: gd.gd_id, gd_nm: gd.gd_nm, gd_barcode: gd.gd_barcode,
      unit_id: gd.unit_id, unit_nm: gd.unit_nm || gd.unit_id,
      stka_id: stkaOptions[0]?.value || '', stkae_qty: 0,
      stkae_uc: gd.gd_prs_uc ?? 0, stkae_amt: 0, memo: '',
      _uid: uid, _dirty: true,
    };
    pendingFocusUidRef.current = uid;
    setDetails(prev => [...prev, newRow]);
  }, [details, stkaOptions]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    setLoading(true);
    setSearched(true);
    setDetails([]);
    try {
      // 조정원인
      const sRes = await apiFetch('/api/stock-adjust-entry-cret/stka-list', {
        h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      });
      if (sRes) {
        const opts = ((sRes.data ?? sRes) || []).map(r => ({ value: r.stka_id, label: r.stka_nm }));
        setStkaOptions(opts);
        setColumns(prev => prev.map(c => c.key === 'stka_id' ? { ...c, options: opts } : c));
      }

      // 상품 목록
      const gRes = await apiFetch('/api/stock-adjust-entry-cret/goods-list', {
        h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      });
      if (gRes) setGoodsRaw((gRes.data ?? gRes) || []);

      // 기존 조정 내역
      const dRes = await apiFetch('/api/stock-adjust-entry-cret/list', {
        h_id, s_id: filters.s_id, shop_id: filters.shop_id, stkae_dt: stkaeDt,
      });
      if (dRes) {
        const rows = (dRes.data ?? dRes) || [];
        setDetails(rows.map(r => ({
          ...r, stkae_amt: (r.stkae_qty || 0) * (r.stkae_uc || 0),
          _uid: ++detailUidRef.current,
        })));
      }
    } catch (e) {
      showMsg(`조회 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, stkaeDt, user, apiFetch]);

  /* ── 셀 변경 ── */
  const handleDetailCellChange = useCallback((rowIdx, key, value) => {
    const target = detailFilteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setDetails(prev => prev.map(r => {
      if (r._uid !== target._uid) return r;
      const upd = { ...r, [key]: value, _dirty: true };
      if (key === 'stkae_qty' || key === 'stkae_uc') {
        upd.stkae_amt = (upd.stkae_qty || 0) * (upd.stkae_uc || 0) || 0;
      }
      return upd;
    }));
  }, []);

  useEffect(() => { detailFilteredRef.current = details; }, [details]);

  // 조정수량 엔터 → 상품검색 포커스
  const handleDetailKeyDown = useCallback((e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      e.preventDefault();
      e.target.blur();
      setTimeout(() => searchInputRef.current?.focus(), 50);
    }
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    const validDetails = details.filter(d => d.gd_id && d.stkae_qty !== 0);
    if (validDetails.length === 0) { showMsg('조정 상품이 없습니다.', 'warning'); return; }
    const noStka = validDetails.find(d => !d.stka_id);
    if (noStka) { showMsg(`조정원인 미선택: ${noStka.gd_nm}`, 'warning'); return; }

    setConfirmDlg({
      show: true, message: `${validDetails.length}건 저장 + 재고 반영하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/stock-adjust-entry-cret/save', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
          }, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              stkae_dt: stkaeDt,
              detail_list: validDetails.map(d => ({
                gd_id: d.gd_id, stkae_qty: d.stkae_qty || 0,
                stkae_uc: d.stkae_uc || 0, stka_id: d.stka_id || '',
                unit_id: d.unit_id || 'EA', memo: d.memo || '',
              })),
            }),
          });
          if (!res) return;
          showMsg('저장 + 재고 반영 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg(`저장 오류: ${e.message}`, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [details, filters, stkaeDt, apiFetch, doSearch]);

  /* ── 신규 (상품검색에 포커스) ── */
  const doNew = useCallback(() => {
    searchInputRef.current?.focus();
  }, []);

  /* ── 삭제 (선택 행) ── */
  const doDelete = useCallback(() => {
    // 마지막 행 삭제
    if (details.length === 0) { showMsg('삭제할 항목이 없습니다.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'error', message: '마지막 항목을 삭제하시겠습니까?',
      onOk: () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setDetails(prev => prev.slice(0, -1));
      },
    });
  }, [details]);

  /* ── 버튼 ── */
  const handleButton = useCallback((action) => {
    switch (action) {
      case 'new': doNew(); break;
      case 'search': doSearch(); break;
      case 'save': doSave(); break;
      case 'delete': doDelete(); break;
      case 'close': onClose?.(); break;
    }
  }, [doNew, doSearch, doSave, doDelete, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: true, save: true, close: true }}
          onButton={handleButton}
        >
          <span className="filter-label">조정일</span>
          <input type="date" value={stkaeDt} onChange={e => setStkaeDt(e.target.value)}
            style={{ fontSize: 12, padding: '3px 6px', border: '1px solid #d1d5db', borderRadius: 4 }} />
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', position: 'relative' }}>
        {/* 좌측: 상품 검색 */}
        <div style={{ width: goodsWidth, minWidth: 200, maxWidth: 800, padding: 8, display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
          <div className="card-grid" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
            border: '1px solid #d1d5db', borderRadius: 10, overflow: 'hidden', background: '#fff' }}>
            <div style={{ padding: '7px 10px', background: '#f9fafb', borderBottom: '1px solid #e5e7eb',
              display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', whiteSpace: 'nowrap' }}>상품검색</span>
              <ClearableInput ref={searchInputRef} value={searchGd}
                onChange={e => setSearchGd(e.target.value)} onClear={() => setSearchGd('')}
                placeholder="상품ID/명/바코드" className="placeholder-faint"
                style={{ ...INPUT_STYLE, flex: 1, minWidth: 0 }}
                wrapperStyle={{ flex: 1, minWidth: 0 }} />
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <DataGrid menuId={MENU_ID} gridId="stk_adj_goods"
                columns={GOODS_COLUMNS} data={filteredGoods}
                showFooter={false} onRowClick={(row) => addGoodsToDetail(row)}
                emptyMessage="조회 버튼을 눌러 상품을 로드하세요." />
            </div>
            <div style={{ padding: '4px 10px', borderTop: '1px solid #e5e7eb', background: '#f9fafb', fontSize: 11, color: '#6b7280', textAlign: 'right' }}>
              상품수: <b style={{ color: '#1f2937' }}>{filteredGoods.length.toLocaleString()}</b>
            </div>
          </div>
        </div>

        {/* 리사이즈 핸들 */}
        <div onMouseDown={onResizeStart}
          style={{ width: 7, cursor: 'col-resize', flexShrink: 0,
            background: 'transparent', position: 'relative', zIndex: 2 }}
          title="드래그하여 너비 조절">
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: 2, width: 3, borderRadius: 2, background: '#93c5fd' }} />
        </div>

        {/* 우측: 조정 내역 */}
        <div style={{ flex: 1, padding: 8, display: 'flex', flexDirection: 'column' }}>
          <div className="card-grid" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
            border: '1px solid #d1d5db', borderRadius: 10, overflow: 'hidden', background: '#fff' }}
            onKeyDown={handleDetailKeyDown} data-grid-id="stk_adj_detail">
            <div style={{ fontSize: 12, fontWeight: 600, padding: '7px 10px', background: '#f9fafb', borderBottom: '1px solid #e5e7eb' }}>
              조정내역 ({stkaeDt}) - {details.length}건
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <DataGrid menuId={MENU_ID} gridId="stk_adj_detail"
                columns={columns} data={details}
                showFooter={true} onCellChange={handleDetailCellChange}
                emptyMessage={searched ? '좌측에서 상품을 클릭하여 추가하세요.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
            </div>
          </div>
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} type={confirmDlg.type} message={confirmDlg.message}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={handleAlertClose} />
    </div>
  );
};

export default StockAdjustEntryCret;
