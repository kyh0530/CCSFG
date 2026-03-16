import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell,
} from 'recharts';
import './page-common.css';
import { numFmt, shortAmt } from './formatUtils';
import { useAbort } from './fetchUtils';

/**
 * DashboardShop – 매장 권한 대시보드
 * 로그인 후 메인 화면에 표시
 *
 * 구성:
 *  1) 오늘 매출 요약 카드 4개
 *  2) 시간대별 매출 막대차트
 *  3) 최근 7일 매출 추이 라인차트
 *  4) 상품 TOP 10 가로 막대차트
 *  5) 결제수단별 비중 도넛차트
 */

const COLORS = ['#00c896','#2563eb','#f59e0b','#ef4444','#8b5cf6','#ec4899',
                '#06b6d4','#84cc16','#f97316','#6366f1'];
const PAY_COLORS = { cash: '#00c896', card: '#2563eb', vcr: '#f59e0b', pnt: '#8b5cf6', oln: '#06b6d4' };

/* ── 리치 텍스트 파서 ── */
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

/* ── InfoTip 툴팁 컴포넌트 (position:fixed, overflow 영역 밖에서도 표시) ── */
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
          padding:'10px 14px', borderRadius:8, whiteSpace:'pre-line', width:280,
          boxShadow:'0 4px 16px rgba(0,0,0,.2)', zIndex:9999, fontWeight:400,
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

/* 증감 뱃지 */
const DeltaBadge = ({ curr, prev, suffix = '' }) => {
  const c = Number(curr) || 0;
  const p = Number(prev) || 0;
  if (p === 0) return <span className="dash-delta neutral">-</span>;
  const pct = ((c - p) / p * 100).toFixed(1);
  const up = c >= p;
  return (
    <span className={`dash-delta ${up ? 'up' : 'down'}`}>
      {up ? '▲' : '▼'} {Math.abs(pct)}%{suffix}
    </span>
  );
};

/* 차트 툴팁 */
const CTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="dash-tooltip">
      <div className="dash-tooltip-label">{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color }}>
          {p.name}: {numFmt(Math.round(p.value))}
        </div>
      ))}
    </div>
  );
};


const DashboardShop = ({ user }) => {
  const { apiFetch } = useAbort();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bsnDt, setBsnDt] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  });

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const json = await apiFetch('/api/dashboard/shop', { bsn_dt: bsnDt });
      if (!json) return; // aborted
      setData(json);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [bsnDt, apiFetch]);

  useEffect(() => { fetchDashboard(); }, [fetchDashboard]);

  if (loading) {
    return (
      <div className="dash-wrap">
        <div className="grid-loading"><div className="spinner" /><span>대시보드 로딩 중...</span></div>
      </div>
    );
  }

  if (!data || !data.summary) {
    return (
      <div className="dash-wrap">
        <div className="grid-empty">매출 데이터가 없습니다.</div>
      </div>
    );
  }

  const s = data.summary;
  const todayAmt = Number(s.today_amt) || 0;
  const yestAmt = Number(s.yest_amt) || 0;
  const todayCnt = Number(s.today_cnt) || 0;
  const yestCnt = Number(s.yest_cnt) || 0;
  const avgPrice = todayCnt > 0 ? Math.round(todayAmt / todayCnt) : 0;
  const yestAvg = yestCnt > 0 ? Math.round(yestAmt / yestCnt) : 0;
  const todayVst = Number(s.today_vst) || 0;

  /* 메뉴 단가(AIV) & 영수증당 메뉴수(IPT) – summary의 today_qty 전수 집계 사용 */
  const totalQty = Number(s.today_qty) || 0;
  const aiv = totalQty > 0 ? Math.round(todayAmt / totalQty) : 0;          // 메뉴 하나당 평균 단가
  const ipt = todayCnt > 0 ? (totalQty / todayCnt).toFixed(1) : '0.0';     // 영수증당 메뉴 개수

  /* 시간대별 */
  const hourly = (data.hourly || []).map(r => ({
    tm: `${String(r.tm_id).padStart(2, '0')}시`,
    amt: Number(r.sbt_real_amt) || 0,
  }));

  /* 7일 추이 – bsn_dt가 "2025-03-01" 또는 "2025-03-01T00:00:00" 형태 모두 대응 */
  const weekly = (data.weekly || []).map(r => {
    const dtStr = r.bsn_dt ? String(r.bsn_dt).slice(0, 10) : ''; // YYYY-MM-DD 앞 10자만
    const mmdd = dtStr.length >= 7 ? dtStr.slice(5) : dtStr;      // MM-DD
    return {
      dt: mmdd,
      amt: Number(r.amt) || 0,
      cnt: Number(r.cnt) || 0,
    };
  });

  /* TOP 상품 */
  const topProducts = (data.top_products || []).map(r => ({
    name: r.gd_nm || '미등록',
    amt: Number(r.amt) || 0,
    qty: Number(r.qty) || 0,
  }));

  /* 결제수단 */
  const payData = [
    { name: '현금', value: Number(s.today_cash) || 0, color: PAY_COLORS.cash },
    { name: '카드', value: Number(s.today_card) || 0, color: PAY_COLORS.card },
    { name: '상품권', value: Number(s.today_vcr) || 0, color: PAY_COLORS.vcr },
    { name: '포인트', value: Number(s.today_pnt) || 0, color: PAY_COLORS.pnt },
    { name: '온라인', value: Number(s.today_oln) || 0, color: PAY_COLORS.oln },
  ].filter(d => d.value > 0);

  const payTotal = payData.reduce((s, d) => s + d.value, 0);

  return (
    <div className="dash-wrap">
      {/* 헤더 */}
      <div className="dash-header">
        <div className="dash-header-left">
          <h2 className="dash-title">{user?.shop_nm || '매장'} 대시보드</h2>
          <span className="dash-subtitle">{bsnDt}</span>
        </div>
        <div className="dash-header-right">
          <input type="date" value={bsnDt} onChange={e => setBsnDt(e.target.value)}
            className="dash-date-input" />
          <button className="dash-refresh-btn" onClick={fetchDashboard}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="1 4 1 10 7 10" />
              <path d="M3.51 15a9 9 0 105.16-10.49L1 10" />
            </svg>
            새로고침
          </button>
        </div>
      </div>

      {/* ── 요약 카드 5개 한 줄 ── */}
      <div className="dash-cards" style={{ display: 'flex', gap: '12px', flexWrap: 'nowrap' }}>
        <div className="dash-card" style={{ flex: 1, minWidth: 0 }}>
          <div className="dash-card-label">마감 매출 <InfoTip text={"[마감 매출]\n해당 영업일 **전체 실매출** 합계\n{#f87171}취소 거래{/}는 차감 반영\n{#4ade80}▲ 전일대비 증가{/} / {#f87171}▼ 전일대비 감소{/}"} /></div>
          <div className="dash-card-value">{numFmt(todayAmt)}<small>원</small></div>
          <DeltaBadge curr={todayAmt} prev={yestAmt} suffix=" 전일대비" />
        </div>
        <div className="dash-card" style={{ flex: 1, minWidth: 0 }}>
          <div className="dash-card-label">매출 건수 <InfoTip text={"[매출 건수]\n**영수증 발행** 건수 (취소 건 포함)\n{#4ade80}건수 증가{/} → 고객 유입 증가\n{#f87171}건수 감소{/} → 고객 유입 감소"} /></div>
          <div className="dash-card-value">{numFmt(todayCnt)}<small>건</small></div>
          <DeltaBadge curr={todayCnt} prev={yestCnt} suffix=" 전일대비" />
        </div>
        <div className="dash-card" style={{ flex: 1, minWidth: 0 }}>
          <div className="dash-card-label">객단가 <InfoTip text={"[객단가]\n산출식: **마감매출** ÷ **매출건수**\n고객 {#60a5fa}1명당 평균 결제금액{/}\n{#4ade80}▲ 상승{/} → 업셀링 효과\n{#f87171}▼ 하락{/} → 저가 메뉴 집중"} /></div>
          <div className="dash-card-value">{numFmt(avgPrice)}<small>원</small></div>
          <DeltaBadge curr={avgPrice} prev={yestAvg} suffix=" 전일대비" />
        </div>
        <div className="dash-card" style={{ flex: 1, minWidth: 0 }}>
          <div className="dash-card-label">메뉴 평균 단가 <InfoTip text={"[메뉴 평균 단가 (AIV)]\n산출식: **마감매출** ÷ **판매수량**\n메뉴 {#60a5fa}1개당 평균 결제금액{/}\n{#4ade80}높을수록{/} 고가 메뉴 판매 비중 ↑\n{#f87171}낮을수록{/} 저가 메뉴·할인 비중 ↑"} /></div>
          <div className="dash-card-value">{numFmt(aiv)}<small>원</small></div>
          <span className="dash-delta neutral">메뉴당 결제금액</span>
        </div>
        <div className="dash-card" style={{ flex: 1, minWidth: 0 }}>
          <div className="dash-card-label">영수증당 메뉴수 <InfoTip text={"[영수증당 메뉴수 (IPT)]\n산출식: **판매수량** ÷ **매출건수**\n{#4ade80}높을수록{/} 추가주문(사이드·음료) 많음\n{#fbbf24}목표: 2.0개 이상{/} 권장\n{#f87171}1.0 이하{/}면 세트·추천 판매 강화 필요"} /></div>
          <div className="dash-card-value">{ipt}<small>개</small></div>
          <span className="dash-delta neutral">추가주문 지표</span>
        </div>
      </div>

      {/* ── 차트 영역: 2행 구성 ── */}
      <div className="dash-grid">
        {/* Row 1: 시간대별 + 7일 추이 */}
        <div className="dash-chart-card wide">
          <div className="dash-chart-title">시간대별 매출 <InfoTip text={"[시간대별 매출]\n**결제 시간** 기준 시간대별 매출 합계\nX축: 시간대, Y축: 매출액\n{#4ade80}피크 시간대{/} → 인력 집중 배치\n{#f87171}비수기 시간대{/} → 프로모션 검토"} /></div>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={hourly} margin={{ top: 5, right: 15, left: 5, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="tm" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} tickFormatter={shortAmt} />
              <Tooltip content={<CTooltip />} />
              <Bar dataKey="amt" name="매출" radius={[3, 3, 0, 0]}>
                {hourly.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="dash-chart-card wide">
          <div className="dash-chart-title">최근 7일 매출 추이 <InfoTip text={"[최근 7일 매출 추이]\n최근 **7일간** 일별 실매출 추이\nX축: 날짜({#60a5fa}MM-DD{/}), Y축: 매출액\n{#4ade80}우상향{/} → 매출 성장세\n{#f87171}우하향{/} → 매출 하락 추세"} /></div>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={weekly} margin={{ top: 5, right: 15, left: 5, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="dt" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 10 }} tickFormatter={shortAmt} />
              <Tooltip content={<CTooltip />} />
              <Line type="monotone" dataKey="amt" name="매출" stroke="#00c896"
                strokeWidth={2.5} dot={{ r: 4, fill: '#00c896' }} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Row 2: 상품 TOP 10 + 결제수단 */}
        <div className="dash-chart-card wide">
          <div className="dash-chart-title">상품 판매 TOP 10 <InfoTip text={"[상품 판매 TOP 10]\n해당 영업일 **매출 금액** 기준 {#fbbf24}상위 10개{/} 상품\nX축: 매출액, Y축: 상품명\n{#4ade80}주력 상품{/} 매출 기여도 확인\n{#60a5fa}신메뉴{/} 진입 여부 모니터링"} /></div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={topProducts} layout="vertical"
              margin={{ top: 5, right: 20, left: 5, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={shortAmt} />
              <YAxis type="category" dataKey="name" width={100}
                tick={{ fontSize: 11 }} />
              <Tooltip content={<CTooltip />} />
              <Bar dataKey="amt" name="매출" radius={[0, 4, 4, 0]}>
                {topProducts.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="dash-chart-card">
          <div className="dash-chart-title">결제수단별 비중 <InfoTip text={"[결제수단별 비중]\n해당 영업일 **결제수단별** 매출 비중\n{#4ade80}현금{/} · {#60a5fa}카드{/} · {#fbbf24}상품권{/} · {#8b5cf6}포인트{/} · {#06b6d4}온라인{/}\n카드 비중이 {#fbbf24}80% 이상{/}이면 수수료 부담 점검"} /></div>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={payData} dataKey="value" nameKey="name"
                cx="50%" cy="50%" innerRadius={50} outerRadius={85}
                label={({ name, percent }) =>
                  percent > 0.05 ? `${name} ${(percent * 100).toFixed(0)}%` : ''}
                labelLine={{ stroke: '#999', strokeWidth: 0.5 }}
                style={{ fontSize: 11 }}>
                {payData.map((d, i) => (
                  <Cell key={i} fill={d.color} />
                ))}
              </Pie>
              <Tooltip formatter={(v) => numFmt(v)} />
            </PieChart>
          </ResponsiveContainer>
          {/* 결제수단 범례 */}
          <div className="dash-pay-legend">
            {payData.map((d, i) => (
              <div key={i} className="dash-pay-item">
                <span className="dash-pay-dot" style={{ background: d.color }} />
                <span className="dash-pay-name">{d.name}</span>
                <span className="dash-pay-amt">{numFmt(d.value)}</span>
                <span className="dash-pay-pct">
                  {payTotal > 0 ? (d.value / payTotal * 100).toFixed(1) + '%' : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DashboardShop;
