/**
 * BsnOrderDetailDialog – 주문 상세 정보 창 (PB w_bsn_dtl_bsn_mst) 공용  [CCSFG 2026-11-26]
 *   탭 상품(d_bg_day_bsn_no) · 결제(d_bc_day_bsn_no) · 할인(d_bd_day_bsn_no) — PbGrid, 표마다 오른쪽 버튼 [엑셀 전환]
 *   base = { h_id, s_id, shop_id(1곳), bsn_dt, bsn_no } · API /api/bsn-mst-day/detail
 * 사용: DayBsnRtv(일 매출 현황) · BmBgBcBdDay(일 매출 통합 현황) — PB 두 창 모두 더블클릭으로 이 창을 연다
 */
import React, { useState, useEffect } from 'react';
import LoadingOverlay from './LoadingOverlay';
import { apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';

export const DETAIL_TABS = [   // PB w_bsn_dtl_bsn_mst 탭 순서·이름
  { kind: 'goods', label: '상품', dw: 'd_bg_day_bsn_no' },
  { kind: 'charge', label: '결제', dw: 'd_bc_day_bsn_no' },
  { kind: 'dst', label: '할인', dw: 'd_bd_day_bsn_no' },
];
export const DETAIL_DWS = DETAIL_TABS.map((t) => t.dw);

/** 주문 상세 정보 창 (PB w_bsn_dtl_bsn_mst) — 탭을 처음 열 때 그 탭만 조회 */
const BsnOrderDetailDialog = ({ base, specs, onClose }) => {
  const [tab, setTab] = useState('goods');
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (res[tab]) return undefined;
    const c = new AbortController();
    setLoading(true); setErr('');
    apiFetchRaw('/api/bsn-mst-day/detail', { ...base, kind: tab }, { signal: c.signal })
      .then((d) => { if (d) setRes((p) => ({ ...p, [tab]: d })); })
      .catch((e) => { if (e.name !== 'AbortError') setErr('조회 오류: ' + e.message); })
      .finally(() => setLoading(false));
    return () => c.abort();
  }, [tab, base, res]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const cur = DETAIL_TABS.find((t) => t.kind === tab);
  return (
    <div style={st.overlay} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={st.modal} role="dialog" aria-label="주문 상세 정보">
        <div style={st.head}>
          <b style={{ fontSize: 15 }}>주문 상세 정보</b>
          <span style={{ fontSize: 12, color: '#6b7280', marginLeft: 10 }}>{base.bsn_dt} · 영수증 {base.bsn_no}</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="tbtn" onClick={onClose}>닫기</button>
        </div>
        <div className="tab-bar" style={{ display: 'flex', gap: 2, padding: '6px 12px 0', borderBottom: '1px solid #e5e7eb' }}>
          {DETAIL_TABS.map((t) => (
            <button type="button" key={t.kind} className={`tab-btn${tab === t.kind ? ' active' : ''}`} onClick={() => setTab(t.kind)}>{t.label}</button>
          ))}
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8, position: 'relative' }}>
          {err && <div style={{ color: '#b42318', fontSize: 12, padding: 8 }}>{err}</div>}
          {specs[cur.dw] && res[tab] && (
            <PbGrid spec={specs[cur.dw]} data={res[tab]} excelName={`주문상세_${cur.label}_${base.bsn_dt}_${base.bsn_no}`} />
          )}
          {res[tab] && !res[tab].rows?.length && <div style={{ padding: 16, color: '#9ca3af', fontSize: 13 }}>{cur.label} 내역이 없습니다.</div>}
          <LoadingOverlay show={loading} />
        </div>
      </div>
    </div>
  );
};

const st = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  modal: { background: '#fff', borderRadius: 10, width: '92vw', maxWidth: 1500, height: '82vh', display: 'flex', flexDirection: 'column', boxShadow: '0 8px 32px rgba(0,0,0,0.25)' },
  head: { display: 'flex', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid #e5e7eb' },
};

export default BsnOrderDetailDialog;
