import { useState, useEffect, useRef, useCallback } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { apiFetchRaw } from './fetchUtils';

// Chart.js CDN 동적 로드
const loadChartJs = () =>
  new Promise((resolve) => {
    if (window.Chart) { resolve(window.Chart); return; }
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js';
    s.onload = () => resolve(window.Chart);
    document.head.appendChild(s);
  });

// ── 날씨 코드 → 표시 정보 ──────────────────────
const WEATHER_META = {
  SUNNY:   { label: '맑음',  icon: '☀️',  color: '#f59e0b', bg: '#fffbeb', tc: '#d97706' },
  CLOUDY:  { label: '흐림',  icon: '☁️',  color: '#94a3b8', bg: '#f1f5f9', tc: '#64748b' },
  RAIN:    { label: '비',    icon: '🌧',  color: '#3b82f6', bg: '#eff6ff', tc: '#2563eb' },
  SNOW:    { label: '눈',    icon: '🌨',  color: '#a78bfa', bg: '#f5f3ff', tc: '#7c3aed' },
  UNKNOWN: { label: '미분류', icon: '—',  color: '#cbd5e1', bg: '#f8fafc', tc: '#94a3b8' },
};

// ── 숫자/날짜 포맷 ─────────────────────────────
const fmt  = (v, digits = 0) =>
  v == null ? '-' : Number(v).toLocaleString('ko-KR', { maximumFractionDigits: digits });

// sal_dt: 'YYYY-MM-DD' 또는 'YYYY-MM-DDTHH:MM:SS' → 'YYYY-MM-DD'
const fmtDate = (v) => {
  if (!v) return '-';
  return String(v).slice(0, 10);
};

// 'YYYY-MM-DD' → 'MM-DD'
const fmtDateShort = (v) => {
  if (!v) return '-';
  return String(v).slice(5, 10);
};

const fmtK = (v) => v == null ? '-' : fmt(Math.round(v / 10000)) + '만';

// ── DataGrid 컬럼 정의 ─────────────────────────
const MENU_ID = 'wthr_sales';

const COLUMNS = [
  { key: 'sal_dt',       label: '일자',    width:  90, align: 'center',
    format: (v) => fmtDate(v) },
  { key: 'dow_nm',       label: '요일',    width:  50, align: 'center' },
  { key: 'weather_cd',   label: '날씨',    width:  55, align: 'center',
    format: (v) => WEATHER_META[v]?.icon ?? '-' },
  { key: 'avg_ta',       label: '기온(℃)', width:  65, align: 'right',
    format: (v) => v == null ? '-' : `${v}℃` },
  { key: 'sum_rn',       label: '강수(mm)', width:  70, align: 'right',
    format: (v) => v == null ? '-' : `${v}` },
  { key: 'sal_amt',      label: '매출',    width: 110, type: 'num' },
  { key: 'cus_cnt',      label: '빌수',    width:  70, type: 'num' },
  { key: 'unit_price',   label: '빌단가',  width: 100, type: 'num',
    format: (v) => v == null ? '-' : Math.round(v).toLocaleString() },
  { key: 'prev_diff_pct', label: '전일비', width:  75, align: 'right',
    format: (v) => v == null ? '-' : (v >= 0 ? `+${v}%` : `${v}%`) },
];


// ── 기온 구간 메타 ─────────────────────────────
const TEMP_BAND_META = [
  { key: '5도미만',  label: '5도미만',  icon: '🥶', bg: '#eff6ff', tc: '#2563eb', barColor: '#3b82f6' },
  { key: '5-15도',   label: '5~15도',   icon: '😊', bg: '#f0fdf4', tc: '#16a34a', barColor: '#22c55e' },
  { key: '15-25도',  label: '15~25도',  icon: '☀️', bg: '#fefce8', tc: '#ca8a04', barColor: '#eab308' },
  { key: '25도이상', label: '25도이상', icon: '🥵', bg: '#fef2f2', tc: '#dc2626', barColor: '#ef4444' },
];

// ══════════════════════════════════════════════
// 기온 구간별 막대 차트 컴포넌트
// ══════════════════════════════════════════════
const TempBandChart = ({ tempBand }) => {
  const chartRef  = useRef(null);
  const chartInst = useRef(null);

  useEffect(() => {
    if (!tempBand.length) return;
    loadChartJs().then((Chart) => {
      if (!chartRef.current) return;
      if (chartInst.current) { chartInst.current.destroy(); chartInst.current = null; }

      const labels = TEMP_BAND_META.map(m => m.label);
      const data   = TEMP_BAND_META.map(m => {
        const r = tempBand.find(t => t.band_nm === m.key);
        return r ? Math.round(r.avg_sal_amt ?? 0) : 0;
      });
      const colors = TEMP_BAND_META.map(m => m.barColor);

      chartInst.current = new Chart(chartRef.current, {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            data,
            backgroundColor: colors.map(c => c + 'cc'),
            borderColor: colors,
            borderWidth: 1.5,
            borderRadius: 5,
            barPercentage: 0.55,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (ctx) => ` ${ctx.parsed.y.toLocaleString()}원`,
              },
            },
          },
          scales: {
            y: {
              beginAtZero: true,
              grid: { color: '#f0f1f3' },
              ticks: { callback: (v) => v.toLocaleString(), font: { size: 9 } },
            },
            x: {
              grid: { display: false },
              ticks: { font: { size: 9 } },
            },
          },
        },
      });
    });
  }, [tempBand]);

  useEffect(() => () => { chartInst.current?.destroy(); }, []);

  return <canvas ref={chartRef} />;
};

// ══════════════════════════════════════════════
// 메인 컴포넌트
// ══════════════════════════════════════════════
const WthrSales = ({ user, onClose }) => {
  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates,   setDates]   = useState(getDefaultDates());
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  const [summary,     setSummary]     = useState(null);
  const [trendData,   setTrendData]   = useState([]);
  const [weatherStat, setWeatherStat] = useState([]);
  const [tempBand,    setTempBand]    = useState([]);
  const [stations,    setStations]    = useState([]);

  const chartRef  = useRef(null);
  const chartInst = useRef(null);
  const searchCtrlRef = useRef(null);  // 병렬 API 호출용 AbortController

  // 언마운트 시 진행 중인 요청 취소
  useEffect(() => {
    return () => { searchCtrlRef.current?.abort(); };
  }, []);

  // ── 조회 ──────────────────────────────────
  const doSearch = useCallback(async () => {
    // 이전 조회 취소
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    setLoading(true);
    try {
      const params = {
        h_id:    filters.h_id,
        s_id:    filters.s_id,
        b_id:    filters.b_id,
        shop_id: filters.shop_id,
        fm_dt:   dates.fromDate,
        to_dt:   dates.toDate,
      };

      // 4개 API를 동시 호출 — 동일 AbortController를 공유하여 병렬 실행
      const opts = { signal: ctrl.signal };

      const [jSum, jTrend, jWStat, jTemp, jStn] = await Promise.all([
        apiFetchRaw('/api/wthr-sales/summary', params, opts),
        apiFetchRaw('/api/wthr-sales/trend', params, opts),
        apiFetchRaw('/api/wthr-sales/weather-stat', params, opts),
        apiFetchRaw('/api/wthr-sales/temp-band', params, opts),
        apiFetchRaw('/api/wthr-sales/stations',
          { h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id, shop_id: filters.shop_id }, opts),
      ]);

      setSummary(jSum);
      setTrendData(jTrend);
      setWeatherStat(jWStat);
      setTempBand(jTemp);
      setStations(jStn || []);
    } catch (e) {
      if (e.name === 'AbortError') return;  // 취소된 경우 무시
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  // ── 추이 차트 렌더링 ──────────────────────
  useEffect(() => {
    if (!trendData.length) return;

    loadChartJs().then((Chart) => {
      if (!chartRef.current) return;
      if (chartInst.current) { chartInst.current.destroy(); chartInst.current = null; }

      const labels     = trendData.map(r => fmtDateShort(r.sal_dt));
      const sales      = trendData.map(r => r.sal_amt ?? 0);
      const temps      = trendData.map(r => r.avg_ta  ?? null);
      const barColors  = trendData.map(r => (WEATHER_META[r.weather_cd]?.color ?? '#94a3b8') + 'bb');
      const brdColors  = trendData.map(r => WEATHER_META[r.weather_cd]?.color ?? '#94a3b8');

      Chart.defaults.font.family = "'Noto Sans KR', sans-serif";
      Chart.defaults.font.size   = 10;
      Chart.defaults.color       = '#525d72';

      chartInst.current = new Chart(chartRef.current, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              type: 'bar', label: '매출', data: sales,
              backgroundColor: barColors, borderColor: brdColors,
              borderWidth: 1, borderRadius: 3, barPercentage: 0.7, yAxisID: 'y',
            },
            {
              type: 'line', label: '기온(℃)', data: temps,
              borderColor: '#ef4444', backgroundColor: '#ef444418',
              borderWidth: 2, pointRadius: 2.5, pointBackgroundColor: '#fff',
              pointBorderWidth: 1.5, tension: 0.35, fill: true, yAxisID: 'y1', spanGaps: true,
            },
          ],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                afterLabel: (ctx) => {
                  if (ctx.datasetIndex === 0) {
                    const r = trendData[ctx.dataIndex];
                    const wm = WEATHER_META[r.weather_cd];
                    return `${wm?.icon ?? ''} ${r.avg_ta ?? '-'}℃  빌수 ${r.cus_cnt ?? '-'}건`;
                  }
                  return '';
                },
              },
            },
          },
          scales: {
            y:  { beginAtZero: true, grid: { color: '#f0f1f3' }, ticks: { callback: (v) => v.toLocaleString(), font: { size: 9 } } },
            y1: { position: 'right', grid: { display: false }, ticks: { callback: (v) => v + '℃', font: { size: 9 } } },
            x:  { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 16, font: { size: 9 } } },
          },
        },
      });
    });
  }, [trendData]);

  useEffect(() => () => { chartInst.current?.destroy(); }, []);

  // ── 버튼 핸들러 ───────────────────────────
  const onButton = (action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  };

  // ── KPI 카드 데이터 ───────────────────────
  const kpiData = summary ? [
    {
      label: '기간 총매출', value: fmtK(summary.total_sal_amt),
      sub: `${summary.total_days ?? '-'}일`, color: '#2563eb',
      tooltip: '[기간 총매출]\n조회 기간 내 **전체 매출 합계**입니다.\n상단 표시 일수는 데이터가 존재하는 **영업일 수**입니다.',
    },
    {
      label: '맑음/흐림 일평균', value: fmtK(summary.sunny_avg),
      sub: `${summary.sunny_days ?? '-'}일`, color: '#f59e0b',
      tooltip: '[맑음/흐림 일평균]\n{#fbbf24}맑음{/}·{#94a3b8}흐림{/} 날의 하루 **평균 매출**입니다.\n날씨가 좋을 때 **기준값**으로 활용하여\n강수일과 비교하는 데 사용합니다.',
    },
    {
      label: '비/눈 일평균', value: fmtK(summary.wet_avg),
      sub: summary.wet_diff_pct != null
        ? `맑은날 대비 ${summary.wet_diff_pct > 0 ? '+' : ''}${summary.wet_diff_pct}%`
        : `${summary.wet_days ?? '-'}일`,
      subColor: (summary.wet_diff_pct ?? 0) >= 0 ? '#10b981' : '#ef4444',
      color: '#3b82f6',
      tooltip: '[비/눈 일평균]\n{#60a5fa}비{/}·{#a78bfa}눈{/} 날의 하루 **평균 매출**입니다.\n맑은날 대비 **% 차이**도 함께 표시됩니다.\n\n{#4ade80}플러스(+){/} → 강수일 매출이 오히려 높음\n{#f87171}마이너스(-){/} → 강수 시 매출 감소',
    },
    {
      label: '기온-매출 상관', color: '#10b981',
      value: summary.corr_ta_sal != null
        ? (summary.corr_ta_sal >= 0 ? '+' : '') + Number(summary.corr_ta_sal).toFixed(2)
        : '-',
      sub: (() => {
        const c = summary.corr_ta_sal;
        if (c == null) return '-';
        const a = Math.abs(c);
        if (a >= 0.7) return c >= 0 ? '강한 양의 상관' : '강한 음의 상관';
        if (a >= 0.4) return c >= 0 ? '중간 양의 상관' : '중간 음의 상관';
        return '약한 상관';
      })(),
      subColor: (summary.corr_ta_sal ?? 0) >= 0 ? '#10b981' : '#ef4444',
      tooltip:
        '[기온-매출 상관계수]\n기온과 매출이 함께 움직이는 정도를 **-1~+1**로 나타냅니다.\n\n{#4ade80}+1에 가까울수록{/} → 더울 때 매출도 높음\n{#f87171}-1에 가까울수록{/} → 더울 때 매출은 낮음\n**0**에 가까울수록 → 기온과 매출이 거의 무관\n\n[판정 기준]\n{#fbbf24}±0.7 이상{/} : **강한 상관** (날씨가 매출에 큰 영향)\n{#fbbf24}±0.4~0.7{/} : **중간 상관**\n±0.4 미만 : 약한 상관 (다른 요인이 더 중요)',
    },
    {
      label: '강수일 매출 변화', color: '#ef4444',
      value: summary.wet_diff_pct != null
        ? `${summary.wet_diff_pct > 0 ? '+' : ''}${summary.wet_diff_pct}%`
        : '-',
      sub: `비/눈 ${summary.wet_days ?? '-'}일 평균`,
      subColor: '#94a3b8',
      tooltip: '[강수일 매출 변화]\n{#60a5fa}비·눈{/} 날의 평균 매출이 맑은날 대비\n몇 **%** 차이나는지 보여줍니다.\n\n{#f87171}마이너스(-){/}이면 강수 시 **매출 감소**를 의미\n{#4ade80}플러스(+){/}이면 강수 시에도 **매출 증가**',
    },
  ] : null;

  // ── 날씨별 최대 매출 (bar 비율용) ─────────
  const maxWetSal = weatherStat.length
    ? Math.max(...weatherStat.map(r => r.avg_sal_amt ?? 0))
    : 1;

  const CARD = {
    background: '#fff', borderRadius: 12, padding: '14px 16px',
    border: '1px solid rgba(0,0,0,.04)', boxShadow: '0 1px 3px rgba(0,0,0,.04)',
  };

  // ══════════════════════════════════════════
  // 렌더링
  // ══════════════════════════════════════════
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100vh',
      overflow: 'hidden', position: 'relative',
      fontFamily: "'Noto Sans KR', sans-serif",
    }}>
      {/* ── 툴바 ── */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      >
        <DateRangePicker
          fromDate={dates.fromDate}
          toDate={dates.toDate}
          onChange={setDates}
          label="기간"
        />
      </PageToolbar>

      {/* ── 본문 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#f3f4f6', padding: '6px 16px' }}>

        {/* ── 리포트 타이틀 ── */}
        <div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:3, borderBottom:'1px solid #e5e7eb', marginBottom:6 }}>
          <div>
            <div style={{ fontSize:20, fontWeight:800, letterSpacing:-0.5, color:'#111827' }}>
              🌦 날씨 매출 분석
              <InfoTip text={"**날씨·기온**이 매출에 미치는 영향을 분석합니다.\n\n[핵심 지표]\n· 날씨 유형별({#fbbf24}맑음{/}/{#94a3b8}흐림{/}/{#60a5fa}비·눈{/}) **일평균 매출**\n· 기온-매출 **상관계수** ({#fbbf24}±0.7 이상{/} = 강한 상관)\n· 기온 구간별 매출 분포\n· 일별 매출×기온 추이"} />
              <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>Weather &amp; Sales Analysis</span>
            </div>
          </div>
          {stations.length > 0 && (() => {
            const grp = new Map();
            stations.forEach(s => {
              const key = `${s.stn_nm}(${s.stn_id})`;
              if (!grp.has(key)) grp.set(key, []);
              grp.get(key).push(s);
            });
            const entries = [...grp.entries()];
            return (
              <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:11.5, color:'#4b5563', fontWeight:500 }}>
                <span style={{ color:'#6b7280' }}>📍 매칭 관측소</span>
                {entries.map(([k, arr]) => (
                  <span key={k}
                    title={arr.map(a => `${a.shop_id} ${a.shop_nm}`).join('\n')}
                    style={{ padding:'2px 8px', background:'#eff6ff', color:'#1d4ed8',
                             borderRadius:10, fontWeight:600, cursor: 'help' }}>
                    {k}{arr.length > 1 ? ` × ${arr.length}` : ''}
                  </span>
                ))}
              </div>
            );
          })()}
        </div>

        {/* KPI 5개 */}
        {kpiData && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 8 }}>
            {kpiData.map((k, i) => (
              <div key={i} style={{ ...CARD, padding: '13px 12px 11px', position: 'relative', overflow: 'visible', borderTop: 'none' }}>
                <div style={{ position:'absolute', top:0, left:0, right:0, height:3, borderRadius:'12px 12px 0 0', background: k.color }} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 3 }}>
                  <div style={{ fontSize: 10, color: '#9ca3af', fontWeight: 500 }}>{k.label}</div>
                  {k.tooltip && <InfoTip text={k.tooltip} />}
                </div>
                <div style={{ fontFamily:"'DM Sans','Noto Sans KR',sans-serif", fontSize: 20, fontWeight: 700, lineHeight: 1, letterSpacing: -0.5 }}>{k.value}</div>
                <div style={{ fontSize: 10, marginTop: 3, fontWeight: 500, color: k.subColor ?? '#4b5563' }}>{k.sub}</div>
              </div>
            ))}
          </div>
        )}


        {/* 일별 추이 차트 */}
        {trendData.length > 0 && (
          <div style={{ ...CARD, marginBottom: 12, height: 200, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8, flexShrink: 0 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                  📈 일별 매출 × 기온 추이
                  <InfoTip text={"[일별 매출 × 기온 추이]\n**막대** = 일별 매출액 (색상은 날씨 유형)\n**선** = 일 평균 기온(℃)\n\n{#fbbf24}맑음{/} · {#94a3b8}흐림{/} · {#60a5fa}비{/} · {#a78bfa}눈{/} 색상으로 구분\n{#f87171}빨간 선{/}이 기온 변화를 나타냅니다.\n\n기온 변화와 매출 등락이 **같은 방향**이면\n기온이 매출에 영향을 준다는 의미입니다."} />
                </div>
                <div style={{ fontSize: 10.5, color: '#97a2b4', marginTop: 1 }}>막대=매출 · 선=기온(℃) · 색상=날씨</div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {Object.entries(WEATHER_META).filter(([k]) => k !== 'UNKNOWN').map(([k, m]) => (
                  <span key={k} style={{ fontSize: 10, color: '#97a2b4', display: 'flex', alignItems: 'center', gap: 3 }}>
                    <span style={{ width: 7, height: 7, borderRadius: 2, background: m.color, display: 'inline-block' }} />
                    {m.label}
                  </span>
                ))}
                <span style={{ fontSize: 10, color: '#97a2b4', display: 'flex', alignItems: 'center', gap: 3 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#ef4444', display: 'inline-block' }} />
                  기온
                </span>
              </div>
            </div>
            <div style={{ flex: 1, minHeight: 0 }}>
              <canvas ref={chartRef} />
            </div>
          </div>
        )}

        {/* 하단: 날씨별 + 기온구간 (상하) | 일별 상세 (우측) */}
        {(weatherStat.length > 0 || tempBand.length > 0 || trendData.length > 0) && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>

            {/* 좌측: 날씨별 매출(상) + 기온구간별 매출(하) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

              {/* 날씨별 매출 테이블 */}
              <div style={{ ...CARD }}>
                <div style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                      🌦 날씨별 매출
                      <InfoTip text={"[날씨별 매출 비교]\n{#fbbf24}맑음{/}·{#94a3b8}흐림{/}·{#60a5fa}비{/}·{#a78bfa}눈{/} 날을 따로 집계한 표입니다.\n날씨 유형별 **일평균**, **빌수**, **빌단가**를 비교하면\n우리 매장 매출이 날씨에 얼마나 민감한지 파악할 수 있습니다.\n\n{#4ade80}막대가 길수록{/} 해당 날씨의 일평균 매출이 높음"} />
                    </div>
                    <div style={{ fontSize: 10.5, color: '#97a2b4', marginTop: 1 }}>유형별 일평균 매출 비교</div>
                  </div>
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                  <thead>
                    <tr>
                      {['날씨', '일수', '일평균', '빌수', '빌단가'].map(h => (
                        <th key={h} style={{
                          fontSize: 10, fontWeight: 600, color: '#97a2b4',
                          padding: '6px 6px', textAlign: h === '일평균' ? 'left' : 'right',
                          borderBottom: '1.5px solid #e6e9ed',
                        }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {weatherStat.map((r) => {
                      const m   = WEATHER_META[r.weather_cd] ?? WEATHER_META.UNKNOWN;
                      const barW = maxWetSal ? Math.round((r.avg_sal_amt / maxWetSal) * 100) : 0;
                      return (
                        <tr key={r.weather_cd}>
                          <td style={{ padding: '7px 6px', borderBottom: '1px solid #f2f3f6' }}>
                            <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 10.5, fontWeight: 600, background: m.bg, color: m.tc }}>
                              {m.icon} {m.label}
                            </span>
                          </td>
                          <td style={{ padding: '7px 6px', textAlign: 'right', borderBottom: '1px solid #f2f3f6', fontWeight: 600 }}>{r.day_cnt}</td>
                          <td style={{ padding: '7px 6px', borderBottom: '1px solid #f2f3f6' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ minWidth: 55, textAlign: 'right', fontWeight: 600 }}>
                                {fmt(Math.round((r.avg_sal_amt ?? 0) / 10000))}만
                              </span>
                              <div style={{ height: 6, background: '#f0f2f5', borderRadius: 3, flex: 1, minWidth: 36, overflow: 'hidden' }}>
                                <div style={{ height: '100%', borderRadius: 3, background: m.color, width: `${barW}%` }} />
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '7px 6px', textAlign: 'right', borderBottom: '1px solid #f2f3f6', fontWeight: 600 }}>
                            {fmt(Math.round(r.avg_cus_cnt ?? 0))}
                          </td>
                          <td style={{ padding: '7px 6px', textAlign: 'right', borderBottom: '1px solid #f2f3f6', fontWeight: 600 }}>
                            {fmt(Math.round(r.unit_price ?? 0))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* 기온 구간별 매출 - 막대 차트 */}
              <div style={{ ...CARD }}>
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                    🌡 기온 구간별 매출
                    <InfoTip text={"[기온 구간별 매출]\n그날의 **평균기온**을 **4구간**으로 나눠 매출을 집계합니다.\n\n{#60a5fa}5도 미만{/} : 한파·겨울 날씨\n{#4ade80}5~15도{/} : 선선한 봄·가을\n{#fbbf24}15~25도{/} : 따뜻한 날씨\n{#f87171}25도 이상{/} : 폭염·한여름\n\n어느 기온대에서 매출이 **가장 높은지** 보면\n계절 마케팅 시점을 잡는 데 도움이 됩니다."} />
                  </div>
                  <div style={{ fontSize: 10.5, color: '#97a2b4', marginTop: 1 }}>평균기온 기준 4구간 일평균 매출</div>
                </div>
                {/* 막대 차트 */}
                <div style={{ height: 140, marginBottom: 10 }}>
                  <TempBandChart tempBand={tempBand} />
                </div>
                {/* 구간별 카드 */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                  {TEMP_BAND_META.map((meta) => {
                    const row = tempBand.find(r => r.band_nm === meta.key);
                    return (
                      <div key={meta.key} style={{ background: meta.bg, borderRadius: 8, padding: '8px 6px', textAlign: 'center', border: '1px solid #f0f2f5' }}>
                        <div style={{ fontSize: 10, fontWeight: 700, color: meta.tc, marginBottom: 2 }}>{meta.icon} {meta.label}</div>
                        <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.2 }}>{row ? fmtK(row.avg_sal_amt) : '-'}</div>
                        <div style={{ fontSize: 9, color: '#97a2b4', marginTop: 2 }}>
                          {row ? `${row.day_cnt}일` : '없음'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>

            {/* 우측: 일별 상세 DataGrid (최대 한달 스크롤) */}
            <div style={{ ...CARD, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              <div style={{ marginBottom: 10, flexShrink: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                  📋 일별 상세
                  <InfoTip text={"[일별 상세 데이터]\n날짜별 **날씨**, **기온**, **매출**, **빌수**, **빌단가**를 확인합니다.\n\n**전일비** = 전일 대비 매출 증감률\n{#4ade80}플러스(+){/} → 전일보다 매출 증가\n{#f87171}마이너스(-){/} → 전일보다 매출 감소\n\n하단 합계행에서 기간 전체 **총매출**·**총빌수** 확인 가능"} />
                </div>
                <div style={{ fontSize: 10.5, color: '#97a2b4', marginTop: 1 }}>
                  날씨·기온·매출·전일대비
                  {trendData.length > 0 && <span style={{ marginLeft: 8, color: '#2563eb', fontWeight: 600 }}>{trendData.length}일</span>}
                </div>
              </div>
              {/* 최대 한달(31행) 기준 고정 높이, 넘으면 스크롤 */}
              <div style={{ height: 530, overflow: 'hidden' }}>
                <DataGrid
                  menuId={MENU_ID}
                  gridId="dw_daily"
                  columns={COLUMNS}
                  data={trendData}
                  showFooter
                  excelName="날씨매출_일별상세"
                />
              </div>
            </div>

          </div>
        )}

        {/* 데이터 없을 때 안내 */}
        {!loading && !summary && (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            height: 300, color: '#97a2b4', fontSize: 13, flexDirection: 'column', gap: 8,
          }}>
            <span style={{ fontSize: 40 }}>🌤</span>
            <span>브랜드·매장·기간을 선택 후 조회하세요.</span>
          </div>
        )}

      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default WthrSales;
