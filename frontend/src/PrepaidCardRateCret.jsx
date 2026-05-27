/**
 * 선불카드 충전유형 등록 (PrepaidCardRateCret.jsx)
 * PB w_prepaid_card_rate_cret 변환
 *
 * 단일 그리드 CRUD. PK: (h_id, s_id, shop_id, ppcr_no)
 * - 신규: ppcr_no 자동 채번(백엔드 MAX+1), shop_id 비어있으면 'ALL'
 * - 검증: ppcr_nm 필수, ppcr_add_amt > 0, ppcr_crg_amt > 0
 */
import { useState, useCallback, useRef, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_prepaid_card_rate_cret';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

const COLUMNS = [
  { key: 'ppcr_no',      label: 'No',       width: 60,  type: 'num', noSum: true },
  { key: 'ppcr_nm',      label: '명칭',      width: 200, editable: true },
  { key: 'ppcr_add_amt', label: '충전금액',   width: 110, type: 'num', editable: true, noSum: true },
  { key: 'ppcr_crg_amt', label: '결제금액',   width: 110, type: 'num', editable: true, noSum: true },
  { key: 'sort_no',      label: '순서',      width: 60,  type: 'num', editable: true, noSum: true },
  { key: 'live_yn',      label: '사용',      width: 50,  type: 'checkbox', editable: true },
  { key: 'memo',         label: 'Memo',     width: 180, editable: true },
  { key: 'if_id',        label: '연동ID',    width: 100, editable: true },
  { key: 'cret_usrid',   label: '등록ID',    width: 80 },
  { key: 'cret_dt',      label: '등록일',    width: 140, format: dtFmt },
  { key: 'mod_usrid',    label: '수정ID',    width: 80 },
  { key: 'mod_dt',       label: '수정일',    width: 140, format: dtFmt },
];

const PrepaidCardRateCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const uidRef = useRef(0);
  const filteredRef = useRef([]);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [liveFilter, setLiveFilter] = useState('A'); // A=전체, Y=사용, N=미사용
  const [selectedIdx, setSelectedIdx] = useState(-1);

  const [data, setData] = useState([]);

  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* ── filteredRef 동기화 ── */
  useMemo(() => { filteredRef.current = data; }, [data]);

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    setLoading(true);
    try {
      const rows = await apiFetch('/api/prepaid-card-rate-cret/list', {
        h_id:    filters.h_id,
        s_id:    filters.s_id,
        shop_id: filters.shop_id || 'ALL',
        live_yn: liveFilter,
      });
      if (rows === null) return;
      setData((rows || []).map(r => ({
        ...r,
        _uid: ++uidRef.current,
      })));
      setSelectedIdx(-1);
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 신규 행 추가 (PB ue_new) ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setData(prev => [...prev, {
      _uid: ++uidRef.current, _is_new: true, _dirty: true,
      h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id || '',
      shop_id: filters.shop_id || 'ALL',
      ppcr_no: '',
      ppcr_nm: '', ppcr_add_amt: 0, ppcr_crg_amt: 0,
      sort_no: 0, live_yn: 'Y',
      memo: '', if_id: '', info: '',
    }]);
  };

  /* ── 삭제 (PB ue_delete) ── */
  const doDelete = () => {
    const filtered = filteredRef.current || [];
    if (selectedIdx < 0 || selectedIdx >= filtered.length) {
      showMsg('삭제할 행을 선택하세요.', 'warning');
      return;
    }
    const target = filtered[selectedIdx];

    if (target._is_new) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${target.ppcr_no}] ${target.ppcr_nm || ''} 행을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch('/api/prepaid-card-rate-cret/delete', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: target.h_id, s_id: target.s_id, shop_id: target.shop_id,
              ppcr_no: target.ppcr_no,
            }),
          });
          if (!result) return;
          showMsg('삭제 완료', 'success');
          setSelectedIdx(-1);
          doSearch();
        } catch (e) { showMsg('삭제 오류: ' + e.message, 'error'); }
        finally { setLoading(false); }
      },
    });
  };

  /* ── 저장 (PB ue_save + ue_dw_validation) ── */
  const doSave = () => {
    const dirtyRows = data.filter(r => r._dirty || r._is_new);
    if (dirtyRows.length === 0) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }

    // 유효성 검사 (PB ue_dw_validation)
    for (let i = 0; i < dirtyRows.length; i++) {
      const r = dirtyRows[i];
      if (!(r.ppcr_nm || '').trim()) {
        showMsg(`명칭이 입력되지 않은 행이 있습니다.`, 'warning'); return;
      }
      const addAmt = Number(r.ppcr_add_amt) || 0;
      if (addAmt <= 0) {
        showMsg(`[${r.ppcr_nm}] 충전 금액을 입력하세요.`, 'warning'); return;
      }
      const crgAmt = Number(r.ppcr_crg_amt) || 0;
      if (crgAmt <= 0) {
        showMsg(`[${r.ppcr_nm}] 결제 금액을 입력하세요.`, 'warning'); return;
      }
    }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch('/api/prepaid-card-rate-cret/save', null, {
            method: 'POST',
            body: JSON.stringify({
              rows: dirtyRows,
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
            }),
          });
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
    setConfirmDlg({
      show: true,
      message: `[${col.label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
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
            <label><input type="radio" checked={liveFilter === 'A'} onChange={() => setLiveFilter('A')} /><span>전체</span></label>
            <label><input type="radio" checked={liveFilter === 'Y'} onChange={() => setLiveFilter('Y')} /><span>사용</span></label>
            <label><input type="radio" checked={liveFilter === 'N'} onChange={() => setLiveFilter('N')} /><span>미사용</span></label>
          </div>
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={data}
          onCellChange={handleCellChange}
          onCellDblClick={handleCellDblClick}
          onRowClick={(row, idx) => setSelectedIdx(idx)}
          showFooter
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          excelName="선불카드충전유형"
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

export default PrepaidCardRateCret;
