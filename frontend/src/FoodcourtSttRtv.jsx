/**
 * FoodcourtSttRtv – 푸드코트마감 조회 (PB: w_foodcourt_stt_rtv)
 *
 * 탭1: 결산 현황 (크로스탭) - d_foodcourt_gdmj_day_stt_rtv
 *   행: 영업일자(bsn_dt), 열: 대분류명(gdmj_nm), 값: 실매출(bg_real_amt)
 *
 * SRW 분석:
 *  - s_id 필수 (브랜드 선택 필수)
 *  - 날짜 초기값: 당월 1일 ~ 당월 말일
 *  - 탭2~4는 PB에서 비활성(hidden) → 미구현
 */
import { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import './page-common.css';

const MENU_ID = 'm_foodcourt_stt_rtv';

/* ── 날짜 초기값: 당월 1일 ~ 오늘 ── */
const getMonthDates = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return {
    fromDate: `${y}-${m}-01`,
    toDate: now.toISOString().slice(0, 10),
  };
};

/* ── 날짜 포맷 (tm 컬럼용) ── */
const dateFmt = (v) => {
  if (!v) return '';
  return String(v).slice(0, 10);
};

/* ── 기본 컬럼 (조회 전) ── */
const DEFAULT_COLUMNS = [
  { key: 'tm', label: '영업일자', width: 110, align: 'center', format: dateFmt },
];


const FoodcourtSttRtv = ({ user, onClose }) => {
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
  const [dates, setDates]       = useState(getMonthDates());
  const [loading, setLoading]   = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData]         = useState([]);
  const [columns, setColumns]   = useState(DEFAULT_COLUMNS);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) {
      showMsg('브랜드를 선택하세요.');
      return;
    }
    setLoading(true);
    try {
      const params = {
        h_id: filters.h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      };
      const result = await apiFetch('/api/etcRtv/foodcourtStt/gdmjDayStt', params);
      if (!result) return;

      // 백엔드에서 동적 컬럼 + 피벗 데이터 반환
      const dynCols = (result.columns || []).map(col => {
        if (col.key === 'tm') {
          return { ...col, format: dateFmt };
        }
        return col;
      });

      setColumns(dynCols.length > 0 ? dynCols : DEFAULT_COLUMNS);
      setData(result.data || []);
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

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

      {/* ── 그리드 영역 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={columns}
          data={data}
          showFooter
          excelName="푸드코트마감_결산현황"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default FoodcourtSttRtv;
