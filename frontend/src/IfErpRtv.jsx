/**
 * IfErpRtv – ERP 연동 자료 조회 (경영관리 > UNIERP I/F · DUZON I/F)  [CCSFG 2026-11-16]
 * PB 원본: w_if_unierp · w_if_duzon (ccBussiness_Etc.pbl) — 두 메뉴가 이 화면을 sys 로 나눠 씀(IfUnierpRtv.jsx · IfDuzonRtv.jsx)
 * API: backend/business/if_erp_router.py (/api/if-erp/list?kind=) · 표 배치 /api/pbdw/specs (PbGrid — PB 칸·순서 그대로)
 *   UNIERP: 매출현황(결제) d_unierp_if_no1 · 근태관리 d_unierp_if_no2
 *     (영업일보 d_unierp_if_no3 탭은 2026-12-10 뺌 — 신화푸드 회신 '웹에만 영업일보가 나옴'. 서버 kind=unierp3 은 남아 있어 탭 한 줄로 되살릴 수 있다)
 *   DUZON : 출고현황(헤더) d_duzon_if_no1 · 출고현황(디테일) d_duzon_if_no2_j153
 * 조회는 선택된 탭만, 본사만 필수(PB). 기간 처음 7일 전 ~ 오늘, 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_term)
 * 표에서 오른쪽 버튼 → 엑셀 전환 (ERP 에 올릴 자료를 엑셀로 받는 용도)
 */
import React, { useEffect, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, todayStr, ymd, relDate } from './pbTerm';

const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const SYS = {
  unierp: { title: 'UNIERP I/F', tabs: [
    { key: 'unierp1', label: '매출현황(결제)', dw: 'd_unierp_if_no1' },
    { key: 'unierp2', label: '근태관리', dw: 'd_unierp_if_no2' },
  ] },
  duzon: { title: 'DUZON I/F', tabs: [
    { key: 'duzon1', label: '출고현황(헤더)', dw: 'd_duzon_if_no1' },
    { key: 'duzon2', label: '출고현황(디테일)', dw: 'd_duzon_if_no2_j153' },
  ] },
};

const IfErpRtv = ({ user, onClose, sys = 'unierp' }) => {
  const conf = SYS[sys];
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: ymd(relDate(new Date(), -7)), toDate: todayStr() }));   // PB em_fm = 7일 전
  const [tab, setTab] = useState(conf.tabs[0].key);
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const cur = conf.tabs.find((t) => t.key === tab);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: conf.tabs.map((t) => t.dw).join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, [conf]);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/if-erp/list', {
        kind: tab, h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!d) return;
      setRes((p) => ({ ...p, [tab]: d }));
      if (!d.rows?.length) showMsg('조회된 자료가 없습니다.');
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const doExcel = () => {
    const r = res[tab];
    if (!r?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel(r, specs, `${conf.title.replace(/[\s/]/g, '')}_${cur.label}_${dates.fromDate}_${dates.toDate}`);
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
        {conf.tabs.map((t) => (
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

export default IfErpRtv;
