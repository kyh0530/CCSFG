/**
 * labelFields.js – 라벨에 올릴 수 있는 항목 정의 (공용)
 *
 * LabelPrint(인쇄 탭)와 LabelDesigner(디자인 탭)가 함께 쓴다.
 * 화면 안에 const로 다시 선언하지 말 것.
 *
 * 레이아웃 요소 한 개의 생김새 (LABEL_TEMPLATE.required_fields / optional_fields 에 저장):
 *   {
 *     field  : 'gd_nm',      // 상품 항목 키. 고정 문구는 이 키를 넣지 않는다
 *     text   : '부가세 포함',  // 고정 문구 내용 (field 가 없을 때만)
 *     x, y   : 2, 4,         // mm — 라벨 왼쪽 위 모서리 기준
 *     w, h   : 36, 5,        // mm
 *     size   : 9,            // pt
 *     bold   : true,
 *     align  : 'center',     // left | center | right
 *     render : 'text',       // text | barcode
 *     format : 'money',      // text | money | date
 *     prefix : '원산지: ',
 *     suffix : '원',
 *     lines  : 2,            // 최대 줄 수 (넘치면 말줄임)
 *   }
 */

/** CSS 1mm 가 화면에서 차지하는 픽셀 (브라우저 고정값 96dpi) */
export const PX_PER_MM = 96 / 25.4;

/** 항목 표시 이름 (인쇄 탭 체크박스·디자인 탭 팔레트 공용) */
export const FIELD_LABELS = {
  gd_nm:          '상품명',
  gd_prt_nm:      '출력용 상품명',
  gd_barcode:     '바코드',
  gd_uc:          '판매가',
  gd_origin_nm:   '원산지',
  gd_unit_std_nm: '규격',
  gd_id:          '상품코드',
  shop_nm:        '매장명',
  mfr_date:       '제조일',
  exp_date:       '유통기한',
};

/** 상품 정보가 아니라 인쇄할 때 사용자가 직접 넣는 값 (extraData 로 전달) */
export const USER_INPUT_FIELDS = new Set(['mfr_date', 'exp_date']);

/** 요소 기본값 — 이 값과 같은 항목은 저장할 때 빼서 용량을 아낀다 */
export const EL_DEFAULTS = {
  x: 0, y: 0, w: 20, h: 5,
  size: 8, bold: false, align: 'left',
  render: 'text', format: 'text',
  prefix: '', suffix: '', lines: 1,
  bcText: true,          // 바코드 아래 숫자도 함께 인쇄할지
};

/**
 * 팔레트에서 새로 추가할 때 쓰는 항목별 기본 모양.
 * 여기 없는 키는 EL_DEFAULTS 를 따른다.
 */
export const FIELD_PRESETS = {
  gd_nm:          { w: 36, h: 5, size: 9,  bold: true, align: 'center', lines: 2 },
  gd_prt_nm:      { w: 36, h: 5, size: 9,  bold: true, align: 'center', lines: 2 },
  gd_barcode:     { w: 30, h: 8, render: 'barcode' },
  gd_uc:          { w: 36, h: 6, size: 13, bold: true, align: 'center', format: 'money', suffix: '원' },
  gd_origin_nm:   { w: 24, h: 3, size: 6, prefix: '원산지: ' },
  gd_unit_std_nm: { w: 20, h: 3, size: 6 },
  gd_id:          { w: 16, h: 3, size: 6 },
  shop_nm:        { w: 18, h: 3, size: 6, align: 'right' },
  mfr_date:       { w: 20, h: 3, size: 6, format: 'date', prefix: '제조 ' },
  exp_date:       { w: 20, h: 3, size: 6, format: 'date', prefix: '유통 ' },
};

/** 팔레트에 보여줄 순서 */
export const PALETTE_FIELDS = [
  'gd_nm', 'gd_prt_nm', 'gd_barcode', 'gd_uc',
  'gd_origin_nm', 'gd_unit_std_nm', 'gd_id', 'shop_nm',
  'mfr_date', 'exp_date',
];

/** 배열에서 항목 키만 뽑기 (예전 문자열 형태 / 객체 형태 둘 다 처리) */
export const fieldKeysOf = (arr) => {
  if (!Array.isArray(arr)) return [];
  return arr.map(f => (typeof f === 'string' ? f : f?.field)).filter(Boolean);
};

/** 고정 문구 요소인지 (field 없이 text 만 있는 요소) */
export const isStaticText = (el) => !!el && typeof el === 'object' && !el.field;

/** 요소 표시 이름 (속성 패널·목록용) */
export const elementLabel = (el) => {
  if (!el) return '';
  if (isStaticText(el)) return '고정 문구';
  return FIELD_LABELS[el.field] || el.field;
};

/** 팔레트에서 새 요소 만들기 */
export const makeElement = (field, pos = {}) => ({
  ...EL_DEFAULTS,
  ...(FIELD_PRESETS[field] || {}),
  ...(field ? { field } : { text: '문구를 입력하세요', w: 24, h: 4, size: 7 }),
  ...pos,
});

/**
 * 저장용으로 줄이기 — 기본값과 같은 항목은 빼고, 숫자는 소수점 1자리까지만.
 * NVARCHAR(2000) 두 칸에 나눠 담아야 해서 최대한 짧게 만든다.
 */
export const compactElement = (el) => {
  const out = {};
  if (el.field) out.field = el.field;
  else out.text = String(el.text ?? '');

  for (const key of Object.keys(EL_DEFAULTS)) {
    const v = el[key];
    if (v === undefined || v === null || v === '') continue;
    if (v === EL_DEFAULTS[key]) continue;
    out[key] = typeof v === 'number' ? Math.round(v * 10) / 10 : v;
  }
  return out;
};

/** 저장했을 때 차지할 글자 수 (용량 게이지용) */
export const serializedLength = (list) =>
  JSON.stringify((list || []).map(compactElement)).length;

/** LABEL_TEMPLATE.required_fields / optional_fields 한 칸의 최대 글자 수 */
export const MAX_FIELDS_LEN = 2000;
