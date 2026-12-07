/**
 * SttBsnGd – 상품 분석 (매출분석, PB 메뉴 m_stt_bsn_gd)  [CCSFG 2026-11-26 PB 양식으로 다시 짬]
 *
 * PB 원본 w_stt_bsn_gd — 위쪽 브랜드·매장·기간(이번 달 1일~오늘, 사용자 선택·오늘·어제·이번달·지난달)·대/중/소분류(dw_gd_ts)
 *   상품 분석        d_stt_bsn_gd — [0원 상품 제외](처음 켜짐) + 고른 분류로 거르기(PB ue_filter)
 *   상품 분류 분석   [대분류][중분류][소분류](처음 소분류) → d_stt_bsn_gdh / gdmj / gdmr
 *   상품 ABC 분석    d_stt_bsn_gd_abc_tp1 · A/B Group %(70·90) — 등급은 계산 칸 정렬 뒤 누적 %(PbReport 계산 칸 정렬, 2026-11-26)
 *   상품 시간대 분석 d_stt_bsn_gd_tm — 매장 1곳, 조회 기준상품(매장 등록 상품·본사 등록 상품), 상품명·시간대 검색, 분류 거르기
 *   매장별 전체 상품 [상품별][일자별] → d_stt_bsn_gd_shop / _shop_day, 상품명 검색(콤마로 여러 개)
 *   일자별 분류 분석 교차표(PbGrid 가 못 그림 → 펼쳐서 표) · 세트상품 분석(webCC 추가, 맨 끝) — 기존 API 그대로
 *   상품 성적표(2026-12-07, PB 없음, 맨 끝) — MenuMatrix.jsx · /api/gd-matrix
 * 신화푸드 회신(2026-11-24): 상품원단가·주문할인 없음 / 분류 분석 할인 칸 없음 / ABC 불일치 / 조회기준상품 없음 / CC 기준 정렬 → PB 양식 그대로
 *   전에 있던 '선택 분류 제외'(webCC)는 PB 에 없어 뺐다.
 * API: /api/stt-bsn-gd-pb/list (PB 탭) · /api/stt_bsn_gd/(goods-higher·major·minor, tab-abc, tab-cross, tab5-gds)
 */
import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import usePbSpecs from './pbdw/usePbSpecs';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';
import MenuMatrix from './MenuMatrix';   // [2026-12-07] 상품 성적표 (PB 없음, 맨 끝 탭)

const MENU_ID = 'stt_bsn_gd';
const TABS = [   // PB tab_1 순서, 세트상품 분석(webCC)은 맨 끝
  { key: 'gd', label: '상품 분석' },
  { key: 'class', label: '상품 분류 분석' },
  { key: 'abc', label: '상품 ABC 분석' },
  { key: 'tm', label: '상품 시간대 분석' },
  { key: 'shop', label: '매장별 전체 상품' },
  { key: 'cross', label: '일자별 분류 분석' },
  { key: 'gds', label: '세트상품 분석' },
  { key: 'mx', label: '상품 성적표' },   // [2026-12-07 사용자 요청] PB 없음 — 잘 팔리는지 × 1개당 남는 돈 4칸
];
const CLASS_DW = { gdh: 'd_stt_bsn_gdh', gdmj: 'd_stt_bsn_gdmj', gdmr: 'd_stt_bsn_gdmr' };
const SHOP_DW = { shop: 'd_stt_bsn_gd_shop', shop_day: 'd_stt_bsn_gd_shop_day' };
const DW_GD = 'd_stt_bsn_gd';
const DW_TM = 'd_stt_bsn_gd_tm';
const DW_ABC = 'd_stt_bsn_gd_abc_tp1';
const DWS = [DW_GD, ...Object.values(CLASS_DW), DW_TM, ...Object.values(SHOP_DW), DW_ABC];
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);

/* 세트상품 분석(webCC) 칸 — 예전 그대로 */
const COLS_GDS = [
  { key: 'gdmr_nm', label: '분류명', width: 120 },
  { key: 'gd_id', label: 'ID', width: 80, align: 'center' },
  { key: 'gd_nm', label: '상품명', width: 180 },
  { key: 'gd_uc', label: '실 단가', width: 90, type: 'num' },
  { key: 'sbg_real_qty', label: '판매 수량', width: 90, type: 'num' },
  { key: 'cal_sbg_real_amt', label: '매출 금액', width: 120, type: 'num' },
  { key: 'gds_id', label: '하위ID', width: 80, align: 'center' },
  { key: 'bgg_qty', label: '수량', width: 80, type: 'num' },
  { key: 'bgg_uc', label: '금액', width: 90, type: 'num' },
  { key: 'gds_nm', label: '하위상품', width: 150 },
];
/** 하위상품 줄마다 반복되는 상품 합계는 첫 줄만 (합계 부풀림 방지) */
const blankRepeated = (rows, key, cols) => {
  let prev; let first = true;
  return rows.map((r) => {
    if (!first && r[key] === prev) { const b = { ...r }; cols.forEach((c) => { b[c] = ''; }); return b; }
    first = false; prev = r[key]; return r;
  });
};
const eq = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();
const up = (v) => String(v ?? '').toUpperCase();

const SttBsnGd = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: firstOfMonth(), toDate: todayStr() }));
  const [tab, setTab] = useState('gd');
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (m, t = 'warning') => { setAlertMsg(m); setAlertType(t); };
  const specs = usePbSpecs(DWS);

  /* 분류 (PB dw_gd_ts — 대분류 → 중분류 → 소분류) */
  const [gdClass, setGdClass] = useState({ gdh_id: '', gdmj_id: '', gdmr_id: '' });
  const [higherList, setHigherList] = useState([]);
  const [majorList, setMajorList] = useState([]);
  const [minorList, setMinorList] = useState([]);
  const shopForClass = (!filters.shop_id || filters.shop_id === 'ALL' || String(filters.shop_id).includes(',')) ? 'ALL' : filters.shop_id;
  const classCtrl = useRef({});
  const loadList = (k, url, params, set) => {
    classCtrl.current[k]?.abort();
    const c = new AbortController(); classCtrl.current[k] = c;
    apiFetchRaw(url, params, { signal: c.signal }).then((d) => set(d || [])).catch(() => { if (!c.signal.aborted) set([]); });
    return () => c.abort();
  };
  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return undefined;
    setGdClass({ gdh_id: '', gdmj_id: '', gdmr_id: '' }); setMajorList([]); setMinorList([]);
    return loadList('h', '/api/stt_bsn_gd/goods-higher', { h_id: filters.h_id, s_id: filters.s_id, shop_id: shopForClass }, setHigherList);
  }, [filters.h_id, filters.s_id, shopForClass]);
  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return undefined;
    setGdClass((p) => ({ ...p, gdmj_id: '', gdmr_id: '' })); setMinorList([]);
    return loadList('j', '/api/stt_bsn_gd/goods-major', { h_id: filters.h_id, s_id: filters.s_id, shop_id: shopForClass, gdh_id: gdClass.gdh_id }, setMajorList);
  }, [filters.h_id, filters.s_id, shopForClass, gdClass.gdh_id]);
  useEffect(() => {
    if (!filters.h_id || !filters.s_id) return undefined;
    setGdClass((p) => ({ ...p, gdmr_id: '' }));
    return loadList('r', '/api/stt_bsn_gd/goods-minor', { h_id: filters.h_id, s_id: filters.s_id, shop_id: shopForClass, gdmj_id: gdClass.gdmj_id }, setMinorList);
  }, [filters.h_id, filters.s_id, shopForClass, gdClass.gdmj_id]);

  /* 탭별 옵션 (PB 그대로) */
  const [zeroExcl, setZeroExcl] = useState(true);              // 상품 분석 cbx_1 '0원 상품 제외'
  const [classView, setClassView] = useState('gdmr');          // 상품 분류 분석 rb_2 소분류(처음)
  const [abcA, setAbcA] = useState('70');
  const [abcB, setAbcB] = useState('90');
  const [tmGoods, setTmGoods] = useState('shop');              // 시간대 rb_1 '매장 등록 상품'(처음) / rb_h '본사 등록 상품'
  const [tmGdNm, setTmGdNm] = useState('');
  const [tmTm, setTmTm] = useState('');
  const [shopView, setShopView] = useState('shop');            // 매장별 rb_6 '상품별'(처음) / rb_5 '일자별'
  const [shopGdNm, setShopGdNm] = useState('');
  const [crossKind, setCrossKind] = useState('day');           // 일자별 분류 분석 rb_7 '일자별'(처음) / rb_8 '합계'
  const [res, setRes] = useState({});

  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    const shop = filters.shop_id || 'ALL';
    if (tab === 'tm' && shop === 'ALL') { showMsg('매장을 선택하세요.'); return; }   // PB f_msg 401
    const base = { h_id: filters.h_id, s_id: filters.s_id, shop_id: shop, fm_dt: dates.fromDate, to_dt: dates.toDate };
    setLoading(true);
    try {
      let d;
      let key = tab;
      if (tab === 'gd') d = await apiFetch('/api/stt-bsn-gd-pb/list', { ...base, ...gdClass, kind: 'gd' });
      else if (tab === 'class') { d = await apiFetch('/api/stt-bsn-gd-pb/list', { ...base, ...gdClass, kind: classView }); key = `class:${classView}`; }
      else if (tab === 'tm') d = await apiFetch('/api/stt-bsn-gd-pb/list', { ...base, kind: 'tm', goods_shop: tmGoods === 'shop' ? shop : 'ALL' });
      else if (tab === 'shop') { d = await apiFetch('/api/stt-bsn-gd-pb/list', { ...base, ...gdClass, kind: shopView }); key = `shop:${shopView}`; }
      else if (tab === 'abc') {
        if (abcA === '' || abcB === '' || Number.isNaN(Number(abcA)) || Number.isNaN(Number(abcB))) { showMsg('A·B 그룹 기준은 숫자로 입력하세요.'); return; }
        d = await apiFetch('/api/stt_bsn_gd/tab-abc', { ...base, ...gdClass, a: abcA, b: abcB });
      } else if (tab === 'cross') { d = await apiFetch('/api/stt_bsn_gd/tab-cross', { ...base, ...gdClass, kind: crossKind }); key = `cross:${crossKind}`; }
      else if (tab === 'mx') d = await apiFetch('/api/gd-matrix', { ...base, ...gdClass });
      else if (tab === 'gds') {
        const rows = await apiFetch('/api/stt_bsn_gd/tab5-gds', base);
        if (!rows) return;
        d = { rows: rows.map((r) => ({ ...r })), cls: { ...gdClass } };
      }
      if (!d) return;
      setRes((p) => ({ ...p, [key]: { ...d, _cls: { ...gdClass } } }));
      if (!(d.rows || []).length) showMsg('조회된 자료가 없습니다.', 'info');   // PB f_msg 204
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally { setLoading(false); }
  }, [filters, dates, tab, gdClass, classView, tmGoods, shopView, abcA, abcB, crossKind, apiFetch]);

  const onButton = (k) => { if (k === 'search') doSearch(); else if (k === 'close') onClose?.(); };

  /* PB ue_filter — 화면에서 거르기 (분류는 조회했을 때 고른 값 기준) */
  const gdFilter = useMemo(() => {
    const c = res.gd?._cls || {};
    return (r) => (!c.gdmr_id || eq(r.gdmr_id, c.gdmr_id)) && (!c.gdmj_id || eq(r.gdmj_id, c.gdmj_id))
      && (!c.gdh_id || eq(r.gdh_id, c.gdh_id)) && (!zeroExcl || Number(r.sbg_amt || 0) !== 0);
  }, [res.gd, zeroExcl]);
  const tmFilter = useMemo(() => {
    const k = up(tmGdNm.trim()); const t = up(tmTm.trim());
    return (r) => (!gdClass.gdmj_id || eq(r.gdmj_id, gdClass.gdmj_id)) && (!gdClass.gdmr_id || eq(r.gdmr_id, gdClass.gdmr_id))
      && (!k || up(r.goods_gd_nm).includes(k)) && (!t || up(r.tm) === t);
  }, [tmGdNm, tmTm, gdClass.gdmj_id, gdClass.gdmr_id]);
  const shopFilter = useMemo(() => {
    const parts = shopGdNm.split(',').map((x) => up(x.trim())).filter(Boolean);   // PB: 콤마로 여러 상품 (OR)
    return parts.length ? (r) => parts.some((p) => up(r.goods_gd_nm).includes(p)) : undefined;
  }, [shopGdNm]);
  const gdsRows = useMemo(() => {
    const d = res.gds; if (!d) return [];
    const c = d._cls || {};
    const rows = (d.rows || []).filter((r) => (!c.gdmr_id || eq(r.gdmr_id, c.gdmr_id)) && (!c.gdmj_id || eq(r.gdmj_id, c.gdmj_id)) && (!c.gdh_id || eq(r.gdh_id, c.gdh_id)));
    return blankRepeated(rows, 'gd_id', ['gd_uc', 'sbg_real_qty', 'cal_sbg_real_amt']);
  }, [res.gds]);
  const crossData = res[`cross:${crossKind}`] || { cats: [], rows: [] };
  const crossCols = useMemo(() => [
    { key: 'shop_nm', label: '매장명', width: 140 },
    ...(crossKind === 'day' ? [{ key: 'bsn_dt', label: '일자', width: 95, align: 'center' }] : []),
    ...(crossData.cats || []).map((c) => ({ key: c.key, label: c.nm || '(분류 없음)', width: 100, type: 'num' })),
    { key: '_total', label: '합계', width: 120, type: 'num' },
  ], [crossKind, crossData.cats]);

  const empty = <div style={{ padding: 20, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>;
  const pb = (dw, data, extra = {}) => (specs[dw] && data
    ? <PbGrid spec={specs[dw]} data={data} excelName={`상품분석_${TABS.find((t) => t.key === tab)?.label}_${dates.fromDate}_${dates.toDate}`} {...extra} />
    : empty);
  const radios = (name, val, set, items) => (
    <div className="toolbar-radio-group">
      {items.map(([v, l]) => <label key={v}><input type="radio" name={name} checked={val === v} onChange={() => set(v)} /><span>{l}</span></label>)}
    </div>
  );
  const sub = { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: '1px solid #e5e7eb', flexWrap: 'wrap' };
  const numIn = { ...INPUT_STYLE, width: 50, textAlign: 'right' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} presets={PRESETS} />
          <span className="filter-label">대분류</span>
          <select className="filter-select" value={gdClass.gdh_id} onChange={(e) => setGdClass((p) => ({ ...p, gdh_id: e.target.value, gdmj_id: '', gdmr_id: '' }))}>
            <option value="">전체</option>{higherList.map((h) => <option key={h.gdh_id} value={h.gdh_id}>{h.gdh_nm}</option>)}
          </select>
          <span className="filter-label">중분류</span>
          <select className="filter-select" value={gdClass.gdmj_id} onChange={(e) => setGdClass((p) => ({ ...p, gdmj_id: e.target.value, gdmr_id: '' }))}>
            <option value="">전체</option>{majorList.map((m) => <option key={m.gdmj_id} value={m.gdmj_id}>{m.gdmj_nm}</option>)}
          </select>
          <span className="filter-label">소분류</span>
          <select className="filter-select" value={gdClass.gdmr_id} onChange={(e) => setGdClass((p) => ({ ...p, gdmr_id: e.target.value }))}>
            <option value="">전체</option>{minorList.map((m) => <option key={m.gdmr_id} value={m.gdmr_id}>{m.gdmr_nm}</option>)}
          </select>
        </PageToolbar>
      </div>
      <div className="tab-header">
        {TABS.map((t) => <button type="button" key={t.key} className={`tab-btn ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>)}
      </div>

      {tab === 'gd' && (<>
        <div style={sub}><label style={{ fontSize: 12 }}><input type="checkbox" checked={zeroExcl} onChange={(e) => setZeroExcl(e.target.checked)} /> 0원 상품 제외</label></div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>{pb(DW_GD, res.gd, { filter: gdFilter })}</div>
      </>)}

      {tab === 'class' && (<>
        <div style={sub}>{radios('sbg_class', classView, setClassView, [['gdh', '대분류'], ['gdmj', '중분류'], ['gdmr', '소분류']])}</div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>{pb(CLASS_DW[classView], res[`class:${classView}`])}</div>
      </>)}

      {tab === 'abc' && (<>
        <div style={sub}>
          <span className="filter-label">A Group</span>
          <input value={abcA} onChange={(e) => setAbcA(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" style={numIn} />
          <span className="filter-label">B Group</span>
          <input value={abcB} onChange={(e) => setAbcB(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" style={numIn} />
          <span style={{ fontSize: 12, fontWeight: 700, color: '#2563eb' }}>※매출 대비 % 그룹 A, B ,C  (C 그룹은 A, B 제외 %)</span>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>{pb(DW_ABC, res.abc)}</div>
      </>)}

      {tab === 'tm' && (<>
        <div style={sub}>
          <span className="filter-label">조회 기준상품:</span>
          {radios('sbg_tm', tmGoods, setTmGoods, [['shop', '매장 등록 상품'], ['hq', '본사 등록 상품']])}
          <ClearableInput value={tmGdNm} onChange={(e) => setTmGdNm(e.target.value)} onClear={() => setTmGdNm('')} placeholder="상품명 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 140 }} />
          <ClearableInput value={tmTm} onChange={(e) => setTmTm(e.target.value.replace(/[^0-9]/g, ''))} onClear={() => setTmTm('')} placeholder="시간대 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 100 }} />
          <span style={{ fontSize: 12, fontWeight: 700, color: '#2563eb' }}>※결제 시간 기준입니다.</span>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>{pb(DW_TM, res.tm, { filter: tmFilter })}</div>
      </>)}

      {tab === 'shop' && (<>
        <div style={sub}>
          {radios('sbg_shop', shopView, setShopView, [['shop', '상품별'], ['shop_day', '일자별']])}
          <ClearableInput value={shopGdNm} onChange={(e) => setShopGdNm(e.target.value)} onClear={() => setShopGdNm('')} placeholder="상품명 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 180 }} />
          <span style={{ fontSize: 12, fontWeight: 700, color: '#2563eb' }}>※콤마(,)를 이용해서 복수 상품 검색이 가능합니다. ex)음료수,볼펜</span>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>{pb(SHOP_DW[shopView], res[`shop:${shopView}`], { filter: shopFilter })}</div>
      </>)}

      {tab === 'cross' && (<>
        <div style={sub}>{radios('sbg_cross', crossKind, setCrossKind, [['day', '일자별'], ['sum', '합계']])}</div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid menuId={MENU_ID} gridId={crossKind === 'day' ? 'dw_6_day' : 'dw_6_sum'} columns={crossCols} data={crossData.rows || []}
            showFooter excelName="상품분석_일자별분류분석" emptyMessage="조회 버튼을 눌러 데이터를 조회하세요." />
        </div>
      </>)}

      {tab === 'gds' && (
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid menuId={MENU_ID} gridId="dw_7" columns={COLS_GDS} data={gdsRows} showFooter excelName="세트상품분석"
            emptyMessage="조회 버튼을 눌러 데이터를 조회하세요." />
        </div>
      )}

      {tab === 'mx' && <MenuMatrix data={res.mx} excelName={`상품분석_상품성적표_${dates.fromDate}_${dates.toDate}`} />}

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnGd;
