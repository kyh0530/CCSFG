/**
 * MarketBasket.jsx – 장바구니/교차구매 분석 (신규 CRM, 크로스셀)
 *
 *   KPI: 분석 거래수, 분석 상품수, 연관규칙 수, 최고 향상도
 *   좌: 빈출 상품 TOP (Bar)
 *   우: 연관규칙(함께 산 상품) 테이블 — 향상도(lift) 순
 *
 * API: GET /api/market-basket/data  (매장 필수)
 */

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt, fmtPct } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const MENU_ID = 'm_market_basket';

const RULE_COLS = [
  { key: 'lhs_nm',     label: '구매 상품 (A)', width: 180 },
  { key: 'rhs_nm',     label: '함께 산 상품 (B)', width: 180 },
  { key: 'pair_cnt',   label: '동시구매', width: 80,  type: 'num', noSum: true },
  { key: 'support',    label: '지지도%',  width: 80,  type: 'num', noSum: true },
  { key: 'confidence', label: '신뢰도%',  width: 80,  type: 'num', noSum: true },
  { key: 'lift',       label: '향상도',   width: 80,  type: 'num', noSum: true },
];

const MarketBasket = ({ user, onClose }) => {
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (m, t = 'info') => { setAlertMsg(m); setAlertType(t); };

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [minSup, setMinSup] = useState(3);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData] = useState(null);

  const doSearch = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      setSearched(true);
      const d = await apiFetchRaw('/api/market-basket/data', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate, min_support_cnt: minSup,
      }, { signal: ctrl.signal });
      setData(d || null);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, minSup]);

  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, doSearch, onClose]);

  const popular = useMemo(() => (data?.popular || []).slice(0, 15).map(p => ({
    ...p, label: (p.gd_nm || '').length > 10 ? p.gd_nm.slice(0, 10) + '…' : p.gd_nm,
  })), [data]);
  const kpi = data?.kpi;

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100vh', overflow:'hidden', position:'relative', background:'#fff' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new:false, search:true, delete:false, save:false, close:true }} onButton={onButton}>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
          <div className="toolbar-date">
            <span>최소 동시구매</span>
            <select value={minSup} onChange={e => setMinSup(Number(e.target.value))}
              style={{ height:28, border:'1px solid #d1d5db', borderRadius:4, padding:'0 8px', fontSize:12 }}>
              <option value={2}>2건↑</option><option value={3}>3건↑</option>
              <option value={5}>5건↑</option><option value={10}>10건↑</option>
            </select>
          </div>
        </PageToolbar>
      </div>

      <div style={{ flex:1, minHeight:0, overflow:'auto', background:'#f3f4f6', padding:'6px 16px' }}>
        <div style={st.header}>
          <div style={st.headerTitle}>
            🧺 장바구니 / 교차구매 분석
            <InfoTip text={"[장바구니 / 교차구매 분석]\n같은 영수증에서 **함께 구매되는 상품쌍**을 찾아 {#60a5fa}크로스셀·번들·진열{/}에 활용합니다.\n\n[핵심 지표]\n· **지지도** = 두 상품 동시구매 비율(전체 거래 대비)\n· **신뢰도** = A 구매자 중 B도 산 비율\n· {#4ade80}향상도(lift){/} = 우연 대비 동시구매 강도\n  → {#4ade80}1 초과{/} 연관성↑ · {#fbbf24}2 이상{/} 강한 연관\n\n[성능]\n빈출 상품 **TOP-N** 내에서만 분석(조합 폭 제한)"} />
            <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8 }}>Market Basket Analysis</span>
          </div>
          <span style={st.chip}>{dates.fromDate} ~ {dates.toDate}</span>
        </div>

        {!searched ? (
          <div style={st.emptyMsg}>브랜드·매장 선택 후 조회하세요.</div>
        ) : !kpi || kpi.total_tx === 0 ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          <>
            <div style={st.kpiRow}>
              <Kpi label="분석 거래수" value={numFmt(kpi.total_tx) + '건'} accent="#2563eb"
                tip={"[분석 거래수]\n기간 내 **고유 거래(영수증)** 수\n지지도 계산의 분모"} />
              <Kpi label="분석 상품수" value={numFmt(kpi.product_cnt) + '개'} accent="#059669"
                tip={"[분석 상품수]\n거래 출현 빈도 상위 **TOP-N** 상품\n이 상품들 안에서만 쌍을 분석(성능·조합 폭 제한)"} />
              <Kpi label="연관규칙 수" value={numFmt(kpi.rule_cnt) + '개'} accent="#7c3aed"
                tip={"[연관규칙 수]\n**최소 동시구매** 기준을 만족하는 상품쌍 수\n많을수록 교차구매 패턴이 다양"} />
              <Kpi label="최고 향상도" value={kpi.max_lift + '배'} accent="#ef4444"
                tip={"[최고 향상도]\n가장 강한 연관 상품쌍의 **lift**\n{#4ade80}1 초과{/} 우연보다 자주 함께 구매 · {#fbbf24}2 이상{/} 강한 연관"} />
            </div>

            <div style={{ display:'grid', gridTemplateColumns:'1fr 1.4fr', gap:10 }}>
              <div style={st.card}>
                <CardHead title="🔥 빈출 상품 TOP" tip={"[빈출 상품]\n**거래(영수증) 출현 빈도** 상위 상품\n막대 길이 = 해당 상품이 포함된 거래 수"} desc="막대=거래 출현수" />
                <div style={{ flex:1, minHeight:0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={popular} layout="vertical" margin={{ top:5, right:20, bottom:0, left:10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize:9 }} />
                      <YAxis type="category" dataKey="label" tick={{ fontSize:9 }} width={90} />
                      <Tooltip formatter={v => numFmt(v) + '건'} contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }} />
                      <Bar dataKey="tx_cnt" name="거래수" radius={[0,3,3,0]}>
                        {popular.map((_, i) => <Cell key={i} fill="#3b82f6" />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div style={{ ...st.card, height:'auto' }}>
                <CardHead title={`🔗 연관규칙 (${numFmt(kpi.rule_cnt)})`}
                  tip={"[연관규칙 보는 법]\n**A를 산 고객이 B도 구매**한 패턴 (향상도 높은 순)\n\n[컬럼 설명]\n· **구매 상품(A)** — 기준 상품\n· **함께 산 상품(B)** — 같은 영수증에서 함께 구매된 상품\n· {#60a5fa}동시구매{/} — A·B를 함께 산 거래 건수\n· {#60a5fa}지지도%{/} — 전체 거래 중 A·B 동시구매 비율\n· {#60a5fa}신뢰도%{/} — A 구매자 중 B도 구매한 비율\n· {#4ade80}향상도{/} — 우연 대비 동시구매 강도\n   ({#4ade80}1 초과{/} 연관↑ · {#fbbf24}2 이상{/} 강함)\n\n[활용] 신뢰도·향상도 높은 쌍 → **번들·진열·교차 쿠폰** 설계"} desc="향상도 내림차순" />
                <div style={{ height: 360 }}>
                  <DataGrid menuId={MENU_ID} gridId="dw_rules" columns={RULE_COLS}
                    data={data.rules || []} excelName="연관규칙"
                    emptyMessage="기준을 만족하는 연관규칙이 없습니다." />
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

const Kpi = ({ label, value, accent, tip }) => (
  <div style={st.kpiCard}>
    <div style={{ ...st.kpiAccent, background: accent }} />
    <div style={st.kpiLabel}>{label}{tip && <InfoTip text={tip} />}</div>
    <div style={st.kpiValue}>{value}</div>
  </div>
);
const CardHead = ({ title, tip, desc }) => (
  <div style={st.cardHeader}><div>
    <div style={st.cardTitle}>{title}{tip && <InfoTip text={tip} />}</div>
    <div style={st.cardDesc}>{desc}</div>
  </div></div>
);

const st = {
  emptyMsg: { display:'flex', alignItems:'center', justifyContent:'center', height:'100%', fontSize:14, color:'#9ca3af' },
  header: { display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:3, borderBottom:'1px solid #e5e7eb', marginBottom:6 },
  headerTitle: { fontSize:20, fontWeight:800, letterSpacing:-0.5, color:'#111827', display:'flex', alignItems:'center', gap:6 },
  chip: { fontSize:11, fontWeight:500, color:'#4b5563', background:'#eef0f4', padding:'4px 10px', borderRadius:16 },
  kpiRow: { display:'grid', gridTemplateColumns:'repeat(4, 1fr)', gap:10, marginBottom:8 },
  kpiCard: { background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12, padding:'13px 12px 11px', boxShadow:'0 1px 3px rgba(0,0,0,.05)', position:'relative', overflow:'visible' },
  kpiAccent: { position:'absolute', top:0, left:0, right:0, height:3, borderRadius:'12px 12px 0 0' },
  kpiLabel: { fontSize:10, color:'#9ca3af', fontWeight:500, marginBottom:3, display:'flex', alignItems:'center' },
  kpiValue: { fontFamily:"'DM Sans','Noto Sans KR',sans-serif", fontSize:20, fontWeight:700, letterSpacing:-0.5, lineHeight:1 },
  card: { background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12, padding:'14px 16px', boxShadow:'0 1px 3px rgba(0,0,0,.05)', display:'flex', flexDirection:'column', minHeight:0, height:420, overflow:'visible' },
  cardHeader: { display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:10, flexShrink:0 },
  cardTitle: { fontSize:13, fontWeight:700, display:'flex', alignItems:'center', gap:5 },
  cardDesc: { fontSize:10.5, color:'#9ca3af', marginTop:1 },
};

export default MarketBasket;
