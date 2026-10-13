/**
 * productLineUtils.js — 생산표 줄 공용 (묶음 제목 줄·빈 줄)
 *
 * 생산표 = PRODUCT(생산품·제목 줄·빈 줄) + 상품등록에서 '생산' 체크한 판매상품.
 * line_kd : '' = 품목 / 'T' = 묶음 제목 줄 / 'B' = 빈 줄
 *   (백엔드 product_cret_db.LINE_TITLE·LINE_BLANK 와 같은 값.
 *    모바일 ProductEntryCretMobile 은 별도 빌드라 import 못 해 같은 값을 직접 쓴다.)
 *
 * 사용 화면: ProductCret(생산품등록), ProductEntryCret(생산수량 등록)
 */
export const LINE_TITLE = 'T';
export const LINE_BLANK = 'B';

/** 제목·빈 줄이 아닌 품목 줄인가 */
export const isItemLine = (row) => !row?.line_kd;

/** DataGrid rowClassName — page-common.css 의 grid-line-title / grid-line-blank */
export const lineRowClass = (row) => (
  row?.line_kd === LINE_TITLE ? 'grid-line-title'
    : row?.line_kd === LINE_BLANK ? 'grid-line-blank' : ''
);
