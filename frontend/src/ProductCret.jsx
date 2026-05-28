/**
 * 생산품 마스터 등록 (ProductCret.jsx)
 *
 * 빵집 등 반제품 생산을 관리하는 마스터.
 * goods 테이블의 판매상품과 별개로 PRODUCT 테이블에 등록되며,
 * 생산내역(PRODUCT_ENTRY) 입력 시 이 마스터의 품목을 호출한다.
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_product_cret';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';
const grayStyle = () => ({ color: '#999' });

/* ── 컬럼 정의 ── */
const COLUMNS = [
  { key: 'prd_id',        label: '생산품 ID', width: 100, align: 'center' },
  { key: 'prd_nm',        label: '생산품명',   width: 220, editable: true },
  { key: 'prd_basic_qty', label: '기본\n생산량', width: 80, type: 'num', editable: true, noSum: true },
  { key: 'prd_day_qty',   label: '일\n생산량',  width: 80, type: 'num', editable: true, noSum: true },
  { key: 'prd_add_crg',   label: '추가\n단가',  width: 90, type: 'num', editable: true, noSum: true },
  { key: 'sort_no',       label: '순서',       width: 70, type: 'num', editable: true, noSum: true },
  { key: 'live_yn',       label: '사용',       width: 60, align: 'center', type: 'checkbox' },
  { key: 'memo',          label: '메모',       width: 240, editable: true },
  { key: 'cret_usrid',    label: '등록자',     width: 80,  cellStyle: grayStyle },
  { key: 'cret_dt',       label: '등록일',     width: 140, align: 'center', format: dtFmt, cellStyle: grayStyle },
  { key: 'mod_usrid',     label: '수정자',     width: 80,  cellStyle: grayStyle },
  { key: 'mod_dt',        label: '수정일',     width: 140, align: 'center', format: dtFmt, cellStyle: grayStyle },
];

const ProductCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const uidRef = useRef(0);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);

  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const filteredRef = useRef([]);
  useEffect(() => { filteredRef.current = data; }, [data]);

  useEffect(() => { return () => { searchCtrlRef.current?.abort(); }; }, []);

  /* ── 브랜드/매장 변경 시 자동 재조회 ── */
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

    const params = {
      h_id: filters.h_id,
      s_id: filters.s_id,
      shop_id: filters.shop_id || 'ALL',
    };

    setLoading(true);
    try {
      const rows = await apiFetch('/api/product-cret/list', params);
      if (!rows) return;
      setData((rows || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setSearched(true);
      setSelectedIdx(-1);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 신규 행 ── */
  const pendingFocusRef = useRef(null);
  useEffect(() => {
    if (!pendingFocusRef.current) return;
    pendingFocusRef.current = null;
    requestAnimationFrame(() => {
      setTimeout(() => {
        const colIdx = COLUMNS.findIndex(c => c.key === 'prd_nm');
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
  });

  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning'); return;
    }
    const newRow = {
      prd_id: '', prd_nm: '',
      prd_basic_qty: 0, prd_day_qty: 0, prd_add_crg: 0,
      live_yn: 'Y', sort_no: 0, memo: '',
      _uid: ++uidRef.current, _dirty: true, _isNew: true,
    };
    setData(prev => [...prev, newRow]);
    pendingFocusRef.current = true;
  };

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── 저장 ── */
  const doSave = () => {
    const dirtyRows = data.filter(r => r._dirty);
    if (dirtyRows.length === 0) {
      showMsg('변경 사항이 없습니다.', 'warning'); return;
    }
    const noName = dirtyRows.find(r => !(r.prd_nm || '').trim());
    if (noName) { showMsg('생산품명을 입력하세요.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const saveRows = dirtyRows.map(r => {
            const row = { ...r };
            delete row._uid; delete row._dirty;
            delete row.cret_usrid; delete row.cret_dt; delete row.mod_usrid; delete row.mod_dt;
            return row;
          });
          const result = await apiFetch(
            `/api/product-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id || 'ALL')}`,
            null,
            { method: 'POST', body: JSON.stringify({ rows: saveRows }) },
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
    const filtered = filteredRef.current || [];
    if (selectedIdx < 0 || selectedIdx >= filtered.length) {
      showMsg('삭제할 행을 선택하세요.', 'warning'); return;
    }
    const target = filtered[selectedIdx];
    const idVal = (target.prd_id || '').trim();

    if (!idVal) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${idVal}] ${target.prd_nm || ''} 행을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const result = await apiFetch(
            `/api/product-cret/delete?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id || 'ALL')}`,
            null,
            { method: 'POST', body: JSON.stringify({ prd_id: idVal }) },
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
  }, [filters, data, selectedIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={handleButton}
      />

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={data}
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

export default ProductCret;
