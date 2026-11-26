/**
 * SttBsnTm – 시간대별 분석 (매출분석, PB 메뉴 m_stt_bsn_tm)  [CCSFG 2026-11-26 PB 양식으로 다시 짬]
 *
 * PB 원본 w_stt_bsn_tm — 탭 '결제 시간 분석' d_stt_bsn_tm_crg: [결제시간](처음)/[주문시간], 시간대 분류(오전·오후 등)마다 소계 줄
 *   브랜드·매장(1곳)·기간(처음 이번 달 1일 ~ 오늘). PB 의 나머지 두 탭은 양식이 비어 있어 만들지 않았다.
 * 신화푸드 회신(2026-11-24): 조회옵션 없음(주문시간·결제시간), 소계 없음(오전·오후) → PbGrid 로 PB 그대로.
 * API: backend/business/stt_bsn_tm_pb_router.py (/api/stt-bsn-tm-pb)
 */
import React, { useState, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import { firstOfMonth, todayStr } from './pbTerm';

const DW = 'd_stt_bsn_tm_crg';
const DWS = [DW];

const SttBsnTm = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [sbtSt, setSbtSt] = useState('STS');   // PB rb_2 '결제시간'(처음) / rb_1 '주문시간'
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const specs = usePbSpecs(DWS);
  const showMsg = (m, t = 'warning') => { setAlertMsg(m); setAlertType(t); };

  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/stt-bsn-tm-pb/list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, sbt_st: sbtSt, fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!d) return;
      setRes(d);
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally { setLoading(false); }
  }, [filters, dates, sbtSt, apiFetch]);

  const onButton = (k) => { if (k === 'search') doSearch(); else if (k === 'close') onClose?.(); };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} showPreset={false} />
        <div className="toolbar-radio-group">
          <label><input type="radio" checked={sbtSt === 'STS'} onChange={() => setSbtSt('STS')} /><span>결제시간</span></label>
          <label><input type="radio" checked={sbtSt === 'STO'} onChange={() => setSbtSt('STO')} /><span>주문시간</span></label>
        </div>
      </PageToolbar>
      <div className="tab-header"><button type="button" className="tab-btn active">결제 시간 분석</button></div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {specs[DW] && res
          ? <PbGrid spec={specs[DW]} data={res} excelName={`시간대별분석_${sbtSt === 'STS' ? '결제시간' : '주문시간'}_${dates.fromDate}_${dates.toDate}`} />
          : <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnTm;
