/**
 * BsnMstStbmr – 테이블 매출분석 (매출분석, PB 메뉴 m_bsn_mst_stbmr)  [CCSFG 2026-11-26 PB 양식으로 다시 짬]
 *
 * PB 원본 w_bsn_mst_stbmr — 탭 테이블 분류(d_bsn_mst_stbmr_rpt) · 테이블(d_bsn_mst_stb_rpt, 매장 1곳 — PB f_msg 401)
 *   · 일자별 분류 합계(d_bsn_mst_stbmr_rpt_day). PB 탭4 '분기별 매출'은 PB 에서 숨김.
 *   기간 처음 지난달 1일 ~ 오늘, 기간 목록 사용자 선택·오늘·어제·이번달·지난달.
 * 신화푸드 회신(2026-11-24): 테이블 탭 객수 합 누락 → PbGrid 로 PB 합계(객수 포함)·칸 그대로.
 * API: backend/business/bsn_mst_stbmr_pb_router.py (/api/bsn-mst-stbmr-pb)
 */
import React, { useState, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getToday } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import { pbTermPresets, relMonth, ymd } from './pbTerm';

const TABS = [   // PB tab_1 순서·이름
  { key: 'minor', label: '테이블 분류', dw: 'd_bsn_mst_stbmr_rpt' },
  { key: 'table', label: '테이블', dw: 'd_bsn_mst_stb_rpt', needShop: true },
  { key: 'day', label: '일자별 분류 합계', dw: 'd_bsn_mst_stbmr_rpt_day' },
];
const DWS = TABS.map((t) => t.dw);
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);
const lastMonthFirst = () => { const p = relMonth(new Date(), -1); return ymd(new Date(p.getFullYear(), p.getMonth(), 1)); };

const BsnMstStbmr = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: lastMonthFirst(), toDate: getToday() }));
  const [tab, setTab] = useState('minor');
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const specs = usePbSpecs(DWS);
  const showMsg = (m, t = 'warning') => { setAlertMsg(m); setAlertType(t); };
  const cur = TABS.find((t) => t.key === tab);

  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    if (cur.needShop && (!filters.shop_id || filters.shop_id === 'ALL')) { showMsg('매장을 선택하세요.'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bsn-mst-stbmr-pb/list', {
        kind: tab, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!d) return;
      setRes((p) => ({ ...p, [tab]: d }));
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally { setLoading(false); }
  }, [filters, dates, tab, cur, apiFetch]);

  const onButton = (k) => { if (k === 'search') doSearch(); else if (k === 'close') onClose?.(); };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} presets={PRESETS} />
      </PageToolbar>
      <div className="tab-header">
        {TABS.map((t) => <button type="button" key={t.key} className={`tab-btn ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>)}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {specs[cur.dw] && res[tab]
          ? <PbGrid spec={specs[cur.dw]} data={res[tab]} excelName={`테이블매출분석_${cur.label}_${dates.fromDate}_${dates.toDate}`} />
          : <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstStbmr;
