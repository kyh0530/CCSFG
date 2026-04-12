/**
 * SctDpCret - CC보안그룹메뉴 등록
 * Tab1: 보안그룹 ↔ 메뉴 매칭 (SECURITY_DISPLAY)
 * Tab2: 보안그룹 등록 (cc_sct CRUD)
 * - 본사권한으로만 등록 (매장 선택 불필요)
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
  { key: 'sct_id',      label: '보안그룹ID',  width: 100, editable: true },
  { key: 'sct_nm',      label: '보안그룹명',  width: 140, editable: true },
  { key: 'live_yn',     label: '사용',        width: 60,  editable: true, type: 'checkbox', align: 'center' },
  { key: 'if_id',       label: 'IF_ID',       width: 100, editable: true },
  { key: 'memo',        label: '메모',        width: 160, editable: true },
  { key: 'info',        label: '정보',        width: 160, editable: true },
  { key: 'sort_no',     label: '순서',        width: 50,  editable: true, type: 'num', noSum: true },
  { key: 'cret_usrid',  label: '등록자',      width: 80 },
  { key: 'cret_dt',     label: '등록일자',    width: 150 },
  { key: 'mod_usrid',   label: '수정자',      width: 80 },
  { key: 'mod_dt',      label: '수정일자',    width: 150 },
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
    if (!filters.h_id || !filters.s_id) return;
    const data = await apiFetch('/api/sct-dp/sct-combo', {
      h_id: filters.h_id, s_id: filters.s_id,
    });
    if (!data) return;
    setSctCombo(data);
    setSelectedSct('');
    setMenuRows([]);
    setMenuSearched(false);
  }, [filters.h_id, filters.s_id]);

  /* 브랜드 변경 시 콤보 새로 로드 */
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

  /* 숨김 토글 (하위 메뉴만) */
  const toggleHidden = (menuId) => {
    setMenuRows(prev => prev.map(r =>
      r.menu_id === menuId ? { ...r, hidden: r.hidden === 'Y' ? 'N' : 'Y' } : r
    ));
  };

  /* 엑셀차단 토글 */
  const toggleExcelOff = (menuId) => {
    setMenuRows(prev => prev.map(r =>
      r.menu_id === menuId ? { ...r, excel_off: r.excel_off === 'Y' ? 'N' : 'Y' } : r
    ));
  };

  /* 전체 숨김 선택/해제 (대분류 + 하위 모두) */
  const toggleAllHidden = () => {
    const allHidden = menuRows.every(r => r.hidden === 'Y');
    setMenuRows(prev => prev.map(r => ({ ...r, hidden: allHidden ? 'N' : 'Y' })));
  };

  /* 대분류 숨김 토글 → 하위도 함께 */
  const toggleParentHidden = (parentId) => {
    const parent = menuRows.find(r => r.menu_id === parentId);
    const newVal = parent?.hidden === 'Y' ? 'N' : 'Y';
    setMenuRows(prev => prev.map(r =>
      r.menu_id === parentId || r.parent_id === parentId ? { ...r, hidden: newVal } : r
    ));
  };

  /* 메뉴 매칭 저장 — 제한 설정만 SECURITY_DISPLAY에 저장 */
  const saveMenuMatch = async () => {
    if (!selectedSct) { showMsg('보안그룹을 선택하세요.', 'warning'); return; }
    const allRows = menuRows.map(r => ({
      menu_id: r.menu_id,
      hidden: r.hidden || 'N',
      excel_off: r.excel_off || 'N',
    }));
    const restrictedCnt = allRows.filter(r => r.hidden === 'Y' || r.excel_off === 'Y').length;
    setConfirmDlg({
      show: true,
      message: restrictedCnt > 0
        ? `제한 설정 ${restrictedCnt}건을 저장하시겠습니까?`
        : '모든 메뉴가 보임 상태입니다. 기존 제한을 초기화하시겠습니까?',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/sct-dp/menu-match/save', null, {
            method: 'POST',
            body: JSON.stringify({ h_id: filters.h_id, sct_id: selectedSct, rows: allRows }),
          });
          if (res) showMsg(`메뉴 매칭 저장 완료: ${res.count}건`, 'success');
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
    if (!filters.h_id || !filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const data = await apiFetch('/api/sct-dp/sct-list', {
        h_id: filters.h_id, s_id: filters.s_id,
      });
      if (!data) return;
      setSctData((data || []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setSctSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters.h_id, filters.s_id]);

  /* 신규 행 */
  const doNewSct = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const newRow = {
      _uid: ++uidRef.current, _dirty: true, _new: true,
      sct_id: '', sct_nm: '', live_yn: 'Y', if_id: '', memo: '', info: '',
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
      if (action === 'search') loadMenuMatch(selectedSct);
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

  /* ── 메뉴를 PC/모바일 → 부모-자식 그룹으로 정리 ── */
  const { pcGroups, mobileGroups } = useMemo(() => {
    const build = (platform) => {
      const filtered = menuRows.filter(r => r.platform_st === platform);
      const parents = filtered.filter(r => r.parent_yn === 'Y');
      return parents.map(p => ({
        ...p,
        children: filtered.filter(r => r.parent_id === p.menu_id),
      }));
    };
    return { pcGroups: build('P'), mobileGroups: build('M') };
  }, [menuRows]);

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
      <div style={{
        display: 'flex', alignItems: 'center', gap: 0, padding: '0 12px',
        background: '#fff', borderBottom: '1px solid #e2e8f0', flexShrink: 0,
      }}>
        {[
          { id: 'tab1', label: '보안그룹-메뉴 매칭' },
          { id: 'tab2', label: '보안그룹 등록' },
        ].map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            style={{
              padding: '8px 18px', fontSize: 13, fontWeight: activeTab === t.id ? 700 : 400,
              color: activeTab === t.id ? '#1890ff' : '#555',
              background: 'transparent', border: 'none', cursor: 'pointer',
              borderBottom: activeTab === t.id ? '2px solid #1890ff' : '2px solid transparent',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab1: 보안그룹 ↔ 메뉴 매칭 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', display: activeTab === 'tab1' ? 'block' : 'none', padding: '12px 16px' }}>
        {/* 보안그룹 선택 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>보안그룹</label>
          <select
            value={selectedSct}
            onChange={handleSctChange}
            style={{ height: 32, padding: '0 10px', fontSize: 13, border: '1px solid #cbd5e1', borderRadius: 6, minWidth: 200 }}
          >
            <option value="">-- 선택 --</option>
            {sctCombo.map(s => (
              <option key={s.sct_id} value={s.sct_id}>{s.sct_id} - {s.sct_nm}</option>
            ))}
          </select>
          <button type="button" onClick={toggleAllHidden}
            className="toolbar-btn"
          >전체 숨김 선택/해제</button>
        </div>

        {/* 메뉴 체크리스트 (부모-자식 그룹) */}
        {!menuSearched ? (
          <div style={{ color: '#9ca3af', fontSize: 13, padding: 20, textAlign: 'center' }}>
            보안그룹을 선택하면 메뉴 목록이 표시됩니다.
          </div>
        ) : pcGroups.length === 0 && mobileGroups.length === 0 ? (
          <div style={{ color: '#9ca3af', fontSize: 13, padding: 20, textAlign: 'center' }}>
            메뉴가 없습니다.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[
              { label: 'PC 메뉴', groups: pcGroups },
              { label: '모바일 메뉴', groups: mobileGroups },
            ].map(section => section.groups.length > 0 && (
              <div key={section.label}>
                <div style={{
                  fontSize: 14, fontWeight: 800, color: '#1e293b', padding: '6px 0',
                  borderBottom: '2px solid #1e293b', marginBottom: 8,
                  display: 'flex', alignItems: 'center', gap: 6,
                }}>
                  {section.label === '모바일 메뉴' ? '📱' : '🖥️'} {section.label}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {section.groups.map(group => {
                    const hiddenCnt = group.children.filter(c => c.hidden === 'Y').length;
                    const childTotal = group.children.length;
                    return (
                      <div key={group.menu_id} style={{
                        background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden',
                      }}>
                        {/* 부모 메뉴 헤더 */}
                        <div style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          padding: '8px 14px',
                          background: group.hidden === 'Y' ? '#fef2f2' : hiddenCnt > 0 ? '#fffbeb' : '#f8fafc',
                          borderBottom: '1px solid #e5e7eb', userSelect: 'none',
                          textDecoration: group.hidden === 'Y' ? 'line-through' : 'none',
                          color: group.hidden === 'Y' ? '#9ca3af' : '#1e293b',
                        }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
                            <input type="checkbox" checked={group.hidden === 'Y'}
                              onChange={() => toggleParentHidden(group.menu_id)}
                              style={{ width: 16, height: 16, accentColor: '#dc2626' }} />
                            {group.menu_nm}
                          </label>
                          <span style={{ fontSize: 11, fontWeight: 500, color: hiddenCnt > 0 ? '#dc2626' : '#6b7280' }}>
                            {hiddenCnt > 0 ? `숨김 ${hiddenCnt}/${childTotal}` : `${childTotal}개`}
                          </span>
                        </div>
                        {/* 자식 메뉴 */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 0 }}>
                          {group.children.map(child => (
                            <div key={child.menu_id} style={{
                              display: 'flex', alignItems: 'center', gap: 8,
                              padding: '6px 14px', fontSize: 13,
                              color: child.hidden === 'Y' ? '#9ca3af' : '#374151',
                              background: child.hidden === 'Y' ? '#fafafa' : 'transparent',
                              borderBottom: '1px solid #f3f4f6',
                              textDecoration: child.hidden === 'Y' ? 'line-through' : 'none',
                            }}>
                              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', flex: 1, minWidth: 0 }}
                                title="체크 시 숨김 처리">
                                <input type="checkbox" checked={child.hidden === 'Y'}
                                  onChange={() => toggleHidden(child.menu_id)}
                                  style={{ width: 16, height: 16, accentColor: '#dc2626', flexShrink: 0 }} />
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{child.menu_nm}</span>
                              </label>
                              <label style={{
                                display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', flexShrink: 0,
                                fontSize: 11, color: child.excel_off === 'Y' ? '#dc2626' : '#9ca3af',
                              }} title="체크 시 엑셀저장 차단">
                                <input type="checkbox" checked={child.excel_off === 'Y'}
                                  onChange={() => toggleExcelOff(child.menu_id)}
                                  style={{ width: 13, height: 13, accentColor: '#dc2626' }} />
                                엑셀차단
                              </label>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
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
