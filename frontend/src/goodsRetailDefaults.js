/**
 * goodsRetailDefaults.js – 유통형 상품 기본값 · 공용 선택 옵션
 *
 * 유통형 상품등록 화면(GoodsRetailCret.jsx)과 간편등록 모달(GoodsRetailCretDialog.jsx)이
 * 함께 쓴다. 두 곳이 각자 값을 들고 있으면 반드시 어긋나므로 여기 한 곳에만 둔다.
 *
 * ── 왜 기본값을 한 곳에 모으나 ──
 * goods 테이블은 컬럼이 100개가 넘고, 신규 등록(INSERT)은 그 컬럼을 전부 채운다.
 * 값을 안 넣은 컬럼은 숫자면 0, 문자면 빈 값(NULL)으로 들어가기 때문에
 * 기본값 세트가 조금이라도 어긋나면 "저장은 됐는데 POS에서 안 보이는" 식의
 * 원인 찾기 어려운 문제가 생긴다.
 *
 * ── 왜 goodsSaveUtils.js 에 안 넣었나 ──
 * 그 파일은 외식형(GoodsCret)도 함께 쓰는데, 외식형은 화면표시·태블릿 등
 * 기본값이 달라 별도 세트를 쓴다. 유통형 전용 값이 거기 섞이면 오히려 헷갈린다.
 *
 * 참고: 모바일 유통형 등록은 별도 빌드라 코드를 공유할 수 없다.
 *       mobile-frontend/src/GoodsRetailCretMobile.jsx 의 buildNewItem 과 짝을 맞춰 관리할 것.
 */

/* ── VAT 방식 ── */
export const GD_TAX_ST_OPTIONS = [
  { value: 'V', label: '포함' },
  { value: 'Y', label: '별도' },
  { value: 'F', label: '면세' },
  { value: 'N', label: '미사용' },
];

/* ── 재고관리 유형 ── */
export const STK_ST_OPTIONS = [
  { value: 'N', label: '관리 안함' },
  { value: 'Y', label: '자동 관리' },
  { value: 'M', label: '수동 관리' },
  { value: 'P', label: '대표 관리' },
  { value: 'B', label: 'BOM 관리' },
];

export const STK_ST_TIP =
  '[재고관리 유형] 상품별 재고를 어떻게 추적할지 선택합니다.\n' +
  '**관리 안함** — 재고를 세지 않음.\n' +
  '**자동 관리** — 판매·입고 시 재고가 {#4ade80}자동으로 증감{/} (POS 판매 연동).\n' +
  '**수동 관리** — 자동 증감 없이 생산·폐기·실사를 {#60a5fa}날짜별로 직접 입력·마감{/} (빵집형 일자관리).\n' +
  '**대표 관리** — 여러 상품의 재고를 하나의 {#fbbf24}대표상품으로 묶어{/} 합산 관리.\n' +
  '**BOM 관리** — 완제품 판매 시 레시피(원재료) 단위로 차감.\n' +
  '※ 생산·폐기·이동의 재고 반영은 매장 [재고관리방식]이 켜져 있어야 동작합니다.';

export const STK_ST_TIP_WIDTH = 320;

/* ── 마진율 (%) — 판매단가·매입단가가 모두 있어야 계산 ── */
export function marginRate(uc, cost) {
  const sale = Number(uc) || 0;
  const buy = Number(cost) || 0;
  if (!sale || !buy) return null;
  return (sale - buy) / sale * 100;
}

/**
 * 유통형 신규 상품 1건의 기본값
 *
 * @param {Object} overrides  h_id/s_id/shop_id 등 호출부에서 채울 값
 * @returns {Object} goods 저장에 필요한 기본값이 모두 채워진 행
 *
 * 주의: _uid / _isNew / _dirty 는 넣지 않는다. 그건 화면이 행을 추적하는 값이지
 *       상품 자체의 기본값이 아니다. 호출부에서 붙일 것.
 */
export function buildRetailNewRow(overrides = {}) {
  return {
    flag: 'Y', gd_id: '', gd_nm: '', gd_barcode: '', gd_barcode2: null,
    gdmr_id: '', live_yn: 'Y', sort_no: 0,
    // 단가
    gd_uc: 0, gd_pkg_uc: 0, gd_dlr_uc: 0, gd_cs_uc: 0, gd_prs_uc: 0, gd_pcost: 0,
    gd_uc_st: 'N', gd_tax_st: 'V', gd_tax_per: 10, unit_id: 'EA', stk_st: 'N',
    // 매입·입고 (유통형 기본: 매입 사용) — 매입/입고는 항상 짝으로 움직인다
    gd_prs_yn: 'Y', gd_sorder_yn: 'Y', gd_sorder_uc: 0,
    gd_safety_stk_qty: 0,
    // 판매 기간 — 비워두면 POS가 판매기간을 어떻게 해석할지 보장할 수 없어 장기값을 넣는다
    gd_bsn_fm_dt: '2000-01-01 00:00:00', gd_bsn_to_dt: '2099-12-31 00:00:00',
    tablet_use_yn: 'N',
    // 화면·커팅·팝업
    gd_dp_yn: 'N', gd_dp_spc_yn: 'N', gd_cut_yn: 'N', gd_ea_cut_yn: 'N',  // 유통형은 화면보임 기본 N
    gd_nm_mod_yn: 'N', gd_qty_mod_yn: 'N', gd_uc_mod_yn: 'Y', gd_uc_input_yn: 'N',
    // 할인·사용방식
    gd_dst_yn: 'Y', gd_st: 'N', gd_spl_st: 'N', gd_upp_st: 'N',
    gd_cook_yn: 'N', gd_opt_st: 'N', gd_pgr_yn: 'N',
    // 포인트
    gd_pnt_yn: 'N', gd_pnt: 0, gd_pnt_crg_yn: 'Y', gd_cms_yn: 'N',
    // 요일·시간
    gd_mon_yn: 'Y', gd_tue_yn: 'Y', gd_wed_yn: 'Y', gd_thu_yn: 'Y',
    gd_fri_yn: 'Y', gd_sat_yn: 'Y', gd_sun_yn: 'Y', gd_hday_yn: 'Y',
    gd_bsn_fm_tm: '0000', gd_bsn_to_tm: '2359',
    // 표시·기타
    gd_text_bold_yn: 'Y', gd_kds_yn: 'Y', gd_bsn_yn: 'Y',
    gd_svc_crg_dval: 0, gd_env_crg_dval: 0, gd_env_crg_st: 'N',
    stk_qty: 0, gd_scale_yn: 'N',
    gd_eng_nm: '', gd_chn_nm: '', gd_jpn_nm: '',
    ...overrides,
  };
}
