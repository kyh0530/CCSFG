/**
 * 상품권 조회 (기타관리)
 * PB 원본: w_bsn_voucher_rtv
 *
 * 3개 탭 (탭2 '매장별 회수 합계'는 PB에서 visible=false → 제외):
 *   1) 매장별 회수 내역      (dw_1 → d_bsn_mst_vcr_rtv)
 *   2) 매장별 발행 합계      (dw_3 → d_bsn_voucher_sum_rtv)
 *   3) 매장별 세부 발행 내역  (dw_4 → d_bsn_voucher_rtv)
 */
import { useState, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

const MENU_ID = 'BsnVoucherRtv';
const API_BASE = '/api/etcRtv/bsnVoucher';

/* ── 탭1: 매장별 회수 내역 컬럼 ── */
const COLS_TAB1 = [
  { key: 'shop_shop_nm',       label: '매장명',       width: 120 },
  { key: 'bsn_dt',             label: '일자',         width: 100, format: (v) => v ? v.substring(0, 10) : '' },
  { key: 'bsn_no',             label: '판매No',       width: 70,  align: 'right' },
  { key: 'stb_id',             label: '테이블 ID',    width: 80 },
  { key: 'b_crg_dt',           label: '결제 시간',    width: 140, format: (v) => v ? v.replace('T', ' ').substring(0, 19) : '' },
  { key: 'b_st',               label: '판매 구분',    width: 70,  align: 'center',
    format: (v) => ({ N: '정상', D: '취소', R: '반품', H: '이동' }[v] || v || '') },
  { key: 'b_amt',              label: '총 판매금액',  width: 100, type: 'num' },
  { key: 'b_real_amt',         label: '매출 금액',    width: 100, type: 'num' },
  { key: 'b_rcb_amt',          label: '총 결제 금액', width: 100, type: 'num' },
  { key: 'b_cash_amt',         label: '현금',         width: 90,  type: 'num' },
  { key: 'b_crt_amt',          label: '카드',         width: 90,  type: 'num' },
  { key: 'b_vcr_amt',          label: '상품권',       width: 90,  type: 'num' },
  { key: 'b_oln_amt',          label: '계좌 입금',    width: 90,  type: 'num' },
  { key: 'b_vst_cnt',          label: '객수',         width: 60,  type: 'num' },
  { key: 'live_yn',            label: '상태',         width: 50,  align: 'center' },
  { key: 'vcr_nm',             label: '상품권명',     width: 130 },
  { key: 'bsn_crg_bc_drt_nb',  label: '회수 번호',   width: 120 },
  { key: 'bsn_crg_bc_qty',     label: '수량',         width: 60,  type: 'num' },
  { key: 'bsn_crg_bc_uc',      label: '권종금액',     width: 100, align: 'right' },
];

/* ── 탭2: 매장별 발행 합계 컬럼 (VOUCHER_SERIAL 기반) ── */
const COLS_TAB3 = [
  { key: 'shop_shop_nm',    label: '매장명',     width: 140 },
  { key: 'vcr_id',          label: '상품권ID',   width: 80 },
  { key: 'voucher_vcr_nm',  label: '상품권 명칭', width: 140 },
  { key: 'voucher_vcr_amt', label: '권종금액',   width: 100, type: 'num', noSum: true },
  { key: 'vcrs_cnt',        label: '발행 건수',  width: 90,  type: 'num' },
  { key: 'used_cnt',        label: '회수 건수',  width: 90,  type: 'num' },
  { key: 'unused_cnt',      label: '미회수 건수', width: 90, type: 'num' },
];

/* ── 탭3: 매장별 세부 발행 내역 컬럼 (VOUCHER_SERIAL 기반) ── */
const COLS_TAB4 = [
  { key: 'shop_shop_nm',    label: '매장명',     width: 120 },
  { key: 'vcr_id',          label: '상품권ID',   width: 80 },
  { key: 'voucher_vcr_nm',  label: '상품권명',   width: 130 },
  { key: 'voucher_vcr_amt', label: '권종금액',   width: 100, type: 'num', noSum: true },
  { key: 'vcrs_no',         label: '시리얼번호', width: 160, align: 'center' },
  { key: 'vcrs_fm_dt',      label: '발행일자',   width: 100, format: (v) => v ? v.substring(0, 10) : '' },
  { key: 'vcrs_to_dt',      label: '유효만료일', width: 100, format: (v) => v ? v.substring(0, 10) : '' },
  { key: 'bsn_use_yn',      label: '회수여부',   width: 70,  align: 'center',
    format: (v) => ({ Y: '회수', C: '미회수' }[v] || v || '') },
  { key: 'bsn_use_dt',      label: '회수일시',   width: 140, format: (v) => v ? v.replace('T', ' ').substring(0, 19) : '' },
  { key: 'bsn_shop_id',     label: '회수매장ID', width: 90 },
  { key: 'bsn_dt',          label: '회수매출일', width: 100, format: (v) => v ? v.substring(0, 10) : '' },
  { key: 'bsn_no',          label: '회수매출No', width: 80,  type: 'num', noSum: true },
  { key: 'live_yn',         label: '사용',       width: 50,  align: 'center' },
  { key: 'memo',            label: '메모',       width: 150 },
  { key: 'vcr_fm_shop_id',  label: '발행매장ID', width: 90 },
  { key: 'cret_usrid',      label: '등록ID',     width: 80 },
  { key: 'cret_dt',         label: '등록일자',   width: 140, format: (v) => v ? v.replace('T', ' ').substring(0, 19) : '' },
  { key: 'mod_usrid',       label: '수정ID',     width: 80 },
  { key: 'mod_dt',          label: '수정일자',   width: 140, format: (v) => v ? v.replace('T', ' ').substring(0, 19) : '' },
];

const TAB_LIST = [
  { key: 'collect',  label: '매장별 회수 내역',     api: '/collectDetail', gridId: 'dw_1' },
  { key: 'issueSum', label: '매장별 발행 합계',     api: '/issueSum',      gridId: 'dw_3' },
  { key: 'issueDtl', label: '매장별 세부 발행 내역', api: '/issueDetail',  gridId: 'dw_4' },
];


const BsnVoucherRtv = ({ user, onClose }) => {
  /* ── state ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [activeTab, setActiveTab] = useState('collect');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* 탭별 데이터 */
  const [dataCollect, setDataCollect] = useState([]);
  const [dataIssueSum, setDataIssueSum] = useState([]);
  const [dataIssueDtl, setDataIssueDtl] = useState([]);

  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }

    const tab = TAB_LIST.find(t => t.key === activeTab);
    if (!tab) return;

    setLoading(true);
    setSearched(true);
    try {
      const data = await apiFetch(`${API_BASE}${tab.api}`, {
        h_id: filters.h_id,
        s_id: filters.s_id || '',
        shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      });
      if (!data) return;

      switch (activeTab) {
        case 'collect':  setDataCollect(data);  break;
        case 'issueSum': setDataIssueSum(data); break;
        case 'issueDtl': setDataIssueDtl(data); break;
        default: break;
      }
    } catch (e) {
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, activeTab, apiFetch]);

  /* ── 버튼 핸들러 ── */
  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  /* ── 탭 변경 ── */
  const handleTabChange = useCallback((tabKey) => {
    setActiveTab(tabKey);
    setSearched(false);
  }, []);

  /* ── 현재 탭 데이터/컬럼 ── */
  const getCurrentData = () => {
    switch (activeTab) {
      case 'collect':  return dataCollect;
      case 'issueSum': return dataIssueSum;
      case 'issueDtl': return dataIssueDtl;
      default: return [];
    }
  };

  const getCurrentColumns = () => {
    switch (activeTab) {
      case 'collect':  return COLS_TAB1;
      case 'issueSum': return COLS_TAB3;
      case 'issueDtl': return COLS_TAB4;
      default: return [];
    }
  };

  const getGridId = () => TAB_LIST.find(t => t.key === activeTab)?.gridId || 'dw_1';

  /* ── 탭 스타일 ── */
  const tabStyle = (isActive) => ({
    padding: '8px 16px',
    cursor: 'pointer',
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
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
      </PageToolbar>

      {/* ── 탭 바 ── */}
      <div style={{ display: 'flex', borderBottom: '1px solid #e0e0e0', background: '#fafafa', paddingLeft: 8 }}>
        {TAB_LIST.map(t => (
          <button key={t.key} style={tabStyle(activeTab === t.key)} onClick={() => handleTabChange(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── 그리드 영역 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId={getGridId()}
          columns={getCurrentColumns()}
          data={getCurrentData()}
          showFooter
          excelName={`상품권_${TAB_LIST.find(t => t.key === activeTab)?.label || ''}`}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnVoucherRtv;
