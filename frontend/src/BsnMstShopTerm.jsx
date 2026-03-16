/**
 * BsnMstShopTerm.jsx – 본사 기간매출 조회
 *
 * PB 원본: w_bsn_mst_shop_term (매장별 분석_H)
 * 탭 구성:
 *   1) 매장별 매출(기간)      – d_bsn_mst_shop_term
 *   2) 본사 매출[브랜드]      – d_bsn_mst_s_term
 *   3) 매장별 매출(일)        – d_bsn_mst_shop  (em_to 숨김, 단일날짜)
 *   4) 일별 합산 매출[브랜드]  – d_bsn_mst_sum_term (매장메모 검색)
 *
 * tabpage3(매장별 시간대 매출)은 제거
 */

import { useState, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { numFmt } from './formatUtils';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_bsn_mst_shop_term';

/* ─── 날짜 포맷 유틸 ─── */
const dateFmt = (v) => {
  if (!v) return '';
  return String(v).substring(0, 10);
};

/* ─── 탭1: 매장별 매출(기간) 컬럼 ─── */
const COLS_TAB1 = [
  { key: 's_nm',            label: '본사',       width: 100 },
  { key: 'shop_nm',         label: '매장명',     width: 120 },
  { key: 'day_cnt',         label: '판매일',     width:  70, type: 'num' },
  { key: 'day_min',         label: '최초판매일', width: 100, align: 'center', format: dateFmt },
  { key: 'day_max',         label: '최종판매일', width: 100, align: 'center', format: dateFmt },
  { key: 'sb_amt',          label: '총금액',     width: 110, type: 'num' },
  { key: 'sb_rtn_amt',      label: '반품금액',   width: 100, type: 'num' },
  { key: 'sb_ccl_amt',      label: '취소금액',   width: 100, type: 'num' },
  { key: 'sb_gd_dst_amt',   label: '상품할인',   width: 100, type: 'num' },
  { key: 'sb_dst_amt',      label: '주문할인',   width: 100, type: 'num' },
  { key: 'cal_real_amt',    label: '매출금액',   width: 120, type: 'num', highlight: true },
  { key: 'sb_vos_amt',      label: '공급가액',   width: 110, type: 'num' },
  { key: 'sb_tax_amt',      label: '부가세액',   width: 100, type: 'num' },
  { key: 'sb_taxf_amt',     label: '면세금액',   width: 100, type: 'num' },
  { key: 'sb_trd_amt',      label: '절사금액',   width:  90, type: 'num' },
  { key: 'sb_svc_crg_amt',  label: '봉사료',     width: 100, type: 'num' },
  { key: 'sb_rcb_amt',      label: '결제금액',   width: 120, type: 'num' },
  { key: 'sb_cash_amt',     label: '현금결제',   width: 110, type: 'num' },
  { key: 'sb_crt_amt',      label: '카드결제',   width: 110, type: 'num' },
  { key: 'sbc_real_amt',    label: 'POS 승인금액', width: 120, type: 'num' },
  { key: 'sb_cash_rct_amt', label: '현금영수금액', width: 120, type: 'num' },
  { key: 'sb_vcr_amt',      label: '상품권',     width: 100, type: 'num' },
  { key: 'sb_tick_amt',     label: '미수/선수',  width: 100, type: 'num' },
  { key: 'sb_mlt_amt',      label: '식권',       width: 100, type: 'num' },
  { key: 'sb_etc_amt',      label: '선불카드',   width: 100, type: 'num' },
  { key: 'sb_oln_amt',      label: '온라인',     width:  90, type: 'num' },
  { key: 'sb_pnt_amt',      label: '기타 페이',  width: 100, type: 'num' },
  { key: 'sb_cs_pnt_amt',   label: '고객포인트', width: 100, type: 'num' },
  { key: 'sb_vcr_in_amt',   label: '상품권 판매', width: 110, type: 'num' },
  { key: 'sb_tick_in_amt',  label: '미수/선수금 입금', width: 120, type: 'num' },
  { key: 'sb_etc_in_amt',   label: 'PP카드 판매', width: 110, type: 'num' },
  { key: 'sb_env_amt',      label: '환경분담금', width: 100, type: 'num' },
  { key: 'sb_tb_trv_per',   label: '회전율',     width:  90, type: 'num' },
  { key: 'sb_ccl_cnt',      label: '취소횟수',   width:  80, type: 'num' },
  { key: 'sb_rtn_cnt',      label: '반품횟수',   width:  80, type: 'num' },
  { key: 'sb_ord_cnt',      label: '주문총수',   width:  80, type: 'num' },
  { key: 'sb_shop_cnt',     label: '매장주문',   width:  80, type: 'num' },
  { key: 'sb_pkg_cnt',      label: '포장수',     width:  80, type: 'num' },
  { key: 'sb_dlr_cnt',      label: '배달수',     width:  80, type: 'num' },
  { key: 'sb_cash_rct_cnt', label: '현금영수증수', width: 100, type: 'num' },
  { key: 'sb_to_cash_amt',  label: '마감 현금 시재', width: 120, type: 'num' },
  { key: 'sbm_h_id',        label: '본사 ID',    width:  80, align: 'center', visible: false },
  { key: 'sbm_s_id',        label: '브랜드ID',   width:  80, align: 'center', visible: false },
  { key: 'sbm_shop_id',     label: '매장ID',     width:  80, align: 'center', visible: false },
  { key: 'shop_memo',       label: '매장정보',   width: 130 },
];

/* ─── 탭2: 본사 매출[브랜드] 컬럼 ─── */
const COLS_TAB2 = [
  { key: 's_nm',            label: '본사',       width: 120 },
  { key: 's_id',            label: '브랜드ID',   width:  80, align: 'center' },
  { key: 'day_cnt',         label: '판매일',     width:  70, type: 'num' },
  { key: 'shop_cnt',        label: '매장수',     width:  70, type: 'num' },
  { key: 'day_min',         label: '최초판매일', width: 100, align: 'center', format: dateFmt },
  { key: 'day_max',         label: '최종판매일', width: 100, align: 'center', format: dateFmt },
  { key: 'sb_amt',          label: '총금액',     width: 120, type: 'num' },
  { key: 'sb_rtn_amt',      label: '반품금액',   width: 100, type: 'num' },
  { key: 'sb_ccl_amt',      label: '취소금액',   width: 100, type: 'num' },
  { key: 'sb_gd_dst_amt',   label: '상품할인',   width: 100, type: 'num' },
  { key: 'sb_dst_amt',      label: '주문할인',   width: 100, type: 'num' },
  { key: 'cal_real_amt',    label: '매출금액',   width: 120, type: 'num', highlight: true },
  { key: 'sb_vos_amt',      label: '공급가액',   width: 110, type: 'num' },
  { key: 'sb_tax_amt',      label: '부가세액',   width: 100, type: 'num' },
  { key: 'sb_taxf_amt',     label: '면세금액',   width: 100, type: 'num' },
  { key: 'sb_trd_amt',      label: '절사금액',   width:  90, type: 'num' },
  { key: 'sb_env_amt',      label: '환경분담금', width: 100, type: 'num' },
  { key: 'sb_svc_crg_amt',  label: '봉사료',     width: 100, type: 'num' },
  { key: 'sb_rcb_amt',      label: '결제금액',   width: 120, type: 'num' },
  { key: 'sb_cash_amt',     label: '현금결제',   width: 110, type: 'num' },
  { key: 'sb_crt_amt',      label: '카드결제',   width: 110, type: 'num' },
  { key: 'sb_vcr_amt',      label: '상품권',     width: 100, type: 'num' },
  { key: 'sb_tick_amt',     label: '미수/선수',  width: 100, type: 'num' },
  { key: 'sb_pnt_amt',      label: '기타 페이',  width: 100, type: 'num' },
  { key: 'sb_cs_pnt_amt',   label: '고객포인트', width: 100, type: 'num' },
  { key: 'sb_oln_amt',      label: '온라인',     width:  90, type: 'num' },
  { key: 'sb_tb_trv_per',   label: '회전율',     width:  90, type: 'num' },
  { key: 'sb_ccl_cnt',      label: '취소횟수',   width:  80, type: 'num' },
  { key: 'sb_rtn_cnt',      label: '반품횟수',   width:  80, type: 'num' },
  { key: 'sb_ord_cnt',      label: '주문총수',   width:  80, type: 'num' },
  { key: 'sb_shop_cnt',     label: '매장주문',   width:  80, type: 'num' },
  { key: 'sb_pkg_cnt',      label: '포장수',     width:  80, type: 'num' },
  { key: 'sb_dlr_cnt',      label: '배달수',     width:  80, type: 'num' },
  { key: 'sb_cash_rct_cnt', label: '현금영수증수', width: 100, type: 'num' },
  { key: 'sb_cash_rct_amt', label: '현금영수금액', width: 120, type: 'num' },
];

/* ─── 탭3: 매장별 매출(일) 컬럼 ─── */
const COLS_TAB3 = [
  { key: 's_nm',            label: '본사',       width: 100 },
  { key: 'shop_nm',         label: '매장명',     width: 120 },
  { key: 'sb_amt',          label: '총금액',     width: 110, type: 'num' },
  { key: 'sb_rtn_amt',      label: '반품금액',   width: 100, type: 'num' },
  { key: 'sb_ccl_amt',      label: '취소금액',   width: 100, type: 'num' },
  { key: 'sb_gd_dst_amt',   label: '상품할인',   width: 100, type: 'num' },
  { key: 'sb_dst_amt',      label: '주문할인',   width: 100, type: 'num' },
  { key: 'cal_real_amt',    label: '매출금액',   width: 120, type: 'num', highlight: true },
  { key: 'sb_vos_amt',      label: '공급가액',   width: 110, type: 'num' },
  { key: 'sb_tax_amt',      label: '부가세액',   width: 100, type: 'num' },
  { key: 'sb_taxf_amt',     label: '면세금액',   width: 100, type: 'num' },
  { key: 'sb_trd_amt',      label: '절사금액',   width:  90, type: 'num' },
  { key: 'sb_svc_crg_amt',  label: '봉사료',     width: 100, type: 'num' },
  { key: 'sb_rcb_amt',      label: '결제금액',   width: 120, type: 'num' },
  { key: 'sb_cash_amt',     label: '현금결제',   width: 110, type: 'num' },
  { key: 'sb_crt_amt',      label: '카드결제',   width: 110, type: 'num' },
  { key: 'sbc_real_amt',    label: 'POS 승인금액', width: 120, type: 'num' },
  { key: 'sb_cash_rct_amt', label: '현금영수금액', width: 120, type: 'num' },
  { key: 'sb_vcr_amt',      label: '상품권',     width: 100, type: 'num' },
  { key: 'sb_tick_amt',     label: '미수/선수',  width: 100, type: 'num' },
  { key: 'sb_mlt_amt',      label: '식권',       width: 100, type: 'num' },
  { key: 'sb_etc_amt',      label: '선불카드',   width: 100, type: 'num' },
  { key: 'sb_oln_amt',      label: '온라인',     width:  90, type: 'num' },
  { key: 'sb_pnt_amt',      label: '기타 페이',  width: 100, type: 'num' },
  { key: 'sb_cs_pnt_amt',   label: '고객포인트', width: 100, type: 'num' },
  { key: 'sb_vcr_in_amt',   label: '상품권 판매', width: 110, type: 'num' },
  { key: 'sb_tick_in_amt',  label: '미수/선수금 입금', width: 120, type: 'num' },
  { key: 'sb_etc_in_amt',   label: 'PP카드 판매', width: 110, type: 'num' },
  { key: 'sb_env_amt',      label: '환경분담금', width: 100, type: 'num' },
  { key: 'sb_tb_trv_per',   label: '회전율',     width:  90, type: 'num' },
  { key: 'sb_ccl_cnt',      label: '취소횟수',   width:  80, type: 'num' },
  { key: 'sb_rtn_cnt',      label: '반품횟수',   width:  80, type: 'num' },
  { key: 'sb_ord_cnt',      label: '주문총수',   width:  80, type: 'num' },
  { key: 'sb_shop_cnt',     label: '매장주문',   width:  80, type: 'num' },
  { key: 'sb_pkg_cnt',      label: '포장수',     width:  80, type: 'num' },
  { key: 'sb_dlr_cnt',      label: '배달수',     width:  80, type: 'num' },
  { key: 'sb_cash_rct_cnt', label: '현금영수증수', width: 100, type: 'num' },
  { key: 'sb_to_cash_amt',  label: '마감 현금 시재', width: 120, type: 'num' },
  { key: 'shop_memo',       label: '매장정보',   width: 130 },
  { key: 'info',            label: '비고',       width: 130 },
];

/* ─── 탭4: 일별 합산 매출[브랜드] 컬럼 ─── */
const COLS_TAB4 = [
  { key: 'bsn_dt',          label: '영업일',     width: 100, align: 'center', format: dateFmt },
  { key: 'sb_amt',          label: '총금액',     width: 110, type: 'num' },
  { key: 'sb_rtn_amt',      label: '반품금액',   width: 100, type: 'num' },
  { key: 'sb_ccl_amt',      label: '취소금액',   width: 100, type: 'num' },
  { key: 'sb_gd_dst_amt',   label: '상품할인',   width: 100, type: 'num' },
  { key: 'sb_dst_amt',      label: '주문할인',   width: 100, type: 'num' },
  { key: 'cal_real_amt',    label: '매출금액',   width: 120, type: 'num', highlight: true },
  { key: 'sb_vos_amt',      label: '공급가액',   width: 110, type: 'num' },
  { key: 'sb_tax_amt',      label: '부가세액',   width: 100, type: 'num' },
  { key: 'sb_taxf_amt',     label: '면세금액',   width: 100, type: 'num' },
  { key: 'sb_trd_amt',      label: '절사금액',   width:  90, type: 'num' },
  { key: 'sb_svc_crg_amt',  label: '봉사료',     width: 100, type: 'num' },
  { key: 'sb_rcb_amt',      label: '결제금액',   width: 120, type: 'num' },
  { key: 'sb_cash_amt',     label: '현금결제',   width: 110, type: 'num' },
  { key: 'sb_crt_amt',      label: '카드결제',   width: 110, type: 'num' },
  { key: 'sbc_real_amt',    label: 'POS 승인금액', width: 120, type: 'num' },
  { key: 'sb_cash_rct_amt', label: '현금영수금액', width: 120, type: 'num' },
  { key: 'sb_vcr_amt',      label: '상품권',     width: 100, type: 'num' },
  { key: 'sb_tick_amt',     label: '미수/선수',  width: 100, type: 'num' },
  { key: 'sb_mlt_amt',      label: '식권',       width: 100, type: 'num' },
  { key: 'sb_etc_amt',      label: '선불카드',   width: 100, type: 'num' },
  { key: 'sb_oln_amt',      label: '온라인',     width:  90, type: 'num' },
  { key: 'sb_pnt_amt',      label: '기타 페이',  width: 100, type: 'num' },
  { key: 'sb_cs_pnt_amt',   label: '고객포인트', width: 100, type: 'num' },
  { key: 'sb_vcr_in_amt',   label: '상품권 판매', width: 110, type: 'num' },
  { key: 'sb_tick_in_amt',  label: '미수/선수금 입금', width: 120, type: 'num' },
  { key: 'sb_etc_in_amt',   label: 'PP카드 판매', width: 110, type: 'num' },
  { key: 'sb_env_amt',      label: '환경분담금', width: 100, type: 'num' },
  { key: 'sb_tb_trv_per',   label: '회전율',     width:  90, type: 'num' },
  { key: 'sb_ccl_cnt',      label: '취소횟수',   width:  80, type: 'num' },
  { key: 'sb_rtn_cnt',      label: '반품횟수',   width:  80, type: 'num' },
  { key: 'sb_ord_cnt',      label: '주문총수',   width:  80, type: 'num' },
  { key: 'sb_shop_cnt',     label: '매장주문',   width:  80, type: 'num' },
  { key: 'sb_pkg_cnt',      label: '포장수',     width:  80, type: 'num' },
  { key: 'sb_dlr_cnt',      label: '배달수',     width:  80, type: 'num' },
  { key: 'sb_cash_rct_cnt', label: '현금영수증수', width: 100, type: 'num' },
  { key: 'sb_to_cash_amt',  label: '마감 현금 시재', width: 120, type: 'num' },
];

/* ─── 탭 정의 ─── */
const TABS = [
  { key: 'shop_term',  label: '매장별 매출(기간)',     gridId: 'dw_1' },
  { key: 'brand_term', label: '본사 매출[브랜드]',     gridId: 'dw_2' },
  { key: 'shop_daily', label: '매장별 매출(일)',       gridId: 'dw_4' },
  { key: 'daily_sum',  label: '일별 합산 매출[브랜드]', gridId: 'dw_5' },
];

/* ─── 계산 필드 추가 (매출금액 = sb_real_amt - sb_dst_amt) ─── */
const addCalcFields = (rows) =>
  rows.map((r) => ({
    ...r,
    cal_real_amt: (Number(r.sb_real_amt) || 0) - (Number(r.sb_dst_amt) || 0),
  }));

/* ====================================================================
   메인 컴포넌트
   ==================================================================== */
const BsnMstShopTerm = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── state ── */
  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates]   = useState(getDefaultDates());
  const [activeTab, setActiveTab] = useState(0);
  const [loading, setLoading]     = useState(false);

  // 각 탭별 데이터
  const [data1, setData1] = useState([]);
  const [data2, setData2] = useState([]);
  const [data3, setData3] = useState([]);
  const [data4, setData4] = useState([]);

  // 각 탭별 searched
  const [searched1, setSearched1] = useState(false);
  const [searched2, setSearched2] = useState(false);
  const [searched3, setSearched3] = useState(false);
  const [searched4, setSearched4] = useState(false);

  // 탭4 매장검색어
  const [shopSearch, setShopSearch] = useState('');

  /* ── 조회 ── */
  const doSearch = async () => {
    setLoading(true);
    try {
      const base = {
        h_id:  filters.h_id,
        s_id:  filters.s_id,
        b_id:  filters.b_id,
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      };

      switch (activeTab) {
        case 0: { // 매장별 매출(기간)
          setSearched1(true);
          const json = await apiFetch('/api/bsn-mst-shop-term/shop-term', { ...base, shop_id: filters.shop_id });
          if (!json) return;
          setData1(addCalcFields(json));
          break;
        }
        case 1: { // 본사 매출[브랜드]
          setSearched2(true);
          const json = await apiFetch('/api/bsn-mst-shop-term/brand-term', base);
          if (!json) return;
          setData2(addCalcFields(json));
          break;
        }
        case 2: { // 매장별 매출(일)  — fm_dt만 사용
          setSearched3(true);
          const json = await apiFetch('/api/bsn-mst-shop-term/shop-daily', {
            h_id:  filters.h_id,
            s_id:  filters.s_id,
            fm_dt: dates.fromDate,
          });
          if (!json) return;
          setData3(addCalcFields(json));
          break;
        }
        case 3: { // 일별 합산 매출[브랜드]
          setSearched4(true);
          const memo = shopSearch.trim() ? `%${shopSearch.trim()}%` : '%%';
          const json = await apiFetch('/api/bsn-mst-shop-term/daily-sum', { ...base, memo });
          if (!json) return;
          setData4(addCalcFields(json));
          break;
        }
        default:
          break;
      }
    } catch (e) {
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  /* ── 버튼 핸들러 ── */
  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
      // 탭2, 탭3, 탭4는 본사만 필수 (브랜드·매장 선택 없이도 조회 가능)
      // 탭1은 매장 'ALL' 허용 (전체 매장 합산 가능)
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, dates, activeTab, shopSearch]);

  /* ── 탭 전환 ── */
  const handleTabChange = (idx) => {
    setActiveTab(idx);
  };

  /* ── 현재 탭 데이터/컬럼/searched ── */
  const tabConfig = [
    { data: data1, cols: COLS_TAB1, searched: searched1 },
    { data: data2, cols: COLS_TAB2, searched: searched2 },
    { data: data3, cols: COLS_TAB3, searched: searched3 },
    { data: data4, cols: COLS_TAB4, searched: searched4 },
  ];
  const cur = tabConfig[activeTab];

  /* ── 탭3(매장별 매출 일)은 to_dt 숨김 ─── */
  const showToDate = activeTab !== 2;

  /* ── 매장검색 제거 ─── */

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh',
                  overflow: 'hidden', position: 'relative' }}>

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
          hideToDate={activeTab === 2}
        />
      </PageToolbar>

      {/* ── 탭 바 ── */}
      <div style={{ display: 'flex', borderBottom: '2px solid #e0e0e0',
                    background: '#fafafa', padding: '0 8px', flexShrink: 0 }}>
        {TABS.map((tab, idx) => (
          <div
            key={tab.key}
            onClick={() => handleTabChange(idx)}
            style={{
              padding: '8px 16px',
              fontSize: 12.5,
              fontWeight: activeTab === idx ? 700 : 400,
              color: activeTab === idx ? '#1976d2' : '#555',
              borderBottom: activeTab === idx ? '2px solid #1976d2' : '2px solid transparent',
              cursor: 'pointer',
              marginBottom: -2,
              whiteSpace: 'nowrap',
              transition: 'color 0.15s',
            }}
          >
            {tab.label}
          </div>
        ))}
      </div>

      {/* ── 그리드 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId={TABS[activeTab].gridId}
          columns={cur.cols}
          data={cur.data}
          showFooter
          excelName={TABS[activeTab].label}
          emptyMessage={cur.searched
            ? '조회 결과가 없습니다.'
            : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstShopTerm;
