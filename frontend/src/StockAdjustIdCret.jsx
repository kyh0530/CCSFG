/**
 * 재고조정 원인 등록 (StockAdjustIdCret.jsx)
 * PB w_stock_adjust_id_cret 변환
 *
 * 구조: 2탭 (재고조정 원인 / 재고조정 분류)
 * Tab1: stock_adjust - stka_id(PK), stka_nm, stkamr_id(DDDW), live_yn
 * Tab2: stock_adjust_minor - stkamr_id(PK), stkamr_nm, live_yn, sort_no
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_stock_adjust_id_cret';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';
const grayStyle = () => ({ color: '#999' });

/* ── Tab1: 재고조정 원인 (d_stock_adjust_cret) ── */
const ADJUST_COLUMNS = [
  { key: 'stka_id',    label: 'ID',       width: 90,  align: 'center', editable: true },
  { key: 'stka_nm',    label: '원인명',    width: 200, editable: true },
  { key: 'stkamr_id',  label: '분류',      width: 160, type: 'select', editable: true, _dddw: true },
  { key: 'sort_no',    label: '순서',      width: 70,  type: 'num', editable: true, noSum: true },
  { key: 'live_yn',    label: '사용',      width: 70,  align: 'center', type: 'checkbox' },
  { key: 'cret_usrid', label: '등록자',    width: 80,  cellStyle: grayStyle },
  { key: 'cret_dt',    label: '등록일',    width: 130, align: 'center', format: dtFmt, cellStyle: grayStyle },
  { key: 'mod_usrid',  label: '수정자',    width: 80,  cellStyle: grayStyle },
  { key: 'mod_dt',     label: '수정일',    width: 130, align: 'center', format: dtFmt, cellStyle: grayStyle },
];

/* ── Tab2: 재고조정 분류 (d_stock_adjust_minor_cret) ── */
const MINOR_COLUMNS = [
  { key: 'stkamr_id',  label: '분류 ID',   width: 90,  align: 'center', editable: true },
  { key: 'stkamr_nm',  label: '분류명',    width: 260, editable: true },
  { key: 'live_yn',    label: '사용',      width: 70,  align: 'center', type: 'checkbox' },
  { key: 'sort_no',    label: '순위',      width: 70,  type: 'num', editable: true, noSum: true },
  { key: 'cret_usrid', label: '등록자',    width: 80,  cellStyle: grayStyle },
  { key: 'cret_dt',    label: '등록일',    width: 130, align: 'center', format: dtFmt, cellStyle: grayStyle },
  { key: 'mod_usrid',  label: '수정자',    width: 80,  cellStyle: grayStyle },
  { key: 'mod_dt',     label: '수정일',    width: 130, align: 'center', format: dtFmt, cellStyle: grayStyle },
];

const TAB_LIST = [
  { key: 'adjust',       label: '재고조정 원인' },
  { key: 'adjust_minor', label: '재고조정 분류' },
];

const tabStyle = (active) => ({
  padding: '6px 16px', cursor: 'pointer', fontWeight: active ? 700 : 400,
  fontSize: 13, background: 'transparent', border: 'none',
  borderBottom: `2px solid ${active ? '#1976d2' : 'transparent'}`,
  color: active ? '#1976d2' : '#555',
});

const StockAdjustIdCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const uidRef = useRef(0);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [activeTab, setActiveTab] = useState('adjust');
  const [selectedIdx, setSelectedIdx] = useState(-1);

  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  // 각 탭 데이터
  const [adjustData, setAdjustData] = useState([]);
  const [minorData, setMinorData] = useState([]);

  // Tab1의 stkamr_id DDDW 옵션
  const [stkamrOptions, setStkamrOptions] = useState([]);

  // filteredRef (셀 변경 시 원본 매칭용)
  const filteredAdjustRef = useRef([]);
  const filteredMinorRef = useRef([]);

  useEffect(() => { return () => { searchCtrlRef.current?.abort(); }; }, []);

  // 브랜드/매장 변경 시 자동 재조회
  const prevFiltersRef = useRef(filters);
  useEffect(() => {
    const prev = prevFiltersRef.current;
    prevFiltersRef.current = filters;
    if (prev.s_id === filters.s_id && prev.shop_id === filters.shop_id) return;
    if (!filters.s_id) return;
    if (!searched && prev.s_id === filters.s_id) return;
    doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── _uid 부여 헬퍼 ── */
  const withUid = (rows) => (rows || []).map(r => ({ ...r, _uid: ++uidRef.current }));

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' };

    setLoading(true);
    try {
      if (activeTab === 'adjust') {
        // Tab1: 원인 목록 + 분류 DDDW 병렬 조회
        const [data, ddwData] = await Promise.all([
          apiFetchRaw('/api/stock-adjust-id-cret/adjust', params, opts),
          apiFetchRaw('/api/stock-adjust-id-cret/stkamr-options', { h_id: params.h_id, s_id: params.s_id, shop_id: params.shop_id }, opts),
        ]);
        setAdjustData(withUid(data));
        setStkamrOptions((ddwData || []).map(d => ({ value: d.stkamr_id, label: d.stkamr_nm })));
      } else {
        // Tab2: 분류 목록
        const data = await apiFetchRaw('/api/stock-adjust-id-cret/minor', params, opts);
        setMinorData(withUid(data));
      }
      setSearched(true);
      setSelectedIdx(-1);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 활성 탭 정보 ── */
  const getActiveInfo = () => {
    if (activeTab === 'adjust') {
      return {
        data: adjustData, setData: setAdjustData,
        tabType: 'adjust', nameKey: 'stka_nm', nameLabel: '원인명', idKey: 'stka_id',
        filteredRef: filteredAdjustRef,
      };
    }
    return {
      data: minorData, setData: setMinorData,
      tabType: 'adjust_minor', nameKey: 'stkamr_nm', nameLabel: '분류명', idKey: 'stkamr_id',
      filteredRef: filteredMinorRef,
    };
  };

  /* ── 신규 행 추가 후 원인명/분류명 셀 편집 포커스 ── */
  const pendingFocusRef = useRef(null);
  useEffect(() => {
    if (!pendingFocusRef.current) return;
    const { nameKey } = pendingFocusRef.current;
    pendingFocusRef.current = null;
    requestAnimationFrame(() => {
      setTimeout(() => {
        const cols = activeTab === 'adjust' ? adjustColumns : MINOR_COLUMNS;
        const colIdx = cols.findIndex(c => c.key === nameKey);
        if (colIdx < 0) return;
        const gridWrap = document.querySelector('.data-grid-wrap .data-grid-body');
        if (gridWrap) gridWrap.scrollTop = gridWrap.scrollHeight;
        setTimeout(() => {
          const rows = document.querySelectorAll('.data-grid-body tbody tr:not([aria-hidden])');
          const lastTr = rows[rows.length - 1];
          if (!lastTr) return;
          const td = lastTr.querySelectorAll('td')[colIdx];
          if (!td) return;
          td.click();
          const span = td.querySelector('span');
          if (span) span.click();
        }, 50);
      }, 0);
    });
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 신규 행 추가 ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    const { setData } = getActiveInfo();
    const nameKey = activeTab === 'adjust' ? 'stka_nm' : 'stkamr_nm';
    const newRow = activeTab === 'adjust'
      ? { stka_id: '', stka_nm: '', stkamr_id: '', live_yn: 'Y', sort_no: 0,
          _uid: ++uidRef.current, _dirty: true, _isNew: true }
      : { stkamr_id: '', stkamr_nm: '', live_yn: 'Y', sort_no: 0,
          _uid: ++uidRef.current, _dirty: true, _isNew: true };
    setData(prev => [...prev, newRow]);
    pendingFocusRef.current = { nameKey };
  };

  /* ── 셀 변경 (filteredRef로 원본 매칭) ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const { filteredRef } = getActiveInfo();
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;

    const { setData } = getActiveInfo();
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 저장 ── */
  const doSave = () => {
    const { data, tabType, nameKey, nameLabel } = getActiveInfo();
    const dirtyRows = data.filter(r => r._dirty);

    if (dirtyRows.length === 0) {
      showMsg('변경 사항이 없습니다.', 'warning'); return;
    }

    // 이름 필수 검증 (PB ue_dw_validation)
    const noName = dirtyRows.find(r => !(r[nameKey] || '').trim());
    if (noName) { showMsg(`${nameLabel}을(를) 입력하세요.`, 'warning'); return; }

    // Tab1: 분류(stkamr_id) 필수 검증
    if (tabType === 'adjust') {
      const noClass = dirtyRows.find(r => !(r.stkamr_id || '').trim());
      if (noClass) { showMsg('분류를 선택하세요.', 'warning'); return; }
    }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const saveRows = dirtyRows.map(r => {
            const row = { ...r };
            // 내부 플래그 제거
            delete row._uid; delete row._dirty; delete row.h_id; delete row.s_id; delete row.shop_id;
            delete row.cret_usrid; delete row.cret_dt; delete row.mod_usrid; delete row.mod_dt;
            return row;
          });
          const result = await apiFetch(
            `/api/stock-adjust-id-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id || 'ALL')}`,
            null,
            { method: 'POST', body: JSON.stringify({ tab_type: tabType, rows: saveRows }) },
          );
          if (!result) return;
          showMsg(`저장 완료: ${result.saved || dirtyRows.length}건`, 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 삭제 ── */
  const doDelete = () => {
    const { data, setData: setActiveData, tabType, idKey, filteredRef } = getActiveInfo();
    const filtered = filteredRef.current || [];
    if (selectedIdx < 0 || selectedIdx >= filtered.length) {
      showMsg('삭제할 행을 선택하세요.', 'warning'); return;
    }
    const target = filtered[selectedIdx];
    const idVal = (target[idKey] || '').trim();

    // 신규 행(ID 비어있음)이면 로컬에서만 제거 (PB isRowNew → Deleterow)
    if (!idVal) {
      setActiveData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${idVal}] 행을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/stock-adjust-id-cret/delete?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id || 'ALL')}`,
            null,
            { method: 'POST', body: JSON.stringify({ tab_type: tabType, id_value: idVal }) },
          );
          if (!result) return;
          showMsg('삭제 완료', 'success');
          setSelectedIdx(-1);
          doSearch();
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 탭 변경 시 재조회 ── */
  const handleTabChange = (tabKey) => {
    setActiveTab(tabKey);
    setSelectedIdx(-1);
    setSearched(false);
  };

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    switch (action) {
      case 'new':    doNew();    break;
      case 'search': doSearch(); break;
      case 'delete': doDelete(); break;
      case 'save':   doSave();   break;
      case 'close':  onClose?.(); break;
      default: break;
    }
  }, [activeTab, filters, adjustData, minorData, selectedIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── filteredRef 갱신 ── */
  useEffect(() => { filteredAdjustRef.current = adjustData; }, [adjustData]);
  useEffect(() => { filteredMinorRef.current = minorData; }, [minorData]);

  /* ── Tab1 컬럼에 DDDW 옵션 주입 ── */
  const adjustColumns = ADJUST_COLUMNS.map(c =>
    c._dddw ? { ...c, options: stkamrOptions } : c
  );

  /* ── 활성 탭의 데이터/컬럼 ── */
  const activeData = activeTab === 'adjust' ? adjustData : minorData;
  const activeColumns = activeTab === 'adjust' ? adjustColumns : MINOR_COLUMNS;
  const activeGridId = activeTab === 'adjust' ? 'dw_1' : 'dw_2';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={handleButton}
      />

      {/* ── 탭 헤더 ── */}
      <div style={{ display: 'flex', borderBottom: '1px solid #ddd', padding: '0 8px', background: '#fafafa' }}>
        {TAB_LIST.map(t => (
          <button type="button" key={t.key} style={tabStyle(activeTab === t.key)}
            onClick={() => handleTabChange(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── 그리드 영역 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId={activeGridId}
          columns={activeColumns}
          data={activeData}
          showFooter={false}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          onCellChange={handleCellChange}
          onRowClick={(_, idx) => setSelectedIdx(idx)}
          selectedRowIndex={selectedIdx}
        />
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        type={confirmDlg.type}
        message={confirmDlg.message}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default StockAdjustIdCret;
