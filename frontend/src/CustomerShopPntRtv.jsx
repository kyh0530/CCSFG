/**
 * CustomerShopPntRtv – 매장 포인트 현황 (고객관리 > 매장 포인트 현황)
 * PB 원본: w_customer_shop_pnt_rtv (ccCustomer.pbl) / 메뉴 m_customer_shop_pnt_rtv — 조회 전용
 * API: backend/business/customer_shop_pnt_rtv_router.py (/api/customer-shop-pnt) · 그리드 배치 /api/pbdw/specs
 *
 * 탭 4개 (PB 그대로) — 지금 보고 있는 탭만 조회 (PB ue_retrieve)
 *   1 고객별 포인트 합산(기간 없음) / 2 매장별 포인트 합산 / 3 포인트 건별 내역(고객명 검색)
 *   4 매장 고객별 합산 내역(고객ID·고객명·결제 카드 수·매출액·적립P·사용P 검색, 기간 6개월(184일)까지)
 * 검색은 서버가 원래 값으로 (이름을 가려 보내므로) — Enter/[조회] 때 적용. 숫자 검색은 '>3' '<1000' '5'(같음) — PB sle_3~6 그대로
 * 개인정보: 고객명·전화는 가린 값. 권한자에게만 [원본 보기].
 * 기간: 처음 오늘 ~ 오늘, 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_1 계산 그대로)
 */
import React, { useEffect, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, todayStr } from './pbTerm';

const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const TABS = [
  { k: 1, label: '고객별 포인트 합산', dw: 'd_bsn_cs_pnt_shop_rtv' },
  { k: 2, label: '매장별 포인트 합산', dw: 'd_bsn_cs_pnt_shop_term_rtv' },
  { k: 3, label: '포인트 건별 내역', dw: 'd_bsn_cs_pnt_shop_term_list_rtv' },
  { k: 4, label: '매장 고객별 합산 내역', dw: 'd_bsn_cs_pnt_shop_sum_rtv' },
];
const MAX_DAYS = 184;   // PB: DaysAfter(fm, to) > 184 → 6개월 이상 불가
/* 탭4 검색 칸 (PB sle_1~6) */
const T4 = [['kw_id', 'ID 검색', 90], ['kw_nm', '고객명 검색', 110], ['card', '결제 카드수 검색', 120],
  ['amt', '매출액 검색', 110], ['add', '적립P 검색', 100], ['use', '사용P 검색', 100]];
const EMPTY = { kw3: '', kw_id: '', kw_nm: '', card: '', amt: '', add: '', use: '' };
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);

const CustomerShopPntRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: todayStr(), toDate: todayStr() }));
  const [tab, setTab] = useState(1);
  const [kw, setKw] = useState(EMPTY);
  const [unmask, setUnmask] = useState(false);
  const [canUnmask, setCanUnmask] = useState(false);
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: TABS.map((t) => t.dw).join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const doSearch = async (opt = {}) => {
    const t = opt.tab ?? tab;
    const um = opt.unmask ?? unmask;
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (t === 4 && days(dates.fromDate, dates.toDate) > MAX_DAYS) { showMsg('기간 설정은 6개월 이상 할 수 없습니다.', 'warning'); return; }
    const q = { tab: t, h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', unmask: um ? 'Y' : 'N' };
    if (t !== 1) Object.assign(q, { fm_dt: dates.fromDate, to_dt: dates.toDate });
    if (t === 3) q.kw_nm = kw.kw3;
    if (t === 4) T4.forEach(([k]) => { q[k] = kw[k]; });
    setLoading(true);
    try {
      const d = await apiFetch('/api/customer-shop-pnt/list', q);
      if (d) { setRes((p) => ({ ...p, [t]: d })); setCanUnmask(!!d.can_unmask); }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const toggleUnmask = (v) => { setUnmask(v); if (res[tab]) { setRes({}); doSearch({ unmask: v }); } };

  const doExcel = () => {
    const r = res[tab];
    if (!r?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    const cur = TABS.find((x) => x.k === tab);
    reportToExcel(r, specs, `매장포인트현황_${cur.label.replace(/\s/g, '')}${tab === 1 ? '' : `_${dates.fromDate}_${dates.toDate}`}`);
  };

  const cur = TABS.find((x) => x.k === tab);
  const spec = specs[cur.dw];
  const box = (k, ph, w) => (
    <ClearableInput key={k} value={kw[k]} onChange={(e) => setKw((p) => ({ ...p, [k]: e.target.value }))} onClear={() => setKw((p) => ({ ...p, [k]: '' }))}
      onKeyDown={(e) => { if (e.key === 'Enter') doSearch(); }} placeholder={ph} className="placeholder-faint" style={{ ...INPUT_STYLE, width: w }} />
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        {tab !== 1 && <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />}
        {canUnmask && (
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input type="checkbox" checked={unmask} onChange={(e) => toggleUnmask(e.target.checked)} /> 원본 보기
          </label>
        )}
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div className="tab-header">
        {TABS.map((t) => (
          <button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>{t.label}</button>
        ))}
      </div>

      {(tab === 3 || tab === 4) && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 12px', borderBottom: '1px solid #eef0f4', flexWrap: 'wrap' }}>
          {tab === 3 ? box('kw3', '고객명 검색', 140) : T4.map(([k, ph, w]) => box(k, ph, w))}
          <span style={{ fontSize: 12, color: '#6b7280' }}>
            Enter 또는 [조회] 때 적용됩니다.{tab === 4 && ' 숫자는 >3(보다 큼) · <1000(보다 작음) · 5(같음).'}
          </span>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && res[tab]
          ? <PbGrid excelMask spec={spec} data={res[tab]} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default CustomerShopPntRtv;
