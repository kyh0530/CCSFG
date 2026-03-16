/**
 * mobileUtils.js – 모바일 공통 유틸 함수
 *
 * 금액/숫자 포맷, 날짜 등 모든 화면에서 공통으로 사용하는 함수.
 * 수정 시 이 파일 하나만 바꾸면 전체 반영됨.
 */

/** 숫자 포맷 #,##0 (소수점 없이 정수 콤마) */
export const numFmt = v => (v == null) ? '0' : Math.round(Number(v)).toLocaleString();

/** 금액 축약 (만/억 단위) */
export const shortAmt = v => {
  const n = Number(v) || 0;
  if (n >= 100000000) return (n / 100000000).toFixed(1) + '억';
  if (n >= 10000) return Math.round(n / 10000).toLocaleString() + '만';
  return numFmt(n);
};

/** 로컬 날짜 포맷 (yyyy-mm-dd) — toISOString()은 UTC 기준이라 KST에서 하루 밀림 방지 */
const fmtLocal = d => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

/** 오늘 날짜 (yyyy-mm-dd) */
export const today = () => fmtLocal(new Date());

/** 이번달 1일 (yyyy-mm-dd) */
export const monthStart = () => fmtLocal(new Date(new Date().getFullYear(), new Date().getMonth(), 1));

/** 날짜 간결 포맷: '2026-03-10' → '03/10' */
export const shortDate = v => {
  if (!v) return '';
  const s = String(v).replace(/\//g, '-');
  const parts = s.split('-');
  if (parts.length >= 3) return `${parts[1]}/${parts[2].slice(0, 2)}`;
  return s;
};

/** 브랜드 컬러 */
export const BRAND = '#00c896';

/** 차트 색상 팔레트 */
export const COLORS = [
  '#00c896', '#2563eb', '#f59e0b', '#ef4444', '#8b5cf6',
  '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1',
];
