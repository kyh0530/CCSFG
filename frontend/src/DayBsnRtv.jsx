/**
 * DayBsnRtv – 일 매출 현황 (매출분석, PB 메뉴 m_54 → PAGE_MAP m_day_bsn_rtv)  [CCSFG 2026-11-26 PB 양식으로 다시 짬]
 *
 * PB 원본 w_bsn_mst_day: 브랜드·매장(1곳)·날짜 → d_bm_day, '전체취소 내역' 포함/제외(제외 = live_yn 'Y' 만, PB SetFilter)
 *   줄 더블클릭 → w_bsn_dtl_bsn_mst '주문 상세 정보' 탭 상품(d_bg_day_bsn_no) · 결제(d_bc_day_bsn_no) · 할인(d_bd_day_bsn_no)
 * 신화푸드 회신(2026-11-24): 항목명·순서·정렬 CC 기준 / 팝업이 너무 단순 / 리포트 저장 안 됨
 *   → 표는 PbGrid(PB 칸 이름·순서·정렬·합계 그대로), 표마다 오른쪽 버튼 [엑셀 전환]
 * API: backend/business/bsn_mst_day_router.py (/api/bsn-mst-day) · 배치 /api/pbdw/specs
 */
import React, { useState, useEffect, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { SingleDatePicker, getToday } from './DateRangePicker';
import { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import BsnOrderDetailDialog, { DETAIL_DWS } from './BsnOrderDetailDialog';

const DW_MAIN = 'd_bm_day';
const DWS = [DW_MAIN, ...DETAIL_DWS];
const liveOnly = (r) => String(r.live_yn ?? '').toUpperCase() === 'Y';   // PB rb_2 '제외': live_yn = 'Y'

const DayBsnRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [bsnDt, setBsnDt] = useState(getToday());
  const [cancelIncl, setCancelIncl] = useState(true);   // PB rb_1 '포함'(처음 켜짐) / rb_2 '제외'
  const [res, setRes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [detail, setDetail] = useState(null);
  const showMsg = (m, t = 'warning') => { setAlertMsg(m); setAlertType(t); };

  const specs = usePbSpecs(DWS);

  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bsn-mst-day/list', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, bsn_dt: bsnDt });
      if (!d) return;
      setRes(d);
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');   // PB f_msg 204
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally { setLoading(false); }
  }, [filters, bsnDt, apiFetch]);

  const onButton = (k) => { if (k === 'search') doSearch(); else if (k === 'close') onClose?.(); };
  const openDetail = useCallback((row) => {
    if (!row || row.bsn_no == null) return;
    setDetail({ h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, bsn_dt: bsnDt, bsn_no: row.bsn_no });
  }, [filters, bsnDt]);

  const spec = specs[DW_MAIN];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
        <div className="toolbar-date"><span>날짜</span><SingleDatePicker value={bsnDt} onChange={setBsnDt} /></div>
        <span className="filter-label">전체취소 내역</span>
        <div className="toolbar-radio-group">
          <label><input type="radio" checked={cancelIncl} onChange={() => setCancelIncl(true)} /><span>포함</span></label>
          <label><input type="radio" checked={!cancelIncl} onChange={() => setCancelIncl(false)} /><span>제외</span></label>
        </div>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#2563eb' }}>※내역 더블클릭 시 상세 내역을 확인 할 수 있습니다.</span>
      </PageToolbar>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && res
          ? <PbGrid spec={spec} data={res} filter={cancelIncl ? undefined : liveOnly} excelName={`일매출현황_${bsnDt}`}
              onCellDblClick={(row) => openDetail(row)} />
          : <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>
      {detail && <BsnOrderDetailDialog base={detail} specs={specs} onClose={() => setDetail(null)} />}
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default DayBsnRtv;
