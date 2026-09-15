/**
 * RtSalesMix.jsx – 실시간 판매 분석 (세일즈믹스)
 * 메뉴 ID: m_rt_sales_mix
 *
 * 마감 전 영수증 원장을 직접 집계해 "지금 이 순간까지"의 판매 구성을 본다.
 *  - 탭1 상품   : 상품별 수량·실매출·비중 (상품/소분류/중분류/대분류 뷰), TOP10, 대분류 도넛
 *  - 탭2 결제   : 결제수단별 금액·건수·비중, 영수증 실매출과 대조
 *  - 탭3 시간대 : 시간대별 실매출 오늘 vs 어제, 증감표 (어제 '동시간대' 누적과 비교)
 *  - 탭4 테이블 : 실시간 좌석 배치 현황. 매장이 SHOP_STB_TRN_YN='Y' 일 때만 탭이 생긴다
 *
 * 규칙: 매장 1곳 이상(멀티선택 시 합산, ALL 불가) + 단일 영업일 필수(원장 PK Seek).
 *       조회 버튼은 활성 탭만 조회하고, 탭을 바꾸면 그 탭이 같은 조건으로 아직 안 불려온 경우 자동 조회.
 *       자동 갱신은 어느 탭에도 없다 — 모두 [조회] 버튼 기준이다.
 *       ★ 테이블 탭만 예외적으로 영업일을 쓰지 않는다. '현재 상태'라 매장 1곳 단위로 본다.
 * API : GET /api/rt-sales-mix/goods | /payment | /hourly   (h_id, s_id, shop_id, bsn_dt)
 *       GET /api/rt-sales-mix/table-shops                  (h_id, s_id, shop_id)  → 탭 노출 판정
 *       GET /api/rt-sales-mix/tables                       (h_id, s_id, shop_id 1곳)
 */

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import PageToolbar from './PageToolbar';
import { SingleDatePicker, getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt, fmtW, shortAmt, fmtMan, fmtPct, pbColorToCss } from './formatUtils';
import { useAbort, apiFetchRaw } from './fetchUtils';
import {
  ComposedChart, BarChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell,
} from 'recharts';

const MENU_ID = 'm_rt_sales_mix';

/* 매출 3개 탭은 항상 있다. [테이블]은 실시간 테이블 현황을 켠 매장을 골랐을 때만 붙는다. */
const BASE_TABS = [
  { key: 'goods',   label: '상품' },
  { key: 'payment', label: '결제' },
  { key: 'hourly',  label: '시간대' },
];
const TABLE_TAB = { key: 'tables', label: '테이블' };

const GOODS_VIEWS = [
  { key: 'gd',   label: '상품' },
  { key: 'gdmr', label: '소분류' },
  { key: 'gdmj', label: '중분류' },
  { key: 'gdh',  label: '대분류' },
];
// 분류 뷰 → [id 키, 명칭 키, 그리드 헤더]
const VIEW_KEYS = {
  gdmr: ['gdmr_id', 'gdmr_nm', '소분류'],
  gdmj: ['gdmj_id', 'gdmj_nm', '중분류'],
  gdh:  ['gdh_id',  'gdh_nm',  '대분류'],
};

const PALETTE = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#64748b'];
const C_TODAY = '#2563eb';
const C_YEST  = '#cbd5e1';
const C_CNT   = '#ec4899';

const pctOf = (v, total) => (total ? (Number(v) / Number(total)) * 100 : 0);
const hourLabel = (h) => (h < 24 ? `${h}시` : `익일 ${h - 24}시`);
const fmtTime = (d) => (d ? d.toLocaleTimeString('ko-KR', { hour12: false }) : '');
const blankNum = (v) => (v === null || v === undefined ? '' : numFmt(v));
const blankPct = (v) => (v === null || v === undefined ? '' : fmtPct(v));
const tooltipBox = { fontSize: 11, borderRadius: 8, border: '1px solid #e5e7eb' };


// ════════════════════════════════════════════
// 메인 컴포넌트
// ════════════════════════════════════════════
const RtSalesMix = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [bsnDt, setBsnDt] = useState(getDefaultDates().fromDate);   // 로컬 기준 오늘
  const [activeTab, setActiveTab] = useState(0);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const [tabData, setTabData]     = useState({ goods: null, payment: null, hourly: null });
  const [loadedKey, setLoadedKey] = useState({ goods: '', payment: '', hourly: '' });
  const [fetchedAt, setFetchedAt] = useState({ goods: null, payment: null, hourly: null });
  const appliedRef = useRef(null);   // 조회 버튼을 누른 시점의 { params, key } 스냅샷
  const reqSeqRef  = useRef(0);      // 취소된 요청의 finally 가 LoadingOverlay 를 끄지 못하게

  const [goodsView, setGoodsView]   = useState('gd');
  const [topMetric, setTopMetric]   = useState('real_amt');
  const [hideEmptyHours, setHideEmptyHours] = useState(true);

  /* ── 테이블 탭 ──
   * 실시간 테이블 현황(STABLE)은 매장 POS가 주기적으로 덮어쓰는 '현재 상태'다.
   * 영업일과 무관하고 매장 1곳 단위라, 매출 3개 탭과 상태·조회 경로를 따로 둔다. */
  const [tableShops,  setTableShops]  = useState([]);   // 현황을 켠 매장만
  const [tableShopId, setTableShopId] = useState('');
  const [tableData,   setTableData]   = useState(null);
  const [tableAt,     setTableAt]     = useState(null);
  const shopsCtrlRef = useRef(null);   // 켠 매장 목록 전용
  const tableCtrlRef = useRef(null);   // 좌석 현황 전용 (apiFetch 와 서로 abort 하지 않게)

  const TABS = useMemo(
    () => (tableShops.length ? [...BASE_TABS, TABLE_TAB] : BASE_TABS),
    [tableShops],
  );

  useEffect(() => () => {
    shopsCtrlRef.current?.abort();
    tableCtrlRef.current?.abort();
  }, []);

  /* 매장 선택이 바뀌면 '현황을 켠 매장'을 다시 판정한다 → 탭 노출과 칩 목록 */
  useEffect(() => {
    const { h_id, s_id, shop_id } = filters;
    if (!s_id || !shop_id || shop_id === 'ALL') { setTableShops([]); return; }
    let alive = true;
    shopsCtrlRef.current?.abort();
    const ctrl = new AbortController();
    shopsCtrlRef.current = ctrl;
    (async () => {
      try {
        const list = await apiFetchRaw('/api/rt-sales-mix/table-shops',
          { h_id, s_id, shop_id }, { signal: ctrl.signal });
        if (alive) setTableShops(Array.isArray(list) ? list : []);
      } catch (e) {
        if (e.name !== 'AbortError') setTableShops([]);   // 컬럼 미적용 등 → 탭만 숨긴다
      }
    })();
    return () => { alive = false; };
  }, [filters]);

  /* 켠 매장 목록이 바뀌면 선택 매장을 추려내고, 탭이 사라졌으면 첫 탭으로 되돌린다 */
  useEffect(() => {
    setTableShopId(prev => (tableShops.some(s => s.shop_id === prev) ? prev
                                                                    : (tableShops[0]?.shop_id || '')));
    if (!tableShops.length) setActiveTab(prev => (prev >= BASE_TABS.length ? 0 : prev));
  }, [tableShops]);

  /* ── 탭 1개 조회 ── */
  const fetchTab = useCallback(async (tabKey, params, key) => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setSearched(true);
    try {
      const d = await apiFetch(`/api/rt-sales-mix/${tabKey}`, params);
      if (!d) return;   // 취소됨
      setTabData(p => ({ ...p, [tabKey]: d }));
      setLoadedKey(p => ({ ...p, [tabKey]: key }));
      setFetchedAt(p => ({ ...p, [tabKey]: new Date() }));
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [apiFetch]);

  /* ── 테이블 현황 조회 (영업일 무관, 매장 1곳) ── */
  const fetchTables = useCallback(async (shopId) => {
    if (!shopId) return;
    tableCtrlRef.current?.abort();
    const ctrl = new AbortController();
    tableCtrlRef.current = ctrl;
    setLoading(true);
    setSearched(true);
    try {
      const d = await apiFetchRaw('/api/rt-sales-mix/tables',
        { h_id: filters.h_id, s_id: filters.s_id, shop_id: shopId }, { signal: ctrl.signal });
      setTableData(d);
      setTableAt(new Date());
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('테이블 현황 조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters.h_id, filters.s_id]);

  /* ── 조회 버튼: 활성 탭만 ── */
  const doSearch = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (TABS[activeTab]?.key === 'tables') { fetchTables(tableShopId); return; }
    if (!bsnDt) { showMsg('영업일을 선택하세요.', 'warning'); return; }
    const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, bsn_dt: bsnDt };
    const key = `${params.h_id}|${params.s_id}|${params.shop_id}|${params.bsn_dt}`;
    appliedRef.current = { params, key };
    fetchTab(TABS[activeTab].key, params, key);
  }, [filters, bsnDt, activeTab, fetchTab, TABS, fetchTables, tableShopId]);

  /* ── 탭 전환: 같은 조건으로 아직 안 불러온 탭이면 자동 조회 (매출 3개 탭) ── */
  useEffect(() => {
    const k = TABS[activeTab]?.key;
    if (!k || k === 'tables') return;
    const ap = appliedRef.current;
    if (!ap) return;
    if (loadedKey[k] !== ap.key) fetchTab(k, ap.params, ap.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  /* ── 테이블 탭 진입 / 매장 칩 변경 → 바로 조회 ── */
  useEffect(() => {
    if (TABS[activeTab]?.key !== 'tables') return;
    if (tableShopId) fetchTables(tableShopId);
    else setTableData(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableShopId, activeTab]);

  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  const curKey     = TABS[activeTab]?.key || 'goods';
  const isTableTab = curKey === 'tables';
  const curData    = isTableTab ? null : tabData[curKey];
  const shopNm     = curData?.shop_nm || appliedRef.current?.params?.shop_id || '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh',
                  overflow: 'hidden', position: 'relative', background: '#fff' }}>
      {/* ── 툴바 (매장 멀티선택 — 일 매출현황과 동일, 백엔드는 build_shop_filter) ── */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
        multiShop
      >
        <div className="toolbar-date">
          <span>영업일</span>
          <SingleDatePicker value={bsnDt} onChange={setBsnDt} />
        </div>
      </PageToolbar>

      {/* ── 탭 바 (공용 표준 .tab-header/.tab-btn) ── */}
      <div className="tab-header">
        {TABS.map((t, i) => (
          <button type="button" key={t.key}
            className={`tab-btn ${activeTab === i ? 'active' : ''}`}
            onClick={() => setActiveTab(i)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── 본문 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 16px', background: '#f3f4f6' }}>
        <div style={st.statusRow}>
          {isTableTab ? (
            <>
              {tableData?.shop_nm && <span style={st.chip}>🏪 {tableData.shop_nm}</span>}
              <span style={st.chip}>🕒 갱신 {fmtTime(tableAt)}</span>
              <span style={{ ...st.chip, display: 'flex', alignItems: 'center', gap: 4 }}>
                실시간 테이블 현황
                <InfoTip text={"[실시간 테이블 현황]\n매장 계산대가 올려보낸 **테이블 사용 현황**입니다. 영업일과 상관없이 {#4ade80}지금 이 순간{/}의 자리 상태만 보여줍니다.\n\n· 매장에서 몇 분 간격으로 올라오므로 방금 앉은 손님은 아직 안 보일 수 있습니다.\n· 화면이 저절로 바뀌지는 않습니다. 최신 상태를 보려면 **조회** 버튼을 누르세요.\n· 지난 기록은 남지 않습니다. 과거 시점은 조회할 수 없습니다."} />
              </span>
            </>
          ) : (
            <>
              {curData && (
                <>
                  <span style={st.chip}>🏪 {shopNm}</span>
                  <span style={st.chip}>📅 영업일 {curData.bsn_dt}</span>
                  <span style={st.chip}>🕒 조회 {fmtTime(fetchedAt[curKey])}</span>
                </>
              )}
              <span style={{ ...st.chip, display: 'flex', alignItems: 'center', gap: 4 }}>
                실시간 판매 분석
                <InfoTip text={"[실시간 판매 분석]\n마감 전 **영수증 원장**을 직접 집계합니다. 마감 후 채워지는 집계표와 달리 {#4ade80}지금 이 순간까지{/}의 판매를 볼 수 있습니다.\n\n· 자동 갱신은 없습니다. **조회** 버튼을 누른 시각 기준입니다.\n· 취소된 영수증은 제외됩니다.\n· 매장은 1곳 이상 선택해야 하며(전체 선택 불가), 여러 매장을 고르면 **합산**해서 보여줍니다. 영업일은 1일만 조회합니다."} />
              </span>
            </>
          )}
        </div>

        {curKey === 'goods' && (
          <GoodsTab data={tabData.goods} searched={searched}
                    view={goodsView} onView={setGoodsView}
                    topMetric={topMetric} onTopMetric={setTopMetric} />
        )}
        {curKey === 'payment' && (
          <PaymentTab data={tabData.payment} searched={searched} />
        )}
        {curKey === 'hourly' && (
          <HourlyTab data={tabData.hourly} searched={searched}
                     hideEmpty={hideEmptyHours} onHideEmpty={setHideEmptyHours} />
        )}
        {curKey === 'tables' && (
          <TableTab data={tableData}
                    shops={tableShops} shopId={tableShopId} onShopId={setTableShopId} />
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};


// ════════════════════════════════════════════
// 공용 조각
// ════════════════════════════════════════════
const EmptyState = ({ searched, msg }) => (
  <div style={st.emptyMsg}>
    {msg || (searched ? '조회 결과가 없습니다.' : '매장·영업일 선택 후 조회 버튼을 눌러주세요.')}
  </div>
);

/* 증감 뱃지 (대시보드와 동일 스타일 .dash-delta) */
const DeltaBadge = ({ curr, prev, suffix = '' }) => {
  const c = Number(curr) || 0;
  const p = Number(prev) || 0;
  if (p === 0) return <span className="dash-delta neutral">-{suffix}</span>;
  const pct = ((c - p) / p * 100).toFixed(1);
  const up = c >= p;
  return (
    <span className={`dash-delta ${up ? 'up' : 'down'}`}>
      {up ? '▲' : '▼'} {Math.abs(pct)}%{suffix}
    </span>
  );
};

const KpiRow = ({ cards }) => (
  <div style={st.kpiRow}>
    {cards.map((c, i) => (
      <div key={i} style={st.kpiCard}>
        <div style={{ ...st.kpiAccent, background: c.accent }} />
        <div style={st.kpiLabel}>
          {c.label}
          <InfoTip text={c.tip} />
        </div>
        <div style={{ ...st.kpiValue, color: c.color || '#111827' }}>{c.value}</div>
        <div style={st.kpiSub}>{c.sub}</div>
      </div>
    ))}
  </div>
);

const ChartCard = ({ title, tip, desc, right, height, children }) => (
  <div style={{ ...st.card, ...(height ? { height } : {}) }}>
    <div style={st.cardHeader}>
      <div>
        <div style={st.cardTitle}>
          {title}
          <InfoTip text={tip} />
        </div>
        {desc && <div style={st.cardDesc}>{desc}</div>}
      </div>
      {right}
    </div>
    <div style={{ flex: 1, minHeight: 0 }}>{children}</div>
  </div>
);

/* 카드 안 소형 라디오 */
const MiniRadio = ({ name, options, value, onChange }) => (
  <div style={st.miniRadio}>
    {options.map(o => (
      <label key={o.key} style={st.miniRadioItem}>
        <input type="radio" name={name} value={o.key}
               checked={value === o.key} onChange={() => onChange(o.key)} />
        <span>{o.label}</span>
      </label>
    ))}
  </div>
);

/* 도넛 (value = 비중 %, amt = 금액) */
const Donut = ({ data }) => {
  const renderLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, value }) => {
    if (value < 5) return null;
    const RADIAN = Math.PI / 180;
    const r = innerRadius + (outerRadius - innerRadius) * 0.5;
    const x = cx + r * Math.cos(-midAngle * RADIAN);
    const y = cy + r * Math.sin(-midAngle * RADIAN);
    return (
      <text x={x} y={y} fill="#fff" textAnchor="middle" dominantBaseline="central"
            style={{ fontSize: 11, fontWeight: 700 }}>
        {value}%
      </text>
    );
  };
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name"
             cx="50%" cy="50%" innerRadius="45%" outerRadius="80%"
             labelLine={false} label={renderLabel} strokeWidth={2} stroke="#fff">
          {data.map((d, i) => <Cell key={i} fill={d.color} />)}
        </Pie>
        <Tooltip formatter={(v, name, p) => [`${v}% · ${fmtW(p?.payload?.amt)}`, name]}
                 contentStyle={tooltipBox} />
        <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: 10 }} />
      </PieChart>
    </ResponsiveContainer>
  );
};

/* 금액 기준 도넛 데이터: 상위 N + 기타 */
const buildDonut = (pairs, topN = 8) => {
  const sorted = [...pairs].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((a, [, v]) => a + v, 0);
  const top = sorted.slice(0, topN);
  const rest = sorted.slice(topN).reduce((a, [, v]) => a + v, 0);
  if (rest > 0) top.push(['기타', rest]);
  return top.map(([name, v], i) => ({
    name, amt: v, value: Math.round(pctOf(v, total) * 10) / 10, color: PALETTE[i % PALETTE.length],
  }));
};


// ════════════════════════════════════════════
// 탭1: 상품
// ════════════════════════════════════════════
const GOODS_COLS = [
  { key: 'rank',       label: '순위',     width: 50,  align: 'center' },
  { key: 'gd_nm',      label: '상품명',   width: 200 },
  { key: 'gdh_nm',     label: '대분류',   width: 90 },
  { key: 'gdmj_nm',    label: '중분류',   width: 90 },
  { key: 'gdmr_nm',    label: '소분류',   width: 90 },
  { key: 'qty',        label: '판매수량', width: 75,  type: 'num' },
  { key: 'amt',        label: '총금액',   width: 95,  type: 'num' },
  { key: 'gd_dst_amt', label: '상품할인', width: 85,  type: 'num' },
  { key: 'dst_amt',    label: '할인',     width: 80,  type: 'num' },
  { key: 'real_amt',   label: '실매출',   width: 100, type: 'num' },
  { key: 'pct',        label: '비중(%)',  width: 70,  align: 'right', format: blankPct },
  { key: 'avg_uc',     label: '평균단가', width: 85,  type: 'num', noSum: true },
  { key: 'bill_cnt',   label: '영수건수', width: 70,  type: 'num', noSum: true },
];

const classCols = (label) => [
  { key: 'rank',       label: '순위',       width: 50,  align: 'center' },
  { key: 'cls_nm',     label,               width: 180 },
  { key: 'gd_cnt',     label: '상품 가짓수', width: 85, type: 'num' },
  { key: 'qty',        label: '판매수량',   width: 75,  type: 'num' },
  { key: 'amt',        label: '총금액',     width: 95,  type: 'num' },
  { key: 'gd_dst_amt', label: '상품할인',   width: 85,  type: 'num' },
  { key: 'dst_amt',    label: '할인',       width: 80,  type: 'num' },
  { key: 'real_amt',   label: '실매출',     width: 100, type: 'num' },
  { key: 'pct',        label: '비중(%)',    width: 70,  align: 'right', format: blankPct },
  { key: 'avg_uc',     label: '평균단가',   width: 85,  type: 'num', noSum: true },
];

const GoodsTab = ({ data, searched, view, onView, topMetric, onTopMetric }) => {
  const rows = data?.rows || [];
  const s = data?.summary || {};

  /* 뷰별 그룹핑 + 순위·비중·평균단가 */
  const grouped = useMemo(() => {
    let list;
    if (view === 'gd') {
      list = rows.map(r => ({ ...r }));
    } else {
      const [idK, nmK] = VIEW_KEYS[view];
      const map = new Map();
      for (const r of rows) {
        const key = `${r[idK]}|${r[nmK]}`;
        let g = map.get(key);
        if (!g) {
          g = { cls_id: r[idK], cls_nm: r[nmK], gd_cnt: 0, qty: 0, amt: 0, gd_dst_amt: 0, dst_amt: 0, real_amt: 0 };
          map.set(key, g);
        }
        g.gd_cnt     += 1;
        g.qty        += Number(r.qty) || 0;
        g.amt        += Number(r.amt) || 0;
        g.gd_dst_amt += Number(r.gd_dst_amt) || 0;
        g.dst_amt    += Number(r.dst_amt) || 0;
        g.real_amt   += Number(r.real_amt) || 0;
      }
      list = [...map.values()].sort((a, b) => (b.real_amt - a.real_amt) || (b.qty - a.qty));
    }
    const total = list.reduce((a, r) => a + (Number(r.real_amt) || 0), 0);
    return list.map((r, i) => ({
      ...r,
      rank: i + 1,
      pct: pctOf(r.real_amt, total),
      avg_uc: r.qty ? Math.round(r.real_amt / r.qty) : 0,
    }));
  }, [rows, view]);

  const nameKey = view === 'gd' ? 'gd_nm' : 'cls_nm';

  const top10 = useMemo(() => (
    [...grouped]
      .sort((a, b) => (Number(b[topMetric]) || 0) - (Number(a[topMetric]) || 0))
      .slice(0, 10)
      .map(r => ({ name: r[nameKey], real_amt: r.real_amt, qty: r.qty }))
  ), [grouped, topMetric, nameKey]);

  const donut = useMemo(() => {
    const map = new Map();
    for (const r of rows) {
      const k = r.gdh_nm || '미분류';
      map.set(k, (map.get(k) || 0) + (Number(r.real_amt) || 0));
    }
    return buildDonut([...map.entries()]);
  }, [rows]);

  const cols = useMemo(() => (view === 'gd' ? GOODS_COLS : classCols(VIEW_KEYS[view][2])), [view]);

  if (!data) return <EmptyState searched={false} />;
  if (rows.length === 0) return <EmptyState searched />;

  const cards = [
    { label: '총 실매출', value: fmtMan(s.real_amt), sub: fmtW(s.real_amt), accent: '#2563eb',
      tip: '[총 실매출]\n영수증 기준 **총매출 − 할인**(상품할인·일반할인 모두 차감)\n{#60a5fa}취소 영수증 제외{/}\n아래 표의 실매출 합계와 소액 차이가 날 수 있습니다(할인 배분 차이).' },
    { label: '판매수량', value: numFmt(s.qty), sub: `상품 ${numFmt(s.gd_cnt)}가지`, accent: '#10b981',
      tip: '[판매수량]\n오늘 팔린 상품의 **수량 합계**\n삭제·취소된 상품 줄은 제외' },
    { label: '판매 상품 가짓수', value: numFmt(s.gd_cnt), sub: `상위 1개 비중 ${fmtPct(grouped[0]?.pct)}`, accent: '#f59e0b',
      tip: '[상품 가짓수]\n오늘 1개 이상 팔린 **서로 다른 상품 수**\n{#fbbf24}가짓수가 적고 상위 상품 비중이 높으면{/} 특정 메뉴 의존도가 큼' },
    { label: '영수건수 · 객수', value: `${numFmt(s.bill_cnt)}건`, sub: `객수 ${numFmt(s.vst_cnt)}명`, accent: '#8b5cf6',
      tip: '[영수건수 · 객수]\n**영수건수** = 결제 완료 영수증 수\n**객수** = 영수증에 입력된 방문 인원 합계 (미입력 매장은 0)' },
    { label: '객단가', value: fmtW(s.atv), sub: s.vst_cnt > 0 ? '객수 기준' : '영수건수 기준', accent: '#ec4899',
      tip: '[객단가]\n**총 실매출 ÷ 객수**\n객수를 입력하지 않는 매장은 {#60a5fa}영수건수{/}로 나눕니다.' },
  ];

  return (
    <>
      <KpiRow cards={cards} />

      <div style={st.topRow}>
        <ChartCard
          title="🏆 판매 TOP 10"
          desc={`${GOODS_VIEWS.find(v => v.key === view)?.label} 기준 · ${topMetric === 'real_amt' ? '실매출' : '판매수량'} 순`}
          tip={'[판매 TOP 10]\n실매출(또는 수량) 기준 상위 10개\n막대가 길수록 {#4ade80}오늘 매출 기여가 큰{/} 상품\n아래 표의 보기(상품/분류)를 따라갑니다.'}
          right={<MiniRadio name="topMetric" value={topMetric} onChange={onTopMetric}
                            options={[{ key: 'real_amt', label: '실매출' }, { key: 'qty', label: '수량' }]} />}
          height={320}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={top10} layout="vertical" margin={{ top: 5, right: 20, bottom: 0, left: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 9 }}
                     tickFormatter={topMetric === 'real_amt' ? shortAmt : numFmt} />
              <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 10 }} interval={0} />
              <Tooltip formatter={(v, name) => (name === '실매출' ? fmtW(v) : `${numFmt(v)}개`)}
                       contentStyle={tooltipBox} />
              <Bar dataKey={topMetric} name={topMetric === 'real_amt' ? '실매출' : '판매수량'}
                   fill={C_TODAY} radius={[0, 3, 3, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="🍩 대분류별 매출 비중"
          desc="상위 8개 + 기타"
          tip={'[분류별 비중]\n각 대분류의 **실매출 ÷ 총 실매출 × 100**\n상위 8개만 표시, 나머지는 **기타**로 묶음\n\'미분류\' = 상품 정보에 분류가 없는 상품'}
          height={320}
        >
          <Donut data={donut} />
        </ChartCard>
      </div>

      <ChartCard
        title="📋 상품별 판매 현황"
        desc="보기를 바꾸면 소분류·중분류·대분류로 묶어서 봅니다"
        tip={'[상품별 판매 현황]\n**비중** = 해당 행 실매출 ÷ 전체 실매출\n**평균단가** = 실매출 ÷ 판매수량\n\'미등록\' = 상품 정보에서 찾지 못한 상품\n\n분류 보기에서는 영수건수를 합칠 수 없어 표시하지 않습니다.'}
        right={<MiniRadio name="goodsView" value={view} onChange={onView} options={GOODS_VIEWS} />}
        height={480}
      >
        <DataGrid
          menuId={MENU_ID}
          gridId={`dw_goods_${view}`}
          columns={cols}
          data={grouped}
          showFooter
          excelName="실시간_상품판매"
          emptyMessage="조회 결과가 없습니다."
        />
      </ChartCard>
    </>
  );
};


// ════════════════════════════════════════════
// 탭2: 결제
// ════════════════════════════════════════════
const PAY_COLS = [
  { key: 'bc_nm',    label: '결제수단',   width: 120 },
  { key: 'amt',      label: '결제금액',   width: 110, type: 'num' },
  { key: 'pct',      label: '비중(%)',    width: 70,  align: 'right', format: blankPct },
  { key: 'cnt',      label: '결제건수',   width: 75,  type: 'num' },
  { key: 'bill_cnt', label: '영수건수',   width: 75,  type: 'num', noSum: true },
  { key: 'avg_amt',  label: '평균 결제액', width: 95, type: 'num', noSum: true },
  { key: 'ccl_amt',  label: '취소금액',   width: 95,  type: 'num' },
  { key: 'ccl_cnt',  label: '취소건수',   width: 70,  type: 'num' },
];

const PaymentTab = ({ data, searched }) => {
  const s = data?.summary || {};
  const rows = useMemo(() => (
    (data?.rows || []).map(r => ({
      ...r,
      pct: pctOf(r.amt, s.crg_amt),
      avg_amt: r.cnt ? Math.round(r.amt / r.cnt) : 0,
    }))
  ), [data, s.crg_amt]);

  const donut = useMemo(() => buildDonut(rows.map(r => [r.bc_nm, Number(r.amt) || 0])), [rows]);
  const barData = useMemo(() => [...rows].sort((a, b) => b.amt - a.amt), [rows]);

  if (!data) return <EmptyState searched={false} />;
  if (rows.length === 0) return <EmptyState searched />;

  const main = rows.reduce((m, r) => (m === null || r.amt > m.amt ? r : m), null);
  const cash = rows.find(r => r.bc_st === 'C');
  const diff = Number(s.diff_amt) || 0;

  const cards = [
    { label: '결제 합계', value: fmtMan(s.crg_amt), sub: fmtW(s.crg_amt), accent: '#2563eb',
      tip: '[결제 합계]\n오늘 **정상 승인된 결제금액 합계**(취소 승인은 차감 반영)\n삭제된 결제 줄은 제외' },
    { label: '결제 건수', value: `${numFmt(s.crg_cnt)}건`, sub: `영수건수 ${numFmt(s.bill_cnt)}건`, accent: '#10b981',
      tip: '[결제 건수]\n정상 승인된 결제 줄 수\n한 영수증을 여러 수단으로 나눠 내면 영수건수보다 많아집니다.' },
    { label: '영수증 실매출 대조', value: fmtMan(s.real_amt),
      sub: diff === 0 ? '결제 합계와 일치' : `차이 ${diff > 0 ? '+' : ''}${fmtW(diff)}`,
      color: diff === 0 ? '#111827' : '#dc2626', accent: diff === 0 ? '#10b981' : '#ef4444',
      tip: '[실매출 대조]\n영수증 기준 실매출과 결제 합계의 **차이**\n{#4ade80}0원{/}이면 정상. 차이가 크면 {#f87171}미수·외상·결제 변경{/} 등을 확인하세요.' },
    { label: '주 결제수단', value: main?.bc_nm || '-', sub: `비중 ${fmtPct(main?.pct)}`, accent: '#f59e0b',
      tip: '[주 결제수단]\n결제 금액 비중이 **가장 큰 수단**\n카드·간편결제 비중이 높을수록 현금 관리 부담이 낮음' },
    { label: '현금 비중', value: fmtPct(cash?.pct), sub: fmtW(cash?.amt), accent: '#8b5cf6',
      tip: '[현금 비중]\n**현금 결제 ÷ 결제 합계 × 100**\n{#fbbf24}현금 비중이 높은 날{/}은 시재 마감을 꼼꼼히' },
  ];

  return (
    <>
      <KpiRow cards={cards} />

      <div style={st.topRow}>
        <ChartCard
          title="💳 결제수단별 금액"
          desc="금액 큰 순"
          tip={'[결제수단별 금액]\n막대 = 결제수단별 **정상 승인 금액**(취소 상계)\n마우스를 올리면 결제 건수도 보입니다.'}
          height={320}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={barData} layout="vertical" margin={{ top: 5, right: 20, bottom: 0, left: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 9 }} tickFormatter={shortAmt} />
              <YAxis type="category" dataKey="bc_nm" width={90} tick={{ fontSize: 10 }} interval={0} />
              <Tooltip formatter={(v, name, p) => [`${fmtW(v)} · ${numFmt(p?.payload?.cnt)}건`, name]}
                       contentStyle={tooltipBox} />
              <Bar dataKey="amt" name="결제금액" radius={[0, 3, 3, 0]}>
                {barData.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="🍩 결제수단 비중"
          desc="상위 8개 + 기타"
          tip={'[결제수단 비중]\n각 수단의 **결제금액 ÷ 결제 합계 × 100**\n**간편결제**는 제휴사에 따라 카카오페이·선불카드·카드로 분리 표시됩니다.'}
          height={320}
        >
          <Donut data={donut} />
        </ChartCard>
      </div>

      <ChartCard
        title="📋 결제수단별 현황"
        tip={'[결제수단별 현황]\n**결제금액** = 정상 승인 − 취소 승인\n**평균 결제액** = 결제금액 ÷ 결제건수\n**취소금액/건수**는 참고용이며 결제금액에는 이미 반영되어 있습니다.'}
        height={380}
      >
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_payment"
          columns={PAY_COLS}
          data={rows}
          showFooter
          excelName="실시간_결제수단"
          emptyMessage="조회 결과가 없습니다."
        />
      </ChartCard>
    </>
  );
};


// ════════════════════════════════════════════
// 탭3: 시간대 (오늘 vs 어제)
// ════════════════════════════════════════════
const hourlyCols = (tLabel, yLabel) => [
  { key: 'tm',        label: '시간',              width: 70,  align: 'center' },
  { key: 'yest_amt',  label: `${yLabel} 매출`,     width: 100, type: 'num' },
  { key: 'today_amt', label: `${tLabel} 매출`,     width: 100, type: 'num', format: blankNum },
  { key: 'diff_amt',  label: '증감',              width: 95,  type: 'num', format: blankNum },
  { key: 'diff_pct',  label: '증감률(%)',          width: 75,  align: 'right', format: blankPct },
  { key: 'yest_cnt',  label: `${yLabel} 건수`,     width: 70,  type: 'num' },
  { key: 'today_cnt', label: `${tLabel} 건수`,     width: 70,  type: 'num', format: blankNum },
  { key: 'diff_cnt',  label: '건수 증감',          width: 75,  type: 'num', format: blankNum },
  { key: 'yest_vst',  label: `${yLabel} 객수`,     width: 70,  type: 'num' },
  { key: 'today_vst', label: `${tLabel} 객수`,     width: 70,  type: 'num', format: blankNum },
];

/* 해당 시간에 당일·전일 어느 쪽이든 매출/건수가 있는지 (차트·표 공통 숨김 판정) */
const hasHourData = (r) => (
  (r.today_amt || 0) !== 0 || (r.yest_amt || 0) !== 0 || (r.today_cnt || 0) !== 0 || (r.yest_cnt || 0) !== 0
);

const HourlyTab = ({ data, searched, hideEmpty, onHideEmpty }) => {
  const s   = data?.summary || {};
  const cut = data?.cut || {};
  const isToday = !!cut.is_today;
  const tLabel = isToday ? '오늘' : '당일';
  const yLabel = isToday ? '어제' : '전일';

  /* 0시 ~ 마지막 버킷까지 채우기 + 증감 */
  const rows = useMemo(() => {
    const today = data?.today || [];
    const yest  = data?.yest  || [];
    const tMap = new Map(today.map(r => [r.hr, r]));
    const yMap = new Map(yest.map(r => [r.hr, r]));
    const maxHr = Math.max(23, ...today.map(r => r.hr), ...yest.map(r => r.hr));
    const cutHour = isToday && cut.cut_hour != null ? cut.cut_hour : Infinity;
    const out = [];
    for (let h = 0; h <= maxHr; h++) {
      const t = tMap.get(h), y = yMap.get(h);
      const future = h > cutHour;                    // 아직 오지 않은 시간 (0원과 구분)
      const y_amt = Number(y?.real_amt) || 0;
      const y_cnt = Number(y?.bill_cnt) || 0;
      const y_vst = Number(y?.vst_cnt)  || 0;
      const t_amt = future ? null : (Number(t?.real_amt) || 0);
      const t_cnt = future ? null : (Number(t?.bill_cnt) || 0);
      const t_vst = future ? null : (Number(t?.vst_cnt)  || 0);
      out.push({
        hr: h, tm: hourLabel(h),
        yest_amt: y_amt, today_amt: t_amt,
        yest_cnt: y_cnt, today_cnt: t_cnt,
        yest_vst: y_vst, today_vst: t_vst,
        diff_amt: future ? null : t_amt - y_amt,
        diff_pct: (future || y_amt === 0) ? null : (t_amt - y_amt) / y_amt * 100,
        diff_cnt: future ? null : t_cnt - y_cnt,
      });
    }
    return out;
  }, [data, isToday, cut.cut_hour]);

  /* 차트: '매출 없는 시간 숨김' 이면 당일·전일 모두 매출·건수 없는 시간 제거, 아니면 앞/뒤 빈 시간대만 잘라냄 */
  const chartRows = useMemo(() => {
    if (hideEmpty) return rows.filter(hasHourData);
    const first = rows.findIndex(hasHourData);
    if (first < 0) return rows;
    let last = rows.length - 1;
    while (last > first && !hasHourData(rows[last])) last--;
    return rows.slice(first, last + 1);
  }, [rows, hideEmpty]);

  /* 표: 차트와 같은 숨김 설정 */
  const gridRows = useMemo(() => (hideEmpty ? rows.filter(hasHourData) : rows), [rows, hideEmpty]);

  const peak = useMemo(() => (
    rows.reduce((m, r) => (r.today_amt != null && (m === null || r.today_amt > m.today_amt) ? r : m), null)
  ), [rows]);

  const cols = useMemo(() => hourlyCols(tLabel, yLabel), [tLabel, yLabel]);

  if (!data) return <EmptyState searched={false} />;
  if ((data.today || []).length === 0 && (data.yest || []).length === 0) return <EmptyState searched />;

  const tBase = s.today_vst > 0 ? s.today_vst : s.today_cnt;
  const yBase = s.yest_cut_vst > 0 ? s.yest_cut_vst : s.yest_cut_cnt;
  const tAtv = tBase ? Math.round(s.today_amt / tBase) : 0;
  const yAtv = yBase ? Math.round(s.yest_cut_amt / yBase) : 0;
  const achieve = s.yest_total_amt ? pctOf(s.today_amt, s.yest_total_amt) : 0;
  const cmpLabel = isToday ? `${yLabel} 동시간 대비` : `${yLabel} 대비`;

  const cards = [
    { label: isToday ? '현재까지 실매출' : '당일 실매출', value: fmtMan(s.today_amt),
      sub: <DeltaBadge curr={s.today_amt} prev={s.yest_cut_amt} suffix={` ${cmpLabel}`} />, accent: '#2563eb',
      tip: '[현재까지 누적 매출]\n오늘 **조회 시각까지** 실매출 누적\n비교값은 {#60a5fa}어제 같은 시각까지{/}의 누적 → 하루 전체와 비교하는 왜곡을 방지\n지난 날짜를 조회하면 종일 vs 종일로 비교합니다.' },
    { label: '누적 영수건수', value: `${numFmt(s.today_cnt)}건`,
      sub: <DeltaBadge curr={s.today_cnt} prev={s.yest_cut_cnt} suffix={` ${cmpLabel}`} />, accent: '#10b981',
      tip: '[누적 영수건수]\n오늘 조회 시각까지 영수건수 vs 어제 같은 시각까지' },
    { label: '객단가', value: fmtW(tAtv),
      sub: <DeltaBadge curr={tAtv} prev={yAtv} suffix={` ${cmpLabel}`} />, accent: '#8b5cf6',
      tip: '[객단가]\n누적 실매출 ÷ 객수(미입력 시 영수건수)\n어제 동시간대 객단가와 비교' },
    { label: '피크 시간대', value: peak ? peak.tm : '-', sub: peak ? fmtW(peak.today_amt) : '', accent: '#f59e0b',
      tip: '[피크 시간대]\n오늘 **실매출이 가장 높은 1시간 구간**\n결제 시각 기준(결제 시각이 없으면 주문 시각)' },
    { label: `${yLabel} 종일 매출`, value: fmtMan(s.yest_total_amt), sub: `달성률 ${fmtPct(achieve)}`, accent: '#ec4899',
      tip: '[어제 종일 매출]\n어제 하루 전체 실매출\n**달성률** = 오늘 누적 ÷ 어제 종일 × 100' },
  ];

  return (
    <>
      <KpiRow cards={cards} />

      <ChartCard
        title="📊 시간대별 매출 비교"
        desc={`막대=실매출(${tLabel} vs ${yLabel}) · 선=${tLabel} 영수건수`}
        tip={'[시간대별 비교]\n막대 = 시간별 실매출(**오늘** vs **어제**)\n선 = 오늘 영수건수\n{#60a5fa}아직 오지 않은 시간{/}은 표시하지 않습니다.\n자정 이후 결제는 **영업일** 기준으로 "익일 N시"에 표시됩니다.\n\n**매출 없는 시간 숨김**을 켜면 당일·전일 모두 매출과 건수가 없는 시간이 차트와 아래 표에서 함께 사라집니다.'}
        right={(
          <label style={st.miniRadioItem}>
            <input type="checkbox" checked={hideEmpty} onChange={e => onHideEmpty(e.target.checked)} />
            <span>매출 없는 시간 숨김</span>
          </label>
        )}
        height={320}
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartRows} margin={{ top: 5, right: 10, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
            <XAxis dataKey="tm" tick={{ fontSize: 9 }} interval={0} />
            <YAxis yAxisId="left" tick={{ fontSize: 9 }} tickFormatter={shortAmt} />
            <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 9 }} />
            <Tooltip formatter={(v, name) => (name.includes('건수') ? `${numFmt(v)}건` : fmtW(v))}
                     labelStyle={{ fontSize: 11, fontWeight: 600 }} contentStyle={tooltipBox} />
            <Legend wrapperStyle={{ fontSize: 10 }} />
            <Bar yAxisId="left" dataKey="yest_amt"  name={`${yLabel} 매출`} fill={C_YEST}  radius={[3, 3, 0, 0]} />
            <Bar yAxisId="left" dataKey="today_amt" name={`${tLabel} 매출`} fill={C_TODAY} radius={[3, 3, 0, 0]} />
            <Line yAxisId="right" dataKey="today_cnt" name={`${tLabel} 건수`} type="monotone"
                  stroke={C_CNT} strokeWidth={2} dot={{ r: 2.5, fill: '#fff', stroke: C_CNT }} connectNulls={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="📋 시간대별 증감표"
        tip={'[시간대별 증감표]\n**증감** = 오늘 − 어제, **증감률** = 증감 ÷ 어제 × 100\n어제가 0원인 시간은 증감률을 표시하지 않습니다.\n아직 오지 않은 시간은 오늘 값이 비어 있습니다.\n위 차트의 **매출 없는 시간 숨김** 설정을 그대로 따릅니다.'}
        height={460}
      >
        <DataGrid
          menuId={MENU_ID}
          gridId="dw_hourly"
          columns={cols}
          data={gridRows}
          showFooter
          excelName="실시간_시간대비교"
          emptyMessage="조회 결과가 없습니다."
        />
      </ChartCard>
    </>
  );
};


// ════════════════════════════════════════════
// 탭4: 테이블 현황 (실시간 좌석 배치도)
// ════════════════════════════════════════════
/* 좌표 규약은 매장 POS(CubeStation table_layout_db.py)와 공유한다.
 *   · 논리 캔버스 1000 x 630 기준 정수 px → 컨테이너 폭에 맞춰 통째로 축소
 *   · 모양 'C'=원, 그 외/빈값 = 둥근 사각
 *   · 분류의 가로 칸수(wdt_row) 0 = 자유형(좌표) / N = N열 격자(정렬 순서)
 *
 * 좌표가 아직 안 올라온 매장은 자유형이어도 칸 크기가 비어 있다 → 격자로 떨어뜨린다.
 * 덕분에 좌표 전송이 시작되기 전에도 화면이 제 구실을 한다. */
const CANVAS_W = 1000;
const CANVAS_H = 630;
const SEAT_W   = 90;
const SEAT_H   = 90;
/* 격자 칸 높이 — 이름·인원/시간·금액·주문상품 네 줄이 들어가야 해서 좌표 기본값보다 조금 높다 */
const GRID_CELL_H = 112;
const SEAT_GAP = 10;
const AUTO_COLS = Math.max(1, Math.floor((CANVAS_W - SEAT_GAP) / (SEAT_W + SEAT_GAP)));

/* 오래 앉아 있는 자리 강조 기준(분) */
const STAY_WARN = 120;
const STAY_LONG = 180;

const SEAT_STYLE = {
  free:    { bg: '#f8fafc', bd: '#e2e8f0', fg: '#94a3b8', label: '공석' },
  used:    { bg: '#dcfce7', bd: '#4ade80', fg: '#14532d', label: '사용중' },
  paid:    { bg: '#fef3c7', bd: '#fbbf24', fg: '#78350f', label: '결제완료' },
  fixture: { bg: '#eceff3', bd: '#e2e8f0', fg: '#b6bfcc', label: '' },
};

const fmtStay = (m) => {
  if (m === null || m === undefined) return '-';
  const n = Math.max(0, Number(m) || 0);
  return n >= 60 ? `${Math.floor(n / 60)}시간 ${n % 60}분` : `${n}분`;
};
/* 칸 안에 들어갈 짧은 형태 — 1시간 넘으면 1:05 */
const fmtStayShort = (m) => {
  if (m === null || m === undefined) return '';
  const n = Math.max(0, Number(m) || 0);
  return n >= 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : `${n}분`;
};

/* 좌석 배치 계산 → { laid, height, mode }. forceGrid 는 '전체' 분류용(분류가 섞이면 좌표가 겹친다).
 * mode 'free' = 좌표 배치 / 'grid' = 격자 배치. 공백 칸을 어떻게 그릴지가 모드에 따라 다르다. */
const layoutSeats = (seats, wdtRow, forceGrid = false, autoCols = AUTO_COLS) => {
  const cols = Number(wdtRow) || 0;
  const hasCoord = !forceGrid && cols === 0
    && seats.some(r => Number(r.w) > 0 && Number(r.h) > 0);

  if (hasCoord) {
    const laid = seats.map(r => ({
      ...r,
      _x: Number(r.x) || 0, _y: Number(r.y) || 0,
      _w: Number(r.w) || SEAT_W, _h: Number(r.h) || SEAT_H,
    }));
    const bottom = laid.reduce((m, r) => Math.max(m, r._y + r._h), 0);
    return { laid, height: Math.max(CANVAS_H, bottom + SEAT_GAP), mode: 'free' };
  }

  const n  = cols > 0 && !forceGrid ? Math.min(cols, 30) : autoCols;
  const cw = Math.max(60, Math.floor((CANVAS_W - SEAT_GAP * (n + 1)) / n));
  const ch = Math.min(GRID_CELL_H, cw);
  const ordered = [...seats].sort((a, b) =>
    (Number(a.sort_no) || 0) - (Number(b.sort_no) || 0)
    || String(a.stb_nm || '').localeCompare(String(b.stb_nm || '')));
  const laid = ordered.map((r, i) => ({
    ...r,
    _x: SEAT_GAP + (i % n) * (cw + SEAT_GAP),
    _y: SEAT_GAP + Math.floor(i / n) * (ch + SEAT_GAP),
    _w: cw, _h: ch,
  }));
  const rows = Math.ceil(ordered.length / n) || 1;
  return { laid, height: Math.max(240, SEAT_GAP + rows * (ch + SEAT_GAP)), mode: 'grid' };
};


/* 좌석 한 칸 */
const SeatBox = ({ r, scale, selected, onSelect }) => {
  const stl      = SEAT_STYLE[r.state] || SEAT_STYLE.free;
  const fixture  = r.state === 'fixture';
  const el       = r.elapsed_min ?? 0;
  const isLong   = r.state === 'used' && el >= STAY_LONG;
  const isWarn   = r.state === 'used' && !isLong && el >= STAY_WARN;
  /* POS에서 지정한 칸 색은 테두리로만 남긴다 — 채움색은 점유 상태가 가져간다 */
  const posColor = pbColorToCss(r.dp_color);
  const bd = isLong ? '#ef4444' : isWarn ? '#f97316' : (posColor || stl.bd);
  const f  = (px) => Math.max(8, Math.round(px * scale));

  return (
    <div
      onClick={fixture ? undefined : () => onSelect(r)}
      title={fixture ? r.stb_nm
        : [`${r.stb_nm} · ${stl.label}`, r.gd_nm, r.add_gd_nm].filter(Boolean).join('\n')}
      style={{
        position: 'absolute',
        left: r._x * scale, top: r._y * scale,
        width: r._w * scale, height: r._h * scale,
        boxSizing: 'border-box', overflow: 'hidden', padding: 2,
        background: stl.bg, color: stl.fg,
        border: `${isLong || isWarn ? 2 : 1}px solid ${bd}`,
        outline: selected ? '2px solid #2563eb' : 'none',
        borderRadius: r.shape === 'C' ? '50%' : Math.max(4, Math.round(8 * scale)),
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', gap: 1,
        cursor: fixture ? 'default' : 'pointer',
      }}
    >
      <div style={{
        fontSize: f(13), fontWeight: 700, lineHeight: 1.1, maxWidth: '100%',
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>{r.stb_nm}</div>

      {!fixture && r.state === 'free' && (
        <div style={{ fontSize: f(10) }}>{stl.label}</div>
      )}
      {!fixture && r.state !== 'free' && (
        <>
          <div style={{ fontSize: f(10), fontWeight: 600 }}>
            {Number(r.vst_cnt) > 0 ? `${r.vst_cnt}명 · ` : ''}{fmtStayShort(r.elapsed_min)}
          </div>
          <div style={{ fontSize: f(11), fontWeight: 700 }}>{numFmt(r.amt)}</div>
          {/* 지금 주문 중인 상품 — 칸이 충분히 클 때만. 전체 내역은 마우스를 올리거나 칸을 누르면 본다 */}
          {r.gd_nm && r._h * scale >= 64 && (
            <div style={{
              fontSize: f(9), fontWeight: 500, opacity: 0.8, maxWidth: '100%',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>{r.gd_nm}</div>
          )}
        </>
      )}
      {r.mts_yn === 'Y' && (
        <div style={{ position: 'absolute', top: 2, right: 4, fontSize: f(9), fontWeight: 700 }}>합석</div>
      )}
    </div>
  );
};


/* 선택한 좌석 상세 — 배치도 오른쪽 세로 패널 (폭은 KPI 카드 1칸과 동일) */
const SeatDetail = ({ r }) => {
  if (!r) {
    return (
      <div style={st.detailEmpty}>칸을 누르면<br />주문 내용을 보여줍니다.</div>
    );
  }
  const stl = SEAT_STYLE[r.state] || SEAT_STYLE.free;
  const items = [
    ['인원',     Number(r.vst_cnt) > 0 ? `${r.vst_cnt}명` : '-'],
    ['경과',     r.state === 'free' ? '-' : fmtStay(r.elapsed_min)],
    ['담당',     r.suser_nm || '-'],
    ['고객',     r.cs_nm || '-'],
    ['주문 POS', r.use_pos_nm || '-'],
    ['합석',     r.mts_yn === 'Y' ? `예 (${r.mts_bs_stb || '-'})` : '아니오'],
  ];
  const orders = [r.gd_nm, r.add_gd_nm].filter(Boolean).join(', ');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 15, fontWeight: 800, color: '#111827' }}>{r.stb_nm}</span>
        <span style={{
          fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 10,
          background: stl.bg, color: stl.fg, border: `1px solid ${stl.bd}`,
        }}>{stl.label}</span>
      </div>

      <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: -0.5, color: '#111827', lineHeight: 1 }}>
        {fmtW(r.amt)}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(70px, 1fr))', gap: '6px 10px' }}>
        {items.map(([k, v]) => (
          <div key={k} style={{ fontSize: 11, minWidth: 0 }}>
            <div style={{ color: '#9ca3af' }}>{k}</div>
            <div style={{ color: '#374151', fontWeight: 600, overflow: 'hidden',
                          textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v}</div>
          </div>
        ))}
      </div>

      {orders && (
        <div>
          <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 2 }}>주문</div>
          <div style={{ fontSize: 11, color: '#374151', lineHeight: 1.6,
                        maxHeight: 150, overflowY: 'auto' }}>{orders}</div>
        </div>
      )}
      {r.memo && (
        <div>
          <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 2 }}>메모</div>
          <div style={{ fontSize: 11, color: '#b45309', lineHeight: 1.6 }}>{r.memo}</div>
        </div>
      )}
    </div>
  );
};


const TableTab = ({ data, shops, shopId, onShopId }) => {
  const [minorId, setMinorId] = useState('');
  const [sel, setSel] = useState(null);
  const boxRef = useRef(null);
  const [boxW, setBoxW] = useState(CANVAS_W);

  /* 컨테이너 폭 추적 → 논리 캔버스를 통째로 축소한다 */
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(es => {
      const w = es[0]?.contentRect?.width || 0;
      if (w > 0) setBoxW(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [data]);

  const minors = data?.minors  || [];
  const seats  = data?.seats   || [];
  const s      = data?.summary || {};

  /* 조회 결과가 바뀌면 분류 선택을 추려내고 상세는 닫는다 */
  useEffect(() => {
    setSel(null);
    setMinorId(prev => (minors.some(m => m.stbmr_id === prev) ? prev
                                                              : (minors[0]?.stbmr_id ?? '')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const curMinor = minors.find(m => m.stbmr_id === minorId) || minors[0] || null;
  /* 분류 유형 'A' = 매장 전 좌석을 모아 보는 가상 분류 (PB/CDPOS 규칙) */
  const isAll = (curMinor?.stbmr_st || '') === 'A';

  const viewSeats = useMemo(() => (
    isAll ? seats : seats.filter(r => r.stbmr_id === (curMinor?.stbmr_id ?? ''))
  ), [seats, isAll, curMinor]);

  /* 자동 격자(좌표 없음 / '전체' 분류)의 열 수는 실제 보드 폭에서 정한다.
   * 논리 캔버스가 폭에 맞춰 축소되므로, 열을 고정하면 상세 패널이 붙은 좁은 화면에서
   * 칸이 읽기 힘들 만큼 작아진다. 열 수를 줄여 칸 크기를 100px 안팎으로 유지한다. */
  const autoCols = useMemo(
    () => Math.max(4, Math.min(12, Math.floor((boxW || CANVAS_W) / 105))),
    [boxW],
  );

  const { laid, height, mode } = useMemo(
    () => layoutSeats(viewSeats, curMinor?.wdt_row || 0, isAll, autoCols),
    [viewSeats, curMinor, isAll, autoCols],
  );

  const scale = Math.min((boxW || CANVAS_W) / CANVAS_W, 1.2);
  /* 벽·통로 같은 공백 칸은 테이블 수에 넣지 않는다 — 백엔드 summary 와 같은 기준 */
  const seatCnt = viewSeats.filter(r => r.state !== 'fixture').length;

  if (!data) return <EmptyState searched={false} msg="매장을 선택하면 테이블 현황을 보여줍니다." />;
  if (data.enabled === false) {
    return <EmptyState searched msg="이 매장은 실시간 테이블 현황을 사용하지 않습니다." />;
  }
  if (!seats.length) return <EmptyState searched msg="등록된 테이블이 없습니다." />;

  const cards = [
    { label: '전체 테이블', value: numFmt(s.total), sub: `공석 ${numFmt(s.free)}개`, accent: '#2563eb',
      tip: '[전체 테이블]\n매장에 등록된 **주문 가능한 자리** 수\n벽·입구처럼 주문을 받지 않는 칸은 세지 않습니다.' },
    { label: '사용중', value: numFmt(s.occupied), sub: `점유율 ${fmtPct(s.occupy_pct)}`, accent: '#10b981',
      tip: '[사용중]\n손님이 앉아 있는 자리 수 (계산을 마치고 아직 정리 전인 자리 포함)\n**점유율** = 사용중 ÷ 전체 테이블 × 100' },
    { label: '재석 인원', value: `${numFmt(s.vst_cnt)}명`, sub: `정리 대기 ${numFmt(s.paid)}개`, accent: '#8b5cf6',
      tip: '[재석 인원]\n사용중인 자리에 입력된 **인원 수의 합**\n인원을 입력하지 않는 매장은 0으로 보입니다.\n\n**정리 대기** = 계산은 끝났는데 아직 자리가 비워지지 않은 곳' },
    { label: '미결제 금액', value: fmtMan(s.open_amt), sub: fmtW(s.open_amt), accent: '#f59e0b',
      tip: '[미결제 금액]\n아직 계산하지 않은 자리의 **주문 금액 합계**\n지금 매장에 앉아 있는 손님이 만들고 있는 매출입니다.' },
    { label: '평균 체류', value: fmtStay(s.avg_stay), sub: '첫 주문 시각 기준', accent: '#ec4899',
      tip: '[평균 체류]\n사용중인 자리의 **첫 주문 이후 지난 시간**의 평균\n{#fbbf24}2시간 넘으면 주황{/}, {#f87171}3시간 넘으면 빨강{/} 테두리로 표시합니다.' },
  ];

  return (
    <>
      {shops.length > 1 && (
        <div style={st.chipRow}>
          <span style={st.chipRowLabel}>매장</span>
          {shops.map(sh => (
            <button type="button" key={sh.shop_id}
              onClick={() => onShopId(sh.shop_id)}
              style={{ ...st.pick, ...(sh.shop_id === shopId ? st.pickOn : {}) }}>
              {sh.shop_nm || sh.shop_id}
            </button>
          ))}
        </div>
      )}

      <KpiRow cards={cards} />

      {/* 매장 POS 가 보통 1024x768 이라 세로가 귀하다. 상세는 아래가 아니라 오른쪽에 둔다. */}
      <div style={st.boardRow}>
        {/* 제목·부제·분류 선택을 한 줄에 모은다. ChartCard 는 부제를 제목 아래 줄로,
            children 을 그 아래로 내려 세 줄이 되므로 여기서는 쓰지 않는다. */}
        <div style={{ ...st.card, height: 'auto' }}>
          <div style={st.boardHead}>
            <span style={st.cardTitle}>
              🪑 테이블 배치 현황
              <InfoTip text={'[색 보는 법]\n· {#4ade80}초록{/} 사용중\n· {#fbbf24}노랑{/} 결제완료 — 계산은 끝났고 아직 정리 전\n· {#9ca3af}회색{/} 공석\n· 테두리 {#fb923c}주황{/} 2시간 초과\n· 테두리 {#f87171}빨강{/} 3시간 초과'} />
            </span>
            <span style={st.cardDesc}>
              {curMinor ? `${curMinor.stbmr_nm} · 테이블 ${seatCnt}개` : ''}
            </span>
            {minors.length > 1 && (
              <span style={st.boardHeadPicks}>
                {minors.map(m => (
                  <button type="button" key={m.stbmr_id || '_none'}
                    onClick={() => { setMinorId(m.stbmr_id); setSel(null); }}
                    style={{ ...st.pick, ...(m.stbmr_id === (curMinor?.stbmr_id ?? '') ? st.pickOn : {}) }}>
                    {m.stbmr_nm}
                  </button>
                ))}
              </span>
            )}
          </div>

          <div ref={boxRef} style={{ width: '100%', overflow: 'auto' }}>
            <div style={{ position: 'relative', width: '100%', height: height * scale }}>
              {laid.map(r => (
                /* 격자 배치에서는 공백 칸(STB_DP_SPC_YN='Y')을 그리지 않는다.
                   자리는 순서대로 잡아 뒀으므로 그 칸만 비어 보인다.
                   좌표 배치에서는 벽·입구처럼 그림의 일부라 그대로 남긴다. */
                (mode === 'grid' && r.state === 'fixture') ? null : (
                  <SeatBox key={r.stb_id} r={r} scale={scale}
                           selected={sel?.stb_id === r.stb_id}
                           onSelect={setSel} />
                )
              ))}
            </div>
          </div>
        </div>

        <div style={{ ...st.card, height: 'auto' }}>
          <SeatDetail r={sel} />
        </div>
      </div>
    </>
  );
};


// ════════════════════════════════════════════
// 스타일 객체 (DaypartAnalysis 리포트 카드 규격)
// ════════════════════════════════════════════
const st = {
  emptyMsg: {
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    height: 240, fontSize: 14, color: '#9ca3af',
  },
  statusRow: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' },
  chip: {
    fontSize: 11, fontWeight: 500, color: '#4b5563', background: '#eef0f4',
    padding: '4px 10px', borderRadius: 16,
  },
  kpiRow: { display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 8 },
  kpiCard: {
    background: '#fff', border: '1px solid rgba(0,0,0,.04)', borderRadius: 12,
    padding: '13px 12px 11px', boxShadow: '0 1px 3px rgba(0,0,0,.05)',
    position: 'relative', overflow: 'visible',
  },
  kpiAccent: { position: 'absolute', top: 0, left: 0, right: 0, height: 3, borderRadius: '12px 12px 0 0' },
  kpiLabel: { fontSize: 10, color: '#9ca3af', fontWeight: 500, marginBottom: 3, display: 'flex', alignItems: 'center' },
  kpiValue: { fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontSize: 20, fontWeight: 700, letterSpacing: -0.5, lineHeight: 1 },
  kpiSub: { fontSize: 10, marginTop: 3, fontWeight: 500, color: '#4b5563', display: 'flex', alignItems: 'center', gap: 4 },
  topRow: { display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 10, marginBottom: 8 },
  card: {
    background: '#fff', border: '1px solid rgba(0,0,0,.04)', borderRadius: 12,
    padding: '14px 16px', boxShadow: '0 1px 3px rgba(0,0,0,.05)',
    display: 'flex', flexDirection: 'column', minHeight: 0, height: 260,
    overflow: 'visible', marginBottom: 8,
  },
  cardHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, flexShrink: 0 },
  cardTitle: { fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 },
  cardDesc: { fontSize: 10.5, color: '#9ca3af', marginTop: 1 },
  miniRadio: { display: 'flex', gap: 10, alignItems: 'center' },
  miniRadioItem: { display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer', whiteSpace: 'nowrap' },

  /* 테이블 탭 — 매장·분류 고르기 칩, 색상 범례 */
  chipRow: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 8 },
  chipRowLabel: { fontSize: 11, color: '#9ca3af', fontWeight: 600, marginRight: 2 },
  pick: {
    fontSize: 11.5, fontWeight: 600, color: '#4b5563', background: '#fff',
    border: '1px solid #e5e7eb', borderRadius: 14, padding: '4px 12px', cursor: 'pointer',
  },
  pickOn: { background: '#2563eb', borderColor: '#2563eb', color: '#fff' },
  detailEmpty: {
    display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center',
    height: '100%', minHeight: 72, fontSize: 12, color: '#9ca3af', lineHeight: 1.7,
  },
  boardHead: {
    display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
    marginBottom: 8, flexShrink: 0,
  },
  boardHeadPicks: { display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' },
  boardRow: {
    display: 'grid',
    /* 오른쪽 상세는 위 KPI 카드 1칸과 같은 폭 — kpiRow 가 repeat(5, 1fr) + gap 10 이다 */
    gridTemplateColumns: 'minmax(0, 1fr) calc((100% - 40px) / 5)',
    gap: 10, alignItems: 'stretch',
  },
};


export default RtSalesMix;
