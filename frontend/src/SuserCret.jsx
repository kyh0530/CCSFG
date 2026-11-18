/**
 * 직원 등록 (SuserCret.jsx)
 * PB w_suser_cret 변환
 *
 * 구조: 좌측 직원 목록 그리드(dw_1) + 우측 직원 상세 폼(dw_2)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_suser_cret';

/* ── 좌측 목록 컬럼 ── */
const LIST_COLUMNS = [
  { key: 'suser_id',   label: '직원ID',   width: 65 },
  { key: 'suser_nm',   label: '직원명',   width: 100 },
  { key: 'suser_emp_st_nm', label: '고용형태', width: 70 },
  { key: 'live_yn',    label: '재직',     width: 40 },
  { key: 'sort_no',    label: '순서',     width: 45, type: 'num', noSum: true },
];

/* ── 드롭다운 옵션 정의 ── */
const OPT_EMP_ST = [
  { value: 'E', label: '정직원' },
  { value: 'C', label: '계약직' },
  { value: 'A', label: '아르바이트' },
];
const OPT_SCT_ST = [
  { value: 'P', label: '비밀번호' },
  { value: 'F', label: '지문인식' },
  { value: 'C', label: '보안카드' },
];
const OPT_SEX = [
  { value: 'M', label: '남자' },
  { value: 'F', label: '여자' },
];
const OPT_BIR_SL = [
  { value: 'S', label: 'S (양력)' },
  { value: 'L', label: 'L (음력)' },
];
const OPT_YN = [
  { value: 'Y', label: 'Y' },
  { value: 'N', label: 'N' },
];
const OPT_LIVE = [   // [2026-11-18 PB 대조] 이름 PB w_suser_cret rb_1~3 그대로 (처음 값 = 근무자)
  { value: 'all', label: '전체조회' },
  { value: 'Y',   label: '근무자' },
  { value: 'N',   label: '퇴사자' },
];

/* 고용형태 코드 → 라벨 */
const EMP_ST_MAP = { E: '정직원', C: '계약직', A: '아르바이트' };

/* datetime(ISO) · YYYYMMDD → <input type="date">가 인식하는 YYYY-MM-DD
   (컬럼이 datetime이라 '2026-07-31T00:00:00' 형태면 date input이 빈칸으로 표시됨) */
const toDateInput = (v) => {
  if (!v) return '';
  const s = String(v);
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  return s.slice(0, 10);
};

export default function SuserCret({ user, onClose }) {
  /* ── 필터/상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', shop_id: user?.shop_id || '',
  });
  const [liveFilter, setLiveFilter] = useState('Y');
  const [data, setData]         = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [loading, setLoading]   = useState(false);
  const [searched, setSearched] = useState(false);
  /* ── 드롭다운 옵션 (서버) ── */
  const [optStyle, setOptStyle] = useState([]);
  const [optAttb1, setOptAttb1] = useState([]);
  const [optAttb2, setOptAttb2] = useState([]);
  const [optAttb3, setOptAttb3] = useState([]);
  const [optAttb4, setOptAttb4] = useState([]);
  const [optMgr,      setOptMgr]      = useState([]);
  const [optMinorBsn, setOptMinorBsn] = useState([]);
  const [optMinorEmp, setOptMinorEmp] = useState([]);

  const uidRef = useRef(0);
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const susernameInputRef = useRef(null);
  const focusOnNewRef = useRef(false);

  /* ── AlertDialog / ConfirmDialog ── */
  const [alertMsg,  setAlertMsg]  = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 선택 행 ── */
  const selected = useMemo(() => {
    if (selectedIdx < 0 || selectedIdx >= data.length) return null;
    return data[selectedIdx];
  }, [data, selectedIdx]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning'); return;
    }
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    setLoading(true);
    try {
      const result = await apiFetchRaw('/api/suser-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: filters.shop_id,
        live_yn: liveFilter,
      }, { signal: ctrl.signal });
      if (!result) return;
      const rows = (result || []).map(r => ({
        ...r,
        suser_emp_st_nm: EMP_ST_MAP[r.suser_emp_st] || r.suser_emp_st,
        _uid: ++uidRef.current,
      }));
      setData(rows);
      setSearched(true);
      setSelectedIdx(rows.length > 0 ? 0 : -1);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, liveFilter]);

  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  /* ── 브랜드/매장 변경 시 자동 조회 ── */
  const initialLoadRef = useRef(true);
  useEffect(() => {
    if (initialLoadRef.current) { initialLoadRef.current = false; return; }
    if (filters.s_id && filters.shop_id && filters.shop_id !== 'ALL') doSearch();
  }, [filters.s_id, filters.shop_id]);

  /* ── 옵션 로드 (매장 선택 시) ── */
  useEffect(() => {
    if (!filters.h_id || !filters.s_id || !filters.shop_id || filters.shop_id === 'ALL') return;
    const ctrl = new AbortController();
    (async () => {
      try {
        const opt = await apiFetchRaw('/api/suser-cret/options', {
          h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        }, { signal: ctrl.signal });
        if (!opt) return;
        const empty = [{ value: '', label: '(없음)' }];
        setOptStyle([...empty, ...(opt.style || [])]);
        setOptAttb1([...empty, ...(opt.attb1 || [])]);
        setOptAttb2([...empty, ...(opt.attb2 || [])]);
        setOptAttb3([...empty, ...(opt.attb3 || [])]);
        setOptAttb4([...empty, ...(opt.attb4 || [])]);
        setOptMgr([...empty, ...(opt.mgr || [])]);
        setOptMinorBsn([...empty, ...(opt.minor_bsn || [])]);
        setOptMinorEmp([...empty, ...(opt.minor_emp || [])]);
      } catch { /* abort */ }
    })();
    return () => ctrl.abort();
  }, [filters.h_id, filters.s_id, filters.shop_id]);

  /* ── 신규 ── */
  const doNew = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning'); return;
    }
    const newRow = {
      _uid: ++uidRef.current,
      _dirty: true,
      _isNew: true,
      h_id: filters.h_id,
      s_id: filters.s_id,
      shop_id: filters.shop_id,
      suser_id: '',
      suser_nm: '',
      susermr_bsn_id: '',
      susermr_emp_id: '',
      suser_sct_st: 'P',
      suser_sct_pw: '',
      suser_card_nb: '',
      sct_id: '1',
      suser_mst_yn: 'N',
      suser_open_amt: 0,
      suser_img: '',
      suser_dlr_yn: 'N',
      suser_sex: 'M',
      suser_emp_st: 'E',
      suser_emp_st_nm: '정직원',
      suser_fm_dt: '',
      suser_to_dt: '',
      suser_rgst_nb: '',
      suser_bir_yr: '',
      suser_bir_md: '',
      suser_bir_sl: 'S',
      suser_tel_nb: '',
      suser_tel_sub_nb: '',
      suser_ads: '',
      suser_hcard_nb: '',
      suser_hcard_fm_dt: '',
      suser_hcard_to_dt: '',
      live_yn: 'Y',
      if_id: '',
      memo: '',
      info: '',
      sort_no: (data.length + 1) * 10,
      suser_otd_id: '',
      suser_style_id: '',
      suser_attb_id1: '',
      suser_attb_id2: '',
      suser_attb_id3: '',
      suser_attb_id4: '',
      suser_prd_yn: 'N',
    };
    setData(prev => [...prev, newRow]);
    setSelectedIdx(data.length);
    focusOnNewRef.current = true;
  }, [data, filters]);

  /* ── 신규 행 추가 후 직원명 input에 자동 포커스 ── */
  useEffect(() => {
    if (focusOnNewRef.current && selected?._isNew) {
      focusOnNewRef.current = false;
      susernameInputRef.current?.focus();
      susernameInputRef.current?.select?.();
    }
  }, [selected]);

  /* ── 상세 폼 필드 변경 ── */
  const handleDetailChange = useCallback((key, value) => {
    if (selectedIdx < 0) return;
    setData(prev => prev.map((r, i) => {
      if (i !== selectedIdx) return r;
      const updated = { ...r, [key]: value, _dirty: true };
      // 고용형태 변경 시 목록 표시명도 동기화
      if (key === 'suser_emp_st') updated.suser_emp_st_nm = EMP_ST_MAP[value] || value;
      return updated;
    }));
  }, [selectedIdx]);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    const dirtyRows = data.filter(r => r._dirty);
    if (dirtyRows.length === 0) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }

    // 유효성 검증 (PB ue_dw_validation)
    for (let i = 0; i < dirtyRows.length; i++) {
      const r = dirtyRows[i];
      if (!r.suser_nm || !r.suser_nm.trim()) {
        showMsg(`${i + 1}번 행: 직원명을 입력하세요.`, 'warning');
        return;
      }
    }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetchRaw('/api/suser-cret/save', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id,
              shop_id: filters.shop_id, rows: dirtyRows,
            }),
          });
          if (res) {
            showMsg(`저장 완료: ${res.saved}건`, 'success');
            doSearch();
          }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, filters, doSearch]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    if (!selected) { showMsg('삭제할 직원을 선택하세요.', 'warning'); return; }
    if (selected._isNew) {
      setData(prev => prev.filter((_, i) => i !== selectedIdx));
      setSelectedIdx(prev => Math.max(0, Math.min(prev, data.length - 2)));
      return;
    }
    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${selected.suser_id}] ${selected.suser_nm}\n삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetchRaw('/api/suser-cret/delete', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              h_id: selected.h_id, s_id: selected.s_id,
              shop_id: selected.shop_id, suser_id: selected.suser_id,
            }),
          });
          if (res) { showMsg('삭제 완료', 'success'); doSearch(); }
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selected, selectedIdx, data, doSearch]);

  /* ── 버튼 핸들러 ── */
  const onButton = useCallback((btn) => {
    switch (btn) {
      case 'new':    doNew();    break;
      case 'search': doSearch(); break;
      case 'save':   doSave();   break;
      case 'delete': doDelete(); break;
      case 'close':  onClose?.(); break;
    }
  }, [doNew, doSearch, doSave, doDelete, onClose]);

  /* ── 행 클릭 ── */
  const handleRowClick = useCallback((row, idx) => {
    setSelectedIdx(idx);
  }, []);

  /* ── 렌더 헬퍼 ── */
  const renderInput = (label, key, opts = {}) => (
    <div className="detail-field" style={opts.style}>
      <label>{label}</label>
      <input
        ref={opts.inputRef}
        type={opts.type || 'text'}
        value={opts.type === 'date' ? toDateInput(selected?.[key]) : (selected?.[key] ?? '')}
        disabled={!selected || opts.disabled}
        readOnly={opts.readOnly}
        placeholder={opts.placeholder}
        className={opts.className}
        style={opts.inputStyle}
        onChange={e => handleDetailChange(key, opts.type === 'number'
          ? Number(e.target.value) : e.target.value)}
      />
    </div>
  );

  const renderSelect = (label, key, options, opts = {}) => (
    <div className="detail-field" style={opts.style}>
      <label>{label}</label>
      <select
        value={selected?.[key] ?? ''}
        disabled={!selected || opts.disabled}
        onChange={e => handleDetailChange(key, e.target.value)}
      >
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );

  const renderCheck = (label, key) => (
    <div className="detail-field detail-field-check">
      <label>
        <input type="checkbox" checked={(selected?.[key] ?? 'N') === 'Y'}
          disabled={!selected}
          onChange={e => handleDetailChange(key, e.target.checked ? 'Y' : 'N')} />
        {label}
      </label>
    </div>
  );

  /* ── 렌더 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={onButton}
          menuId={MENU_ID}
        >
          <div className="toolbar-radio-group">
            {OPT_LIVE.map(o => (
              <label key={o.value}>
                <input type="radio" name="live_filter"
                  checked={liveFilter === o.value}
                  onChange={() => setLiveFilter(o.value)} />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
        </PageToolbar>
      </div>

      {/* ── 메인 영역: 좌측 그리드 + 우측 상세 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', gap: 6, padding: '0 6px 6px 0' }}>
        {/* 좌측: 직원 목록 */}
        <div style={{ width: 280, flexShrink: 0, overflow: 'hidden' }}>
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_1"
            columns={LIST_COLUMNS}
            data={data}
            onRowClick={handleRowClick}
            selectedRowIndex={selectedIdx}
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            showFooter={false}
          />
        </div>

        {/* 우측: 상세 폼 */}
        <div className="suser-detail-panel" style={{
            flex: 1, minWidth: 0, overflow: 'auto',
            background: '#f0f2f5',
            borderRadius: 10,
            boxShadow: '0 2px 8px rgba(0,0,0,.08), 0 0 0 1px rgba(0,0,0,.04)',
            padding: '10px 14px', fontSize: 12,
          }}>
            {!selected ? (
              <div style={{ color: '#9ca3af', textAlign: 'center', marginTop: 40 }}>
                좌측에서 직원을 선택하거나 신규 버튼을 클릭하세요.
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px 8px' }}>
                  <div style={{ display: 'flex', gap: 12, fontSize: 10, color: '#94a3b8' }}>
                    <span>본사 {selected.h_id || '-'}</span>
                    <span>브랜드 {selected.s_id || '-'}</span>
                    <span>매장 {selected.shop_id || '-'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    {/* 마스터 체크 */}
                    <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontSize: 12, fontWeight: 500, color: '#334155' }}>
                      <input type="checkbox" checked={(selected?.suser_mst_yn ?? 'N') === 'Y'}
                        onChange={e => handleDetailChange('suser_mst_yn', e.target.checked ? 'Y' : 'N')}
                        style={{ width: 15, height: 15, accentColor: '#3b82f6' }} />
                      마스터
                    </label>
                    {/* 재직여부 토글 */}
                    <div
                      onClick={() => handleDetailChange('live_yn', selected.live_yn === 'Y' ? 'N' : 'Y')}
                      style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', userSelect: 'none' }}
                    >
                      <div style={{
                        width: 36, height: 20, borderRadius: 10,
                        background: (selected?.live_yn ?? 'N') === 'Y' ? '#3b82f6' : '#d1d5db',
                        position: 'relative', transition: 'background .2s',
                      }}>
                        <div style={{
                          width: 16, height: 16, borderRadius: '50%', background: '#fff',
                          position: 'absolute', top: 2,
                          left: (selected?.live_yn ?? 'N') === 'Y' ? 18 : 2,
                          transition: 'left .2s',
                          boxShadow: '0 1px 3px rgba(0,0,0,.2)',
                        }} />
                      </div>
                      <span style={{ fontSize: 12, fontWeight: 500, color: (selected?.live_yn ?? 'N') === 'Y' ? '#3b82f6' : '#94a3b8' }}>
                        {(selected?.live_yn ?? 'N') === 'Y' ? '재직' : '퇴직'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* ─── 기본 정보 ─── */}
                <DetailSection title="기본 정보" defaultOpen>
                  <div className="detail-row">
                    {renderInput('직원ID', 'suser_id', {
                      disabled: !selected?._isNew,
                      placeholder: selected?._isNew ? '비어있으면 자동 생성' : '',
                      className: 'placeholder-faint',
                    })}
                    {renderInput('직원명 *', 'suser_nm', { inputRef: susernameInputRef })}
                    {renderSelect('고용형태', 'suser_emp_st', OPT_EMP_ST)}
                  </div>
                  <div className="detail-row">
                    {renderSelect('성별', 'suser_sex', OPT_SEX)}
                    {renderSelect('판매분류', 'susermr_bsn_id', optMinorBsn)}
                    {renderSelect('근태분류', 'susermr_emp_id', optMinorEmp)}
                  </div>
                  <div className="detail-row">
                    {renderInput('순서', 'sort_no', { type: 'number' })}
                    {renderInput('연동ID (사번)', 'if_id')}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {renderInput('메모', 'memo')}
                    {renderInput('정보', 'info')}
                  </div>
                </DetailSection>

                {/* ─── 보안 정보 ─── */}
                <DetailSection title="보안 정보">
                  <div className="detail-row">
                    {renderSelect('보안방식', 'suser_sct_st', OPT_SCT_ST)}
                    {renderInput('비밀번호', 'suser_sct_pw', { type: 'password' })}
                    {renderInput('카드번호', 'suser_card_nb')}
                  </div>
                  <div className="detail-row">
                    {renderInput('오픈금액', 'suser_open_amt', { type: 'number' })}
                    {renderCheck('배달담당', 'suser_dlr_yn')}
                    {renderCheck('생산담당', 'suser_prd_yn')}
                  </div>
                </DetailSection>

                {/* ─── 인사 정보 ─── */}
                <DetailSection title="인사 정보">
                  <div className="detail-row">
                    {renderInput('입사일', 'suser_fm_dt', { type: 'date' })}
                    {renderInput('퇴사일', 'suser_to_dt', { type: 'date' })}
                  </div>
                  <div className="detail-row">
                    {renderInput('전화번호', 'suser_tel_nb')}
                    {renderInput('부전화번호', 'suser_tel_sub_nb')}
                    {renderInput('주민번호', 'suser_rgst_nb')}
                  </div>
                  {/* 생년월일 그룹 */}
                  <div className="birth-group">
                    <label className="birth-group-label">생년월일</label>
                    <div className="birth-group-fields">
                      <input type="text" placeholder="YYYY" className="placeholder-faint"
                        value={selected?.suser_bir_yr ?? ''}
                        disabled={!selected} style={{ width: 60 }}
                        onChange={e => handleDetailChange('suser_bir_yr', e.target.value)} />
                      <span className="birth-sep">-</span>
                      <input type="text" placeholder="MMDD" className="placeholder-faint"
                        value={selected?.suser_bir_md ?? ''}
                        disabled={!selected} style={{ width: 55 }}
                        onChange={e => handleDetailChange('suser_bir_md', e.target.value)} />
                      <select value={selected?.suser_bir_sl ?? 'S'} disabled={!selected}
                        onChange={e => handleDetailChange('suser_bir_sl', e.target.value)}>
                        {OPT_BIR_SL.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </div>
                  </div>
                  {renderInput('주소', 'suser_ads', { style: { gridColumn: '1 / -1' } })}
                  <div className="detail-row">
                    {renderInput('보건증번호', 'suser_hcard_nb')}
                    {renderInput('보건증발급일', 'suser_hcard_fm_dt', { type: 'date' })}
                    {renderInput('보건증만료일', 'suser_hcard_to_dt', { type: 'date' })}
                  </div>
                </DetailSection>

                {/* ─── 분류 / 속성 (비활성 – 컬럼 용도 확인 필요) ─── */}
                {/*
                <DetailSection title="분류 / 속성">
                  <div className="detail-row">
                    {renderSelect('담당자(사업자)', 'susermr_bsn_id', optMgr)}
                    {renderSelect('담당자(직원)',  'susermr_emp_id', optMgr)}
                    {renderSelect('스타일', 'suser_style_id', optStyle)}
                  </div>
                  <div className="detail-row">
                    {renderSelect('속성1',  'suser_attb_id1',  optAttb1)}
                    {renderSelect('속성2', 'suser_attb_id2', optAttb2)}
                    {renderSelect('속성3', 'suser_attb_id3', optAttb3)}
                  </div>
                  <div className="detail-row">
                    {renderSelect('속성4', 'suser_attb_id4', optAttb4)}
                    {renderInput('외부연동ID', 'suser_otd_id')}
                  </div>
                </DetailSection>
                */}

                {/* ─── 등록/수정 정보 ─── */}
                <div style={{ display: 'flex', gap: 16, padding: '8px 4px 4px', fontSize: 10, color: '#94a3b8' }}>
                  <span>등록: {selected.cret_usrid || '-'} ({selected.cret_dt ? String(selected.cret_dt).slice(0, 16).replace('T', ' ') : '-'})</span>
                  <span>수정: {selected.mod_usrid || '-'} ({selected.mod_dt ? String(selected.mod_dt).slice(0, 16).replace('T', ' ') : '-'})</span>
                </div>
              </>
            )}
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

      <style>{`
        .suser-detail-panel .detail-section {
          background: #fff;
          border-radius: 8px;
          margin-bottom: 10px;
          box-shadow: 0 1px 3px rgba(0,0,0,.06), 0 0 0 1px rgba(0,0,0,.04);
          overflow: hidden;
        }
        .suser-detail-panel .detail-section-hdr {
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 8px 12px;
          background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
          border-bottom: 1px solid #e2e8f0;
          font-weight: 700;
          font-size: 12px;
          color: #1e293b;
          user-select: none;
          letter-spacing: -0.3px;
        }
        .suser-detail-panel .detail-section-hdr:hover {
          background: linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%);
        }
        .suser-detail-panel .detail-section-hdr .hdr-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 20px; height: 20px;
          border-radius: 5px;
          background: #3b82f6;
          color: #fff;
          font-size: 10px;
          flex-shrink: 0;
        }
        .suser-detail-panel .detail-section-hdr .hdr-arrow {
          margin-left: auto;
          font-size: 9px;
          color: #94a3b8;
          transition: transform .15s;
        }
        .suser-detail-panel .detail-section-body {
          padding: 10px 12px 6px;
        }
        .suser-detail-panel .birth-group {
          display: flex; flex-direction: column; gap: 2px; margin-bottom: 6px;
        }
        .suser-detail-panel .birth-group-label {
          font-size: 10px; color: #64748b; font-weight: 600;
          text-transform: uppercase; letter-spacing: 0.3px;
        }
        .suser-detail-panel .birth-group-fields {
          display: flex; align-items: center; gap: 4px;
        }
        .suser-detail-panel .birth-group-fields input,
        .suser-detail-panel .birth-group-fields select {
          height: 28px; font-size: 12px;
          border: 1px solid #e2e8f0; border-radius: 6px;
          padding: 0 8px; background: #fff; box-sizing: border-box;
          transition: border-color .15s, box-shadow .15s;
          color: #1e293b;
        }
        .suser-detail-panel .birth-group-fields input:focus,
        .suser-detail-panel .birth-group-fields select:focus {
          outline: none; border-color: #3b82f6;
          box-shadow: 0 0 0 3px rgba(59,130,246,.12);
        }
        .suser-detail-panel .birth-group-fields input:disabled,
        .suser-detail-panel .birth-group-fields select:disabled {
          background: #f8fafc; color: #94a3b8; border-color: #f1f5f9;
        }
        .suser-detail-panel .birth-sep {
          color: #94a3b8; font-weight: 500;
        }
        .suser-detail-panel .birth-group-fields input::placeholder {
          color: #cbd5e1;
        }
        .suser-detail-panel .detail-field {
          display: flex; flex-direction: column; gap: 2px; margin-bottom: 6px;
        }
        .suser-detail-panel .detail-field > label {
          font-size: 10px; color: #64748b; font-weight: 600; white-space: nowrap;
          text-transform: uppercase; letter-spacing: 0.3px;
        }
        .suser-detail-panel .detail-field input,
        .suser-detail-panel .detail-field select {
          height: 28px; font-size: 12px;
          border: 1px solid #e2e8f0; border-radius: 6px;
          padding: 0 8px; background: #fff; width: 100%; box-sizing: border-box;
          transition: border-color .15s, box-shadow .15s;
          color: #1e293b;
        }
        .suser-detail-panel .detail-field input:focus,
        .suser-detail-panel .detail-field select:focus {
          outline: none;
          border-color: #3b82f6;
          box-shadow: 0 0 0 3px rgba(59,130,246,.12);
        }
        .suser-detail-panel .detail-field input:read-only {
          background: #f8fafc; color: #64748b; border-color: #f1f5f9;
        }
        .suser-detail-panel .detail-field input:disabled,
        .suser-detail-panel .detail-field select:disabled {
          background: #f8fafc; color: #94a3b8; border-color: #f1f5f9;
        }
        .suser-detail-panel .detail-field-check {
          display: flex; align-items: center; min-height: 28px; margin-top: auto;
        }
        .suser-detail-panel .detail-field-check label {
          display: flex; align-items: center; gap: 6px; font-size: 12px;
          cursor: pointer; color: #334155; font-weight: 500;
          padding: 4px 8px; border-radius: 6px;
          transition: background .15s;
        }
        .suser-detail-panel .detail-field-check label:hover {
          background: #f1f5f9;
        }
        .suser-detail-panel .detail-field-check input[type="checkbox"] {
          width: 15px; height: 15px; accent-color: #3b82f6; border-radius: 3px;
        }
        .suser-detail-panel .detail-row {
          display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;
        }
      `}</style>
    </div>
  );
}


/* ── 섹션별 아이콘 매핑 ── */
const SECTION_ICONS = {
  '기본 정보': 'U',
  '보안 정보': 'K',
  '인사 정보': 'P',
  '분류 / 속성': 'A',
};
const SECTION_COLORS = {
  '기본 정보': '#3b82f6',
  '보안 정보': '#ef4444',
  '인사 정보': '#10b981',
  '분류 / 속성': '#8b5cf6',
};

/* ── 접이식 섹션 컴포넌트 ── */
function DetailSection({ title, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  const color = SECTION_COLORS[title] || '#3b82f6';
  return (
    <div className="detail-section">
      <div className="detail-section-hdr" onClick={() => setOpen(p => !p)}>
        <span className="hdr-icon" style={{ background: color }}>
          {SECTION_ICONS[title] || '#'}
        </span>
        {title}
        <span className="hdr-arrow" style={{ transform: open ? 'rotate(180deg)' : 'rotate(0)' }}>▼</span>
      </div>
      {open && (
        <div className="detail-section-body">
          {children}
        </div>
      )}
    </div>
  );
}
