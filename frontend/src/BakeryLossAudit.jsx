/**
 * BakeryLossAudit.jsx – 재고 로스 분석 리포트 (m_bakery_loss_audit)
 *
 * 로스 = 투입 − 판매 − 폐기 (폐기로 설명 안 되는 차이 = 미기록판매·도난·입력누락).
 * 구성:
 *   1) KPI 5: 로스율 / 양수로스(사라짐) / 음수로스(입력누락) / 이동 미확정 / 정합률
 *   2) 상품별 로스 (부호 해석)
 *   3) 점간이동 내역 (미확정 강조)
 *
 * API: GET /api/bakery-report/loss
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_bakery_loss_audit';
const manwon = (v) => (Math.round((v || 0) / 1000) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 });
const TONE = { bad: { bg: '#fee2e2', fg: '#dc2626' }, warn: { bg: '#fef3c7', fg: '#d97706' }, info: { bg: '#dbeafe', fg: '#2563eb' }, ok: { bg: '#dcfce7', fg: '#16a34a' } };

const BakeryLossAudit = ({ user, onClose }) => {
  const ctrlRef = useRef(null);
  useEffect(() => () => ctrlRef.current?.abort(), []);
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (m) => setAlertMsg(m);
  const [filters, setFilters] = useState({ h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL' });
  const [dates, setDates] = useState(getDefaultDates());
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData] = useState(null);

  const doSearch = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController(); ctrlRef.current = ctrl;
    setLoading(true); setSearched(true);
    try {
      const res = await apiFetchRaw('/api/bakery-report/loss', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, fm_dt: dates.fromDate, to_dt: dates.toDate,
      }, { signal: ctrl.signal });
      if (res) setData(res);
    } catch (e) { if (e.name === 'AbortError') return; showMsg('조회 오류: ' + e.message); }
    finally { setLoading(false); }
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative', background: '#fff' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }} onButton={onButton}>
        <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#f3f4f6', padding: '6px 18px' }}>
        <div style={st.header}>
          <div style={st.headerTitle}>
            🔍 재고 로스 분석
            <InfoTip text={"**로스 = 투입 − 판매 − 폐기.** 팔지도 버리지도 않았는데 남는 차이.\n{#4ade80}양수{/}=사라짐(폐기 미입력), {#f87171}음수{/}=입력 누락(받은 것 미등록).\n투입 = 생산 ± 점간이동."} />
            <span style={st.en}>Shrinkage Audit</span>
          </div>
          <span style={st.chip}>{dates.fromDate} ~ {dates.toDate}</span>
        </div>

        {!searched ? (
          <div style={st.emptyMsg}>🔍 조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : !data ? (
          <div style={st.emptyMsg}>조회 결과가 없습니다.</div>
        ) : (
          <>
            <div style={st.kpiRow}>
              <Kpi accent="#dc2626" label="로스율 (절대값)" value={kpi.loss_rate} unit="%" valColor="#dc2626"
                sub={`정상 1% 이하`} tip="|로스| 합계 ÷ 투입 × 100. 낮을수록 정합." />
              <Kpi accent="#d97706" label="양수 · 사라짐" value={numFmt(kpi.pos_qty)} unit="개" valColor="#d97706"
                sub={`${manwon(kpi.pos_amt)}만원 · 폐기 미입력 의심`} tip="계산상 남아야 하는데 폐기로도 안 잡힌 양 → 미기록 판매·증발·시식·도난." />
              <Kpi accent="#6b7280" label="음수 · 입력누락" value={numFmt(kpi.neg_qty)} unit="개"
                sub="판매 > 투입" tip="폐기가 남을 양보다 많음 → 받은 것 미등록·판매 누락." />
              <Kpi accent="#dc2626" label="이동 미확정" value={kpi.move_pending} unit="건" valColor={kpi.move_pending > 0 ? '#dc2626' : '#111827'}
                sub="로스 원인 1순위" tip="출고/입고가 확정되지 않은 이동. 로스의 근본 원인." />
              <Kpi accent="#16a34a" label="정합률" value={kpi.match_rate} unit="%" valColor="#16a34a"
                sub="로스 0 상품 비율" tip="로스가 0인 상품 비율. 높을수록 기록이 정확." />
            </div>

            {/* 상품별 로스 */}
            <div style={st.card}>
              <div style={st.cardHeader}>
                <div style={st.cardTitle}>📋 상품별 로스 <InfoTip text={"부호가 원인을 알려줍니다. 로스 = 투입 − 판매 − 폐기."} /></div>
                <div style={st.cardDesc}>|로스| 큰 순</div>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={st.table}>
                  <thead><tr>{['품목', '투입', '판매', '폐기', '이동', '로스', '로스금액', '부호 해석'].map((h, i) =>
                    <th key={i} style={{ ...st.th, textAlign: i === 0 || i === 7 ? 'left' : 'right' }}>{h}</th>)}</tr></thead>
                  <tbody>
                    {data.products.length === 0 ? (
                      <tr><td colSpan={8} style={{ ...st.td, textAlign: 'center', color: '#16a34a' }}>✅ 로스가 있는 상품이 없습니다 (정합).</td></tr>
                    ) : data.products.map((p) => {
                      const tone = TONE[p.tone] || TONE.info;
                      return (
                        <tr key={p.gd_id}>
                          <td style={{ ...st.td, textAlign: 'left', fontWeight: 600, color: '#111827' }}>{p.gd_nm}</td>
                          <td style={st.tdN}>{numFmt(p.input)}</td>
                          <td style={st.tdN}>{numFmt(p.bsn)}</td>
                          <td style={st.tdN}>{numFmt(p.waste)}</td>
                          <td style={{ ...st.tdN, color: p.move_net > 0 ? '#2563eb' : p.move_net < 0 ? '#dc2626' : '#9ca3af' }}>
                            {p.move_net > 0 ? '+' + numFmt(p.move_net) : p.move_net < 0 ? numFmt(p.move_net) : '—'}</td>
                          <td style={{ ...st.tdN, color: p.loss > 0 ? '#d97706' : '#2563eb', fontWeight: 700 }}>
                            {p.loss > 0 ? '+' + numFmt(p.loss) : numFmt(p.loss)}</td>
                          <td style={st.tdN}>{numFmt(p.loss_amt)}</td>
                          <td style={{ ...st.td, textAlign: 'left' }}>
                            <span style={{ ...st.tag, background: tone.bg, color: tone.fg }}>{p.hint}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 이동 내역 */}
            <div style={st.card}>
              <div style={st.cardHeader}>
                <div style={st.cardTitle}>🔄 점간이동 내역 <InfoTip text={"출고/입고가 확정 안 된 건(미확정)이 로스의 근본 원인. 상단 우선 표시."} /></div>
                <div style={st.cardDesc}>미확정 우선 · 최근 50건</div>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={st.table}>
                  <thead><tr>{['일자', '출고점', '입고점', '품목', '수량', '상태'].map((h, i) =>
                    <th key={i} style={{ ...st.th, textAlign: i === 4 ? 'right' : 'left' }}>{h}</th>)}</tr></thead>
                  <tbody>
                    {(data.moves || []).length === 0 ? (
                      <tr><td colSpan={6} style={{ ...st.td, textAlign: 'center', color: '#9ca3af' }}>이동 내역이 없습니다.</td></tr>
                    ) : data.moves.map((m, i) => (
                      <tr key={i}>
                        <td style={{ ...st.td, textAlign: 'left', fontFamily: "'DM Sans',sans-serif" }}>{(m.stkm_dt || '').slice(0, 10)}</td>
                        <td style={{ ...st.td, textAlign: 'left' }}>{m.fm_nm}</td>
                        <td style={{ ...st.td, textAlign: 'left' }}>{m.to_nm}</td>
                        <td style={{ ...st.td, textAlign: 'left', fontWeight: 600, color: '#111827' }}>{m.gd_nm}</td>
                        <td style={st.tdN}>{numFmt(m.qty)}</td>
                        <td style={{ ...st.td, textAlign: 'left' }}>
                          <span style={{ ...st.tag, ...(m.confirmed ? { background: '#dcfce7', color: '#16a34a' } : { background: '#fee2e2', color: '#dc2626' }) }}>
                            {m.confirmed ? '확정' : '미확정'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={st.note}>
                <b>담당자별 관점은 개인 지목이 아니라 "마감 입력 정확도"로 보세요.</b> 로스 대부분은 부정이 아니라 입력 누락입니다. <b>미확정 이동을 먼저 정리</b>하면 로스율이 크게 떨어집니다.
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

const Kpi = ({ accent, label, value, unit, valColor, sub, tip }) => (
  <div style={st.kpiCard}>
    <div style={{ ...st.kpiAccent, background: accent }} />
    <div style={st.kpiLabel}>{label}{tip && <InfoTip text={tip} />}</div>
    <div style={{ ...st.kpiValue, color: valColor || '#111827' }}>{value}<span style={st.kpiUnit}>{unit}</span></div>
    <div style={st.kpiSub}>{sub}</div>
  </div>
);

const st = {
  emptyMsg: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '70%', fontSize: 14, color: '#9ca3af' },
  header: { display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', paddingBottom: 3, borderBottom: '1px solid #e5e7eb', marginBottom: 8 },
  headerTitle: { fontSize: 20, fontWeight: 800, letterSpacing: -0.5, color: '#111827', display: 'flex', alignItems: 'center', gap: 6 },
  en: { fontSize: 12, fontWeight: 400, color: '#9ca3af', marginLeft: 6 },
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
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 12, minWidth: 720 },
  th: { fontSize: 10.5, fontWeight: 700, color: '#9ca3af', padding: '8px 10px', borderBottom: '1px solid #e5e7eb', background: '#f7f8fa', whiteSpace: 'nowrap' },
  td: { padding: '8px 10px', borderBottom: '1px solid #f1f3f5', textAlign: 'right', whiteSpace: 'nowrap', color: '#374151' },
  tdN: { padding: '8px 10px', borderBottom: '1px solid #f1f3f5', textAlign: 'right', whiteSpace: 'nowrap', color: '#111827', fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontVariantNumeric: 'tabular-nums' },
  tag: { display: 'inline-block', fontSize: 10.5, fontWeight: 700, padding: '1px 8px', borderRadius: 20 },
  note: { fontSize: 11.5, color: '#6b7280', lineHeight: 1.7, marginTop: 12, paddingTop: 12, borderTop: '1px solid #f1f3f5' },
};

export default BakeryLossAudit;
