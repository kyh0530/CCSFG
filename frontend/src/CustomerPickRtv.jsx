/**
 * CustomerPickRtv – '왼쪽 고객 찾기 + 오른쪽 탭' 고객 조회 화면 공통  [CCSFG 2026-10-20]
 * 사용: CustomerBsnGoodsRtv(구매 내역 분석) · CustomerTickRtv(고객 선/미수 현황) · CustomerPntRtv(고객 포인트 현황)
 *       — PB ccCustomer.pbl 의 w_customer_bsn_goods_rtv · w_customer_tick_rtv · w_customer_pnt_rtv 가 같은 틀(dw_cs d_customer_rtv + 탭 2개)
 * API: 공통 /api/customer-pick (customers·goods — backend/business/customer_pick_router.py) + 화면별 cfg.entriesUrl
 *      분류 목록 /api/customer-cret-rtv/minor-options
 *
 * 왼쪽: 고객 찾기 — 고객 분류·고객명·전화번호(+ cfg.idSearch 고객ID, cfg.liveRadio 전체/가입/탈퇴)로 서버에서 찾음(가린 값, 최대 10만 명 — 서버 MAX_PICK_ROWS).
 *       PB 는 브랜드 고객 전부를 불러와 화면에서 거름. 한 명만 나오면 바로 선택(PB ue_setfilter). 줄을 누르면 오른쪽 탭 조회.
 * 오른쪽 탭1 cfg.tab1Label : 고객 한 줄(cfg.dwOne) + 내역(cfg.dwEntry)
 *       탭2 '구매 상품 합계' : 기간 동안 산 상품, 매장별 소계(d_customer_entry_goods_rtv)
 * 기간: cfg.datesTop 이면 위쪽(두 탭 공통, PB 고객 선/미수 현황), 아니면 탭2 안에만(PB 구매 내역 분석·고객 포인트 현황)
 * 개인정보: 이름·전화·이메일·메모는 서버에서 가린 값. 권한자에게만 [원본 보기].
 *
 * cfg = { menuId, excelName, tab1Label, dwOne, dwEntry, entriesUrl, entriesArgs(base, cs, dates) → 쿼리,
 *         datesTop?, idSearch?, liveRadio? }
 */
import React, { useEffect, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, todayStr } from './pbTerm';
import { numFmt } from './formatUtils';

/* PB ddlb_term: 사용자 선택·오늘·어제·이번달·지난달 */
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const DW_GOODS = 'd_customer_entry_goods_rtv';
const CS_COLS = [
  { key: 'cs_id', label: 'ID', width: 80 },
  { key: 'cs_nm', label: '고객명', width: 80 },
  { key: 'cs_mst_tel', label: '전화번호', width: 110 },
  { key: 'cs_avb_pnt', label: '유효 포인트', width: 80, type: 'num', format: (v) => (v == null ? '' : numFmt(v)) },
];
const LIVE = [['A', '전체'], ['Y', '가입'], ['N', '탈퇴']];   // PB rb_1~3

const CustomerPickRtv = ({ user, onClose, cfg }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [minors, setMinors] = useState([]);
  const [csmrId, setCsmrId] = useState('');
  const [kwNm, setKwNm] = useState('');
  const [kwTel, setKwTel] = useState('');
  const [kwId, setKwId] = useState('');
  const [live, setLive] = useState('A');
  const [unmask, setUnmask] = useState(false);
  const [canUnmask, setCanUnmask] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [truncated, setTruncated] = useState(false);
  const [searched, setSearched] = useState(false);
  const [sel, setSel] = useState(null);
  const [tab, setTab] = useState(1);
  const [dates, setDates] = useState(() => ({ fromDate: todayStr(), toDate: todayStr() }));
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const detailCtrl = useRef(null);
  const minorCtrl = useRef(null);
  useEffect(() => () => { detailCtrl.current?.abort(); minorCtrl.current?.abort(); }, []);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: [cfg.dwOne, cfg.dwEntry, DW_GOODS].join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, [cfg.dwOne, cfg.dwEntry]);

  /* 고객 분류 목록 — 브랜드·매장이 바뀔 때 다시 (PB dw_shop.itemchanged), 고객 목록도 비움 */
  useEffect(() => {
    setCustomers([]); setSel(null); setRes({}); setSearched(false);
    if (!filters.h_id) return;
    minorCtrl.current?.abort();
    const c = new AbortController(); minorCtrl.current = c;
    apiFetchRaw('/api/customer-cret-rtv/minor-options', { h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' }, { signal: c.signal })
      .then((d) => { if (d) { setMinors(d); if (!d.some((x) => x.csmr_id === csmrId)) setCsmrId(''); } })
      .catch(() => {});
  }, [filters.h_id, filters.s_id, filters.shop_id]);

  const base = () => ({ h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' });

  const loadDetail = async (cs, t = tab, um = unmask) => {
    if (!cs) return;
    detailCtrl.current?.abort();
    const c = new AbortController(); detailCtrl.current = c;
    setLoading(true);
    try {
      const d = t === 1
        ? await apiFetchRaw(cfg.entriesUrl, { ...cfg.entriesArgs(base(), cs, dates), unmask: um ? 'Y' : 'N' }, { signal: c.signal })
        : await apiFetchRaw('/api/customer-pick/goods', { ...base(), cs_id: cs.cs_id, fm_dt: dates.fromDate, to_dt: dates.toDate }, { signal: c.signal });
      if (d) setRes((p) => ({ ...p, [t]: d }));
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const doSearch = async (opt = {}) => {
    const um = opt.unmask ?? unmask;
    const lv = opt.live ?? live;
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/customer-pick/customers', {
        ...base(), csmr_id: csmrId, kw_nm: kwNm, kw_tel: kwTel,
        kw_id: cfg.idSearch ? kwId : '', live: cfg.liveRadio ? lv : 'A', unmask: um ? 'Y' : 'N',
      });
      if (!d) return;
      const rows = (d.rows || []).map((r, i) => ({ ...r, _uid: i + 1 }));
      setCustomers(rows); setTruncated(!!d.truncated); setCanUnmask(!!d.can_unmask); setSearched(true);
      // 한 명이면 바로 선택(PB), 아니면 선택했던 고객이 남아 있으면 유지
      const keep = rows.length === 1 ? rows[0] : rows.find((r) => r.cs_id === sel?.cs_id);
      setSel(keep || null); setRes({});
      if (keep) loadDetail(keep, tab, um);
    } catch (e) {
      showMsg('고객 조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const pick = (row) => { setSel(row); setRes({}); loadDetail(row); };
  const changeTab = (t) => { setTab(t); if (sel && !res[t]) loadDetail(sel, t); };
  const toggleUnmask = (v) => { setUnmask(v); if (searched) doSearch({ unmask: v }); };
  const changeLive = (v) => { setLive(v); if (searched) doSearch({ live: v }); };

  const doExcel = () => {
    const r = tab === 1 ? res[1]?.entry : res[2];
    if (!r?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    reportToExcel(r, specs, `${cfg.excelName}_${tab === 1 ? cfg.tab1Label.replace(/\s/g, '') : '구매상품합계'}_${sel?.cs_id || ''}`);
  };

  const kwInput = (val, set, ph, w = 150) => (
    <ClearableInput value={val} onChange={(e) => set(e.target.value)} onClear={() => set('')}
      onKeyDown={(e) => { if (e.key === 'Enter') doSearch(); }}
      placeholder={ph} className="placeholder-faint" style={{ ...INPUT_STYLE, width: w }} />
  );
  const datePicker = <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        {cfg.datesTop && datePicker}
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        {/* 왼쪽: 고객 찾기 */}
        <div style={{ width: 380, flexShrink: 0, display: 'flex', flexDirection: 'column', borderRight: '1px solid #e5e7eb' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, borderBottom: '1px solid #eef0f4' }}>
            <select value={csmrId} onChange={(e) => setCsmrId(e.target.value)} style={{ ...INPUT_STYLE, width: '100%' }}>
              {minors.map((m) => <option key={m.csmr_id || '_'} value={m.csmr_id}>{m.csmr_nm}</option>)}
            </select>
            <div style={{ display: 'flex', gap: 6 }}>
              {kwInput(kwNm, setKwNm, '고객명 검색')}
              {kwInput(kwTel, setKwTel, '전화번호 검색')}
            </div>
            {(cfg.idSearch || cfg.liveRadio) && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                {cfg.idSearch && kwInput(kwId, setKwId, '고객ID 검색', 150)}
                {cfg.liveRadio && LIVE.map(([v, label]) => (
                  <label key={v} style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
                    <input type="radio" name={`${cfg.menuId}_live`} checked={live === v} onChange={() => changeLive(v)} /> {label}
                  </label>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#6b7280' }}>
              <span>검색어를 넣고 Enter 또는 [조회]</span>
              <span style={{ flex: 1 }} />
              {canUnmask && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', color: '#374151' }}>
                  <input type="checkbox" checked={unmask} onChange={(e) => toggleUnmask(e.target.checked)} /> 원본 보기
                </label>
              )}
            </div>
            {truncated && <div style={{ fontSize: 12, color: '#b45309' }}>고객이 많아 10만 명까지만 보입니다. 이름·전화번호로 좁혀 주세요.</div>}
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid excelMask menuId={cfg.menuId} gridId="dw_cs" columns={CS_COLS} data={customers} showFooter={false}
              onRowClick={(row) => pick(row)} excelName="고객목록"
              emptyMessage={searched ? '찾는 고객이 없습니다.' : '조회 버튼을 눌러 고객을 찾으세요.'} />
          </div>
        </div>

        {/* 오른쪽: 탭 */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <div className="tab-header">
            <button type="button" className={`tab-btn ${tab === 1 ? 'active' : ''}`} onClick={() => changeTab(1)}>{cfg.tab1Label}</button>
            <button type="button" className={`tab-btn ${tab === 2 ? 'active' : ''}`} onClick={() => changeTab(2)}>구매 상품 합계</button>
            {sel && <span style={{ marginLeft: 12, fontSize: 12, color: '#374151' }}>선택: <b>{sel.cs_nm}</b> ({sel.cs_id})</span>}
          </div>
          {tab === 2 && !cfg.datesTop && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 12px', borderBottom: '1px solid #eef0f4' }}>
              {datePicker}
              <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={() => loadDetail(sel, 2)} disabled={!sel}>기간 조회</button>
            </div>
          )}
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
            {!sel && <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>왼쪽에서 고객을 고르세요.</div>}
            {sel && tab === 1 && specs[cfg.dwOne] && res[1] && (
              <>
                <PbGrid excelMask spec={specs[cfg.dwOne]} data={res[1].one} />
                <div style={{ height: 10 }} />
                <PbGrid excelMask spec={specs[cfg.dwEntry]} data={res[1].entry} />
              </>
            )}
            {sel && tab === 2 && res[2] && !res[2].rows?.length && (
              <div style={{ padding: 24, color: '#6b7280', fontSize: 13 }}>이 기간에 산 상품이 없습니다. 산 날짜가 들어가도록 기간을 바꿔 주세요. (포인트만 소멸·적립된 날은 산 상품이 없습니다)</div>
            )}
            {sel && tab === 2 && specs[DW_GOODS] && res[2]?.rows?.length > 0 && <PbGrid excelMask spec={specs[DW_GOODS]} data={res[2]} />}
          </div>
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default CustomerPickRtv;
