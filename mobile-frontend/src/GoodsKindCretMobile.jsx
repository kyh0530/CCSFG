/**
 * 상품분류 등록 모바일 (GoodsKindCretMobile.jsx)
 *
 * 구조: 탭(소/중/대분류) + 카드 목록 ↔ 편집 폼
 * 매장 단위 등록 전용 (분배 기능 없음)
 * 백엔드 API: 기존 goods-kind-cret 라우터 공유
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';

/* ── 탭 정의 ── */
const TABS = [
  { key: 'minor',  label: '소분류', idKey: 'gdmr_id', nmKey: 'gdmr_nm', parentLabel: '중분류', parentKey: 'gdmj_id' },
  { key: 'major',  label: '중분류', idKey: 'gdmj_id', nmKey: 'gdmj_nm', parentLabel: '대분류', parentKey: 'gdh_id' },
  { key: 'higher', label: '대분류', idKey: 'gdh_id',  nmKey: 'gdh_nm',  parentLabel: null,     parentKey: null },
];

const GoodsKindCretMobile = ({ user, onBack, onMenuOpen }) => {
  /* ── 공통 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [activeTab, setActiveTab] = useState('minor');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 데이터 ── */
  const [data, setData] = useState([]);
  const [gdhOptions, setGdhOptions] = useState([]);
  const [gdmjOptions, setGdmjOptions] = useState([]);

  /* ── 편집 모드 ── */
  const [editItem, setEditItem] = useState(null); // null=목록, object=편집폼
  const [isNew, setIsNew] = useState(false);

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const tab = TABS.find(t => t.key === activeTab);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id) return;

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    const params = { h_id, s_id, shop_id, live_yn: 'Y' };

    setLoading(true);
    setSearched(true);
    try {
      let listData;
      if (activeTab === 'minor') {
        const [list, gdh, gdmj] = await Promise.all([
          apiFetchRaw('/api/goods-kind-cret/minor', params, opts),
          apiFetchRaw('/api/goods-kind-cret/gdh-options', params, opts),
          apiFetchRaw('/api/goods-kind-cret/gdmj-options', params, opts),
        ]);
        listData = list;
        setGdhOptions(gdh || []);
        setGdmjOptions(gdmj || []);
      } else if (activeTab === 'major') {
        const [list, gdh] = await Promise.all([
          apiFetchRaw('/api/goods-kind-cret/major', params, opts),
          apiFetchRaw('/api/goods-kind-cret/gdh-options', params, opts),
        ]);
        listData = list;
        setGdhOptions(gdh || []);
      } else {
        listData = await apiFetchRaw('/api/goods-kind-cret/higher', params, opts);
      }
      setData(Array.isArray(listData) ? listData : []);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, activeTab, user]);

  /* ── 탭 변경 ── */
  const onTabChange = useCallback((key) => {
    setActiveTab(key);
    setData([]);
    setSearched(false);
    setEditItem(null);
  }, []);

  /* ── 카드 터치 → 편집 모드 ── */
  const openEdit = useCallback((item) => {
    setEditItem({ ...item });
    setIsNew(false);
  }, []);

  /* ── 신규 ── */
  const openNew = useCallback(() => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    let newItem;
    if (activeTab === 'higher') {
      newItem = { h_id, s_id, shop_id, gdh_id: '', gdh_nm: '', live_yn: 'Y', sort_no: 0 };
    } else if (activeTab === 'major') {
      newItem = { h_id, s_id, shop_id, gdmj_id: '', gdmj_nm: '', gdh_id: '', gdmj_dp_yn: 'Y', gdmj_prs_yn: 'N', live_yn: 'Y', sort_no: 0 };
    } else {
      newItem = { h_id, s_id, shop_id, gdmr_id: '', gdmr_nm: '', gdmj_id: '', gdmr_dp_yn: 'Y', gdmr_prs_yn: 'N', gdmr_bsn_yn: 'Y', live_yn: 'Y', sort_no: 0 };
    }
    setEditItem(newItem);
    setIsNew(true);
  }, [filters, activeTab, user]);

  /* ── 폼 필드 변경 ── */
  const onFieldChange = useCallback((key, value) => {
    setEditItem(prev => ({ ...prev, [key]: value }));
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    if (!editItem) return;
    const nmKey = tab.nmKey;
    if (!(editItem[nmKey] || '').trim()) {
      showMsg(`${tab.label}명을 입력하세요.`, 'warning');
      return;
    }
    // 상위 분류 필수 (소분류→중분류, 중분류→대분류)
    if (tab.parentKey && !(editItem[tab.parentKey] || '').trim()) {
      showMsg(`${tab.parentLabel}를 선택하세요.`, 'warning');
      return;
    }
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';

    setConfirmDlg({
      show: true,
      message: `저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const row = { ...editItem, _dirty: true, _isNew: isNew };
          // 순서: 빈값(미입력)은 0으로 저장
          row.sort_no = (editItem.sort_no === '' || editItem.sort_no == null) ? 0 : Number(editItem.sort_no);
          // 원본 ID 보존 (기존 행 수정 시)
          if (!isNew) {
            if (activeTab === 'higher') row._orig_gdh_id = row.gdh_id;
            if (activeTab === 'major') row._orig_gdmj_id = row.gdmj_id;
            if (activeTab === 'minor') row._orig_gdmr_id = row.gdmr_id;
          }
          await apiFetchRaw(
            `/api/goods-kind-cret/save?h_id=${encodeURIComponent(h_id)}&s_id=${encodeURIComponent(s_id)}&shop_id=${encodeURIComponent(shop_id)}`,
            null,
            { method: 'POST', body: JSON.stringify({ tab_type: activeTab, rows: [row] }) },
          );
          showMsg('저장 완료', 'success');
          setEditItem(null);
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [editItem, tab, filters, activeTab, isNew, user, doSearch]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    if (!editItem) return;
    const idKey = tab.idKey;
    const idVal = (editItem[idKey] || '').trim();
    if (!idVal) {
      // 신규 행은 그냥 폼 닫기
      setEditItem(null);
      return;
    }
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${idVal}] ${tab.label}을(를) 삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          await apiFetchRaw(
            `/api/goods-kind-cret/delete?h_id=${encodeURIComponent(h_id)}&s_id=${encodeURIComponent(s_id)}&shop_id=${encodeURIComponent(shop_id)}`,
            null,
            { method: 'POST', body: JSON.stringify({ tab_type: activeTab, id_value: idVal }) },
          );
          showMsg('삭제 완료', 'success');
          setEditItem(null);
          doSearch();
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [editItem, tab, filters, activeTab, user, doSearch]);

  /* ── 상위 분류명 조회 헬퍼 ── */
  const getParentName = useCallback((item) => {
    if (activeTab === 'minor') {
      const mj = gdmjOptions.find(g => g.gdmj_id === item.gdmj_id);
      return mj ? mj.gdmj_nm : item.gdmj_id || '-';
    }
    if (activeTab === 'major') {
      const gh = gdhOptions.find(g => g.gdh_id === item.gdh_id);
      return gh ? gh.gdh_nm : item.gdh_id || '-';
    }
    return '';
  }, [activeTab, gdmjOptions, gdhOptions]);

  /* ════════════════════════════════════════
     편집 폼 렌더링
  ════════════════════════════════════════ */
  if (editItem) {
    const idKey = tab.idKey;
    const nmKey = tab.nmKey;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
        {/* 헤더 */}
        <div style={st.formHeader}>
          <button type="button" style={st.formBackBtn} onClick={() => setEditItem(null)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <span style={st.formHeaderTitle}>{isNew ? `${tab.label} 신규` : `${tab.label} 수정`}</span>
          <div style={{ width: 36 }} />
        </div>

        {/* 폼 본문 */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 16px 0', WebkitOverflowScrolling: 'touch' }}>
          <div style={st.formCard}>
            {/* ID */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>ID</label>
              <input type="text" value={editItem[idKey] || ''} readOnly
                style={{ ...st.formInput, background: '#f3f4f6', color: '#9ca3af' }}
                placeholder="자동 생성" />
            </div>

            {/* 이름 */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>{tab.label}명 <span style={{ color: '#ef4444' }}>*</span></label>
              <input type="text" value={editItem[nmKey] || ''}
                onChange={e => onFieldChange(nmKey, e.target.value)}
                style={st.formInput} placeholder={`${tab.label}명을 입력하세요`} />
            </div>

            {/* 상위 분류 (소분류→중분류, 중분류→대분류) */}
            {activeTab === 'minor' && (
              <div style={st.formGroup}>
                <label style={st.formLabel}>중분류</label>
                <select value={editItem.gdmj_id || ''} onChange={e => onFieldChange('gdmj_id', e.target.value)} style={st.formSelect}>
                  <option value="">선택</option>
                  {gdmjOptions.map(g => <option key={g.gdmj_id} value={g.gdmj_id}>{g.gdmj_nm}</option>)}
                </select>
              </div>
            )}
            {activeTab === 'major' && (
              <div style={st.formGroup}>
                <label style={st.formLabel}>대분류</label>
                <select value={editItem.gdh_id || ''} onChange={e => onFieldChange('gdh_id', e.target.value)} style={st.formSelect}>
                  <option value="">선택</option>
                  {gdhOptions.map(g => <option key={g.gdh_id} value={g.gdh_id}>{g.gdh_nm}</option>)}
                </select>
              </div>
            )}

            {/* 순서 */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>순서</label>
              <input type="number" inputMode="numeric" value={editItem.sort_no ?? ''}
                onChange={e => onFieldChange('sort_no', e.target.value === '' ? '' : Number(e.target.value))}
                style={st.formInput} />
            </div>

            {/* 사용여부 토글 */}
            <div style={{ ...st.formGroup, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <label style={st.formLabel}>사용</label>
              <div style={{ ...st.toggle, background: editItem.live_yn === 'Y' ? BRAND : '#d1d5db' }}
                onClick={() => onFieldChange('live_yn', editItem.live_yn === 'Y' ? 'N' : 'Y')}>
                <div style={{ ...st.toggleKnob, transform: editItem.live_yn === 'Y' ? 'translateX(20px)' : 'translateX(0)' }} />
              </div>
            </div>
          </div>
        </div>

        {/* 하단 버튼 */}
        <div style={st.formBtnRow}>
          {!isNew && (
            <button type="button" style={st.formDeleteBtn} onClick={doDelete}>삭제</button>
          )}
          <button type="button" style={st.formSaveBtn} onClick={doSave}>저장</button>
        </div>

        {loading && <div style={st.loadingOverlay}><div style={st.spinner} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></div>}
        <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))} />
        <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
      </div>
    );
  }

  /* ════════════════════════════════════════
     목록 모드 렌더링
  ════════════════════════════════════════ */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar
        user={user} title="상품분류 등록" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="none"
        buttons={{ search: true }}
      />

      {/* ── 탭 바 ── */}
      <div style={st.tabBar}>
        {TABS.map(t => (
          <button type="button" key={t.key}
            style={{ ...st.tabBtn, ...(activeTab === t.key ? st.tabBtnActive : {}) }}
            onClick={() => onTabChange(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── 건수 바 ── */}
      {searched && data.length > 0 && (
        <div style={st.countBar}>
          <span style={st.countText}>{data.length}건</span>
        </div>
      )}

      {/* ── 카드 목록 ── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        {!searched ? (
          <div style={st.emptyMsg}>조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : data.length === 0 ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          data.map((item, idx) => (
            <div key={item[tab.idKey] || idx} style={st.card} onClick={() => openEdit(item)}>
              <div style={st.cardTop}>
                <span style={st.cardName}>{item[tab.nmKey] || '(이름없음)'}</span>
                <span style={{ ...st.cardBadge, background: item.live_yn === 'Y' ? '#dcfce7' : '#fee2e2', color: item.live_yn === 'Y' ? '#16a34a' : '#dc2626' }}>
                  {item.live_yn === 'Y' ? '사용' : '미사용'}
                </span>
              </div>
              <div style={st.cardBottom}>
                <span style={st.cardId}>{item[tab.idKey]}</span>
                {tab.parentLabel && (
                  <span style={st.cardParent}>{tab.parentLabel}: {getParentName(item)}</span>
                )}
                <span style={st.cardSort}>순서: {item.sort_no ?? 0}</span>
              </div>
            </div>
          ))
        )}
        <div style={{ height: 'calc(80px + env(safe-area-inset-bottom))' }} />
      </div>

      {/* ── FAB 신규 버튼 ── */}
      <button type="button" style={st.fab} onClick={openNew}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round">
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      </button>

      {loading && <div style={st.loadingOverlay}><div style={st.spinner} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></div>}
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default GoodsKindCretMobile;

/* ════════════════════════════════════════
   스타일
════════════════════════════════════════ */
const st = {
  /* ── 탭 바 ── */
  tabBar: {
    display: 'flex', background: '#fff', borderBottom: '1px solid #e5e7eb', flexShrink: 0,
  },
  tabBtn: {
    flex: 1, padding: '10px 0', border: 'none', background: 'transparent',
    fontSize: 13, fontWeight: 500, color: '#6b7280', cursor: 'pointer',
    borderBottom: '2px solid transparent', transition: 'all 0.2s',
  },
  tabBtnActive: {
    color: BRAND, fontWeight: 700, borderBottomColor: BRAND,
  },

  /* ── 건수 바 ── */
  countBar: {
    padding: '6px 16px', background: '#fff', borderBottom: '1px solid #f3f4f6', flexShrink: 0,
  },
  countText: { fontSize: 11, color: '#6b7280', fontWeight: 600 },

  /* ── 카드 ── */
  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)', cursor: 'pointer',
  },
  cardTop: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6,
  },
  cardName: { fontSize: 14, fontWeight: 600, color: '#111827' },
  cardBadge: {
    fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 10,
  },
  cardBottom: {
    display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
  },
  cardId: { fontSize: 11, color: '#9ca3af' },
  cardParent: { fontSize: 11, color: '#6b7280' },
  cardSort: { fontSize: 11, color: '#9ca3af' },

  /* ── FAB ── */
  fab: {
    position: 'absolute', bottom: 'calc(20px + env(safe-area-inset-bottom))', right: 16,
    width: 52, height: 52, borderRadius: 26,
    background: BRAND, border: 'none', boxShadow: '0 4px 12px rgba(0,200,150,0.4)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
    zIndex: 100,
  },

  /* ── 빈 메시지 ── */
  emptyMsg: {
    textAlign: 'center', color: '#9ca3af', fontSize: 13, padding: '60px 0',
  },

  /* ── 편집 폼 헤더 ── */
  formHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '10px 12px',
    background: 'linear-gradient(135deg, #00a87e 0%, #007a5e 100%)',
    flexShrink: 0,
  },
  formBackBtn: {
    width: 36, height: 36, borderRadius: 10,
    background: 'rgba(255,255,255,0.2)', border: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', color: '#fff', padding: 0,
  },
  formHeaderTitle: { fontSize: 16, fontWeight: 700, color: '#fff' },

  /* ── 폼 카드 ── */
  formCard: {
    background: '#fff', borderRadius: 12, padding: '16px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  formGroup: {
    display: 'flex', flexDirection: 'column', marginBottom: 16,
  },
  formLabel: {
    fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 6,
  },
  formInput: {
    padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 14, color: '#111827', background: '#fff', boxSizing: 'border-box',
    outline: 'none', WebkitAppearance: 'none',
  },
  formSelect: {
    padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 14, color: '#111827', background: '#fff', boxSizing: 'border-box',
    WebkitAppearance: 'none', appearance: 'none',
  },

  /* ── 토글 ── */
  toggle: {
    width: 44, height: 24, borderRadius: 12, padding: 2, cursor: 'pointer',
    transition: 'background 0.2s', position: 'relative',
  },
  toggleKnob: {
    width: 20, height: 20, borderRadius: 10, background: '#fff',
    boxShadow: '0 1px 3px rgba(0,0,0,0.2)', transition: 'transform 0.2s',
  },

  /* ── 폼 하단 버튼 ── */
  formBtnRow: {
    display: 'flex', gap: 10, padding: '12px 16px',
    paddingBottom: 'calc(12px + env(safe-area-inset-bottom))',
    background: '#fff', borderTop: '1px solid #e5e7eb', flexShrink: 0,
  },
  formSaveBtn: {
    flex: 1, padding: '12px 0', background: BRAND, color: '#fff', border: 'none',
    borderRadius: 10, fontSize: 15, fontWeight: 700, cursor: 'pointer',
  },
  formDeleteBtn: {
    padding: '12px 24px', background: '#fff', color: '#ef4444',
    border: '1px solid #fca5a5', borderRadius: 10,
    fontSize: 15, fontWeight: 700, cursor: 'pointer',
  },

  /* ── 로딩 ── */
  loadingOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(255,255,255,0.6)', display: 'flex',
    alignItems: 'center', justifyContent: 'center', zIndex: 200,
  },
  spinner: {
    width: 32, height: 32, borderRadius: '50%',
    border: '3px solid #e5e7eb', borderTopColor: BRAND,
    animation: 'spin 0.8s linear infinite',
  },
};
