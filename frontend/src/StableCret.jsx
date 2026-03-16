/**
 * 테이블 등록 (StableCret.jsx)
 * PB w_stable_cret 변환
 *
 * 구조: 좌측 매장 선택 패널 + 우측 테이블 그리드
 * 분류(stbmr_id) 드롭다운 필터, 활성만 체크, 다매장 분배 지원
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_stable_cret';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 매장 선택 패널 컬럼 ── */
const SHOP_COLUMNS = [
  { key: 'use_yn',  label: '분배', width: 50, align: 'center', type: 'checkbox' },
  { key: 'shop_nm', label: '매장명', width: 130 },
  { key: 'shop_id', label: '매장ID', width: 70 },
];

/* ── 메인 그리드 컬럼 (d_stable_cret visible=1) ── */
const BASE_COLUMNS = [
  { key: 'flag',       label: '분배',    width: 50,  align: 'center', type: 'checkbox' },
  { key: 'stb_id',    label: '테이블ID', width: 80 },
  { key: 'stb_nm',    label: '테이블명', width: 160, editable: true },
  { key: 'stbmr_id',  label: '분류',     width: 120, type: 'select', editable: true, _dddw: true },
  { key: 'sort_no',   label: '순서',     width: 55,  type: 'num', editable: true, noSum: true },
  { key: 'live_yn',   label: '사용',     width: 50,  align: 'center', type: 'checkbox' },
  { key: 'if_id',     label: '연동ID',   width: 80,  editable: true },
  { key: 'memo',      label: 'Memo',    width: 160, editable: true },
  { key: 'info',      label: 'Info',    width: 160, editable: true },
  { key: 'cret_usrid', label: '등록ID',  width: 80 },
  { key: 'cret_dt',    label: '등록일',  width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid',  label: '수정ID',  width: 80 },
  { key: 'mod_dt',     label: '수정일',  width: 130, align: 'center', format: dtFmt },
];

const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', maxWidth: 160 };

export default function StableCret({ user, onClose }) {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const uidRef = useRef(0);
  const filteredRef = useRef([]);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [liveOnly, setLiveOnly] = useState(true);
  const [filterStbmrId, setFilterStbmrId] = useState('');
  const [stbmrOptions, setStbmrOptions] = useState([]);

  const [data, setData] = useState([]);
  const [shopData, setShopData] = useState([]);
  const [shopPanelOpen, setShopPanelOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(-1);

  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null, type: undefined });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => { return () => { searchCtrlRef.current?.abort(); }; }, []);

  const isShopSelected = filters.shop_id && filters.shop_id !== 'ALL';

  /* ── 상단 브랜드/매장 변경 시 자동 재조회 (PB dw_shop itemchanged) ── */
  const prevFiltersRef = useRef(filters);
  useEffect(() => {
    const prev = prevFiltersRef.current;
    prevFiltersRef.current = filters;
    if (prev.s_id === filters.s_id && prev.shop_id === filters.shop_id) return;
    if (!filters.s_id) return;
    if (!searched && prev.s_id === filters.s_id) return;
    doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id) { showMsg('매장을 선택하세요.', 'warning'); return; }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    const params = {
      h_id: filters.h_id, s_id: filters.s_id,
      shop_id: filters.shop_id || 'ALL',
      live_yn: liveOnly ? 'Y' : 'N',
      stbmr_id: filterStbmrId,
    };

    setLoading(true);
    try {
      const [rows, shops, stbmr] = await Promise.all([
        apiFetchRaw('/api/stable-cret/list', params, opts),
        apiFetchRaw('/api/stable-cret/shop-sel', { h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id }, opts),
        apiFetchRaw('/api/stable-cret/stbmr-options', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' }, opts),
      ]);
      setData((rows || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      buildShopPanel(shops);
      setStbmrOptions(stbmr || []);
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 매장 패널 구성 ── */
  const buildShopPanel = (shops) => {
    if (isShopSelected) {
      const sel = (shops || []).filter(s => s.shop_id === filters.shop_id);
      setShopData(sel.map(s => ({ ...s, use_yn: 'Y' })));
    } else {
      const list = (shops || []).map(s => ({ ...s, use_yn: s.use_yn || 'N' }));
      if (!list.some(s => s.shop_id === 'ALL')) {
        list.unshift({ shop_id: 'ALL', shop_nm: '전체(ALL)', use_yn: 'Y' });
      }
      setShopData(list);
    }
  };

  /* ── 신규 ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id) { showMsg('매장을 선택하세요.', 'warning'); return; }
    setData(prev => [...prev, {
      _uid: ++uidRef.current, _dirty: true, flag: 'N',
      h_id: filters.h_id, s_id: filters.s_id,
      shop_id: filters.shop_id || 'ALL',
      stb_id: '', stb_nm: '',
      stbmr_id: filterStbmrId || '',
      sort_no: 0, live_yn: 'Y',
      if_id: '', memo: '', info: '',
    }]);
  };

  /* ── 삭제 ── */
  const doDelete = () => {
    const filtered = filteredRef.current || [];
    if (selectedIdx < 0 || selectedIdx >= filtered.length) {
      showMsg('삭제할 행을 선택하세요.', 'warning');
      return;
    }
    const target = filtered[selectedIdx];
    const stb_id = (target.stb_id || '').trim();

    if (!stb_id) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }

    setConfirmDlg({
      show: true, type: 'error',
      message: `[${stb_id}] ${target.stb_nm || ''} 행을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const result = await apiFetch(
            `/api/stable-cret/delete?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id || 'ALL')}`,
            null,
            { method: 'POST', body: JSON.stringify({ stb_id }) },
          );
          if (!result) return;
          showMsg('삭제 완료', 'success');
          setSelectedIdx(-1);
          doSearch();
        } catch (e) { showMsg('삭제 오류: ' + e.message, 'error'); }
        finally { setLoading(false); }
      },
    });
  };

  /* ── 저장 (dirty 행 → 현재 매장) ── */
  const doSave = () => {
    const dirtyRows = data.filter(r => r._dirty);
    if (!dirtyRows.length) { showMsg('수정된 데이터가 없습니다.', 'warning'); return; }

    const noName = dirtyRows.find(r => !(r.stb_nm || '').trim());
    if (noName) { showMsg('테이블명이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

    const noType = dirtyRows.find(r => !(r.stbmr_id || '').trim());
    if (noType) { showMsg('분류가 선택되지 않은 항목이 있습니다.', 'warning'); return; }

    const shopId = filters.shop_id || 'ALL';
    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const result = await apiFetch(
            `/api/stable-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(shopId)}`,
            null,
            { method: 'POST', body: JSON.stringify({ rows: dirtyRows }) },
          );
          if (!result) return;
          showMsg(`저장 완료: ${result.saved}건`, 'success');
          doSearch();
        } catch (e) { showMsg('저장 오류: ' + e.message, 'error'); }
        finally { setLoading(false); }
      },
    });
  };

  /* ── 분배 (flag='Y' 행 → 좌측 선택 매장) ── */
  const doDistribute = () => {
    const flagged = data.filter(r => r.flag === 'Y');
    if (!flagged.length) { showMsg('분배할 항목을 선택하세요. (분배 체크박스)', 'warning'); return; }

    const noName = flagged.find(r => !(r.stb_nm || '').trim());
    if (noName) { showMsg('테이블명이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

    const noType = flagged.find(r => !(r.stbmr_id || '').trim());
    if (noType) { showMsg('분류가 선택되지 않은 항목이 있습니다.', 'warning'); return; }

    const targetShops = shopData.filter(r => r.use_yn === 'Y');
    const realCount = targetShops.filter(r => r.shop_id !== 'ALL').length;
    if (!realCount) { showMsg('분배할 매장을 선택하세요.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `분배 선택한 ${flagged.length}건을\n${realCount}개 매장에 분배하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const result = await apiFetch(
            `/api/stable-cret/distribute?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}`,
            null,
            {
              method: 'POST',
              body: JSON.stringify({
                target_shop_ids: targetShops.map(s => s.shop_id),
                rows: flagged,
              }),
            },
          );
          if (!result) return;
          showMsg(`분배 완료: ${result.saved}건`, 'success');
          setData(prev => prev.map(r => ({ ...r, flag: 'N' })));
        } catch (e) { showMsg('분배 오류: ' + e.message, 'error'); }
        finally { setLoading(false); }
      },
    });
  };

  /* ── 순서 자동채번 (PB dw_1::ue_copy sort_no 더블클릭 → Li * 10) ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.key === 'sort_no') {
      setConfirmDlg({
        show: true,
        message: '순서를 10단위로 자동 채번하시겠습니까?',
        onOk: () => {
          setConfirmDlg(prev => ({ ...prev, show: false }));
          setData(prev => prev.map((r, i) => ({ ...r, sort_no: (i + 1) * 10, _dirty: true })));
        },
      });
      return;
    }
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    const filtered = filteredRef.current;
    setConfirmDlg({
      show: true,
      message: `[${col.label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const targetUids = new Set();
        for (let i = rowIdx; i < filtered.length; i++) targetUids.add(filtered[i]._uid);
        setData(prev => prev.map(r =>
          targetUids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r
        ));
      },
    });
  }, []);

  /* ── 셀 변경 (_uid로 원본 매칭) ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── 매장 패널 셀 변경 ── */
  const handleShopCell = useCallback((rowIdx, key, value) => {
    setShopData(prev => {
      const next = [...prev];
      if (next[rowIdx]?.shop_id === 'ALL') return prev;
      next[rowIdx] = { ...next[rowIdx], [key]: value };
      return next;
    });
  }, []);

  /* ── 매장 전체 선택/해제 ── */
  const toggleAllShops = useCallback(() => {
    const allChecked = shopData.every(r => r.use_yn === 'Y');
    setShopData(prev => prev.map(r => ({ ...r, use_yn: allChecked ? 'N' : 'Y' })));
  }, [shopData]);

  /* ── 컬럼: stbmr_id 드롭다운 주입 + 특정 매장 시 flag 제거 ── */
  const columns = useMemo(() => {
    const opts = stbmrOptions.map(o => ({ value: o.stbmr_id, label: o.stbmr_nm }));
    let cols = BASE_COLUMNS;
    if (isShopSelected) cols = cols.filter(c => c.key !== 'flag');
    return cols.map(col =>
      col._dddw && col.key === 'stbmr_id' ? { ...col, options: opts } : col
    );
  }, [stbmrOptions, isShopSelected]);

  /* ── filteredRef 동기화 ── */
  useMemo(() => { filteredRef.current = data; }, [data]);

  const onButton = (action) => {
    if (action === 'new') doNew();
    if (action === 'search') doSearch();
    if (action === 'delete') doDelete();
    if (action === 'save') doSave();
    if (action === 'close') onClose?.();
  };

  const shopPanelWidth = shopPanelOpen ? 280 : 40;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        title="테이블 등록"
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={onButton}
        user={user}
      >
        <label className="filter-label" style={{ gap: 4 }}>
          <input type="checkbox" checked={liveOnly} onChange={e => setLiveOnly(e.target.checked)} />
          활성만
        </label>
        <label className="filter-label">분류</label>
        <select value={filterStbmrId} onChange={e => setFilterStbmrId(e.target.value)} style={selectStyle}>
          <option value="">전체</option>
          {stbmrOptions.filter(o => o.stbmr_id).map(o => (
            <option key={o.stbmr_id} value={o.stbmr_id}>{o.stbmr_nm}</option>
          ))}
        </select>
      </PageToolbar>

      {/* ── 본문: 좌측 매장 패널 + 우측 그리드 ── */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden', gap: 4 }}>
        {/* ── 좌측 매장 선택 패널 ── */}
        <div style={{
          width: shopPanelWidth, minWidth: shopPanelWidth, maxWidth: shopPanelWidth,
          transition: 'width 0.2s', borderRight: '1px solid #ddd',
          display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#fafafa',
        }}>
          <div style={{
            height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', borderBottom: '1px solid #ddd', fontSize: 12, fontWeight: 700,
            background: '#e8eaf6', userSelect: 'none',
          }} onClick={() => setShopPanelOpen(prev => !prev)}
             title={shopPanelOpen ? '매장 패널 접기' : '매장 패널 펼치기'}>
            {shopPanelOpen ? '◀ 매장 선택' : '▶'}
          </div>
          {shopPanelOpen && (
            <>
              {!isShopSelected && (
                <div style={{ padding: '4px 6px', borderBottom: '1px solid #eee', display: 'flex', gap: 4 }}>
                  <button type="button" className="shop-toggle-btn" onClick={toggleAllShops}>전체 선택/해제</button>
                  <button type="button" className="shop-toggle-btn distribute" onClick={doDistribute}>분배</button>
                </div>
              )}
              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                <DataGrid
                  menuId={MENU_ID} gridId="dw_shop_sel"
                  columns={SHOP_COLUMNS}
                  data={shopData}
                  onCellChange={isShopSelected ? undefined : handleShopCell}
                  emptyMessage={searched ? '매장 없음' : '조회하세요'}
                  excelName="매장선택"
                />
              </div>
            </>
          )}
        </div>

        {/* ── 우측 그리드 ── */}
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid
            menuId={MENU_ID} gridId="dw_1"
            columns={columns}
            data={data}
            onCellChange={handleCellChange}
            onCellDblClick={handleCellDblClick}
            onRowClick={(row, idx) => setSelectedIdx(idx)}
            cancelField="live_yn"
            excelName="테이블등록"
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          />
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
