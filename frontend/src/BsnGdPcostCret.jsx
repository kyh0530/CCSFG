/**
 * BsnGdPcostCret – 상품 이익률 분석 (영업분석 > 상품 이익률 분석)  [CCSFG 2026-10-21]
 * PB 원본: w_bsn_gd_pcost_cret (ccBussiness_Etc.pbl) / 메뉴 m_bsn_gd_pcost_cret
 * API: backend/business/bsn_gd_pcost_cret_router.py (/api/bsn-gd-pcost) · 그리드 배치 /api/pbdw/specs
 *
 * 탭 3개 (PB 그대로, PbGrid): 상품 이익률 분석 / 월별 이익률 분석 / 요일별 이익률 분석. 조회는 선택된 탭만.
 * 탭1 저장 (2026-10-23, PB tabpage_1 p_1~p_4): '표준 원가' 칸을 표에서 고침(PbGrid edit — 이익·이익률이 바로 다시 계산됨)
 *   [상품원가 저장]   고친 표준 원가를 상품에 저장 (매장 '전체'면 브랜드 공통 상품)
 *   [매출정산]        저장된 상품 원가를 기간 매출 원가에 — 중분류·소분류로 좁힘(PB dw_gd_ts)
 *   [선택 상품정산]   고른 줄의 표준 원가(저장 전이어도)를 그 상품의 기간 매출 원가에
 *   [레시피 상품정산] 레시피 재료의 기간 매입 단가로 계산한 원가를 기간 매출 원가에
 *   매출 원가를 바꾸는 세 버튼은 매장을 골라야 한다(PB 는 '전체'면 바뀌는 매출이 없음). 권한은 PB 처럼 이 화면을 여는 계정(계정 범위만 검사).
 * 기간: 처음 오늘 ~ 오늘, 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_term)
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, todayStr } from './pbTerm';

const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const TABS = [
  { k: 1, label: '상품 이익률 분석', dw: 'd_bsn_gd_pcost_cret' },
  { k: 2, label: '월별 이익률 분석', dw: 'd_bsn_gd_pcost_mm_rtv' },
  { k: 3, label: '요일별 이익률 분석', dw: 'd_bsn_gd_pcost_wd_rtv' },
];

const BsnGdPcostCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: todayStr(), toDate: todayStr() }));
  const [tab, setTab] = useState(1);
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  // 탭1 저장 — 고친 표준 원가 { gd_id: 값 }, 고른 상품, 매출정산 분류(PB dw_gd_ts)
  const [edits, setEdits] = useState({});
  const [selGd, setSelGd] = useState(null);
  const [cls, setCls] = useState({ gdmj_id: '', gdmr_id: '' });
  const [majors, setMajors] = useState([]);
  const [minors, setMinors] = useState([]);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const clsShop = filters.shop_id || 'ALL';

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: TABS.map((t) => t.dw).join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/bsn-gd-pcost/list', {
        tab, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (d) {
        setRes((p) => ({ ...p, [tab]: d }));
        if (tab === 1) { setEdits({}); setSelGd(null); }
      }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  /* 분류 목록 — 기존 API 재사용(매출 상품 현황과 같은 /api/stt_bsn_gd/goods-major·goods-minor) */
  useEffect(() => {
    setCls({ gdmj_id: '', gdmr_id: '' }); setMajors([]);
    if (!filters.h_id || !filters.s_id) return undefined;
    const ctrl = new AbortController();
    apiFetchRaw('/api/stt_bsn_gd/goods-major', { h_id: filters.h_id, s_id: filters.s_id, shop_id: clsShop, gdh_id: '' }, { signal: ctrl.signal })
      .then((d) => setMajors(d || [])).catch(() => { if (!ctrl.signal.aborted) setMajors([]); });
    return () => ctrl.abort();
  }, [filters.h_id, filters.s_id, clsShop]);
  useEffect(() => {
    setCls((p) => ({ ...p, gdmr_id: '' })); setMinors([]);
    if (!filters.h_id || !filters.s_id || !cls.gdmj_id) return undefined;
    const ctrl = new AbortController();
    apiFetchRaw('/api/stt_bsn_gd/goods-minor', { h_id: filters.h_id, s_id: filters.s_id, shop_id: clsShop, gdmj_id: cls.gdmj_id }, { signal: ctrl.signal })
      .then((d) => setMinors(d || [])).catch(() => { if (!ctrl.signal.aborted) setMinors([]); });
    return () => ctrl.abort();
  }, [filters.h_id, filters.s_id, clsShop, cls.gdmj_id]);

  // 표에 보이는 탭1 자료 = 조회 결과 + 고친 표준 원가 (PB 계산식이 다시 계산됨)
  const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '')); return String(v ?? '').trim() === '' ? 0 : Number.isNaN(n) ? v : n; };
  const view1 = useMemo(() => {
    const r = res[1];
    if (!r || !Object.keys(edits).length) return r;
    return { ...r, rows: r.rows.map((x) => (x.gd_id in edits ? { ...x, gd_pcost: num(edits[x.gd_id]) } : x)) };
  }, [res, edits]); // eslint-disable-line react-hooks/exhaustive-deps
  const onEdit = useCallback((row, key, v) => { if (key === 'gd_pcost') setEdits((p) => ({ ...p, [row.gd_id]: v })); }, []);
  const changed = () => (res[1]?.rows || []).filter((x) => x.gd_id in edits && num(edits[x.gd_id]) !== Number(x.gd_pcost ?? 0));

  const base = () => ({ h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id || '', shop_id: filters.shop_id || 'ALL',
    fm_dt: dates.fromDate, to_dt: dates.toDate });
  const ask = (message, run) => setConfirmDlg({
    show: true, message,
    onOk: async () => {
      closeConfirm(); setLoading(true);
      try { await run(); } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    },
  });
  const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });
  const reload = async () => {   // PB Event ue_retrieve()
    const d = await apiFetchRaw('/api/bsn-gd-pcost/list', { tab: 1, ...base() });
    if (d) { setRes((p) => ({ ...p, 1: d })); setEdits({}); }
  };
  const precheck = (needShop) => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return false; }     // PB f_msg(403)
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return false; }   // PB f_msg(402)
    if (!res[1]) { showMsg('조회를 먼저 하세요.', 'warning'); return false; }
    if (needShop && (!filters.shop_id || filters.shop_id === 'ALL')) { showMsg('매장을 선택하세요. 매출 정산은 매장별로 합니다.', 'warning'); return false; }
    return true;
  };

  /* PB p_1 [상품원가] */
  const doSavePcost = () => {
    if (!precheck(false)) return;
    const rows = changed();
    if (!rows.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
    ask('변경된 상품 원가를 저장하시겠습니까?', async () => {
      const d = await post('/api/bsn-gd-pcost/pcost/save', { ...base(),
        rows: rows.map((x) => ({ gd_id: x.gd_id, goods_gd_nm: x.goods_gd_nm, gd_pcost: edits[x.gd_id] })) });
      showMsg(`저장했습니다. (${d?.updated ?? 0}건)`, 'success');
      await reload();
    });
  };
  /* PB p_2 [매출정산] */
  const doApplySales = () => {
    if (!precheck(true)) return;
    const warn = changed().length ? ' (표에서 고친 원가는 아직 저장 전입니다. [상품원가 저장]을 먼저 해야 반영됩니다.)' : '';
    ask(`저장된 상품원가를 매출에 반영 하시겠습니까?${warn}`, async () => {
      const d = await post('/api/bsn-gd-pcost/apply/sales', { ...base(), ...cls });
      showMsg(`이익률 반영이 완료 되었습니다. (${d?.updated ?? 0}줄)`, 'success');
      await reload();
    });
  };
  /* PB p_3 [선택 상품정산] — 고른 줄의 보이는 표준 원가 */
  const doApplyOne = () => {
    if (!precheck(true)) return;
    const row = (view1?.rows || []).find((x) => x.gd_id === selGd);
    if (!row) { showMsg('정산할 상품 줄을 먼저 누르세요.', 'warning'); return; }
    ask(`${row.goods_gd_nm || row.gd_id} 선택 상품원가를 매출 정산 하시겠습니까?`, async () => {
      const d = await post('/api/bsn-gd-pcost/apply/one', { ...base(), gd_id: row.gd_id, gd_pcost: row.gd_pcost });
      showMsg(`선택된 상품원가가 반영 되었습니다. (${d?.updated ?? 0}줄)`, 'success');
      await reload();
    });
  };
  /* PB p_4 [레시피 상품정산] */
  const doApplyRecipe = () => {
    if (!precheck(true)) return;
    ask('레시피 상품의 원가를 자동 산출 하시겠습니까?', async () => {
      const d = await post('/api/bsn-gd-pcost/apply/recipe', base());
      showMsg(`이익률 반영이 완료 되었습니다. (${d?.updated ?? 0}줄)`, 'success');
      await reload();
    });
  };

  const doExcel = () => {
    const r = res[tab];
    if (!r?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    const cur = TABS.find((x) => x.k === tab);
    reportToExcel(r, specs, `상품이익률분석_${cur.label.replace(/\s/g, '')}_${dates.fromDate}_${dates.toDate}`);
  };

  const spec = specs[TABS.find((x) => x.k === tab).dw];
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
          <button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>{t.label}</button>
        ))}
      </div>

      {tab === 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '6px 10px', borderBottom: '1px solid #e5e7eb' }}>
          <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doSavePcost}>상품원가 저장</button>
          <span style={{ width: 1, height: 18, background: '#d1d5db', margin: '0 4px' }} />
          <span className="filter-label">매출정산 분류</span>
          <select value={cls.gdmj_id} onChange={(e) => setCls({ gdmj_id: e.target.value, gdmr_id: '' })} style={{ ...INPUT_STYLE, width: 120 }}>
            <option value="">(중분류 전체)</option>
            {majors.map((m) => <option key={m.gdmj_id} value={m.gdmj_id}>{m.gdmj_nm}</option>)}
          </select>
          <select value={cls.gdmr_id} onChange={(e) => setCls((p) => ({ ...p, gdmr_id: e.target.value }))} style={{ ...INPUT_STYLE, width: 120 }} disabled={!cls.gdmj_id}>
            <option value="">(소분류 전체)</option>
            {minors.map((m) => <option key={m.gdmr_id} value={m.gdmr_id}>{m.gdmr_nm}</option>)}
          </select>
          <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doApplySales}>매출정산</button>
          <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doApplyOne}>선택 상품정산</button>
          <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doApplyRecipe}>레시피 상품정산</button>
          <span style={{ fontSize: 12, color: '#6b7280' }}>표준 원가 칸을 고친 뒤 [상품원가 저장] · 줄을 눌러 고른 뒤 [선택 상품정산]</span>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && res[tab]
          ? (tab === 1
            ? <PbGrid spec={spec} data={view1} edit={{ cols: { gd_pcost: { num: true } }, onChange: onEdit }}
                onRowClick={(r) => setSelGd(r.gd_id)} selected={(r) => r.gd_id === selGd} />
            : <PbGrid spec={spec} data={res[tab]} />)
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnGdPcostCret;
