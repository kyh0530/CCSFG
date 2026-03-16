/**
 * 품절상품 관리 모바일 (GoodsSoldoutMngMobile.jsx)
 *
 * PC GoodsSoldoutMng.jsx의 모바일 버전
 * 모바일에서는 품절상태(gd_dp_spc_yn)만 변경 가능
 * 검색 조건: 상품명, ID, 소분류
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';

/* 품절상태 옵션 */
const SPC_OPTIONS = [
  { value: 'N', label: '기본', color: '#6b7280', bg: '#f3f4f6' },
  { value: 'P', label: '품절', color: '#dc2626', bg: '#fee2e2' },
  { value: 'W', label: '준비중', color: '#d97706', bg: '#fef3c7' },
  { value: 'B', label: '베스트', color: '#2563eb', bg: '#dbeafe' },
  { value: 'Y', label: '공백', color: '#9ca3af', bg: '#f9fafb' },
];
const getSpcStyle = (v) => SPC_OPTIONS.find(o => o.value === v) || SPC_OPTIONS[0];

const GoodsSoldoutMngMobile = ({ user, onBack, onMenuOpen }) => {
  /* ── 공통 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  /* ── 데이터 ── */
  const [data, setData] = useState([]);
  const [gdmrList, setGdmrList] = useState([]);
  const uidRef = useRef(0);

  /* ── 검색 필터 ── */
  const [searchNm, setSearchNm] = useState('');
  const [searchId, setSearchId] = useState('');
  const [filterGdmr, setFilterGdmr] = useState('');

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  /* ── 브랜드/매장 변경 시 화면 초기화 ── */
  useEffect(() => {
    setData([]);
    setGdmrList([]);
    setSearched(false);
    setSearchNm('');
    setSearchId('');
    setFilterGdmr('');
  }, [filters.s_id, filters.shop_id]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    setLoading(true);
    setSearched(true);
    try {
      const [list, gdmr] = await Promise.all([
        apiFetchRaw('/api/goods-soldout-mng/list', { h_id, s_id, shop_id }, opts),
        apiFetchRaw('/api/goods-cret/gdmr', { h_id, s_id, shop_id, gdmj_id: '' }, opts),
      ]);
      setData((Array.isArray(list) ? list : []).map(r => ({ ...r, _uid: ++uidRef.current })));
      setGdmrList(Array.isArray(gdmr) ? gdmr : []);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, user]);

  /* ── 프론트 필터링 ── */
  const filteredData = useMemo(() => {
    let rows = data;
    if (searchNm.trim()) {
      const kw = searchNm.trim().toUpperCase();
      rows = rows.filter(r => (r.gd_nm || '').toUpperCase().includes(kw));
    }
    if (searchId.trim()) {
      const kw = searchId.trim().toUpperCase();
      rows = rows.filter(r => (r.gd_id || '').toUpperCase().includes(kw));
    }
    if (filterGdmr) {
      rows = rows.filter(r => r.gdmr_id === filterGdmr);
    }
    return rows;
  }, [data, searchNm, searchId, filterGdmr]);

  /* 소분류명 헬퍼 */
  const getGdmrName = useCallback((gdmr_id) => {
    const found = gdmrList.find(g => g.gdmr_id === gdmr_id);
    return found ? found.gdmr_nm : gdmr_id || '-';
  }, [gdmrList]);

  /* 변경된 건수 */
  const dirtyCount = useMemo(() => data.filter(r => r._dirty).length, [data]);

  /* 상태별 건수 (필터링된 데이터 기준) */
  const spcCounts = useMemo(() => {
    const counts = {};
    SPC_OPTIONS.forEach(o => { counts[o.value] = 0; });
    filteredData.forEach(r => {
      const v = r.gd_dp_spc_yn || 'N';
      if (counts[v] !== undefined) counts[v]++;
    });
    return counts;
  }, [filteredData]);

  /* ── 품절상태 변경 ── */
  const changeSpcStatus = useCallback((uid, newValue) => {
    setData(prev => prev.map(r =>
      r._uid === uid ? { ...r, gd_dp_spc_yn: newValue, _dirty: true } : r
    ));
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    const dirtyRows = data.filter(r => r._dirty);
    if (dirtyRows.length < 1) {
      showMsg('변경된 데이터가 없습니다.', 'warning');
      return;
    }
    setConfirmDlg({
      show: true,
      message: `${dirtyRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const res = await apiFetchRaw('/api/goods-soldout-mng/save', null, {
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
  }, [data, doSearch]);

  /* 라벨 고정폭 (우정렬) */
  const LBL_W = 42;
  const lblStyle = { ...fs.label, width: LBL_W, minWidth: LBL_W, textAlign: 'right' };
  const inputStyle = { flex: 1, padding: '7px 8px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 12, minWidth: 0 };

  /* ── 렌더 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar
        user={user} title="품절상품 관리" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="none"
        alwaysOpen
        buttons={{ search: false }}
      >
        {/* 소분류 필터 */}
        <div style={fs.row}>
          <span style={lblStyle}>소분류</span>
          <select value={filterGdmr} onChange={e => setFilterGdmr(e.target.value)} style={inputStyle}>
            <option value="">전체</option>
            {gdmrList.map(g => <option key={g.gdmr_id} value={g.gdmr_id}>{g.gdmr_nm}</option>)}
          </select>
        </div>
        {/* 상품명 검색 */}
        <div style={fs.row}>
          <span style={lblStyle}>상품명</span>
          <input type="text" value={searchNm} onChange={e => setSearchNm(e.target.value)}
            placeholder="상품명 검색" style={inputStyle} />
        </div>
        {/* ID 검색 */}
        <div style={fs.row}>
          <span style={lblStyle}>ID</span>
          <input type="text" value={searchId} onChange={e => setSearchId(e.target.value.toUpperCase())}
            placeholder="상품 ID 검색" style={inputStyle} />
        </div>
        {/* 조회 / 저장 버튼 (반반) */}
        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          <button type="button" style={st.btnHalf} onClick={doSearch}>조회</button>
          <button type="button" style={{ ...st.btnHalf, background: '#fff', color: BRAND, border: `1px solid ${BRAND}` }} onClick={doSave}>저장</button>
        </div>
      </MobileToolbar>

      {/* ── 건수 + 상태별 건수 바 ── */}
      {searched && (
        <div style={st.countBar}>
          <div style={st.countRow}>
            <span style={st.countText}>
              {filteredData.length}건{data.length !== filteredData.length ? ` / 전체 ${data.length}건` : ''}
            </span>
            <div style={st.spcCountWrap}>
              {SPC_OPTIONS.map(o => (
                <span key={o.value} style={{ ...st.spcCountBadge, background: o.bg, color: o.color }}>
                  {o.label} {spcCounts[o.value]}
                </span>
              ))}
            </div>
            {dirtyCount > 0 && (
              <span style={st.dirtyBadge}>{dirtyCount}건 변경됨</span>
            )}
          </div>
        </div>
      )}

      {/* ── 카드 목록 ── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 10px 0', WebkitOverflowScrolling: 'touch' }}>
        {!searched ? (
          <div style={st.emptyMsg}>조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : filteredData.length === 0 ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          filteredData.map((item) => {
            const spc = getSpcStyle(item.gd_dp_spc_yn);
            return (
              <div key={item._uid} style={{ ...st.card, ...(item._dirty ? st.cardDirty : {}) }}>
                {/* 1행: 상품명 + 드롭다운 */}
                <div style={st.cardRow1}>
                  <span style={st.cardName}>{item.gd_nm || '(이름없음)'}</span>
                  <div style={{ ...st.spcWrap, background: spc.bg, borderColor: spc.color + '55' }}>
                    <select value={item.gd_dp_spc_yn || 'N'}
                      onChange={e => changeSpcStatus(item._uid, e.target.value)}
                      style={{ ...st.spcSelect, color: spc.color }}>
                      {SPC_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke={spc.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={st.spcArrow}><polyline points="6 9 12 15 18 9" /></svg>
                  </div>
                </div>
                {/* 2행: ID · 소분류 · 단가 · 사용여부 */}
                <div style={st.cardRow2}>
                  <span style={st.cardId}>{item.gd_id}</span>
                  <span style={st.cardGdmr}>{getGdmrName(item.gdmr_id)}</span>
                  <span style={st.cardPrice}>{numFmt(item.gd_uc)}원</span>
                  <span style={{ ...st.liveBadge, background: item.live_yn === 'Y' ? '#dcfce7' : '#fee2e2', color: item.live_yn === 'Y' ? '#16a34a' : '#dc2626' }}>
                    {item.live_yn === 'Y' ? '사용' : '중지'}
                  </span>
                </div>
              </div>
            );
          })
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {loading && <div style={st.loadingOverlay}><div style={st.spinner} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></div>}
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default GoodsSoldoutMngMobile;

/* ════════════════════════════════════════
   스타일
════════════════════════════════════════ */
const st = {
  /* ── 건수 바 ── */
  countBar: {
    padding: '6px 12px', background: '#fff', borderBottom: '1px solid #f3f4f6', flexShrink: 0,
  },
  countRow: {
    display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap',
  },
  countText: { fontSize: 11, color: '#6b7280', fontWeight: 600, marginRight: 2 },
  spcCountWrap: {
    display: 'flex', alignItems: 'center', gap: 4, flex: 1,
  },
  spcCountBadge: {
    fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 8, whiteSpace: 'nowrap',
  },
  dirtyBadge: {
    fontSize: 10, fontWeight: 600, color: '#d97706', background: '#fef3c7',
    padding: '2px 8px', borderRadius: 10,
  },

  /* ── 카드 ── */
  card: {
    background: '#fff', borderRadius: 10, padding: '8px 12px',
    marginBottom: 6, boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
  },
  cardDirty: {
    borderLeft: `3px solid ${BRAND}`,
  },
  cardRow1: {
    display: 'flex', alignItems: 'center', gap: 8,
  },
  cardName: {
    fontSize: 13, fontWeight: 600, color: '#111827',
    flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  spcWrap: {
    position: 'relative', flexShrink: 0, display: 'flex', alignItems: 'center',
    border: '1.5px solid', borderRadius: 8,
    padding: '5px 22px 5px 10px', cursor: 'pointer',
  },
  spcSelect: {
    border: 'none', background: 'transparent', fontSize: 12, fontWeight: 700,
    cursor: 'pointer', padding: 0, outline: 'none',
    WebkitAppearance: 'none', appearance: 'none',
  },
  spcArrow: {
    position: 'absolute', right: 7, top: '50%', transform: 'translateY(-50%)',
    pointerEvents: 'none',
  },
  cardRow2: {
    display: 'flex', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'wrap',
  },
  cardId: { fontSize: 10, color: '#9ca3af' },
  cardGdmr: { fontSize: 10, color: '#6b7280', background: '#f3f4f6', padding: '0px 5px', borderRadius: 3 },
  cardPrice: { fontSize: 10, color: '#6b7280' },
  liveBadge: {
    fontSize: 9, fontWeight: 600, padding: '1px 6px', borderRadius: 8, flexShrink: 0,
  },

  /* ── 버튼 (반반) ── */
  btnHalf: {
    flex: 1, padding: '10px 0', border: 'none', borderRadius: 10,
    fontSize: 14, fontWeight: 600, cursor: 'pointer',
    background: BRAND, color: '#fff',
  },

  /* ── 빈 메시지 ── */
  emptyMsg: {
    textAlign: 'center', color: '#9ca3af', fontSize: 13, padding: '60px 0',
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
