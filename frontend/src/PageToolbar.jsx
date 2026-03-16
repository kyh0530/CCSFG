import React, { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetchRaw } from './fetchUtils';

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
 */

const PageToolbar = ({
  user = {},
  filters = {},
  onFilterChange,
  buttons = {},
  onButton,
  children,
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

  const ccu_st = user.ccu_st || '';
  const branch_yn = user.branch_yn || 'N';
  const h_id = filters.h_id || user.h_id || '';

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
        if (!filters.s_id && user.s_id) {
          const matched = d.find(item => item.value === user.s_id);
          if (matched) {
            const autoFilters = { ...filters, s_id: user.s_id, shop_id: filters.shop_id || 'ALL' };
            // 해당 브랜드의 h_id도 함께 설정
            if (matched.h_id) autoFilters.h_id = matched.h_id;
            onFilterChange?.(autoFilters);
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
    const next = { ...filters, [name]: value };

    if (name === 's_id') {
      // 브랜드 변경 → 지사/매장 초기화
      next.b_id = '';
      next.shop_id = 'ALL';
      // 선택한 브랜드의 h_id를 filters에 반영 (매장 조회 등에 필요)
      const matched = subList.find(s => s.value === value);
      if (matched?.h_id) next.h_id = matched.h_id;
    } else if (name === 'b_id') {
      // 지사 변경 → 매장 초기화
      next.shop_id = 'ALL';
    }

    onFilterChange?.(next);
  }, [filters, onFilterChange]);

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
          {/* 브랜드 (s_id) */}
          <label className="filter-label">
            <span>브랜드</span>
            <select
              className="filter-select"
              value={filters.s_id || ''}
              onChange={(e) => handleChange('s_id', e.target.value)}
              disabled={locked.s_id}
            >
              <option value="">{locked.s_id ? (user.s_nm || user.s_id || '') : '선택'}</option>
              {subList.map(s => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </label>

          {/* 지사 (b_id) - branch_yn='Y'일 때만 */}
          {branch_yn === 'Y' && (
            <label className="filter-label">
              <span>지사</span>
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
          <label className="filter-label">
            <span>매장</span>
            <select
              className="filter-select"
              value={filters.shop_id || 'ALL'}
              onChange={(e) => handleChange('shop_id', e.target.value)}
              disabled={locked.shop_id}
            >
              <option value="ALL">{locked.shop_id ? (user.shop_nm || user.shop_id || '') : '전체'}</option>
              {shopList.map(s => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </label>
        </div>

        {/* 화면별 추가 조건 */}
        {children && <div className="toolbar-extra">{children}</div>}
      </div>

      {/* 우측: 버튼 영역 */}
      <div className="toolbar-right">
        {btnConfig.map(({ key, label, icon }) => {
          const enabled = buttons[key] !== false;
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
      </div>
    </div>
  );
};

export default PageToolbar;