/**
 * DaypartAnalysis.jsx – 데이파트(시간대별) 매출 심층분석 리포트
 *
 * 구성:
 *   1) KPI 카드 5개: 피크타임, 2위 데이파트, 오프피크, 피크 객단가, 피크 집중도
 *   2) 시간대별 매출·빌수 바+라인 차트 (Recharts)
 *   3) 데이파트별 매출 비중 도넛 차트
 *   4) 데이파트 상세 카드 5개
 *   5) 요일×시간대 매출 히트맵 (7요일 + 공휴일)
 *
 * API 엔드포인트:
 *   GET /api/daypart-analysis/hourly   → 시간대별
 *   GET /api/daypart-analysis/daypart  → 데이파트 집계
 *   GET /api/daypart-analysis/heatmap  → 히트맵
 */

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt, fmtW, shortAmt, fmtMan, fmtPct } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, ComposedChart,
  PieChart, Pie, Cell,
} from 'recharts';

const MENU_ID = 'm_daypart_analysis';

// ── 데이파트 색상·아이콘 (sort_no 순서대로 할당) ──
const DP_COLORS = ['#f59e0b', '#ef4444', '#8b5cf6', '#2563eb', '#6366f1', '#ec4899', '#14b8a6', '#f97316'];
const DP_ICONS  = ['🌅', '🍽', '☕', '🌙', '🌃', '🎯', '📌', '⏰'];

// SQL Server DATEPART(dw) → 요일명 (1=일, 2=월, ..., 7=토, 8=공휴일)
const DOW_MAP = {
  2: '월', 3: '화', 4: '수', 5: '목', 6: '금', 7: '토', 1: '일', 8: '공휴일',
};
const DOW_ORDER = [2, 3, 4, 5, 6, 7, 1, 8]; // 월~일 + 공휴일

// HOURS는 더 이상 하드코딩하지 않음 – hourlyData에서 동적 생성


// ════════════════════════════════════════════
// InfoTip 컴포넌트 (position:fixed)
// ════════════════════════════════════════════
// → InfoTip.jsx 공통 컴포넌트로 import (프로젝트 지침)


// ════════════════════════════════════════════
// 메인 컴포넌트
// ════════════════════════════════════════════
const DaypartAnalysis = ({ user, onClose }) => {
  const searchCtrlRef = useRef(null);

  // 언마운트 시 진행 중인 요청 취소
  useEffect(() => {
    return () => { searchCtrlRef.current?.abort(); };
  }, []);

  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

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
  const [hourlyData, setHourlyData] = useState([]);
  const [daypartData, setDaypartData] = useState([]);
  const [heatmapData, setHeatmapData] = useState([]);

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
        b_id: filters.b_id, shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      };

      const opts = { signal: ctrl.signal };

      const [hourly, daypart, heatmap] = await Promise.all([
        apiFetchRaw('/api/daypart-analysis/hourly', params, opts),
        apiFetchRaw('/api/daypart-analysis/daypart', params, opts),
        apiFetchRaw('/api/daypart-analysis/heatmap', params, opts),
      ]);

      setHourlyData(hourly);
      setDaypartData(daypart);
      setHeatmapData(heatmap);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  // ── 버튼 ──
  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, doSearch, onClose]);


  // ════════════════════════════════════════
  // 데이터 가공
  // ════════════════════════════════════════

  // tm_id → tm_nm 매핑 + 정렬된 시간대 목록 (shop_tm 기준)
  const { tmNameMap, sortedTmIds } = useMemo(() => {
    const nameMap = {};
    const sortMap = {};
    hourlyData.forEach(r => {
      const id = String(r.tm_id);
      if (!nameMap[id]) {
        nameMap[id] = r.tm_nm || `${String(parseInt(id,10)-1).padStart(2,'0')}시`;
        sortMap[id] = r.tm_sort ?? parseInt(id, 10);
      }
    });
    const ids = Object.keys(nameMap).sort((a, b) => (sortMap[a] || 0) - (sortMap[b] || 0));
    return { tmNameMap: nameMap, sortedTmIds: ids };
  }, [hourlyData]);

  // 데이파트별 집계 + KPI 계산 (동적 색상·아이콘 할당)
  // 시간범위는 백엔드에서 shop_tm.TM_FM_TM/TM_TO_TM 기반 fm_tm/to_tm 제공
  const dpSummary = useMemo(() => {
    const totalAmt = daypartData.reduce((s, r) => s + (r.real_amt || 0), 0);
    const sorted = [...daypartData].sort((a, b) => (a.sort_no || 0) - (b.sort_no || 0));
    return sorted.map((r, idx) => {
      const amt = r.real_amt || 0;
      const cnt = r.ord_cnt || 0;
      const color = DP_COLORS[idx % DP_COLORS.length];
      const icon = DP_ICONS[idx % DP_ICONS.length];
      const time = (r.fm_tm && r.to_tm) ? `${r.fm_tm}~${r.to_tm}` : '';
      return {
        ...r, color, icon, time,
        label: r.minor_nm || r.minor_id,
        pct: totalAmt > 0 ? Math.round(amt / totalAmt * 1000) / 10 : 0,
        atv: cnt > 0 ? Math.round(amt / cnt) : 0,
        totalAmt,
      };
    });
  }, [daypartData]);

  // dpSummary에서 minor_id → color 매핑 생성
  const dpColorMap = useMemo(() => {
    const map = {};
    dpSummary.forEach(d => { map[d.minor_id] = { color: d.color, label: d.label }; });
    return map;
  }, [dpSummary]);

  // 시간대별 차트 데이터 (tm_nm 사용, tm_sort 정렬)
  const chartHourly = useMemo(() => {
    return [...hourlyData]
      .sort((a, b) => (a.tm_sort ?? parseInt(a.tm_id,10)) - (b.tm_sort ?? parseInt(b.tm_id,10)))
      .map(r => ({
        tm: r.tm_nm || `${String(parseInt(r.tm_id,10)-1).padStart(2,'0')}시`,
        real_amt: r.real_amt || 0,
        ord_cnt: r.ord_cnt || 0,
        color: dpColorMap[r.minor_id]?.color || '#94a3b8',
        dp: dpColorMap[r.minor_id]?.label || '',
      }));
  }, [hourlyData, dpColorMap]);

  // KPI 데이터
  const kpi = useMemo(() => {
    if (dpSummary.length === 0) return null;
    const sorted = [...dpSummary].sort((a, b) => (b.real_amt || 0) - (a.real_amt || 0));
    const peak = sorted[0];
    const second = sorted[1];
    const offPeak = sorted[sorted.length - 1];
    const totalAmt = peak?.totalAmt || 0;
    const totalVst = dpSummary.reduce((s, r) => s + (r.ord_cnt || 0), 0);
    const avgAtv = totalVst > 0 ? Math.round(totalAmt / totalVst) : 0;
    const top2Pct = totalAmt > 0
      ? Math.round(((peak?.real_amt || 0) + (second?.real_amt || 0)) / totalAmt * 1000) / 10
      : 0;
    const peakAtvDiff = avgAtv > 0
      ? Math.round((peak?.atv - avgAtv) / avgAtv * 1000) / 10
      : 0;

    return { peak, second, offPeak, peakAtv: peak?.atv || 0, peakAtvDiff, top2Pct, avgAtv };
  }, [dpSummary]);

  // 도넛 차트 데이터
  const donutData = useMemo(() => {
    return dpSummary.map(r => ({
      name: r.label || r.minor_nm,
      value: r.pct,
      color: r.color,
    }));
  }, [dpSummary]);

  // 히트맵 매트릭스 가공 (동적 tm_id 기반)
  const heatMatrix = useMemo(() => {
    const matrix = {};
    DOW_ORDER.forEach(dw => { matrix[dw] = {}; });

    heatmapData.forEach(r => {
      const dw = r.is_holiday ? 8 : r.dow;
      if (!matrix[dw]) matrix[dw] = {};
      const tid = String(r.tm_id);
      matrix[dw][tid] = (matrix[dw][tid] || 0) + (r.real_amt || 0);
    });

    // sortedTmIds 기준으로 min/max (hourly 데이터에서 추출한 시간대 목록 사용)
    let allVals = [];
    DOW_ORDER.forEach(dw => {
      sortedTmIds.forEach(tid => { allVals.push(matrix[dw]?.[tid] || 0); });
    });
    const hmMin = allVals.length > 0 ? Math.min(...allVals) : 0;
    const hmMax = allVals.length > 0 ? Math.max(...allVals) : 0;

    return { matrix, hmMin, hmMax };
  }, [heatmapData, sortedTmIds]);


  // ════════════════════════════════════════
  // 히트맵 셀 색상 계산
  // ════════════════════════════════════════
  const getHeatColor = useCallback((val, isHoliday) => {
    const { hmMin, hmMax } = heatMatrix;
    if (hmMax === hmMin) return isHoliday ? HM_HOL[3] : HM_GREEN[3];
    const ratio = (val - hmMin) / (hmMax - hmMin);
    const level = Math.min(Math.floor(ratio * 8), 7);
    return isHoliday ? HM_HOL[level] : HM_GREEN[level];
  }, [heatMatrix]);


  // ════════════════════════════════════════
  // 렌더
  // ════════════════════════════════════════
  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100vh',
                  overflow:'hidden', position:'relative' }}>
      {/* ── 툴바 ── */}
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

      {/* ── 본문 ── */}
      <div style={{ flex:1, minHeight:0, overflow:'auto', background:'#f3f4f6', padding:'6px 18px' }}>
        {/* ── 헤더 ── */}
        <div style={st.header}>
          <div>
            <div style={st.headerTitle}>
              ⏰ 데이파트(시간대별) 매출 심층분석
              <InfoTip text={"하루를 **조식·점심·오후간식·석식·심야** {#60a5fa}5개 시간대{/}로 구분하여 각 시간대의 매출·빌수·객단가·상품 믹스를 심층 분석합니다.\n\n[핵심 지표]\n· 데이파트별 **매출액** 및 **매출 비중(%)**\n· 데이파트별 **빌수·객단가**\n· {#f87171}피크타임 식별{/} (가장 매출이 높은 시간대)\n· 데이파트 **YoY 성장률**"} />
              <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>Daypart Sales Analysis</span>
            </div>
          </div>
          <div style={{ display:'flex', gap:8 }}>
            <span style={st.chip}>{dates.fromDate} ~ {dates.toDate}</span>
          </div>
        </div>

        {!searched ? (
          <div style={st.emptyMsg}>🔍 조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : daypartData.length === 0 && hourlyData.length === 0 ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          <>
            {/* ── KPI 카드 5개 ── */}
            {kpi && <KpiRow kpi={kpi} />}

            {/* ── 상단: 바차트 + 도넛 ── */}
            <div style={st.topRow}>
              <HourlyChart data={chartHourly} dpLegend={dpSummary} />
              <DonutChart data={donutData} />
            </div>

            {/* ── 하단: 데이파트 카드 + 히트맵 (높이 확장) ── */}
            <div style={st.botRow}>
              <div style={st.cardTall}><DaypartCards data={dpSummary} /></div>
              <div style={st.cardTall}><HeatmapTable matrix={heatMatrix} getColor={getHeatColor} hours={sortedTmIds} tmNameMap={tmNameMap} /></div>
            </div>
          </>
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};


// ════════════════════════════════════════════
// KPI 카드 행
// ════════════════════════════════════════════
const KpiRow = ({ kpi }) => {
  const { peak, second, offPeak, peakAtv, peakAtvDiff, top2Pct } = kpi;
  const cards = [
    {
      label: '피크타임 (최고 매출)',
      value: peak?.label || '-',
      color: peak?.color || '#ef4444',
      sub: `${peak?.time || ''} · 매출비중 ${fmtPct(peak?.pct)}`,
      accent: peak?.color,
      tooltip: '[피크타임]\n기간 내 **실매출 합계**가 {#4ade80}가장 높은{/} 데이파트\n피크타임 매출 비중이 {#fbbf24}높을수록{/} 특정 시간에 집중',
    },
    {
      label: '2위 데이파트',
      value: second?.label || '-',
      color: second?.color || '#2563eb',
      sub: `${second?.time || ''} · 매출비중 ${fmtPct(second?.pct)}`,
      accent: second?.color,
      tooltip: '[2위 데이파트]\n실매출 합계 **2순위** 데이파트\n피크타임과 함께 매출의 {#60a5fa}핵심 축{/}을 형성',
    },
    {
      label: '오프피크 (최저 매출)',
      value: offPeak?.label || '-',
      color: offPeak?.color || '#8b5cf6',
      sub: `${offPeak?.time || ''} · 매출비중 ${fmtPct(offPeak?.pct)}`,
      accent: offPeak?.color,
      tooltip: '[오프피크]\n실매출 합계가 {#f87171}가장 낮은{/} 데이파트\n{#4ade80}할인·이벤트{/}로 유입 확대 가능 구간',
    },
    {
      label: '피크타임 객단가',
      value: fmtW(peakAtv),
      color: '#111827',
      sub: `전체 평균 대비 ${peakAtvDiff >= 0 ? '+' : ''}${peakAtvDiff}%`,
      accent: '#059669',
      tooltip: '[객단가 산출]\n**피크타임 실매출** ÷ **피크타임 빌수**\n전체 평균 객단가와의 차이(%)를 표시\n{#4ade80}+%{/} = 피크타임 객단가가 평균보다 높음\n{#f87171}-%{/} = 피크타임 객단가가 평균보다 낮음',
    },
    {
      label: '피크 집중도',
      value: `${top2Pct}%`,
      color: '#111827',
      sub: '상위 2개 시간대에 집중',
      accent: '#dc2626',
      tooltip: '[집중도 산출]\n**상위 2개** 데이파트 매출 합계 ÷ 전체 매출 × **100**\n{#fbbf24}70% 이상{/}이면 매출이 특정 시간대에 {#f87171}과도 집중{/}\n{#4ade80}50% 이하{/}면 시간대별 매출이 고르게 분포',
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
          <div style={{ ...st.kpiValue, color: c.color }}>{c.value}</div>
          <div style={st.kpiSub}>{c.sub}</div>
        </div>
      ))}
    </div>
  );
};


// ════════════════════════════════════════════
// 시간대별 바+라인 차트
// ════════════════════════════════════════════
const HourlyChart = ({ data, dpLegend = [] }) => {
  // 데이파트별 색상 바 (각 시간의 color를 사용)
  const CustomBar = (props) => {
    const { x, y, width, height, index } = props;
    const c = data[index]?.color || '#94a3b8';
    return <rect x={x} y={y} width={width} height={height} fill={c} rx={2} opacity={0.8} />;
  };

  return (
    <div style={st.card}>
      <div style={st.cardHeader}>
        <div>
          <div style={st.cardTitle}>
            📊 시간대별 매출 · 빌수
            <InfoTip text={"[차트 구성]\n**막대** = 시간대별 {#4ade80}실매출{/}(원)\n**선** = {#ec4899}빌수{/}(건)\n**색상** = 데이파트 구간별 구분\n\n피크타임 시간대는 막대가 {#fbbf24}가장 높은 구간{/}"} />
          </div>
          <div style={st.cardDesc}>막대=매출 · 선=빌수 · 색상=데이파트</div>
        </div>
        <div style={st.legend}>
          {dpLegend.map(d => (
            <span key={d.minor_id} style={st.legItem}>
              <span style={{ ...st.legDot, background: d.color }} />{d.label}
            </span>
          ))}
        </div>
      </div>
      <div style={{ flex:1, minHeight:0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top:5, right:10, bottom:0, left:0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
            <XAxis dataKey="tm" tick={{ fontSize:9 }} />
            <YAxis yAxisId="left" tick={{ fontSize:9 }} tickFormatter={shortAmt} />
            <YAxis yAxisId="right" orientation="right" tick={{ fontSize:9 }} />
            <Tooltip
              formatter={(v, name) => name === '매출' ? fmtW(v) : `${numFmt(v)}건`}
              labelStyle={{ fontSize:11, fontWeight:600 }}
              contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }}
            />
            <Bar yAxisId="left" dataKey="real_amt" name="매출" shape={<CustomBar />} />
            <Line yAxisId="right" dataKey="ord_cnt" name="빌수" type="monotone"
                  stroke="#ec4899" strokeWidth={2} dot={{ r:2.5, fill:'#fff', stroke:'#ec4899' }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};


// ════════════════════════════════════════════
// 도넛 차트
// ════════════════════════════════════════════
const DonutChart = ({ data }) => {
  const renderLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, value, name }) => {
    const RADIAN = Math.PI / 180;
    const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);
    if (value < 5) return null;
    return (
      <text x={x} y={y} fill="#fff" textAnchor="middle" dominantBaseline="central"
            style={{ fontSize:11, fontWeight:700 }}>
        {value}%
      </text>
    );
  };

  return (
    <div style={st.card}>
      <div style={st.cardHeader}>
        <div>
          <div style={st.cardTitle}>
            🍩 데이파트별 매출 비중
            <InfoTip text={"[비중 산출]\n각 데이파트 **실매출** ÷ **전체 매출** × 100\n{#60a5fa}5개 시간대{/} 구분 비율\n\n비중이 {#fbbf24}30% 이상{/}이면 해당 시간대가 매출 주력"} />
          </div>
          <div style={st.cardDesc}>5개 시간대 구분</div>
        </div>
      </div>
      <div style={{ flex:1, minHeight:0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name"
                 cx="50%" cy="50%" innerRadius="45%" outerRadius="80%"
                 labelLine={false} label={renderLabel}
                 strokeWidth={2} stroke="#fff">
              {data.map((d, i) => <Cell key={i} fill={d.color} />)}
            </Pie>
            <Tooltip formatter={(v) => `${v}%`}
                     contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }} />
            <Legend iconType="square" iconSize={8}
                    wrapperStyle={{ fontSize:10 }} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};


// ════════════════════════════════════════════
// 데이파트 상세 카드 5개
// ════════════════════════════════════════════
const DaypartCards = ({ data }) => {
  const maxAmt = Math.max(...data.map(d => d.real_amt || 0), 1);

  return (
    <div style={{ ...st.card, height:'100%' }}>
      <div style={st.cardHeader}>
        <div>
          <div style={st.cardTitle}>
            📋 데이파트 상세
            <InfoTip text={"[상세 지표]\n각 데이파트의 **실매출**·**빌수**·**객단가**·**매출비중**\n바 길이 = {#60a5fa}매출 크기{/}에 비례\n\n{#4ade80}객단가 높은{/} 시간대 → 고가 메뉴 집중 구간\n{#f87171}객단가 낮은{/} 시간대 → 세트·할인 활용 검토"} />
          </div>
          <div style={st.cardDesc}>매출·빌수·객단가·비중</div>
        </div>
      </div>
      <div style={{ flex:1, minHeight:0, overflow:'auto', display:'flex', flexDirection:'column', gap:7 }}>
        {data.map((d, i) => {
          const barPct = maxAmt > 0 ? ((d.real_amt || 0) / maxAmt * 100) : 0;
          return (
            <div key={i} style={st.dpCard}>
              <div style={{ ...st.dpIcon, background: d.color + '18', color: d.color }}>
                {d.icon}
              </div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ display:'flex', alignItems:'baseline', gap:6 }}>
                  <span style={{ ...st.dpName, color: d.color }}>{d.label || d.minor_nm}</span>
                  <span style={st.dpTime}>{d.time}</span>
                </div>
                <div style={st.dpBarBg}>
                  <div style={{ ...st.dpBar, width: `${barPct}%`, background: d.color }} />
                </div>
              </div>
              <div style={st.dpStats}>
                <DpStat value={shortAmt(d.real_amt)} label="매출" />
                <DpStat value={numFmt(d.ord_cnt)} label="빌수" />
                <DpStat value={fmtW(d.atv)} label="객단가" />
                <DpStat value={fmtPct(d.pct)} label="비중" color={d.color} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const DpStat = ({ value, label, color }) => (
  <div style={{ textAlign:'right' }}>
    <div style={{ fontFamily:"'DM Sans',sans-serif", fontSize:13, fontWeight:700, color: color || '#111827' }}>
      {value}
    </div>
    <div style={{ fontSize:9, color:'#9ca3af' }}>{label}</div>
  </div>
);


// ════════════════════════════════════════════
// 히트맵 테이블
// ════════════════════════════════════════════
const HM_GREEN = [
  { bg:'#f9fafb', fg:'#d1d5db' }, { bg:'#ecfdf5', fg:'#059669' },
  { bg:'#d1fae5', fg:'#047857' }, { bg:'#a7f3d0', fg:'#065f46' },
  { bg:'#6ee7b7', fg:'#064e3b' }, { bg:'#34d399', fg:'#fff' },
  { bg:'#10b981', fg:'#fff' },    { bg:'#059669', fg:'#fff' },
];
const HM_HOL = [
  { bg:'#fef2f2', fg:'#fca5a5' }, { bg:'#fee2e2', fg:'#ef4444' },
  { bg:'#fecaca', fg:'#dc2626' }, { bg:'#fca5a5', fg:'#b91c1c' },
  { bg:'#f87171', fg:'#fff' },    { bg:'#ef4444', fg:'#fff' },
  { bg:'#dc2626', fg:'#fff' },    { bg:'#b91c1c', fg:'#fff' },
];

const HeatmapTable = ({ matrix, getColor, hours = [], tmNameMap = {} }) => {
  const { hmMin, hmMax } = matrix;
  const hasData = hmMax > 0;

  return (
    <div style={{ ...st.card, height:'100%' }}>
      <div style={st.cardHeader}>
        <div>
          <div style={st.cardTitle}>
            🗓 요일 × 시간대 매출 히트맵
            <InfoTip text={"[히트맵 해석]\n색이 {#4ade80}진할수록{/} 매출이 높음\n{#4ade80}초록{/} = 평일·토요일 매출\n{#f87171}빨강{/} = 공휴일 별도 행\n\n{#fbbf24}가장 진한 셀{/} = 최고 매출 요일×시간대\nDatepart(dw) 기준 **월~일 + 공휴일** 매핑"} />
          </div>
          <div style={st.cardDesc}>진할수록 매출 높음</div>
        </div>
      </div>
      <div style={{ flex:1, minHeight:0, overflow:'auto', display:'flex', alignItems:'center' }}>
        {!hasData ? (
          <div style={{ textAlign:'center', color:'#9ca3af', fontSize:12, width:'100%' }}>
            히트맵 데이터 없음
          </div>
        ) : (
          <table style={st.hmTable}>
            <thead>
              <tr>
                <th style={st.hmTh}></th>
                {hours.map(tid => <th key={tid} style={st.hmTh}>{(tmNameMap[tid] || tid).replace('시','')}</th>)}
              </tr>
            </thead>
            <tbody>
              {DOW_ORDER.map(dw => {
                const isHol = dw === 8;
                const isSat = dw === 7;
                const isSun = dw === 1;
                const dowColor = isHol ? '#dc2626' : isSat ? '#2563eb' : isSun ? '#ef4444' : '#4b5563';
                const rowLabel = DOW_MAP[dw];

                return (
                  <tr key={dw}>
                    <td style={{
                      ...st.hmRowLabel,
                      color: dowColor,
                      fontWeight: 700,
                      fontSize: isHol ? 10 : 11,
                      background: isHol ? '#fef2f2' : 'transparent',
                      borderRadius: 4,
                      padding: '4px 6px',
                      whiteSpace: 'nowrap',
                    }}>
                      {isHol ? '🔴공휴' : rowLabel}
                    </td>
                    {hours.map(tid => {
                      const val = matrix.matrix[dw]?.[tid] || 0;
                      const c = getColor(val, isHol);
                      const dispNm = tmNameMap[tid] || tid;
                      return (
                        <td key={tid} style={{
                          ...st.hmCell,
                          background: c.bg,
                          color: c.fg,
                        }}
                        title={`${rowLabel} ${dispNm}: ${numFmt(val)}원`}
                        >
                          {shortAmt(val)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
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
  headerTitle: { fontSize:20, fontWeight:800, letterSpacing:-0.5, color:'#111827' },
  chip: {
    fontSize:11, fontWeight:500, color:'#4b5563', background:'#eef0f4',
    padding:'4px 10px', borderRadius:16,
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
  // 레이아웃
  topRow: { display:'grid', gridTemplateColumns:'1.5fr 1fr', gap:10, marginBottom:8 },
  botRow: { display:'grid', gridTemplateColumns:'1fr 1.5fr', gap:10 },
  cardTall: { display:'flex', flexDirection:'column', height:380 },
  // 카드
  card: {
    background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12,
    padding:'14px 16px', boxShadow:'0 1px 3px rgba(0,0,0,.05)',
    display:'flex', flexDirection:'column', minHeight:0, height:260,
    overflow:'visible',
  },
  cardHeader: {
    display:'flex', justifyContent:'space-between', alignItems:'flex-start',
    marginBottom:10, flexShrink:0,
  },
  cardTitle: { fontSize:13, fontWeight:700, display:'flex', alignItems:'center', gap:5 },
  cardDesc: { fontSize:10.5, color:'#9ca3af', marginTop:1 },
  legend: { display:'flex', gap:10, flexWrap:'wrap' },
  legItem: { fontSize:10, color:'#9ca3af', display:'flex', alignItems:'center', gap:3 },
  legDot: { width:7, height:7, borderRadius:2, flexShrink:0 },
  // 데이파트 카드
  dpCard: {
    borderRadius:10, padding:'10px 12px', border:'1px solid #f0f2f5',
    display:'flex', alignItems:'center', gap:12,
  },
  dpIcon: {
    width:36, height:36, borderRadius:8, display:'flex', alignItems:'center',
    justifyContent:'center', fontSize:16, flexShrink:0,
  },
  dpName: { fontSize:12, fontWeight:700 },
  dpTime: { fontSize:9.5, color:'#9ca3af' },
  dpBarBg: { height:4, background:'#f0f2f5', borderRadius:2, marginTop:4 },
  dpBar: { height:'100%', borderRadius:2 },
  dpStats: { display:'flex', gap:12, fontSize:10.5 },
  // 히트맵
  hmTable: { width:'100%', borderCollapse:'separate', borderSpacing:3, fontSize:10.5 },
  hmTh: { fontSize:9, fontWeight:600, color:'#9ca3af', padding:'4px 2px', textAlign:'center' },
  hmCell: {
    textAlign:'center', padding:'7px 3px', borderRadius:5, fontWeight:600,
    fontFamily:"'DM Sans',sans-serif", fontSize:10, cursor:'default',
    transition:'transform .15s', whiteSpace:'nowrap',
  },
  hmRowLabel: {},
};


export default DaypartAnalysis;
