import React, { useState, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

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
 */

const MENU_ID = 'stt_bsn_mst';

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

  // ── 세금/봉사료 ──
  { key: 'sb_vos_amt',       label: '공급가액',      width: 100, type: 'num' },
  { key: 'sb_tax_amt',       label: '세액',          width: 90,  type: 'num' },
  { key: 'sb_svc_crg_amt',   label: '봉사료',        width: 80,  type: 'num' },
  { key: 'sb_tb_trv_per',    label: '회전율',        width: 70,  type: 'num' },

  // ── 결제 수단 ──
  { key: 'sb_rcb_amt',       label: '결제 금액',     width: 100, type: 'num' },
  { key: 'sb_cash_amt',      label: '현금',          width: 90,  type: 'num' },
  { key: 'sb_crt_amt',       label: '카드',          width: 90,  type: 'num' },
  { key: 'sb_vcr_amt',       label: '상품권',        width: 90,  type: 'num' },
  { key: 'sb_tick_amt',      label: '후불',          width: 90,  type: 'num' },
  { key: 'sb_pnt_amt',       label: '포인트',        width: 90,  type: 'num' },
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
  { key: 'cret_dt',          label: '개점 시간',     width: 140, align: 'center', format: dtFmt },
  { key: 'sb_dt',            label: '마감 시간',     width: 140, align: 'center', format: dtFmt },
  { key: 'sb_mod_yn',        label: '마감 후 수정',  width: 80,  align: 'center' },
  { key: 'sb_fm_cash_amt',   label: '개점 시재',     width: 90,  type: 'num', noSum: true },
  { key: 'sb_to_cash_amt',   label: '마감 시재',     width: 90,  type: 'num', noSum: true },
  { key: 'sb_fm_dt',         label: '첫 주문 시간',  width: 140, align: 'center', format: dtFmt },
  { key: 'sb_to_dt',         label: '최종 주문시간', width: 140, align: 'center', format: dtFmt },
];

const SttBsnMst = ({ user = {}, onClose }) => {
  const { apiFetch } = useAbort();
  /* ── 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user.h_id || '',
    s_id: user.s_id || '',
    b_id: user.b_id || '',
    shop_id: user.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.h_id) {
      showMsg('본사 정보가 없습니다.');
      return;
    }
    setLoading(true);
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
          cal_real_amt: calRealAmt,
          cal_bill_avg: ordCnt > 0 ? Math.round(calRealAmt / ordCnt) : 0,
        };
      });

      setData(enriched);
      if (enriched.length === 0) {
        showMsg('조회된 데이터가 없습니다.');
      }
    } catch (err) {
      console.error('조회 실패:', err);
      showMsg('데이터 조회 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  /* ── 툴바 버튼 ── */
  const handleButton = useCallback((action) => {
    if (action === 'search') {
      doSearch();
    } else if (action === 'close') {
      onClose?.();
    }
  }, [doSearch]);

  return (
    <div className="page-container"
      style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>

      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{
          new: false,      // 신규 없음 (조회 전용)
          search: true,
          delete: false,
          save: false,
          close: true,
        }}
        onButton={handleButton}
      >
        {/* 추가 조건: 기간 선택 */}
        <DateRangePicker
          fromDate={dates.fromDate}
          toDate={dates.toDate}
          onChange={setDates}
          label="기간"
        />
      </PageToolbar>

      {/* ★ 그리드 영역: 남은 높이 전부 사용 → 가상 스크롤 + 합계 고정 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={data}
          loading={loading}
          emptyMessage="조회 버튼을 눌러 마감 매출 데이터를 조회하세요."
          excelName="마감매출분석"
          sheetName="마감매출"
          cancelField="live_yn"
          showFooter={true}
        />
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnMst;