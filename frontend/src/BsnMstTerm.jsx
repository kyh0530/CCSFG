/**
 * BsnMstTerm – 기간별 분석 (매출분석, PB 메뉴 m_bsn_mst_term)  [CCSFG 2026-11-26 PB 양식으로 다시 짬]
 *
 * PB 원본 w_bsn_mst_term — 탭 주별 매출(d_bsn_mst_term_week) · 요일별 매출(_weekday) · 월별 매출(_month) · 분기별 매출(_quart)
 *   브랜드 필수(PB f_msg 402), 매장 전체 가능, 기간(처음 지난달 1일 ~ 오늘, PB 기간 목록 없음). 조회는 선택된 탭만.
 * 신화푸드 회신(2026-11-24): 주간매출 및 모든 탭 공통 — 항목순서 틀림, 항목명(포인트·간편결제) 불일치 → PbGrid 로 PB 칸 이름·순서·정렬 그대로.
 *   전에 있던 매장 여러 곳 고르기·기간순/매장순 정렬 단추·소계 줄(webCC)은 PB 에 없어 뺐다(PB 정렬·합계 그대로).
 * API: backend/business/bsn_mst_term_pb_router.py (/api/bsn-mst-term-pb)
 */
import React, { useState, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getToday } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import { relMonth, ymd } from './pbTerm';

const TABS = [   // PB tab_1 순서·이름
  { key: 'week', label: '주별 매출', dw: 'd_bsn_mst_term_week' },
  { key: 'weekday', label: '요일별 매출', dw: 'd_bsn_mst_term_weekday' },
  { key: 'month', label: '월별 매출', dw: 'd_bsn_mst_term_month' },
  { key: 'quart', label: '분기별 매출', dw: 'd_bsn_mst_term_quart' },
];
const DWS = TABS.map((t) => t.dw);
/** PB em_fm = RelativeDate(RelativeMonth(Today(), -1), -Day(Today()) + 1) = 지난달 1일 */
const lastMonthFirst = () => { const p = relMonth(new Date(), -1); return ymd(new Date(p.getFullYear(), p.getMonth(), 1)); };

const BsnMstTerm = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: lastMonthFirst(), toDate: getToday() }));
  const [tab, setTab] = useState('week');
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const specs = usePbSpecs(DWS);
  const showMsg = (m, t = 'warning') => { setAlertMsg(m); setAlertType(t); };

  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bsn-mst-term-pb/list', {
        kind: tab, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!d) return;
      setRes((p) => ({ ...p, [tab]: d }));
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally { setLoading(false); }
  }, [filters, dates, tab, apiFetch]);

  const onButton = (k) => { if (k === 'search') doSearch(); else if (k === 'close') onClose?.(); };
  const cur = TABS.find((t) => t.key === tab);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} showPreset={false} />
      </PageToolbar>
      <div className="tab-header">
        {TABS.map((t) => <button type="button" key={t.key} className={`tab-btn ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>)}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {specs[cur.dw] && res[tab]
          ? <PbGrid spec={specs[cur.dw]} data={res[tab]} noSum={['week_num', 'day_cd']} excelName={`기간별분석_${cur.label}_${dates.fromDate}_${dates.toDate}`} />
          : <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstTerm;
