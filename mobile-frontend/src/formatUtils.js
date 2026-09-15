/**
 * formatUtils.js  –  금액·숫자 포맷 공통 유틸 (모바일)
 *
 * PC 프론트엔드(webcc-frontend/src/formatUtils.js)와 동일 로직.
 * 모든 화면에서 이 파일을 import하여 사용한다.
 * 화면 파일 내부에 포맷 함수를 직접 선언하지 않는다.
 */

/** 천단위 콤마, 소수점 없음 (#,##0) — 예: 62,425,049 */
export const numFmt = (v) =>
  (v == null || isNaN(v))
    ? '0'
    : Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 0 });

/** numFmt + '원' — 예: 62,425,049원 */
export const fmtW = (v) => numFmt(v) + '원';

/** 억/만 축약 — 카드·차트 축용 — 예: 1.9억 / 6,244만 */
export const shortAmt = (v) => {
  const n = Number(v) || 0;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e8) return sign + (abs / 1e8).toFixed(2).replace(/\.?0+$/, '') + '억';
  if (abs >= 1e4) return sign + Math.round(abs / 1e4).toLocaleString('ko-KR') + '만';
  return numFmt(n);
};

/** 만원 단위 — 차트 Y축 tickFormatter용 — 예: 6,244만 */
export const fmtMan = (v) => {
  const n = Number(v) || 0;
  return Math.round(n / 10000).toLocaleString('ko-KR') + '만';
};

/** 퍼센트 소수점 1자리 — 예: 14.3% */
export const fmtPct = (v) => {
  const n = Number(v);
  if (v == null || isNaN(n)) return '0.0%';
  return n.toFixed(1) + '%';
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
