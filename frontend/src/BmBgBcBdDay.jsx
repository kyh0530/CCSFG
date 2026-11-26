/**
 * BmBgBcBdDay – 일 매출 통합 현황 (매출분석, PB 메뉴 m_bm_bg_bc_bd_day)  [CCSFG 2026-11-26 PB 양식으로 다시 짬]
 *
 * PB 원본 w_bm_bg_bc_bd_day: 브랜드·매장(전체 가능)·기간(사용자지정·오늘·어제·이번달·지난달) → d_bm_bg_bc_bd_day
 *   [POS 검색] 칸: 결제 POS(b_crg_pos_id)에 그 글자가 든 줄만 (PB ue_filter)
 *   줄 더블클릭 → 주문 상세 정보(상품·결제·할인) — 일 매출 현황과 같은 창(BsnOrderDetailDialog)
 *     PB 는 시작일·위쪽 매장으로 열어 기간·매장 전체일 때 엉뚱한 자료가 나왔다 → 그 줄의 영업일로 열고, 매장 전체면 매장을 고르라고 안내
 * 신화푸드 회신(2026-11-24): 팝업 너무 단순·리포트 저장 안 됨 → PB 창 그대로·표마다 [엑셀 전환]. 전에 있던 오른쪽 영수증 칸(webCC)은 PB 에 없어 뺐다
 * API: /api/bm-bg-bc-bd-day-pb/list · 주문 상세 /api/bsn-mst-day/detail
 */
import React, { useState, useCallback, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import DateRangePicker, { getToday } from './DateRangePicker';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import { pbTermPresets, firstOfMonth } from './pbTerm';
import BsnOrderDetailDialog, { DETAIL_DWS } from './BsnOrderDetailDialog';

const DW = 'd_bm_bg_bc_bd_day';
const DWS = [DW, ...DETAIL_DWS];
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);

const BmBgBcBdDay = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  // PB em_fm constructor = 이번 달 1일, em_to = 오늘
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: getToday() }));
  const [pos, setPos] = useState('');
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [detail, setDetail] = useState(null);
  const specs = usePbSpecs(DWS);
  const showMsg = (m, t = 'warning') => { setAlertMsg(m); setAlertType(t); };

  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bm-bg-bc-bd-day-pb/list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!d) return;
      setRes(d);
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally { setLoading(false); }
  }, [filters, dates, apiFetch]);

  const onButton = (k) => { if (k === 'search') doSearch(); else if (k === 'close') onClose?.(); };
  const posFilter = useMemo(() => {
    const k = pos.trim().toUpperCase();
    return k ? (r) => String(r.b_crg_pos_id ?? '').toUpperCase().includes(k) : undefined;
  }, [pos]);
  const openDetail = (row) => {
    if (!row || row.bsn_no == null) return;
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('주문 상세는 위쪽에서 매장을 고른 뒤 더블클릭하세요.'); return; }
    setDetail({ h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, bsn_dt: String(row.bsn_dt || dates.fromDate).slice(0, 10), bsn_no: row.bsn_no });
  };

  const spec = specs[DW];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} presets={PRESETS} />
        <ClearableInput value={pos} onChange={(e) => setPos(e.target.value)} onClear={() => setPos('')}
          placeholder="POS 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 120 }} />
      </PageToolbar>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && res
          ? <PbGrid spec={spec} data={res} filter={posFilter} excelName={`일매출통합현황_${dates.fromDate}_${dates.toDate}`}
              onCellDblClick={(row) => openDetail(row)} />
          : <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>
      {detail && <BsnOrderDetailDialog base={detail} specs={specs} onClose={() => setDetail(null)} />}
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BmBgBcBdDay;
