import { useState, useEffect, useCallback, useRef } from 'react';
import {
  ComposedChart, Bar, Line,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ReferenceLine, ResponsiveContainer, Cell, LabelList,
} from 'recharts';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { numFmt, fmtW, fmtMan } from './formatUtils';
import { useAbort } from './fetchUtils';

/* ── 메뉴 ID ───────────────────────────────────────────────── */
const MENU_ID = 'ABC_MENU';

/* ── ABC 등급 색상/텍스트 (라이트 테마) ────────────────────── */
const GRADE = {
  A: { color: '#2563eb', light: 'rgba(37,99,235,0.06)',  glow: 'rgba(37,99,235,0.15)', label: '핵심메뉴', barColor: '#1d4ed8', barColorTop: '#60a5fa' },
  B: { color: '#059669', light: 'rgba(5,150,105,0.06)',  glow: 'rgba(5,150,105,0.15)', label: '일반메뉴', barColor: '#047857', barColorTop: '#6ee7b7' },
  C: { color: '#dc2626', light: 'rgba(220,38,38,0.06)',  glow: 'rgba(220,38,38,0.12)', label: '부진메뉴', barColor: '#b91c1c', barColorTop: '#fca5a5' },
};

/* ── 샘플 데이터 (API 연동 전 사용) ───────────────────────── */
const SAMPLE_RAW = [
  { menu_id:'M001', menu_nm:'눈꽃 스테이크',  sal_qty:120, sal_amt:2220000 },
  { menu_id:'M002', menu_nm:'연어 샐러드',    sal_qty:185, sal_amt:1960000 },
  { menu_id:'M003', menu_nm:'등심 스테이크',  sal_qty: 95, sal_amt:1850000 },
  { menu_id:'M004', menu_nm:'랍스터 파스타',  sal_qty: 70, sal_amt:1680000 },
  { menu_id:'M005', menu_nm:'짜장면',         sal_qty:310, sal_amt: 980000 },
  { menu_id:'M006', menu_nm:'크림 파스타',    sal_qty:205, sal_amt: 870000 },
  { menu_id:'M007', menu_nm:'불고기 덮밥',    sal_qty:260, sal_amt: 750000 },
  { menu_id:'M008', menu_nm:'공기밥',         sal_qty:580, sal_amt: 620000 },
  { menu_id:'M009', menu_nm:'아메리카노',     sal_qty:420, sal_amt: 380000 },
  { menu_id:'M010', menu_nm:'그린 샐러드',   sal_qty:140, sal_amt: 280000 },
  { menu_id:'M011', menu_nm:'김치찌개',       sal_qty:190, sal_amt: 240000 },
  { menu_id:'M012', menu_nm:'비빔밥',         sal_qty:155, sal_amt: 220000 },
  { menu_id:'M013', menu_nm:'된장찌개',       sal_qty:145, sal_amt: 190000 },
  { menu_id:'M014', menu_nm:'콜라',           sal_qty:310, sal_amt: 150000 },
  { menu_id:'M015', menu_nm:'사이다',         sal_qty:280, sal_amt: 130000 },
  { menu_id:'M016', menu_nm:'물',             sal_qty:500, sal_amt: 100000 },
  { menu_id:'M017', menu_nm:'라면',           sal_qty: 80, sal_amt:  80000 },
  { menu_id:'M018', menu_nm:'떡볶이',         sal_qty: 65, sal_amt:  70000 },
  { menu_id:'M019', menu_nm:'순두부찌개',     sal_qty: 55, sal_amt:  60000 },
  { menu_id:'M020', menu_nm:'만두',           sal_qty: 45, sal_amt:  50000 },
];

/* 누적 비중·등급 계산 */
function calcABC(rawList) {
  const sorted = [...rawList].sort((a, b) => b.sal_amt - a.sal_amt);
  const total  = sorted.reduce((s, r) => s + r.sal_amt, 0);
  let cum = 0;
  return sorted.map((r, i) => {
    cum += r.sal_amt;
    const cum_pct   = total ? Math.round(cum / total * 1000) / 10 : 0;
    const share_pct = total ? Math.round(r.sal_amt / total * 1000) / 10 : 0;
    const grade     = cum_pct <= 80 ? 'A' : cum_pct <= 95 ? 'B' : 'C';
    return { ...r, rank: i + 1, cum_pct, share_pct, grade };
  });
}

const SAMPLE_DATA = calcABC(SAMPLE_RAW);



/* ══════════════════════════════════════════════════════════════
   Rich-text 파서 — InfoTip 내부에서 사용
══════════════════════════════════════════════════════════════ */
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

/* ══════════════════════════════════════════════════════════════
   InfoTip — KPI·차트 헤더용 툴팁 (position:fixed 필수)
══════════════════════════════════════════════════════════════ */
const InfoTip = ({ text }) => {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const ref = useRef(null);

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

/* ══════════════════════════════════════════════════════════════
   커스텀 Tooltip
══════════════════════════════════════════════════════════════ */
const ParetoTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  const g = GRADE[d.grade];
  return (
    <div style={{
      background: '#ffffff',
      border: `1px solid ${g.color}44`,
      borderRadius: 10, padding: '10px 14px',
      boxShadow: `0 4px 20px rgba(0,0,0,0.12)`,
      minWidth: 160,
    }}>
      <div style={{ fontWeight: 700, color: '#111827', marginBottom: 8, fontSize: 13 }}>{d.menu_nm}</div>
      <div style={{ display:'flex', justifyContent:'space-between', gap:16, fontSize:12, color:'#6b7280', marginBottom:4 }}>
        <span>판매량</span><span style={{color:'#111827', fontWeight:600}}>{numFmt(d.sal_qty)}건</span>
      </div>
      <div style={{ display:'flex', justifyContent:'space-between', gap:16, fontSize:12, color:'#6b7280', marginBottom:4 }}>
        <span>매출액</span><span style={{color:'#111827', fontWeight:600}}>{fmtW(d.sal_amt)}</span>
      </div>
      <div style={{ display:'flex', justifyContent:'space-between', gap:16, fontSize:12, color:'#6b7280', marginBottom:8 }}>
        <span>누적비중</span><span style={{color: g.color, fontWeight:700}}>{d.cum_pct}%</span>
      </div>
      <div style={{
        display:'inline-block', background: g.color, color:'#fff',
        fontSize:11, fontWeight:800, padding:'2px 10px', borderRadius:20,
      }}>{d.grade}등급 · {g.label}</div>
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════
   등급별 핵심 지표 카드
══════════════════════════════════════════════════════════════ */
const GradeCard = ({ grade, items, totalAmt, animDelay, tooltip }) => {
  const g      = GRADE[grade];
  const gAmt   = items.reduce((s, r) => s + r.sal_amt, 0);
  const gQty   = items.reduce((s, r) => s + r.sal_qty, 0);
  const pct    = totalAmt ? Math.round(gAmt / totalAmt * 100) : 0;
  const avgPrice = gQty ? Math.round(gAmt / gQty) : 0;

  return (
    <div style={{
      background: g.light,
      border: `1px solid ${g.color}22`,
      borderRadius: 14, padding: '18px 20px',
      flex: 1, overflow: 'visible',
      animation: `fadeUp 0.5s ease ${animDelay}s both`,
      transition: 'transform 0.2s, box-shadow 0.2s',
      cursor: 'default',
    }}
      onMouseEnter={e => { e.currentTarget.style.transform='translateY(-3px)'; e.currentTarget.style.boxShadow=`0 8px 24px ${g.glow}`; }}
      onMouseLeave={e => { e.currentTarget.style.transform=''; e.currentTarget.style.boxShadow=''; }}
    >
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14 }}>
        <span style={{
          background: g.color, color:'#fff',
          fontSize:13, fontWeight:900,
          padding:'4px 12px', borderRadius:20,
        }}>{grade}등급</span>
        <span style={{ fontSize:11, color:'#9ca3af', fontWeight:500 }}>{g.label}{tooltip && <InfoTip text={tooltip} />}</span>
      </div>

      {[
        { label:'메뉴 수',   val: `${items.length}개` },
        { label:'매출 비중', val: `${pct}%` },
        { label:'평균 단가', val: fmtW(avgPrice) },
      ].map(({ label, val }) => (
        <div key={label} style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', marginBottom:8 }}>
          <span style={{ fontSize:12, color:'#6b7280' }}>{label}</span>
          <span style={{ fontSize:18, fontWeight:800, color: g.color, lineHeight:1 }}>{val}</span>
        </div>
      ))}

      {/* 비중 바 */}
      <div style={{ height:4, background:'rgba(0,0,0,0.06)', borderRadius:2, marginTop:10, overflow:'hidden' }}>
        <div style={{
          height:'100%', width:`${pct}%`,
          background: g.color, borderRadius:2,
          transition:'width 1.2s cubic-bezier(0.4,0,0.2,1)',
        }} />
      </div>
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════
   메인 컴포넌트
══════════════════════════════════════════════════════════════ */
const AbcMenuReport = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  /* ── AlertDialog state ── */
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── state ── */
  const [filters,      setFilters]      = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates,   setDates]   = useState(getDefaultDates());
  const [data,    setData]    = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);


  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    setLoading(true);
    try {
      setSearched(true);
      const json = await apiFetch('/api/abc-menu/list', {
        h_id:    filters.h_id,
        s_id:    filters.s_id,
        shop_id: filters.shop_id,
        fm_dt:   dates.fromDate,
        to_dt:   dates.toDate,
      });
      if (!json) return; // aborted
      const rows = Array.isArray(json) ? json : (json.data || []);
      const ranked = rows
        .filter(r => r.sal_amt > 0)
        .map((r, i) => ({ ...r, rank: i + 1 }));
      setData(ranked);
    } catch (e) {
      showMsg(`조회 오류: ${e.message}`);
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  const onButton = (action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }
      doSearch();
    }
    if (action === 'close')  onClose?.();
  };

  /* ── 파생 데이터 ── */
  const totalAmt  = data.reduce((s, r) => s + r.sal_amt, 0);
  const gradeData = { A: data.filter(r => r.grade==='A'), B: data.filter(r => r.grade==='B'), C: data.filter(r => r.grade==='C') };

  /* 파레토 차트용 - 등급별 TOP5씩 추출 (A/B/C 색상 모두 표시) */
  const chartData = [
    ...gradeData.A.slice(0, 5),
    ...gradeData.B.slice(0, 5),
    ...gradeData.C.slice(0, 5),
  ];

  /* 헤드라인 인사이트 메시지 */
  const aCount = gradeData.A.length;
  const aPct   = totalAmt ? Math.round(gradeData.A.reduce((s,r) => s+r.sal_amt,0) / totalAmt * 100) : 80;
  const totalCount = data.length;
  const aMenuPct   = totalCount ? Math.round(aCount / totalCount * 100) : 20;

  /* ── 스타일 ── */
  const css = `
    @keyframes fadeUp {
      from { opacity:0; transform:translateY(14px); }
      to   { opacity:1; transform:translateY(0); }
    }
    @keyframes tooltipIn {
      from { opacity:0; transform:translateY(4px); }
      to   { opacity:1; transform:translateY(0); }
    }
    .abc-grade-row { transition: background 0.15s; cursor:pointer; }
    .abc-grade-row:hover { background: rgba(0,0,0,0.03) !important; }
    .abc-grade-row td { padding: 10px 14px; font-size:13px; border-bottom:1px solid #f3f4f6; }
    .abc-divider td { padding:6px 14px; font-size:11px; font-weight:700; letter-spacing:0.05em; }
    ::-webkit-scrollbar { width:5px; height:5px; }
    ::-webkit-scrollbar-track { background:transparent; }
    ::-webkit-scrollbar-thumb { background:rgba(0,0,0,0.12); border-radius:3px; }

  `;

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100vh', overflow:'hidden', position:'relative', background:'#ffffff', color:'#111827', fontFamily:"'Pretendard', -apple-system, sans-serif" }}>
      <style>{css}</style>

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

      {/* ── 스크롤 가능 본문 ── */}
      <div style={{ flex:1, minHeight:0, overflowY:'auto', overflowX:'hidden', padding:'6px 24px 32px', background:'#f3f4f6' }}>

        {/* ── 리포트 타이틀 ── */}
        <div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:3, borderBottom:'1px solid #e5e7eb', marginBottom:6 }}>
          <div style={{ fontSize:20, fontWeight:800, letterSpacing:-0.5, color:'#111827', display:'flex', alignItems:'center', gap:6 }}>
            📊 ABC분석 (파레토 법칙)
            <InfoTip text={"[ABC 분석이란?]\n**파레토 법칙(80/20 법칙)**을 기반으로 메뉴를 3등급으로 분류합니다.\n전체 결과의 {#60a5fa}80%{/}는 상위 {#60a5fa}20%{/}의 원인에서 비롯된다는 경제학 법칙입니다.\n\n[등급 기준]\n{#2563eb}A등급 (0~80%){/} — 매출의 80%를 차지하는 **핵심 메뉴**. 품질·재고·마케팅 최우선 관리\n{#059669}B등급 (80~95%){/} — 안정적 판매 메뉴. 꾸준한 관리로 **A등급 육성** 가능\n{#dc2626}C등급 (95~100%){/} — 매출 기여도가 낮은 **부진 메뉴**. 메뉴 정리 또는 개선 검토 필요\n\n[활용]\nA등급 소수 메뉴가 매출 대부분을 차지하므로, 이를 **집중 관리**하여 수익을 극대화합니다."} />
            <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>ABC &amp; Pareto Analysis</span>
          </div>
        </div>

        {/* ── KPI 카드 ── */}
        {data.length > 0 && (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(5, 1fr)', gap:10, marginBottom:8 }}>
            {[
              { label:'총 메뉴 수', value:`${totalCount}개`, color:'#2563eb', sub:`A ${gradeData.A.length} · B ${gradeData.B.length} · C ${gradeData.C.length}`,
                tooltip:'[총 메뉴 수]\n조회 기간 내 판매 실적이 있는 **전체 메뉴 수**\nA·B·C 등급별 개수를 함께 표시합니다.' },
              { label:'A등급 집중도', value:`${aPct}%`, color:'#2563eb', sub:`상위 ${aMenuPct}% 메뉴가 매출 ${aPct}% 차지`,
                tooltip:'[A등급 집중도]\n전체 매출에서 **A등급 메뉴**가 차지하는 비중\n{#60a5fa}80%{/}에 가까울수록 파레토 법칙에 부합' },
              { label:'기간 총매출', value: fmtMan(totalAmt), color:'#059669', sub:`메뉴당 평균 ${fmtMan(Math.round(totalAmt / (totalCount || 1)))}`,
                tooltip:'[기간 총매출]\n조회 기간 전체 매출 합계\n메뉴당 평균 매출액도 함께 표시합니다.' },
              { label:'A등급 평균단가', value: fmtW(gradeData.A.length ? Math.round(gradeData.A.reduce((s,r)=>s+r.sal_amt,0) / gradeData.A.reduce((s,r)=>s+r.sal_qty,0)) : 0), color:'#f59e0b',
                sub: `${gradeData.A.length}개 메뉴 평균`,
                tooltip:'[A등급 평균단가]\nA등급 메뉴의 **매출액 ÷ 판매수량**\n핵심 메뉴의 가격대를 파악합니다.' },
              { label:'C등급 비중', value:`${totalCount ? Math.round(gradeData.C.length / totalCount * 100) : 0}%`, color:'#dc2626',
                sub:`${gradeData.C.length}개 메뉴`,
                tooltip:'[C등급 비중]\n전체 메뉴 중 **C등급(부진) 메뉴**의 비율\n{#f87171}높을수록{/} 메뉴 정리가 필요합니다.' },
            ].map((k, i) => (
              <div key={i} style={{ background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12, padding:'13px 12px 11px', boxShadow:'0 1px 3px rgba(0,0,0,.05)', position:'relative', overflow:'visible' }}>
                <div style={{ position:'absolute', top:0, left:0, right:0, height:3, borderRadius:'12px 12px 0 0', background:k.color }} />
                <div style={{ fontSize:10, color:'#9ca3af', fontWeight:500, marginBottom:3, display:'flex', alignItems:'center' }}>
                  {k.label}
                  <InfoTip text={k.tooltip} />
                </div>
                <div style={{ fontFamily:"'DM Sans','Noto Sans KR',sans-serif", fontSize:20, fontWeight:700, letterSpacing:-0.5, lineHeight:1 }}>{k.value}</div>
                <div style={{ fontSize:10, marginTop:3, fontWeight:500, color:'#4b5563' }}>{k.sub}</div>
              </div>
            ))}
          </div>
        )}

        {/* ── 안내 메시지 ── */}
        {!searched && (
          <div style={{ textAlign:'center', padding:80, color:'#9ca3af', fontSize:14 }}>
            조회 버튼을 눌러 ABC 분석을 시작하세요.
          </div>
        )}

        {searched && data.length === 0 && (
          <div style={{ textAlign:'center', padding:80, color:'#9ca3af', fontSize:14 }}>
            조회된 데이터가 없습니다.
          </div>
        )}

        {data.length > 0 && (
          <>
            {/* ── 파레토 차트 ── */}
            <div style={{
              background:'#ffffff', border:'1px solid #e5e7eb',
              borderRadius:16, padding:'22px 24px', marginBottom:16,
              position:'relative', overflow:'hidden',
              animation:'fadeUp 0.5s ease 0.08s both',
              boxShadow:'0 1px 4px rgba(0,0,0,0.05)',
            }}>
              {/* 상단 강조 바 */}
              <div style={{ position:'absolute', top:0, left:0, right:0, height:2, background:'linear-gradient(90deg,#2563eb,#059669,transparent)' }} />

              <div style={{ fontSize:13, fontWeight:700, color:'#6b7280', letterSpacing:'0.05em', textTransform:'uppercase', marginBottom:20, display:'flex', alignItems:'center', gap:8 }}>
                <span style={{ width:3, height:14, background:'#2563eb', borderRadius:2, display:'inline-block' }} />
                ABC 매출 분석 리포트 (등급별 TOP 5) <InfoTip text={"[차트 구성]\n**막대** = 등급별 상위 **5개** 메뉴 매출액\n**꺾은선** = 누적 매출 비중(%)\n[등급 경계선]\n{#60a5fa}80% 기준선{/} = **A/B** 등급 경계\n{#4ade80}95% 기준선{/} = **B/C** 등급 경계"} />
              </div>

              <ResponsiveContainer width="100%" height={300}>
                <ComposedChart data={chartData} margin={{ top:10, right:50, left:10, bottom:40 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />

                  {/* A/B/C 구간 배경 기준선 */}
                  <ReferenceLine yAxisId="right" y={80} stroke="rgba(37,99,235,0.4)" strokeDasharray="5 4" label={{ value:'── 80%', position:'insideTopLeft', fill:'#2563eb', fontSize:10, fontWeight:600 }} />
                  <ReferenceLine yAxisId="right" y={95} stroke="rgba(5,150,105,0.4)" strokeDasharray="5 4" label={{ value:'── 95%', position:'insideTopLeft', fill:'#059669', fontSize:10, fontWeight:600 }} />

                  <XAxis
                    dataKey="menu_nm"
                    tick={{ fill:'#9ca3af', fontSize:10 }}
                    tickLine={false}
                    axisLine={{ stroke:'#e5e7eb' }}
                    angle={-35}
                    textAnchor="end"
                    height={70}
                    interval={0}
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fill:'#9ca3af', fontSize:10 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={fmtMan}
                    width={45}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]}
                    ticks={[0, 25, 50, 75, 100]}
                    tick={{ fill:'#9ca3af', fontSize:10 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={v => `${v}%`}
                    width={36}
                    allowDataOverflow={false}
                  />

                  <Tooltip content={<ParetoTooltip />} cursor={{ fill:'rgba(0,0,0,0.03)' }} />

                  {/* 매출 막대 */}
                  <Bar yAxisId="left" dataKey="sal_amt" maxBarSize={48} radius={[4,4,0,0]}>
                    {chartData.map((d) => (
                      <Cell
                        key={d.menu_id}
                        fill={`url(#grad-${d.grade})`}
                      />
                    ))}
                  </Bar>

                  {/* 파레토 누적 꺾은선 */}
                  <Line
                    yAxisId="right"
                    dataKey="cum_pct"
                    type="monotone"
                    stroke="#374151"
                    strokeWidth={2}
                    dot={{ fill:'#374151', stroke:'#ffffff', strokeWidth:1.5, r:3.5 }}
                    activeDot={{ r:5, stroke:'#ffffff', strokeWidth:1.5 }}
                  />

                  {/* SVG 그라디언트 정의 */}
                  <defs>
                    {Object.entries(GRADE).map(([key, g]) => (
                      <linearGradient key={key} id={`grad-${key}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%"   stopColor={g.barColorTop} />
                        <stop offset="100%" stopColor={g.barColor} />
                      </linearGradient>
                    ))}
                  </defs>
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {/* ── 등급별 핵심 지표 카드 3개 ── */}
            <div style={{ display:'flex', gap:14, marginBottom:16 }}>
              {[
                { g:'A', tooltip:'[A등급 — 핵심메뉴]\n누적 매출 비중 상위 {#60a5fa}80%{/} 이내\n**소수 메뉴**가 매출 대부분을 차지\n[운영 전략]\n{#4ade80}품질·재고·마케팅{/} 최우선 집중 관리' },
                { g:'B', tooltip:'[B등급 — 일반메뉴]\n누적 매출 비중 {#fbbf24}80~95%{/} 구간\n안정적 매출 기여 메뉴군\n[운영 전략]\n{#4ade80}프로모션{/}으로 **A등급 전환** 검토' },
                { g:'C', tooltip:'[C등급 — 부진메뉴]\n누적 매출 비중 {#f87171}95~100%{/} 구간\n매출 기여도가 {#f87171}낮음{/}\n[운영 전략]\n메뉴 **정리** 또는 **리뉴얼** 검토 필요' },
              ].map(({ g, tooltip }, i) => (
                <GradeCard
                  key={g}
                  grade={g}
                  items={gradeData[g]}
                  totalAmt={totalAmt}
                  animDelay={0.15 + i * 0.07}
                  tooltip={tooltip}
                />
              ))}
            </div>

            {/* ── 등급별 TOP5 차트 ── */}
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:14, marginBottom:16, animation:'fadeUp 0.5s ease 0.25s both' }}>
              {['A','B','C'].map((grade) => {
                const g = GRADE[grade];
                const top5 = gradeData[grade].slice(0, 5);
                const maxAmt = top5[0]?.sal_amt || 1;
                return (
                  <div key={grade} style={{ background:'#ffffff', border:`1px solid ${g.color}22`, borderRadius:14, padding:'18px 20px', boxShadow:'0 1px 4px rgba(0,0,0,0.05)', position:'relative', overflow:'visible' }}>
                    {/* 상단 강조 바 */}
                    <div style={{ position:'absolute', top:0, left:0, right:0, height:3, background:g.color, opacity:0.7, borderRadius:'14px 14px 0 0' }} />
                    <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:16 }}>
                      <span style={{ background:g.color, color:'#fff', fontSize:12, fontWeight:900, padding:'3px 10px', borderRadius:20 }}>{grade}등급</span>
                      <span style={{ fontSize:12, color:'#9ca3af' }}>TOP 5 · {g.label}</span>
                      <InfoTip text={`[${grade}등급 TOP 5]\n매출 상위 **5개** 메뉴 표시\n가로 바 = 등급 내 {#60a5fa}1위 대비 비율{/}`} />
                    </div>
                    {top5.length === 0 ? (
                      <div style={{ textAlign:'center', color:'#d1d5db', fontSize:13, padding:'20px 0' }}>데이터 없음</div>
                    ) : (
                      top5.map((item, i) => (
                        <div key={item.menu_id} style={{ marginBottom: i < top5.length - 1 ? 12 : 0 }}>
                          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', marginBottom:4 }}>
                            <div style={{ display:'flex', alignItems:'center', gap:6, minWidth:0 }}>
                              <span style={{ fontSize:11, fontWeight:800, color: i === 0 ? '#d97706' : '#d1d5db', flexShrink:0, width:14 }}>{i+1}</span>
                              <span style={{ fontSize:13, fontWeight:600, color:'#111827', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', maxWidth:120 }}>{item.menu_nm}</span>
                            </div>
                            <span style={{ fontSize:12, fontWeight:700, color:g.color, flexShrink:0, marginLeft:8 }}>{fmtMan(item.sal_amt)}</span>
                          </div>
                          {/* 가로 바 */}
                          <div style={{ height:6, background:'#f3f4f6', borderRadius:3, overflow:'hidden' }}>
                            <div style={{
                              height:'100%',
                              width:`${Math.round(item.sal_amt / maxAmt * 100)}%`,
                              background:`linear-gradient(90deg, ${g.barColorTop}, ${g.barColor})`,
                              borderRadius:3,
                              transition:'width 0.8s cubic-bezier(0.4,0,0.2,1)',
                            }} />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                );
              })}
            </div>

            {/* ── 상세 테이블 + 사이드 패널 ── */}
            <div style={{ display:'grid', gridTemplateColumns:'1fr 260px', gap:16, animation:'fadeUp 0.5s ease 0.35s both' }}>

              {/* 상세 테이블 */}
              <div style={{ background:'#ffffff', border:'1px solid #e5e7eb', borderRadius:16, overflow:'hidden', position:'relative', boxShadow:'0 1px 4px rgba(0,0,0,0.05)' }}>
                <div style={{ position:'absolute', top:0, left:0, right:0, height:2, background:'linear-gradient(90deg,#2563eb,#059669,transparent)' }} />
                <div style={{ padding:'18px 20px 14px', fontSize:13, fontWeight:700, color:'#6b7280', letterSpacing:'0.05em', textTransform:'uppercase', display:'flex', alignItems:'center', gap:8 }}>
                  <span style={{ width:3, height:14, background:'#2563eb', borderRadius:2, display:'inline-block' }} />
                  상세 메뉴 분석 리포트 <InfoTip text={"[정렬 기준]\n**매출액** 높은 순으로 정렬\n[등급 분류 기준]\n누적비중 {#60a5fa}80% 이내{/} = **A등급** (핵심)\n누적비중 {#fbbf24}80~95%{/} = **B등급** (일반)\n누적비중 {#f87171}95~100%{/} = **C등급** (부진)"} />
                </div>
                <div style={{ overflowX:'auto', maxHeight:520, overflowY:'auto' }}>
                  <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
                    <thead>
                      <tr style={{ borderBottom:'1px solid #e5e7eb' }}>
                        {['순위','메뉴명','등급','판매량(건)','매출액(원)','누적비중(%)'].map((h, i) => (
                          <th key={h} style={{ padding:'9px 14px', fontSize:11, fontWeight:600, color:'#9ca3af', letterSpacing:'0.06em', textTransform:'uppercase', textAlign: i >= 3 ? 'right' : 'left', whiteSpace:'nowrap', position:'sticky', top:0, background:'#ffffff', zIndex:1, borderBottom:'1px solid #e5e7eb' }}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const rows = [];
                        let prevGrade = 'A';
                        data.forEach((d) => {
                          // 등급 구분선
                          if (d.grade !== prevGrade) {
                            const divStyle = d.grade === 'B'
                              ? { background:'rgba(5,150,105,0.05)', color:'#059669', borderLeft:'3px solid #059669' }
                              : { background:'rgba(220,38,38,0.05)', color:'#dc2626', borderLeft:'3px solid #fca5a5' };
                            const divLabel = d.grade === 'B'
                              ? 'B등급 — 일반메뉴  (누적비중 80~95%)'
                              : 'C등급 — 부진메뉴  (누적비중 95~100%)';
                            rows.push(
                              <tr key={`div-${d.grade}`} className="abc-divider">
                                <td colSpan={6} style={{ ...divStyle, padding:'6px 14px', fontSize:11, fontWeight:700, letterSpacing:'0.05em' }}>{divLabel}</td>
                              </tr>
                            );
                            prevGrade = d.grade;
                          }

                          const g = GRADE[d.grade];
                          const cumWidth = Math.min(d.cum_pct, 100);
                          const cumColor = d.grade==='A' ? 'linear-gradient(90deg,#2563eb,#3b82f6)' : d.grade==='B' ? '#059669' : '#dc2626';

                          rows.push(
                            <tr key={d.menu_id} className="abc-grade-row">
                              <td style={{ color: d.rank <= 3 ? '#d97706' : '#9ca3af', fontWeight: d.rank <= 3 ? 800 : 600, fontSize:12, width:40 }}>{d.rank}.</td>
                              <td style={{ fontWeight:600, color:'#111827' }}>{d.menu_nm}</td>
                              <td>
                                <span style={{
                                  display:'inline-flex', alignItems:'center', justifyContent:'center',
                                  width:26, height:26, borderRadius:'50%',
                                  background: g.color,
                                  color:'#fff', fontSize:12, fontWeight:800,
                                }}>{d.grade}</span>
                              </td>
                              <td style={{ textAlign:'right', color:'#6b7280', fontVariantNumeric:'tabular-nums' }}>{numFmt(d.sal_qty)}</td>
                              <td style={{ textAlign:'right', color:'#111827', fontWeight:600, fontVariantNumeric:'tabular-nums' }}>{numFmt(d.sal_amt)}</td>
                              <td>
                                <div style={{ display:'flex', alignItems:'center', gap:8, justifyContent:'flex-end' }}>
                                  <div style={{ width:60, height:4, background:'#f3f4f6', borderRadius:2, overflow:'hidden' }}>
                                    <div style={{ height:'100%', width:`${cumWidth}%`, background:cumColor, borderRadius:2 }} />
                                  </div>
                                  <span style={{ minWidth:38, textAlign:'right', fontSize:12, fontVariantNumeric:'tabular-nums', color:'#6b7280' }}>{d.cum_pct}%</span>
                                </div>
                              </td>
                            </tr>
                          );
                        });
                        return rows;
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 사이드 패널 */}
              <div style={{ display:'flex', flexDirection:'column', gap:12 }}>

                {/* TOP 5 */}
                <div style={{ background:'#ffffff', border:'1px solid #e5e7eb', borderRadius:12, padding:'16px', boxShadow:'0 1px 4px rgba(0,0,0,0.05)' }}>
                  <div style={{ fontSize:11, fontWeight:700, color:'#9ca3af', letterSpacing:'0.07em', textTransform:'uppercase', marginBottom:12, display:'flex', alignItems:'center' }}>⭐ TOP 핵심 메뉴 <InfoTip text={"[TOP 핵심 메뉴]\n**매출액** 기준 상위 {#60a5fa}5개{/} 메뉴\nABC 등급과 **무관**하게 전체에서 추출"} /></div>
                  {data.slice(0,5).map((d, i) => {
                    const rankColor = ['#d97706','#6b7280','#92400e','',''][i] || '#9ca3af';
                    return (
                      <div key={d.menu_id} style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 0', borderBottom:'1px solid #f3f4f6' }}>
                        <span style={{ fontSize:11, fontWeight:800, color:rankColor, width:16, textAlign:'center' }}>{i+1}</span>
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ fontSize:13, fontWeight:600, color:'#111827', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{d.menu_nm}</div>
                          <div style={{ fontSize:11, color:'#9ca3af' }}>{numFmt(d.sal_qty)}건 판매</div>
                        </div>
                        <div style={{ textAlign:'right', flexShrink:0 }}>
                          <div style={{ fontSize:13, fontWeight:700, color:'#111827' }}>{numFmt(d.sal_amt)}원</div>
                          <div style={{ fontSize:10, color:'#9ca3af' }}>{d.share_pct}%</div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 등급별 요약 */}
                <div style={{ background:'#ffffff', border:'1px solid #e5e7eb', borderRadius:12, padding:'16px', boxShadow:'0 1px 4px rgba(0,0,0,0.05)' }}>
                  <div style={{ fontSize:11, fontWeight:700, color:'#9ca3af', letterSpacing:'0.07em', textTransform:'uppercase', marginBottom:12, display:'flex', alignItems:'center' }}>📊 등급별 요약 <InfoTip text={"[등급별 분류 기준]\n{#60a5fa}A등급{/}: 누적 **80%** 이내 (핵심)\n{#4ade80}B등급{/}: **80~95%** (일반)\n{#f87171}C등급{/}: **95~100%** (부진)\n[비중 산출]\n비중(%) = 등급별 매출 / **전체 매출** × 100"} /></div>
                  {['A','B','C'].map((grade) => {
                    const g = GRADE[grade];
                    const items = gradeData[grade];
                    const pct = totalAmt ? (items.reduce((s,r)=>s+r.sal_amt,0)/totalAmt*100).toFixed(1) : 0;
                    return (
                      <div key={grade} style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 0', borderBottom:'1px solid #f3f4f6' }}>
                        <span style={{
                          display:'inline-flex', alignItems:'center', justifyContent:'center',
                          width:22, height:22, borderRadius:'50%', background:g.color,
                          color:'#fff', fontSize:11, fontWeight:800, flexShrink:0,
                        }}>{grade}</span>
                        <div style={{ flex:1 }}>
                          <div style={{ fontSize:12, fontWeight:600, color:'#111827' }}>{g.label}</div>
                          <div style={{ fontSize:11, color:'#9ca3af' }}>{items.length}개 메뉴</div>
                        </div>
                        <span style={{ fontSize:14, fontWeight:800, color:g.color }}>{pct}%</span>
                      </div>
                    );
                  })}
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

export default AbcMenuReport;
