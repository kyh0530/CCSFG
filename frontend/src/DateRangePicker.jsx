import { useState, useCallback, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import './DateRangePicker.css';
import './page-common.css';
import AlertDialog from './AlertDialog';
import { useScreen, useInToolbar } from './screenContext';

/**
 * DateRangePicker – PB의 uo_em_datetime_term에 해당하는 공통 날짜 범위 컴포넌트
 *
 * Props:
 *   - fromDate    : 시작일 (yyyy-mm-dd 문자열)
 *   - toDate      : 종료일 (yyyy-mm-dd 문자열)
 *   - onChange     : ({ fromDate, toDate }) => void
 *   - label       : 라벨 텍스트 (기본 '조회')
 *   - presets     : 프리셋 목록 커스텀 (기본 제공)
 *   - showPreset  : 프리셋 드롭다운 표시 여부 (기본 true)
 *   - hideToDate  : 종료일 숨김 여부 (기본 false)
 *   - maxDays     : 최대 조회 기간(일). 0이면 제한 없음 (기본 365)
 *   - remember    : 조회 기간 기억 (기본 true) — [2026-12-03 사용자 요청] 위쪽 툴바(PageToolbar) 안의 기간 칸만, 계정·화면마다
 *                   이름 있는 기간(오늘·어제·이번달·지난달 …)은 다시 열 때 그날 기준으로 다시 계산 / 직접 고른 날짜는 같은 날 안에서만 되살림
 *                   (이 PC 브라우저 localStorage, 못 쓰면 기억만 안 됨). 등록 창·팝업 안 날짜(툴바 밖)·SingleDatePicker 는 기억하지 않음
 *
 * [2026-11-20 사용자 지시] 시작일·종료일 칸을 따로 두고 칸마다 달력(CalendarPopup)을 연다 — 위쪽 « ‹ [년▼] [월▼] › »,
 * 아래쪽 [오늘] · [취소] [확인]. 날짜를 누르면 고르기만 하고 [확인](또는 두 번 누르기·Enter)으로 정한다.
 * 전에는 react-datepicker 한 칸에서 두 달 달력으로 기간을 골랐다. 연월 선택(MonthPicker.jsx)은 react-datepicker 그대로.
 */

// ── 날짜 유틸 ──

/** Date → yyyy-mm-dd */
const fmt = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
};

/** yyyy-mm-dd → Date */
const parse = (s) => {
  if (!s) return new Date();
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** yyyy-mm-dd 유효성 검사 */
const isValidDateStr = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
};

/** 월의 첫째 날 */
const firstOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);

/** 월의 마지막 날 */
const lastOfMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0);

/** n개월 전/후 Date 반환 (월말 overflow 방지: day=1 고정) */
const relativeMonth = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);

/** n일 전/후 Date 반환 */
const relativeDate = (d, n) => {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
};

// ── 기본 프리셋 목록 ──
const DEFAULT_PRESETS = [
  { label: '임의지정', calc: () => null },
  { label: '오늘', calc: () => { const t = new Date(); return { fromDate: fmt(t), toDate: fmt(t) }; } },
  { label: '어제', calc: () => { const d = relativeDate(new Date(), -1); return { fromDate: fmt(d), toDate: fmt(d) }; } },
  {
    label: '이번주',
    calc: () => {
      const t = new Date(); const day = t.getDay();
      return { fromDate: fmt(relativeDate(t, -day)), toDate: fmt(relativeDate(t, 6 - day)) };
    },
  },
  {
    label: '지난주',
    calc: () => {
      const t = new Date(); const day = t.getDay();
      const lastSun = relativeDate(t, -day - 7);
      return { fromDate: fmt(lastSun), toDate: fmt(relativeDate(lastSun, 6)) };
    },
  },
  { label: '이번달', calc: () => { const t = new Date(); return { fromDate: fmt(firstOfMonth(t)), toDate: fmt(lastOfMonth(t)) }; } },
  { label: '지난달', calc: () => { const p = relativeMonth(new Date(), -1); return { fromDate: fmt(firstOfMonth(p)), toDate: fmt(lastOfMonth(p)) }; } },
  { label: '지지난달', calc: () => { const p = relativeMonth(new Date(), -2); return { fromDate: fmt(firstOfMonth(p)), toDate: fmt(lastOfMonth(p)) }; } },
  {
    label: '최근3개월',
    calc: () => {
      const t = new Date();
      const from = new Date(t.getFullYear(), t.getMonth() - 3, t.getDate() + 1);
      return { fromDate: fmt(from), toDate: fmt(t) };
    },
  },
];

export const getToday = () => fmt(new Date());
export const getDefaultDates = () => ({ fromDate: fmt(new Date()), toDate: fmt(new Date()) });
// 최근 3개월 (오늘 기준 3개월 전 다음날 ~ 오늘)
export const getRecent3Months = () => {
  const t = new Date();
  const from = new Date(t.getFullYear(), t.getMonth() - 3, t.getDate() + 1);
  return { fromDate: fmt(from), toDate: fmt(t) };
};

// ── 달력 아이콘 SVG ──
const CalendarIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="1" y="3" width="14" height="12" rx="2" stroke="currentColor" strokeWidth="1.4"/>
    <path d="M1 7h14" stroke="currentColor" strokeWidth="1.4"/>
    <path d="M5 1v4M11 1v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
  </svg>
);

// ── 마스크 날짜 input (yyyy-mm-dd 형식 고정, 덮어쓰기 방식) ──
// 숫자 키: 커서 위치 자리를 덮어쓰고 다음 숫자 위치로 이동
// Backspace: 이전 숫자 자리를 '0'으로 지우고 그 위치로 이동
// 좌우 화살표: 숫자 자리 사이를 이동 (- 건너뜀)
const DIGIT_POS = [0, 1, 2, 3, 5, 6, 8, 9]; // yyyy-mm-dd 에서 숫자 위치

const DateMaskInput = ({ value, onChange, onFocus, onBlur, className, disabled }) => {
  const inputRef = useRef(null);

  const nextDigit = (pos) => DIGIT_POS.find(p => p > pos);
  const prevDigit = (pos) => [...DIGIT_POS].reverse().find(p => p < pos);
  const nearestDigit = (pos) =>
    DIGIT_POS.reduce((best, p) => Math.abs(p - pos) < Math.abs(best - pos) ? p : best);

  const moveCursor = (pos) => {
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(pos, pos));
  };

  const handleKeyDown = (e) => {
    const input = inputRef.current;
    if (!input) return;
    const pos = input.selectionStart;

    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      const target = DIGIT_POS.find(p => p >= pos) ?? DIGIT_POS[DIGIT_POS.length - 1];
      const chars = value.split('');
      chars[target] = e.key;
      onChange(chars.join(''));
      const next = nextDigit(target);
      moveCursor(next ?? target + 1);

    } else if (e.key === 'Backspace') {
      e.preventDefault();
      const target = prevDigit(pos) ?? DIGIT_POS[0];
      const chars = value.split('');
      chars[target] = '0';
      onChange(chars.join(''));
      moveCursor(target);

    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = prevDigit(pos);
      if (prev !== undefined) moveCursor(prev);

    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = nextDigit(pos - 1) ?? DIGIT_POS[DIGIT_POS.length - 1];
      moveCursor(next);

    } else if (e.key === 'Enter') {
      input.blur();

    } else if (e.key !== 'Tab') {
      e.preventDefault(); // 그 외 키 차단
    }
  };

  const handleClick = (e) => {
    e.stopPropagation();
    requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input) return;
      moveCursor(nearestDigit(input.selectionStart));
    });
  };

  const handleFocus = (e) => {
    moveCursor(nearestDigit(e.target.selectionStart ?? 0));
    onFocus?.();
  };

  return (
    <input
      ref={inputRef}
      className={className}
      value={value}
      onChange={() => {}} // controlled – keydown에서만 변경
      onKeyDown={handleKeyDown}
      onFocus={handleFocus}
      onBlur={onBlur}
      onClick={handleClick}
      disabled={disabled}
      spellCheck={false}
    />
  );
};

// ── 달력 팝업: « ‹ [년] [월] › » / 6주 칸 / [오늘] [취소] [확인] ──
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const POP_W = 300, POP_H = 372;

const CalendarPopup = ({ anchorRef, value, rangeFrom, rangeTo, onConfirm, onClose }) => {
  const init = isValidDateStr(value || '') ? parse(value) : new Date();
  const [view, setView] = useState({ y: init.getFullYear(), m: init.getMonth() });
  const [pend, setPend] = useState(fmt(init));
  const [pos, setPos] = useState({ left: -9999, top: -9999 });
  const popRef = useRef(null);
  const todayStr = fmt(new Date());

  // 칸 바로 아래(공간이 없으면 위)에 띄운다 — 툴바가 overflow 로 자르지 않게 body 에 붙여 fixed 로
  const place = useCallback(() => {
    const r = anchorRef.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.min(r.left, window.innerWidth - POP_W - 8);
    let top = r.bottom + 4;
    if (top + POP_H > window.innerHeight - 8 && r.top - POP_H - 4 > 8) top = r.top - POP_H - 4;
    setPos({ left: Math.max(8, left), top });
  }, [anchorRef]);
  useLayoutEffect(() => { place(); }, [place]);

  const confirm = useCallback((d) => onConfirm(d || pend), [onConfirm, pend]);
  useEffect(() => {
    const onDown = (e) => {
      if (popRef.current?.contains(e.target) || anchorRef.current?.contains(e.target)) return;
      onClose();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      else if (e.key === 'Enter' && popRef.current?.contains(document.activeElement)) { e.preventDefault(); confirm(); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', onClose);
    };
  }, [anchorRef, onClose, confirm, place]);

  const move = (dy, dm) => setView(({ y, m }) => { const d = new Date(y + dy, m + dm, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const nowY = new Date().getFullYear();
  const yFrom = Math.min(2000, view.y);
  const yTo = Math.max(nowY + 5, view.y);
  const years = Array.from({ length: yTo - yFrom + 1 }, (_, i) => yFrom + i);

  const first = new Date(view.y, view.m, 1);
  const start = relativeDate(first, -first.getDay());
  const cells = Array.from({ length: 42 }, (_, i) => relativeDate(start, i));
  const lo = isValidDateStr(rangeFrom || '') ? rangeFrom : '';
  const hi = isValidDateStr(rangeTo || '') ? rangeTo : '';

  const pick = (d) => {
    setPend(fmt(d));
    if (d.getMonth() !== view.m) setView({ y: d.getFullYear(), m: d.getMonth() });
  };
  const goToday = () => { const t = new Date(); setPend(fmt(t)); setView({ y: t.getFullYear(), m: t.getMonth() }); };

  return createPortal(
    <div className="dcal" ref={popRef} style={{ left: pos.left, top: pos.top }} role="dialog" aria-label="날짜 고르기">
      <div className="dcal-head">
        <button type="button" className="dcal-nav" onClick={() => move(-1, 0)} title="이전 해">«</button>
        <button type="button" className="dcal-nav" onClick={() => move(0, -1)} title="이전 달">‹</button>
        <select className="dcal-sel" value={view.y} onChange={(e) => setView((v) => ({ ...v, y: Number(e.target.value) }))} aria-label="년">
          {years.map((y) => <option key={y} value={y}>{y}년</option>)}
        </select>
        <select className="dcal-sel" value={view.m} onChange={(e) => setView((v) => ({ ...v, m: Number(e.target.value) }))} aria-label="월">
          {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{i + 1}월</option>)}
        </select>
        <button type="button" className="dcal-nav" onClick={() => move(0, 1)} title="다음 달">›</button>
        <button type="button" className="dcal-nav" onClick={() => move(1, 0)} title="다음 해">»</button>
      </div>
      <div className="dcal-grid">
        {WEEK.map((w, i) => <div key={w} className={'dcal-wd' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '')}>{w}</div>)}
        {cells.map((d) => {
          const s = fmt(d);
          const cls = ['dcal-day'];
          if (d.getMonth() !== view.m) cls.push('out');
          else if (d.getDay() === 0) cls.push('sun');
          else if (d.getDay() === 6) cls.push('sat');
          if (lo && hi && s >= lo && s <= hi && d.getMonth() === view.m) cls.push('in-range');   // 고른 기간 옅게 (흐린 앞뒤 달 칸은 빼고)
          if (s === todayStr) cls.push('today');
          if (s === pend) cls.push('sel');
          return (
            <button type="button" key={s} className={cls.join(' ')} onClick={() => pick(d)} onDoubleClick={() => confirm(s)} title={s}>
              {d.getDate()}
            </button>
          );
        })}
      </div>
      <div className="dcal-foot">
        <button type="button" className="dcal-btn line" onClick={goToday}>오늘</button>
        <span style={{ flex: 1 }} />
        <button type="button" className="dcal-btn" onClick={onClose}>취소</button>
        <button type="button" className="dcal-btn primary" onClick={() => confirm()}>확인</button>
      </div>
    </div>,
    document.body,
  );
};

// ── 날짜 칸 하나: 마스크 직접 입력 + 달력 아이콘(팝업) ──
const DateField = ({ value, onCommit, rangeFrom, rangeTo }) => {
  const [edit, setEdit] = useState(value ?? '');
  const [open, setOpen] = useState(false);
  const focusRef = useRef(false);
  const boxRef = useRef(null);
  useEffect(() => { if (!focusRef.current) setEdit(value ?? ''); }, [value]);
  const close = useCallback(() => setOpen(false), []);
  const done = useCallback((d) => { setOpen(false); onCommit(d); }, [onCommit]);

  return (
    <div className={'toolbar-date-box' + (open ? ' open' : '')} ref={boxRef}>
      <DateMaskInput
        className="toolbar-date-input"
        value={edit}
        onChange={(v) => { setEdit(v); if (isValidDateStr(v)) onCommit(v); }}
        onFocus={() => { focusRef.current = true; }}
        onBlur={() => { focusRef.current = false; if (!isValidDateStr(edit)) setEdit(value ?? ''); }}
      />
      <button type="button" className="toolbar-date-icon-btn" onClick={() => setOpen((o) => !o)} title="달력에서 날짜 선택">
        <CalendarIcon />
      </button>
      {open && <CalendarPopup anchorRef={boxRef} value={value} rangeFrom={rangeFrom} rangeTo={rangeTo} onConfirm={done} onClose={close} />}
    </div>
  );
};

// ── 컴포넌트 ──
const DateRangePicker = ({
  fromDate,
  toDate,
  onChange,
  label = '',
  presets = DEFAULT_PRESETS,
  showPreset = true,
  hideToDate = false,
  maxDays = 365,
  remember = true,
}) => {
  const [presetIdx, setPresetIdx] = useState(0);
  const [alertMsg, setAlertMsg] = useState('');

  /* [2026-12-03] 조회 기간 기억 */
  const scr = useScreen();
  const inToolbar = useInToolbar();
  const memKey = remember && inToolbar && scr.screen && scr.user ? `ccsfg_term:${scr.user}:${scr.screen}:${label}:${hideToDate ? 1 : 2}` : '';
  const save = useCallback((res, presetLabel) => {
    if (!memKey || !res) return;
    try { localStorage.setItem(memKey, JSON.stringify({ p: presetLabel || '', f: res.fromDate, t: res.toDate, d: fmt(new Date()) })); } catch { /* 기억만 안 함 */ }
  }, [memKey]);
  useEffect(() => {   // [2026-12-07] 🎤 말로 화면 찾기에서 말한 기간 — 기억한 기간보다 우선 (Mdi 가 탭을 새로 그리며 ScreenContext.voiceTerm 으로 넘김)
    const v = inToolbar ? scr.voiceTerm : null;
    if (!v?.fromDate) return;
    setPresetIdx(0);
    const res = hideToDate
      ? { fromDate: v.toDate || v.fromDate, toDate: v.toDate || v.fromDate }   // 날짜 하나인 칸은 말한 기간의 끝 날
      : { fromDate: v.fromDate, toDate: v.toDate || v.fromDate };
    if (res.fromDate !== fromDate || res.toDate !== toDate) onChange(res);
  }, [scr.voiceTerm]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {   // 처음 그릴 때 한 번 — 기억한 기간을 되살림
    if (!memKey || (inToolbar && scr.voiceTerm?.fromDate)) return;
    let m = null;
    try { m = JSON.parse(localStorage.getItem(memKey) || 'null'); } catch { m = null; }
    if (!m) return;
    let res = null;
    const i = m.p ? presets.findIndex((x, k) => k > 0 && x.label === m.p) : -1;
    if (i > 0) { setPresetIdx(i); res = presets[i].calc(); }
    else if (m.d === fmt(new Date()) && m.f) res = { fromDate: m.f, toDate: hideToDate ? m.f : (m.t || m.f) };
    if (res && (res.fromDate !== fromDate || res.toDate !== toDate)) onChange(res);
  }, [memKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  // maxDays 범위 체크
  const checkRange = useCallback((lo, hi) => {
    if (maxDays <= 0) return true;
    const diffDays = Math.round((hi - lo) / (1000 * 60 * 60 * 24)) + 1;
    if (diffDays > maxDays) {
      setAlertMsg(`조회 기간은 최대 ${maxDays}일(1년)까지 설정할 수 있습니다.`);
      return false;
    }
    return true;
  }, [maxDays]);

  // 프리셋 선택
  const handlePresetChange = useCallback((e) => {
    const idx = Number(e.target.value);
    setPresetIdx(idx);
    const result = presets[idx]?.calc();
    if (result) { onChange(result); save(result, idx > 0 ? presets[idx].label : ''); }
  }, [presets, onChange, save]);

  // 날짜 직접 편집 콜백
  const handleDirectChange = useCallback(({ which, value }) => {
    const emit = (r) => { onChange(r); save(r, ''); };
    setPresetIdx(0);
    if (hideToDate) { emit({ fromDate: value, toDate: value }); return; }
    if (which === 'from') {
      const lo = parse(value);
      const hi = parse(toDate);
      if (lo > hi) {
        // from이 to보다 크면 to도 같이 맞춤
        emit({ fromDate: value, toDate: value });
        return;
      }
      if (!checkRange(lo, hi)) return;
      emit({ fromDate: value, toDate });
    } else {
      const lo = parse(fromDate);
      const hi = parse(value);
      if (hi < lo) {
        emit({ fromDate: value, toDate: value });
        return;
      }
      if (!checkRange(lo, hi)) return;
      emit({ fromDate, toDate: value });
    }
  }, [fromDate, toDate, onChange, checkRange, hideToDate, save]);

  return (
    <>
      <div className="date-range-group">
        {showPreset && (
          <select
            className="date-range-preset"
            value={presetIdx}
            onChange={handlePresetChange}
            /* [2026-10-21] 최대 90px 고정이라 '임의지정'·'최근3개월'·'사용자 선택' 이 잘림 → 가장 긴 항목 글자 수로 너비 (한글 1자 ≈ 1em, 여백·기본 화살표 44px) */
            style={{ minWidth: `calc(${Math.max(...presets.map((p) => String(p.label).length))}em + 44px)` }}
          >
            {presets.map((p, i) => (
              <option key={i} value={i}>{p.label}</option>
            ))}
          </select>
        )}

        <div className="toolbar-date dcal-fields">
          <DateField
            value={fromDate}
            onCommit={(v) => handleDirectChange({ which: 'from', value: v })}
            rangeFrom={hideToDate ? '' : fromDate}
            rangeTo={hideToDate ? '' : toDate}
          />
          {!hideToDate && (
            <>
              <span className="toolbar-date-sep">~</span>
              <DateField
                value={toDate}
                onCommit={(v) => handleDirectChange({ which: 'to', value: v })}
                rangeFrom={fromDate}
                rangeTo={toDate}
              />
            </>
          )}
        </div>
      </div>

      <AlertDialog
        show={!!alertMsg}
        message={alertMsg}
        type="warning"
        onClose={() => setAlertMsg('')}
      />
    </>
  );
};

/**
 * SingleDatePicker – 단일 날짜 선택용 공통 컴포넌트 (DateRangePicker 싱글모드 래퍼)
 * - value: 'yyyy-mm-dd' 문자열 / onChange: (dateStr) => void
 * - 디자인은 기간 달력과 동일(마스크 입력 + 달력 아이콘 팝업). raw <input type="date"> 대체용.
 */
export const SingleDatePicker = ({ value, onChange, showPreset = false, remember = false, ...rest }) => (
  <DateRangePicker
    fromDate={value}
    toDate={value}
    hideToDate
    showPreset={showPreset}
    remember={remember}
    onChange={(r) => onChange(r.fromDate)}
    {...rest}
  />
);

export default DateRangePicker;
