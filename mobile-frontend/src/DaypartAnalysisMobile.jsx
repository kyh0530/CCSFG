import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import MobileToolbar from './MobileToolbar';
import { numFmt, shortAmt, BRAND, today, monthStart, COLORS } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * DaypartAnalysisMobile - 데이파트(시간대별) 매출 심층분석 (모바일)
 * API: GET /api/daypart-analysis/hourly, /daypart, /heatmap
 * 메뉴 ID: m_daypart_analysis
 */

/* ── 데이파트 색상·아이콘 ── */
const DP_COLORS = ['#f59e0b', '#ef4444', '#8b5cf6', '#2563eb', '#6366f1', '#ec4899', '#14b8a6', '#f97316'];
const DP_ICONS  = ['\uD83C\uDF05', '\uD83C\uDF7D', '\u2615', '\uD83C\uDF19', '\uD83C\uDF03', '\uD83C\uDFAF', '\uD83D\uDCCC', '\u23F0'];

/* ── 요일 매핑 ── */
const DOW_MAP = { 2:'월', 3:'화', 4:'수', 5:'목', 6:'금', 7:'토', 1:'일', 8:'공휴일' };
const DOW_ORDER = [2, 3, 4, 5, 6, 7, 1, 8];


/* ── 히트맵 색상 ── */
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

/* ── 리치텍스트 파서 ── */
const parseInline = (text) => {
  const parts = [];
  const regex = /\*\*(.+?)\*\*|\{(#[0-9a-fA-F]{3,8})\}(.+?)\{\/\}/g;
  let lastIdx = 0, match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) parts.push(text.slice(lastIdx, match.index));
    if (match[1]) parts.push(<b key={match.index} style={{ color:'#fff', fontWeight:700 }}>{match[1]}</b>);
    else if (match[2] && match[3]) parts.push(<span key={match.index} style={{ color:match[2], fontWeight:600 }}>{match[3]}</span>);
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) parts.push(text.slice(lastIdx));
  return parts.length ? parts : text;
};

const parseRichText = (text) => {
  if (!text) return null;
  return text.split('\n').map((line, li) => {
    const hdr = line.match(/^\[(.+?)\](.*)$/);
    if (hdr) return (
      <div key={li} style={{ marginTop: li > 0 ? 6 : 0, marginBottom: 2 }}>
        <span style={{ color:'#fbbf24', fontWeight:700, fontSize:11.5 }}>{hdr[1]}</span>
        {hdr[2] && <span>{parseInline(hdr[2])}</span>}
      </div>
    );
    return <div key={li}>{parseInline(line)}</div>;
  });
};

/* ── InfoTip (모바일 터치) ── */
const InfoTip = ({ text }) => {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, below: false });
  const ref = useRef(null);
  const open = () => {
    if (ref.current) {
      const r = ref.current.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const above = r.top > 96;
      setPos({ top: above ? r.top - 8 : r.bottom + 8, left: Math.min(Math.max(cx, 130), window.innerWidth - 130), below: !above });
    }
    setShow(true);
  };
  const close = () => setShow(false);
  return (
    <span ref={ref} style={{ display:'inline-flex', alignItems:'center', marginLeft:4 }}
      onMouseEnter={open} onMouseLeave={close}
      onTouchStart={e => { e.stopPropagation(); show ? close() : open(); }}>
      <span style={{
        width:14, height:14, borderRadius:'50%', background:'#e5e7eb',
        display:'inline-flex', alignItems:'center', justifyContent:'center',
        fontSize:9, fontWeight:700, color:'#6b7280', cursor:'help', lineHeight:1,
      }}>?</span>
      {show && (
        <div style={{
          position:'fixed', top:pos.top, left:pos.left,
          transform: pos.below ? 'translate(-50%,0)' : 'translate(-50%,-100%)',
          background:'#1f2937', color:'#f9fafb', fontSize:11, lineHeight:'1.5',
          padding:'8px 12px', borderRadius:8, whiteSpace:'pre-line', width:240,
          boxShadow:'0 4px 16px rgba(0,0,0,.3)', zIndex:9999, fontWeight:400,
          pointerEvents:'none',
        }}>
          {parseRichText(text)}
          <div style={{
            position:'absolute',
            ...(pos.below
              ? { bottom:'100%', borderBottom:'5px solid #1f2937', borderTop:'none' }
              : { top:'100%', borderTop:'5px solid #1f2937', borderBottom:'none' }),
            left:'50%', transform:'translateX(-50%)',
            width:0, height:0, borderLeft:'5px solid transparent', borderRight:'5px solid transparent',
          }} />
        </div>
      )}
    </span>
  );
};

/* ── % 포맷 ── */
const fmtPct = (v) => {
  const n = Number(v) || 0;
  return n.toFixed(1) + '%';
};

/* ════════════════════════════════════════════
   메인 컴포넌트
════════════════════════════════════════════ */
const DaypartAnalysisMobile = ({ user, onBack, onMenuOpen }) => {
  const searchCtrlRef = useRef(null);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ fromDate: monthStart(), toDate: today() });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const [hourlyData, setHourlyData] = useState([]);
  const [daypartData, setDaypartData] = useState([]);
  const [heatmapData, setHeatmapData] = useState([]);

  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  /* ── 3개 API 병렬 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    setLoading(true);
    setSearched(true);
    try {
      const p = {
        h_id, s_id: filters.s_id || '', b_id: filters.b_id || '',
        shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      };
      const opts = { signal: ctrl.signal };
      const [hourly, daypart, heatmap] = await Promise.all([
        apiFetchRaw('/api/daypart-analysis/hourly', p, opts),
        apiFetchRaw('/api/daypart-analysis/daypart', p, opts),
        apiFetchRaw('/api/daypart-analysis/heatmap', p, opts),
      ]);
      setHourlyData(hourly || []);
      setDaypartData(daypart || []);
      setHeatmapData(heatmap || []);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
      setHourlyData([]); setDaypartData([]); setHeatmapData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);


  /* ════════════════════════════════════════
     데이터 가공
  ════════════════════════════════════════ */

  // hourlyData에서 시간대 이름·정렬 맵 동적 생성
  const { tmNameMap, sortedTmIds } = useMemo(() => {
    const nameMap = {};
    const sortMap = {};
    hourlyData.forEach(r => {
      const id = String(r.tm_id);
      if (!nameMap[id]) {
        nameMap[id] = r.tm_nm || `${String(parseInt(id, 10) - 1).padStart(2, '0')}시`;
        sortMap[id] = r.tm_sort ?? parseInt(id, 10);
      }
    });
    const ids = Object.keys(nameMap).sort((a, b) => (sortMap[a] || 0) - (sortMap[b] || 0));
    return { tmNameMap: nameMap, sortedTmIds: ids };
  }, [hourlyData]);

  // 데이파트별 집계 (시간범위는 백엔드 fm_tm/to_tm 사용)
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

  // 시간대별 차트 데이터 + 데이파트 색상
  const dpColorMap = useMemo(() => {
    const map = {};
    dpSummary.forEach(d => { map[d.minor_id] = { color: d.color, label: d.label }; });
    return map;
  }, [dpSummary]);

  const chartHourly = useMemo(() => {
    return [...hourlyData]
      .sort((a, b) => (a.tm_sort ?? parseInt(a.tm_id, 10)) - (b.tm_sort ?? parseInt(b.tm_id, 10)))
      .map(r => ({
        tm: r.tm_nm || `${String(parseInt(r.tm_id, 10) - 1).padStart(2, '0')}시`,
        real_amt: r.real_amt || 0,
        ord_cnt: r.ord_cnt || 0,
        color: dpColorMap[r.minor_id]?.color || '#94a3b8',
      }));
  }, [hourlyData, dpColorMap]);

  // KPI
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
      ? Math.round(((peak?.real_amt || 0) + (second?.real_amt || 0)) / totalAmt * 1000) / 10 : 0;
    const peakAtvDiff = avgAtv > 0
      ? Math.round((peak?.atv - avgAtv) / avgAtv * 1000) / 10 : 0;
    return { peak, second, offPeak, peakAtv: peak?.atv || 0, peakAtvDiff, top2Pct, avgAtv };
  }, [dpSummary]);

  // 히트맵 매트릭스
  const heatMatrix = useMemo(() => {
    const matrix = {};
    DOW_ORDER.forEach(dw => { matrix[dw] = {}; });
    heatmapData.forEach(r => {
      const dw = r.is_holiday ? 8 : r.dow;
      if (!matrix[dw]) matrix[dw] = {};
      const tid = String(r.tm_id);
      matrix[dw][tid] = (matrix[dw][tid] || 0) + (r.real_amt || 0);
    });
    let allVals = [];
    DOW_ORDER.forEach(dw => { sortedTmIds.forEach(h => { allVals.push(matrix[dw]?.[h] || 0); }); });
    if (allVals.length === 0) allVals = [0];
    const hmMin = Math.min(...allVals);
    const hmMax = Math.max(...allVals);
    return { matrix, hmMin, hmMax };
  }, [heatmapData, sortedTmIds]);

  const getHeatColor = useCallback((val, isHoliday) => {
    const { hmMin, hmMax } = heatMatrix;
    if (hmMax === hmMin) return isHoliday ? HM_HOL[3] : HM_GREEN[3];
    const ratio = (val - hmMin) / (hmMax - hmMin);
    const level = Math.min(Math.floor(ratio * 8), 7);
    return isHoliday ? HM_HOL[level] : HM_GREEN[level];
  }, [heatMatrix]);

  // 시간대별 차트 최대값
  const maxHourlyAmt = useMemo(() => Math.max(...chartHourly.map(r => r.real_amt), 1), [chartHourly]);

  const hasData = daypartData.length > 0 || hourlyData.length > 0;

  return (
    <div style={st.root}>
      <MobileToolbar
        user={user} title="시간대별 심층분석" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="range" dates={dates} onDateChange={setDates}
      />

      <div style={st.scrollArea}>
        {loading ? (
          <div style={st.emptyWrap}>
            <div style={st.spinner} />
            <span style={{ color:'#9ca3af', fontSize:13 }}>조회 중...</span>
            <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
          </div>
        ) : !searched ? (
          <div style={st.emptyWrap}>
            <span style={{ color:'#9ca3af', fontSize:13 }}>조회 버튼을 눌러 데이터를 조회하세요.</span>
          </div>
        ) : !hasData ? (
          <div style={st.emptyWrap}>
            <span style={{ color:'#9ca3af', fontSize:13 }}>조회 결과가 없습니다.</span>
          </div>
        ) : (
          <>
            {/* ═══ 1. KPI 카드 (2열 그리드) ═══ */}
            {kpi && (
              <div style={st.kpiGrid}>
                {/* 피크타임 */}
                <div style={{ ...st.kpiCard, borderTop: `3px solid ${kpi.peak?.color || '#ef4444'}` }}>
                  <div style={st.kpiLabel}>
                    피크타임
                    <InfoTip text={"[피크타임]\n기간 내 **실매출 합계**가 {#4ade80}가장 높은{/} 데이파트\n피크타임 매출 비중이 {#fbbf24}높을수록{/} 특정 시간에 집중"} />
                  </div>
                  <div style={{ ...st.kpiValue, color: kpi.peak?.color || '#ef4444' }}>
                    {kpi.peak?.label || '-'}
                  </div>
                  <div style={st.kpiSub}>{kpi.peak?.time || ''} · {fmtPct(kpi.peak?.pct)}</div>
                </div>
                {/* 2위 */}
                <div style={{ ...st.kpiCard, borderTop: `3px solid ${kpi.second?.color || '#2563eb'}` }}>
                  <div style={st.kpiLabel}>
                    2위 데이파트
                    <InfoTip text={"[2위 데이파트]\n실매출 합계 **2순위** 데이파트\n피크타임과 함께 매출의 {#60a5fa}핵심 축{/}을 형성"} />
                  </div>
                  <div style={{ ...st.kpiValue, color: kpi.second?.color || '#2563eb' }}>
                    {kpi.second?.label || '-'}
                  </div>
                  <div style={st.kpiSub}>{kpi.second?.time || ''} · {fmtPct(kpi.second?.pct)}</div>
                </div>
                {/* 오프피크 */}
                <div style={{ ...st.kpiCard, borderTop: `3px solid ${kpi.offPeak?.color || '#8b5cf6'}` }}>
                  <div style={st.kpiLabel}>
                    오프피크
                    <InfoTip text={"[오프피크]\n실매출 합계가 {#f87171}가장 낮은{/} 데이파트\n{#4ade80}할인·이벤트{/}로 유입 확대 가능 구간"} />
                  </div>
                  <div style={{ ...st.kpiValue, color: kpi.offPeak?.color || '#8b5cf6' }}>
                    {kpi.offPeak?.label || '-'}
                  </div>
                  <div style={st.kpiSub}>{kpi.offPeak?.time || ''} · {fmtPct(kpi.offPeak?.pct)}</div>
                </div>
                {/* 객단가 + 집중도 (1행 2열) */}
                <div style={st.kpiCard}>
                  <div style={st.kpiLabel}>
                    피크 객단가 / 집중도
                    <InfoTip text={"[피크타임 객단가]\n**피크타임 실매출** ÷ **피크타임 빌수**\n\n[피크 집중도]\n**상위 2개** 데이파트 매출 합계 ÷ 전체 매출 × 100\n{#fbbf24}70% 이상{/} = {#f87171}과도 집중{/}\n{#4ade80}50% 이하{/} = 고르게 분포"} />
                  </div>
                  <div style={{ display:'flex', alignItems:'baseline', gap:8 }}>
                    <span style={{ fontSize:16, fontWeight:700, color:'#111827' }}>{shortAmt(kpi.peakAtv)}</span>
                    <span style={{ fontSize:12, color:'#6b7280' }}>/</span>
                    <span style={{ fontSize:16, fontWeight:700, color:'#dc2626' }}>{kpi.top2Pct}%</span>
                  </div>
                  <div style={st.kpiSub}>
                    평균 대비 {kpi.peakAtvDiff >= 0 ? '+' : ''}{kpi.peakAtvDiff}% · 상위 2개 집중
                  </div>
                </div>
              </div>
            )}

            {/* ═══ 2. 시간대별 매출 바차트 ═══ */}
            {chartHourly.length > 0 && (
              <div style={{ marginBottom: 8 }}>
                <div style={st.sectionHeader}>
                  시간대별 매출
                  <InfoTip text={"[시간대별 매출]\n**막대 길이** = 시간대별 실매출 크기\n**색상** = 데이파트 구간별 구분\n{#fbbf24}가장 긴 막대{/} = 피크타임"} />
                </div>
                <div style={st.card}>
                  {/* 범례 */}
                  <div style={{ display:'flex', flexWrap:'wrap', gap:8, marginBottom:10 }}>
                    {dpSummary.map(d => (
                      <span key={d.minor_id} style={{ fontSize:10, color:'#6b7280', display:'flex', alignItems:'center', gap:3 }}>
                        <span style={{ width:8, height:8, borderRadius:2, background:d.color, flexShrink:0 }} />
                        {d.label}
                      </span>
                    ))}
                  </div>
                  {/* 바 */}
                  {chartHourly.map((r, i) => (
                    <div key={i} style={{ display:'flex', alignItems:'center', gap:6, marginBottom:3 }}>
                      <span style={{ fontSize:9, color:'#9ca3af', width:24, textAlign:'right', flexShrink:0 }}>{r.tm.replace('시','')}</span>
                      <div style={{ flex:1, height:14, background:'#f3f4f6', borderRadius:3, overflow:'hidden' }}>
                        <div style={{
                          height:'100%', borderRadius:3,
                          width: `${(r.real_amt / maxHourlyAmt) * 100}%`,
                          background: r.color, transition:'width 0.3s ease',
                        }} />
                      </div>
                      <span style={{ fontSize:9, color:'#6b7280', width:36, textAlign:'right', flexShrink:0 }}>
                        {shortAmt(r.real_amt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ═══ 3. 데이파트 상세 카드 ═══ */}
            {dpSummary.length > 0 && (
              <div style={{ marginBottom: 8 }}>
                <div style={st.sectionHeader}>
                  데이파트 상세
                  <InfoTip text={"[상세 지표]\n각 데이파트의 **실매출**·**빌수**·**객단가**·**매출비중**\n{#4ade80}객단가 높은{/} 시간대 → 고가 메뉴 집중\n{#f87171}객단가 낮은{/} 시간대 → 세트·할인 활용"} />
                </div>
                {dpSummary.map((d, i) => {
                  const maxAmt = Math.max(...dpSummary.map(x => x.real_amt || 0), 1);
                  const barPct = (d.real_amt || 0) / maxAmt * 100;
                  return (
                    <div key={i} style={st.card}>
                      {/* 헤더: 아이콘 + 이름 + 매출 */}
                      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:6 }}>
                        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                          <div style={{
                            width:32, height:32, borderRadius:8,
                            background: d.color + '18',
                            display:'flex', alignItems:'center', justifyContent:'center',
                            fontSize:16,
                          }}>{d.icon}</div>
                          <div>
                            <div style={{ fontSize:13, fontWeight:700, color: d.color }}>{d.label}</div>
                            <div style={{ fontSize:10, color:'#9ca3af' }}>{d.time}</div>
                          </div>
                        </div>
                        <div style={{ textAlign:'right' }}>
                          <div style={{ fontSize:15, fontWeight:700, color:'#111827' }}>{shortAmt(d.real_amt)}</div>
                          <div style={{ fontSize:11, fontWeight:600, color: d.color }}>{fmtPct(d.pct)}</div>
                        </div>
                      </div>
                      {/* 비율 바 */}
                      <div style={st.barBg}>
                        <div style={{ ...st.barFill, width: `${barPct}%`, background: d.color }} />
                      </div>
                      {/* 하단 수치 */}
                      <div style={st.statRow}>
                        <div style={st.statItem}>
                          <span style={st.statLabel}>매출</span>
                          <span style={st.statValue}>{shortAmt(d.real_amt)}</span>
                        </div>
                        <div style={st.statDivider} />
                        <div style={st.statItem}>
                          <span style={st.statLabel}>빌수</span>
                          <span style={st.statValue}>{numFmt(d.ord_cnt)}</span>
                        </div>
                        <div style={st.statDivider} />
                        <div style={st.statItem}>
                          <span style={st.statLabel}>객단가</span>
                          <span style={st.statValue}>{numFmt(d.atv)}원</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ═══ 4. 요일 × 시간대 히트맵 ═══ */}
            {heatMatrix.hmMax > 0 && (
              <div style={{ marginBottom: 8 }}>
                <div style={st.sectionHeader}>
                  요일 × 시간대 히트맵
                  <InfoTip text={"[히트맵 해석]\n색이 {#4ade80}진할수록{/} 매출이 높음\n{#4ade80}초록{/} = 평일·토요일\n{#f87171}빨강{/} = 공휴일\n좌우 스크롤하여 전체 시간대 확인"} />
                </div>
                <div style={{ ...st.card, padding:'8px 6px', overflow:'hidden' }}>
                  <div style={{ overflowX:'auto', WebkitOverflowScrolling:'touch' }}>
                    <table style={{ borderCollapse:'separate', borderSpacing:2, fontSize:9, minWidth: Math.max(580, sortedTmIds.length * 38 + 50) }}>
                      <thead>
                        <tr>
                          <th style={st.hmTh}></th>
                          {sortedTmIds.map(h => <th key={h} style={st.hmTh}>{(tmNameMap[h] || h).replace('시','')}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {DOW_ORDER.map(dw => {
                          const isHol = dw === 8;
                          const isSat = dw === 7;
                          const isSun = dw === 1;
                          const dowColor = isHol ? '#dc2626' : isSat ? '#2563eb' : isSun ? '#ef4444' : '#4b5563';
                          return (
                            <tr key={dw}>
                              <td style={{
                                fontSize:9, fontWeight:700, color:dowColor, padding:'3px 4px',
                                whiteSpace:'nowrap', textAlign:'center',
                                background: isHol ? '#fef2f2' : 'transparent', borderRadius:3,
                              }}>
                                {isHol ? '\uD83D\uDD34공휴' : DOW_MAP[dw]}
                              </td>
                              {sortedTmIds.map(h => {
                                const val = heatMatrix.matrix[dw]?.[h] || 0;
                                const c = getHeatColor(val, isHol);
                                return (
                                  <td key={h} style={{
                                    textAlign:'center', padding:'5px 2px', borderRadius:3,
                                    fontWeight:600, fontSize:8.5, background:c.bg, color:c.fg,
                                    whiteSpace:'nowrap',
                                  }}>
                                    {shortAmt(val)}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
        <div style={{ height:'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default DaypartAnalysisMobile;

/* ════════════════════════════════════════════
   스타일
════════════════════════════════════════════ */
const st = {
  root: {
    display:'flex', flexDirection:'column', height:'100%',
    background:'#f4f6f9', position:'relative',
    fontFamily:"'Pretendard','Apple SD Gothic Neo',sans-serif",
  },
  scrollArea: {
    flex:1, overflowY:'auto', padding:'8px 12px 0',
    WebkitOverflowScrolling:'touch',
  },

  /* KPI 2열 */
  kpiGrid: {
    display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginBottom:8,
  },
  kpiCard: {
    background:'#fff', borderRadius:12, padding:'10px 12px',
    boxShadow:'0 1px 3px rgba(0,0,0,0.06)',
  },
  kpiLabel: {
    fontSize:10, fontWeight:600, color:'#6b7280', marginBottom:4,
    display:'flex', alignItems:'center',
  },
  kpiValue: {
    fontSize:18, fontWeight:700, color:'#111827', lineHeight:1.2,
  },
  kpiSub: {
    fontSize:9.5, color:'#9ca3af', marginTop:3,
  },

  /* 카드 */
  card: {
    background:'#fff', borderRadius:12, padding:'12px 14px',
    marginBottom:8, boxShadow:'0 1px 3px rgba(0,0,0,0.06)',
  },

  /* 섹션 헤더 */
  sectionHeader: {
    fontSize:13, fontWeight:700, color:'#111827',
    padding:'6px 4px 6px', marginBottom:4,
    display:'flex', alignItems:'center',
  },

  /* 비율 바 */
  barBg: {
    height:4, background:'#f3f4f6', borderRadius:2, overflow:'hidden', marginTop:4,
  },
  barFill: {
    height:'100%', borderRadius:2, transition:'width 0.4s ease',
  },

  /* 통계 행 */
  statRow: {
    display:'flex', alignItems:'center', marginTop:8,
    padding:'6px 0 0', borderTop:'1px solid #f3f4f6',
  },
  statItem: { flex:1, textAlign:'center' },
  statLabel: { display:'block', fontSize:10, color:'#9ca3af', marginBottom:2 },
  statValue: { display:'block', fontSize:12, fontWeight:600, color:'#374151' },
  statDivider: { width:1, height:24, background:'#f3f4f6', flexShrink:0 },

  /* 히트맵 */
  hmTh: { fontSize:8, fontWeight:600, color:'#9ca3af', padding:'3px 2px', textAlign:'center' },

  /* 빈/로딩 */
  emptyWrap: {
    display:'flex', flexDirection:'column', alignItems:'center',
    justifyContent:'center', padding:'60px 0', gap:12,
  },
  spinner: {
    width:28, height:28, borderRadius:'50%',
    border:'3px solid #e5e7eb', borderTopColor:BRAND,
    animation:'spin 0.8s linear infinite',
  },
};
