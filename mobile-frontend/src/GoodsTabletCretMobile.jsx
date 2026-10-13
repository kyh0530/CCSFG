/**
 * 태블릿 상품 관리 모바일 (GoodsTabletCretMobile.jsx)
 *
 * goods.tablet_use_yn='Y'인 상품을 대상으로 태블릿 전용 옵션 편집:
 *   상태(N=정상/S=품절/P=준비중/B=공백), 사용여부, 순서, 태블릿명, 배지
 *
 * 백엔드: /api/goods-tablet-cret (list, save)
 * 저장 테이블: goods_tablet (h_id, s_id, shop_id, gd_id PK 4개) — cubeQR 메뉴 조회도 같은 값을 쓴다
 * 고친 칸만 저장한다(행의 _chg — PC GoodsTabletCret 와 같은 규칙). 목록에 보이는 순서·사용 등
 * 상품 등록 값은 그대로 저장하지 않는다. 태블릿명(gdt_nm)·순서는 비우면 상품 등록 값을 따른다.
 * 배지는 "텍스트|#색상" 또는 텍스트만 (cubeQR·CubeOrder 가 같은 형식을 읽는다)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { BRAND, numFmt } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';

/* 상태 옵션 */
const STATUS_LIST = [
  { value: 'N', label: '정상',  color: '#22c55e', bg: '#dcfce7' },
  { value: 'S', label: '품절',  color: '#ef4444', bg: '#fee2e2' },
  { value: 'P', label: '준비중', color: '#f59e0b', bg: '#fef3c7' },
  { value: 'B', label: '공백',  color: '#94a3b8', bg: '#f3f4f6' },
];
const getStatusStyle = (v) => STATUS_LIST.find(o => o.value === v) || STATUS_LIST[0];

/* 배지 "텍스트|#색상" → { text, color } — PC GoodsTabletCret·CubeStation 배지 편집기와 같은 규칙
   (마지막 '|' 뒤가 '#' 로 시작하면 색상, 색상 없으면 회색, 흰색 배경은 진한 글자) */
const BADGE_MAX = 20;   // goods_tablet.badge NVARCHAR(20)
const BADGE_DEFAULT_BG = '#6b7280';
const parseBadge = (v) => {
  const s = String(v || '');
  const idx = s.lastIndexOf('|');
  const hasColor = idx > 0 && s.substring(idx + 1).startsWith('#');
  const color = hasColor ? s.substring(idx + 1) : BADGE_DEFAULT_BG;
  const white = color.toLowerCase() === '#ffffff';
  return { text: (hasColor ? s.substring(0, idx) : s).trim(), color, fg: white ? '#1e293b' : '#fff', white };
};

const GoodsTabletCretMobile = ({ user, onBack, onMenuOpen }) => {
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
  const uidRef = useRef(0);

  /* ── 검색 필터 ── */
  const [searchNm, setSearchNm] = useState('');
  const [filterLive, setFilterLive] = useState('Y'); // 'Y' | 'N' | ''

  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  /* ── 브랜드/매장 변경 시 초기화 ── */
  useEffect(() => {
    setData([]); setSearched(false); setSearchNm('');
  }, [filters.s_id, filters.shop_id]);

  /* ── 조회 ── */
  const doSearch = useCallback(async (liveOverride) => {
    const h_id = filters.h_id || user?.h_id || '';
    const s_id = filters.s_id || '';
    const shop_id = filters.shop_id || 'ALL';
    if (!s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!shop_id || shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    const live_yn = liveOverride !== undefined ? liveOverride : filterLive;
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;

    setLoading(true);
    setSearched(true);
    try {
      const list = await apiFetchRaw('/api/goods-tablet-cret/list',
        { h_id, s_id, shop_id, live_yn }, { signal: ctrl.signal });
      setData((Array.isArray(list) ? list : []).map(r => ({ ...r, _uid: ++uidRef.current })));
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, filterLive, user]);

  /* ── 프론트 검색 (이름) ── */
  const filteredData = useMemo(() => {
    if (!searchNm.trim()) return data;
    const kw = searchNm.trim().toUpperCase();
    return data.filter(r =>
      (r.gdt_nm || '').toUpperCase().includes(kw) ||
      (r.goods_nm || '').toUpperCase().includes(kw) ||
      (r.gd_id || '').toUpperCase().includes(kw)
    );
  }, [data, searchNm]);

  /* 변경 건수 */
  const dirtyCount = useMemo(() => data.filter(r => r._dirty).length, [data]);

  /* ── 필드 변경 ── */
  const handleChange = useCallback((uid, key, value) => {
    setData(prev => prev.map(r =>
      r._uid === uid ? { ...r, [key]: value, _dirty: true, _chg: [...new Set([...(r._chg || []), key])] } : r
    ));
  }, []);

  /* ── 사용여부 필터 변경 ── */
  const handleFilterLive = (val) => {
    setFilterLive(val);
    if (searched) doSearch(val);
  };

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
          const res = await apiFetchRaw('/api/goods-tablet-cret/save', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
              // 상품ID + 고친 칸만 (백엔드는 _chg 에 든 컬럼만 저장)
              rows: dirtyRows.map(r => {
                const out = { gd_id: r.gd_id, _chg: r._chg || [] };
                out._chg.forEach(k => { out[k] = r[k]; });
                return out;
              }),
            }),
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
  }, [data, filters, doSearch]);

  /* 라벨 고정폭 */
  const LBL_W = 42;
  const lblStyle = { ...fs.label, width: LBL_W, minWidth: LBL_W, textAlign: 'right' };
  const inputStyle = { flex: 1, padding: '7px 8px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 12, minWidth: 0 };

  /* ── 렌더 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar
        user={user} title="태블릿 상품 관리" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="none"
        alwaysOpen
        buttons={{ search: false }}
      >
        {/* 사용여부 필터 (사용/전체/미사용) */}
        <div style={fs.row}>
          <span style={lblStyle}>노출</span>
          <div style={{ display: 'flex', gap: 6, flex: 1 }}>
            {[
              { v: 'Y', l: '사용' },
              { v: '',  l: '전체' },
              { v: 'N', l: '미사용' },
            ].map(o => (
              <button key={o.v} type="button"
                style={{
                  flex: 1, padding: '7px 0', borderRadius: 8, fontSize: 12, fontWeight: 600,
                  border: filterLive === o.v ? `1px solid ${BRAND}` : '1px solid #d1d5db',
                  background: filterLive === o.v ? BRAND : '#fff',
                  color: filterLive === o.v ? '#fff' : '#64748b',
                  cursor: 'pointer',
                }}
                onClick={() => handleFilterLive(o.v)}>{o.l}</button>
            ))}
          </div>
        </div>
        {/* 상품명/ID 검색 */}
        <div style={fs.row}>
          <span style={lblStyle}>검색</span>
          <input type="text" value={searchNm} onChange={e => setSearchNm(e.target.value)}
            placeholder="상품명/ID" style={inputStyle} />
        </div>
        {/* 조회 / 저장 버튼 */}
        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          <button type="button" style={st.btnHalf} onClick={() => doSearch()}>조회</button>
          <button type="button" style={{ ...st.btnHalf, background: '#fff', color: BRAND, border: `1px solid ${BRAND}` }} onClick={doSave}>저장</button>
        </div>
      </MobileToolbar>

      {/* ── 건수 + 변경 표시 ── */}
      {searched && (
        <div style={st.countBar}>
          <div style={st.countRow}>
            <span style={st.countText}>
              {filteredData.length}건{data.length !== filteredData.length ? ` / 전체 ${data.length}건` : ''}
            </span>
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
          filteredData.map((item) => (
            <div key={item._uid} style={{ ...st.card, ...(item._dirty ? st.cardDirty : {}) }}>
              {/* 1행: 상품명 + ID + 사용여부 태그 */}
              <div style={st.cardHeader}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={st.cardName}>{item.goods_nm || '(이름없음)'}</div>
                  <div style={st.cardSub}>
                    <span style={st.cardId}>{item.gd_id}</span>
                    {item.gdmr_nm && <span style={st.cardGdmr}>{item.gdmr_nm}</span>}
                    <span style={st.cardPrice}>{numFmt(item.gd_uc)}원</span>
                  </div>
                </div>
                <span style={{ ...st.liveTag,
                  background: item.live_yn === 'Y' ? '#dcfce7' : '#fee2e2',
                  color: item.live_yn === 'Y' ? '#16a34a' : '#dc2626' }}>
                  {item.live_yn === 'Y' ? '사용' : '미사용'}
                </span>
              </div>

              {/* 상태 버튼 */}
              <div style={st.fieldRow}>
                <span style={st.fieldLabel}>상태</span>
                <div style={st.statusGroup}>
                  {STATUS_LIST.map(s => {
                    const active = (item.gd_status || 'N') === s.value;
                    return (
                      <button key={s.value} type="button"
                        style={{
                          ...st.statusBtn,
                          border: active ? `1px solid ${s.color}` : '1px solid #e2e8f0',
                          background: active ? s.color : '#fff',
                          color: active ? '#fff' : '#64748b',
                        }}
                        onClick={() => handleChange(item._uid, 'gd_status', s.value)}
                        onTouchStart={() => {}}>
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 사용여부 토글 */}
              <div style={st.fieldRow}>
                <span style={st.fieldLabel}>사용</span>
                <div style={st.toggle(item.live_yn === 'Y')}
                  onClick={() => handleChange(item._uid, 'live_yn', item.live_yn === 'Y' ? 'N' : 'Y')}
                  onTouchStart={() => {}}>
                  <div style={st.toggleKnob} />
                </div>
              </div>

              {/* 순서 */}
              <div style={st.fieldRow}>
                <span style={st.fieldLabel}>순서</span>
                <input type="number" inputMode="numeric"
                  style={st.numInput}
                  value={item.sort_no ?? ''}
                  onChange={e => handleChange(item._uid, 'sort_no', e.target.value === '' ? '' : Number(e.target.value))} />
              </div>

              {/* 태블릿명 */}
              <div style={st.fieldRow}>
                <span style={st.fieldLabel}>태블릿명</span>
                <input style={st.input}
                  value={item.gdt_nm || ''}
                  onChange={e => handleChange(item._uid, 'gdt_nm', e.target.value)}
                  placeholder={item.goods_nm || '태블릿 표시명'} />
              </div>

              {/* 배지 ("추천|#FF6B6B" 처럼 색상 지정 가능) */}
              <div style={{ ...st.fieldRow, marginBottom: 0 }}>
                <span style={st.fieldLabel}>배지</span>
                <input style={st.input}
                  value={item.badge || ''} maxLength={BADGE_MAX}
                  onChange={e => handleChange(item._uid, 'badge', e.target.value)}
                  placeholder="추천 또는 추천|#FF6B6B" />
                {(() => {
                  const b = parseBadge(item.badge);
                  return b.text ? (
                    <span style={{ ...st.badgePreview, background: b.color, color: b.fg,
                      border: b.white ? '1px solid #d1d5db' : '1px solid transparent' }}>{b.text}</span>
                  ) : null;
                })()}
              </div>
            </div>
          ))
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {loading && <div style={st.loadingOverlay}><div style={st.spinner} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></div>}
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default GoodsTabletCretMobile;

/* ════════════════════════════════════════
   스타일
════════════════════════════════════════ */
const st = {
  /* 건수 바 */
  countBar: {
    padding: '6px 12px', background: '#fff', borderBottom: '1px solid #f3f4f6', flexShrink: 0,
  },
  countRow: {
    display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap',
  },
  countText: { fontSize: 11, color: '#6b7280', fontWeight: 600, marginRight: 2, flex: 1 },
  dirtyBadge: {
    fontSize: 10, fontWeight: 600, color: '#d97706', background: '#fef3c7',
    padding: '2px 8px', borderRadius: 10,
  },

  /* 카드 */
  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  cardDirty: {
    borderLeft: `3px solid ${BRAND}`,
  },
  cardHeader: {
    display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 10,
  },
  cardName: {
    fontSize: 14, fontWeight: 700, color: '#111827',
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  cardSub: {
    display: 'flex', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'wrap',
  },
  cardId: { fontSize: 10, color: '#9ca3af' },
  cardGdmr: { fontSize: 10, color: '#6b7280', background: '#f3f4f6', padding: '0 5px', borderRadius: 3 },
  cardPrice: { fontSize: 10, color: '#6b7280' },
  liveTag: {
    fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 10, flexShrink: 0,
  },

  /* 필드 행 */
  fieldRow: {
    display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8,
  },
  fieldLabel: {
    fontSize: 12, fontWeight: 600, color: '#64748b', width: 56, flexShrink: 0,
  },

  /* 상태 버튼 */
  statusGroup: { display: 'flex', gap: 4, flex: 1, flexWrap: 'wrap' },
  statusBtn: {
    padding: '6px 10px', fontSize: 11, fontWeight: 600, borderRadius: 6,
    cursor: 'pointer', transition: 'all 0.15s',
  },

  /* 토글 */
  toggle: (on) => ({
    width: 44, height: 24, borderRadius: 12, padding: 2,
    background: on ? BRAND : '#d1d5db', cursor: 'pointer',
    transition: 'background 0.2s', display: 'flex', alignItems: 'center',
    justifyContent: on ? 'flex-end' : 'flex-start', flexShrink: 0,
  }),
  toggleKnob: {
    width: 20, height: 20, borderRadius: '50%', background: '#fff',
    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
  },

  /* 입력 */
  input: {
    flex: 1, padding: '6px 10px', fontSize: 13, border: '1px solid #d1d5db',
    borderRadius: 6, outline: 'none', minWidth: 0, boxSizing: 'border-box',
  },
  numInput: {
    width: 70, padding: '6px 8px', fontSize: 13, border: '1px solid #d1d5db',
    borderRadius: 6, outline: 'none', textAlign: 'center', boxSizing: 'border-box',
  },
  badgePreview: {
    fontSize: 10, fontWeight: 700, color: '#fff', padding: '3px 8px', borderRadius: 10,
    flexShrink: 0, maxWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },

  /* 버튼 */
  btnHalf: {
    flex: 1, padding: '10px 0', border: 'none', borderRadius: 10,
    fontSize: 14, fontWeight: 600, cursor: 'pointer',
    background: BRAND, color: '#fff',
  },

  /* 빈 메시지 */
  emptyMsg: {
    textAlign: 'center', color: '#9ca3af', fontSize: 13, padding: '60px 0',
  },

  /* 로딩 */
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
