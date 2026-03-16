/**
 * 영수증이벤트 조회 (기타관리)
 * PB 원본: w_bsn_rct_event_rtv → d_bsn_rct_event_rtv
 * 메뉴: m_bsn_rct_event_rtv
 *
 * bsn_mst.info(이벤트 정보)가 있는 판매건의 상품 상세 조회
 */
import { useState, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_bsn_rct_event_rtv';
const API_BASE = '/api/etcRtv/bsnRctEvent';

/* ── 주문상태 코드 변환 ── */
const odrStFmt = (v) => ({ O: '주문', A: '접수', D: '완료', C: '취소' }[v] || v || '');

/* ── 일자 mm/dd 포맷 ── */
const dateFmt = (v) => {
  if (!v) return '';
  const s = v.substring(0, 10);
  return s.length >= 10 ? s.substring(5) : s;
};

/* ── 컬럼 정의 (visible="1" 컬럼만) ── */
const COLUMNS = [
  { key: 'shop_shop_nm',     label: '매장명',     width: 120 },
  { key: 'bsn_dt',           label: '일자',       width: 80,  align: 'center', format: dateFmt },
  { key: 'bsn_no',           label: '전표번호',   width: 70,  align: 'center' },
  { key: 'bsn_mst_info',     label: '이벤트/영수증 정보', width: 220 },
  { key: 'bg_odr_st',        label: '주문상태',   width: 70,  align: 'center', format: odrStFmt },
  { key: 'gd_nm',            label: '상품명',     width: 200 },
  { key: 'bg_qty',           label: '수량',       width: 60,  type: 'num' },
  { key: 'bg_uc',            label: '단가',       width: 90,  type: 'num' },
  { key: 'b_rcb_amt',        label: '매출금액',   width: 100, type: 'num' },
  { key: 'b_cash_amt',       label: '현금',       width: 90,  type: 'num' },
  { key: 'b_crt_amt',        label: '카드',       width: 90,  type: 'num' },
];

const BsnRctEventRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const doSearch = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiFetch(`${API_BASE}/list`, {
        h_id: filters.h_id,
        s_id: filters.s_id,
        shop_id: filters.shop_id,
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      });
      if (!result) return;
      setData(result);
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, filters, dates]);

  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, doSearch, onClose]);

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

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_1"
          columns={COLUMNS}
          data={data}
          showFooter
          excelName="영수증이벤트조회"
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
        />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnRctEventRtv;
