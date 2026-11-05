/**
 * BsnGapAnalisys – 마감&실시간 차이 분석 (매출분석 > 마감&실시간 차이 분석)
 * PB 원본: w_bsn_gap_analisys (ccBsn_stt.pbl) / 메뉴 m_bsn_gap_analisys
 * API: backend/business/bsn_gap_analisys_router.py (/api/bsn-gap-analisys)
 *
 * 매장·판매일자별 영수증 원장 합계(영수 총 금액)와 마감 매출(마감 금액)이 다른 날만 보여 준다. 차액 = 마감 - 영수.
 * PB 에서 보이는 탭 1개만 전환(탭2~4 PB 숨김). PB DataWindow 에 합계 줄 없음 → showFooter 끔
 */
import React, { useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';

const MENU_ID = 'm_bsn_gap_analisys';

/* PB d_bsn_gap_analisys 화면 배치 순서 */
const COLUMNS = [
  { key: 'shop_id',     label: '매장ID',      width: 96, align: 'center' },
  { key: 'shop_nm',     label: '매장명',      width: 220 },
  { key: 'bsn_dt',      label: '판매일자',    width: 110, align: 'center', format: (v) => (v ? String(v).slice(0, 10) : '') },
  { key: 'bsn_mst_amt', label: '영수 총 금액', width: 130, type: 'num' },
  { key: 'sb_real_amt', label: '마감 금액',   width: 130, type: 'num' },
  { key: 'gap_amt',     label: '차액',        width: 110, type: 'num' },
  { key: 'h_id',        label: 'H_ID',        width: 96, align: 'center' },
  { key: 's_id',        label: 'S_ID',        width: 96, align: 'center' },
];

const BsnGapAnalisys = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const rows = await apiFetch('/api/bsn-gap-analisys/list', {
        h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (rows) setData(rows);
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="분석기간" />
      </PageToolbar>

      <div className="tab-header">
        <button type="button" className="tab-btn active">마감, 실시간 차이 분석</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid menuId={MENU_ID} gridId="dw_1" columns={COLUMNS} data={data || []}
          showFooter={false} cancelField="" excelName="마감실시간차이분석" sheetName="차이 분석"
          emptyMessage={data ? '차이가 있는 날이 없습니다. (마감 금액과 영수 총 금액이 모두 같음)' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnGapAnalisys;
