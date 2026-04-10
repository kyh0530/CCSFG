/**
 * CustRetentionAnalysis.jsx – 고객 재방문율 / 리텐션 분석 리포트
 *
 * 구성:
 *   1) KPI 카드 6개: 재방문율, 2회차전환율, 신규고객수, 이탈률, 평균방문간격, 기존고객매출비중
 *   2) 월별 재방문율 추이 (30/60/90일) - Line 차트
 *   3) 방문 빈도 분포 - Bar + 누적 Line
 *   4) 신규 vs 기존 매출 비중 추이 - Stacked 100% Bar
 *   5) 코호트 리텐션 히트맵 - HTML 테이블
 *
 * API 엔드포인트:
 *   GET /api/cust-retention/data → 전체 데이터
 */

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt, shortAmt, fmtPct, fmtMan } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, Cell,
  PieChart, Pie,
} from 'recharts';

const MENU_ID = 'm_cust_retention';

/* ── 조회 기간 프리셋 ── */
const PERIOD_OPTIONS = [
  { label: '최근 1개월', value: 1 },
  { label: '최근 3개월', value: 3 },
  { label: '최근 6개월 (권장)', value: 6 },
  { label: '최근 12개월', value: 12 },
];

// ════════════════════════════════════════════
// 메인 컴포넌트
// ════════════════════════════════════════════
const CustRetentionAnalysis = ({ user, onClose }) => {
  const searchCtrlRef = useRef(null);

  // 언마운트 시 진행 중인 요청 취소
  useEffect(() => {
    return () => { searchCtrlRef.current?.abort(); };
  }, []);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  // ── 필터 ──
  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [periodMonths, setPeriodMonths] = useState(6);
  const dates = useMemo(() => {
    const to = new Date();
    const fm = new Date();
    fm.setMonth(fm.getMonth() - periodMonths);
    const pad = (n) => String(n).padStart(2, '0');
    return {
      fromDate: `${fm.getFullYear()}-${pad(fm.getMonth() + 1)}-${pad(fm.getDate())}`,
      toDate: `${to.getFullYear()}-${pad(to.getMonth() + 1)}-${pad(to.getDate())}`,
    };
  }, [periodMonths]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  // ── 데이터 ──
  const [kpiData, setKpiData] = useState(null);
  const [monthlyRetention, setMonthlyRetention] = useState([]);
  const [freqDistribution, setFreqDistribution] = useState([]);
  const [newVsExisting, setNewVsExisting] = useState([]);
  const [tierData, setTierData] = useState([]);

  // ── 조회 ──
  const doSearch = useCallback(async () => {
    // 이전 조회 취소
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    setLoading(true);
    try {
      setSearched(true);
      const params = {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      };

      const result = await apiFetchRaw('/api/cust-retention/data', params, { signal: ctrl.signal });

      setKpiData(result.kpi || null);
      setMonthlyRetention(result.monthly_retention || []);
      setFreqDistribution(result.freq_distribution || []);
      setNewVsExisting(result.new_vs_existing || []);
      setTierData(result.tier_contribution || []);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  // ── 버튼 ──
  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, doSearch, onClose]);


  // ════════════════════════════════════════
  // 렌더
  // ════════════════════════════════════════
  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100vh',
                  overflow:'hidden', position:'relative', background:'#fff' }}>
      {/* ── 툴바 ── */}
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new:false, search:true, delete:false, save:false, close:true }}
          onButton={onButton}
        >
          <div className="toolbar-date">
            <span>분석 기간</span>
            <select
              value={periodMonths}
              onChange={(e) => setPeriodMonths(Number(e.target.value))}
              style={{ height: 28, border: '1px solid #d1d5db', borderRadius: 4, padding: '0 8px', fontSize: 12 }}
            >
              {PERIOD_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
        </PageToolbar>
      </div>

      {/* ── 본문 ── */}
      <div style={{ flex:1, minHeight:0, overflow:'auto', background:'#f3f4f6', padding:'6px 16px' }}>
        {/* ── 타이틀 (조건 밖, 항상 표시) ── */}
        <div style={st.header}>
          <div style={st.headerTitle}>
            🔄 고객 재방문율 / 리텐션 분석
            <InfoTip text={"고객의 **재방문 패턴**과 {#60a5fa}리텐션(유지율){/}을 다각도로 분석합니다.\n\n[핵심 지표]\n· **재방문율** = 2회 이상 방문 고객 ÷ 전체 고객\n· **코호트 리텐션** = 첫 방문월 기준 {#4ade80}후속 방문 추적{/}\n· **신규 vs 기존** = 매출 구성비 변화 추이\n· {#fbbf24}방문 빈도 분포{/} = 고객 방문 횟수별 분포\n\n재방문율이 {#4ade80}높을수록{/} 안정적 매출 기반\n이탈률이 {#f87171}높을수록{/} 고객 유지 전략 필요"} />
            <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>Customer Retention &amp; Revisit Analysis</span>
          </div>
          <div style={{ display:'flex', gap:8 }}>
            <span style={st.chip}>{dates.fromDate} ~ {dates.toDate}</span>
          </div>
        </div>

        {!searched ? (
          <div style={st.emptyMsg}>조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : !kpiData || kpiData.total_custs === 0 ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          <>
            {/* ── KPI 카드 6개 ── */}
            <KpiRow kpi={kpiData} />

            {/* ── 상단: 월별 재방문율 + 방문빈도 분포 ── */}
            <div style={st.topRow}>
              <RetentionTrendChart data={monthlyRetention} />
              <FreqDistChart data={freqDistribution} />
            </div>

            {/* ── 하단: 신규vs기존 + 고객등급별 매출 기여도 ── */}
            <div style={st.topRow}>
              <NewVsExistingChart data={newVsExisting} />
              <CustomerTierChart data={tierData} />
            </div>
          </>
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};


// ════════════════════════════════════════════
// KPI 카드 행
// ════════════════════════════════════════════
const KpiRow = ({ kpi }) => {
  const cards = [
    {
      label: '전체 재방문율',
      value: fmtPct(kpi.revisit_rate),
      accent: '#2563eb',
      sub: `재방문 ${numFmt(kpi.revisit_custs)}명 / 전체 ${numFmt(kpi.total_custs)}명`,
      tooltip: '[재방문율 산출]\n기간 내 {#4ade80}2회 이상{/} 방문한 고객 ÷ **전체 고유 고객** × 100\n\n{#60a5fa}높을수록{/} 고객 충성도가 높은 매장\n{#f87171}30% 미만{/}이면 신규 유입 의존도 높음',
    },
    {
      label: '2회차 전환율',
      value: fmtPct(kpi.convert_2nd),
      accent: '#7c3aed',
      sub: `1회 방문 → 2회 이상 전환`,
      tooltip: '[2회차 전환율]\n1회 방문 고객 중 **2회 이상** 재방문한 비율\n첫 방문 경험이 {#4ade80}만족스러울수록{/} 전환율 상승\n\n{#fbbf24}업계 평균 20~35%{/}',
    },
    {
      label: '신규 고객수',
      value: numFmt(kpi.new_custs) + '명',
      accent: '#10b981',
      sub: `전체의 ${fmtPct(100 - kpi.revisit_rate)}`,
      tooltip: '[신규 고객]\n기간 내 {#4ade80}1회만{/} 방문한 고객 수\n\n신규 유입이 {#60a5fa}많으면{/} 마케팅 효과 양호\n단, 재방문 전환이 낮으면 {#f87171}일회성 방문{/}에 그침',
    },
    {
      label: '이탈률 (미재방문)',
      value: fmtPct(kpi.churn_rate),
      accent: '#ef4444',
      sub: `${numFmt(kpi.new_custs)}명이 재방문하지 않음`,
      tooltip: '[이탈률]\n기간 내 {#f87171}1회만 방문{/}하고 재방문하지 않은 비율\n= 100% - 재방문율\n\n{#fbbf24}70% 이상{/}이면 고객 유지 전략 시급\n{#4ade80}50% 이하{/}면 양호한 수준',
    },
    {
      label: '평균 방문 간격',
      value: kpi.avg_visit_interval + '일',
      accent: '#f59e0b',
      sub: '재방문 고객 기준',
      tooltip: '[방문 간격 산출]\n재방문 고객의 **첫 방문일~마지막 방문일** 간격 ÷ **(방문횟수-1)**\n\n간격이 {#4ade80}짧을수록{/} 자주 방문하는 충성 고객\n{#f87171}30일 이상{/}이면 방문 빈도 개선 필요',
    },
    {
      label: '기존고객 매출 비중',
      value: fmtPct(kpi.existing_revenue_pct),
      accent: '#059669',
      sub: `기존 ${fmtMan(kpi.existing_amt)} / 전체 ${fmtMan(kpi.total_amt)}`,
      tooltip: '[기존고객 매출 비중]\n{#4ade80}2회 이상{/} 방문 고객의 매출 ÷ **전체 매출** × 100\n\n{#60a5fa}70% 이상{/}이면 단골 기반 안정 매출\n{#f87171}40% 미만{/}이면 신규 의존 → 변동성 높음',
    },
  ];

  return (
    <div style={st.kpiRow}>
      {cards.map((c, i) => (
        <div key={i} style={st.kpiCard}>
          <div style={{ ...st.kpiAccent, background: c.accent }} />
          <div style={st.kpiLabel}>
            {c.label}
            <InfoTip text={c.tooltip} />
          </div>
          <div style={st.kpiValue}>{c.value}</div>
          <div style={st.kpiSub}>{c.sub}</div>
        </div>
      ))}
    </div>
  );
};


// ════════════════════════════════════════════
// 월별 고객 추이 (신규/재방문 + 재방문율)
// ════════════════════════════════════════════
const RetentionTrendChart = ({ data }) => {
  const chartData = useMemo(() =>
    data.map(r => ({
      ...r,
      label: r.month ? `${parseInt(r.month.split('-')[1], 10)}월` : r.month,
    })),
  [data]);

  return (
    <div style={st.card}>
      <div style={st.cardHeader}>
        <div>
          <div style={st.cardTitle}>
            📈 월별 고객 추이
            <InfoTip text={"[차트 해석]\n{#93c5fd}■ 신규{/} = 해당 월이 **첫 방문**인 고객 수\n{#2563eb}■ 재방문{/} = 이전 월에도 방문 이력이 있는 고객 수\n{#f59e0b}━ 선{/} = 재방문 비율 (%)\n\n재방문 비율이 {#4ade80}상승{/}하면 충성 고객 확대\n{#f87171}하락{/}하면 신규 유입 위주 → 리텐션 점검 필요"} />
          </div>
          <div style={st.cardDesc}>막대=신규·재방문 고객수 · 선=재방문 비율</div>
        </div>
      </div>
      <div style={{ flex:1, minHeight:0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top:5, right:10, bottom:0, left:0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
            <XAxis dataKey="label" tick={{ fontSize:9 }} />
            <YAxis yAxisId="left" tick={{ fontSize:9 }} />
            <YAxis yAxisId="right" orientation="right" tick={{ fontSize:9 }} tickFormatter={v => v + '%'} />
            <Tooltip
              formatter={(v, name) => name === '재방문율' ? v + '%' : numFmt(v) + '명'}
              labelStyle={{ fontSize:11, fontWeight:600 }}
              contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }}
            />
            <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize:10 }} />
            <Bar yAxisId="left" dataKey="new_cnt" name="신규" stackId="a" fill="#93c5fd" radius={[0,0,0,0]} />
            <Bar yAxisId="left" dataKey="returning_cnt" name="재방문" stackId="a" fill="#2563eb" radius={[3,3,0,0]} />
            <Line yAxisId="right" dataKey="returning_rate" name="재방문율" type="monotone"
                  stroke="#f59e0b" strokeWidth={2.5}
                  dot={{ r:3, fill:'#fff', stroke:'#f59e0b', strokeWidth:2 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};


// ════════════════════════════════════════════
// 방문 빈도 분포 (Bar + 누적 Line)
// ════════════════════════════════════════════
const FreqDistChart = ({ data }) => {
  return (
    <div style={st.card}>
      <div style={st.cardHeader}>
        <div>
          <div style={st.cardTitle}>
            📊 방문 빈도 분포
            <InfoTip text={"[차트 구성]\n**막대** = 방문횟수별 {#60a5fa}고객 수{/}\n**선** = {#f59e0b}누적 비율(%){/}\n\n1회 방문이 {#f87171}과반수{/}이면 재방문 유도 필요\n3회 이상 비율이 {#4ade80}높을수록{/} 충성 고객 기반 탄탄"} />
          </div>
          <div style={st.cardDesc}>막대=고객수 / 선=누적비율(%)</div>
        </div>
      </div>
      <div style={{ flex:1, minHeight:0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top:5, right:10, bottom:0, left:0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
            <XAxis dataKey="label" tick={{ fontSize:9 }} />
            <YAxis yAxisId="left" tick={{ fontSize:9 }} />
            <YAxis yAxisId="right" orientation="right" tick={{ fontSize:9 }} tickFormatter={v => v + '%'} domain={[0, 100]} />
            <Tooltip
              formatter={(v, name) => name === '누적비율' ? [v + '%', name] : [numFmt(v) + '명', name]}
              labelStyle={{ fontSize:11, fontWeight:600 }}
              contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }}
            />
            <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize:10 }} />
            <Bar yAxisId="left" dataKey="count" name="고객수" fill="#6366f1" radius={[3,3,0,0]} />
            <Line yAxisId="right" dataKey="cum_pct" name="누적비율" type="monotone"
                  stroke="#f59e0b" strokeWidth={2} dot={{ r:3, fill:'#fff', stroke:'#f59e0b' }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};


// ════════════════════════════════════════════
// 신규 vs 기존 매출 비중 추이 (Stacked 100% Bar)
// ════════════════════════════════════════════
const NewVsExistingChart = ({ data }) => {
  return (
    <div style={st.card}>
      <div style={st.cardHeader}>
        <div>
          <div style={st.cardTitle}>
            💰 신규 vs 기존 고객 매출 비중
            <InfoTip text={"[차트 해석]\n각 월의 매출을 **신규 고객**(첫 방문월)과 **기존 고객**(재방문)으로 구분\n\n{#10b981}초록{/} = 기존 고객 매출 비중\n{#6366f1}보라{/} = 신규 고객 매출 비중\n\n기존 고객 비중이 {#4ade80}높을수록{/} 안정적 매출\n신규 비중이 {#f87171}급증{/}하면 일시적 프로모션 효과 가능성"} />
          </div>
          <div style={st.cardDesc}>월별 매출 구성 (신규 첫방문 vs 기존 재방문)</div>
        </div>
      </div>
      <div style={{ flex:1, minHeight:0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top:5, right:10, bottom:0, left:0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
            <XAxis dataKey="month" tick={{ fontSize:9 }} />
            <YAxis tick={{ fontSize:9 }} tickFormatter={v => v + '%'} domain={[0, 100]} />
            <Tooltip
              formatter={(v, name) => [v + '%', name]}
              labelStyle={{ fontSize:11, fontWeight:600 }}
              contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }}
            />
            <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize:10 }} />
            <Bar dataKey="existing_pct" name="기존 고객" stackId="a" fill="#10b981" />
            <Bar dataKey="new_pct" name="신규 고객" stackId="a" fill="#6366f1" radius={[3,3,0,0]} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};




// ════════════════════════════════════════════
// 고객 등급별 매출 기여도 (도넛 차트)
// ════════════════════════════════════════════
const TIER_COLORS = ['#ef4444', '#f59e0b', '#3b82f6', '#059669'];

const CustomerTierChart = ({ data }) => {
  if (!data || data.length === 0) {
    return (
      <div style={st.card}>
        <div style={st.cardHeader}>
          <div>
            <div style={st.cardTitle}>🏅 고객 등급별 매출 기여도</div>
            <div style={st.cardDesc}>조회 결과 없음</div>
          </div>
        </div>
      </div>
    );
  }

  const totalAmt = data.reduce((s, r) => s + (r.amt || 0), 0);
  const totalCusts = data.reduce((s, r) => s + (r.custs || 0), 0);

  return (
    <div style={st.card}>
      <div style={st.cardHeader}>
        <div>
          <div style={st.cardTitle}>
            🏅 고객 등급별 매출 기여도
            <InfoTip text={"[파레토 법칙 시각화]\n방문횟수 기준 고객을 4등급으로 분류\n**상위 충성 고객**이 매출의 몇 %를 차지하는지 분석\n\n{#059669}● 충성(6회+){/} — 핵심 VIP, 유지 필수\n{#3b82f6}● 단골(4~5회){/} — 충성 전환 유도 대상\n{#f59e0b}● 재방문(2~3회){/} — 습관화 필요\n{#ef4444}● 1회(이탈 위험){/} — 2회차 전환이 핵심"} />
          </div>
          <div style={st.cardDesc}>방문횟수 기준 등급별 매출 비중 (파레토)</div>
        </div>
      </div>
      <div style={{ flex:1, minHeight:0, display:'flex', alignItems:'center' }}>
        <div style={{ flex:'0 0 55%', position:'relative', height:'100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="amt" nameKey="tier" cx="50%" cy="50%"
                   innerRadius="45%" outerRadius="80%" paddingAngle={2}
                   label={({ name, percent }) => percent > 0.05 ? `${name} ${(percent*100).toFixed(0)}%` : ''}
                   labelLine={false} fontSize={10}>
                {data.map((_, i) => (
                  <Cell key={i} fill={TIER_COLORS[i % TIER_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={v => shortAmt(v) + '원'} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div style={{ flex:1, padding:'0 8px' }}>
          {data.map((r, i) => {
            const amtPct = totalAmt > 0 ? (r.amt / totalAmt * 100).toFixed(1) : 0;
            const custPct = totalCusts > 0 ? (r.custs / totalCusts * 100).toFixed(1) : 0;
            return (
              <div key={i} style={{ display:'flex', alignItems:'center', gap:8, marginBottom:8 }}>
                <span style={{ width:8, height:8, borderRadius:2, background:TIER_COLORS[i], flexShrink:0 }} />
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:11, fontWeight:600, color:'#111827' }}>{r.tier}</div>
                  <div style={{ fontSize:10, color:'#6b7280' }}>
                    {numFmt(r.custs)}명 ({custPct}%) · 매출 {shortAmt(r.amt)} ({amtPct}%)
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};


// ════════════════════════════════════════════
// 스타일 객체
// ════════════════════════════════════════════
const st = {
  // 빈 메시지
  emptyMsg: {
    display:'flex', alignItems:'center', justifyContent:'center',
    height:'100%', fontSize:14, color:'#9ca3af',
  },
  // 헤더
  header: {
    display:'flex', alignItems:'flex-end', justifyContent:'space-between',
    paddingBottom:3, borderBottom:'1px solid #e5e7eb', marginBottom:6,
  },
  headerTitle: {
    fontSize:20, fontWeight:800, letterSpacing:-0.5, color:'#111827',
    display:'flex', alignItems:'center', gap:6,
  },
  chip: {
    fontSize:11, fontWeight:500, color:'#4b5563', background:'#eef0f4',
    padding:'4px 10px', borderRadius:16,
  },
  // KPI
  kpiRow: {
    display:'grid', gridTemplateColumns:'repeat(6, 1fr)', gap:10, marginBottom:8,
  },
  kpiCard: {
    background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12,
    padding:'13px 12px 11px', boxShadow:'0 1px 3px rgba(0,0,0,.05)',
    position:'relative', overflow:'visible',
  },
  kpiAccent: { position:'absolute', top:0, left:0, right:0, height:3, borderRadius:'12px 12px 0 0' },
  kpiLabel: { fontSize:10, color:'#9ca3af', fontWeight:500, marginBottom:3, display:'flex', alignItems:'center' },
  kpiValue: { fontFamily:"'DM Sans','Noto Sans KR',sans-serif", fontSize:20, fontWeight:700, letterSpacing:-0.5, lineHeight:1 },
  kpiSub: { fontSize:10, marginTop:3, fontWeight:500, color:'#4b5563' },
  // 레이아웃
  topRow: { display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:8 },
  // 카드
  card: {
    background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12,
    padding:'14px 16px', boxShadow:'0 1px 3px rgba(0,0,0,.05)',
    display:'flex', flexDirection:'column', minHeight:0, height:280,
    overflow:'visible',
  },
  cardHeader: {
    display:'flex', justifyContent:'space-between', alignItems:'flex-start',
    marginBottom:10, flexShrink:0,
  },
  cardTitle: { fontSize:13, fontWeight:700, display:'flex', alignItems:'center', gap:5 },
  cardDesc: { fontSize:10.5, color:'#9ca3af', marginTop:1 },
};


export default CustRetentionAnalysis;
