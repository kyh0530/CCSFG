/**
 * 취소/반품 등록 (DelPpsCret.jsx)
 * PB w_del_pps_cret_new 변환
 *
 * 탭1: 취소·반품 원인 (del_pps)       - del_id 자동채번 A+5자리
 * 탭2: 취소·반품 세부분류 (del_pps_minor) - delmr_id 자동채번 A+5자리
 * 공통: 좌측 매장 선택 패널, 다매장 분배
 */
import { useWizardTab } from './screenHelp';
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_del_pps_cret_new';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 취소원인(del_pps) 컬럼 (visible=1 기준) ── */
const PPS_BASE_COLUMNS = [
  { key: 'flag',       label: '분배',    width: 50,  align: 'center', type: 'checkbox' },
  { key: 'del_id',    label: 'ID',      width: 80,  editable: (r) => !!r._new, maxBytes: 10, format: (v, r) => v || (r?._new ? '(자동)' : '') },   // 새 줄만, 비우면 자동 번호
  { key: 'del_st',    label: '사용처',   width: 80,  type: 'select',
    options: [
      { value: '',  label: '' },
      { value: 'M', label: '상품취소' },
      { value: 'O', label: '전체취소' },
      { value: 'R', label: '반품' },
    ], editable: true },
  { key: 'del_nm',    label: '원인 명칭', width: 160, editable: true, maxBytes: 50 },   // 칸 한도 = DEL_PPS varchar 길이
  { key: 'delmr_id',  label: '원인 분류', width: 120, type: 'select', options: [], editable: true },
  { key: 'del_prt_nm', label: '출력 명칭', width: 160, editable: true, maxBytes: 50 },
  { key: 'live_yn',   label: '사용',    width: 50,  align: 'center', type: 'checkbox' },
  { key: 'sort_no',   label: '순서',    width: 60,  type: 'num', editable: true, noSum: true },
  { key: 'memo',      label: 'Memo',    width: 200, editable: true, maxBytes: 200 },
  { key: 'cret_usrid', label: '등록ID', width: 80 },
  { key: 'cret_dt',   label: '등록일시',  width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid', label: '수정ID',  width: 80 },
  { key: 'mod_dt',    label: '수정일시',  width: 130, align: 'center', format: dtFmt },
];

/* ── 세부분류(del_pps_minor) 컬럼 ── */
const MINOR_BASE_COLUMNS = [
  { key: 'flag',      label: '분배',    width: 50,  align: 'center', type: 'checkbox' },
  { key: 'delmr_id', label: 'ID',      width: 80,  editable: (r) => !!r._new, maxBytes: 10, format: (v, r) => v || (r?._new ? '(자동)' : '') },
  { key: 'delmr_nm', label: '취소 분류명', width: 180, editable: true, maxBytes: 50 },
  { key: 'live_yn',  label: '사용',    width: 50,  align: 'center', type: 'checkbox' },
  { key: 'sort_no',  label: '순서',    width: 60,  type: 'num', editable: true, noSum: true },
  { key: 'memo',     label: 'Memo',    width: 200, editable: true, maxBytes: 200 },
  { key: 'cret_usrid', label: '등록ID', width: 80 },
  { key: 'cret_dt',  label: '등록일시', width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid', label: '수정ID', width: 80 },
  { key: 'mod_dt',   label: '수정일시', width: 130, align: 'center', format: dtFmt },
];

/* ── 매장 선택 컬럼 ── */
const SHOP_COLUMNS = [
  { key: 'use_yn',  label: '등록', width: 50, align: 'center', type: 'checkbox' },
  { key: 'shop_nm', label: '매장명', width: 130 },
  { key: 'shop_id', label: '매장ID', width: 70 },
];

const DelPpsCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const ppsUidRef = useRef(0);
  const minorUidRef = useRef(0);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [showAll, setShowAll] = useState(false);  // PB cbx_live 기본값 false(사용만 조회)
  const [tab, setTab] = useState('pps');          // 'pps' | 'minor'
  useWizardTab('m_del_pps_cret', setTab);   // [2026-12-03] 도움말 '시간대·취소원인' → 분류·원인 탭

  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  // 탭1 (del_pps) 상태
  const [ppsData, setPpsData] = useState([]);
  const [ppsSelectedIdx, setPpsSelectedIdx] = useState(-1);
  const ppsFilteredRef = useRef([]);

  // 탭2 (del_pps_minor) 상태
  const [minorData, setMinorData] = useState([]);
  const [minorSelectedIdx, setMinorSelectedIdx] = useState(-1);
  const minorFilteredRef = useRef([]);

  // delmr_id 드롭다운 옵션
  const [minorOptions, setMinorOptions] = useState([]);

  // 좌측 매장 패널
  const [shopData, setShopData] = useState([]);
  const [shopPanelOpen, setShopPanelOpen] = useState(true);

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

  const withPpsUid = (rows) => (rows || []).map(r => ({
    ...r, _uid: ++ppsUidRef.current,
    _orig_del_id: r.del_id || '',
  }));

  const withMinorUid = (rows) => (rows || []).map(r => ({
    ...r, _uid: ++minorUidRef.current,
    _orig_delmr_id: r.delmr_id || '',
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
    const shopParams = { h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id };
    const dddwParams = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' };

    setLoading(true);
    try {
      const opts = { signal: ctrl.signal };
      const [ppsList, minorList, shops, dddw] = await Promise.all([
        apiFetchRaw('/api/del-pps-cret/pps-list', params, opts),
        apiFetchRaw('/api/del-pps-cret/minor-list', params, opts),
        apiFetchRaw('/api/del-pps-cret/shop-sel', shopParams, opts),
        apiFetchRaw('/api/del-pps-cret/minor-dddw', dddwParams, opts),
      ]);

      setPpsData(withPpsUid(ppsList));
      setMinorData(withMinorUid(minorList));
      buildShopPanel(shops);

      // delmr_id 드롭다운 옵션 구성
      const opts2 = (dddw || []).map(d => ({
        value: d.delmr_id || '',
        label: d.delmr_nm || '',
      }));
      setMinorOptions(opts2);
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
    if (tab === 'pps') {
      setPpsData(prev => [...prev, {
        _uid: ++ppsUidRef.current, _dirty: true, _new: true, flag: 'N',
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        del_id: '', del_st: 'M', del_nm: '', del_prt_nm: '', live_yn: 'Y',
        delmr_id: '', sort_no: 0, memo: '',
      }]);
    } else {
      setMinorData(prev => [...prev, {
        _uid: ++minorUidRef.current, _dirty: true, _new: true, flag: 'N',
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        delmr_id: '', delmr_nm: '', live_yn: 'Y',
        sort_no: 0, memo: '',
      }]);
    }
  };

  /* ── 삭제 ── */
  const doDelete = () => {
    if (tab === 'pps') {
      const filtered = ppsFilteredRef.current || [];
      if (ppsSelectedIdx < 0 || ppsSelectedIdx >= filtered.length) {
        showMsg('삭제할 행을 선택하세요.');
        return;
      }
      const target = filtered[ppsSelectedIdx];
      const idVal = (target.del_id || '').trim();

      if (!idVal) {
        setPpsData(prev => prev.filter(r => r._uid !== target._uid));
        setPpsSelectedIdx(-1);
        return;
      }
      setConfirmDlg({
        show: true, type: 'error',
        message: `[${idVal}] ${target.del_nm || ''} 행을 삭제하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(prev => ({ ...prev, show: false }));
          setLoading('삭제 중입니다. 잠시만 기다려주세요...');
          try {
            const result = await apiFetch(
              `/api/del-pps-cret/pps-delete?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id || 'ALL')}`,
              null,
              { method: 'POST', body: JSON.stringify({ del_id: idVal }) },
            );
            if (!result) return;
            showMsg('삭제 완료', 'success');
            setPpsSelectedIdx(-1);
            doSearch();
          } catch (e) { showMsg('삭제 오류: ' + e.message, 'error'); }
          finally { setLoading(false); }
        },
      });
    } else {
      const filtered = minorFilteredRef.current || [];
      if (minorSelectedIdx < 0 || minorSelectedIdx >= filtered.length) {
        showMsg('삭제할 행을 선택하세요.');
        return;
      }
      const target = filtered[minorSelectedIdx];
      const idVal = (target.delmr_id || '').trim();

      if (!idVal) {
        setMinorData(prev => prev.filter(r => r._uid !== target._uid));
        setMinorSelectedIdx(-1);
        return;
      }
      setConfirmDlg({
        show: true, type: 'error',
        message: `[${idVal}] ${target.delmr_nm || ''} 행을 삭제하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(prev => ({ ...prev, show: false }));
          setLoading('삭제 중입니다. 잠시만 기다려주세요...');
          try {
            const result = await apiFetch(
              `/api/del-pps-cret/minor-delete?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id || 'ALL')}`,
              null,
              { method: 'POST', body: JSON.stringify({ delmr_id: idVal }) },
            );
            if (!result) return;
            showMsg('삭제 완료', 'success');
            setMinorSelectedIdx(-1);
            doSearch();
          } catch (e) { showMsg('삭제 오류: ' + e.message, 'error'); }
          finally { setLoading(false); }
        },
      });
    }
  };

  /* ── 저장 ── */
  const doSave = () => {
    if (tab === 'pps') {
      const dirtyRows = ppsData.filter(r => r._dirty);
      if (dirtyRows.length === 0) { showMsg('수정된 데이터가 없습니다.'); return; }
      const noName = dirtyRows.find(r => !(r.del_nm || '').trim());
      if (noName) { showMsg('원인 명칭이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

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
              `/api/del-pps-cret/pps-save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(shopId)}`,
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
    } else {
      const dirtyRows = minorData.filter(r => r._dirty);
      if (dirtyRows.length === 0) { showMsg('수정된 데이터가 없습니다.'); return; }
      const noName = dirtyRows.find(r => !(r.delmr_nm || '').trim());
      if (noName) { showMsg('취소 분류명이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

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
              `/api/del-pps-cret/minor-save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(shopId)}`,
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
    }
  };

  /* ── 분배 ── */
  const doDistribute = () => {
    const isMinor = tab === 'minor';
    const data = isMinor ? minorData : ppsData;
    const flagged = data.filter(r => r.flag === 'Y');
    if (flagged.length === 0) { showMsg('분배할 항목을 선택하세요. (분배 체크박스)'); return; }

    const nameField = isMinor ? 'delmr_nm' : 'del_nm';
    const noName = flagged.find(r => !(r[nameField] || '').trim());
    if (noName) { showMsg('명칭이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

    const targetShops = shopData.filter(r => r.use_yn === 'Y');
    const realShopCount = targetShops.filter(r => r.shop_id !== 'ALL').length;
    if (realShopCount === 0) { showMsg('분배할 매장을 선택하세요.'); return; }

    const apiPath = isMinor ? '/api/del-pps-cret/minor-distribute' : '/api/del-pps-cret/pps-distribute';
    setConfirmDlg({
      show: true,
      message: `분배 선택한 ${flagged.length}건을\n${realShopCount}개 매장에 분배하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('분배 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `${apiPath}?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}`,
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
          if (isMinor) {
            setMinorData(prev => prev.map(r => ({ ...r, flag: 'N' })));
          } else {
            setPpsData(prev => prev.map(r => ({ ...r, flag: 'N' })));
          }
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

  /* ── 탭1 셀 변경 ── */
  const handlePpsCellChange = useCallback((rowIdx, key, value) => {
    const target = ppsFilteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setPpsData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── 탭2 셀 변경 ── */
  const handleMinorCellChange = useCallback((rowIdx, key, value) => {
    const target = minorFilteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setMinorData(prev => prev.map(r =>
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
  const handleCellDblClick = useCallback((row, rowIdx, col, isPps) => {
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    const label = col.label || col.key;
    setConfirmDlg({
      show: true,
      message: `[${label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        if (isPps) {
          const filtered = ppsFilteredRef.current;
          const targetUids = new Set();
          for (let i = rowIdx; i < filtered.length; i++) targetUids.add(filtered[i]._uid);
          setPpsData(prev => prev.map(r =>
            targetUids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r
          ));
        } else {
          const filtered = minorFilteredRef.current;
          const targetUids = new Set();
          for (let i = rowIdx; i < filtered.length; i++) targetUids.add(filtered[i]._uid);
          setMinorData(prev => prev.map(r =>
            targetUids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r
          ));
        }
      },
    });
  }, []);

  /* ── 매장 전체 선택/해제 ── */
  const toggleAllShops = useCallback(() => {
    const allChecked = shopData.every(r => r.use_yn === 'Y');
    setShopData(prev => prev.map(r => ({ ...r, use_yn: allChecked ? 'N' : 'Y' })));
  }, [shopData]);

  /* ── 컬럼: 매장 선택 시 분배 컬럼 제거, delmr_id 옵션 주입 ── */
  const ppsColumns = useMemo(() => {
    let cols = PPS_BASE_COLUMNS.map(c =>
      c.key === 'delmr_id' ? { ...c, options: minorOptions } : c
    );
    if (isShopSelected) cols = cols.filter(c => c.key !== 'flag');
    return cols;
  }, [isShopSelected, minorOptions]);

  const minorColumns = useMemo(() => {
    if (isShopSelected) return MINOR_BASE_COLUMNS.filter(c => c.key !== 'flag');
    return MINOR_BASE_COLUMNS;
  }, [isShopSelected]);

  /* ── filteredRef 동기화 ── */
  useMemo(() => { ppsFilteredRef.current = ppsData; }, [ppsData]);
  useMemo(() => { minorFilteredRef.current = minorData; }, [minorData]);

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

      {/* ── 본문: 좌측 매장 + 우측 탭+그리드 ── */}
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

        {/* ── 우측: 탭 + 그리드 ── */}
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* 탭 버튼 */}
          <div style={{
            display: 'flex', borderBottom: '2px solid #c7d2fe', padding: '4px 4px 0', background: '#f8faff',
          }}>
            {[
              { key: 'pps',   label: '취소, 반품' },
              { key: 'minor', label: '취소, 반품 분류' },
            ].map(t => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                style={{
                  padding: '5px 18px', marginRight: 2, border: '1px solid #c7d2fe',
                  borderBottom: tab === t.key ? '2px solid #fff' : 'none',
                  background: tab === t.key ? '#fff' : '#e0e7ff',
                  fontWeight: tab === t.key ? 700 : 400,
                  color: tab === t.key ? '#1e40af' : '#4b5563',
                  borderRadius: '4px 4px 0 0', cursor: 'pointer', fontSize: 13,
                  position: 'relative', bottom: tab === t.key ? -1 : 0,
                }}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* 그리드 영역 */}
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {tab === 'pps' ? (
              <DataGrid menuId={MENU_ID} gridId="dw_1" columns={ppsColumns}
                data={ppsData}
                onCellChange={handlePpsCellChange}
                onCellDblClick={(row, idx, col) => handleCellDblClick(row, idx, col, true)}
                onRowClick={(row, idx) => setPpsSelectedIdx(idx)}
                showFooter
                emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
                excelName="취소반품원인"
                cancelField="live_yn"
              />
            ) : (
              <DataGrid menuId={MENU_ID} gridId="dw_2" columns={minorColumns}
                data={minorData}
                onCellChange={handleMinorCellChange}
                onCellDblClick={(row, idx, col) => handleCellDblClick(row, idx, col, false)}
                onRowClick={(row, idx) => setMinorSelectedIdx(idx)}
                showFooter
                emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
                excelName="취소반품세부분류"
                cancelField="live_yn"
              />
            )}
          </div>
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

export default DelPpsCret;
