/**
 * CustomerVisit.jsx – 고객 방문분석 (PB w_customer_shop_rtv 포팅)
 *
 *   회원 방문(customer_entry) 다축 분석:
 *   KPI + 탭(고객별 / 매장별 / 일자별 / 세부내역)
 *   일자별·매장별 탭은 차트 동반. 단일 스크롤(그리드 내부).
 *
 * API: GET /api/customer-visit/data, /detail
 */

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt, fmtW, fmtMan, fmtPct, shortAmt } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, Cell,
} from 'recharts';

const MENU_ID = 'm_customer_visit';
const dateFmt = (v) => (v ? String(v).slice(0, 10) : '');
const dtFmt = (v) => (v ? String(v).slice(0, 16).replace('T', ' ') : '');

const CUST_COLS = [
  { key: 'cs_id', label: '고객ID', width: 80 },
  { key: 'cs_nm', label: '고객명', width: 90 },
  { key: 'csmr_nm', label: '등급', width: 90 },
  { key: 'cs_mst_tel', label: '전화', width: 120 },
  { key: 'visit_days', label: '방문일수', width: 75, type: 'num', noSum: true },
  { key: 'visit_cnt', label: '방문수', width: 70, type: 'num', noSum: true },
  { key: 'amt', label: '구매금액', width: 100, type: 'num' },
  { key: 'avg_ticket', label: '객단가', width: 90, type: 'num', noSum: true },
  { key: 'add_pnt', label: '적립P', width: 80, type: 'num' },
  { key: 'use_pnt', label: '사용P', width: 80, type: 'num' },
  { key: 'last_visit', label: '최종방문', width: 100, align: 'center', format: dateFmt },
];
const SHOP_COLS = [
  { key: 'shop_nm', label: '매장', width: 160 },
  { key: 'cust_cnt', label: '고객수', width: 80, type: 'num', noSum: true },   // 고유 회원 수 — 더하면 같은 회원이 겹침(위 카드 값이 맞음)
  { key: 'cust_pct', label: '고객비중%', width: 80, type: 'num', noSum: true },
  { key: 'visit_cnt', label: '방문수', width: 80, type: 'num' },
  { key: 'amt', label: '매출', width: 110, type: 'num' },
  { key: 'amt_pct', label: '매출비중%', width: 80, type: 'num', noSum: true },
  { key: 'add_pnt', label: '적립P', width: 80, type: 'num' },
  { key: 'use_pnt', label: '사용P', width: 80, type: 'num' },
];
const DAY_COLS = [
  { key: 'bsn_dt', label: '일자', width: 110, align: 'center' },
  { key: 'cust_cnt', label: '고객수', width: 80, type: 'num', noSum: true },   // 고유 회원 수 — 더하면 같은 회원이 겹침(위 카드 값이 맞음)
  { key: 'visit_cnt', label: '방문수', width: 80, type: 'num' },
  { key: 'amt', label: '매출', width: 120, type: 'num' },
  { key: 'add_pnt', label: '적립P', width: 90, type: 'num' },
  { key: 'use_pnt', label: '사용P', width: 90, type: 'num' },
];
const DETAIL_COLS = [
  { key: 'bsn_dt', label: '방문일', width: 100, align: 'center', format: dateFmt },
  { key: 'cs_id', label: '고객ID', width: 80 },
  { key: 'cs_nm', label: '고객명', width: 90 },
  { key: 'cs_mst_tel', label: '전화', width: 120 },
  { key: 'shop_nm', label: '매장', width: 130 },
  { key: 'cse_amt', label: '거래금액', width: 100, type: 'num' },
  { key: 'cse_add_pnt', label: '적립P', width: 80, type: 'num' },
  { key: 'cse_use_pnt', label: '사용P', width: 80, type: 'num' },
  { key: 'cse_cash_amt', label: '현금', width: 90, type: 'num' },
  { key: 'cse_card_amt', label: '카드', width: 90, type: 'num' },
  { key: 'cse_etc_amt', label: '기타', width: 90, type: 'num' },
];

const CustomerVisit = ({ user, onClose }) => {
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
  const [csmrId, setCsmrId] = useState('');
  const [grades, setGrades] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [tab, setTab] = useState('day');

  const [data, setData] = useState(null);
  const [detail, setDetail] = useState(null);

  // 등급 드롭다운
  useEffect(() => {
    if (!filters.s_id) return;
    let alive = true;
    apiFetchRaw('/api/customer-cret/minor-options', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id })
      .then(d => { if (alive) setGrades(d || []); }).catch(() => {});
    return () => { alive = false; };
  }, [filters.h_id, filters.s_id, filters.shop_id]);

  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    try {
      setSearched(true);
      setDetail(null);
      const params = {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate, csmr_id: csmrId,
      };
      const d = await apiFetchRaw('/api/customer-visit/data', params, { signal: ctrl.signal });
      setData(d || null);
      if (tab === 'detail') loadDetail();
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, csmrId, tab]);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/customer-visit/detail', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate, csmr_id: csmrId,
      });
      setDetail(d || null);
      if (d?.truncated) showMsg(`세부내역이 많아 ${numFmt(d.max_rows)}건까지만 표시합니다.`, 'info');
    } catch (e) { showMsg('세부내역 오류: ' + e.message, 'error'); }
    finally { setLoading(false); }
  }, [filters, dates, csmrId]);

  const onTab = (k) => {
    setTab(k);
    if (k === 'detail' && searched && !detail) loadDetail();
  };

  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  const dayChart = useMemo(() => (data?.by_day || []).map(r => ({
    ...r, label: r.bsn_dt ? r.bsn_dt.slice(5) : r.bsn_dt,
  })), [data]);
  const shopChart = useMemo(() => (data?.by_shop || []).slice(0, 15).map(r => ({
    ...r, label: (r.shop_nm || '').length > 8 ? r.shop_nm.slice(0, 8) + '…' : r.shop_nm,
  })), [data]);

  const kpi = data?.kpi;

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100vh', overflow:'hidden', position:'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new:false, search:true, delete:false, save:false, close:true }} onButton={onButton}>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
          <span className="filter-label">등급</span>
          <select value={csmrId} onChange={e => setCsmrId(e.target.value)}
            style={{ height:26, fontSize:12, border:'1px solid #ccc', borderRadius:3, padding:'0 6px', maxWidth:150 }}>
            <option value="">전체</option>
            {grades.map(g => <option key={g.csmr_id} value={g.csmr_id}>{g.csmr_nm}</option>)}
          </select>
        </PageToolbar>
      </div>

      {/* 탭 헤더 */}
      <div className="tab-header">
        {[['day','일자별'],['shop','매장별'],['customer','고객별'],['detail','세부내역']].map(([k, lb]) => (
          <button key={k} type="button" className={`tab-btn ${tab === k ? 'active' : ''}`} onClick={() => onTab(k)}>{lb}</button>
        ))}
        <span style={{ marginLeft:'auto', display:'flex', alignItems:'center', gap:5, fontSize:12, color:'#9ca3af', paddingRight:8 }}>
          <InfoTip text={"[고객 방문분석]\n**회원 방문**(customer_entry) 기준 다축 분석입니다.\n\n· {#60a5fa}방문일수{/} = 방문한 **고유 날짜** 수\n· {#60a5fa}방문수{/} = 거래(영수) 건수\n· {#60a5fa}고객수{/} = **고유 회원** 수\n\n[집계 축]\n· {#4ade80}일자별{/} 방문·매출 추이\n· {#4ade80}매장별{/} 방문량·매출 비교\n· {#4ade80}고객별{/} 방문 빈도·구매·포인트\n\n[제외 처리]\n매장 **'ALL'**(브랜드 단위 조정분)·**본사**·{#f87171}빈 거래(0원·무포인트){/}는 제외하여 실제 매장 방문만 집계합니다."} />
          안내
        </span>
      </div>

      {/* 본문 */}
      <div style={{ flex:1, minHeight:0, overflow:'hidden', display:'flex', flexDirection:'column', background:'#f3f4f6', padding:'8px 12px' }}>
        {!searched ? (
          <div style={st.empty}>브랜드·기간 선택 후 조회하세요.</div>
        ) : !kpi || kpi.visit_custs === 0 ? (
          <div style={st.empty}>조회 결과가 없습니다.</div>
        ) : (
          <>
            {/* KPI */}
            <div style={st.kpiRow}>
              <Kpi label="방문 고객수" value={numFmt(kpi.visit_custs) + '명'} accent="#2563eb"
                tip={"[방문 고객수]\n기간 내 방문(거래)한 **고유 회원** 수\n동일 회원이 여러 번 방문해도 {#60a5fa}1명{/}으로 집계"} />
              <Kpi label="총 방문수" value={numFmt(kpi.total_visits) + '회'} accent="#059669"
                tip={"[총 방문수]\n회원 **거래(영수) 건수** 합계\n같은 날 2회 방문 시 {#60a5fa}2회{/}로 집계 (customer_entry 행 수)"} />
              <Kpi label="인당 평균 방문일" value={kpi.avg_visit_days + '일'} accent="#0891b2"
                tip={"[인당 평균 방문일]\n총 **방문일수**(고유 날짜) ÷ 방문 고객수\n\n값이 {#4ade80}높을수록{/} 자주 찾는 단골 비중↑"} />
              <Kpi label="방문당 객단가" value={fmtW(kpi.avg_ticket)} accent="#f59e0b"
                tip={"[방문당 객단가]\n회원 매출 ÷ **총 방문수**\n1회 방문 시 평균 결제액"} />
              <Kpi label="회원 매출" value={fmtW(kpi.total_amt)} accent="#7c3aed"
                tip={"[회원 매출]\n회원 거래 매출 합계(**cse_amt**)\n비회원·브랜드 조정분은 제외"} />
              <Kpi label="재방문율" value={fmtPct(kpi.revisit_rate)} accent="#ef4444"
                tip={"[재방문율]\n**2일 이상** 방문 회원 ÷ 방문 고객수 × 100\n\n{#4ade80}높을수록{/} 충성 고객 기반, {#f87171}낮으면{/} 일회성 방문 위주"} />
            </div>

            {/* 일자별 차트 */}
            {tab === 'day' && (
              <div style={st.chartCard}>
                <div style={st.chartTitle}>📈 일자별 방문·매출 추이</div>
                <div style={{ flex:1, minHeight:0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={dayChart} margin={{ top:5, right:10, bottom:0, left:0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                      <XAxis dataKey="label" tick={{ fontSize:9 }} />
                      <YAxis yAxisId="l" tick={{ fontSize:9 }} tickFormatter={fmtMan} />
                      <YAxis yAxisId="r" orientation="right" tick={{ fontSize:9 }} />
                      <Tooltip formatter={(v, n) => n === '매출' ? shortAmt(v) + '원' : numFmt(v) + (n === '고객수' ? '명' : '회')}
                        contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }} />
                      <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize:10 }} />
                      <Bar yAxisId="l" dataKey="amt" name="매출" fill="#2563eb" radius={[3,3,0,0]} />
                      <Line yAxisId="r" dataKey="cust_cnt" name="고객수" type="monotone" stroke="#f59e0b" strokeWidth={2} dot={{ r:2 }} />
                      <Line yAxisId="r" dataKey="visit_cnt" name="방문수" type="monotone" stroke="#10b981" strokeWidth={1.5} strokeDasharray="4 2" dot={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* 매장별 차트 */}
            {tab === 'shop' && (
              <div style={st.chartCard}>
                <div style={st.chartTitle}>🏪 매장별 매출·고객수</div>
                <div style={{ flex:1, minHeight:0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={shopChart} margin={{ top:5, right:10, bottom:0, left:0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                      <XAxis dataKey="label" tick={{ fontSize:9 }} />
                      <YAxis yAxisId="l" tick={{ fontSize:9 }} tickFormatter={fmtMan} />
                      <YAxis yAxisId="r" orientation="right" tick={{ fontSize:9 }} />
                      <Tooltip formatter={(v, n) => n === '매출' ? shortAmt(v) + '원' : numFmt(v) + '명'}
                        contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }} />
                      <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize:10 }} />
                      <Bar yAxisId="l" dataKey="amt" name="매출" radius={[3,3,0,0]}>
                        {shopChart.map((_, i) => <Cell key={i} fill="#2563eb" />)}
                      </Bar>
                      <Line yAxisId="r" dataKey="cust_cnt" name="고객수" type="monotone" stroke="#f59e0b" strokeWidth={2} dot={{ r:3 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* 그리드 */}
            <div style={{ flex:1, minHeight:0, overflow:'hidden' }}>
              {tab === 'customer' && (
                <DataGrid menuId={MENU_ID} gridId="dw_cust" columns={CUST_COLS} data={data.by_customer || []}
                  showFooter excelName="방문_고객별" emptyMessage="데이터 없음" />
              )}
              {tab === 'shop' && (
                <DataGrid menuId={MENU_ID} gridId="dw_shop" columns={SHOP_COLS} data={data.by_shop || []}
                  showFooter excelName="방문_매장별" emptyMessage="데이터 없음" />
              )}
              {tab === 'day' && (
                <DataGrid menuId={MENU_ID} gridId="dw_day" columns={DAY_COLS} data={data.by_day || []}
                  showFooter excelName="방문_일자별" emptyMessage="데이터 없음" />
              )}
              {tab === 'detail' && (
                <DataGrid menuId={MENU_ID} gridId="dw_detail" columns={DETAIL_COLS} data={detail?.rows || []}
                  showFooter excelName="방문_세부내역" emptyMessage="세부내역 탭은 조회 후 자동 로드됩니다." />
              )}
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

const st = {
  empty: { display:'flex', alignItems:'center', justifyContent:'center', flex:1, fontSize:14, color:'#9ca3af' },
  kpiRow: { display:'grid', gridTemplateColumns:'repeat(6, 1fr)', gap:10, marginBottom:8, flexShrink:0 },
  kpiCard: { background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12, padding:'12px 12px 10px', boxShadow:'0 1px 3px rgba(0,0,0,.05)', position:'relative', overflow:'visible' },
  kpiAccent: { position:'absolute', top:0, left:0, right:0, height:3, borderRadius:'12px 12px 0 0' },
  kpiLabel: { fontSize:10, color:'#9ca3af', fontWeight:500, marginBottom:3, display:'flex', alignItems:'center' },
  kpiValue: { fontFamily:"'DM Sans','Noto Sans KR',sans-serif", fontSize:18, fontWeight:700, letterSpacing:-0.5, lineHeight:1 },
  chartCard: { background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12, padding:'12px 14px', boxShadow:'0 1px 3px rgba(0,0,0,.05)', display:'flex', flexDirection:'column', height:230, marginBottom:8, flexShrink:0 },
  chartTitle: { fontSize:13, fontWeight:700, marginBottom:8 },
};

export default CustomerVisit;
