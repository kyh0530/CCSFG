/**
 * CustomerCredit.jsx – 외상·선불 관리 (PB 이관)
 *
 *   KPI: 총 미수금, 미수 고객, 외상 발생액, 수금률, 선불 잔액
 *   탭: 고객별 미수 / 외상 상세 / 선불·미선수금 잔액
 *
 * API: GET /api/customer-credit/data  (매장 필수, 조회 전용)
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_customer_credit';
const dateFmt = (v) => (v ? String(v).slice(0, 10) : '');
const REMAIN_LABEL = { N: '미납', P: '부분납', Y: '완납' };

const BY_CUST_COLUMNS = [
  { key: 'cs_id',      label: '고객ID',  width: 80 },
  { key: 'cs_nm',      label: '고객명',  width: 90 },
  { key: 'csmr_id',    label: '등급',    width: 90 },
  { key: 'cs_mst_tel', label: '전화',    width: 120 },
  { key: 'tick_cnt',   label: '건수',    width: 60,  type: 'num', noSum: true },
  { key: 'tot_amt',    label: '외상총액', width: 110, type: 'num' },
  { key: 'rcv_amt',    label: '수금액',  width: 110, type: 'num' },
  { key: 'remain_amt', label: '미수잔액', width: 110, type: 'num' },
];
const DETAIL_COLUMNS = [
  { key: 'bsn_dt',        label: '영업일',   width: 100, align: 'center', format: dateFmt },
  { key: 'cs_nm',         label: '고객명',   width: 90 },
  { key: 'bct_dt',        label: '발생일시', width: 130, align: 'center', format: v => v ? String(v).slice(0,16).replace('T',' ') : '' },
  { key: 'bct_amt',       label: '외상액',   width: 100, type: 'num' },
  { key: 'bct_tot_amt',   label: '총액',     width: 100, type: 'num' },
  { key: 'bct_rcv_amt',   label: '수금',     width: 100, type: 'num' },
  { key: 'bct_remain_amt', label: '미수잔액', width: 100, type: 'num' },
  { key: 'bct_remain_st', label: '상태',     width: 60,  align: 'center', format: v => REMAIN_LABEL[v] || v },
  { key: 'memo',          label: '메모',     width: 160 },
];
const PREPAID_COLUMNS = [
  { key: 'cs_id',           label: '고객ID',  width: 80 },
  { key: 'cs_nm',           label: '고객명',  width: 90 },
  { key: 'csmr_id',         label: '등급',    width: 90 },
  { key: 'cs_mst_tel',      label: '전화',    width: 120 },
  { key: 'cs_shop_tick_amt', label: '미/선수금', width: 110, type: 'num' },
  { key: 'cs_avb_pnt',      label: '가용P',   width: 90,  type: 'num' },
  { key: 'cs_sms_rcv_yn',   label: 'SMS동의', width: 70,  align: 'center' },
];

const TABS = [
  { key: 'by_customer', label: '고객별 미수', cols: BY_CUST_COLUMNS, excel: '고객별미수' },
  { key: 'details',     label: '외상 상세',   cols: DETAIL_COLUMNS,  excel: '외상상세' },
  { key: 'prepaid',     label: '선불·미선수금 잔액', cols: PREPAID_COLUMNS, excel: '선불잔액' },
];

const CustomerCredit = ({ user, onClose }) => {
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (m, t = 'info') => { setAlertMsg(m); setAlertType(t); };

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [onlyUnpaid, setOnlyUnpaid] = useState(true);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('by_customer');

  const doSearch = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      setSearched(true);
      const d = await apiFetchRaw('/api/customer-credit/data', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate, only_unpaid: onlyUnpaid ? 'Y' : 'N',
      }, { signal: ctrl.signal });
      setData(d || null);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, onlyUnpaid]);

  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, doSearch, onClose]);

  const activeTab = TABS.find(t => t.key === tab);
  const rows = data?.[tab] || [];

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100vh', overflow:'hidden', position:'relative', background:'#fff' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new:false, search:true, delete:false, save:false, close:true }} onButton={onButton}>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
          <label className="filter-label" style={{ display:'flex', alignItems:'center', gap:4, fontSize:12 }}>
            <input type="checkbox" checked={onlyUnpaid} onChange={e => setOnlyUnpaid(e.target.checked)} />
            미납·부분납만
          </label>
        </PageToolbar>
      </div>

      {/* 탭 헤더 */}
      <div className="tab-header">
        {TABS.map(t => (
          <button key={t.key} type="button" className={`tab-btn ${tab === t.key ? 'active' : ''}`}
            onClick={() => setTab(t.key)}>
            {t.label} ({numFmt((data?.[t.key] || []).length)})
          </button>
        ))}
        <span style={{ marginLeft:'auto', display:'flex', alignItems:'center', gap:5, fontSize:12, color:'#9ca3af', paddingRight:8 }}>
          <InfoTip text={"[외상·선불 관리]\n매장 **외상(미수금)** 과 {#60a5fa}선불·미선수금{/} 잔액을 관리합니다.\n\n· **미수잔액** = 외상총액 − 수금액 (bsn_cs_tick)\n· {#4ade80}고객별 미수{/}는 미수잔액 {#f87171}0원 초과{/} 고객만 표시\n· {#60a5fa}선불/미선수금{/} = customer.cs_shop_tick_amt\n\n수금 입력(UPDATE)은 추후 백엔드 API 정상 경로로 제공"} />
          안내
        </span>
      </div>

      {/* 본문 (단일 스크롤: 그리드 내부) */}
      <div style={{ flex:1, minHeight:0, overflow:'hidden' }}>
        {!searched ? (
          <div style={st.emptyMsg}>브랜드·매장 선택 후 조회하세요.</div>
        ) : (
          <DataGrid menuId={MENU_ID} gridId={`dw_${tab}`} columns={activeTab.cols}
            data={rows} excelName={activeTab.excel} showFooter
            emptyMessage="해당 데이터가 없습니다." />
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

const st = {
  emptyMsg: { display:'flex', alignItems:'center', justifyContent:'center', height:'100%', fontSize:14, color:'#9ca3af' },
};

export default CustomerCredit;
