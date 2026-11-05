/**
 * MainExpenseRtv – 수도광열비 분석 (경영관리 > 수도광열비 분석)  [CCSFG 2026-10-22]
 * PB 원본: w_main_expense_rtv (ccBussiness_Etc.pbl) / 메뉴 m_main_expense_rtv
 * API: backend/business/main_expense_rtv_router.py (/api/main-expense/year · /hq · /reg) · 양식 배치 /api/pbdw/specs
 *
 * 탭 '수도광열비 현황'   연도 → PB 양식 그대로(월별 그래프 + 관리비·전기료·가스료·수도료 표) PbReport. 브랜드·매장 필수.
 * 탭 '매장별 통합 조회'  기간(PB ddlb_term: 사용자 선택·오늘·어제·이번달·지난달, 기본 이번 달 1일 ~ 오늘) → PbGrid. 매장 '전체' 허용.
 * 탭 '수도광열비 등록'   기간(탭3과 같은 칸) · 브랜드 필수 → MainExpenseReg.jsx (표 고치기·엑셀 등록·저장·삭제, 2026-10-23)
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker from './DateRangePicker';
import { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import PbReport, { PbGrid } from './pbdw/PbReport';
import MainExpenseReg from './MainExpenseReg';
import { printReport } from './pbdw/pbPrint';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

const DW_YEAR = 'd_main_expense_rtv';
const DW_HQ = 'd_main_expense_hq_rtv';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);   // PB tabpage_3.ddlb_term

const MainExpenseRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [tab, setTab] = useState('year');
  const [year, setYear] = useState(() => String(new Date().getFullYear()));
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({ year: null, hq: null });
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const reportRef = useRef(null);
  const regRef = useRef(null);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: `${DW_YEAR},${DW_HQ}` }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const years = useMemo(() => {
    const y = new Date().getFullYear();
    return Array.from({ length: 8 }, (_, i) => String(y + 1 - i));
  }, []);

  const doSearch = async () => {
    if (tab === 'reg') { regRef.current?.doSearch(); return; }
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (tab === 'year') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    } else if (dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    setLoading(true);
    try {
      const base = { h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' };
      if (tab === 'year') {
        const d = await apiFetch('/api/main-expense/year', { ...base, year });
        if (d) setRes((p) => ({ ...p, year: d }));
      } else {
        const d = await apiFetch('/api/main-expense/hq', { ...base, fm_dt: dates.fromDate, to_dt: dates.toDate });
        if (d) { setRes((p) => ({ ...p, hq: d })); if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info'); }
      }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const doPrint = () => {
    if (!res.year) { showMsg('조회를 먼저 하세요.', 'warning'); return; }
    printReport(reportRef.current, `수도광열비 현황 ${year}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: tab === 'reg', save: tab === 'reg', close: true }}
          onButton={(k) => (k === 'search' ? doSearch() : k === 'save' ? regRef.current?.doSave()
            : k === 'delete' ? regRef.current?.doDelete() : k === 'close' ? onClose?.() : null)}>
          {tab === 'year' ? (
            <>
              <span className="filter-label">연도</span>
              <select value={year} onChange={(e) => setYear(e.target.value)} style={{ ...INPUT_STYLE, width: 76 }}>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doPrint}>인쇄</button>
              <span style={{ fontSize: 12, color: '#6b7280' }}>계정 등록방법: 입출금관리 - 입출금 계정 등록 - 수도광열비 구분 선택(중복 선택 가능)</span>
            </>
          ) : (
            <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
          )}
        </PageToolbar>
      </div>

      <div className="tab-header">
        <button type="button" className={`tab-btn ${tab === 'year' ? 'active' : ''}`} onClick={() => setTab('year')}>수도광열비 현황</button>
        <button type="button" className={`tab-btn ${tab === 'reg' ? 'active' : ''}`} onClick={() => setTab('reg')}>수도광열비 등록</button>
        <button type="button" className={`tab-btn ${tab === 'hq' ? 'active' : ''}`} onClick={() => setTab('hq')}>매장별 통합 조회</button>
      </div>

      {tab === 'year' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#e5e7eb', padding: 12 }}>
          <div style={{ display: 'inline-block', background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,.12)' }} ref={reportRef}>
            <PbReport specs={specs} data={res.year}
              emptyText="브랜드·매장과 연도를 고르고 조회 버튼을 누르세요." />
          </div>
        </div>
      ) : null}
      {/* 등록 탭은 다른 탭을 볼 때도 고친 내용을 잃지 않게 숨겨 둔다 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: tab === 'reg' ? 'flex' : 'none', flexDirection: 'column' }}>
        <MainExpenseReg ref={regRef} filters={filters} dates={dates} showMsg={showMsg} setLoading={setLoading} />
      </div>
      {tab === 'hq' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          {specs[DW_HQ] ? <PbGrid spec={specs[DW_HQ]} data={res.hq} /> : null}
        </div>
      ) : null}

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default MainExpenseRtv;
