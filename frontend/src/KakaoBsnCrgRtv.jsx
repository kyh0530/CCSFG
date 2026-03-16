/**
 * KakaoBsnCrgRtv – 카카오페이 조회 (PB: w_kakao_pay_bsn_crg_rtv)
 *
 * 탭 구성:
 *   1. 매장별 합계 (shopSum) – d_kakao_pay_bsn_crg_shop_sum
 *   2. 세부내역    (detail)  – d_kakao_pay_bsn_crg
 */
import { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import './page-common.css';

const MENU_ID = 'm_kakao_pay_bsn_crg_rtv';

/* ── 날짜·시간 포맷 ── */
const dateFmt = (v) => {
  if (!v) return '';
  return String(v).slice(0, 10);
};
const datetimeFmt = (v) => {
  if (!v) return '';
  const s = String(v);
  if (s.length >= 19) return s.slice(0, 10) + ' ' + s.slice(11, 19);
  if (s.length >= 10) return s.slice(0, 10);
  return s;
};

/* ── bc_crg_pt 코드 → 표시명 ── */
const crgPtMap = { L: '승인', C: '취소' };
const crgPtFmt = (v) => crgPtMap[v] || v || '';

/* ── 탭1: 매장별 합계 컬럼 (d_kakao_pay_bsn_crg_shop_sum) ── */
const COLS_SHOP_SUM = [
  { key: 's_nm',           label: '브랜드명',           width: 120 },
  { key: 'shop_nm',        label: '매장명',             width: 140 },
  { key: 'bc_amt_kakao',   label: '카카오페이 금액',    width: 130, type: 'num' },
  { key: 'cnt_kakao',      label: '카카오페이 건수',    width: 100, type: 'num' },
  { key: 'bc_use_amt',     label: '카카오페이 승인 금액', width: 140, type: 'num' },
  { key: 'bc_use_cnt',     label: '카카오페이 승인 건수', width: 120, type: 'num' },
  { key: 'bc_cancel_amt',  label: '카카오페이 취소 금액', width: 140, type: 'num' },
  { key: 'bc_cancel_cnt',  label: '카카오페이 취소 건수', width: 120, type: 'num' },
];

/* ── 탭2: 세부내역 컬럼 (d_kakao_pay_bsn_crg) ── */
const COLS_DETAIL = [
  { key: 'shop_nm',    label: '매장명',     width: 140 },
  { key: 'bsn_dt',     label: '일자',       width: 100, align: 'center', format: dateFmt },
  { key: 'bsn_no',     label: '판매번호',   width: 80,  align: 'center' },
  { key: 'bc_amt',     label: '결제 금액',  width: 110, type: 'num' },
  { key: 'bc_apv_dt',  label: '승인 일시',  width: 150, align: 'center', format: datetimeFmt },
  { key: 'bc_card_nb', label: '카드 번호',  width: 200, align: 'center' },
  { key: 'bc_apv_nb',  label: '승인 번호',  width: 130, align: 'center' },
  { key: 'bc_crg_pt',  label: '충전 구분',  width: 80,  align: 'center', format: crgPtFmt },
  { key: 'bc_otd_id',  label: '외부대행사', width: 90,  align: 'center' },
  { key: 'bc_van_nm',  label: 'VAN명',      width: 90,  align: 'center' },
  { key: 'live_yn',    label: '취소',       width: 50,  align: 'center' },
];

/* ── 탭 정의 ── */
const TABS = [
  { key: 'shopSum', label: '매장별 합계', api: '/api/etcRtv/kakaoBsnCrg/shopSum', gridId: 'dw_1', columns: COLS_SHOP_SUM },
  { key: 'detail',  label: '세부내역',    api: '/api/etcRtv/kakaoBsnCrg/detail',  gridId: 'dw_2', columns: COLS_DETAIL },
];

/* ── 취소 행 빨간색 표시 ── */
const cancelRowClass = (row) => {
  if (row.bc_crg_pt && row.bc_crg_pt !== 'L') return 'cancel-row';
  return '';
};


const KakaoBsnCrgRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── state ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates]         = useState(getDefaultDates());
  const [activeTab, setActiveTab] = useState('shopSum');
  const [loading, setLoading]     = useState(false);
  const [searched, setSearched]   = useState(false);

  // 탭별 데이터 캐시
  const [dataMap, setDataMap] = useState({ shopSum: [], detail: [] });

  // 탭2 필터: 전체/승인/취소
  const [crgFilter, setCrgFilter] = useState('ALL');

  /* ── 현재 탭 정보 ── */
  const currentTab = TABS.find(t => t.key === activeTab) || TABS[0];

  /* ── 현재 탭 데이터 (필터 적용) ── */
  const currentData = useMemo(() => {
    let rows = dataMap[activeTab] || [];

    // 탭2: 충전구분 필터 (전체/승인L/취소C)
    if (activeTab === 'detail' && crgFilter !== 'ALL') {
      rows = rows.filter(r => r.bc_crg_pt === crgFilter);
    }

    return rows;
  }, [dataMap, activeTab, crgFilter]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        h_id: filters.h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      };
      const data = await apiFetch(currentTab.api, params);
      if (!data) return;

      setDataMap(prev => ({ ...prev, [activeTab]: data }));
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [activeTab, filters, dates, currentTab]);

  /* ── 버튼 핸들러 ── */
  const onButton = (action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  };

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
      </PageToolbar>

      {/* ── 탭 헤더 ── */}
      <div className="tab-header">
        {TABS.map(tab => (
          <button
            key={tab.key}
            className={`tab-btn ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── 탭2 전용: 필터 옵션 ── */}
      {activeTab === 'detail' && (
        <div style={{ padding: '6px 12px', borderBottom: '1px solid #e5e7eb', flexShrink: 0, display: 'flex', gap: 16, alignItems: 'center' }}>
          <div className="toolbar-radio-group">
            <span className="filter-label">구분:</span>
            {[['ALL', '전체'], ['L', '승인'], ['C', '취소']].map(([val, lbl]) => (
              <label key={val}>
                <input type="radio" name="crgFilter" value={val} checked={crgFilter === val} onChange={e => setCrgFilter(e.target.value)} />
                <span>{lbl}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* ── 그리드 영역 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          key={activeTab}
          menuId={MENU_ID}
          gridId={currentTab.gridId}
          columns={currentTab.columns}
          data={currentData}
          showFooter
          cancelField={activeTab === 'detail' ? 'live_yn' : undefined}
          rowClassName={activeTab === 'detail' ? cancelRowClass : undefined}
          excelName={`카카오페이_${currentTab.label}`}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default KakaoBsnCrgRtv;
