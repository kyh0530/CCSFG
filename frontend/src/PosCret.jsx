/**
 * POS 등록 (PosCret.jsx)
 * PB w_pos_cret 변환
 *
 * 구조: 좌측 POS 목록(dw_1) + 우측 선택 POS 설정 폼(dw_2: d_pos_cret_option1)
 * - 신규: POS ID 직접 입력 (비우면 서버가 자동채번), 기본값 설정
 * - Y/N 로 두었던 pos 표 칸은 매장 POS 설정 정의(/api/shop-cfg-cret/schema)대로 토글·선택·입력으로 그린다
 * - 저장: 신규/수정 행 일괄 저장
 * - 삭제: 선택 POS 즉시 삭제 후 목록 갱신
 * - pos_mst_yn='Y' 설정 시 동일 매장 다른 POS 자동 'N' 처리
 * [CCSFG 2026-11-13] PB 신화푸드판 기준 — 목록 ID·포스 명칭·사용·순서, 'POS 옵션 설정' 은 포스명·ID·포스 로그인 유형만 보인다.
 *   PB 에서 숨긴 나머지 옵션(webCC 폼)은 사용자 결정으로 '추가 설정 (관리자용)' 접힌 묶음에 남김. PB '추가설정' 탭은 PB 에서도 숨긴 탭.
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import ToggleSwitch from './ToggleSwitch';
import './ToggleSwitch.css';
import ShopPosImportDialog from './ShopPosImportDialog';
import { ShopImportButton } from './ShopSnapshotImportDialog';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_pos_cret';
const MORE_BTN = { title: '__more', fields: [] };   // 폼 안 '추가 설정 (관리자용)' 버튼 자리

/* ── 드롭다운 옵션 ── */
/* POS 유형·화면 유형 — CubeStation PosConfig.jsx POS_ST_OPTIONS / POS_RUN_ST_OPTIONS 와 같은 코드·이름.
   후불제는 메인화면 버튼 위치로 B(하단)·R(우측)이 갈린다(화면 버튼 설정 ShopCfgComponentPanel 도 같은 구분).
   P(프린터 서버)는 PB 시절 코드라 기존 자료를 위해 남긴다. 목록에 없는 값은 폼에서 '(기존값)' 으로 보존된다. */
const OPT_POS_ST = [
  { value: 'F', label: '선불제' },
  { value: 'B', label: '후불제(하단)' },
  { value: 'R', label: '후불제(우측)' },
  { value: 'K', label: 'KDS' },
  { value: 'I', label: 'DID' },
  { value: 'P', label: '프린터 서버' },
];
const OPT_RUN_ST = [
  { value: 'F_ST_3', label: '일체형2' },
  { value: 'CDPOS', label: 'CDPOS' },
  { value: 'R_ST_3', label: 'CRPOS(유통형)' },
  { value: 'F_ST_1', label: '분리형(주문,결제)' },
  { value: 'F_ST_2', label: '일체형1' },
  { value: 'R_ST_1', label: '유통형1' },
  { value: 'R_ST_2', label: '유통형2' },
  { value: 'D_ST_1', label: '배달형' },
  { value: 'K_ST_2', label: '키오스크(1080*1920)' },
  { value: 'K_ST_3', label: '키오스크(768*1024)' },
  { value: 'K_ST_R1', label: '유통키오스크(1080*1920)' },
  { value: 'K_ST_R2', label: '유통키오스크(768*1024)' },
  { value: 'T_ST_1', label: '태블릿(안드로이드)' },
];
const OPT_KDS_ID = [
  { value: '', label: '-' },
  { value: 'N', label: '기본' },
  { value: 'Y', label: '2 라인' },
];
const OPT_KDS_USE_ST = [
  { value: 'N', label: '사용 안함' },
  { value: 'A', label: '주문별 KDS' },
  { value: 'B', label: '상품별 KDS' },
  { value: 'K', label: '기본 KDS' },
];
const OPT_CRT_VER = [
  { value: '', label: '-' },
  { value: 'R4', label: 'R4' },
  { value: 'R5', label: 'R5' },
];
const OPT_LOGIN_ST = [
  { value: 'N', label: '기본 방식' },
  { value: 'Y', label: '에스원 근태 연동 방식' },   // PB d_pos_cret_option1 values
];
const OPT_YN = [
  { value: 'Y', label: 'Y' },
  { value: 'N', label: 'N' },
];
/* 주변장치 — CubeStation PosConfig.jsx 연결 장비 탭(PORT_OPTIONS·BAUD_OPTIONS·제조사·수신유형)과 같은 값.
   pos 표에서 포트는 숫자(1=COM1), 속도는 숫자(저울만 문자) — 값은 문자열로 주고받고 서버가 형 변환한다. */
const OPT_PORT = [
  { value: '', label: '(선택)' },
  ...Array.from({ length: 20 }, (_, i) => ({ value: String(i + 1), label: `COM${i + 1}` })),
];
const OPT_BAUD = [
  { value: '', label: '(선택)' },
  ...['4800', '9600', '19200', '38400', '57600', '115200'].map(v => ({ value: v, label: v })),
];
const OPT_CID_MKR = [
  { value: '', label: '(선택)' },
  { value: 'B1', label: '배달정보(1PORT)' }, { value: 'BD', label: '배달정보(2~4)' },
  { value: 'BT', label: '부르미' },
];
const OPT_CID_ST = [
  { value: '', label: '(선택)' },
  { value: '2', label: '수신시 무조건 신규주문' }, { value: '3', label: '테이블화면에서만 신규주문' },
];
const OPT_PGR_MKR = [
  { value: '', label: '(선택)' },
  { value: 'LM', label: '링크맨(푸드코트)' }, { value: 'L1', label: '링크맨(일반)' },
  { value: 'BT', label: '벨텍,NE콜' }, { value: 'LD', label: '리텍디스펜서' }, { value: 'LT', label: '리텍' },
];

/* ── 좌측 목록 컬럼 — POS 화면(1024×768)에서 우측 설정 폼 자리를 남기도록 좁게.
   순번·사용은 폼에 있고, 사용 안 함인 POS 는 목록에 빨간 취소선으로 보인다(cancelField) ── */
const LIST_COLS = [   // PB d_pos_cret 보이는 칸 그대로 (2026-11-13)
  { key: 'pos_id', label: 'ID', width: 58 },
  { key: 'pos_nm', label: '포스 명칭', width: 110 },
  { key: 'live_yn', label: '사용', width: 44, align: 'center', format: v => (v === 'N' ? '' : '✓') },
  { key: 'sort_no', label: '순서', width: 44, type: 'num', noSum: true, align: 'center' },
];
const LIST_W_DEFAULT = 284;             // 좌측 목록 기본 폭 (드래그로 조절) — 1024 화면에서 우측 2열 유지
const LIST_W_MIN = 200;
const LIST_W_MAX = 560;

/* ── Y/N 선택으로 두었던 칸의 실제 입력 방식 ──
   매장 POS 설정(/api/shop-cfg-cret/schema, POS별 설정·매장 옵션)의 pos 표 정의를 그대로 쓴다.
   이 화면은 pos 표를 다루는데 Y/N 로만 그려 두어, 실제로는 여러 값(A·P·S…)이거나 매수 입력인 칸이
   잘못 보이고 이름도 틀린 칸이 있었다(예: pos_fgt_yn = 지문인식기 사용).
     type 'yn'           → on/off 토글
     선택지(opts)가 있음 → 그 선택지로 고르는 칸
     그 밖               → 입력칸
   정의를 못 받으면 이름이 _yn 으로 끝나는 칸만 토글, 나머지는 원래대로 Y/N 선택. */
const resolveYnField = (f, def) => {
  if (!def) return { ...f, kind: f.key.endsWith('_yn') ? 'toggle' : 'select' };
  const base = { ...f, label: f.keepLabel ? f.label : (def.label || f.label), tip: def.tip || '' };
  if (def.type === 'yn') return { ...base, kind: 'toggle' };
  if (def.opts?.length) {
    return { ...base, kind: 'select', options: def.opts.map(o => ({ value: o.v, label: o.l })) };
  }
  return { ...base, kind: 'input', options: undefined, type: undefined, maxLength: def.len };
};

/* ── PB 'POS 옵션 설정'(d_pos_cret_option1) 에 보이는 칸 — 포스명·ID·포스 로그인 유형. 사용·순서는 PB 목록 칸 ── */
const PB_SECTION = {
  title: 'POS 옵션 설정',
  fields: [
    { key: 'pos_nm',       label: '포스명',  wide: true },
    // POS ID 는 매장 POS 와 같아야 포스별 분류 설정이 매장에서 먹는다. 직접 입력을 허용한다.
    { key: 'pos_id',       label: 'ID',      hint: '매장 POS ID 와 같게 · 비우면 자동' },
    { key: 'pos_login_st', label: '포스 로그인 유형', type: 'select', options: OPT_LOGIN_ST },
    { key: 'live_yn',      label: '사용',    type: 'select', options: OPT_YN, keepLabel: true },
    { key: 'sort_no',      label: '순서',    type: 'num' },
  ],
};

/* ── 추가 설정 (관리자용) — PB 에서 숨긴 칸. webCC 폼 그대로 (2026-11-13 사용자 결정 '접어 두기') ── */
const FORM_SECTIONS = [
  {
    title: '기본 정보',
    fields: [
      { key: 'pos_st',    label: 'POS 상태',  type: 'select', options: OPT_POS_ST },
      { key: 'pos_mst_yn',label: '마스터 POS', type: 'select', options: OPT_YN },
      { key: 'pos_open_yn',label: '개점여부', type: 'select', options: OPT_YN },
      { key: 'pos_run_st',label: '동작상태',  type: 'select', options: OPT_RUN_ST },
    ],
  },
  {
    title: 'KDS / 프린터',
    fields: [
      { key: 'van_id',          label: 'VAN ID' },
      { key: 'pos_kds_id',      label: 'KDS ID',       type: 'select', options: OPT_KDS_ID },
      { key: 'pos_kds_use_st',  label: 'KDS 사용상태', type: 'select', options: OPT_KDS_USE_ST },
      { key: 'pos_bs_prt_id',   label: '기본 프린터 ID' },
      { key: 'pos_prt_svr_yn',  label: '프린터 서버',  type: 'select', options: OPT_YN },
      { key: 'pos_prt_run_id',  label: '주문 프린터 ID' },
      { key: 'pos_bs_gdmr_id',  label: '기본 상품마스터 ID' },
      { key: 'pos_bs_tbmr_id',  label: '기본 테이블마스터 ID' },
      { key: 'pos_bs_tb_id',    label: '기본 테이블 ID' },
    ],
  },
  {
    title: '영수증 / CRT',
    fields: [
      { key: 'pos_crt_ver',              label: 'CRT 버전',         type: 'select', options: OPT_CRT_VER },
      { key: 'pos_crt_msr_jc',           label: 'MSR JC' },
      { key: 'pos_crt_rct_shop_prt_st',  label: '매장 영수증 출력', type: 'select', options: OPT_YN },
      { key: 'pos_crt_rct_van_prt_yn',   label: '카드사 영수증 출력', type: 'select', options: OPT_YN },
      { key: 'pos_crt_rct_vst_prt_yn',   label: '승인내역 포함',    type: 'select', options: OPT_YN },
      { key: 'pos_cash_rct_auto_st',     label: '현금영수증 자동',  type: 'select', options: OPT_YN },
      { key: 'pos_cash_rct_shop_prt_st', label: '현금영수증 매장출력', type: 'select', options: OPT_YN },
    ],
  },
  {
    title: '주방 전표 / 주문',
    fields: [
      { key: 'pos_gd_odr_dp_st',       label: '상품주문 표시',  type: 'select', options: OPT_YN },
      { key: 'pos_bill_prt_st',         label: '주방전표 출력',  type: 'select', options: OPT_YN },
      { key: 'pos_bill_odr_qty_st',     label: '주문수량 표시',  type: 'select', options: OPT_YN },
      { key: 'pos_bill_prt_add_odr_st', label: '추가주문 출력',  type: 'select', options: OPT_YN },
      { key: 'pos_bill_prt_add_yn',     label: '전표 추가출력',  type: 'select', options: OPT_YN },
      { key: 'pos_bill_prt_zero_yn',    label: '0수량 출력',     type: 'select', options: OPT_YN },
      { key: 'pos_odr_qty_add_st',      label: '주문수량 추가',  type: 'select', options: OPT_YN },
      { key: 'pos_cash_crg_st',         label: '현금충전',       type: 'select', options: OPT_YN },
      { key: 'pos_csx_open_st',         label: '현금서랍 오픈',  type: 'select', options: OPT_YN },
      { key: 'pos_auto_close_st',       label: '자동마감',       type: 'select', options: OPT_YN },
      { key: 'pos_auto_rct_st',         label: '자동영수증',     type: 'select', options: OPT_YN },
      { key: 'pos_dsn_st',              label: '디스플레이',     type: 'select', options: OPT_YN },
      { key: 'pos_fgt_yn',              label: '무료증정',       type: 'select', options: OPT_YN },
      { key: 'pos_bg_odr_st_yn',        label: '배경주문',       type: 'select', options: OPT_YN },
      { key: 'pos_odr_gd_yn',           label: '주문상품 표시',  type: 'select', options: OPT_YN },
    ],
  },
  /* 주변장치 — 장치마다 소제목, [사용 | 종류] 한 줄, [포트 | 속도] 한 줄 (newRow = 새 줄 왼쪽에서 시작).
     keepLabel: 소제목이 장치 이름을 말해 주므로 짧은 이름을 그대로 쓴다(정의 이름으로 바꾸지 않음). */
  {
    title: '주변장치',
    fields: [
      { header: '카드리더' },
      { key: 'pos_cdd_yn',       label: '사용',      type: 'select', options: OPT_YN, keepLabel: true },
      { key: 'cdd_id',           label: '장비 ID' },
      { key: 'pos_cdd_port',     label: '포트',      type: 'select', options: OPT_PORT, newRow: true },
      { key: 'pos_cdd_bdt',      label: '속도',      type: 'select', options: OPT_BAUD },
      { key: 'pos_cdd_close_st', label: '종료 방식', type: 'select', options: OPT_YN, keepLabel: true },

      { header: '바코드 스캐너' },
      { key: 'pos_scn_yn',       label: '사용',      type: 'select', options: OPT_YN, keepLabel: true },
      { key: 'pos_scn_value',    label: '자릿수값' },
      { key: 'pos_scn_port',     label: '포트',      type: 'select', options: OPT_PORT, newRow: true },
      { key: 'pos_scn_bdt',      label: '속도',      type: 'select', options: OPT_BAUD },

      { header: '전화 수신기 (CID)' },
      { key: 'pos_cid_yn',       label: '사용',      type: 'select', options: OPT_YN, keepLabel: true },
      { key: 'pos_cid_mkr',      label: '제조사',    type: 'select', options: OPT_CID_MKR },
      { key: 'pos_cid_port',     label: '포트',      type: 'select', options: OPT_PORT, newRow: true },
      { key: 'pos_cid_bdt',      label: '속도',      type: 'select', options: OPT_BAUD },
      { key: 'pos_cid_st',       label: '수신유형',  type: 'select', options: OPT_CID_ST },

      { header: '진동벨 (호출벨)' },
      { key: 'pos_pgr_yn',       label: '사용',      type: 'select', options: OPT_YN, keepLabel: true },
      { key: 'pos_pgr_mkr',      label: '제조사',    type: 'select', options: OPT_PGR_MKR },
      { key: 'pos_pgr_port',     label: '포트',      type: 'select', options: OPT_PORT, newRow: true },
      { key: 'pos_pgr_bdt',      label: '속도',      type: 'select', options: OPT_BAUD },
      { key: 'pos_pgr_bs_id',    label: '기지국 ID', type: 'num' },
      { key: 'pos_pgr_clt_yn',   label: '회수 기능', type: 'select', options: OPT_YN, keepLabel: true },

      { header: '저울' },
      { key: 'pos_scale_yn',     label: '사용',      type: 'select', options: OPT_YN, keepLabel: true },
      { key: 'pos_scale_port',   label: '포트',      type: 'select', options: OPT_PORT, newRow: true },
      { key: 'pos_scale_baud',   label: '속도',      type: 'select', options: OPT_BAUD },
    ],
  },
  {
    title: '라벨 / 재고',
    fields: [
      { key: 'pos_lbt_st',         label: '라벨 바코드', type: 'select', options: OPT_YN },
      { key: 'pos_lbt_prt_st',     label: '라벨 출력',   type: 'select', options: OPT_YN },
      { key: 'pos_gd_ea_yn',       label: '상품 수량',   type: 'select', options: OPT_YN },
      { key: 'pos_stk_dp_yn',      label: '재고 표시',   type: 'select', options: OPT_YN },
      { key: 'pos_sold_out_dp_yn', label: '품절 표시',   type: 'select', options: OPT_YN },
    ],
  },
  {
    title: '기타',
    fields: [
      { key: 'if_id',        label: 'IF ID' },
      { key: 'pos_dp_min_x', label: '최소화 X', type: 'num' },
      { key: 'pos_dp_min_y', label: '최소화 Y', type: 'num' },
      { key: 'memo',         label: '메모',     wide: true },
      { key: 'info',         label: '정보',     wide: true },
    ],
  },
];

/* ── 신규 행 기본값 ── */
const DEFAULT_ROW = {
  pos_id: '', pos_nm: '', pos_st: 'R', pos_open_yn: 'N', pos_run_st: 'F_ST_1',
  pos_mst_yn: 'N', pos_kds_id: 'N', pos_kds_use_st: 'N',
  pos_bs_prt_id: '', pos_prt_svr_yn: 'N', pos_bs_gdmr_id: '', pos_bs_tbmr_id: '',
  pos_bs_tb_id: '', pos_prt_run_id: '', van_id: '',
  pos_crt_ver: '', pos_crt_msr_jc: 'C',
  pos_crt_rct_shop_prt_st: 'N', pos_crt_rct_van_prt_yn: 'N', pos_crt_rct_vst_prt_yn: 'Y',
  pos_cash_rct_auto_st: 'N', pos_cash_rct_shop_prt_st: 'N',
  pos_gd_odr_dp_st: 'N', pos_cash_crg_st: 'N',
  pos_bill_prt_st: 'N', pos_bill_odr_qty_st: 'P', pos_bill_prt_add_odr_st: 'N', pos_bill_prt_add_yn: 'Y',
  pos_bill_prt_zero_yn: 'N', pos_odr_qty_add_st: 'N',
  pos_csx_open_st: 'N', pos_auto_close_st: 'A', pos_auto_rct_st: 'N',
  pos_fgt_yn: 'N', pos_dsn_st: 'N', pos_bg_odr_st_yn: 'N', pos_odr_gd_yn: 'N',
  pos_cdd_yn: 'Y', cdd_id: '', pos_cdd_port: null, pos_cdd_bdt: null, pos_cdd_close_st: 'N',
  pos_scn_yn: 'N', pos_scn_port: null, pos_scn_bdt: null, pos_scn_value: '',
  pos_lbt_st: 'N', pos_lbt_prt_st: 'N',
  pos_cid_yn: 'N', pos_cid_mkr: '', pos_cid_st: '2', pos_cid_port: null, pos_cid_bdt: null,
  pos_pgr_yn: 'N', pos_pgr_mkr: '', pos_pgr_port: null, pos_pgr_bdt: null, pos_pgr_bs_id: null, pos_pgr_clt_yn: 'N',
  pos_dp_min_x: 0, pos_dp_min_y: 0,
  pos_scale_yn: 'N', pos_scale_port: null, pos_scale_baud: '',
  pos_gd_ea_yn: 'N', pos_stk_dp_yn: 'N', pos_sold_out_dp_yn: 'N',
  live_yn: 'Y', if_id: '', memo: '', info: '', sort_no: 0,
  pos_login_st: 'N',
};

/* ── 인라인 스타일 ── */
const fldStyle = {
  height: 26, fontSize: 12, border: '1px solid #d1d5db', borderRadius: 3,
  padding: '0 6px', width: '100%', boxSizing: 'border-box', background: '#fff',
};
const fldStyleRo = { ...fldStyle, background: '#f3f4f6', color: '#6b7280' };
// 라벨은 좁은 화면에서 두 줄까지 넘어가게 둔다 (한 줄 고정 130px 이면 1024 화면에서 입력칸이 60px 로 찌그러짐)
const lblStyle = {
  fontSize: 11, color: '#6b7280', whiteSpace: 'normal', wordBreak: 'keep-all', lineHeight: 1.25,
  width: 100, flexShrink: 0, paddingTop: 4,
};

export default function PosCret({ user, onClose }) {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: '', shop_id: '',
  });
  const [liveAll, setLiveAll] = useState(true);  // true=전체, false=사용만
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [selectedUid, setSelectedUid] = useState(null);

  const { apiFetch } = useAbort();
  const uidRef = useRef(0);
  const filteredRef = useRef(data);
  filteredRef.current = data;

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });
  const [importDlg, setImportDlg] = useState(false);   // 매장 POS 설정 가져오기
  const [moreOpen, setMoreOpen] = useState(false);     // 추가 설정 (관리자용) 펼침 — 기본 접힘

  /* ── pos 표 항목 정의 (매장 POS 설정과 같은 원본) — Y/N 로 두었던 칸을 제대로 그리기 위함 ── */
  const [posDefs, setPosDefs] = useState({});
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const opts = { signal: ctrl.signal };
        const [dev, shopOpt] = await Promise.all([
          apiFetchRaw('/api/shop-cfg-cret/schema', { group: 'POS_DEV' }, opts),
          apiFetchRaw('/api/shop-cfg-cret/schema', { group: 'SHOP_OPT' }, opts),
        ]);
        const m = {};
        [dev, shopOpt].forEach(d => (d?.fields || []).forEach(f => {
          const k = String(f.key || '').toLowerCase();
          if (f.tbl === 'pos' && k && !m[k]) m[k] = f;   // POS별 설정 정의 우선
        }));
        setPosDefs(m);
      } catch (e) {
        if (e.name !== 'AbortError') console.warn('POS 항목 정의를 불러오지 못해 기본 방식으로 표시합니다:', e.message);
      }
    })();
    return () => ctrl.abort();
  }, []);

  /* ── 좌측 목록 폭 (드래그로 조절) ── */
  const [listW, setListW] = useState(LIST_W_DEFAULT);
  const dragRef = useRef({ x: 0, w: LIST_W_DEFAULT });
  const onResizeStart = useCallback((e) => {
    e.preventDefault();
    dragRef.current = { x: e.clientX, w: listW };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const onMove = (ev) => {
      const next = dragRef.current.w + (ev.clientX - dragRef.current.x);
      setListW(Math.min(LIST_W_MAX, Math.max(LIST_W_MIN, next)));
    };
    const onUp = () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [listW]);

  /* ── 선택된 행 ── */
  const selectedRow = data.find(r => r._uid === selectedUid) || null;
  const selectedIdx = data.findIndex(r => r._uid === selectedUid);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    setLoading(true);
    setSelectedUid(null);
    try {
      const result = await apiFetch('/api/pos-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: filters.shop_id,
        live_yn: liveAll ? 'Y' : 'N',
      });
      if (!result) return;
      // _orig_pos_id: POS ID 를 바꿔 저장할 때 서버가 어느 행이었는지 알아야 한다
      setData((result || []).map(r => ({ ...r, _uid: ++uidRef.current, _orig_pos_id: r.pos_id })));
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, liveAll, apiFetch]);

  /* ── 신규 ── */
  const doNew = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    const uid = ++uidRef.current;
    const newRow = { ...DEFAULT_ROW, _uid: uid, _isNew: true };
    setData(prev => [...prev, newRow]);
    setSelectedUid(uid);
    setSearched(true);
  }, [filters]);

  /* ── 삭제 ── */
  const doDelete = useCallback(() => {
    if (!selectedRow) { showMsg('삭제할 POS를 선택하세요.', 'warning'); return; }

    // 신규 행(미저장)은 그냥 목록에서 제거
    if (selectedRow._isNew) {
      setData(prev => prev.filter(r => r._uid !== selectedUid));
      setSelectedUid(null);
      return;
    }

    setConfirmDlg({
      show: true,
      type: 'error',
      message: `[${selectedRow.pos_id}] ${selectedRow.pos_nm}\n삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          await apiFetchRaw('/api/pos-cret/delete', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id,
              shop_id: filters.shop_id,
              pos_id: selectedRow.pos_id,
            }),
          });
          showMsg('삭제되었습니다.', 'success');
          setData(prev => prev.filter(r => r._uid !== selectedUid));
          setSelectedUid(null);
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [selectedRow, selectedUid, filters, apiFetch]);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }

    const saveRows = data.filter(r => r._isNew || r._dirty);
    if (!saveRows.length) { showMsg('변경된 데이터가 없습니다.', 'warning'); return; }

    // 유효성 검사
    for (const r of saveRows) {
      if (!r.pos_nm || r.pos_nm.trim() === '') {
        showMsg(`${data.indexOf(r) + 1}Line에 이름을 입력하세요!`, 'warning');   // PB 문구
        setSelectedUid(r._uid);
        return;
      }
      const pid = String(r.pos_id || '').trim();
      if (pid.length > 10) {
        showMsg('POS ID 는 10자 이내로 입력하세요.', 'warning');
        setSelectedUid(r._uid); return;
      }
      if (!r._isNew && !pid) {
        showMsg('POS ID 는 비워 둘 수 없습니다.', 'warning');
        setSelectedUid(r._uid); return;
      }
      if (pid && data.some(o => o._uid !== r._uid
          && String(o.pos_id || '').trim().toUpperCase() === pid.toUpperCase())) {
        showMsg(`POS ID 가 중복됩니다: ${pid}`, 'warning');
        setSelectedUid(r._uid); return;
      }
    }

    setConfirmDlg({
      show: true,
      message: `${saveRows.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(prev => ({ ...prev, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetchRaw('/api/pos-cret/save', null, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              h_id: filters.h_id, s_id: filters.s_id,
              shop_id: filters.shop_id, b_id: filters.b_id || '',
              rows: saveRows,
            }),
          });
          if (res?.saved !== undefined) {
            // 신규 행에 서버에서 채번된 pos_id 반영
            const assigned = res.assigned_ids || {};
            // 저장 후 _orig_pos_id 를 현재 값으로 맞춘다.
            // 그대로 두면 POS ID 를 연달아 바꿀 때 서버가 옛 ID 를 찾다가 조용히 넘어간다.
            setData(prev => prev.map(r => {
              if (r._isNew && assigned[r._uid]) {
                return { ...r, pos_id: assigned[r._uid], _orig_pos_id: assigned[r._uid],
                         _isNew: false, _dirty: false };
              }
              return r._dirty ? { ...r, _dirty: false, _orig_pos_id: r.pos_id } : r;
            }));
            showMsg(`저장 완료: ${res.saved}건`, 'success');
          }
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [data, filters, apiFetch]);

  /* ── 폼 필드 변경 ── */
  const handleFormChange = useCallback((field, value) => {
    if (!selectedUid) return;
    setData(prev => prev.map(r => {
      if (r._uid !== selectedUid) {
        // pos_mst_yn='Y' 설정 시 다른 POS는 'N'으로
        if (field === 'pos_mst_yn' && value === 'Y' && r.pos_mst_yn === 'Y') {
          return { ...r, pos_mst_yn: 'N', _dirty: !r._isNew };
        }
        return r;
      }
      return { ...r, [field]: value, _dirty: !r._isNew };
    }));
  }, [selectedUid]);

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    if (action === 'new') doNew();
    else if (action === 'search') doSearch();
    else if (action === 'delete') doDelete();
    else if (action === 'save') doSave();
    else if (action === 'close') onClose?.();
  }, [doNew, doSearch, doDelete, doSave, onClose]);

  /* ── 행 클릭 ── */
  const handleRowClick = useCallback((row) => {
    setSelectedUid(row._uid);
  }, []);

  /* ── 폼 렌더 ── */
  const renderForm = () => {
    if (!selectedRow) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
          height: '100%', color: '#9ca3af', fontSize: 13 }}>
          좌측 목록에서 POS를 선택하거나 [신규] 버튼을 누르세요.
        </div>
      );
    }

    return (
      <div style={{ padding: '8px 12px', overflowY: 'auto', height: '100%', boxSizing: 'border-box',
        maxWidth: 900 }}>
        {selectedRow._isNew && (
          <div style={{ marginBottom: 8, padding: '4px 10px', background: '#eff6ff',
            border: '1px solid #bfdbfe', borderRadius: 4, fontSize: 12, color: '#1d4ed8' }}>
            ✨ 신규 POS. POS ID 를 비워 두면 자동으로 매겨집니다.
            매장 기기와 맞추려면 매장에서 쓰는 POS ID 를 그대로 입력하세요.
          </div>
        )}
        {[PB_SECTION, MORE_BTN, ...(moreOpen ? FORM_SECTIONS : [])].map((section) => section === MORE_BTN ? (
          <div key="__more" style={{ marginBottom: 12 }}>
            <button type="button" onClick={() => setMoreOpen(v => !v)}
              style={{ height: 26, padding: '0 12px', fontSize: 12, fontWeight: 600, borderRadius: 4, cursor: 'pointer',
                border: '1px solid #d1d5db', background: moreOpen ? '#f3f4f6' : '#fff', color: '#374151' }}>
              {moreOpen ? '▾' : '▸'} 추가 설정 (관리자용)
            </button>
            {moreOpen && <span style={{ fontSize: 11, color: '#9ca3af', marginLeft: 8 }}>예전 프로그램에서는 보이지 않던 포스 옵션입니다. 잘 모르면 바꾸지 마세요.</span>}
          </div>
        ) : (
          <div key={section.title} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#374151',
              borderBottom: '1px solid #e5e7eb', paddingBottom: 4, marginBottom: 8 }}>
              {section.title}
            </div>
            {/* 1행 2열 고정 — 주변장치의 [포트 | 속도] 처럼 짝인 항목이 화면 폭과 관계없이 한 줄에 놓인다 */}
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
              gap: '4px 14px' }}>
              {section.fields.map((f0, i) => {
                if (f0.header) {
                  // 장치 소제목 (한 줄 전체)
                  return (
                    <div key={`h-${i}`} style={{ gridColumn: '1 / -1', fontSize: 11, fontWeight: 700,
                      color: '#2563eb', marginTop: i ? 6 : 0, paddingBottom: 2,
                      borderBottom: '1px dashed #e5e7eb' }}>{f0.header}</div>
                  );
                }
                // Y/N 로 두었던 칸은 실제 정의대로 (토글 / 선택지 / 입력)
                const f = f0.options === OPT_YN ? resolveYnField(f0, posDefs[f0.key])
                  : { ...f0, kind: f0.type === 'select' ? 'select' : 'input' };
                const val = selectedRow[f.key] ?? '';
                const isRo = f.readOnly;
                // 토글은 값이 Y/N(빈 값)일 때만. 다른 값이면 지워지지 않게 선택칸으로 보여준다
                const kind = f.kind === 'toggle' && !['Y', 'N', ''].includes(String(val)) ? 'select' : f.kind;
                const opts = kind === 'select' ? (f.options || OPT_YN) : [];
                // 포트·속도 0 은 '지정 안 함' — 화면에서만 (선택)으로 보인다(값은 건드리기 전까지 그대로)
                const selVal = (opts === OPT_PORT || opts === OPT_BAUD) && String(val) === '0' ? '' : String(val ?? '');
                const unknown = kind === 'select' && selVal !== '' && !opts.some(o => o.value === selVal);
                return (
                  <div key={f.key} title={f.tip || undefined}
                    style={{ display: 'flex', alignItems: 'flex-start', gap: 6, minHeight: 28,
                      gridColumn: f.wide ? '1 / -1' : (f.newRow ? '1 / 2' : undefined) }}>
                    <span style={lblStyle}>{f.label}</span>
                    {kind === 'toggle' ? (
                      <div style={{ paddingTop: 3 }}>
                        <ToggleSwitch checked={val === 'Y'}
                          onChange={on => handleFormChange(f.key, on ? 'Y' : 'N')} />
                      </div>
                    ) : kind === 'select' ? (
                      <select value={selVal}
                        onChange={e => handleFormChange(f.key, e.target.value)}
                        style={fldStyle}>
                        {unknown && <option value={selVal}>{selVal} (기존값)</option>}
                        {opts.map(o => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    ) : (
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <input
                          type={f.type === 'num' ? 'number' : 'text'}
                          value={val ?? ''}
                          readOnly={isRo}
                          maxLength={f.maxLength || undefined}
                          onChange={e => !isRo && handleFormChange(f.key, e.target.value)}
                          style={{ ...(isRo ? fldStyleRo : fldStyle), width: '100%' }}
                        />
                        {f.hint && (
                          <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 1 }}>{f.hint}</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {/* 등록/수정 정보 */}
        {!selectedRow._isNew && (
          <div style={{ fontSize: 11, color: '#9ca3af', borderTop: '1px solid #f3f4f6',
            paddingTop: 6, marginTop: 4 }}>
            등록: {selectedRow.cret_usrid} {String(selectedRow.cret_dt || '').slice(0, 19)}
            {selectedRow.mod_usrid && (
              <> &nbsp;|&nbsp; 수정: {selectedRow.mod_usrid} {String(selectedRow.mod_dt || '').slice(0, 19)}</>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh',
      overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        title="POS 등록"
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={handleButton}
        user={user}
      >
        <label className="filter-label" style={{ gap: 4 }}>
          <input type="checkbox" checked={liveAll}
            onChange={e => setLiveAll(e.target.checked)} />
          전체조회
        </label>
        <ShopImportButton
          disabled={!filters.s_id || !filters.shop_id || filters.shop_id === 'ALL'}
          onClick={() => setImportDlg(true)}>
          매장 POS 가져오기
        </ShopImportButton>
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex' }}>
        {/* 좌측: POS 목록 */}
        <div style={{ width: listW, flexShrink: 0,
          display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_1"
            columns={LIST_COLS}
            data={data}
            onRowClick={handleRowClick}
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
            showFooter={false}
            cancelField="live_yn"
            rowClassName={(row) =>
              row._uid === selectedUid ? 'pos-row-selected' :
              row._isNew ? 'pos-row-new' : ''
            }
          />
        </div>

        {/* 목록 폭 조절 핸들 */}
        <div onMouseDown={onResizeStart} title="드래그하여 너비 조절"
          style={{ width: 6, cursor: 'col-resize', flexShrink: 0, position: 'relative',
            background: '#f9fafb', borderLeft: '1px solid #e5e7eb' }}>
          <div style={{ position: 'absolute', top: '50%', left: 1, width: 3, height: 32,
            marginTop: -16, borderRadius: 2, background: '#cbd5e1' }} />
        </div>

        {/* 우측: 설정 폼 */}
        <div style={{ flex: 1, minWidth: 0, overflow: 'hidden',
          background: '#f9fafb', display: 'flex', flexDirection: 'column' }}>
          {renderForm()}
        </div>
      </div>

      <ShopPosImportDialog
        show={importDlg}
        h_id={filters.h_id} s_id={filters.s_id} b_id={filters.b_id}
        shop_id={filters.shop_id}
        onClose={() => setImportDlg(false)}
        onDone={doSearch}
      />
      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType}
        onClose={() => setAlertMsg('')} />

      <style>{`
        .pos-row-selected td { background: #eff6ff !important; }
        .pos-row-new td { background: #f0fdf4 !important; }
      `}</style>
    </div>
  );
}
