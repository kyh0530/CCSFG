/**
 * 직원 급여 설정 (SuserScheduleCret.jsx)
 * SUSER_SCHEDULE 테이블 - 급여구분/단가/세금구분 설정
 *
 * 구조: 단일 DataGrid (CRUD 편집)
 * - 직원별 급여구분(월/주/일/시급), 단가, 세금구분(4대보험/3.3%/없음) 설정
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_suser_schedule';

/* ── 그리드 컬럼 정의 (급여 설정 전용) ── */
const BASE_COLUMNS = [
  { key: 'SUSER_ID', label: '직원', width: 130, type: 'select', editable: true, _dddw: true },
  { key: 'SUD_NO', label: '순번', width: 50, type: 'num', noSum: true },
  { key: 'SUD_WK_ST', label: '급여구분', width: 80, type: 'select', editable: true,
    options: [{ value: 'M', label: '월급' }, { value: 'W', label: '주급' }, { value: 'D', label: '일급' }, { value: 'T', label: '시급' }] },
  { key: 'SUD_MONTH_AMT', label: '월급', width: 110, type: 'num', editable: true, noSum: true },
  { key: 'SUD_WEEK_AMT', label: '주급', width: 100, type: 'num', editable: true, noSum: true },
  { key: 'SUD_DAY_AMT', label: '일급', width: 100, type: 'num', editable: true, noSum: true },
  { key: 'SUD_TIME_AMT', label: '시급', width: 100, type: 'num', editable: true, noSum: true },
  { key: 'SUD_TAX_ST', label: '세금구분', width: 85, type: 'select', editable: true,
    options: [{ value: '4', label: '4대보험' }, { value: '3', label: '3.3%' }, { value: 'N', label: '없음' }] },
  { key: 'LIVE_YN', label: '사용', width: 50, type: 'checkbox', editable: true, align: 'center' },
  { key: 'MEMO', label: '메모', width: 150, editable: true },
];

export default function SuserScheduleCret({ user, onClose }) {
  const { apiFetch } = useAbort();

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [staffList, setStaffList] = useState([]);

  const uidRef = useRef(0);
  const filteredRef = useRef([]);
  filteredRef.current = data;

  /* ── AlertDialog / ConfirmDialog ── */
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => {
    setAlertMsg(msg); setAlertType(type);
  }, []);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 셀 변경: _uid로 원본 매칭 (CLAUDE.md 14) ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    // 기존 행의 직원 변경 금지 (PK)
    if (key === 'SUSER_ID' && !target._isNew) return;
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── 셀 더블클릭: select 컬럼 일괄 적용 (PB doubleclicked) ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.type !== 'select') return;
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

  /* ── 직원 드롭다운 옵션 + 컬럼 동적 구성 ── */
  const COLUMNS = useMemo(() => {
    const staffOpts = staffList.map(s => ({ value: s.SUSER_ID, label: `${s.SUSER_NM} (${s.SUSER_ID})` }));
    return BASE_COLUMNS.map(c => {
      if (c.key === 'SUSER_ID') return { ...c, options: staffOpts };
      return c;
    });
  }, [staffList]);

  /* ── 행 클릭 ── */
  const handleRowClick = useCallback((row, idx) => {
    setSelectedIdx(idx);
  }, []);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning'); return;
    }
    setLoading(true);
    try {
      const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id };
      const rows = await apiFetch('/api/suser-schedule/list', params);
      if (!rows) return;
      setData((rows || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setSearched(true);
      setSelectedIdx(-1);

      // 직원 목록 로드 (드롭다운 용)
      const staff = await apiFetch('/api/suser/staff-list', params);
      if (staff) setStaffList(staff || []);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, apiFetch, showMsg]);

  /* ── 브랜드/매장 변경 시 자동 재조회 (PB itemchanged) ── */
  const initialLoadRef = useRef(true);
  useEffect(() => {
    if (initialLoadRef.current) { initialLoadRef.current = false; return; }
    if (filters.s_id && filters.shop_id && filters.shop_id !== 'ALL') doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 신규 행 추가 ── */
  const doNew = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning'); return;
    }
    const newRow = {
      SUSER_ID: '',
      SUD_NO: 0,
      SUD_WK_ST: 'T',
      SUD_MONTH_AMT: 0,
      SUD_WEEK_AMT: 0,
      SUD_DAY_AMT: 0,
      SUD_TIME_AMT: 0,
      SUD_TAX_ST: '4',
      LIVE_YN: 'Y',
      MEMO: '',
      _uid: ++uidRef.current,
      _dirty: true,
      _isNew: true,
    };
    setData(prev => [...prev, newRow]);
    setSelectedIdx(data.length);
  }, [data.length, filters, showMsg]);

  /* ── 저장: _dirty 행만 ── */
  const doSave = useCallback(() => {
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning'); return;
    }
    const dirtyRows = data.filter(r => r._dirty);
    if (dirtyRows.length === 0) {
      showMsg('변경된 데이터가 없습니다.', 'warning'); return;
    }
    // 유효성 검사
    for (const r of dirtyRows) {
      if (!r.SUSER_NM || !r.SUSER_NM.trim()) {
        showMsg('직원명이 입력되지 않은 행이 있습니다.', 'warning'); return;
      }
      if (!r.SUD_FM_TM || !r.SUD_FM_TM.trim()) {
        showMsg('출근시간이 입력되지 않은 행이 있습니다.', 'warning'); return;
      }
      if (!r.SUD_TO_TM || !r.SUD_TO_TM.trim()) {
        showMsg('퇴근시간이 입력되지 않은 행이 있습니다.', 'warning'); return;
      }
    }
    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch('/api/suser-schedule/save', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              h_id: filters.h_id,
              s_id: filters.s_id,
              shop_id: filters.shop_id,
              rows: dirtyRows,
            }),
          });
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
  }, [data, filters, apiFetch, showMsg, doSearch]);

  /* ── 삭제: 선택된 행 ── */
  const doDelete = useCallback(() => {
    if (selectedIdx < 0 || selectedIdx >= data.length) {
      showMsg('삭제할 행을 선택하세요.', 'warning'); return;
    }
    const target = data[selectedIdx];

    // 신규 행은 로컬에서 바로 제거
    if (target._isNew) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(prev => Math.min(prev, data.length - 2));
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${target.SUSER_NM || ''}] 순번 ${target.SUD_NO || ''}\n삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch('/api/suser-schedule/delete', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              h_id: filters.h_id,
              s_id: filters.s_id,
              shop_id: filters.shop_id,
              suser_id: target.SUSER_ID,
              sud_no: target.SUD_NO,
            }),
          });
          if (!result) return;
          showMsg('삭제 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedIdx, data, filters, apiFetch, showMsg, doSearch]);

  /* ── 버튼 핸들러 ── */
  const onButton = useCallback((btn) => {
    switch (btn) {
      case 'new':    doNew(); break;
      case 'search': doSearch(); break;
      case 'save':   doSave(); break;
      case 'delete': doDelete(); break;
      case 'close':  onClose?.(); break;
    }
  }, [doNew, doSearch, doSave, doDelete, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={onButton}
      />

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={data}
          onCellChange={handleCellChange}
          onCellDblClick={handleCellDblClick}
          onRowClick={handleRowClick}
          selectedRow={selectedIdx}
          showFooter
          excelName="직원근무스케줄"
          cancelField="LIVE_YN"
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
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
