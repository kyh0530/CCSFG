/**
 * ClearableInput – 값이 있을 때만 우측 끝에 ×(지우기) 버튼이 표시되는 공통 입력창
 *
 * 검색 조건 / 키워드 input 등 "입력 후 쉽게 비우기"가 필요한 화면에서 재사용.
 *
 * Props:
 *   - value      : 현재 값
 *   - onChange   : 표준 onChange (e) => void
 *   - onClear    : × 클릭 시 호출. 보통 onChange 호출 또는 setState('') 수행
 *   - placeholder
 *   - type       : 'text' | 'number' | ... (기본 'text')
 *   - style      : input 인라인 스타일 (width 등)
 *   - className  : input class
 *   - clearTitle : × 버튼 title (기본 '지우기')
 *   - onKeyDown, autoFocus, disabled, readOnly, maxLength, ... 표준 input 속성 pass-through
 *
 * 사용 예:
 *   const [kw, setKw] = useState('');
 *   <ClearableInput
 *     value={kw}
 *     onChange={(e) => setKw(e.target.value)}
 *     onClear={() => setKw('')}
 *     placeholder="검색"
 *     style={{ width: 160, ...inputStyle }}
 *   />
 */
import React, { forwardRef } from 'react';

/* ── 공용 입력박스 스타일 ──
 * 툴바·필터 input의 표준 높이/폰트/테두리. 신규 화면은 가급적 이 상수를 사용.
 * 예: <input style={{ ...INPUT_STYLE, width: 110 }} className="placeholder-faint" />
 */
export const INPUT_STYLE = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 6px' };

const CLEAR_BTN_STYLE = {
  position: 'absolute',
  right: 2,
  top: '50%',
  transform: 'translateY(-50%)',
  width: 18,
  height: 18,
  padding: 0,
  border: 'none',
  background: 'transparent',
  color: '#9ca3af',
  fontSize: 16,
  fontWeight: 700,
  cursor: 'pointer',
  lineHeight: '16px',
  borderRadius: 9,
};

const ClearableInput = forwardRef(function ClearableInput(
  {
    value,
    onChange,
    onClear,
    placeholder,
    type = 'text',
    style,
    className,
    clearTitle = '지우기',
    wrapperStyle,
    ...rest
  },
  ref,
) {
  const hasValue = value !== '' && value !== null && value !== undefined;

  // [2026-11-16 화면 점검] style 을 안 준 곳(29곳)은 브라우저 기본 입력칸(큰 글씨·다른 높이)으로 보였다 →
  // 따로 CSS 클래스를 쓰지 않는 칸은 표준 INPUT_STYLE 을 바탕으로 깔고 화면이 준 style 이 그 위에 덮는다
  const plainCls = !className || className.trim() === 'placeholder-faint';
  const mergedInputStyle = {
    ...(plainCls ? INPUT_STYLE : null),
    ...style,
    paddingRight: hasValue ? 22 : (style?.paddingRight ?? 6),
  };

  return (
    <div
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        ...wrapperStyle,
      }}
    >
      <input
        ref={ref}
        type={type}
        value={value ?? ''}
        onChange={onChange}
        placeholder={placeholder}
        className={className}
        style={mergedInputStyle}
        {...rest}
      />
      {hasValue && onClear && (
        <button
          type="button"
          onClick={onClear}
          title={clearTitle}
          style={CLEAR_BTN_STYLE}
          tabIndex={-1}
        >
          ×
        </button>
      )}
    </div>
  );
});

export default ClearableInput;
