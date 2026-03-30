/**
 * ToggleSwitch - 공통 토글 스위치 컴포넌트
 *
 * 사용법 1: 폼용 (라벨 + 토글)
 *   <ToggleSwitch checked={val === 'Y'} onChange={v => handleChange(key, v ? 'Y' : 'N')} label="항목명" />
 *
 * 사용법 2: 그리드 셀용 (토글만, 컴팩트)
 *   <ToggleSwitch checked={row.menu_yn === 'Y'} onChange={v => handleToggle(row._uid, v)} compact />
 */

/* eslint-disable react/prop-types */
export default function ToggleSwitch({ checked, onChange, label, compact, disabled }) {
  const handleChange = (e) => {
    if (disabled) return;
    if (onChange) onChange(e.target.checked);
  };

  const cls = compact ? 'toggle-sw toggle-sw--compact' : 'toggle-sw';

  const toggle = (
    <label className={`${cls}${disabled ? ' toggle-sw--disabled' : ''}`}>
      <input type="checkbox" checked={!!checked} onChange={handleChange} disabled={disabled} />
      <span className="toggle-sw-track" />
      <span className="toggle-sw-thumb" />
    </label>
  );

  if (compact || !label) return toggle;

  return (
    <div className="toggle-sw-row">
      <span className="toggle-sw-label">{label}</span>
      {toggle}
    </div>
  );
}
