/**
 * 시간대 소분류 등록 (ShopTmMinorCret.jsx)
 * PB w_shop_tm_minor_cret 변환 (Tab2: 시간대 소분류 등록)
 *
 * 구조: 좌측 매장 선택 패널 + 우측 shop_tm_minor 그리드
 * ID 자동채번(001~998), 다매장 분배 지원
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_shop_tm_minor_cret';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 컬럼 정의 (d_shop_tm_minor_cret visible=1 기준) ── */
const BASE_COLUMNS = [
  { key: 'flag',       label: '분배',   width: 50,  align: 'center', type: 'checkbox' },
  { key: 'tmmr_id',   label: 'ID',     width: 80,  editable: true },
  { key: 'tmmr_nm',   label: '시간대 소분류 명칭', width: 200, editable: true },
  { key: 'live_yn',   label: '사용',   width: 50,  align: 'center', type: 'checkbox' },
  { key: 'sort_no',   label: '순서',   width: 60,  type: 'num', editable: true, noSum: true },
  { key: 'if_id',     label: 'IF ID',  width: 100, editable: true },
  { key: 'memo',      label: 'Memo',   width: 200, editable: true },
  { key: 'cret_usrid', label: '등록ID', width: 80 },
  { key: 'cret_dt',   label: '등록일', width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid', label: '수정ID', width: 80 },
  { key: 'mod_dt',    label: '수정일', width: 130, align: 'center', format: dtFmt },
];

/* ── 매장 선택 컬럼 ── */
const SHOP_COLUMNS = [
  { key: 'use_yn',  label: '등록', width: 50, align: 'center', type: 'checkbox' },
  { key: 'shop_nm', label: '매장명', width: 130 },
  { key: 'shop_id', label: '매장ID', width: 70 },
];

const ShopTmMinorCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const uidRef = useRef(0);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [showAll, setShowAll] = useState(true);  // PB cbx_live.checked=true (기본 사용중만)
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [data, setData] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [shopData, setShopData] = useState([]);
  const [shopPanelOpen, setShopPanelOpen] = useState(true);

  const filteredRef = useRef([]);

  useEffect(() => { return () => { searchCtrlRef.current?.abort(); }; }, []);

  const isShopSelected = filters.shop_id && filters.shop_id !== 'ALL';

  /* ── 상단 브랜드/매장 변경 시 자동 재조회 ── */
  const prevFiltersRef = useRef(filters);
  useEffect(() => {
    const prev = prevFiltersRef.current;
    prevFiltersRef.current = filters;
    if (prev.s_id === filters.s_id && prev.shop_id === filters.shop_id) return;
    if (!filters.s_id) return;
    if (!searched && prev.s_id === filters.s_id) return;
    doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── _uid + 원본 ID 보존 ── */
  const withUid = (rows) => (rows || []).map(r => ({
    ...r, _uid: ++uidRef.current,
    _orig_tmmr_id: r.tmmr_id || '',
  }));

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    const params = {
      h_id: filters.h_id, s_id: filters.s_id,
      shop_id: filters.shop_id || 'ALL',
      live_yn: showAll ? 'Y' : 'N',
    };

    setLoading(true);
    try {
      const opts = { signal: ctrl.signal };
      const [rows, shops] = await Promise.all([
        apiFetchRaw('/api/shop-tm-minor-cret/list', params, opts),
        apiFetchRaw('/api/shop-tm-minor-cret/shop-sel',
          { h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id }, opts),
      ]);
      setData(withUid(rows));
      buildShopPanel(shops);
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

  /* ── 신규 행 ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    setData(prev => [...prev, {
      _uid: ++uidRef.current, _dirty: true, flag: 'N',
      h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
      tmmr_id: '', tmmr_nm: '', live_yn: 'Y',
      sort_no: 0, if_id: '', memo: '', info: '',
    }]);
  };

  /* ── 삭제 ── */
  const doDelete = () => {
    const filtered = filteredRef.current || [];
    if (selectedIdx < 0 || selectedIdx >= filtered.length) {
      showMsg('삭제할 행을 선택하세요.');
      return;
    }
    const target = filtered[selectedIdx];
    const idVal = (target.tmmr_id || '').trim();

    // 신규 행(ID 없음)이면 로컬에서만 제거
    if (!idVal) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${idVal}] ${target.tmmr_nm || ''} 행을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/shop-tm-minor-cret/delete?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id || 'ALL')}`,
            null,
            { method: 'POST', body: JSON.stringify({ tmmr_id: idVal }) },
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

  /* ── 저장 ── */
  const doSave = () => {
    const dirtyRows = data.filter(r => r._dirty);
    if (dirtyRows.length === 0) { showMsg('수정된 데이터가 없습니다.'); return; }

    // PB ue_dw_validation: tmmr_nm 필수
    const noName = dirtyRows.find(r => !(r.tmmr_nm || '').trim());
    if (noName) { showMsg('시간대명이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

    const shopLabel = isShopSelected ? `매장 [${filters.shop_id}]에` : '전체 매장(ALL)에';
    const shopId = isShopSelected ? filters.shop_id : 'ALL';

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을\n${shopLabel} 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/shop-tm-minor-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(shopId)}`,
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

  /* ── 분배 ── */
  const doDistribute = () => {
    const flagged = data.filter(r => r.flag === 'Y');
    if (flagged.length === 0) { showMsg('분배할 항목을 선택하세요. (분배 체크박스)'); return; }

    const noName = flagged.find(r => !(r.tmmr_nm || '').trim());
    if (noName) { showMsg('시간대명이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

    const targetShops = shopData.filter(r => r.use_yn === 'Y');
    const realShopCount = targetShops.filter(r => r.shop_id !== 'ALL').length;
    if (realShopCount === 0) { showMsg('분배할 매장을 선택하세요.'); return; }

    setConfirmDlg({
      show: true,
      message: `분배 선택한 ${flagged.length}건을\n${realShopCount}개 매장에 분배하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('분배 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/shop-tm-minor-cret/distribute?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}`,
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

  const onButton = (action) => {
    if (action === 'new') doNew();
    if (action === 'search') doSearch();
    if (action === 'delete') doDelete();
    if (action === 'save') doSave();
    if (action === 'close') onClose?.();
  };

  /* ── 셀 변경: _uid로 원본 매칭 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  const handleShopCell = useCallback((rowIdx, key, value) => {
    setShopData(prev => {
      const next = [...prev];
      if (next[rowIdx]?.shop_id === 'ALL') return prev;
      next[rowIdx] = { ...next[rowIdx], [key]: value };
      return next;
    });
  }, []);

  /* ── 셀 더블클릭: checkbox/select 일괄 적용 (PB doubleclicked) ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    const label = col.label || col.key;

    setConfirmDlg({
      show: true,
      message: `[${label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const filtered = filteredRef.current;
        const targetUids = new Set();
        for (let i = rowIdx; i < filtered.length; i++) targetUids.add(filtered[i]._uid);
        setData(prev => prev.map(r =>
          targetUids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r
        ));
      },
    });
  }, []);

  /* ── 매장 전체 선택/해제 ── */
  const toggleAllShops = useCallback(() => {
    const allChecked = shopData.every(r => r.use_yn === 'Y');
    setShopData(prev => prev.map(r => ({ ...r, use_yn: allChecked ? 'N' : 'Y' })));
  }, [shopData]);

  /* ── 컬럼: 매장 선택 시 분배 컬럼 제거 ── */
  const columns = useMemo(() => {
    if (isShopSelected) return BASE_COLUMNS.filter(c => c.key !== 'flag');
    return BASE_COLUMNS;
  }, [isShopSelected]);

  /* ── filteredRef 동기화 ── */
  useMemo(() => { filteredRef.current = data; }, [data]);

  const shopPanelWidth = shopPanelOpen ? 280 : 40;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 ── */}
      <PageToolbar
        user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={onButton}
      >
        <div className="toolbar-radio-group">
          <label>
            <input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} />
            <span>전체조회</span>
          </label>
        </div>
      </PageToolbar>

      {/* ── 본문: 좌측 매장 + 우측 그리드 ── */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden', gap: 4 }}>
        {/* ── 좌측: 매장 선택 패널 ── */}
        <div style={{
          width: shopPanelWidth, minWidth: shopPanelWidth, maxWidth: shopPanelWidth,
          transition: 'width 0.2s', borderRight: '1px solid #ddd',
          display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#fafafa',
        }}>
          <div style={{
            height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', borderBottom: '1px solid #ddd', fontSize: 12, fontWeight: 700,
            background: '#e8eaf6', userSelect: 'none',
          }}
            onClick={() => setShopPanelOpen(prev => !prev)}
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
                <DataGrid menuId={MENU_ID} gridId="dw_shop_sel" columns={SHOP_COLUMNS}
                  data={shopData}
                  onCellChange={isShopSelected ? undefined : handleShopCell}
                  emptyMessage={searched ? '매장 없음' : '조회하세요'} />
              </div>
            </>
          )}
        </div>

        {/* ── 우측: 시간대 소분류 그리드 ── */}
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid menuId={MENU_ID} gridId="dw_1" columns={columns}
            data={data}
            onCellChange={handleCellChange}
            onCellDblClick={handleCellDblClick}
            onRowClick={(row, idx) => setSelectedIdx(idx)}
            showFooter
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            excelName="시간대소분류"
            cancelField="live_yn"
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
      <AlertDialog
        show={!!alertMsg}
        message={alertMsg}
        type={alertType}
        onClose={() => setAlertMsg('')}
      />
    </div>
  );
};

export default ShopTmMinorCret;
