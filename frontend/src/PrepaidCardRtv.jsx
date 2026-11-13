/**
 * 선불카드 현황 (기타관리)
 * PB 원본: w_prepaid_card_rtv
 *
 * 7개 탭:
 *   1) 사용 세부 내역   (dw_1 → d_bsn_mst_etc_rtv)
 *   2) 적립 세부 내역   (dw_2 → d_prepaid_card_entry_save_rtv)
 *   3) 매장별 합계      (dw_3 → d_prepaid_card_entry_save_sum_rtv)
 *   4) 카드 발행 현황   (dw_4 → d_prepaid_card_rtv) — 저장 가능
 *   5) 매장별 환경 설정 (dw_5 → d_prepaid_shop_cret) — 저장 가능, ppcard_admin_yn 권한
 *   6) 선불카드 등록    (dw_6, webCC 신규) — 타 POS 이관·신규 INSERT
 *   7) 잔액 조정        (dw_7, webCC 신규) — 기존 카드 증액/감액 (CubeStation 충전/사용 수불과 동일 처리)
 */
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import * as XLSX from 'xlsx';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates, SingleDatePicker } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { isCcUser as isCcAccount } from './ccUser';

const MENU_ID = 'PrepaidCardRtv';

/* ── 탭1: 사용 세부 내역 컬럼 ──
 * '주문 미연결 사용 포함' 체크 시 섞여 나오는 미연결 행은 orphan_st 로 구분 (백엔드 fetch_prepaid_usage_orphan)
 *   NONE = 차감만 되고 주문 없음 / CCL = 연결된 주문이 취소됨 (판매번호 = 그 주문)
 */
const ORPHAN_LABEL = { NONE: '주문 없음', CCL: '주문 취소됨' };
/* [CCSFG 2026-11-13] 탭1~4 칸: PB 양식(d_bsn_mst_etc_rtv · d_prepaid_card_entry_save_rtv · _sum_rtv · d_prepaid_card_rtv)의
   보이는 칸을 PB 순서·이름으로 앞에 두고, webCC 가 더한 칸(사용 순번·판매 구분·결제 포스·메모·전화번호·마일리지 등)은 뒤에 남김.
   예전엔 사용 세부에 결제No·현/영·상품권·후불·포인트·봉사료·객수가 없었음(자료는 서버가 이미 보냄). */
const fmtDate = (v) => (v ? String(v).substring(0, 10) : '');
const fmtDtm = (v) => (v ? String(v).replace('T', ' ').substring(0, 19) : '');
const COLS_TAB1 = [
  { key: 'shop_shop_nm',       label: '매장명',       width: 120 },
  { key: 'bsn_dt',             label: '일자',         width: 100, type: 'date', format: fmtDate },
  { key: 'bsn_no',             label: '판매No',       width: 70,  type: 'num', noSum: true },
  { key: 'bsn_crg_bc_no',      label: '결제No',       width: 60,  type: 'num', noSum: true },
  { key: 'bsn_crg_bc_card_nb', label: 'PP카드 번호',  width: 150, align: 'center' },
  { key: 'bsn_crg_bc_amt',     label: 'PP카드금액',   width: 100, type: 'num' },
  { key: 'b_rcb_amt',          label: '총 결제 금액', width: 100, type: 'num' },
  { key: 'b_crt_amt',          label: '카드',         width: 90,  type: 'num' },
  { key: 'b_cash_amt',         label: '현금',         width: 90,  type: 'num' },
  { key: 'b_cash_rct_yn',      label: '현/영',        width: 50,  align: 'center' },
  { key: 'b_vcr_amt',          label: '상품권',       width: 90,  type: 'num' },
  { key: 'b_tick_amt',         label: '후불',         width: 90,  type: 'num' },
  { key: 'b_pnt_amt',          label: '포인트',       width: 90,  type: 'num' },
  { key: 'b_svc_crg_amt',      label: '봉사료',       width: 90,  type: 'num' },
  { key: 'b_vst_cnt',          label: '객수',         width: 60,  type: 'num' },
  { key: 'b_crg_dt',           label: '결제 시간',    width: 140, type: 'date', format: fmtDtm },
  // ── webCC 가 더한 칸 ──
  { key: 'ppce_no',            label: '사용 순번',    width: 70,  align: 'center' },
  { key: 'b_st',               label: '판매 구분',    width: 95,  align: 'center',
    format: (v, row) => (row?.orphan_st ? ORPHAN_LABEL[row.orphan_st] || '주문 미연결'
      : ({ N: '정상', R: '반품', H: '이동' }[v] || v || '')) },
  { key: 'b_amt',              label: '총 판매금액',  width: 100, type: 'num' },
  { key: 'b_real_amt',         label: '매출 금액',    width: 100, type: 'num' },
  { key: 'b_oln_amt',          label: '계좌 입금',    width: 90,  type: 'num' },
  { key: 'pos_nm',             label: '결제 포스',    width: 90 },
  { key: 'live_yn',            label: '상태',         width: 50,  align: 'center' },
  { key: 'pc_nemo',            label: '선불카드 메모', width: 150 },
  { key: 'ppc_mst_tel',        label: '전화번호',     width: 110 },
];

/* ── 탭2: 적립 세부 내역 컬럼 ── */
const COLS_TAB2 = [
  { key: 'pce_bsn_dt',            label: '영업일자',   width: 100, type: 'date', format: fmtDate },
  { key: 'pce_ppce_no',           label: '순번',       width: 60,  type: 'num', noSum: true },
  { key: 'shop_shop_nm',          label: '매장명',     width: 120 },
  { key: 'pce_ppc_no',            label: '카드번호',   width: 150, align: 'center' },
  { key: 'pce_ppce_amt',          label: '적립금액',   width: 100, type: 'num' },
  { key: 'pce_ppce_dt',           label: '적립일시',   width: 140, type: 'date', format: fmtDtm },
  { key: 'pce_bc_st',             label: '결제구분',   width: 70,  align: 'center',
    format: (v) => ({ C: '현금', D: '카드', O: '온라인', J: '조정' }[v] || v || '') },
  { key: 'pce_ppce_crg_cash_amt', label: '현금',       width: 90,  type: 'num' },
  { key: 'pce_ppce_crg_card_amt', label: '카드',       width: 90,  type: 'num' },
  { key: 'pce_ppce_crg_oln_amt',  label: '온라인',     width: 90,  type: 'num' },
  { key: 'apv',                   label: '승인',       width: 50,  align: 'center' },
  { key: 'pce_ppce_apv_nb',       label: '승인번호',   width: 110 },
  { key: 'card_nm',               label: '카드사',     width: 90 },
  { key: 'pce_ppce_add_amt',      label: '누적적립금', width: 100, type: 'num' },
  { key: 'pce_ppce_use_amt',      label: '누적사용금', width: 100, type: 'num' },
  { key: 'pce_ppce_avb_amt',      label: '유효금액',   width: 100, type: 'num' },
  { key: 'live_yn',               label: '취소',       width: 50,  align: 'center',
    format: (v) => <input type="checkbox" checked={v === 'N'} readOnly style={{ cursor: 'default' }} /> },
  // ── webCC 가 더한 칸 ──
  { key: 'pce_memo',              label: '내역 메모',  width: 150 },
  { key: 'pc_nemo',               label: '선불카드 메모', width: 150 },
  { key: 'ppc_mst_tel',           label: '전화번호',   width: 110 },
];

/* ── 탭3: 매장별 합계 컬럼 ── */
const COLS_TAB3 = [
  { key: 'pce_bsn_dt',            label: '영업일자',   width: 100, format: fmtDate },
  { key: 'shop_shop_nm',          label: '매장명',     width: 140 },
  { key: 'ppc_cnt',               label: '총 건수',    width: 80,  type: 'num' },
  { key: 'ppce_use_amt',          label: '사용금액',   width: 110, type: 'num' },
  { key: 'pce_ppce_amt',          label: '적립금액',   width: 110, type: 'num' },
  { key: 'pce_ppce_crg_cash_amt', label: '현금',       width: 100, type: 'num' },
  { key: 'pce_ppce_crg_card_amt', label: '카드',       width: 100, type: 'num' },
  { key: 'pce_ppce_crg_oln_amt',  label: '온라인',     width: 100, type: 'num' },
  // ── webCC 가 더한 칸 ──
  { key: 'ppce_use_mile_amt',     label: '마일리지 사용', width: 110, type: 'num' },
];

/* ── 탭4: 카드 발행 현황 컬럼 ── */
const COLS_TAB4 = [
  { key: 'shop_shop_nm',    label: '발급매장명',  width: 120 },
  { key: 'pc_ppc_no',       label: '카드번호',    width: 150, align: 'center' },
  { key: 'pc_ppc_st',       label: '상태',        width: 60,  align: 'center' },
  { key: 'pc_ppc_add_amt',  label: '적립누적액',  width: 100, type: 'num' },
  { key: 'pc_ppc_use_amt',  label: '사용누적액',  width: 100, type: 'num' },
  { key: 'pc_ppc_avb_amt',  label: '가용누적액',  width: 100, type: 'num' },
  { key: 'pc_ppc_cret_dt',  label: '카드생성일자', width: 100, type: 'date', format: fmtDate },
  { key: 'live_yn',         label: '사용',        width: 50,  align: 'center' },
  { key: 'pc_ppc_avb_dt',   label: '가용일자',    width: 100, type: 'date', format: fmtDate },
  { key: 'pc_memo',         label: '메모',        width: 150 },
  { key: 'pc_info',         label: '특기사항',    width: 180 },
  { key: 'pc_ppc_cret_suser', label: '생성ID',    width: 80 },
  // ── webCC 가 더한 칸 ──
  { key: 'pc_ppc_mst_tel',  label: '전화번호',    width: 110 },
  { key: 'pc_ppc_m_add_pnt', label: '총 적립 마일리지', width: 110, type: 'num' },
  { key: 'pc_ppc_m_use_pnt', label: '총 사용 마일리지', width: 110, type: 'num' },
  { key: 'pc_ppc_m_avb_pnt', label: '가용 마일리지',    width: 100, type: 'num' },
];

/* ── 탭5: 매장별 환경 설정 컬럼 (Y/N 토글은 컴포넌트 내부에서 동적 생성) ── */
const COLS_TAB5_BASE = [
  { key: 's_nm',               label: '본사명',        width: 120 },
  { key: 'shop_id',            label: '매장 ID',       width: 80 },
  { key: 'shop_nm',            label: '매장명',        width: 140 },
];
const TAB5_TOGGLE_KEYS = [
  { key: 'ppce_oln_use_yn',  label: '온라인 입금 기능' },
  { key: 'tml_use_yn',       label: '단말기 입금 기능' },
  { key: 'ppce_cash_use_yn', label: '현금 입금 기능' },
];

/* ── 팝업: 선불카드 세부내역 컬럼 ── */
const COLS_POP = [
  { key: 'pce_bsn_dt',      label: '판매일자',     width: 100, type: 'date',   format: (v) => v ? v.substring(0, 10) : '' },
  { key: 'pce_ppce_dt',     label: '발생일시',     width: 140, type: 'date',   format: (v) => v ? v.replace('T', ' ').substring(0, 19) : '' },
  { key: 'shop_shop_nm',    label: '매장명',       width: 120 },
  { key: 'pce_ppc_no',      label: '카드번호',     width: 140, align: 'center' },
  { key: 'pce_ppce_no',     label: '순번',         width: 60,  type: 'num' },
  { key: 'ppc_save_amt',    label: '충전금액',     width: 100, type: 'num' },
  { key: 'ppc_use_amt',     label: '사용금액',     width: 100, type: 'num' },
  { key: 'pce_bc_st',       label: '결제',         width: 60,  align: 'center',
    format: (v) => ({ C: '현금', D: '카드', O: '온라인', J: '조정' }[v] || v || '') },
  { key: 'live_yn',         label: '취소',         width: 50,  align: 'center',
    format: (v) => <input type="checkbox" checked={v === 'N'} readOnly style={{ cursor: 'default' }} /> },
  { key: 'ppce_m_add_pnt',  label: '적립 마일리지', width: 100, type: 'num' },
  { key: 'ppce_m_use_pnt',  label: '사용 마일리지', width: 100, type: 'num' },
  { key: 'ppce_m_avb_pnt',  label: '가용 마일리지', width: 100, type: 'num' },
];

/* ── 탭6: 선불카드 등록 컬럼 (발급매장 옵션은 컴포넌트에서 주입) ── */
const CRET_FIELDS = [
  { key: 'shop_id',     label: '발급매장',   width: 200, editable: true, type: 'select', options: [] },
  { key: 'ppc_no',      label: '카드번호',   width: 180, editable: true },
  { key: 'ppc_add_amt', label: '총충전금액', width: 110, editable: true, type: 'num' },
  { key: 'ppc_use_amt', label: '총사용금액', width: 110, editable: true, type: 'num' },
  { key: 'ppc_avb_amt', label: '가용금액',   width: 110, editable: true, type: 'num' },
  { key: 'ppc_cret_dt', label: '등록일',     width: 120, editable: true, type: 'date' },
  { key: 'live_yn',     label: '사용',       width: 55,  editable: true, type: 'checkbox', align: 'center' },
];

/* 엑셀 헤더 → 등록 필드 매핑 (타 POS 이관용 별칭 포함) */
const CRET_HEADER_MAP = {
  '발급매장': 'shop_id', '가입매장ID': 'shop_id', '가입매장': 'shop_id', '매장ID': 'shop_id',
  '매장코드': 'shop_id', '매장': 'shop_id', 'shop_id': 'shop_id', 'SHOP_ID': 'shop_id',
  '카드번호': 'ppc_no', '선불카드번호': 'ppc_no', 'PP카드번호': 'ppc_no', 'ppc_no': 'ppc_no', 'PPC_NO': 'ppc_no',
  '총충전금액': 'ppc_add_amt', '충전금액': 'ppc_add_amt', '적립금액': 'ppc_add_amt', '누적충전': 'ppc_add_amt', 'ppc_add_amt': 'ppc_add_amt',
  '총사용금액': 'ppc_use_amt', '사용금액': 'ppc_use_amt', '누적사용': 'ppc_use_amt', 'ppc_use_amt': 'ppc_use_amt',
  '가용금액': 'ppc_avb_amt', '잔액': 'ppc_avb_amt', '가용잔액': 'ppc_avb_amt', 'ppc_avb_amt': 'ppc_avb_amt',
  '등록일': 'ppc_cret_dt', '등록일자': 'ppc_cret_dt', '등록날짜': 'ppc_cret_dt',
  '발급일': 'ppc_cret_dt', '발급일자': 'ppc_cret_dt', '발행일': 'ppc_cret_dt', '발행일자': 'ppc_cret_dt',
  '생성일': 'ppc_cret_dt', '생성일자': 'ppc_cret_dt', '가입일': 'ppc_cret_dt', '가입일자': 'ppc_cret_dt',
  '카드등록일': 'ppc_cret_dt', '개설일': 'ppc_cret_dt', 'ppc_cret_dt': 'ppc_cret_dt',
  '사용여부': 'live_yn', '사용': 'live_yn', 'live_yn': 'live_yn',
};

/* ── 탭7: 잔액 조정 컬럼 (처리매장 옵션은 컴포넌트에서 주입) ── */
const ADJ_FIELDS = [
  { key: 'shop_id',      label: '처리매장',       width: 200, editable: true, type: 'select', options: [] },
  { key: 'ppc_no',       label: '카드번호',       width: 180, editable: true },
  { key: 'card_shop_nm', label: '발급매장',       width: 120 },
  { key: 'cur_avb',      label: '현재 가용금액',  width: 110, type: 'num', noSum: true },
  { key: 'adj_amt',      label: '조정금액 (+증액 / −감액)', width: 160, editable: true, type: 'num' },
  { key: 'after_avb',    label: '조정 후 잔액',   width: 110, type: 'num', noSum: true },
  { key: 'memo',         label: '조정사유 (필수)', width: 240, editable: true },
  { key: '_status',      label: '카드상태',       width: 90,  align: 'center',
    cellStyle: (r) => ({ fontWeight: 600,
      color: r._found === false ? '#dc2626' : r._live === 'N' ? '#d97706' : r._found ? '#15803d' : '#9ca3af' }) },
];

/* 잔액 조정 엑셀 헤더 → 필드 매핑 (열 순서: A=처리매장 B=카드번호 C=조정금액 D=조정사유) */
const ADJ_FIELD_ORDER = ['shop_id', 'ppc_no', 'adj_amt', 'memo'];
const ADJ_HEADER_MAP = {
  '처리매장': 'shop_id', '매장ID': 'shop_id', '매장코드': 'shop_id', '매장': 'shop_id',
  '발급매장': 'shop_id', 'shop_id': 'shop_id', 'SHOP_ID': 'shop_id',
  '카드번호': 'ppc_no', '선불카드번호': 'ppc_no', 'PP카드번호': 'ppc_no', 'ppc_no': 'ppc_no', 'PPC_NO': 'ppc_no',
  '조정금액': 'adj_amt', '조정액': 'adj_amt', '증감액': 'adj_amt', '가감액': 'adj_amt',
  '금액': 'adj_amt', '이관금액': 'adj_amt', 'adj_amt': 'adj_amt',
  '조정사유': 'memo', '사유': 'memo', '메모': 'memo', '비고': 'memo', 'memo': 'memo',
};

const resolveAdjField = (header) => {
  const raw = String(header).trim();
  const key = ADJ_HEADER_MAP[raw] || ADJ_HEADER_MAP[raw.replace(/\s+/g, '')];
  if (key) return key;
  const h = raw.replace(/\s+/g, '');
  if (/(조정|증감|가감|이관).*(금액|액)/.test(h)) return 'adj_amt';
  if (/(사유|메모|비고|내용)/.test(h)) return 'memo';
  if (/(카드).*(번호|no)/i.test(h)) return 'ppc_no';
  if (/(매장)/.test(h)) return 'shop_id';
  return null;
};

/* 조정금액 파서 — 부호 있는 숫자. 엑셀 음수 표기 (10,000) · 유니코드 −(U+2212) 도 감액으로 인식 */
const parseAdjAmt = (v) => {
  if (v === '' || v === null || v === undefined) return 0;
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  let s = String(v).trim();
  if (!s) return 0;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }        // (10,000) → 감액
  s = s.replace(/[\u2212\u2013\u2014]/g, '-').replace(/[,\s원]/g, '');
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  else if (s.startsWith('+')) s = s.slice(1);
  const n = Number(s);
  if (!isFinite(n)) return 0;
  return neg ? -n : n;
};

/* 한 번에 저장 가능한 조정 건수 (백엔드 ADJ_MAX_ROWS 와 동일 — 단일 트랜잭션 잠금 수 제한) */
const ADJ_MAX_ROWS = 1000;

const pad2 = (n) => String(n).padStart(2, '0');

/* 오늘 (YYYY-MM-DD) — 로컬 기준 (toISOString의 UTC 보정 방지) */
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

/* 엑셀 날짜값 정규화 → YYYY-MM-DD (Date객체 / 엑셀 일련번호 / 문자열 모두 처리, 못 읽으면 '') */
const normalizeDate = (v) => {
  if (v === '' || v === null || v === undefined) return '';
  // ① Date 객체 (XLSX cellDates:true) — 로컬 연/월/일 사용 (타임존 하루 밀림 방지)
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return '';
    return `${v.getFullYear()}-${pad2(v.getMonth() + 1)}-${pad2(v.getDate())}`;
  }
  // ② 엑셀 날짜 일련번호 (cellDates 미적용 시)
  if (typeof v === 'number' && isFinite(v)) {
    const o = XLSX.SSF && XLSX.SSF.parse_date_code ? XLSX.SSF.parse_date_code(v) : null;
    return (o && o.y) ? `${o.y}-${pad2(o.m)}-${pad2(o.d)}` : '';
  }
  // ③ 문자열: 'YYYYMMDD' / 'YYYY-MM-DD' / 'YYYY.MM.DD' / 'YYYY/MM/DD'
  const s = String(v).trim();
  if (!s) return '';
  const digits = s.replace(/[^0-9]/g, '');
  if (digits.length === 8) return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  const m = s.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? `${m[1]}-${pad2(m[2])}-${pad2(m[3])}` : '';
};

/* 엑셀 헤더 → 등록 필드 매핑 (별칭 사전 + 날짜 키워드 자동 인식) */
const resolveCretField = (header) => {
  const raw = String(header).trim();
  const key = CRET_HEADER_MAP[raw] || CRET_HEADER_MAP[raw.replace(/\s+/g, '')];
  if (key) return key;
  // 사전에 없는 헤더라도 '등록/발급/발행/생성/가입' + '일/날짜' 조합이면 등록일로 인식
  const h = raw.replace(/\s+/g, '');
  const lc = h.toLowerCase();
  if (/(등록|발급|발행|생성|가입|개설)/.test(h) && /(일|날짜)/.test(h)) return 'ppc_cret_dt';
  if (/(reg|cret|issue|create|open)/.test(lc) && /(date|dt|day)/.test(lc)) return 'ppc_cret_dt';
  return null;
};

const TAB_LIST = [
  { key: 'usage',    label: '사용 세부 내역' },
  { key: 'entry',    label: '적립 세부 내역' },   // PB 탭 이름 (2026-11-13)
  { key: 'sum',      label: '매장별 합계' },
  { key: 'card',     label: '카드 발행 현황' },
  { key: 'config',   label: '매장별 환경 설정' },
  { key: 'cret',     label: '선불카드 등록' },
  { key: 'adjust',   label: '잔액 조정' },
];

const API_BASE = '/api/etcRtv/prepaidCard';


const PrepaidCardRtv = ({ user, onClose }) => {
  /* ── 공통 state ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [activeTab, setActiveTab] = useState('usage');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* 탭4 전체조회 체크 */
  const [allDateSearch, setAllDateSearch] = useState(true);

  /* 탭2 필터 state */
  const [tab2CardFilter, setTab2CardFilter] = useState('');
  const [tab2FmHour, setTab2FmHour] = useState('00');
  const [tab2ToHour, setTab2ToHour] = useState('23');
  const [tab2PayType, setTab2PayType] = useState({ cash: true, card: true, online: true });
  const [tab2ApvFilter, setTab2ApvFilter] = useState('all'); // all, approved, unapproved

  /* 탭4 필터 state */
  const [tab4CardFilter, setTab4CardFilter] = useState('');
  const [tab4UseFilter, setTab4UseFilter] = useState('use'); // all, use, unused

  /* 탭1 필터 state */
  const [tab1CardFilter, setTab1CardFilter] = useState('');
  const [tab1IncOrphan, setTab1IncOrphan] = useState(false);   // 주문 미연결 사용(차감) 건 포함

  /* ── 탭별 데이터 ── */
  const [dataTab1, setDataTab1] = useState([]);
  const [dataTab2, setDataTab2] = useState([]);
  const [dataTab3, setDataTab3] = useState([]);
  const [dataTab4, setDataTab4] = useState([]);
  const [dataTab5, setDataTab5] = useState([]);

  /* ── 탭6: 선불카드 등록 ── */
  const [dataCret, setDataCret] = useState([]);
  const [shopOptions, setShopOptions] = useState([]);   // 발급매장 select 옵션
  const [cretFileName, setCretFileName] = useState('');
  const [cretHelpOpen, setCretHelpOpen] = useState(false);   // 도움말 팝오버
  const cretUidRef = useRef(0);
  const cretFileRef = useRef(null);
  const cretShopCtrlRef = useRef(null);
  const dataCretRef = useRef(dataCret);
  dataCretRef.current = dataCret;

  /* ── 탭7: 잔액 조정 ── */
  const [dataAdj, setDataAdj] = useState([]);
  const [adjDate, setAdjDate] = useState(todayStr());      // 조정 영업일 (prepaid_card_entry.bsn_dt)
  const [adjHelpOpen, setAdjHelpOpen] = useState(false);
  const adjUidRef = useRef(0);
  const adjLookupCtrls = useRef(new Map());                // 행별 잔액조회 AbortController (_uid → ctrl)
  const adjBulkCtrlRef = useRef(null);                     // 잔액 일괄조회 AbortController
  const adjFileRef = useRef(null);
  const [adjFileName, setAdjFileName] = useState('');
  const [adjSelUid, setAdjSelUid] = useState(null);        // 선택된 행 _uid (삭제 대상)
  const dataAdjRef = useRef(dataAdj);
  dataAdjRef.current = dataAdj;

  /* ── 권한 ──
   *   isCcUser      : CC 마스터 계정 (cc_user 에 없어 권한 컬럼이 없으므로 모든 검사 통과)
   *   canPpcard     : 선불카드 관리자 — 매장별 환경설정 · 선불카드 등록 · 잔액 조정 · 카드 사용중지 저장에 필요
   *   isBrandLevel  : 브랜드 이상 (지사 R / 매장 S / 업로드전용 U 제외)
   *   canRegister   : 등록·조정 가능 여부 = 브랜드 이상 + 선불카드 관리자
   */
  const isCcUser = isCcAccount(user);
  const canPpcard = isCcUser || user?.ppcard_admin_yn === 'Y';
  const isBrandLevel = isCcUser || !['R', 'S', 'U'].includes(user?.ccu_st || '');
  const canRegister = isBrandLevel && canPpcard;

  /* 원본 데이터 (프론트 필터용) */
  const [rawTab2, setRawTab2] = useState([]);
  const [rawTab4, setRawTab4] = useState([]);
  const [rawTab1, setRawTab1] = useState([]);

  /* ── 변경 추적 (탭4, 탭5) ── */
  const [modifiedTab4, setModifiedTab4] = useState(new Set());
  const [modifiedTab5, setModifiedTab5] = useState(new Set());

  /* ── 팝업 state ── */
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupData, setPopupData] = useState([]);
  const [popupCardNo, setPopupCardNo] = useState('');
  const [popupLoading, setPopupLoading] = useState(false);
  const [popupDates, setPopupDates] = useState({ fromDate: '', toDate: '' });

  const { apiFetch } = useAbort();
  const searchCtrlRef = useRef(null);
  const popupCtrlRef = useRef(null);   // 팝업 전용 AbortController
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  // 언마운트 시 정리
  useEffect(() => {
    return () => {
      searchCtrlRef.current?.abort();
      popupCtrlRef.current?.abort();
      cretShopCtrlRef.current?.abort();
      adjLookupCtrls.current.forEach(c => c.abort());
      adjLookupCtrls.current.clear();
      adjBulkCtrlRef.current?.abort();
    };
  }, []);

  /* ── 발급매장 select 옵션 로드 (등록 탭, 브랜드 변경 시) ── */
  useEffect(() => {
    if (!filters.h_id || !filters.s_id) { setShopOptions([]); return; }
    cretShopCtrlRef.current?.abort();
    const ctrl = new AbortController();
    cretShopCtrlRef.current = ctrl;
    (async () => {
      try {
        const d = await apiFetchRaw('/api/business/shops',
          { h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id || '' },
          { signal: ctrl.signal });
        setShopOptions((d || []).map(s => ({ value: s.value, label: `${s.label} (${s.value})` })));
      } catch (e) {
        if (e.name !== 'AbortError') setShopOptions([]);
      }
    })();
  }, [filters.h_id, filters.s_id, filters.b_id]);

  /* ── 탭2 프론트 필터 적용 ── */
  const applyTab2Filter = useCallback((raw, cardFilter, payType, apvFilter, fmHour, toHour) => {
    let filtered = raw;
    // 카드번호 검색
    if (cardFilter && cardFilter !== 'PP카드 검색') {
      const kw = cardFilter.toUpperCase();
      filtered = filtered.filter(r => (r.pce_ppc_no || '').toUpperCase().includes(kw));
    }
    // 결제수단 필터
    if (!payType.cash) filtered = filtered.filter(r => r.pce_bc_st !== 'C');
    if (!payType.card) filtered = filtered.filter(r => r.pce_bc_st !== 'D');
    if (!payType.online) filtered = filtered.filter(r => r.pce_bc_st !== 'O');
    // 승인여부 필터
    if (apvFilter === 'approved') filtered = filtered.filter(r => r.apv === 'Y');
    if (apvFilter === 'unapproved') filtered = filtered.filter(r => r.apv === 'N');
    // 시간대 필터
    filtered = filtered.filter(r => {
      const tm = r.apv_tm || '00';
      return tm >= fmHour && tm <= toHour;
    });
    return filtered;
  }, []);

  /* ── 탭4 프론트 필터 적용 ── */
  const applyTab4Filter = useCallback((raw, cardFilter, useFilter) => {
    let filtered = raw;
    if (cardFilter && cardFilter !== 'PP카드 검색') {
      const kw = cardFilter.toUpperCase();
      filtered = filtered.filter(r => (r.pc_ppc_no || '').toUpperCase().includes(kw));
    }
    if (useFilter === 'use') filtered = filtered.filter(r => r.live_yn === 'Y');
    if (useFilter === 'unused') filtered = filtered.filter(r => r.live_yn === 'N');
    return filtered;
  }, []);

  /* ── 탭1 프론트 필터 적용 ── */
  const applyTab1Filter = useCallback((raw, cardFilter) => {
    if (!cardFilter || cardFilter === 'PP카드 검색') return raw;
    const kw = cardFilter.toUpperCase();
    return raw.filter(r => (r.bsn_crg_bc_card_nb || '').toUpperCase().includes(kw));
  }, []);

  /* ── 필터 변경 시 자동 적용 ── */
  useEffect(() => {
    setDataTab2(applyTab2Filter(rawTab2, tab2CardFilter, tab2PayType, tab2ApvFilter, tab2FmHour, tab2ToHour));
  }, [rawTab2, tab2CardFilter, tab2PayType, tab2ApvFilter, tab2FmHour, tab2ToHour, applyTab2Filter]);

  useEffect(() => {
    setDataTab4(applyTab4Filter(rawTab4, tab4CardFilter, tab4UseFilter));
  }, [rawTab4, tab4CardFilter, tab4UseFilter, applyTab4Filter]);

  useEffect(() => {
    setDataTab1(applyTab1Filter(rawTab1, tab1CardFilter));
  }, [rawTab1, tab1CardFilter, applyTab1Filter]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }

    setLoading(true);
    setSearched(true);
    try {
      const base = {
        h_id: filters.h_id,
        s_id: filters.s_id || '',
        shop_id: filters.shop_id || 'ALL',
      };

      switch (activeTab) {
        case 'usage': {
          const data = await apiFetch(`${API_BASE}/usageDetail`, {
            ...base, fm_dt: dates.fromDate, to_dt: dates.toDate,
            inc_orphan: tab1IncOrphan ? 'Y' : 'N',
          });
          if (!data) return;
          setRawTab1(data);
          break;
        }
        case 'entry': {
          const data = await apiFetch(`${API_BASE}/entryDetail`, {
            ...base, fm_dt: dates.fromDate, to_dt: dates.toDate,
          });
          if (!data) return;
          setRawTab2(data);
          break;
        }
        case 'sum': {
          // 매장별 합계: s_id를 'ALL'로 전달 (PB 원본과 동일)
          const data = await apiFetch(`${API_BASE}/entrySum`, {
            ...base, s_id: 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
          });
          if (!data) return;
          setDataTab3(data);
          break;
        }
        case 'card': {
          // 카드 발행: 전체조회 시 날짜 범위를 크게
          let fmDt = dates.fromDate;
          let toDt = dates.toDate;
          if (allDateSearch) {
            fmDt = '2000-01-01';
            toDt = '2099-01-01';
          }
          const data = await apiFetch(`${API_BASE}/cardList`, {
            ...base, s_id: 'ALL', fm_dt: fmDt, to_dt: toDt,
          });
          if (!data) return;
          setRawTab4(data);
          setModifiedTab4(new Set());
          break;
        }
        case 'config': {
          const data = await apiFetch(`${API_BASE}/shopConfig`, {
            h_id: filters.h_id,
            s_id: filters.s_id || '',
            b_id: filters.b_id || '',
            shop_id: filters.shop_id || 'ALL',
            live_yn: 'N',
          });
          if (!data) return;
          setDataTab5(data);
          setModifiedTab5(new Set());
          break;
        }
        default: break;
      }
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, activeTab, allDateSearch, tab1IncOrphan, apiFetch]);

  /* ── 탭1 '주문 미연결 사용 포함' 체크 변경 시, 이미 조회한 상태면 바로 다시 조회 ── */
  const incOrphanMountedRef = useRef(false);
  useEffect(() => {
    if (!incOrphanMountedRef.current) { incOrphanMountedRef.current = true; return; }
    if (searched && activeTab === 'usage') doSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab1IncOrphan]);

  /* 탭1 미연결 건수·금액 (체크박스 옆 안내) */
  const tab1OrphanSum = useMemo(() => {
    const rows = dataTab1.filter(r => r.orphan_st);
    return { cnt: rows.length, amt: rows.reduce((s, r) => s + (Number(r.bsn_crg_bc_amt) || 0), 0) };
  }, [dataTab1]);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    if (activeTab === 'card') {
      if (!canPpcard) {
        showMsg('선불카드 관리자 권한이 없어 사용/중지를 저장할 수 없습니다.\n관리자에게 권한을 요청하세요.', 'warning');
        return;
      }
      if (modifiedTab4.size === 0) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }
      setConfirmDlg({
        show: true,
        message: `${modifiedTab4.size}건을 저장하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(prev => ({ ...prev, show: false }));
          setLoading('저장 중입니다. 잠시만 기다려주세요...');
          try {
            const rows = rawTab4
              .filter((_, idx) => modifiedTab4.has(idx))
              .map(r => ({
                h_id: r.h_id, s_id: r.s_id, pc_ppc_no: r.pc_ppc_no,
                live_yn: r.live_yn, pc_memo: r.pc_memo || '', pc_info: r.pc_info || '',
              }));
            const result = await apiFetch(`${API_BASE}/cardSave`, null, {
              method: 'POST',
              body: JSON.stringify({ rows }),
            });
            if (!result) return;
            showMsg(`${result.updated}건이 저장되었습니다.`, 'success');
            doSearch();
          } catch (e) {
            showMsg('저장 오류: ' + e.message, 'error');
          } finally {
            setLoading(false);
          }
        },
      });

    } else if (activeTab === 'config') {
      if (!canPpcard) {
        showMsg('선불카드 관리자 권한이 없어 매장별 환경설정을 저장할 수 없습니다.\n관리자에게 권한을 요청하세요.', 'warning');
        return;
      }
      if (modifiedTab5.size === 0) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }
      setConfirmDlg({
        show: true,
        message: `${modifiedTab5.size}건을 저장하시겠습니까?`,
        onOk: async () => {
          setConfirmDlg(prev => ({ ...prev, show: false }));
          setLoading('저장 중입니다. 잠시만 기다려주세요...');
          try {
            const rows = dataTab5
              .filter((_, idx) => modifiedTab5.has(idx))
              .map(r => ({
                h_id: r.h_id, s_id: r.s_id, shop_id: r.shop_id,
                ppce_oln_use_yn: r.ppce_oln_use_yn,
                tml_use_yn: r.tml_use_yn,
                ppce_cash_use_yn: r.ppce_cash_use_yn,
              }));
            const result = await apiFetch(`${API_BASE}/shopConfigSave`, null, {
              method: 'POST',
              body: JSON.stringify({ rows }),
            });
            if (!result) return;
            showMsg(`${result.updated}건이 저장되었습니다.`, 'success');
            doSearch();
          } catch (e) {
            showMsg('저장 오류: ' + e.message, 'error');
          } finally {
            setLoading(false);
          }
        },
      });
    } else {
      showMsg('이 탭에서는 저장할 수 없습니다.', 'warning');
    }
  }, [activeTab, canPpcard, modifiedTab4, modifiedTab5, rawTab4, dataTab5, apiFetch, doSearch]);

  /* ──────────────────────────────────────────────
   * 탭6: 선불카드 등록 (신규행 + 엑셀 업로드 → INSERT)
   * ────────────────────────────────────────────── */

  /* 발급매장 옵션 주입 컬럼 */
  const COLS_CRET = useMemo(() => CRET_FIELDS.map(c =>
    c.key === 'shop_id' ? { ...c, options: shopOptions } : c
  ), [shopOptions]);

  /* 신규 행 추가 */
  const doNewCard = useCallback(() => {
    if (!canRegister) { showMsg(canPpcard ? '브랜드 이상 권한만 등록할 수 있습니다.' : '선불카드 관리자 권한이 없어 등록할 수 없습니다.\n관리자에게 권한을 요청하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const defShop = (filters.shop_id && filters.shop_id !== 'ALL') ? filters.shop_id : '';
    setDataCret(prev => [...prev, {
      _uid: ++cretUidRef.current, _is_new: true, _dirty: true,
      shop_id: defShop, ppc_no: '', ppc_add_amt: 0, ppc_use_amt: 0, ppc_avb_amt: 0,
      ppc_cret_dt: todayStr(), live_yn: 'Y',
    }]);
  }, [canRegister, canPpcard, filters.s_id, filters.shop_id]);

  /* 셀 편집 (_uid로 원본 매칭) */
  const handleCretCellChange = useCallback((rowIdx, key, value) => {
    const target = dataCretRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setDataCret(prev => prev.map(r =>
      r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r
    ));
  }, []);

  /* 엑셀 파싱 → 신규행으로 추가 */
  const parseCretExcel = useCallback((file) => {
    if (!canRegister) { showMsg(canPpcard ? '브랜드 이상 권한만 등록할 수 있습니다.' : '선불카드 관리자 권한이 없어 등록할 수 없습니다.\n관리자에게 권한을 요청하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: 'array', cellDates: true });
        const ws = wb.Sheets[wb.SheetNames[0]];
        // 행 단위 배열(열 위치 보존) — 헤더명 대신 열 자리(A,B,C…)로도 매핑하기 위함
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        if (!aoa.length) { showMsg('엑셀에 데이터가 없습니다.', 'warning'); return; }

        // 양식 열 순서: A=발급매장 B=카드번호 C=총충전 D=총사용 E=가용 F=등록일 G=사용
        const FIELD_ORDER = CRET_FIELDS.map(c => c.key);
        const row0 = aoa[0] || [];
        const recognized = row0.map(c => resolveCretField(c));
        const recognizedCount = recognized.filter(Boolean).length;

        let colMap;     // 열 index → 필드 key
        let dataRows;   // 실제 데이터 행 배열
        let mode;
        if (recognizedCount >= 2) {
          // ① 헤더명 인식 → 이름 기준 매핑 (열 순서 무관)
          colMap = recognized;
          dataRows = aoa.slice(1);
          mode = 'header';
        } else {
          // ② 헤더명 미인식 → 열 위치(A,B,C…) 순서대로 매핑
          colMap = FIELD_ORDER;
          // 첫 줄이 머릿글로 보이면(금액 자리가 숫자가 아님 / 일부 헤더 인식) 건너뜀
          const amtIsText = [2, 3, 4].some(i => {
            const v = row0[i];
            return v !== '' && v != null && isNaN(Number(String(v).replace(/[,\s]/g, '')));
          });
          dataRows = (amtIsText || recognizedCount > 0) ? aoa.slice(1) : aoa;
          mode = 'position';
        }

        const mapped = dataRows.map(arr => {
          const out = {};
          (arr || []).forEach((val, i) => {
            const key = colMap[i];
            if (key && (out[key] === undefined || out[key] === '')) out[key] = val;
          });
          return out;
        }).filter(r => String(r.ppc_no || '').trim());

        if (!mapped.length) {
          showMsg('등록할 데이터가 없습니다.\n양식 열 순서(A=발급매장, B=카드번호, C=총충전, D=총사용, E=가용, F=등록일, G=사용)로 맞춰주세요.', 'warning');
          return;
        }

        const numKeys = ['ppc_add_amt', 'ppc_use_amt', 'ppc_avb_amt'];
        const rows = mapped.map(r => {
          const row = {
            _uid: ++cretUidRef.current, _is_new: true, _dirty: true,
            shop_id: String(r.shop_id || '').trim(),
            ppc_no: String(r.ppc_no || '').trim(),
            // 엑셀 값 그대로 (못 읽으면 빈값 — 오늘로 자동 채우지 않음). 빈값은 저장 시 서버가 오늘로 처리
            ppc_cret_dt: normalizeDate(r.ppc_cret_dt),
            live_yn: String(r.live_yn || 'Y').trim().toUpperCase().startsWith('N') ? 'N' : 'Y',
          };
          numKeys.forEach(k => {
            const v = r[k];
            row[k] = (v === '' || v === undefined || v === null)
              ? 0 : (Number(String(v).replace(/[,\s]/g, '')) || 0);
          });
          // 가용금액 미입력 시 (충전 - 사용) 보정
          if (r.ppc_avb_amt === '' || r.ppc_avb_amt === undefined || r.ppc_avb_amt === null) {
            row.ppc_avb_amt = row.ppc_add_amt - row.ppc_use_amt;
          }
          return row;
        });

        setDataCret(prev => [...prev, ...rows]);
        setCretFileName(file.name);
        const modeTxt = mode === 'position' ? '열 위치(A,B,C…) 순서 기준' : '헤더명 기준';
        const noDate = rows.filter(r => !r.ppc_cret_dt).length;
        if (noDate === rows.length) {
          showMsg(`엑셀 ${rows.length}건을 ${modeTxt}으로 불러왔습니다.\n※ 등록일이 모두 비어 있습니다. F열(등록일) 위치/형식을 확인하세요. 빈 등록일은 저장 시 오늘로 처리됩니다.`, 'warning');
        } else if (noDate > 0) {
          showMsg(`엑셀 ${rows.length}건을 ${modeTxt}으로 불러왔습니다. (등록일 누락 ${noDate}건)\n내용 확인 후 저장하세요.`, 'warning');
        } else {
          showMsg(`엑셀 ${rows.length}건을 ${modeTxt}으로 불러왔습니다. 내용 확인 후 저장하세요.`, 'success');
        }
      } catch (err) {
        showMsg('엑셀 파일을 읽을 수 없습니다: ' + err.message, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  }, [canRegister, canPpcard, filters.s_id]);

  const handleCretFileChange = useCallback((e) => {
    const file = e.target.files?.[0];
    if (file) parseCretExcel(file);
    e.target.value = '';
  }, [parseCretExcel]);

  /* 양식 엑셀 생성·저장 */
  const writeCretSample = useCallback(() => {
    const headers = ['발급매장', '카드번호', '총충전금액', '총사용금액', '가용금액', '등록일', '사용여부'];
    const shop = (filters.shop_id && filters.shop_id !== 'ALL') ? filters.shop_id : '001';
    const t = todayStr();
    const sample = [
      [shop, '9410000000001', 50000, 0, 50000, t, 'Y'],
      [shop, '9410000000002', 100000, 30000, 70000, t, 'Y'],
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers, ...sample]);
    ws['!cols'] = headers.map(() => ({ wch: 16 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '선불카드');
    XLSX.writeFile(wb, '선불카드등록_양식.xlsx');
  }, [filters.shop_id]);

  /* 양식 다운로드 (확인 후 다운로드) */
  const downloadCretSample = useCallback(() => {
    setConfirmDlg({
      show: true,
      message: '선불카드 등록 양식(엑셀)을 다운로드하시겠습니까?',
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        writeCretSample();
      },
    });
  }, [writeCretSample]);

  /* 등록 저장 (INSERT) */
  const doSaveCret = useCallback(() => {
    if (!canRegister) { showMsg(canPpcard ? '브랜드 이상 권한만 등록할 수 있습니다.' : '선불카드 관리자 권한이 없어 등록할 수 없습니다.\n관리자에게 권한을 요청하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const rows = dataCret;
    if (!rows.length) { showMsg('등록할 데이터가 없습니다. 신규 또는 엑셀로 추가하세요.', 'warning'); return; }

    // 필수값 검증
    const bad = [];
    rows.forEach((r, i) => {
      if (!String(r.shop_id || '').trim()) bad.push(`${i + 1}행: 발급매장`);
      else if (!String(r.ppc_no || '').trim()) bad.push(`${i + 1}행: 카드번호`);
    });
    if (bad.length) { showMsg('필수값을 입력하세요.\n' + bad.slice(0, 10).join('\n'), 'warning'); return; }

    // 그리드 내 카드번호 중복 검증
    const seen = new Set(); const dup = new Set();
    rows.forEach(r => { const k = String(r.ppc_no).trim(); if (seen.has(k)) dup.add(k); else seen.add(k); });
    if (dup.size) { showMsg('카드번호가 중복되었습니다.\n' + [...dup].slice(0, 10).join(', '), 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${rows.length}건을 등록하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        // 대량 등록은 1,000건씩 청크로 나눠 순차 전송 → 청크마다 별도 트랜잭션 커밋.
        // 504(타임아웃)·단일 거대 트랜잭션 전체 롤백 방지. 앞 청크는 즉시 확정 저장됨.
        const ctrl = new AbortController();
        const CHUNK = 1000;
        const total = rows.length;
        let inserted = 0;
        const okSet = new Set();      // 등록 성공한 카드번호 (그리드에서 제거)
        const allErrors = [];         // 스킵/실패 누적
        let fatal = '';               // 청크 전송 자체 실패 메시지 (있으면 중단)
        setLoading(`등록 중... 0 / ${numFmt(total)}건`);
        try {
          for (let i = 0; i < total; i += CHUNK) {
            const chunk = rows.slice(i, i + CHUNK);
            const to = Math.min(i + CHUNK, total);
            setLoading(`등록 중... ${numFmt(to)} / ${numFmt(total)}건`);
            const payload = chunk.map(r => ({
              shop_id: String(r.shop_id).trim(),
              ppc_no: String(r.ppc_no).trim(),
              ppc_add_amt: Number(r.ppc_add_amt) || 0,
              ppc_use_amt: Number(r.ppc_use_amt) || 0,
              ppc_avb_amt: (r.ppc_avb_amt === '' || r.ppc_avb_amt == null) ? null : (Number(r.ppc_avb_amt) || 0),
              ppc_cret_dt: r.ppc_cret_dt || null,
              live_yn: r.live_yn || 'Y',
            }));
            let res;
            try {
              res = await apiFetchRaw(`${API_BASE}/cardCret`, null, {
                method: 'POST', signal: ctrl.signal,
                body: JSON.stringify({ h_id: filters.h_id, s_id: filters.s_id, rows: payload }),
              });
            } catch (e) {
              if (e.name === 'AbortError') break;       // 취소: 앞 청크는 저장됨
              fatal = `${numFmt(i + 1)}~${numFmt(to)}행 전송 실패: ${e.message}`;
              break;                                     // 이후 청크 중단(앞 청크는 확정 저장됨)
            }
            inserted += res?.inserted || 0;
            (res?.inserted_nos || []).forEach(n => okSet.add(String(n).trim()));
            (res?.errors || []).forEach(er => allErrors.push(er));
          }
        } finally {
          setLoading(false);
        }
        // 등록 성공분만 그리드에서 제거 (실패/스킵분은 수정 후 재시도)
        setDataCret(prev => prev.filter(r => !okSet.has(String(r.ppc_no).trim())));
        if (fatal) {
          showMsg(`등록 ${numFmt(inserted)}건 완료 후 중단되었습니다.\n· ${fatal}\n이미 저장된 건은 유지됩니다. 남은 건을 확인 후 다시 [저장]하세요.`, 'error');
        } else if (allErrors.length) {
          showMsg(`등록 ${numFmt(inserted)}건 완료.\n\n스킵 ${numFmt(allErrors.length)}건 (수정 후 재시도):\n${allErrors.slice(0, 15).join('\n')}`, 'warning');
        } else {
          showMsg(`${numFmt(inserted)}건이 등록되었습니다.`, 'success');
          setCretFileName('');
        }
      },
    });
  }, [canRegister, canPpcard, filters, dataCret, apiFetch]);

  /* ──────────────────────────────────────────────
   * 탭7: 잔액 조정 (기존 카드 증액/감액)
   *   카드번호 입력 → 현재 잔액 자동 조회 → 조정금액(+/−)·사유 입력 → 저장.
   *   저장은 전체 행 단일 트랜잭션(하나라도 실패 시 전부 롤백) — 카드 간 이관(−행 + +행) 부분 반영 방지.
   *   백엔드는 CubeStation 충전(S)/사용(U) 수불과 동일하게 prepaid_card_entry + prepaid_card 갱신.
   * ────────────────────────────────────────────── */
  const COLS_ADJ = useMemo(() => ADJ_FIELDS.map(c =>
    c.key === 'shop_id' ? { ...c, options: shopOptions } : c
  ), [shopOptions]);

  /* 카드 1건 현재 잔액 조회 (행별 AbortController — 같은 행 재입력 시 이전 요청 취소) */
  const lookupAdjCard = useCallback(async (uid, ppcNo) => {
    const no = String(ppcNo || '').trim();
    adjLookupCtrls.current.get(uid)?.abort();
    if (!no) {
      setDataAdj(prev => prev.map(r => r._uid === uid
        ? { ...r, cur_avb: null, after_avb: null, card_shop_nm: '', _found: null, _live: '', _status: '' } : r));
      return;
    }
    const ctrl = new AbortController();
    adjLookupCtrls.current.set(uid, ctrl);
    setDataAdj(prev => prev.map(r => r._uid === uid ? { ...r, _status: '조회 중…' } : r));
    try {
      const d = await apiFetchRaw(`${API_BASE}/cardInfo`,
        { h_id: filters.h_id, ppc_no: no }, { signal: ctrl.signal });
      setDataAdj(prev => prev.map(r => {
        if (r._uid !== uid) return r;
        if (!d?.found) {
          return { ...r, cur_avb: null, after_avb: null, card_shop_nm: '', _found: false, _live: '', _status: '미등록 카드' };
        }
        const avb = Number(d.ppc_avb_amt) || 0;
        return {
          ...r,
          cur_avb: avb,
          after_avb: avb + (Number(r.adj_amt) || 0),
          card_shop_nm: d.shop_nm || d.shop_id || '',
          shop_id: r.shop_id || d.shop_id || '',        // 처리매장 미지정 시 발급매장으로
          _found: true, _live: d.live_yn || 'Y',
          _status: d.live_yn === 'N' ? '사용중지' : '정상',
        };
      }));
    } catch (e) {
      if (e.name === 'AbortError') return;
      setDataAdj(prev => prev.map(r => r._uid === uid ? { ...r, _found: null, _status: '조회 실패' } : r));
    } finally {
      if (adjLookupCtrls.current.get(uid) === ctrl) adjLookupCtrls.current.delete(uid);
    }
  }, [filters.h_id]);

  /* 신규 행 */
  const doNewAdj = useCallback(() => {
    if (!canRegister) { showMsg(canPpcard ? '브랜드 이상 권한만 잔액을 조정할 수 있습니다.' : '선불카드 관리자 권한이 없어 잔액을 조정할 수 없습니다.\n관리자에게 권한을 요청하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const defShop = (filters.shop_id && filters.shop_id !== 'ALL') ? filters.shop_id : '';
    setDataAdj(prev => [...prev, {
      _uid: ++adjUidRef.current, _dirty: true,
      shop_id: defShop, ppc_no: '', card_shop_nm: '', cur_avb: null, adj_amt: 0, after_avb: null, memo: '',
      _found: null, _live: '', _status: '',
    }]);
  }, [canRegister, canPpcard, filters.s_id, filters.shop_id]);

  /* 셀 편집 — 카드번호 변경 시 잔액 자동 조회, 조정금액 변경 시 조정 후 잔액 재계산 (_uid로 원본 매칭) */
  const handleAdjCellChange = useCallback((rowIdx, key, value) => {
    const target = dataAdjRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setDataAdj(prev => prev.map(r => {
      if (r._uid !== target._uid) return r;
      const next = { ...r, [key]: value, _dirty: true };
      if (key === 'adj_amt') {
        next.after_avb = (r.cur_avb === null || r.cur_avb === undefined)
          ? null : (Number(r.cur_avb) || 0) + (Number(value) || 0);
      }
      return next;
    }));
    if (key === 'ppc_no') lookupAdjCard(target._uid, value);
  }, [lookupAdjCard]);

  /* 여러 행 잔액 일괄 조회 — 카드번호를 모아 한 번에 요청 (행별 단건 호출 금지) */
  const lookupAdjCardsBulk = useCallback(async (rows) => {
    const targets = (rows || []).filter(r => String(r.ppc_no || '').trim());
    if (!targets.length) return;
    // 진행 중인 행별 조회·이전 일괄 조회 취소 (중복 요청 방지)
    adjLookupCtrls.current.forEach(c => c.abort());
    adjLookupCtrls.current.clear();
    adjBulkCtrlRef.current?.abort();
    const ctrl = new AbortController();
    adjBulkCtrlRef.current = ctrl;

    const uidSet = new Set(targets.map(r => r._uid));
    const nos = [...new Set(targets.map(r => String(r.ppc_no).trim()))];
    setDataAdj(prev => prev.map(r => uidSet.has(r._uid) ? { ...r, _status: '조회 중…' } : r));
    try {
      const found = new Map();
      const CHUNK = 500;   // 백엔드 IN 절 묶음 단위
      for (let i = 0; i < nos.length; i += CHUNK) {
        const d = await apiFetchRaw(`${API_BASE}/cardInfoBulk`, null, {
          method: 'POST', signal: ctrl.signal,
          body: JSON.stringify({ h_id: filters.h_id, ppc_nos: nos.slice(i, i + CHUNK) }),
        });
        (d?.cards || []).forEach(c => found.set(String(c.ppc_no).trim(), c));
      }
      setDataAdj(prev => prev.map(r => {
        if (!uidSet.has(r._uid)) return r;
        const d = found.get(String(r.ppc_no).trim());
        if (!d) {
          return { ...r, cur_avb: null, after_avb: null, card_shop_nm: '', _found: false, _live: '', _status: '미등록 카드' };
        }
        const avb = Number(d.ppc_avb_amt) || 0;
        return {
          ...r,
          cur_avb: avb,
          after_avb: avb + (Number(r.adj_amt) || 0),
          card_shop_nm: d.shop_nm || d.shop_id || '',
          shop_id: r.shop_id || d.shop_id || '',
          _found: true, _live: d.live_yn || 'Y',
          _status: d.live_yn === 'N' ? '사용중지' : '정상',
        };
      }));
      return found;
    } catch (e) {
      if (e.name === 'AbortError') return null;
      setDataAdj(prev => prev.map(r => uidSet.has(r._uid) ? { ...r, _found: null, _status: '조회 실패' } : r));
      showMsg('잔액 조회 오류: ' + e.message, 'error');
      return null;
    } finally {
      if (adjBulkCtrlRef.current === ctrl) adjBulkCtrlRef.current = null;
    }
  }, [filters.h_id]);

  /* 전체 행 잔액 재조회 */
  const doLookupAllAdj = useCallback(async () => {
    const rows = dataAdjRef.current || [];
    if (!rows.length) { showMsg('조회할 행이 없습니다.', 'warning'); return; }
    setLoading('잔액 조회 중입니다...');
    try { await lookupAdjCardsBulk(rows); } finally { setLoading(false); }
  }, [lookupAdjCardsBulk]);

  /* 엑셀 파싱 → 조정 행으로 추가 후 잔액 일괄 조회 */
  const parseAdjExcel = useCallback((file) => {
    if (!canRegister) { showMsg(canPpcard ? '브랜드 이상 권한만 잔액을 조정할 수 있습니다.' : '선불카드 관리자 권한이 없어 잔액을 조정할 수 없습니다.\n관리자에게 권한을 요청하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: 'array', cellDates: true });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        if (!aoa.length) { showMsg('엑셀에 데이터가 없습니다.', 'warning'); return; }

        const row0 = aoa[0] || [];
        const recognized = row0.map(c => resolveAdjField(c));
        const recognizedCount = recognized.filter(Boolean).length;

        let colMap, dataRows, mode;
        if (recognizedCount >= 2) {
          // ① 헤더명 인식 → 이름 기준 매핑 (열 순서 무관)
          colMap = recognized; dataRows = aoa.slice(1); mode = 'header';
        } else {
          // ② 헤더명 미인식 → 열 위치(A,B,C,D) 순서대로 매핑
          colMap = ADJ_FIELD_ORDER;
          const amtIsText = (() => {
            const v = row0[2];
            return v !== '' && v != null && isNaN(Number(String(v).replace(/[,\s]/g, '')));
          })();
          dataRows = (amtIsText || recognizedCount > 0) ? aoa.slice(1) : aoa;
          mode = 'position';
        }

        const mapped = dataRows.map(arr => {
          const out = {};
          (arr || []).forEach((val, i) => {
            const key = colMap[i];
            if (key && (out[key] === undefined || out[key] === '')) out[key] = val;
          });
          return out;
        }).filter(r => String(r.ppc_no || '').trim());

        if (!mapped.length) {
          showMsg('등록할 데이터가 없습니다.\n양식 열 순서(A=처리매장, B=카드번호, C=조정금액, D=조정사유)로 맞춰주세요.', 'warning');
          return;
        }

        const defShop = (filters.shop_id && filters.shop_id !== 'ALL') ? filters.shop_id : '';
        const rows = mapped.map(r => ({
          _uid: ++adjUidRef.current, _dirty: true,
          shop_id: String(r.shop_id || '').trim() || defShop,
          ppc_no: String(r.ppc_no || '').trim(),
          card_shop_nm: '', cur_avb: null,
          adj_amt: parseAdjAmt(r.adj_amt),
          after_avb: null,
          memo: String(r.memo || '').trim(),
          _found: null, _live: '', _status: '',
        }));

        setDataAdj(prev => [...prev, ...rows]);
        setAdjFileName(file.name);

        // 불러온 행의 현재 잔액을 한 번에 조회 (행별 호출 금지)
        setLoading(`잔액 조회 중... ${numFmt(rows.length)}건`);
        let found = null;
        try { found = await lookupAdjCardsBulk(rows); } finally { setLoading(false); }

        const modeTxt = mode === 'position' ? '열 위치(A,B,C,D) 순서 기준' : '헤더명 기준';
        const noAmt = rows.filter(r => !r.adj_amt).length;
        const noMemo = rows.filter(r => !r.memo).length;
        const notFound = found ? rows.filter(r => !found.has(r.ppc_no)).length : 0;
        const warn = [];
        if (notFound) warn.push(`미등록 카드 ${numFmt(notFound)}건`);
        if (noAmt) warn.push(`조정금액 누락(0) ${numFmt(noAmt)}건`);
        if (noMemo) warn.push(`조정사유 누락 ${numFmt(noMemo)}건`);
        if (warn.length) {
          showMsg(`엑셀 ${numFmt(rows.length)}건을 ${modeTxt}으로 불러왔습니다.\n\n확인이 필요합니다: ${warn.join(' · ')}\n해당 행을 수정하거나 삭제한 뒤 저장하세요.`, 'warning');
        } else {
          showMsg(`엑셀 ${numFmt(rows.length)}건을 ${modeTxt}으로 불러왔습니다. 내용 확인 후 저장하세요.`, 'success');
        }
      } catch (err) {
        showMsg('엑셀 파일을 읽을 수 없습니다: ' + err.message, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  }, [canRegister, canPpcard, filters.s_id, filters.shop_id, lookupAdjCardsBulk]);

  const handleAdjFileChange = useCallback((e) => {
    const file = e.target.files?.[0];
    if (file) parseAdjExcel(file);
    e.target.value = '';
  }, [parseAdjExcel]);

  /* 조정 양식 엑셀 — 이관 예시(−행 + +행 한 쌍) 포함 */
  const downloadAdjSample = useCallback(() => {
    setConfirmDlg({
      show: true,
      message: '잔액 조정 양식(엑셀)을 다운로드하시겠습니까?',
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const headers = ['처리매장', '카드번호', '조정금액', '조정사유'];
        const shop = (filters.shop_id && filters.shop_id !== 'ALL') ? filters.shop_id : '001';
        const sample = [
          [shop, '9410000000001', -50000, '카드 잔액 이관 (9410000000002 으로)'],
          [shop, '9410000000002', 50000, '카드 잔액 이관 (9410000000001 에서)'],
          [shop, '9410000000003', 10000, '고객 보상 증액'],
        ];
        const ws = XLSX.utils.aoa_to_sheet([headers, ...sample]);
        ws['!cols'] = [{ wch: 14 }, { wch: 20 }, { wch: 14 }, { wch: 36 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, '잔액조정');
        XLSX.writeFile(wb, '선불카드_잔액조정_양식.xlsx');
      },
    });
  }, [filters.shop_id]);

  /* 선택 행 삭제 — 조정은 전체 성공/전체 롤백이라 문제 행을 걷어낼 수단이 필요 */
  const doDeleteAdjRow = useCallback(() => {
    if (!canRegister) { showMsg(canPpcard ? '브랜드 이상 권한만 잔액을 조정할 수 있습니다.' : '선불카드 관리자 권한이 없어 잔액을 조정할 수 없습니다.\n관리자에게 권한을 요청하세요.', 'warning'); return; }
    const rows = dataAdjRef.current || [];
    if (!rows.length) { showMsg('삭제할 데이터가 없습니다.', 'warning'); return; }
    const target = rows.find(r => r._uid === adjSelUid);
    if (!target) { showMsg('삭제할 행을 먼저 선택하세요.', 'warning'); return; }
    setDataAdj(prev => prev.filter(r => r._uid !== adjSelUid));
    setAdjSelUid(null);
  }, [canRegister, canPpcard, adjSelUid]);

  /* 저장할 수 없는 행(미등록·사용중지·잔액부족·필수값 누락) 일괄 제거 */
  const adjBadRows = useMemo(() => dataAdj.filter(r =>
    r._found === false || r._live === 'N'
    || !String(r.ppc_no || '').trim() || !String(r.shop_id || '').trim()
    || !(Number(r.adj_amt) || 0) || !String(r.memo || '').trim()
    || (r.after_avb !== null && r.after_avb !== undefined && Number(r.after_avb) < 0)
  ), [dataAdj]);

  const doRemoveBadAdjRows = useCallback(() => {
    const bad = new Set(adjBadRows.map(r => r._uid));
    if (!bad.size) { showMsg('제거할 오류 행이 없습니다.', 'info'); return; }
    setConfirmDlg({
      show: true,
      type: 'warning',
      message: `저장할 수 없는 ${numFmt(bad.size)}건을 목록에서 제거하시겠습니까?\n(화면에서만 빠지며 카드 잔액은 변경되지 않습니다.)`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setDataAdj(prev => prev.filter(r => !bad.has(r._uid)));
        setAdjSelUid(null);
      },
    });
  }, [adjBadRows]);

  /* 저장 (증액/감액 수불) */
  const doSaveAdjust = useCallback(() => {
    if (!canRegister) { showMsg(canPpcard ? '브랜드 이상 권한만 잔액을 조정할 수 있습니다.' : '선불카드 관리자 권한이 없어 잔액을 조정할 수 없습니다.\n관리자에게 권한을 요청하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const rows = dataAdj;
    if (!rows.length) { showMsg('조정할 데이터가 없습니다. 신규 버튼으로 행을 추가하거나 엑셀을 업로드하세요.', 'warning'); return; }
    if (rows.length > ADJ_MAX_ROWS) {
      showMsg(`한 번에 조정할 수 있는 건수는 최대 ${numFmt(ADJ_MAX_ROWS)}건입니다. (현재 ${numFmt(rows.length)}건)\n파일을 나눠서 저장하세요.`, 'warning');
      return;
    }

    const bad = [];
    rows.forEach((r, i) => {
      const n = i + 1;
      const no = String(r.ppc_no || '').trim();
      if (!no) bad.push(`${n}행: 카드번호를 입력하세요.`);
      else if (!String(r.shop_id || '').trim()) bad.push(`${n}행: 처리매장을 선택하세요. (${no})`);
      else if (!(Number(r.adj_amt) || 0)) bad.push(`${n}행: 조정금액은 0이 될 수 없습니다. (${no})`);
      else if (!String(r.memo || '').trim()) bad.push(`${n}행: 조정사유를 입력하세요. (${no})`);
      else if (r._found !== true) bad.push(`${n}행: 카드 잔액이 확인되지 않았습니다. [잔액 조회] 후 저장하세요. (${no})`);
      else if (r._live === 'N') bad.push(`${n}행: 사용중지된 카드는 조정할 수 없습니다. (${no})`);
      else if (Number(r.after_avb) < 0) bad.push(`${n}행: 감액 후 잔액이 음수가 됩니다. (${no})`);
    });
    if (bad.length) {
      const more = bad.length > 10 ? `\n… 외 ${numFmt(bad.length - 10)}건` : '';
      showMsg(`저장할 수 없는 행이 ${numFmt(bad.length)}건 있습니다. 조정은 전체가 함께 처리되므로 모두 해결해야 저장됩니다.\n\n${bad.slice(0, 10).join('\n')}${more}\n\n해당 행을 고치거나 [오류 행 제거] 버튼으로 목록에서 빼고 저장하세요.`, 'warning');
      return;
    }

    const plus  = rows.reduce((s, r) => s + Math.max(Number(r.adj_amt) || 0, 0), 0);
    const minus = rows.reduce((s, r) => s + Math.max(-(Number(r.adj_amt) || 0), 0), 0);
    setConfirmDlg({
      show: true,
      message: `${rows.length}건을 조정하시겠습니까?\n증액 ${numFmt(plus)}원 / 감액 ${numFmt(minus)}원\n조정일자: ${adjDate}`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('잔액 조정 중입니다. 잠시만 기다려주세요...');
        try {
          const payload = rows.map(r => ({
            shop_id: String(r.shop_id).trim(),
            ppc_no: String(r.ppc_no).trim(),
            adj_amt: Number(r.adj_amt) || 0,
            memo: String(r.memo || '').trim(),
          }));
          const res = await apiFetch(`${API_BASE}/cardAdjust`, null, {
            method: 'POST',
            body: JSON.stringify({ h_id: filters.h_id, s_id: filters.s_id, bsn_dt: adjDate, rows: payload }),
          });
          if (!res) return;
          if (res.errors?.length) {
            showMsg(`조정이 취소되었습니다. (전체 미반영)\n\n${res.errors.slice(0, 15).join('\n')}`, 'warning');
            return;
          }
          const lines = (res.results || []).slice(0, 10)
            .map(x => `${x.ppc_no}: ${numFmt(x.avb_before)}원 → ${numFmt(x.avb_after)}원`);
          const more = (res.results || []).length > 10 ? `\n… 외 ${numFmt(res.results.length - 10)}건` : '';
          showMsg(`${numFmt(res.adjusted)}건 조정 완료\n\n${lines.join('\n')}${more}`, 'success');
          setDataAdj([]);
          setAdjFileName('');
        } catch (e) {
          showMsg('잔액 조정 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [canRegister, canPpcard, filters, dataAdj, adjDate, apiFetch]);

  /* ── 버튼 핸들러 ── */
  const onButton = useCallback((action) => {
    if (action === 'new') { if (activeTab === 'adjust') doNewAdj(); else doNewCard(); }
    if (action === 'search') doSearch();
    if (action === 'delete') { if (activeTab === 'adjust') doDeleteAdjRow(); }
    if (action === 'save') {
      if (activeTab === 'cret') doSaveCret();
      else if (activeTab === 'adjust') doSaveAdjust();
      else doSave();
    }
    if (action === 'close') onClose?.();
  }, [doNewCard, doNewAdj, doSearch, doSave, doSaveCret, doSaveAdjust, doDeleteAdjRow, activeTab, onClose]);

  /* ── 탭4 셀 편집 (live_yn 토글) ── */
  const handleTab4CellEdit = useCallback((rowIdx, key, value) => {
    // rawTab4에서 실제 인덱스를 찾아야 함 (필터 적용 때문)
    const displayRow = dataTab4[rowIdx];
    const realIdx = rawTab4.indexOf(displayRow);
    if (realIdx < 0) return;

    const updated = [...rawTab4];
    updated[realIdx] = { ...updated[realIdx], [key]: value };
    setRawTab4(updated);
    setModifiedTab4(prev => new Set(prev).add(realIdx));
  }, [dataTab4, rawTab4]);

  /* ── 탭5 셀 편집 ── */
  const handleTab5CellEdit = useCallback((rowIdx, key, value) => {
    if (!canPpcard) { showMsg('선불카드 관리자 권한이 없어 변경할 수 없습니다.', 'warning'); return; }
    const updated = [...dataTab5];
    updated[rowIdx] = { ...updated[rowIdx], [key]: value };
    setDataTab5(updated);
    setModifiedTab5(prev => new Set(prev).add(rowIdx));
  }, [dataTab5, canPpcard]);

  /* ── 팝업 전용 조회 (popupCtrlRef 사용, 메인 화면 apiFetch와 분리) ── */
  const fetchPopupData = useCallback(async (hId, ppcNo, fmDt, toDt) => {
    popupCtrlRef.current?.abort();
    const ctrl = new AbortController();
    popupCtrlRef.current = ctrl;
    setPopupLoading(true);
    try {
      const data = await apiFetchRaw(`${API_BASE}/cardEntryPop`, {
        h_id: hId,
        ppc_no: ppcNo,
        fm_dt: fmDt,
        to_dt: toDt,
      }, { signal: ctrl.signal });
      setPopupData(data);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('세부내역 조회 오류: ' + e.message, 'error');
    } finally {
      setPopupLoading(false);
    }
  }, []);

  /* ── 탭4 더블클릭 → 팝업 조회 ── */
  const handleTab4DblClick = useCallback((row) => {
    if (!row?.pc_ppc_no) return;
    setConfirmDlg({
      show: true,
      message: `카드번호: ${row.pc_ppc_no}\n\n상세내역을 조회 하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));

        // 3개월 전 ~ 오늘 (PB 팝업 초기값과 동일)
        const today = new Date();
        const threeMonthsAgo = new Date(today.getFullYear(), today.getMonth() - 3, 1);
        const fmDt = threeMonthsAgo.toISOString().substring(0, 10);
        const toDt = today.toISOString().substring(0, 10);

        setPopupCardNo(row.pc_ppc_no);
        setPopupDates({ fromDate: fmDt, toDate: toDt });
        setPopupOpen(true);
        fetchPopupData(filters.h_id, row.pc_ppc_no, fmDt, toDt);
      },
    });
  }, [filters.h_id, fetchPopupData]);

  /* ── 팝업 내 재조회 ── */
  const doPopupSearch = useCallback(() => {
    if (!popupCardNo) return;
    fetchPopupData(filters.h_id, popupCardNo, popupDates.fromDate, popupDates.toDate);
  }, [filters.h_id, popupCardNo, popupDates, fetchPopupData]);

  /* ── 탭5 컬럼: Y/N 체크박스 토글 ── */
  const COLS_TAB5 = useMemo(() => [
    ...COLS_TAB5_BASE,
    ...TAB5_TOGGLE_KEYS.map(({ key, label }) => ({
      key,
      label,
      width: 130,
      align: 'center',
      format: (v, row, rowIdx) => {
        const isOn = v === 'Y';
        return (
          <label className="toggle-switch" onClick={(e) => e.stopPropagation()}>
            <input
              type="checkbox"
              checked={isOn}
              onChange={() => handleTab5CellEdit(rowIdx, key, isOn ? 'N' : 'Y')}
            />
            <span className="toggle-track">
              <span className="toggle-text on">ON</span>
              <span className="toggle-text off">OFF</span>
            </span>
          </label>
        );
      },
    })),
  ], [handleTab5CellEdit]);

  /* ── 현재 탭에 저장 가능 여부 ── */
  const canSave = ((activeTab === 'card' || activeTab === 'config') && canPpcard)
    || ((activeTab === 'cret' || activeTab === 'adjust') && canRegister);
  const isAdminTab = activeTab === 'config';

  /* ── 탭 변경 시 searched 초기화 ── */
  const handleTabChange = useCallback((tabKey) => {
    setActiveTab(tabKey);
    setSearched(false);
  }, []);

  /* ── 시간 옵션 ── */
  const hourOptions = useMemo(() =>
    Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
  , []);


  const filterBoxStyle = {
    display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px',
    background: '#f5f5f5', borderBottom: '1px solid #e0e0e0', fontSize: 12,
    flexWrap: 'wrap',
  };

  const getCurrentData = () => {
    switch (activeTab) {
      case 'usage':  return dataTab1;
      case 'entry':  return dataTab2;
      case 'sum':    return dataTab3;
      case 'card':   return dataTab4;
      case 'config': return dataTab5;
      case 'cret':   return dataCret;
      case 'adjust': return dataAdj;
      default: return [];
    }
  };

  const getCurrentColumns = () => {
    switch (activeTab) {
      case 'usage':  return COLS_TAB1;
      case 'entry':  return COLS_TAB2;
      case 'sum':    return COLS_TAB3;
      case 'card':   return COLS_TAB4;
      case 'config': return COLS_TAB5;
      case 'cret':   return COLS_CRET;
      case 'adjust': return COLS_ADJ;
      default: return [];
    }
  };

  const getGridId = () => {
    switch (activeTab) {
      case 'usage':  return 'dw_1';
      case 'entry':  return 'dw_2';
      case 'sum':    return 'dw_3';
      case 'card':   return 'dw_4';
      case 'config': return 'dw_5';
      case 'cret':   return 'dw_6';
      case 'adjust': return 'dw_7';
      default: return 'dw_1';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ★ 2줄 레이아웃: 1열 브랜드/매장 + 5개 버튼(우측 끝), 2열 기간 등 화면별 조건 */}
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{
            new: (activeTab === 'cret' || activeTab === 'adjust') && canRegister,
            search: activeTab !== 'cret' && activeTab !== 'adjust',
            delete: activeTab === 'adjust' && canRegister,
            save: canSave,
            close: true,
          }}
          onButton={onButton}
        >
          {activeTab === 'cret' ? (
            /* 등록 탭: 엑셀 업로드 / 양식 다운로드 */
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => cretFileRef.current?.click()} disabled={!canRegister}
                style={{ padding: '5px 14px', fontSize: 12, fontWeight: 600, border: '1px solid #2563eb',
                  borderRadius: 4, background: canRegister ? '#eff6ff' : '#f1f5f9',
                  color: canRegister ? '#1d4ed8' : '#94a3b8', cursor: canRegister ? 'pointer' : 'not-allowed' }}>
                📥 엑셀 불러오기
              </button>
              <button type="button" onClick={downloadCretSample}
                style={{ padding: '5px 14px', fontSize: 12, fontWeight: 600, border: '1px solid #22c55e',
                  borderRadius: 4, background: '#f0fdf4', color: '#15803d', cursor: 'pointer' }}>
                양식 다운로드
              </button>
              <input ref={cretFileRef} type="file" accept=".xlsx,.xls,.csv"
                style={{ display: 'none' }} onChange={handleCretFileChange} />
              <span style={{ fontSize: 11, color: '#6b7280' }}>
                신규 버튼으로 행 추가 또는 엑셀 업로드 후 저장하세요.
              </span>
            </div>
          ) : activeTab === 'adjust' ? (
            /* 잔액 조정 탭: 조정 영업일 + 엑셀 일괄 등록 */
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <SingleDatePicker value={adjDate} onChange={setAdjDate} label="조정일자" />
              <button type="button" onClick={() => adjFileRef.current?.click()} disabled={!canRegister}
                style={{ padding: '5px 14px', fontSize: 12, fontWeight: 600, border: '1px solid #2563eb',
                  borderRadius: 4, background: canRegister ? '#eff6ff' : '#f1f5f9',
                  color: canRegister ? '#1d4ed8' : '#94a3b8', cursor: canRegister ? 'pointer' : 'not-allowed' }}>
                📥 엑셀 불러오기
              </button>
              <button type="button" onClick={downloadAdjSample}
                style={{ padding: '5px 14px', fontSize: 12, fontWeight: 600, border: '1px solid #22c55e',
                  borderRadius: 4, background: '#f0fdf4', color: '#15803d', cursor: 'pointer' }}>
                양식 다운로드
              </button>
              <input ref={adjFileRef} type="file" accept=".xlsx,.xls,.csv"
                style={{ display: 'none' }} onChange={handleAdjFileChange} />
              <span style={{ fontSize: 11, color: '#6b7280' }}>
                신규 버튼으로 행 추가 또는 엑셀 업로드 후 저장하세요.
              </span>
            </div>
          ) : (
            <>
              <DateRangePicker
                fromDate={dates.fromDate}
                toDate={dates.toDate}
                onChange={setDates}
                label="기간"
              />
              {/* 탭4에서만 "전체 조회" 체크박스 표시 */}
              {activeTab === 'card' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#d32f2f', fontSize: 12, marginLeft: 8 }}>
                  <input
                    type="checkbox"
                    checked={allDateSearch}
                    onChange={(e) => setAllDateSearch(e.target.checked)}
                  />
                  전체 조회
                </label>
              )}
            </>
          )}
        </PageToolbar>
      </div>

      {/* ── 탭 바 ── */}
      <div className="tab-header">
        {/* PB ue_security: 선불카드 관리 권한(ppcard_admin_yn)이 없으면 '매장별 환경 설정' 탭을 숨김 */}
        {TAB_LIST.filter(t => t.key !== 'config' || canPpcard).map(t => (
          <button type="button" key={t.key} className={`tab-btn ${activeTab === t.key ? 'active' : ''}`} onClick={() => handleTabChange(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── 탭1 필터: PP카드 검색 ── */}
      {activeTab === 'usage' && (
        <div style={filterBoxStyle}>
          <ClearableInput
            value={tab1CardFilter}
            onChange={(e) => setTab1CardFilter(e.target.value)}
            onClear={() => setTab1CardFilter('')}
            placeholder="PP카드 검색" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 180 }}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 12, fontWeight: 600, cursor: 'pointer' }}
            title={'POS 결제 창에서 선불카드 금액은 빠졌지만 주문이 저장·전송되지 않아\n'
              + '위 목록에 나오지 않는 사용 건을 함께 보여줍니다. (POS 선불카드 조회의 \'미승인\' 내역)\n'
              + '· 주문 없음: 차감만 되고 연결된 주문이 없음\n'
              + '· 주문 취소됨: 연결된 주문(결제)이 취소됐는데 카드 금액은 돌려주지 않음\n'
              + '취소된 사용과 잔액 조정은 제외됩니다. 오늘 주문은 POS 전송 전이면 잠시 미연결로 보일 수 있습니다.'}>
            <input type="checkbox" checked={tab1IncOrphan}
              onChange={(e) => setTab1IncOrphan(e.target.checked)} />
            주문 미연결 사용 포함
          </label>
          {tab1IncOrphan && searched && (
            <span style={{ fontSize: 11, color: tab1OrphanSum.cnt ? '#c2410c' : '#6b7280' }}>
              {tab1OrphanSum.cnt
                ? `미연결 ${numFmt(tab1OrphanSum.cnt)}건 · ${numFmt(tab1OrphanSum.amt)}원`
                : '미연결 사용 건이 없습니다.'}
            </span>
          )}
        </div>
      )}

      {/* ── 탭2 필터: 카드검색, 시간대, 결제수단, 승인여부 ── */}
      {activeTab === 'entry' && (
        <div style={filterBoxStyle}>
          <ClearableInput
            value={tab2CardFilter}
            onChange={(e) => setTab2CardFilter(e.target.value)}
            onClear={() => setTab2CardFilter('')}
            placeholder="PP카드 검색" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 180 }}
          />
          <span style={{ marginLeft: 8, fontWeight: 600 }}>시간대</span>
          <select value={tab2FmHour} onChange={(e) => setTab2FmHour(e.target.value)}
            style={{ ...INPUT_STYLE }}>
            {hourOptions.map(h => <option key={h} value={h}>{h}</option>)}
          </select>
          <span>~~</span>
          <select value={tab2ToHour} onChange={(e) => setTab2ToHour(e.target.value)}
            style={{ ...INPUT_STYLE }}>
            {hourOptions.map(h => <option key={h} value={h}>{h}</option>)}
          </select>
          <span style={{ marginLeft: 12, fontWeight: 600 }}>결제수단</span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <input type="checkbox" checked={tab2PayType.cash}
              onChange={(e) => setTab2PayType(p => ({ ...p, cash: e.target.checked }))} />현금
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <input type="checkbox" checked={tab2PayType.card}
              onChange={(e) => setTab2PayType(p => ({ ...p, card: e.target.checked }))} />카드
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <input type="checkbox" checked={tab2PayType.online}
              onChange={(e) => setTab2PayType(p => ({ ...p, online: e.target.checked }))} />온라인
          </label>
          <span style={{ marginLeft: 12, fontWeight: 600 }}>승인여부</span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <input type="radio" name="apv" checked={tab2ApvFilter === 'all'} onChange={() => setTab2ApvFilter('all')} />전체
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <input type="radio" name="apv" checked={tab2ApvFilter === 'approved'} onChange={() => setTab2ApvFilter('approved')} />승인
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <input type="radio" name="apv" checked={tab2ApvFilter === 'unapproved'} onChange={() => setTab2ApvFilter('unapproved')} />미승인
          </label>
        </div>
      )}

      {/* ── 탭4 필터: PP카드 검색, 사용여부 라디오 ── */}
      {activeTab === 'card' && (
        <div style={filterBoxStyle}>
          <ClearableInput
            value={tab4CardFilter}
            onChange={(e) => setTab4CardFilter(e.target.value)}
            onClear={() => setTab4CardFilter('')}
            placeholder="PP카드 검색" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 180 }}
          />
          <span style={{ marginLeft: 12, fontWeight: 600 }}>사용여부</span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <input type="radio" name="useFilter" checked={tab4UseFilter === 'all'} onChange={() => setTab4UseFilter('all')} />전체
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <input type="radio" name="useFilter" checked={tab4UseFilter === 'use'} onChange={() => setTab4UseFilter('use')} />사용
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <input type="radio" name="useFilter" checked={tab4UseFilter === 'unused'} onChange={() => setTab4UseFilter('unused')} />미사용
          </label>
          <span style={{ marginLeft: 16, color: '#d32f2f', fontSize: 11 }}>
            ※조회 카드를 더블클릭 시 충전, 사용 상세내역을 조회합니다.
          </span>
        </div>
      )}

      {/* ── 탭6 등록: 정보 바 ── */}
      {activeTab === 'cret' && (
        <div style={filterBoxStyle}>
          {!canRegister ? (
            <span style={{ color: '#d32f2f', fontWeight: 600 }}>
              ※ 선불카드 등록은 <b>브랜드 이상 권한</b>과 <b>선불카드 관리자</b> 권한이 모두 있어야 합니다.
              {isBrandLevel && !canPpcard && ' (선불카드 관리자 권한이 없습니다)'}
              {!isBrandLevel && ' (지사·매장·업로드전용 사용자는 등록할 수 없습니다)'}
            </span>
          ) : (
            <>
              <span style={{ fontWeight: 600 }}>총 {dataCret.length}건</span>
              {cretFileName && <span style={{ color: '#6b7280' }}>· {cretFileName}</span>}
              <button type="button" onClick={() => { setDataCret([]); setCretFileName(''); }}
                style={{ padding: '3px 12px', fontSize: 11, fontWeight: 600, border: '1px solid #fca5a5',
                  borderRadius: 4, background: '#fff', color: '#dc2626', cursor: 'pointer' }}>
                초기화
              </button>

              {/* 도움말 버튼 + 팝오버 */}
              <span style={{ position: 'relative', display: 'inline-block' }}>
                <button type="button" onClick={() => setCretHelpOpen(o => !o)}
                  style={{ padding: '3px 12px', fontSize: 11, fontWeight: 600,
                    border: `1px solid ${cretHelpOpen ? '#2563eb' : '#cbd5e1'}`, borderRadius: 4,
                    background: cretHelpOpen ? '#eff6ff' : '#fff', color: '#2563eb', cursor: 'pointer' }}>
                  ❓ 도움말
                </button>
                {cretHelpOpen && (
                  <>
                    {/* 바깥 클릭 시 닫힘 */}
                    <div onClick={() => setCretHelpOpen(false)}
                      style={{ position: 'fixed', inset: 0, zIndex: 9998 }} />
                    <div style={{
                      position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 9999, width: 440,
                      background: '#fff', border: '1px solid #d1d5db', borderRadius: 8,
                      boxShadow: '0 8px 24px rgba(0,0,0,0.18)', padding: '12px 14px',
                      fontSize: 12, color: '#374151', lineHeight: 1.6, textAlign: 'left',
                    }}>
                      <div style={{ fontWeight: 700, color: '#111827', marginBottom: 6 }}>선불카드 등록 도움말</div>
                      <ul style={{ margin: '0 0 8px', paddingLeft: 16 }}>
                        <li>발급매장 · 카드번호는 <b>필수</b>입니다.</li>
                        <li>가용금액 미입력 시 <b>(총충전 − 총사용)</b>으로 자동 계산됩니다.</li>
                        <li>등록일 미입력 시 저장할 때 <b>오늘 날짜</b>로 처리됩니다.</li>
                      </ul>
                      <div style={{ fontWeight: 700, color: '#111827', margin: '8px 0 4px' }}>엑셀 업로드 — 열 순서</div>
                      <div style={{ color: '#6b7280', marginBottom: 6 }}>
                        헤더명이 달라도 아래 열 위치(A~G)로 인식합니다. (헤더가 인식되면 순서와 무관하게 이름으로 매핑)
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, max-content)', gap: '3px 18px' }}>
                        <span><b>A</b> · 발급매장</span><span><b>B</b> · 카드번호</span>
                        <span><b>C</b> · 총충전금액</span><span><b>D</b> · 총사용금액</span>
                        <span><b>E</b> · 가용금액</span><span><b>F</b> · 등록일</span>
                        <span><b>G</b> · 사용</span>
                      </div>
                    </div>
                  </>
                )}
              </span>
            </>
          )}
        </div>
      )}

      {/* ── 탭5 매장별 환경설정: 권한 안내 ── */}
      {activeTab === 'config' && !canPpcard && (
        <div style={filterBoxStyle}>
          <span style={{ color: '#d32f2f', fontWeight: 600 }}>
            ※ 매장별 환경설정 변경은 <b>선불카드 관리자</b> 권한이 있어야 합니다. 조회만 가능합니다.
          </span>
        </div>
      )}

      {/* ── 탭7 잔액 조정: 정보 바 ── */}
      {activeTab === 'adjust' && (
        <div style={filterBoxStyle}>
          {!canRegister ? (
            <span style={{ color: '#d32f2f', fontWeight: 600 }}>
              ※ 잔액 조정은 <b>브랜드 이상 권한</b>과 <b>선불카드 관리자</b> 권한이 모두 있어야 합니다.
              {isBrandLevel && !canPpcard && ' (선불카드 관리자 권한이 없습니다)'}
              {!isBrandLevel && ' (지사·매장·업로드전용 사용자는 조정할 수 없습니다)'}
            </span>
          ) : (
            <>
              <span style={{ fontWeight: 600 }}>총 {numFmt(dataAdj.length)}건</span>
              {adjFileName && <span style={{ color: '#6b7280' }}>· {adjFileName}</span>}
              <button type="button" onClick={() => { setDataAdj([]); setAdjFileName(''); }}
                style={{ padding: '3px 12px', fontSize: 11, fontWeight: 600, border: '1px solid #fca5a5',
                  borderRadius: 4, background: '#fff', color: '#dc2626', cursor: 'pointer' }}>
                초기화
              </button>
              <button type="button" onClick={doLookupAllAdj}
                style={{ padding: '3px 12px', fontSize: 11, fontWeight: 600, border: '1px solid #2563eb',
                  borderRadius: 4, background: '#eff6ff', color: '#1d4ed8', cursor: 'pointer' }}>
                🔍 잔액 조회
              </button>
              {adjBadRows.length > 0 && (
                <button type="button" onClick={doRemoveBadAdjRows}
                  style={{ padding: '3px 12px', fontSize: 11, fontWeight: 600, border: '1px solid #f59e0b',
                    borderRadius: 4, background: '#fffbeb', color: '#b45309', cursor: 'pointer' }}>
                  ⚠ 오류 행 제거 ({numFmt(adjBadRows.length)})
                </button>
              )}

              {/* 도움말 버튼 + 팝오버 */}
              <span style={{ position: 'relative', display: 'inline-block' }}>
                <button type="button" onClick={() => setAdjHelpOpen(o => !o)}
                  style={{ padding: '3px 12px', fontSize: 11, fontWeight: 600,
                    border: `1px solid ${adjHelpOpen ? '#2563eb' : '#cbd5e1'}`, borderRadius: 4,
                    background: adjHelpOpen ? '#eff6ff' : '#fff', color: '#2563eb', cursor: 'pointer' }}>
                  ❓ 도움말
                </button>
                {adjHelpOpen && (
                  <>
                    <div onClick={() => setAdjHelpOpen(false)}
                      style={{ position: 'fixed', inset: 0, zIndex: 9998 }} />
                    <div style={{
                      position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 9999, width: 480,
                      background: '#fff', border: '1px solid #d1d5db', borderRadius: 8,
                      boxShadow: '0 8px 24px rgba(0,0,0,0.18)', padding: '12px 14px',
                      fontSize: 12, color: '#374151', lineHeight: 1.6, textAlign: 'left',
                    }}>
                      <div style={{ fontWeight: 700, color: '#111827', marginBottom: 6 }}>잔액 조정 도움말</div>
                      <ul style={{ margin: '0 0 8px', paddingLeft: 16 }}>
                        <li>카드번호를 입력하면 <b>현재 가용금액</b>이 자동 조회됩니다. 미등록·사용중지 카드는 조정할 수 없습니다.</li>
                        <li>조정금액: <b>양수(+)는 증액, 음수(−)는 감액</b>. 감액은 현재 가용금액 이내에서만 가능합니다.</li>
                        <li><b>조정사유는 필수</b>이며 카드 상세내역의 메모로 남습니다.</li>
                        <li>처리매장은 수불 내역에 기록되는 매장입니다. 비워두면 카드 발급매장으로 채워집니다.</li>
                        <li>행을 클릭하고 상단 <b>삭제</b> 버튼을 누르면 그 행만 목록에서 빠집니다.
                            저장할 수 없는 행이 있으면 <b>오류 행 제거</b> 버튼이 나타납니다.</li>
                      </ul>
                      <div style={{ fontWeight: 700, color: '#111827', margin: '8px 0 4px' }}>카드 간 잔액 이관</div>
                      <div style={{ marginBottom: 8 }}>
                        보내는 카드에 <b>−금액</b>, 받는 카드에 <b>+금액</b> 두 행을 넣고 한 번에 저장하세요.
                        저장은 전체 행이 하나로 처리되어 <b>한 건이라도 실패하면 모두 반영되지 않습니다.</b>
                      </div>
                      <div style={{ fontWeight: 700, color: '#111827', margin: '8px 0 4px' }}>엑셀 업로드 — 열 순서</div>
                      <div style={{ color: '#6b7280', marginBottom: 6 }}>
                        헤더명이 달라도 아래 열 위치(A~D)로 인식합니다. (헤더가 인식되면 순서와 무관하게 이름으로 매핑)
                        불러오면 카드별 현재 잔액을 한 번에 조회합니다.
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, max-content)', gap: '3px 18px', marginBottom: 8 }}>
                        <span><b>A</b> · 처리매장</span><span><b>B</b> · 카드번호</span>
                        <span><b>C</b> · 조정금액 (감액은 −)</span><span><b>D</b> · 조정사유</span>
                      </div>
                      <div style={{ color: '#6b7280', marginBottom: 8 }}>
                        한 번에 최대 <b>{numFmt(ADJ_MAX_ROWS)}건</b>까지 저장할 수 있습니다. 그보다 많으면 파일을 나눠 저장하세요.
                      </div>
                      <div style={{ fontWeight: 700, color: '#111827', margin: '8px 0 4px' }}>처리 방식</div>
                      <div style={{ color: '#6b7280' }}>
                        POS 충전/사용과 같은 방식으로 수불 내역이 생성됩니다. 증액은 충전 내역, 감액은 사용 내역으로 남고
                        결제구분은 <b>조정</b>으로 표시됩니다. 적립 세부 내역(증액)·매장별 합계·카드 발행 현황 더블클릭 상세에서 확인할 수 있습니다.
                      </div>
                    </div>
                  </>
                )}
              </span>
              <span style={{ color: '#d32f2f', fontSize: 11 }}>
                ※ 저장 시 전체 행이 한 번에 처리됩니다. 한 건이라도 실패하면 모두 반영되지 않습니다.
              </span>
            </>
          )}
        </div>
      )}

      {/* ── 그리드 영역 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId={getGridId()}
          columns={getCurrentColumns()}
          data={getCurrentData()}
          showFooter
          fitWidth={activeTab !== 'sum'}
          excelName={`선불카드_${TAB_LIST.find(t => t.key === activeTab)?.label || ''}`}
          emptyMessage={
            activeTab === 'cret'
              ? '신규 버튼을 누르거나 엑셀을 업로드하세요.'
              : activeTab === 'adjust'
                ? '신규 버튼을 눌러 조정할 카드를 추가하세요.'
                : (searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.')
          }
          cancelField={activeTab === 'entry' ? 'live_yn' : undefined}
          rowClassName={activeTab === 'usage' ? (row) => (row.orphan_st ? 'grid-row-warn' : '') : undefined}
          onCellChange={activeTab === 'cret' ? handleCretCellChange
            : activeTab === 'adjust' ? handleAdjCellChange : undefined}
          onRowClick={activeTab === 'adjust' ? (row) => setAdjSelUid(row?._uid ?? null) : undefined}
          onRowDblClick={activeTab === 'card' ? (row) => handleTab4DblClick(row) : undefined}
        />
      </div>

      {/* ── 팝업: 선불카드 세부내역 ── */}
      {popupOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.4)', zIndex: 9000,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{
            background: '#fff', borderRadius: 8, width: '90vw', maxWidth: 1100,
            height: '80vh', display: 'flex', flexDirection: 'column',
            boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
          }}>
            {/* 팝업 헤더 */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '12px 16px', borderBottom: '1px solid #e0e0e0', background: '#f5f5f5',
              borderRadius: '8px 8px 0 0',
            }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                선불카드 세부내역 — {popupCardNo}
              </div>
              <button type="button" onClick={() => setPopupOpen(false)} style={{
                background: '#e0e0e0', border: 'none', borderRadius: 4,
                padding: '4px 12px', cursor: 'pointer', fontSize: 12,
              }}>닫기</button>
            </div>
            {/* 팝업 조회 조건 */}
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px',
              borderBottom: '1px solid #eee', fontSize: 12,
            }}>
              <DateRangePicker
                fromDate={popupDates.fromDate}
                toDate={popupDates.toDate}
                onChange={setPopupDates}
                label="기간"
              />
              <button type="button" onClick={doPopupSearch} style={{
                background: '#1976d2', color: '#fff', border: 'none', borderRadius: 4,
                padding: '4px 14px', cursor: 'pointer', fontSize: 12,
              }}>조회</button>
            </div>
            {/* 팝업 그리드 */}
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
              <DataGrid
                menuId={MENU_ID}
                gridId="dw_pop"
                columns={COLS_POP}
                data={popupData}
                showFooter
                excelName={`선불카드_세부내역_${popupCardNo}`}
                emptyMessage={popupData.length === 0 ? '조회 결과가 없습니다.' : ''}
                cancelField="live_yn"
              />
              <LoadingOverlay show={popupLoading} />
            </div>
          </div>
        </div>
      )}

      <LoadingOverlay show={!!loading} message={typeof loading === 'string' ? loading : '조회 중...'} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default PrepaidCardRtv;
