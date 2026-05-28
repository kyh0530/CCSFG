import React, { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import { useAbort } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import './page-common.css';

/**
 * PrsSorderRtv – 매장 입고 조회 (m_prs_sorder_rtv)
 * Tab1: 일자별 세부조회
 * Tab2: 상품별 합산조회
 */

const MENU_ID = 'm_prs_sorder_rtv';

const DETAIL_COLUMNS = [
  { key: 'shop_nm',  label: '매장명',    width: 100, align: 'left' },
  { key: 'so_dt',    label: '입고일',    width: 90,  align: 'center', dateFmt: 'YYYY-MM-DD' },
  { key: 'so_no',    label: 'No',        width: 40,  align: 'center', type: 'num', noSum: true },
  { key: 'gd_id',    label: '상품ID',    width: 80,  align: 'center' },
  { key: 'gd_nm',    label: '상품명',    width: 180, align: 'left' },
  { key: 'gd_barcode', label: '바코드',  width: 100, align: 'center' },
  { key: 'unit_id',  label: '단위',      width: 50,  align: 'center' },
  { key: 'sog_qty',  label: '수량',      width: 65,  align: 'right', type: 'num' },
  { key: 'sog_uc',   label: '단가',      width: 80,  align: 'right', type: 'num', noSum: true },
  { key: 'sog_amt',  label: '금액',      width: 90,  align: 'right', type: 'num' },
  { key: 'apl_dt',   label: '적용일시',  width: 135, align: 'center', dateFmt: 'YYYY-MM-DD HH:mm' },
  { key: 'so_st',    label: '상태',      width: 55,  align: 'center' },
];

const SUMMARY_COLUMNS = [
  { key: 'shop_nm',  label: '매장명',    width: 100, align: 'left' },
  { key: 'gd_id',    label: '상품ID',    width: 80,  align: 'center' },
  { key: 'gd_nm',    label: '상품명',    width: 200, align: 'left' },
  { key: 'gd_barcode', label: '바코드',  width: 100, align: 'center' },
  { key: 'unit_id',  label: '단위',      width: 50,  align: 'center' },
  { key: 'sog_qty',  label: '수량합계',  width: 80,  align: 'right', type: 'num' },
  { key: 'avg_uc',   label: '평균단가',  width: 90,  align: 'right', type: 'num', noSum: true },
  { key: 'sog_amt',  label: '금액합계',  width: 100, align: 'right', type: 'num' },
  { key: 'dt_cnt',   label: '입고일수',  width: 70,  align: 'right', type: 'num' },
];


const PrsSorderRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [activeTab, setActiveTab] = useState('detail');
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });

  const [dates, setDates] = useState(getDefaultDates());
  const [searchGdNm, setSearchGdNm] = useState('');
  const [searchBarcode, setSearchBarcode] = useState('');
  const [detailRaw, setDetailRaw] = useState([]);
  const [summaryRaw, setSummaryRaw] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다. 재로그인하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!dates.fromDate || !dates.toDate) { showMsg('기간을 선택하세요.', 'warning'); return; }

    setLoading(true);
    setSearched(true);
    try {
      const endpoint = activeTab === 'detail' ? '/api/prs-sorder-rtv/list' : '/api/prs-sorder-rtv/summary';
      const result = await apiFetch(endpoint, {
        h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id || 'ALL',
        from_dt: dates.fromDate,
        to_dt: dates.toDate,
      });
      if (!result) return;
      const rows = result.data ?? result;
      const arr = Array.isArray(rows) ? rows : [];
      if (activeTab === 'detail') setDetailRaw(arr);
      else setSummaryRaw(arr);
    } catch (e) {
      showMsg(`조회 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, activeTab, user, apiFetch]);

  // 프론트 필터링
  const applyFilter = (data) => {
    let d = data;
    const gnm = searchGdNm.trim().toLowerCase();
    const bar = searchBarcode.trim().toLowerCase();
    if (gnm) d = d.filter(r => (r.gd_id || '').toLowerCase().includes(gnm) || (r.gd_nm || '').toLowerCase().includes(gnm));
    if (bar) d = d.filter(r => (r.gd_barcode || '').toLowerCase().includes(bar));
    return d;
  };
  const detailData = useMemo(() => applyFilter(detailRaw), [detailRaw, searchGdNm, searchBarcode]);
  const summaryData = useMemo(() => applyFilter(summaryRaw), [summaryRaw, searchGdNm, searchBarcode]);

  const handleButton = useCallback((action) => {
    switch (action) {
      case 'search': doSearch(); break;
      case 'close': onClose?.(); break;
      default: break;
    }
  }, [doSearch, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={handleButton}
        >
          <span className="filter-label">상품</span>
          <ClearableInput value={searchGdNm}
            onChange={e => setSearchGdNm(e.target.value)} onClear={() => setSearchGdNm('')}
            placeholder="상품ID/상품명" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 140 }} />
          <span className="filter-label">바코드</span>
          <ClearableInput value={searchBarcode}
            onChange={e => setSearchBarcode(e.target.value)} onClear={() => setSearchBarcode('')}
            placeholder="바코드" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 100 }} />
          <DateRangePicker
            fromDate={dates.fromDate}
            toDate={dates.toDate}
            onChange={setDates}
            label="기간"
          />
        </PageToolbar>
      </div>

      {/* 탭 헤더 */}
      <div className="tab-header">
        {[
          { key: 'detail', label: '일자별 세부조회' },
          { key: 'summary', label: '상품별 합산조회' },
        ].map(tab => (
          <button type="button" key={tab.key}
            className={`tab-btn ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.key)}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* 그리드 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
        {activeTab === 'detail' ? (
          <DataGrid
            menuId={MENU_ID}
            gridId="prs_sorder_detail_grid"
            columns={DETAIL_COLUMNS}
            data={detailData}
            showFooter={true}
            excelName="매장입고_세부"
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          />
        ) : (
          <DataGrid
            menuId={MENU_ID}
            gridId="prs_sorder_summary_grid"
            columns={SUMMARY_COLUMNS}
            data={summaryData}
            showFooter={true}
            excelName="매장입고_합산"
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          />
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default PrsSorderRtv;
