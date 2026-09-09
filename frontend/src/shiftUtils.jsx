/**
 * shiftUtils – 근무 시프트 색상·배지 공용 모듈
 *
 * 시프트(SUSER_WORK_SKD)에 등록된 배경색/글자색은 PB 시절의 BGR 정수로 저장된다.
 * 근무표(월간/주간) 캘린더와 출퇴근 화면(그리드)이 같은 색을 쓰도록 여기로 모았다.
 *
 * 사용처:
 *   - SuserWorkMon.jsx / SuserWorkWeek.jsx : 캘린더 셀 배지
 *   - SuserWorkCret.jsx / SuserWorkRtv.jsx : DataGrid 시프트 컬럼 배지
 */

/* ── PB BGR 정수 → CSS hex ──
   skipWhite=true : 흰색(16777215)은 "색 지정 안 함"으로 보고 null 반환 → 기본색 폴백
   skipWhite=false: 검정(0)도 유효한 글자색이므로 그대로 반환 */
export const bgrToHex = (bgr, skipWhite = true) => {
  const v = parseInt(bgr, 10);
  if (v == null || isNaN(v)) return null;
  if (skipWhite && v === 16777215) return null;
  const r = v & 0xFF;
  const g = (v >> 8) & 0xFF;
  const b = (v >> 16) & 0xFF;
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
};

/* ── 시프트 구분(SUWS_ST)별 기본색 (색상 미등록 시) ── */
export const SHIFT_DEFAULT_COLORS = {
  T: { bg: '#dbeafe', color: '#1e40af' },
  A: { bg: '#f3e8ff', color: '#6b21a8' },
  I: { bg: '#d1fae5', color: '#065f46' },
  O: { bg: '#fee2e2', color: '#991b1b' },
  D: { bg: '#fef3c7', color: '#92400e' },
};

/* ── 시프트의 배경/글자색 결정 ── */
export const getShiftColors = (shift) => {
  const dc = SHIFT_DEFAULT_COLORS[shift?.SUWS_ST] || SHIFT_DEFAULT_COLORS.A;
  const bg = bgrToHex(shift?.SUWS_DP_COLOR, true) || dc.bg;          // 흰색 배경 → 기본색 폴백
  const fg = bgrToHex(shift?.SUWS_DP_COLOR_TEXT, false) || dc.color; // 검정(0) 유효, null만 폴백
  return { bg, fg };
};

/* ── 시프트 표시명 (약어 우선, 없으면 명칭, 그것도 없으면 코드) ── */
export const shiftLabel = (row) =>
  (row?.SUWS_PRT_NM || row?.SUWS_NM || row?.SUWS_ID || '').toString().trim();

/* ── 'YYYY-MM-DDTHH:MM:SS' → 'HH:MM' ── */
const toHHMM = (dt) => (dt && typeof dt === 'string' && dt.length >= 16) ? dt.substring(11, 16) : '';

/* ── 배지 기본 스타일 (캘린더 셀은 style로 덮어씀) ── */
export const SHIFT_BADGE_STYLE = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  padding: '1px 8px', borderRadius: 10, fontSize: 11, fontWeight: 700,
  lineHeight: '16px', minWidth: 34, letterSpacing: 0.2, whiteSpace: 'nowrap',
};

/**
 * 시프트 배지 – 등록된 색상 그대로 알약 모양으로 표시.
 * row에 SUWS_* 컬럼(SUWS_PRT_NM/SUWS_NM/SUWS_ST/SUWS_DP_COLOR/SUWS_DP_COLOR_TEXT)이 있어야 한다.
 * 배정된 시프트가 없으면 아무것도 그리지 않는다.
 */
export function ShiftBadge({ row, style }) {
  const label = shiftLabel(row);
  if (!label) return null;
  const { bg, fg } = getShiftColors(row);
  const fm = toHHMM(row?.SUWS_FM_TM);
  const to = toHHMM(row?.SUWS_TO_TM);
  const tip = fm || to ? `${row?.SUWS_NM || label} ${fm}~${to}` : (row?.SUWS_NM || label);
  return (
    <span title={tip} style={{ ...SHIFT_BADGE_STYLE, background: bg, color: fg, ...style }}>
      {label}
    </span>
  );
}

/**
 * DataGrid용 시프트 컬럼 정의.
 * 엑셀 저장·복사 시에는 DataGrid가 원본 값(약어 텍스트)을 사용하므로 배지가 문제되지 않는다.
 * (DataGrid는 format 반환값이 JSX면 엑셀·클립보드용으로 원본 값으로 되돌린다)
 */
export const shiftBadgeColumn = (overrides = {}) => ({
  key: 'SUWS_PRT_NM', label: '시프트', width: 70, align: 'center',
  format: (v, row) => (row ? <ShiftBadge row={row} /> : (v ?? '')),
  ...overrides,
});
