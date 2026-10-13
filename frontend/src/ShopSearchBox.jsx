import React, { useState, useRef, useEffect, useMemo } from 'react';
import ClearableInput from './ClearableInput';

/**
 * ShopSearchBox – 상단 매장 콤보 옆 "매장 찾기" 입력창
 *
 * 매장이 수십~수백 개인 계정(파트너·관리자·본사·브랜드 등 매장이 잠기지 않은 계정)이
 * 콤보를 끝까지 내려 보지 않고 매장 이름·코드·초성(ㄱㄴ)으로 찾아 고른다.
 * - 찾는 범위: PageToolbar 가 이미 받아 둔 매장 목록(지금 고른 브랜드·지사). API 추가 호출 없음.
 * - 단일 선택 화면: 고르면 그 매장이 선택되고 입력창은 비워진다.
 * - 멀티 선택 화면(multiShop): 고를 때마다 체크가 켜지고/꺼지며, 목록은 열린 채로 둔다.
 * - 키보드: ↑↓ 이동, Enter 선택, Esc 닫기
 *
 * 사용처: PageToolbar.jsx (업무 화면 전체 + 대시보드 기본 매장 바 PrefShopBar)
 * 모바일은 mobile-frontend/src/MobileToolbar.jsx 에 같은 규칙(filterShops)이 따로 있다
 * (별도 빌드라 import 불가) → 찾는 규칙을 고치면 두 곳을 같이 고칠 것.
 *
 * Props:
 *   - shopList: [{ value: shop_id, label: shop_nm }]
 *   - multi:    true면 멀티 선택(체크 토글)
 *   - selected: 선택된 매장 코드 배열 (단일 선택은 [현재 shop_id])
 *   - onPick:   (shop_id) => void
 */

/* ── 찾는 규칙 (모바일 MobileToolbar.jsx 와 동일하게 유지) ── */
const CHO = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
const toCho = (s) => Array.from(s).map(ch => {
  const c = ch.charCodeAt(0) - 0xAC00;
  return (c >= 0 && c < 11172) ? CHO[Math.floor(c / 588)] : ch;
}).join('');
const norm = (s) => String(s ?? '').replace(/\s+/g, '').toLowerCase();

/** 이름·코드 부분 일치(띄어쓰기·대소문자 무시), 초성만 입력하면 이름 초성으로 찾는다.
 *  정렬: 코드 정확히 일치 → 앞쪽에서 일치할수록 위 → 원래 순서 */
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

/* 이름 안에서 입력한 글자를 굵게 (띄어쓰기 그대로 입력한 경우만, 초성 검색은 표시 안 함) */
const Highlight = ({ text, q }) => {
  const t = String(text ?? '');
  const k = String(q ?? '').trim();
  const at = k ? t.toLowerCase().indexOf(k.toLowerCase()) : -1;
  if (at < 0) return t;
  return (
    <>
      {t.slice(0, at)}
      <b style={{ color: '#059669' }}>{t.slice(at, at + k.length)}</b>
      {t.slice(at + k.length)}
    </>
  );
};

const ShopSearchBox = ({ shopList = [], multi = false, selected = [], onPick }) => {
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const [cur, setCur] = useState(0);            // 키보드로 가리키는 행
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const results = useMemo(() => filterShops(shopList, q), [shopList, q]);
  const open = focused && q.trim() !== '';
  const disabled = shopList.length === 0;

  // 입력이 바뀌면 첫 행을 가리킨다
  const changeQ = (v) => { setQ(v); setCur(0); };

  // 키보드로 움직인 행이 보이도록 스크롤
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector(`[data-idx="${cur}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cur, open]);

  const pick = (shop) => {
    if (!shop) return;
    onPick?.(shop.value);
    if (!multi) {
      changeQ('');
      inputRef.current?.blur();
    }
  };

  const onKeyDown = (e) => {
    // 한글 조합 중 Enter·방향키는 조합 완료 이벤트가 한 번 더 오므로 건너뛴다
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      changeQ('');
      inputRef.current?.blur();
      return;
    }
    if (!open || results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCur(i => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCur(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(results[Math.min(cur, results.length - 1)]);   // 브랜드를 바꿔 목록이 줄었을 때 대비
    }
  };

  return (
    <div className="filter-label toolbar-shop-search" title="매장 이름·코드·초성으로 찾기">
      <ClearableInput
        ref={inputRef}
        value={q}
        onChange={(e) => changeQ(e.target.value)}
        onClear={() => { changeQ(''); inputRef.current?.focus(); }}
        onKeyDown={onKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="매장 찾기"
        className="filter-select toolbar-shop-search-input placeholder-faint"
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
      />
      {open && (
        <div
          ref={listRef}
          className="toolbar-shop-search-pop"
          // 목록을 눌러도 입력창 포커스를 잃지 않게 (blur 로 목록이 먼저 닫히는 것 방지)
          onMouseDown={(e) => e.preventDefault()}
        >
          {results.length === 0 ? (
            <div className="toolbar-shop-search-empty">찾는 매장이 없습니다.</div>
          ) : (
            <>
              <div className="toolbar-shop-search-head">
                {results.length}개 매장{multi ? ' · 누를 때마다 선택/해제' : ''}
              </div>
              {results.map((s, i) => {
                const on = selected.includes(s.value);
                return (
                  <div
                    key={s.value}
                    data-idx={i}
                    className={`toolbar-shop-search-item${i === cur ? ' cur' : ''}${on ? ' on' : ''}`}
                    onMouseEnter={() => setCur(i)}
                    onClick={() => pick(s)}
                  >
                    {multi
                      ? <input type="checkbox" checked={on} readOnly tabIndex={-1} />
                      : <span className="toolbar-shop-search-mark">{on ? '✓' : ''}</span>}
                    <span className="toolbar-shop-search-nm"><Highlight text={s.label} q={q} /></span>
                    <span className="toolbar-shop-search-id">{s.value}</span>
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default ShopSearchBox;
