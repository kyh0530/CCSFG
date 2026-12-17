/**
 * CustomerShopTickRtv – 매장 선/미수 현황 (고객관리 > 매장 선/미수 현황)
 * PB 원본: w_customer_shop_tick_rtv (+ 팝업 w_customer_shop_tick_rtv_pop) (ccCustomer.pbl) / 메뉴 m_customer_shop_tick_rtv
 * API: backend/business/customer_shop_tick_rtv_router.py (/api/customer-shop-tick) · 그리드 배치 /api/pbdw/specs
 *
 * 탭 5개 (PB 그대로, webCC CustomerCredit 대신 — 2026-10-20 사용자 결정, docs/ccsfg-compare-customer.md)
 *   1 미수 고객 내역(기간 없음) / 2 매장별 미수 내역(브랜드 필수) / 3 미수 세부 내역(결제수단 체크·고객명, 줄마다 [내역보기] → 팝업)
 *   4 고객별 잔액현황(0원 제외 체크·고객명) / 5 월별 내역(매장 × 날짜 교차표 → DataGrid)
 * 고객명·체크 거르기는 서버가 원래 값으로 (이름을 가려 보내므로). 체크는 바꾸면 바로, 고객명은 Enter/[조회] 때.
 * 개인정보: 고객명·전화·이관 대상 이름은 가린 값. 권한자에게만 [원본 보기].
 * 기간: 처음 오늘 ~ 오늘(탭5 는 이번 달), 목록 '사용자 선택·오늘·어제·이번달·지난달'(PB ddlb_1 계산 그대로)
 */
import React, { useEffect, useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import MonthPicker from './MonthPicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { reportToExcel } from './pbdw/pbPrint';
import { pbTermPresets, todayStr } from './pbTerm';
import { numFmt } from './formatUtils';

const MENU_ID = 'm_customer_shop_tick_rtv';
const TICK_MASK = { extra: { trans_nm: 'name' } };   // 엑셀 전환: 이관 대상 고객 이름도 가림 (서버 _EXTRA_MASK 와 같음)
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const TABS = [
  { k: 1, label: '미수 고객 내역', dw: 'd_bsn_cs_tick_shop_rtv' },
  { k: 2, label: '매장별 미수 내역', dw: 'd_bsn_cs_tick_shop_term_rtv' },
  { k: 3, label: '미수 세부 내역', dw: 'd_bsn_cs_tick_shop_term_list_rtv' },
  { k: 4, label: '고객별 잔액현황', dw: 'd_bsn_cs_tick_shop_term_sum_rtv' },
  { k: 5, label: '월별 내역', dw: null },
];
const DW_POP = 'd_bsn_cs_tick_shop_term_list_rtv_pop';
const CRG = [['S', '사용'], ['C', '현금'], ['D', '카드'], ['O', '온라인']];   // PB cbx_crg_1~4 tag
const amt = (v) => (v == null || v === 0 ? '' : numFmt(v));

const CustomerShopTickRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: todayStr(), toDate: todayStr() }));
  const [month, setMonth] = useState(() => todayStr().slice(0, 7));
  const [tab, setTab] = useState(1);
  const [kw, setKw] = useState({ 3: '', 4: '' });
  const [crg, setCrg] = useState([]);
  const [nz, setNz] = useState({ bal: false, pre: false, tick: false });
  const [unmask, setUnmask] = useState(false);
  const [canUnmask, setCanUnmask] = useState(false);
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [pop, setPop] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: [...TABS.filter((t) => t.dw).map((t) => t.dw), DW_POP].join(',') }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const monthRange = () => {
    const [y, m] = month.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    return { fm_dt: `${month}-01`, to_dt: `${month}-${String(last).padStart(2, '0')}` };
  };

  const doSearch = async (opt = {}) => {
    const t = opt.tab ?? tab;
    const um = opt.unmask ?? unmask;
    const c = opt.crg ?? crg;
    const z = opt.nz ?? nz;
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (t === 2 && !filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const range = t === 5 ? monthRange() : { fm_dt: dates.fromDate, to_dt: dates.toDate };
      const d = await apiFetch('/api/customer-shop-tick/list', {
        tab: t, h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', ...range,
        kw_nm: kw[t] || '', crg: c.join(','), nz_bal: z.bal ? 'Y' : 'N', nz_pre: z.pre ? 'Y' : 'N', nz_tick: z.tick ? 'Y' : 'N',
        unmask: um ? 'Y' : 'N',
      });
      if (d) { setRes((p) => ({ ...p, [t]: d })); setCanUnmask(!!d.can_unmask); }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const toggleUnmask = (v) => { setUnmask(v); if (res[tab]) { setRes({}); doSearch({ unmask: v }); } };
  const toggleCrg = (code) => {
    const next = crg.includes(code) ? crg.filter((x) => x !== code) : [...crg, code];
    setCrg(next); if (res[3]) doSearch({ tab: 3, crg: next });
  };
  const toggleNz = (k) => { const next = { ...nz, [k]: !nz[k] }; setNz(next); if (res[4]) doSearch({ tab: 4, nz: next }); };

  /* 탭3 [내역보기] — PB w_customer_shop_tick_rtv_pop (브랜드가 비면 PB 도 열리지 않음) */
  const openPop = async (row) => {
    if (!filters.s_id) { showMsg('브랜드를 고른 뒤 다시 조회해 주세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/customer-shop-tick/pop', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: row.shop_shop_id, bsn_dt: String(row.bsn_dt || '').slice(0, 10),
        bct_no: row.bsn_cs_tick_bct_no, unmask: unmask ? 'Y' : 'N',
      });
      if (d) setPop(d);
    } catch (e) {
      showMsg('내역 조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  /* 탭5 교차표 칸: ID · 매장명 · (일별 미수·입금) · 미수 합계 · 입금 합계 */
  const monthCols = useMemo(() => {
    const cols = [{ key: 'shop_shop_id', label: 'ID', width: 70 }, { key: 'shop_shop_nm', label: '매장명', width: 130 }];
    (res[5]?.days || []).forEach((d) => {
      cols.push({ key: `d${d}_out`, label: `${Number(d)}일 미수`, width: 90, type: 'num', format: amt });
      cols.push({ key: `d${d}_in`, label: `${Number(d)}일 입금`, width: 90, type: 'num', format: amt });
    });
    cols.push({ key: 'tot_out', label: '미수 합계', width: 100, type: 'num', format: amt });
    cols.push({ key: 'tot_in', label: '입금 합계', width: 100, type: 'num', format: amt });
    return cols;
  }, [res]);

  const doExcel = () => {
    const r = res[tab];
    if (!r?.rows?.length) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    if (tab === 5) { showMsg('월별 내역은 표 안에서 마우스 오른쪽 버튼 → 엑셀 전환으로 저장해 주세요.', 'info'); return; }
    const cur = TABS.find((x) => x.k === tab);
    reportToExcel(r, specs, `매장선미수현황_${cur.label.replace(/\s/g, '')}_${dates.fromDate}_${dates.toDate}`);
  };

  const cur = TABS.find((x) => x.k === tab);
  const spec = cur.dw ? specs[cur.dw] : null;
  const kwBox = (t) => (
    <ClearableInput value={kw[t]} onChange={(e) => setKw((p) => ({ ...p, [t]: e.target.value }))} onClear={() => setKw((p) => ({ ...p, [t]: '' }))}
      onKeyDown={(e) => { if (e.key === 'Enter') doSearch(); }} placeholder="고객명 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 140 }} />
  );
  const chk = (checked, onChange, label) => (
    <label key={label} style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={onChange} /> {label}
    </label>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={(k) => (k === 'search' ? doSearch() : k === 'close' ? onClose?.() : null)}>
        {tab === 5
          ? <MonthPicker value={month} onChange={setMonth} label="조회월" />
          : tab !== 1 && <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />}
        {canUnmask && chk(unmask, (e) => toggleUnmask(e.target.checked), '원본 보기')}
        <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={doExcel}>엑셀</button>
      </PageToolbar>

      <div className="tab-header">
        {TABS.map((t) => (
          <button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>{t.label}</button>
        ))}
      </div>

      {(tab === 3 || tab === 4) && (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '6px 12px', borderBottom: '1px solid #eef0f4', flexWrap: 'wrap' }}>
          {kwBox(tab)}
          {tab === 3 && CRG.map(([code, label]) => chk(crg.includes(code), () => toggleCrg(code), label))}
          {tab === 4 && [['bal', '매장잔액 0원 제외'], ['pre', '실 선수잔액 0원 제외'], ['tick', '실 미수잔액 0원 제외']].map(([k, label]) => chk(nz[k], () => toggleNz(k), label))}
          <span style={{ fontSize: 12, color: '#6b7280' }}>고객명은 Enter 또는 [조회] 때 적용됩니다. 고객명은 가려서 보입니다.</span>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: tab === 5 ? 'hidden' : 'auto', padding: tab === 5 ? 0 : 8 }}>
        {tab === 5 ? (
          <DataGrid key={`m${(res[5]?.days || []).length}`} menuId={MENU_ID} gridId="dw_5" columns={monthCols} data={res[5]?.rows || []}
            showFooter cancelField="" excelName="매장선미수_월별내역"
            emptyMessage={res[5] ? '이 달에는 미수·입금 내역이 없습니다. (선수금 거래는 월별 내역에 나오지 않습니다 — 미수 세부 내역에서 보세요)' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
        ) : spec && res[tab] ? (
          <PbGrid excelMask={TICK_MASK} spec={spec} data={res[tab]} rowAction={tab === 3 ? { label: '내역보기', onClick: openPop } : undefined} />
        ) : (
          <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>
        )}
      </div>

      {pop && specs[DW_POP] && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.35)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setPop(null); }}>
          <div style={{ background: '#fff', borderRadius: 8, boxShadow: '0 12px 40px rgba(0,0,0,.25)', maxWidth: '94vw', maxHeight: '86vh', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', padding: '8px 12px', borderBottom: '1px solid #e5e7eb' }}>
              <b style={{ fontSize: 14 }}>미수 내역</b>
              <span style={{ flex: 1 }} />
              <button type="button" className="tbtn" style={{ height: 26, padding: '0 10px' }} onClick={() => setPop(null)}>닫기</button>
            </div>
            <div style={{ overflow: 'auto', padding: 8 }}><PbGrid excelMask={TICK_MASK} spec={specs[DW_POP]} data={pop} /></div>
          </div>
        </div>
      )}

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default CustomerShopTickRtv;
