/**
 * BsnMstTermAvgRpt – 매장별 실적분석 (경영관리 > 매장별 실적분석)  [CCSFG 2026-10-21]
 * PB 원본: w_bsn_mst_term_avg_rpt (ccBussiness_Etc.pbl) / 메뉴 m_bsn_mst_term_avg_rpt
 * API: backend/business/bsn_mst_term_avg_rpt_router.py (/api/bsn-term-avg-rpt/report · /info · /info/save) · 양식 배치 /api/pbdw/specs
 *
 * 탭1 '매장별 실적보고' (PB 인쇄형 양식 d_bsn_mst_term_avg_rpt_prt_shinhwa 그대로 — PbReport, 브랜드별 꼬리줄)
 *   기간: [2026-10-23 정정] PB tab selectionchanged 에서 본사가 SHINHWA 이면 기간 목록·끝 날짜를 보인다(신화는 기간별)
 *         → 시작~끝 (기본 이번 달 1일 ~ 오늘, 목록 사용자 선택·오늘·어제·이번달·지난달). 전에는 끝을 오늘로 고정했었음
 * 탭2 '인건비, 구매비 등록' (d_bs_bsn_info_cret) — BsnInfoReg.jsx (조회·저장·삭제·엑셀 등록, 2026-10-23)
 * [인쇄] 양식만 새 창 인쇄(pbPrint.printReport) · [엑셀] (탭1)
 */
import React, { useEffect, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import PbReport from './pbdw/PbReport';
import { printReport, reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';
import BsnInfoReg from './BsnInfoReg';

const DW = 'd_bsn_mst_term_avg_rpt_prt_shinhwa';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);   // PB ddlb_term

const BsnMstTermAvgRpt = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [tab, setTab] = useState('rpt');
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));   // PB em_fm 이번 달 1일 · em_to 오늘
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const reportRef = useRef(null);
  const infoRef = useRef(null);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bsn-term-avg-rpt/report', {
        h_id: filters.h_id, s_id: filters.s_id || '', b_id: filters.b_id || '', shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (d) { setRes(d); if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info'); }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const doPrint = () => {
    if (!res?.rows?.length) { showMsg('조회를 먼저 하세요.', 'warning'); return; }
    printReport(reportRef.current, '매장별 실적보고');
  };
  const doExcel = () => {
    if (!res?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel(res, specs, `매장별실적보고_${dates.fromDate}_${dates.toDate}`);
  };

  const onButton = (k) => {
    if (k === 'close') { onClose?.(); return; }
    if (tab === 'info') {
      if (k === 'search') infoRef.current?.doSearch();
      if (k === 'save') infoRef.current?.doSave();
      if (k === 'delete') infoRef.current?.doDelete();
      return;
    }
    if (k === 'search') doSearch();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: tab === 'info', save: tab === 'info', close: true }}
          onButton={onButton}>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
          {tab === 'rpt' && (
            <>
              <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doPrint}>인쇄</button>
              <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
            </>
          )}
        </PageToolbar>
      </div>

      <div className="tab-header">
        <button type="button" className={`tab-btn ${tab === 'rpt' ? 'active' : ''}`} onClick={() => setTab('rpt')}>매장별 실적보고</button>
        <button type="button" className={`tab-btn ${tab === 'info' ? 'active' : ''}`} onClick={() => setTab('info')}>인건비, 구매비 등록</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#e5e7eb', padding: 12, display: tab === 'rpt' ? 'block' : 'none' }}>
        <div style={{ display: 'inline-block', background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,.12)' }} ref={reportRef}>
          <PbReport specs={specs} data={res?.rows?.length ? res : null}
            emptyText={res ? '조회된 자료가 없습니다.' : '기간을 고르고 조회 버튼을 누르세요.'} />
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: tab === 'info' ? 'flex' : 'none', flexDirection: 'column' }}>
        <BsnInfoReg ref={infoRef} filters={filters} dates={dates} showMsg={showMsg} setLoading={setLoading} />
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstTermAvgRpt;
