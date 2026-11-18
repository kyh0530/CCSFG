/**
 * 입출금 계정 등록 (ExpenseCret.jsx)
 * 계정의 입출금은 '기본값' — 내역 등록 시 전표마다 입금·지출을 바꿀 수 있다
 * PB w_expense_minor_cret(입출금 분류 등록) + w_expense_cret(입출금 계정 등록) 통합
 *
 * 구조: 좌측 분류(EXPENSE_MINOR) / 우측 계정(EXPENSE)
 * 범위 규칙 (매장근무 스케줄과 동일)
 *   - 매장=전체 → 브랜드 공통(SHOP_ID='ALL')
 *   - 매장 선택 → 매장 전용. 사용중 계정이 1건이라도 있으면 그 매장은 자기 계정만 사용
 * [기본마스터 불러오기] → 기본마스터를 현재 범위의 신규 행으로 추가 (저장해야 확정)
 * 삭제: 내역에서 쓴 계정은 '미사용'으로 바뀜 (POS 가 변경분만 받아 가서 물리 삭제가 전달되지 않음)
 * [2026-11-18 PB 대조] 전체·사용·미사용 라디오 → PB [전체조회](처음 켜짐, 끄면 사용 중만 — 분류·계정 둘 다) + [세부내역](처음 꺼짐, 메모·수정 칸) — PbListOptions
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { INPUT_STYLE } from './ClearableInput';
import PbListOptions, { hideDetail, filterLive } from './PbListOptions';

const MENU_ID = 'm_expense_cret';

const DPS_OPTIONS = [
  { value: 'N', label: '지출' },
  { value: 'Y', label: '입금' },
];

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 16) : '';

/* 손익 구분 (EXPENSE_MINOR.EPSMR_TTL_ST) — 매장 손익계산서에서 이 분류의 계정이 들어갈 자리 */
const PNL_OPTIONS = [
  { value: 'C', label: '매출원가' },
  { value: 'S', label: '판관비' },
  { value: 'I', label: '영업외수익' },
  { value: 'E', label: '영업외비용' },
  { value: 'X', label: '손익 제외' },
];
const PNL_LABEL = Object.fromEntries(PNL_OPTIONS.map(o => [o.value, o.label]));
/** 비어 있으면 입출금으로 판단: 지출 → 판관비, 입금 → 손익 제외 (백엔드 resolve_pnl_st 와 동일) */
const resolvePnl = (ttl, dps) => (PNL_LABEL[ttl] ? ttl : (dps === 'Y' ? 'X' : 'S'));

const MINOR_COLUMNS = [
  { key: 'epsmr_id', label: '코드',   width: 70, align: 'center',
    format: (v, row) => v || (row?._isNew ? '(자동)' : '') },
  { key: 'epsmr_nm', label: '분류명', width: 130, editable: true },
  { key: 'epsmr_ttl_st', label: '손익 구분', width: 95, type: 'select', selectArrow: true, align: 'center', editable: true,
    options: [{ value: '', label: '자동' }, ...PNL_OPTIONS] },
  { key: 'live_yn',  label: '사용',   width: 45, type: 'checkbox', align: 'center' },
  { key: 'sort_no',  label: '순서',   width: 50, type: 'num', editable: true, noSum: true },
  { key: 'memo',     label: '메모',   width: 140, editable: true },
];

const isLocked = (row) => row?.eps_sys_yn === 'Y';

const buildEpsColumns = (minorOptions, minorTtl) => [
  { key: 'eps_id',     label: '코드',   width: 75, align: 'center',
    format: (v, row) => (isLocked(row) ? '🔒 ' : '') + (v || (row?._isNew ? '(자동)' : '')) },
  { key: 'eps_nm',     label: '계정명', width: 150, editable: (row) => !isLocked(row) },
  { key: 'epsmr_id',   label: '분류',   width: 125, type: 'select', selectArrow: true, options: minorOptions,
    editable: (row) => !isLocked(row) },
  { key: 'eps_dps_yn', label: '기본 입출금', width: 85, type: 'select', selectArrow: true, options: DPS_OPTIONS, align: 'center',
    editable: (row) => !isLocked(row) },
  { key: '_pnl',       label: '손익계산서', width: 85, align: 'center',
    format: (v, row) => PNL_LABEL[resolvePnl(minorTtl[row?.epsmr_id], row?.eps_dps_yn)] || '',
    cellStyle: (row) => ({ color: minorTtl[row?.epsmr_id] ? '#1f2937' : '#9ca3af' }) },
  { key: 'live_yn',    label: '사용',   width: 45, type: 'checkbox', align: 'center' },
  { key: 'sort_no',    label: '순서',   width: 50, type: 'num', editable: (row) => !isLocked(row), noSum: true },
  { key: 'memo',       label: '메모',   width: 220, editable: (row) => !isLocked(row) },
  { key: 'mod_usrid',  label: '수정ID', width: 80 },
  { key: 'mod_dt',     label: '수정일', width: 115, align: 'center', format: dtFmt },
];

const LOAD_BTN_STYLE = {
  height: 28, padding: '0 14px', fontSize: 12, fontWeight: 600,
  background: '#7c3aed', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer',
};
const PANEL_STYLE = {
  flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
  border: '1px solid #d1d5db', borderRadius: 10, overflow: 'hidden', background: '#fff',
};
const PANEL_HEAD_STYLE = {
  display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px',
  background: '#f9fafb', borderBottom: '1px solid #e5e7eb', fontSize: 12, fontWeight: 600,
};
const ADD_BTN_STYLE = {
  marginLeft: 'auto', height: 24, padding: '0 10px', fontSize: 12, fontWeight: 600,
  background: '#fff', color: '#374151', border: '1px solid #d1d5db', borderRadius: 4, cursor: 'pointer',
};

export default function ExpenseCret({ user, onClose }) {
  const { apiFetch } = useAbort();

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  const [minorData, setMinorData] = useState([]);
  const [epsData, setEpsData] = useState([]);
  const [serverMinorOptions, setServerMinorOptions] = useState([]);
  const [scopeInfo, setScopeInfo] = useState({ using_brand: false, brand_eps_cnt: 0 });
  const uidRef = useRef(0);

  /* 조회 옵션 (프론트 필터) */
  const [liveAll, setLiveAll] = useState(true);          // PB cbx_live 전체조회 (처음 켜짐)
  const [detail, setDetail] = useState(false);           // PB cbx_visible 세부내역 (처음 꺼짐)
  const [dpsFilter, setDpsFilter] = useState('ALL');     // ALL / N(지출) / Y(입금)
  const [minorFilter, setMinorFilter] = useState('');    // 좌측 분류 클릭 시 해당 분류 계정만

  /* 선택 상태 (삭제 대상) */
  const [activePanel, setActivePanel] = useState('eps');
  const [selMinorUid, setSelMinorUid] = useState(null);
  const [selEpsUid, setSelEpsUid] = useState(null);

  const isShopScope = !!filters.shop_id && filters.shop_id !== 'ALL';
  const scopeLabel = isShopScope ? '매장 전용' : '브랜드 공통';

  /* ── 좌측 패널 리사이즈 ── */
  const [leftWidth, setLeftWidth] = useState(480);
  const startRef = useRef({ x: 0, w: 480 });
  const onResizeStart = useCallback((e) => {
    e.preventDefault();
    startRef.current = { x: e.clientX, w: leftWidth };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const onMove = (ev) => {
      const next = startRef.current.w + (ev.clientX - startRef.current.x);
      setLeftWidth(Math.min(700, Math.max(260, next)));
    };
    const onUp = () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [leftWidth]);

  /* ── 계정 분류 드롭다운: 현재 범위에 분류가 있으면 그것(신규 포함), 없으면 브랜드 공통 ── */
  const minorOptions = useMemo(() => {
    if (minorData.length > 0) {
      return minorData.map(m => ({
        value: m._isNew && !m.epsmr_id ? m._tmp_id : m.epsmr_id,
        label: (m.epsmr_nm || '(새 분류)') + (m.live_yn === 'N' ? ' (미사용)' : ''),
      }));
    }
    return serverMinorOptions.map(o => ({
      value: o.value, label: o.label + (o.live_yn === 'N' ? ' (미사용)' : ''),
    }));
  }, [minorData, serverMinorOptions]);
  /* 분류 → 손익 구분 (편집 중인 값 반영) */
  const minorTtl = useMemo(() => {
    const m = {};
    if (minorData.length > 0) {
      minorData.forEach(r => { m[r._isNew && !r.epsmr_id ? r._tmp_id : r.epsmr_id] = r.epsmr_ttl_st || ''; });
    } else {
      serverMinorOptions.forEach(o => { m[o.value] = o.epsmr_ttl_st || ''; });
    }
    return m;
  }, [minorData, serverMinorOptions]);
  const epsColumns = useMemo(() => hideDetail(buildEpsColumns(minorOptions, minorTtl), detail), [minorOptions, minorTtl, detail]);
  const minorColumns = useMemo(() => hideDetail(MINOR_COLUMNS, detail), [detail]);

  /* ── 필터 적용 ── */
  const filteredMinor = useMemo(() => filterLive(minorData, liveAll), [minorData, liveAll]);
  const filteredEps = useMemo(() => epsData.filter(r => {
    if (!liveAll && !r._isNew && r.live_yn === 'N') return false;
    if (dpsFilter !== 'ALL' && (r.eps_dps_yn || 'N') !== dpsFilter) return false;
    if (minorFilter && r.epsmr_id !== minorFilter) return false;
    return true;
  }), [epsData, liveAll, dpsFilter, minorFilter]);

  const minorRef = useRef([]);
  minorRef.current = filteredMinor;
  const epsRef = useRef([]);
  epsRef.current = filteredEps;

  const minorFilterLabel = useMemo(
    () => minorOptions.find(o => o.value === minorFilter)?.label || '',
    [minorOptions, minorFilter],
  );

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const res = await apiFetch('/api/expense-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
      });
      if (!res) return;
      setMinorData((res.minor || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setEpsData((res.eps || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setServerMinorOptions(res.minor_options || []);
      setScopeInfo({ using_brand: !!res.using_brand, brand_eps_cnt: res.brand_eps_cnt || 0 });
      setMinorFilter('');
      setSelMinorUid(null);
      setSelEpsUid(null);
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, apiFetch, showMsg]);

  /* 브랜드·매장 변경 시 자동 조회 (PB itemchanged) */
  useEffect(() => {
    if (filters.s_id) doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 셀 변경 ── */
  const handleMinorChange = useCallback((rowIdx, key, value) => {
    const target = minorRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setMinorData(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r));
  }, []);

  const handleEpsChange = useCallback((rowIdx, key, value) => {
    const target = epsRef.current?.[rowIdx];
    if (!target || target[key] === value || isLocked(target)) return;
    setEpsData(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r));
  }, []);

  /* ── 신규 ── */
  const addMinor = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const uid = ++uidRef.current;
    setMinorData(prev => [...prev, {
      _uid: uid, _tmp_id: `NEW${uid}`, _isNew: true, _dirty: true,
      epsmr_id: '', epsmr_nm: '', epsmr_ttl_st: 'S', live_yn: 'Y', sort_no: prev.length + 1, memo: '',
    }]);
    setActivePanel('minor');
    setSelMinorUid(uid);
  }, [filters.s_id, showMsg]);

  const addEps = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const uid = ++uidRef.current;
    const defMinor = minorFilter || minorOptions[0]?.value || '';
    setLiveFilter('ALL');
    setDpsFilter('ALL');
    setEpsData(prev => [...prev, {
      _uid: uid, _isNew: true, _dirty: true,
      eps_id: '', eps_nm: '', epsmr_id: defMinor, eps_dps_yn: 'N',
      eps_sys_yn: 'N', live_yn: 'Y', sort_no: prev.length + 1, memo: '',
    }]);
    setActivePanel('eps');
    setSelEpsUid(uid);
  }, [filters.s_id, minorFilter, minorOptions, showMsg]);

  /* ── 기본마스터 불러오기 ── */
  const doLoadMaster = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true,
      message: `기본 마스터를 불러오시겠습니까?\n${scopeLabel} 목록에 추가되며, 저장해야 확정됩니다.`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('기본 마스터 불러오는 중...');
        try {
          const res = await apiFetch('/api/expense-cret/master');
          if (!res) return;
          const mMinor = res.minor || [];
          const mEps = res.eps || [];
          if (!mMinor.length && !mEps.length) { showMsg('기본 마스터 데이터가 없습니다.'); return; }

          const minorIds = new Set(minorData.map(r => r.epsmr_id).filter(Boolean));
          const epsIds = new Set(epsData.map(r => r.eps_id).filter(Boolean));
          const newMinor = mMinor.filter(r => !minorIds.has(r.epsmr_id)).map(r => ({
            ...r, shop_id: filters.shop_id || 'ALL',
            _uid: ++uidRef.current, _isNew: true, _dirty: true,
          }));
          const newEps = mEps.filter(r => !epsIds.has(r.eps_id)).map(r => ({
            ...r, shop_id: filters.shop_id || 'ALL', eps_sys_yn: 'N',
            _uid: ++uidRef.current, _isNew: true, _dirty: true,
          }));
          if (!newMinor.length && !newEps.length) {
            showMsg('추가할 새로운 항목이 없습니다. (이미 등록됨)'); return;
          }
          setLiveFilter('ALL');
          setDpsFilter('ALL');
          setMinorFilter('');
          setMinorData(prev => [...prev, ...newMinor]);
          setEpsData(prev => [...prev, ...newEps]);
          showMsg(`분류 ${newMinor.length}건 · 계정 ${newEps.length}건을 불러왔습니다.\n저장 버튼을 눌러 확정하세요.`, 'success');
        } catch (e) {
          showMsg('불러오기 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [filters, minorData, epsData, scopeLabel, apiFetch, showMsg]);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    const dirtyMinor = minorData.filter(r => r._dirty);
    const dirtyEps = epsData.filter(r => r._dirty);
    if (!dirtyMinor.length && !dirtyEps.length) { showMsg('수정된 데이터가 없습니다.'); return; }
    if (dirtyMinor.find(r => !(r.epsmr_nm || '').trim())) { showMsg('분류명을 입력하세요.', 'warning'); return; }
    if (dirtyEps.find(r => !(r.eps_nm || '').trim())) { showMsg('계정명을 입력하세요.', 'warning'); return; }
    const noMinor = dirtyEps.find(r => !r.epsmr_id);
    if (noMinor) { showMsg(`[${noMinor.eps_nm}] 계정의 분류를 선택하세요.`, 'warning'); return; }

    const parts = [];
    if (dirtyMinor.length) parts.push(`분류 ${dirtyMinor.length}건`);
    if (dirtyEps.length) parts.push(`계정 ${dirtyEps.length}건`);
    setConfirmDlg({
      show: true,
      message: `${parts.join(' · ')}을\n${scopeLabel}(으)로 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const strip = ({ _uid, _dirty, cret_dt, mod_dt, ...rest }) => rest;
          const res = await apiFetch('/api/expense-cret/save', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
              minor_rows: dirtyMinor.map(strip),
              eps_rows: dirtyEps.map(strip),
            }),
          });
          if (!res) return;
          showMsg(`저장 완료: 분류 ${res.saved_minor}건 · 계정 ${res.saved_eps}건`, 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [minorData, epsData, filters, scopeLabel, apiFetch, showMsg, doSearch]);

  /* ── 삭제 (마지막으로 클릭한 패널의 선택 행) ── */
  const doDelete = useCallback(() => {
    const isMinor = activePanel === 'minor';
    const list = isMinor ? minorData : epsData;
    const target = list.find(r => r._uid === (isMinor ? selMinorUid : selEpsUid));
    if (!target) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }

    if (target._isNew) {
      if (isMinor) {
        setMinorData(prev => prev.filter(r => r._uid !== target._uid));
        // 이 신규 분류를 지정한 계정은 분류를 비운다
        setEpsData(prev => prev.map(r => r.epsmr_id === target._tmp_id ? { ...r, epsmr_id: '' } : r));
        setSelMinorUid(null);
      } else {
        setEpsData(prev => prev.filter(r => r._uid !== target._uid));
        setSelEpsUid(null);
      }
      return;
    }
    if (!isMinor && isLocked(target)) { showMsg('시스템 계정은 삭제할 수 없습니다.', 'warning'); return; }

    const name = isMinor ? target.epsmr_nm : target.eps_nm;
    const id = isMinor ? target.epsmr_id : target.eps_id;
    setConfirmDlg({
      show: true,
      type: 'error',
      message: isMinor
        ? `분류 [${name}]을(를) 삭제하시겠습니까?`
        : `계정 [${name}]을(를) 삭제하시겠습니까?\n내역에서 쓴 적이 있으면 삭제 대신 '미사용'으로 바뀝니다.`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/expense-cret/delete', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
              kind: isMinor ? 'minor' : 'eps', id,
            }),
          });
          if (!res) return;
          showMsg(res.disabled ? '내역에서 사용한 계정이라 삭제 대신 미사용으로 바꿨습니다.' : '삭제 완료',
            'success');
          doSearch();
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [activePanel, minorData, epsData, selMinorUid, selEpsUid, filters, apiFetch, showMsg, doSearch]);

  const onButton = useCallback((action) => {
    switch (action) {
      case 'new':    addEps(); break;
      case 'search': doSearch(); break;
      case 'delete': doDelete(); break;
      case 'save':   doSave(); break;
      case 'close':  onClose?.(); break;
      default: break;
    }
  }, [addEps, doSearch, doDelete, doSave, onClose]);

  /* 분류 클릭 → 해당 분류 계정만 (분류명 편집 중 재클릭해도 유지, 해제는 우측 칩 ✕) */
  const onMinorRowClick = useCallback((row) => {
    setActivePanel('minor');
    setSelMinorUid(row?._uid ?? null);
    const val = row?._isNew && !row?.epsmr_id ? row?._tmp_id : row?.epsmr_id;
    setMinorFilter(val || '');
  }, []);

  const epsEmptyMsg = !searched ? '브랜드를 선택하고 조회하세요.'
    : epsData.length ? '조회 옵션에 맞는 계정이 없습니다.'
    : isShopScope
      ? `이 매장 전용 계정이 없습니다. 지금은 브랜드 공통 계정 ${scopeInfo.brand_eps_cnt}개를 사용합니다. [기본마스터 불러오기] 또는 [+ 추가]로 매장 전용 계정을 만들 수 있습니다.`
      : '등록된 계정이 없습니다. [기본마스터 불러오기]로 기본 계정을 가져오세요.';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={onButton}
        >
          <button type="button" onClick={doLoadMaster} style={LOAD_BTN_STYLE}>기본마스터 불러오기</button>

          <PbListOptions liveAll={liveAll} onLiveAll={setLiveAll} detail={detail} onDetail={setDetail} />

          <span className="filter-label">입출금</span>
          <select value={dpsFilter} onChange={e => setDpsFilter(e.target.value)} style={{ ...INPUT_STYLE, width: 80 }}>
            <option value="ALL">전체</option>
            {DPS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>

          <span style={{ fontSize: 12, color: '#6b7280' }}>
            {filteredEps.length}건{filteredEps.length !== epsData.length ? ` / 전체 ${epsData.length}건` : ''}
          </span>
        </PageToolbar>
      </div>

      {/* 사용 안내 (항시 표시) — 브랜드 공통/매장 전용 적용 규칙 */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px',
        background: 'linear-gradient(to right, #eff6ff, #dbeafe)',
        borderBottom: '1px solid #bfdbfe', fontSize: 12, color: '#1e3a8a',
      }}>
        <span style={{ fontSize: 14 }}>💡</span>
        <span>
          {/* 판정 기준: 사용 중인 매장 전용 계정 1건 이상 (expense_cret_db 범위 규칙) */}
          매장을 <b>전체</b>로 두고 등록하면 <b>전 매장이 공통으로</b> 사용합니다.
          단, 매장에 <b>사용 중인 매장 전용 계정이 1건이라도 있으면</b> 그 매장은
          브랜드 공통 계정을 쓰지 않고 <b>자기 매장 계정만</b> 사용합니다.
          분류의 <b>손익 구분</b>에 따라 매장 손익계산서의 매출원가, 판관비, 영업외 항목으로 들어갑니다.
          {searched && isShopScope && scopeInfo.using_brand && (
            <b style={{ color: '#b45309', marginLeft: 8 }}>
              → 이 매장은 지금 브랜드 공통 계정 {scopeInfo.brand_eps_cnt}개를 사용 중입니다.
            </b>
          )}
        </span>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex' }}>
        {/* 좌측: 분류 */}
        <div style={{ width: leftWidth, flexShrink: 0, padding: 8, display: 'flex', flexDirection: 'column' }}>
          <div style={{ ...PANEL_STYLE, outline: activePanel === 'minor' ? '2px solid #93c5fd' : 'none' }}>
            <div style={PANEL_HEAD_STYLE}>
              <span>분류</span>
              <span style={{ fontWeight: 400, color: '#6b7280' }}>{scopeLabel}</span>
              <button type="button" onClick={addMinor} style={ADD_BTN_STYLE}>+ 추가</button>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <DataGrid menuId={MENU_ID} gridId="dw_minor" columns={minorColumns}
                data={filteredMinor} showFooter={false}
                onCellChange={handleMinorChange}
                onRowClick={onMinorRowClick}
                excelName="입출금분류"
                emptyMessage={!searched ? '조회 전입니다.'
                  : isShopScope ? '매장 전용 분류가 없습니다. 계정에는 브랜드 공통 분류를 씁니다.'
                  : '등록된 분류가 없습니다.'}
              />
            </div>
          </div>
        </div>

        {/* 리사이즈 핸들 */}
        <div onMouseDown={onResizeStart} title="드래그하여 너비 조절"
          style={{ width: 7, cursor: 'col-resize', flexShrink: 0, position: 'relative' }}>
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: 2, width: 3, borderRadius: 2, background: '#93c5fd' }} />
        </div>

        {/* 우측: 계정 */}
        <div style={{ flex: 1, minWidth: 0, padding: 8, display: 'flex', flexDirection: 'column' }}>
          <div style={{ ...PANEL_STYLE, outline: activePanel === 'eps' ? '2px solid #93c5fd' : 'none' }}>
            <div style={PANEL_HEAD_STYLE}>
              <span>계정</span>
              <span style={{ fontWeight: 400, color: '#6b7280' }}>{scopeLabel}</span>
              {minorFilter && (
                <button type="button" onClick={() => setMinorFilter('')}
                  style={{ height: 22, padding: '0 8px', fontSize: 11, border: '1px solid #bfdbfe',
                           background: '#eff6ff', color: '#1d4ed8', borderRadius: 11, cursor: 'pointer' }}>
                  분류: {minorFilterLabel} ✕
                </button>
              )}
              <button type="button" onClick={addEps} style={ADD_BTN_STYLE}>+ 추가</button>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <DataGrid menuId={MENU_ID} gridId="dw_eps" columns={epsColumns}
                data={filteredEps} showFooter={false}
                onCellChange={handleEpsChange}
                onRowClick={(row) => { setActivePanel('eps'); setSelEpsUid(row?._uid ?? null); }}
                excelName="입출금계정"
                cancelField="live_yn"
                emptyMessage={epsEmptyMsg}
              />
            </div>
          </div>
        </div>
      </div>

      {/* loading 에 문구를 넣은 경우(저장 중 등) 그 문구를, true 면 기본 문구 */}
      <LoadingOverlay show={!!loading} message={typeof loading === 'string' ? loading : undefined} />
      <ConfirmDialog
        show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
