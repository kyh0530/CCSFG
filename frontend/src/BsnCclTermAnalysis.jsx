import React, { useState, useCallback, useRef } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

/**
 * BsnCclTermAnalysis – 취소/반품 분석
 *
 * PB 원본: w_bsn_ccl_term_analysis (6개 탭)
 * Tab1: 취소 분석 (마스터 + 상세)
 * Tab2: 상품취소
 * Tab3: 주문취소
 * Tab4: 취소 양식
 * Tab5: 일별 반품 내역
 * Tab6: 상품별 반품 내역
 *
 * 인쇄/프리뷰 기능: Tab4에서 window.print() 지원
 *
 * [수정 사항]
 * 1. 탭 제목을 PB 원본에 맞게 수정 (상품취소, 주문취소, 취소 양식, 일별 반품 내역)
 * 2. Tab6 컬럼 라벨 '실 판매' → '실 반품 금액' (PB 원본 기준)
 * 3. API 에러 시 응답 본문 로깅 추가 (디버깅용)
 * 4. Tab4: DataGrid → PrintReceipt 인쇄용 양식으로 변경
 *    - 시간 필터 (주문~취소 시간차 기준)
 *    - 인쇄 버튼 (window.print)
 *    - 확인란 4칸 (수기 서명용)
 *    - 매장명 헤더 표시
 */

const MENU_ID = 'm_bsn_ccl_term_analysis';

/* ── 포맷 함수 ── */
const dateFmt = (v) => {
  if (!v) return '';
  return String(v).slice(0, 10);
};
const timeFmt = (v) => {
  if (!v) return '';
  const m = String(v).match(/(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : v;
};
const dateTimeFmt = (v) => {
  if (!v) return '';
  const s = String(v);
  const d = s.slice(0, 10);
  const m = s.match(/(\d{2}):(\d{2})/);
  return m ? `${d} ${m[1]}:${m[2]}` : d;
};

/* ── 탭 정의 (PB 원본 탭 제목에 맞게 수정) ── */
const TABS = [
  { key: 'analysis',  label: '취소 분석' },
  { key: 'goods',     label: '상품취소' },
  { key: 'byDate',    label: '주문취소' },
  { key: 'receipt',   label: '취소 양식' },
  { key: 'rtn',       label: '일별 반품 내역' },
  { key: 'rtnGoods',  label: '상품별 반품 내역' },
];

/* ── Tab 1: 취소 분석 (마스터) 컬럼 ── */
const COLS_ANALYSIS = [
  { key: 'ccl_status',       label: '취소상태',      width: 80,  align: 'center' },
  { key: 'bsn_dt',           label: '일자',          width: 95,  align: 'center', format: dateFmt },
  { key: 'bsn_no',           label: '판매 번호',     width: 70,  type: 'num' },
  { key: 'b_odr_dt',         label: '주문 시간',     width: 130, align: 'center', format: dateTimeFmt },
  { key: 'b_crg_dt',         label: '결제 시간',     width: 130, align: 'center', format: dateTimeFmt },
  { key: 'b_odr_st',         label: '판매 형태',     width: 70,  align: 'center' },
  { key: 'b_st',             label: '판매 구분',     width: 70,  align: 'center' },
  { key: 'b_rtn_amt',        label: '반품 금액',     width: 100, type: 'num' },
  { key: 'b_amt',            label: '총 판매금액',   width: 100, type: 'num' },
  { key: 'b_ccl_amt',        label: '취소 금액',     width: 100, type: 'num' },
  { key: 'b_gd_dst_amt',     label: '단품 할인',     width: 90,  type: 'num' },
  { key: 'b_dst_amt',        label: '주문 할인',     width: 90,  type: 'num' },
  { key: 'b_real_amt',       label: '매출 금액',     width: 100, type: 'num' },
  { key: 'b_vos_amt',        label: '공급가액',      width: 100, type: 'num' },
  { key: 'b_tax_amt',        label: '세액',          width: 90,  type: 'num' },
  { key: 'b_taxf_amt',       label: '면세액',        width: 90,  type: 'num' },
  { key: 'b_trd_amt',        label: '절사 금액',     width: 90,  type: 'num' },
  { key: 'b_svc_crg_amt',    label: '봉사료',        width: 80,  type: 'num' },
  { key: 'b_rcb_amt',        label: '결제 금액',     width: 100, type: 'num' },
  { key: 'b_cash_amt',       label: '현금',          width: 90,  type: 'num' },
  { key: 'b_crt_amt',        label: '카드',          width: 90,  type: 'num' },
  { key: 'b_vcr_amt',        label: '상품권',        width: 90,  type: 'num' },
  { key: 'b_tick_amt',       label: '후불',          width: 80,  type: 'num' },
  { key: 'b_pnt_amt',        label: '간편결제',      width: 80,  type: 'num' },
  { key: 'b_oln_amt',        label: '계좌 입금',     width: 90,  type: 'num' },
  { key: 'b_rcv_amt',        label: '현금 받은금액', width: 100, type: 'num' },
  { key: 'b_smh_amt',        label: '거스름돈',      width: 90,  type: 'num' },
  { key: 'b_cash_rct_yn',    label: '현/영 결제',    width: 70,  align: 'center' },
  { key: 'b_cash_rct_amt',   label: '현/영 금액',    width: 100, type: 'num' },
  { key: 'b_suser_id',       label: '판매 담당자',   width: 100 },
  { key: 'b_crg_suser_id',   label: '결제 담당자',   width: 100 },
  { key: 'b_odr_pos_id',     label: '주문 POS',      width: 80 },
  { key: 'b_crg_pos_id',     label: '결제 POS',      width: 80 },
  { key: 'b_trn_yn',         label: '전송 여부',     width: 70,  align: 'center' },
  { key: 'b_trn_dt',         label: '전송 일자',     width: 130, align: 'center', format: dateTimeFmt },
  { key: 'memo',             label: 'Memo',          width: 120 },
  { key: 'cret_usrid',       label: '등록ID',        width: 80 },
  { key: 'cret_dt',          label: '등록일',        width: 130, align: 'center', format: dateTimeFmt },
  { key: 'mod_usrid',        label: '수정ID',        width: 80 },
  { key: 'mod_dt',           label: '수정일',        width: 130, align: 'center', format: dateTimeFmt },
];

/* ── Tab 1: 취소 분석 (상세 - 행 클릭) 컬럼 ── */
/* [CCSFG 2026-10-21] PB d_bsn_ccl_term_analysis_dtl 칸·순서로 (번호·주문·취소내역·계산 시간·주문 포스·테이블·Memo·등록/수정 추가) */
const COLS_ANALYSIS_DTL = [
  { key: 'bg_st',            label: '형태',          width: 60,  align: 'center',
    format: v => ({ H: '매장', D: '배달', P: '포장' }[v] ?? v ?? '') },
  { key: 'bsn_no',           label: '번호',          width: 60,  type: 'num' },
  { key: 'bg_no',            label: '주문',          width: 60,  type: 'num' },
  { key: 'del_nm',           label: '취소내역',      width: 100 },
  { key: 'gd_nm',            label: '상품명',        width: 150 },
  { key: 'bg_odr_st',        label: '상태',          width: 60,  align: 'center',
    format: v => ({ O: '주문', A: '추가', D: '취소' }[v] ?? v ?? '') },
  { key: 'bg_gd_st',         label: '유형',          width: 60,  align: 'center',
    format: v => ({ N: '정상' }[v] ?? v ?? '') },
  { key: 'bg_odr_dt',        label: '주문 시간',     width: 130, align: 'center', format: dateTimeFmt },
  { key: 'bg_stt_dt',        label: '계산 시간',     width: 130, align: 'center', format: dateTimeFmt },
  { key: 'bg_qty',           label: '수량',          width: 60,  type: 'num' },
  { key: 'bg_uc',            label: '단가',          width: 80,  type: 'num' },
  { key: 'bg_amt',           label: '합계',          width: 90,  type: 'num' },
  { key: 'bg_gd_dst_amt',    label: '단품 할인',     width: 90,  type: 'num' },
  { key: 'dst_per',          label: '할인 비율',     width: 70,  type: 'num' },
  { key: 'bg_dst_amt',       label: '전체 할인',     width: 90,  type: 'num' },
  { key: 'bg_real_amt',      label: '실 판매',       width: 90,  type: 'num' },
  { key: 'gd_id',            label: '상품 ID',       width: 80 },
  { key: 'bg_vos_amt',       label: '공급가액',      width: 90,  type: 'num' },
  { key: 'bg_tax_amt',       label: '세액',          width: 80,  type: 'num' },
  { key: 'bg_tax_st',        label: 'VAT',           width: 60,  align: 'center' },
  { key: 'bg_ord_pos_nm',    label: '주문 포스',     width: 80 },
  { key: 'stb_nm',           label: '테이블',        width: 80 },
  { key: 'memo',             label: 'Memo',          width: 100 },
  { key: 'cret_usrid',       label: '등록ID',        width: 80 },
  { key: 'cret_dt',          label: '등록일',        width: 130, align: 'center', format: dateTimeFmt },
  { key: 'mod_usrid',        label: '수정ID',        width: 80 },
  { key: 'mod_dt',           label: '수정일',        width: 130, align: 'center', format: dateTimeFmt },
];

/* ── Tab 2: 상품취소 컬럼 ── */
const COLS_GOODS = [
  { key: 'bg_odr_st',        label: '상태',          width: 60,  align: 'center',
    format: v => ({ O: '주문', A: '추가', D: '취소' }[v] ?? v ?? '') },
  { key: 'bg_st',            label: '형태',          width: 60,  align: 'center',
    format: v => ({ H: '매장', D: '배달', P: '포장' }[v] ?? v ?? '') },
  { key: 'bsn_dt',           label: '일자',          width: 95,  align: 'center', format: dateFmt },
  { key: 'bsn_no',           label: '번호',          width: 60,  type: 'num' },
  { key: 'bg_no',            label: '주문',          width: 60,  type: 'num' },
  { key: 'gd_id',            label: '상품ID',        width: 80,  align: 'center' },
  { key: 'gd_nm',            label: '상품명',        width: 150 },
  { key: 'bg_gd_st',         label: '유형',          width: 60,  align: 'center',
    format: v => ({ N: '정상' }[v] ?? v ?? '') },
  { key: 'bg_odr_dt',        label: '주문 시간',     width: 130, align: 'center', format: dateTimeFmt },
  { key: 'bg_stt_dt',        label: '계산 시간',     width: 130, align: 'center', format: dateTimeFmt },
  { key: 'bg_qty',           label: '수량',          width: 60,  type: 'num' },
  { key: 'bg_uc',            label: '단가',          width: 80,  type: 'num', footerType: 'avg' },
  { key: 'bg_amt',           label: '합계',          width: 90,  type: 'num' },
  { key: 'bg_gd_dst_amt',    label: '단품 할인',     width: 90,  type: 'num' },
  { key: 'dst_per',          label: '할인 비율',     width: 70,  type: 'num' },
  { key: 'bg_dst_amt',       label: '전체 할인',     width: 90,  type: 'num' },
  { key: 'bg_real_amt',      label: '실 판매',       width: 90,  type: 'num' },
  { key: 'bg_vos_amt',       label: '공급가액',      width: 90,  type: 'num' },
  { key: 'bg_tax_amt',       label: '세액',          width: 80,  type: 'num' },
  { key: 'bg_tax_st',        label: 'VAT',           width: 60,  align: 'center' },
  { key: 'bg_apl_vos_amt',   label: '적용공급가',    width: 90,  type: 'num' },
  { key: 'bg_apl_tax_amt',   label: '적용세액',      width: 90,  type: 'num' },
  { key: 'stb_nm',           label: '테이블',        width: 80 },
  { key: 'cs_id',            label: '고객ID',        width: 80 },
  { key: 'bg_ord_pos_nm',    label: '주문POS',       width: 80 },
  { key: 'del_nm',           label: '취소사유',      width: 100 },
  { key: 'memo',             label: 'Memo',          width: 100 },
  { key: 'cret_usrid',       label: '등록ID',        width: 80 },
  { key: 'cret_dt',          label: '등록일',        width: 130, align: 'center', format: dateTimeFmt },
  { key: 'mod_usrid',        label: '수정ID',        width: 80 },
  { key: 'mod_dt',           label: '수정일',        width: 130, align: 'center', format: dateTimeFmt },
];

/* ── Tab 3: 주문취소 컬럼 ── */
const COLS_BY_DATE = [
  { key: 'ccl_status',       label: '취소상태',      width: 80,  align: 'center' },
  { key: 'bsn_dt',           label: '일자',          width: 95,  align: 'center', format: dateFmt },
  { key: 'bsn_cancel_cnt',   label: '취소횟수',      width: 80,  type: 'num' },
  { key: 'b_rtn_amt',        label: '반품 금액',     width: 100, type: 'num' },
  { key: 'b_amt',            label: '총 판매금액',   width: 100, type: 'num' },
  { key: 'b_ccl_amt',        label: '취소 금액',     width: 100, type: 'num' },
  { key: 'b_gd_dst_amt',     label: '단품 할인',     width: 90,  type: 'num' },
  { key: 'b_dst_amt',        label: '주문 할인',     width: 90,  type: 'num' },
  { key: 'b_real_amt',       label: '매출 금액',     width: 100, type: 'num' },
  { key: 'b_rcb_amt',        label: '결제 금액',     width: 100, type: 'num' },
  { key: 'b_cash_amt',       label: '현금',          width: 90,  type: 'num' },
  { key: 'b_crt_amt',        label: '카드',          width: 90,  type: 'num' },
  { key: 'b_rcv_amt',        label: '현금 받은금액', width: 100, type: 'num' },
  { key: 'b_smh_amt',        label: '거스름돈',      width: 90,  type: 'num' },
  { key: 'b_cash_rct_amt',   label: '현/영 금액',    width: 100, type: 'num' },
  { key: 'b_vst_cnt',        label: '객수',          width: 60,  type: 'num' },
  { key: 'b_odr_cnt',        label: '주문수',        width: 70,  type: 'num' },
  { key: 'b_odr_gd_cnt',     label: '주문상품수',    width: 80,  type: 'num' },
];

/* ── Tab 4: 취소 양식 (인쇄용) ── */
/* PB 원본: d_bsn_ccl_term_prt_rtv — A4 출력용 테이블 양식
   - 매장명 헤더, 확인란 4칸 (수기 서명용)
   - 시간 필터: 주문~취소 시간차이가 입력 시간 이상인 것만 표시
   - 인쇄 버튼: window.print() 호출
*/

/* 인쇄 시 Tab4 영역만 출력하기 위한 CSS */
const PRINT_STYLE = `
@media print {
  body * { visibility: hidden !important; }
  #ccl-print-area, #ccl-print-area * { visibility: visible !important; }
  #ccl-print-area {
    position: absolute; left: 0; top: 0; width: 100%;
    font-size: 11px;
  }
  #ccl-print-area table { page-break-inside: auto; }
  #ccl-print-area tr { page-break-inside: avoid; page-break-after: auto; }
  @page { size: A4 portrait; margin: 10mm 10mm; }
}
`;

/** 시간 문자열 → "DD일 HH:MM" (PB format: DD일 HH:MM) */
const prtTimeFmt = (v) => {
  if (!v) return '';
  const s = String(v);
  const dm = s.match(/(\d{2}).*?(\d{2}):(\d{2})/);
  if (dm) return `${parseInt(dm[1], 10)}일 ${dm[2]}:${dm[3]}`;
  const tm = s.match(/(\d{2}):(\d{2})/);
  return tm ? `${tm[1]}:${tm[2]}` : s;
};

/** 숫자 천단위 콤마 */
const numFmtPrt = (v) => {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  return isNaN(n) ? v : n.toLocaleString();
};

/** Tab4 인쇄용 양식 컴포넌트 */
const PrintReceipt = ({ data, loading, timeFilter, onTimeFilterChange, shopNm }) => {
  const printRef = useRef(null);

  /* 시간차 필터 적용: 주문~취소 시간차(분)가 입력값 이상인 것만 표시 */
  const filteredData = (() => {
    if (!timeFilter || timeFilter <= 0) return data;
    return data.filter((row) => {
      let totalMin = 0;
      // cal_date가 1900-01-01이 아니면 날짜 차이 있음 → 무조건 표시
      if (row.cal_date && row.cal_date !== '1900-01-01' && !row.cal_date.startsWith('1900-01-01')) return true;
      // cal_time(HH:MM:SS) → 분 변환
      if (row.cal_time) {
        const parts = String(row.cal_time).split(':');
        totalMin = (Number(parts[0]) || 0) * 60 + (Number(parts[1]) || 0);
      }
      return totalMin >= timeFilter;
    });
  })();

  const handlePrint = () => { window.print(); };

  if (loading) {
    return <div style={{ padding: 40, textAlign: 'center', color: '#888' }}>조회 중...</div>;
  }

  if (data.length === 0) {
    return <div style={{ padding: 40, textAlign: 'center', color: '#888' }}>조회 버튼을 눌러 데이터를 조회하세요.</div>;
  }

  /* 합계 계산 */
  const totals = filteredData.reduce((acc, r) => ({
    bg_qty:      acc.bg_qty      + (Number(r.bg_qty) || 0),
    bg_amt:      acc.bg_amt      + (Number(r.bg_amt) || 0),
    b_rcb_amt:   acc.b_rcb_amt   + (Number(r.b_rcb_amt) || 0),
    b_cash_amt:  acc.b_cash_amt  + (Number(r.b_cash_amt) || 0),
    b_crt_amt:   acc.b_crt_amt   + (Number(r.b_crt_amt) || 0),
  }), { bg_qty: 0, bg_amt: 0, b_rcb_amt: 0, b_cash_amt: 0, b_crt_amt: 0 });

  const thS = {
    padding: '4px 6px', border: '1px solid #333', fontWeight: 700,
    fontSize: '11px', textAlign: 'center', background: '#f0f0f0',
    whiteSpace: 'nowrap',
  };
  const tdS = {
    padding: '3px 6px', border: '1px solid #333', fontSize: '11px',
    verticalAlign: 'middle',
  };
  const tdR = { ...tdS, textAlign: 'right' };
  const tdC = { ...tdS, textAlign: 'center' };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* 인쇄 전용 CSS 삽입 */}
      <style>{PRINT_STYLE}</style>

      {/* 상단: 시간 필터 + 인쇄 버튼 */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px',
        borderBottom: '1px solid #ddd', flexShrink: 0, background: '#fafafa',
      }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>주문~취소 시간차:</span>
        <input
          type="number"
          min="0"
          value={timeFilter}
          onChange={(e) => onTimeFilterChange(Number(e.target.value) || 0)}
          style={{ width: 70, padding: '3px 6px', fontSize: 13, border: '1px solid #ccc', borderRadius: 3, textAlign: 'right' }}
        />
        <span style={{ fontSize: 12, color: '#666' }}>분</span>
        <span style={{ fontSize: 12, color: '#D32F2F', fontWeight: 600 }}>
          ※시간차가 입력한 분 이상인 자료만 표시됩니다.
        </span>
        <div style={{ flex: 1 }} />
        <button
          onClick={handlePrint}
          style={{
            padding: '6px 18px', background: '#1976D2', color: '#fff', border: 'none',
            borderRadius: 4, cursor: 'pointer', fontWeight: 600, fontSize: 13,
          }}
        >
          🖨️ 인쇄
        </button>
      </div>

      {/* 인쇄 영역 */}
      <div id="ccl-print-area" ref={printRef}
        style={{ flex: 1, overflow: 'auto', padding: '12px 16px' }}>

        {/* 제목 + 매장명 */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>취소 내역서</h3>
          <span style={{ fontSize: 13 }}>매장명: <b>{shopNm || ''}</b></span>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <thead>
            <tr>
              <th style={{ ...thS, width: '7%' }}>일자</th>
              <th style={{ ...thS, width: '4%' }}>번호</th>
              <th style={{ ...thS, width: '11%' }}>취소 사유</th>
              <th style={{ ...thS, width: '14%' }}>상품명</th>
              <th style={{ ...thS, width: '9%' }}>주문 시간</th>
              <th style={{ ...thS, width: '9%' }}>취소 시간</th>
              <th style={{ ...thS, width: '4%' }}>수량</th>
              <th style={{ ...thS, width: '8%' }}>취소금액</th>
              <th style={{ ...thS, width: '8%' }}>결제금액</th>
              <th style={{ ...thS, width: '7%' }}>현금</th>
              <th style={{ ...thS, width: '7%' }}>카드</th>
              <th colSpan={4} style={{ ...thS, width: '12%' }}>확인란</th>
            </tr>
          </thead>
          <tbody>
            {filteredData.map((row, idx) => (
              <tr key={idx}>
                <td style={tdC}>{dateFmt(row.bsn_dt)?.slice(5)}</td>
                <td style={tdC}>{row.bsn_no}</td>
                <td style={tdS}>{row.del_nm}</td>
                <td style={tdS}>{row.gd_nm}</td>
                <td style={tdC}>{prtTimeFmt(row.bg_odr_dt)}</td>
                <td style={tdC}>{prtTimeFmt(row.bg_stt_dt)}</td>
                <td style={tdR}>{numFmtPrt(row.bg_qty)}</td>
                <td style={tdR}>{numFmtPrt(row.bg_amt)}</td>
                <td style={tdR}>{numFmtPrt(row.b_rcb_amt)}</td>
                <td style={tdR}>{numFmtPrt(row.b_cash_amt)}</td>
                <td style={tdR}>{numFmtPrt(row.b_crt_amt)}</td>
                {/* 확인란 4칸 (수기 서명용 빈 칸) */}
                <td style={{ ...tdS, width: '3%' }}>&nbsp;</td>
                <td style={{ ...tdS, width: '3%' }}>&nbsp;</td>
                <td style={{ ...tdS, width: '3%' }}>&nbsp;</td>
                <td style={{ ...tdS, width: '3%' }}>&nbsp;</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ fontWeight: 700, background: '#f5f5f5' }}>
              <td colSpan={6} style={{ ...tdC, fontWeight: 700 }}>합계 ({filteredData.length}건)</td>
              <td style={tdR}>{numFmtPrt(totals.bg_qty)}</td>
              <td style={tdR}>{numFmtPrt(totals.bg_amt)}</td>
              <td style={tdR}>{numFmtPrt(totals.b_rcb_amt)}</td>
              <td style={tdR}>{numFmtPrt(totals.b_cash_amt)}</td>
              <td style={tdR}>{numFmtPrt(totals.b_crt_amt)}</td>
              <td colSpan={4} style={tdS}></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};

/* ── Tab 5: 일별 반품 내역 컬럼 ── */
const COLS_RTN = [
  { key: 'shop_nm',          label: '매장명',        width: 120 },
  { key: 'bsn_dt',           label: '일자',          width: 95,  align: 'center', format: dateFmt },
  { key: 'bsn_cancel_cnt',   label: '반품횟수',      width: 80,  type: 'num' },
  { key: 'b_rtn_amt',        label: '반품 금액',     width: 100, type: 'num' },
  { key: 'b_real_amt',       label: '매출 금액',     width: 100, type: 'num' },
  { key: 'b_rcb_amt',        label: '결제 금액',     width: 100, type: 'num' },
  { key: 'b_cash_amt',       label: '현금',          width: 90,  type: 'num' },
  { key: 'b_crt_amt',        label: '카드',          width: 90,  type: 'num' },
  { key: 'b_cash_rct_amt',   label: '현/영 금액',    width: 100, type: 'num' },
  { key: 'b_odr_gd_cnt',     label: '주문상품수',    width: 80,  type: 'num' },
];

/* ── Tab 6: 상품별 반품 내역 컬럼 ── */
const COLS_RTN_GD = [
  { key: 'bsn_dt',           label: '일자',          width: 95,  align: 'center', format: dateFmt },
  { key: 'bsn_no',           label: 'No',            width: 60,  type: 'num' },
  { key: 'gd_id',            label: '상품코드',      width: 80 },
  { key: 'gd_nm',            label: '상품명',        width: 150 },
  { key: 'bg_st',            label: '형태',          width: 60,  align: 'center' },
  { key: 'gap_time',         label: '시간차이(분)',  width: 90,  type: 'num',
    headerStyle: { color: '#D32F2F', fontWeight: 700 },
    cellStyle: (row) => {
      const v = Number(row.gap_time) || 0;
      if (v >= 60) return { color: '#D32F2F', fontWeight: 700, background: '#FFF3F3' };
      if (v >= 30) return { color: '#E65100', fontWeight: 700 };
      if (v >= 10) return { color: '#F57C00', fontWeight: 600 };
      return { fontWeight: 600 };
    },
  },
  { key: 'bg_odr_dt',        label: '주문 시간',     width: 130, align: 'center', format: dateTimeFmt },
  { key: 'bg_qty',           label: '수량',          width: 60,  type: 'num' },
  { key: 'bg_uc',            label: '단가',          width: 80,  type: 'num' },
  { key: 'bg_amt',           label: '합계',          width: 90,  type: 'num' },
  { key: 'bg_real_amt',      label: '실 반품 금액',  width: 90,  type: 'num' },
  { key: 'cret_usrid',       label: '등록ID',        width: 80 },
  { key: 'cret_dt',          label: '등록일',        width: 130, align: 'center', format: dateTimeFmt },
];

/* ── 탭별 API URL 매핑 ── */
const TAB_API = {
  analysis: '/api/bsn-ccl-term-analysis',
  goods:    '/api/bsn-ccl-term-analysis-goods',
  byDate:   '/api/bsn-ccl-term-analysis-by-date',
  receipt:  '/api/bsn-ccl-term-prt',
  rtn:      '/api/bsn-rtn-rtv',
  rtnGoods: '/api/bsn-rtn-gd-rtv',
};

/* ── 탭별 컬럼 매핑 ── */
const TAB_COLS = {
  analysis: COLS_ANALYSIS,
  goods:    COLS_GOODS,
  byDate:   COLS_BY_DATE,
  // receipt: 인쇄 양식 → PrintReceipt 컴포넌트 사용 (DataGrid 미사용)
  rtn:      COLS_RTN,
  rtnGoods: COLS_RTN_GD,
};

/* ── 취소상태 계산 (PB compute: if(live_yn='N','주문취소','상품취소')) ── */
const enrichCclStatus = (rows) =>
  rows.map((row) => ({
    ...row,
    ccl_status: row.live_yn === 'N' ? '주문취소' : '상품취소',
  }));

const BsnCclTermAnalysis = ({ user = {}, onClose }) => {
  const { apiFetch } = useAbort();

  const [filters, setFilters] = useState({
    h_id: user.h_id || '',
    s_id: user.s_id || '',
    b_id: user.b_id || '',
    shop_id: user.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [activeTab, setActiveTab] = useState('analysis');
  const [data, setData] = useState([]);
  const [dtlData, setDtlData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const [timeFilter, setTimeFilter] = useState(0); // Tab4 시간차 필터 (분)
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사 정보가 없습니다.'); return; }

    // Tab 1~3: 매장 선택 필수 (ALL 불가)
    if (['analysis', 'goods', 'byDate'].includes(activeTab)) {
      if (!filters.shop_id || filters.shop_id === 'ALL') {
        showMsg('매장을 선택해 주세요.');
        return;
      }
    }
    // Tab 4~6: 본사/브랜드 필수
    if (['receipt', 'rtn', 'rtnGoods'].includes(activeTab)) {
      if (!filters.s_id) { showMsg('브랜드를 선택해 주세요.'); return; }
    }

    setLoading(true);
    setDtlData([]);
    setSelectedRow(null);
    try {
      const queryParams = {
        h_id: filters.h_id,
        s_id: filters.s_id || '',
        shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      };
      // goods, receipt 탭은 shop_st 추가
      if (activeTab === 'goods' || activeTab === 'receipt') {
        queryParams.shop_st = filters.shop_id || 'ALL';
      }

      const url = TAB_API[activeTab];
      let rows = await apiFetch(url, queryParams);
      if (!rows) return;

      // 취소상태 계산 필드 추가 (Tab 1, 3)
      if (activeTab === 'analysis' || activeTab === 'byDate') {
        rows = enrichCclStatus(rows);
      }

      setData(rows);
      if (rows.length === 0) showMsg('조회된 데이터가 없습니다.');
    } catch (err) {
      console.error('조회 실패:', err);
      showMsg('데이터 조회 중 오류가 발생했습니다.\n' + (err.message || ''));
    } finally {
      setLoading(false);
    }
  }, [filters, dates, activeTab]);

  /* ── Tab 1 마스터 행 클릭 → 상세 조회 ── */
  const handleRowClick = useCallback(async (row) => {
    if (activeTab !== 'analysis' || !row) return;
    setSelectedRow(row);
    try {
      const dtl = await apiFetch('/api/bsn-ccl-term-analysis-dtl', {
        h_id: filters.h_id,
        s_id: filters.s_id || '',
        shop_id: filters.shop_id || 'ALL',
        shop_st: filters.shop_id || 'ALL',
        bsn_dt: String(row.bsn_dt).slice(0, 10),
        bsn_no: String(row.bsn_no),
      });
      if (!dtl) return;
      setDtlData(dtl);
    } catch (err) {
      console.error('상세 조회 실패:', err);
    }
  }, [activeTab, filters]);

  /* ── 탭 변경 시 데이터 초기화 ── */
  const handleTabChange = useCallback((tabKey) => {
    setActiveTab(tabKey);
    setData([]);
    setDtlData([]);
    setSelectedRow(null);
  }, []);

  /* ── 툴바 버튼 ── */
  const handleButton = useCallback((action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  /* ── 현재 탭 컬럼/footer 설정 ── */
  const currentCols = TAB_COLS[activeTab] || [];
  const showFooter = activeTab !== 'receipt';

  return (
    <div className="page-container"
      style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>

      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={handleButton}
      >
        <DateRangePicker
          fromDate={dates.fromDate}
          toDate={dates.toDate}
          onChange={setDates}
          label="기간"
        />
      </PageToolbar>

      {/* 탭 바 */}
      <div className="tab-header">
        {TABS.map((tab) => (
          <button
            type="button"
            key={tab.key}
            className={`tab-btn ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => handleTabChange(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 그리드 영역 */}
      {activeTab === 'analysis' ? (
        /* Tab 1: 마스터 + 상세 (상하 분할) */
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid
              menuId={MENU_ID}
              gridId="dw_1"
              columns={COLS_ANALYSIS}
              data={data}
              loading={loading}
              emptyMessage="조회 버튼을 눌러 취소 분석 데이터를 조회하세요."
              excelName="취소분석"
              sheetName="취소분석"
              cancelField=""
              showFooter={true}
              onRowClick={handleRowClick}
            />
          </div>
          {selectedRow && (
            <div style={{ height: '35%', minHeight: 0, borderTop: '2px solid #ccc', overflow: 'hidden' }}>
              <DataGrid
                menuId={MENU_ID}
                gridId="dw_1_1"
                columns={COLS_ANALYSIS_DTL}
                data={dtlData}
                loading={false}
                emptyMessage="상단 행을 클릭하면 상세 상품이 표시됩니다."
                excelName="취소분석_상세"
                sheetName="상세"
                cancelField=""
              />
            </div>
          )}
        </div>
      ) : activeTab === 'receipt' ? (
        /* Tab 4: 취소 양식 (인쇄용) — DataGrid 대신 PrintReceipt */
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <PrintReceipt
            data={data}
            loading={loading}
            timeFilter={timeFilter}
            onTimeFilterChange={setTimeFilter}
            shopNm={data.length > 0 ? data[0].shop_nm : ''}
          />
        </div>
      ) : (
        /* Tab 2,3,5,6: 단일 그리드 */
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid
            key={activeTab}
            menuId={MENU_ID}
            gridId={`dw_${TABS.findIndex(t => t.key === activeTab) + 1}`}
            columns={currentCols}
            data={data}
            loading={loading}
            emptyMessage="조회 버튼을 눌러 데이터를 조회하세요."
            excelName={TABS.find(t => t.key === activeTab)?.label || '취소분석'}
            sheetName={TABS.find(t => t.key === activeTab)?.label || '데이터'}
            cancelField=""
            showFooter={showFooter}
          />
        </div>
      )}
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnCclTermAnalysis;