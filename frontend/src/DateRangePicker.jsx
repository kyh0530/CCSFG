import { useState, useCallback, useRef, useEffect, forwardRef } from 'react';
import DatePicker from 'react-datepicker';
import { ko } from 'date-fns/locale';
import 'react-datepicker/dist/react-datepicker.css';
import './DateRangePicker.css';
import './page-common.css';
import AlertDialog from './AlertDialog';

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

// ── 커스텀 input: 날짜 마스크 편집 + 달력 아이콘으로 팝업 열기 ──
const CustomInput = forwardRef(({
  onClick,          // react-datepicker 주입 → 달력 열기
  fromDate,         // 표시용 시작일
  toDate,           // 표시용 종료일
  hideToDate,
  onDirectChange,   // 직접 편집 시 상위 콜백 ({ which: 'from'|'to', value })
  isPicking,        // 첫 날짜 선택 중
}, ref) => {
  const [editFrom, setEditFrom] = useState(fromDate);
  const [editTo, setEditTo]     = useState(toDate ?? '');
  const focusFromRef = useRef(false);
  const focusToRef   = useRef(false);

  // 달력/프리셋으로 날짜 변경 시 포커스 없으면 동기화
  useEffect(() => { if (!focusFromRef.current) setEditFrom(fromDate); }, [fromDate]);
  useEffect(() => { if (!focusToRef.current)   setEditTo(toDate ?? ''); }, [toDate]);

  const handleFromChange = (val) => {
    setEditFrom(val);
    if (isValidDateStr(val)) onDirectChange({ which: 'from', value: val });
  };

  const handleToChange = (val) => {
    setEditTo(val);
    if (isValidDateStr(val)) onDirectChange({ which: 'to', value: val });
  };

  return (
    <div className="toolbar-date-box" ref={ref}>
      <DateMaskInput
        className="toolbar-date-input"
        value={editFrom}
        onChange={handleFromChange}
        onFocus={() => { focusFromRef.current = true; }}
        onBlur={() => {
          focusFromRef.current = false;
          if (!isValidDateStr(editFrom)) setEditFrom(fromDate);
        }}
      />
      {!hideToDate && (
        <>
          <span className="toolbar-date-sep">~</span>
          <DateMaskInput
            className="toolbar-date-input"
            value={isPicking ? (toDate ?? '') : editTo}
            onChange={handleToChange}
            onFocus={() => { focusToRef.current = true; }}
            onBlur={() => {
              focusToRef.current = false;
              if (!isValidDateStr(editTo)) setEditTo(toDate ?? '');
            }}
            disabled={isPicking}
          />
        </>
      )}
      <button
        type="button"
        className="toolbar-date-icon-btn"
        onClick={onClick}
        title="달력에서 날짜 선택"
      >
        <CalendarIcon />
      </button>
    </div>
  );
});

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
}) => {
  const [presetIdx, setPresetIdx] = useState(0);
  const dpRef = useRef(null);
  const [alertMsg, setAlertMsg] = useState('');

  // 달력 range 선택 중간 상태
  const [picking, setPicking] = useState(null); // null | Date

  const startDate = picking || parse(fromDate);
  const endDate   = picking ? null : parse(toDate);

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
    setPicking(null);
    const result = presets[idx]?.calc();
    if (result) onChange(result);
  }, [presets, onChange]);

  // 달력 range 선택 콜백
  const handleChange = useCallback((dates) => {
    if (hideToDate) {
      if (dates) { setPresetIdx(0); onChange({ fromDate: fmt(dates), toDate: fmt(dates) }); }
      return;
    }
    const [start, end] = dates;
    setPresetIdx(0);
    if (start && end) {
      const [lo, hi] = start > end ? [end, start] : [start, end];
      if (!checkRange(lo, hi)) { setPicking(null); return; }
      setPicking(null);
      onChange({ fromDate: fmt(lo), toDate: fmt(hi) });
    } else if (start) {
      setPicking(start);
    }
  }, [onChange, hideToDate, checkRange]);

  // 날짜 직접 편집 콜백
  const handleDirectChange = useCallback(({ which, value }) => {
    setPresetIdx(0);
    setPicking(null);
    if (which === 'from') {
      const lo = parse(value);
      const hi = parse(toDate);
      if (lo > hi) {
        // from이 to보다 크면 to도 같이 맞춤
        onChange({ fromDate: value, toDate: value });
        return;
      }
      if (!checkRange(lo, hi)) return;
      onChange({ fromDate: value, toDate });
    } else {
      const lo = parse(fromDate);
      const hi = parse(value);
      if (hi < lo) {
        onChange({ fromDate: value, toDate: value });
        return;
      }
      if (!checkRange(lo, hi)) return;
      onChange({ fromDate, toDate: value });
    }
  }, [fromDate, toDate, onChange, checkRange]);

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

        <div className="toolbar-date">
          <DatePicker
            ref={dpRef}
            locale={ko}
            selected={startDate}
            onChange={handleChange}
            startDate={startDate}
            endDate={hideToDate ? undefined : endDate}
            selectsRange={!hideToDate}
            dateFormat="yyyy-MM-dd"
            customInput={
              <CustomInput
                fromDate={fromDate}
                toDate={toDate}
                hideToDate={hideToDate}
                onDirectChange={handleDirectChange}
                isPicking={!!picking}
              />
            }
            monthsShown={hideToDate ? 1 : 2}
            popperPlacement="bottom-start"
          />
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
export const SingleDatePicker = ({ value, onChange, showPreset = false, ...rest }) => (
  <DateRangePicker
    fromDate={value}
    toDate={value}
    hideToDate
    showPreset={showPreset}
    onChange={(r) => onChange(r.fromDate)}
    {...rest}
  />
);

export default DateRangePicker;
