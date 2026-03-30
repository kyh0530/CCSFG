import { useCallback, forwardRef } from 'react';
import DatePicker from 'react-datepicker';
import { ko } from 'date-fns/locale';
import 'react-datepicker/dist/react-datepicker.css';
import './DateRangePicker.css';
import './page-common.css';

/**
 * MonthPicker – 연월 선택 공통 컴포넌트 (react-datepicker 기반)
 *
 * Props:
 *   - value    : 연월 문자열 (yyyy-MM)
 *   - onChange : (value: string) => void  (yyyy-MM 형식)
 *   - label    : 라벨 텍스트 (기본 '조회월')
 */

/** yyyy-MM → Date */
const parse = (s) => {
  if (!s) return new Date();
  const [y, m] = s.split('-').map(Number);
  return new Date(y, m - 1, 1);
};

/** Date → yyyy-MM */
const fmt = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
};

// 커스텀 input
const CustomInput = forwardRef(({ value, onClick, placeholder }, ref) => (
  <div className="toolbar-date-box" onClick={onClick} ref={ref} style={{ cursor: 'pointer' }}>
    <span className="toolbar-date-value" style={!value && placeholder ? { color: '#9ca3af' } : undefined}>
      {value || placeholder || '-'}
    </span>
  </div>
));

const MonthPicker = ({ value, onChange, label = '조회월', placeholder }) => {
  const selected = value ? parse(value) : null;

  const handleChange = useCallback((date) => {
    if (date) onChange(fmt(date));
  }, [onChange]);

  return (
    <div className="toolbar-date">
      <span className="toolbar-date-label">{label}</span>
      <DatePicker
        locale={ko}
        selected={selected}
        onChange={handleChange}
        dateFormat="yyyy-MM"
        showMonthYearPicker
        customInput={<CustomInput placeholder={placeholder} />}
        popperPlacement="bottom-start"
      />
    </div>
  );
};

export default MonthPicker;
