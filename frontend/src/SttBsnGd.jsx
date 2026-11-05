import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import ClearableInput from './ClearableInput';
import { PbGrid } from './pbdw/PbReport';

const MENU_ID = 'stt_bsn_gd';

/* ─── 탭 목록 ─── */
// PB w_stt_bsn_gd 탭 순서 (2026-10-26 '상품 ABC 분석'·'일자별 분류 분석' 추가, 웹 전용 '세트상품 분석'은 맨 끝)
const TABS = [
  { key: 'tab1', label: '상품 분석' },
  { key: 'tab2', label: '상품 분류 분석' },
  { key: 'abc', label: '상품 ABC 분석' },
  { key: 'tab3', label: '상품 시간대 분석' },
  { key: 'tab4', label: '매장별 전체 상품' },
  { key: 'cross', label: '일자별 분류 분석' },
  { key: 'tab5', label: '세트상품 분석' },
];
const DW_ABC = 'd_stt_bsn_gd_abc_tp1';
// PB d_stt_bsn_gd·_shop 의 상품 정보 칸 (2026-10-26)
const GOODS_INFO_COLS = [
  { key: 'goods_gd_kr_nm',         label: '대표상품명', width: 120 },
  { key: 'goods_gd_unit_nm',       label: '그룹상품명', width: 120 },
  { key: 'goods_gd_keep_desc',     label: '분류1',      width: 90 },
  { key: 'goods_gd_origin_nm',     label: '분류2',      width: 90 },
  { key: 'goods_gd_region_nm',     label: '분류3',      width: 90 },
  { key: 'goods_gd_region_dtl_nm', label: '분류4',      width: 90 },
];


/* ═══════════════════════════════════════════════ */
/*  그루핑 유틸: 그룹별 소계행 삽입                     */
/* ═══════════════════════════════════════════════ */
const NUM_COLS_TAB1 = [
  'sbg_odr_num','sbg_ccl_num','sbg_real_qty','cal_sbg_real_amt',
  'sbg_apl_vos_amt','sbg_apl_tax_amt','cal_dst_amt','sbg_amt','sbg_ccl_amt',
  'sbg_gd_dst_amt','sbg_shop_amt','sbg_pkg_amt','sbg_shop_qty','sbg_pkg_qty',
  'sbg_crt_amt','sbg_cash_amt','sbg_rtn_qty','sbg_rtn_amt','sbg_bgg_qty','sbg_bgg_amt',
];

const NUM_COLS_TAB2 = [
  'sbg_odr_num','sbg_ccl_num','sbg_real_qty','cal_real_amt',
  'sbg_apl_vos_amt','sbg_apl_tax_amt','sbg_amt','sbg_ccl_amt',
];

/**
 * 데이터를 groupKey 기준으로 그루핑하고, 각 그룹 끝에 소계행 삽입
 * @param {Array} data - 원본 데이터 (이미 그룹키 순 정렬됨)
 * @param {string} groupKey - 그루핑 기준 필드명
 * @param {string} labelKey - 소계행에 표시할 필드명 (예: gd_nm)
 * @param {Array} numericKeys - 합산할 숫자 컬럼 목록
 */
function insertGroupSubtotals(data, groupKey, labelKey, numericKeys) {
  if (!data || data.length === 0) return data;

  const result = [];
  let prevGroup = null;
  let groupRows = [];

  const flushGroup = () => {
    if (groupRows.length === 0) return;
    // 데이터 행 추가
    result.push(...groupRows);
    // 소계행 생성
    const sub = { _isSubtotal: true };
    sub[labelKey] = `[ ${prevGroup || '미분류'} ] 소계`;
    numericKeys.forEach((k) => {
      sub[k] = groupRows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
    });
    // % 컬럼은 소계행에서 빈값
    sub.real_amt_per = '';
    sub.real_qty_per = '';
    result.push(sub);
    groupRows = [];
  };

  data.forEach((row) => {
    const gv = row[groupKey] || '';
    if (prevGroup !== null && gv !== prevGroup) {
      flushGroup();
    }
    prevGroup = gv;
    groupRows.push(row);
  });
  flushGroup();

  return result;
}

/**
 * 세트상품처럼 상품 1건에 하위상품이 여러 행으로 붙는 데이터에서,
 * 같은 그룹키(gd_id)가 연속될 때 상품 단위 합계 컬럼은 첫 행에만 남기고
 * 이후 행은 비워 합계(Footer) 중복 합산을 방지한다.
 * @param {Array} data - groupKey 기준으로 이미 정렬된 데이터
 * @param {string} groupKey - 그루핑 기준 필드명 (예: gd_id)
 * @param {Array} blankKeys - 첫 행 이후 비울 컬럼 목록 (상품 단위 합계 컬럼)
 */
function blankRepeatedGroupValues(data, groupKey, blankKeys) {
  if (!data || data.length === 0) return data;
  let prevKey;
  let first = true;
  return data.map((row) => {
    const gv = row[groupKey];
    if (!first && gv === prevKey) {
      const blanked = { ...row };
      blankKeys.forEach((k) => { blanked[k] = ''; });
      return blanked;
    }
    first = false;
    prevKey = gv;
    return row;
  });
}


/* ═══════════════════════════════════════════════ */
/*  컬럼 정의                                        */
/* ═══════════════════════════════════════════════ */
const fmtPct2 = v => v != null && v !== '' ? Number(v).toFixed(2) : '';

/* ─── 탭1: 상품 분석 ─── */
const COLS_TAB1 = [
  { key: 'gdmr_nm',         label: '분류명',       width: 120 },
  { key: 'gd_id',           label: 'ID',          width: 80,  align: 'center' },
  { key: 'gd_nm',           label: '상품명',       width: 180 },
  { key: 'sbg_odr_num',     label: '주문 건수',    width: 90,  type: 'num' },
  { key: 'sbg_ccl_num',     label: '취소 건수',    width: 90,  type: 'num' },
  { key: 'cal_real_uc',     label: '실 단가',      width: 100, type: 'num' },
  { key: 'sbg_real_qty',    label: '판매 수량',    width: 90,  type: 'num' },
  { key: 'real_qty_per',    label: '수량%',        width: 70,  type: 'num', format: fmtPct2 },
  { key: 'cal_sbg_real_amt',label: '매출 금액',    width: 120, type: 'num' },
  { key: 'real_amt_per',    label: '매출%',        width: 70,  type: 'num', format: fmtPct2 },
  { key: 'sbg_apl_vos_amt', label: '공급가액',     width: 110, type: 'num' },
  { key: 'sbg_apl_tax_amt', label: '부가세액',     width: 110, type: 'num' },
  { key: 'cal_dst_amt',     label: '할인금액',     width: 110, type: 'num' },
  { key: 'sbg_amt',         label: '총 금액',      width: 110, type: 'num' },
  { key: 'sbg_ccl_amt',     label: '취소 금액',    width: 100, type: 'num' },
  { key: 'sbg_gd_dst_amt',  label: '단품 할인',    width: 100, type: 'num' },
  { key: 'sbg_shop_amt',    label: '매장 매출',    width: 110, type: 'num' },
  { key: 'sbg_pkg_amt',     label: '포장 매출',    width: 100, type: 'num' },
  { key: 'sbg_shop_qty',    label: '매장 수량',    width: 90,  type: 'num' },
  { key: 'sbg_pkg_qty',     label: '포장 수량',    width: 90,  type: 'num' },
  { key: 'sbg_crt_amt',     label: '카드금액',     width: 110, type: 'num' },
  { key: 'sbg_cash_amt',    label: '현금금액',     width: 110, type: 'num' },
  { key: 'sbg_rtn_qty',     label: '반품수량',     width: 90,  type: 'num' },
  { key: 'sbg_rtn_amt',     label: '반품금액',     width: 100, type: 'num' },
  { key: 'sbg_bgg_qty',     label: '세트수량',     width: 90,  type: 'num' },
  { key: 'sbg_bgg_amt',     label: '세트추가금액', width: 110, type: 'num' },
  { key: 'gd_barcode',      label: '바코드',       width: 130 },
  ...GOODS_INFO_COLS,
];

/* ─── 탭2: 분류 공통 컬럼 (소분류/중분류/대분류) ─── */
const makeCols_tab2 = (nameKey, nameLabel, idKey) => [
  ...(idKey ? [{ key: idKey, label: 'ID', width: 80, align: 'center' }] : []),   // PB d_stt_bsn_gdh·gdmj 첫 칸 (2026-10-26)
  { key: nameKey,            label: nameLabel,    width: 180 },
  { key: 'sbg_odr_num',     label: '주문건',      width: 80,  type: 'num' },
  { key: 'sbg_ccl_num',     label: '취소건',      width: 80,  type: 'num' },
  { key: 'cal_real_uc',     label: '실 단가',     width: 100, type: 'num' },
  { key: 'sbg_real_qty',    label: '판매 수량',   width: 90,  type: 'num' },
  { key: 'real_qty_per',    label: '%',           width: 65,  type: 'num', format: fmtPct2 },
  { key: 'cal_real_amt',    label: '매출 금액',   width: 120, type: 'num' },
  { key: 'real_amt_per',    label: '%',           width: 65,  type: 'num', format: fmtPct2 },
  { key: 'sbg_apl_vos_amt', label: '공급가액',    width: 110, type: 'num' },
  { key: 'sbg_apl_tax_amt', label: '부가세액',    width: 110, type: 'num' },
  { key: 'sbg_amt',         label: '총 금액',     width: 110, type: 'num' },
  { key: 'sbg_ccl_amt',     label: '취소 금액',   width: 100, type: 'num' },
];

/* 탭2: 소분류 (중분류 그루핑용 — gdmj_nm 컬럼 추가) */
const COLS_TAB2_GDMR = [
  { key: 'gdmj_nm',         label: '중분류',      width: 120 },
  { key: 'gdmr_nm',         label: '소분류',      width: 160 },
  { key: 'sbg_odr_num',     label: '주문건',      width: 80,  type: 'num' },
  { key: 'sbg_ccl_num',     label: '취소건',      width: 80,  type: 'num' },
  { key: 'cal_real_uc',     label: '실 단가',     width: 100, type: 'num' },
  { key: 'sbg_real_qty',    label: '판매 수량',   width: 90,  type: 'num' },
  { key: 'real_qty_per',    label: '%',           width: 65,  type: 'num', format: fmtPct2 },
  { key: 'cal_real_amt',    label: '매출 금액',   width: 120, type: 'num' },
  { key: 'real_amt_per',    label: '%',           width: 65,  type: 'num', format: fmtPct2 },
  { key: 'sbg_apl_vos_amt', label: '공급가액',    width: 110, type: 'num' },
  { key: 'sbg_apl_tax_amt', label: '부가세액',    width: 110, type: 'num' },
  { key: 'sbg_amt',         label: '총 금액',     width: 110, type: 'num' },
  { key: 'sbg_ccl_amt',     label: '취소 금액',   width: 100, type: 'num' },
];

/* 탭2: 매장별 분석 컬럼 */
const COLS_TAB2_SHOP = [
  { key: 'shop_shop_nm',    label: '매장명',       width: 140 },
  { key: 'gdh_nm',          label: '대분류',       width: 120 },
  { key: 'gdmj_nm',         label: '중분류',       width: 120 },
  { key: 'sbg_odr_num',     label: '주문 건수',    width: 90,  type: 'num' },
  { key: 'sbg_ccl_num',     label: '취소 건수',    width: 90,  type: 'num' },
  { key: 'cal_real_uc',     label: '실 단가',      width: 100, type: 'num' },
  { key: 'sbg_real_qty',    label: '판매 수량',    width: 90,  type: 'num' },
  { key: 'real_qty_per',    label: '%',            width: 65,  type: 'num', format: fmtPct2 },
  { key: 'cal_real_amt',    label: '매출 금액',    width: 120, type: 'num' },
  { key: 'real_amt_per',    label: '%',            width: 65,  type: 'num', format: fmtPct2 },
  { key: 'sbg_apl_vos_amt', label: '공급가액',     width: 110, type: 'num' },
  { key: 'sbg_apl_tax_amt', label: '부가세액',     width: 110, type: 'num' },
  { key: 'sbg_amt',         label: '총 금액',      width: 110, type: 'num' },
  { key: 'sbg_ccl_amt',     label: '취소 금액',    width: 100, type: 'num' },
];

/* ─── 탭3: 시간대 분석 컬럼 ─── */
const COLS_TAB3 = [
  { key: 'tm',              label: '시간대',       width: 60,  align: 'center' },
  { key: 'gd_nm',           label: '상품명',       width: 180 },
  { key: 'bg_uc',           label: '단가',         width: 90,  type: 'num' },
  { key: 'bg_qty',          label: '수량',         width: 80,  type: 'num' },
  { key: 'bg_amt',          label: '합계',         width: 100, type: 'num' },
  { key: 'cal_real_amt',    label: '매출 금액',    width: 110, type: 'num' },
  { key: 'real_amt_per',    label: '%',            width: 65,  type: 'num', format: fmtPct2 },
  { key: 'bg_gd_dst_amt',   label: '상품 할인',    width: 90,  type: 'num' },
  { key: 'bg_dst_amt',      label: '주문 할인',    width: 90,  type: 'num' },
  { key: 'gd_id',           label: '상품 ID',      width: 90,  align: 'center' },
  { key: 'gd_ref_id',       label: '참조 ID',      width: 100, align: 'center' },
];

/* ─── 탭4: 매장별 상품 컬럼 ─── */
const COLS_TAB4_SHOP = [
  { key: 'shop_shop_nm',    label: '매장명',       width: 140 },
  { key: 'gd_nm',           label: '상품명',       width: 180 },
  { key: 'sbg_odr_num',     label: '주문 건수',    width: 90,  type: 'num' },
  { key: 'sbg_ccl_num',     label: '취소 건수',    width: 90,  type: 'num' },
  { key: 'cal_real_uc',     label: '실 단가',      width: 100, type: 'num' },
  { key: 'sbg_real_qty',    label: '판매 수량',    width: 90,  type: 'num' },
  { key: 'real_qty_per',    label: '%',            width: 65,  type: 'num', format: fmtPct2 },
  { key: 'cal_real_amt',    label: '매출 금액',    width: 120, type: 'num' },
  { key: 'real_amt_per',    label: '%',            width: 65,  type: 'num', format: fmtPct2 },
  { key: 'sbg_apl_vos_amt', label: '공급가액',     width: 110, type: 'num' },
  { key: 'sbg_apl_tax_amt', label: '부가세액',     width: 110, type: 'num' },
  { key: 'sbg_amt',         label: '총 금액',      width: 110, type: 'num' },
  { key: 'sbg_ccl_amt',     label: '취소 금액',    width: 100, type: 'num' },
  { key: 'sbg_gd_dst_amt',  label: '단품 할인',    width: 100, type: 'num' },
  { key: 'sbg_dst_amt',     label: '주문 할인',    width: 100, type: 'num' },
  { key: 'sbg_shop_qty',    label: '매장 수량',    width: 90,  type: 'num' },
  { key: 'sbg_shop_amt',    label: '매장 매출',    width: 110, type: 'num' },
  { key: 'sbg_pkg_qty',     label: '포장 수량',    width: 90,  type: 'num' },
  { key: 'sbg_pkg_amt',     label: '포장 매출',    width: 100, type: 'num' },
  { key: 'sbg_dlr_qty',     label: '배달 수량',    width: 90,  type: 'num' },
  { key: 'sbg_dlr_amt',     label: '배달 금액',    width: 110, type: 'num' },
  { key: 'sbg_rtn_qty',     label: '반품수량',     width: 90,  type: 'num' },
  { key: 'sbg_rtn_amt',     label: '반품금액',     width: 100, type: 'num' },
  { key: 'gdmr_nm',         label: '분류명',       width: 120 },
  { key: 'gd_id',           label: '상품ID',       width: 80,  align: 'center' },
  { key: 'gdmr_id',         label: '분류ID',       width: 80,  align: 'center' },
  ...GOODS_INFO_COLS,
];

/* 탭4 일자별 (bsn_dt 추가) */
const COLS_TAB4_DAY = [
  { key: 'bsn_dt',          label: '일자',         width: 100, align: 'center',
    format: (v) => v ? String(v).substring(0, 10) : '' },
  ...COLS_TAB4_SHOP,
];

/* ─── 탭5: 세트상품 분석 (★ 분류명/ID 추가) ─── */
const COLS_TAB5 = [
  { key: 'gdmr_nm',         label: '분류명',       width: 120 },
  { key: 'gd_id',           label: 'ID',           width: 80,  align: 'center' },
  { key: 'gd_nm',           label: '상품명',       width: 180 },
  { key: 'gd_uc',           label: '실 단가',      width: 90,  type: 'num' },
  { key: 'sbg_real_qty',    label: '판매 수량',    width: 90,  type: 'num' },
  { key: 'cal_sbg_real_amt',label: '매출 금액',    width: 120, type: 'num' },
  { key: 'gds_id',          label: '하위ID',       width: 80,  align: 'center' },
  { key: 'bgg_qty',         label: '수량',         width: 80,  type: 'num' },
  { key: 'bgg_uc',          label: '금액',         width: 90,  type: 'num' },
  { key: 'gds_nm',          label: '하위상품',     width: 150 },
];


/* ═══════════════════════════════════════════════ */
/*  계산 필드 유틸                                     */
/* ═══════════════════════════════════════════════ */
function addComputedFields(data, realAmtKey = 'cal_sbg_real_amt', realQtyKey = 'sbg_real_qty') {
  const totalAmt = data.reduce((s, r) => s + (Number(r[realAmtKey]) || 0), 0);
  const totalQty = data.reduce((s, r) => s + (Number(r[realQtyKey]) || 0), 0);
  return data.map((r) => {
    const amt = Number(r[realAmtKey]) || 0;
    const qty = Number(r[realQtyKey]) || 0;
    return {
      ...r,
      cal_real_uc: qty !== 0 ? Math.round(amt / qty) : 0,
      real_amt_per: totalAmt !== 0 ? ((amt / totalAmt) * 100).toFixed(2) : '0.00',
      real_qty_per: totalQty !== 0 ? ((qty / totalQty) * 100).toFixed(2) : '0.00',
      cal_dst_amt: (Number(r.sbg_gd_dst_amt) || 0) + (Number(r.sbg_dst_amt) || 0),
    };
  });
}

function addComputedClass(data) {
  const totalAmt = data.reduce((s, r) => s + (Number(r.cal_real_amt) || 0), 0);
  const totalQty = data.reduce((s, r) => s + (Number(r.sbg_real_qty) || 0), 0);
  return data.map((r) => {
    const amt = Number(r.cal_real_amt) || 0;
    const qty = Number(r.sbg_real_qty) || 0;
    return {
      ...r,
      cal_real_uc: qty !== 0 ? Math.round(amt / qty) : 0,
      real_amt_per: totalAmt !== 0 ? ((amt / totalAmt) * 100).toFixed(2) : '0.00',
      real_qty_per: totalQty !== 0 ? ((qty / totalQty) * 100).toFixed(2) : '0.00',
    };
  });
}

function addComputedTm(data) {
  const totalAmt = data.reduce((s, r) =>
    s + ((Number(r.bg_real_amt) || 0) - (Number(r.bg_dst_amt) || 0)), 0);
  return data.map((r) => {
    const amt = (Number(r.bg_real_amt) || 0) - (Number(r.bg_dst_amt) || 0);
    return {
      ...r,
      cal_real_amt: amt,
      real_amt_per: totalAmt !== 0 ? ((amt / totalAmt) * 100).toFixed(2) : '0.00',
    };
  });
}


/* ═══════════════════════════════════════════════ */
/*  메인 컴포넌트                                      */
/* ═══════════════════════════════════════════════ */
const SttBsnGd = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  /* ── 공통 state ── */
  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [activeTab, setActiveTab] = useState(0);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* ── 분류 드롭다운 state (★ 이슈1 수정) ── */
  const [gdClass, setGdClass] = useState({ gdh_id: '', gdmj_id: '', gdmr_id: '' });
  const [higherList, setHigherList] = useState([]);
  const [majorList, setMajorList]   = useState([]);
  const [minorList, setMinorList]   = useState([]);

  /* ── 탭1 state ── */
  const [tab1Data, setTab1Data] = useState([]);
  const [tab1ZeroExcl, setTab1ZeroExcl] = useState(true);
  const [tab1ClassExcl, setTab1ClassExcl] = useState(false);

  /* ── 탭2 state ── */
  const [tab2Data, setTab2Data] = useState([]);
  const [tab2View, setTab2View] = useState('gdmr');

  /* ── 탭3 state ── */
  const [tab3Data, setTab3Data] = useState([]);
  const [tab3GdNm, setTab3GdNm] = useState('');
  const [tab3Tm, setTab3Tm]     = useState('');

  /* ── 탭4 state ── */
  const [tab4Data, setTab4Data] = useState([]);
  const [tab4View, setTab4View] = useState('shop');
  const [tab4GdNm, setTab4GdNm] = useState('');
  const [tab4GdId, setTab4GdId] = useState('');

  /* ── 탭5 state ── */
  const [tab5Data, setTab5Data] = useState([]);

  /* ── PB '상품 ABC 분석' (A·B 그룹 기준 %, PB 기본 70·90) · '일자별 분류 분석'(일자별·합계) ── */
  const [abcA, setAbcA] = useState('70');
  const [abcB, setAbcB] = useState('90');
  const [abcData, setAbcData] = useState(null);
  const [abcSpec, setAbcSpec] = useState(null);
  const [crossKind, setCrossKind] = useState('day');
  const [crossData, setCrossData] = useState({ cats: [], rows: [] });
  const tabKey = TABS[activeTab]?.key;
  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DW_ABC }).then((d) => d && setAbcSpec(d[DW_ABC])).catch(() => {});
  }, []);
  const crossCols = useMemo(() => [
    { key: 'shop_nm', label: '매장명', width: 140 },
    ...(crossKind === 'day' ? [{ key: 'bsn_dt', label: '일자', width: 95, align: 'center' }] : []),
    ...crossData.cats.map((c) => ({ key: c.key, label: c.nm || '(분류 없음)', width: 100, type: 'num' })),
    { key: '_total', label: '합계', width: 120, type: 'num' },
  ], [crossKind, crossData.cats]);

  /* ── 조회 시점의 분류 스냅샷 (PB ue_filter용) ──
     상단 드롭다운(gdClass)은 실시간 값이므로, 조회 직후 값을 따로 보관해
     결과 프론트 필터에 사용한다. (드롭다운만 바꾸고 재조회 안 한 경우의 오필터 방지) */
  const [appliedClass, setAppliedClass] = useState({ gdh_id: '', gdmj_id: '', gdmr_id: '' });


  /* ═══════════════════════════════════════════════ */
  /*  분류 드롭다운 캐스케이드 (apiFetchRaw + 개별 AbortController) */
  /* ═══════════════════════════════════════════════ */
  // 분류 드롭다운: 멀티선택(콤마) 또는 ALL이면 브랜드 전체('ALL') 기준으로 로드(분류 합집합).
  // goods-higher/major/minor 엔드포인트는 shop_id 단일 매칭이라 콤마 문자열을 넣으면 0건이 되므로 'ALL'로.
  const shopIdForClass = (!filters.shop_id || filters.shop_id === 'ALL' || String(filters.shop_id).includes(','))
    ? 'ALL' : filters.shop_id;
  const classCtrlRef = useRef({ higher: null, major: null, minor: null });

  /* 대분류 로드: 브랜드 변경 시 */
  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return;
    classCtrlRef.current.higher?.abort();
    const ctrl = new AbortController();
    classCtrlRef.current.higher = ctrl;
    apiFetchRaw('/api/stt_bsn_gd/goods-higher', { h_id: filters.h_id, s_id: filters.s_id, shop_id: shopIdForClass }, { signal: ctrl.signal })
      .then((data) => setHigherList(data || []))
      .catch(() => { if (!ctrl.signal.aborted) setHigherList([]); });
    setGdClass({ gdh_id: '', gdmj_id: '', gdmr_id: '' });
    setMajorList([]);
    setMinorList([]);
    return () => ctrl.abort();
  }, [filters.h_id, filters.s_id, shopIdForClass]);

  /* 중분류 로드: 대분류 변경 시 */
  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return;
    classCtrlRef.current.major?.abort();
    const ctrl = new AbortController();
    classCtrlRef.current.major = ctrl;
    apiFetchRaw('/api/stt_bsn_gd/goods-major', { h_id: filters.h_id, s_id: filters.s_id, shop_id: shopIdForClass, gdh_id: gdClass.gdh_id }, { signal: ctrl.signal })
      .then((data) => setMajorList(data || []))
      .catch(() => { if (!ctrl.signal.aborted) setMajorList([]); });
    setGdClass((p) => ({ ...p, gdmj_id: '', gdmr_id: '' }));
    setMinorList([]);
    return () => ctrl.abort();
  }, [filters.h_id, filters.s_id, shopIdForClass, gdClass.gdh_id]);

  /* 소분류 로드: 중분류 변경 시 */
  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return;
    classCtrlRef.current.minor?.abort();
    const ctrl = new AbortController();
    classCtrlRef.current.minor = ctrl;
    apiFetchRaw('/api/stt_bsn_gd/goods-minor', { h_id: filters.h_id, s_id: filters.s_id, shop_id: shopIdForClass, gdmj_id: gdClass.gdmj_id }, { signal: ctrl.signal })
      .then((data) => setMinorList(data || []))
      .catch(() => { if (!ctrl.signal.aborted) setMinorList([]); });
    setGdClass((p) => ({ ...p, gdmr_id: '' }));
    return () => ctrl.abort();
  }, [filters.h_id, filters.s_id, shopIdForClass, gdClass.gdmj_id]);


  /* ═══════════════════════════════════════════════ */
  /*  컬럼 선택                                        */
  /* ═══════════════════════════════════════════════ */
  const tab2Columns = useMemo(() => {
    if (tab2View === 'gdmr')      return COLS_TAB2_GDMR;   // ★ 소분류: 중분류 컬럼 포함
    if (tab2View === 'gdmj')      return makeCols_tab2('gdmj_nm', '중분류 명칭', 'gdmj_id');
    if (tab2View === 'gdh')       return makeCols_tab2('gdh_nm', '대분류 명칭', 'gdh_id');
    if (tab2View === 'gdmr_shop') return COLS_TAB2_SHOP;
    return COLS_TAB2_GDMR;
  }, [tab2View]);

  const tab4Columns = useMemo(() => {
    return tab4View === 'shop_day' ? COLS_TAB4_DAY : COLS_TAB4_SHOP;
  }, [tab4View]);


  /* ═══════════════════════════════════════════════ */
  /*  탭1 프론트 필터 + 그루핑 (★ 이슈2)              */
  /* ═══════════════════════════════════════════════ */
  const tab1Filtered = useMemo(() => {
    let d = tab1Data;

    /* ★ PB ue_filter() 반영: 상단 분류(대/중/소) 선택 필터
       - RETRIEVE SQL은 LEFT JOIN(ON절 분류조건)이라 선택 분류 밖 상품도
         gd_nm='미등록 상품'(gdmr_id='')으로 함께 내려온다. PB는 조회 후
         DataWindow SetFilter로 이 미등록 행을 걸러냈으나, 변환 시 누락됨.
       - 기본: 선택 분류만 표시 (gdX_id = 선택값, 여러 레벨 선택 시 AND)
       - '선택 분류 제외' 체크(=PB cbx_2): 선택 분류 제외 (gdX_id <> 선택값) */
    const { gdh_id, gdmj_id, gdmr_id } = appliedClass;
    if (gdh_id || gdmj_id || gdmr_id) {
      const eq = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();
      d = d.filter((r) => {
        const mr = gdmr_id ? eq(r.gdmr_id, gdmr_id) : null;
        const mj = gdmj_id ? eq(r.gdmj_id, gdmj_id) : null;
        const mh = gdh_id  ? eq(r.gdh_id,  gdh_id)  : null;
        if (tab1ClassExcl) {  // 선택 분류 제외: 선택 레벨 모두와 불일치해야 유지
          return (mr === null || !mr) && (mj === null || !mj) && (mh === null || !mh);
        }
        // 선택 분류만: 선택 레벨 모두와 일치해야 유지
        return (mr === null || mr) && (mj === null || mj) && (mh === null || mh);
      });
    }

    if (tab1ZeroExcl) {
      d = d.filter((r) => Number(r.cal_sbg_real_amt) !== 0);
    }
    // 필터 후 %를 재계산 (필터로 행이 줄면 합계가 100%가 되도록)
    if (d.length && d.length !== tab1Data.length) {
      const totalAmt = d.reduce((s, r) => s + (Number(r.cal_sbg_real_amt) || 0), 0);
      const totalQty = d.reduce((s, r) => s + (Number(r.sbg_real_qty) || 0), 0);
      d = d.map(r => ({
        ...r,
        real_amt_per: totalAmt !== 0 ? ((Number(r.cal_sbg_real_amt) || 0) / totalAmt * 100).toFixed(2) : '0.00',
        real_qty_per: totalQty !== 0 ? ((Number(r.sbg_real_qty) || 0) / totalQty * 100).toFixed(2) : '0.00',
      }));
    }
    // ★ gdmr_nm 기준 그루핑 + 소계행 삽입
    return insertGroupSubtotals(d, 'gdmr_nm', 'gd_nm', NUM_COLS_TAB1);
  }, [tab1Data, tab1ZeroExcl, tab1ClassExcl, appliedClass]);


  /* ═══════════════════════════════════════════════ */
  /*  탭2 소분류뷰 그루핑 (★ 이슈3)                    */
  /* ═══════════════════════════════════════════════ */
  const tab2Processed = useMemo(() => {
    if (tab2View === 'gdmr') {
      // 소분류 뷰: 중분류(gdmj_nm) 그루핑 + 소계
      return insertGroupSubtotals(tab2Data, 'gdmj_nm', 'gdmr_nm', NUM_COLS_TAB2);
    }
    return tab2Data;
  }, [tab2Data, tab2View]);


  /* ─── 탭3 프론트 필터 ─── */
  const tab3Filtered = useMemo(() => {
    let d = tab3Data;
    if (tab3GdNm.trim()) {
      const kw = tab3GdNm.trim().toUpperCase();
      d = d.filter((r) => (r.gd_nm || '').toUpperCase().includes(kw));
    }
    if (tab3Tm.trim()) {
      d = d.filter((r) => r.tm === tab3Tm.trim());
    }
    return d;
  }, [tab3Data, tab3GdNm, tab3Tm]);

  /* ─── 탭4 프론트 필터 (콤마 복수 검색) ─── */
  const tab4Filtered = useMemo(() => {
    let d = tab4Data;
    if (tab4GdId.trim()) {
      d = d.filter((r) => (r.gd_id || '').toUpperCase().trim() === tab4GdId.trim().toUpperCase());
    }
    if (tab4GdNm.trim()) {
      const keywords = tab4GdNm.split(',').map((k) => k.trim().toUpperCase()).filter(Boolean);
      if (keywords.length > 0) {
        d = d.filter((r) => {
          const nm = (r.gd_nm || '').toUpperCase().trim();
          return keywords.some((kw) => nm.includes(kw));
        });
      }
    }
    return d;
  }, [tab4Data, tab4GdNm, tab4GdId]);

  /* ─── 탭5 프론트 분류 필터 (PB ue_filter, 포함 전용) ─── */
  const tab5Filtered = useMemo(() => {
    const { gdh_id, gdmj_id, gdmr_id } = appliedClass;
    const eq = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();
    const filtered = (gdh_id || gdmj_id || gdmr_id)
      ? tab5Data.filter((r) =>
          (!gdmr_id || eq(r.gdmr_id, gdmr_id)) &&
          (!gdmj_id || eq(r.gdmj_id, gdmj_id)) &&
          (!gdh_id  || eq(r.gdh_id,  gdh_id)))
      : tab5Data;
    // 하위상품 행마다 상품 단위 합계(실단가/판매수량/매출금액)가 반복 표시되어
    // 합계(Footer)가 하위상품 개수만큼 부풀려지는 문제 방지 → 첫 행에만 남기고 나머지는 비움
    return blankRepeatedGroupValues(filtered, 'gd_id', ['gd_uc', 'sbg_real_qty', 'cal_sbg_real_amt']);
  }, [tab5Data, appliedClass]);


  /* ═══════════════════════════════════════════════ */
  /*  조회 함수                                        */
  /* ═══════════════════════════════════════════════ */
  const doSearch = useCallback(async () => {
    const base = {
      h_id: filters.h_id,
      s_id: filters.s_id,
      shop_id: filters.shop_id,
      fm_dt: dates.fromDate,
      to_dt: dates.toDate,
    };
    const classParams = {
      gdh_id: gdClass.gdh_id,
      gdmj_id: gdClass.gdmj_id,
      gdmr_id: gdClass.gdmr_id,
    };

    setLoading(true);
    setSearched(true);
    setAppliedClass(classParams);   // ★ 조회 시점 분류 스냅샷 (프론트 필터용)
    try {
      if (tabKey === 'tab1') {
        // ★ 분류 필터는 프론트(tab1Filtered)에서 처리 → 서버엔 분류 미전달.
        //   서버로 분류를 넘기면 LEFT JOIN ON절이 선택 분류 밖 상품명을 NULL('미등록')로
        //   잘라 내려서 '선택 분류 제외' 모드에서 실제 상품명이 사라짐. 미전달 시 goods가
        //   완전 조인되어 모든 상품이 실제 이름·분류로 내려오고, 포함/제외 모두 정상.
        const json = await apiFetch('/api/stt_bsn_gd/tab1-gd', base);
        if (!json) return;
        setTab1Data(addComputedFields(json));

      } else if (tabKey === 'tab2') {
        const json = await apiFetch('/api/stt_bsn_gd/tab2-class', { ...base, ...classParams, view_type: tab2View });
        if (!json) return;
        setTab2Data(addComputedClass(json));

      } else if (tabKey === 'tab3') {
        if (!filters.shop_id || filters.shop_id === 'ALL') {
          showMsg('매장을 선택하세요.', 'warning'); return;
        }
        const json = await apiFetch('/api/stt_bsn_gd/tab3-tm', base);
        if (!json) return;
        setTab3Data(addComputedTm(json));

      } else if (tabKey === 'tab4') {
        const json = await apiFetch('/api/stt_bsn_gd/tab4-shop', { ...base, ...classParams, view_type: tab4View });
        if (!json) return;
        setTab4Data(addComputedClass(json));

      } else if (tabKey === 'abc') {
        if (Number.isNaN(Number(abcA)) || Number.isNaN(Number(abcB)) || abcA === '' || abcB === '') {
          showMsg('A·B 그룹 기준은 숫자로 입력하세요.', 'warning'); return;
        }
        const json = await apiFetch('/api/stt_bsn_gd/tab-abc', { ...base, ...classParams, a: abcA, b: abcB });
        if (!json) return;
        setAbcData(json);
        if (!json.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');   // PB f_msg(204)

      } else if (tabKey === 'cross') {
        const json = await apiFetch('/api/stt_bsn_gd/tab-cross', { ...base, ...classParams, kind: crossKind });
        if (!json) return;
        setCrossData(json);
        if (!json.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');

      } else if (tabKey === 'tab5') {
        // ★ 탭1과 동일: 분류 필터는 프론트(tab5Filtered)에서 처리 → 서버엔 분류 미전달
        const json = await apiFetch('/api/stt_bsn_gd/tab5-gds', base);
        if (!json) return;
        setTab5Data(addComputedFields(json));
      }
    } catch (err) {
      showMsg(`조회 오류: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [activeTab, tabKey, filters, dates, gdClass, tab2View, tab4View, abcA, abcB, crossKind, apiFetch]);


  /* ═══════════════════════════════════════════════ */
  /*  버튼 핸들러                                      */
  /* ═══════════════════════════════════════════════ */
  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
      if (tabKey === 'tab3' && (!filters.shop_id || filters.shop_id === 'ALL')) {
        showMsg('매장을 선택하세요.', 'warning'); return;
      }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, activeTab, doSearch, onClose]);

  const onTab2ViewChange = useCallback((v) => { setTab2View(v); setTab2Data([]); }, []);
  const onTab4ViewChange = useCallback((v) => { setTab4View(v); setTab4Data([]); }, []);


  /* ═══════════════════════════════════════════════ */
  /*  소계행 스타일 (DataGrid rowStyle 콜백)           */
  /* ═══════════════════════════════════════════════ */
  const subtotalRowClass = useCallback((row) => {
    return row._isSubtotal ? 'subtotal-row' : '';
  }, []);


  /* ═══════════════════════════════════════════════ */
  /*  렌더링                                           */
  /* ═══════════════════════════════════════════════ */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>

      {/* ── 툴바 (toolbar-dates-below: 1행 브랜드·매장+버튼, 2행 날짜+분류) ── */}
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={onButton}
          multiShop
        >
          <DateRangePicker
            fromDate={dates.fromDate}
            toDate={dates.toDate}
            onChange={setDates}
            label="기간"
          />

          <div className="filter-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <label style={{ fontSize: 12, whiteSpace: 'nowrap' }}>대분류</label>
            <select
              className="filter-select"
              value={gdClass.gdh_id}
              onChange={(e) => setGdClass((p) => ({ ...p, gdh_id: e.target.value, gdmj_id: '', gdmr_id: '' }))}
            >
              <option value="">전체</option>
              {higherList.map((h) => (
                <option key={h.gdh_id} value={h.gdh_id}>{h.gdh_nm}</option>
              ))}
            </select>

            <label style={{ fontSize: 12, whiteSpace: 'nowrap' }}>중분류</label>
            <select
              className="filter-select"
              value={gdClass.gdmj_id}
              onChange={(e) => setGdClass((p) => ({ ...p, gdmj_id: e.target.value, gdmr_id: '' }))}
            >
              <option value="">전체</option>
              {majorList.map((m) => (
                <option key={m.gdmj_id} value={m.gdmj_id}>{m.gdmj_nm}</option>
              ))}
            </select>

            <label style={{ fontSize: 12, whiteSpace: 'nowrap' }}>소분류</label>
            <select
              className="filter-select"
              value={gdClass.gdmr_id}
              onChange={(e) => setGdClass((p) => ({ ...p, gdmr_id: e.target.value }))}
            >
              <option value="">전체</option>
              {minorList.map((mr) => (
                <option key={mr.gdmr_id} value={mr.gdmr_id}>{mr.gdmr_nm}</option>
              ))}
            </select>
          </div>
        </PageToolbar>
      </div>

      {/* ── 탭 바 (공용 표준 .tab-header/.tab-btn — 다른 화면과 통일) ── */}
      <div className="tab-header">
        {TABS.map((t, i) => (
          <button
            type="button"
            key={t.key}
            className={`tab-btn ${activeTab === i ? 'active' : ''}`}
            onClick={() => setActiveTab(i)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ═══ 탭1: 상품 분석 (★ 이슈2: gdmr_nm 그루핑) ═══ */}
      {tabKey === 'tab1' && (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '6px 12px',
            background: '#fafafa', borderBottom: '1px solid #e0e0e0', flexShrink: 0 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={tab1ZeroExcl}
                onChange={(e) => setTab1ZeroExcl(e.target.checked)} />
              0원 상품 제외
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={tab1ClassExcl}
                onChange={(e) => setTab1ClassExcl(e.target.checked)} />
              선택 분류 제외
            </label>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid
              menuId={MENU_ID} gridId="dw_1"
              columns={COLS_TAB1}
              data={tab1Filtered}
              showFooter
              emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
              excelName="상품분석"
              rowClassName={subtotalRowClass}
            />
          </div>
        </div>
      )}

      {/* ═══ 탭2: 상품 분류 분석 (★ 이슈3: 소분류 뷰 중분류 그루핑) ═══ */}
      {tabKey === 'tab2' && (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '6px 12px',
            background: '#fafafa', borderBottom: '1px solid #e0e0e0', flexShrink: 0 }}>
            {[
              { value: 'gdmr', label: '소분류' },
              { value: 'gdmj', label: '중분류' },
              { value: 'gdh',  label: '대분류' },
              { value: 'gdmr_shop', label: '매장별 분석' },
            ].map((opt) => (
              <label key={opt.value} style={{ display: 'flex', alignItems: 'center', gap: 4,
                fontSize: 13, fontWeight: tab2View === opt.value ? 700 : 400, cursor: 'pointer' }}>
                <input type="radio" name="tab2view"
                  checked={tab2View === opt.value}
                  onChange={() => onTab2ViewChange(opt.value)} />
                {opt.label}
              </label>
            ))}
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid
              menuId={MENU_ID} gridId={`dw_2_${tab2View}`}
              columns={tab2Columns}
              data={tab2Processed}
              showFooter
              emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
              excelName={`상품분류분석_${tab2View}`}
              rowClassName={subtotalRowClass}
            />
          </div>
        </div>
      )}

      {/* ═══ 탭3: 상품 시간대 분석 ═══ */}
      {tabKey === 'tab3' && (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 12px',
            background: '#fafafa', borderBottom: '1px solid #e0e0e0', flexShrink: 0 }}>
            <ClearableInput
              placeholder="상품명 검색" className="placeholder-faint"
              value={tab3GdNm}
              onChange={(e) => setTab3GdNm(e.target.value)} onClear={() => setTab3GdNm('')}
              style={{ width: 150, padding: '4px 8px', fontSize: 13, border: '1px solid #ccc', borderRadius: 3 }}
            />
            <ClearableInput
              placeholder="시간대 검색" className="placeholder-faint"
              value={tab3Tm}
              onChange={(e) => setTab3Tm(e.target.value)} onClear={() => setTab3Tm('')}
              style={{ width: 100, padding: '4px 8px', fontSize: 13, border: '1px solid #ccc', borderRadius: 3 }}
            />
            <span style={{ color: 'red', fontSize: 12, fontWeight: 700 }}>※결제 시간 기준입니다.</span>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid
              menuId={MENU_ID} gridId="dw_4"
              columns={COLS_TAB3}
              data={tab3Filtered}
              showFooter
              emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
              excelName="시간대분석"
            />
          </div>
        </div>
      )}

      {/* ═══ 탭4: 매장별 전체 상품 ═══ */}
      {tabKey === 'tab4' && (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 12px',
            background: '#fafafa', borderBottom: '1px solid #e0e0e0', flexShrink: 0, flexWrap: 'wrap' }}>
            <ClearableInput
              placeholder="상품명 검색" className="placeholder-faint"
              value={tab4GdNm}
              onChange={(e) => setTab4GdNm(e.target.value)} onClear={() => setTab4GdNm('')}
              style={{ width: 200, padding: '4px 8px', fontSize: 13, border: '1px solid #ccc', borderRadius: 3 }}
            />
            <ClearableInput
              placeholder="상품ID 검색" className="placeholder-faint"
              value={tab4GdId}
              onChange={(e) => setTab4GdId(e.target.value)} onClear={() => setTab4GdId('')}
              style={{ width: 120, padding: '4px 8px', fontSize: 13, border: '1px solid #ccc', borderRadius: 3 }}
            />
            <span style={{ color: 'red', fontSize: 11 }}>※콤마(,)를 이용해서 복수 상품 검색이 가능합니다. ex)음료수,볼펜</span>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 12 }}>
              {[
                { value: 'shop',     label: '상품별' },
                { value: 'shop_day', label: '일자별' },
              ].map((opt) => (
                <label key={opt.value} style={{ display: 'flex', alignItems: 'center', gap: 4,
                  fontSize: 13, fontWeight: tab4View === opt.value ? 700 : 400, cursor: 'pointer' }}>
                  <input type="radio" name="tab4view"
                    checked={tab4View === opt.value}
                    onChange={() => onTab4ViewChange(opt.value)} />
                  {opt.label}
                </label>
              ))}
            </div>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid
              menuId={MENU_ID} gridId={`dw_5_${tab4View}`}
              columns={tab4Columns}
              data={tab4Filtered}
              showFooter
              emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
              excelName={`매장별상품_${tab4View}`}
            />
          </div>
        </div>
      )}

      {/* ═══ PB '상품 ABC 분석' — PbGrid 그대로(등급 A·B·C = 매출% 누적이 A 미만 A, B 미만 B, 나머지 C) ═══ */}
      {tabKey === 'abc' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderBottom: '1px solid #e5e7eb', flexWrap: 'wrap' }}>
            <span className="filter-label">A Group</span>
            <input value={abcA} onChange={(e) => setAbcA(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal"
              style={{ height: 26, width: 50, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 6px', textAlign: 'right' }} />
            <span className="filter-label">B Group</span>
            <input value={abcB} onChange={(e) => setAbcB(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal"
              style={{ height: 26, width: 50, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 6px', textAlign: 'right' }} />
            <span style={{ fontSize: 12, color: '#2563eb' }}>※매출 대비 % 그룹 A, B, C (C 그룹은 A, B 제외 %)</span>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            {abcSpec && abcData ? <PbGrid spec={abcSpec} data={abcData} />
              : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
          </div>
        </>
      )}

      {/* ═══ PB '일자별 분류 분석' — 교차표(소분류가 칸, 맨 오른쪽 합계) ═══ */}
      {tabKey === 'cross' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderBottom: '1px solid #e5e7eb' }}>
            <div className="toolbar-radio-group">
              {[['day', '일자별'], ['sum', '합계']].map(([v, l]) => (
                <label key={v}><input type="radio" name="sbg_cross" checked={crossKind === v}
                  onChange={() => { setCrossKind(v); setCrossData({ cats: [], rows: [] }); }} /><span>{l}</span></label>
              ))}
            </div>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid menuId={MENU_ID} gridId={crossKind === 'day' ? 'dw_6_day' : 'dw_6_sum'} columns={crossCols} data={crossData.rows}
              showFooter excelName="export"
              emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
          </div>
        </>
      )}

      {/* ═══ 탭5: 세트상품 분석 (★ 이슈4,5: 정렬 + 분류명/ID 추가) ═══ */}
      {tabKey === 'tab5' && (
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid
            menuId={MENU_ID} gridId="dw_7"
            columns={COLS_TAB5}
            data={tab5Filtered}
            showFooter
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            excelName="세트상품분석"
          />
        </div>
      )}

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnGd;
