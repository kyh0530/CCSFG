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
import { numFmt } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const MENU_ID = 'm_market_basket';

// 향상도(lift) → 초보자용 별점(★). 우연 대비 얼마나 자주 함께 팔리는지의 강도.
const strengthStars = (lift) => {
  const n = lift >= 4 ? 3 : lift >= 2 ? 2 : 1;
  return '★'.repeat(n) + '☆'.repeat(3 - n);
};

// 전문용어(지지도/신뢰도/향상도) 대신 쉬운 말 + 자연어/별점으로 표시
const RULE_COLS = [
  { key: 'lhs_nm',     label: '이 상품을 사면', width: 185 },
  { key: 'rhs_nm',     label: '함께 삽니다',    width: 185, format: v => '→ ' + v },
  { key: 'lhs_tx',     label: '총 구매횟수',    width: 95,  type: 'num', noSum: true },
  { key: 'pair_cnt',   label: '함께 산 횟수',   width: 95,  type: 'num', noSum: true },
  { key: 'confidence', label: '함께 살 확률',   width: 95,  type: 'num', noSum: true, format: v => Math.round(v) + '%' },
  { key: 'lift',       label: '추천 강도',      width: 85,  type: 'num', noSum: true, format: v => strengthStars(v) },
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
  const [excludeZero, setExcludeZero] = useState(true);
  const [excludeOpt, setExcludeOpt] = useState(true);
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
        exclude_zero: excludeZero, exclude_opt: excludeOpt,
      }, { signal: ctrl.signal });
      setData(d || null);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, minSup, excludeZero, excludeOpt]);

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
  // 볼륨(함께 산 횟수) × 궁합(향상도) 균형 점수로 뽑은 상위 추천 조합 3개 → 자연어 배너
  const highlights = useMemo(() => [...(data?.rules || [])]
    .sort((a, b) => (b.pair_cnt * b.lift) - (a.pair_cnt * a.lift)).slice(0, 3), [data]);
  // 초보자 기본 정렬: 실제로 함께 많이 팔린 순(열 제목 클릭으로 변경 가능)
  const rulesForGrid = useMemo(() => [...(data?.rules || [])]
    .sort((a, b) => b.pair_cnt - a.pair_cnt), [data]);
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
          <label className="toolbar-date" style={{ cursor:'pointer', userSelect:'none' }}>
            <input type="checkbox" checked={excludeZero}
              onChange={e => setExcludeZero(e.target.checked)}
              style={{ cursor:'pointer', margin:0 }} />
            <span>0원상품 제외</span>
          </label>
          <label className="toolbar-date" style={{ cursor:'pointer', userSelect:'none' }}
            title="L 사이즈업 등 옵션하위 상품(gd_opt_yn=Y) 제외">
            <input type="checkbox" checked={excludeOpt}
              onChange={e => setExcludeOpt(e.target.checked)}
              style={{ cursor:'pointer', margin:0 }} />
            <span>옵션상품 제외</span>
          </label>
        </PageToolbar>
      </div>

      <div style={{ flex:1, minHeight:0, overflow:'auto', background:'#f3f4f6', padding:'6px 16px' }}>
        <div style={st.header}>
          <div style={st.headerTitle}>
            🧺 함께 잘 팔리는 상품 찾기
            <InfoTip text={"[이 화면은?]\n같은 영수증에 **함께 담기는 상품 짝**을 찾아 드려요.\n\n· **왼쪽** — 많이 팔리는 상품\n· **오른쪽** — 함께 사면 좋은 상품 조합\n\n💡 표 위의 추천을 그대로 **세트·진열·쿠폰**에 활용하시면 됩니다."} />
            <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8 }}>Market Basket Analysis</span>
          </div>
          <span style={st.chip}>{dates.fromDate} ~ {dates.toDate}</span>
        </div>
        <div style={st.guide}>
          왼쪽은 <b style={{ color:'#374151' }}>많이 팔리는 상품</b>, 오른쪽은 <b style={{ color:'#374151' }}>함께 사면 좋은 상품 조합</b>이에요. 아래 <b style={{ color:'#b45309' }}>💡 추천</b>을 그대로 써 보세요.
        </div>

        {!searched ? (
          <div style={st.emptyMsg}>브랜드·매장 선택 후 조회하세요.</div>
        ) : !kpi || kpi.total_tx === 0 ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          <>
            <div style={st.kpiRow}>
              <Kpi label="살펴본 영수증" value={numFmt(kpi.total_tx) + '건'} accent="#2563eb"
                tip={"[살펴본 영수증]\n이 기간에 발생한 **거래(영수증)** 건수예요.\n이만큼의 장바구니를 들여다봤습니다."} />
              <Kpi label="인기 상품" value={numFmt(kpi.product_cnt) + '개'} accent="#059669"
                tip={"[인기 상품]\n가장 많이 팔린 **상위 상품**만 골라 분석했어요.\n(전부 보면 너무 느려서 인기 상품 위주로 봅니다)"} />
              <Kpi label="발견한 조합" value={numFmt(kpi.rule_cnt) + '개'} accent="#7c3aed"
                tip={"[발견한 조합]\n**함께 자주 팔리는 상품 짝**을 이만큼 찾았어요.\n오른쪽 표에서 확인할 수 있습니다."} />
              <Kpi label="최고 궁합" value={strengthStars(kpi.max_lift) + '  ' + kpi.max_lift + '배'} accent="#ef4444"
                tip={"[최고 궁합]\n가장 잘 붙는 짝은 우연히 함께 팔릴 때보다 **" + kpi.max_lift + "배** 더 자주 함께 팔려요.\n★가 많을수록 강한 짝({#fbbf24}★★★{/}=아주 강함)."} />
            </div>

            {highlights.length > 0 && (
              <div style={st.tipBanner}>
                <div style={st.tipBannerTitle}>💡 이렇게 해보세요 — 가장 잘 팔리는 조합</div>
                <div style={st.tipList}>
                  {highlights.map((r, i) => (
                    <div key={i} style={st.tipItem}>
                      <span style={st.tipRank}>{i + 1}</span>
                      <span>
                        <b>{r.lhs_nm}</b> 산 고객 <b style={{ color:'#2563eb' }}>{Math.round(r.confidence)}%</b>가 <b>{r.rhs_nm}</b>도 함께 구매
                        <span style={st.tipAction}> → 세트로 묶거나 나란히 진열해 보세요</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display:'grid', gridTemplateColumns:'1fr 1.4fr', gap:10 }}>
              <div style={st.card}>
                <CardHead title="🔥 많이 팔리는 상품" tip={"[많이 팔리는 상품]\n**막대가 길수록** 많이 팔린 상품이에요.\n(몇 건의 영수증에 담겼는지를 보여줍니다)"} desc="막대가 길수록 많이 팔림" />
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
                <CardHead title="🛒 함께 잘 팔리는 조합"
                  tip={"[표 보는 법]\n**\"이 상품을 사면 → 이것도 삽니다\"** 형태로, 실제로 함께 팔린 상품 짝이에요.\n\n· **총 구매횟수** — 왼쪽 상품이 전체 기간 팔린 거래(영수증) 수\n· **함께 산 횟수** — 그 중 오른쪽 상품과 같은 영수증에 담긴 횟수\n· **함께 살 확률** — 함께 산 횟수 ÷ 총 구매횟수 (왼쪽 산 손님 100명 중 몇 명이 오른쪽도)\n· **추천 강도(★)** — 우연보다 얼마나 자주 붙는지 ({#fbbf24}★★★{/} 아주 강함)\n\n[활용] ★ 많고 함께 산 횟수 큰 짝 → **세트·진열·쿠폰**에 활용\n열 제목을 누르면 정렬을 바꿀 수 있어요."} desc="함께 많이 팔린 순 · 열 제목 클릭으로 정렬" />
                <div style={{ height: 360 }}>
                  <DataGrid menuId={MENU_ID} gridId="dw_rules" columns={RULE_COLS}
                    data={rulesForGrid} excelName="함께_잘_팔리는_조합"
                    emptyMessage="함께 팔리는 상품 짝을 찾지 못했어요. 기간을 넓혀 보세요." />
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
  guide: { fontSize:12.5, color:'#6b7280', marginBottom:8 },
  tipBanner: { background:'#fffaf0', border:'1px solid #fde68a', borderRadius:12, padding:'10px 14px', marginBottom:8 },
  tipBannerTitle: { fontSize:12.5, fontWeight:700, color:'#b45309', marginBottom:6 },
  tipList: { display:'flex', flexDirection:'column', gap:5 },
  tipItem: { fontSize:13, color:'#374151', display:'flex', alignItems:'center', gap:8, lineHeight:1.5 },
  tipRank: { flexShrink:0, width:18, height:18, borderRadius:'50%', background:'#f59e0b', color:'#fff', fontSize:11, fontWeight:700, display:'flex', alignItems:'center', justifyContent:'center' },
  tipAction: { color:'#059669', fontWeight:600 },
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
