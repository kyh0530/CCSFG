/**
 * sumRule.js – 리포트 하단 합계에서 '더하지 않을 칸' 판별 공용  [CCSFG]
 *
 * [2026-10-15 사용자 지시] 모든 리포트 하단에 숫자 데이터 합계 — 비율은 제외 (CLAUDE.md §26)
 * 더하면 틀리는 칸은 자동으로 합계에서 뺀다 (칸 제목 우선, 그다음 key):
 *   비율·단가·평균  제목: % · 율 · 비율 · 비중 · 구성비 · 단가 · 평균   key: _per · _pct · _rate · ratio · percent · _avg · avg_ · _uc · uprc
 *   식별 번호       제목: 번호 · 순번 · 순위 · 순서 · No · ID · 코드 · 월 · 년   key: _no · sort_no · seq · _id · mon · year
 *   단, 제목이 금액·수량·건수·횟수·…액·객수·인원·시간 이면 key 와 상관없이 더한다 (예: 세트 하위 '금액' bgg_uc = SUM 금액)
 * 예외: col.sum === true 면 더함, col.noSum 이면 뺌, col.footerType('avg') · col.footerValue 를 준 칸은 화면이 정한 값.
 * 사용: DataGrid.jsx (하단 합계 줄), pbdw/PbReport.jsx (PbGrid 자동 합계)
 */
const RATIO_LABEL = /%|율|비율|비중|구성비|단가|평균/;
const RATIO_KEY = /(^|_)(per|pct|rate|ratio|avg)(_|\d|$)|percent|uprc|(^|_)uc(\d|$)/i;
const ID_LABEL = /번호|순번|순위|순서|^\s*No\.?\s*$|(^|\s)ID$|코드|^월$|^년$/i;
const ID_KEY = /(^|_)(no|sort_no|seq)$|_id$|^(mon|month|year|yy)$/i;
const AMOUNT_LABEL = /금액|수량|건수|횟수|액$|객수|인원|시간|분\)/;

/** col = { key, label, noSum?, sum?, footerType?, footerValue? } */
export const isNonSumCol = (col) => {
  if (!col) return true;
  if (col.sum === true || col.footerType || col.footerValue) return false;
  if (col.noSum) return true;
  const label = String(col.label ?? '').replace(/\n/g, ' ');
  const key = String(col.key ?? '');
  if (RATIO_LABEL.test(label) || ID_LABEL.test(label)) return true;
  if (AMOUNT_LABEL.test(label)) return false;
  return RATIO_KEY.test(key) || ID_KEY.test(key);
};

/** PB 계산식 칸: 비율(percent)·나누기(평균·단가)·행 번호(getrow) 는 더하지 않음 */
export const isNonSumExpr = (expr) => /percent\s*\(|\/|getrow\s*\(|rowcount\s*\(|cumulative/i.test(String(expr ?? ''));

export default isNonSumCol;
