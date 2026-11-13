/**
 * BsnVoucherRtv – 상품권 사용 현황 (영업분석 > 상품권 사용 현황)
 * PB 원본: w_bsn_voucher_rtv (ccBussiness_Etc.pbl)
 * API: backend/etcRtv/BsnVoucherRtv_router.py (/api/etcRtv/bsnVoucher/list) · 그리드 배치 /api/pbdw/specs
 *
 * 탭 (PB DataWindow 그대로 — PbGrid: 칸·순서·합계 줄)
 *   매장별 회수 내역      d_bsn_mst_vcr_rtv
 *   매장별 발행 합계      d_bsn_voucher_sum_rtv
 *   매장별 세부 발행 내역 d_bsn_voucher_rtv
 *   PB '매장별 회수 합계'(d_bsn_mst_vcr_sum_rtv) 탭은 PB 에서도 숨긴 탭(visible=false)이라 옮기지 않음.
 * 조회는 선택된 탭만(PB ue_retrieve). 본사만 검사(PB 브랜드 검사는 주석 처리). 0건이면 PB f_msg(204).
 * 기간: 처음 이번 달 1일 ~ 오늘, 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_1 계산 그대로)
 * [CCSFG 2026-11-13] DataGrid(손으로 옮긴 칸 — 회수 내역에 후불·현/영·봉사료·포인트 없고, 발행 합계·세부 발행 칸이 PB 와 다름) → PbGrid
 */
import React, { useEffect, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const TABS = [
  { key: 'collect', label: '매장별 회수 내역', dw: 'd_bsn_mst_vcr_rtv' },
  { key: 'issueSum', label: '매장별 발행 합계', dw: 'd_bsn_voucher_sum_rtv' },
  { key: 'issueDtl', label: '매장별 세부 발행 내역', dw: 'd_bsn_voucher_rtv' },
];

const BsnVoucherRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [tab, setTab] = useState('collect');
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const cur = TABS.find((t) => t.key === tab);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: TABS.map((t) => t.dw).join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/etcRtv/bsnVoucher/list', {
        kind: tab, h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!d) return;
      setRes((p) => ({ ...p, [tab]: d }));
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.');   // PB f_msg(204)
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const doExcel = () => {
    const r = res[tab];
    if (!r?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel(r, specs, `상품권사용현황_${cur.label.replace(/\s/g, '')}_${dates.fromDate}_${dates.toDate}`);
  };

  const spec = specs[cur.dw];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div className="tab-header">
        {TABS.map((t) => (
          <button key={t.key} type="button" className={`tab-btn ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>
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

export default BsnVoucherRtv;
