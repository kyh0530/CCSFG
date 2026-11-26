/**
 * BsnDtlDay – 일 매출 상세 현황 (매출분석, PB 메뉴 m_bsn_dtl_day)  [CCSFG 2026-11-26 PB 양식으로 다시 짬]
 *
 * PB 원본 w_bsn_dtl_day — 탭 순서·이름 PB 그대로, 조회는 선택된 탭만(PB ue_retrieve)
 *   상품 d_bg_day : 브랜드·매장(전체 가능)·기간(사용자지정·오늘·어제·이번달·지난달)
 *   결제 d_bc_day · 할인 d_bd_day : 매장 1곳(PB f_msg 401) · 시작일 하루 (PB 는 이 탭에서 종료일·기간 목록을 숨김)
 * 신화푸드 회신(2026-11-24): 상품 탭 서현궁 기준 조회값 불일치, 항목명·순서·정렬 CC 기준 → PB SQL·PbGrid 그대로
 * API: backend/business/bsn_dtl_day_pb_router.py (/api/bsn-dtl-day-pb)
 */
import React, { useState, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker, { SingleDatePicker, getToday } from './DateRangePicker';
import { useAbort } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import { pbTermPresets } from './pbTerm';

const TABS = [   // PB tab_1 순서
  { kind: 'goods', label: '상품', dw: 'd_bg_day' },
  { kind: 'charge', label: '결제', dw: 'd_bc_day' },
  { kind: 'dst', label: '할인', dw: 'd_bd_day' },
];
const DWS = TABS.map((t) => t.dw);
/* PB ddlb_term: 사용자지정·오늘·어제·이번달(1일~말일)·지난달 */
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);

const BsnDtlDay = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ fromDate: getToday(), toDate: getToday() });
  const [tab, setTab] = useState('goods');
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const specs = usePbSpecs(DWS);
  const showMsg = (m, t = 'warning') => { setAlertMsg(m); setAlertType(t); };

  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    const shop = filters.shop_id || 'ALL';
    if (tab !== 'goods' && shop === 'ALL') { showMsg('매장을 선택하세요.'); return; }   // PB f_msg 401
    setLoading(true);
    try {
      const base = { h_id: filters.h_id, s_id: filters.s_id, shop_id: shop };
      const d = tab === 'goods'
        ? await apiFetch('/api/bsn-dtl-day-pb/goods', { ...base, fm_dt: dates.fromDate, to_dt: dates.toDate })
        : await apiFetch('/api/bsn-dtl-day-pb/day', { ...base, kind: tab, bsn_dt: dates.fromDate });
      if (!d) return;
      setRes((p) => ({ ...p, [tab]: d }));
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally { setLoading(false); }
  }, [filters, dates, tab, apiFetch]);

  const onButton = (k) => { if (k === 'search') doSearch(); else if (k === 'close') onClose?.(); };
  const cur = TABS.find((t) => t.kind === tab);
  const spec = specs[cur.dw];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
        {tab === 'goods'
          ? <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} presets={PRESETS} />
          : <div className="toolbar-date"><span>날짜</span><SingleDatePicker value={dates.fromDate} onChange={(v) => setDates((p) => ({ ...p, fromDate: v }))} /></div>}
      </PageToolbar>
      <div style={{ display: 'flex', gap: 2, padding: '4px 8px 0', borderBottom: '1px solid #e5e7eb' }}>
        {TABS.map((t) => (
          <button type="button" key={t.kind} className={`tab-btn${tab === t.kind ? ' active' : ''}`} onClick={() => setTab(t.kind)}>{t.label}</button>
        ))}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && res[tab]
          ? <PbGrid spec={spec} data={res[tab]} excelName={`일매출상세현황_${cur.label}_${dates.fromDate}`} />
          : <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnDtlDay;
