import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * MobileToolbar – 모바일 업무 화면 공통 헤더 + 필터 패널
 *
 * ■ 내장 기능 (MobileToolbar가 관리):
 *   - 헤더:  [ ☰ 메뉴 ] [ 화면명 ] [ 🔍 ] [ ✕ 닫기 ]
 *   - 필터:  브랜드 / (지사) / 매장  (권한별 잠금)
 *   - 날짜:  프리셋 드롭다운 + 시작일~종료일  (dateMode='range')
 *            또는 단일 날짜                     (dateMode='single')
 *            또는 날짜 없음                     (dateMode='none', 기본)
 *   - 버튼:  조회(기본) / 저장 / 신규 / 삭제  (buttons prop으로 제어)
 *
 * ■ children (화면별 고유 UI):
 *   - 라디오 버튼, 체크박스, 추가 드롭다운 등
 *   - 필터 패널 안, 버튼 위에 렌더링됨
 *
 * Props:
 *   - user, title, filters, onFilterChange
 *   - onSearch       : () => void
 *   - onBack         : () => void (✕ 닫기)
 *   - onMenuOpen     : () => void (☰ 메뉴)
 *   - dateMode       : 'none' | 'single' | 'range' (기본 'none')
 *   - dates          : { fromDate, toDate } (range) 또는 { date } (single)
 *   - onDateChange   : (dates) => void
 *   - presets        : 프리셋 배열 (range 모드 시, 기본 제공)
 *   - showPreset     : 프리셋 표시 여부 (기본 true)
 *   - buttons        : { search, save, new, delete } 각 true/false (기본 search만 true)
 *   - onSave, onNew, onDelete : 각 버튼 콜백
 *   - children       : 화면별 추가 UI
 *
 * ■ 매장 찾기 입력창: 브랜드·매장 줄 아래 자동 표시 (화면 수정 불필요)
 *   - 매장이 잠기지 않은 계정(파트너·관리자·본사·브랜드·지사 등)만. 매장 계정(ccu_st S/U)은 없음
 *   - 이미 받아 둔 매장 목록에서 이름·코드·초성으로 찾아 누르면 그 매장 선택 (API 추가 호출 없음)
 */

const BRAND_COLOR = '#00c896';

/* ── 매장 찾기 규칙 ──
 * PC frontend/src/ShopSearchBox.jsx 의 filterShops 복사본 (별도 빌드라 import 불가).
 * 찾는 결과가 PC 와 같아야 하므로 고칠 때는 두 곳을 같이 고칠 것.
 * 이름·코드 부분 일치(띄어쓰기·대소문자 무시), 초성만 입력하면 이름 초성으로 찾는다.
 * 정렬: 코드 정확히 일치 → 앞쪽에서 일치할수록 위 → 원래 순서 */
const CHO = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
const toCho = (s) => Array.from(s).map(ch => {
  const c = ch.charCodeAt(0) - 0xAC00;
  return (c >= 0 && c < 11172) ? CHO[Math.floor(c / 588)] : ch;
}).join('');
const norm = (s) => String(s ?? '').replace(/\s+/g, '').toLowerCase();
const filterShops = (list, q) => {
  const k = norm(q);
  if (!k) return [];
  const choOnly = /^[ㄱ-ㅎ]+$/.test(k);
  const at = (str) => { const p = str.indexOf(k); return p < 0 ? null : p; };
  const hits = [];
  (list || []).forEach((s, i) => {
    const nm = norm(s.label);
    const id = norm(s.value);
    let pos = null;                       // null = 일치 없음
    if (choOnly) {
      pos = at(toCho(nm));
    } else if (id === k) {
      pos = -1;                           // 코드 정확히 일치 → 맨 위
    } else {
      const a = at(nm);
      const b = at(id);
      pos = a === null ? b : (b === null ? a : Math.min(a, b));
    }
    if (pos !== null) hits.push({ s, pos, i });
  });
  hits.sort((x, y) => (x.pos - y.pos) || (x.i - y.i));
  return hits.map(h => h.s);
};

/* ── 날짜 유틸 (로컬 타임존 기준) ── */
const fmtDate = d => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};
const todayStr = () => fmtDate(new Date());
const monthStartStr = () => {
  const d = new Date();
  return fmtDate(new Date(d.getFullYear(), d.getMonth(), 1));
};

/* ── 기본 프리셋 (PC DateRangePicker와 동일) ── */
const DEFAULT_PRESETS = [
  { label: '임의지정', calc: () => null },
  { label: '오늘', calc: () => { const t = todayStr(); return { fromDate: t, toDate: t }; } },
  { label: '어제', calc: () => { const d = new Date(); d.setDate(d.getDate()-1); const s = fmtDate(d); return { fromDate: s, toDate: s }; } },
  { label: '이번주', calc: () => { const t = new Date(); const sun = new Date(t); sun.setDate(t.getDate()-t.getDay()); const sat = new Date(sun); sat.setDate(sun.getDate()+6); return { fromDate: fmtDate(sun), toDate: fmtDate(sat) }; } },
  { label: '이번달', calc: () => { const t = new Date(); return { fromDate: fmtDate(new Date(t.getFullYear(),t.getMonth(),1)), toDate: fmtDate(new Date(t.getFullYear(),t.getMonth()+1,0)) }; } },
  { label: '지난달', calc: () => { const t = new Date(); return { fromDate: fmtDate(new Date(t.getFullYear(),t.getMonth()-1,1)), toDate: fmtDate(new Date(t.getFullYear(),t.getMonth(),0)) }; } },
  { label: '최근3개월', calc: () => { const t = new Date(); const f = new Date(t); f.setMonth(f.getMonth()-3); f.setDate(f.getDate()+1); return { fromDate: fmtDate(f), toDate: fmtDate(t) }; } },
];

const MobileToolbar = ({
  user = {},
  title = '',
  filters = {},
  onFilterChange,
  onSearch,
  onBack,
  onMenuOpen,
  /* 날짜 */
  dateMode = 'none',
  dates = {},
  onDateChange,
  presets,
  showPreset = true,
  /* 버튼 */
  buttons = { search: true },
  onSave, onNew, onDelete,
  /* 유효성 검사 건너뛰기 (본사 전체 조회 등) */
  skipValidation = false,
  /* 필터 패널 항시 열기 (조회 후에도 닫히지 않음) */
  alwaysOpen = false,
  /* 화면별 추가 UI */
  children,
}) => {
  const [panelOpen, setPanelOpen] = useState(false);
  const [pinned, setPinned] = useState(() => {
    try { return localStorage.getItem('webcc_filter_pinned') === 'Y'; } catch { return false; }
  });

  const togglePin = useCallback(() => {
    setPinned(prev => {
      const next = !prev;
      try { localStorage.setItem('webcc_filter_pinned', next ? 'Y' : 'N'); } catch {}
      return next;
    });
  }, []);
  const [subList, setSubList]     = useState([]);
  const [brList, setBrList]       = useState([]);
  const [shopList, setShopList]   = useState([]);
  const [presetIdx, setPresetIdx] = useState(0);
  const [shopQ, setShopQ]         = useState('');   // 매장 찾기 입력값
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  // ★ 각 드롭다운별 독립 AbortController (서로 취소 방지)
  const subCtrlRef = useRef(null);
  const brCtrlRef = useRef(null);
  const shopCtrlRef = useRef(null);
  useEffect(() => {
    return () => {
      subCtrlRef.current?.abort();
      brCtrlRef.current?.abort();
      shopCtrlRef.current?.abort();
    };
  }, []);

  // 핀 고정 시 패널 자동 열기
  useEffect(() => { if (pinned) setPanelOpen(true); }, [pinned]);

  const ccu_st     = user.ccu_st || '';
  const branch_yn  = user.branch_yn || 'N';
  const h_id       = filters.h_id || user.h_id || '';
  const presetList = presets || DEFAULT_PRESETS;

  const locked = {
    s_id:    ['B','R','S','U'].includes(ccu_st),
    b_id:    ['R','S','U'].includes(ccu_st),
    shop_id: ['S','U'].includes(ccu_st),
  };

  /* ── 브랜드 목록 ── */
  useEffect(() => {
    if (locked.s_id) return;
    subCtrlRef.current?.abort();
    const ctrl = new AbortController();
    subCtrlRef.current = ctrl;
    const params = { h_id };
    if (ccu_st === 'P' && user.p_id) params.p_id = user.p_id;
    (async () => {
      try {
        const d = await apiFetchRaw('/api/business/subsidiaries', params, { signal: ctrl.signal });
        setSubList(d);
        // ★ 브랜드 목록 로드 후 filters.s_id가 비어있으면 세션값(user.s_id)으로 자동 선택
        if (!filters.s_id && user.s_id) {
          const matched = d.find(item => item.s_id === user.s_id && (!user.h_id || item.h_id === user.h_id));
          if (matched) {
            onFilterChange?.({
              ...filters,
              h_id: matched.h_id,
              s_id: matched.s_id,
              shop_id: filters.shop_id || 'ALL',
            });
          }
        }
      } catch (e) {
        if (e.name === 'AbortError') return;
        setSubList([]);
      }
    })();
  }, [h_id, ccu_st, user.p_id]);

  /* ── 지사 목록 ── */
  useEffect(() => {
    if (branch_yn !== 'Y' || locked.b_id) { setBrList([]); return; }
    if (!h_id || !filters.s_id) { setBrList([]); return; }
    brCtrlRef.current?.abort();
    const ctrl = new AbortController();
    brCtrlRef.current = ctrl;
    (async () => {
      try {
        const d = await apiFetchRaw('/api/business/branches', { h_id, s_id: filters.s_id }, { signal: ctrl.signal });
        setBrList(d);
      } catch (e) {
        if (e.name === 'AbortError') return;
        setBrList([]);
      }
    })();
  }, [h_id, filters.s_id, branch_yn]);

  /* ── 매장 목록 ── */
  useEffect(() => {
    if (locked.shop_id) return;
    if (!h_id || !filters.s_id) { setShopList([]); return; }
    shopCtrlRef.current?.abort();
    const ctrl = new AbortController();
    shopCtrlRef.current = ctrl;
    (async () => {
      try {
        const d = await apiFetchRaw('/api/business/shops', { h_id, s_id: filters.s_id, b_id: filters.b_id || '' }, { signal: ctrl.signal });
        setShopList(d);
      } catch (e) {
        if (e.name === 'AbortError') return;
        setShopList([]);
      }
    })();
  }, [h_id, filters.s_id, filters.b_id]);

  /* ── 캐스케이드 ── */
  const handleChange = useCallback((name, value) => {
    if (name === 's_key') {
      // 브랜드 변경 (복합키 'h_id|s_id') → h_id + s_id 동시 반영
      const matched = subList.find(s => s.value === value);
      onFilterChange?.({
        ...filters,
        h_id: matched?.h_id || '',
        s_id: matched?.s_id || '',
        b_id: '',
        shop_id: 'ALL',
      });
      return;
    }
    const next = { ...filters, [name]: value };
    if (name === 'b_id')  { next.shop_id = 'ALL'; }
    onFilterChange?.(next);
  }, [filters, onFilterChange, subList]);

  /* ── 매장 찾기 ── */
  const shopHits = useMemo(() => filterShops(shopList, shopQ), [shopList, shopQ]);
  const pickShop = useCallback((shopId) => {
    handleChange('shop_id', shopId);
    setShopQ('');
    document.activeElement?.blur?.();     // 키보드 내리기
  }, [handleChange]);

  /* ── 조회 (유효성 검사) ── */
  const handleSearch = useCallback(() => {
    if (!skipValidation) {
      if (!filters.s_id)                              { showMsg('브랜드를 선택하세요.'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }
    }
    if (!alwaysOpen && !pinned) setPanelOpen(false);
    onSearch?.();
  }, [filters, onSearch, skipValidation, alwaysOpen, pinned]);

  /* ── 프리셋 변경 ── */
  const handlePreset = useCallback((e) => {
    const idx = Number(e.target.value);
    setPresetIdx(idx);
    const r = presetList[idx]?.calc();
    if (r) onDateChange?.(r);
  }, [presetList, onDateChange]);

  /* ── 날짜 직접 변경 ── */
  const handleDateFrom = useCallback((e) => {
    setPresetIdx(0);
    onDateChange?.({ ...dates, fromDate: e.target.value });
  }, [dates, onDateChange]);

  const handleDateTo = useCallback((e) => {
    setPresetIdx(0);
    onDateChange?.({ ...dates, toDate: e.target.value });
  }, [dates, onDateChange]);

  const handleDateSingle = useCallback((e) => {
    onDateChange?.({ date: e.target.value });
  }, [onDateChange]);

  return (
    <>
      {/* ═══ 헤더 바 ═══ */}
      <div style={st.header}>
        {onMenuOpen ? (
          <button style={st.headerBtn} onClick={onMenuOpen}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
        ) : <div style={{ width: 36 }} />}

        <span style={st.headerTitle}>{title}</span>

        <div style={st.headerRight}>
          {/* 핀 버튼 (패널 열려있을 때만 표시) */}
          {!alwaysOpen && panelOpen && (
            <button style={{
              ...st.headerBtn,
              ...(pinned ? { background: '#fff', color: BRAND_COLOR } : {}),
            }} onClick={togglePin}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill={pinned ? 'currentColor' : 'none'}
                stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                style={pinned ? {} : { transform: 'rotate(45deg)' }}>
                <path d="M12 2L12 8" /><path d="M6 8H18L16 14H8L6 8Z" /><path d="M12 14V22" />
              </svg>
            </button>
          )}
          {!alwaysOpen && (
            <button style={{
              ...st.headerBtn,
              ...(panelOpen ? { background: 'rgba(255,255,255,0.45)' } : {}),
            }} onClick={() => setPanelOpen(v => !v)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </button>
          )}
          {onBack && (
            <button style={st.headerBtn} onClick={onBack}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* ═══ 필터 패널 ═══ */}
      {(alwaysOpen || panelOpen) && (
        <div style={st.panel}>
          {/* 1줄: 브랜드 + (지사) + 매장 */}
          <div style={st.filterLine}>
            <select style={st.filterSelect}
              value={(filters.h_id && filters.s_id) ? `${filters.h_id}|${filters.s_id}` : ''}
              onChange={e => handleChange('s_key', e.target.value)}
              disabled={locked.s_id}>
              <option value="">{locked.s_id ? (user.s_nm || user.s_id || '') : '브랜드'}</option>
              {subList.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            {branch_yn === 'Y' && (
              <select style={st.filterSelect}
                value={filters.b_id || ''}
                onChange={e => handleChange('b_id', e.target.value)}
                disabled={locked.b_id}>
                <option value="">{locked.b_id ? (user.b_nm || user.b_id || '') : '지사'}</option>
                {brList.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
              </select>
            )}
            <select style={st.filterSelect}
              value={filters.shop_id || 'ALL'}
              onChange={e => handleChange('shop_id', e.target.value)}
              disabled={locked.shop_id}>
              <option value="ALL">{locked.shop_id ? (user.shop_nm || user.shop_id || '') : '매장'}</option>
              {shopList.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>

          {/* 매장 찾기 (매장이 잠기지 않은 계정만) — 누르면 그 매장 선택 */}
          {!locked.shop_id && (
            <div style={{ marginBottom: 8 }}>
              <div style={st.shopSearchWrap}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#9ca3af"
                  strokeWidth="2.4" strokeLinecap="round" style={st.shopSearchIcon}>
                  <circle cx="11" cy="11" r="7" /><line x1="20" y1="20" x2="16.5" y2="16.5" />
                </svg>
                <input type="text" value={shopQ}
                  onChange={e => setShopQ(e.target.value)}
                  onKeyDown={e => {
                    // 한글 조합 중 Enter 는 조합 완료 이벤트가 한 번 더 오므로 건너뛴다
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && shopHits.length) pickShop(shopHits[0].value);
                  }}
                  placeholder="매장 찾기 (이름·코드·초성)"
                  disabled={shopList.length === 0}
                  enterKeyHint="search" autoComplete="off" spellCheck={false}
                  style={{ ...st.shopSearchInput, ...(shopList.length === 0 ? { background: '#f3f4f6' } : {}) }} />
                {shopQ && (
                  <button type="button" onClick={() => setShopQ('')} style={st.shopSearchClear}>✕</button>
                )}
              </div>
              {shopQ.trim() && (
                <div style={st.shopSearchList}>
                  {shopHits.length === 0 ? (
                    <div style={st.shopSearchEmpty}>찾는 매장이 없습니다.</div>
                  ) : shopHits.map(s => {
                    const on = s.value === filters.shop_id;
                    return (
                      <button type="button" key={s.value} onClick={() => pickShop(s.value)}
                        style={{ ...st.shopSearchItem, ...(on ? st.shopSearchItemOn : {}) }}>
                        <span style={st.shopSearchNm}>{on ? '✓ ' : ''}{s.label}</span>
                        <span style={st.shopSearchId}>{s.value}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 2줄: 날짜 (dateMode에 따라) */}
          {dateMode === 'single' && (
            <div style={st.filterLine}>
              <input type="date" value={dates.date || ''} style={st.dateInput}
                onChange={handleDateSingle} />
            </div>
          )}
          {dateMode === 'range' && (
            <div style={st.filterLine}>
              {showPreset && (
                <select style={st.presetSelect} value={presetIdx} onChange={handlePreset}>
                  {presetList.map((p, i) => <option key={i} value={i}>{p.label}</option>)}
                </select>
              )}
              <input type="date" value={dates.fromDate || ''} style={st.dateInput}
                onChange={handleDateFrom} />
              <span style={st.dateTilde}>~</span>
              <input type="date" value={dates.toDate || ''} style={st.dateInput}
                onChange={handleDateTo} />
            </div>
          )}

          {/* 화면별 고유 UI (라디오, 체크 등) */}
          {children}

          {/* 버튼 영역 */}
          <div style={st.btnRow}>
            {buttons.new    && <button style={st.btnSub} onClick={onNew}>신규</button>}
            {buttons.delete && <button style={{ ...st.btnSub, color:'#ef4444', borderColor:'#fca5a5' }} onClick={onDelete}>삭제</button>}
            {buttons.save   && <button style={{ ...st.btnSub, color: BRAND_COLOR, borderColor: BRAND_COLOR }} onClick={onSave}>저장</button>}
            {buttons.search !== false && (
              <button style={st.btnSearch} onClick={handleSearch}>조회</button>
            )}
          </div>
        </div>
      )}
      <AlertDialog show={!!alertMsg} message={alertMsg} type="warning" onClose={() => setAlertMsg('')} />
    </>
  );
};

export default MobileToolbar;

/* ════════════════════════════════════════════
   스타일
════════════════════════════════════════════ */
const st = {
  header: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '10px 12px',
    paddingTop: 'calc(10px + env(safe-area-inset-top))',   // iOS 노치/상태바 겹침 방지
    background: 'linear-gradient(135deg, #00a87e 0%, #007a5e 100%)',
    flexShrink: 0,
  },
  headerBtn: {
    width: 36, height: 36, borderRadius: 10,
    background: 'rgba(255,255,255,0.2)', border: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', color: '#fff', padding: 0,
    transition: 'background 0.15s, color 0.15s',
  },
  headerTitle: {
    fontSize: 16, fontWeight: 700, color: '#fff',
    flex: 1, textAlign: 'center',
  },
  headerRight: { display: 'flex', alignItems: 'center', gap: 6 },

  /* ── 필터 패널 ── */
  panel: {
    background: '#fff', padding: '10px 12px 12px',
    borderBottom: '1px solid #e5e7eb', flexShrink: 0,
  },
  filterLine: { display: 'flex', gap: 6, marginBottom: 8 },
  filterSelect: {
    flex: 1, padding: '7px 8px', minWidth: 0,
    border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 12, color: '#111827', background: '#fff', boxSizing: 'border-box',
    WebkitAppearance: 'none', appearance: 'none',
  },
  dateInput: {
    flex: 1, padding: '7px 4px', minWidth: 0,
    border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 11, color: '#111827', boxSizing: 'border-box',
  },
  presetSelect: {
    width: 72, padding: '7px 4px', flexShrink: 0,
    border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 11, color: '#111827', background: '#fff',
    WebkitAppearance: 'none', appearance: 'none',
  },
  dateTilde: { fontSize: 12, color: '#9ca3af', flexShrink: 0 },

  /* ── 매장 찾기 ── */
  shopSearchWrap: { position: 'relative' },
  shopSearchIcon: { position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' },
  shopSearchInput: {
    width: '100%', padding: '7px 28px 7px 28px',
    border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 12, color: '#111827', background: '#fff', boxSizing: 'border-box',
  },
  shopSearchClear: {
    position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
    background: 'none', border: 'none', padding: 0, cursor: 'pointer',
    fontSize: 16, color: '#9ca3af', lineHeight: 1,
  },
  shopSearchList: {
    marginTop: 4, maxHeight: 220, overflowY: 'auto', WebkitOverflowScrolling: 'touch',
    border: '1px solid #e5e7eb', borderRadius: 8, background: '#fff',
  },
  shopSearchEmpty: { padding: '10px 12px', fontSize: 12, color: '#9ca3af' },
  shopSearchItem: {
    display: 'flex', alignItems: 'center', gap: 8, width: '100%',
    padding: '9px 12px', border: 'none', borderBottom: '1px solid #f3f4f6',
    background: '#fff', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
  },
  shopSearchItemOn: { background: '#ecfdf5' },
  shopSearchNm: {
    flex: 1, minWidth: 0, fontSize: 13, color: '#111827',
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  shopSearchId: { flexShrink: 0, fontSize: 11, color: '#9ca3af' },

  /* ── 버튼 영역 ── */
  btnRow: { display: 'flex', gap: 6, marginTop: 4 },
  btnSearch: {
    flex: 1, padding: '10px 0',
    background: BRAND_COLOR, color: '#fff', border: 'none', borderRadius: 10,
    fontSize: 14, fontWeight: 600, cursor: 'pointer',
  },
  btnSub: {
    flex: 1, padding: '10px 0',
    background: '#fff', color: '#374151', border: '1px solid #d1d5db', borderRadius: 10,
    fontSize: 14, fontWeight: 600, cursor: 'pointer',
  },
};

/**
 * children에서 사용할 공통 스타일 (라디오, 추가 필터 등)
 * import { filterStyles } from './MobileToolbar';
 */
export const filterStyles = {
  row: { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 },
  label: { fontSize: 11, fontWeight: 600, color: '#6b7280', flexShrink: 0 },
  radioBtn: {
    padding: '7px 10px', textAlign: 'center',
    border: '1px solid #d1d5db', borderRadius: 8,
    fontSize: 11, fontWeight: 500, color: '#6b7280',
    cursor: 'pointer', background: '#fff', flexShrink: 0,
  },
  radioBtnActive: {
    background: BRAND_COLOR, color: '#fff', borderColor: BRAND_COLOR,
  },
};
