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
const OPT_LIVE = [
  { value: 'all', label: '전체보기' },
  { value: 'Y',   label: '재직중' },
  { value: 'N',   label: '퇴직자' },
];

/* 고용형태 코드 → 라벨 */
const EMP_ST_MAP = { E: '정직원', C: '계약직', A: '아르바이트' };

export default function SuserCret({ user, onClose }) {
  /* ── 필터/상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', shop_id: '',
  });
  const [liveFilter, setLiveFilter] = useState('Y');
  const [data, setData]         = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [loading, setLoading]   = useState(false);
  const [searched, setSearched] = useState(false);
  const [detailOpen, setDetailOpen] = useState(true);

  /* ── 드롭다운 옵션 (서버) ── */
  const [optStyle, setOptStyle] = useState([]);
  const [optAttb1, setOptAttb1] = useState([]);
  const [optAttb2, setOptAttb2] = useState([]);
  const [optAttb3, setOptAttb3] = useState([]);
  const [optAttb4, setOptAttb4] = useState([]);
  const [optMgr,   setOptMgr]   = useState([]);

  const uidRef = useRef(0);
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);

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
  }, [data, filters]);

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
        setLoading(true);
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
        setLoading(true);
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
        type={opts.type || 'text'}
        value={selected?.[key] ?? ''}
        disabled={!selected || opts.disabled}
        readOnly={opts.readOnly}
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
                {o.label}
              </label>
            ))}
          </div>
        </PageToolbar>
      </div>

      {/* ── 메인 영역: 좌측 그리드 + 우측 상세 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex' }}>
        {/* 좌측: 직원 목록 */}
        <div style={{ width: 330, flexShrink: 0, overflow: 'hidden' }}>
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_1"
            columns={LIST_COLUMNS}
            data={data}
            onRowClick={handleRowClick}
            selectedRow={selectedIdx}
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            showFooter={false}
          />
        </div>

        {/* 구분선 토글 */}
        <div
          style={{
            width: 8, cursor: 'pointer', background: '#e5e7eb',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 10, color: '#6b7280', userSelect: 'none', flexShrink: 0,
          }}
          onClick={() => setDetailOpen(p => !p)}
          title={detailOpen ? '상세 패널 닫기' : '상세 패널 열기'}
        >
          {detailOpen ? '▶' : '◀'}
        </div>

        {/* 우측: 상세 폼 */}
        {detailOpen && (
          <div className="suser-detail-panel" style={{
            flex: 1, minWidth: 0, overflow: 'auto',
            borderLeft: '1px solid #d1d5db', background: '#fafbfc',
            padding: '8px 12px', fontSize: 12,
          }}>
            {!selected ? (
              <div style={{ color: '#9ca3af', textAlign: 'center', marginTop: 40 }}>
                좌측에서 직원을 선택하거나 신규 버튼을 클릭하세요.
              </div>
            ) : (
              <>
                {/* ─── 기본 정보 ─── */}
                <DetailSection title="기본 정보" defaultOpen>
                  <div className="detail-row">
                    {renderInput('직원ID', 'suser_id', { disabled: true, inputStyle: { background: '#f3f4f6' } })}
                    {renderInput('직원명 *', 'suser_nm')}
                  </div>
                  <div className="detail-row">
                    {renderSelect('고용형태', 'suser_emp_st', OPT_EMP_ST)}
                    {renderSelect('성별', 'suser_sex', OPT_SEX)}
                  </div>
                  <div className="detail-row">
                    {renderSelect('재직여부', 'live_yn', OPT_YN)}
                    {renderCheck('마스터', 'suser_mst_yn')}
                  </div>
                  <div className="detail-row">
                    {renderCheck('배달담당', 'suser_dlr_yn')}
                    {renderCheck('생산담당', 'suser_prd_yn')}
                  </div>
                  <div className="detail-row">
                    {renderInput('정렬번호', 'sort_no', { type: 'number' })}
                    {renderInput('연동ID (IF)', 'if_id')}
                  </div>
                  {renderInput('메모', 'memo', { style: { gridColumn: '1 / -1' } })}
                  {renderInput('정보', 'info', { style: { gridColumn: '1 / -1' } })}
                </DetailSection>

                {/* ─── 보안 정보 ─── */}
                <DetailSection title="보안 정보">
                  <div className="detail-row">
                    {renderSelect('보안방식', 'suser_sct_st', OPT_SCT_ST)}
                    {renderInput('비밀번호', 'suser_sct_pw', { type: 'password' })}
                  </div>
                  <div className="detail-row">
                    {renderInput('카드번호', 'suser_card_nb')}
                    {renderInput('오픈금액', 'suser_open_amt', { type: 'number' })}
                  </div>
                </DetailSection>

                {/* ─── 인사 정보 ─── */}
                <DetailSection title="인사 정보">
                  <div className="detail-row">
                    {renderInput('입사일', 'suser_fm_dt', { type: 'date',
                      inputStyle: { width: '100%' },
                      // datetime → date 변환
                    })}
                    {renderInput('퇴사일', 'suser_to_dt', { type: 'date',
                      inputStyle: { width: '100%' },
                    })}
                  </div>
                  <div className="detail-row">
                    {renderInput('전화번호', 'suser_tel_nb')}
                    {renderInput('부전화번호', 'suser_tel_sub_nb')}
                  </div>
                  {renderInput('주소', 'suser_ads', { style: { gridColumn: '1 / -1' } })}
                  <div className="detail-row">
                    {renderInput('생년', 'suser_bir_yr', { inputStyle: { width: 70 } })}
                    {renderInput('생월일(MMDD)', 'suser_bir_md', { inputStyle: { width: 70 } })}
                  </div>
                  <div className="detail-row">
                    {renderSelect('음/양력', 'suser_bir_sl', OPT_BIR_SL)}
                    {renderInput('주민번호', 'suser_rgst_nb')}
                  </div>
                  <div className="detail-row">
                    {renderInput('사원증번호', 'suser_hcard_nb')}
                  </div>
                  <div className="detail-row">
                    {renderInput('사원증시작일', 'suser_hcard_fm_dt', { type: 'date' })}
                    {renderInput('사원증종료일', 'suser_hcard_to_dt', { type: 'date' })}
                  </div>
                </DetailSection>

                {/* ─── 분류 / 속성 ─── */}
                <DetailSection title="분류 / 속성">
                  <div className="detail-row">
                    {renderSelect('담당자(사업자)', 'susermr_bsn_id', optMgr)}
                    {renderSelect('담당자(직원)',  'susermr_emp_id', optMgr)}
                  </div>
                  <div className="detail-row">
                    {renderSelect('스타일', 'suser_style_id', optStyle)}
                    {renderSelect('속성1',  'suser_attb_id1',  optAttb1)}
                  </div>
                  <div className="detail-row">
                    {renderSelect('속성2', 'suser_attb_id2', optAttb2)}
                    {renderSelect('속성3', 'suser_attb_id3', optAttb3)}
                  </div>
                  <div className="detail-row">
                    {renderSelect('속성4', 'suser_attb_id4', optAttb4)}
                    {renderInput('외부연동ID', 'suser_otd_id')}
                  </div>
                </DetailSection>

                {/* ─── 등록/수정 이력 ─── */}
                <DetailSection title="이력">
                  <div className="detail-row">
                    {renderInput('등록자', 'cret_usrid', { disabled: true })}
                    {renderInput('등록일시', 'cret_dt',  { disabled: true })}
                  </div>
                  <div className="detail-row">
                    {renderInput('수정자', 'mod_usrid',  { disabled: true })}
                    {renderInput('수정일시', 'mod_dt',   { disabled: true })}
                  </div>
                </DetailSection>
              </>
            )}
          </div>
        )}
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
        .suser-detail-panel .detail-field {
          display: flex; flex-direction: column; gap: 2px;
        }
        .suser-detail-panel .detail-field label {
          font-size: 11px; color: #6b7280; font-weight: 500;
        }
        .suser-detail-panel .detail-field input,
        .suser-detail-panel .detail-field select {
          height: 26px; font-size: 12px; padding: 0 6px;
          border: 1px solid #d1d5db; border-radius: 3px;
          background: #fff; width: 100%;
        }
        .suser-detail-panel .detail-field input:disabled,
        .suser-detail-panel .detail-field select:disabled {
          background: #f3f4f6; color: #9ca3af;
        }
        .suser-detail-panel .detail-field-check label {
          display: flex; align-items: center; gap: 4px;
          font-size: 12px; cursor: pointer;
        }
        .suser-detail-panel .detail-field-check input[type="checkbox"] {
          width: 14px; height: 14px;
        }
        .suser-detail-panel .detail-row {
          display: grid; grid-template-columns: 1fr 1fr; gap: 6px;
          margin-bottom: 6px;
        }
        .suser-detail-panel .detail-field input[type="date"] {
          padding: 0 4px;
        }
      `}</style>
    </div>
  );
}


/* ── 접이식 섹션 컴포넌트 ── */
function DetailSection({ title, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ marginBottom: 6 }}>
      <div
        onClick={() => setOpen(p => !p)}
        style={{
          cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4,
          padding: '4px 0', borderBottom: '1px solid #e5e7eb',
          fontWeight: 600, fontSize: 12, color: '#374151', userSelect: 'none',
        }}
      >
        <span style={{ fontSize: 10 }}>{open ? '▼' : '▶'}</span>
        {title}
      </div>
      {open && (
        <div style={{ padding: '6px 0' }}>
          {children}
        </div>
      )}
    </div>
  );
}
