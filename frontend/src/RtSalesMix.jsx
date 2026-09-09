/**
 * RtSalesMix.jsx – 실시간 판매 분석 (세일즈믹스)
 * 메뉴 ID: m_rt_sales_mix
 *
 * 마감 전 영수증 원장을 직접 집계해 "지금 이 순간까지"의 판매 구성을 본다.
 *  - 탭1 상품   : 상품별 수량·실매출·비중 (상품/소분류/중분류/대분류 뷰), TOP10, 대분류 도넛
 *  - 탭2 결제   : 결제수단별 금액·건수·비중, 영수증 실매출과 대조
 *  - 탭3 시간대 : 시간대별 실매출 오늘 vs 어제, 증감표 (어제 '동시간대' 누적과 비교)
 *
 * 규칙: 매장 1곳 이상(멀티선택 시 합산, ALL 불가) + 단일 영업일 필수(원장 PK Seek). 자동 갱신 없음(조회 버튼).
 *       조회 버튼은 활성 탭만 조회하고, 탭을 바꾸면 그 탭이 같은 조건으로 아직 안 불려온 경우 자동 조회.
 * API : GET /api/rt-sales-mix/goods | /payment | /hourly   (h_id, s_id, shop_id, bsn_dt)
 */

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import PageToolbar from './PageToolbar';
import { SingleDatePicker, getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt, fmtW, shortAmt, fmtMan, fmtPct } from './formatUtils';
import { useAbort } from './fetchUtils';
import {
  ComposedChart, BarChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell,
} from 'recharts';

const MENU_ID = 'm_rt_sales_mix';

const TABS = [
  { key: 'goods',   label: '상품' },
  { key: 'payment', label: '결제' },
  { key: 'hourly',  label: '시간대' },
];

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

  /* ── 조회 버튼: 활성 탭만 ── */
  const doSearch = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (!bsnDt) { showMsg('영업일을 선택하세요.', 'warning'); return; }
    const params = { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, bsn_dt: bsnDt };
    const key = `${params.h_id}|${params.s_id}|${params.shop_id}|${params.bsn_dt}`;
    appliedRef.current = { params, key };
    fetchTab(TABS[activeTab].key, params, key);
  }, [filters, bsnDt, activeTab, fetchTab]);

  /* ── 탭 전환: 같은 조건으로 아직 안 불러온 탭이면 자동 조회 ── */
  useEffect(() => {
    const ap = appliedRef.current;
    if (!ap) return;
    const k = TABS[activeTab].key;
    if (loadedKey[k] !== ap.key) fetchTab(k, ap.params, ap.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  const curKey  = TABS[activeTab].key;
  const curData = tabData[curKey];
  const shopNm  = curData?.shop_nm || appliedRef.current?.params?.shop_id || '';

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
        </div>

        {activeTab === 0 && (
          <GoodsTab data={tabData.goods} searched={searched}
                    view={goodsView} onView={setGoodsView}
                    topMetric={topMetric} onTopMetric={setTopMetric} />
        )}
        {activeTab === 1 && (
          <PaymentTab data={tabData.payment} searched={searched} />
        )}
        {activeTab === 2 && (
          <HourlyTab data={tabData.hourly} searched={searched}
                     hideEmpty={hideEmptyHours} onHideEmpty={setHideEmptyHours} />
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
};


export default RtSalesMix;
