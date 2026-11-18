import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import ClearableInput from './ClearableInput';
import './page-common.css';

/**
 * CcUserCretRtv – CC 사용자 등록
 * PB: w_cc_user_cret
 * 메뉴 ID: m_env_cret
 *
 * [변경] DataGrid 컴포넌트를 사용하여 좌측 그리드 렌더링
 *   - 정렬, 컬럼 리사이즈, 우클릭 메뉴(엑셀/리포트 저장/초기화), 컬럼 숨김
 *   - 편집은 우측 DetailPanel에서만 수행
 */

const MENU_ID = 'm_env_cret';

/* ── 권한코드 매핑 ── */
const CCU_ST_MAP = {
  A: '관리자', P: '협력사', H: '본사', B: '브랜드',
  R: '지사', S: '매장', U: '업로드전용', V: '슈퍼바이저',
};
const CCU_ST_OPTIONS = Object.entries(CCU_ST_MAP).map(([v, l]) => ({ value: v, label: l }));

/* ── 상품등록 유형(ccu_rtv_st) ──
 *   좌측 메뉴의 "상품 등록"(외식형) / "유통형 상품 등록" 중 무엇을 보여줄지 결정.
 *   빈값이면 종전대로 브랜드 업종을 따른다.
 */
const CCU_RTV_ST_MAP = { F: '외식형', R: '유통형', A: '전체' };
const CCU_RTV_ST_OPTIONS = [
  { value: '',  label: '브랜드 업종 따름' },
  { value: 'F', label: '외식형 (상품 등록)' },
  { value: 'R', label: '유통형 (유통형 상품 등록)' },
  { value: 'A', label: '전체 (둘 다 사용)' },
];

/* ── 권한별 라디오필터 ── */
const CCU_ST_FILTERS = [
  { value: 'ALL', label: '전체' },
  { value: 'P', label: '협력사' },
  { value: 'H', label: '본사' },
  { value: 'B', label: '브랜드' },
  { value: 'R', label: '지사' },
  { value: 'S', label: '매장' },
  { value: 'U', label: '업로드' },
  { value: 'V', label: '슈퍼바이저' },
];

/* ── 유틸 ── */
const fmtDt = (v) => {
  if (!v) return '';
  try { return v.replace('T', ' ').substring(0, 19); } catch { return v; }
};
const fmtYN = (v) => v === 'Y' ? '✓' : '';
const fmtSt = (v) => CCU_ST_MAP[v] || v || '';
const fmtRtvSt = (v) => CCU_RTV_ST_MAP[v] || '';

/* ── DataGrid 컬럼 정의 ──
 *   DataGrid는 읽기전용 표시 → format 함수로 값 변환
 *   편집은 우측 DetailPanel에서 수행
 */
const LIST_COLS = [
  { key: '_status_mark', label: ' ',           width: 28,  align: 'center', format: (v) => v || '' },
  { key: 'h_id',         label: '본사ID',      width: 65 },
  { key: 'ccu_id',       label: '사용자 ID',   width: 90 },
  { key: 'ccu_nm',       label: '사용자 명',   width: 100 },
  { key: 'live_yn',      label: '사용',        width: 45,  align: 'center', format: fmtYN },
  { key: 'ccu_st',       label: '권한',        width: 80,  format: fmtSt },
  { key: 'ccu_rtv_st',   label: '상품등록유형', width: 75,  align: 'center', format: fmtRtvSt },
  { key: 'sct_id',       label: '화면보안',    width: 60 },
  { key: 'dpt_id',       label: '부서',        width: 75 },
  { key: 'ccu_bbs_write_yn', label: '글쓰기',  width: 45,  align: 'center', format: fmtYN },
  { key: 'dpte_admin_yn',    label: '기안관리', width: 55,  align: 'center', format: fmtYN },
  { key: 'suw_admin_yn',     label: '근태관리', width: 55,  align: 'center', format: fmtYN },
  { key: 'epse_admin_yn',    label: '입출금',   width: 55,  align: 'center', format: fmtYN },
  { key: 'ccu_so_odr_yn',    label: '모바일발주', width: 65, align: 'center', format: fmtYN },
  { key: 'stock_admin_yn',   label: '재고관리', width: 55,  align: 'center', format: fmtYN },
  { key: 'shop_asset_yn',    label: '매장시설', width: 55,  align: 'center', format: fmtYN },
  { key: 'ccu_mobile_rtv_yn',label: '모바일조회', width: 65, align: 'center', format: fmtYN },
  { key: 'file_save_yn',     label: '파일 저장', width: 60, align: 'center', format: fmtYN },   // PB d_cc_user_cret_list
  { key: 's_id',         label: '브랜드ID',    width: 65 },
  { key: 'shop_id',      label: '매장ID',      width: 65 },
  { key: 'b_id',         label: '지사ID',      width: 65 },
  { key: 'ccu_pw',       label: '사용자 PW',   width: 100, format: (v) => v ? '••••••' : '' },
  { key: 'p_id',         label: '파트너ID',    width: 65 },
  { key: 'shop_st',      label: '매장유형',    width: 60,  align: 'center', format: (v) => v === 'Y' ? '매장' : v === 'N' ? '브랜드' : '' },
  { key: 'ccu_cf_yn',    label: '검증',        width: 45,  align: 'center', format: (v) => v === 'Y' ? '검증' : '미검' },
  { key: 'ccu_in_version',label: '접속버젼',   width: 80 },
  { key: 'ccu_in_dt',    label: '접속일시',    width: 130, format: fmtDt },
  { key: 'ccu_in_pc',    label: '접속 PC',     width: 120 },
  { key: 'ccu_in_cnt',   label: '접속횟수',    width: 60,  type: 'num' },
  { key: 'ccu_app_in_cnt',label: '모바일접속',  width: 65,  type: 'num' },
  { key: 'ccu_fix_mac_ads',label: 'Mac Address', width: 140 },
  { key: 'memo',         label: 'Memo',        width: 150 },
  { key: 'info',         label: 'Info',        width: 120 },
  { key: 'sort_no',      label: '순위',        width: 50,  type: 'num' },
  { key: 'cret_usrid',   label: '등록ID',      width: 80 },
  { key: 'cret_dt',      label: '등록일자',    width: 130, format: fmtDt },
  { key: 'mod_usrid',    label: '수정ID',      width: 80 },
  { key: 'mod_dt',       label: '수정일자',    width: 130, format: fmtDt },
  { key: 'h_nm',         label: 'H Nm',        width: 80 },
  { key: 's_nm',         label: 'S Nm',        width: 80 },
  { key: 'shop_nm',      label: 'Shop Nm',     width: 90 },
];


/* =========================================================================
 *  메인 컴포넌트
 * ========================================================================= */
const CcUserCretRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 필터 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || '',
  });
  const [ccuStFilter, setCcuStFilter] = useState('ALL');
  const [showAll, setShowAll] = useState(true);
  const [searchId, setSearchId] = useState('');
  const [searchNm, setSearchNm] = useState('');
  const [searchSct, setSearchSct] = useState('');
  const [searchDptId, setSearchDptId] = useState('');
  const [fileSaveFilter, setFileSaveFilter] = useState('ALL');   // [2026-11-18 PB 대조] PB '파일저장 조회' rb_9~11 (전체/사용/사용안함 = file_save_yn)

  /* ── 데이터 상태 ── */
  const [rawData, setRawData] = useState([]);
  const [modifiedRows, setModifiedRows] = useState({});
  const [newRows, setNewRows] = useState([]);
  const [deletedIds, setDeletedIds] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(null);
  const [loading, setLoading] = useState(false);

  /* ── 드롭다운 옵션 ── */
  const [dptList, setDptList] = useState([]);
  const [sctList, setSctList] = useState([]);
  const [traderList, setTraderList] = useState([]);
  const [selTrader, setSelTrader] = useState('');
  const [traderSearch, setTraderSearch] = useState('');


  /* ────────────────── 드롭다운 로드 (부서/화면보안/업체 병렬)
   *   useAbort()의 apiFetch는 호출마다 이전 요청을 abort하므로
   *   3개 useEffect로 분리하면 마지막 호출만 생존 → sctList가 빈 채로 남음.
   *   apiFetchRaw + 공유 AbortController로 묶어서 함께 로드한다.
   * ────────────────── */
  const dropdownCtrlRef = useRef(null);
  useEffect(() => () => dropdownCtrlRef.current?.abort(), []);

  useEffect(() => {
    const h = filters.h_id || user?.h_id || '';
    const s = filters.s_id || user?.s_id || 'ALL';
    if (!h) return;

    dropdownCtrlRef.current?.abort();
    const ctrl = new AbortController();
    dropdownCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    (async () => {
      try {
        const [dpts, scts, trds] = await Promise.all([
          apiFetchRaw('/api/shop-mng/departments', { h_id: h }, opts),
          apiFetchRaw('/api/shop-mng/sct-list',    { h_id: h, s_id: s }, opts),
          apiFetchRaw('/api/shop-mng/traders',     { h_id: h, s_id: s }, opts),
        ]);
        setDptList(Array.isArray(dpts) ? dpts : []);
        setSctList(Array.isArray(scts) ? scts : []);
        setTraderList(Array.isArray(trds) ? trds : []);
      } catch (e) {
        if (e.name !== 'AbortError') console.error('드롭다운 로드 오류:', e);
      }
    })();
  }, [filters.h_id, filters.s_id, user?.h_id, user?.s_id]);


  /* ────────────────── 조회 ────────────────── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.'); return; }

    setLoading(true);
    try {
      const result = await apiFetch('/api/shop-mng/cc-user/list', {
        h_id,
        s_id: filters.s_id || '',
        b_id: filters.b_id || '',
        shop_id: filters.shop_id || 'ALL',
        ccu_st: ccuStFilter,
        live_yn: showAll ? 'Y' : 'N',
        p_id: user?.p_id || '',
      });
      if (!result) return; // aborted
      setRawData(Array.isArray(result) ? result : []);
      setModifiedRows({});
      setNewRows([]);
      setDeletedIds([]);
      setSelectedIdx(null);
    } catch (e) {
      showMsg('조회 오류: ' + e.message);
      setRawData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, ccuStFilter, showAll, user, apiFetch]);


  /* ────────────────── 프론트엔드 필터 + 상태 마크 병합 ────────────────── */
  const displayData = useMemo(() => {
    const all = [...rawData, ...newRows].filter(r => !deletedIds.includes(r.ccu_id));

    const merged = all.map(r => {
      const mod = modifiedRows[r.ccu_id];
      const row = mod ? { ...r, ...mod } : { ...r };
      // DataGrid 표시용 상태 마크
      if (r._status === 'new') row._status_mark = '+';
      else if (mod) row._status_mark = '*';
      else row._status_mark = '';
      return row;
    });

    return merged.filter(r => {
      if (searchId && !(r.ccu_id || '').toUpperCase().includes(searchId.toUpperCase())) return false;
      if (searchNm && !(r.ccu_nm || '').toUpperCase().includes(searchNm.toUpperCase())) return false;
      if (searchSct && !(r.sct_id || '').toUpperCase().includes(searchSct.toUpperCase())) return false;
      if (searchDptId && r.dpt_id !== searchDptId) return false;
      if (fileSaveFilter !== 'ALL' && ((r.file_save_yn || 'Y') === 'N' ? 'N' : 'Y') !== fileSaveFilter) return false;   // PB: file_save_yn = 'Y' / 'N'
      return true;
    });
  }, [rawData, newRows, deletedIds, modifiedRows, searchId, searchNm, searchSct, searchDptId, fileSaveFilter]);


  /* ────────────────── displayData를 ref로 동기화 (handleCellChange 안정화) ────────────────── */
  const displayDataRef = useRef(displayData);
  displayDataRef.current = displayData;

  /* ────────────────── 셀 변경 (DetailPanel에서 호출) ──────────────────
   * 인자 형태:
   *  - (colKey, value)           : 단일 필드 수정
   *  - ({ k1: v1, k2: v2, ... }) : 여러 필드 한 번에 수정 (캐스케이드 클리어용)
   */
  const handleCellChange = useCallback((colKeyOrPatch, value) => {
    if (selectedIdx === null) return;
    const row = displayDataRef.current[selectedIdx];
    if (!row) return;
    const ccu_id = row.ccu_id;
    const patch = (colKeyOrPatch && typeof colKeyOrPatch === 'object')
      ? colKeyOrPatch
      : { [colKeyOrPatch]: value };

    if (row._status === 'new') {
      setNewRows(prev => prev.map(r => r.ccu_id === ccu_id ? { ...r, ...patch } : r));
    } else {
      setModifiedRows(prev => ({
        ...prev,
        [ccu_id]: { ...(prev[ccu_id] || {}), ...patch },
      }));
    }
  }, [selectedIdx]);


  /* ────────────────── 신규 ────────────────── */
  const doNew = useCallback(() => {
    const h = filters.h_id || user?.h_id || '';
    if (!h) { showMsg('본사를 선택하세요.'); return; }

    const newRow = {
      _status: 'new',
      ccu_id: '', ccu_pw: '', ccu_nm: '', ccu_st: '',
      h_id: h, s_id: filters.s_id || '', b_id: filters.b_id || '',
      shop_id: filters.shop_id || '', p_id: user?.p_id || '',
      live_yn: 'Y', ccu_cf_yn: 'N', shop_st: 'Y',
      ccu_rtv_st: '',
      sct_id: '', dpt_id: '', trd_id: '',
      memo: '', info: '', sort_no: 0,
      dpte_admin_yn: 'N', suw_admin_yn: 'N', epse_admin_yn: 'N',
      sorder_admin_yn: 'N', ppcard_admin_yn: 'N', shop_admin_yn: 'N',
      ccu_so_odr_yn: 'N', ccu_so_rcv_yn: 'N',
      stock_admin_yn: 'N', shop_asset_yn: 'N',
      ccu_bbs_write_yn: 'N', ccu_mobile_rtv_yn: 'Y',
      ccu_storeaudit_yn: 'N', ccu_goods_cret_yn: 'N', ccu_stable_rtv_yn: 'N', file_save_yn: 'Y',
    };
    setNewRows(prev => [...prev, newRow]);
    setTimeout(() => setSelectedIdx(displayData.length), 50);
  }, [filters, user, displayData.length]);


  /* ────────────────── ID 검증 (PB: b_cf_yn) ────────────────── */
  const checkId = useCallback(async () => {
    if (selectedIdx === null) return;
    const row = displayData[selectedIdx];
    if (!row || row._status !== 'new') return;
    const ccu_id = (row.ccu_id || '').trim();
    if (!ccu_id) { showMsg('사용자 ID를 입력하세요.'); return; }

    try {
      const data = await apiFetch('/api/shop-mng/cc-user/check-id', { ccu_id });
      if (!data) return; // aborted
      if (data.available) {
        setNewRows(prev => prev.map(r =>
          r.ccu_id === ccu_id ? { ...r, ccu_cf_yn: 'Y' } : r
        ));
        showMsg(`"${ccu_id}" 사용 가능합니다.`);
      } else {
        showMsg(`"${ccu_id}" ID는 이미 사용중입니다. 다른 ID를 입력하십시오!`);
      }
    } catch (e) {
      showMsg('ID 확인 오류: ' + e.message);
    }
  }, [displayData, selectedIdx, apiFetch]);


  /* ────────────────── 선택된 행 상세 (상단에 선언 – 이후 useEffect에서 사용) ────────────────── */
  const selRowData = selectedIdx !== null ? displayData[selectedIdx] : null;

  /* ────────────────── 우측 상세 패널 – 소속 드롭다운 (브랜드/지사/매장) ────────────────── */
  const [brandOpts, setBrandOpts]   = useState([]);
  const [branchOpts, setBranchOpts] = useState([]);
  const [shopOpts, setShopOpts]     = useState([]);

  // 드롭다운 로드 전용 AbortController (useAbort의 apiFetch가 다른 호출을 abort하지 않도록 분리)
  const detailCtrlRef = useRef(null);
  useEffect(() => () => detailCtrlRef.current?.abort(), []);

  const selH = selRowData?.h_id || '';
  const selS = selRowData?.s_id || '';
  const selB = selRowData?.b_id || '';
  const userPid = user?.p_id || '';

  useEffect(() => {
    if (!selH) {
      setBrandOpts([]); setBranchOpts([]); setShopOpts([]);
      return;
    }

    detailCtrlRef.current?.abort();
    const ctrl = new AbortController();
    detailCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    (async () => {
      try {
        const [brands, branches, shops] = await Promise.all([
          apiFetchRaw('/api/business/subsidiaries', { h_id: selH, p_id: userPid }, opts),
          selS ? apiFetchRaw('/api/business/branches', { h_id: selH, s_id: selS }, opts) : Promise.resolve([]),
          selS ? apiFetchRaw('/api/business/shops',    { h_id: selH, s_id: selS, b_id: selB || '' }, opts) : Promise.resolve([]),
        ]);
        setBrandOpts(Array.isArray(brands) ? brands : []);
        setBranchOpts(Array.isArray(branches) ? branches : []);
        setShopOpts(Array.isArray(shops) ? shops : []);
      } catch (e) {
        if (e.name !== 'AbortError') console.error('소속 드롭다운 로드 오류:', e);
      }
    })();
  }, [selH, selS, selB, userPid]);


  /* ────────────────── 저장 ────────────────── */
  const doSave = useCallback(async () => {
    const saveRows = [];

    for (const r of newRows) {
      if (!r.ccu_id?.trim()) { showMsg('사용자 ID를 입력하세요.'); return; }
      if (r.ccu_cf_yn !== 'Y') { showMsg(`"${r.ccu_id}" 사용자 ID를 검증하세요.`); return; }
      if (!r.ccu_st) { showMsg(`"${r.ccu_id}" 사용자 권한을 입력하세요.`); return; }
      if (!r.ccu_pw?.trim()) { showMsg(`"${r.ccu_id}" 사용자 Password를 입력하세요.`); return; }
      saveRows.push({ ...r, _status: 'new' });
    }

    for (const [ccu_id, changes] of Object.entries(modifiedRows)) {
      const orig = rawData.find(r => r.ccu_id === ccu_id);
      if (orig) saveRows.push({ ...orig, ...changes, _status: 'modified' });
    }

    for (const ccu_id of deletedIds) {
      saveRows.push({ ccu_id, _status: 'deleted' });
    }

    if (saveRows.length === 0) { showMsg('변경된 데이터가 없습니다.'); return; }

    setConfirmDlg({
      show: true,
      message: `${saveRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch('/api/shop-mng/cc-user/save', null, {
            method: 'POST',
            body: JSON.stringify({ rows: saveRows }),
          });
          if (!result) return; // aborted
          showMsg(`${result.saved}건 저장되었습니다.`);
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message);
        } finally {
          setLoading(false);
        }
      },
    });
  }, [newRows, modifiedRows, deletedIds, rawData, doSearch, apiFetch]);


  /* ────────────────── 삭제 ────────────────── */
  const doDelete = useCallback(() => {
    if (selectedIdx === null || selectedIdx < 0) { showMsg('삭제할 행을 선택하세요.'); return; }
    const row = displayData[selectedIdx];
    if (!row) return;

    if (row._status === 'new') {
      setNewRows(prev => prev.filter(r => r !== row));
      setSelectedIdx(null);
    } else {
      setConfirmDlg({
        show: true,
        message: `"${row.ccu_id}" 사용자를 삭제하시겠습니까?`,
        onOk: () => {
          setConfirmDlg(prev => ({ ...prev, show: false }));
          setDeletedIds(prev => [...prev, row.ccu_id]);
          setSelectedIdx(null);
        },
      });
    }
  }, [selectedIdx, displayData]);


  /* ────────────────── 업체 등록 (PB: cb_1) ────────────────── */
  const handleTraderRegister = useCallback(() => {
    if (selectedIdx === null) { showMsg('사용자를 선택하세요.'); return; }
    if (!selTrader) { showMsg('업체를 선택하세요.'); return; }
    const trader = traderList.find(t => t.trd_id === selTrader);
    if (!trader) return;
    handleCellChange('trd_id', trader.trd_id);
    handleCellChange('info', trader.trd_nm);
  }, [selectedIdx, selTrader, traderList, handleCellChange]);


  /* ────────────────── DataGrid 행 클릭 ────────────────── */
  const handleRowClick = useCallback((row, idx) => {
    setSelectedIdx(idx);
  }, []);


  /* ────────────────── 상태 요약 텍스트 (extraContextMenus 활용) ────────────────── */
  const statusSummary = useMemo(() => {
    const parts = [`총 ${displayData.length}건`];
    if (newRows.length > 0) parts.push(`신규 ${newRows.length}건`);
    if (Object.keys(modifiedRows).length > 0) parts.push(`수정 ${Object.keys(modifiedRows).length}건`);
    if (deletedIds.length > 0) parts.push(`삭제 ${deletedIds.length}건`);
    return parts.join(' / ');
  }, [displayData.length, newRows.length, modifiedRows, deletedIds.length]);


  /* ═══════════════════ 렌더링 ═══════════════════ */
  return (
    <div className="page-container cc-user-cret" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>

      {/* ── 1. PageToolbar ── */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={(f) => { setFilters(f); setRawData([]); setNewRows([]); }}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={(action) => {
          switch (action) {
            case 'new': doNew(); break;
            case 'search': doSearch(); break;
            case 'delete': doDelete(); break;
            case 'save': doSave(); break;
            case 'close': onClose?.(); break;
          }
        }}
      />

      {/* ── 2. 필터 영역 ── */}
      <div style={{
        display: 'flex', gap: 6, alignItems: 'center', padding: '4px 8px',
        background: '#f8f9fb', borderBottom: '1px solid #e5e7eb', flexWrap: 'wrap',
      }}>
        <ClearableInput
          placeholder="사용자 ID 검색" className="placeholder-faint"
          value={searchId} onChange={e => setSearchId(e.target.value)} onClear={() => setSearchId('')}
          style={{
            width: 120, height: 26, border: '1px solid #d1d5db', borderRadius: 3,
            padding: '0 6px', fontSize: 11, background: '#eef5ff', textTransform: 'uppercase',
          }}
        />
        <ClearableInput
          placeholder="사용자명 검색" className="placeholder-faint"
          value={searchNm} onChange={e => setSearchNm(e.target.value)} onClear={() => setSearchNm('')}
          style={{
            width: 120, height: 26, border: '1px solid #d1d5db', borderRadius: 3,
            padding: '0 6px', fontSize: 11, background: '#eef5ff',
          }}
        />
        <ClearableInput
          placeholder="화면보안 검색" className="placeholder-faint"
          value={searchSct} onChange={e => setSearchSct(e.target.value)} onClear={() => setSearchSct('')}
          style={{
            width: 120, height: 26, border: '1px solid #d1d5db', borderRadius: 3,
            padding: '0 6px', fontSize: 11, background: '#eef5ff', textTransform: 'uppercase',
          }}
        />
        <select
          value={searchDptId} onChange={e => setSearchDptId(e.target.value)}
          style={{ height: 26, border: '1px solid #d1d5db', borderRadius: 3, fontSize: 11, padding: '0 4px' }}
        >
          <option value="">부서 전체</option>
          {dptList.map(d => <option key={d.dpt_id} value={d.dpt_id}>{d.dpt_nm}</option>)}
        </select>

        <label style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 11, fontWeight: 600, color: '#374151', marginLeft: 8 }}>
          <input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} />
          전체 조회
        </label>
      </div>

      {/* ── 3. 권한별 라디오 (gap 넓힘) ── */}
      <div style={{
        display: 'flex', gap: 14, padding: '4px 8px', alignItems: 'center',
        border: '2px ridge #c0c0c0', margin: '2px 4px', background: '#fff', borderRadius: 3,
      }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: '#1d4ed8', marginRight: 2 }}>권한별 조회</span>
        {CCU_ST_FILTERS.map(f => (
          <label key={f.value} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
            <input
              type="radio" name="ccu_st_filter"
              checked={ccuStFilter === f.value}
              onChange={() => setCcuStFilter(f.value)}
              style={{ margin: 0 }}
            />
            {f.label}
          </label>
        ))}

        {/* PB gb_2 '파일저장 조회' — 전체 / 사용 / 사용안함 (파일 저장 권한으로 거르기) */}
        <span style={{ fontSize: 11, fontWeight: 700, color: '#1d4ed8', marginLeft: 10, marginRight: 2 }}>파일저장 조회</span>
        {[['ALL', '전체'], ['Y', '사용'], ['N', '사용안함']].map(([v, lb]) => (
          <label key={v} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
            <input type="radio" name="file_save_filter" checked={fileSaveFilter === v} onChange={() => setFileSaveFilter(v)} style={{ margin: 0 }} />
            {lb}
          </label>
        ))}

        {/* 업체 검색 영역 (PB: dw_trd_ts + cb_1) */}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 4, alignItems: 'center', border: '1px solid #d1d5db', borderRadius: 3, padding: '2px 6px', background: '#fafafa' }}>
          <ClearableInput
            placeholder="업체 검색" className="placeholder-faint"
            value={traderSearch}
            onChange={e => setTraderSearch(e.target.value)}
            onClear={() => setTraderSearch('')}
            style={{ width: 80, height: 24, border: '1px solid #e5e7eb', borderRadius: 2, fontSize: 11, padding: '0 4px' }}
          />
          <select
            value={selTrader}
            onChange={e => setSelTrader(e.target.value)}
            style={{ height: 24, border: '1px solid #e5e7eb', borderRadius: 2, fontSize: 11, maxWidth: 160, padding: '0 4px' }}
          >
            <option value="">업체 선택</option>
            {traderList
              .filter(t => !traderSearch || (t.trd_nm || '').includes(traderSearch))
              .map(t => <option key={t.trd_id} value={t.trd_id}>{t.trd_nm} ({t.trd_id})</option>)
            }
          </select>
          <button
            onClick={handleTraderRegister}
            style={{
              height: 24, padding: '0 10px', border: '1px solid #6b7280', borderRadius: 3,
              fontSize: 11, fontWeight: 700, background: '#f3f4f6', cursor: 'pointer',
            }}
          >업체 등록</button>
        </div>
      </div>

      {/* ── 상태 요약 ── */}
      <div style={{ padding: '2px 8px', fontSize: 11, color: '#6b7280', background: '#fafbfc', borderBottom: '1px solid #e5e7eb' }}>
        {statusSummary}
      </div>

      {/* ── 4. 메인 영역: 좌측 DataGrid + 우측 상세 ── */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', margin: '0 4px 4px' }}>

        {/* ── 좌측: DataGrid (축소) ── */}
        <div style={{ width: '35%', minWidth: 280, overflow: 'hidden', flexShrink: 0 }}>
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_1"
            columns={LIST_COLS}
            data={displayData}
            loading={loading}
            emptyMessage="조회 버튼을 눌러 데이터를 조회하세요."
            excelName="CC사용자등록"
            sheetName="CC사용자"
            cancelField="live_yn"
            showFooter={false}
            onRowClick={handleRowClick}
          />
        </div>

        {/* ── 우측: 상세 패널 (PB: dw_2) — 2컬럼 확장 ── */}
        <div style={{ flex: 1, overflow: 'auto', padding: '8px 10px', background: '#fff', borderLeft: '1px solid #e5e7eb' }}>
          {selRowData ? (
            <DetailPanel
              row={selRowData}
              dptList={dptList}
              sctList={sctList}
              ccuStOptions={CCU_ST_OPTIONS}
              brandOpts={brandOpts}
              branchOpts={branchOpts}
              shopOpts={shopOpts}
              isNew={selRowData._status === 'new'}
              onChange={handleCellChange}
              onCheckId={checkId}
            />
          ) : (
            <div style={{ textAlign: 'center', color: '#9ca3af', marginTop: 60, fontSize: 12 }}>
              좌측에서 사용자를 선택하세요
            </div>
          )}
        </div>
      </div>
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};


/* ═══════════════════════════════════════════════════════
 *  우측 상세 패널 (PB: dw_2 = d_cc_user_cret_dtl)
 * ═══════════════════════════════════════════════════════ */
/* ── DetailPanel 공용 스타일·서브컴포넌트 (렌더링 바깥 정의 → 안정적 참조) ── */
const _inp = { width: '100%', height: 24, border: '1px solid #d1d5db', borderRadius: 2, fontSize: 11, padding: '0 6px' };
const _inpRo = { ..._inp, background: '#f3f4f6', color: '#6b7280' };
const _sel = { ..._inp, padding: '0 2px' };

const Field = ({ label, children, bg }) => (
  <div style={{ display: 'flex', alignItems: 'center', marginBottom: 3, minHeight: 28 }}>
    <div style={{ width: 90, fontSize: 11, fontWeight: 600, color: '#374151', flexShrink: 0, background: bg || '#f0f5ff', padding: '3px 6px', borderRadius: 2 }}>
      {label}
    </div>
    <div style={{ flex: 1, marginLeft: 4 }}>{children}</div>
  </div>
);

const DetailPanel = ({ row, dptList, sctList, ccuStOptions, brandOpts, branchOpts, shopOpts, isNew, onChange, onCheckId }) => {
  if (!row) return null;

  const inp = _inp;
  const inpRo = _inpRo;
  const sel = _sel;

  // 캐스케이드 변경 핸들러 (브랜드 → 지사·매장 초기화, 지사 → 매장 초기화)
  const handleBrandChange = (newSid) => {
    const b = (brandOpts || []).find(x => x.s_id === newSid);
    onChange({
      s_id: newSid,
      s_nm: b?.label || '',
      b_id: '',
      b_nm: '',
      shop_id: '',
      shop_nm: '',
    });
  };
  const handleBranchChange = (newBid) => {
    const br = (branchOpts || []).find(x => x.value === newBid);
    onChange({
      b_id: newBid,
      b_nm: br?.label || '',
      shop_id: '',
      shop_nm: '',
    });
  };
  const handleShopChange = (newShopId) => {
    const sh = (shopOpts || []).find(x => x.value === newShopId);
    onChange({
      shop_id: newShopId,
      shop_nm: sh?.label || '',
    });
  };

  return (
    <div style={{ fontSize: 11, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
      {/* ── 좌 상단: 기본 정보 ── */}
      <div style={{ background: '#fff', border: '1px solid #d1d5db', borderRadius: 4, padding: 8 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#1d4ed8', marginBottom: 6, borderBottom: '1px solid #e5e7eb', paddingBottom: 3 }}>기본 정보</div>

        <Field label="사용자 ID">
          <div style={{ display: 'flex', gap: 4 }}>
            <input
              style={isNew ? inp : inpRo} readOnly={!isNew}
              value={row.ccu_id || ''} onChange={e => onChange('ccu_id', e.target.value.toUpperCase())}
            />
            {isNew && (
              <button type="button" onClick={onCheckId} style={{
                height: 24, padding: '0 8px', border: '1px solid #dc2626', borderRadius: 3,
                fontSize: 10, fontWeight: 700, color: '#dc2626', background: '#fef2f2', cursor: 'pointer', flexShrink: 0,
              }}>검증</button>
            )}
          </div>
        </Field>

        <Field label="검증">{row.ccu_cf_yn === 'Y' ? <span style={{ color: '#16a34a', fontWeight: 700 }}>✓ 검증</span> : <span style={{ color: '#dc2626' }}>미검</span>}</Field>
        <Field label="사용자 명"><input style={inp} value={row.ccu_nm || ''} onChange={e => onChange('ccu_nm', e.target.value)} /></Field>
        <Field label="비밀번호">
          <input
            style={inp} type="password"
            value={row.ccu_pw || ''} onChange={e => onChange('ccu_pw', e.target.value)}
            onFocus={e => { e.target.type = 'text'; }}
            onBlur={e => { e.target.type = 'password'; }}
          />
        </Field>
        <Field label="권한">
          <select style={sel} value={row.ccu_st || ''} onChange={e => onChange('ccu_st', e.target.value)}>
            <option value="">선택</option>
            {ccuStOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        <Field label="상품등록 유형">
          <select style={sel} value={row.ccu_rtv_st || ''} onChange={e => onChange('ccu_rtv_st', e.target.value)}>
            {CCU_RTV_ST_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        <div style={{ fontSize: 10, color: '#9a3412', marginLeft: 2, marginTop: -2, marginBottom: 4, lineHeight: 1.3 }}>
          ※ 이 사용자에게 보일 상품등록 화면을 지정합니다. 비워두면 소속 브랜드의 업종(외식/유통)을 따릅니다.
        </div>
        <Field label="사용">
          <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={(row.live_yn || 'Y') === 'Y'} onChange={e => onChange('live_yn', e.target.checked ? 'Y' : 'N')} />
            {(row.live_yn || 'Y') === 'Y' ? '사용' : '미사용'}
          </label>
        </Field>
      </div>

      {/* ── 우 상단: 소속 정보 ── */}
      <div style={{ background: '#f0fdf4', border: '1px solid #d1d5db', borderRadius: 4, padding: 8 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#16a34a', marginBottom: 6, borderBottom: '1px solid #e5e7eb', paddingBottom: 3 }}>소속 정보</div>
        <Field label="본사" bg="#e8f5e9"><input style={inpRo} readOnly value={`${row.h_id || ''} ${row.h_nm || ''}`} /></Field>
        <Field label="브랜드" bg="#e8f5e9">
          <select style={sel} value={row.s_id || ''} onChange={e => handleBrandChange(e.target.value)}>
            <option value="">선택</option>
            {(brandOpts || []).map(b => (
              <option key={b.s_id} value={b.s_id}>{b.s_id} {b.label}</option>
            ))}
          </select>
        </Field>
        <Field label="지사" bg="#e8f5e9">
          <select style={sel} value={row.b_id || ''} onChange={e => handleBranchChange(e.target.value)} disabled={!row.s_id}>
            <option value="">전체</option>
            {(branchOpts || []).map(b => (
              <option key={b.value} value={b.value}>{b.value} {b.label}</option>
            ))}
          </select>
        </Field>
        <Field label="매장" bg="#e8f5e9">
          <select style={sel} value={row.shop_id || ''} onChange={e => handleShopChange(e.target.value)} disabled={!row.s_id}>
            <option value="">선택</option>
            {(shopOpts || []).map(s => (
              <option key={s.value} value={s.value}>{s.value} {s.label}</option>
            ))}
          </select>
        </Field>
        <Field label="파트너 ID" bg="#e8f5e9"><input style={inp} value={row.p_id || ''} onChange={e => onChange('p_id', e.target.value)} /></Field>
        <Field label="화면보안" bg="#e8f5e9">
          <select style={sel} value={row.sct_id || ''} onChange={e => onChange('sct_id', e.target.value)}>
            <option value="">선택</option>
            {sctList.map(s => <option key={s.sct_id} value={s.sct_id}>{s.sct_nm}</option>)}
          </select>
        </Field>
        <Field label="부서" bg="#e8f5e9">
          <select style={sel} value={row.dpt_id || ''} onChange={e => onChange('dpt_id', e.target.value)}>
            <option value="">선택</option>
            {dptList.map(d => <option key={d.dpt_id} value={d.dpt_id}>{d.dpt_nm}</option>)}
          </select>
        </Field>
        <Field label="매장유형" bg="#e8f5e9">
          <select style={sel} value={row.shop_st || 'Y'} onChange={e => onChange('shop_st', e.target.value)}>
            <option value="Y">매장</option>
            <option value="N">브랜드</option>
          </select>
        </Field>
      </div>

      {/* ── 좌 하단: 권한 설정 (PB: d_cc_user_cret_dtl – 큐브모바일 / 큐브센터 ASP) ── */}
      <div style={{ background: '#fefce8', border: '1px solid #d1d5db', borderRadius: 4, padding: 8 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#a16207', marginBottom: 6, borderBottom: '1px solid #e5e7eb', paddingBottom: 3 }}>권한 설정</div>

        {/* ─── 큐브모바일 ─── */}
        <div style={{ fontSize: 10, fontWeight: 700, color: '#6b7280', marginBottom: 3, marginTop: 2 }}>큐브모바일</div>
        {[
          ['ccu_mobile_rtv_yn', '접속 권한'],
          ['ccu_storeaudit_yn', '매장 체크리스트'],
          ['ccu_so_odr_yn',     '발주 기능'],
          ['ccu_so_rcv_yn',     '수주 기능'],
          ['ccu_goods_cret_yn', '상품 등록'],
          ['ccu_stable_rtv_yn', '실시간 테이블 현황'],
        ].map(([key, label]) => (
          <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2, cursor: 'pointer' }}>
            <input type="checkbox" checked={(row[key] || 'N') === 'Y'} onChange={e => onChange(key, e.target.checked ? 'Y' : 'N')} />
            <span>{label}</span>
          </label>
        ))}

        {/* ─── 큐브센터(ASP) ─── */}
        <div style={{ fontSize: 10, fontWeight: 700, color: '#6b7280', marginBottom: 3, marginTop: 8, borderTop: '1px dashed #e5e7eb', paddingTop: 6 }}>큐브센터(ASP)</div>
        {[
          ['ccu_bbs_write_yn', '게시판 글쓰기 권한', '※ 공지사항 글쓰기를 할 수 있습니다.'],
          ['dpte_admin_yn',    '기안 | 고객 관리자', '※ 기안 확정 기능, 고객 관리 기능을 사용할 수 있습니다.'],
          ['suw_admin_yn',     '근태관리자',         '※ 출퇴근 시간을 수정할 수 있습니다.'],
          ['epse_admin_yn',    '입출금 | 목표 관리자', '※ 입출금 확정, 목표 등록, 통장 관리 기능을 사용할 수 있습니다.'],
          ['sorder_admin_yn',  '수발주 관리자',       '※ 발주품목, 물류박스 관리를 할 수 있습니다.'],
          ['ppcard_admin_yn',  '선불카드 관리자',     '※ 선불카드 사용, 중지 등록을 할 수 있습니다.'],
          ['shop_admin_yn',    '매장운영 관리자',     '※ 매장 정보 송수신, 개점담당 설정을 할 수 있습니다.'],
          ['stock_admin_yn',   '재고관리 관리자',     '※ 재고관리 마스터 등록을 할 수 있습니다.'],
          ['shop_asset_yn',    '매장시설 관리자',     '※ 구매 | 수선 작업 알림톡(문자)을 수신 합니다.'],
          // [CCSFG 2026-11-13] PB d_cc_user_cret_dtl '파일 저장 권한' (cc_user.file_save_yn, 해제 = 모든 화면 엑셀 저장 막음 — fileSavePerm)
          ['file_save_yn',     '파일 저장 권한',      '※조회 화면 마우스 우클릭 파일저장을 할 수 있습니다.'],
        ].map(([key, label, desc]) => (
          <div key={key} style={{ marginBottom: 4 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={(row[key] || 'N') === 'Y'} onChange={e => onChange(key, e.target.checked ? 'Y' : 'N')} />
              <span style={{ fontWeight: 600 }}>{label}</span>
            </label>
            <div style={{ fontSize: 10, color: '#9a3412', marginLeft: 22, marginTop: 1, lineHeight: 1.3 }}>{desc}</div>
          </div>
        ))}
      </div>

      {/* ── 우 하단: 접속 정보 + 기타 ── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ background: '#f8f9fb', border: '1px solid #d1d5db', borderRadius: 4, padding: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', marginBottom: 6, borderBottom: '1px solid #e5e7eb', paddingBottom: 3 }}>접속 정보 (읽기전용)</div>
          <Field label="접속일시" bg="#f3f4f6"><input style={inpRo} readOnly value={fmtDt(row.ccu_in_dt)} /></Field>
          <Field label="접속 PC" bg="#f3f4f6"><input style={inpRo} readOnly value={row.ccu_in_pc || ''} /></Field>
          <Field label="접속횟수" bg="#f3f4f6"><input style={inpRo} readOnly value={row.ccu_in_cnt || 0} /></Field>
          <Field label="접속버젼" bg="#f3f4f6"><input style={inpRo} readOnly value={row.ccu_in_version || ''} /></Field>
          <Field label="Mac Address" bg="#f3f4f6"><input style={inpRo} readOnly value={row.ccu_fix_mac_ads || ''} /></Field>
        </div>

        <div style={{ background: '#fff', border: '1px solid #d1d5db', borderRadius: 4, padding: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#374151', marginBottom: 6, borderBottom: '1px solid #e5e7eb', paddingBottom: 3 }}>기타</div>
          <Field label="업체"><input style={inpRo} readOnly value={`${row.trd_id || ''} ${row.info || ''}`} /></Field>
          <Field label="Memo"><textarea style={{ ...inp, height: 48, resize: 'vertical' }} value={row.memo || ''} onChange={e => onChange('memo', e.target.value)} /></Field>
          <Field label="순위"><input style={inp} type="number" value={row.sort_no ?? 0} onChange={e => onChange('sort_no', parseInt(e.target.value) || 0)} /></Field>
          <Field label="등록" bg="#f3f4f6"><span style={{ fontSize: 10, color: '#9ca3af' }}>{row.cret_usrid || ''} / {fmtDt(row.cret_dt)}</span></Field>
          <Field label="수정" bg="#f3f4f6"><span style={{ fontSize: 10, color: '#9ca3af' }}>{row.mod_usrid || ''} / {fmtDt(row.mod_dt)}</span></Field>
        </div>
      </div>
    </div>
  );
};


export default CcUserCretRtv;