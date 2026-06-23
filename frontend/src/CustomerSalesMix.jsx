/**
 * CustomerSalesMix.jsx – 고객 매출믹스 대시보드 (신규 CRM 분석)
 *
 * "누가 매출을 만드는가"를 다축으로 분석:
 *   1) KPI 5장: 총매출, 회원매출비중, 회원수, 회원객단가, 신규회원매출비중
 *   2) 회원 vs 비회원 (도넛) + 등급별 매출·인원 (Bar)
 *   3) 성별×연령대 매출 (Stacked Bar) + 신규 vs 기존 회원 (도넛)
 *   4) 고객 집중도 Pareto (Composed) + 등급×상품대분류 교차표 (Heatmap)
 *
 * API: GET /api/customer-salesmix/data  (매장 필수)
 */

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt, shortAmt, fmtMan, fmtPct } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';
import {
  ComposedChart, BarChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, Cell, PieChart, Pie,
} from 'recharts';

const MENU_ID = 'm_customer_salesmix';

const GRADE_COLORS = ['#2563eb', '#7c3aed', '#059669', '#f59e0b', '#ef4444', '#0891b2', '#db2777', '#65a30d'];

// ════════════════════════════════════════════
const CustomerSalesMix = ({ user, onClose }) => {
  const searchCtrlRef = useRef(null);
  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData] = useState(null);

  const doSearch = useCallback(async () => {
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    setLoading(true);
    try {
      setSearched(true);
      const params = {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      };
      const result = await apiFetchRaw('/api/customer-salesmix/data', params, { signal: ctrl.signal });
      setData(result || null);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, doSearch, onClose]);

  const hasData = data && data.kpi && data.kpi.total_amt > 0;

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100vh',
                  overflow:'hidden', position:'relative', background:'#fff' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new:false, search:true, delete:false, save:false, close:true }}
          onButton={onButton}
        >
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
        </PageToolbar>
      </div>

      <div style={{ flex:1, minHeight:0, overflow:'auto', background:'#f3f4f6', padding:'6px 16px' }}>
        {/* ── 타이틀 (항상 표시) ── */}
        <div style={st.header}>
          <div style={st.headerTitle}>
            👥 고객 매출믹스 대시보드
            <InfoTip text={"매출을 **누가 만드는가**를 {#60a5fa}고객 관점{/}으로 해부합니다.\n\n[분석 축]\n· **회원 vs 비회원** 매출 비중\n· {#4ade80}등급별{/} 매출·인원·객단가\n· **성별·연령대** 매출 믹스\n· {#fbbf24}신규 vs 기존{/} 회원 기여\n· **고객 집중도(Pareto)** — 상위 고객 매출 점유\n· 등급 × 상품 대분류 교차\n\n회원 비중·단골 집중도가 {#4ade80}높을수록{/} CRM 기반 안정 매출"} />
            <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>Customer Sales-Mix Dashboard</span>
          </div>
          <div style={{ display:'flex', gap:8 }}>
            <span style={st.chip}>{dates.fromDate} ~ {dates.toDate}</span>
          </div>
        </div>

        {!searched ? (
          <div style={st.emptyMsg}>브랜드·매장 선택 후 조회 버튼을 눌러주세요.</div>
        ) : !hasData ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          <>
            <KpiRow kpi={data.kpi} />
            <div style={st.topRow}>
              <MemberMixChart data={data.member_mix} kpi={data.kpi} />
              <GradeChart data={data.grade} />
            </div>
            <div style={st.topRow}>
              <GenderAgeChart data={data.gender_age} />
              <NewVsExistingChart data={data.new_vs_existing} />
            </div>
            <div style={st.topRow}>
              <ParetoChart data={data.pareto} kpi={data.kpi} />
              <GradeCategoryTable cross={data.grade_category} />
            </div>
          </>
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};


// ════════════════════════════════════════════ KPI
const KpiRow = ({ kpi }) => {
  const cards = [
    { label: '총 매출', value: fmtMan(kpi.total_amt), accent: '#2563eb',
      sub: `${numFmt(kpi.member_custs)}명 회원 구매`,
      tooltip: '[총 매출]\n조회 기간·매장의 **전체 실매출**(b_real_amt) 합계\n회원·비회원 모두 포함' },
    { label: '회원 매출 비중', value: fmtPct(kpi.member_amt_pct), accent: '#7c3aed',
      sub: `회원 ${fmtMan(kpi.member_amt)} / 비회원 ${fmtMan(kpi.nonmember_amt)}`,
      tooltip: '[회원 매출 비중]\n회원(cs_id 보유) 매출 ÷ 전체 매출 × 100\n\n{#4ade80}높을수록{/} CRM·멤버십 기반 매출\n{#f87171}낮으면{/} 회원 가입 유도 필요' },
    { label: '구매 회원수', value: numFmt(kpi.member_custs) + '명', accent: '#059669',
      sub: `상위 20%가 매출 ${fmtPct(kpi.top20_share)}`,
      tooltip: '[구매 회원수]\n기간 내 1회 이상 구매한 **고유 회원 수**\n\n상위 20% 점유율이 {#f87171}80%↑{/}이면 소수 단골 의존(파레토)' },
    { label: '회원 객단가', value: fmtMan(kpi.member_ticket), accent: '#f59e0b',
      sub: '회원 매출 ÷ 방문수',
      tooltip: '[회원 객단가]\n회원 매출 ÷ 회원 방문 횟수(영업일 distinct)\n\n비회원 대비 {#4ade80}높으면{/} 멤버십 가치 입증' },
    { label: '신규 회원 매출', value: fmtPct(kpi.new_member_pct), accent: '#ef4444',
      sub: `신규 ${fmtMan(kpi.new_member_amt)}`,
      tooltip: '[신규 회원 매출 비중]\n가입일(cs_bsn_fm_dt)이 조회기간 내인 **신규 회원**의 매출 비중\n\n{#4ade80}높으면{/} 신규 유입 활발\n{#fbbf24}낮으면{/} 기존 단골 위주' },
  ];
  return (
    <div style={st.kpiRow}>
      {cards.map((c, i) => (
        <div key={i} style={st.kpiCard}>
          <div style={{ ...st.kpiAccent, background: c.accent }} />
          <div style={st.kpiLabel}>{c.label}<InfoTip text={c.tooltip} /></div>
          <div style={st.kpiValue}>{c.value}</div>
          <div style={st.kpiSub}>{c.sub}</div>
        </div>
      ))}
    </div>
  );
};


// ════════════════════════════════════════════ 회원 vs 비회원 도넛
const MEMBER_COLORS = ['#2563eb', '#cbd5e1'];
const MemberMixChart = ({ data, kpi }) => (
  <div style={st.card}>
    <CardHead title="🪪 회원 vs 비회원 매출"
      tip={"매출을 **회원/비회원**으로 구분\n회원 비중이 {#4ade80}클수록{/} 고객 식별·CRM 활용 가능 매출"}
      desc="회원 식별(cs_id) 매출 비중" />
    <div style={{ flex:1, minHeight:0, display:'flex', alignItems:'center' }}>
      <div style={{ flex:'0 0 55%', height:'100%' }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="amt" nameKey="name" cx="50%" cy="50%"
                 innerRadius="45%" outerRadius="80%" paddingAngle={2}
                 label={({ name, percent }) => percent > 0.04 ? `${name} ${(percent*100).toFixed(0)}%` : ''}
                 labelLine={false} fontSize={10}>
              {data.map((_, i) => <Cell key={i} fill={MEMBER_COLORS[i % MEMBER_COLORS.length]} />)}
            </Pie>
            <Tooltip formatter={v => shortAmt(v) + '원'} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div style={{ flex:1, padding:'0 8px' }}>
        {data.map((r, i) => (
          <div key={i} style={{ display:'flex', alignItems:'center', gap:8, marginBottom:10 }}>
            <span style={{ width:8, height:8, borderRadius:2, background:MEMBER_COLORS[i], flexShrink:0 }} />
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:11, fontWeight:600, color:'#111827' }}>{r.name}</div>
              <div style={{ fontSize:10, color:'#6b7280' }}>{shortAmt(r.amt)}원</div>
            </div>
          </div>
        ))}
        <div style={{ marginTop:6, fontSize:10, color:'#9ca3af' }}>회원 객단가 {fmtMan(kpi.member_ticket)}</div>
      </div>
    </div>
  </div>
);


// ════════════════════════════════════════════ 등급별 매출/인원
const GradeChart = ({ data }) => {
  const chartData = useMemo(() => (data || []).map(r => ({ ...r, label: r.csmr_nm })), [data]);
  return (
    <div style={st.card}>
      <CardHead title="🏷 등급별 매출·인원"
        tip={"고객 **등급(csmr_id)별** 매출과 인원\n특정 등급에 매출이 {#fbbf24}편중{/}되면 등급 정책 재점검"}
        desc="막대=매출 / 선=인원" />
      <div style={{ flex:1, minHeight:0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top:5, right:10, bottom:0, left:0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
            <XAxis dataKey="label" tick={{ fontSize:9 }} />
            <YAxis yAxisId="left" tick={{ fontSize:9 }} tickFormatter={v => fmtMan(v)} />
            <YAxis yAxisId="right" orientation="right" tick={{ fontSize:9 }} />
            <Tooltip formatter={(v, n) => n === '인원' ? numFmt(v) + '명' : shortAmt(v) + '원'}
                     contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }} />
            <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize:10 }} />
            <Bar yAxisId="left" dataKey="amt" name="매출" radius={[3,3,0,0]}>
              {chartData.map((_, i) => <Cell key={i} fill={GRADE_COLORS[i % GRADE_COLORS.length]} />)}
            </Bar>
            <Line yAxisId="right" dataKey="custs" name="인원" type="monotone"
                  stroke="#111827" strokeWidth={2} dot={{ r:3, fill:'#fff', stroke:'#111827', strokeWidth:2 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};


// ════════════════════════════════════════════ 성별×연령대 (Stacked)
const GenderAgeChart = ({ data }) => (
  <div style={st.card}>
    <CardHead title="🎯 성별·연령대 매출 믹스"
      tip={"**연령대 × 성별** 매출 분포\n주력 고객층을 파악해 {#60a5fa}타깃 마케팅{/}에 활용\n생년(cs_bir_yr)·성별(cs_sex) 미상은 별도 표기"}
      desc="막대=연령대별 매출 (남/여 적층)" />
    <div style={{ flex:1, minHeight:0 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top:5, right:10, bottom:0, left:0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
          <XAxis dataKey="band" tick={{ fontSize:9 }} />
          <YAxis tick={{ fontSize:9 }} tickFormatter={v => fmtMan(v)} />
          <Tooltip formatter={v => shortAmt(v) + '원'}
                   contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }} />
          <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize:10 }} />
          <Bar dataKey="male_amt" name="남" stackId="a" fill="#3b82f6" />
          <Bar dataKey="female_amt" name="여" stackId="a" fill="#ec4899" />
          <Bar dataKey="etc_amt" name="기타" stackId="a" fill="#cbd5e1" radius={[3,3,0,0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  </div>
);


// ════════════════════════════════════════════ 신규 vs 기존 도넛
const NEW_COLORS = ['#6366f1', '#10b981'];
const NewVsExistingChart = ({ data }) => {
  const totalCusts = data.reduce((s, r) => s + (r.custs || 0), 0);
  const totalAmt = data.reduce((s, r) => s + (r.amt || 0), 0);
  return (
    <div style={st.card}>
      <CardHead title="🌱 신규 vs 기존 회원 기여"
        tip={"가입일 기준 **신규/기존 회원**의 매출·인원 기여\n신규 비중 {#4ade80}상승{/}=유입 활발, 기존 비중 {#60a5fa}높음{/}=단골 안정"}
        desc="가입일(cs_bsn_fm_dt) 조회기간 내=신규" />
      <div style={{ flex:1, minHeight:0, display:'flex', alignItems:'center' }}>
        <div style={{ flex:'0 0 55%', height:'100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="amt" nameKey="name" cx="50%" cy="50%"
                   innerRadius="45%" outerRadius="80%" paddingAngle={2}
                   label={({ name, percent }) => percent > 0.04 ? `${name} ${(percent*100).toFixed(0)}%` : ''}
                   labelLine={false} fontSize={10}>
                {data.map((_, i) => <Cell key={i} fill={NEW_COLORS[i % NEW_COLORS.length]} />)}
              </Pie>
              <Tooltip formatter={v => shortAmt(v) + '원'} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div style={{ flex:1, padding:'0 8px' }}>
          {data.map((r, i) => {
            const aPct = totalAmt > 0 ? (r.amt / totalAmt * 100).toFixed(1) : 0;
            const cPct = totalCusts > 0 ? (r.custs / totalCusts * 100).toFixed(1) : 0;
            return (
              <div key={i} style={{ display:'flex', alignItems:'center', gap:8, marginBottom:10 }}>
                <span style={{ width:8, height:8, borderRadius:2, background:NEW_COLORS[i], flexShrink:0 }} />
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:11, fontWeight:600, color:'#111827' }}>{r.name}</div>
                  <div style={{ fontSize:10, color:'#6b7280' }}>{numFmt(r.custs)}명({cPct}%) · {shortAmt(r.amt)}({aPct}%)</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};


// ════════════════════════════════════════════ 고객 집중도 Pareto
const ParetoChart = ({ data, kpi }) => {
  const chartData = useMemo(() => (data || []).map(r => ({ ...r, label: `상위 ${r.decile}%` })), [data]);
  return (
    <div style={st.card}>
      <CardHead title="📐 고객 집중도 (파레토)"
        tip={"회원을 매출 **내림차순**으로 정렬했을 때 누적 점유율 곡선\n상위 20%가 매출의 {#f87171}80%↑{/}이면 소수 단골 의존(80/20 법칙)"}
        desc={`상위 10% → ${fmtPct(kpi.top10_share)} · 상위 20% → ${fmtPct(kpi.top20_share)}`} />
      <div style={{ flex:1, minHeight:0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top:5, right:10, bottom:0, left:0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
            <XAxis dataKey="label" tick={{ fontSize:9 }} />
            <YAxis tick={{ fontSize:9 }} tickFormatter={v => v + '%'} domain={[0, 100]} />
            <Tooltip formatter={v => v + '%'}
                     contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }} />
            <Line dataKey="cum_pct" name="누적 매출 점유율" type="monotone"
                  stroke="#2563eb" strokeWidth={2.5} dot={{ r:3, fill:'#fff', stroke:'#2563eb', strokeWidth:2 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};


// ════════════════════════════════════════════ 등급 × 대분류 교차표 (Heatmap)
const GradeCategoryTable = ({ cross }) => {
  const { categories = [], matrix = [] } = cross || {};
  const maxCell = useMemo(() => {
    let mx = 0;
    matrix.forEach(r => r.cells.forEach(v => { if (v > mx) mx = v; }));
    return mx || 1;
  }, [matrix]);

  const bg = (v) => {
    if (!v) return 'transparent';
    const t = v / maxCell;
    return `rgba(37, 99, 235, ${0.08 + t * 0.62})`;
  };

  return (
    <div style={st.card}>
      <CardHead title="🧩 등급 × 상품 대분류 교차"
        tip={"**어떤 등급이 어떤 상품군을 사는가**\n색이 {#60a5fa}진할수록{/} 해당 등급×분류 매출 큼 → 등급별 추천·번들 마케팅 근거"}
        desc="셀=매출(만원), 진할수록 큼 · 상위 8개 대분류" />
      <div style={{ flex:1, minHeight:0, overflow:'auto' }}>
        {matrix.length === 0 ? (
          <div style={{ ...st.emptyMsg, height:'100%' }}>분류 매출 데이터 없음</div>
        ) : (
          <table style={{ borderCollapse:'collapse', width:'100%', fontSize:10 }}>
            <thead>
              <tr>
                <th style={st.thLeft}>등급 \ 대분류</th>
                {categories.map(c => <th key={c} style={st.th}>{c}</th>)}
                <th style={st.th}>합계</th>
              </tr>
            </thead>
            <tbody>
              {matrix.map((row, ri) => (
                <tr key={ri}>
                  <td style={st.tdGrade}>{row.grade}</td>
                  {row.cells.map((v, ci) => (
                    <td key={ci} style={{ ...st.tdCell, background: bg(v) }}>
                      {v ? fmtMan(v) : '·'}
                    </td>
                  ))}
                  <td style={{ ...st.tdCell, fontWeight:700 }}>{fmtMan(row.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};


// ════════════════════════════════════════════ 카드 헤더 공통
const CardHead = ({ title, tip, desc }) => (
  <div style={st.cardHeader}>
    <div>
      <div style={st.cardTitle}>{title}{tip && <InfoTip text={tip} />}</div>
      <div style={st.cardDesc}>{desc}</div>
    </div>
  </div>
);


// ════════════════════════════════════════════ 스타일
const st = {
  emptyMsg: { display:'flex', alignItems:'center', justifyContent:'center', height:'100%', fontSize:14, color:'#9ca3af' },
  header: { display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:3, borderBottom:'1px solid #e5e7eb', marginBottom:6 },
  headerTitle: { fontSize:20, fontWeight:800, letterSpacing:-0.5, color:'#111827', display:'flex', alignItems:'center', gap:6 },
  chip: { fontSize:11, fontWeight:500, color:'#4b5563', background:'#eef0f4', padding:'4px 10px', borderRadius:16 },
  kpiRow: { display:'grid', gridTemplateColumns:'repeat(5, 1fr)', gap:10, marginBottom:8 },
  kpiCard: { background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12, padding:'13px 12px 11px', boxShadow:'0 1px 3px rgba(0,0,0,.05)', position:'relative', overflow:'visible' },
  kpiAccent: { position:'absolute', top:0, left:0, right:0, height:3, borderRadius:'12px 12px 0 0' },
  kpiLabel: { fontSize:10, color:'#9ca3af', fontWeight:500, marginBottom:3, display:'flex', alignItems:'center' },
  kpiValue: { fontFamily:"'DM Sans','Noto Sans KR',sans-serif", fontSize:20, fontWeight:700, letterSpacing:-0.5, lineHeight:1 },
  kpiSub: { fontSize:10, marginTop:3, fontWeight:500, color:'#4b5563' },
  topRow: { display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:8 },
  card: { background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12, padding:'14px 16px', boxShadow:'0 1px 3px rgba(0,0,0,.05)', display:'flex', flexDirection:'column', minHeight:0, height:280, overflow:'visible' },
  cardHeader: { display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:10, flexShrink:0 },
  cardTitle: { fontSize:13, fontWeight:700, display:'flex', alignItems:'center', gap:5 },
  cardDesc: { fontSize:10.5, color:'#9ca3af', marginTop:1 },
  th: { padding:'4px 6px', borderBottom:'2px solid #e5e7eb', color:'#6b7280', fontWeight:600, textAlign:'right', whiteSpace:'nowrap' },
  thLeft: { padding:'4px 6px', borderBottom:'2px solid #e5e7eb', color:'#6b7280', fontWeight:600, textAlign:'left', whiteSpace:'nowrap' },
  tdGrade: { padding:'4px 6px', borderBottom:'1px solid #f1f5f9', fontWeight:600, color:'#111827', whiteSpace:'nowrap' },
  tdCell: { padding:'4px 6px', borderBottom:'1px solid #f1f5f9', textAlign:'right', color:'#374151', whiteSpace:'nowrap' },
};

export default CustomerSalesMix;
