import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell,
} from 'recharts';
import { apiFetchRaw } from './fetchUtils';
import BriefCard from './BriefCard';

/**
 * DashboardHQMobile – 본사/브랜드/지사 권한 모바일 대시보드
 * API: GET /api/dashboard/hq/summary, /api/dashboard/hq/charts
 *
 * 프로그레시브 로딩:
 *   Phase 1: summary → KPI 카드 즉시 표시
 *   Phase 2: charts  → 차트 로딩 완료 시 표시
 */

import { numFmt, shortAmt, BRAND, COLORS } from './mobileUtils';

// 결제수단 비중 파이 색상 (매장 대시보드 결제수단 파이와 동일 구성)
const PAY_COLOR = { '현금':'#00c896', '카드':'#2563eb', '상품권':'#f59e0b', '간편결제':'#8b5cf6', '온라인':'#06b6d4' };

/* ── 리치 텍스트 파서 ── */
const parseInline = (text) => {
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

const parseRichText = (text) => {
  if (!text) return null;
  const lines = text.split('\n');
  return lines.map((line, li) => {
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

/* ── InfoTip (모바일 터치 지원) ── */
const InfoTip = ({ text, light = false }) => {
  const [show, setShow] = useState(false);
  const [pos, setPos]   = useState({ top:0, left:0, below:false });
  const ref = useRef(null);
  const open = () => {
    if (ref.current) {
      const r = ref.current.getBoundingClientRect();
      const centerX = r.left + r.width / 2;
      const fitsAbove = r.top > 96;
      setPos({
        top: fitsAbove ? r.top - 8 : r.bottom + 8,
        left: Math.min(Math.max(centerX, 130), window.innerWidth - 130),
        below: !fitsAbove,
      });
    }
    setShow(true);
  };
  const close = () => setShow(false);
  return (
    <span ref={ref} style={{ display:'inline-flex', alignItems:'center', marginLeft:4 }}
      onMouseEnter={open} onMouseLeave={close}
      onTouchStart={e => { e.stopPropagation(); show ? close() : open(); }}>
      <span style={{
        width:14, height:14, borderRadius:'50%',
        background: light ? 'rgba(255,255,255,0.3)' : '#e5e7eb',
        display:'inline-flex', alignItems:'center', justifyContent:'center',
        fontSize:9, fontWeight:700, color: light ? '#fff' : '#6b7280',
        cursor:'help', lineHeight:1,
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

/* ── 증감 뱃지 ── */
const DeltaBadge = ({ curr, prev, light = false, suffix = '' }) => {
  const c = Number(curr)||0, p = Number(prev)||0;
  if (p === 0) return <span style={light ? s.deltaNeutralLight : s.deltaNeutral}>-</span>;
  const pct = ((c-p)/p*100).toFixed(1);
  const up = c >= p;
  const color = light
    ? (up ? 'rgba(255,255,255,0.9)' : 'rgba(255,220,220,0.9)')
    : (up ? '#ef4444' : '#2563eb');
  return <span style={{ color, fontWeight:600, fontSize:11 }}>{up ? '▲' : '▼'} {Math.abs(pct)}%{suffix}</span>;
};

/* ── 커스텀 툴팁 ── */
const CTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={s.tooltip}>
      <div style={s.tooltipLabel}>{label}</div>
      {payload.map((p,i) => (
        <div key={i} style={{ color:p.color, fontSize:12 }}>
          {p.name}: {numFmt(Math.round(p.value))}
        </div>
      ))}
    </div>
  );
};

/* ── 스켈레톤 컴포넌트 (로딩 중 placeholder) ── */
const SkeletonBox = ({ width, height, borderRadius = 6, style = {} }) => (
  <div style={{
    width, height, borderRadius,
    background: 'linear-gradient(90deg, #e5e7eb 25%, #f3f4f6 50%, #e5e7eb 75%)',
    backgroundSize: '200% 100%',
    animation: 'shimmer 1.5s infinite',
    ...style,
  }} />
);

const SkeletonKpiCard = ({ accent = false }) => (
  <div style={{ ...s.card, ...(accent ? { background: 'linear-gradient(135deg,#b0e8d8 0%,#a0d8c8 100%)' } : {}), padding: '12px 14px' }}>
    <SkeletonBox width={60} height={10} style={{ marginBottom: 8, opacity: accent ? 0.5 : 1 }} />
    <SkeletonBox width="70%" height={22} style={{ marginBottom: 8, opacity: accent ? 0.5 : 1 }} />
    <SkeletonBox width={80} height={10} style={{ opacity: accent ? 0.5 : 1 }} />
  </div>
);

const SkeletonChart = ({ height = 160 }) => (
  <div style={s.chartCard}>
    <SkeletonBox width={140} height={14} style={{ marginBottom: 12 }} />
    <SkeletonBox width="100%" height={height} borderRadius={8} />
  </div>
);

/* ── KPI 카드 ── */
const KpiCard = ({ label, value, unit, badge, accent=false, tooltip }) => (
  <div style={{ ...s.card, ...(accent ? s.cardAccent : {}), overflow:'visible' }}>
    <div style={{ ...s.cardLabel, ...(accent ? { color:'rgba(255,255,255,0.8)' } : {}) }}>
      {label}{tooltip && <InfoTip text={tooltip} light={accent} />}
    </div>
    <div style={{ ...s.cardValue, ...(accent ? { color:'#fff' } : {}) }}>
      {value}<small style={{ ...s.cardUnit, ...(accent ? { color:'rgba(255,255,255,0.7)' } : {}) }}>{unit}</small>
    </div>
    <div style={s.cardBadge}>{badge}</div>
  </div>
);

/* ── 차트 섹션 ── */
const ChartSection = ({ title, tooltip, children }) => (
  <div style={s.chartCard}>
    <div style={s.chartTitle}>{title}{tooltip && <InfoTip text={tooltip} />}</div>
    {children}
  </div>
);

/* ════════════════════════════════════════════
   메인 컴포넌트
════════════════════════════════════════════ */
const DashboardHQMobile = ({ user, onMenuOpen, onOpenBrief }) => {
  const [summary, setSummary]         = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [charts, setCharts]           = useState(null);
  const [chartsLoading, setChartsLoading]   = useState(true);
  const [bsnDt, setBsnDt] = useState(() => {
    const d = new Date(); d.setDate(d.getDate()-1);
    return d.toISOString().slice(0,10);
  });
  const [showDatePicker, setShowDatePicker] = useState(false);
  const searchCtrlRef = useRef(null);

  useEffect(() => {
    return () => { searchCtrlRef.current?.abort(); };
  }, []);

  const fetchDashboard = useCallback(async () => {
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    setSummaryLoading(true); setChartsLoading(true);
    setSummary(null); setCharts(null);

    const opts = { signal: ctrl.signal };
    const sumP = apiFetchRaw('/api/dashboard/hq/summary', { bsn_dt: bsnDt }, opts).catch(e => { if (e.name !== 'AbortError') throw e; return null; });
    const chtP = apiFetchRaw('/api/dashboard/hq/charts', { bsn_dt: bsnDt }, opts).catch(e => { if (e.name !== 'AbortError') throw e; return null; });

    try { const data = await sumP; if (data) setSummary(data); } catch {}
    finally { setSummaryLoading(false); }
    try { const data = await chtP; if (data) setCharts(data); } catch {}
    finally { setChartsLoading(false); }
  }, [bsnDt]);

  useEffect(() => { fetchDashboard(); }, [fetchDashboard]);

  /* 로딩 */
  if (summaryLoading && !summary) return (
    <div style={s.root}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} @keyframes shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}`}</style>
      {/* 헤더 */}
      <div style={s.header}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          {onMenuOpen && <div style={{ ...s.hamburgerBtn, background:'#f3f4f6' }} />}
          <div>
            <div style={s.headerTitle}>{user?.s_nm || user?.ccu_nm || '본사'}</div>
            <div style={s.headerSub}>전체 매출 대시보드</div>
          </div>
        </div>
        <div style={s.headerRight}>
          <SkeletonBox width={70} height={30} borderRadius={8} />
        </div>
      </div>
      {/* 스켈레톤 본문 */}
      <div style={s.scrollArea}>
        <BriefCard user={user} onOpen={onOpenBrief} />  {/* AI 매출 브리핑 (맨 위) */}
        <div style={s.kpiGrid}>
          <SkeletonKpiCard accent /><SkeletonKpiCard />
          <SkeletonKpiCard /><SkeletonKpiCard />
        </div>
        <SkeletonChart height={320} />
        <SkeletonChart height={160} />
        <SkeletonChart height={140} />
        <SkeletonChart height={200} />
      </div>
    </div>
  );

  if (!summary?.summary) return (
    <div style={s.root}>
      <div style={{ padding:'12px 12px 0' }}><BriefCard user={user} onOpen={onOpenBrief} /></div>
      <div style={s.emptyWrap}>📭 매출 데이터가 없습니다.</div>
    </div>
  );

  /* 데이터 가공 */
  const sv = summary.summary;
  const todayAmt   = Number(sv.today_amt)||0;
  const yestAmt    = Number(sv.yest_amt)||0;
  const monthAmt   = Number(sv.month_amt)||0;
  const prevMonAmt = Number(sv.prev_mon_amt)||0;
  const prevYrAmt  = Number(sv.prev_yr_amt)||0;
  const activeShops = Number(sv.active_shops)||0;
  const displayDate = bsnDt.slice(5).replace('-','/');

  const shopRank = (charts?.shop_rank || []).map(r => ({
    name: r.shop_nm || r.shop_id, amt: Number(r.amt)||0,
  }));
  const monthly = (charts?.monthly || []).map(r => ({
    ym: r.ym || '', amt: Number(r.amt)||0,
  }));
  /* 비교 파이 패널 – 백엔드가 mode(brand/branch/payment)와 rows를 함께 반환.
     지사 미사용 브랜드는 mode='payment'로 결제수단 비중을 대신 표시. */
  const cmpRaw = charts?.branch;
  const cmpMode = Array.isArray(cmpRaw)
    ? (user?.s_id ? 'branch' : 'brand')            // 하위호환: 과거 배열 응답
    : (cmpRaw?.mode || (user?.s_id ? 'branch' : 'brand'));
  const cmpRows = Array.isArray(cmpRaw) ? cmpRaw : (cmpRaw?.rows || []);
  const branch = cmpRows.map((r, i) => (
    cmpMode === 'payment'
      ? { name: r.name, amt: Number(r.amt)||0, color: PAY_COLOR[r.name] || COLORS[i%COLORS.length] }
      : { name: r.b_nm || r.b_id || '미지정', amt: Number(r.amt)||0, color: COLORS[i%COLORS.length] }
  ));
  const branchTotal = branch.reduce((a,b) => a+b.amt, 0);

  const topUp   = (charts?.delta?.top_up || []).filter(r => (Number(r.today_amt)||0)>0 && (Number(r.yest_amt)||0)>0 && (Number(r.delta_pct)||0)>0);
  const topDown = (charts?.delta?.top_down || []).filter(r => (Number(r.yest_amt)||0)>0 && (Number(r.delta_pct)||0)<0);

  return (
    <div style={s.root}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} @keyframes shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}`}</style>

      {/* ── 헤더 ── */}
      <div style={s.header}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          {onMenuOpen && (
            <button style={s.hamburgerBtn} onClick={onMenuOpen}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
          )}
          <div>
            <div style={s.headerTitle}>{user?.s_nm || user?.ccu_nm || '본사'}</div>
            <div style={s.headerSub}>전체 매출 대시보드</div>
          </div>
        </div>
        <div style={s.headerRight}>
          <div style={s.dateBtn} onClick={() => setShowDatePicker(v=>!v)}>📅 {displayDate}</div>
          <button style={s.refreshBtn} onClick={fetchDashboard}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <polyline points="1 4 1 10 7 10"/>
              <path d="M3.51 15a9 9 0 105.16-10.49L1 10"/>
            </svg>
          </button>
        </div>
      </div>

      {showDatePicker && (
        <div style={s.datePickerWrap}>
          <input type="date" value={bsnDt} style={s.dateInput}
            onChange={e => { setBsnDt(e.target.value); setShowDatePicker(false); }} />
        </div>
      )}

      {/* ── 스크롤 영역 ── */}
      <div style={s.scrollArea}>
        <BriefCard user={user} onOpen={onOpenBrief} />  {/* AI 매출 브리핑 (맨 위) */}

        {/* KPI 카드 */}
        <div style={s.kpiGrid}>
          <KpiCard
            label="금일 전체 매출" value={shortAmt(todayAmt)} unit="" accent
            tooltip={"[산출식]\n**금일 전체 매출** = 전 매장 마감매출 합계\n매장별 마감 데이터 기준\n\n[해석 방법]\n{#4ade80}금액 증가{/} → 전일 대비 매출 성장\n{#f87171}금액 감소{/} → 전일 대비 매출 하락"}
            badge={<DeltaBadge curr={todayAmt} prev={yestAmt} light suffix=" 전일대비" />}
          />
          <KpiCard
            label="금월 누적" value={shortAmt(monthAmt)} unit=""
            tooltip={"[산출식]\n**금월 누적** = 이번 달 1일~기준일 마감매출 합계\n\n[해석 방법]\n전월 동기간 대비 {#4ade80}증가{/} 시 성장세\n{#f87171}감소{/} 시 매출 둔화 점검 필요"}
            badge={<DeltaBadge curr={monthAmt} prev={prevMonAmt} suffix=" 전월대비" />}
          />
          <KpiCard
            label="전년 동월" value={shortAmt(prevYrAmt)} unit=""
            tooltip={"[산출식]\n**전년 동월** = 전년도 같은 달 전체 매출 합계\n\n[해석 방법]\n금월 누적과 비교하여 {#4ade80}YoY 성장률{/} 판단\n{#f87171}하회 시{/} 전년 대비 매출 역성장"}
            badge={<DeltaBadge curr={monthAmt} prev={prevYrAmt} suffix=" 전년대비" />}
          />
          <KpiCard
            label="운영 매장" value={numFmt(activeShops)} unit="개"
            tooltip={"[산출식]\n**운영 매장** = 금일 매출 발생 매장 수\n마감 데이터 기준 집계\n\n[해석 방법]\n전체 매장 대비 {#4ade80}운영 비율{/} 확인\n{#f87171}미운영 매장{/} → 휴무·폐점 여부 점검"}
            badge={<span style={s.deltaNeutral}>금일 기준</span>}
          />
        </div>

        {/* 매장 순위 TOP 10 */}
        <ChartSection title="🏆 매장 매출 TOP 10"
          tooltip={"[데이터 기준]\n**금일 마감매출** 기준 상위 10개 매장\n매출액 내림차순 정렬\n\n[해석 방법]\n{#4ade80}상위 매장{/} 매출 집중도 파악\n매장간 편차가 클수록 {#f87171}매출 편중{/} 주의"}>
          {chartsLoading ? <div style={s.chartLoading}><div style={s.spinner} /></div> :
            shopRank.length === 0 ? <div style={s.chartEmpty}>데이터 없음</div> : (
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={shopRank.slice(0,10)} layout="vertical"
                margin={{top:4,right:16,left:4,bottom:0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                <XAxis type="number" tick={{fontSize:9}} tickFormatter={shortAmt}/>
                <YAxis type="category" dataKey="name" width={80} tick={{fontSize:9}}/>
                <Tooltip content={<CTooltip/>}/>
                <Bar dataKey="amt" name="매출" radius={[0,4,4,0]}>
                  {shopRank.slice(0,10).map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartSection>

        {/* 최근 6개월 추이 */}
        <ChartSection title="📈 최근 6개월 추이"
          tooltip={"[데이터 기준]\n**최근 6개월** 월별 전체 매출 합계\n\n[해석 방법]\n{#4ade80}우상향 추세{/} → 매출 성장 지속\n{#f87171}하락 전환{/} → 원인 분석 필요\n계절성·프로모션 영향 고려"}>
          {chartsLoading ? <div style={s.chartLoading}><div style={s.spinner} /></div> :
            monthly.length === 0 ? <div style={s.chartEmpty}>데이터 없음</div> : (
            <ResponsiveContainer width="100%" height={160}>
              <LineChart data={monthly} margin={{top:4,right:8,left:-10,bottom:0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
                <XAxis dataKey="ym" tick={{fontSize:10}}/>
                <YAxis tick={{fontSize:9}} tickFormatter={shortAmt} width={38}/>
                <Tooltip content={<CTooltip/>}/>
                <Line type="monotone" dataKey="amt" name="매출"
                  stroke={BRAND} strokeWidth={2.5} dot={{r:4,fill:BRAND}}/>
              </LineChart>
            </ResponsiveContainer>
          )}
        </ChartSection>

        {/* 지사/브랜드별 비중 (지사 미사용 브랜드는 결제수단 비중) */}
        <ChartSection
          title={cmpMode === 'payment' ? '💳 결제수단 비중' : cmpMode === 'brand' ? '🏢 브랜드별 매출 비중' : '🏢 지사별 매출 비중'}
          tooltip={cmpMode === 'payment'
            ? "[데이터 기준]\n**결제수단별** 금일 매출 비중 (파이차트)\n현금·카드·상품권·간편결제·온라인\n\n[해석 방법]\n{#60a5fa}카드 비중{/}이 높으면 수수료 부담 점검\n{#f87171}현금 비중 급변{/} 시 결제 이상 확인"
            : cmpMode === 'brand'
              ? "[데이터 기준]\n**브랜드별** 금일 매출 비중 (파이차트)\n\n[해석 방법]\n{#4ade80}비중 상위{/} 브랜드 = 핵심 매출원\n{#f87171}비중 급변{/} 시 특이사항 점검"
              : "[데이터 기준]\n**지사별** 금일 매출 비중 (파이차트)\n\n[해석 방법]\n{#4ade80}비중 상위{/} 지사 = 핵심 매출 거점\n{#f87171}비중 급변{/} 시 특이사항 점검"}>
          {chartsLoading ? <div style={s.chartLoading}><div style={s.spinner} /></div> :
            branch.length === 0 ? <div style={s.chartEmpty}>데이터 없음</div> : (
            <div style={s.payWrap}>
              <div style={{width:140,flexShrink:0}}>
                <ResponsiveContainer width="100%" height={140}>
                  <PieChart>
                    <Pie data={branch} dataKey="amt" nameKey="name"
                      cx="50%" cy="50%" innerRadius={35} outerRadius={58}>
                      {branch.map((d,i) => <Cell key={i} fill={d.color || COLORS[i%COLORS.length]}/>)}
                    </Pie>
                    <Tooltip formatter={v=>numFmt(v)}/>
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div style={s.payLegend}>
                {branch.filter(d => d.amt > 0).map((d,i) => (
                  <div key={i} style={s.payItem}>
                    <span style={{...s.payDot, background:d.color || COLORS[i%COLORS.length]}}/>
                    <span style={s.payName}>{d.name}</span>
                    <div style={s.payRight}>
                      <span style={s.payAmt}>{shortAmt(d.amt)}</span>
                      <span style={s.payPct}>
                        {branchTotal > 0 ? (d.amt/branchTotal*100).toFixed(0)+'%' : ''}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ChartSection>

        {/* 전일대비 변동 */}
        <ChartSection title="📊 전일대비 매출 변동"
          tooltip={"[데이터 기준]\n**전일 대비** 매출 변동 상위 5개 매장\n상승·하락 각각 표시\n\n[해석 방법]\n{#4ade80}▲ 상승{/} → 프로모션·이벤트 효과 확인\n{#f87171}▼ 하락{/} → 운영 이슈·외부 요인 점검"}>
          {chartsLoading ? <div style={s.chartLoading}><div style={s.spinner} /></div> : (
            <div>
              {/* 상승 */}
              <div style={s.deltaTitle}>
                <span style={{ color:'#ef4444', fontWeight:700 }}>▲ 상승</span>
              </div>
              {topUp.length === 0 ? <div style={s.chartEmpty}>데이터 없음</div> :
                topUp.slice(0,5).map((r,i) => (
                  <div key={i} style={s.deltaRow}>
                    <span style={s.deltaName}>{r.shop_nm}</span>
                    <span style={s.deltaAmt}>{shortAmt(r.today_amt)}</span>
                    <span style={{ ...s.deltaPct, color:'#ef4444' }}>
                      +{(Number(r.delta_pct)||0).toFixed(1)}%
                    </span>
                  </div>
                ))
              }
              {/* 하락 */}
              <div style={{ ...s.deltaTitle, marginTop:12 }}>
                <span style={{ color:'#2563eb', fontWeight:700 }}>▼ 하락</span>
              </div>
              {topDown.length === 0 ? <div style={s.chartEmpty}>데이터 없음</div> :
                topDown.slice(0,5).map((r,i) => (
                  <div key={i} style={s.deltaRow}>
                    <span style={s.deltaName}>{r.shop_nm}</span>
                    <span style={s.deltaAmt}>{shortAmt(r.today_amt)}</span>
                    <span style={{ ...s.deltaPct, color:'#2563eb' }}>
                      {(Number(r.delta_pct)||0).toFixed(1)}%
                    </span>
                  </div>
                ))
              }
            </div>
          )}
        </ChartSection>

        <div style={{height:'calc(16px + env(safe-area-inset-bottom))'}}/>
      </div>
    </div>
  );
};

export default DashboardHQMobile;

/* ════════════════════════════════════════════
   스타일
════════════════════════════════════════════ */
const s = {
  root: {
    display:'flex', flexDirection:'column', height:'100%',
    background:'#f4f6f9',
    fontFamily:"'Pretendard','Apple SD Gothic Neo',sans-serif",
    overflowX:'hidden',
  },
  header: {
    display:'flex', alignItems:'center', justifyContent:'space-between',
    padding:'14px 16px 12px', background:'#fff',
    paddingTop:'calc(14px + env(safe-area-inset-top))',   // iOS 노치/상태바 겹침 방지
    borderBottom:'1px solid #e5e7eb', flexShrink:0,
  },
  headerTitle: { fontSize:17, fontWeight:700, color:'#111827', lineHeight:1.2 },
  headerSub: { fontSize:11, color:'#9ca3af', marginTop:2 },
  headerRight: { display:'flex', alignItems:'center', gap:8 },
  hamburgerBtn: {
    width:34, height:34, borderRadius:8,
    background:'#f3f4f6', border:'none',
    display:'flex', alignItems:'center', justifyContent:'center',
    cursor:'pointer', color:'#4b5563', padding:0,
  },
  dateBtn: {
    background:'#f0fdf9', color:'#059669',
    border:'1px solid #a7f3d0', borderRadius:8,
    padding:'6px 10px', fontSize:13, fontWeight:600,
    cursor:'pointer', userSelect:'none',
  },
  datePickerWrap: {
    background:'#fff', padding:'10px 16px',
    borderBottom:'1px solid #e5e7eb', flexShrink:0,
  },
  dateInput: {
    width:'100%', padding:'8px 12px',
    border:'1px solid #d1d5db', borderRadius:8,
    fontSize:14, color:'#111827', boxSizing:'border-box',
  },
  refreshBtn: {
    width:34, height:34, borderRadius:8,
    background:'#f3f4f6', border:'none',
    display:'flex', alignItems:'center', justifyContent:'center',
    cursor:'pointer', color:'#4b5563', padding:0,
  },
  scrollArea: {
    flex:1, overflowY:'auto', padding:'12px 12px 0',
    WebkitOverflowScrolling:'touch',
  },
  kpiGrid: {
    display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:10,
  },
  card: {
    background:'#fff', borderRadius:12, padding:'12px 14px',
    boxShadow:'0 1px 3px rgba(0,0,0,.07)',
  },
  cardAccent: {
    background:'linear-gradient(135deg,#00a87e 0%,#007a5e 100%)',
  },
  cardLabel: { fontSize:10, color:'#9ca3af', fontWeight:500, marginBottom:4, display:'flex', alignItems:'center' },
  cardValue: { fontSize:22, fontWeight:800, color:'#111827', lineHeight:1.1 },
  cardUnit: { fontSize:11, fontWeight:400, marginLeft:2, color:'#6b7280' },
  cardBadge: { marginTop:4, fontSize:11 },
  deltaNeutral: { color:'#9ca3af', fontSize:11 },
  deltaNeutralLight: { color:'rgba(255,255,255,0.6)', fontSize:11 },
  chartCard: {
    background:'#fff', borderRadius:12, padding:'14px 12px 12px',
    marginBottom:10, boxShadow:'0 1px 3px rgba(0,0,0,.07)',
  },
  chartTitle: { fontSize:13, fontWeight:700, color:'#111827', marginBottom:10, display:'flex', alignItems:'center' },
  chartLoading: { display:'flex', alignItems:'center', justifyContent:'center', padding:'40px 0' },
  chartEmpty: { textAlign:'center', color:'#9ca3af', fontSize:12, padding:'20px 0' },
  payWrap: { display:'flex', alignItems:'center', gap:8 },
  payLegend: { flex:1, display:'flex', flexDirection:'column', gap:6 },
  payItem: { display:'flex', alignItems:'center', gap:6 },
  payDot: { width:8, height:8, borderRadius:'50%', flexShrink:0 },
  payName: { fontSize:11, color:'#4b5563', flex:1 },
  payRight: { display:'flex', flexDirection:'column', alignItems:'flex-end' },
  payAmt: { fontSize:11, fontWeight:600, color:'#111827' },
  payPct: { fontSize:10, color:'#9ca3af' },
  deltaTitle: { fontSize:12, marginBottom:6 },
  deltaRow: {
    display:'flex', alignItems:'center', padding:'6px 0',
    borderBottom:'1px solid #f3f4f6',
  },
  deltaName: { flex:1, fontSize:12, color:'#111827', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' },
  deltaAmt: { fontSize:12, fontWeight:600, color:'#111827', marginRight:8 },
  deltaPct: { fontSize:11, fontWeight:600, width:55, textAlign:'right' },
  tooltip: {
    background:'#1f2937', color:'#f9fafb',
    padding:'8px 12px', borderRadius:8, fontSize:11,
    boxShadow:'0 4px 12px rgba(0,0,0,.3)',
  },
  tooltipLabel: { color:'#9ca3af', marginBottom:4, fontSize:10 },
  loadingWrap: {
    flex:1, display:'flex', flexDirection:'column',
    alignItems:'center', justifyContent:'center', gap:12,
  },
  spinner: {
    width:32, height:32, borderRadius:'50%',
    border:'3px solid #e5e7eb', borderTopColor:BRAND,
    animation:'spin 0.8s linear infinite',
  },
  emptyWrap: {
    flex:1, display:'flex', alignItems:'center', justifyContent:'center',
    color:'#9ca3af', fontSize:14,
  },
};
