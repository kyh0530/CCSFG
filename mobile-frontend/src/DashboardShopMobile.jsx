import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell,
} from 'recharts';
import { numFmt, shortAmt, BRAND, COLORS, today } from './mobileUtils';
import { useAbort } from './fetchUtils';
import BriefCard from './BriefCard';

/**
 * DashboardShopMobile – 매장 권한 모바일 대시보드
 * - 마감매출 카드 텍스트 가시성 개선
 * - InfoTip 툴팁 추가 (KPI 카드 + 차트 타이틀 전체)
 * - 모바일 터치 지원 (onTouchStart)
 */

const PAY_COLORS = {
  cash:'#00c896', card:'#2563eb', vcr:'#f59e0b', pnt:'#8b5cf6', oln:'#06b6d4',
};

/* ════════════════════════════════════════════
   리치텍스트 파서 (InfoTip 툴팁용)
════════════════════════════════════════════ */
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

/* ════════════════════════════════════════════
   InfoTip – 지침 준수 (position:fixed + touch)
════════════════════════════════════════════ */
const InfoTip = ({ text, light = false }) => {
  const [show, setShow] = useState(false);
  const [pos,  setPos]  = useState({ top:0, left:0, below:false });
  const ref = useRef(null);

  const open = () => {
    if (ref.current) {
      const r = ref.current.getBoundingClientRect();
      const centerX = r.left + r.width / 2;
      const fitsAbove = r.top > 96;
      setPos({
        top:  fitsAbove ? r.top - 8 : r.bottom + 8,
        left: Math.min(Math.max(centerX, 130), window.innerWidth - 130),
        below: !fitsAbove,
      });
    }
    setShow(true);
  };
  const close = () => setShow(false);

  return (
    <span ref={ref}
      style={{ display:'inline-flex', alignItems:'center', marginLeft:4 }}
      onMouseEnter={open} onMouseLeave={close}
      onTouchStart={e => { e.stopPropagation(); show ? close() : open(); }}>
      <span style={{
        width:14, height:14, borderRadius:'50%',
        background: light ? 'rgba(255,255,255,0.3)' : '#e5e7eb',
        display:'inline-flex', alignItems:'center', justifyContent:'center',
        fontSize:9, fontWeight:700,
        color: light ? '#fff' : '#6b7280',
        cursor:'help', lineHeight:1,
      }}>?</span>
      {show && (
        <div style={{
          position:'fixed', top:pos.top, left:pos.left,
          transform: pos.below ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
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
            width:0, height:0,
            borderLeft:'5px solid transparent',
            borderRight:'5px solid transparent',
          }}/>
        </div>
      )}
    </span>
  );
};

/* ─── 증감 뱃지 ─── */
const DeltaBadge = ({ curr, prev, light = false, label = '전일대비' }) => {
  const c = Number(curr)||0, p = Number(prev)||0;
  if (p === 0) return <span style={light ? s.deltaNeutralLight : s.deltaNeutral}>-</span>;
  const pct = ((c-p)/p*100).toFixed(1);
  const up  = c >= p;
  const color = light
    ? (up ? 'rgba(255,255,255,0.9)' : 'rgba(255,220,220,0.9)')
    : (up ? '#ef4444' : '#2563eb');
  return (
    <span style={{ color, fontWeight:600, fontSize:11 }}>
      {up ? '▲' : '▼'} {Math.abs(pct)}% {label}
    </span>
  );
};

/* ─── 커스텀 툴팁 ─── */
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

/* ─── 스켈레톤 컴포넌트 (로딩 중 placeholder) ─── */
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

/* ─── KPI 카드 ─── */
const KpiCard = ({ label, value, unit, badge, accent=false, tooltip }) => (
  <div style={{
    ...s.card,
    ...(accent ? s.cardAccent : {}),
    overflow:'visible',   /* InfoTip 지침: overflow:visible 필수 */
  }}>
    <div style={{ ...s.cardLabel, ...(accent ? { color:'rgba(255,255,255,0.8)' } : {}) }}>
      {label}
      {tooltip && <InfoTip text={tooltip} light={accent} />}
    </div>
    <div style={{ ...s.cardValue, ...(accent ? { color:'#fff' } : {}) }}>
      {value}<small style={{ ...s.cardUnit, ...(accent ? { color:'rgba(255,255,255,0.7)' } : {}) }}>{unit}</small>
    </div>
    <div style={s.cardBadge}>{badge}</div>
  </div>
);

/* ─── 차트 섹션 ─── */
const ChartSection = ({ title, tooltip, children }) => (
  <div style={s.chartCard}>
    <div style={s.chartTitle}>
      {title}
      {tooltip && <InfoTip text={tooltip} />}
    </div>
    {children}
  </div>
);

/* ════════════════════════════════════════════
   메인 컴포넌트
════════════════════════════════════════════ */
const DashboardShopMobile = ({ user, onMenuOpen, onOpenBrief }) => {
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [bsnDt,   setBsnDt]   = useState(() => today());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [fetchedAt, setFetchedAt] = useState(null);
  const isLiveToday = bsnDt === today();
  const { apiFetch } = useAbort();

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiFetch('/api/dashboard/shop', { bsn_dt: bsnDt, live: bsnDt === today() ? 1 : 0 });
      setData(result);
      setFetchedAt(new Date());
    } catch { setData(null); }
    finally  { setLoading(false); }
  }, [bsnDt, apiFetch]);

  useEffect(() => { fetchDashboard(); }, [fetchDashboard]);

  if (loading) return (
    <div style={s.root}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}} @keyframes shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}`}</style>
      {/* 헤더 */}
      <div style={s.header}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          {onMenuOpen && <div style={{ ...s.hamburgerBtn, background:'#f3f4f6' }} />}
          <div>
            <div style={s.headerShopName}>{user?.ccu_nm || user?.shop_nm || '매장'}</div>
            <div style={s.headerSub}>{isLiveToday ? '실시간 매출 대시보드' : '매출 대시보드'}</div>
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
        <SkeletonChart height={180} />
        <SkeletonChart height={160} />
        <SkeletonChart height={200} />
      </div>
    </div>
  );

  if (!data?.summary) return (
    <div style={s.root}>
      <div style={{ padding:'12px 12px 0' }}><BriefCard user={user} onOpen={onOpenBrief} /></div>
      <div style={s.emptyWrap}>📭 매출 데이터가 없습니다.</div>
    </div>
  );

  /* ── 데이터 가공 ── */
  const sv        = data.summary;
  const todayAmt  = Number(sv.today_amt)||0;
  const yestAmt   = Number(sv.yest_amt) ||0;
  const todayCnt  = Number(sv.today_cnt)||0;
  const yestCnt   = Number(sv.yest_cnt) ||0;
  const avgPrice  = todayCnt>0 ? Math.round(todayAmt/todayCnt) : 0;
  const yestAvg   = yestCnt >0 ? Math.round(yestAmt /yestCnt)  : 0;
  const totalQty  = Number(sv.today_qty)||0;
  const aiv       = totalQty>0 ? Math.round(todayAmt/totalQty) : 0;
  const ipt       = todayCnt>0 ? (totalQty/todayCnt).toFixed(1) : '0.0';

  const hourly = (data.hourly||[]).map(r=>({
    tm:  `${String(r.tm_id).padStart(2,'0')}시`,
    amt: Number(r.sbt_real_amt)||0,
  }));
  const weekly = (data.weekly||[]).map(r=>{
    const dt = r.bsn_dt ? String(r.bsn_dt).slice(0,10) : '';
    return { dt: dt.length>=7 ? dt.slice(5) : dt, amt:Number(r.amt)||0 };
  });
  const topProducts = (data.top_products||[]).slice(0,5).map(r=>({
    name: r.gd_nm||'미등록', amt:Number(r.amt)||0,
  }));
  const payData = [
    { name:'현금',  value:Number(sv.today_cash)||0, color:PAY_COLORS.cash },
    { name:'카드',  value:Number(sv.today_card)||0, color:PAY_COLORS.card },
    { name:'상품권',value:Number(sv.today_vcr) ||0, color:PAY_COLORS.vcr  },
    { name:'간편결제',value:Number(sv.today_pnt) ||0, color:PAY_COLORS.pnt  },
    { name:'온라인',value:Number(sv.today_oln) ||0, color:PAY_COLORS.oln  },
  ].filter(d=>d.value>0);
  const payTotal = payData.reduce((a,d)=>a+d.value,0);

  const displayDate = bsnDt.slice(5).replace('-','/');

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
            <div style={s.headerShopName}>{user?.ccu_nm || user?.shop_nm || '매장'}</div>
            <div style={s.headerSub}>{isLiveToday ? '실시간 매출 대시보드' : '매출 대시보드'}</div>
          </div>
        </div>
        <div style={s.headerRight}>
          <div style={s.dateBtn} onClick={()=>setShowDatePicker(v=>!v)}>
            📅 {displayDate}
          </div>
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
            onChange={e=>{ setBsnDt(e.target.value); setShowDatePicker(false); }}/>
        </div>
      )}

      {/* ── 스크롤 영역 ── */}
      <div style={s.scrollArea}>
        <BriefCard user={user} onOpen={onOpenBrief} />  {/* AI 매출 브리핑 (맨 위) */}

        {/* ── KPI 카드 2×2 ── */}
        <div style={s.kpiGrid}>
          <KpiCard
            label={isLiveToday ? '실시간 매출' : '마감 매출'} value={numFmt(todayAmt)} unit="원" accent
            tooltip={isLiveToday
              ? "[산출식]\n오늘 **현재까지 누적된 실시간 매출**\n마감 전 집계이므로 최종 금액과 다를 수 있음\n전일 같은 시각까지의 누적 매출과 비교\n\n[활용 방법]\n{#4ade80}매출 상승{/} → 객단가·건수 중 기여 요인 확인\n{#f87171}매출 하락{/} → 시간대별·상품별 원인 분석"
              : "[산출식]\n선택한 영업일의 **최종 마감 매출**\n전일 동일 매장 매출과 비교\n\n[활용 방법]\n{#4ade80}매출 상승{/} → 객단가·건수 중 기여 요인 확인\n{#f87171}매출 하락{/} → 시간대별·상품별 원인 분석"}
            badge={
              <>
                <DeltaBadge curr={todayAmt} prev={yestAmt} light
                  label={isLiveToday ? '전일 동시간 대비' : '전일대비'} />
                {isLiveToday && fetchedAt && (
                  <div style={{ marginTop:2, fontSize:9, color:'rgba(255,255,255,0.65)' }}>
                    {String(fetchedAt.getHours()).padStart(2,'0')}:{String(fetchedAt.getMinutes()).padStart(2,'0')} 기준
                  </div>
                )}
              </>
            }
          />
          <KpiCard
            label="매출 건수" value={numFmt(todayCnt)} unit="건"
            tooltip={isLiveToday
              ? "[산출식]\n오늘 **현재까지 결제 완료된 영수증 수**\n취소·환불 건은 제외\n\n[활용 방법]\n{#4ade80}건수 증가{/} → 방문 고객 증가 (프로모션 효과)\n{#f87171}건수 감소{/} → 유동인구·날씨·이벤트 점검"
              : "[산출식]\n당일 **결제 완료된 영수증 수**\n취소·환불 건은 제외\n\n[활용 방법]\n{#4ade80}건수 증가{/} → 방문 고객 증가 (프로모션 효과)\n{#f87171}건수 감소{/} → 유동인구·날씨·이벤트 점검"}
            badge={<DeltaBadge curr={todayCnt} prev={yestCnt} label={isLiveToday ? '전일 동시간 대비' : '전일대비'} />}
          />
          <KpiCard
            label="객단가" value={numFmt(avgPrice)} unit="원"
            tooltip={"[산출식]\n**객단가** = 마감매출 ÷ 매출건수\n영수증 1건당 평균 결제금액\n\n[활용 방법]\n{#4ade80}객단가 상승{/} → 세트/업셀링 효과\n{#f87171}객단가 하락{/} → 할인·프로모션 영향 점검"}
            badge={<DeltaBadge curr={avgPrice} prev={yestAvg} label={isLiveToday ? '전일 동시간 대비' : '전일대비'} />}
          />
          <KpiCard
            label="메뉴 평균단가" value={numFmt(aiv)} unit="원"
            tooltip={"[산출식]\n**메뉴 평균단가** = 마감매출 ÷ 전체 판매수량\n메뉴 하나당 평균 결제금액\n\n[활용 방법]\n{#4ade80}단가 상승{/} → 고가 메뉴 판매 비중 증가\n{#f87171}단가 하락{/} → 저가 메뉴·할인 비중 점검"}
            badge={<span style={s.deltaNeutral}>메뉴당 단가</span>}
          />
        </div>

        {/* 영수증당 메뉴수 – 전체폭 */}
        <div style={{ ...s.card, ...s.kpiFull, overflow:'visible' }}>
          <div style={{ flex:1 }}>
            <div style={{ ...s.cardLabel, display:'flex', alignItems:'center' }}>
              영수증당 메뉴수
              <InfoTip text={"[산출식]\n**영수증당 메뉴수** = 전체 판매수량 ÷ 매출건수\n높을수록 추가주문이 많음을 의미\n\n[활용 방법]\n{#4ade80}수치 상승{/} → 추가주문·세트 판매 효과\n{#f87171}수치 하락{/} → 사이드·음료 추천 강화 필요"} />
            </div>
            <div style={s.cardValue}>
              {ipt}<small style={s.cardUnit}>개</small>
            </div>
          </div>
          <span style={s.deltaNeutral}>추가주문 지표</span>
        </div>

        {/* ── 시간대별 매출 ── */}
        <ChartSection
          title="⏰ 시간대별 매출"
          tooltip={"[차트 구성]\n**X축**: 시간대 (영업시간)\n**Y축**: 해당 시간 매출합계\n\n[활용 방법]\n{#4ade80}피크타임{/} 집중 인력 배치\n{#f87171}비수기 시간{/} → 타임 프로모션 검토"}
        >
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={hourly} margin={{top:4,right:8,left:-10,bottom:0}}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
              <XAxis dataKey="tm" tick={{fontSize:9}} interval={1}/>
              <YAxis tick={{fontSize:9}} tickFormatter={shortAmt} width={38}/>
              <Tooltip content={<CTooltip/>}/>
              <Bar dataKey="amt" name="매출" radius={[3,3,0,0]}>
                {hourly.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartSection>

        {/* ── 7일 추이 ── */}
        <ChartSection
          title="📈 최근 7일 매출 추이"
          tooltip={"[차트 구성]\n**X축**: 날짜 (MM-DD)\n**Y축**: 일별 마감매출\n당일 포함 최근 7일 추이\n\n[활용 방법]\n{#4ade80}우상향 추세{/} → 매출 성장 흐름\n{#f87171}하락 추세{/} → 요일·날씨·이벤트 영향 분석"}
        >
          <ResponsiveContainer width="100%" height={160}>
            <LineChart data={weekly} margin={{top:4,right:8,left:-10,bottom:0}}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
              <XAxis dataKey="dt" tick={{fontSize:10}}/>
              <YAxis tick={{fontSize:9}} tickFormatter={shortAmt} width={38}/>
              <Tooltip content={<CTooltip/>}/>
              <Line type="monotone" dataKey="amt" name="매출"
                stroke={BRAND} strokeWidth={2.5} dot={{r:4,fill:BRAND}}/>
            </LineChart>
          </ResponsiveContainer>
        </ChartSection>

        {/* ── 상품 TOP 5 ── */}
        <ChartSection
          title="🏆 상품 판매 TOP 5"
          tooltip={"[차트 구성]\n당일 **매출금액 기준** 상위 5개 상품\n매출액 내림차순 정렬\n\n[활용 방법]\n{#4ade80}주력 메뉴{/} 재고·원재료 충분히 확보\n{#f87171}순위 변동{/} → 신메뉴·프로모션 효과 확인"}
        >
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={topProducts} layout="vertical"
              margin={{top:4,right:16,left:4,bottom:0}}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0"/>
              <XAxis type="number" tick={{fontSize:9}} tickFormatter={shortAmt}/>
              <YAxis type="category" dataKey="name" width={90} tick={{fontSize:10}}/>
              <Tooltip content={<CTooltip/>}/>
              <Bar dataKey="amt" name="매출" radius={[0,4,4,0]}>
                {topProducts.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartSection>

        {/* ── 결제수단 ── */}
        <ChartSection
          title="💳 결제수단별 비중"
          tooltip={"[차트 구성]\n당일 **결제수단별** 매출 비중\n금액 기준 도넛 차트\n\n[활용 방법]\n{#4ade80}카드 비중 높음{/} → 수수료 부담 확인\n{#f87171}현금 비중 급변{/} → 결제 단말기 이상 점검"}
        >
          <div style={s.payWrap}>
            <div style={{width:150,flexShrink:0}}>
              <ResponsiveContainer width="100%" height={150}>
                <PieChart>
                  <Pie data={payData} dataKey="value" nameKey="name"
                    cx="50%" cy="50%" innerRadius={38} outerRadius={62}>
                    {payData.map((d,i)=><Cell key={i} fill={d.color}/>)}
                  </Pie>
                  <Tooltip formatter={v=>numFmt(v)}/>
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div style={s.payLegend}>
              {payData.map((d,i)=>(
                <div key={i} style={s.payItem}>
                  <span style={{...s.payDot, background:d.color}}/>
                  <span style={s.payName}>{d.name}</span>
                  <div style={s.payRight}>
                    <span style={s.payAmt}>{shortAmt(d.value)}</span>
                    <span style={s.payPct}>
                      {payTotal>0 ? (d.value/payTotal*100).toFixed(0)+'%' : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </ChartSection>

        <div style={{height:'calc(16px + env(safe-area-inset-bottom))'}}/>
      </div>
    </div>
  );
};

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
  headerShopName: { fontSize:17, fontWeight:700, color:'#111827', lineHeight:1.2 },
  headerSub:      { fontSize:11, color:'#9ca3af', marginTop:2 },
  headerRight:    { display:'flex', alignItems:'center', gap:8 },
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
  /* ★ 마감매출 카드 — 텍스트 가시성 개선 */
  cardAccent: {
    background:`linear-gradient(135deg,#00a87e 0%,#007a5e 100%)`,
  },
  cardLabel: { fontSize:10, color:'#9ca3af', fontWeight:500, marginBottom:4, display:'flex', alignItems:'center' },
  cardValue: { fontSize:22, fontWeight:800, color:'#111827', lineHeight:1.1 },
  cardUnit:  { fontSize:11, fontWeight:400, marginLeft:2, color:'#6b7280' },
  cardBadge: { marginTop:4, fontSize:11 },
  kpiFull:   { marginBottom:10, display:'flex', alignItems:'center', gap:16 },
  deltaUp:      { color:'#ef4444', fontWeight:600, fontSize:11 },
  deltaDown:    { color:'#2563eb', fontWeight:600, fontSize:11 },
  deltaNeutral: { color:'#9ca3af', fontSize:11 },
  deltaNeutralLight: { color:'rgba(255,255,255,0.6)', fontSize:11 },
  chartCard: {
    background:'#fff', borderRadius:12, padding:'14px 12px 12px',
    marginBottom:10, boxShadow:'0 1px 3px rgba(0,0,0,.07)',
  },
  chartTitle: { fontSize:13, fontWeight:700, color:'#111827', marginBottom:10, display:'flex', alignItems:'center' },
  payWrap:   { display:'flex', alignItems:'center', gap:8 },
  payLegend: { flex:1, display:'flex', flexDirection:'column', gap:6 },
  payItem:   { display:'flex', alignItems:'center', gap:6 },
  payDot:    { width:8, height:8, borderRadius:'50%', flexShrink:0 },
  payName:   { fontSize:11, color:'#4b5563', flex:1 },
  payRight:  { display:'flex', flexDirection:'column', alignItems:'flex-end' },
  payAmt:    { fontSize:11, fontWeight:600, color:'#111827' },
  payPct:    { fontSize:10, color:'#9ca3af' },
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

export default DashboardShopMobile;
