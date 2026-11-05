/**
 * BsnMstStbmr – 테이블 매출분석 (매출분석 > 테이블 매출분석)
 * PB 원본: w_bsn_mst_stbmr (ccBussiness.pbl) / 메뉴 m_bsn_mst_stbmr
 * API: backend/business/bsn_mst_stbmr_router.py (/api/bsn-mst-stbmr)
 *
 * 탭 (PB 탭4 '분기별 매출'은 PB 에서 숨김 → 전환 안 함)
 *   1) 테이블 분류      : d_bsn_mst_stbmr_rpt     — 매장·테이블 분류별 합계 (테이블 분류 사용 매장만)
 *   2) 테이블           : d_bsn_mst_stb_rpt       — 테이블별 합계, 결제 완료 건 (매장 1곳 필수)
 *   3) 일자별 분류 합계 : d_bsn_mst_stbmr_rpt_day — 탭1 을 판매 일자별로
 * 컬럼 순서·제목 = PB DataWindow 화면 배치 순서
 */
import React, { useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_bsn_mst_stbmr';
const dateFmt = (v) => (v ? String(v).slice(0, 10) : '');
const num = (key, label, width = 96) => ({ key, label, width, type: 'num' });

/* 금액 컬럼 — PB 세 DataWindow 공통 순서 (객수~PP카드) */
const AMT_COLS = [
  num('b_vst_cnt', '객수', 72), num('odr_cnt', '빌수', 72), num('odr_ccl_cnt', '취소수', 72),
  num('b_amt', '총 금액', 104), num('b_ccl_amt', '취소금액'), num('b_dst_amt', '주문할인'),
  num('b_gd_dst_amt', '상품할인'), num('b_real_amt', '매출금액', 104), num('b_trd_amt', '절사금액', 84),
  num('b_svc_crg_amt', '봉사료', 84), num('b_rcb_amt', '결제금액', 104), num('b_cash_amt', '현금'),
  num('b_crt_amt', '카드', 104), num('b_vcr_amt', '상품권'), num('b_tick_amt', '외상'), num('b_etc_amt', 'PP카드'),
];

const TABS = [
  { key: 'minor', label: '테이블 분류', api: '/api/bsn-mst-stbmr/minor', gridId: 'dw_1',
    cols: [{ key: 'shop_nm', label: '매장명', width: 150 }, { key: 'stbmr_id', label: '분류 ID', width: 84, align: 'center' },
           { key: 'stbmr_nm', label: '분류 명칭', width: 120 }, ...AMT_COLS] },
  { key: 'table', label: '테이블', api: '/api/bsn-mst-stbmr/table', gridId: 'dw_2', needShop: true,
    cols: [{ key: 'stb_nm', label: '테이블 명칭', width: 130 },
           ...AMT_COLS.map(c => (c.key === 'b_dst_amt' ? { ...c, label: '주문 할인' } : c)),   // PB 탭2 제목 그대로
           { key: 'stb_id', label: '테이블 ID', width: 84, align: 'center' }] },
  { key: 'day', label: '일자별 분류 합계', api: '/api/bsn-mst-stbmr/minor-day', gridId: 'dw_3',
    cols: [{ key: 'shop_nm', label: '매장명', width: 150 }, { key: 'bsn_dt', label: '판매 일자', width: 92, align: 'center', format: dateFmt },
           { key: 'stbmr_id', label: '분류 ID', width: 84, align: 'center' }, { key: 'stbmr_nm', label: '분류 명칭', width: 120 }, ...AMT_COLS] },
];

const BsnMstStbmr = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [tab, setTab] = useState('minor');
  const [data, setData] = useState({});          // 탭별 조회 결과 { minor: [...], ... }
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const cur = TABS.find(t => t.key === tab);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const single = filters.shop_id && filters.shop_id !== 'ALL' && !String(filters.shop_id).includes(',');
    if (cur.needShop && !single) { showMsg('테이블 탭은 매장을 하나 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const rows = await apiFetch(cur.api, {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!rows) return;
      setData(p => ({ ...p, [tab]: rows }));
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleButton = (k) => {
    if (k === 'search') doSearch();
    else if (k === 'close') onClose?.();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={handleButton}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
      </PageToolbar>

      <div className="tab-header">
        {TABS.map(t => (
          <button type="button" key={t.key} className={`tab-btn ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid key={tab} menuId={MENU_ID} gridId={cur.gridId} columns={cur.cols} data={data[tab] || []}
          showFooter cancelField="" excelName={`테이블매출분석_${cur.label}`} sheetName={cur.label}
          emptyMessage={data[tab] ? '조회 결과가 없습니다.' + (tab !== 'table' ? ' (테이블 분류를 사용하는 매장만 나옵니다)' : '')
                                  : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstStbmr;
