/**
 * SctDpCret - CC 사용자 권한 등록 (PB w_sct_dp_cret)
 * Tab1 '화면 보안 등록' (SECURITY_DISPLAY) — [CCSFG 2026-11-13] PB 처럼 두 표: 대메뉴(d_sct_dp_cret: 화면ID·사용·화면 명칭)
 *       → 고른 대메뉴의 화면(d_sct_dp_sub_cret: 화면 명칭·사용·파일저장). '사용'(PB menu_yn) 해제 = 숨김, '파일저장' 해제 = 엑셀 저장 막음.
 *       저장은 그룹 행을 모두 지우고 제한한 메뉴만 다시 넣음(PB 와 같음). PC·모바일 고르기는 webCC 기능(모바일 메뉴도 같은 표로 막음).
 * Tab2 '화면 보안 그룹 등록' (SECURITY, d_security_cret 칸 그대로 — '메인화면 파일저장' 포함)
 * - PB open: 관리자·대리점·본사 계정만 (서버도 403). 본사만 고르면 됨(브랜드 불필요 — PB 와 같음)
 */
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_sct_dp_cret';

/* ── Tab2 보안그룹 그리드 컬럼 ── */
const SCT_COLUMNS = [
  // PB d_security_cret 보이는 칸·순서 (2026-11-13) — 글자 한도 = sys.columns SECURITY varchar
  { key: 'sct_id',      label: 'ID',  width: 100, editable: true, maxBytes: 10 },
  { key: 'sct_nm',      label: '보안 그룹 명칭',  width: 140, editable: true, maxBytes: 50 },
  { key: 'live_yn',     label: '사용',        width: 60,  editable: true, type: 'checkbox', align: 'center' },
  { key: 'sct_mdi_file_save_yn', label: '메인화면 파일저장', width: 110, editable: true, type: 'checkbox', align: 'center' },
  { key: 'sort_no',     label: '순서',        width: 50,  editable: true, type: 'num', noSum: true },
  { key: 'memo',        label: 'Memo',        width: 160, editable: true, maxBytes: 200 },
  { key: 'if_id',       label: '연동 ID',       width: 100, editable: true, maxBytes: 20 },
  { key: 'cret_usrid',  label: '등록ID',      width: 80 },
  { key: 'cret_dt',     label: '등록일',    width: 150 },
  { key: 'mod_usrid',   label: '수정ID',      width: 80 },
  { key: 'mod_dt',      label: '수정일',    width: 150 },
];

export default function SctDpCret({ user, onClose }) {
  /* ── 매장 권한 차단 ── */
  const isShopUser = user?.ccu_st === 'S' || user?.ccu_st === 'U';

  /* ── 공통 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || '',
  });
  const [activeTab, setActiveTab] = useState('tab1');
  const [loading, setLoading] = useState(false);
  const { apiFetch } = useAbort();

  /* ── AlertDialog / ConfirmDialog ── */
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ══════════════════════════════════════════
     Tab1: 보안그룹 ↔ 메뉴 매칭 (SECURITY_DISPLAY)
     ══════════════════════════════════════════ */
  const [sctCombo, setSctCombo] = useState([]);
  const [selectedSct, setSelectedSct] = useState('');
  const [menuRows, setMenuRows] = useState([]);
  const [menuSearched, setMenuSearched] = useState(false);

  /* 보안그룹 콤보 로드 */
  const loadSctCombo = useCallback(async () => {
    if (!filters.h_id) return;   // PB: 본사만 (브랜드 불필요)
    const data = await apiFetch('/api/sct-dp/sct-combo', { h_id: filters.h_id });
    if (!data) return;
    setSctCombo(data);
    setSelectedSct('');
    setMenuRows([]);
    setMenuSearched(false);
  }, [filters.h_id]);

  /* 본사 변경 시 콤보 새로 로드 */
  useEffect(() => { loadSctCombo(); }, [loadSctCombo]);

  /* 메뉴 매칭 조회 */
  const loadMenuMatch = useCallback(async (sctId) => {
    if (!sctId) { setMenuRows([]); setMenuSearched(false); return; }
    setLoading(true);
    try {
      const data = await apiFetch('/api/sct-dp/menu-match', {
        h_id: filters.h_id, sct_id: sctId,
      });
      if (!data) return;
      setMenuRows(data);
      setMenuSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('메뉴 조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters.h_id, filters.s_id]);

  /* 보안그룹 선택 변경 */
  const handleSctChange = (e) => {
    const sctId = e.target.value;
    setSelectedSct(sctId);
    loadMenuMatch(sctId);
  };

  /* ── PB 두 표: 대메뉴 → 화면. 사용 = 숨김 아님, 파일저장 = 엑셀 막음 아님 ── */
  const [platform, setPlatform] = useState('P');   // webCC: PC · 모바일 메뉴
  const [selParent, setSelParent] = useState(null);
  const parentRows = useMemo(() => menuRows
    .filter((r) => r.platform_st === platform && r.parent_yn === 'Y')
    .map((r) => ({ ...r, menu_yn: r.hidden === 'Y' ? 'N' : 'Y' })), [menuRows, platform]);
  useEffect(() => {
    if (!parentRows.some((r) => r.menu_id === selParent)) setSelParent(parentRows[0]?.menu_id || null);
  }, [parentRows, selParent]);
  const childRows = useMemo(() => menuRows
    .filter((r) => r.platform_st === platform && r.parent_yn !== 'Y' && r.parent_id === selParent)
    .map((r) => ({ ...r, menu_yn: r.hidden === 'Y' ? 'N' : 'Y', file_save_yn: r.excel_off === 'Y' ? 'N' : 'Y' })),
  [menuRows, platform, selParent]);
  const setMenuFlag = (menuId, key, value) => {
    const k = key === 'menu_yn' ? 'hidden' : 'excel_off';
    setMenuRows((prev) => prev.map((r) => (r.menu_id === menuId ? { ...r, [k]: value === 'Y' ? 'N' : 'Y' } : r)));
  };
  const onParentChange = (rowIdx, key, value) => { const r = parentRows[rowIdx]; if (r && key === 'menu_yn') setMenuFlag(r.menu_id, key, value); };
  const onChildChange = (rowIdx, key, value) => { const r = childRows[rowIdx]; if (r && (key === 'menu_yn' || key === 'file_save_yn')) setMenuFlag(r.menu_id, key, value); };

  /* 메뉴 매칭 저장 — 제한 설정만 SECURITY_DISPLAY에 저장 */
  const saveMenuMatch = async () => {
    if (!selectedSct) { showMsg('보안 그룹을 선택 하세요.', 'warning'); return; }   // PB 문구
    const allRows = menuRows.map(r => ({
      menu_id: r.menu_id,
      hidden: r.hidden || 'N',
      excel_off: r.excel_off || 'N',
    }));
    const restrictedCnt = allRows.filter(r => r.hidden === 'Y' || r.excel_off === 'Y').length;
    setConfirmDlg({
      show: true,
      message: restrictedCnt > 0
        ? `저장하시겠습니까?\n(사용 안 함·파일저장 막음 ${restrictedCnt}건)`
        : '저장하시겠습니까?\n(모든 메뉴 사용 — 이 그룹의 제한이 모두 풀립니다)',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/sct-dp/menu-match/save', null, {
            method: 'POST',
            body: JSON.stringify({ h_id: filters.h_id, sct_id: selectedSct, rows: allRows }),
          });
          if (res) showMsg('저장되었습니다.', 'success');
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ══════════════════════════════════════════
     Tab2: 보안그룹 등록 (cc_sct CRUD)
     ══════════════════════════════════════════ */
  const [sctData, setSctData] = useState([]);
  const [sctSearched, setSctSearched] = useState(false);
  const [selectedSctIdx, setSelectedSctIdx] = useState(-1);
  const uidRef = useRef(0);
  const filteredRef = useRef([]);

  /* 보안그룹 조회 */
  const doSearchSct = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    setLoading(true);
    try {
      const data = await apiFetch('/api/sct-dp/sct-list', { h_id: filters.h_id });
      if (!data) return;
      setSctData((data || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setSctSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters.h_id]);

  /* 신규 행 */
  const doNewSct = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    const newRow = {
      _uid: ++uidRef.current, _dirty: true, _new: true,
      sct_id: '', sct_nm: '', live_yn: 'Y', sct_mdi_file_save_yn: 'Y', if_id: '', memo: '', info: '',
      sort_no: 0, cret_usrid: '', cret_dt: '', mod_usrid: '', mod_dt: '',
    };
    setSctData(prev => [newRow, ...prev]);
  };

  /* 셀 변경 */
  filteredRef.current = sctData;
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    if (key === 'sct_id' && !target._new) return;
    setSctData(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* 보안그룹 저장 */
  const doSaveSct = () => {
    const dirtyRows = sctData.filter(r => r._dirty);
    if (!dirtyRows.length) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }
    for (const r of dirtyRows) {
      if (!r.sct_id?.trim()) { showMsg('보안그룹ID를 입력하세요.', 'warning'); return; }
      if (!r.sct_nm?.trim()) { showMsg('보안그룹명을 입력하세요.', 'warning'); return; }
    }
    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/sct-dp/sct-list/save', null, {
            method: 'POST',
            body: JSON.stringify({ h_id: filters.h_id, rows: dirtyRows }),
          });
          if (res) {
            showMsg(`저장 완료 (신규: ${res.inserted}, 수정: ${res.updated})`, 'success');
            doSearchSct();
          }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* 보안그룹 삭제 */
  const doDeleteSct = () => {
    const row = sctData[selectedSctIdx];
    if (!row) { showMsg('삭제할 행을 선택하세요.', 'warning'); return; }
    if (row._new) {
      setSctData(prev => prev.filter(r => r._uid !== row._uid));
      return;
    }
    setConfirmDlg({
      show: true, type: 'error',
      message: `[${row.sct_id}] ${row.sct_nm}을(를) 삭제하시겠습니까?\n관련 메뉴 매칭(SECURITY_DISPLAY)도 함께 삭제됩니다.`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/sct-dp/sct-list/delete', null, {
            method: 'POST',
            body: JSON.stringify({ h_id: filters.h_id, sct_id: row.sct_id }),
          });
          if (res) {
            showMsg('삭제 완료', 'success');
            doSearchSct();
          }
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 버튼 핸들러 ── */
  const handleButton = (action) => {
    if (action === 'close') { onClose?.(); return; }
    if (activeTab === 'tab1') {
      if (action === 'search') {
        if (!selectedSct) { showMsg('보안 그룹을 선택 하세요.', 'warning'); return; }   // PB 문구
        loadMenuMatch(selectedSct);
      }
      if (action === 'save') saveMenuMatch();
    } else {
      if (action === 'new') doNewSct();
      if (action === 'search') doSearchSct();
      if (action === 'save') doSaveSct();
      if (action === 'delete') doDeleteSct();
    }
  };

  const buttons = activeTab === 'tab1'
    ? { search: true, save: true, close: true }
    : { new: true, search: true, delete: true, save: true, close: true };

  /* ══════════════════════════════════════════
     렌더링
     ══════════════════════════════════════════ */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={buttons}
        onButton={handleButton}
      />

      {/* 탭 바 */}
      <div className="tab-header">
        {[
          { id: 'tab1', label: '화면 보안 등록' },
          { id: 'tab2', label: '화면 보안 그룹 등록' },
        ].map(t => (
          <button
            type="button"
            key={t.id}
            className={`tab-btn ${activeTab === t.id ? 'active' : ''}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab1: 화면 보안 등록 — PB 두 표 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: activeTab === 'tab1' ? 'flex' : 'none', flexDirection: 'column', padding: '8px 12px', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>보안 그룹</label>
          <select value={selectedSct} onChange={handleSctChange}
            style={{ height: 28, padding: '0 8px', fontSize: 13, border: '1px solid #cbd5e1', borderRadius: 4, minWidth: 200 }}>
            <option value="">-- 선택 --</option>
            {sctCombo.map(s => (<option key={s.sct_id} value={s.sct_id}>{s.sct_id} - {s.sct_nm}</option>))}
          </select>
          <span className="toolbar-radio-group">
            <label><input type="radio" name="sctPlat" checked={platform === 'P'} onChange={() => setPlatform('P')} /><span>PC 메뉴</span></label>
            <label><input type="radio" name="sctPlat" checked={platform === 'M'} onChange={() => setPlatform('M')} /><span>모바일 메뉴</span></label>
          </span>
          <span style={{ fontSize: 11, color: '#6b7280' }}>'사용'을 풀면 그 메뉴가 숨겨지고, '파일저장'을 풀면 그 화면에서 엑셀로 저장할 수 없습니다.</span>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 8 }}>
          <div style={{ width: 360, minWidth: 280, display: 'flex', flexDirection: 'column' }}>
            <DataGrid menuId={MENU_ID} gridId="dw_1"
              columns={[
                { key: 'menu_id', label: '화면ID', width: 110 },
                { key: 'menu_yn', label: '사용', width: 50, editable: true, type: 'checkbox', align: 'center' },
                { key: 'menu_nm', label: '화면 명칭', width: 160 },
              ]}
              data={parentRows}
              selectedRowIndex={parentRows.findIndex((r) => r.menu_id === selParent)}
              onRowClick={(row) => row && setSelParent(row.menu_id)}
              onCellChange={onParentChange}
              showFooter={false}
              emptyMessage={menuSearched ? '메뉴가 없습니다.' : '보안 그룹을 고르면 메뉴가 나옵니다.'} />
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <DataGrid menuId={MENU_ID} gridId="dw_1_1"
              columns={[
                { key: 'menu_nm', label: '화면 명칭', width: 220 },
                { key: 'menu_yn', label: '사용', width: 50, editable: true, type: 'checkbox', align: 'center' },
                { key: 'file_save_yn', label: '파일저장', width: 70, editable: true, type: 'checkbox', align: 'center' },
              ]}
              data={childRows}
              onCellChange={onChildChange}
              showFooter={false}
              emptyMessage={menuSearched ? '왼쪽에서 대메뉴를 고르세요.' : ''} />
          </div>
        </div>
      </div>

      {/* Tab2: 보안그룹 등록 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: activeTab === 'tab2' ? 'flex' : 'none', flexDirection: 'column' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_sct"
          columns={SCT_COLUMNS}
          data={sctData}
          onRowClick={(_, idx) => setSelectedSctIdx(idx)}
          onCellChange={handleCellChange}
          excelName="보안그룹목록"
          emptyMessage={sctSearched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          showFooter={false}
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
