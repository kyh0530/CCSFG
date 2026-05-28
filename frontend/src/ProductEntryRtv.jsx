/**
 * 생산조회 리포트 (ProductEntryRtv.jsx) - 메뉴 m_product_entry_rtv
 *
 * 2탭 구성:
 *   Tab1 기간별 합산: 품목별 누적 (총수량/총금액/생산일수)
 *   Tab2 일자별 내역: 한 행 = 한 PRODUCT_ENTRY 행 (일자/매장/직원/품목/수량)
 *
 * 공통 필터: 상품명·상품ID·바코드·구분(전체/상품/제품)
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort } from './fetchUtils';
import { numFmt } from './formatUtils';

const MENU_ID = 'm_product_entry_rtv';

const dtFmt = (v) => v ? String(v).slice(0, 10) : '';
const dtTimeFmt = (v) => v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '';
const grayStyle = () => ({ color: '#999' });
const srcFmt = (v) => v === 'P' ? '제품' : '상품';
const srcStyle = (row) => row.src === 'P'
  ? { color: '#92400e', background: '#fef3c7', fontWeight: 600, textAlign: 'center', padding: '0 4px', borderRadius: 4 }
  : { color: '#1e40af', background: '#dbeafe', fontWeight: 600, textAlign: 'center', padding: '0 4px', borderRadius: 4 };

/* ── Tab1: 기간별 합산 ── */
const PERIOD_COLUMNS = [
  { key: 'src',         label: '구분',     width: 60,  align: 'center', format: srcFmt, cellStyle: srcStyle },
  { key: 'prd_id',      label: '품목 ID',  width: 100, align: 'center' },
  { key: 'prd_nm',      label: '품목명',   width: 240 },
  { key: 'gd_barcode',  label: '바코드',   width: 120, align: 'center', cellStyle: grayStyle },
  { key: 'unit_id',     label: '단위',    width: 60,  align: 'center' },
  { key: 'prd_uc',      label: '단가',    width: 90,  type: 'num', noSum: true },
  { key: 'prd_qty',     label: '총생산량', width: 100, type: 'num' },
  { key: 'prd_amt',     label: '총금액',   width: 120, type: 'num' },
  { key: 'prd_days',    label: '생산일수', width: 80,  type: 'num', noSum: true },
  { key: 'first_dt',    label: '최초일',   width: 100, align: 'center', format: dtFmt, cellStyle: grayStyle },
  { key: 'last_dt',     label: '최종일',   width: 100, align: 'center', format: dtFmt, cellStyle: grayStyle },
];

/* ── Tab2: 일자별 내역 ── */
const DAY_COLUMNS = [
  { key: 'prd_dt',      label: '생산일자', width: 100, align: 'center', format: dtFmt },
  { key: 'shop_id',     label: '매장',    width: 70,  align: 'center' },
  { key: 'suser_id',    label: '직원',    width: 80,  align: 'center', cellStyle: grayStyle },
  { key: 'src',         label: '구분',     width: 60,  align: 'center', format: srcFmt, cellStyle: srcStyle },
  { key: 'prd_id',      label: '품목 ID',  width: 100, align: 'center' },
  { key: 'prd_nm',      label: '품목명',   width: 220 },
  { key: 'gd_barcode',  label: '바코드',   width: 120, align: 'center', cellStyle: grayStyle },
  { key: 'unit_id',     label: '단위',    width: 60,  align: 'center' },
  { key: 'prd_uc',      label: '단가',    width: 90,  type: 'num', noSum: true },
  { key: 'prd_qty',     label: '생산량',   width: 90,  type: 'num' },
  { key: 'prd_amt',     label: '금액',     width: 110, type: 'num' },
  { key: 'memo',        label: '메모',     width: 200 },
  { key: 'cret_dt',     label: '등록일시', width: 140, align: 'center', format: dtTimeFmt, cellStyle: grayStyle },
];

const TAB_LIST = [
  { key: 'period', label: '기간별 합산' },
  { key: 'day',    label: '일자별 내역' },
];

const SRC_OPTIONS = [
  { value: 'ALL', label: '전체' },
  { value: 'G',   label: '상품(판매)' },
  { value: 'P',   label: '제품(반제품)' },
];

const tabStyle = (active) => ({
  padding: '6px 16px', cursor: 'pointer', fontWeight: active ? 700 : 400,
  fontSize: 13, background: 'transparent', border: 'none',
  borderBottom: `2px solid ${active ? '#1976d2' : 'transparent'}`,
  color: active ? '#1976d2' : '#555',
});

const ProductEntryRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [src, setSrc] = useState('ALL');
  const [gdNm, setGdNm] = useState('');
  const [gdId, setGdId] = useState('');
  const [gdBarcode, setGdBarcode] = useState('');

  const [activeTab, setActiveTab] = useState('period');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const [periodData, setPeriodData] = useState([]);
  const [dayData, setDayData] = useState([]);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!dates.fromDate || !dates.toDate) { showMsg('조회 기간을 선택하세요.', 'warning'); return; }

    const params = {
      h_id: filters.h_id, s_id: filters.s_id,
      shop_id: filters.shop_id || 'ALL',
      from_dt: dates.fromDate, to_dt: dates.toDate,
      src, gd_nm: gdNm.trim(), gd_id: gdId.trim(), gd_barcode: gdBarcode.trim(),
    };

    const endpoint = activeTab === 'period'
      ? '/api/product-entry-rtv/period'
      : '/api/product-entry-rtv/day';

    setLoading(true);
    try {
      const rows = await apiFetch(endpoint, params);
      if (!rows) return;
      if (activeTab === 'period') setPeriodData(rows || []);
      else                        setDayData(rows || []);
      setSearched(true);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, src, gdNm, gdId, gdBarcode, activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 탭 변경: 데이터 있으면 재조회 안 함, 없으면 조회 안내 ── */
  const handleTabChange = (tabKey) => {
    setActiveTab(tabKey);
    setSearched(false);
  };

  /* ── 엔터키 = 조회 ── */
  const onEnterSearch = (e) => { if (e.key === 'Enter') doSearch(); };

  /* ── 버튼 핸들러 ── */
  const handleButton = useCallback((action) => {
    switch (action) {
      case 'search': doSearch(); break;
      case 'close':  onClose?.(); break;
      default: break;
    }
  }, [doSearch, onClose]);

  const activeData = activeTab === 'period' ? periodData : dayData;
  const activeColumns = activeTab === 'period' ? PERIOD_COLUMNS : DAY_COLUMNS;
  const activeGridId = activeTab === 'period' ? 'dw_period' : 'dw_day';
  const excelName = activeTab === 'period' ? '생산조회_기간합산' : '생산조회_일자내역';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ search: true, close: true }}
          onButton={handleButton}
        >
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate}
            onChange={setDates} label="생산기간" />

          <span className="filter-label" style={{ marginLeft: 8 }}>구분</span>
          <div className="toolbar-radio-group">
            {SRC_OPTIONS.map(opt => (
              <label key={opt.value} style={{ display: 'flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
                <input type="radio" name="src" value={opt.value}
                  checked={src === opt.value}
                  onChange={() => setSrc(opt.value)} />
                <span style={{ fontSize: 12 }}>{opt.label}</span>
              </label>
            ))}
          </div>

          <span className="filter-label" style={{ marginLeft: 8 }}>상품명</span>
          <ClearableInput value={gdNm}
            onChange={e => setGdNm(e.target.value)} onClear={() => setGdNm('')}
            onKeyDown={onEnterSearch}
            placeholder="상품명 일부" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 110 }} />

          <span className="filter-label">ID</span>
          <ClearableInput value={gdId}
            onChange={e => setGdId(e.target.value)} onClear={() => setGdId('')}
            onKeyDown={onEnterSearch}
            placeholder="상품ID" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 90 }} />

          <span className="filter-label">바코드</span>
          <ClearableInput value={gdBarcode}
            onChange={e => setGdBarcode(e.target.value)} onClear={() => setGdBarcode('')}
            onKeyDown={onEnterSearch}
            placeholder="바코드" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 120 }} />
        </PageToolbar>
      </div>

      {/* 탭 헤더 */}
      <div style={{ display: 'flex', borderBottom: '1px solid #ddd', padding: '0 8px', background: '#fafafa' }}>
        {TAB_LIST.map(t => (
          <button type="button" key={t.key} style={tabStyle(activeTab === t.key)}
            onClick={() => handleTabChange(t.key)}>
            {t.label}
          </button>
        ))}
        <div style={{ marginLeft: 'auto', alignSelf: 'center', fontSize: 11, color: '#6b7280', paddingRight: 8 }}>
          {searched && (
            <>
              {activeData.length.toLocaleString()}건
              {activeTab === 'period' && periodData.length > 0 && (
                <>
                  {' · 합계 '}
                  <b style={{ color: '#1f2937' }}>{numFmt(periodData.reduce((s, r) => s + (r.prd_qty || 0), 0))}</b>
                  {' · 금액 '}
                  <b style={{ color: '#1f2937' }}>{numFmt(periodData.reduce((s, r) => s + (r.prd_amt || 0), 0))}원</b>
                </>
              )}
            </>
          )}
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId={activeGridId}
          columns={activeColumns}
          data={activeData}
          showFooter={true}
          excelName={excelName}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ProductEntryRtv;
