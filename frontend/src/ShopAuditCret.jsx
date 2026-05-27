/**
 * 매장 체크리스트 등록 (ShopAuditCret.jsx)
 * PB w_shop_audit_cret 변환 (3탭)
 *
 * 탭1: 체크리스트 등록 (shop_audit, PK: sa_st + sa_no 자동채번)
 * 탭2: 체크 분류 등록 (shop_audit_minor, PK: samr_id 'R00001'~ 자동채번)
 * 탭3: 체크 중분류 등록 (shop_audit_major, PK: samj_id 'J00001'~ 자동채번)
 *
 * 상단 필터:
 *   - 분류조회: 중분류(samj_id) → 소분류(samr_id) 드롭다운 (탭1만 둘 다, 탭2만 중분류, 탭3 없음)
 *   - 조회유형: 전체(A)/시간(T)/일(D)/주(W)/월(M) 라디오
 *   - 전체조회: live_yn='N' 포함 여부
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_shop_audit_cret';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 조회유형 옵션 (sa_st 셀렉트 + 탭2/3 체크박스 컬럼) ── */
const SA_ST_OPTIONS = [
  { value: 'T', label: '시간별' },
  { value: 'D', label: '일별' },
  { value: 'W', label: '주별' },
  { value: 'M', label: '월별' },
];

/* ── 탭1: 체크리스트 컬럼 (shop_audit) ── */
const AUDIT_COLUMNS = [
  { key: 'sa_st',      label: '유형',    width: 70,  type: 'select', editable: true, options: SA_ST_OPTIONS },
  { key: 'samr_id',    label: '분류',    width: 130, type: 'select', editable: true, _samr_dddw: true },
  { key: 'sa_nm',      label: '내역',    width: 360, editable: true },
  { key: 'live_yn',    label: '사용',    width: 50,  type: 'checkbox', editable: true },
  { key: 'sort_no',    label: '순서',    width: 60,  type: 'num', editable: true, noSum: true },
  { key: 'if_id',      label: '연동ID',  width: 100, editable: true },
  { key: 'memo',       label: 'Memo',   width: 200, editable: true },
  { key: 'info',       label: 'Info',   width: 150, editable: true },
  { key: 'cret_usrid', label: '등록ID',  width: 80 },
  { key: 'cret_dt',    label: '등록일',  width: 140, format: dtFmt },
  { key: 'mod_usrid',  label: '수정ID',  width: 80 },
  { key: 'mod_dt',     label: '수정일',  width: 140, format: dtFmt },
];

/* ── 탭2: 체크 소분류 컬럼 (shop_audit_minor) ── */
const MINOR_COLUMNS = [
  { key: 'samj_id',       label: '중분류',  width: 130, type: 'select', editable: true, _samj_dddw: true },
  { key: 'samr_id',       label: 'ID',     width: 80 },
  { key: 'samr_nm',       label: '분류명',  width: 220, editable: true },
  { key: 'samr_time_yn',  label: '시간별',  width: 60,  type: 'checkbox', editable: true },
  { key: 'samr_day_yn',   label: '일별',   width: 50,  type: 'checkbox', editable: true },
  { key: 'samr_week_yn',  label: '주별',   width: 50,  type: 'checkbox', editable: true },
  { key: 'samr_month_yn', label: '월별',   width: 50,  type: 'checkbox', editable: true },
  { key: 'live_yn',       label: '사용',   width: 50,  type: 'checkbox', editable: true },
  { key: 'sort_no',       label: '순서',   width: 60,  type: 'num', editable: true, noSum: true },
  { key: 'if_id',         label: '연동ID', width: 100, editable: true },
  { key: 'memo',          label: 'Memo',  width: 200, editable: true },
  { key: 'info',          label: 'Info',  width: 150, editable: true },
  { key: 'cret_usrid',    label: '등록ID', width: 80 },
  { key: 'cret_dt',       label: '등록일', width: 140, format: dtFmt },
  { key: 'mod_usrid',     label: '수정ID', width: 80 },
  { key: 'mod_dt',        label: '수정일', width: 140, format: dtFmt },
];

/* ── 탭3: 체크 중분류 컬럼 (shop_audit_major) ── */
const MAJOR_COLUMNS = [
  { key: 'samj_id',       label: 'ID',     width: 80 },
  { key: 'samj_nm',       label: '중분류명', width: 220, editable: true },
  { key: 'samj_time_yn',  label: '시간별',  width: 60,  type: 'checkbox', editable: true },
  { key: 'samj_day_yn',   label: '일별',   width: 50,  type: 'checkbox', editable: true },
  { key: 'samj_week_yn',  label: '주별',   width: 50,  type: 'checkbox', editable: true },
  { key: 'samj_month_yn', label: '월별',   width: 50,  type: 'checkbox', editable: true },
  { key: 'live_yn',       label: '사용',   width: 50,  type: 'checkbox', editable: true },
  { key: 'sort_no',       label: '순서',   width: 60,  type: 'num', editable: true, noSum: true },
  { key: 'if_id',         label: '연동ID', width: 100, editable: true },
  { key: 'memo',          label: 'Memo',  width: 200, editable: true },
  { key: 'info',          label: 'Info',  width: 150, editable: true },
  { key: 'cret_usrid',    label: '등록ID', width: 80 },
  { key: 'cret_dt',       label: '등록일', width: 140, format: dtFmt },
  { key: 'mod_usrid',     label: '수정ID', width: 80 },
  { key: 'mod_dt',        label: '수정일', width: 140, format: dtFmt },
];

const ST_RADIOS = [
  { value: 'A', label: '전체' },
  { value: 'T', label: '시간별' },
  { value: 'D', label: '일별' },
  { value: 'W', label: '주별' },
  { value: 'M', label: '월별' },
];

const tabStyle = (active) => ({
  padding: '6px 16px', cursor: 'pointer', fontSize: 13, fontWeight: active ? 700 : 400,
  background: 'transparent', border: 'none',
  borderBottom: `2px solid ${active ? '#1976d2' : 'transparent'}`,
  color: active ? '#1976d2' : '#6b7280',
});

const ShopAuditCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });

  /* ── 공통 상태 ── */
  const [activeTab, setActiveTab] = useState(0);  // 0=체크리스트, 1=소분류, 2=중분류
  const [stFilter, setStFilter] = useState('A');  // 조회유형 라디오
  const [liveFilter, setLiveFilter] = useState('A');  // A=전체, Y=사용, N=미사용 (PB cbx_live 대체)
  const [filterSamj, setFilterSamj] = useState('');  // 분류조회: 중분류
  const [filterSamr, setFilterSamr] = useState('');  // 분류조회: 소분류

  const [majorDddw, setMajorDddw] = useState([]);  // 중분류 드롭다운 (조회유형 필터 반영)
  const [minorDddw, setMinorDddw] = useState([]);  // 소분류 드롭다운 (중분류 필터 + 조회유형)

  const [loading, setLoading] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* ── 탭별 데이터 ── */
  const [data1, setData1] = useState([]);  // 체크리스트
  const [data2, setData2] = useState([]);  // 소분류
  const [data3, setData3] = useState([]);  // 중분류
  const [searched1, setSearched1] = useState(false);
  const [searched2, setSearched2] = useState(false);
  const [searched3, setSearched3] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(-1);

  const uidRef = useRef(0);
  const filtered1Ref = useRef([]);
  const filtered2Ref = useRef([]);
  const filtered3Ref = useRef([]);

  /* ── 드롭다운 로드 (병렬, apiFetchRaw 사용) ── */
  const loadDddw = useCallback(async () => {
    if (!filters.s_id) return;
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    try {
      const [mjList, mrList] = await Promise.all([
        apiFetchRaw('/api/shop-audit-cret/major-dddw',
          { h_id: filters.h_id, s_id: filters.s_id, st: stFilter }, opts),
        apiFetchRaw('/api/shop-audit-cret/minor-dddw',
          { h_id: filters.h_id, s_id: filters.s_id, samj_id: filterSamj, st: stFilter }, opts),
      ]);
      setMajorDddw(mjList || []);
      setMinorDddw(mrList || []);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('드롭다운 조회 오류: ' + e.message, 'error');
    }
  }, [filters.h_id, filters.s_id, stFilter, filterSamj]);

  useEffect(() => { loadDddw(); }, [loadDddw]);

  /* ── 컬럼 (드롭다운 옵션 주입 + 세부내역 토글) ── */
  const majorOpts = useMemo(() => {
    const opts = (majorDddw || []).map(o => ({ value: o.samj_id, label: o.samj_nm }));
    opts.unshift({ value: '', label: '' });
    return opts;
  }, [majorDddw]);

  // 그리드 행의 samr_id 셀렉트는 "전체 소분류"(중분류 필터 무관)가 필요하므로 별도 fetch가 필요할 수 있으나,
  // 우선은 현재 minorDddw 그대로 활용. 행에 매칭되지 않으면 셀에 빈 값 표시됨.
  const minorOpts = useMemo(() => {
    const opts = (minorDddw || []).map(o => ({ value: o.samr_id, label: o.samr_nm }));
    opts.unshift({ value: '', label: '' });
    return opts;
  }, [minorDddw]);

  const columns1 = useMemo(
    () => AUDIT_COLUMNS.map(c => c._samr_dddw ? { ...c, options: minorOpts } : c),
    [minorOpts]
  );

  const columns2 = useMemo(
    () => MINOR_COLUMNS.map(c => c._samj_dddw ? { ...c, options: majorOpts } : c),
    [majorOpts]
  );

  const columns3 = MAJOR_COLUMNS;

  /* ── liveFilter 매칭 헬퍼 (A=전체, Y=사용, N=미사용) ── */
  const matchLive = (val) => {
    if (liveFilter === 'A') return true;
    return (val || 'Y') === liveFilter;
  };

  /* ── 탭별 필터링 (PB ue_filter_all) ── */
  const filtered1 = useMemo(() => {
    const fd = data1.filter(r => {
      if (!matchLive(r.live_yn)) return false;
      if (filterSamj && r.samj_id !== filterSamj) return false;
      if (filterSamr && r.samr_id !== filterSamr) return false;
      if (stFilter !== 'A' && r.sa_st !== stFilter) return false;
      return true;
    });
    filtered1Ref.current = fd;
    return fd;
  }, [data1, liveFilter, filterSamj, filterSamr, stFilter]);

  const filtered2 = useMemo(() => {
    const fd = data2.filter(r => {
      if (!matchLive(r.live_yn)) return false;
      if (filterSamj && r.samj_id !== filterSamj) return false;
      if (stFilter === 'T' && r.samr_time_yn  !== 'Y') return false;
      if (stFilter === 'D' && r.samr_day_yn   !== 'Y') return false;
      if (stFilter === 'W' && r.samr_week_yn  !== 'Y') return false;
      if (stFilter === 'M' && r.samr_month_yn !== 'Y') return false;
      return true;
    });
    filtered2Ref.current = fd;
    return fd;
  }, [data2, liveFilter, filterSamj, stFilter]);

  const filtered3 = useMemo(() => {
    const fd = data3.filter(r => {
      if (!matchLive(r.live_yn)) return false;
      if (stFilter === 'T' && r.samj_time_yn  !== 'Y') return false;
      if (stFilter === 'D' && r.samj_day_yn   !== 'Y') return false;
      if (stFilter === 'W' && r.samj_week_yn  !== 'Y') return false;
      if (stFilter === 'M' && r.samj_month_yn !== 'Y') return false;
      return true;
    });
    filtered3Ref.current = fd;
    return fd;
  }, [data3, liveFilter, stFilter]);

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading('조회 중입니다...');
    try {
      if (activeTab === 0) {
        const rows = await apiFetch('/api/shop-audit-cret/audit-list', {
          h_id: filters.h_id, s_id: filters.s_id,
        });
        if (rows === null) return;
        setData1((rows || []).map(r => ({ ...r, _uid: ++uidRef.current })));
        setSearched1(true);
      } else if (activeTab === 1) {
        const rows = await apiFetch('/api/shop-audit-cret/minor-list', {
          h_id: filters.h_id, s_id: filters.s_id,
        });
        if (rows === null) return;
        setData2((rows || []).map(r => ({ ...r, _uid: ++uidRef.current })));
        setSearched2(true);
      } else {
        const rows = await apiFetch('/api/shop-audit-cret/major-list', {
          h_id: filters.h_id, s_id: filters.s_id,
        });
        if (rows === null) return;
        setData3((rows || []).map(r => ({ ...r, _uid: ++uidRef.current })));
        setSearched3(true);
      }
      setSelectedIdx(-1);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 신규 (PB ue_new) ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    if (activeTab === 0) {
      if (stFilter === 'A') { showMsg('조회유형을 선택하세요.', 'warning'); return; }
      if (!filterSamr) { showMsg('분류(소분류)를 선택하세요.', 'warning'); return; }
      setData1(prev => [...prev, {
        _uid: ++uidRef.current, _is_new: true, _dirty: true,
        h_id: filters.h_id, s_id: filters.s_id, shop_id: 'ALL',
        samr_id: filterSamr, sa_st: stFilter, sa_no: '',
        sa_nm: '', live_yn: 'Y', sort_no: 0,
        if_id: '', memo: '', info: '',
        // 표시용 (서버 응답과 동일 키)
        samj_id: filterSamj,
      }]);
    } else if (activeTab === 1) {
      if (!filterSamj) { showMsg('중분류를 선택하세요.', 'warning'); return; }
      const ynDef = { samr_time_yn: 'N', samr_day_yn: 'N', samr_week_yn: 'N', samr_month_yn: 'N' };
      if (stFilter === 'A') {
        ynDef.samr_time_yn = 'Y'; ynDef.samr_day_yn = 'Y';
        ynDef.samr_week_yn = 'Y'; ynDef.samr_month_yn = 'Y';
      } else if (stFilter === 'T') ynDef.samr_time_yn  = 'Y';
      else if (stFilter === 'D') ynDef.samr_day_yn   = 'Y';
      else if (stFilter === 'W') ynDef.samr_week_yn  = 'Y';
      else if (stFilter === 'M') ynDef.samr_month_yn = 'Y';
      setData2(prev => [...prev, {
        _uid: ++uidRef.current, _is_new: true, _dirty: true,
        h_id: filters.h_id, s_id: filters.s_id, shop_id: 'ALL',
        samj_id: filterSamj, samr_id: '',
        samr_nm: '', live_yn: 'Y', sort_no: 0,
        ...ynDef,
        if_id: '', memo: '', info: '',
      }]);
    } else {
      const ynDef = { samj_time_yn: 'N', samj_day_yn: 'N', samj_week_yn: 'N', samj_month_yn: 'N' };
      if (stFilter === 'A') {
        ynDef.samj_time_yn = 'Y'; ynDef.samj_day_yn = 'Y';
        ynDef.samj_week_yn = 'Y'; ynDef.samj_month_yn = 'Y';
      } else if (stFilter === 'T') ynDef.samj_time_yn  = 'Y';
      else if (stFilter === 'D') ynDef.samj_day_yn   = 'Y';
      else if (stFilter === 'W') ynDef.samj_week_yn  = 'Y';
      else if (stFilter === 'M') ynDef.samj_month_yn = 'Y';
      setData3(prev => [...prev, {
        _uid: ++uidRef.current, _is_new: true, _dirty: true,
        h_id: filters.h_id, s_id: filters.s_id, shop_id: 'ALL',
        samj_id: '', samj_nm: '', live_yn: 'Y', sort_no: 0,
        ...ynDef,
        if_id: '', memo: '', info: '',
      }]);
    }
  };

  /* ── 삭제 ── */
  const doDelete = () => {
    const filteredArr = activeTab === 0 ? filtered1Ref.current
                      : activeTab === 1 ? filtered2Ref.current
                      : filtered3Ref.current;
    if (selectedIdx < 0 || selectedIdx >= filteredArr.length) {
      showMsg('삭제할 행을 선택하세요.', 'warning'); return;
    }
    const target = filteredArr[selectedIdx];

    if (target._is_new) {
      // 신규행은 클라이언트만 제거
      const setFn = activeTab === 0 ? setData1 : activeTab === 1 ? setData2 : setData3;
      setFn(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }

    let url, body, label;
    if (activeTab === 0) {
      url = '/api/shop-audit-cret/audit-delete';
      body = { h_id: target.h_id, s_id: target.s_id, sa_st: target.sa_st, sa_no: target.sa_no };
      label = `[${target.sa_st}/${target.sa_no}] ${target.sa_nm || ''}`;
    } else if (activeTab === 1) {
      url = '/api/shop-audit-cret/minor-delete';
      body = { h_id: target.h_id, s_id: target.s_id, samr_id: target.samr_id };
      label = `[${target.samr_id}] ${target.samr_nm || ''}`;
    } else {
      url = '/api/shop-audit-cret/major-delete';
      body = { h_id: target.h_id, s_id: target.s_id, samj_id: target.samj_id };
      label = `[${target.samj_id}] ${target.samj_nm || ''}`;
    }

    setConfirmDlg({
      show: true, type: 'error',
      message: `${label} 행을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다...');
        try {
          const res = await apiFetch(url, null,
            { method: 'POST', body: JSON.stringify(body) });
          if (!res) return;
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
    const dataArr = activeTab === 0 ? data1 : activeTab === 1 ? data2 : data3;
    const dirtyRows = dataArr.filter(r => r._dirty || r._is_new);
    if (dirtyRows.length === 0) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }

    // 유효성 검사 (탭별)
    if (activeTab === 0) {
      const noNm = dirtyRows.find(r => !(r.sa_nm || '').trim());
      if (noNm) { showMsg('내역이 입력되지 않은 행이 있습니다.', 'warning'); return; }
      const noSamr = dirtyRows.find(r => !(r.samr_id || '').trim());
      if (noSamr) { showMsg('분류가 선택되지 않은 행이 있습니다.', 'warning'); return; }
    } else if (activeTab === 1) {
      const noNm = dirtyRows.find(r => !(r.samr_nm || '').trim());
      if (noNm) { showMsg('분류명이 입력되지 않은 행이 있습니다.', 'warning'); return; }
    } else {
      const noNm = dirtyRows.find(r => !(r.samj_nm || '').trim());
      if (noNm) { showMsg('중분류명이 입력되지 않은 행이 있습니다.', 'warning'); return; }
    }

    const url = activeTab === 0 ? '/api/shop-audit-cret/audit-save'
              : activeTab === 1 ? '/api/shop-audit-cret/minor-save'
              : '/api/shop-audit-cret/major-save';

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다...');
        try {
          const res = await apiFetch(url, null, {
            method: 'POST',
            body: JSON.stringify({
              rows: dirtyRows, h_id: filters.h_id, s_id: filters.s_id,
            }),
          });
          if (!res) return;
          showMsg(`저장 완료: ${res.saved}건`, 'success');
          doSearch();
          // 분류 추가/수정 시 드롭다운도 새로고침
          if (activeTab !== 0) loadDddw();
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
    const filteredRef = activeTab === 0 ? filtered1Ref
                      : activeTab === 1 ? filtered2Ref
                      : filtered3Ref;
    const setFn = activeTab === 0 ? setData1 : activeTab === 1 ? setData2 : setData3;
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setFn(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, [activeTab]);

  /* ── 셀 더블클릭: checkbox/select 일괄 적용 (PB doubleclicked) ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const filteredRef = activeTab === 0 ? filtered1Ref
                      : activeTab === 1 ? filtered2Ref
                      : filtered3Ref;
    const setFn = activeTab === 0 ? setData1 : activeTab === 1 ? setData2 : setData3;
    const value = row[col.key];

    setConfirmDlg({
      show: true,
      message: `[${col.label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const filtered = filteredRef.current;
        const targetUids = new Set();
        for (let i = rowIdx; i < filtered.length; i++) targetUids.add(filtered[i]._uid);
        setFn(prev => prev.map(r =>
          targetUids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r
        ));
      },
    });
  }, [activeTab]);

  /* ── 탭 변경 ── */
  const handleTabChange = (idx) => {
    setActiveTab(idx);
    setSelectedIdx(-1);
  };

  /* ── 현재 탭 데이터/컬럼 ── */
  const curData     = activeTab === 0 ? filtered1 : activeTab === 1 ? filtered2 : filtered3;
  const curColumns  = activeTab === 0 ? columns1  : activeTab === 1 ? columns2  : columns3;
  const curSearched = activeTab === 0 ? searched1 : activeTab === 1 ? searched2 : searched3;
  const gridId      = activeTab === 0 ? 'dw_1'    : activeTab === 1 ? 'dw_2'    : 'dw_3';
  const excelName   = activeTab === 0 ? '체크리스트' : activeTab === 1 ? '체크소분류' : '체크중분류';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={onButton}
        >
          {/* 2열: 분류(중분류/소분류) + 조회유형 라디오 + 사용여부 라디오 */}
          <div className="filter-label">
            <label>중분류</label>
            <select className="filter-select"
                    value={filterSamj}
                    onChange={e => { setFilterSamj(e.target.value); setFilterSamr(''); }}>
              <option value="">전체</option>
              {majorDddw.map(o => <option key={o.samj_id} value={o.samj_id}>{o.samj_nm}</option>)}
            </select>
          </div>
          {activeTab === 0 && (
            <div className="filter-label">
              <label>소분류</label>
              <select className="filter-select"
                      value={filterSamr}
                      onChange={e => setFilterSamr(e.target.value)}>
                <option value="">전체</option>
                {minorDddw.map(o => <option key={o.samr_id} value={o.samr_id}>{o.samr_nm}</option>)}
              </select>
            </div>
          )}

          <span className="filter-label">조회유형</span>
          <div className="toolbar-radio-group">
            {ST_RADIOS.map(r => (
              <label key={r.value}>
                <input type="radio" checked={stFilter === r.value}
                       onChange={() => setStFilter(r.value)} />
                <span>{r.label}</span>
              </label>
            ))}
          </div>

          <div className="toolbar-radio-group">
            <label><input type="radio" checked={liveFilter === 'A'} onChange={() => setLiveFilter('A')} /><span>전체</span></label>
            <label><input type="radio" checked={liveFilter === 'Y'} onChange={() => setLiveFilter('Y')} /><span>사용</span></label>
            <label><input type="radio" checked={liveFilter === 'N'} onChange={() => setLiveFilter('N')} /><span>미사용</span></label>
          </div>
        </PageToolbar>
      </div>

      {/* 탭 헤더 */}
      <div style={{ display: 'flex', borderBottom: '1px solid #e5e7eb', background: '#f9fafb', padding: '0 8px' }}>
        <button type="button" style={tabStyle(activeTab === 0)} onClick={() => handleTabChange(0)}>체크리스트 등록</button>
        <button type="button" style={tabStyle(activeTab === 1)} onClick={() => handleTabChange(1)}>체크 분류 등록</button>
        <button type="button" style={tabStyle(activeTab === 2)} onClick={() => handleTabChange(2)}>체크 중분류 등록</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId={gridId}
          columns={curColumns}
          data={curData}
          onCellChange={handleCellChange}
          onCellDblClick={handleCellDblClick}
          onRowClick={(row, idx) => setSelectedIdx(idx)}
          showFooter
          emptyMessage={curSearched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          excelName={excelName}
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

export default ShopAuditCret;
