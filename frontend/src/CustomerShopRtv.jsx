/**
 * CustomerShopRtv – 고객 방문 분석 (고객관리 > 고객 방문 분석)
 * PB 원본: w_customer_shop_rtv (ccCustomer.pbl) / 메뉴 m_customer_shop_rtv
 * API: backend/business/customer_shop_rtv_router.py (/api/customer-shop) · 그리드 배치 /api/pbdw/specs
 *
 * 탭 4개(모두 PB 그대로, PbGrid): 고객별 방문 내역 / 방문 세부 내역 / 매장별 방문 내역 / 일자별 합산 내역. 조회는 선택된 탭만.
 * (webCC 의 KPI·차트형 CustomerVisit 대신 PB 그대로 — 2026-10-20 사용자 결정, docs/ccsfg-compare-customer.md)
 * 개인정보: 고객명·전화는 서버에서 가린 값. 권한자에게만 [원본 보기].
 * 엑셀: PB 처럼 고객관리 권한(dpte_admin_yn='Y') 계정에게만 버튼이 보임 (PB open 이벤트).
 * 기간: 처음 오늘 ~ 오늘, 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_1 계산 그대로)
 */
import React, { useEffect, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, todayStr } from './pbTerm';

/* PB ddlb_1: 사용자 선택·오늘·어제·이번달·지난달 (계산식은 pbTerm.js 에 원본 식과 함께) */
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const TABS = [
  { k: 1, label: '고객별 방문 내역', dw: 'd_customer_shop_cs_rtv' },
  { k: 2, label: '방문 세부 내역', dw: 'd_customer_shop_list_rtv' },
  { k: 3, label: '매장별 방문 내역', dw: 'd_customer_shop_shop_rtv' },
  { k: 4, label: '일자별 합산 내역', dw: 'd_customer_shop_day_rtv' },
];

const CustomerShopRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: todayStr(), toDate: todayStr() }));
  const [tab, setTab] = useState(1);
  const [unmask, setUnmask] = useState(false);
  const [canUnmask, setCanUnmask] = useState(false);
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const canExcel = user?.dpte_admin_yn === 'Y';   // PB: sct.dpte_admin_yn <> 'Y' 이면 p_excel.visible = False

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: TABS.map((t) => t.dw).join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const doSearch = async (um = unmask, t = tab) => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/customer-shop/list', {
        tab: t, h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate, unmask: um ? 'Y' : 'N',
      });
      if (d) { setRes((p) => ({ ...p, [t]: d })); setCanUnmask(!!d.can_unmask); }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  // 원본 보기를 바꾸면 이미 조회한 탭의 값이 달라지므로 지운 뒤 지금 탭만 다시 조회
  const toggleUnmask = (v) => { setUnmask(v); if (res[tab]) { setRes({}); doSearch(v); } };

  const doExcel = () => {
    const r = res[tab];
    if (!r?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    const cur = TABS.find((x) => x.k === tab);
    reportToExcel(r, specs, `고객방문분석_${cur.label.replace(/\s/g, '')}_${dates.fromDate}_${dates.toDate}`);
  };

  const spec = specs[TABS.find((x) => x.k === tab).dw];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
        {canUnmask && (
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input type="checkbox" checked={unmask} onChange={(e) => toggleUnmask(e.target.checked)} /> 원본 보기
          </label>
        )}
        {canExcel && <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>}
      </PageToolbar>

      <div className="tab-header">
        {TABS.map((t) => (
          <button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>{t.label}</button>
        ))}
        {(tab === 1 || tab === 2) && <span style={{ marginLeft: 12, fontSize: 12, color: '#6b7280' }}>고객명·전화번호는 가려서 보입니다.</span>}
      </div>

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

export default CustomerShopRtv;
