/**
 * BsnDstTerm – 할인 분석 (매출분석, PB 메뉴 m_bsn_dst_term)  [CCSFG 2026-11-26 PB 양식으로 다시 짬]
 *
 * PB 원본 w_bsn_dst_term — 위쪽 [전체 조회](처음)/[서비스만 조회], 기간 처음 7일 전 ~ 오늘(기간 목록 사용자 선택·오늘·어제·이번달·지난달)
 *   탭 할인 분석 · 일간 할인 분석 · 분류별 할인 분석 · 직원할인(직원명 검색) · 할인 상품 분석 · 할인 주문 분석(직원명·고객명·고객ID 검색)
 *   PB 검색은 글자가 '같은' 줄만 남긴다(SetFilter =) — 그대로.
 * 신화푸드 회신(2026-11-24): 직원할인 항목명·순서 → PbGrid 로 모든 탭 PB 칸 이름·순서·정렬 그대로.
 * API: backend/business/bsn_dst_term_pb_router.py (/api/bsn-dst-term-pb)
 */
import React, { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getToday } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import { pbTermPresets, relDate, ymd } from './pbTerm';

const TABS = [   // PB tab_1 순서·이름
  { key: 'dst', label: '할인 분석', dw: 'd_bsn_dst_term' },
  { key: 'day', label: '일간 할인 분석', dw: 'd_bsn_dst_term_day' },
  { key: 'dstmr', label: '분류별 할인 분석', dw: 'd_bsn_dst_term_dstmr' },
  { key: 'emp', label: '직원할인', dw: 'd_bsn_dst_term_day_emp' },
  { key: 'goods', label: '할인 상품 분석', dw: 'd_bsn_dst_goods_term' },
  { key: 'bm', label: '할인 주문 분석', dw: 'd_dst_bm_rtv' },
];
const DWS = TABS.map((t) => t.dw);
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);
const sameText = (v, k) => String(v ?? '').trim() === k;

const BsnDstTerm = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: ymd(relDate(new Date(), -7)), toDate: getToday() }));   // PB em_fm = 7일 전
  const [sbdSt, setSbdSt] = useState('A');
  const [tab, setTab] = useState('dst');
  const [res, setRes] = useState({});
  const [empNm, setEmpNm] = useState('');
  const [bmEmp, setBmEmp] = useState('');
  const [bmCs, setBmCs] = useState('');
  const [bmCsId, setBmCsId] = useState('');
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
      const d = await apiFetch('/api/bsn-dst-term-pb/list', {
        kind: tab, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', sbd_st: sbdSt, fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!d) return;
      setRes((p) => ({ ...p, [tab]: d }));
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally { setLoading(false); }
  }, [filters, dates, tab, sbdSt, apiFetch]);

  const empFilter = useMemo(() => { const k = empNm.trim(); return k ? (r) => sameText(r.suser_nm, k) : undefined; }, [empNm]);
  const bmFilter = useMemo(() => {
    const a = bmEmp.trim(); const b = bmCs.trim(); const c = bmCsId.trim();
    return a || b || c ? (r) => (!a || sameText(r.suser_nm, a)) && (!b || sameText(r.cs_nm, b)) && (!c || sameText(r.bsn_mst_cs_id ?? r.cs_id, c)) : undefined;
  }, [bmEmp, bmCs, bmCsId]);

  const onButton = (k) => { if (k === 'search') doSearch(); else if (k === 'close') onClose?.(); };
  const cur = TABS.find((t) => t.key === tab);
  const search = (v, set, ph, w = 120) => (
    <ClearableInput value={v} onChange={(e) => set(e.target.value)} onClear={() => set('')} placeholder={ph} className="placeholder-faint" style={{ ...INPUT_STYLE, width: w }} />
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} presets={PRESETS} />
        <div className="toolbar-radio-group">
          <label><input type="radio" checked={sbdSt === 'A'} onChange={() => setSbdSt('A')} /><span>전체 조회</span></label>
          <label><input type="radio" checked={sbdSt === 'S'} onChange={() => setSbdSt('S')} /><span>서비스만 조회</span></label>
        </div>
      </PageToolbar>
      <div className="tab-header">
        {TABS.map((t) => <button type="button" key={t.key} className={`tab-btn ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>)}
      </div>
      {tab === 'emp' && <div style={{ display: 'flex', gap: 8, padding: '6px 10px', borderBottom: '1px solid #e5e7eb' }}>{search(empNm, setEmpNm, '직원명 검색')}</div>}
      {tab === 'bm' && (
        <div style={{ display: 'flex', gap: 8, padding: '6px 10px', borderBottom: '1px solid #e5e7eb' }}>
          {search(bmEmp, setBmEmp, '직원명 검색')}{search(bmCs, setBmCs, '고객명 검색')}{search(bmCsId, setBmCsId, '고객ID 검색')}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {specs[cur.dw] && res[tab]
          ? <PbGrid spec={specs[cur.dw]} data={res[tab]} filter={tab === 'emp' ? empFilter : tab === 'bm' ? bmFilter : undefined}
              excelName={`할인분석_${cur.label}_${dates.fromDate}_${dates.toDate}`} />
          : <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnDstTerm;
