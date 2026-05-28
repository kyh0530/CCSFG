/**
 * 품절상품 관리 (GoodsSoldoutMng.jsx)
 * PB w_goods_soldout_mng 변환
 *
 * 기능: 상품의 품절상태, 사용여부, 영업시간, 요일별 판매여부 등을 일괄 관리
 * 필터: 상품분류(대/중/소) 드롭다운, 상품명/ID 검색, 사용상태 라디오버튼
 * 더블클릭: checkbox/select 컬럼 → 해당 행~끝까지 일괄 적용
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import ClearableInput, { INPUT_STYLE as inputStyle } from './ClearableInput';

const MENU_ID = 'm_goods_soldout_mng';

/* ── 셀렉트 공통 스타일 ── */
const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', maxWidth: 140 };

/* datetime → YYYY-MM-DD HH:MM:SS */
const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 품절상품 그리드 컬럼 (SRD visible="1" 기반) ── */
const BASE_COLUMNS = [
  { key: 'gd_id',         label: 'ID',         width: 80 },
  { key: 'gd_nm',         label: '상품명',      width: 220 },
  { key: 'live_yn',       label: '사용',        width: 50, align: 'center', type: 'checkbox' },
  { key: 'gd_dp_spc_yn',  label: '품절 상태',   width: 100, type: 'select', editable: true, options: [
    { value: 'N', label: '기본' }, { value: 'P', label: '품절' },
    { value: 'W', label: '준비중' }, { value: 'B', label: '베스트' }, { value: 'Y', label: '공백' },
  ] },
  { key: 'gd_uc',         label: '판매 단가',   width: 90, type: 'num', noSum: true },
  { key: 'gdmr_id',       label: '소분류',      width: 130, type: 'select', _dddw: true },
  { key: 'gd_bsn_h_yn',   label: '매장',        width: 50, align: 'center', type: 'checkbox' },
  { key: 'gd_bsn_p_yn',   label: '포장',        width: 50, align: 'center', type: 'checkbox' },
  { key: 'gd_bsn_fm_tm',  label: '시작시간',    width: 70, editable: true, align: 'center' },
  { key: 'gd_bsn_to_tm',  label: '종료시간',    width: 70, editable: true, align: 'center' },
  { key: 'gd_mon_yn',     label: '월',          width: 40, align: 'center', type: 'checkbox' },
  { key: 'gd_tue_yn',     label: '화',          width: 40, align: 'center', type: 'checkbox' },
  { key: 'gd_wed_yn',     label: '수',          width: 40, align: 'center', type: 'checkbox' },
  { key: 'gd_thu_yn',     label: '목',          width: 40, align: 'center', type: 'checkbox' },
  { key: 'gd_fri_yn',     label: '금',          width: 40, align: 'center', type: 'checkbox' },
  { key: 'gd_sat_yn',     label: '토',          width: 40, align: 'center', type: 'checkbox' },
  { key: 'gd_sun_yn',     label: '일',          width: 40, align: 'center', type: 'checkbox' },
  { key: 'cret_usrid',    label: '등록ID',      width: 80 },
  { key: 'cret_dt',       label: '등록일자',    width: 140, align: 'center', format: dtFmt },
  { key: 'mod_usrid',     label: '수정ID',      width: 80 },
  { key: 'mod_dt',        label: '수정일자',    width: 140, align: 'center', format: dtFmt },
];

export default function GoodsSoldoutMng({ user, onClose }) {
  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || '',
  });
  const [liveFilter, setLiveFilter] = useState('Y');  // 'ALL'=전체, 'Y'=판매, 'N'=중지
  const [gdNm, setGdNm] = useState('');
  const [gdId, setGdId] = useState('');
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* 상품분류 필터 (대/중/소) */
  const [gdhList, setGdhList] = useState([]);
  const [gdmjList, setGdmjList] = useState([]);
  const [gdmrList, setGdmrList] = useState([]);
  const [gdFilter, setGdFilter] = useState({ gdh_id: '', gdmj_id: '', gdmr_id: '' });

  /* _uid / _dirty 추적 */
  const uidRef = useRef(0);
  const { apiFetch } = useAbort();

  /* ── 검색·분류 AbortController (§9) ── */
  const searchCtrlRef = useRef(null);
  const catCtrlRef = useRef(null);
  useEffect(() => () => {
    searchCtrlRef.current?.abort();
    catCtrlRef.current?.abort();
  }, []);

  /* ── 분류 드롭다운 조회 (Promise.all + 공유 AbortController) ── */
  const loadCategories = useCallback(async (h_id, s_id, shop_id) => {
    if (!h_id || !s_id || !shop_id || shop_id === 'ALL') return;
    catCtrlRef.current?.abort();
    const ctrl = new AbortController();
    catCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    try {
      const [gdh, gdmj, gdmr] = await Promise.all([
        apiFetchRaw('/api/goods-cret/gdh', { h_id, s_id, shop_id }, opts),
        apiFetchRaw('/api/goods-cret/gdmj', { h_id, s_id, shop_id, gdh_id: '' }, opts),
        apiFetchRaw('/api/goods-cret/gdmr', { h_id, s_id, shop_id, gdmj_id: '' }, opts),
      ]);
      setGdhList(gdh || []);
      setGdmjList(gdmj || []);
      setGdmrList(gdmr || []);
    } catch (e) { if (e.name !== 'AbortError') { /* ignore */ } }
  }, []);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.', 'warning'); return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/goods-soldout-mng/list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      });
      if (!res) return;
      setData((res || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, apiFetch]);

  /* 브랜드/매장 변경 시 자동 조회 (PB itemchanged) */
  useEffect(() => {
    if (filters.s_id && filters.shop_id && filters.shop_id !== 'ALL') {
      loadCategories(filters.h_id, filters.s_id, filters.shop_id);
      doSearch();
    }
  }, [filters.s_id, filters.shop_id]);

  /* ── 프론트 필터링 ── */
  const filteredData = useMemo(() => {
    let rows = data;
    // 사용상태 필터 (라디오)
    if (liveFilter !== 'ALL') {
      rows = rows.filter(r => r.live_yn === liveFilter);
    }
    // 대분류 필터
    if (gdFilter.gdh_id) {
      rows = rows.filter(r => r.gdh_id === gdFilter.gdh_id);
    }
    // 중분류 필터
    if (gdFilter.gdmj_id) {
      rows = rows.filter(r => r.gdmj_id === gdFilter.gdmj_id);
    }
    // 소분류 필터
    if (gdFilter.gdmr_id) {
      rows = rows.filter(r => r.gdmr_id === gdFilter.gdmr_id);
    }
    // 상품명 검색
    if (gdNm.trim()) {
      const kw = gdNm.trim().toUpperCase();
      rows = rows.filter(r => (r.gd_nm || '').toUpperCase().includes(kw));
    }
    // ID 검색
    if (gdId.trim()) {
      const kw = gdId.trim().toUpperCase();
      rows = rows.filter(r => (r.gd_id || '').toUpperCase() === kw);
    }
    return rows;
  }, [data, liveFilter, gdFilter, gdNm, gdId]);

  /* filteredRef: 셀 편집 시 원본 매칭 */
  const filteredRef = useRef(filteredData);
  filteredRef.current = filteredData;

  /* ── 셀 변경 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── 더블클릭: checkbox/select → 해당 행~끝 일괄 적용 (PB doubleclicked) ── */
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

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    const dirtyRows = data.filter(r => r._dirty);
    if (dirtyRows.length < 1) {
      showMsg('변경된 데이터가 없습니다.', 'warning'); return;
    }
    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/goods-soldout-mng/save', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rows: dirtyRows }),
          });
          if (!res) return;
          showMsg(`저장 완료: ${res.saved || dirtyRows.length}건`, 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, apiFetch, doSearch]);

  /* ── 분류 필터 변경 핸들러 ── */
  const handleGdFilterChange = (key, val) => {
    setGdFilter(prev => {
      const next = { ...prev, [key]: val };
      // 대분류 변경 시 중/소 초기화
      if (key === 'gdh_id') { next.gdmj_id = ''; next.gdmr_id = ''; }
      // 중분류 변경 시 소 초기화
      if (key === 'gdmj_id') { next.gdmr_id = ''; }
      return next;
    });
  };

  /* 중분류 목록: 선택된 대분류로 필터 */
  const filteredGdmj = useMemo(() => {
    if (!gdFilter.gdh_id) return gdmjList;
    return gdmjList.filter(m => m.gdh_id === gdFilter.gdh_id || !m.gdh_id);
  }, [gdmjList, gdFilter.gdh_id]);

  /* 소분류 목록: 선택된 중분류로 필터 */
  const filteredGdmr = useMemo(() => {
    if (!gdFilter.gdmj_id) return gdmrList;
    return gdmrList.filter(m => m.gdmj_id === gdFilter.gdmj_id || !m.gdmj_id);
  }, [gdmrList, gdFilter.gdmj_id]);

  /* ── 컬럼에 소분류 DDDW 옵션 주입 ── */
  const columns = useMemo(() => {
    const gdmrOptions = gdmrList.map(g => ({ value: g.gdmr_id, label: g.gdmr_nm }));
    return BASE_COLUMNS.map(col => {
      if (col._dddw && col.key === 'gdmr_id') return { ...col, options: gdmrOptions };
      return col;
    });
  }, [gdmrList]);

  /* ── 버튼 핸들러 ── */
  const onButton = (action) => {
    if (action === 'search') doSearch();
    if (action === 'save') doSave();
    if (action === 'close') onClose?.();
  };

  /* ── 렌더 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          filters={filters}
          onFilterChange={setFilters}
          user={user}
          buttons={{ new: false, search: true, delete: false, save: true, close: true }}
          onButton={onButton}
        >
          {/* 사용상태 라디오 (PB rb_1/rb_2/rb_3) */}
          <div className="toolbar-radio-group">
            <label><input type="radio" checked={liveFilter === 'ALL'} onChange={() => setLiveFilter('ALL')} /><span>전체 상품</span></label>
            <label><input type="radio" checked={liveFilter === 'Y'} onChange={() => setLiveFilter('Y')} /><span>판매 상품</span></label>
            <label><input type="radio" checked={liveFilter === 'N'} onChange={() => setLiveFilter('N')} /><span>중지 상품</span></label>
          </div>

          {/* 분류 드롭다운 */}
          <span className="filter-label">대분류</span>
          <select value={gdFilter.gdh_id} onChange={e => handleGdFilterChange('gdh_id', e.target.value)} style={selectStyle}>
            <option value="">전체</option>
            {gdhList.map(g => <option key={g.gdh_id} value={g.gdh_id}>{g.gdh_nm}</option>)}
          </select>
          <span className="filter-label">중분류</span>
          <select value={gdFilter.gdmj_id} onChange={e => handleGdFilterChange('gdmj_id', e.target.value)} style={selectStyle}>
            <option value="">전체</option>
            {filteredGdmj.map(g => <option key={g.gdmj_id} value={g.gdmj_id}>{g.gdmj_nm}</option>)}
          </select>
          <span className="filter-label">소분류</span>
          <select value={gdFilter.gdmr_id} onChange={e => handleGdFilterChange('gdmr_id', e.target.value)} style={selectStyle}>
            <option value="">전체</option>
            {filteredGdmr.map(g => <option key={g.gdmr_id} value={g.gdmr_id}>{g.gdmr_nm}</option>)}
          </select>

          {/* 상품명/ID 검색 (PB sle_gd_nm, sle_2) */}
          <span className="filter-label">상품명</span>
          <ClearableInput value={gdNm}
            onChange={e => setGdNm(e.target.value)} onClear={() => setGdNm('')}
            placeholder="상품명 검색" className="placeholder-faint"
            style={{ ...inputStyle, width: 130 }} />
          <span className="filter-label">ID</span>
          <ClearableInput value={gdId}
            onChange={e => setGdId(e.target.value.toUpperCase())} onClear={() => setGdId('')}
            placeholder="ID 검색" className="placeholder-faint"
            style={{ ...inputStyle, width: 100 }} />
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={columns}
          data={filteredData}
          onCellChange={handleCellChange}
          onCellDblClick={handleCellDblClick}
          excelName="품절상품관리"
          showFooter
          cancelField="live_yn"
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
