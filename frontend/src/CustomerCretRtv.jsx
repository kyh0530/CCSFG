/**
 * CustomerCretRtv – 가입 고객 분석 (고객관리 > 가입 고객 분석)
 * PB 원본: w_customer_cret_rtv (ccCustomer.pbl) / 메뉴 m_customer_cret_rtv
 * API: backend/business/customer_cret_rtv_router.py (/api/customer-cret-rtv) · 그리드 배치 /api/pbdw/specs
 *
 * 탭1 '가입 고객 조회'   : 가입일 기간·고객 분류·전체/가입/탈퇴로 고객 목록 (PB 그리드 그대로, PbGrid)
 * 탭2 '매장별 가입 현황' : 매장별 가입 수·매출·미수·방문 횟수와 비율 (분류·가입 구분은 쓰지 않음 — PB 와 같음)
 * 개인정보: 이름·전화·이메일·메모는 서버에서 가린 값이 온다. 권한자(서버 can_unmask)에게만 [원본 보기]가 보인다(webCC 고객관리와 같은 규칙).
 * 기간: 처음 올해 1월 1일 ~ 오늘, 목록 '사용자 선택·오늘·올해·이번달·지난달'(PB ddlb_term 계산 그대로)
 */
import React, { useEffect, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, recentMonth } from './pbTerm';

/* PB ddlb_term: 사용자 선택·오늘·올해·이번달·지난달 (계산식은 pbTerm.js 에 원본 식과 함께) */
const PRESETS = pbTermPresets(['user', 'today', 'yearOfYesterday', 'monthA', 'lastMonthA']);
const DW = { 1: 'd_customer_cret_rtv', 2: 'd_customer_cret_shop_rtv' };

const CustomerCretRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  // PB em_fm = 'YYYY-01-01'(오늘 기준), em_to = 오늘 → [2026-11-19 사용자 지시] 기본은 최근 한 달(한 달 전 다음날 ~ 오늘). 목록의 '올해'로 PB 처럼 볼 수 있음
  const [dates, setDates] = useState(recentMonth);
  const [tab, setTab] = useState(1);
  const [minors, setMinors] = useState([]);
  const [csmrId, setCsmrId] = useState('');
  const [live, setLive] = useState('A');
  const [unmask, setUnmask] = useState(false);
  const [canUnmask, setCanUnmask] = useState(false);
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const ctrl = useRef(null);
  useEffect(() => () => ctrl.current?.abort(), []);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: `${DW[1]},${DW[2]}` }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  /* 고객 분류 목록 — PB: 브랜드·매장이 바뀔 때 다시 (dw_shop.itemchanged → dw_csmr_ts.ue_retrieve) */
  useEffect(() => {
    if (!filters.h_id) return;
    ctrl.current?.abort();
    const c = new AbortController(); ctrl.current = c;
    apiFetchRaw('/api/customer-cret-rtv/minor-options', { h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' }, { signal: c.signal })
      .then((d) => { if (d) { setMinors(d); if (!d.some((x) => x.csmr_id === csmrId)) setCsmrId(''); } })
      .catch(() => {});
  }, [filters.h_id, filters.s_id, filters.shop_id]);

  const doSearch = async (opt = {}) => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    const um = opt.unmask ?? unmask;
    setLoading(true);
    try {
      const base = { h_id: filters.h_id, s_id: filters.s_id || '', fm_dt: dates.fromDate, to_dt: dates.toDate };
      const d = tab === 1
        ? await apiFetch('/api/customer-cret-rtv/list', { ...base, shop_id: filters.shop_id || 'ALL', csmr_id: csmrId, live_yn: live, unmask: um ? 'Y' : 'N' })
        : await apiFetch('/api/customer-cret-rtv/shop', base);
      if (d) {
        setRes((p) => ({ ...p, [tab]: d }));
        if (tab === 1) setCanUnmask(!!d.can_unmask);
      }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const toggleUnmask = (v) => { setUnmask(v); if (res[1]) doSearch({ unmask: v }); };

  const doExcel = () => {
    const r = res[tab];
    if (!r?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel(r, specs, `가입고객분석_${tab === 1 ? '가입고객' : '매장별'}_${dates.fromDate}_${dates.toDate}`);
  };

  const spec = specs[DW[tab]];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="가입일" presets={PRESETS} />
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div className="tab-header">
        <button type="button" className={`tab-btn ${tab === 1 ? 'active' : ''}`} onClick={() => setTab(1)}>가입 고객 조회</button>
        <button type="button" className={`tab-btn ${tab === 2 ? 'active' : ''}`} onClick={() => setTab(2)}>매장별 가입 현황</button>
      </div>

      {tab === 1 && (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '6px 12px', borderBottom: '1px solid #eef0f4', flexWrap: 'wrap' }}>
          <span className="filter-label">고객 분류</span>
          <select value={csmrId} onChange={(e) => setCsmrId(e.target.value)} style={{ ...INPUT_STYLE, width: 170 }}>
            {minors.map((m) => <option key={m.csmr_id || '_'} value={m.csmr_id}>{m.csmr_nm}</option>)}
          </select>
          <span className="toolbar-radio-group">
            {[['A', '전체'], ['Y', '가입'], ['N', '탈퇴']].map(([v, t]) => (
              <label key={v}><input type="radio" checked={live === v} onChange={() => setLive(v)} /> {t}</label>
            ))}
          </span>
          {canUnmask && (
            <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
              <input type="checkbox" checked={unmask} onChange={(e) => toggleUnmask(e.target.checked)} /> 원본 보기
            </label>
          )}
          <span style={{ fontSize: 12, color: '#6b7280' }}>이름·전화·이메일·메모는 가려서 보입니다.</span>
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

export default CustomerCretRtv;
