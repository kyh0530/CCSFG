/**
 * 테이블분류 등록 (StableMinorCret.jsx)
 * PB w_stable_minor_cret 변환
 *
 * 특정 매장 필수 선택, 전체조회(cbx_live), 세부내역 토글(cbx_visible)
 * ID 자동채번: TBM01~TBM99
 */
import { useState, useCallback, useRef, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_stable_minor_cret';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

const STBMR_ST_OPTIONS = [
  { value: 'A', label: '전체' },
  { value: 'H', label: '테이블' },
  { value: 'D', label: '배달' },
  { value: 'P', label: '포장' },
];

/* ── 기본 컬럼 (cbx_visible=false) ── */
const BASE_COLUMNS = [
  { key: 'stbmr_nm',           label: '분류명',    width: 150, editable: true },
  { key: 'stbmr_st',           label: '테이블유형', width: 90,  align: 'center', type: 'select', editable: true, options: STBMR_ST_OPTIONS },
  { key: 'sort_no',            label: '순서',      width: 60,  type: 'num', editable: true, noSum: true },
  { key: 'live_yn',            label: '사용',      width: 50,  align: 'center', type: 'checkbox' },
  { key: 'stbmr_pkg_yn',      label: '포장',      width: 50,  align: 'center', type: 'checkbox' },
  { key: 'stbmr_dlr_yn',      label: '배달',      width: 50,  align: 'center', type: 'checkbox' },
  { key: 'stbmr_dp_yn',       label: '화면보임',  width: 60,  align: 'center', type: 'checkbox' },
  { key: 'stbmr_hgt_row',     label: '세로줄수',  width: 70,  type: 'num', editable: true, noSum: true },
  { key: 'stbmr_wdt_row',     label: '가로칸수',  width: 70,  type: 'num', editable: true, noSum: true },
  { key: 'stbmr_psr',         label: '위치',      width: 100, editable: true },
  { key: 'stbmr_dp_color',    label: '배경색',    width: 90,  editable: true },
  { key: 'stbmr_dp_color_fcs',  label: '선택색',   width: 90,  editable: true },
  { key: 'stbmr_dp_color_text', label: '텍스트색', width: 90,  editable: true },
  { key: 'stbmr_text_size',     label: '텍스트크기', width: 80, editable: true },
];

/* ── 세부내역 컬럼 (cbx_visible=true) ── */
const DETAIL_COLUMNS = [
  { key: 'stbmr_id',   label: 'ID',    width: 80 },
  { key: 'if_id',      label: 'IF ID', width: 80,  editable: true },
  { key: 'memo',       label: 'Memo',  width: 150, editable: true },
  { key: 'info',       label: 'Info',  width: 150, editable: true },
  { key: 'cret_usrid', label: '등록ID', width: 80 },
  { key: 'cret_dt',    label: '등록일', width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid',  label: '수정ID', width: 80 },
  { key: 'mod_dt',     label: '수정일', width: 130, align: 'center', format: dtFmt },
];

const StableMinorCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const uidRef = useRef(0);
  const filteredRef = useRef([]);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [showAll, setShowAll] = useState(true);        // PB cbx_live.checked=true
  const [showDetail, setShowDetail] = useState(false); // PB cbx_visible
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [data, setData] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);

  /* ── 컬럼 구성 (세부내역 토글) ── */
  const columns = useMemo(() =>
    showDetail ? [...BASE_COLUMNS, ...DETAIL_COLUMNS] : BASE_COLUMNS,
  [showDetail]);

  /* ── filteredRef 동기화 ── */
  useMemo(() => { filteredRef.current = data; }, [data]);

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }

    setLoading(true);
    try {
      const rows = await apiFetch('/api/stable-minor-cret/list', {
        h_id:    filters.h_id,
        s_id:    filters.s_id,
        shop_id: filters.shop_id,
        live_yn: showAll ? '' : 'Y',
      });
      if (rows === null) return;
      setData((rows || []).map(r => ({
        ...r,
        _uid: ++uidRef.current,
        _orig_stbmr_id: r.stbmr_id || '',
      })));
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 신규 행 ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }
    setData(prev => [...prev, {
      _uid: ++uidRef.current, _dirty: true, _orig_stbmr_id: '',
      h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      stbmr_id: '', stbmr_nm: '', stbmr_st: 'H',
      sort_no: 0, live_yn: 'Y',
      stbmr_pkg_yn: 'N', stbmr_dlr_yn: 'N', stbmr_dp_yn: 'Y',
      stbmr_hgt_row: 0, stbmr_wdt_row: 0,
      stbmr_psr: '', stbmr_dp_color: '', stbmr_dp_color_fcs: '',
      stbmr_dp_color_text: '', stbmr_text_size: '',
      if_id: '', memo: '', info: '',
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
    const idVal = (target.stbmr_id || '').trim();

    if (!idVal) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${idVal}] ${target.stbmr_nm || ''} 행을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/stable-minor-cret/delete?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id)}`,
            null,
            { method: 'POST', body: JSON.stringify({ stbmr_id: idVal }) },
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

    const noName = dirtyRows.find(r => !(r.stbmr_nm || '').trim());
    if (noName) { showMsg('분류명이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/stable-minor-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id)}`,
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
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
            <label>
              <input type="checkbox" checked={showDetail} onChange={e => setShowDetail(e.target.checked)} />
              <span>세부내역</span>
            </label>
          </div>
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={columns}
          data={data}
          onCellChange={handleCellChange}
          onCellDblClick={handleCellDblClick}
          onRowClick={(row, idx) => setSelectedIdx(idx)}
          showFooter
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          excelName="테이블분류"
          cancelField="live_yn"
        />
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

export default StableMinorCret;
