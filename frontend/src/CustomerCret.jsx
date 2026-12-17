/**
 * 고객 관리 등록 (CustomerCret.jsx)
 * PB w_customer_cret / d_customer_cret 변환
 *
 * 개인정보 보호 설계 적용 (docs/고객관리_개인정보보호_설계.md):
 *  - 화면 접근: ccu_st in('A','P','H') (메뉴 필터 + 백엔드 403 이중 방어)
 *  - 기본 "보기 모드": 백엔드 마스킹된 값을 읽기 전용으로 표시
 *  - "편집 모드"(원본): 권한자(A/H/P/매장관리자)만 토글 → 원본 재조회 후 편집/저장 가능
 *    → 마스킹 값을 저장하는 사고를 구조적으로 차단
 *  - 이식 제외: 주민/사업자번호·계좌번호는 화면에 없음
 *  - 마스킹 제외(노출): 멤버십 카드번호, 생년월일, 성별, 결혼, 기념일
 */
import { useWizardTab } from './screenHelp';
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import CustomerSelectDialog from './CustomerSelectDialog';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import * as XLSX from 'xlsx';
import { excelDateStrict } from './excelImport';
import { isCcUser } from './ccUser';

const MENU_ID = 'm_customer_cret';

const dtFmt = (v) => (v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '');
const dateFmt = (v) => (v ? String(v).slice(0, 10) : '');

const selectStyle = { height: 26, fontSize: 12, border: '1px solid #ccc', borderRadius: 3, padding: '0 4px', maxWidth: 150 };

/* ── 컬럼 정의 (PB d_customer_cret 보이는 칸의 이름·순서 그대로, 민감 컬럼 제외 — 2026-12-17 신화푸드 회신) ──
 * edit:true = 편집 모드에서 편집 가능. 마스킹 대상은 보기 모드에서 서버가 *** 처리.
 */
/* PB d_customer_cret cs_join_st 값 목록 */
const JOIN_ST = { P: '포스', T: '태블릿', M: '모바일', C: 'PC', K: '키오스크' };

const BASE_COLUMNS = [
  { key: 'cs_id',          label: 'ID',           width: 80 },
  { key: 'cs_nm',          label: '고객명',        width: 90,  edit: true },
  { key: 'csmr_id',        label: '분류명',        width: 110, type: 'select', edit: true, _dddw: true },
  { key: 'cs_bsn_fm_dt',   label: '가입일자',      width: 95,  align: 'center', format: dateFmt },
  { key: 'live_yn',        label: '탈퇴',         width: 48,  align: 'center', type: 'checkbox', checkedValue: 'N', uncheckedValue: 'Y', edit: true },   // PB checkbox.on="N"
  { key: 'cs_card_nb',     label: '카드번호',      width: 120, edit: true },   // 멤버십 → 노출
  { key: 'cs_mst_tel',     label: '전화번호',      width: 120, edit: true },   // 마스킹
  { key: 'cs_shop_tick_amt', label: '미/선수 금액', width: 95, type: 'num' },
  { key: 'cs_bsn_amt',     label: '총 매출 금액',   width: 100, type: 'num' },
  { key: 'cs_vst_dt',      label: '마지막 방문일',  width: 100, align: 'center', format: dateFmt },
  { key: 'cs_vst_cnt',     label: '방문 횟수',     width: 70,  type: 'num' },
  { key: 'cs_add_pnt',     label: '총 적립 P',     width: 85,  type: 'num' },
  { key: 'cs_use_pnt',     label: '총 사용 P',     width: 85,  type: 'num' },
  { key: 'cs_avb_pnt',     label: '사용 가능 P',   width: 85,  type: 'num' },
  { key: 'cs_noadd_pnt_yn', label: '적립없음',     width: 60,  align: 'center', type: 'checkbox', edit: true },
  { key: 'cs_1st_ads_info', label: '주소',        width: 200, edit: true, maxBytes: 200 },   // 마스킹
  { key: 'cs_mail_id',     label: '메일주소',      width: 150, edit: true },   // 마스킹
  { key: 'cs_sex',         label: '성별',         width: 52,  type: 'select', edit: true,
    options: [{ value: 'M', label: '남' }, { value: 'F', label: '여' }] },
  { key: 'cs_mail_rcv_yn', label: '메일',         width: 44,  align: 'center', type: 'checkbox', edit: true },
  { key: 'cs_sms_rcv_yn',  label: '문자동의',      width: 60,  align: 'center', type: 'checkbox', edit: true },
  { key: 'cs_info_rcv_yn', label: '개인정보',      width: 60,  align: 'center', type: 'checkbox', edit: true },
  { key: 'cs_bir_yr',      label: '생년',         width: 52,  edit: true },   // 노출
  { key: 'cs_bir_md',      label: '월일',         width: 50,  edit: true },   // 노출
  { key: 'cs_bir_sl',      label: '양/음',        width: 56,  type: 'select', edit: true,
    options: [{ value: 'S', label: '양력' }, { value: 'L', label: '음력' }] },
  { key: 'cs_mry_yn',      label: '결혼',         width: 44,  align: 'center', type: 'checkbox', edit: true },
  { key: 'cs_1st_anr_yr',  label: '기념연도',      width: 66,  edit: true, maxBytes: 4 },
  { key: 'cs_1st_anr_md',  label: '기념월일',      width: 66,  edit: true, maxBytes: 4 },
  { key: 'cs_join_st',     label: '가입유형',      width: 70,  align: 'center', format: (v) => JOIN_ST[String(v || '').trim()] ?? v },
  { key: 'cs_2nd_ads_info', label: '주소2',       width: 160, edit: true, maxBytes: 200 },   // 마스킹
  { key: 'cs_3rd_ads_info', label: '주소3',       width: 160, edit: true, maxBytes: 200 },   // 마스킹
  { key: 'cs_4th_ads_info', label: '주소4',       width: 160, edit: true, maxBytes: 200 },   // 마스킹
  { key: 'cs_etc_ads_info', label: '주소 기타',    width: 160, edit: true, maxBytes: 200 },   // 마스킹
  { key: 'cs_1st_tel',     label: '전화번호1',     width: 110, edit: true },   // 마스킹
  { key: 'cs_2nd_tel',     label: '전화번호2',     width: 110, edit: true },   // 마스킹
  { key: 'cs_note',        label: '특기사항',      width: 150, edit: true },   // 마스킹
  { key: 'memo',           label: 'Memo',        width: 160, edit: true },   // 마스킹
  { key: 'cret_usrid',     label: '등록ID',       width: 80 },
  { key: 'cret_dt',        label: '등록일자',      width: 130, align: 'center', format: dtFmt },
  { key: 'mod_usrid',      label: '수정ID',       width: 80 },
  { key: 'mod_dt',         label: '수정일자',      width: 130, align: 'center', format: dtFmt },
  { key: 'h_id',           label: 'H Id',        width: 80 },
  { key: 's_id',           label: 'S Id',        width: 70 },
  { key: 'shop_id',        label: 'Shop Id',     width: 75 },
  { key: 'shop_nm',        label: '매장명',       width: 130 },
];

/* ── 클라이언트 마스킹 (권한자: 원본 로드 → 표시만 마스킹, 셀 포커스 시 원본 노출) ──
 * 서버 mask_utils 규칙에 준함. 원본을 화면에 보관하되 표시값만 가리고,
 * 편집셀 클릭(포커스) 시 입력박스에 원본이 노출됨(DataGrid EditableCell 동작).
 */
const maskName = (v) => {
  const s = String(v ?? '');
  if (s.length <= 1) return s;
  if (s.length === 2) return s[0] + '*';
  return s[0] + '*'.repeat(s.length - 2) + s[s.length - 1];
};
const maskTel = (v) => {
  const s = String(v ?? ''); if (!s) return '';
  const d = s.replace(/[^0-9]/g, '');
  if (d.length < 7) return '*'.repeat(s.length);
  return `${d.slice(0, 3)}-****-${d.slice(-4)}`;
};
const maskEmail = (v) => {
  const s = String(v ?? ''); const at = s.indexOf('@');
  if (at < 1) return s ? '*'.repeat(s.length) : '';
  return s[0] + '****' + s.slice(at);
};
const maskPostcode = (v) => {
  const s = String(v ?? ''); if (!s) return '';
  return s.length <= 2 ? s : s.slice(0, 2) + '*'.repeat(s.length - 2);
};
const maskAddr = (v) => {
  const s = String(v ?? '').trim(); if (!s) return '';
  const p = s.split(/\s+/);
  return (p.length <= 2 ? p[0] : p.slice(0, 2).join(' ')) + ' ***';
};
const maskText = (v) => (String(v ?? '') ? '***' : '');

const CLIENT_MASK = {
  cs_nm: maskName,
  cs_mst_tel: maskTel, cs_1st_tel: maskTel, cs_2nd_tel: maskTel,
  cs_mail_id: maskEmail,
  cs_postcode: maskPostcode,
  cs_1st_ads_info: maskAddr, cs_2nd_ads_info: maskAddr, cs_3rd_ads_info: maskAddr, cs_4th_ads_info: maskAddr, cs_etc_ads_info: maskAddr,
  cs_note: maskText, memo: maskText,
};

/* ── 일괄등록 컬럼 (PB d_customer_cret_excel visible 필드, 주민/계좌 제외) ──
 * label: 그리드 헤더 / header: 엑셀 양식 머리글 / desc: 양식 메모·입력안내 / ex: 양식 예시값(2행)
 * base:true = 기본 컬럼(항상 포함). 나머지는 [추가 컬럼]에서 골라 양식·그리드에 포함 (GoodsExcelCret 방식)
 * 배열 순서 = 양식·그리드 컬럼 순서 (추가 컬럼도 제자리에 끼워짐)
 */
const BULK_FIELDS = [
  { key: 'shop_id',        label: '가입매장',  header: '가입매장ID', width: 170, editable: true, type: 'select', _shopdd: true, base: true,
    desc: '비우면 상단 선택 매장' },
  { key: 'cs_id',          label: '고객ID',    header: '고객ID',    width: 90,  editable: true, base: true, desc: '비우면 자동생성' },
  { key: 'cs_nm',          label: '고객명',    header: '고객명',    width: 100, editable: true, base: true, required: true, ex: ['홍길동', '김영희'] },
  { key: 'csmr_id',        label: '분류',      header: '분류',      width: 110, editable: true, type: 'select', _dddw: true, desc: '비우면 기본분류' },
  { key: 'cs_card_nb',     label: '카드번호',  header: '카드번호',  width: 120, editable: true },
  { key: 'cs_mst_tel',     label: '전화번호',  header: '전화번호',  width: 120, editable: true, base: true, ex: ['010-1234-5678', '010-2222-3333'] },
  { key: 'cs_sex',         label: '성별',      header: '성별',      width: 56,  editable: true, type: 'select',
    options: [{ value: 'M', label: '남' }, { value: 'F', label: '여' }], desc: '남 / 여 (비우면 미입력)', ex: ['남', '여'] },
  { key: 'cs_mail_id',     label: 'e메일',     header: 'e메일',     width: 160, editable: true, ex: ['hong@test.com', ''] },
  { key: 'cs_mail_rcv_yn', label: '메일',      header: '메일동의',  width: 46,  editable: true, type: 'checkbox', align: 'center', base: true, desc: 'Y / N', ex: ['Y', 'N'] },
  { key: 'cs_sms_rcv_yn',  label: '문자',      header: '문자동의',  width: 46,  editable: true, type: 'checkbox', align: 'center', base: true, desc: 'Y / N', ex: ['Y', 'Y'] },
  { key: 'cs_info_rcv_yn', label: '개인정보',  header: '개인정보',  width: 58,  editable: true, type: 'checkbox', align: 'center', base: true, desc: 'Y / N', ex: ['Y', 'Y'] },
  { key: 'cs_bir_yr',      label: '생년',      header: '생년',      width: 56,  editable: true, desc: '4자리 (예: 1990)', ex: ['1990', '1988'] },
  { key: 'cs_bir_md',      label: '월일',      header: '월일',      width: 50,  editable: true, desc: '4자리 (예: 0101)', ex: ['0101', '0315'] },
  { key: 'cs_1st_anr_yr',  label: '기념연도',  header: '기념연도',  width: 66,  editable: true, desc: '4자리' },
  { key: 'cs_1st_anr_md',  label: '기념월일',  header: '기념월일',  width: 66,  editable: true, desc: '4자리 (예: 0520)' },
  { key: 'cs_1st_tel',     label: '전화1',     header: '전화1',     width: 110, editable: true },
  { key: 'cs_2nd_tel',     label: '전화2',     header: '전화2',     width: 110, editable: true },
  { key: 'cs_postcode',    label: '우편번호',  header: '우편번호',  width: 70,  editable: true },
  { key: 'cs_1st_ads_info', label: '주소',     header: '주소',      width: 170, editable: true },
  { key: 'cs_etc_ads_info', label: '세부주소', header: '세부주소',  width: 140, editable: true },
  { key: 'cs_add_pnt',     label: '총적립P',   header: '총적립P',   width: 90,  editable: true, type: 'num', noSum: true, base: true, desc: '숫자', ex: [50000, 10000] },
  { key: 'cs_use_pnt',     label: '총사용P',   header: '총사용P',   width: 90,  editable: true, type: 'num', noSum: true, base: true, desc: '숫자', ex: [20000, 0] },
  { key: 'cs_avb_pnt',     label: '가용P',     header: '가용P',     width: 90,  editable: true, type: 'num', noSum: true, base: true, desc: '숫자 (남은 포인트)', ex: [30000, 10000] },
  { key: 'cs_bsn_amt',     label: '총매출금액', header: '총매출금액', width: 110, editable: true, type: 'num', noSum: true, desc: '숫자', ex: [1500000, 320000] },
  { key: 'cs_vst_cnt',     label: '총방문횟수', header: '총방문횟수', width: 90,  editable: true, type: 'num', noSum: true, desc: '숫자', ex: [25, 8] },
  { key: 'cs_vst_dt',      label: '최종방문일', header: '최종방문일', width: 120, editable: true, type: 'date',
    desc: '날짜 (예: 2026-09-01)', ex: ['2026-09-01', '2026-08-15'] },
  { key: 'cs_bsn_fm_dt',   label: '가입일자',  header: '가입일자',  width: 120, editable: true, type: 'date',
    desc: '날짜. 비우면 등록한 날', ex: ['2022-03-15', '2023-07-01'] },
  { key: 'cs_note',        label: '특기사항',  header: '특기사항',  width: 130, editable: true },
  { key: 'memo',           label: 'Memo',      header: 'memo',      width: 130, editable: true },
  { key: 'cs_noadd_pnt_yn', label: '적립없음', header: '적립없음',  width: 58,  editable: true, type: 'checkbox', align: 'center',
    desc: 'Y=포인트 적립 안 함', ex: ['N', 'N'] },
  { key: 'live_yn',        label: '사용',      header: '사용여부',  width: 46,  editable: true, type: 'checkbox', align: 'center',
    desc: 'Y / N (비우면 Y)', ex: ['Y', 'Y'] },
];
const BULK_BASE = BULK_FIELDS.filter(f => f.base);
const BULK_OPTIONAL = BULK_FIELDS.filter(f => !f.base);

/* 일괄등록 행 기본값 (신규 행 생성 + 추가 컬럼 해제 시 "입력값 있음" 판정 기준) */
const BULK_ROW_DEFAULTS = {
  cs_id: '', cs_nm: '', csmr_id: '', cs_card_nb: '',
  cs_mst_tel: '', cs_1st_tel: '', cs_2nd_tel: '',
  cs_mail_id: '', cs_mail_rcv_yn: 'N', cs_sms_rcv_yn: 'N', cs_info_rcv_yn: 'N',
  // 성별은 추가 컬럼이라 안 보일 때가 많다 → 기본 '' (미입력). 'F'로 두면 전원 여성으로 저장된다.
  cs_sex: '', cs_bir_yr: '', cs_bir_md: '', cs_bir_sl: 'S',
  cs_1st_anr_yr: '', cs_1st_anr_md: '',
  cs_postcode: '', cs_1st_ads_info: '', cs_etc_ads_info: '',
  cs_add_pnt: 0, cs_use_pnt: 0, cs_avb_pnt: 0,
  cs_bsn_amt: 0, cs_vst_cnt: 0, cs_vst_dt: '', cs_bsn_fm_dt: '',
  cs_note: '', memo: '', live_yn: 'Y', cs_noadd_pnt_yn: 'N',
};

/* ── 수동포인트관리 탭: 조정 대상 그리드 컬럼 ── */
const ADJUST_TYPE_OPTIONS = [{ value: 'ADD', label: '적립' }, { value: 'USE', label: '차감' }];
const POINTS_COLUMNS = [
  { key: 'cs_id',       label: '고객ID',     width: 80 },
  { key: 'cs_nm',       label: '고객명',     width: 90 },
  { key: 'csmr_id',     label: '등급',       width: 80 },
  { key: 'cs_avb_pnt',  label: '현재가용P',   width: 90,  type: 'num', noSum: true },
  { key: 'adjust_type', label: '구분',       width: 70,  editable: true, type: 'select', options: ADJUST_TYPE_OPTIONS },
  { key: 'amount',      label: '조정포인트',  width: 100, editable: true, type: 'num' },
  { key: 'memo',        label: '사유',       width: 200, editable: true },
];
/* 포인트조정 엑셀 헤더(고정 4열: 고객ID/조정구분/포인트/사유) */
const POINTS_EXCEL_HEADERS = ['고객ID', '조정구분', '포인트', '사유'];
const toAdjustType = (v) => {
  const s = String(v ?? '').trim();
  if (s === 'ADD' || s.startsWith('적립')) return 'ADD';
  if (s === 'USE' || s.startsWith('차감') || s.startsWith('사용')) return 'USE';
  return '';
};

/* 엑셀 헤더 → 등록 필드 매핑 (별칭 포함) */
const CUSTOMER_HEADER_MAP = {
  '가입매장': 'shop_id', '가입매장id': 'shop_id', '매장id': 'shop_id', '매장코드': 'shop_id', '매장': 'shop_id', 'shop_id': 'shop_id',
  '고객id': 'cs_id', '회원id': 'cs_id', '고객번호': 'cs_id', '회원번호': 'cs_id', 'cs_id': 'cs_id',
  '고객명': 'cs_nm', '성명': 'cs_nm', '이름': 'cs_nm', 'cs_nm': 'cs_nm',
  '분류': 'csmr_id', '등급': 'csmr_id', '고객등급': 'csmr_id', 'csmr_id': 'csmr_id',
  '카드번호': 'cs_card_nb', '멤버십카드': 'cs_card_nb', 'cs_card_nb': 'cs_card_nb',
  '전화번호': 'cs_mst_tel', '전화': 'cs_mst_tel', '휴대폰': 'cs_mst_tel', '핸드폰': 'cs_mst_tel', '연락처': 'cs_mst_tel', 'cs_mst_tel': 'cs_mst_tel',
  '성별': 'cs_sex', 'cs_sex': 'cs_sex',
  'e메일': 'cs_mail_id', '이메일': 'cs_mail_id', '메일': 'cs_mail_id', 'email': 'cs_mail_id', 'cs_mail_id': 'cs_mail_id',
  '메일동의': 'cs_mail_rcv_yn',
  '문자동의': 'cs_sms_rcv_yn', 'sms동의': 'cs_sms_rcv_yn', '문자': 'cs_sms_rcv_yn',
  '개인정보': 'cs_info_rcv_yn', '개인정보동의': 'cs_info_rcv_yn',
  '생년': 'cs_bir_yr', '생년도': 'cs_bir_yr', 'cs_bir_yr': 'cs_bir_yr',
  '월일': 'cs_bir_md', '생월일': 'cs_bir_md', 'cs_bir_md': 'cs_bir_md',
  '기념연도': 'cs_1st_anr_yr', 'cs_1st_anr_yr': 'cs_1st_anr_yr',
  '기념월일': 'cs_1st_anr_md', 'cs_1st_anr_md': 'cs_1st_anr_md',
  '전화1': 'cs_1st_tel', 'cs_1st_tel': 'cs_1st_tel',
  '전화2': 'cs_2nd_tel', 'cs_2nd_tel': 'cs_2nd_tel',
  '우편번호': 'cs_postcode', 'cs_postcode': 'cs_postcode',
  '주소': 'cs_1st_ads_info', 'cs_1st_ads_info': 'cs_1st_ads_info',
  '세부주소': 'cs_etc_ads_info', '상세주소': 'cs_etc_ads_info', 'cs_etc_ads_info': 'cs_etc_ads_info',
  '총적립p': 'cs_add_pnt', '적립p': 'cs_add_pnt', '총적립포인트': 'cs_add_pnt', '적립포인트': 'cs_add_pnt', '누적적립': 'cs_add_pnt', 'cs_add_pnt': 'cs_add_pnt',
  '총사용p': 'cs_use_pnt', '사용p': 'cs_use_pnt', '총사용포인트': 'cs_use_pnt', '사용포인트': 'cs_use_pnt', '누적사용': 'cs_use_pnt', 'cs_use_pnt': 'cs_use_pnt',
  '가용p': 'cs_avb_pnt', '가용포인트': 'cs_avb_pnt', '잔여포인트': 'cs_avb_pnt', '포인트잔액': 'cs_avb_pnt', 'cs_avb_pnt': 'cs_avb_pnt',
  '총매출금액': 'cs_bsn_amt', '매출금액': 'cs_bsn_amt', '총매출': 'cs_bsn_amt', '누적매출': 'cs_bsn_amt', 'cs_bsn_amt': 'cs_bsn_amt',
  '총방문횟수': 'cs_vst_cnt', '방문횟수': 'cs_vst_cnt', '방문수': 'cs_vst_cnt', '누적방문': 'cs_vst_cnt', 'cs_vst_cnt': 'cs_vst_cnt',
  '최종방문일': 'cs_vst_dt', '최종방문일자': 'cs_vst_dt', '최근방문일': 'cs_vst_dt', '마지막방문일': 'cs_vst_dt', '마지막방문': 'cs_vst_dt', 'cs_vst_dt': 'cs_vst_dt',
  '가입일자': 'cs_bsn_fm_dt', '가입일': 'cs_bsn_fm_dt', '등록일자': 'cs_bsn_fm_dt', '가입날짜': 'cs_bsn_fm_dt', 'cs_bsn_fm_dt': 'cs_bsn_fm_dt',
  '특기사항': 'cs_note', 'cs_note': 'cs_note',
  'memo': 'memo', '메모': 'memo',
  '적립없음': 'cs_noadd_pnt_yn', '적립제외': 'cs_noadd_pnt_yn',
  '사용여부': 'live_yn', '사용': 'live_yn', 'live_yn': 'live_yn',
};
const resolveCustomerField = (header) => {
  const raw = String(header || '').trim();
  return CUSTOMER_HEADER_MAP[raw] || CUSTOMER_HEADER_MAP[raw.replace(/\s+/g, '')] || CUSTOMER_HEADER_MAP[raw.toLowerCase()] || null;
};
/* Y/N 판정. 못 읽으면 null — 호출부가 기본값을 넣고 사용자에게 알린다.
 * 부정 표현을 먼저 본다: '동의안함'·'미동의'는 '동의'로 시작하거나 '동의'를 품어도 N 이다. */
const readYN = (v) => {
  const s = String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (s === '') return null;
  if (/(안함|않|아니|미동의|비동의|거부|거절|미수신|미사용|FALSE|×)/.test(s) || /^(N|NO|X|0)$/.test(s)) return 'N';
  if (/^(Y|YES|O|○|1|TRUE|예|네|동의|수신|사용)/.test(s)) return 'Y';
  return null;
};
/* 성별 — 남/여만 받는다. 그 밖의 값은 '' (미입력, 분석 화면은 '기타'로 집계).
 * 받은 글자를 그대로 두면 성별 칸(1자)을 넘어 1,000건 묶음 저장이 통째로 실패한다. */
const toSex = (v) => {
  const s = String(v ?? '').trim().toUpperCase();
  if (s.startsWith('남') || s === 'M') return 'M';
  if (s.startsWith('여') || s === 'F') return 'F';
  return '';
};
const onlyDigits = (v) => String(v ?? '').replace(/[^0-9]/g, '');
const toNum = (v) => Number(String(v ?? '').replace(/[,\s]/g, '')) || 0;

const CustomerCret = ({ user, onClose }) => {
  // 원본(언마스킹) 열람·편집 권한: 전체관리자(A)/본사(H)/파트너(P)/매장관리자
  const canUnmask = isCcUser(user)
    || ['A', 'H', 'P'].includes(user?.ccu_st)
    || user?.shop_admin_yn === 'Y' || user?.dpte_admin_yn === 'Y';

  const searchCtrlRef = useRef(null);
  const optCtrlRef = useRef(null);
  const saveCtrlRef = useRef(null);
  const uidRef = useRef(0);
  const dataRef = useRef([]);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [csmrId, setCsmrId] = useState('');
  const [status, setStatus] = useState('A');   // A=전체 / Y=가입 / N=탈퇴
  const [kwNm, setKwNm] = useState('');
  const [kwTel, setKwTel] = useState('');
  const [kwId, setKwId] = useState('');
  const [useDate, setUseDate] = useState(false);
  const [rawView, setRawView] = useState(false);   // [원본 보기] — 권한자만. 끄면 이름·전화 등을 가려서 표시 (2026-12-17 신화푸드 회신)
  const [dates, setDates] = useState(getDefaultDates());

  const [data, setData] = useState([]);
  const [minorOptions, setMinorOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState('조회 중...');
  const [searched, setSearched] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(-1);

  /* ── 탭: 고객 목록(list) / 일괄등록(bulk) ── */
  const [activeTab, setActiveTab] = useState('list');
  useWizardTab('m_customer_cret', setActiveTab);   // [2026-12-03] 도움말 '고객 등록' → 목록·일괄등록 탭
  const [bulkData, setBulkData] = useState([]);
  const [bulkOptKeys, setBulkOptKeys] = useState([]);   // 일괄등록 추가 컬럼(선택) key 목록
  const [shopOptions, setShopOptions] = useState([]);
  const bulkUidRef = useRef(0);
  const bulkFileRef = useRef(null);
  const bulkDataRef = useRef([]);
  bulkDataRef.current = bulkData;
  const shopCtrlRef = useRef(null);

  /* ── 탭: 수동포인트관리(points) ── */
  const [pointsData, setPointsData] = useState([]);
  const [pointsSelectedIdx, setPointsSelectedIdx] = useState(-1);
  const [pointsPickerOpen, setPointsPickerOpen] = useState(false);
  const pointsUidRef = useRef(0);
  const pointsDataRef = useRef([]);
  pointsDataRef.current = pointsData;
  const pointsFileRef = useRef(null);
  const pointsSaveCtrlRef = useRef(null);

  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => () => {
    searchCtrlRef.current?.abort();
    optCtrlRef.current?.abort();
    saveCtrlRef.current?.abort();
    shopCtrlRef.current?.abort();
    pointsSaveCtrlRef.current?.abort();
  }, []);

  dataRef.current = data;

  const withUid = (rows) => (rows || []).map(r => ({ ...r, _uid: ++uidRef.current }));

  /* ── 분류 드롭다운 로드 (브랜드/매장 변경 시) ── */
  useEffect(() => {
    if (!filters.s_id) { setMinorOptions([]); return; }
    optCtrlRef.current?.abort();
    const ctrl = new AbortController();
    optCtrlRef.current = ctrl;
    (async () => {
      try {
        const d = await apiFetchRaw('/api/customer-cret/minor-options',
          { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL' },
          { signal: ctrl.signal });
        setMinorOptions(d || []);
      } catch (e) {
        if (e.name === 'AbortError') return;
        setMinorOptions([]);
      }
    })();
  }, [filters.h_id, filters.s_id, filters.shop_id]);

  /* ── 일괄등록: 가입매장 select 옵션 (브랜드 변경 시) ── */
  useEffect(() => {
    if (!filters.h_id || !filters.s_id) { setShopOptions([]); return; }
    shopCtrlRef.current?.abort();
    const ctrl = new AbortController();
    shopCtrlRef.current = ctrl;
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

  /* ── 조회 ──
   * 권한자(canUnmask): 원본(unmask=Y)을 받아 화면에선 마스킹 표시, 셀 포커스 시 원본 노출.
   * 비권한자: 서버 마스킹(unmask=N) 그대로, 읽기 전용.
   */
  const doSearch = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const shopId = filters.shop_id || 'ALL';

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    const params = {
      h_id: filters.h_id, s_id: filters.s_id, shop_id: shopId,
      csmr_id: csmrId, status,
      kw_nm: kwNm, kw_tel: kwTel, kw_id: kwId,
      fm_dt: useDate ? dates.fromDate : '', to_dt: useDate ? dates.toDate : '',
      unmask: canUnmask ? 'Y' : 'N',
    };

    setLoadingMsg('조회 중...');
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/customer-cret/list', params, { signal: ctrl.signal });
      setData(withUid(d.rows));
      setSelectedIdx(-1);
      setSearched(true);
      if (d.truncated) {
        showMsg(`결과가 많아 ${numFmt(d.max_rows)}건만 표시합니다. 검색 조건을 좁혀주세요.`, 'warning');
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── 신규 행 (편집 모드 + 특정 매장) ── */
  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('신규 등록은 매장을 선택하세요.', 'warning'); return;
    }
    setData(prev => [{
      _uid: ++uidRef.current, _isNew: true, _dirty: true,
      h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
      cs_id: '', cs_nm: '', csmr_id: '', cs_card_nb: '',
      cs_mst_tel: '', cs_1st_tel: '', cs_2nd_tel: '',
      cs_mail_id: '', cs_mail_rcv_yn: 'N', cs_sms_rcv_yn: 'N', cs_info_rcv_yn: 'N',
      cs_sex: 'F', cs_bir_yr: '', cs_bir_md: '', cs_bir_sl: 'S', cs_mry_yn: 'N',
      cs_1st_anr_yr: '', cs_1st_anr_md: '',
      cs_postcode: '', cs_1st_ads_info: '', cs_2nd_ads_info: '', cs_3rd_ads_info: '', cs_4th_ads_info: '', cs_etc_ads_info: '',
      cs_note: '', memo: '', live_yn: 'Y', cs_noadd_pnt_yn: 'N',
      cs_shop_tick_amt: 0, cs_bsn_amt: 0, cs_vst_cnt: 0,
      cs_add_pnt: 0, cs_use_pnt: 0, cs_avb_pnt: 0,
    }, ...prev]);
    setSelectedIdx(0);
  };

  /* ── 삭제: 미저장 신규 행만 로컬 제거 (기존 고객은 탈퇴 처리로 안내, PB 동일) ── */
  const doDelete = () => {
    const filtered = dataRef.current || [];
    if (selectedIdx < 0 || selectedIdx >= filtered.length) {
      showMsg('삭제할 행을 선택하세요.', 'warning'); return;
    }
    const target = filtered[selectedIdx];
    if (target._isNew) {
      setData(prev => prev.filter(r => r._uid !== target._uid));
      setSelectedIdx(-1);
      return;
    }
    showMsg("기존 고객은 삭제할 수 없습니다. 탈퇴 처리하려면 '탈퇴' 칸을 체크하고 저장하세요.", 'warning');
  };

  /* ── 저장: _isNew/_dirty 행 → 현재 매장에 저장 ── */
  const doSave = () => {
    const dirty = data.filter(r => r._isNew || r._dirty);
    if (dirty.length === 0) { showMsg('저장할 데이터가 없습니다.', 'warning'); return; }

    const noName = dirty.find(r => !(r.cs_nm || '').trim());
    if (noName) { showMsg('고객명이 입력되지 않은 항목이 있습니다.', 'warning'); return; }

    const hasNew = dirty.some(r => r._isNew);
    if (hasNew && (!filters.shop_id || filters.shop_id === 'ALL')) {
      showMsg('신규 등록은 매장을 선택하세요.', 'warning'); return;
    }

    setConfirmDlg({
      show: true,
      message: `${dirty.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        saveCtrlRef.current?.abort();
        const ctrl = new AbortController();
        saveCtrlRef.current = ctrl;
        setLoadingMsg('저장 중...');
        setLoading(true);
        try {
          const qs = `h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id || 'ALL')}`;
          const res = await apiFetchRaw(`/api/customer-cret/save?${qs}`, null, {
            method: 'POST', body: JSON.stringify({ rows: dirty }), signal: ctrl.signal,
          });
          showMsg(`저장 완료: ${res.saved}건`, 'success');
          doSearch();
        } catch (e) {
          if (e.name === 'AbortError') return;
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ──────────────── 일괄등록 ──────────────── */
  const defShop = () => (filters.shop_id && filters.shop_id !== 'ALL') ? filters.shop_id : '';
  const newBulkRow = (over = {}) => ({
    _uid: ++bulkUidRef.current, _isNew: true, _dirty: true,
    ...BULK_ROW_DEFAULTS,
    shop_id: defShop(),
    ...over,
  });

  /* 현재 양식·그리드에 쓰는 컬럼 = 기본 + 선택한 추가 컬럼 (BULK_FIELDS 순서 유지) */
  const activeBulkFields = useMemo(
    () => BULK_FIELDS.filter(f => f.base || bulkOptKeys.includes(f.key)),
    [bulkOptKeys]);

  /* 추가 컬럼 토글. 값이 들어 있는 컬럼을 빼면 안 보이는 채로 저장되므로 막는다 */
  const toggleBulkOpt = (f) => {
    if (bulkOptKeys.includes(f.key)) {
      const def = String(BULK_ROW_DEFAULTS[f.key] ?? '');
      const filled = bulkDataRef.current.filter(r => String(r[f.key] ?? '') !== def).length;
      if (filled > 0) {
        showMsg(`[${f.header}] 컬럼에 입력된 값이 ${numFmt(filled)}건 있어 뺄 수 없습니다.\n값을 지우거나 [초기화] 후 다시 선택하세요.`, 'warning');
        return;
      }
      setBulkOptKeys(prev => prev.filter(k => k !== f.key));
    } else {
      setBulkOptKeys(prev => [...prev, f.key]);
    }
  };

  const resetBulk = () => {
    setConfirmDlg({
      show: true, type: 'warning',
      message: `입력한 ${numFmt(bulkDataRef.current.length)}건을 모두 지우시겠습니까?\n(아직 저장하지 않은 내용입니다)`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setBulkData([]);
      },
    });
  };

  const doNewBulk = () => {
    if (!canUnmask) { showMsg('등록 권한이 없습니다.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setBulkData(prev => [...prev, newBulkRow()]);
  };

  const handleBulkCellChange = useCallback((rowIdx, key, value) => {
    const target = bulkDataRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setBulkData(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r));
  }, []);

  const parseBulkExcel = (file) => {
    if (!canUnmask) { showMsg('등록 권한이 없습니다.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: 'array', cellDates: true });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        if (!aoa.length) { showMsg('엑셀에 데이터가 없습니다.', 'warning'); return; }
        const colMap = (aoa[0] || []).map(resolveCustomerField);
        if (colMap.filter(Boolean).length < 2) {
          showMsg('헤더를 인식하지 못했습니다. [양식 다운로드]의 머리글을 사용하세요.', 'warning'); return;
        }
        const ynKeys = ['cs_mail_rcv_yn', 'cs_sms_rcv_yn', 'cs_info_rcv_yn', 'cs_noadd_pnt_yn'];
        const ynLabel = { cs_mail_rcv_yn: '메일동의', cs_sms_rcv_yn: '문자동의', cs_info_rcv_yn: '개인정보',
                          cs_noadd_pnt_yn: '적립없음', live_yn: '사용여부' };
        /* 읽지 못한 값 — 조용히 비우거나 N 으로 바꾸지 않고 행·칸·원래 값을 알려 준다 */
        const unread = [];
        const rawText = (v) => (v instanceof Date ? String(v) : String(v ?? '')).trim().slice(0, 20);
        const keep = (excelRow, label, raw, val, shown) => {
          if (rawText(raw) !== '' && (val === '' || val === null)) {
            unread.push(`${excelRow}행 ${label} '${rawText(raw)}' → ${shown}`);
          }
          return val;
        };
        const rows = aoa.slice(1).map((arr, idx) => {
          const excelRow = idx + 2;     // 1행 = 머리글
          const o = {};
          (arr || []).forEach((val, i) => {
            const k = colMap[i];
            if (k && (o[k] === undefined || o[k] === '')) o[k] = val;
          });
          if (!String(o.cs_nm || '').trim()) return null;
          const row = newBulkRow({
            shop_id: String(o.shop_id || '').trim() || defShop(),
            cs_id: String(o.cs_id || '').trim(),
            cs_nm: String(o.cs_nm || '').trim(),
            csmr_id: String(o.csmr_id || '').trim(),
            cs_card_nb: String(o.cs_card_nb || '').trim(),
            cs_mst_tel: String(o.cs_mst_tel || '').trim(),
            cs_sex: keep(excelRow, '성별', o.cs_sex, toSex(o.cs_sex), '미입력'),
            cs_mail_id: String(o.cs_mail_id || '').trim(),
            cs_bir_yr: onlyDigits(o.cs_bir_yr).slice(0, 4),
            cs_bir_md: onlyDigits(o.cs_bir_md).slice(0, 4),
            cs_1st_anr_yr: onlyDigits(o.cs_1st_anr_yr).slice(0, 4),
            cs_1st_anr_md: onlyDigits(o.cs_1st_anr_md).slice(0, 4),
            cs_1st_tel: String(o.cs_1st_tel || '').trim(),
            cs_2nd_tel: String(o.cs_2nd_tel || '').trim(),
            cs_postcode: String(o.cs_postcode || '').trim(),
            cs_1st_ads_info: String(o.cs_1st_ads_info || '').trim(),
            cs_etc_ads_info: String(o.cs_etc_ads_info || '').trim(),
            cs_add_pnt: toNum(o.cs_add_pnt),
            cs_use_pnt: toNum(o.cs_use_pnt),
            cs_avb_pnt: toNum(o.cs_avb_pnt),
            cs_bsn_amt: toNum(o.cs_bsn_amt),
            cs_vst_cnt: toNum(o.cs_vst_cnt),
            cs_vst_dt: keep(excelRow, '최종방문일', o.cs_vst_dt, excelDateStrict(o.cs_vst_dt), '빈칸'),
            cs_bsn_fm_dt: keep(excelRow, '가입일자', o.cs_bsn_fm_dt, excelDateStrict(o.cs_bsn_fm_dt), '빈칸(등록한 날)'),
            cs_note: String(o.cs_note || '').trim(),
            memo: String(o.memo || '').trim(),
            live_yn: keep(excelRow, ynLabel.live_yn, o.live_yn, readYN(o.live_yn), 'Y') ?? 'Y',
          });
          ynKeys.forEach(k => {
            if (o[k] === undefined || o[k] === '') return;
            row[k] = keep(excelRow, ynLabel[k], o[k], readYN(o[k]), 'N') ?? 'N';
          });
          return row;
        }).filter(Boolean);
        if (!rows.length) { showMsg('등록할 데이터가 없습니다(고객명 필수).', 'warning'); return; }
        // 엑셀에 들어 있는 추가 컬럼은 자동으로 그리드에 표시
        const inFile = BULK_OPTIONAL.filter(f => colMap.includes(f.key)).map(f => f.key);
        if (inFile.length) setBulkOptKeys(prev => [...new Set([...prev, ...inFile])]);
        setBulkData(prev => [...prev, ...rows]);
        if (unread.length) {
          showMsg(`엑셀 ${rows.length}건을 불러왔습니다.\n\n`
            + `아래 ${unread.length}개 값은 읽지 못해 바꿔 두었습니다. 그리드에서 확인하고 고친 뒤 저장하세요.\n`
            + unread.slice(0, 15).map(s => `- ${s}`).join('\n')
            + (unread.length > 15 ? `\n… 외 ${unread.length - 15}건` : '')
            + '\n\n날짜는 2026-09-01 또는 20260901, 동의 칸은 Y 또는 N, 성별은 남 또는 여로 적어 주세요.', 'warning');
        } else {
          showMsg(`엑셀 ${rows.length}건을 불러왔습니다. 내용 확인 후 저장하세요.`, 'success');
        }
      } catch (err) {
        showMsg('엑셀 파일을 읽을 수 없습니다: ' + err.message, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleBulkFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) parseBulkExcel(file);
    e.target.value = '';
  };

  /* 양식 엑셀: 머리글(필수=빨강/그 외=파랑, 마우스 올리면 메모) + 예시 2행 + 입력안내 시트 (GoodsExcelCret 동일 형식)
   * 가입매장ID 예시값 = 상단에서 선택한 매장 (전체면 빈칸) */
  const writeBulkTemplate = (shop) => {
    const cols = activeBulkFields;
    const thin = { style: 'thin', color: { rgb: 'D1D5DB' } };
    const BORDER = { top: thin, bottom: thin, left: thin, right: thin };
    const exVal = (f, i) => (f.key === 'shop_id' ? shop : (f.ex ? f.ex[i] : ''));

    // ── 고객 시트 (머리글 + 예시 2행) ──
    const ws = XLSX.utils.aoa_to_sheet([cols.map(f => f.header), cols.map(f => exVal(f, 0)), cols.map(f => exVal(f, 1))]);
    ws['!cols'] = cols.map(f => ({ wch: Math.max(10, Math.ceil(f.width / 8)) }));
    cols.forEach((f, i) => {
      const h = ws[XLSX.utils.encode_cell({ r: 0, c: i })];
      if (h) {
        h.s = {
          font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 },
          fill: { fgColor: { rgb: f.required ? 'DC2626' : '2563EB' } },
          alignment: { horizontal: 'center', vertical: 'center' }, border: BORDER,
        };
        h.c = [{ a: 'WebCC', t: `${f.header}${f.required ? ' (필수)' : ''}${f.desc ? '\n' + f.desc : ''}` }];
        h.c.hidden = true;
      }
      [1, 2].forEach(r => {
        const cell = ws[XLSX.utils.encode_cell({ r, c: i })];
        if (cell) cell.s = { font: { italic: true, color: { rgb: '9CA3AF' } }, border: BORDER };
      });
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '고객');

    // ── 입력안내 시트 ──
    const note = '※ 예시행(2·3행)은 지우고 실제 데이터를 입력하세요. 가입매장ID를 비워두면 업로드할 때 상단에서 선택한 매장으로 들어갑니다.';
    const guide = [
      [note, '', '', ''],
      ['컬럼', '필수', '입력 방법', '예시'],
      ...cols.map(f => [f.header, f.required ? '필수' : '', f.desc || '', exVal(f, 0)]),
    ];
    const gws = XLSX.utils.aoa_to_sheet(guide);
    gws['!cols'] = [{ wch: 14 }, { wch: 6 }, { wch: 44 }, { wch: 16 }];
    gws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }];
    gws['!rows'] = [{ hpt: 30 }];
    if (gws.A1) gws.A1.s = {
      font: { bold: true, color: { rgb: 'B45309' }, sz: 11 },
      fill: { fgColor: { rgb: 'FEF3C7' } }, alignment: { wrapText: true, vertical: 'center' },
    };
    ['A2', 'B2', 'C2', 'D2'].forEach(a => { if (gws[a]) gws[a].s = {
      font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '334155' } },
      alignment: { horizontal: 'center' }, border: BORDER,
    }; });
    for (let r = 2; r < guide.length; r++) {
      const req = guide[r][1] === '필수';
      ['A', 'B', 'C', 'D'].forEach(col => {
        const cell = gws[`${col}${r + 1}`];
        if (!cell) return;
        cell.s = { border: BORDER, alignment: { vertical: 'center', wrapText: col === 'C' } };
        if (req && col === 'B') cell.s.font = { bold: true, color: { rgb: 'DC2626' } };
      });
    }
    XLSX.utils.book_append_sheet(wb, gws, '입력안내');
    XLSX.writeFile(wb, '고객일괄등록_양식.xlsx');
  };

  const downloadBulkSample = () => {
    const shop = defShop();
    const shopLabel = shopOptions.find(o => o.value === shop)?.label || shop;
    setConfirmDlg({
      show: true,
      message: '고객 일괄등록 양식(엑셀)을 다운로드하시겠습니까?\n\n'
        + (shop
          ? `가입매장ID에 선택한 매장 ${shopLabel}이(가) 들어갑니다.\n`
          : '상단에서 매장을 선택하고 받으면 가입매장ID가 채워집니다.\n')
        + '\n⚠ 양식의 머리글(헤더) 명칭을 변경하면 등록이 되지 않습니다. 반드시 헤더 명칭을 그대로 유지하세요.',
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        writeBulkTemplate(shop);
      },
    });
  };

  const doSaveBulk = async () => {
    if (!canUnmask) { showMsg('등록 권한이 없습니다.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const rows = bulkData;
    if (!rows.length) { showMsg('등록할 데이터가 없습니다. [신규] 또는 [엑셀 불러오기]로 추가하세요.', 'warning'); return; }
    const bad = [];
    rows.forEach((r, i) => {
      if (!String(r.shop_id || '').trim() || r.shop_id === 'ALL') bad.push(`${i + 1}행: 가입매장`);
      else if (!String(r.cs_nm || '').trim()) bad.push(`${i + 1}행: 고객명`);
    });
    if (bad.length) { showMsg('필수값을 입력하세요.\n' + bad.slice(0, 10).join('\n'), 'warning'); return; }

    /* 고객ID·전화번호 중복 검사 — 저장은 1,000건씩 나눠 커밋되므로 시작 전에 전체를 확인해
       한 건이라도 중복이면 아무것도 저장하지 않는다 (목록 안 중복 + 기존 고객과 중복) */
    saveCtrlRef.current?.abort();
    const chkCtrl = new AbortController();
    saveCtrlRef.current = chkCtrl;
    setLoadingMsg('중복 확인 중...');
    setLoading(true);
    let dup;
    try {
      const chkQs = `h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}`;
      dup = await apiFetchRaw(`/api/customer-cret/bulk-check?${chkQs}`, null, {
        method: 'POST', signal: chkCtrl.signal,
        body: JSON.stringify({ rows: rows.map((r, i) => ({ row: i + 1, cs_id: r.cs_id, cs_mst_tel: r.cs_mst_tel })) }),
      });
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('중복 확인 오류: ' + e.message, 'error');
      return;
    } finally {
      setLoading(false);
    }
    if (dup?.count > 0) {
      const shown = dup.items.slice(0, 15);   // 알림창 높이 제한 없음 → 줄 수 제한
      const lines = shown.map(d => `· ${d.row}행 ${d.field} ${d.value} — ${d.reason}`);
      const more = dup.count > shown.length ? `\n… 외 ${numFmt(dup.count - shown.length)}건` : '';
      showMsg(
        `고객ID·전화번호 중복 ${numFmt(dup.count)}건이 있어 저장하지 않았습니다.\n\n${lines.join('\n')}${more}\n\n`
        + '중복을 고친 뒤 다시 [저장]하세요. (한 건도 저장되지 않았습니다)',
        'error');
      return;
    }

    setConfirmDlg({
      show: true, message: `${numFmt(rows.length)}건을 등록하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        saveCtrlRef.current?.abort();
        const ctrl = new AbortController();
        saveCtrlRef.current = ctrl;
        setLoading(true);
        // 대량 등록은 1,000건씩 청크로 나눠 순차 전송 → 청크마다 별도 트랜잭션 커밋.
        // 504(타임아웃) 방지 + 단일 거대 트랜잭션이 막판에 전체 롤백되는 사고 차단.
        // 앞 청크는 즉시 확정 저장되므로, 중간 실패 시 남은 분만 다시 시도하면 됨.
        const CHUNK = 1000;
        const total = rows.length;
        const qs = `h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=ALL`;
        let savedCount = 0;
        let stopIdx = -1;        // 실패한 청크의 시작 인덱스(0-base). -1=전부 성공
        let errMsg = '';
        try {
          for (let i = 0; i < total; i += CHUNK) {
            const chunk = rows.slice(i, i + CHUNK);
            const to = Math.min(i + CHUNK, total);
            setLoadingMsg(`저장 중... ${numFmt(to)} / ${numFmt(total)}건`);
            try {
              const res = await apiFetchRaw(`/api/customer-cret/save?${qs}`, null, {
                method: 'POST', body: JSON.stringify({ rows: chunk }), signal: ctrl.signal,
              });
              savedCount += (res?.saved || 0);
            } catch (e) {
              if (e.name === 'AbortError') return;   // 취소: 앞 청크는 이미 저장됨
              stopIdx = i; errMsg = e.message;
              break;                                  // 이후 청크 중단(앞 청크는 확정 저장됨)
            }
          }
        } finally {
          setLoading(false);
        }
        if (stopIdx >= 0) {
          setBulkData(rows.slice(stopIdx));           // 실패 청크부터 남겨 재시도 가능
          showMsg(
            `일부만 저장되었습니다.\n` +
            `· 저장 완료: ${numFmt(savedCount)}건\n` +
            `· ${numFmt(stopIdx + 1)}번째 행 부근 청크에서 중단\n` +
            `· 오류: ${errMsg}\n` +
            `이미 저장된 건은 유지됩니다. 남은 ${numFmt(total - stopIdx)}건을 점검 후 다시 [저장]하세요.`,
            'error');
        } else {
          showMsg(`등록 완료: ${numFmt(savedCount)}건`, 'success');
          setBulkData([]);
        }
      },
    });
  };

  /* ──────────────── 수동포인트관리 ──────────────── */

  /* CustomerSelectDialog에서 선택 추가 — 중복 cs_id 제외, 잔여 참고값(cs_avb_pnt) 스냅샷 보관 */
  const onAddPointsCustomers = (rows) => {
    const existing = new Set(pointsDataRef.current.map(r => r.cs_id));
    const fresh = (rows || []).filter(r => !existing.has(r.cs_id));
    setPointsData(prev => [...prev, ...fresh.map(r => ({
      _uid: ++pointsUidRef.current,
      cs_id: r.cs_id, cs_nm: r.cs_nm, csmr_id: r.csmr_id || '',
      cs_avb_pnt: r.cs_avb_pnt ?? 0, adjust_type: 'ADD', amount: 0, memo: '',
    }))]);
    return { added: fresh.length, dup: (rows?.length || 0) - fresh.length };
  };

  const handlePointsCellChange = useCallback((rowIdx, key, value) => {
    const target = pointsDataRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setPointsData(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: value } : r));
  }, []);

  /* 저장 전 로컬 조정 대상 제거 — 서버에는 아직 반영 안 된 워크리스트라 API 호출 불필요 */
  const doDeletePointsRow = () => {
    const list = pointsDataRef.current || [];
    if (pointsSelectedIdx < 0 || pointsSelectedIdx >= list.length) {
      showMsg('삭제할 행을 선택하세요.', 'warning'); return;
    }
    const target = list[pointsSelectedIdx];
    setPointsData(prev => prev.filter(r => r._uid !== target._uid));
    setPointsSelectedIdx(-1);
  };

  const downloadPointsSample = () => {
    setConfirmDlg({
      show: true, message: '포인트 조정 엑셀 양식을 다운로드하시겠습니까?\n\n⚠ 머리글(헤더) 명칭을 변경하면 인식되지 않습니다.',
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const sample = [
          ['C00001', '적립', 1000, '이벤트 보상'],
          ['C00002', '차감', 500, '오적립 정정'],
        ];
        const ws = XLSX.utils.aoa_to_sheet([POINTS_EXCEL_HEADERS, ...sample]);
        ws['!cols'] = POINTS_EXCEL_HEADERS.map(() => ({ wch: 14 }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, '포인트조정');
        XLSX.writeFile(wb, '포인트조정_양식.xlsx');
      },
    });
  };

  const parsePointsExcel = (file) => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: 'array', cellDates: true });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
        if (!aoa.length) { showMsg('엑셀에 데이터가 없습니다.', 'warning'); return; }
        // 고정 4열(고객ID/조정구분/포인트/사유) — 헤더 순서 그대로 인덱스로 매핑
        const existing = new Set(pointsDataRef.current.map(r => r.cs_id));
        const rows = aoa.slice(1).map(arr => {
          const cs_id = String(arr?.[0] ?? '').trim();
          if (!cs_id || existing.has(cs_id)) return null;
          const adjust_type = toAdjustType(arr?.[1]);
          const amount = toNum(arr?.[2]);
          const memo = String(arr?.[3] ?? '').trim();
          existing.add(cs_id);
          return {
            _uid: ++pointsUidRef.current, cs_id, cs_nm: '', csmr_id: '',
            cs_avb_pnt: 0, adjust_type: adjust_type || 'ADD', amount, memo,
          };
        }).filter(Boolean);
        if (!rows.length) { showMsg('불러올 데이터가 없습니다(고객ID 필수, 중복 제외).', 'warning'); return; }
        setPointsData(prev => [...prev, ...rows]);
        showMsg(`엑셀 ${rows.length}건을 불러왔습니다. 조정구분·포인트를 확인 후 저장하세요.`, 'success');
      } catch (err) {
        showMsg('엑셀 파일을 읽을 수 없습니다: ' + err.message, 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handlePointsFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) parsePointsExcel(file);
    e.target.value = '';
  };

  const doSavePoints = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('포인트 조정은 매장을 선택하세요.', 'warning'); return;
    }
    if (pointsData.length === 0) { showMsg('조정할 고객이 없습니다.', 'warning'); return; }
    const bad = pointsData.filter(r => !r.cs_id || !(Number(r.amount) > 0) || !r.adjust_type);
    if (bad.length) { showMsg('고객ID·조정구분·조정포인트를 확인하세요.', 'warning'); return; }

    setConfirmDlg({
      show: true,
      message: `${pointsData.length}건 포인트 조정을 저장하시겠습니까?\n적립/차감 처리 후 되돌릴 수 없습니다.`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        pointsSaveCtrlRef.current?.abort();
        const ctrl = new AbortController();
        pointsSaveCtrlRef.current = ctrl;
        setLoadingMsg('저장 중...');
        setLoading(true);
        try {
          const qs = `h_id=${encodeURIComponent(filters.h_id)}&s_id=${encodeURIComponent(filters.s_id)}&shop_id=${encodeURIComponent(filters.shop_id)}`;
          const res = await apiFetchRaw(`/api/customer-points/adjust?${qs}`, null, {
            method: 'POST', body: JSON.stringify({
              rows: pointsData.map(r => ({
                cs_id: r.cs_id, adjust_type: r.adjust_type,
                amount: Number(r.amount) || 0, memo: r.memo || '',
              })),
            }), signal: ctrl.signal,
          });
          if (!res) return;
          const failedIds = new Set((res.failed || []).map(f => f.cs_id));
          setPointsData(prev => prev.filter(r => failedIds.has(r.cs_id)));
          const msg = `저장 완료: ${res.saved}건` + (res.failed?.length
            ? `\n실패: ${res.failed.length}건\n` + res.failed.slice(0, 10).map(f => `· ${f.cs_id}: ${f.reason}`).join('\n')
            : '');
          showMsg(msg, res.failed?.length ? 'warning' : 'success');
        } catch (e) {
          if (e.name === 'AbortError') return;
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  const onButton = (action) => {
    if (activeTab === 'bulk') {
      if (action === 'new') doNewBulk();
      if (action === 'save') doSaveBulk();
      if (action === 'close') onClose?.();
      return;
    }
    if (activeTab === 'points') {
      if (action === 'delete') doDeletePointsRow();
      if (action === 'save') doSavePoints();
      if (action === 'close') onClose?.();
      return;
    }
    if (action === 'new') doNew();
    if (action === 'search') doSearch();
    if (action === 'delete') doDelete();
    if (action === 'save') doSave();
    if (action === 'close') onClose?.();
  };

  /* ── 셀 변경: _uid로 원본 매칭 (§14) ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = dataRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r => r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r));
  }, []);

  /* ── 셀 더블클릭: checkbox/select → 해당 행~끝까지 일괄 (PB doubleclicked) ── */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (!canUnmask) return;
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    setConfirmDlg({
      show: true,
      message: `[${col.label}] 컬럼을\n${rowIdx + 1}행부터 마지막 행까지\n동일 값으로 설정하시겠습니까?`,
      onOk: () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        const filtered = dataRef.current;
        const uids = new Set();
        for (let i = rowIdx; i < filtered.length; i++) uids.add(filtered[i]._uid);
        setData(prev => prev.map(r => uids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r));
      },
    });
  }, [canUnmask]);

  /* ── 상단 브랜드/매장 변경 시 자동 조회 (특정 매장일 때만, PB itemchanged) ── */
  const prevKeyRef = useRef('');
  useEffect(() => {
    const key = `${filters.s_id}|${filters.shop_id}`;
    if (prevKeyRef.current === key) return;
    prevKeyRef.current = key;
    if (!filters.s_id) return;
    if (filters.shop_id && filters.shop_id !== 'ALL') doSearch();
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 컬럼: 권한자만 편집/원본노출, PII는 클라이언트 마스킹 표시 + 분류 드롭다운 주입 ── */
  const columns = useMemo(() => {
    const opts = minorOptions.map(m => ({ value: m.csmr_id, label: m.csmr_nm }));
    return BASE_COLUMNS.map(col => {
      const c = { ...col, editable: canUnmask && !!col.edit };
      if (col._dddw && col.key === 'csmr_id') c.options = opts;
      // 권한자: 원본을 받았으므로 표시값만 마스킹(포커스 시 원본). 비권한자: 서버 마스킹값 그대로.
      if (canUnmask && !rawView && CLIENT_MASK[col.key]) c.format = CLIENT_MASK[col.key];
      return c;
    });
  }, [canUnmask, rawView, minorOptions]);

  /* ── 일괄등록 컬럼: 기본 + 추가 컬럼, 가입매장/분류 옵션 주입 ── */
  const bulkColumns = useMemo(() => {
    const minorOpts = minorOptions.map(m => ({ value: m.csmr_id, label: m.csmr_nm }));
    return activeBulkFields.map(col => {
      if (col._shopdd) return { ...col, options: shopOptions };
      if (col._dddw && col.key === 'csmr_id') return { ...col, options: minorOpts };
      return col;
    });
  }, [activeBulkFields, shopOptions, minorOptions]);

  /* 추가 컬럼 선택 칩 (compact=그리드 위 한 줄용, 설명 생략) */
  const renderOptChip = (f, compact = false) => {
    const active = bulkOptKeys.includes(f.key);
    return (
      <button type="button" key={f.key} onClick={() => toggleBulkOpt(f)}
        title={f.desc ? `${f.header} — ${f.desc}` : f.header}
        style={{
          display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1,
          padding: compact ? '2px 8px' : '4px 10px', borderRadius: 4,
          border: active ? '1px solid #3b82f6' : '1px solid #cbd5e1',
          background: active ? '#eff6ff' : '#fff',
          color: active ? '#1d4ed8' : '#64748b',
          cursor: 'pointer', transition: 'all 0.15s',
        }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600 }}>
          {active && <span style={{ fontSize: compact ? 11 : 13 }}>✓</span>}
          {f.header}
        </span>
        {!compact && f.desc && (
          <span style={{ fontSize: 10, fontWeight: 400, color: active ? '#3b82f6' : '#94a3b8' }}>{f.desc}</span>
        )}
      </button>
    );
  };

  const onBulkDrop = (e) => {
    e.preventDefault(); e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (file && /\.(xlsx?|csv)$/i.test(file.name)) parseBulkExcel(file);
    else showMsg('엑셀 파일(.xlsx, .xls)만 가능합니다.', 'warning');
  };

  const onEnter = (e) => { if (e.key === 'Enter') doSearch(); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative', background: '#fff' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={activeTab === 'bulk'
            ? { new: canUnmask, search: false, delete: false, save: canUnmask, close: true }
            : activeTab === 'points'
            ? { new: false, search: false, delete: canUnmask, save: canUnmask, close: true }
            : { new: canUnmask, search: true, delete: canUnmask, save: canUnmask, close: true }}
          onButton={onButton}
        >
          {activeTab === 'points' ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => {
                  if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
                  if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('포인트 조정은 매장을 선택하세요.', 'warning'); return; }
                  setPointsPickerOpen(true);
                }} disabled={!canUnmask}
                style={{ padding: '5px 14px', fontSize: 12, fontWeight: 600, border: '1px solid #2563eb',
                  borderRadius: 4, background: canUnmask ? '#eff6ff' : '#f1f5f9',
                  color: canUnmask ? '#1d4ed8' : '#94a3b8', cursor: canUnmask ? 'pointer' : 'not-allowed' }}>
                👤 고객선택
              </button>
              <button type="button" onClick={() => pointsFileRef.current?.click()} disabled={!canUnmask}
                style={{ padding: '5px 14px', fontSize: 12, fontWeight: 600, border: '1px solid #2563eb',
                  borderRadius: 4, background: canUnmask ? '#eff6ff' : '#f1f5f9',
                  color: canUnmask ? '#1d4ed8' : '#94a3b8', cursor: canUnmask ? 'pointer' : 'not-allowed' }}>
                📥 엑셀 불러오기
              </button>
              <button type="button" onClick={downloadPointsSample}
                style={{ padding: '5px 14px', fontSize: 12, fontWeight: 600, border: '1px solid #22c55e',
                  borderRadius: 4, background: '#f0fdf4', color: '#15803d', cursor: 'pointer' }}>
                양식 다운로드
              </button>
              <input ref={pointsFileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handlePointsFileChange} />
              {canUnmask ? (
                <span style={{ fontSize: 11, color: '#6b7280' }}>[고객선택] 또는 [엑셀 불러오기]로 대상 추가 → 구분/포인트/사유 입력 후 [저장].</span>
              ) : (
                <span style={{ fontSize: 11, color: '#dc2626' }}>포인트 조정은 관리자만 가능합니다. 고객관리자 권한이 있어야 합니다.</span>
              )}
            </div>
          ) : activeTab === 'bulk' ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => bulkFileRef.current?.click()} disabled={!canUnmask}
                style={{ padding: '5px 14px', fontSize: 12, fontWeight: 600, border: '1px solid #2563eb',
                  borderRadius: 4, background: canUnmask ? '#eff6ff' : '#f1f5f9',
                  color: canUnmask ? '#1d4ed8' : '#94a3b8', cursor: canUnmask ? 'pointer' : 'not-allowed' }}>
                📥 엑셀 불러오기
              </button>
              <button type="button" onClick={downloadBulkSample}
                style={{ padding: '5px 14px', fontSize: 12, fontWeight: 600, border: '1px solid #22c55e',
                  borderRadius: 4, background: '#f0fdf4', color: '#15803d', cursor: 'pointer' }}>
                양식 다운로드
              </button>
              <input ref={bulkFileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleBulkFileChange} />
              {canUnmask ? (
                <span style={{ fontSize: 11, color: '#6b7280' }}>[신규]로 행 추가 또는 엑셀 업로드 후 [저장]. 가입매장은 행별 선택.</span>
              ) : (
                <span style={{ fontSize: 11, color: '#dc2626' }}>엑셀 등록은 관리자만 가능합니다. 고객관리자 권한이 있어야 합니다.</span>
              )}
            </div>
          ) : (
            <>
              {/* 분류 */}
              <label className="filter-label">분류</label>
              <select value={csmrId} onChange={e => setCsmrId(e.target.value)} style={selectStyle}>
                <option value="">전체</option>
                {minorOptions.map(m => <option key={m.csmr_id} value={m.csmr_id}>{m.csmr_nm}</option>)}
              </select>

              {/* 상태 */}
              <div className="toolbar-radio-group">
                <label><input type="radio" name="cstatus" checked={status === 'A'} onChange={() => setStatus('A')} /><span>전체</span></label>
                <label><input type="radio" name="cstatus" checked={status === 'Y'} onChange={() => setStatus('Y')} /><span>가입</span></label>
                <label><input type="radio" name="cstatus" checked={status === 'N'} onChange={() => setStatus('N')} /><span>탈퇴</span></label>
              </div>

              {/* 검색어 */}
              <ClearableInput value={kwNm} onChange={e => setKwNm(e.target.value)} onClear={() => setKwNm('')}
                placeholder="고객명" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 100 }} onKeyDown={onEnter} />
              <ClearableInput value={kwTel} onChange={e => setKwTel(e.target.value)} onClear={() => setKwTel('')}
                placeholder="전화번호" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 120 }} onKeyDown={onEnter} />
              <ClearableInput value={kwId} onChange={e => setKwId(e.target.value)} onClear={() => setKwId('')}
                placeholder="고객ID" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 100 }} onKeyDown={onEnter} />

              {/* 가입일 */}
              <label className="filter-label" style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                <input type="checkbox" checked={useDate} onChange={e => setUseDate(e.target.checked)} />가입일
              </label>
              {useDate && (
                <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="" />
              )}

              {/* 원본 보기 (권한자만) */}
              {canUnmask && (
                <label className="filter-label" style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                  <input type="checkbox" checked={rawView} onChange={e => setRawView(e.target.checked)} />원본 보기
                </label>
              )}
            </>
          )}
        </PageToolbar>
      </div>

      {/* ── 탭 헤더 ── */}
      <div className="tab-header">
        <button type="button" className={`tab-btn ${activeTab === 'list' ? 'active' : ''}`} onClick={() => setActiveTab('list')}>고객 목록</button>
        <button type="button" className={`tab-btn ${activeTab === 'bulk' ? 'active' : ''}`} onClick={() => setActiveTab('bulk')}>일괄등록</button>
        <button type="button" className={`tab-btn ${activeTab === 'points' ? 'active' : ''}`} onClick={() => setActiveTab('points')}>수동포인트관리</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {activeTab === 'list' ? (
          <DataGrid excelMask
            menuId={MENU_ID} gridId="dw_1" columns={columns}
            data={data}
            onCellChange={canUnmask ? handleCellChange : undefined}
            onCellDblClick={handleCellDblClick}
            onRowClick={(row, idx) => setSelectedIdx(idx)}
            excelName="고객목록"
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          />
        ) : activeTab === 'bulk' ? (
          bulkData.length === 0 ? (
            /* ── 입력 전: 기본/추가 컬럼 선택 + 파일 끌어놓기 (GoodsExcelCret 동일 구성) ── */
            <div style={{ height: '100%', overflow: 'auto', padding: '16px 24px', boxSizing: 'border-box',
                          display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#334155', marginBottom: 8 }}>기본 컬럼</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8,
                              background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12 }}>
                  {BULK_BASE.map(f => (
                    <div key={f.key} style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: 6,
                                              padding: '8px 10px', textAlign: 'center' }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#1e293b' }}>
                        {f.header}
                        {f.required && <span style={{ color: '#dc2626', marginLeft: 2 }}>*</span>}
                      </div>
                      {f.desc && <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>{f.desc}</div>}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#334155', marginBottom: 8 }}>
                  추가 컬럼 <span style={{ fontWeight: 400, color: '#94a3b8', fontSize: 11 }}>클릭하여 양식·입력칸에 포함</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6,
                              background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12 }}>
                  {BULK_OPTIONAL.map(f => renderOptChip(f))}
                </div>
              </div>

              <div onDragOver={e => e.preventDefault()} onDrop={onBulkDrop}
                onClick={() => bulkFileRef.current?.click()}
                style={{ flex: 1, minHeight: 120, display: 'flex', flexDirection: 'column',
                         alignItems: 'center', justifyContent: 'center', gap: 8,
                         border: '2px dashed #cbd5e1', borderRadius: 10, background: '#fafbfc', cursor: 'pointer' }}>
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <path d="M14 2v6h6" /><path d="M12 18v-6" /><path d="M9 15l3-3 3 3" />
                </svg>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#475569' }}>엑셀 파일을 드래그하거나 클릭하여 선택</div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>또는 상단 [신규]로 한 줄씩 입력</div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', paddingBottom: 4 }}>
                <button type="button" onClick={downloadBulkSample}
                  style={{ padding: '8px 24px', fontSize: 12, fontWeight: 600, border: '1px solid #22c55e',
                           borderRadius: 6, background: '#f0fdf4', color: '#15803d', cursor: 'pointer' }}>
                  양식 다운로드
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              {/* ── 입력 후: 건수 + 추가 컬럼 토글 + 초기화 ── */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: '6px 12px',
                            background: '#f8fafc', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#334155', marginRight: 6 }}>총 {numFmt(bulkData.length)}건</span>
                <span style={{ fontSize: 11, color: '#64748b' }}>추가 컬럼</span>
                {BULK_OPTIONAL.map(f => renderOptChip(f, true))}
                <div style={{ flex: 1 }} />
                <button type="button" onClick={resetBulk}
                  style={{ padding: '4px 12px', fontSize: 11, fontWeight: 600, border: '1px solid #fca5a5',
                           borderRadius: 4, background: '#fff', color: '#dc2626', cursor: 'pointer' }}>
                  초기화
                </button>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                <DataGrid excelMask
                  menuId={MENU_ID} gridId="dw_bulk" columns={bulkColumns}
                  data={bulkData}
                  onCellChange={canUnmask ? handleBulkCellChange : undefined}
                  excelName="고객일괄등록"
                  emptyMessage="[신규] 또는 [엑셀 불러오기]로 행을 추가하세요."
                />
              </div>
            </div>
          )
        ) : (
          <DataGrid excelMask
            menuId={MENU_ID} gridId="dw_points" columns={POINTS_COLUMNS}
            data={pointsData}
            onCellChange={canUnmask ? handlePointsCellChange : undefined}
            onRowClick={(row, idx) => setPointsSelectedIdx(idx)}
            excelName="포인트조정"
            emptyMessage="[고객선택] 또는 [엑셀 불러오기]로 조정 대상을 추가하세요."
          />
        )}
      </div>

      <LoadingOverlay show={loading} message={loadingMsg} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
      <CustomerSelectDialog
        show={pointsPickerOpen} h_id={filters.h_id} s_id={filters.s_id}
        onAddMany={onAddPointsCustomers} onClose={() => setPointsPickerOpen(false)}
        addedIds={pointsData.map(r => r.cs_id)}
      />
    </div>
  );
};

export default CustomerCret;
