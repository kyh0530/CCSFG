/**
 * BakeryWasteRtv.jsx – 폐기율 분석 리포트 (m_bakery_waste_rtv)
 *
 * 빵집 수동재고: 생산이 수요를 얼마나 맞췄나 = 과잉(폐기)·과소(조기매진) 진단.
 * 구성:
 *   1) KPI 5: 폐기율 / 폐기금액(판매가) / 소진율 / 조기매진 / 총생산
 *   2) 요일별 생산·판매·폐기(막대) + 총생산 대비 판매/폐기/로스 소진 구성
 *   3) 품목별 소진 내역 표 (투입=생산±이동, 판매·폐기·로스 구성막대, 진단 태그)
 *
 * API: GET /api/bakery-report/waste
 */
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt, fmtPct } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell,
} from 'recharts';

const MENU_ID = 'm_bakery_waste_rtv';
const C = { sold: '#3b82f6', waste: '#f59e0b', loss: '#ef4444', wasteInk: '#d97706', lossInk: '#dc2626', good: '#16a34a', info: '#2563eb' };
const manwon = (v) => (Math.round((v || 0) / 1000) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 });
const TONE = {
  ok:   { bg: '#dcfce7', fg: '#16a34a' },
  warn: { bg: '#fef3c7', fg: '#d97706' },
  bad:  { bg: '#fee2e2', fg: '#dc2626' },
  info: { bg: '#dbeafe', fg: '#2563eb' },
};

const BakeryWasteRtv = ({ user, onClose }) => {
  const ctrlRef = useRef(null);
  useEffect(() => () => ctrlRef.current?.abort(), []);

  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (m) => setAlertMsg(m);
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData] = useState(null);
  const [showBadge, setShowBadge] = useState(false);

  const doSearch = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true); setSearched(true);
    try {
      const res = await apiFetchRaw('/api/bakery-report/waste', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      }, { signal: ctrl.signal });
      if (res) setData(res);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, doSearch, onClose]);

  const kpi = data?.kpi;
  const weekdayData = data?.weekday || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative', background: '#fff' }}>
      <PageToolbar
        user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      >
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#f3f4f6', padding: '6px 18px' }}>
        <div style={st.header}>
          <div style={st.headerTitle}>
            📊 폐기율 분석
            <InfoTip text={"생산이 수요를 얼마나 맞췄나. 과잉생산은 **폐기**, 과소생산은 **조기매진**으로 드러납니다.\n폐기 금액은 {#fbbf24}판매가{/} 기준.\n\n[핵심]\n· 폐기율 = 폐기 ÷ 생산\n· 로스 = 투입 − 판매 − 폐기\n· 투입 = 생산 ± 점간이동"} />
            <span style={st.en}>Waste Efficiency</span>
          </div>
          <span style={st.chip}>{dates.fromDate} ~ {dates.toDate}</span>
        </div>

        {!searched ? (
          <div style={st.emptyMsg}>🔍 조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : !data || (data.products || []).length === 0 ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          <>
            {/* KPI */}
            <div style={st.kpiRow}>
              <Kpi accent={C.wasteInk} label="폐기율" value={`${kpi.waste_rate}`} unit="%" valColor={C.wasteInk}
                sub={`폐기 ${numFmt(kpi.tot_waste)}개 · 생산 ${numFmt(kpi.tot_pdt)}`}
                tip="폐기수량 ÷ 생산 × 100. 과잉생산 정도." />
              <Kpi accent={C.waste} label="폐기 금액" value={manwon(kpi.waste_amt)} unit="만원" valColor={C.wasteInk}
                sub="판매가 기준"
                tip="폐기수량 × **판매가**. 그만큼 팔 수 있었는데 버린 금액." />
              <Kpi accent={C.good} label="소진율" value={`${kpi.sold_rate}`} unit="%" valColor={C.good}
                sub={`판매 ${numFmt(kpi.tot_bsn)} / 투입 ${numFmt(kpi.tot_input)}`}
                tip="판매 ÷ 투입 × 100. 높을수록 만든 걸 잘 소진." />
              <Kpi accent={C.info} label="조기 매진" value={`${kpi.early_sellout}`} unit="품목"
                sub="폐기 0 + 소진 97%↑"
                tip="폐기 없이 거의 완판된 품목 = **과소생산** 신호(증산 검토)." />
              <Kpi accent={C.sold} label="총 생산" value={numFmt(kpi.tot_pdt)} unit="개"
                sub={`투입 ${numFmt(kpi.tot_input)} · 판매 ${numFmt(kpi.tot_bsn)}`} />
            </div>

            {/* 요일별 + 전체 합산 */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: 10, marginBottom: 10 }}>
              <div style={{ ...st.card, height: 280, display: 'flex', flexDirection: 'column', marginBottom: 0 }}>
                <div style={st.cardHeader}>
                  <div style={st.cardTitle}>
                    📅 요일별 생산·판매·폐기
                    <InfoTip text={"요일마다 수요가 다릅니다. {#f87171}폐기{/}가 특정 요일에 몰리면 그 요일 생산량을 조정하세요."} />
                  </div>
                  <div style={st.legend}><Leg c="#22c55e" t="생산" /><Leg c={C.sold} t="판매" /><Leg c={C.waste} t="폐기" /></div>
                </div>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={weekdayData} margin={{ top: 6, right: 8, bottom: 0, left: -14 }} barCategoryGap="22%">
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                      <XAxis dataKey="dow" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 9 }} />
                      <Tooltip formatter={(v, n) => [`${numFmt(v)}개`, n]}
                        contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e5e7eb' }} />
                      <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: 10 }} />
                      <Bar dataKey="pdt" name="생산" fill="#22c55e" radius={[2, 2, 0, 0]} />
                      <Bar dataKey="bsn" name="판매" fill={C.sold} radius={[2, 2, 0, 0]} />
                      <Bar dataKey="waste" name="폐기" fill={C.waste} radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div style={{ ...st.card, height: 280, display: 'flex', flexDirection: 'column', marginBottom: 0 }}>
                <div style={st.cardHeader}>
                  <div style={st.cardTitle}>
                    📊 총생산 대비 소진
                    <InfoTip text={"만든 것(투입 = 생산 ± 이동) 중 {#60a5fa}판매{/}·{#fbbf24}폐기{/}·{#f87171}로스{/} 비중.\n판매가 클수록 좋음."} />
                  </div>
                </div>
                <TotalComposition kpi={kpi} />
              </div>
            </div>

            {/* 품목별 소진 내역 */}
            <div style={st.card}>
              <div style={st.cardHeader}>
                <div style={st.cardTitle}>
                  📋 품목별 소진 내역
                  <InfoTip text={"투입 = 생산 ± 점간이동. 이동 {#60a5fa}+받음{/}/{#f87171}−보냄{/}.\n구성막대: {#60a5fa}판매{/}·{#fbbf24}폐기{/}·{#f87171}로스{/}. 파랑(판매) 길수록 좋음."} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={st.legend}>
                    <Leg c={C.sold} t="판매" /><Leg c={C.waste} t="폐기" /><Leg c={C.loss} t="로스" />
                  </div>
                  <button type="button" onClick={() => setShowBadge(v => !v)} style={st.helpBtn}>
                    {showBadge ? '▲ 닫기' : 'ⓘ 배지 기준'}
                  </button>
                </div>
              </div>
              {showBadge && (
                <div style={st.badgeHelp}>
                  {[
                    ['과잉생산', 'warn', '폐기율 25% 초과 → 생산량 하향 검토'],
                    ['주의', 'warn', '폐기율 15~25%'],
                    ['과소생산', 'info', '폐기 0 & 소진율 97%↑ (조기매진 → 증산 검토)'],
                    ['로스 과다', 'bad', '로스율(투입 대비) 8% 초과 → 누수 의심(도난·미기록판매) → 로스 분석 확인'],
                    ['입력 점검', 'info', '로스 음수 = 받은 것 미등록·판매 누락 의심'],
                    ['양호', 'ok', '위 기준에 해당 없음'],
                  ].map(([nm, tone, desc]) => (
                    <div key={nm} style={st.badgeRow}>
                      <span style={{ ...st.tag, ...TONE[tone], minWidth: 58, textAlign: 'center' }}>{nm}</span>
                      <span style={st.badgeDesc}>{desc}</span>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ overflowX: 'auto' }}>
                <table style={st.table}>
                  <thead>
                    <tr>
                      {['품목', '생산', '이동', '투입', '판매', '폐기', '로스', '소진 구성', '폐기율', '폐기금액', '상태'].map((h, i) => (
                        <th key={i} style={{ ...st.th, textAlign: i === 0 || i === 7 || i === 10 ? 'left' : 'right' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.products.map((p) => {
                      const seg = [p.bsn, p.waste, Math.max(0, p.loss)];
                      const tot = seg[0] + seg[1] + seg[2] || 1;
                      const tone = TONE[p.tone] || TONE.ok;
                      return (
                        <tr key={p.gd_id}>
                          <td style={{ ...st.td, textAlign: 'left', fontWeight: 600, color: '#111827' }}>{p.gd_nm}</td>
                          <td style={st.tdN}>{numFmt(p.pdt)}</td>
                          <td style={{ ...st.tdN, color: p.move_net > 0 ? '#2563eb' : p.move_net < 0 ? C.lossInk : '#9ca3af' }}>
                            {p.move_net > 0 ? '+' + numFmt(p.move_net) : p.move_net < 0 ? numFmt(p.move_net) : '—'}</td>
                          <td style={st.tdN}>{numFmt(p.input)}</td>
                          <td style={st.tdN}>{numFmt(p.bsn)}</td>
                          <td style={st.tdN}>{numFmt(p.waste)}</td>
                          <td style={{ ...st.tdN, color: p.loss < 0 ? C.lossInk : '#374151', fontWeight: p.loss !== 0 ? 700 : 400 }}>{numFmt(p.loss)}</td>
                          <td style={{ ...st.td, width: 130 }}>
                            <div style={st.bar}>
                              <span style={{ width: `${seg[0] / tot * 100}%`, background: C.sold }} />
                              <span style={{ width: `${seg[1] / tot * 100}%`, background: C.waste }} />
                              <span style={{ width: `${seg[2] / tot * 100}%`, background: C.loss }} />
                            </div>
                          </td>
                          <td style={{ ...st.tdN, color: p.waste_rate > 25 ? C.lossInk : '#111827' }}>{p.waste_rate}%</td>
                          <td style={st.tdN}>{numFmt(p.waste_amt)}</td>
                          <td style={{ ...st.td, textAlign: 'left' }}>
                            <span style={{ ...st.tag, background: tone.bg, color: tone.fg }}>{p.status}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={st.note}>
                <b>폐기율은 원가 기준으로 우선순위를 잡으세요.</b> 폐기 0%인데 조기 매진된 품목(과소생산)은 성과가 아니라 <b>판매 기회 손실</b> 신호입니다.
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

const Kpi = ({ accent, label, value, unit, valColor, sub, subOverride, tip }) => (
  <div style={st.kpiCard}>
    <div style={{ ...st.kpiAccent, background: accent }} />
    <div style={st.kpiLabel}>{label}{tip && <InfoTip text={tip} />}</div>
    <div style={{ ...st.kpiValue, color: valColor || '#111827' }}>{value}<span style={st.kpiUnit}>{unit}</span></div>
    <div style={st.kpiSub}>{subOverride || sub}</div>
  </div>
);
const Leg = ({ c, t }) => (
  <span style={st.legItem}><span style={{ ...st.legDot, background: c }} />{t}</span>
);

const TotalComposition = ({ kpi }) => {
  if (!kpi) return null;
  const data = [
    { name: '판매', value: Math.max(0, kpi.tot_bsn), color: C.sold },
    { name: '폐기', value: Math.max(0, kpi.tot_waste), color: C.waste },
    { name: '로스', value: Math.max(0, kpi.tot_loss), color: C.loss },
  ].filter(d => d.value > 0);
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const soldPct = Math.round((kpi.tot_bsn / (kpi.tot_input || 1)) * 100);
  return (
    <>
      <div style={{ textAlign: 'center', fontSize: 11, color: '#9ca3af', marginTop: -4, marginBottom: 2 }}>
        총생산 <b style={{ color: '#111827', fontFamily: "'DM Sans',sans-serif" }}>{numFmt(kpi.tot_pdt)}</b>개 · 투입 {numFmt(kpi.tot_input)}
      </div>
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%"
              innerRadius="60%" outerRadius="84%" startAngle={90} endAngle={-270}
              labelLine={false} strokeWidth={2} stroke="#fff" isAnimationActive={false}>
              {data.map((d, i) => <Cell key={i} fill={d.color} />)}
            </Pie>
            <Tooltip formatter={(v, n) => [`${numFmt(v)}개 (${Math.round((v / total) * 100)}%)`, n]}
              contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e5e7eb' }} />
          </PieChart>
        </ResponsiveContainer>
        <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', textAlign: 'center', pointerEvents: 'none' }}>
          <div style={{ fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontSize: 24, fontWeight: 800, color: C.sold, lineHeight: 1 }}>{soldPct}%</div>
          <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 3 }}>소진율</div>
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 14, fontSize: 11, color: '#4b5563', flexShrink: 0, paddingTop: 6, flexWrap: 'wrap' }}>
        {data.map((d) => (
          <span key={d.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: d.color }} />
            {d.name} <b style={{ fontFamily: "'DM Sans',sans-serif", color: d.color }}>{Math.round((d.value / total) * 100)}%</b>
          </span>
        ))}
      </div>
    </>
  );
};

const st = {
  emptyMsg: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '70%', fontSize: 14, color: '#9ca3af' },
  header: { display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', paddingBottom: 3, borderBottom: '1px solid #e5e7eb', marginBottom: 8 },
  headerTitle: { fontSize: 20, fontWeight: 800, letterSpacing: -0.5, color: '#111827', display: 'flex', alignItems: 'center', gap: 6 },
  en: { fontSize: 12, fontWeight: 400, color: '#9ca3af', marginLeft: 6, letterSpacing: 0 },
  chip: { fontSize: 11, fontWeight: 500, color: '#4b5563', background: '#eef0f4', padding: '4px 10px', borderRadius: 16 },
  kpiRow: { display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 10 },
  kpiCard: { background: '#fff', border: '1px solid rgba(0,0,0,.04)', borderRadius: 12, padding: '13px 12px 11px', boxShadow: '0 1px 3px rgba(0,0,0,.05)', position: 'relative', overflow: 'visible' },
  kpiAccent: { position: 'absolute', top: 0, left: 0, right: 0, height: 3, borderRadius: '12px 12px 0 0' },
  kpiLabel: { fontSize: 10, color: '#9ca3af', fontWeight: 500, marginBottom: 3, display: 'flex', alignItems: 'center' },
  kpiValue: { fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontSize: 21, fontWeight: 700, letterSpacing: -0.5, lineHeight: 1 },
  kpiUnit: { fontSize: 12, fontWeight: 600, color: '#9ca3af', marginLeft: 2 },
  kpiSub: { fontSize: 10, marginTop: 4, fontWeight: 500, color: '#4b5563' },
  card: { background: '#fff', border: '1px solid rgba(0,0,0,.04)', borderRadius: 12, padding: '14px 16px', boxShadow: '0 1px 3px rgba(0,0,0,.05)', marginBottom: 10 },
  cardHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  cardTitle: { fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5, color: '#374151' },
  cardDesc: { fontSize: 10.5, color: '#9ca3af' },
  legend: { display: 'flex', gap: 12 },
  legItem: { fontSize: 10.5, color: '#9ca3af', display: 'flex', alignItems: 'center', gap: 3 },
  legDot: { width: 9, height: 9, borderRadius: 3, flexShrink: 0 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 12, minWidth: 820 },
  th: { fontSize: 10.5, fontWeight: 700, color: '#9ca3af', padding: '8px 10px', borderBottom: '1px solid #e5e7eb', background: '#f7f8fa', whiteSpace: 'nowrap' },
  td: { padding: '8px 10px', borderBottom: '1px solid #f1f3f5', textAlign: 'right', whiteSpace: 'nowrap', color: '#374151' },
  tdN: { padding: '8px 10px', borderBottom: '1px solid #f1f3f5', textAlign: 'right', whiteSpace: 'nowrap', color: '#111827', fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontVariantNumeric: 'tabular-nums' },
  bar: { display: 'flex', height: 9, borderRadius: 2, overflow: 'hidden', background: '#eef1f4', gap: 1, minWidth: 110 },
  tag: { display: 'inline-block', fontSize: 10.5, fontWeight: 700, padding: '1px 8px', borderRadius: 20 },
  note: { fontSize: 11.5, color: '#6b7280', lineHeight: 1.7, marginTop: 12, paddingTop: 12, borderTop: '1px solid #f1f3f5' },
  helpBtn: { fontSize: 11, fontWeight: 600, color: '#4b5563', background: '#f3f4f6', border: '1px solid #e5e7eb', borderRadius: 6, padding: '3px 9px', cursor: 'pointer', whiteSpace: 'nowrap' },
  badgeHelp: { display: 'flex', flexDirection: 'column', gap: 5, background: '#f9fafb', border: '1px solid #eef0f3', borderRadius: 8, padding: '10px 12px', marginBottom: 10 },
  badgeRow: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 },
  badgeDesc: { color: '#4b5563' },
};

export default BakeryWasteRtv;
