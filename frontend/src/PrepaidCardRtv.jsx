/**
 * 선불카드 현황 (기타관리)
 * PB 원본: w_prepaid_card_rtv
 *
 * 5개 탭:
 *   1) 사용 세부 내역   (dw_1 → d_bsn_mst_etc_rtv)
 *   2) 충전 세부 내역   (dw_2 → d_prepaid_card_entry_save_rtv)
 *   3) 매장별 합계      (dw_3 → d_prepaid_card_entry_save_sum_rtv)
 *   4) 카드 발행 현황   (dw_4 → d_prepaid_card_rtv) — 저장 가능
 *   5) 매장별 환경 설정 (dw_5 → d_prepaid_shop_cret) — 저장 가능, ppcard_admin_yn 권한
 */
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import ClearableInput from './ClearableInput';

const MENU_ID = 'PrepaidCardRtv';

/* ── 탭1: 사용 세부 내역 컬럼 ── */
const COLS_TAB1 = [
  { key: 'shop_shop_nm',       label: '매장명',       width: 120 },
  { key: 'bsn_dt',             label: '일자',         width: 100, type: 'date',   format: (v) => v ? v.substring(0, 10) : '' },
  { key: 'bsn_no',             label: '판매번호',     width: 70,  type: 'num' },
  { key: 'bsn_crg_bc_card_nb', label: 'PP카드 번호',  width: 150, align: 'center' },
  { key: 'bsn_crg_bc_amt',     label: 'PP카드금액',   width: 100, type: 'num' },
  { key: 'b_crg_dt',           label: '결제 시간',    width: 140, type: 'date',   format: (v) => v ? v.replace('T', ' ').substring(0, 19) : '' },
  { key: 'b_st',               label: '판매 구분',    width: 70,  align: 'center',
    format: (v) => ({ N: '정상', R: '반품', H: '이동' }[v] || v || '') },
  { key: 'b_amt',              label: '총 판매금액',  width: 100, type: 'num' },
  { key: 'b_real_amt',         label: '매출 금액',    width: 100, type: 'num' },
  { key: 'b_rcb_amt',          label: '총 결제 금액', width: 100, type: 'num' },
  { key: 'b_cash_amt',         label: '현금',         width: 90,  type: 'num' },
  { key: 'b_crt_amt',          label: '카드',         width: 90,  type: 'num' },
  { key: 'b_oln_amt',          label: '계좌 입금',    width: 90,  type: 'num' },
  { key: 'pos_nm',             label: '결제 포스',    width: 90 },
  { key: 'live_yn',            label: '상태',         width: 50,  align: 'center' },
  { key: 'pc_nemo',            label: '선불카드 메모', width: 150 },
  { key: 'ppc_mst_tel',        label: '전화번호',     width: 110 },
];

/* ── 탭2: 충전 세부 내역 컬럼 ── */
const COLS_TAB2 = [
  { key: 'shop_shop_nm',          label: '매장명',     width: 120 },
  { key: 'pce_bsn_dt',            label: '일자',       width: 100, type: 'date',   format: (v) => v ? v.substring(0, 10) : '' },
  { key: 'pce_ppc_no',            label: 'PP 카드번호', width: 150, align: 'center' },
  { key: 'pce_ppce_dt',           label: '충전일시',   width: 140, type: 'date',   format: (v) => v ? v.replace('T', ' ').substring(0, 19) : '' },
  { key: 'pce_ppce_no',           label: '순번',       width: 60,  type: 'num' },
  { key: 'pce_ppce_amt',          label: '충전금액',   width: 100, type: 'num' },
  { key: 'pce_bc_st',             label: '결제구분',   width: 70,  align: 'center',
    format: (v) => ({ C: '현금', D: '카드', O: '온라인' }[v] || v || '') },
  { key: 'pce_ppce_crg_cash_amt', label: '현금',       width: 90,  type: 'num' },
  { key: 'pce_ppce_crg_card_amt', label: '카드',       width: 90,  type: 'num' },
  { key: 'pce_ppce_crg_oln_amt',  label: '온라인',     width: 90,  type: 'num' },
  { key: 'pce_ppce_add_amt',      label: '누적적립금', width: 100, type: 'num' },
  { key: 'pce_ppce_use_amt',      label: '누적사용금', width: 100, type: 'num' },
  { key: 'pce_ppce_avb_amt',      label: '가용금액',   width: 100, type: 'num' },
  { key: 'live_yn',               label: '취소',       width: 50,  align: 'center',
    format: (v) => <input type="checkbox" checked={v === 'N'} readOnly style={{ cursor: 'default' }} /> },
  { key: 'pce_ppce_apv_nb',       label: '승인번호',   width: 110 },
  { key: 'apv',                   label: '승인',       width: 50,  align: 'center' },
  { key: 'card_nm',               label: '카드사',     width: 90 },
  { key: 'pce_memo',              label: '내역 메모',  width: 150 },
  { key: 'pc_nemo',               label: '선불카드 메모', width: 150 },
  { key: 'ppc_mst_tel',           label: '전화번호',   width: 110 },
];

/* ── 탭3: 매장별 합계 컬럼 ── */
const COLS_TAB3 = [
  { key: 'shop_shop_nm',          label: '매장명',     width: 140 },
  { key: 'pce_bsn_dt',            label: '영업일자',   width: 100, format: (v) => v ? v.substring(0, 10) : '' },
  { key: 'ppc_cnt',               label: '총 건수',    width: 80,  type: 'num' },
  { key: 'ppce_use_amt',          label: '사용금액',   width: 110, type: 'num' },
  { key: 'ppce_use_mile_amt',     label: '마일리지 사용', width: 110, type: 'num' },
  { key: 'pce_ppce_amt',          label: '충전합계',   width: 110, type: 'num' },
  { key: 'pce_ppce_crg_cash_amt', label: '현금',       width: 100, type: 'num' },
  { key: 'pce_ppce_crg_card_amt', label: '카드',       width: 100, type: 'num' },
  { key: 'pce_ppce_crg_oln_amt',  label: '온라인',     width: 100, type: 'num' },
];

/* ── 탭4: 카드 발행 현황 컬럼 ── */
const COLS_TAB4 = [
  { key: 'shop_shop_nm',    label: '발급매장명',  width: 120 },
  { key: 'pc_ppc_no',       label: '카드번호',    width: 150, align: 'center' },
  { key: 'pc_ppc_st',       label: '상태',        width: 60,  align: 'center' },
  { key: 'pc_ppc_cret_dt',  label: '카드생성일자', width: 100, type: 'date',   format: (v) => v ? v.substring(0, 10) : '' },
  { key: 'pc_ppc_add_amt',  label: '적립누적액',  width: 100, type: 'num' },
  { key: 'pc_ppc_use_amt',  label: '사용누적액',  width: 100, type: 'num' },
  { key: 'pc_ppc_avb_amt',  label: '가용금액',    width: 100, type: 'num' },
  { key: 'pc_ppc_avb_dt',   label: '유효일자',    width: 100, type: 'date',   format: (v) => v ? v.substring(0, 10) : '' },
  { key: 'pc_ppc_cret_suser', label: '생성ID',    width: 80 },
  { key: 'live_yn',         label: '사용',        width: 50,  align: 'center' },
  { key: 'pc_memo',         label: '메모',        width: 150 },
  { key: 'pc_info',         label: '특기사항',    width: 180 },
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
    format: (v) => ({ C: '현금', D: '카드', O: '온라인' }[v] || v || '') },
  { key: 'live_yn',         label: '취소',         width: 50,  align: 'center',
    format: (v) => <input type="checkbox" checked={v === 'N'} readOnly style={{ cursor: 'default' }} /> },
  { key: 'ppce_m_add_pnt',  label: '적립 마일리지', width: 100, type: 'num' },
  { key: 'ppce_m_use_pnt',  label: '사용 마일리지', width: 100, type: 'num' },
  { key: 'ppce_m_avb_pnt',  label: '가용 마일리지', width: 100, type: 'num' },
];

const TAB_LIST = [
  { key: 'usage',    label: '사용 세부 내역' },
  { key: 'entry',    label: '충전 세부 내역' },
  { key: 'sum',      label: '매장별 합계' },
  { key: 'card',     label: '카드 발행 현황' },
  { key: 'config',   label: '매장별 환경 설정' },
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

  /* ── 탭별 데이터 ── */
  const [dataTab1, setDataTab1] = useState([]);
  const [dataTab2, setDataTab2] = useState([]);
  const [dataTab3, setDataTab3] = useState([]);
  const [dataTab4, setDataTab4] = useState([]);
  const [dataTab5, setDataTab5] = useState([]);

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
  const showMsg = (msg) => setAlertMsg(msg);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });

  // 언마운트 시 정리
  useEffect(() => {
    return () => {
      searchCtrlRef.current?.abort();
      popupCtrlRef.current?.abort();
    };
  }, []);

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
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }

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
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, activeTab, allDateSearch, apiFetch]);

  /* ── 저장 ── */
  const doSave = useCallback(async () => {
    if (activeTab === 'card') {
      if (user?.ppcard_admin_yn !== 'Y') {
        showMsg('사용/중지 권한이 없습니다. 관리자에게 문의하시기 바랍니다.');
        return;
      }
      if (modifiedTab4.size === 0) { showMsg('변경된 데이터가 없습니다.'); return; }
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
            showMsg(`${result.updated}건이 저장되었습니다.`);
            doSearch();
          } catch (e) {
            showMsg('저장 오류: ' + e.message);
          } finally {
            setLoading(false);
          }
        },
      });

    } else if (activeTab === 'config') {
      if (user?.ppcard_admin_yn !== 'Y') {
        showMsg('사용/중지 권한이 없습니다. 관리자에게 문의하시기 바랍니다.');
        return;
      }
      if (modifiedTab5.size === 0) { showMsg('변경된 데이터가 없습니다.'); return; }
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
            showMsg(`${result.updated}건이 저장되었습니다.`);
            doSearch();
          } catch (e) {
            showMsg('저장 오류: ' + e.message);
          } finally {
            setLoading(false);
          }
        },
      });
    } else {
      showMsg('이 탭에서는 저장할 수 없습니다.');
    }
  }, [activeTab, user, modifiedTab4, modifiedTab5, rawTab4, dataTab5, apiFetch, doSearch]);

  /* ── 버튼 핸들러 ── */
  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    if (action === 'save') doSave();
    if (action === 'close') onClose?.();
  }, [doSearch, doSave, onClose]);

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
    const updated = [...dataTab5];
    updated[rowIdx] = { ...updated[rowIdx], [key]: value };
    setDataTab5(updated);
    setModifiedTab5(prev => new Set(prev).add(rowIdx));
  }, [dataTab5]);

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
      showMsg('세부내역 조회 오류: ' + e.message);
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
  const canSave = activeTab === 'card' || activeTab === 'config';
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

  /* ── 탭 스타일 ── */
  const tabStyle = (isActive) => ({
    padding: '8px 16px',
    cursor: 'pointer',
    borderBottom: isActive ? '2px solid #1976d2' : '2px solid transparent',
    color: isActive ? '#1976d2' : '#666',
    fontWeight: isActive ? 600 : 400,
    fontSize: 13,
    background: 'none',
    border: 'none',
    borderBottomWidth: 2,
    borderBottomStyle: 'solid',
    borderBottomColor: isActive ? '#1976d2' : 'transparent',
    whiteSpace: 'nowrap',
  });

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
      default: return 'dw_1';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{
          new: false,
          search: true,
          delete: false,
          save: canSave,
          close: true,
        }}
        onButton={onButton}
      >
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
      </PageToolbar>

      {/* ── 탭 바 ── */}
      <div style={{ display: 'flex', borderBottom: '1px solid #e0e0e0', background: '#fafafa', paddingLeft: 8 }}>
        {TAB_LIST.map(t => (
          <button key={t.key} style={tabStyle(activeTab === t.key)} onClick={() => handleTabChange(t.key)}>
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
            style={{ padding: '4px 8px', border: '1px solid #ccc', borderRadius: 3, width: 180, fontSize: 12 }}
          />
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
            style={{ padding: '4px 8px', border: '1px solid #ccc', borderRadius: 3, width: 180, fontSize: 12 }}
          />
          <span style={{ marginLeft: 8, fontWeight: 600 }}>시간대</span>
          <select value={tab2FmHour} onChange={(e) => setTab2FmHour(e.target.value)}
            style={{ padding: '3px 6px', border: '1px solid #ccc', borderRadius: 3, fontSize: 12 }}>
            {hourOptions.map(h => <option key={h} value={h}>{h}</option>)}
          </select>
          <span>~~</span>
          <select value={tab2ToHour} onChange={(e) => setTab2ToHour(e.target.value)}
            style={{ padding: '3px 6px', border: '1px solid #ccc', borderRadius: 3, fontSize: 12 }}>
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
            style={{ padding: '4px 8px', border: '1px solid #ccc', borderRadius: 3, width: 180, fontSize: 12 }}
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
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          cancelField={activeTab === 'entry' ? 'live_yn' : undefined}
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
              <span style={{ fontWeight: 600 }}>기간</span>
              <input type="date" value={popupDates.fromDate}
                onChange={(e) => setPopupDates(prev => ({ ...prev, fromDate: e.target.value }))}
                style={{ padding: '3px 6px', border: '1px solid #ccc', borderRadius: 3, fontSize: 12 }}
              />
              <span>~</span>
              <input type="date" value={popupDates.toDate}
                onChange={(e) => setPopupDates(prev => ({ ...prev, toDate: e.target.value }))}
                style={{ padding: '3px 6px', border: '1px solid #ccc', borderRadius: 3, fontSize: 12 }}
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

      <LoadingOverlay show={loading} />
      <ConfirmDialog
        show={confirmDlg.show}
        message={confirmDlg.message}
        onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg(prev => ({ ...prev, show: false }))}
      />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default PrepaidCardRtv;
