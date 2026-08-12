/**
 * 상품 등록 모바일 (GoodsCretMobile.jsx)
 *
 * 구조: 카드 목록 ↔ 편집 폼 (6개 필드)
 * 매장 단위 등록 전용 (분배/매장 패널 없음)
 * 백엔드 API: 기존 goods-cret 라우터 공유
 *
 * 필드: gd_id(자동), gd_nm, gdmr_id(소분류), gd_uc(판매단가), sort_no, live_yn
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';

const GoodsCretMobile = ({ user, onBack, onMenuOpen }) => {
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
  const [gdmrList, setGdmrList] = useState([]); // 소분류 드롭다운 (폼용, 전체)

  /* ── 필터 (목록 내 검색) ── */
  const [searchText, setSearchText] = useState('');
  const [filterGdmr, setFilterGdmr] = useState('');

  /* ── 편집 모드 ── */
  const [editItem, setEditItem] = useState(null);
  const [isNew, setIsNew] = useState(false);

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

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
    const params = { h_id, s_id, shop_id };

    setLoading(true);
    setSearched(true);
    try {
      const [goods, gdmr] = await Promise.all([
        apiFetchRaw('/api/goods-cret/list', params, opts),
        apiFetchRaw('/api/goods-cret/gdmr', { h_id, s_id, shop_id, gdmj_id: '' }, opts),
      ]);
      setData(Array.isArray(goods) ? goods : []);
      setGdmrList(Array.isArray(gdmr) ? gdmr : []);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, user]);

  /* ── 목록 필터 ── */
  const filteredData = useMemo(() => {
    return data.filter(r => {
      if (searchText && !(r.gd_nm || '').includes(searchText)) return false;
      if (filterGdmr && r.gdmr_id !== filterGdmr) return false;
      return true;
    });
  }, [data, searchText, filterGdmr]);

  /* ── 소분류명 조회 헬퍼 ── */
  const getGdmrName = useCallback((gdmr_id) => {
    const found = gdmrList.find(g => g.gdmr_id === gdmr_id);
    return found ? found.gdmr_nm : gdmr_id || '-';
  }, [gdmrList]);

  /* ── 카드 터치 → 편집 ── */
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

    setEditItem({
      h_id, s_id, shop_id,
      gd_id: '', gd_nm: '', gdmr_id: '', gd_uc: 0, sort_no: 0, live_yn: 'Y',
      // 기본값 (데스크탑 doNew 참고)
      gd_uc_st: 'N', gd_tax_st: 'V', gd_tax_per: 10, unit_id: 'EA', stk_st: 'N',
      gd_dp_yn: 'Y', gd_dp_spc_yn: 'N', gd_cut_yn: 'N', gd_ea_cut_yn: 'N',
      gd_nm_mod_yn: 'N', gd_qty_mod_yn: 'N', gd_uc_mod_yn: 'Y', gd_uc_input_yn: 'N',
      gd_dst_yn: 'Y', gd_st: 'N', gd_spl_st: 'N', gd_upp_st: 'N',
      gd_cook_yn: 'N', gd_opt_st: 'N', gd_pgr_yn: 'N',
      gd_pnt_yn: 'N', gd_pnt: 0, gd_pnt_crg_yn: 'Y', gd_cms_yn: 'N',
      gd_mon_yn: 'Y', gd_tue_yn: 'Y', gd_wed_yn: 'Y', gd_thu_yn: 'Y',
      gd_fri_yn: 'Y', gd_sat_yn: 'Y', gd_sun_yn: 'Y', gd_hday_yn: 'Y',
      gd_bsn_fm_tm: '0000', gd_bsn_to_tm: '2359',
      gd_text_bold_yn: 'Y', gd_kds_yn: 'Y', gd_bsn_yn: 'Y',
      gd_pkg_uc: 0, gd_dlr_uc: 0, gd_cs_uc: 0, gd_prs_uc: 0, gd_pcost: 0,
      gd_svc_crg_dval: 0, gd_env_crg_dval: 0, gd_env_crg_st: 'N',
      stk_qty: 0, gd_scale_yn: 'N', flag: 'N',
    });
    setIsNew(true);
  }, [filters, user]);

  /* ── 폼 필드 변경 ── */
  const onFieldChange = useCallback((key, value) => {
    setEditItem(prev => ({ ...prev, [key]: value }));
  }, []);

  /* ── 저장 ── */
  const doSave = useCallback(() => {
    if (!editItem) return;
    if (!(editItem.gd_nm || '').trim()) { showMsg('상품명을 입력하세요.', 'warning'); return; }
    if (!(editItem.gdmr_id || '').trim()) { showMsg('소분류를 선택하세요.', 'warning'); return; }

    const shop_id = filters.shop_id || 'ALL';

    setConfirmDlg({
      show: true,
      message: '저장하시겠습니까?',
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading(true);
        try {
          const row = { ...editItem, _dirty: true };
          // gd_prt_nm 자동 채움 (PB ue_dw_validation)
          if (!row.gd_prt_nm) row.gd_prt_nm = row.gd_nm;

          await apiFetchRaw('/api/goods-cret/save', null, {
            method: 'POST',
            body: JSON.stringify({
              target_shop_ids: [shop_id],
              goods_rows: [row],
            }),
          });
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
  }, [editItem, filters, doSearch]);

  /* ════════════════════════════════════════
     편집 폼 렌더링
  ════════════════════════════════════════ */
  if (editItem) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
        {/* 헤더 */}
        <div style={st.formHeader}>
          <button type="button" style={st.formBackBtn} onClick={() => setEditItem(null)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <span style={st.formHeaderTitle}>{isNew ? '상품 신규' : '상품 수정'}</span>
          <div style={{ width: 36 }} />
        </div>

        {/* 폼 본문 */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 16px 0', WebkitOverflowScrolling: 'touch' }}>
          <div style={st.formCard}>
            {/* 상품 ID */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>상품 ID</label>
              <input type="text" value={editItem.gd_id || ''} readOnly
                style={{ ...st.formInput, background: '#f3f4f6', color: '#9ca3af' }}
                placeholder="자동 생성" />
            </div>

            {/* 상품명 */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>상품명 <span style={{ color: '#ef4444' }}>*</span></label>
              <input type="text" value={editItem.gd_nm || ''}
                onChange={e => onFieldChange('gd_nm', e.target.value)}
                style={st.formInput} placeholder="상품명을 입력하세요" />
            </div>

            {/* 소분류 */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>소분류 <span style={{ color: '#ef4444' }}>*</span></label>
              <select value={editItem.gdmr_id || ''} onChange={e => onFieldChange('gdmr_id', e.target.value)} style={st.formSelect}>
                <option value="">선택</option>
                {gdmrList.map(g => <option key={g.gdmr_id} value={g.gdmr_id}>{g.gdmr_nm}</option>)}
              </select>
            </div>

            {/* 판매단가 */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>판매단가</label>
              <input type="number" inputMode="numeric" value={editItem.gd_uc ?? 0}
                onChange={e => onFieldChange('gd_uc', Number(e.target.value) || 0)}
                style={st.formInput} />
            </div>

            {/* 순서 */}
            <div style={st.formGroup}>
              <label style={st.formLabel}>순서</label>
              <input type="number" inputMode="numeric" value={editItem.sort_no ?? 0}
                onChange={e => onFieldChange('sort_no', Number(e.target.value) || 0)}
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
          <button type="button" style={st.formCancelBtn} onClick={() => setEditItem(null)}>취소</button>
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
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif", position: 'relative' }}>
      <MobileToolbar
        user={user} title="상품 등록" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="none"
        buttons={{ search: true }}
      >
        {/* 소분류 필터 + 상품명 검색 */}
        <div style={fs.row}>
          <span style={fs.label}>소분류</span>
          <select value={filterGdmr} onChange={e => setFilterGdmr(e.target.value)}
            style={{ flex: 1, padding: '7px 8px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 12, minWidth: 0 }}>
            <option value="">전체</option>
            {gdmrList.map(g => <option key={g.gdmr_id} value={g.gdmr_id}>{g.gdmr_nm}</option>)}
          </select>
        </div>
        <div style={fs.row}>
          <span style={fs.label}>상품명</span>
          <div style={{ flex: 1, position: 'relative', minWidth: 0 }}>
            <input type="text" value={searchText} onChange={e => setSearchText(e.target.value)}
              placeholder="상품명 검색"
              style={{ width: '100%', padding: '7px 28px 7px 8px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 12, boxSizing: 'border-box' }} />
            {searchText && (
              <button type="button" onClick={() => setSearchText('')}
                style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                         background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                         fontSize: 16, color: '#9ca3af', lineHeight: 1 }}>✕</button>
            )}
          </div>
        </div>
      </MobileToolbar>

      {/* ── 건수 바 ── */}
      {searched && filteredData.length > 0 && (
        <div style={st.countBar}>
          <span style={st.countText}>
            {filteredData.length}건{data.length !== filteredData.length ? ` / 전체 ${data.length}건` : ''}
          </span>
        </div>
      )}

      {/* ── 카드 목록 ── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        {!searched ? (
          <div style={st.emptyMsg}>조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : filteredData.length === 0 ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          filteredData.map((item, idx) => (
            <div key={item.gd_id || idx} style={st.card} onClick={() => openEdit(item)}>
              <div style={st.cardTop}>
                <span style={st.cardName}>{item.gd_nm || '(이름없음)'}</span>
                <span style={st.cardPrice}>{numFmt(item.gd_uc)}원</span>
              </div>
              <div style={st.cardBottom}>
                <span style={st.cardGdmr}>{getGdmrName(item.gdmr_id)}</span>
                <span style={st.cardMeta}>순서: {item.sort_no ?? 0}</span>
                <span style={{ ...st.cardBadge, background: item.live_yn === 'Y' ? '#dcfce7' : '#fee2e2', color: item.live_yn === 'Y' ? '#16a34a' : '#dc2626' }}>
                  {item.live_yn === 'Y' ? '사용' : '미사용'}
                </span>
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

export default GoodsCretMobile;

/* ════════════════════════════════════════
   스타일
════════════════════════════════════════ */
const st = {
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
  cardName: { fontSize: 14, fontWeight: 600, color: '#111827', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  cardPrice: { fontSize: 14, fontWeight: 700, color: BRAND, flexShrink: 0, marginLeft: 8 },
  cardBottom: {
    display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
  },
  cardGdmr: { fontSize: 11, color: '#6b7280', background: '#f3f4f6', padding: '1px 6px', borderRadius: 4 },
  cardMeta: { fontSize: 11, color: '#9ca3af' },
  cardBadge: {
    fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 10,
  },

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
  formCancelBtn: {
    padding: '12px 24px', background: '#fff', color: '#6b7280',
    border: '1px solid #d1d5db', borderRadius: 10,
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
