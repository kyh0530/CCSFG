/**
 * 점포 벤치마크 분석 (ShopBenchmark)
 * bsnManagement 리포트 화면
 *
 * KPI 6개 + 상단(세로 바 TOP5/BOT5 + 히트맵) + 하단(종합 성과표 + 주의 매장 갭 바)
 */
import React, { useState, useCallback, useMemo } from 'react';
import AlertDialog from './AlertDialog';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ReferenceLine, ResponsiveContainer, Cell
} from 'recharts';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import InfoTip from './InfoTip';
import { useAbort } from './fetchUtils';
import { numFmt, shortAmt, fmtMan, fmtPct } from './formatUtils';

const MENU_ID = 'shop_benchmark';

/* ── 스타일 상수 ── */
const cardTitleStyle = { fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 };
const cardStyle = {
  background: '#fff', border: '1px solid rgba(0,0,0,.04)',
  borderRadius: 12, padding: '14px 16px', boxShadow: '0 1px 3px rgba(0,0,0,.05)',
  display: 'flex', flexDirection: 'column', minHeight: 0,
};

const GRADE_COLOR = { S: '#059669', A: '#2563eb', B: '#4b5563', C: '#d97706', D: '#dc2626' };
const KPI_COLORS = ['#2563eb', '#059669', '#dc2626', '#7c3aed', '#ec4899', '#dc2626'];
const KPI_TOPS = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#ec4899', '#dc2626'];

/* ── 히트맵 셀 색상 ── */
function heatColor(val, min, max) {
  const r = max === min ? 0.5 : (val - min) / (max - min);
  if (r >= 0.75) return { bg: '#d1fae5', fg: '#065f46' };
  if (r >= 0.5)  return { bg: '#ecfdf5', fg: '#047857' };
  if (r >= 0.25) return { bg: '#fef3c7', fg: '#92400e' };
  return { bg: '#fee2e2', fg: '#991b1b' };
}

/* ── 갭 바 컴포넌트 (주의 매장용) ── */
function GapBar({ label, pct, myVal }) {
  const clamp = Math.max(-80, Math.min(80, pct));
  const isNeg = clamp < 0;
  const barColor = isNeg ? '#ef4444' : '#059669';
  const barLeft = isNeg ? Math.max(5, 50 + clamp * 0.5) : 50;
  const barWidth = isNeg ? (50 - barLeft) : Math.min(45, clamp * 0.5);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 3 }}>
      <span style={{ fontSize: 9, fontWeight: 600, color: '#4b5563', width: 40, textAlign: 'right', flexShrink: 0 }}>
        {label}
      </span>
      <div style={{ flex: 1, height: 14, background: '#f3f4f6', borderRadius: 3, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: '50%', top: 0, width: 1.5, height: '100%', background: '#9ca3af', zIndex: 2 }} />
        <div style={{
          position: 'absolute', left: `${barLeft}%`, top: 2,
          width: `${barWidth}%`, height: 10,
          background: barColor, borderRadius: 2, opacity: 0.7,
        }} />
      </div>
      <span style={{ fontFamily: "'DM Sans',sans-serif", fontSize: 9.5, fontWeight: 700, color: barColor, width: 42, textAlign: 'right', flexShrink: 0 }}>
        {pct >= 0 ? '+' : ''}{pct}%
      </span>
      <span style={{ fontSize: 8.5, color: '#9ca3af', width: 50, textAlign: 'right', flexShrink: 0 }}>
        {myVal}
      </span>
    </div>
  );
}

/* ══════════════════════════════════════════════ */
const ShopBenchmark = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  /* ── state ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [cmpDates, setCmpDates] = useState(getDefaultDates());
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [kpi, setKpi] = useState(null);
  const [stores, setStores] = useState([]);
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch('/api/business/shop-benchmark', {
        h_id: filters.h_id,
        s_id: filters.s_id,
        b_id: filters.b_id,
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
        cmp_fm_dt: cmpDates.fromDate,
        cmp_to_dt: cmpDates.toDate,
      });
      if (!data) return;
      setKpi(data.kpi || null);
      setStores(data.stores || []);
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, filters, dates, cmpDates]);

  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters.s_id, doSearch, onClose]);

  /* ── 파생 데이터 ── */
  const { chartData, avgAmt, heatRows, ranges } = useMemo(() => {
    if (!stores.length) return { chartData: [], avgAmt: 0, heatRows: [], ranges: {} };

    const top5 = stores.slice(0, 5);
    const bot5 = stores.slice(-5);
    const chart = [
      ...top5.map(s => ({ ...s, _group: 'top' })),
      { shop_nm: '···', monthly_amt: 0, _sep: true },
      ...bot5.map(s => ({ ...s, _group: 'bot' })),
    ];
    const avg = kpi?.avg_amt || 0;

    // 히트맵용 범위
    const keys = ['daily_cnt', 'atv', 'growth'];
    const rng = {};
    keys.forEach(k => {
      const vals = stores.map(s => s[k]);
      rng[k] = { min: Math.min(...vals), max: Math.max(...vals) };
    });

    // 히트맵 행 데이터 (TOP5+BOT5)
    const visibleStores = [...top5, ...bot5];
    const heat = ['객수', '객단가', '성장률', '등급'].map(label => ({
      label,
      cells: visibleStores.map(s => {
        if (label === '등급') return { display: s.grade, color: GRADE_COLOR[s.grade], isGrade: true };
        const k = label === '객수' ? 'daily_cnt' : label === '객단가' ? 'atv' : 'growth';
        const val = s[k];
        const { bg, fg } = heatColor(val, rng[k].min, rng[k].max);
        let display;
        if (label === '객단가') display = (val / 1000).toFixed(1) + 'k';
        else if (label === '성장률') display = (val >= 0 ? '+' : '') + val + '%';
        else display = String(val);
        return { display, bg, fg, isGrade: false };
      }),
    }));

    return { chartData: chart, avgAmt: avg, heatRows: heat, ranges: rng };
  }, [stores, kpi]);

  /* 주의 매장 (D등급) */
  const alertStores = useMemo(() => {
    return stores.filter(s => s.grade === 'D').slice(0, 4);
  }, [stores]);

  /* 평균값들 (갭 바 계산용) */
  const avgs = useMemo(() => {
    if (!stores.length) return {};
    const n = stores.length;
    return {
      amt: kpi?.avg_amt || 0,
      cnt: Math.round(stores.reduce((s, st) => s + st.daily_cnt, 0) / n * 10) / 10,
      atv: Math.round(stores.reduce((s, st) => s + st.atv, 0) / n),
      growth: Math.round(stores.reduce((s, st) => s + st.growth, 0) / n * 10) / 10,
    };
  }, [stores, kpi]);

  /* ── 렌더링 ── */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative', background: '#fff' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={onButton}
        >
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기준" />
          <DateRangePicker fromDate={cmpDates.fromDate} toDate={cmpDates.toDate} onChange={setCmpDates} label="대비" />
        </PageToolbar>
      </div>

      {/* 스크롤 가능한 본문 영역 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 16px', background: '#f3f4f6' }}>

        {/* ── 리포트 타이틀 (조건 밖, 항상 표시) ── */}
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between',
                       paddingBottom: 3, borderBottom: '1px solid #e5e7eb', marginBottom: 6 }}>
          <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: -0.5, color: '#111827',
                         display: 'flex', alignItems: 'center', gap: 6 }}>
            🏪 점포 간 벤치마크 비교 분석
            <InfoTip text={"[점포 간 벤치마크 비교 분석]\n매장별 4개 지표를 종합 평가하여 등급을 산정합니다.\n\n[평가 지표 (각 0~100점)]\n**① 월평균 매출** — 매출 규모\n**② 일평균 객수** — 고객 유입력\n**③ 객단가** — 1인당 지출 수준\n**④ 성장률** — 전기 대비 매출 증감\n\n[점수 산출]\n지표별 (값-최소)÷(최대-최소)×100\n→ 4개 점수의 **평균** = 종합 점수\n\n[등급 기준]\n{#4ade80}S{/} ≥ **80점** · {#60a5fa}A{/} ≥ **60점** · B ≥ **40점**\n{#fbbf24}C{/} ≥ **20점** · {#f87171}D{/} < **20점**\n\n[주의 매장]\n{#f87171}D등급{/} = 하위 25% + 역성장 → 슈퍼바이저 **집중 관리** 대상"} />
            <span style={{ fontSize: 12, fontWeight: 400, color: '#9ca3af', marginLeft: 8, letterSpacing: 0 }}>Store Benchmark Analysis</span>
          </div>
          {searched && kpi && (
            <div style={{ display: 'flex', gap: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 500, color: '#4b5563', background: '#eef0f4', padding: '4px 10px', borderRadius: 16 }}>
                <b style={{ color: '#111827' }}>{filters.s_id || '전체'}</b> {kpi.total_stores}개 매장
              </span>
              <span style={{ fontSize: 11, fontWeight: 500, color: '#4b5563', background: '#eef0f4', padding: '4px 10px', borderRadius: 16 }}>
                {dates.fromDate} ~ {dates.toDate}
              </span>
            </div>
          )}
        </div>

        {searched && kpi && stores.length > 0 ? (
          <>
            {/* ── KPI 6개 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 10, marginBottom: 14 }}>
              {[
                { label: '전체 평균 매출', val: shortAmt(kpi.avg_amt), unit: '/월', sub: '점포당 월평균',
                  tip: '[전체 평균 매출]\n**전체 순매출 합계** / 매장수 / 기간월수\n순매출 = 총매출 - 할인액\n\n[해석]\n매장당 월 평균 매출 규모를 나타냄\n{#4ade80}높을수록{/} 브랜드 전체 매출 효율이 좋은 상태' },
                { label: '상위 10% 평균', val: shortAmt(kpi.top10_avg), unit: '', sub: `전체 대비 ${kpi.top10_pct >= 0 ? '+' : ''}${kpi.top10_pct}%`, color: '#059669',
                  tip: '[상위 10% 평균]\n매출 **상위 10%** 매장들의 평균 월매출\n전체 평균 대비 초과 비율 표시\n\n[활용]\n{#4ade80}우수 매장{/}의 성공 요인 분석 기준\n상위 매장 운영 노하우를 하위 매장에 전파' },
                { label: '하위 10% 평균', val: shortAmt(kpi.bot10_avg), unit: '', sub: `전체 대비 ${kpi.bot10_pct}%`, color: '#dc2626',
                  tip: '[하위 10% 평균]\n매출 **하위 10%** 매장들의 평균 월매출\n전체 평균 대비 부족 비율 표시\n\n[활용]\n{#f87171}부진 매장{/} 집중 관리 대상 선정\n상·하위 격차가 클수록 매장 간 편차 심각' },
                { label: '편차 (CV)', val: kpi.cv, unit: '%', sub: '변동계수 (표준편차/평균)',
                  tip: '[변동계수 (CV)]\n**표준편차 / 평균 × 100**\n매장 간 매출 편차를 나타내는 지표\n\n[해석]\n{#4ade80}20% 이하{/} → 매장 간 편차 적음 (균일 운영)\n{#fbbf24}20~30%{/} → 보통 수준\n{#f87171}30% 이상{/} → 편차 큼 (부진 매장 점검 필요)' },
                { label: '평균 객단가', val: numFmt(kpi.avg_atv), unit: '원', sub: `매장 간 편차 ±${kpi.atv_cv}%`,
                  tip: '[평균 객단가]\n**순매출 / 주문건수**\n매장별 객단가의 전체 평균\n\n[활용]\n객단가가 높으면 {#4ade80}업셀링·세트 판매{/} 효과\n객단가가 낮으면 {#f87171}메뉴 구성·프로모션{/} 점검' },
                { label: '주의 매장', val: kpi.alert_count, unit: '개', sub: '하위 25% + 역성장', color: '#dc2626',
                  tip: '[주의 매장]\n**하위 25% 매출** + **전기 대비 역성장** 동시 해당\n\n[해석]\n{#f87171}슈퍼바이저 관리 필요{/} 매장\n개별 점포 원인 분석 필요\n→ {#60a5fa}객수 문제{/}인지 {#fbbf24}객단가 문제{/}인지 확인' },
              ].map((item, i) => (
                <div key={i} style={{
                  background: '#fff', border: '1px solid rgba(0,0,0,.04)', borderRadius: 12,
                  padding: '13px 12px 11px', boxShadow: '0 1px 3px rgba(0,0,0,.05)',
                  position: 'relative', overflow: 'visible',
                }}>
                  <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3,
                               borderRadius: '12px 12px 0 0', background: KPI_TOPS[i] }} />
                  <div style={{ fontSize: 10, color: '#9ca3af', fontWeight: 500, marginBottom: 3, display: 'flex', alignItems: 'center', gap: 3 }}>
                    {item.label} <InfoTip text={item.tip} />
                  </div>
                  <div style={{ fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontSize: 20, fontWeight: 700, letterSpacing: -0.5, lineHeight: 1, color: item.color || '#111827' }}>
                    {item.val}<span style={{ fontSize: 11, fontWeight: 500, color: '#9ca3af' }}>{item.unit}</span>
                  </div>
                  <div style={{ fontSize: 10, marginTop: 3, fontWeight: 500, color: '#4b5563' }}>{item.sub}</div>
                </div>
              ))}
            </div>

            {/* ── 상단: 세로 바 + 히트맵 ── */}
            <div style={{ ...cardStyle, marginBottom: 12, height: 360 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, flexShrink: 0 }}>
                <div>
                  <div style={cardTitleStyle}>
                    🔥 매장 성과 한눈에 보기 — TOP5 · BOTTOM5
                    <InfoTip text={"[차트 설명]\n세로 바 = **월평균 매출** 규모\n아래 히트맵 = 객수·객단가·성장률·등급\n{#f87171}빨간 점선{/} = 전체 평균 매출선\n\n[보는 법]\n{#4ade80}■ 초록 막대{/} = 매출 상위(TOP5)\n{#f87171}■ 빨강 막대{/} = 매출 하위(BOT5)\n히트맵 색상: {#4ade80}초록{/}=상위, {#fbbf24}노랑{/}=중위, {#f87171}빨강{/}=하위"} />
                  </div>
                  <div style={{ fontSize: 10.5, color: '#9ca3af', marginTop: 1 }}>
                    세로 바=매출 · 아래 히트맵=객수·객단가·성장률·등급 · 빨간선=전체 평균
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <span style={{ fontSize: 10, color: '#9ca3af', display: 'flex', alignItems: 'center', gap: 3 }}>
                    <span style={{ width: 7, height: 7, borderRadius: 2, background: '#059669', flexShrink: 0 }} /> 상위
                  </span>
                  <span style={{ fontSize: 10, color: '#9ca3af', display: 'flex', alignItems: 'center', gap: 3 }}>
                    <span style={{ width: 7, height: 7, borderRadius: 2, background: '#fef3c7', border: '1px solid #fbbf24', flexShrink: 0 }} /> 중위
                  </span>
                  <span style={{ fontSize: 10, color: '#9ca3af', display: 'flex', alignItems: 'center', gap: 3 }}>
                    <span style={{ width: 7, height: 7, borderRadius: 2, background: '#ef4444', flexShrink: 0 }} /> 하위
                  </span>
                </div>
              </div>

              {/* 바 차트 */}
              <div style={{ flex: 1, minHeight: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 5, right: 10, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f1f3" />
                    <XAxis dataKey="shop_nm" tick={{ fontSize: 10, fontWeight: 600 }} />
                    <YAxis tickFormatter={fmtMan} tick={{ fontSize: 9 }} />
                    <Tooltip
                      formatter={(v, name, props) => props.payload._sep ? null : [shortAmt(v), '월매출']}
                      labelFormatter={(l) => l === '···' ? '' : l}
                    />
                    <ReferenceLine y={avgAmt} stroke="#ef4444" strokeDasharray="5 3" strokeWidth={1.5}
                      label={{ value: `평균 ${shortAmt(avgAmt)}`, position: 'right', fill: '#ef4444', fontSize: 9, fontWeight: 600 }}
                    />
                    <Bar dataKey="monthly_amt" radius={[5, 5, 0, 0]} barSize={30}>
                      {chartData.map((entry, i) => (
                        <Cell
                          key={i}
                          fill={entry._sep ? 'transparent' : entry._group === 'top' ? '#059669bb' : '#dc2626bb'}
                          stroke={entry._sep ? 'transparent' : entry._group === 'top' ? '#059669' : '#dc2626'}
                          strokeWidth={entry._sep ? 0 : 1.5}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* 히트맵 스트립 */}
              <div style={{ overflowX: 'auto', flexShrink: 0, marginTop: 2 }}>
                <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '2px 2px', fontSize: 10 }}>
                  <tbody>
                    {heatRows.map((row, ri) => (
                      <tr key={ri}>
                        <td style={{ fontSize: 9, fontWeight: 600, color: '#9ca3af', textAlign: 'right', padding: '3px 6px', width: 50, whiteSpace: 'nowrap' }}>
                          {row.label}
                        </td>
                        {/* TOP5 셀 */}
                        {row.cells.slice(0, 5).map((cell, ci) => (
                          <td key={ci} style={{
                            textAlign: 'center', borderRadius: 4, padding: '4px 6px',
                            fontFamily: "'DM Sans',sans-serif", fontWeight: cell.isGrade ? 800 : 600,
                            fontSize: cell.isGrade ? 12 : 10.5,
                            background: cell.isGrade ? 'transparent' : cell.bg,
                            color: cell.isGrade ? cell.color : cell.fg,
                          }}>
                            {cell.display}
                          </td>
                        ))}
                        {/* 구분 */}
                        <td style={{ width: 1, padding: 0 }} />
                        {/* BOTTOM5 셀 */}
                        {row.cells.slice(5).map((cell, ci) => (
                          <td key={ci + 5} style={{
                            textAlign: 'center', borderRadius: 4, padding: '4px 6px',
                            fontFamily: "'DM Sans',sans-serif", fontWeight: cell.isGrade ? 800 : 600,
                            fontSize: cell.isGrade ? 12 : 10.5,
                            background: cell.isGrade ? 'transparent' : cell.bg,
                            color: cell.isGrade ? cell.color : cell.fg,
                          }}>
                            {cell.display}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* ── 하단: 종합 성과표 + 주의 매장 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 12, minHeight: 340 }}>

              {/* 종합 성과표 */}
              <div style={{ ...cardStyle }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, flexShrink: 0 }}>
                  <div>
                    <div style={cardTitleStyle}>
                      📋 매장 종합 성과표
                      <InfoTip text={"[매장 종합 성과표]\n**매출·객수·객단가·성장률** 4개 지표 종합 평가\n\n[백분위]\n매출 순위 기반 **상위 %** 산출\n\n[등급 기준]\n{#4ade80}S{/} ≥ 80점 · {#60a5fa}A{/} ≥ 60점 · B ≥ 40점\nC ≥ 20점 · {#f87171}D{/} < 20점\n4개 지표 **평균 백분위**로 산정"} />
                    </div>
                    <div style={{ fontSize: 10.5, color: '#9ca3af', marginTop: 1 }}>
                      매출·객수·객단가·성장률 · 백분위 순위
                    </div>
                  </div>
                </div>
                <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                    <thead>
                      <tr>
                        {['#', '매장', '월평균 매출', '객수/일', '객단가', '성장률', '백분위', '등급'].map((h, i) => (
                          <th key={i} style={{
                            fontSize: 9.5, fontWeight: 600, color: '#9ca3af', padding: '5px 6px',
                            textAlign: i >= 2 && i <= 5 ? 'right' : 'left',
                            borderBottom: '1.5px solid #e5e7eb', position: 'sticky', top: 0, background: '#fff', zIndex: 1,
                          }}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {stores.map((s, i) => {
                        const badgeColor = i < 3 ? '#059669' : i >= stores.length - 3 ? '#dc2626' : '#9ca3af';
                        const growthColor = s.growth >= 0 ? '#059669' : '#dc2626';
                        const barWidth = Math.max(5, s.percentile);
                        const barColor = s.percentile >= 75 ? '#059669' : s.percentile >= 50 ? '#2563eb' : s.percentile >= 25 ? '#d97706' : '#dc2626';
                        return (
                          <tr key={s.shop_id} style={{ borderBottom: '1px solid #f5f6f8' }}
                            onMouseEnter={e => { e.currentTarget.style.background = '#f9fafb'; }}
                            onMouseLeave={e => { e.currentTarget.style.background = ''; }}>
                            <td style={{ padding: '5px 6px' }}>
                              <span style={{
                                display: 'inline-block', width: 20, height: 20, borderRadius: '50%',
                                textAlign: 'center', lineHeight: '20px', fontSize: 10, fontWeight: 700,
                                color: '#fff', background: badgeColor,
                              }}>
                                {s.rank}
                              </span>
                            </td>
                            <td style={{ padding: '5px 6px', fontWeight: 600 }}>{s.shop_nm}</td>
                            <td style={{ padding: '5px 6px', textAlign: 'right', fontFamily: "'DM Sans',sans-serif", fontWeight: 600 }}>
                              {numFmt(s.monthly_amt)}
                            </td>
                            <td style={{ padding: '5px 6px', textAlign: 'right', fontFamily: "'DM Sans',sans-serif", fontWeight: 600 }}>
                              {s.daily_cnt}
                            </td>
                            <td style={{ padding: '5px 6px', textAlign: 'right', fontFamily: "'DM Sans',sans-serif", fontWeight: 600 }}>
                              {numFmt(s.atv)}
                            </td>
                            <td style={{ padding: '5px 6px', textAlign: 'right', fontFamily: "'DM Sans',sans-serif", fontWeight: 600, color: growthColor }}>
                              {s.growth >= 0 ? '+' : ''}{s.growth}%
                            </td>
                            <td style={{ padding: '5px 6px', fontFamily: "'DM Sans',sans-serif" }}>
                              {s.percentile}%
                              <span style={{
                                display: 'inline-block', width: 60, height: 6, background: '#f0f2f5',
                                borderRadius: 3, verticalAlign: 'middle', marginLeft: 4, overflow: 'hidden',
                              }}>
                                <span style={{ display: 'block', width: `${barWidth}%`, height: '100%', borderRadius: 3, background: barColor }} />
                              </span>
                            </td>
                            <td style={{ padding: '5px 6px', fontWeight: 700, color: GRADE_COLOR[s.grade] }}>
                              {s.grade}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 주의 매장 상세 */}
              <div style={{ ...cardStyle }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, flexShrink: 0 }}>
                  <div>
                    <div style={cardTitleStyle}>
                      🚨 주의 매장 상세 — D등급 문제점 진단
                      <InfoTip text={"[주의 매장 상세]\n{#f87171}D등급{/} 매장의 4개 지표를 **전체 평균**과 비교\n\n[갭 바 해석]\n중앙선 = 전체 평균\n{#f87171}◀ 좌측{/} = 평균 대비 부족\n{#4ade80}우측 ▶{/} = 평균 대비 초과\n\n[활용]\n슈퍼바이저 **관리 우선순위** 참고\n지표별 약점 파악 → 맞춤 개선 전략 수립"} />
                    </div>
                    <div style={{ fontSize: 10.5, color: '#9ca3af', marginTop: 1 }}>
                      지표별 약점 자동 분석 · 슈퍼바이저 액션 포인트
                    </div>
                  </div>
                </div>
                <div style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {alertStores.length === 0 ? (
                    <div style={{ padding: 20, textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>
                      D등급 매장이 없습니다.
                    </div>
                  ) : alertStores.map(s => {
                    const amtPct = avgs.amt ? Math.round((s.monthly_amt - avgs.amt) / avgs.amt * 100) : 0;
                    const cntPct = avgs.cnt ? Math.round((s.daily_cnt - avgs.cnt) / avgs.cnt * 100) : 0;
                    const atvPct = avgs.atv ? Math.round((s.atv - avgs.atv) / avgs.atv * 100) : 0;
                    const growthGap = Math.abs(avgs.growth) >= 1
                      ? Math.round((s.growth - avgs.growth) / Math.abs(avgs.growth) * 100) : 0;

                    return (
                      <div key={s.shop_id} style={{
                        borderRadius: 10, padding: 12, border: '1px solid #fecaca', background: '#fef7f7',
                        display: 'flex', gap: 12, alignItems: 'flex-start',
                      }}>
                        <div style={{
                          width: 28, height: 28, borderRadius: '50%', background: '#dc2626', color: '#fff',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontFamily: "'DM Sans',sans-serif", fontSize: 11, fontWeight: 700, flexShrink: 0, marginTop: 2,
                        }}>
                          {s.rank}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#111827', marginBottom: 4 }}>
                            {s.shop_nm}
                            <span style={{ fontSize: 11, color: '#9ca3af', fontWeight: 500, marginLeft: 6 }}>
                              월평균 {shortAmt(s.monthly_amt)}
                            </span>
                          </div>
                          <div style={{ margin: '6px 0' }}>
                            <GapBar label="매출" pct={amtPct} myVal={shortAmt(s.monthly_amt)} />
                            <GapBar label="객수" pct={cntPct} myVal={`${s.daily_cnt}명`} />
                            <GapBar label="객단가" pct={atvPct} myVal={`${(s.atv / 1000).toFixed(1)}k`} />
                            <GapBar label="성장률" pct={growthGap} myVal={`${s.growth >= 0 ? '+' : ''}${s.growth}%`} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        ) : searched ? (
          <div style={{ padding: 40, textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>
            조회 결과가 없습니다.
          </div>
        ) : (
          <div style={{ padding: 40, textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>
            조회 버튼을 눌러 데이터를 조회하세요.
          </div>
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ShopBenchmark;
