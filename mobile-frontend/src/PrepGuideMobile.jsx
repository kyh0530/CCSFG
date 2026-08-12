/**
 * 생산 준비 가이드 (모바일) - 메뉴 ID: m_bakery_prep_guide
 *
 * 아침 주방용: 대상일(기본=내일)의 요일 기준 과거 12주 판매로 상품별 권장 생산량 제시.
 * PC와 동일 엔드포인트 GET /api/bakery-report/prep 공유.
 */
import { useState, useCallback, useRef, useEffect } from 'react';
import MobileToolbar from './MobileToolbar';
import { BRAND } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import AlertDialog from './AlertDialog';

const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); };
const TONE = { ok: { bg: '#dcfce7', fg: '#16a34a' }, warn: { bg: '#fef3c7', fg: '#d97706' }, bad: { bg: '#fee2e2', fg: '#dc2626' } };

const PrepGuideMobile = ({ user, onBack, onMenuOpen }) => {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ date: tomorrow() });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData] = useState(null);
  const [alertMsg, setAlertMsg] = useState('');

  const ctrlRef = useRef(null);
  useEffect(() => () => ctrlRef.current?.abort(), []);

  const doSearch = useCallback(async () => {
    if (!filters.s_id) { setAlertMsg('브랜드를 선택하세요.'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { setAlertMsg('매장을 선택하세요.'); return; }
    ctrlRef.current?.abort();
    const ctrl = new AbortController(); ctrlRef.current = ctrl;
    setLoading(true); setSearched(true);
    try {
      const res = await apiFetchRaw('/api/bakery-report/prep', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, target_dt: dates.date, weeks: 12,
      }, { signal: ctrl.signal });
      if (res) setData(res);
    } catch (e) { if (e.name === 'AbortError') return; setAlertMsg('조회 오류: ' + e.message); }
    finally { setLoading(false); }
  }, [filters, dates]);

  const kpi = data?.kpi;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar
        user={user} title="생산 준비 가이드" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch} onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="single" dates={dates} onDateChange={setDates}
        buttons={{ search: true }}
      />

      {searched && data && (
        <div style={st.summary}>
          <div><span style={st.sLbl}>대상</span> <b>{data.target_dt} ({data.dow})</b></div>
          <div><span style={st.sLbl}>권장 총생산</span> <b style={{ color: BRAND }}>{numFmt(kpi.total_rec)}</b>개
            {kpi.hold_cnt > 0 && <span style={st.hold}>{kpi.hold_cnt} 보류</span>}</div>
        </div>
      )}

      <div style={{ flex: 1, overflowY: 'auto', padding: '6px 12px 0', WebkitOverflowScrolling: 'touch' }}>
        {!searched ? (
          <div style={st.empty}>조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : !data || (data.products || []).length === 0 ? (
          <div style={st.empty}>과거 판매 데이터가 부족합니다.</div>
        ) : data.products.map((p) => {
          const tone = TONE[p.adj_tone];
          return (
            <div key={p.gd_id} style={{ ...st.card, ...(p.hold ? { borderLeft: '3px solid #dc2626' } : {}) }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={st.nm}>{p.gd_nm}</div>
                <div style={st.meta}>
                  요일평균 {numFmt(p.avg)} · 전일판매 {numFmt(p.prev_bsn)}
                  {p.waste_rate > 0 && <span style={{ color: p.waste_rate > 20 ? '#dc2626' : '#d97706' }}> · 폐기 {p.waste_rate}%</span>}
                </div>
                {p.adj && <span style={{ ...st.badge, ...(tone || TONE.bad) }}>{p.adj}</span>}
              </div>
              <div style={st.recBox}>
                {p.hold ? (
                  <><div style={{ ...st.recVal, color: '#dc2626', fontSize: 16 }}>보류</div><div style={st.recLbl}>직접입력</div></>
                ) : (
                  <><div style={st.recVal}>{numFmt(p.rec)}</div><div style={st.recLbl}>권장</div></>
                )}
              </div>
            </div>
          );
        })}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {loading && <div style={st.overlay}><div style={st.spin} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></div>}
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

const st = {
  summary: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 14px', background: '#fff', borderBottom: '1px solid #e5e7eb', fontSize: 13, color: '#374151' },
  sLbl: { fontSize: 11, color: '#9ca3af' },
  hold: { marginLeft: 6, fontSize: 11, fontWeight: 700, color: '#dc2626', background: '#fee2e2', padding: '1px 7px', borderRadius: 10 },
  empty: { textAlign: 'center', padding: 40, color: '#9ca3af', fontSize: 13 },
  card: { background: '#fff', borderRadius: 10, padding: '11px 13px', marginBottom: 6, boxShadow: '0 1px 2px rgba(0,0,0,0.05)', display: 'flex', alignItems: 'center', gap: 10 },
  nm: { fontWeight: 600, fontSize: 14, color: '#1f2937', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  meta: { fontSize: 11, color: '#6b7280', marginTop: 3 },
  badge: { display: 'inline-block', fontSize: 10.5, fontWeight: 700, padding: '1px 7px', borderRadius: 10, marginTop: 5 },
  recBox: { textAlign: 'center', flexShrink: 0, minWidth: 56 },
  recVal: { fontFamily: "'DM Sans',sans-serif", fontSize: 24, fontWeight: 800, color: BRAND, lineHeight: 1 },
  recLbl: { fontSize: 10, color: '#9ca3af', marginTop: 2 },
  overlay: { position: 'absolute', inset: 0, background: 'rgba(255,255,255,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  spin: { width: 40, height: 40, border: '4px solid #e5e7eb', borderTop: `4px solid ${BRAND}`, borderRadius: '50%', animation: 'spin 0.8s linear infinite' },
};

export default PrepGuideMobile;
