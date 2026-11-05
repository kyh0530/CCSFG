/**
 * ExpenseEntryRtv – 입출금 분석 조회 공통  [CCSFG 2026-10-21]
 * 사용: ExpenseEntryDayRtv(일자별 분석, PB w_expense_entry_day) · ExpenseEntryIdRtv(계정/일자별 분석, PB w_expense_entry)
 * API: backend/expense/expense_entry_rtv_router.py (/api/expense-entry-rtv/list?kind=) · 그리드 배치 /api/pbdw/specs
 *
 * PB 조건: 브랜드·매장(꼭 골라야 함) · 기간(사용자 선택·오늘·어제·이번달·지난달) · 전체/입금/출금 라디오
 *          cfg.liveCheck 이면 '전체조회' 체크(삭제한 내역까지) — 일자별 분석만. 계정/일자별 분석은 PB 가 항상 삭제분 포함
 * 지금 보고 있는 탭만 조회 (PB ue_retrieve). 라디오·체크는 PB 처럼 [조회]를 눌러야 반영.
 * cfg = { excelName, tabs: [{ k, label, kind, dw }], liveCheck? }
 */
import React, { useEffect, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, todayStr } from './pbTerm';

const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const DPS = [['', '전체'], ['Y', '입금'], ['N', '출금']];   // PB rb_1~3 → is_epse_dps_yn

const ExpenseEntryRtv = ({ user, onClose, cfg }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: todayStr(), toDate: todayStr() }));
  const [tab, setTab] = useState(cfg.tabs[0].k);
  const [dps, setDps] = useState('');
  const [live, setLive] = useState(false);
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: cfg.tabs.map((t) => t.dw).join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, [cfg]);

  const cur = cfg.tabs.find((t) => t.k === tab);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/expense-entry-rtv/list', {
        kind: cur.kind, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate, epse_dps_yn: dps,
        live_yn: cfg.liveCheck ? (live ? 'Y' : 'N') : 'Y',
      });
      if (d) setRes((p) => ({ ...p, [tab]: d }));
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const doExcel = () => {
    const r = res[tab];
    if (!r?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel(r, specs, `${cfg.excelName}_${cur.label.replace(/\s/g, '')}_${dates.fromDate}_${dates.toDate}`);
  };

  const spec = specs[cur.dw];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
        <span className="toolbar-radio-group">
          {DPS.map(([v, label]) => (
            <label key={v || 'all'} style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
              <input type="radio" name={`${cfg.excelName}_dps`} checked={dps === v} onChange={() => setDps(v)} /> {label}
            </label>
          ))}
        </span>
        {cfg.liveCheck && (
          <label style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
            title="삭제한 내역까지 모두 보기">
            <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> 전체조회
          </label>
        )}
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div className="tab-header">
        {cfg.tabs.map((t) => (
          <button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>{t.label}</button>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && res[tab]
          ? <PbGrid spec={spec} data={res[tab]} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ExpenseEntryRtv;
