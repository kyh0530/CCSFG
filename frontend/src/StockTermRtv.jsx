import React, { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import { useAbort } from './fetchUtils';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';

/**
 * StockTermRtv – 기간별 재고 조회 (m_stock_term_rtv)
 */

const MENU_ID = 'm_stock_term_rtv';

const COLUMNS = [
  { key: 'gd_id',        label: '상품ID',      width: 80,  align: 'center' },
  { key: 'gd_nm',        label: '상품명',      width: 180, align: 'left' },
  { key: 'gd_barcode',   label: '바코드',      width: 100, align: 'center' },
  { key: 'unit_id',      label: '단위',        width: 50,  align: 'center' },
  { key: 'gd_uc',        label: '판매단가',    width: 80,  align: 'right', type: 'num', noSum: true },
  { key: 'stk_qty',      label: '실재고',      width: 65,  align: 'right', type: 'num' },
  { key: 'base_qty',     label: '기초수량',    width: 70,  align: 'right', type: 'num' },
  { key: 'prs_qty',      label: '구매수량',    width: 70,  align: 'right', type: 'num' },
  { key: 'pdt_qty',      label: '생산수량',    width: 70,  align: 'right', type: 'num' },
  { key: 'bsn_qty',      label: '출고수량',    width: 70,  align: 'right', type: 'num' },
  { key: 'stkae_qty',    label: '조정수량',    width: 70,  align: 'right', type: 'num' },
  { key: 'last_qty',     label: '기말수량',    width: 70,  align: 'right', type: 'num' },
  { key: 'goods_stk_dt', label: '재고변경일',  width: 135, align: 'center', dateFmt: 'YYYY-MM-DD HH:mm' },
];


const StockTermRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });

  const [dates, setDates] = useState(getDefaultDates());
  const [searchGdNm, setSearchGdNm] = useState('');
  const [searchBarcode, setSearchBarcode] = useState('');
  const [rawData, setRawData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  // 프론트 필터링 (상품ID/명, 바코드)
  const filteredData = useMemo(() => {
    let data = rawData;
    const gnm = searchGdNm.trim().toLowerCase();
    const bar = searchBarcode.trim().toLowerCase();
    if (gnm) data = data.filter(r => (r.gd_id || '').toLowerCase().includes(gnm) || (r.gd_nm || '').toLowerCase().includes(gnm));
    if (bar) data = data.filter(r => (r.gd_barcode || '').toLowerCase().includes(bar));
    return data;
  }, [rawData, searchGdNm, searchBarcode]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다. 재로그인하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (!dates.fromDate || !dates.toDate) { showMsg('기간을 선택하세요.', 'warning'); return; }

    setLoading(true);
    setSearched(true);
    try {
      const result = await apiFetch('/api/stock-term-rtv/list', {
        h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id,
        from_dt: dates.fromDate,
        to_dt: dates.toDate,
      });
      if (!result) return;
      const rows = result.data ?? result;
      setRawData(Array.isArray(rows) ? rows : []);
    } catch (e) {
      showMsg(`조회 오류: ${e.message}`, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user, apiFetch]);

  /* ── 버튼 핸들러 ── */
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

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="stock_term_rtv_grid"
          columns={COLUMNS}
          data={filteredData}
          showFooter={true}
          excelName="기간별재고"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default StockTermRtv;
