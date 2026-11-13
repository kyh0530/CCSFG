/**
 * formatUtils.js – 공통 숫자/금액 포맷 유틸
 *
 * 모든 화면에서 금액 포맷은 이 파일의 함수를 import해서 사용한다.
 * 각 화면 파일에 numFmt, fmt, shortAmt 등을 직접 선언하지 않는다.
 *
 * 사용 예시:
 *   import { numFmt, shortAmt, fmtW, fmtMan } from './formatUtils';
 */

/**
 * 정수 천단위 콤마 포맷 (#,##0)
 * - 소수점 이하 버림 (1원 미만 표시 안 함)
 * - null/undefined → '0'
 * @example numFmt(62425049.99) → '62,425,049'
 * @example numFmt(1234567)     → '1,234,567'
 */
export const numFmt = (v) => {
  if (v === null || v === undefined) return '0';
  return Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 0 });
};

/**
 * 금액 + 원 단위 포맷
 * @example fmtW(1234567.9) → '1,234,567원'
 */
export const fmtW = (v) => `${numFmt(v)}원`;

/**
 * 억/만 단위 축약 포맷 (카드·차트 축에 사용)
 * - 1억 이상 : X.X억 (소수점 1자리)
 * - 1만 이상 : X만   (소수점 없음)
 * - 1만 미만 : 천단위 콤마 정수
 * @example shortAmt(187000000) → '1.9억'
 * @example shortAmt(62425049)  → '6244만'
 * @example shortAmt(9800)      → '9,800'
 */
export const shortAmt = (v) => {
  const n = Number(v) || 0;
  if (n >= 100000000) return (n / 100000000).toFixed(1) + '억';
  if (n >= 10000)     return (n / 10000).toFixed(0) + '만';
  return numFmt(n);
};

/**
 * 만원 단위 축약 포맷 (차트 Y축 tickFormatter에 사용)
 * @example fmtMan(50000000) → '5,000만'
 */
export const fmtMan = (v) => {
  const n = Number(v) || 0;
  return (n / 10000).toLocaleString('ko-KR', { maximumFractionDigits: 0 }) + '만';
};

/**
 * 퍼센트 포맷 (소수점 1자리)
 * @example fmtPct(14.3456) → '14.3%'
 */
export const fmtPct = (v) => `${(Number(v) || 0).toFixed(1)}%`;

/**
 * 소수점 1자리 포맷 (#,##0.0) – 회전율처럼 단위 기호가 없는 비율/배수에 사용
 * - null/undefined/빈값 → '' (0.0 으로 채우지 않음)
 * @example fmtDec1(3.246) → '3.2'
 * @example fmtDec1(1234.5) → '1,234.5'
 */
export const fmtDec1 = (v) => {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  return n.toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
};

/**
 * PB(Windows COLORREF) → CSS hex 변환
 *
 * POS 화면에서 지정한 테이블·상품 색상이 COLORREF(0x00BBGGRR) 정수로 넘어온다.
 * RGB 가 아니라 BGR 순서라는 점이 핵심이다.
 *   - null / 0 / 음수 : 색상 미지정 → null 반환 (호출 측에서 상위 색상 상속 또는 기본값)
 *   - 양수            : 실제 색
 *
 * CubeStation frontend/src/components/colorUtils.js 의 pbColorToCss 와 같은 규칙.
 * @example pbColorToCss(255) → '#ff0000'
 */
export const pbColorToCss = (c) => {
  if (c === null || c === undefined || c === '') return null;
  const n = Number(c);
  if (!Number.isFinite(n) || n <= 0) return null;
  const r = n & 0xFF;
  const g = (n >> 8) & 0xFF;
  const b = (n >> 16) & 0xFF;
  const hex = (v) => v.toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
};

/** '#rrggbb' → PB 색 숫자(BGR = r + g×256 + b×65536) — pbColorToCss 의 반대 [CCSFG 2026-11-12, 사용: SuserWorkSkdCret 바탕색·글씨색] */
export const cssToPbColor = (hex) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''));
  if (!m) return null;
  return parseInt(m[1], 16) + parseInt(m[2], 16) * 256 + parseInt(m[3], 16) * 65536;
};

/**
 * 달러 금액 (AI 사용 비용 등, 소수 자릿수 지정)
 * @example fmtUsd(0.012345) → '$0.0123'
 */
export const fmtUsd = (v, digits = 4) => `$${(Number(v) || 0).toFixed(digits)}`;

/**
 * 달러 → 원 환산 표시 (추정치, 기본 1달러 = 1,400원)
 * @example usdToWon(0.5) → '700원'
 */
export const usdToWon = (v, rate = 1400) => fmtW(Math.round((Number(v) || 0) * rate));
