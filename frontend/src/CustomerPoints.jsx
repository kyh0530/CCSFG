/**
 * CustomerPoints.jsx – 포인트 관리 (PB 이관: 포인트 전체)
 *
 *   1) KPI: 기간 적립/사용, 사용률, 총 가용포인트, 소멸 임박
 *   2) 월별 적립 vs 사용 추이 (ComposedChart)
 *   3) 등급별 포인트 요약 (Bar)
 *   4) 소멸 임박 고객 (DataGrid) — 마케팅 '포인트 소멸 임박' 세그먼트와 동일 기준
 *
 * API: GET /api/customer-points/data  (매장 필수)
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
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, Cell,
} from 'recharts';

const MENU_ID = 'm_customer_points';
const GRADE_COLORS = ['#f59e0b', '#2563eb', '#059669', '#7c3aed', '#ef4444', '#0891b2'];

const EXPIRING_COLUMNS = [
  { key: 'cs_id',        label: '고객ID',  width: 80 },
  { key: 'cs_nm',        label: '고객명',  width: 90 },
  { key: 'csmr_id',      label: '등급',    width: 90 },
  { key: 'cs_mst_tel',   label: '전화',    width: 120 },
  { key: 'expiring_est', label: '소멸예정P', width: 90,  type: 'num' },
  { key: 'avb_pnt',      label: '가용P',   width: 90,  type: 'num' },
  { key: 'cs_sms_rcv_yn', label: 'SMS동의', width: 70, align: 'center' },
  { key: 'expire_to',    label: '소멸예정일', width: 100, align: 'center' },
];

const CustomerPoints = ({ user, onClose }) => {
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
  const [warnDays, setWarnDays] = useState(30);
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
      const d = await apiFetchRaw('/api/customer-points/data', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate, warn_days: warnDays,
      }, { signal: ctrl.signal });
      setData(d || null);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, warnDays]);

  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, doSearch, onClose]);

  const trend = useMemo(() => (data?.trend || []).map(r => ({
    ...r, label: r.ym ? `${parseInt(r.ym.split('-')[1], 10)}월` : r.ym,
  })), [data]);
  const byGrade = useMemo(() => (data?.by_grade || []).map(r => ({ ...r, label: r.csmr_nm })), [data]);
  const kpi = data?.kpi;

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100vh', overflow:'hidden', position:'relative', background:'#fff' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new:false, search:true, delete:false, save:false, close:true }} onButton={onButton}>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
          <div className="toolbar-date">
            <span>소멸임박</span>
            <select value={warnDays} onChange={e => setWarnDays(Number(e.target.value))}
              style={{ height:28, border:'1px solid #d1d5db', borderRadius:4, padding:'0 8px', fontSize:12 }}>
              <option value={30}>30일 이내</option>
              <option value={60}>60일 이내</option>
              <option value={90}>90일 이내</option>
            </select>
          </div>
        </PageToolbar>
      </div>

      <div style={{ flex:1, minHeight:0, overflow:'auto', background:'#f3f4f6', padding:'6px 16px' }}>
        <div style={st.header}>
          <div style={st.headerTitle}>
            💎 포인트 관리
            <InfoTip text={"적립/사용/잔여 포인트와 {#f87171}소멸 임박{/} 현황을 관리합니다.\n\n[소멸 규칙]\n포인트는 **적립 후 1년(365일)** 경과 시 소멸\n{#fbbf24}소멸 임박{/} = 설정 기간 내 소멸 예정분(추정)\n\n소멸 임박 고객은 **마케팅 → 포인트 소멸 임박** 세그먼트로 발송 유도"} />
            <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8 }}>Point Management</span>
          </div>
          <span style={st.chip}>{dates.fromDate} ~ {dates.toDate}</span>
        </div>

        {!searched ? (
          <div style={st.emptyMsg}>브랜드·매장 선택 후 조회하세요.</div>
        ) : !kpi ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          <>
            <div style={st.kpiRow}>
              <Kpi label="기간 적립P" value={numFmt(kpi.period_add)} accent="#2563eb" sub="customer_entry 적립 합계"
                tip="조회기간 내 적립 포인트 합계(cse_add_pnt)" />
              <Kpi label="기간 사용P" value={numFmt(kpi.period_use)} accent="#059669" sub={`사용률 ${fmtPct(kpi.use_rate)}`}
                tip="조회기간 내 사용 포인트 합계(cse_use_pnt). 사용률=사용÷적립" />
              <Kpi label="총 가용P" value={numFmt(kpi.total_avb)} accent="#7c3aed" sub="전 고객 가용포인트"
                tip="현재 매장 전체 고객의 가용포인트 합계(cs_avb_pnt). 미사용 부채 성격" />
              <Kpi label="소멸 임박P" value={numFmt(kpi.expiring_total)} accent="#ef4444"
                sub={`${numFmt(kpi.expiring_custs)}명 · ${kpi.warn_days}일내`}
                tip="설정 기간 내 소멸 예정 추정 포인트. 사용 유도 마케팅 대상" />
              <Kpi label="소멸 임박 고객" value={numFmt(kpi.expiring_custs) + '명'} accent="#f59e0b"
                sub="마케팅 세그먼트 연동" tip="소멸 임박 포인트를 보유한 고객 수" />
            </div>

            <div style={st.topRow}>
              <div style={st.card}>
                <CardHead title="📈 월별 적립 vs 사용" tip="월별 포인트 적립·사용 추이. 사용률이 낮으면 소멸 부담↑" desc="막대=적립/사용 · 선=사용률(%)" />
                <div style={{ flex:1, minHeight:0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={trend} margin={{ top:5, right:10, bottom:0, left:0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                      <XAxis dataKey="label" tick={{ fontSize:9 }} />
                      <YAxis yAxisId="left" tick={{ fontSize:9 }} tickFormatter={numFmt} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize:9 }} tickFormatter={v => v + '%'} />
                      <Tooltip formatter={v => numFmt(v)} contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }} />
                      <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize:10 }} />
                      <Bar yAxisId="left" dataKey="add_pnt" name="적립" fill="#3b82f6" radius={[3,3,0,0]} />
                      <Bar yAxisId="left" dataKey="use_pnt" name="사용" fill="#10b981" radius={[3,3,0,0]} />
                      <Line yAxisId="right" dataKey={(d) => d.add_pnt ? Math.round(d.use_pnt / d.add_pnt * 100) : 0}
                        name="사용률" type="monotone" stroke="#f59e0b" strokeWidth={2} dot={{ r:3, fill:'#fff', stroke:'#f59e0b' }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div style={st.card}>
                <CardHead title="🏷 등급별 포인트" tip="등급별 가용/적립/사용 포인트. 특정 등급에 잔여가 쏠리면 소멸 리스크↑" desc="막대=가용P · 선=인원" />
                <div style={{ flex:1, minHeight:0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={byGrade} margin={{ top:5, right:10, bottom:0, left:0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                      <XAxis dataKey="label" tick={{ fontSize:9 }} />
                      <YAxis yAxisId="left" tick={{ fontSize:9 }} tickFormatter={numFmt} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize:9 }} />
                      <Tooltip formatter={(v, n) => n === '인원' ? numFmt(v) + '명' : numFmt(v) + 'P'}
                        contentStyle={{ fontSize:11, borderRadius:8, border:'1px solid #e5e7eb' }} />
                      <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize:10 }} />
                      <Bar yAxisId="left" dataKey="avb_pnt" name="가용P" radius={[3,3,0,0]}>
                        {byGrade.map((_, i) => <Cell key={i} fill={GRADE_COLORS[i % GRADE_COLORS.length]} />)}
                      </Bar>
                      <Line yAxisId="right" dataKey="custs" name="인원" type="monotone" stroke="#111827" strokeWidth={2} dot={{ r:3, fill:'#fff', stroke:'#111827' }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* 소멸 임박 고객 */}
            <div style={{ ...st.card, height:'auto', padding:'12px 14px', marginBottom:12 }}>
              <CardHead title={`⏰ 소멸 임박 고객 (${numFmt(data.expiring?.length || 0)}명)`}
                tip="적립 후 1년 도래 임박분(추정). 소멸예정P 내림차순. 고객명·전화는 마스킹(권한자 원본보기)"
                desc={`${kpi.warn_days}일 이내 소멸 예정 · 소멸예정P = 구간적립 − 구간사용, 가용P 상한`} />
              <div style={{ height: 320 }}>
                <DataGrid menuId={MENU_ID} gridId="dw_expiring" columns={EXPIRING_COLUMNS}
                  data={data.expiring || []} excelName="포인트소멸임박" showFooter
                  emptyMessage="소멸 임박 포인트가 없습니다." />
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

const Kpi = ({ label, value, accent, sub, tip }) => (
  <div style={st.kpiCard}>
    <div style={{ ...st.kpiAccent, background: accent }} />
    <div style={st.kpiLabel}>{label}{tip && <InfoTip text={tip} />}</div>
    <div style={st.kpiValue}>{value}</div>
    {sub && <div style={st.kpiSub}>{sub}</div>}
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
};

export default CustomerPoints;
