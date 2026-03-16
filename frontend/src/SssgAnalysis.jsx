/**
 * SssgAnalysis.jsx – SSSG 동일점포 매출 성장률 대시보드
 *
 * 기능:
 *   - KPI 6종 (SSSG, 객수성장, 객(빌)단가성장, 월평균매출, 성장/역성장 비율)
 *   - 월별 SSSG 추이 (Bar+Line 콤보, 3M 이동평균)
 *   - SSSG 분해 (Traffic vs Ticket 수평 바)
 *   - 점포별 SSSG 랭킹 테이블
 *   - 점포 SSSG 분포 히스토그램
 *   - 매출 × 성장률 사분면 산점도
 *
 * API:
 *   GET /api/sssg_analysis/summary  → KPI + 분해
 *   GET /api/sssg_analysis/monthly  → 월별 추이
 *   GET /api/sssg_analysis/shops    → 점포별 상세
 */

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { apiFetchRaw } from './fetchUtils';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, ScatterChart, Scatter, Cell,
  ReferenceLine, Legend,
} from 'recharts';

const MENU_ID = 'SssgAnalysis';

/* ── 유틸 ──────────────────────────────────── */
const fmt = (v, unit = '%') => (v == null ? '-' : `${v >= 0 ? '+' : ''}${v}${unit}`);
const fmtAmt = (v) => {
  if (v == null) return '-';
  if (v >= 100000000) return `${(v / 100000000).toFixed(1)}억`;
  if (v >= 10000) return `${Math.round(v / 10000).toLocaleString()}만`;
  return v.toLocaleString();
};

/* ── 비교기간 기본값: 기준기간 -1년 ────────── */
const getCompareDefaults = () => {
  const base = getDefaultDates();
  const shiftYear = (ds) => {
    const [y, m, d] = ds.split('-');
    return `${Number(y) - 1}-${m}-${d}`;
  };
  return { fromDate: shiftYear(base.fromDate), toDate: shiftYear(base.toDate) };
};

/* ── 색상 팔레트 ───────────────────────────── */
const C = {
  accent: '#1d4ed8', accentL: '#dbeafe',
  pos:    '#059669', posL:    '#d1fae5',
  neg:    '#dc2626', negL:    '#fee2e2',
  warn:   '#d97706', warnL:   '#fef3c7',
  purple: '#8b5cf6', pink:    '#ec4899',
  gray:   '#9ca3af', border:  '#e5e7eb',
  t1:     '#111827', t2:      '#4b5563', t3:     '#9ca3af',
};

/* ── 정보 툴팁 컴포넌트 ────────────────────── */
/**
 * 리치 텍스트 파서 (tooltip용)
 * - **bold**  → 굵은 흰색
 * - {#hex}텍스트{/}  → 색상 적용 (예: {#4ade80}성장{/})
 * - [제목]  → 줄 시작이 [...]이면 헤더 스타일
 */
const parseRichText = (text) => {
  if (!text) return null;
  const lines = text.split('\n');
  return lines.map((line, li) => {
    // [헤더] 패턴
    const hdrMatch = line.match(/^\[(.+?)\](.*)$/);
    if (hdrMatch) {
      return (
        <div key={li} style={{ marginTop: li > 0 ? 6 : 0, marginBottom: 2 }}>
          <span style={{ color:'#fbbf24', fontWeight:700, fontSize:11.5 }}>{hdrMatch[1]}</span>
          {hdrMatch[2] && <span>{parseInline(hdrMatch[2])}</span>}
        </div>
      );
    }
    return <div key={li}>{parseInline(line)}</div>;
  });
};

const parseInline = (text) => {
  // **bold** + {#color}text{/} 파싱
  const parts = [];
  const regex = /\*\*(.+?)\*\*|\{(#[0-9a-fA-F]{3,8})\}(.+?)\{\/\}/g;
  let lastIdx = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) parts.push(text.slice(lastIdx, match.index));
    if (match[1]) {
      parts.push(<b key={match.index} style={{ color:'#fff', fontWeight:700 }}>{match[1]}</b>);
    } else if (match[2] && match[3]) {
      parts.push(<span key={match.index} style={{ color:match[2], fontWeight:600 }}>{match[3]}</span>);
    }
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) parts.push(text.slice(lastIdx));
  return parts.length ? parts : text;
};

const InfoTip = ({ text }) => {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const ref = React.useRef(null);

  const handleEnter = () => {
    if (ref.current) {
      const rect = ref.current.getBoundingClientRect();
      setPos({ top: rect.top - 8, left: rect.left + rect.width / 2 });
    }
    setShow(true);
  };

  return (
    <span ref={ref} style={{ display:'inline-flex', alignItems:'center', marginLeft:4 }}
          onMouseEnter={handleEnter} onMouseLeave={() => setShow(false)}>
      <span style={{
        width:14, height:14, borderRadius:'50%', background:'#e5e7eb',
        display:'inline-flex', alignItems:'center', justifyContent:'center',
        fontSize:9, fontWeight:700, color:'#6b7280', cursor:'help', lineHeight:1,
      }}>?</span>
      {show && (
        <div style={{
          position:'fixed', top: pos.top, left: pos.left,
          transform:'translate(-50%, -100%)',
          background:'#1f2937', color:'#d1d5db', fontSize:11, lineHeight:'1.6',
          padding:'10px 14px', borderRadius:8, width:280,
          boxShadow:'0 4px 16px rgba(0,0,0,.25)', zIndex:9999, fontWeight:400,
          pointerEvents:'none',
        }}>
          {parseRichText(text)}
          <div style={{
            position:'absolute', top:'100%', left:'50%', transform:'translateX(-50%)',
            width:0, height:0, borderLeft:'5px solid transparent',
            borderRight:'5px solid transparent', borderTop:'5px solid #1f2937',
          }} />
        </div>
      )}
    </span>
  );
};

/* ── KPI 카드 컴포넌트 ─────────────────────── */
const KpiCard = ({ label, value, unit, sub, color, barColor, tooltip }) => (
  <div style={{
    background: '#fff', borderRadius: 12, padding: '13px 12px 11px',
    boxShadow: '0 1px 3px rgba(0,0,0,.05)', position: 'relative', overflow: 'visible',
    border: '1px solid rgba(0,0,0,.04)',
  }}>
    <div style={{ position:'absolute', top:0, left:0, right:0, height:3, borderRadius:'12px 12px 0 0', background: barColor }} />
    <div style={{ fontSize:10, color:'#9ca3af', fontWeight:500, marginBottom:3, display:'flex', alignItems:'center' }}>
      {label}{tooltip && <InfoTip text={tooltip} />}
    </div>
    <div style={{ fontFamily:"'DM Sans','Noto Sans KR',sans-serif", fontSize:20, fontWeight:700, letterSpacing:-0.5, lineHeight:1, color: color || C.t1 }}>
      {value}<span style={{ fontSize:11, fontWeight:500, color:'#9ca3af' }}>{unit}</span>
    </div>
    <div style={{ fontSize:10, marginTop:3, fontWeight:500, color:'#4b5563' }}>{sub}</div>
  </div>
);

/* ── 분해 바 컴포넌트 ──────────────────────── */
const DecomposeBar = ({ label, value, maxVal, color }) => {
  const width = value != null ? Math.min(Math.abs(value) / (maxVal || 10) * 80, 95) : 0;
  return (
    <div style={{ display:'flex', alignItems:'center', gap:10 }}>
      <div style={{ fontSize:11, fontWeight:600, color:C.t2, width:70, textAlign:'right', flexShrink:0 }}>{label}</div>
      <div style={{ height:22, background:'#f3f4f6', borderRadius:6, flex:1, position:'relative', overflow:'hidden' }}>
        <div style={{
          height:'100%', borderRadius:6, width:`${width}%`, background:color,
          display:'flex', alignItems:'center', justifyContent:'flex-end',
          paddingRight:8, fontSize:11, fontWeight:700, color:'#fff',
          transition:'width .6s ease',
        }}>
          {width > 15 ? fmt(value) : ''}
        </div>
      </div>
      <div style={{
        fontWeight:700, fontSize:13, width:55, textAlign:'right', flexShrink:0,
        color: value >= 0 ? C.pos : C.neg,
      }}>{fmt(value)}</div>
    </div>
  );
};

/* ── 커스텀 툴팁 ───────────────────────────── */
const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background:'rgba(255,255,255,.96)', border:`1px solid ${C.border}`,
      borderRadius:8, padding:'8px 12px', fontSize:11, boxShadow:'0 4px 12px rgba(0,0,0,.08)',
    }}>
      <div style={{ fontWeight:600, marginBottom:4 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ display:'flex', alignItems:'center', gap:6, marginBottom:2 }}>
          <span style={{ width:8, height:8, borderRadius:2, background:p.color, flexShrink:0 }} />
          <span style={{ color:C.t2 }}>{p.name}:</span>
          <span style={{ fontWeight:600 }}>{p.value != null ? `${p.value}%` : '-'}</span>
        </div>
      ))}
    </div>
  );
};

/* ── 메인 컴포넌트 ─────────────────────────── */
const SssgAnalysis = ({ user, onClose }) => {
  const searchCtrlRef = useRef(null);

  // 언마운트 시 진행 중인 요청 취소
  useEffect(() => {
    return () => { searchCtrlRef.current?.abort(); };
  }, []);

  // 필터
  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });

  // 날짜: 기준기간 + 비교기간
  const [dates, setDates]           = useState(getDefaultDates());
  const [compareDates, setCompareDates] = useState(getCompareDefaults());

  // 로딩 & 데이터
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);
  const [summary, setSummary] = useState(null);
  const [monthly, setMonthly] = useState([]);
  const [shops,   setShops]   = useState([]);

  /* ── API 조회 ───────────────────────────── */
  const doSearch = useCallback(async () => {
    // 이전 조회 취소
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    setLoading(true);
    try {
      const params = {
        h_id:      filters.h_id,
        s_id:      filters.s_id,
        b_id:      filters.b_id,
        shop_id:   filters.shop_id,
        fm_dt:     dates.fromDate,
        to_dt:     dates.toDate,
        cmp_fm_dt: compareDates.fromDate,
        cmp_to_dt: compareDates.toDate,
      };

      const opts = { signal: ctrl.signal };

      const [summaryData, monthlyData, shopsData] = await Promise.all([
        apiFetchRaw('/api/sssg_analysis/summary', params, opts),
        apiFetchRaw('/api/sssg_analysis/monthly', params, opts),
        apiFetchRaw('/api/sssg_analysis/shops', params, opts),
      ]);

      setSummary(summaryData);
      setMonthly(monthlyData);
      setShops(shopsData);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, compareDates]);

  /* ── 버튼 핸들러 ────────────────────────── */
  const onButton = (action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      // SSSG는 전체 매장 비교가 기본이므로 shop_id='ALL' 허용
      doSearch();
    }
    if (action === 'close') onClose?.();
  };

  /* ── 파생 데이터 ────────────────────────── */

  // 월별 추이 + 3M 이동평균
  const trendData = useMemo(() => {
    return monthly.map((m, i, arr) => {
      const label = m.ym ? `${m.ym.slice(4)}월` : '';
      let ma3 = null;
      if (i >= 2) {
        const vals = [arr[i-2].sssg, arr[i-1].sssg, m.sssg].filter(v => v != null);
        if (vals.length === 3) ma3 = Math.round((vals[0] + vals[1] + vals[2]) / 3 * 10) / 10;
      }
      return { ...m, label, ma3 };
    });
  }, [monthly]);

  // 분포 히스토그램 버킷
  const histData = useMemo(() => {
    const buckets = [
      { label: '-10이하', min: -Infinity, max: -10, count: 0 },
      { label: '-10~-5', min: -10, max: -5, count: 0 },
      { label: '-5~0',   min: -5,  max: 0,  count: 0 },
      { label: '0~5',    min: 0,   max: 5,  count: 0 },
      { label: '5~10',   min: 5,   max: 10, count: 0 },
      { label: '10~15',  min: 10,  max: 15, count: 0 },
      { label: '15이상',  min: 15,  max: Infinity, count: 0 },
    ];
    shops.forEach(s => {
      if (s.sssg == null) return;
      const b = buckets.find(b => s.sssg >= b.min && s.sssg < b.max)
             || buckets[buckets.length - 1];
      b.count++;
    });
    return buckets;
  }, [shops]);

  // 사분면 기준: 전체 월평균 매출 중앙값
  const matrixMid = useMemo(() => {
    if (!shops.length) return { x: 0 };
    const sorted = [...shops].sort((a, b) => a.monthly_avg - b.monthly_avg);
    return { x: sorted[Math.floor(sorted.length / 2)]?.monthly_avg || 0 };
  }, [shops]);

  const quadrantColor = (s) => {
    if (s.monthly_avg >= matrixMid.x && s.sssg >= 0)  return C.accent;   // 스타
    if (s.monthly_avg <  matrixMid.x && s.sssg >= 0)  return C.warn;     // 신흥
    if (s.monthly_avg >= matrixMid.x && s.sssg <  0)  return C.gray;     // 캐시카우
    return C.neg;                                                          // 주의
  };

  const quadrantCounts = useMemo(() => {
    let star = 0, rising = 0, cash = 0, caution = 0;
    shops.forEach(s => {
      if (s.monthly_avg >= matrixMid.x && s.sssg >= 0)       star++;
      else if (s.monthly_avg < matrixMid.x && s.sssg >= 0)   rising++;
      else if (s.monthly_avg >= matrixMid.x && s.sssg < 0)   cash++;
      else                                                     caution++;
    });
    return { star, rising, cash, caution };
  }, [shops, matrixMid]);

  // 기간 표시 텍스트
  const periodText = (d) => d.fromDate && d.toDate
    ? `${d.fromDate.replace(/-/g, '.')} ~ ${d.toDate.replace(/-/g, '.')}`
    : '';

  /* ── 스타일 상수 ────────────────────────── */
  const cardStyle = {
    background: '#fff', borderRadius: 12, padding: '14px 16px',
    boxShadow: '0 1px 3px rgba(0,0,0,.05)', display: 'flex', flexDirection: 'column',
    border: '1px solid rgba(0,0,0,.04)', minHeight: 0,
  };
  const cardTitleStyle = { fontSize: 13, fontWeight: 700 };
  const cardDescStyle  = { fontSize: 10.5, color: C.t3, marginTop: 1 };

  /* ── 렌더링 ─────────────────────────────── */
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100vh',
      overflow: 'hidden', position: 'relative', background: '#f3f4f6',
    }}>
      {/* 툴바: 매장선택 + 버튼 */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      />

      {/* 날짜 선택 행: 매장 선택 아래 별도 줄 */}
      <div style={{
        display:'flex', alignItems:'center', gap:12, flexShrink:0,
        padding:'6px 12px', background:'#fff',
      }}>
        <DateRangePicker
          fromDate={dates.fromDate} toDate={dates.toDate}
          onChange={setDates} label="기준"
        />
        <DateRangePicker
          fromDate={compareDates.fromDate} toDate={compareDates.toDate}
          onChange={setCompareDates} label="대비"
        />
      </div>

      {/* 대시보드 본문 */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 20px 20px', background: '#f3f4f6' }}>

        {/* 헤더 칩 */}
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', paddingBottom:3, borderBottom:'1px solid #e5e7eb', marginBottom:6 }}>
          <div style={{ fontSize:20, fontWeight:800, letterSpacing:-0.5, color:'#111827', display:'flex', alignItems:'center', gap:6 }}>
            📊 동일점포 매출 성장률 (SSSG)
            <InfoTip text={"[분석 목적]\n신규 개점 효과를 제외한 **기존 매장의 순수 성장률** 측정\n프랜차이즈 재무 건전성의 가장 핵심적인 **단일 지표**\n\n[산출 방식]\n**SSSG** = (당기매출 - 전기매출) / 전기매출 × 100\n기준·비교 양 기간에 모두 매출이 있는 **동일점포만** 대상\n신규·폐점 매장은 자동 제외\n\n[핵심 KPI]\n{#4ade80}SSSG %{/}, {#4ade80}객수 증감률{/}, {#fbbf24}객단가 증감률{/}\n트래픽 vs 티켓 분해, 롤링 3/6/12개월 추이"} />
            <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>Same Store Sales Growth</span>
          </div>
          {summary && (
            <div style={{ display:'flex', gap:8 }}>
              <span style={{ fontSize:11, fontWeight:500, color:C.t2, background:'#eef0f4', padding:'4px 10px', borderRadius:16 }}>
                <b style={{ color:C.t1 }}>동일점포 {summary.same_store_cnt}개</b>
              </span>
              <span style={{ fontSize:11, fontWeight:500, color:C.t2, background:'#eef0f4', padding:'4px 10px', borderRadius:16 }}>
                기준: {periodText(dates)}
              </span>
              <span style={{ fontSize:11, fontWeight:500, color:C.t2, background:'#eef0f4', padding:'4px 10px', borderRadius:16 }}>
                비교: {periodText(compareDates)}
              </span>
            </div>
          )}
        </div>

        {!summary ? (
          /* 조회 전 안내 */
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            height: '100%', color: C.t3, fontSize: 14,
          }}>
            브랜드를 선택하고 조회 버튼을 클릭하세요.
          </div>
        ) : (
          <>
            {/* KPI 6개 */}
            <div style={{ display:'grid', gridTemplateColumns:'repeat(6, 1fr)', gap:10, marginBottom:8 }}>
              <KpiCard label="SSSG (동일점포 성장률)"
                tooltip="[의미] 기존 매장만의 **순수 매출 성장률**\n[산출식] (**당기매출** - 전기매출) / 전기매출 × 100\n[대상] 기준·비교 양 기간 모두 매출이 있는 **동일점포만**\n[해석] {#4ade80}(+)면 기존 매장 성장{/}, {#f87171}(-)면 역성장{/}\n[활용] 신규 개점 효과를 배제한 **실질 성장** 판단"
                value={fmt(summary.sssg)} unit="" sub="전년동기 대비"
                color={summary.sssg >= 0 ? C.pos : C.neg} barColor={C.accent} />
              <KpiCard label="객수(빌수) 성장률 (Traffic)"
                tooltip="[의미] 동일점포의 **고객 방문수** 증감률\n[산출식] (당기 객수 - 전기 객수) / 전기 객수 × 100\n※ 객수가 0인 매장은 **빌수**(영수증 수)로 대체\n[해석] {#4ade80}(+) 방문 고객 증가{/}, {#f87171}(-) 고객 이탈{/}\n[원인] 마케팅, 입지, 브랜드 인지도, 계절 요인"
                value={fmt(summary.traffic_growth)} unit=""
                sub={summary.sssg ? `매출 기여 ${summary.traffic_growth != null && summary.sssg ? Math.round(Math.abs(summary.traffic_growth) / (Math.abs(summary.traffic_growth) + Math.abs(summary.ticket_growth || 0)) * 100) : '-'}%` : '-'}
                color={summary.traffic_growth >= 0 ? C.pos : C.neg} barColor={C.pos} />
              <KpiCard label="객(빌)단가 성장률 (Ticket)"
                tooltip="[의미] 고객 **1인당 평균 지출금액**의 증감률\n[산출식] (당기 객단가 - 전기 객단가) / 전기 객단가 × 100\n객단가 = 매출액 ÷ 객수(빌수)\n※ 객수가 0인 매장은 **빌수**로 대체\n[해석] {#4ade80}(+) 1인당 지출 증가{/}, {#f87171}(-) 지출 감소{/}\n[원인] 메뉴 가격 변동, 업셀링, 세트 프로모션"
                value={fmt(summary.ticket_growth)} unit=""
                sub={summary.sssg ? `매출 기여 ${summary.ticket_growth != null && summary.sssg ? Math.round(Math.abs(summary.ticket_growth) / (Math.abs(summary.traffic_growth || 0) + Math.abs(summary.ticket_growth)) * 100) : '-'}%` : '-'}
                color={summary.ticket_growth >= 0 ? C.pos : C.neg} barColor={C.warn} />
              <KpiCard label="당기 월평균 매출"
                tooltip="[의미] 동일점포 **1개당 월 평균 매출** 규모\n[산출식] 기준기간 동일점포 총매출 ÷ (**점포수** × 기간 월수)\n[해석] 점포당 평균적인 매출 수준을 나타냄\n[활용] 브랜드 간 **점포 효율 비교**, 신규 출점 매출 예측 기준"
                value={fmtAmt(summary.curr_avg_amt)} unit=""
                sub="점포당 / 동일점포" barColor={C.purple} />
              <KpiCard label="성장 점포 비율"
                tooltip="[의미] 동일점포 중 **매출이 성장한** 매장의 비율\n[기준] {#4ade80}SSSG ≥ 0%{/} (전기 대비 매출 유지 또는 증가)\n[해석] 비율이 높을수록 전반적으로 **고르게 성장**\n{#f87171}50% 미만{/}이면 과반수 매장이 역성장 → 구조적 문제 점검"
                value={summary.same_store_cnt ? `${Math.round(summary.growth_shop_cnt / summary.same_store_cnt * 100)}` : '-'}
                unit="%" sub={`${summary.growth_shop_cnt} / ${summary.same_store_cnt}개 점포`}
                color={C.pink} barColor={C.pink} />
              <KpiCard label="역성장 점포 비율"
                tooltip="[의미] 동일점포 중 **매출이 감소한** 매장의 비율\n[기준] {#f87171}SSSG < 0%{/} (전기 대비 매출 하락)\n[해석] 비율이 높으면 **부진 점포 집중 관리** 필요\n개별 점포 원인 분석 → {#4ade80}객수 문제{/}인지 {#fbbf24}객단가 문제{/}인지 확인"
                value={summary.same_store_cnt ? `${Math.round(summary.decline_shop_cnt / summary.same_store_cnt * 100)}` : '-'}
                unit="%" sub={`${summary.decline_shop_cnt} / ${summary.same_store_cnt}개 점포`}
                color={C.neg} barColor={C.neg} />
            </div>

            {/* 상단 차트 2컬럼 */}
            <div style={{ display:'grid', gridTemplateColumns:'1.6fr 1fr', gap:12, marginBottom:12 }}>

              {/* 월별 SSSG 추이 */}
              <div style={{ ...cardStyle, height: 240 }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:8, flexShrink:0 }}>
                  <div>
                    <div style={cardTitleStyle}>📈 월별 SSSG 추이 <InfoTip text={"[차트 설명]\n기준기간 각 월과 비교기간 동일 순번 월을 매칭하여\nSSG·객수·객단가 증감률을 **월별로** 산출\n\n[보는 법]\n{#60a5fa}■ 막대(파란색){/} = 해당 월 **SSSG**\n{#4ade80}━ 실선(초록){/} = **객수(빌수)** 성장률\n{#fbbf24}━ 실선(주황){/} = **객(빌)단가** 성장률\n{#9ca3af}┈ 점선(회색){/} = 최근 3개월 **이동평균**\n\n[활용] 계절성·프로모션 효과를 월별로 비교 가능"} /></div>
                    <div style={cardDescStyle}>롤링 3개월 이동평균 포함</div>
                  </div>
                </div>
                <div style={{ flex:1, minHeight:0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={trendData} margin={{ top:5, right:10, bottom:0, left:-10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                      <XAxis dataKey="label" tick={{ fontSize:10 }} />
                      <YAxis tick={{ fontSize:9 }} tickFormatter={v => `${v}%`} />
                      <Tooltip content={<ChartTooltip />} />
                      <Legend wrapperStyle={{ fontSize:10 }} iconSize={8} />
                      <Bar dataKey="sssg" name="SSSG(%)" fill={C.accent + 'bb'} stroke={C.accent}
                           radius={[4,4,0,0]} barSize={20} />
                      <Line dataKey="traffic" name="객수(빌수) 성장(%)" stroke={C.pos}
                            strokeWidth={2} dot={{ r:3, fill:'#fff', strokeWidth:2 }} />
                      <Line dataKey="ticket" name="객(빌)단가 성장(%)" stroke={C.warn}
                            strokeWidth={2} dot={{ r:3, fill:'#fff', strokeWidth:2 }} />
                      <Line dataKey="ma3" name="3M 이평" stroke="#999"
                            strokeWidth={1.5} strokeDasharray="5 3" dot={false} connectNulls={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* SSSG 분해: Traffic vs Ticket */}
              <div style={{ ...cardStyle, height: 240 }}>
                <div style={{ marginBottom:8, flexShrink:0 }}>
                  <div style={cardTitleStyle}>🔍 SSSG 분해 (Traffic vs Ticket) <InfoTip text={"[분석 목적]\n매출 성장이 **어디서 왔는지** 원인을 분해하는 차트\nSSG ≈ **객수 증감률** + **객단가 증감률**\n※ 객수가 0인 매장은 빌수(영수증 수)로 대체\n\n[해석 가이드]\n{#4ade80}객수 주도(+){/} → 고객 유입 증가 (마케팅·입지 효과)\n{#fbbf24}객단가 주도(+){/} → 1인당 지출 증가 (가격·메뉴 효과)\n{#4ade80}양쪽 모두(+){/} → 가장 **건강한 성장 구조**\n{#f87171}양쪽 모두(-){/} → **긴급 점검** 필요"} /></div>
                  <div style={cardDescStyle}>매출 성장 = 객수(빌수) 증감 × 객(빌)단가 증감</div>
                </div>
                <div style={{ flex:1, display:'flex', flexDirection:'column', gap:10, justifyContent:'center', padding:'8px 0' }}>
                  <DecomposeBar label="SSSG" value={summary.sssg}
                    maxVal={Math.max(Math.abs(summary.sssg||0), Math.abs(summary.traffic_growth||0), Math.abs(summary.ticket_growth||0)) * 1.3}
                    color={C.accent} />
                  <div style={{ fontSize:10, color:C.t3, textAlign:'center' }}>= 객수(빌수) 성장 + 객(빌)단가 성장</div>
                  <DecomposeBar label="객수(빌수)" value={summary.traffic_growth}
                    maxVal={Math.max(Math.abs(summary.sssg||0), Math.abs(summary.traffic_growth||0), Math.abs(summary.ticket_growth||0)) * 1.3}
                    color={C.pos} />
                  <DecomposeBar label="객(빌)단가(Ticket)" value={summary.ticket_growth}
                    maxVal={Math.max(Math.abs(summary.sssg||0), Math.abs(summary.traffic_growth||0), Math.abs(summary.ticket_growth||0)) * 1.3}
                    color={C.warn} />
                  <div style={{
                    marginTop:6, padding:'8px 10px', background:'#f8f9fb',
                    borderRadius:6, fontSize:10.5, color:C.t2,
                  }}>
                    💡 {summary.ticket_growth != null && summary.traffic_growth != null ? (
                      Math.abs(summary.ticket_growth) > Math.abs(summary.traffic_growth)
                        ? `객(빌)단가(${Math.round(Math.abs(summary.ticket_growth) / (Math.abs(summary.traffic_growth) + Math.abs(summary.ticket_growth)) * 100)}%) 주도 성장`
                        : `객수(빌수) ${Math.round(Math.abs(summary.traffic_growth) / (Math.abs(summary.traffic_growth) + Math.abs(summary.ticket_growth)) * 100)}% 주도 성장`
                    ) : '데이터 없음'}
                    {summary.traffic_growth > 0 && summary.ticket_growth > 0
                      ? ' → 객수(빌수)·객(빌)단가 모두 양(+)이라 건강한 성장 구조' : ''}
                  </div>
                </div>
              </div>
            </div>

            {/* 하단 3컬럼 */}
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:12, minHeight:280 }}>

              {/* 점포별 SSSG 랭킹 */}
              <div style={{ ...cardStyle }}>
                <div style={{ marginBottom:8, flexShrink:0 }}>
                  <div style={cardTitleStyle}>🏆 점포별 SSSG 랭킹 <InfoTip text={"[차트 설명]\n동일점포를 **SSSG 높은 순**으로 정렬한 랭킹표\n\n[보는 법]\n{#4ade80}● 초록 뱃지{/} = **상위 3개** (Best)\n{#f87171}● 빨강 뱃지{/} = **하위 3개** (Worst)\n객수(빌수)↕ = 해당 점포의 **객수 증감률**\n객(빌)단↕ = 해당 점포의 **객단가 증감률**\n\n[활용]\n성장 점포의 {#4ade80}성공 요인{/}을 분석하고\n역성장 점포는 {#f87171}객수·객단가 중 어디가 문제{/}인지 파악"} /></div>
                  <div style={cardDescStyle}>상위/하위 점포 · 전체 {shops.length}개</div>
                </div>
                <div style={{ flex:1, minHeight:0, maxHeight: 30 * 10 + 26, overflow:'auto' }}>
                  <table style={{ width:'100%', borderCollapse:'collapse', fontSize:11 }}>
                    <thead>
                      <tr style={{ position:'sticky', top:0, background:'#fff', zIndex:1 }}>
                        {['#','매장','SSSG','객수(빌수)↕','객(빌)단↕'].map((h, i) => (
                          <th key={i} style={{
                            fontSize:9.5, fontWeight:600, color:C.t3, padding:'5px 6px',
                            textAlign: i >= 2 ? 'right' : 'left',
                            borderBottom: `1.5px solid ${C.border}`,
                          }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {shops.map((s, i) => {
                        const badgeBg = i < 3 ? C.pos : i >= shops.length - 3 ? C.neg : C.t3;
                        return (
                          <tr key={s.shop_id} style={{ cursor:'default' }}
                              onMouseEnter={e => e.currentTarget.style.background = '#f9fafb'}
                              onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                            <td style={{ padding:'5px 6px', borderBottom:'1px solid #f5f6f8' }}>
                              <span style={{
                                display:'inline-block', width:20, height:20, borderRadius:'50%',
                                textAlign:'center', lineHeight:'20px', fontSize:10, fontWeight:700,
                                color:'#fff', background: badgeBg,
                              }}>{i + 1}</span>
                            </td>
                            <td style={{ padding:'5px 6px', fontWeight:600, borderBottom:'1px solid #f5f6f8' }}>
                              {s.shop_nm}
                            </td>
                            <td style={{
                              padding:'5px 6px', textAlign:'right', fontWeight:600,
                              borderBottom:'1px solid #f5f6f8',
                              color: s.sssg >= 0 ? C.pos : C.neg,
                            }}>{fmt(s.sssg)}</td>
                            <td style={{
                              padding:'5px 6px', textAlign:'right', fontSize:10,
                              borderBottom:'1px solid #f5f6f8',
                              color: s.traffic >= 0 ? C.pos : C.neg,
                            }}>{fmt(s.traffic)}</td>
                            <td style={{
                              padding:'5px 6px', textAlign:'right', fontSize:10,
                              borderBottom:'1px solid #f5f6f8',
                              color: s.ticket >= 0 ? C.pos : C.neg,
                            }}>{fmt(s.ticket)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 점포 SSSG 분포 히스토그램 */}
              <div style={{ ...cardStyle }}>
                <div style={{ marginBottom:8, flexShrink:0 }}>
                  <div style={cardTitleStyle}>📊 점포 SSSG 분포 <InfoTip text={"[차트 설명]\n동일점포의 SSSG를 **구간별로 집계**한 히스토그램\nX축 = SSSG 구간(%), Y축 = 해당 구간 점포 수\n\n[보는 법]\n{#4ade80}■ 초록 막대{/} = **성장** (SSSG ≥ 0%)\n{#f87171}■ 빨강 막대{/} = **역성장** (SSSG < 0%)\n\n[해석]\n분포가 {#4ade80}우측(+){/}에 몰릴수록 **전반적 성장세**\n{#f87171}좌측(-){/}에 치우치면 다수 점포 부진\n분포가 넓으면 **점포 간 격차**가 큰 상태"} /></div>
                  <div style={cardDescStyle}>성장/역성장 분포 히스토그램</div>
                </div>
                <div style={{ flex:1, minHeight:0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={histData} margin={{ top:5, right:10, bottom:0, left:-15 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                      <XAxis dataKey="label" tick={{ fontSize:8.5 }}
                             label={{ value:'SSSG(%)', position:'insideBottom', offset:-2, style:{ fontSize:9, fill:C.t3 }}} />
                      <YAxis tick={{ fontSize:9 }}
                             label={{ value:'점포수', angle:-90, position:'insideLeft', offset:20, style:{ fontSize:9, fill:C.t3 }}} />
                      <Tooltip formatter={(v) => [`${v}개`, '점포수']}
                               contentStyle={{ fontSize:11, borderRadius:8, border:`1px solid ${C.border}` }} />
                      <Bar dataKey="count" radius={[4,4,0,0]} barSize={28}>
                        {histData.map((d, i) => (
                          <Cell key={i} fill={d.min < 0 ? '#fca5a5' : '#86efac'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                {/* 성장/역성장 요약 */}
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:6, marginTop:8, flexShrink:0 }}>
                  <div style={{ background:C.posL, borderRadius:8, padding:10, textAlign:'center' }}>
                    <div style={{ fontSize:10, color:C.pos, fontWeight:600 }}>성장 점포</div>
                    <div style={{ fontSize:18, fontWeight:700, color:C.pos }}>
                      {summary.growth_shop_cnt}<span style={{ fontSize:12, color:C.t3 }}>개</span>
                    </div>
                    <div style={{ fontSize:10, color:C.t2 }}>평균 {fmt(summary.growth_shop_avg)}</div>
                  </div>
                  <div style={{ background:C.negL, borderRadius:8, padding:10, textAlign:'center' }}>
                    <div style={{ fontSize:10, color:C.neg, fontWeight:600 }}>역성장 점포</div>
                    <div style={{ fontSize:18, fontWeight:700, color:C.neg }}>
                      {summary.decline_shop_cnt}<span style={{ fontSize:12, color:C.t3 }}>개</span>
                    </div>
                    <div style={{ fontSize:10, color:C.t2 }}>평균 {fmt(summary.decline_shop_avg)}</div>
                  </div>
                </div>
              </div>

              {/* 매출 × 성장률 매트릭스 */}
              <div style={{ ...cardStyle }}>
                <div style={{ marginBottom:8, flexShrink:0 }}>
                  <div style={cardTitleStyle}>🎯 매출 × 성장률 매트릭스 <InfoTip text={"[차트 설명]\nX축 = 점포 **월평균 매출**, Y축 = **SSSG**\n중앙값 기준으로 **4사분면**에 점포를 배치\n\n[4사분면 해석]\n{#4ade80}★ 스타 (우상단){/} = 고매출+성장 → **핵심 점포**, 유지 강화\n{#60a5fa}↗ 신흥 (좌상단){/} = 저매출+성장 → **육성 대상**, 투자 확대\n{#fbbf24}💰 캐시카우 (우하단){/} = 고매출+정체 → **활성화** 필요\n{#f87171}⚠ 주의 (좌하단){/} = 저매출+역성장 → **집중 관리**·원인 분석\n\n[활용] 점포별 **맞춤 전략** 수립의 기초 자료"} /></div>
                  <div style={cardDescStyle}>매출 규모 vs SSSG 2×2 사분면</div>
                </div>
                <div style={{ flex:1, minHeight:0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top:5, right:10, bottom:15, left:0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                      <XAxis type="number" dataKey="monthly_avg" name="월평균 매출"
                             tick={{ fontSize:9 }} tickFormatter={v => fmtAmt(v)}
                             label={{ value:'월평균 매출', position:'insideBottom', offset:-8, style:{ fontSize:9, fill:C.t3 }}} />
                      <YAxis type="number" dataKey="sssg" name="SSSG"
                             tick={{ fontSize:9 }} tickFormatter={v => `${v}%`}
                             label={{ value:'SSSG(%)', angle:-90, position:'insideLeft', offset:10, style:{ fontSize:9, fill:C.t3 }}} />
                      <Tooltip cursor={{ strokeDasharray:'3 3' }}
                               content={({ active, payload }) => {
                                 if (!active || !payload?.length) return null;
                                 const d = payload[0]?.payload;
                                 if (!d) return null;
                                 return (
                                   <div style={{
                                     background:'rgba(255,255,255,.96)', border:`1px solid ${C.border}`,
                                     borderRadius:8, padding:'8px 12px', fontSize:11,
                                     boxShadow:'0 4px 12px rgba(0,0,0,.08)',
                                   }}>
                                     <div style={{ fontWeight:700, marginBottom:4 }}>{d.shop_nm}</div>
                                     <div style={{ color:C.t2 }}>월평균 매출: <b>{fmtAmt(d.monthly_avg)}</b></div>
                                     <div style={{ color: d.sssg >= 0 ? C.pos : C.neg }}>SSSG: <b>{fmt(d.sssg)}</b></div>
                                     <div style={{ color:C.t2, fontSize:10, marginTop:2 }}>객수(빌수): {fmt(d.traffic)} / 객(빌)단가: {fmt(d.ticket)}</div>
                                   </div>
                                 );
                               }} />
                      <ReferenceLine y={0} stroke={C.border} strokeDasharray="4 3" />
                      <ReferenceLine x={matrixMid.x} stroke={C.border} strokeDasharray="4 3" />
                      <Scatter data={shops} fill={C.accent}>
                        {shops.map((s, i) => (
                          <Cell key={i} fill={quadrantColor(s)} />
                        ))}
                      </Scatter>
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
                <div style={{
                  display:'grid', gridTemplateColumns:'1fr 1fr', gap:4,
                  marginTop:6, flexShrink:0, fontSize:9.5,
                }}>
                  <div style={{ background:C.accentL, borderRadius:4, padding:'4px 8px', textAlign:'center' }}>
                    <b>스타</b> 고매출+성장 ({quadrantCounts.star}개)
                  </div>
                  <div style={{ background:C.warnL, borderRadius:4, padding:'4px 8px', textAlign:'center' }}>
                    <b>신흥</b> 저매출+성장 ({quadrantCounts.rising}개)
                  </div>
                  <div style={{ background:'#e5e7eb', borderRadius:4, padding:'4px 8px', textAlign:'center' }}>
                    <b>캐시카우</b> 고매출+정체 ({quadrantCounts.cash}개)
                  </div>
                  <div style={{ background:C.negL, borderRadius:4, padding:'4px 8px', textAlign:'center' }}>
                    <b>주의</b> 저매출+역성장 ({quadrantCounts.caution}개)
                  </div>
                </div>
              </div>

            </div>
          </>
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SssgAnalysis;
