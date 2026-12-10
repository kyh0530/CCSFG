/**
 * KakaoGiftRtv – 카카오톡 상품권 현황 (영업분석, PB 메뉴 m_kakao_bsn_crg_rtv)  [CCSFG 2026-12-10 PB 양식으로 다시 짬]
 * PB 원본: w_kakao_bsn_crg_rtv (ccBussiness_Etc.pbl)
 * API: backend/etcRtv/KakaoGiftRtv_router.py (/api/etcRtv/kakaoGift/list?kind=) · 표 배치 /api/pbdw/specs
 *
 *   매장별 합계 · 세부내역 · 정산 자료 · 정산 세부 자료 (정산 두 탭은 본사 SHINHWA 만 — PB open)
 *   위쪽 매장정보 검색: 모든 탭 ('!' 로 시작하면 제외), 전체·상품권(COOP)·금액권(PAYS): 세부내역만 (PB 다른 탭은 주석 처리)
 *   세부내역 전체·정상(처음)·취소 = 취소 여부(live_yn Y/N) — 승인 상태(L/C)가 아니다
 * 신화푸드 회신(2026-12-10): 세부내역 '정상' 한 건 더·대행사 이름·정산 자료 항목 순서·정산 세부에 없는 칸 → PbGrid 로 PB 그대로
 *   매장별 합계 '사용 총 합계'(compute_7)는 PB 양식의 계산식이 주석 처리돼 늘 빈칸이라 뺐다 (2026-12-10 사용자 지시)
 */
import React, { useCallback, useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

const TABS = [
  { key: 'shopSum', label: '매장별 합계', dw: 'd_kakao_bsn_crg_shop_sum', hide: ['compute_7'] },
  { key: 'detail', label: '세부내역', dw: 'd_kakao_bsn_crg' },
  { key: 'settlement', label: '정산 자료', dw: 'd_kakao_stt_bsn_crg', sh: true },
  { key: 'settlementDetail', label: '정산 세부 자료', dw: 'd_kakao_bsn_crg_dtl', sh: true },
];
const DWS = TABS.map((t) => t.dw);
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);

const KakaoGiftRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [tab, setTab] = useState('shopSum');
  const [vcr, setVcr] = useState('ALL');    // PB rb_4~6
  const [live, setLive] = useState('Y');    // PB rb_1~3 (처음 정상)
  const [memo, setMemo] = useState('');     // PB sle_1
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (m, t = 'warning') => { setAlertMsg(m); setAlertType(t); };
  const specs = usePbSpecs(DWS);
  const tabs = TABS.filter((t) => !t.sh || String(user?.h_id || filters.h_id).toUpperCase() === 'SHINHWA');
  const cur = TABS.find((t) => t.key === tab);

  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/etcRtv/kakaoGift/list', {
        kind: tab, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!d) return;
      setRes((p) => ({ ...p, [tab]: d }));
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info');
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally { setLoading(false); }
  }, [filters, dates, tab, apiFetch]);

  const rowFilter = useMemo(() => {
    const q = memo.trim();
    const not = q.startsWith('!');
    const k = (not ? q.slice(1) : q).toUpperCase();
    const dtl = tab === 'detail';
    if (!k && !(dtl && (live !== 'ALL' || vcr !== 'ALL'))) return undefined;
    return (r) => (!k || String(r.shop_memo ?? '').toUpperCase().includes(k) !== not)
      && (!dtl || ((live === 'ALL' || r.bsn_crg_live_yn === live) && (vcr === 'ALL' || String(r.card_info_card_nm ?? '').trim() === vcr)));
  }, [memo, tab, live, vcr]);

  const radios = (name, v, set, items) => (
    <div className="toolbar-radio-group">
      {items.map(([k, l]) => <label key={k}><input type="radio" name={name} checked={v === k} onChange={() => set(k)} /><span>{l}</span></label>)}
    </div>
  );
  const onButton = (k) => { if (k === 'search') doSearch(); else if (k === 'close') onClose?.(); };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} presets={PRESETS} />
        <ClearableInput value={memo} onChange={(e) => setMemo(e.target.value)} onClear={() => setMemo('')} placeholder="매장정보 검색"
          className="placeholder-faint" style={{ ...INPUT_STYLE, width: 130 }} />
      </PageToolbar>
      <div className="tab-header">
        {tabs.map((t) => <button type="button" key={t.key} className={`tab-btn ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>)}
      </div>
      {tab === 'detail' && (
        <div style={{ display: 'flex', gap: 12, padding: '6px 10px', borderBottom: '1px solid #e5e7eb' }}>
          {radios('kkLive', live, setLive, [['ALL', '전체'], ['Y', '정상'], ['N', '취소']])}
          {radios('kkVcr', vcr, setVcr, [['ALL', '전체'], ['COOP', '상품권'], ['PAYS', '금액권']])}
        </div>
      )}
      {cur.sh && <div style={{ padding: '6px 10px', fontSize: 12, color: '#4b5563' }}>※ 표 제목이 파란색이면 PAYS, 검은색이면 큐브 자료입니다.</div>}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {specs[cur.dw] && res[tab]
          ? <PbGrid key={tab} spec={specs[cur.dw]} data={res[tab]} hide={cur.hide} filter={rowFilter} excelName={`카카오톡상품권_${cur.label}_${dates.fromDate}_${dates.toDate}`} />
          : <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default KakaoGiftRtv;
