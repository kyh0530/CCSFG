/**
 * 온라인결제 세부항목 관리 (OnlineCrgCodeCret.jsx)
 * COMMON 테이블(CMNM_ID='B_DLV_CRG_POP_MSG') 등록/수정
 *
 * 온라인입금 결제(POS 결제 시 '온라인' 버튼) 선택 시 나오는 세부항목 목록.
 * 상단 매장 선택에 따라 ALL(전체 매장 공통) 또는 특정 매장 전용으로 등록 가능.
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_online_crg_code_cret';

/* ── 기본값 (cube_shop.sql 신규 설치 시드와 동일) ── */
const DEFAULT_ROWS = [
  { cmn_id: 'CARD',     cmn_nm: '카드',       sort_no: 10 },
  { cmn_id: 'CASH',     cmn_nm: '현금',       sort_no: 20 },
  { cmn_id: 'CASH_RCT', cmn_nm: '현금영수증', sort_no: 30 },
  { cmn_id: 'YOGIYO',   cmn_nm: '요기요',     sort_no: 40 },
  { cmn_id: 'COUPANG',  cmn_nm: '쿠팡이츠',   sort_no: 50 },
  { cmn_id: 'BAEMIN',   cmn_nm: '배달의민족', sort_no: 60 },
  { cmn_id: 'DDANGYO',  cmn_nm: '땡겨요',     sort_no: 70 },
];

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

const COLUMNS = [
  { key: 'cmn_id',  label: 'ID',       width: 120, editable: true },
  { key: 'cmn_nm',  label: '세부항목명', width: 200, editable: true },
  { key: 'live_yn', label: '사용',      width: 50,  align: 'center', type: 'checkbox' },
  { key: 'sort_no', label: '순서',      width: 60,  type: 'num', editable: true, noSum: true },
  { key: 'memo',    label: 'Memo',     width: 220, editable: true },
  { key: 'cret_usrid', label: '등록ID', width: 80 },
  { key: 'cret_dt', label: '등록일',   width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid', label: '수정ID', width: 80 },
  { key: 'mod_dt',  label: '수정일',   width: 130, align: 'center', format: dtFmt },
];

const OnlineCrgCodeCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const uidRef = useRef(0);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [showAll, setShowAll] = useState(true);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [data, setData] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);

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
    doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const withUid = (rows) => (rows || []).map(r => ({
    ...r, _uid: ++uidRef.current,
    _orig_cmn_id: r.cmn_id || '',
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
      const rows = await apiFetchRaw('/api/online-crg-code-cret/list', params, opts);
      setData(withUid(rows));
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 신규 행 ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    setData(prev => [...prev, {
      _uid: ++uidRef.current, _dirty: true,
      h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
      cmn_id: '', cmn_nm: '', live_yn: 'Y',
      sort_no: 0, memo: '',
    }]);
  };

  /* ── 기본값 불러오기 (화면에만 채움 — 저장 버튼을 눌러야 실제 저장됨) ── */
  const doLoadDefaults = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    const existingIds = new Set(data.map(r => (r.cmn_id || '').trim().toUpperCase()));
    const toAdd = DEFAULT_ROWS.filter(d => !existingIds.has(d.cmn_id));
    if (toAdd.length === 0) { showMsg('기본값 항목이 이미 모두 등록되어 있습니다.'); return; }

    setData(prev => [
      ...prev,
      ...toAdd.map(d => ({
        _uid: ++uidRef.current, _dirty: true,
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        cmn_id: d.cmn_id, cmn_nm: d.cmn_nm, live_yn: 'Y',
        sort_no: d.sort_no, memo: '',
      })),
    ]);
    showMsg(`기본값 ${toAdd.length}건을 화면에 불러왔습니다. 저장 버튼을 눌러야 실제 저장됩니다.`, 'success');
  };

  /* ── 삭제 ── */
  const doDelete = () => {
    const filtered = filteredRef.current || [];
    if (selectedIdx < 0 || selectedIdx >= filtered.length) {
      showMsg('삭제할 행을 선택하세요.');
      return;
    }
    const target = filtered[selectedIdx];
    const idVal = (target.cmn_id || '').trim();

    if (!idVal) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${idVal}] ${target.cmn_nm || ''} 항목을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/online-crg-code-cret/delete?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id || 'ALL')}`,
            null,
            { method: 'POST', body: JSON.stringify({ cmn_id: idVal }) },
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

    const noName = dirtyRows.find(r => !(r.cmn_nm || '').trim());
    if (noName) { showMsg('세부항목명이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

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
            `/api/online-crg-code-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(shopId)}`,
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

  /* ── 셀 더블클릭: checkbox 일괄 적용 ── */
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

  useMemo(() => { filteredRef.current = data; }, [data]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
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
        <button type="button" className="toolbar-btn" onClick={doLoadDefaults}>기본값 불러오기</button>
      </PageToolbar>

      <div style={{
        margin: '8px 12px 0', padding: '8px 12px', borderRadius: 6,
        background: '#eff6ff', border: '1px solid #bfdbfe',
        color: '#1e40af', fontSize: 12, lineHeight: 1.5,
      }}>
        ℹ️ 여기서 등록한 세부항목을 POS에서 실제로 수신 받으려면{' '}
        <b>[매장관리 - 매장등록다운로드 설정]</b>에서 <b>온라인결제 수신</b> 설정을 변경해야 합니다.
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid menuId={MENU_ID} gridId="dw_1" columns={COLUMNS}
          data={data}
          onCellChange={handleCellChange}
          onCellDblClick={handleCellDblClick}
          onRowClick={(row, idx) => setSelectedIdx(idx)}
          showFooter
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          excelName="온라인결제세부항목"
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

export default OnlineCrgCodeCret;
