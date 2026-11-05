/**
 * BsnDstTerm.jsx – 할인 내역 분석
 * PB: w_bsn_dst_term
 *
 * 탭1: 할인 분석 (매장별 rb_3 / 전체합산 rb_4)
 * 탭2: 일간 할인 분석
 * 탭3: 직원할인
 * 탭4: 할인 상품 분석
 * 탭5: 할인 주문 분석
 *
 * 탭1 더블클릭 → 오른쪽 상세 패널 (MDI 내부)
 * 탭1,2에서만 전체조회/서비스만 라디오 표시
 */

import React, { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import AlertDialog from './AlertDialog';
import LoadingOverlay from './LoadingOverlay';
import { useAbort } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';

const API_BASE = '/api/bsn-dst-term';
const MENU_ID = 'bsn_dst_term';

// ── 날짜 포맷 ──
const dateFmt = (v) => {
  if (!v) return '';
  const s = String(v).replace(/T.*/, '');
  return s.length >= 10 ? s : s;
};
const dtFmt = (v) => {
  if (!v) return '';
  const s = String(v);
  if (s.length >= 19) return s.slice(0, 16).replace('T', ' ');
  return s.replace('T', ' ');
};
const pctFmt = (v) => {
  if (v === '' || v == null) return '';
  return Number(v).toFixed(1) + '%';
};

// ══════════════════════════════════════════════
// 탭1-A: 매장별 할인 분석 컬럼 (PB: d_bsn_dst_term_shop)
// ══════════════════════════════════════════════
const COLS_TAB1_SHOP = [
  { key: 'dst_id',          label: '할인ID',          width: 80 },
  { key: 'dsc_dst_nm',      label: '할인명',          width: 140 },
  { key: 'shop_shop_id',    label: '매장ID',          width: 90 },
  { key: 'shop_shop_nm',    label: '매장명',          width: 140 },
  { key: 'sbd_cnt',         label: '수량',            width: 90,  type: 'num' },
  { key: 'sbd_amt',              label: '할인총액',        width: 120, type: 'num' },
];

// ══════════════════════════════════════════════
// 탭1-B: 전체합산 할인 분석 컬럼 (PB: d_bsn_dst_term)
// ══════════════════════════════════════════════
const COLS_TAB1_TOTAL = [
  { key: 'dst_nm',         label: '할인명',          width: 140 },
  { key: 'sdd_ea_cnt',     label: '횟수',            width: 70,  type: 'num' },
  { key: 'sdd_ea_amt_ttl', label: '상품 할인액',     width: 100, type: 'num' },
  { key: 'sdd_tt_cnt',     label: '횟수',            width: 70,  type: 'num' },
  { key: 'sdd_tt_amt_ttl', label: '주문할인액',      width: 100, type: 'num' },
  { key: 'sbd_cnt',        label: '횟수합계',        width: 80,  type: 'num' },
  { key: 'sbd_per',        label: '할인율 합계',     width: 90,  type: 'num' },
  { key: 'sbd_real_amt',   label: '할인 금액 합계',  width: 110, type: 'num' },
  { key: 'sbd_amt',        label: '판매총액',        width: 110, type: 'num' },
  { key: 'cal_net_amt',    label: '총액 - 할인 금액', width: 120, type: 'num' },
];

// ══════════════════════════════════════════════
// 탭2: 일간 할인 분석 (PB: d_bsn_dst_term_day)
// PB visible 헤더: 판매일자, (요일compute), 횟수, 상품할인액, 횟수, 주문할인액, 횟수합계, 할인합계
// ══════════════════════════════════════════════
const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
const weekdayFmt = (v) => {
  if (!v) return '';
  const d = new Date(v);
  return isNaN(d.getTime()) ? '' : DAY_NAMES[d.getDay()];
};

const COLS_TAB2 = [
  { key: 'bsn_dt',         label: '판매일자',        width: 100, format: dateFmt },
  { key: 'cal_weekday',    label: '요일',            width: 50,  align: 'center' },
  { key: 'sdd_ea_cnt',     label: '횟수',            width: 80,  type: 'num' },
  { key: 'sdd_ea_amt_ttl', label: '상품 할인액',     width: 100, type: 'num' },
  { key: 'sdd_tt_cnt',     label: '횟수',            width: 80,  type: 'num' },
  { key: 'sdd_tt_amt_ttl', label: '주문할인액',      width: 100, type: 'num' },
  { key: 'sbd_cnt',        label: '횟수합계',        width: 80,  type: 'num' },
  { key: 'sbd_real_amt',   label: '할인합계',        width: 110, type: 'num' },
];

// ══════════════════════════════════════════════
// [CCSFG 2026-10-21] 분류별 할인 분석 (PB tabpage_3 d_bsn_dst_term_dstmr) — 칸·순서 PB 그대로
// ══════════════════════════════════════════════
const COLS_DSTMR = [
  { key: 'dst_nm',         label: '할인분류명',      width: 140 },
  { key: 'sort_no',        label: '순번',            width: 60,  align: 'center' },
  { key: 'sdd_ea_rt',      label: '상품 평균',       width: 80,  type: 'num', noSum: true },
  { key: 'sdd_ea_amt_ttl', label: '상품 할인액',     width: 100, type: 'num' },
  { key: 'sdd_ea_cnt',     label: '횟수',            width: 70,  type: 'num' },
  { key: 'sdd_tt_rt',      label: '주문평균',        width: 80,  type: 'num', noSum: true },
  { key: 'sdd_tt_amt_ttl', label: '주문할인액',      width: 100, type: 'num' },
  { key: 'sdd_tt_cnt',     label: '횟수',            width: 70,  type: 'num' },
  { key: 'sbd_cnt',        label: '상품+주문',       width: 80,  type: 'num' },
  { key: 'sbd_per',        label: '평균',            width: 70,  type: 'num', noSum: true },
  { key: 'sbd_real_amt',   label: '할인합계',        width: 110, type: 'num' },
  { key: 'dst_id',         label: '분류코드',        width: 80 },
];

// ══════════════════════════════════════════════
// 탭3: 직원할인
// ══════════════════════════════════════════════
const COLS_TAB3 = [
  { key: 'shop_shop_nm',    label: '매장',           width: 100 },
  { key: 'dsc_dst_nm',      label: '할인명',         width: 100 },
  { key: 'sdd_bsn_dt',      label: '영업일',         width: 90,  format: dateFmt },
  { key: 'sdd_bsn_no',      label: '주문번호',       width: 70,  align: 'center' },
  { key: 'sdd_bd_suser_id', label: '사번',           width: 70 },   // [CCSFG] PB d_bsn_dst_term_day_emp
  { key: 'suser_nm',        label: '직원명',         width: 80 },
  { key: 'sdd_bd_per',      label: '할인율',         width: 70,  format: pctFmt, align: 'right' },
  { key: 'sdd_bd_bs_amt',   label: '기준금액',       width: 100, type: 'num' },
  { key: 'sdd_bd_amt',      label: '할인금액',       width: 100, type: 'num' },
  { key: 'sdd_memo',        label: '메모',           width: 120 },
  { key: 'sdd_cret_dt',     label: '등록일시',       width: 130, format: dtFmt },
  { key: 'sdd_pos_id',      label: 'POS',            width: 60,  align: 'center' },   // [CCSFG] PB d_bsn_dst_term_day_emp
];

// ══════════════════════════════════════════════
// 탭4: 할인 상품 분석 (PB: d_bsn_dst_goods_term)
// PB visible 헤더 순서: 매장명→유형→할인명→건수→상품명→할인전금액→할인금액→할인율→할인ID→할인원인
// ══════════════════════════════════════════════
const COLS_TAB4 = [
  { key: 'shop_shop_nm',    label: '매장명',         width: 100 },
  { key: 'dst_st',          label: '유형',           width: 70,  align: 'center' },
  { key: 'dsc_dst_nm',      label: '할인명',         width: 100 },
  { key: 'dst_cnt',         label: '건수',           width: 60,  type: 'num' },
  { key: 'goods_gd_nm',     label: '상품명',         width: 140 },
  { key: 'bg_real_amt',     label: '할인전 금액',    width: 110, type: 'num' },
  { key: 'bg_dst_amt',      label: '할인 금액',      width: 110, type: 'num' },
  { key: 'sdd_bd_per',      label: '할인율',         width: 80,  type: 'num' },
  { key: 'dsc_dst_id',      label: '할인ID',         width: 80 },
  { key: 'bg_bill_msg',     label: '할인 원인',      width: 120 },
];

// ══════════════════════════════════════════════
// 탭5: 할인 주문 분석 (PB: d_dst_bm_rtv)
// PB visible 헤더 순서: 매장명→일자→판매번호→매출금액→단품할인→주문할인→
//   단품할인명→주문할인명→고객ID→고객명→할인원인→직원명→
//   결제금액→현금→현/영→카드→상품권→후불→포인트→계좌입금→PP카드→
//   등록ID→등록일→수정ID→수정일
// ══════════════════════════════════════════════
const COLS_TAB5 = [
  { key: 'shop_nm',         label: '매장명',         width: 100 },
  { key: 'bsn_mst_bsn_dt', label: '일자',           width: 90,  format: dateFmt },
  { key: 'bsn_no',          label: '판매 번호',      width: 70,  align: 'center' },
  { key: 'cal_real_amt',    label: '매출 금액',      width: 100, type: 'num' },
  { key: 'b_gd_dst_amt',    label: '단품 할인',      width: 90,  type: 'num' },
  { key: 'b_dst_amt',       label: '주문 할인',      width: 90,  type: 'num' },
  { key: 'dst_gd_nm',       label: '단품할인명',     width: 100 },
  { key: 'dst_nm',          label: '주문할인명',     width: 100 },
  { key: 'bsn_mst_cs_id',   label: '고객ID',         width: 80 },
  { key: 'cs_nm',           label: '고객명',         width: 80 },
  { key: 'sdd_memo',        label: '할인 원인',      width: 120 },
  { key: 'suser_nm',        label: '직원명',         width: 80 },
  { key: 'b_rcb_amt',       label: '결제 금액',      width: 100, type: 'num' },   // [CCSFG] PB b_rcb_amt (전에는 b_real_amt 가 나옴)
  { key: 'b_cash_amt',      label: '현금',           width: 80,  type: 'num' },
  { key: 'b_cash_rct_yn',   label: '현/영',          width: 50,  align: 'center' },
  { key: 'b_crt_amt',       label: '카드',           width: 80,  type: 'num' },
  { key: 'b_vcr_amt',       label: '상품권',         width: 80,  type: 'num' },
  { key: 'b_tick_amt',      label: '후불',           width: 80,  type: 'num' },   // [CCSFG] PB b_tick_amt (전에는 결제 금액이 나옴)
  { key: 'b_pnt_amt',       label: '간편결제',       width: 80,  type: 'num' },
  { key: 'b_oln_amt',       label: '계좌 입금',      width: 80,  type: 'num' },
  { key: 'b_etc_amt',       label: 'PP카드',         width: 80,  type: 'num' },
  { key: 'b_svc_crg_amt',   label: '봉사료',         width: 80,  type: 'num' },   // [CCSFG] PB d_dst_bm_rtv
  { key: 'cret_usrid',      label: '등록ID',         width: 80 },
  { key: 'cret_dt',         label: '등록일',         width: 130, format: dtFmt },
  { key: 'mod_usrid',       label: '수정ID',         width: 80 },
  { key: 'mod_dt',          label: '수정일',         width: 130, format: dtFmt },
];

// ══════════════════════════════════════════════
// 팝업 상세: 할인 세부 내역
// ══════════════════════════════════════════════
const COLS_DETAIL = [
  { key: 'bsn_dt',          label: '영업일',         width: 90,  format: dateFmt },
  { key: 'bsn_no',          label: '주문번호',       width: 70,  align: 'center' },
  { key: 'gd_id',           label: '상품코드',       width: 80 },
  { key: 'goods_gd_nm',     label: '상품명',         width: 140 },
  { key: 'bg_qty',          label: '수량',           width: 60,  type: 'num' },
  { key: 'bg_uc',           label: '단가',           width: 80,  type: 'num' },
  { key: 'bg_amt',          label: '금액',           width: 90,  type: 'num' },
  { key: 'bg_gd_dst_amt',   label: '단품할인',       width: 90,  type: 'num' },
  { key: 'bg_dst_amt',      label: '주문할인',       width: 90,  type: 'num' },
  { key: 'bg_odr_st',       label: '상태',           width: 50,  align: 'center' },
];

// ══════════════════════════════════════════════
// 탭 정의
// ══════════════════════════════════════════════
const TABS = [
  { key: 'tab1', label: '할인 분석' },
  { key: 'tab2', label: '일간 할인 분석' },
  { key: 'dstmr', label: '분류별 할인 분석' },   // [CCSFG] PB tabpage_3
  { key: 'tab3', label: '직원할인' },
  { key: 'tab4', label: '할인 상품 분석' },
  { key: 'tab5', label: '할인 주문 분석' },
];


// ══════════════════════════════════════════════
// 메인 컴포넌트
// ══════════════════════════════════════════════
const BsnDstTerm = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  // ── 공통 state ──
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());

  const [activeTab, setActiveTab] = useState('tab1');
  const [loading, setLoading] = useState(false);

  // ── 탭1 라디오: 매장별(S) / 전체합산(T) ──
  const [tab1Mode, setTab1Mode] = useState('S');
  // ── 탭1,2 공통 라디오: 전체조회(A) / 서비스만(S) ──
  const [sbdSt, setSbdSt] = useState('A');

  // ── 탭3 필터: 직원명 ──
  const [empFilter, setEmpFilter] = useState('');
  // ── 탭5 필터: 고객명, 고객ID, 직원명 ──
  const [orderCsNm, setOrderCsNm] = useState('');
  const [orderCsId, setOrderCsId] = useState('');
  const [orderSuserNm, setOrderSuserNm] = useState('');

  // ── 각 탭 데이터 ──
  const [tab1Data, setTab1Data] = useState([]);
  const [tab2Data, setTab2Data] = useState([]);
  const [dstmrData, setDstmrData] = useState([]);   // [CCSFG] 분류별 할인 분석
  const [tab3Data, setTab3Data] = useState([]);
  const [tab4Data, setTab4Data] = useState([]);
  const [tab5Data, setTab5Data] = useState([]);

  // ── 상세 패널 (탭1 더블클릭) ──
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState([]);
  const [detailTitle, setDetailTitle] = useState('');

  // ── 그리드 설정 ──
  // (DataGrid 내부에서 useGridConfig를 자동 호출하므로 별도 선언 불필요)

  // ── 조회 ──
  const doSearch = useCallback(async () => {
    setLoading(true);
    setDetailOpen(false);
    const base = {
      h_id: filters.h_id,
      s_id: filters.s_id,
      shop_id: filters.shop_id || 'ALL',
      fm_dt: dates.fromDate,
      to_dt: dates.toDate,
    };
    try {
      switch (activeTab) {
        case 'tab1': {
          const endpoint = tab1Mode === 'S' ? 'tab1-shop' : 'tab1-total';
          let data = await apiFetch(`${API_BASE}/${endpoint}`, { ...base, sbd_st: sbdSt });
          if (!data) return;
          // 전체합산: PB compute 필드 (sbd_amt - sbd_real_amt)
          if (tab1Mode === 'T') {
            data = data.map(r => ({
              ...r,
              cal_net_amt: (Number(r.sbd_amt) || 0) - (Number(r.sbd_real_amt) || 0),
            }));
          }
          setTab1Data(data);
          break;
        }
        case 'tab2': {
          let data = await apiFetch(`${API_BASE}/tab2-day`, { ...base, sbd_st: sbdSt });
          if (!data) return;
          // PB compute: daynumber(bsn_dt) → 요일 텍스트
          data = data.map(r => ({
            ...r,
            cal_weekday: weekdayFmt(r.bsn_dt),
          }));
          setTab2Data(data);
          break;
        }
        case 'dstmr': {
          const data = await apiFetch(`${API_BASE}/tab-dstmr`, { ...base, sbd_st: sbdSt });
          if (!data) return;
          setDstmrData(data);
          break;
        }
        case 'tab3': {
          const data = await apiFetch(`${API_BASE}/tab3-emp`, base);
          if (!data) return;
          setTab3Data(data);
          break;
        }
        case 'tab4': {
          const data = await apiFetch(`${API_BASE}/tab4-goods`, base);
          if (!data) return;
          setTab4Data(data);
          break;
        }
        case 'tab5': {
          let data = await apiFetch(`${API_BASE}/tab5-order`, base);
          if (!data) return;
          // PB compute: cal_real_amt = b_real_amt - b_dst_amt (매출 금액)
          data = data.map(r => ({
            ...r,
            cal_real_amt: (Number(r.b_real_amt) || 0) - (Number(r.b_dst_amt) || 0),
          }));
          setTab5Data(data);
          break;
        }
      }
    } catch (err) {
      showMsg('조회 오류: ' + err.message);
    } finally {
      setLoading(false);
    }
  }, [activeTab, filters, dates, sbdSt, tab1Mode, apiFetch]);

  // ── 탭1 더블클릭 → 상세 패널 ──
  const onTab1DblClick = useCallback(async (row) => {
    if (tab1Mode !== 'S') return; // 전체합산 모드에서는 더블클릭 없음
    const shopId = row.shop_shop_id;
    const dstId = row.dst_id;
    if (!shopId || !dstId) return;

    setDetailTitle(`${row.shop_shop_nm || shopId} - ${row.dsc_dst_nm || dstId}`);
    setDetailOpen(true);
    setDetailData([]);

    try {
      const data = await apiFetch(`${API_BASE}/popup-detail`, {
        h_id: filters.h_id,
        s_id: filters.s_id,
        shop_id: shopId,
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
        dst_id: dstId,
      });
      if (!data) return;
      setDetailData(data);
    } catch (err) {
      showMsg('상세 조회 오류: ' + err.message);
    }
  }, [tab1Mode, filters, dates, apiFetch]);

  // ── 탭3 프론트 필터 (직원명) ──
  const tab3Filtered = useMemo(() => {
    if (!empFilter.trim()) return tab3Data;
    const kw = empFilter.trim().toLowerCase();
    return tab3Data.filter(r =>
      (r.suser_nm || '').toLowerCase().includes(kw)
    );
  }, [tab3Data, empFilter]);

  // ── 탭5 프론트 필터 (고객명, 고객ID, 직원명) ──
  const tab5Filtered = useMemo(() => {
    let data = tab5Data;
    if (orderCsNm.trim()) {
      const kw = orderCsNm.trim().toLowerCase();
      data = data.filter(r => (r.cs_nm || '').toLowerCase().includes(kw));
    }
    if (orderCsId.trim()) {
      const kw = orderCsId.trim().toLowerCase();
      data = data.filter(r => (r.bsn_mst_cs_id || '').toLowerCase().includes(kw));
    }
    if (orderSuserNm.trim()) {
      const kw = orderSuserNm.trim().toLowerCase();
      data = data.filter(r => (r.suser_nm || '').toLowerCase().includes(kw));
    }
    return data;
  }, [tab5Data, orderCsNm, orderCsId, orderSuserNm]);

  // ── 버튼 핸들러 ──
  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  // ── 상세 패널 너비 ──
  const detailWidth = detailOpen ? 520 : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 ── */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      >
        <DateRangePicker
          fromDate={dates.fromDate}
          toDate={dates.toDate}
          onChange={setDates}
          label="기간"
        />

        {/* 탭1,2·분류별에서만 전체조회/서비스만 라디오 표시 (PB 도 세 탭이 ls_sbd_st 사용) */}
        {(activeTab === 'tab1' || activeTab === 'tab2' || activeTab === 'dstmr') && (
          <div className="toolbar-radio-group">
            <label>
              <input type="radio" name="sbd_st" value="A"
                checked={sbdSt === 'A'} onChange={() => setSbdSt('A')} />
              <span>전체조회</span>
            </label>
            <label>
              <input type="radio" name="sbd_st" value="S"
                checked={sbdSt === 'S'} onChange={() => setSbdSt('S')} />
              <span>서비스만</span>
            </label>
          </div>
        )}
      </PageToolbar>

      {/* ── 탭 바 ── */}
      <div className="tab-header">
        {TABS.map(t => (
          <button
            type="button"
            key={t.key}
            className={`tab-btn ${activeTab === t.key ? 'active' : ''}`}
            onClick={() => { setActiveTab(t.key); setDetailOpen(false); }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ── 탭1 서브 라디오 (매장별/전체합산) ── */}
      {activeTab === 'tab1' && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12,
          padding: '4px 12px', background: '#fafafa', borderBottom: '1px solid #eee',
          flexShrink: 0, fontSize: 13,
        }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input type="radio" name="tab1mode" value="S"
              checked={tab1Mode === 'S'} onChange={() => setTab1Mode('S')} />
            <span>매장별</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input type="radio" name="tab1mode" value="T"
              checked={tab1Mode === 'T'} onChange={() => setTab1Mode('T')} />
            <span>전체 합산</span>
          </label>
        </div>
      )}

      {/* ── 탭3 필터 (직원명) ── */}
      {activeTab === 'tab3' && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '4px 12px', background: '#fafafa', borderBottom: '1px solid #eee',
          flexShrink: 0, fontSize: 13,
        }}>
          <span className="filter-label">직원명</span>
          <ClearableInput value={empFilter}
            onChange={e => setEmpFilter(e.target.value)} onClear={() => setEmpFilter('')}
            placeholder="직원명 검색" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 120 }}
          />
          <span style={{ color: '#888', fontSize: 12 }}>
            ({tab3Filtered.length} / {tab3Data.length}건)
          </span>
        </div>
      )}

      {/* ── 탭5 필터 (고객명, 고객ID, 직원명) ── */}
      {activeTab === 'tab5' && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '4px 12px', background: '#fafafa', borderBottom: '1px solid #eee',
          flexShrink: 0, fontSize: 13, flexWrap: 'wrap',
        }}>
          <span className="filter-label">고객명</span>
          <ClearableInput value={orderCsNm}
            onChange={e => setOrderCsNm(e.target.value)} onClear={() => setOrderCsNm('')}
            placeholder="고객명" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 100 }}
          />
          <span className="filter-label">고객ID</span>
          <ClearableInput value={orderCsId}
            onChange={e => setOrderCsId(e.target.value)} onClear={() => setOrderCsId('')}
            placeholder="고객ID" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 100 }}
          />
          <span className="filter-label">직원명</span>
          <ClearableInput value={orderSuserNm}
            onChange={e => setOrderSuserNm(e.target.value)} onClear={() => setOrderSuserNm('')}
            placeholder="직원명" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 100 }}
          />
          <span style={{ color: '#888', fontSize: 12 }}>
            ({tab5Filtered.length} / {tab5Data.length}건)
          </span>
        </div>
      )}

      {/* ── 그리드 영역 (메인 + 상세 패널) ── */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>

        {/* 메인 그리드 */}
        <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>

          {/* 탭1 */}
          {activeTab === 'tab1' && (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              {tab1Mode === 'S' && (
                <div style={{
                  padding: '4px 10px',
                  fontSize: 12,
                  color: '#1976d2',
                  backgroundColor: '#e3f2fd',
                  borderBottom: '1px solid #bbdefb',
                  flexShrink: 0,
                }}>
                  ※ 내역 더블클릭 시 상세 내역을 확인 할 수 있습니다.
                </div>
              )}
              <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                <DataGrid
                  menuId={MENU_ID}
                  gridId={tab1Mode === 'S' ? 'tab1_shop' : 'tab1_total'}
                  columns={tab1Mode === 'S' ? COLS_TAB1_SHOP : COLS_TAB1_TOTAL}
                  data={tab1Data}
                  showFooter
                  onRowDblClick={tab1Mode === 'S' ? onTab1DblClick : undefined}
                  excelName="할인분석"
                />
              </div>
            </div>
          )}

          {/* 탭2 */}
          {activeTab === 'tab2' && (
            <DataGrid
              menuId={MENU_ID}
              gridId="tab2"
              columns={COLS_TAB2}
              data={tab2Data}
              showFooter
              excelName="일간할인분석"
            />
          )}

          {/* [CCSFG] 분류별 할인 분석 */}
          {activeTab === 'dstmr' && (
            <DataGrid
              menuId={MENU_ID}
              gridId="dstmr"
              columns={COLS_DSTMR}
              data={dstmrData}
              showFooter
              excelName="분류별할인분석"
            />
          )}

          {/* 탭3 */}
          {activeTab === 'tab3' && (
            <DataGrid
              menuId={MENU_ID}
              gridId="tab3"
              columns={COLS_TAB3}
              data={tab3Filtered}
              showFooter
              excelName="직원할인"
            />
          )}

          {/* 탭4 */}
          {activeTab === 'tab4' && (
            <DataGrid
              menuId={MENU_ID}
              gridId="tab4"
              columns={COLS_TAB4}
              data={tab4Data}
              showFooter
              excelName="할인상품분석"
            />
          )}

          {/* 탭5 */}
          {activeTab === 'tab5' && (
            <DataGrid
              menuId={MENU_ID}
              gridId="tab5"
              columns={COLS_TAB5}
              data={tab5Filtered}
              showFooter
              excelName="할인주문분석"
            />
          )}
        </div>

        {/* ── 상세 패널 (탭1 매장별 더블클릭) ── */}
        {detailOpen && (
          <div style={{
            width: detailWidth,
            minWidth: detailWidth,
            borderLeft: '1px solid #ccc',
            display: 'flex',
            flexDirection: 'column',
            background: '#fff',
          }}>
            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '6px 10px', background: '#f0f4f8', borderBottom: '1px solid #ddd',
              flexShrink: 0,
            }}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>{detailTitle}</span>
              <button
                onClick={() => setDetailOpen(false)}
                style={{
                  border: 'none', background: 'transparent', cursor: 'pointer',
                  fontSize: 16, color: '#666', padding: '0 4px',
                }}
              >✕</button>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
              <DataGrid
                menuId={MENU_ID}
                gridId="detail"
                columns={COLS_DETAIL}
                data={detailData}
                showFooter
                excelName="할인세부내역"
              />
            </div>
          </div>
        )}
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnDstTerm;