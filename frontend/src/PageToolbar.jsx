import React, { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetchRaw } from './fetchUtils';
import ShopSearchBox from './ShopSearchBox';
import { ToolbarContext } from './screenContext';
import { isCcUser as isCcAccount } from './ccUser';

/**
 * PageToolbar – 모든 업무 화면 공통 상단 툴바
 *
 * 드롭다운: 브랜드(s_id) → 지사(b_id) → 매장(shop_id)
 * - 본사(h_id)는 로그인 시 결정되어 세션에 저장됨 (화면 노출 안함)
 * - PB의 uo_ss_shop_dddw_rtv 캐스케이드 로직 기반
 *
 * Props:
 *   - user: 로그인 사용자 정보 (ccu_st, h_id, s_id, b_id, shop_id, branch_yn, p_id 등)
 *   - filters: { h_id, s_id, b_id, shop_id }
 *   - onFilterChange: (newFilters) => void
 *   - buttons: { new, search, delete, save, close } 각 true/false
 *   - onButton: (action) => void
 *   - children: 날짜, 라디오 등 화면별 추가 조건 영역
 *   - multiShop: true면 매장 dddw를 체크박스 멀티선택으로 렌더링 (기본 false)
 *       · filters.shop_id는 문자열 유지: 'ALL' / 'S001' / 'S001,S002'
 *       · 백엔드가 build_shop_filter로 전환된(콤마 IN 처리) 화면에서만 켤 것 (게이팅)
 *       · 매장 권한(ccu_st S/U)은 잠금이 우선 → 멀티선택 무시하고 단일 고정 표시
 *   - hideButtons: true면 우측 5개 고정 버튼(신규/조회/삭제/저장/닫기) 영역을 그리지 않음 (기본 false)
 *       · 업무 화면이 아닌 곳(대시보드 기본 매장 바 PrefShopBar)에서 브랜드·매장 선택만 재사용할 때
 *
 * 매장 찾기 입력창(ShopSearchBox): 매장 콤보 오른쪽에 자동 표시 (화면 수정 불필요)
 *   - 매장이 잠기지 않은 계정(파트너·관리자·본사·브랜드·지사 등)만. 매장 계정(ccu_st S/U)은 없음
 *   - 이미 받아 둔 매장 목록에서 이름·코드·초성으로 찾는다 (API 추가 호출 없음)
 */

const PageToolbar = ({
  user = {},
  filters = {},
  onFilterChange,
  buttons = {},
  onButton,
  children,
  multiShop = false,
  hideButtons = false,
  hideShop = false,   // [CCSFG] 매장 조건이 없는 화면(PB 가 브랜드 단위로만 조회) — 매장 선택·찾기 숨김. 사용: BsnMstShopTermAnls
}) => {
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

  const [subList, setSubList] = useState([]);     // 브랜드 목록
  const [brList, setBrList] = useState([]);       // 지사 목록
  const [shopList, setShopList] = useState([]);   // 매장 목록
  const [shopOpen, setShopOpen] = useState(false); // 매장 dddw 펼침 상태 (단일 select용)
  const [shopMultiOpen, setShopMultiOpen] = useState(false); // 매장 멀티 드롭다운 펼침
  const shopBoxRef = useRef(null);                // 멀티 드롭다운 외부클릭 감지용

  // 멀티 드롭다운: 외부 클릭 시 닫기
  useEffect(() => {
    if (!shopMultiOpen) return;
    const onDown = (e) => {
      if (shopBoxRef.current && !shopBoxRef.current.contains(e.target)) {
        setShopMultiOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [shopMultiOpen]);

  const ccu_st = user.ccu_st || '';
  const branch_yn = user.branch_yn || 'N';
  // CC 마스터 계정(master/admin/date_pw/bixdev): 모든 본사·브랜드를 자유롭게 전환 가능해야 함
  // → user.h_id를 디폴트로 쓰지 않고 사용자가 선택한 brand의 h_id (filters.h_id)만 사용
  const isCcUser = isCcAccount(user);
  const h_id = filters.h_id || (isCcUser ? '' : user.h_id) || '';

  /*
    ccu_st별 드롭다운 잠금:
    B(브랜드관리) : 브랜드=고정
    R(지사)       : 브랜드=고정, 지사=고정
    S(매장)       : 전부 고정
    U(업로드)     : 전부 고정
    그 외(A,P,H,V,빈값) : 브랜드 선택 가능
  */
  const locked = {
    s_id:    ['B','R','S','U'].includes(ccu_st),
    b_id:    ['R','S','U'].includes(ccu_st),
    shop_id: ['S','U'].includes(ccu_st),
  };

  // ── 브랜드 목록 로드 ──
  useEffect(() => {
    if (locked.s_id) return;
    subCtrlRef.current?.abort();
    const ctrl = new AbortController();
    subCtrlRef.current = ctrl;
    const params = {};
    if (ccu_st === 'P' && user.p_id) {
      // 파트너: p_id로 매칭되는 모든 본사의 브랜드 조회 (h_id 제외)
      params.p_id = user.p_id;
    } else {
      params.h_id = h_id;
    }
    (async () => {
      try {
        const d = await apiFetchRaw('/api/business/subsidiaries', params, { signal: ctrl.signal });
        setSubList(d);
        // ★ 브랜드 목록 로드 완료 후 filters.s_id가 비어있으면 세션값(user.s_id)으로 자동 선택
        // 단, CC 마스터 계정은 자동 선택 안 함 (모든 본사를 자유롭게 선택해야 하므로)
        if (!filters.s_id && user.s_id && !isCcUser) {
          // 세션의 (h_id, s_id) 복합키로 매칭 (PK가 복합키이므로 정확히 매칭)
          const matched = d.find(item =>
            item.s_id === user.s_id && (!user.h_id || item.h_id === user.h_id)
          );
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

  // ── 지사 목록 로드 ──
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

  // ── 매장 목록 로드 ──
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

  // ── 캐스케이드 변경 처리 ──
  const handleChange = useCallback((name, value) => {
    if (name === 's_key') {
      // 브랜드 변경 (복합키 'h_id|s_id') → 지사/매장 초기화
      const matched = subList.find(s => s.value === value);
      const next = {
        ...filters,
        h_id: matched?.h_id || '',
        s_id: matched?.s_id || '',
        b_id: '',
        shop_id: 'ALL',
      };
      onFilterChange?.(next);
      return;
    }

    const next = { ...filters, [name]: value };
    if (name === 'b_id') {
      // 지사 변경 → 매장 초기화
      next.shop_id = 'ALL';
    }
    onFilterChange?.(next);
  }, [filters, onFilterChange, subList]);

  // 현재 select에 표시할 복합키 (filters의 h_id, s_id 조합)
  const currentSubKey = (filters.h_id && filters.s_id)
    ? `${filters.h_id}|${filters.s_id}`
    : '';

  // ── 매장 멀티선택 파생값/토글 ──
  const isAllShops = !filters.shop_id || filters.shop_id === 'ALL';
  const selectedShops = isAllShops
    ? []
    : String(filters.shop_id).split(',').map(s => s.trim()).filter(Boolean);

  // 체크박스 토글: 'ALL' 선택 시 전체, 개별 토글 시 shopList 순서로 콤마 조인
  const toggleShop = (val) => {
    if (val === 'ALL') {
      handleChange('shop_id', 'ALL');
      return;
    }
    const set = new Set(selectedShops);
    if (set.has(val)) set.delete(val); else set.add(val);
    const arr = shopList.map(s => s.value).filter(v => set.has(v)); // 원래 순서 유지
    handleChange('shop_id', arr.length ? arr.join(',') : 'ALL');
  };

  // 토글 버튼에 표시할 요약 텍스트
  const shopSummary = isAllShops
    ? '전체'
    : selectedShops.length === 1
      ? (shopList.find(s => s.value === selectedShops[0])?.label || selectedShops[0])
      : `${selectedShops.length}개 매장`;

  const btnConfig = [
    { key: 'new',    label: '신규', icon: 'M12 4v16m-8-8h16' },
    { key: 'search', label: '조회', icon: 'M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z' },
    { key: 'delete', label: '삭제', icon: 'M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M8 7V3.5A1.5 1.5 0 019.5 2h5A1.5 1.5 0 0116 3.5V7' },
    { key: 'save',   label: '저장', icon: 'M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2zM17 21v-8H7v8M7 3v5h8' },
    { key: 'close',  label: '닫기', icon: 'M18 6L6 18M6 6l12 12' },
  ];

  return (
    <div className="page-toolbar">
      {/* 좌측: 필터 영역 */}
      <div className="toolbar-left">
        <div className="toolbar-filters">
          {/* 브랜드 (s_id) - value는 'h_id|s_id' 복합키 (PK 복합키 매칭) */}
          <label className="filter-label" title="브랜드">
            <select
              className="filter-select"
              value={currentSubKey}
              onChange={(e) => handleChange('s_key', e.target.value)}
              disabled={locked.s_id}
            >
              <option value="">{locked.s_id ? (user.s_nm || user.s_id || '') : '선택'}</option>
              {subList.map(s => (
                <option key={s.value} value={s.value}>
                  {isCcUser && s.h_nm ? `[${s.h_nm}] ${s.label}` : s.label}
                </option>
              ))}
            </select>
          </label>

          {/* 지사 (b_id) - branch_yn='Y'일 때만 */}
          {branch_yn === 'Y' && (
            <label className="filter-label" title="지사">
              <select
                className="filter-select"
                value={filters.b_id || ''}
                onChange={(e) => handleChange('b_id', e.target.value)}
                disabled={locked.b_id}
              >
                <option value="">{locked.b_id ? (user.b_nm || user.b_id || '') : '전체'}</option>
                {brList.map(b => (
                  <option key={b.value} value={b.value}>{b.label}</option>
                ))}
              </select>
            </label>
          )}

          {/* 매장 (shop_id) */}
          {hideShop ? null : multiShop && !locked.shop_id ? (
            /* ── 멀티선택: 체크박스 드롭다운 (filters.shop_id는 'ALL'/'S001'/'S001,S002' 문자열 유지) ── */
            <div className="filter-label" title="매장 (멀티 선택)" ref={shopBoxRef} style={{ position: 'relative' }}>
              {/* 트리거는 네이티브 select와 동일 박스(.filter-select) 사용 — 화살표는 클래스 배경이미지가 제공 */}
              <button
                type="button"
                className="filter-select"
                onClick={() => setShopMultiOpen(o => !o)}
                style={{ textAlign: 'left', overflow: 'hidden', whiteSpace: 'nowrap', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                {shopSummary}
              </button>
              {shopMultiOpen && (
                <div style={{ position: 'absolute', top: '100%', left: 0, zIndex: 9999, marginTop: 2, minWidth: 200, maxHeight: 320, overflowY: 'auto', background: '#fff', border: '1px solid #c5cee0', borderRadius: 5, boxShadow: '0 4px 12px rgba(0,0,0,.15)', padding: '4px 0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px', fontSize: 12, cursor: 'pointer', fontWeight: 600, color: '#1f2937' }}>
                    <input type="checkbox" checked={isAllShops} onChange={() => toggleShop('ALL')} />
                    전체(ALL)
                  </label>
                  <div style={{ borderTop: '1px solid #eef1f8', margin: '2px 0' }} />
                  {shopList.map(s => (
                    <label key={s.value} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px', fontSize: 12, cursor: 'pointer', color: '#374151' }}>
                      <input type="checkbox" checked={selectedShops.includes(s.value)} onChange={() => toggleShop(s.value)} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.label} <span style={{ color: '#9ca3af' }}>- {s.value}</span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* ── 단일선택(기본) 또는 매장 권한 잠금 ── */
            <label className="filter-label" title="매장">
              <select
                className="filter-select"
                value={filters.shop_id || 'ALL'}
                onChange={(e) => { setShopOpen(false); handleChange('shop_id', e.target.value); }}
                onFocus={() => setShopOpen(true)}
                onBlur={() => setShopOpen(false)}
                onMouseDown={() => setShopOpen(true)}
                disabled={locked.shop_id}
              >
                <option value="ALL">{locked.shop_id ? (user.shop_nm || user.shop_id || '') : '전체'}</option>
                {shopList.map(s => (
                  <option key={s.value} value={s.value}>
                    {shopOpen ? `${s.label} - ${s.value}` : s.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* 매장 찾기 (매장이 잠기지 않은 계정만) — 단일은 그 매장 선택, 멀티는 체크 토글 */}
          {!hideShop && !locked.shop_id && (
            <ShopSearchBox
              shopList={shopList}
              multi={multiShop}
              selected={multiShop ? selectedShops : [filters.shop_id || 'ALL']}
              onPick={(v) => (multiShop ? toggleShop(v) : handleChange('shop_id', v))}
            />
          )}
        </div>

        {/* 화면별 추가 조건 */}
        {/* [2026-12-03] 툴바 안 표시 — 기간 칸(DateRangePicker)이 이 안에서만 조회 기간을 기억한다 */}
        {children && <div className="toolbar-extra"><ToolbarContext.Provider value>{children}</ToolbarContext.Provider></div>}
      </div>

      {/* 우측: 버튼 영역 */}
      {!hideButtons && <div className="toolbar-right">
        {btnConfig.map(({ key, label, icon }) => {
          const enabled = buttons[key] === true;
          return (
            <button
              type="button"
              key={key}
              className={`toolbar-btn ${key} ${enabled ? '' : 'disabled'}`}
              disabled={!enabled}
              onClick={() => onButton?.(key)}
              title={label}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={icon} />
              </svg>
              <span>{label}</span>
            </button>
          );
        })}
      </div>}
    </div>
  );
};

export default PageToolbar;