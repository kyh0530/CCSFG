/**
 * AtvTrendAnalysis.jsx - 빌단가(ATV) 트렌드 분석 리포트
 *
 * 구성:
 *   1) KPI 카드 6개: 평균 빌단가, 일평균 빌건수, ATV MoM 변동, 최고/최저 시간대
 *   2) 월별 빌단가 추이 & 빌건수 (ComposedChart)
 *   3) 요일별 빌단가 비교 (BarChart)
 *   4) 시간대별 빌단가 & 빌건수 (horizontal BarChart)
 *   5) 빌단가 분포 히스토그램 (BarChart)
 *
 * API: GET /api/atv-trend/data (단일 엔드포인트, 일괄 반환)
 */

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt, shortAmt, fmtPct, fmtMan } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, ComposedChart, Line, Cell,
} from 'recharts';

const MENU_ID = 'm_atv_trend';

// 요일별 색상
const DOW_COLORS = {
  '월': '#3b82f6', '화': '#10b981', '수': '#f59e0b',
  '목': '#8b5cf6', '금': '#ec4899', '토': '#2563eb', '일': '#ef4444',
  '공휴일': '#dc2626',
};

// 시간대 색상
const DP_COLORS = {
  '조식': '#f59e0b', '점심': '#ef4444', '오후': '#8b5cf6',
  '석식': '#2563eb', '심야': '#6366f1',
};

// 히스토그램 그라데이션 색상
const HIST_COLORS = [
  '#93c5fd', '#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8',
  '#1e40af', '#1e3a8a', '#312e81', '#1e1b4b',
];


// ════════════════════════════════════════════
// 메인 컴포넌트
// ════════════════════════════════════════════
const AtvTrendAnalysis = ({ user, onClose }) => {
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
  const [dates, setDates] = useState(getDefaultDates());
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  // ── 데이터 ──
  const [data, setData] = useState(null);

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

      const opts = { signal: ctrl.signal };
      const result = await apiFetchRaw('/api/atv-trend/data', params, opts);
      setData(result);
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
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, doSearch, onClose]);


  // ════════════════════════════════════════
  // 데이터 가공
  // ════════════════════════════════════════

  const kpi = data?.kpi || null;
  const monthly = data?.monthly || [];
  const dowData = data?.dow || [];
  const daypartData = data?.daypart || [];
  const histogram = data?.histogram || [];

  const hasData = monthly.length > 0 || dowData.length > 0;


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
          <DateRangePicker
            fromDate={dates.fromDate}
            toDate={dates.toDate}
            onChange={setDates}
            label="기간"
          />
        </PageToolbar>
      </div>

      {/* ── 본문 스크롤 영역 ── */}
      <div style={{ flex:1, minHeight:0, overflow:'auto', padding:'6px 16px', background:'#f3f4f6' }}>
        {/* ── 타이틀 (조건 밖 — 항상 표시) ── */}
        <div style={st.header}>
          <div style={st.headerTitle}>
            <span style={{ display:'flex', alignItems:'center', gap:6 }}>
              💰 빌단가(ATV) 트렌드 분석
              <InfoTip text={"[빌단가(ATV) 트렌드 분석]\n\n**빌단가(ATV)** = {#4ade80}실매출 합계{/} ÷ {#60a5fa}빌건수{/}\n고객 1인당 평균 결제금액을 의미합니다.\n\n[분석 지표]\n· **월별 추이**: 빌단가 변화 트렌드 + 빌건수\n· **요일별 비교**: 요일에 따른 빌단가 차이\n· **시간대별 비교**: {#fbbf24}조식·점심·오후·석식·심야{/} 빌단가\n· **분포 히스토그램**: 빌단가 구간별 빈도\n\n[활용]\n{#4ade80}빌단가 상승{/} → 고가 메뉴/세트 전략 효과\n{#f87171}빌단가 하락{/} → 할인 의존도 점검 필요"} />
              <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>Average Transaction Value Trend</span>
            </span>
          </div>
          <div style={{ display:'flex', gap:8 }}>
            <span style={st.chip}>{dates.fromDate} ~ {dates.toDate}</span>
          </div>
        </div>

        {!searched ? (
          <div style={st.emptyMsg}>🔍 조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : !hasData ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          <>
            {/* ── KPI 카드 6개 ── */}
            {kpi && <KpiRow kpi={kpi} />}

            {/* ── 차트 2x2 ── */}
            <div style={st.chartGrid}>
              <MonthlyChart data={monthly} />
              <DowChart data={dowData} />
              <DaypartChart data={daypartData} />
              <HistogramChart data={histogram} />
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
  const {
    overall_atv, daily_avg_bills, best_daypart, worst_daypart,
    mom_change, mom_prev_atv, mom_curr_atv,
  } = kpi;

  const momSign = mom_change >= 0 ? '+' : '';
  const momColor = mom_change >= 0 ? '#059669' : '#dc2626';

  const cards = [
    {
      label: '평균 빌단가 (ATV)',
      value: fmtMan(overall_atv),
      accent: '#3b82f6',
      sub: `실매출 ÷ 빌건수`,
      tooltip: '[평균 빌단가]\n기간 내 **총 실매출** ÷ **총 빌건수**\n고객 1인당 {#4ade80}평균 결제금액{/}',
    },
    {
      label: '빌건수 (일평균)',
      value: numFmt(daily_avg_bills),
      accent: '#10b981',
      sub: `일평균 거래 건수`,
      tooltip: '[일평균 빌건수]\n기간 내 **총 빌건수** ÷ **영업일수**\n{#60a5fa}높을수록{/} 고객 방문 빈도가 높음',
    },
    {
      label: 'ATV MoM 변동',
      value: `${momSign}${mom_change}%`,
      accent: '#f59e0b',
      sub: `${fmtMan(mom_prev_atv)} → ${fmtMan(mom_curr_atv)}`,
      tooltip: '[MoM 변동]\n**최근월 ATV** vs **전월 ATV** 변화율\n{#4ade80}+ = 빌단가 상승{/} (긍정적)\n{#f87171}- = 빌단가 하락{/} (주의 필요)',
    },
    {
      label: '최고 빌단가 시간대',
      value: best_daypart,
      accent: '#10b981',
      sub: '가장 높은 ATV 데이파트',
      tooltip: '[최고 ATV 시간대]\n{#4ade80}빌단가가 가장 높은{/} 데이파트\n고가 메뉴·세트 판매가 집중되는 시간대',
    },
    {
      label: '최저 빌단가 시간대',
      value: worst_daypart,
      accent: '#ef4444',
      sub: '가장 낮은 ATV 데이파트',
      tooltip: '[최저 ATV 시간대]\n{#f87171}빌단가가 가장 낮은{/} 데이파트\n업셀링·세트 메뉴 프로모션 검토 구간',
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
// 차트 1: 월별 빌단가 추이 & 빌건수 (ComposedChart)
// ════════════════════════════════════════════
const MonthlyChart = ({ data }) => {
  // 월 라벨 간소화 (2025-03 → 3월)
  const chartData = useMemo(() =>
    data.map(r => ({
      ...r,
      label: r.ym ? `${parseInt(r.ym.split('-')[1], 10)}월` : r.ym,
    })),
  [data]);

  return (
    <div style={st.card}>
      <div style={st.cardHeader}>
        <div style={st.cardTitle}>
          📈 월별 빌단가 추이 & 빌건수
          <InfoTip text={"[차트 구성]\n**막대** = {#60a5fa}빌단가(ATV){/}(원)\n**선** = {#f59e0b}빌건수{/}(건)\n\n빌단가 {#4ade80}상승 추세{/} = 고가 메뉴 비중 증가\n빌단가 {#f87171}하락 추세{/} = 할인·저가 메뉴 비중 증가"} />
        </div>
        <div style={st.cardDesc}>막대=빌단가 · 선=빌건수</div>
      </div>
      <div style={{ flex:1, minHeight:0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top:5, right:10, bottom:0, left:0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
            <XAxis dataKey="label" tick={{ fontSize:10 }} />
            <YAxis yAxisId="left" tick={{ fontSize:9 }}
                   tickFormatter={v => shortAmt(v)} />
            <YAxis yAxisId="right" orientation="right" tick={{ fontSize:9 }} />
            <Tooltip
              formatter={(v, name) => name === '빌건수' ? `${numFmt(v)}건` : `${numFmt(v)}원`}
              labelStyle={{ fontSize:11, fontWeight:600 }}
              contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }}
            />
            <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize:10 }} />
            <Bar yAxisId="left" dataKey="atv" name="빌단가" fill="#93c5fd" radius={[3,3,0,0]} />
            <Line yAxisId="right" dataKey="cnt" name="빌건수" type="monotone"
                  stroke="#f59e0b" strokeWidth={2.5}
                  dot={{ r:3, fill:'#fff', stroke:'#f59e0b', strokeWidth:2 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};


// ════════════════════════════════════════════
// 차트 2: 요일별 빌단가 비교 (BarChart)
// ════════════════════════════════════════════
const DowChart = ({ data }) => (
  <div style={st.card}>
    <div style={st.cardHeader}>
      <div style={st.cardTitle}>
        📊 요일별 빌단가 비교
        <InfoTip text={"[요일별 ATV]\n각 요일의 **실매출 합계** ÷ **빌건수**\n\n{#2563eb}토요일{/}·{#ef4444}일요일{/}은 가족 단위 방문으로\n빌단가가 {#4ade80}상대적으로 높은{/} 경향\n\n{#fbbf24}평일{/}은 1인 식사 비중 높아 상대적 하락\n\n{#dc2626}공휴일{/}: 평일 중 빨간날만 별도 집계\n주말(토·일)의 공휴일은 해당 요일에 포함"} />
      </div>
      <div style={st.cardDesc}>요일에 따른 ATV 차이</div>
    </div>
    <div style={{ flex:1, minHeight:0 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top:5, right:10, bottom:0, left:0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
          <XAxis dataKey="dow_nm" tick={{ fontSize:11 }} />
          <YAxis tick={{ fontSize:9 }} tickFormatter={v => shortAmt(v)} />
          <Tooltip
            formatter={(v, name, props) => {
              const r = props.payload;
              const lines = [`${numFmt(v)}원`];
              if (r.is_holiday && r.holiday_names) lines.push(`(${r.holiday_names})`);
              return lines.join(' ');
            }}
            labelStyle={{ fontSize:11, fontWeight:600 }}
            contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }}
          />
          <Bar dataKey="atv" name="빌단가" radius={[4,4,0,0]}>
            {data.map((r, i) => (
              <Cell key={i} fill={DOW_COLORS[r.dow_nm] || '#94a3b8'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  </div>
);


// ════════════════════════════════════════════
// 차트 3: 시간대별(데이파트) 빌단가 & 빌건수 (horizontal BarChart)
// ════════════════════════════════════════════
const DaypartChart = ({ data }) => (
  <div style={st.card}>
    <div style={st.cardHeader}>
      <div style={st.cardTitle}>
        ⏰ 시간대별 빌단가 & 빌건수
        <InfoTip text={"[시간대별 ATV]\n{#fbbf24}조식·점심·오후·석식·심야{/} 데이파트별 빌단가\n\n**막대** = {#4ade80}빌단가{/}(원)\n색상으로 데이파트 구분\n\n석식 시간대가 빌단가 {#4ade80}가장 높은{/} 경향\n조식·심야는 상대적으로 {#f87171}낮음{/}"} />
      </div>
      <div style={st.cardDesc}>데이파트별 ATV 비교</div>
    </div>
    <div style={{ flex:1, minHeight:0 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top:5, right:10, bottom:0, left:5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
          <XAxis type="number" tick={{ fontSize:9 }} tickFormatter={v => shortAmt(v)} />
          <YAxis type="category" dataKey="daypart" tick={{ fontSize:11 }} width={40} />
          <Tooltip
            formatter={(v, name) => name === '빌단가' ? `${numFmt(v)}원` : `${numFmt(v)}건`}
            labelStyle={{ fontSize:11, fontWeight:600 }}
            contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }}
          />
          <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize:10 }} />
          <Bar dataKey="atv" name="빌단가" radius={[0,4,4,0]}>
            {data.map((r, i) => (
              <Cell key={i} fill={DP_COLORS[r.daypart] || '#94a3b8'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  </div>
);


// ════════════════════════════════════════════
// 차트 4: 빌단가 분포 히스토그램 (BarChart)
// ════════════════════════════════════════════
const HistogramChart = ({ data }) => (
  <div style={st.card}>
    <div style={st.cardHeader}>
      <div style={st.cardTitle}>
        📊 빌단가 분포
        <InfoTip text={"[분포 히스토그램]\n일별 ATV를 {#60a5fa}구간별{/}로 분류한 빈도\n(일별 실매출 ÷ 일별 빌건수 → 100원 단위 반올림)\n\n{#4ade80}가장 높은 막대{/} = 가장 빈번한 빌단가 구간\n분포가 {#fbbf24}넓을수록{/} 빌단가 변동 폭이 큼\n분포가 {#60a5fa}좁을수록{/} 일정한 빌단가 유지"} />
      </div>
      <div style={st.cardDesc}>구간별 빈도 (일별 ATV 기준)</div>
    </div>
    <div style={{ flex:1, minHeight:0 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top:5, right:10, bottom:0, left:0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
          <XAxis dataKey="bucket" tick={{ fontSize:9 }} interval={0} angle={-25} textAnchor="end" height={40} />
          <YAxis tick={{ fontSize:9 }} />
          <Tooltip
            formatter={(v) => `${numFmt(v)}일`}
            labelStyle={{ fontSize:11, fontWeight:600 }}
            contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }}
          />
          <Bar dataKey="count" name="빈도" radius={[3,3,0,0]}>
            {data.map((_, i) => (
              <Cell key={i} fill={HIST_COLORS[i % HIST_COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  </div>
);


// ════════════════════════════════════════════
// 스타일
// ════════════════════════════════════════════
const st = {
  // 헤더 (조건 밖 — 항상 표시)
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
  emptyMsg: {
    display:'flex', justifyContent:'center', alignItems:'center',
    height:200, fontSize:14, color:'#9ca3af',
  },
  // KPI
  kpiRow: {
    display:'grid', gridTemplateColumns:'repeat(5, 1fr)', gap:10, marginBottom:8,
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
  // 차트 그리드
  chartGrid: {
    display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:8,
  },
  // 카드
  card: {
    background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12,
    padding:'14px 16px', boxShadow:'0 1px 3px rgba(0,0,0,.05)',
    display:'flex', flexDirection:'column', minHeight:0, height:280,
    overflow:'visible',
  },
  cardHeader: {
    display:'flex', justifyContent:'space-between', alignItems:'flex-start',
    marginBottom:8, flexShrink:0,
  },
  cardTitle: { fontSize:13, fontWeight:700, display:'flex', alignItems:'center', gap:5 },
  cardDesc: { fontSize:10.5, color:'#9ca3af', marginTop:1 },
};

export default AtvTrendAnalysis;
