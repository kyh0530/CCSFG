/**
 * 직원분류 등록 (SuserMinorCret.jsx)
 * suser_minor 테이블 CRUD – 매장별 직원 분류(판매/근태/전체) 관리
 */
import { useState, useCallback, useRef } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_suser_minor_cret';

/* ── 분류구분 옵션 ── */
const OPT_ST = [
  { value: 'B', label: '판매' },
  { value: 'E', label: '근태' },
  { value: 'A', label: '전체' },
];

/* ── 활성여부 옵션 ── */
const OPT_LIVE = [
  { value: 'Y', label: 'Y' },
  { value: 'N', label: 'N' },
];

/* ── 컬럼 정의 ── */
const COLUMNS = [
  { key: 'susermr_id', label: 'ID',        width: 70 },
  { key: 'susermr_nm', label: '분류 명칭', width: 130, editable: true },
  { key: 'susermr_st', label: '분류 구분', width: 70,  editable: true, type: 'select', options: OPT_ST },
  { key: 'live_yn',    label: '활성',      width: 50,  editable: true, type: 'select', options: OPT_LIVE },
  { key: 'sort_no',    label: '정렬',      width: 55,  editable: true, type: 'num', noSum: true },
  { key: 'cret_usrid', label: '생성ID',    width: 80 },
  { key: 'cret_dt',    label: '생성일시',  width: 135 },
  { key: 'mod_usrid',  label: '수정ID',    width: 80 },
  { key: 'mod_dt',     label: '수정일시',  width: 135 },
  { key: 'if_id',      label: '인터페이스ID', width: 90, editable: true },
  { key: 'memo',       label: '메모',      width: 160, editable: true },
];

export default function SuserMinorCret({ user, onClose }) {
  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: '', shop_id: '',
  });
  const [suserSt, setSuserSt]               = useState('E');   // PB 기본: 근태
  const [includeInactive, setIncludeInactive] = useState(true);  // PB 기본: 비활성 포함
  const [data, setData]         = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [loading, setLoading]   = useState(false);
  const [searched, setSearched] = useState(false);
  const { apiFetch } = useAbort();

  const uidRef      = useRef(0);
  const filteredRef = useRef(data);
  filteredRef.current = data;

  /* ── AlertDialog / ConfirmDialog ── */
  const [alertMsg,  setAlertMsg]  = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: undefined, onOk: null });

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id)                                     { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL')     { showMsg('매장을 선택하세요.', 'warning');   return; }
    setLoading(true);
    try {
      const result = await apiFetch('/api/suser-minor-cret/list', {
        h_id:       filters.h_id,
        s_id:       filters.s_id,
        shop_id:    filters.shop_id,
        live_yn:    includeInactive ? 'Y' : 'N',
        susermr_st: suserSt,
      });
      if (!result) return;
      setData((result || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setSelectedIdx(-1);
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, includeInactive, suserSt, apiFetch]);

  /* ── 신규 ── */
  const doNew = useCallback(() => {
    if (!filters.s_id)                                 { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning');   return; }
    const newRow = {
      susermr_id: '',
      susermr_nm: '',
      susermr_st: 'B',
      live_yn:    'Y',
      sort_no:    0,
      cret_usrid: '',
      cret_dt:    null,
      mod_usrid:  '',
      mod_dt:     null,
      if_id:      '',
      memo:       '',
      _isNew:     true,
      _dirty:     true,
      _uid:       ++uidRef.current,
    };
    setData(prev => [newRow, ...prev]);
    setSelectedIdx(0);
  }, [filters]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    if (selectedIdx < 0) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }
    const target = data[selectedIdx];
    if (!target) return;

    if (target._isNew) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
    } else {
      showMsg('기존 데이터는 삭제할 수 없습니다.\n활성 여부(live_yn)를 \'N\'으로 설정하세요.', 'warning');
    }
  }, [selectedIdx, data]);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    const dirtyRows = data.filter(r => r._dirty);
    if (!dirtyRows.length) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }

    // 유효성 검사: susermr_nm 필수
    for (const row of dirtyRows) {
      if (!row.susermr_nm || !row.susermr_nm.trim()) {
        showMsg('분류 명칭을 입력하세요.', 'warning');
        return;
      }
    }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const res = await apiFetchRaw('/api/suser-minor-cret/save', null, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              h_id:    filters.h_id,
              s_id:    filters.s_id,
              shop_id: filters.shop_id,
              rows:    dirtyRows,
            }),
          });
          if (res?.saved !== undefined) {
            showMsg(`저장 완료: ${res.saved}건`, 'success');
            // 저장 후 재조회
            const result = await apiFetch('/api/suser-minor-cret/list', {
              h_id:       filters.h_id,
              s_id:       filters.s_id,
              shop_id:    filters.shop_id,
              live_yn:    includeInactive ? 'Y' : 'N',
              susermr_st: suserSt,
            });
            if (result) {
              setData((result || []).map(r => ({ ...r, _uid: ++uidRef.current })));
              setSelectedIdx(-1);
            }
          }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, filters, includeInactive, suserSt, apiFetch]);

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── 셀 더블클릭 → 현재 행~끝까지 동일 값 적용 ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (!col.editable) return;
    const value = filteredRef.current?.[rowIdx]?.[col.key];
    if (value === undefined) return;
    setData(prev => prev.map((r, i) =>
      i >= rowIdx ? { ...r, [col.key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    if      (action === 'new')    doNew();
    else if (action === 'search') doSearch();
    else if (action === 'delete') doDelete();
    else if (action === 'save')   doSave();
    else if (action === 'close')  onClose?.();
  }, [doNew, doSearch, doDelete, doSave, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        title="직원분류 등록"
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={handleButton}
        user={user}
      >
        <div className="toolbar-radio-group">
          {[{ val: 'B', label: '판매' }, { val: 'E', label: '근태' }, { val: 'A', label: '전체' }].map(opt => (
            <label key={opt.val} className="filter-label">
              <input
                type="radio"
                name="susermr_st"
                value={opt.val}
                checked={suserSt === opt.val}
                onChange={() => setSuserSt(opt.val)}
              />
              {opt.label}
            </label>
          ))}
        </div>
        <label className="filter-label" style={{ gap: 4 }}>
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={e => setIncludeInactive(e.target.checked)}
          />
          비활성 포함
        </label>
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={data}
          onRowClick={(row, rowIdx) => setSelectedIdx(rowIdx)}
          onCellChange={handleCellChange}
          onCellDblClick={handleCellDblClick}
          selectedRow={data[selectedIdx]}
          cancelField="live_yn"
          showFooter={false}
          excelName="직원분류등록"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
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
}
