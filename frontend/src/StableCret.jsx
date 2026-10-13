/**
 * 테이블 등록 (StableCret.jsx)
 * PB w_stable_cret 변환
 *
 * 매장 고유 데이터 → 분배 기능 없음, 매장 필수 선택
 * 분류(stbmr_id) 드롭다운 필터, 활성만 체크
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_stable_cret';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

/* ── 메인 그리드 컬럼 (d_stable_cret visible=1) ── */
const COLUMNS = [
  { key: 'stb_id',    label: '테이블ID', width: 80 },
  { key: 'stb_nm',    label: '테이블명', width: 160, editable: true },
  { key: 'stbmr_id',  label: '분류',     width: 120, type: 'select', editable: true, _dddw: true },
  { key: 'sort_no',   label: '순서',     width: 55,  type: 'num', editable: true, noSum: true },
  // 공백 = 테이블 배치 화면을 그리려고 넣은 빈칸(화장실·벽·통로). 주문을 안 받아 QR카드 등록 목록에서 빠진다
  { key: 'stb_dp_spc_yn', label: '공백', width: 50, align: 'center', type: 'checkbox' },
  { key: 'live_yn',   label: '사용',     width: 50,  align: 'center', type: 'checkbox' },
  { key: 'if_id',     label: '연동ID',   width: 80,  editable: true },
  { key: 'memo',      label: 'Memo',    width: 160, editable: true },
  { key: 'info',      label: 'Info',    width: 160, editable: true },
  { key: 'cret_usrid', label: '등록ID',  width: 80 },
  { key: 'cret_dt',    label: '등록일',  width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid',  label: '수정ID',  width: 80 },
  { key: 'mod_dt',     label: '수정일',  width: 130, align: 'center', format: dtFmt },
];

/* ── [QR카드] 보기 전용 컬럼 — QR등록기능을 쓰는 매장만 [사용] 뒤에 끼운다 ──
   카드 연결·해제는 모바일 [테이블 QR카드 등록](카메라 스캔)에서만 한다.
   코드 모양은 모바일과 같다: 12자 → 발행일 3 - 난수 8 - 검증 1 */
const fmtQrCode = (v, row) => {
  const s = (v || '').trim();
  if (!s) return row?.stb_dp_spc_yn === 'Y' ? '-' : '미연결';   // 공백 칸은 카드를 안 붙인다
  return s.length === 12 ? `${s.slice(0, 3)}-${s.slice(3, 11)}-${s.slice(11)}` : s;
};
const QR_COLUMN = {
  key: 'stb_qr_code', label: 'QR카드', width: 130, align: 'center',
  format: fmtQrCode,
  cellStyle: (row) => ((row.stb_qr_code || '').trim()
    ? { color: '#047857', fontWeight: 600, fontFamily: 'monospace' }
    : { color: '#9ca3af' }),
};

const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', maxWidth: 160 };

export default function StableCret({ user, onClose }) {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const uidRef = useRef(0);
  const filteredRef = useRef([]);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [liveOnly, setLiveOnly] = useState(true);
  const [filterStbmrId, setFilterStbmrId] = useState('');
  const [stbmrOptions, setStbmrOptions] = useState([]);

  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(-1);

  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null, type: undefined });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => { return () => { searchCtrlRef.current?.abort(); }; }, []);

  /* ── 상단 브랜드/매장 변경 시 자동 재조회 (PB dw_shop itemchanged) ── */
  const prevFiltersRef = useRef(filters);
  useEffect(() => {
    const prev = prevFiltersRef.current;
    prevFiltersRef.current = filters;
    if (prev.s_id === filters.s_id && prev.shop_id === filters.shop_id) return;
    if (!filters.s_id) return;
    if (!searched && prev.s_id === filters.s_id) return;
    doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    const params = {
      h_id: filters.h_id, s_id: filters.s_id,
      shop_id: filters.shop_id,
      live_yn: liveOnly ? 'Y' : 'N',
      stbmr_id: filterStbmrId,
    };

    setLoading(true);
    try {
      const [rows, stbmr] = await Promise.all([
        apiFetchRaw('/api/stable-cret/list', params, opts),
        apiFetchRaw('/api/stable-cret/stbmr-options', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id }, opts),
      ]);
      setData((rows || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setStbmrOptions(stbmr || []);
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 신규 ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    setData(prev => [...prev, {
      _uid: ++uidRef.current, _dirty: true,
      h_id: filters.h_id, s_id: filters.s_id,
      shop_id: filters.shop_id,
      stb_id: '', stb_nm: '',
      stbmr_id: filterStbmrId || '',
      sort_no: 0, stb_dp_spc_yn: 'N', live_yn: 'Y',
      if_id: '', memo: '', info: '',
    }]);
  };

  /* ── 삭제 ── */
  const doDelete = () => {
    const filtered = filteredRef.current || [];
    if (selectedIdx < 0 || selectedIdx >= filtered.length) {
      showMsg('삭제할 행을 선택하세요.', 'warning');
      return;
    }
    const target = filtered[selectedIdx];
    const stb_id = (target.stb_id || '').trim();

    if (!stb_id) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }

    setConfirmDlg({
      show: true, type: 'error',
      message: `[${stb_id}] ${target.stb_nm || ''} 행을 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/stable-cret/delete?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id)}`,
            null,
            { method: 'POST', body: JSON.stringify({ stb_id }) },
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

  /* ── 저장 (dirty 행 → 현재 매장) ── */
  const doSave = () => {
    const dirtyRows = data.filter(r => r._dirty);
    if (!dirtyRows.length) { showMsg('수정된 데이터가 없습니다.', 'warning'); return; }

    const noName = dirtyRows.find(r => !(r.stb_nm || '').trim());
    if (noName) { showMsg('테이블명이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

    const noType = dirtyRows.find(r => !(r.stbmr_id || '').trim());
    if (noType) { showMsg('분류가 선택되지 않은 항목이 있습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/stable-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id)}`,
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

  /* ── 순서 자동채번 (PB dw_1::ue_copy sort_no 더블클릭 → Li * 10) ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.key === 'sort_no') {
      setConfirmDlg({
        show: true,
        message: '순서를 10단위로 자동 채번하시겠습니까?',
        onOk: () => {
          setConfirmDlg(prev => ({ ...prev, show: false }));
          setData(prev => prev.map((r, i) => ({ ...r, sort_no: (i + 1) * 10, _dirty: true })));
        },
      });
      return;
    }
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    const filtered = filteredRef.current;
    setConfirmDlg({
      show: true,
      message: `[${col.label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const targetUids = new Set();
        for (let i = rowIdx; i < filtered.length; i++) targetUids.add(filtered[i]._uid);
        setData(prev => prev.map(r =>
          targetUids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r
        ));
      },
    });
  }, []);

  /* ── 셀 변경 (_uid로 원본 매칭) ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* ── 매장이 QR등록기능을 쓰는지 (목록 행마다 같은 값이 온다) ── */
  const qrCardOn = data.some(r => r.shop_qr_card_on === 'Y');

  /* ── 컬럼: stbmr_id 드롭다운 주입 + QR카드 컬럼(QR 매장만) ── */
  const columns = useMemo(() => {
    const opts = stbmrOptions.map(o => ({ value: o.stbmr_id, label: o.stbmr_nm }));
    return COLUMNS.flatMap(col => {
      const c = col._dddw && col.key === 'stbmr_id' ? { ...col, options: opts } : col;
      return qrCardOn && col.key === 'live_yn' ? [c, QR_COLUMN] : [c];
    });
  }, [stbmrOptions, qrCardOn]);

  /* ── filteredRef 동기화 ── */
  useMemo(() => { filteredRef.current = data; }, [data]);

  const onButton = (action) => {
    if (action === 'new') doNew();
    if (action === 'search') doSearch();
    if (action === 'delete') doDelete();
    if (action === 'save') doSave();
    if (action === 'close') onClose?.();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        title="테이블 등록"
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={onButton}
        user={user}
      >
        <label className="filter-label" style={{ gap: 4 }}>
          <input type="checkbox" checked={liveOnly} onChange={e => setLiveOnly(e.target.checked)} />
          활성만
        </label>
        <label className="filter-label">분류</label>
        <select value={filterStbmrId} onChange={e => setFilterStbmrId(e.target.value)} style={selectStyle}>
          <option value="">전체</option>
          {stbmrOptions.filter(o => o.stbmr_id).map(o => (
            <option key={o.stbmr_id} value={o.stbmr_id}>{o.stbmr_nm}</option>
          ))}
        </select>
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID} gridId="dw_1"
          columns={columns}
          data={data}
          onCellChange={handleCellChange}
          onCellDblClick={handleCellDblClick}
          onRowClick={(_row, idx) => setSelectedIdx(idx)}
          cancelField="live_yn"
          excelName="테이블등록"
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
