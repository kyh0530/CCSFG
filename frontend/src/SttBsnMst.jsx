import React, { useState, useCallback, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import { excelDateStrict } from './excelImport';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import DataGrid from './DataGrid';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import LoadingOverlay from './LoadingOverlay';
import { useAbort } from './fetchUtils';
import { fmtDec1, numFmt } from './formatUtils';
import { isCcUser } from './ccUser';
import { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

const PB_DW = 'd_stt_bsn_mst';
const PB_DWS = [PB_DW];
const PB_PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);   // PB ddlb_term

/**
 * SttBsnMst – 마감 매출 분석
 *
 * PB 원본: w_stt_bsn_mst / d_stt_bsn_mst
 * - dw_shop (브랜드→지사→매장) : PageToolbar 공통 처리
 * - uo_date (시작일~종료일)     : 기간 선택
 * - dw_1    (DataGrid)          : 마감 매출 데이터
 * - ERP 전송 버튼/기능 제거
 *
 * 계산 필드:
 *   cal_real_amt  = sb_real_amt - sb_dst_amt + sb_trd_amt (매출 금액)
 *   cal_bill_avg  = cal_real_amt / sb_ord_cnt             (빌단가)
 *                   합계행은 매출 금액 합계 ÷ 빌수 합계 (PB 는 일자별 빌단가 avg)
 *
 * [2026-11-26 신화푸드 회신 '봉사료 없음, 항목 순번·명칭 CC 기준'] [마감 매출 조회] 탭은 PB 양식 그대로(PbGrid, /api/stt-bsn-mst-pb) — 모든 계정.
 *   아래 대리점 이상 기능은 [마감 삭제] 탭(예전 표 + 선택 삭제) · [엑셀 등록] 탭으로 옮겼다.
 *
 * ── 대리점 이상 권한 전용 기능 (PB에는 없는 WebCC 추가 기능) ──
 *   · 조회 탭      : 행을 선택해 마감 매출 삭제
 *   · 엑셀 등록 탭 : 엑셀 파일로 마감 매출 일괄 등록
 *   두 기능 모두 마감 매출 테이블 하나만 다루며, 원장·상품별 집계는 건드리지 않는다.
 */

const MENU_ID = 'stt_bsn_mst';

/* ── 등록·삭제 허용 권한 (대리점 이상): CC 마스터 / 관리자(A) / 대리점(P) ── */
const canManageData = (user = {}) =>
  isCcUser(user)
  || ['A', 'P'].includes(user?.ccu_st || '');

/* ── 시간 포맷 (datetime → HH:mm) ── */
const timeFmt = (v) => {
  if (!v) return '';
  // "2024-01-15T14:30:00" or "2024-01-15 14:30:00" 형태 처리
  const m = String(v).match(/(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : v;
};

/* ── datetime 포맷 (datetime → YYYY-MM-DD HH:MM:SS) ── */
const dtFmt = (v) => {
  if (!v) return '';
  const s = String(v).replace('T', ' ');
  const m = s.match(/(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})/);
  return m ? `${m[1]} ${m[2]}` : s.slice(0, 19);
};

/* ── 날짜 포맷 (datetime → YYYY-MM-DD) ── */
const dateFmt = (v) => {
  if (!v) return '';
  return String(v).slice(0, 10);
};

/* ── 한 번에 삭제할 수 있는 기간 (선택 행의 가장 이른 일자 ~ 가장 늦은 일자) — 백엔드 _DEL_MAX_DAYS 와 같게 ── */
const DEL_MAX_DAYS = 31;

/* ── 컬럼 정의 (PB x좌표 순서 기반, visible=1만 기본 표시) ── */
const COLUMNS = [
  // ── 기본 정보 ──
  { key: 'shop_nm',          label: '매장명',        width: 120, align: 'left' },
  { key: 'bsn_dt',           label: '일자',          width: 90,  align: 'center', format: dateFmt },
  { key: '_day_nm',           label: '요일',          width: 50,  align: 'center', noSum: true, cellStyle: (row) => row._day_nm === '일' ? { color: '#e53e3e' } : row._day_nm === '토' ? { color: '#3182ce' } : undefined },

  // ── 매출 금액 ──
  { key: 'sb_amt',           label: '총 금액',       width: 100, type: 'num' },
  { key: 'sb_rtn_amt',       label: '반품 금액',     width: 90,  type: 'num' },
  { key: 'sb_ccl_amt',       label: '취소 금액',     width: 90,  type: 'num' },
  { key: 'sb_gd_dst_amt',    label: '단품 할인',     width: 90,  type: 'num' },
  { key: 'sb_dst_amt',       label: '주문 할인',     width: 90,  type: 'num' },
  { key: 'cal_real_amt',     label: '매출 금액',     width: 100, type: 'num', highlight: true },

  // ── 객수 / 빌수 ──
  { key: 'sb_vst_cnt',       label: '객수',          width: 60,  type: 'num' },
  { key: 'sb_ord_cnt',       label: '빌수',          width: 60,  type: 'num' },
  { key: 'cal_bill_avg',     label: '빌단가',        width: 80,  type: 'num' },

  // ── 세금 ──
  { key: 'sb_vos_amt',       label: '공급가액',      width: 100, type: 'num' },
  { key: 'sb_tax_amt',       label: '세액',          width: 90,  type: 'num' },
  // 회전율은 배수라 소수점 1자리로 표기하고 합계는 내지 않는다
  { key: 'sb_tb_trv_per',    label: '회전율',        width: 70,  type: 'num', noSum: true, format: fmtDec1 },

  // ── 결제 수단 ──
  { key: 'sb_rcb_amt',       label: '결제 금액',     width: 100, type: 'num' },
  { key: 'sb_cash_amt',      label: '현금',          width: 90,  type: 'num' },
  { key: 'sb_crt_amt',       label: '카드',          width: 90,  type: 'num' },
  { key: 'sb_vcr_amt',       label: '상품권',        width: 90,  type: 'num' },
  { key: 'sb_tick_amt',      label: '후불',          width: 90,  type: 'num' },
  { key: 'sb_pnt_amt',       label: '간편결제',      width: 90,  type: 'num' },
  { key: 'sb_oln_amt',       label: '온라인',        width: 90,  type: 'num' },
  { key: 'sb_etc_amt',       label: '선불카드',      width: 80,  type: 'num' },
  { key: 'sb_mlt_amt',       label: '식권',          width: 80,  type: 'num' },
  { key: 'sb_cs_pnt_amt',    label: '고객포인트',    width: 90,  type: 'num' },

  // ── 판매(입금) ──
  { key: 'sb_vcr_in_amt',    label: '상품권 판매',   width: 100, type: 'num' },
  { key: 'sb_tick_in_amt',   label: '미/선수금 입금', width: 110, type: 'num' },
  { key: 'sb_etc_in_amt',    label: 'PP카드 판매',   width: 100, type: 'num' },

  // ── 현금영수증 ──
  { key: 'sb_cash_rct_cnt',  label: '현/영',         width: 60,  type: 'num' },
  { key: 'sb_cash_rct_amt',  label: '현/영 금액',    width: 100, type: 'num' },

  // ── 횟수 ──
  { key: 'sb_ccl_cnt',       label: '취소 횟수',     width: 70,  type: 'num' },
  { key: 'sb_rtn_cnt',       label: '반품 횟수',     width: 70,  type: 'num' },
  { key: 'sb_shop_cnt',      label: '매장',          width: 60,  type: 'num' },
  { key: 'sb_pkg_cnt',       label: '포장',          width: 60,  type: 'num' },
  { key: 'sb_dlr_cnt',       label: '배달',          width: 60,  type: 'num' },

  // ── 기타 ──
  { key: 'sb_epse_amt',      label: '입출금 비용',   width: 100, type: 'num' },
  { key: 'sb_trn_dt',        label: '전송 일시',     width: 140, align: 'center', format: dtFmt },   // [CCSFG] PB d_stt_bsn_mst
  { key: 'cret_dt',          label: '개점 시간',     width: 140, align: 'center', format: dtFmt },
  { key: 'sb_dt',            label: '마감 시간',     width: 140, align: 'center', format: dtFmt },
  { key: 'sb_mod_yn',        label: '마감 후 수정',  width: 80,  align: 'center' },
  { key: 'sb_fm_cash_amt',   label: '개점 시재',     width: 90,  type: 'num', noSum: true },
  { key: 'sb_to_cash_amt',   label: '마감 시재',     width: 90,  type: 'num', noSum: true },
  { key: 'sb_fm_dt',         label: '첫 주문 시간',  width: 140, align: 'center', format: dtFmt },
  { key: 'sb_to_dt',         label: '최종 주문시간', width: 140, align: 'center', format: dtFmt },
];

/* ══════════════════════════════════════════════════════════════
   엑셀 등록 양식 – 조회 화면 컬럼 전체 + 매출금액 계산에 쓰이는 원본 컬럼
   key 는 마감 매출 테이블 컬럼명(대문자), header 는 엑셀 1행 제목
   ══════════════════════════════════════════════════════════════ */
const EXCEL_COLS = [
  { key: 'SHOP_ID',         header: '매장코드',       width: 90,  required: true, desc: '매장 코드 (예: 001)' },
  { key: 'BSN_DT',          header: '일자',           width: 95,  required: true, desc: 'YYYY-MM-DD', align: 'center' },

  { key: 'SB_AMT',          header: '총 금액',        width: 100, type: 'num' },
  { key: 'SB_RTN_AMT',      header: '반품 금액',      width: 90,  type: 'num' },
  { key: 'SB_CCL_AMT',      header: '취소 금액',      width: 90,  type: 'num' },
  { key: 'SB_GD_DST_AMT',   header: '단품 할인',      width: 90,  type: 'num' },
  { key: 'SB_DST_AMT',      header: '주문 할인',      width: 90,  type: 'num' },
  { key: 'SB_REAL_AMT',     header: '실매출 금액',    width: 100, type: 'num', desc: '매출 금액 = 실매출 - 주문할인 + 절사' },
  { key: 'SB_TRD_AMT',      header: '절사 금액',      width: 90,  type: 'num' },

  { key: 'SB_VST_CNT',      header: '객수',           width: 60,  type: 'num' },
  { key: 'SB_ORD_CNT',      header: '빌수',           width: 60,  type: 'num' },

  { key: 'SB_VOS_AMT',      header: '공급가액',       width: 100, type: 'num' },
  { key: 'SB_TAX_AMT',      header: '세액',           width: 90,  type: 'num' },
  { key: 'SB_TAXF_AMT',     header: '면세 금액',      width: 90,  type: 'num' },
  { key: 'SB_ENV_AMT',      header: '환경분담금',     width: 90,  type: 'num' },
  { key: 'SB_SVC_CRG_AMT',  header: '봉사료',         width: 80,  type: 'num' },
  { key: 'SB_TB_TRV_PER',   header: '회전율',         width: 70,  type: 'num', noSum: true, format: fmtDec1, desc: '소수점 1자리 (예: 3.2)' },

  { key: 'SB_RCB_AMT',      header: '결제 금액',      width: 100, type: 'num' },
  { key: 'SB_CASH_AMT',     header: '현금',           width: 90,  type: 'num' },
  { key: 'SB_CRT_AMT',      header: '카드',           width: 90,  type: 'num' },
  { key: 'SB_VCR_AMT',      header: '상품권',         width: 90,  type: 'num' },
  { key: 'SB_TICK_AMT',     header: '후불',           width: 90,  type: 'num' },
  { key: 'SB_PNT_AMT',      header: '간편결제',       width: 90,  type: 'num' },
  { key: 'SB_OLN_AMT',      header: '온라인',         width: 90,  type: 'num' },
  { key: 'SB_ETC_AMT',      header: '선불카드',       width: 80,  type: 'num' },
  { key: 'SB_MLT_AMT',      header: '식권',           width: 80,  type: 'num' },
  { key: 'SB_CS_PNT_AMT',   header: '고객포인트',     width: 90,  type: 'num' },

  { key: 'SB_VCR_IN_AMT',   header: '상품권 판매',    width: 100, type: 'num' },
  { key: 'SB_TICK_IN_AMT',  header: '미/선수금 입금', width: 110, type: 'num' },
  { key: 'SB_ETC_IN_AMT',   header: 'PP카드 판매',    width: 100, type: 'num' },

  { key: 'SB_CASH_RCT_CNT', header: '현/영',          width: 60,  type: 'num' },
  { key: 'SB_CASH_RCT_AMT', header: '현/영 금액',     width: 100, type: 'num' },

  { key: 'SB_CCL_CNT',      header: '취소 횟수',      width: 70,  type: 'num' },
  { key: 'SB_RTN_CNT',      header: '반품 횟수',      width: 70,  type: 'num' },
  { key: 'SB_SHOP_CNT',     header: '매장 주문수',    width: 80,  type: 'num' },
  { key: 'SB_PKG_CNT',      header: '포장 주문수',    width: 80,  type: 'num' },
  { key: 'SB_DLR_CNT',      header: '배달 주문수',    width: 80,  type: 'num' },

  { key: 'SB_EPSE_AMT',     header: '입출금 비용',    width: 100, type: 'num' },
  { key: 'CRET_DT',         header: '개점 시간',      width: 140, align: 'center', desc: 'YYYY-MM-DD HH:MM:SS (비우면 일자 00시)' },
  { key: 'SB_DT',           header: '마감 시간',      width: 140, align: 'center', desc: 'YYYY-MM-DD HH:MM:SS' },
  { key: 'SB_MOD_YN',       header: '마감 후 수정',   width: 80,  align: 'center', desc: 'Y / N (기본 N)' },
  { key: 'SB_FM_CASH_AMT',  header: '개점 시재',      width: 90,  type: 'num', noSum: true },
  { key: 'SB_TO_CASH_AMT',  header: '마감 시재',      width: 90,  type: 'num', noSum: true },
  { key: 'SB_FM_DT',        header: '첫 주문 시간',   width: 140, align: 'center', desc: 'YYYY-MM-DD HH:MM:SS' },
  { key: 'SB_TO_DT',        header: '최종 주문시간',  width: 140, align: 'center', desc: 'YYYY-MM-DD HH:MM:SS' },
];

/* 엑셀 헤더 → 컬럼 키 매핑 (한글 제목 / 컬럼명 / 공백 제거 모두 허용) */
const HEADER_MAP = {};
EXCEL_COLS.forEach(c => {
  HEADER_MAP[c.header] = c.key;
  HEADER_MAP[c.key] = c.key;
  HEADER_MAP[c.key.toLowerCase()] = c.key;
});
/* 자주 쓰는 다른 이름 (조회 화면 헤더의 '매장'은 매장 주문수라서 매장코드로 매핑하지 않는다) */
Object.assign(HEADER_MAP, {
  '매장ID': 'SHOP_ID', '매장 ID': 'SHOP_ID', '매장 코드': 'SHOP_ID',
  '영업일': 'BSN_DT', '영업일자': 'BSN_DT', '날짜': 'BSN_DT',
});
const HEADER_MAP_NOSPACE = {};
for (const [k, v] of Object.entries(HEADER_MAP)) HEADER_MAP_NOSPACE[k.replace(/\s+/g, '')] = v;

const NUM_KEYS = new Set(EXCEL_COLS.filter(c => c.type === 'num').map(c => c.key));
const DTM_KEYS = new Set(['CRET_DT', 'SB_DT', 'SB_FM_DT', 'SB_TO_DT']);

const pad2 = (n) => String(n).padStart(2, '0');


/* 엑셀 셀 값 → 'YYYY-MM-DD HH:MM:SS' (시간 없으면 00:00:00) */
const toDateTimeStr = (v) => {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) {
    return `${v.getFullYear()}-${pad2(v.getMonth() + 1)}-${pad2(v.getDate())} `
         + `${pad2(v.getHours())}:${pad2(v.getMinutes())}:${pad2(v.getSeconds())}`;
  }
  if (typeof v === 'number') {
    const d = XLSX.SSF?.parse_date_code?.(v);
    if (!d) return '';
    return `${d.y}-${pad2(d.m)}-${pad2(d.d)} ${pad2(d.H)}:${pad2(d.M)}:${pad2(Math.floor(d.S))}`;
  }
  const day = excelDateStrict(v);
  if (!day) return '';
  const t = String(v).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  return t ? `${day} ${pad2(t[1])}:${t[2]}:${t[3] || '00'}` : `${day} 00:00:00`;
};

const toNum = (v) => {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(String(v).replace(/[,\s]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

const TAG_BASE = {
  display: 'inline-flex', alignItems: 'center', gap: 4,
  padding: '2px 9px', borderRadius: 4, fontSize: 11, fontWeight: 600,
};

const SttBsnMst = ({ user = {}, onClose }) => {
  const { apiFetch } = useAbort();
  const canManage = useMemo(() => canManageData(user), [user]);

  /* ── 상태 ── */
  const [tab, setTab] = useState('rtv');           // 'rtv' 조회(PB 양식) / 'del' 마감 삭제(대리점 이상) / 'excel' 엑셀 등록
  const pbSpecs = usePbSpecs(PB_DWS);
  const [pbRes, setPbRes] = useState(null);
  const [filters, setFilters] = useState({
    h_id: user.h_id || '',
    s_id: user.s_id || '',
    b_id: user.b_id || '',
    shop_id: user.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));   // PB em_fm = 이번 달 1일
  const [data, setData] = useState([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState('조회 중...');
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: 'confirm', onOk: null });
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const closeConfirm = () => setConfirmDlg(prev => ({ ...prev, show: false }));

  const uidRef = useRef(0);
  const dataRef = useRef(data);
  dataRef.current = data;

  /* ── 엑셀 탭 상태 ── */
  const [excelRows, setExcelRows] = useState([]);
  const [fileName, setFileName] = useState('');
  const fileRef = useRef(null);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.h_id) {
      showMsg('본사 정보가 없습니다.', 'warning');
      return;
    }
    setLoadingMsg('조회 중...');
    setLoading(true);
    if (tab === 'rtv') {   // PB 양식 조회
      try {
        const d = await apiFetch('/api/stt-bsn-mst-pb/list', {
          h_id: filters.h_id, s_id: filters.s_id || '', b_id: filters.b_id || '', shop_id: filters.shop_id || 'ALL',
          fm_dt: dates.fromDate, to_dt: dates.toDate,
        });
        if (!d) return;
        setPbRes(d);
        if (!d.rows?.length) showMsg('조회된 데이터가 없습니다.');
      } catch (err) {
        showMsg('데이터 조회 중 오류가 발생했습니다.\n' + err.message, 'error');
      } finally { setLoading(false); }
      return;
    }
    try {
      const rows = await apiFetch('/api/stt-bsn-mst', {
        h_id: filters.h_id,
        s_id: filters.s_id || '',
        b_id: filters.b_id || '',
        shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      });
      if (!rows) return; // aborted

      // 계산 필드 추가 (PB compute 필드 변환)
      const enriched = rows.map(row => {
        const calRealAmt = (Number(row.sb_real_amt) || 0)
                         - (Number(row.sb_dst_amt) || 0)
                         + (Number(row.sb_trd_amt) || 0);
        const ordCnt = Number(row.sb_ord_cnt) || 0;
        const dayNames = ['일','월','화','수','목','금','토'];
        const _day_nm = row.bsn_dt ? dayNames[new Date(String(row.bsn_dt).slice(0,10)).getDay()] : '';
        return {
          ...row,
          _day_nm,
          _uid: ++uidRef.current,
          _sel: 'N',
          cal_real_amt: calRealAmt,
          cal_bill_avg: ordCnt > 0 ? Math.round(calRealAmt / ordCnt) : 0,
        };
      });

      setData(enriched);
      setSearched(true);
      if (enriched.length === 0) {
        showMsg('조회된 데이터가 없습니다.');
      }
    } catch (err) {
      console.error('조회 실패:', err);
      showMsg('데이터 조회 중 오류가 발생했습니다.\n' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, apiFetch, tab]);

  /* ── 조회 탭: 선택 체크박스 ── */
  const handleCellChange = useCallback((rowIdx, key, value) => {
    if (key !== '_sel') return;
    const target = dataRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData(prev => prev.map(r => (r._uid === target._uid ? { ...r, _sel: value } : r)));
  }, []);

  /* 체크박스 더블클릭 → 해당 행부터 끝까지 동일 값 일괄 적용 (PB doubleclicked) */
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col?.key !== '_sel') return;
    const target = dataRef.current?.[rowIdx];
    if (!target) return;
    const next = target._sel === 'Y' ? 'N' : 'Y';
    setData(prev => prev.map((r, i) => (i >= rowIdx ? { ...r, _sel: next } : r)));
  }, []);

  const selectedRows = useMemo(() => data.filter(r => r._sel === 'Y'), [data]);

  /* ── 조회 탭: 선택 행 삭제 ── */
  const doDelete = useCallback(() => {
    if (!canManage) {
      showMsg('마감 매출 삭제는 대리점 이상 권한에서만 가능합니다.', 'warning');
      return;
    }
    if (selectedRows.length === 0) {
      showMsg('삭제할 자료를 선택하세요.\n왼쪽 [선택] 칸을 체크하면 됩니다.', 'warning');
      return;
    }
    const days = selectedRows.map(r => dateFmt(r.bsn_dt)).sort();
    const fmDay = days[0];
    const toDay = days[days.length - 1];
    const span = Math.round((new Date(toDay) - new Date(fmDay)) / 86400000) + 1;
    if (span > DEL_MAX_DAYS) {
      showMsg(`삭제 기간은 최대 ${DEL_MAX_DAYS}일(1개월)입니다.\n선택한 기간: ${fmDay} ~ ${toDay} (${span}일)\n\n기간을 나눠서 삭제하세요.`, 'warning');
      return;
    }
    const preview = selectedRows.slice(0, 5)
      .map(r => `· ${r.shop_nm || r.shop_id} / ${dateFmt(r.bsn_dt)}`).join('\n');
    setConfirmDlg({
      show: true,
      type: 'error',
      message: `선택한 ${selectedRows.length}건의 마감 매출을 삭제합니다.\n`
             + `${preview}${selectedRows.length > 5 ? `\n· 외 ${selectedRows.length - 5}건` : ''}\n\n`
             + '그날의 주문·상품·결제·할인 내역과 마감 집계(상품별·결제별·시간대별 등)도 모두 함께 삭제됩니다.\n'
             + '외상·포인트·선불카드·재고 내역은 지워지지 않습니다.\n'
             + '매장 POS 에 남아 있는 매출은 그대로이며, POS 에서 마감을 다시 전송하면 다시 올라올 수 있습니다.\n\n'
             + '삭제한 자료는 되돌릴 수 없습니다. 진행할까요?',
      onOk: async () => {
        closeConfirm();
        setLoadingMsg('삭제 중입니다. 잠시만 기다려주세요...');
        setLoading(true);
        try {
          const res = await apiFetch('/api/stt-bsn-mst/delete', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id,
              s_id: filters.s_id || '',
              keys: selectedRows.map(r => ({
                s_id: r.s_id || filters.s_id || '',
                shop_id: r.shop_id,
                bsn_dt: dateFmt(r.bsn_dt),
              })),
            }),
          });
          if (!res) return;
          const d = res.detail || {};
          const withMsg = `함께 삭제: 주문 ${numFmt(d.BSN_MST || 0)}건 · 주문 상품 ${numFmt(d.BSN_GD || 0)}줄`
                        + ` · 결제 ${numFmt(d.BSN_CRG || 0)}건 · 할인 ${numFmt(d.BSN_DST || 0)}건`;
          const errs = res.errors || [];
          if (errs.length > 0) {
            showMsg(`마감 매출 ${res.deleted}건 삭제\n${withMsg}\n\n확인이 필요한 ${errs.length}건:\n${errs.slice(0, 10).join('\n')}`, 'warning');
          } else {
            showMsg(`마감 매출 ${res.deleted}건을 삭제했습니다.\n${withMsg}`, 'success');
          }
          await doSearch();
        } catch (e) {
          showMsg('삭제 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [canManage, selectedRows, filters, apiFetch, doSearch]);

  /* ══════════ 엑셀 탭 ══════════ */

  /* 양식 다운로드 */
  const downloadSample = useCallback(() => {
    const thin = { style: 'thin', color: { rgb: 'D1D5DB' } };
    const BORDER = { top: thin, bottom: thin, left: thin, right: thin };
    const headerStyle = (req) => ({
      font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 },
      fill: { fgColor: { rgb: req ? 'DC2626' : '2563EB' } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border: BORDER,
    });
    const exStyle = { font: { italic: true, color: { rgb: '9CA3AF' } }, border: BORDER };

    const EX = {
      SHOP_ID: '001', BSN_DT: '2026-08-01',
      SB_AMT: 1250000, SB_REAL_AMT: 1200000, SB_DST_AMT: 50000, SB_TRD_AMT: 0,
      SB_VST_CNT: 210, SB_ORD_CNT: 95,
      SB_VOS_AMT: 1090909, SB_TAX_AMT: 109091,
      SB_RCB_AMT: 1200000, SB_CASH_AMT: 200000, SB_CRT_AMT: 1000000,
      SB_MOD_YN: 'N', CRET_DT: '2026-08-01 09:00:00', SB_DT: '2026-08-01 23:30:00',
    };
    const exVal = (c) => (c.key in EX ? EX[c.key] : (c.type === 'num' ? 0 : ''));

    const headers = EXCEL_COLS.map(c => c.header);
    const ws = XLSX.utils.aoa_to_sheet([headers, EXCEL_COLS.map(exVal)]);
    ws['!cols'] = EXCEL_COLS.map(c => ({ wch: Math.max(10, Math.ceil(c.width / 8)) }));
    EXCEL_COLS.forEach((c, i) => {
      const hAddr = XLSX.utils.encode_cell({ r: 0, c: i });
      if (ws[hAddr]) {
        ws[hAddr].s = headerStyle(c.required);
        ws[hAddr].c = [{ a: 'WebCC', t: `${c.header}${c.required ? ' (필수)' : ''}${c.desc ? '\n' + c.desc : ''}` }];
        ws[hAddr].c.hidden = true;
      }
      const addr = XLSX.utils.encode_cell({ r: 1, c: i });
      if (ws[addr]) ws[addr].s = exStyle;
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '마감매출');

    // 입력 안내 시트
    const note = '※ 매장코드와 일자는 반드시 입력하세요. 이미 등록된 매장·일자는 등록되지 않습니다(먼저 조회 탭에서 삭제).  '
               + '예시행(2행)은 지우고 실제 자료를 입력하세요.  빈 칸은 0으로 등록됩니다.';
    const guideRows = [
      [note, '', '', ''],
      ['항목', '필수', '설명', '예시'],
      ...EXCEL_COLS.map(c => [c.header, c.required ? '필수' : '', c.desc || (c.type === 'num' ? '숫자' : ''), exVal(c)]),
    ];
    const gws = XLSX.utils.aoa_to_sheet(guideRows);
    gws['!cols'] = [{ wch: 18 }, { wch: 6 }, { wch: 46 }, { wch: 20 }];
    gws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }];
    gws['!rows'] = [{ hpt: 30 }];
    if (gws['A1']) gws['A1'].s = {
      font: { bold: true, color: { rgb: 'B45309' }, sz: 11 },
      fill: { fgColor: { rgb: 'FEF3C7' } }, alignment: { wrapText: true, vertical: 'center' },
    };
    ['A2', 'B2', 'C2', 'D2'].forEach(a => { if (gws[a]) gws[a].s = {
      font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '334155' } },
      alignment: { horizontal: 'center' }, border: BORDER,
    }; });
    XLSX.utils.book_append_sheet(wb, gws, '입력안내');

    XLSX.writeFile(wb, '마감매출_등록양식.xlsx');
  }, []);

  /* 엑셀 파싱 + 서버 검증 */
  const parseExcel = useCallback((file) => {
    if (!filters.h_id || !filters.s_id) {
      showMsg('먼저 위쪽에서 브랜드를 선택하세요.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = async (e) => {
      setLoadingMsg('엑셀을 확인하는 중...');
      setLoading(true);
      try {
        const wb = XLSX.read(e.target.result, { type: 'array', cellDates: true });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json(ws, { defval: '' });
        if (raw.length === 0) { showMsg('엑셀에 자료가 없습니다.', 'warning'); return; }

        const mapped = raw.map(row => {
          const out = {};
          for (const [header, val] of Object.entries(row)) {
            const h = String(header).trim();
            const key = HEADER_MAP[h] || HEADER_MAP_NOSPACE[h.replace(/\s+/g, '')];
            if (!key) continue;
            if (key === 'SHOP_ID') out[key] = String(val ?? '').trim();
            else if (key === 'BSN_DT') out[key] = excelDateStrict(val);
            else if (DTM_KEYS.has(key)) out[key] = toDateTimeStr(val);
            else if (NUM_KEYS.has(key)) out[key] = toNum(val);
            else out[key] = String(val ?? '').trim();
          }
          return out;
        }).filter(r => (r.SHOP_ID || '') !== '' || (r.BSN_DT || '') !== '');

        if (mapped.length === 0) {
          showMsg('읽을 수 있는 자료가 없습니다.\n엑셀 첫 줄의 제목이 양식과 같은지 확인하세요.', 'warning');
          return;
        }

        // 매장 존재 여부 + 이미 등록된 매장·일자 확인
        const meta = await apiFetch('/api/stt-bsn-mst/excel-validate', null, {
          method: 'POST',
          body: JSON.stringify({
            h_id: filters.h_id,
            s_id: filters.s_id,
            keys: mapped.map(r => ({ shop_id: r.SHOP_ID || '', bsn_dt: r.BSN_DT || '' })),
          }),
        });
        if (!meta) return;
        const shops = meta.shops || {};
        const existing = new Set(meta.existing || []);

        const seen = new Set();
        const result = mapped.map(r => {
          const errors = [];
          const shopId = r.SHOP_ID || '';
          const bsnDt = r.BSN_DT || '';
          if (!shopId) errors.push('매장코드 없음');
          else if (!(shopId in shops)) errors.push(`매장코드 '${shopId}' 없음`);
          if (!bsnDt) errors.push('일자 형식 오류');

          const key = `${shopId}|${bsnDt}`;
          if (shopId && bsnDt) {
            if (seen.has(key)) errors.push('엑셀 안에 같은 매장·일자 중복');
            else seen.add(key);
            if (existing.has(key)) errors.push('이미 등록된 마감 자료 (조회 탭에서 먼저 삭제)');
          }

          return {
            ...r,
            _shop_nm: shops[shopId] || '',
            _status: errors.length > 0 ? '오류' : '신규',
            _error: errors.join(', '),
            _uid: ++uidRef.current,
          };
        });

        setExcelRows(result);
        setFileName(file.name);
      } catch (err) {
        showMsg('엑셀을 읽을 수 없습니다: ' + err.message, 'error');
      } finally {
        setLoading(false);
      }
    };
    reader.readAsArrayBuffer(file);
  }, [filters.h_id, filters.s_id, apiFetch]);

  const handleFileChange = useCallback((e) => {
    const file = e.target.files?.[0];
    if (file) parseExcel(file);
    e.target.value = '';
  }, [parseExcel]);

  const handleDragOver = useCallback((e) => { e.preventDefault(); e.stopPropagation(); }, []);
  const handleDrop = useCallback((e) => {
    e.preventDefault(); e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (file && /\.(xlsx?|csv)$/i.test(file.name)) parseExcel(file);
    else showMsg('엑셀 파일(.xlsx, .xls)만 올릴 수 있습니다.', 'warning');
  }, [parseExcel]);

  /* 엑셀 등록 */
  const doExcelInsert = useCallback(() => {
    if (!canManage) {
      showMsg('마감 매출 등록은 대리점 이상 권한에서만 가능합니다.', 'warning');
      return;
    }
    if (!filters.h_id || !filters.s_id) {
      showMsg('먼저 위쪽에서 브랜드를 선택하세요.', 'warning');
      return;
    }
    const validRows = excelRows.filter(r => !r._error);
    if (validRows.length === 0) {
      showMsg('등록할 수 있는 자료가 없습니다.\n[확인결과] 칸의 내용을 살펴보세요.', 'warning');
      return;
    }
    const errCount = excelRows.length - validRows.length;
    setConfirmDlg({
      show: true,
      message: (errCount > 0 ? `확인이 필요한 ${errCount}건은 빼고, ` : '')
             + `${validRows.length}건의 마감 매출을 등록합니다.\n진행할까요?`,
      onOk: async () => {
        closeConfirm();
        setLoadingMsg('등록 중입니다. 잠시만 기다려주세요...');
        setLoading(true);
        try {
          const clean = validRows.map(r => {
            const o = {};
            for (const [k, v] of Object.entries(r)) if (!k.startsWith('_')) o[k] = v;
            return o;
          });
          const res = await apiFetch('/api/stt-bsn-mst/excel-insert', null, {
            method: 'POST',
            body: JSON.stringify({ h_id: filters.h_id, s_id: filters.s_id, rows: clean }),
          });
          if (!res) return;
          const errs = res.errors || [];
          if (errs.length > 0) {
            showMsg(`${res.inserted}건 등록 / ${res.skipped}건 제외\n\n제외된 내용:\n${errs.slice(0, 10).join('\n')}`
                    + (errs.length > 10 ? `\n… 외 ${errs.length - 10}건` : ''), 'warning');
          } else {
            showMsg(`${res.inserted}건을 등록했습니다.`, 'success');
          }
          setExcelRows([]);
          setFileName('');
        } catch (e) {
          showMsg('등록 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  }, [canManage, excelRows, filters, apiFetch]);

  /* ── 툴바 버튼 ── */
  const handleButton = useCallback((action) => {
    if (action === 'search') doSearch();
    else if (action === 'delete') doDelete();
    else if (action === 'save') doExcelInsert();
    else if (action === 'close') onClose?.();
  }, [doSearch, doDelete, doExcelInsert, onClose]);

  /* ── 빌단가 합계행 = 기간 매출 금액 합계 ÷ 빌수 합계 (행별 빌단가를 더하면 틀림).
       매출·빌수 열을 숨겨도 맞도록 DataGrid 합계(보이는 열만)가 아닌 data 에서 직접 계산.
       컬럼 배열이 바뀌면 그리드 설정이 초기화되므로 값은 ref 로 넘긴다 ── */
  const billTotRef = useRef({ amt: 0, cnt: 0 });
  billTotRef.current = useMemo(() => data.reduce((acc, r) => {
    if (r.live_yn === 'N') return acc;
    acc.amt += Number(r.cal_real_amt) || 0;
    acc.cnt += Number(r.sb_ord_cnt) || 0;
    return acc;
  }, { amt: 0, cnt: 0 }), [data]);

  /* ── 그리드 컬럼 ── */
  const rtvColumns = useMemo(() => {
    const cols = COLUMNS.map(c => (c.key === 'cal_bill_avg'
      ? { ...c, footerValue: () => {
          const { amt, cnt } = billTotRef.current;
          return numFmt(cnt > 0 ? Math.round(amt / cnt) : 0);
        } }
      : c));
    return canManage
      ? [{ key: '_sel', label: '선택', width: 46, type: 'checkbox', noSum: true,
           headerTitle: '삭제할 자료를 체크하세요. 더블클릭하면 그 행부터 끝까지 한꺼번에 바뀝니다.' },
         ...cols]
      : cols;
  }, [canManage]);

  const excelColumns = useMemo(() => ([
    { key: '_status', label: '상태', width: 60, align: 'center', noSum: true,
      cellStyle: (row) => (row._status === '오류'
        ? { color: '#dc2626', fontWeight: 600 }
        : { color: '#166534', fontWeight: 600 }) },
    { key: '_shop_nm', label: '매장명', width: 120, align: 'left', noSum: true },
    ...EXCEL_COLS.map(c => ({
      key: c.key, label: c.header, width: c.width,
      type: c.type, noSum: c.noSum, align: c.align, format: c.format,
    })),
    { key: '_error', label: '확인결과', width: 280, align: 'left', noSum: true,
      cellStyle: () => ({ color: '#dc2626' }) },
  ]), []);

  /* ── 엑셀 탭 집계 ── */
  const excelStats = useMemo(() => ({
    total: excelRows.length,
    ok: excelRows.filter(r => !r._error).length,
    err: excelRows.filter(r => r._error).length,
  }), [excelRows]);

  return (
    <div className="page-container"
      style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>

      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{
          new: false,
          search: tab === 'rtv' || tab === 'del',
          delete: tab === 'del' && canManage,
          save: tab === 'excel',
          close: true,
        }}
        onButton={handleButton}
      >
        {/* 추가 조건: 기간 선택 (조회 탭에서만 사용) */}
        {(tab === 'rtv' || tab === 'del') && (
          <DateRangePicker
            fromDate={dates.fromDate}
            toDate={dates.toDate}
            onChange={setDates}
            label="기간"
            presets={PB_PRESETS}
          />
        )}
        {tab === 'del' && canManage && selectedRows.length > 0 && (
          <span style={{ ...TAG_BASE, background: '#fee2e2', color: '#b91c1c' }}>
            선택 {selectedRows.length}건
          </span>
        )}
      </PageToolbar>

      {/* 탭 바 – 대리점 이상 권한에서만 노출 */}
      {canManage && (
        <div className="tab-header">
          <button type="button" className={`tab-btn ${tab === 'rtv' ? 'active' : ''}`}
            onClick={() => setTab('rtv')}>마감 매출 조회</button>
          <button type="button" className={`tab-btn ${tab === 'del' ? 'active' : ''}`}
            onClick={() => setTab('del')}>마감 삭제</button>
          <button type="button" className={`tab-btn ${tab === 'excel' ? 'active' : ''}`}
            onClick={() => setTab('excel')}>엑셀 등록</button>
        </div>
      )}

      {/* ════ 조회 탭 (PB 양식 d_stt_bsn_mst) ════ */}
      {tab === 'rtv' && (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
          {pbSpecs[PB_DW] && pbRes
            ? <PbGrid spec={pbSpecs[PB_DW]} data={pbRes} excelName={`마감매출분석_${dates.fromDate}_${dates.toDate}`} />
            : <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 마감 매출 데이터를 조회하세요.</div>}
        </div>
      )}

      {/* ════ 마감 삭제 탭 (대리점 이상 — 예전 표에서 줄 골라 삭제) ════ */}
      {tab === 'del' && canManage && (
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid
            menuId={MENU_ID}
            /* 선택 컬럼 유무에 따라 컬럼 설정을 분리 저장 –
               기존 dw_1 설정에 없는 [선택]이 맨 뒤로 밀리는 것을 방지 */
            gridId={canManage ? 'dw_1_sel' : 'dw_1'}
            columns={rtvColumns}
            data={data}
            loading={loading}
            onCellChange={canManage ? handleCellChange : undefined}
            onCellDblClick={canManage ? handleCellDblClick : undefined}
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 마감 매출 데이터를 조회하세요.'}
            excelName="마감매출분석"
            sheetName="마감매출"
            cancelField="live_yn"
            showFooter={true}
          />
        </div>
      )}

      {/* ════ 엑셀 등록 탭 ════ */}
      {tab === 'excel' && canManage && (
        excelRows.length === 0 ? (
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '16px 24px',
                        display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8,
                          padding: '10px 14px', fontSize: 12, color: '#92400e', lineHeight: 1.7 }}>
              마감 매출 자료를 엑셀로 한꺼번에 등록합니다. <b>매장코드</b>와 <b>일자</b>는 반드시 있어야 합니다.<br />
              이미 등록된 매장·일자는 <b>덮어쓰지 않고 건너뜁니다</b>. 다시 넣으려면 [마감 매출 조회] 탭에서 먼저 삭제하세요.
            </div>

            <div
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              onClick={() => fileRef.current?.click()}
              style={{
                flex: 1, minHeight: 180, display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', gap: 8,
                border: '2px dashed #cbd5e1', borderRadius: 10, background: '#fafbfc', cursor: 'pointer',
              }}
            >
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <path d="M14 2v6h6" /><path d="M12 18v-6" /><path d="M9 15l3-3 3 3" />
              </svg>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#475569' }}>
                엑셀 파일을 끌어다 놓거나 눌러서 선택하세요
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>.xlsx, .xls 파일</div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: 12, paddingBottom: 4 }}>
              <button type="button" onClick={(e) => { e.stopPropagation(); downloadSample(); }}
                style={{ padding: '8px 24px', fontSize: 12, fontWeight: 600,
                         border: '1px solid #22c55e', borderRadius: 6, background: '#f0fdf4',
                         color: '#15803d', cursor: 'pointer' }}>
                양식 다운로드
              </button>
            </div>

            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleFileChange} />
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px',
                          background: '#f8fafc', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
              <span style={{ fontSize: 12, color: '#64748b' }}>{fileName}</span>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>총 {excelStats.total}건</span>
              <span style={{ ...TAG_BASE, background: '#dcfce7', color: '#166534' }}>등록 가능 {excelStats.ok}</span>
              {excelStats.err > 0 && (
                <span style={{ ...TAG_BASE, background: '#fee2e2', color: '#dc2626' }}>확인 필요 {excelStats.err}</span>
              )}
              <div style={{ flex: 1 }} />
              <button type="button" onClick={() => fileRef.current?.click()}
                style={{ padding: '5px 14px', fontSize: 12, border: '1px solid #cbd5e1',
                         borderRadius: 4, background: '#fff', color: '#475569', cursor: 'pointer' }}>
                다른 파일 선택
              </button>
              <button type="button" onClick={() => { setExcelRows([]); setFileName(''); }}
                style={{ padding: '5px 14px', fontSize: 12, border: '1px solid #cbd5e1',
                         borderRadius: 4, background: '#fff', color: '#475569', cursor: 'pointer' }}>
                비우기
              </button>
              <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleFileChange} />
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <DataGrid
                menuId={MENU_ID}
                gridId="dw_excel"
                columns={excelColumns}
                data={excelRows}
                emptyMessage="엑셀 파일을 올리면 여기에서 내용을 확인할 수 있습니다."
                excelName="마감매출_등록확인"
                sheetName="확인"
                showFooter={true}
              />
            </div>
          </>
        )
      )}

      <LoadingOverlay show={loading} message={loadingMsg} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        type={confirmDlg.type}
        onConfirm={confirmDlg.onOk}
        onCancel={closeConfirm}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnMst;
