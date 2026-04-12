/**
 * 프린터상품 등록 (PrinterGdCret.jsx)
 * PB w_pos_printer_gd_cret 변환
 *
 * 구조: 좌측 상품 마스터 패널 + 우측 프린터상품 그리드
 * 좌측에서 상품 선택 후 추가 → 우측 프린터상품에 등록
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_pos_printer_gd_cret';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 우측: 프린터상품 그리드 컬럼 (d_pos_printer_gd_cret visible 기반) ── */
const PRT_GD_COLUMNS = [
  { key: 'pprt_id',      label: '프린터ID',          width: 90 },
  { key: 'ppg_no',       label: 'Key',              width: 60, type: 'num', noSum: true },
  { key: 'gd_id',        label: '상품 ID',           width: 90 },
  { key: 'goods_gd_nm',  label: '기본 상품명',        width: 160 },
  { key: 'ppg_gd_nm',    label: '표시 상품명(프린터)', width: 180, editable: true },
  { key: 'live_yn',      label: '사용',              width: 55, align: 'center', type: 'checkbox' },
  { key: 'shop_id',      label: '매장 ID',           width: 80 },
  { key: 'cret_usrid',   label: '등록ID',            width: 80 },
  { key: 'cret_dt',      label: '등록일자',           width: 150, align: 'center', format: dtFmt },
  { key: 'mod_usrid',    label: '수정ID',            width: 80 },
  { key: 'mod_dt',       label: '수정일자',           width: 150, align: 'center', format: dtFmt },
];

/* ── 좌측: 상품 마스터 그리드 컬럼 ── */
const GOODS_COLUMNS = [
  { key: 'gd_id',     label: '상품 ID',  width: 90 },
  { key: 'gd_nm',     label: '상품명',    width: 200 },
  { key: 'gd_prt_nm', label: '인쇄명',    width: 150 },
  { key: 'gdmr_id',   label: '소분류',    width: 100 },
];

const inputStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 6px' };
const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', maxWidth: 160 };

const PrinterGdCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);

  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* 프린터 드롭다운 */
  const [printers, setPrinters] = useState([]);
  const [pprtId, setPprtId] = useState('');
  const [liveYn, setLiveYn] = useState(true); // cbx_live: 사용조회 (기본 체크)

  /* 우측 프린터상품 데이터 */
  const [prtGdData, setPrtGdData] = useState([]);
  const uidRef = useRef(0);

  /* 좌측 상품 마스터 데이터 */
  const [goodsData, setGoodsData] = useState([]);
  const [gdNmSearch, setGdNmSearch] = useState('');
  const [gdIdSearch, setGdIdSearch] = useState('');
  const [selectedGdRows, setSelectedGdRows] = useState([]);

  /* 선택된 우측 행 */
  const [selectedPrtRow, setSelectedPrtRow] = useState(null);

  /* ── 프린터ID별 필터 ── */
  const filteredPrtGd = useMemo(() => {
    if (!pprtId) return prtGdData;
    return prtGdData.filter(r => r.pprt_id === pprtId);
  }, [prtGdData, pprtId]);

  /* 좌측 상품 필터 (이미 등록된 상품 제외 + 검색어) */
  const filteredGoods = useMemo(() => {
    const registeredIds = new Set(filteredPrtGd.map(r => r.gd_id));
    return goodsData.filter(r => {
      if (registeredIds.has(r.gd_id)) return false;
      if (gdNmSearch && !String(r.gd_nm || '').toUpperCase().includes(gdNmSearch.toUpperCase())) return false;
      if (gdIdSearch && String(r.gd_id || '').toUpperCase() !== gdIdSearch.toUpperCase()) return false;
      return true;
    });
  }, [goodsData, filteredPrtGd, gdNmSearch, gdIdSearch]);

  /* filteredRef for cell change */
  const filteredRef = useRef(filteredPrtGd);
  filteredRef.current = filteredPrtGd;

  /* ── 프린터 드롭다운 로드 ── */
  const loadPrinters = useCallback(async (h_id, s_id, shop_id) => {
    if (!h_id || !s_id || !shop_id || shop_id === 'ALL') {
      setPrinters([]);
      setPprtId('');
      return;
    }
    try {
      const data = await apiFetch('/api/printer-gd-cret/printers', { h_id, s_id, shop_id });
      if (!data) return;
      setPrinters(data || []);
      if (data.length > 0) setPprtId(data[0].pprt_id);
      else setPprtId('');
    } catch { /* */ }
  }, [apiFetch]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const { h_id, s_id, shop_id } = filters;
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    setLoading(true);
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    try {
      const [prtGdRes, goodsRes] = await Promise.all([
        apiFetchRaw('/api/printer-gd-cret/list', {
          h_id, s_id, shop_id, live_yn: liveYn ? 'Y' : 'N',
        }, opts),
        apiFetchRaw('/api/printer-gd-cret/goods', { h_id, s_id, shop_id }, opts),
      ]);

      setPrtGdData((prtGdRes || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setGoodsData(goodsRes || []);
      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, liveYn]);

  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  /* 매장 변경 시 프린터 드롭다운 재로드 + 자동 조회 */
  useEffect(() => {
    const { h_id, s_id, shop_id } = filters;
    if (h_id && s_id && shop_id && shop_id !== 'ALL') {
      loadPrinters(h_id, s_id, shop_id);
    }
  }, [filters.h_id, filters.s_id, filters.shop_id, loadPrinters]);

  /* ── 셀 변경 (우측 그리드) ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setPrtGdData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── 좌측 상품 선택 → 우측에 추가 ── */
  const doAddGoods = useCallback(() => {
    if (!pprtId) { showMsg('프린터를 선택하세요.', 'warning'); return; }
    if (selectedGdRows.length === 0) { showMsg('추가할 상품을 선택하세요.', 'warning'); return; }

    const { h_id, s_id, shop_id } = filters;
    const newRows = selectedGdRows.map(idx => {
      const gd = filteredGoods[idx];
      if (!gd) return null;
      return {
        _uid: ++uidRef.current,
        _dirty: true,
        _isNew: true,
        h_id, s_id, shop_id,
        pprt_id: pprtId,
        ppg_no: 0,
        gd_id: gd.gd_id,
        goods_gd_nm: gd.gd_prt_nm || gd.gd_nm || '',
        ppg_gd_nm: gd.gd_prt_nm || gd.gd_nm || '',
        live_yn: 'Y',
        stbmr_id: '', if_id: '', memo: '', info: '',
        sort_no: 0, cret_usrid: '', cret_dt: '', mod_usrid: '', mod_dt: '',
      };
    }).filter(Boolean);

    if (newRows.length === 0) return;
    setPrtGdData(prev => [...prev, ...newRows]);
    setSelectedGdRows([]);
  }, [pprtId, selectedGdRows, filteredGoods, filters]);

  /* ── 신규 행 추가 ── */
  const doNew = useCallback(() => {
    if (!pprtId) { showMsg('프린터를 선택하세요.', 'warning'); return; }
    const { h_id, s_id, shop_id } = filters;
    const newRow = {
      _uid: ++uidRef.current,
      _dirty: true,
      _isNew: true,
      h_id, s_id, shop_id,
      pprt_id: pprtId,
      ppg_no: 0,
      gd_id: '', goods_gd_nm: '', ppg_gd_nm: '',
      live_yn: 'Y',
      stbmr_id: '', if_id: '', memo: '', info: '',
      sort_no: 0, cret_usrid: '', cret_dt: '', mod_usrid: '', mod_dt: '',
    };
    setPrtGdData(prev => [...prev, newRow]);
  }, [pprtId, filters]);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    const dirtyRows = filteredPrtGd.filter(r => r._dirty);
    if (dirtyRows.length === 0) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/printer-gd-cret/save', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
            pprt_id: pprtId,
            rows: dirtyRows,
          }, { method: 'POST' });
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
  }, [filteredPrtGd, filters, pprtId, apiFetch, doSearch]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    if (selectedPrtRow === null) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }
    const target = filteredPrtGd[selectedPrtRow];
    if (!target) return;

    // 신규 행은 바로 제거
    if (target._isNew) {
      setPrtGdData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedPrtRow(null);
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: '선택한 행을 삭제하시겠습니까?',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/printer-gd-cret/delete', {
            h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
            rows: [{ pprt_id: target.pprt_id, ppg_no: target.ppg_no }],
          }, { method: 'POST' });
          if (res) {
            showMsg(`삭제 완료: ${res.deleted}건`, 'success');
            doSearch();
          }
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
          setSelectedPrtRow(null);
        }
      },
    });
  }, [selectedPrtRow, filteredPrtGd, filters, apiFetch, doSearch]);

  /* ── 좌측 패널 상태 ── */
  const [goodsPanelOpen, setGoodsPanelOpen] = useState(true);
  const goodsPanelWidth = goodsPanelOpen ? 420 : 40;

  /* ── 렌더링 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 ── */}
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          onClose={onClose}
          onSearch={doSearch}
          onNew={doNew}
          onSave={doSave}
          onDelete={doDelete}
          filters={filters}
          onFilterChange={setFilters}
          showShop
        >
          {/* 프린터 선택 */}
          <span className="filter-label">프린터</span>
          <select
            style={selectStyle}
            value={pprtId}
            onChange={e => setPprtId(e.target.value)}
          >
            <option value="">-- 선택 --</option>
            {printers.map(p => (
              <option key={p.pprt_id} value={p.pprt_id}>
                {p.pprt_nm} ({p.pprt_id})
              </option>
            ))}
          </select>

          {/* 사용조회 */}
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, marginLeft: 8 }}>
            <input
              type="checkbox"
              checked={liveYn}
              onChange={e => setLiveYn(e.target.checked)}
            />
            사용조회
          </label>
        </PageToolbar>
      </div>

      {/* ── 본문: 좌측 상품 패널 + 우측 프린터상품 그리드 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex' }}>
        {/* ── 좌측: 상품 마스터 패널 ── */}
        <div style={{
          width: goodsPanelWidth,
          minWidth: goodsPanelWidth,
          transition: 'width 0.2s',
          borderRight: '1px solid #ddd',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}>
          {/* 토글 버튼 */}
          <button
            type="button"
            onClick={() => setGoodsPanelOpen(!goodsPanelOpen)}
            style={{
              height: 28, border: 'none', cursor: 'pointer',
              background: '#f0f0f0', fontSize: 11, fontWeight: 700,
              borderBottom: '1px solid #ddd',
            }}
          >
            {goodsPanelOpen ? '◀ 상품 목록' : '▶'}
          </button>

          {goodsPanelOpen && (
            <>
              {/* 검색 필터 */}
              <div style={{ padding: '4px 6px', display: 'flex', gap: 4, flexWrap: 'wrap', borderBottom: '1px solid #eee' }}>
                <input
                  style={{ ...inputStyle, flex: 1, minWidth: 80 }}
                  placeholder="상품명 검색"
                  value={gdNmSearch}
                  onChange={e => setGdNmSearch(e.target.value)}
                />
                <input
                  style={{ ...inputStyle, width: 80 }}
                  placeholder="ID 검색"
                  value={gdIdSearch}
                  onChange={e => setGdIdSearch(e.target.value)}
                />
              </div>

              {/* 추가 버튼 */}
              <div style={{ padding: '4px 6px', borderBottom: '1px solid #eee' }}>
                <button
                  type="button"
                  onClick={doAddGoods}
                  style={{
                    width: '100%', height: 28, fontSize: 12, fontWeight: 700,
                    background: '#3b82f6', color: '#fff', border: 'none',
                    borderRadius: 3, cursor: 'pointer',
                  }}
                >
                  선택 상품 추가 &gt;&gt;
                </button>
              </div>

              {/* 상품 그리드 */}
              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                <DataGrid
                  columns={GOODS_COLUMNS}
                  data={filteredGoods}
                  multiSelect
                  selectedRows={selectedGdRows}
                  onSelectedRowsChange={setSelectedGdRows}
                  emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
                />
              </div>
            </>
          )}
        </div>

        {/* ── 우측: 프린터상품 그리드 ── */}
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_1"
            columns={PRT_GD_COLUMNS}
            data={filteredPrtGd}
            onRowClick={(idx) => setSelectedPrtRow(idx)}
            onCellChange={handleCellChange}
            excelName="프린터상품등록"
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          />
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
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default PrinterGdCret;
