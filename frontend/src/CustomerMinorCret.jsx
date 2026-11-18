/**
 * 고객 분류 등록 (CustomerMinorCret.jsx)
 * PB w_customer_minor_cret / d_customer_minor_cret 변환
 *
 * 구조: 단일 그리드 (customer_minor 테이블 CRUD)
 *   - PK = (h_id, s_id, csmr_id), 신규행 shop_id='ALL'
 *   - csmr_id 자동채번(C00001~C99999), 빈값이면 저장 시 백엔드가 부여
 *   - 조회는 브랜드 전체 (shop_id 필터 없음)
 *   - csmr_bs_id(기본회원분류) 드롭다운: customer_minor 자기참조
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import PbListOptions, { hideDetail } from './PbListOptions';   // [2026-11-18 PB 대조] 세부내역(cbx_visible) 추가
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_customer_minor_cret';

const dtFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';

const CustomerMinorCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const uidRef = useRef(0);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [showAll, setShowAll] = useState(true);  // PB cbx_live.checked=true (기본 전체조회)
  const [detail, setDetail] = useState(false);   // PB cbx_visible 세부내역 (처음 꺼짐 — Memo·등록/수정 칸 숨김)
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [data, setData] = useState([]);
  const [bsOptions, setBsOptions] = useState([]);   // 기본회원분류 드롭다운
  const [selectedIdx, setSelectedIdx] = useState(-1);

  const filteredRef = useRef([]);

  useEffect(() => { return () => { searchCtrlRef.current?.abort(); }; }, []);

  /* ── 상단 브랜드 변경 시 자동 재조회 (PB open/itemchanged) ── */
  const prevSidRef = useRef(filters.s_id);
  useEffect(() => {
    const prev = prevSidRef.current;
    prevSidRef.current = filters.s_id;
    if (prev === filters.s_id) return;
    if (!filters.s_id) return;
    doSearch();
  }, [filters.s_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── _uid + 원본 ID 보존 ── */
  const withUid = (rows) => (rows || []).map(r => ({
    ...r, _uid: ++uidRef.current,
    _orig_csmr_id: r.csmr_id || '',
  }));

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    const params = { h_id: filters.h_id, s_id: filters.s_id };

    setLoading(true);
    try {
      const opts = { signal: ctrl.signal };
      const [rows, opt] = await Promise.all([
        apiFetchRaw('/api/customer-minor-cret/list',
          { ...params, live_yn: showAll ? 'Y' : 'N' }, opts),
        apiFetchRaw('/api/customer-minor-cret/bs-options', params, opts),
      ]);
      setData(withUid(rows));
      setBsOptions((opt || []).map(o => ({ value: o.csmr_id, label: o.csmr_nm })));
      setSelectedIdx(-1);
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 신규 행 (PB ue_new: shop_id='ALL', live_yn 'Y') ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setData(prev => [...prev, {
      _uid: ++uidRef.current, _dirty: true,
      h_id: filters.h_id, s_id: filters.s_id, shop_id: 'ALL',
      csmr_id: '', csmr_nm: '',
      csmr_bs_yn: 'N', csmr_bs_add_per: 0, csmr_cash_add_per: 0,
      csmr_crt_add_per: 0, csmr_etc_add_per: 0, csmr_join_bs_add_pnt: 0,
      csmr_auto_dst_id: '', live_yn: 'Y', memo: '', sort_no: 0,
      csmr_dp_yn: 'Y', csmr_pay_yn: 'N', csmr_pay_amt: 0,
      csmr_bs_id: '', csmr_exp_yy: 1,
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
    const idVal = (target.csmr_id || '').trim();
    const origId = (target._orig_csmr_id || '').trim();

    // 신규 행(미저장)이면 로컬에서만 제거
    if (!origId) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${idVal}] ${target.csmr_nm || ''} 분류를 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/customer-minor-cret/delete?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}`,
            null,
            { method: 'POST', body: JSON.stringify({ csmr_id: origId }) },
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

  /* ── 저장 (PB ue_save: _dirty 행만) ── */
  const doSave = () => {
    const dirtyRows = data.filter(r => r._dirty);
    if (dirtyRows.length === 0) { showMsg('수정된 데이터가 없습니다.', 'warning'); return; }

    const noName = dirtyRows.find(r => !(r.csmr_nm || '').trim());
    if (noName) { showMsg('고객 분류명이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const result = await apiFetch(
            `/api/customer-minor-cret/save?h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}`,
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

  /* ── 셀 더블클릭: checkbox/select 일괄 적용 (PB doubleclicked) ── */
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

  /* ── 컬럼 정의 (d_customer_minor_cret visible=1 기준, x좌표 순서) ── */
  const columns = useMemo(() => hideDetail([
    // ID는 신규 행만 직접 입력 가능(자동채번 기본). 기존 행 PK는 수정 불가.
    { key: 'csmr_id',  label: 'ID',          width: 80,  editable: (row) => !row._orig_csmr_id },
    { key: 'csmr_nm',  label: '고객 분류명', width: 150, editable: true },
    { key: 'csmr_bs_yn', label: '기본',      width: 50,  align: 'center', type: 'checkbox' },
    { key: 'live_yn',  label: '사용',        width: 50,  align: 'center', type: 'checkbox' },
    { key: 'sort_no',  label: '순서',        width: 55,  type: 'num', editable: true, noSum: true },
    { key: 'csmr_bs_add_per',   label: '적립율', width: 60, align: 'right', editable: true },
    { key: 'csmr_cash_add_per', label: '현금',   width: 55, align: 'right', editable: true },
    { key: 'csmr_crt_add_per',  label: '카드',   width: 55, align: 'right', editable: true },
    { key: 'csmr_etc_add_per',  label: '기타',   width: 55, align: 'right', editable: true },
    { key: 'csmr_join_bs_add_pnt', label: '가입 포인트', width: 80, type: 'num', editable: true, noSum: true },
    { key: 'csmr_auto_dst_id', label: '자동 할인 코드', width: 100, editable: true },
    { key: 'csmr_dp_yn',  label: '화면 보임', width: 60,  align: 'center', type: 'checkbox' },
    { key: 'csmr_pay_yn', label: '유료회원',  width: 60,  align: 'center', type: 'checkbox' },
    { key: 'csmr_pay_amt', label: '유료회원금액', width: 90, type: 'num', editable: true, noSum: true },
    { key: 'csmr_exp_yy', label: '유효기간(년)', width: 75, type: 'num', editable: true, noSum: true },
    { key: 'csmr_bs_id',  label: '기본회원분류', width: 110, type: 'select', options: bsOptions, editable: true },
    { key: 'memo',     label: 'Memo',        width: 180, editable: true },
    { key: 'cret_usrid', label: '등록ID',    width: 80 },
    { key: 'cret_dt',  label: '등록일',      width: 130, align: 'center', format: dtFmt },
    { key: 'mod_usrid', label: '수정ID',     width: 80 },
    { key: 'mod_dt',   label: '수정일',      width: 130, align: 'center', format: dtFmt },
  ], detail), [bsOptions, detail]);

  /* ── filteredRef 동기화 (필터 없음, 전체 data) ── */
  useMemo(() => { filteredRef.current = data; }, [data]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 ── */}
      <PageToolbar
        user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={onButton}
      >
        <PbListOptions liveAll={showAll} onLiveAll={setShowAll} detail={detail} onDetail={setDetail} />
      </PageToolbar>

      {/* ── 본문: 고객 분류 그리드 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid menuId={MENU_ID} gridId="dw_1" columns={columns}
          data={data}
          onCellChange={handleCellChange}
          onCellDblClick={handleCellDblClick}
          onRowClick={(row, idx) => setSelectedIdx(idx)}
          showFooter
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          excelName="고객분류"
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

export default CustomerMinorCret;
