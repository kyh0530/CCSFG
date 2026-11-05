/**
 * CustomerStyleRtv – 방문객 유형 분석 (영업분석 > 방문객 유형 분석)
 * PB 원본: w_customer_style_rtv (ccBussiness_Etc.pbl) / 메뉴 m_customer_style_rtv
 * API: backend/business/customer_style_rtv_router.py (/api/customer-style) · 그리드 배치 /api/pbdw/specs
 *
 * 탭1 '방문 유형 분석' : 매장·방문 유형별 방문 횟수·방문객수(1ST·2ND)·할인·매출과 비율 — 매장 전체 가능
 * 탭2 '구매 상품 분석' : 방문 유형 하나를 골라 그 유형 손님이 산 상품 — 매장 1곳 필수
 * 그리드는 PB DataWindow 칸·합계 그대로(PbGrid). 조회는 선택된 탭만(PB 와 같음).
 * 기간: 처음 이번 달 1일 ~ 오늘, 목록 '사용자 선택·오늘·올해·이번달·지난달'(PB ddlb_1 계산 그대로)
 */
import React, { useEffect, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { INPUT_STYLE } from './ClearableInput';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';

/* PB ddlb_1: 사용자 선택·오늘·올해·이번달·지난달 (계산식은 pbTerm.js 에 원본 식과 함께) */
const PRESETS = pbTermPresets(['user', 'today', 'yearOfYesterday', 'monthA', 'lastMonthA']);
const DW = { 1: 'd_customer_style_rtv', 2: 'd_customer_style_goods_rtv' };

const CustomerStyleRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [tab, setTab] = useState(1);
  const [styles, setStyles] = useState([]);
  const [cssId, setCssId] = useState('');
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const ctrl = useRef(null);
  useEffect(() => () => ctrl.current?.abort(), []);

  /* 그리드 배치 (두 탭 한 번에) */
  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: `${DW[1]},${DW[2]}` }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  /* 방문 유형 목록 — PB: 구매 상품 분석 탭에서, 브랜드·매장이 바뀔 때 다시 */
  useEffect(() => {
    if (tab !== 2 || !filters.h_id) return;
    ctrl.current?.abort();
    const c = new AbortController(); ctrl.current = c;
    apiFetchRaw('/api/customer-style/styles', { h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' }, { signal: c.signal })
      .then((d) => { if (d) { setStyles(d); if (!d.some((x) => (x.css_id || '').trim() === cssId)) setCssId(''); } })
      .catch(() => {});
  }, [tab, filters.h_id, filters.s_id, filters.shop_id]);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (tab === 2 && (!filters.shop_id || filters.shop_id === 'ALL')) { showMsg('매장을 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const base = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate };
      const d = tab === 1
        ? await apiFetch('/api/customer-style/list', base)
        : await apiFetch('/api/customer-style/goods', { ...base, css_id: cssId });
      if (d) setRes((p) => ({ ...p, [tab]: d }));
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const doExcel = () => {
    const r = res[tab];
    if (!r?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel(r, specs, `방문객유형분석_${tab === 1 ? '방문유형' : '구매상품'}_${dates.fromDate}_${dates.toDate}`);
  };

  const spec = specs[DW[tab]];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div className="tab-header">
        <button type="button" className={`tab-btn ${tab === 1 ? 'active' : ''}`} onClick={() => setTab(1)}>방문 유형 분석</button>
        <button type="button" className={`tab-btn ${tab === 2 ? 'active' : ''}`} onClick={() => setTab(2)}>구매 상품 분석</button>
      </div>

      {tab === 2 && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 12px', borderBottom: '1px solid #eef0f4', flexWrap: 'wrap' }}>
          <span className="filter-label">방문 유형</span>
          <select value={cssId} onChange={(e) => setCssId(e.target.value)} style={{ ...INPUT_STYLE, width: 180 }}>
            {styles.map((s) => <option key={(s.css_id || '').trim() || '_'} value={(s.css_id || '').trim()}>{s.css_nm}</option>)}
          </select>
          {/* PB st_2 문구 그대로 */}
          <span style={{ fontSize: 12, color: '#b45309' }}>※전체 매출 조희는 시간이 오래 걸릴수 있습니다. 조회 기간을 한달 이내로 설정해주세요.</span>
        </div>
      )}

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

export default CustomerStyleRtv;
