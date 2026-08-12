/**
 * BakeryPrepGuide.jsx – 생산 준비 가이드 (m_bakery_prep_guide)
 *
 * "내일 뭘 몇 개 만들까" — 대상일의 요일 기준 과거 N주 판매로 권장 생산량 산출.
 *   권장 = 요일평균 + Z×표준편차, 조기매진↑ / 폐기율↓ 보정, 로스 큰 품목은 보류.
 * 구성:
 *   1) KPI 5: 권장 총생산 / 예상 투입원가 / 요일 / 산출 보류 / 참조 주수
 *   2) 품목별 권장 생산량 표 (요일평균·σ·권장·전일실적·폐기추이·자동조정)
 *
 * API: GET /api/bakery-report/prep
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import { SingleDatePicker } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_bakery_prep_guide';
const manwon = (v) => (Math.round((v || 0) / 1000) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 });
const TONE = { ok: { bg: '#dcfce7', fg: '#16a34a' }, warn: { bg: '#fef3c7', fg: '#d97706' }, bad: { bg: '#fee2e2', fg: '#dc2626' } };
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const BakeryPrepGuide = ({ user, onClose }) => {
  const ctrlRef = useRef(null);
  useEffect(() => () => ctrlRef.current?.abort(), []);
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (m) => setAlertMsg(m);
  const [filters, setFilters] = useState({ h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL' });
  const [target, setTarget] = useState(tomorrow());
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData] = useState(null);
  const [edits, setEdits] = useState({});   // { gd_id: { z, manual } } 사용자 직접 입력
  const [showHelp, setShowHelp] = useState(false);

  const doSearch = useCallback(async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController(); ctrlRef.current = ctrl;
    setLoading(true); setSearched(true);
    try {
      const res = await apiFetchRaw('/api/bakery-report/prep', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, target_dt: target, weeks: 12,
      }, { signal: ctrl.signal });
      if (res) { setData(res); setEdits({}); }
    } catch (e) { if (e.name === 'AbortError') return; showMsg('조회 오류: ' + e.message); }
    finally { setLoading(false); }
  }, [filters, target]);

  // ── 계산: Z 편집 시 권장 재계산, 수동 입력 시 그 값 우선 (비우면 기본값) ──
  const setEdit = (gid, key, val) => setEdits(prev => ({ ...prev, [gid]: { ...prev[gid], [key]: val } }));
  const rowZ = (p) => { const e = edits[p.gd_id]?.z; return (e === undefined || e === '') ? p.z : Number(e); };
  const rowRec = (p) => p.hold ? null : Math.max(0, Math.round((p.avg + rowZ(p) * p.sd) * p.boost));
  const rowFinal = (p) => {
    const m = edits[p.gd_id]?.manual;
    if (m !== undefined && m !== '') return Math.max(0, Number(m) || 0);
    return rowRec(p) ?? 0;
  };
  const totals = useMemo(() => {
    let rec = 0, sale = 0;
    (data?.products || []).forEach(p => { const f = rowFinal(p); rec += f; sale += f * (p.uc || 0); });
    return { rec, sale };
  }, [data, edits]);

  // ── 주방용 프린트 시트 (편집한 최종 권장수량 반영) ──
  const handlePrint = () => {
    if (!data || !(data.products || []).length) { showMsg('먼저 조회하세요.'); return; }
    const rows = data.products.map((p) => {
      const mv = edits[p.gd_id]?.manual;
      const held = p.hold && (mv === undefined || mv === '');
      const qty = held ? '<span style="color:#999">보류</span>' : numFmt(rowFinal(p));
      return `<tr><td>${esc(p.gd_nm)}</td><td class="ref">${numFmt(p.avg)}</td><td class="ref">${numFmt(p.prev_bsn)}</td><td class="qty">${qty}</td><td class="chk"></td></tr>`;
    }).join('');
    const now = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    const nowStr = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())} ${p2(now.getHours())}:${p2(now.getMinutes())}`;
    const shopTxt = (filters.shop_id && filters.shop_id !== 'ALL') ? ` · 매장 ${esc(filters.shop_id)}` : '';
    const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>생산 준비 가이드</title>
<style>@page{margin:14mm}body{font-family:'Pretendard','Malgun Gothic',sans-serif;color:#111;margin:0}
h1{font-size:20px;margin:0 0 3px}.meta{font-size:12px;color:#555;margin-bottom:14px}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{border:1px solid #bbb;padding:8px 10px}
th{background:#f0f0f0;text-align:left}td.qty,th.qty{text-align:right;font-weight:700;font-size:16px;width:90px}
td.chk,th.chk{text-align:center;width:56px}td.ref,th.ref{text-align:right;color:#555;font-size:12px;width:74px}
tfoot td{font-weight:700;background:#f7f7f7}.foot{margin-top:10px;font-size:11px;color:#888}</style></head><body>
<h1>📋 생산 준비 가이드</h1>
<div class="meta">대상 <b>${esc(data.target_dt)} (${esc(data.dow)})</b> · 최근 ${kpi.weeks}주 기준${shopTxt}</div>
<table><thead><tr><th>품목</th><th class="ref">요일평균</th><th class="ref">전일판매</th><th class="qty">권장</th><th class="chk">완료</th></tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr><td>합계 · ${data.products.length}품목</td><td class="ref"></td><td class="ref"></td><td class="qty">${numFmt(totals.rec)}</td><td></td></tr></tfoot></table>
<div class="foot">출력 ${nowStr}</div></body></html>`;
    const w = window.open('', '_blank', 'width=820,height=920');
    if (!w) { showMsg('팝업이 차단되었습니다. 팝업 허용 후 다시 시도하세요.'); return; }
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => { try { w.print(); } catch (e) { /* noop */ } }, 400);
  };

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
        <span className="filter-label">생산 계획일</span>
        <SingleDatePicker value={target} onChange={setTarget} />
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#f3f4f6', padding: '6px 18px' }}>
        <div style={st.header}>
          <div style={st.headerTitle}>
            📋 생산 준비 가이드
            <InfoTip text={"**내일 뭘 몇 개 만들까.** 대상일의 요일 기준 과거 12주 판매로 권장량 산출.\n권장 = 요일평균 + Z×표준편차. 조기매진↑ / 폐기율↓ 보정, {#f87171}로스 큰 품목은 보류{/}.\n\n※ 추정치라 데이터가 쌓일수록 정확해집니다. 수동 조정 우선."} />
            <span style={st.en}>Prep Guide</span>
          </div>
          <span style={st.chip}>{data?.target_dt || target} ({data?.dow || '-'}) · 최근 {kpi?.weeks || 12}주</span>
        </div>

        {!searched ? (
          <div style={st.emptyMsg}>🔍 조회 버튼을 눌러 데이터를 조회하세요.</div>
        ) : !data || (data.products || []).length === 0 ? (
          <div style={st.emptyMsg}>과거 판매 데이터가 부족합니다.</div>
        ) : (
          <>
            <div style={st.kpiRow}>
              <Kpi accent="#059669" label="권장 총 생산량" value={numFmt(totals.rec)} unit="개"
                sub={`${kpi.item_cnt}품목${kpi.hold_cnt ? ` · ${kpi.hold_cnt} 보류` : ''}`}
                tip="최종 수량 합계(수동 입력 반영). 보류·미입력 제외." />
              <Kpi accent="#6b7280" label="예상 생산판매가" value={manwon(totals.sale)} unit="만원"
                sub="권장 × 판매가" tip="권장 생산량을 **판매가**로 환산한 예상 매출." />
              <Kpi accent="#16a34a" label="대상 요일" value={kpi.dow} unit="요일" valColor="#16a34a"
                sub={`최근 ${kpi.weeks}주 동일 요일`} tip="같은 요일 실적만 사용 (요일별 수요 패턴 반영)." />
              <Kpi accent="#dc2626" label="산출 보류" value={kpi.hold_cnt} unit="품목" valColor={kpi.hold_cnt > 0 ? '#dc2626' : '#111827'}
                sub="로스율 임계 초과" tip="로스율이 높아 데이터 신뢰 불가 → 자동 산출 제외(직접 입력)." />
              <Kpi accent="#059669" label="참조 기간" value={kpi.weeks} unit="주"
                sub="동일 요일 표본" />
            </div>

            <div style={st.card}>
              <div style={st.cardHeader}>
                <div style={st.cardTitle}>📦 품목별 권장 생산량
                  <InfoTip text={"권장 = (요일평균 + Z×표준편차) × 보정. {#4ade80}매진 +5%{/} / {#fbbf24}폐기 −10%{/} 자동 보정.\n{#60a5fa}Z{/}·{#60a5fa}수동{/} 칸을 직접 입력해 매장에 맞게 조정하세요(비우면 기본값)."} /></div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={handlePrint} style={st.printBtn}>🖨 인쇄</button>
                  <button type="button" onClick={() => setShowHelp(v => !v)} style={st.helpBtn}>
                    {showHelp ? '▲ 닫기' : 'ⓘ 계산식·입력 도움말'}</button>
                </div>
              </div>
              {showHelp && (
                <div style={st.helpPanel}>
                  <div style={st.helpH}>권장 생산량 = (요일평균 + Z × 표준편차 σ) × 보정계수</div>
                  <div style={st.helpRow}><b>요일평균</b><span>최근 {kpi.weeks}주 <b>같은 요일</b> 판매량의 평균</span></div>
                  <div style={st.helpRow}><b>σ (변동폭)</b><span>그 요일 판매가 주마다 얼마나 <b>들쭉날쭉</b>한지. σ가 크면 품절 위험 커서 여유분을 크게 잡습니다</span></div>
                  <div style={st.helpRow}><b style={{ color: '#2563eb' }}>Z (안전계수)</b><span>변동폭(σ)에 곱하는 여유분 배수. 클수록 넉넉히(품절↓·폐기↑) / 작을수록 평균에 붙임. 기본 0.5</span></div>
                  <div style={st.helpRow}><b>보정</b><span>매진 +5% / 폐기율 20%↑ −10% (자동)</span></div>
                  <div style={{ ...st.helpH, marginTop: 8 }}>직접 입력 (매장별 조정)</div>
                  <div style={st.helpRow}><span style={{ ...st.tag, ...TONE.info }}>Z 칸</span><span>안전계수 조정 → <b>권장이 자동 재계산</b></span></div>
                  <div style={st.helpRow}><span style={{ ...st.tag, ...TONE.ok }}>수동 칸</span><span>최종 수량 직접 지정(행사·단체주문). 입력하면 그 값 사용</span></div>
                  <div style={st.helpRow}><span style={{ color: '#9ca3af' }}>비우면</span><span>지금 기본 계산값 그대로 사용</span></div>
                </div>
              )}
              <div style={{ overflowX: 'auto' }}>
                <table style={st.table}>
                  <thead><tr>{[
                    ['품목', 'l'], ['요일평균'],
                    ['σ', '', '**변동폭(표준편차)**. 그 요일 판매가 주마다 얼마나 들쭉날쭉한지.\nσ가 크면(판매가 오락가락) 여유분을 크게, 작으면(안정적) 평균에 붙입니다.\n권장 = 요일평균 + Z×σ'],
                    ['Z', '', '**안전계수**. 변동폭(σ)에 곱하는 여유분 배수. 기본 0.5.\n{#4ade80}크게{/} = 넉넉히 생산(품절↓·폐기↑) / {#f87171}작게{/} = 평균에 붙임.'],
                    ['권장'], ['전일생산'], ['전일판매'], ['폐기추이'], ['자동 조정', 'l'], ['수동'],
                  ].map(([h, align, tip], i) => (
                    <th key={i} style={{ ...st.th, textAlign: align === 'l' ? 'left' : 'center' }}>
                      {tip ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, justifyContent: 'center' }}>{h}<InfoTip text={tip} /></span> : h}
                    </th>
                  ))}</tr></thead>
                  <tbody>
                    {data.products.map((p) => {
                      const tone = TONE[p.adj_tone];
                      const rec = rowRec(p);
                      const zVal = edits[p.gd_id]?.z ?? '';
                      const mVal = edits[p.gd_id]?.manual ?? '';
                      return (
                        <tr key={p.gd_id} style={p.hold ? { background: '#fdf2f2' } : undefined}>
                          <td style={{ ...st.td, textAlign: 'left', fontWeight: 600, color: '#111827' }}>{p.gd_nm}</td>
                          <td style={st.tdN}>{numFmt(p.avg)}</td>
                          <td style={{ ...st.tdN, color: '#9ca3af' }}>{numFmt(p.sd)}</td>
                          <td style={st.tdE}>
                            {p.hold ? <span style={{ color: '#d1d5db' }}>—</span> : (
                              <input type="number" step="0.1" value={zVal} placeholder={String(p.z)}
                                onChange={e => setEdit(p.gd_id, 'z', e.target.value)} style={st.editInput} />
                            )}</td>
                          <td style={{ ...st.tdN, fontWeight: 800, fontSize: 13, color: p.hold ? '#dc2626' : '#059669' }}>
                            {p.hold ? '보류' : numFmt(rec)}</td>
                          <td style={st.tdN}>{numFmt(p.prev_pdt)}</td>
                          <td style={st.tdN}>{numFmt(p.prev_bsn)}</td>
                          <td style={{ ...st.tdN, color: p.waste_rate > 20 ? '#dc2626' : p.waste_rate > 0 ? '#d97706' : '#9ca3af' }}>
                            {p.waste_rate ? `${p.waste_rate}%` : '—'}</td>
                          <td style={{ ...st.td, textAlign: 'left' }}>
                            {p.adj ? <span style={{ ...st.tag, ...(tone || TONE.bad) }}>{p.adj}</span> : <span style={{ color: '#d1d5db' }}>—</span>}</td>
                          <td style={st.tdE}>
                            <input type="number" value={mVal} placeholder={p.hold ? '입력' : String(rec ?? '')}
                              onChange={e => setEdit(p.gd_id, 'manual', e.target.value)}
                              style={{ ...st.editInput, ...(mVal !== '' ? { borderColor: '#059669', background: '#f0fdf4', fontWeight: 700 } : {}) }} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={st.note}>
                <b>Z·수동 칸을 매장에 맞게 조정하세요.</b> Z를 올리면 넉넉히(품절↓·폐기↑), 내리면 평균에 붙습니다. 행사·단체주문 등 모델이 모르는 건 <b>수동 칸</b>에 최종 수량을 직접 넣으세요. 비우면 기본 계산값을 씁니다.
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
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 12, minWidth: 700 },
  th: { fontSize: 10.5, fontWeight: 700, color: '#9ca3af', padding: '8px 10px', borderBottom: '1px solid #e5e7eb', background: '#f7f8fa', whiteSpace: 'nowrap' },
  td: { padding: '8px 10px', borderBottom: '1px solid #f1f3f5', textAlign: 'right', whiteSpace: 'nowrap', color: '#374151' },
  tdN: { padding: '8px 10px', borderBottom: '1px solid #f1f3f5', textAlign: 'right', whiteSpace: 'nowrap', color: '#111827', fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontVariantNumeric: 'tabular-nums' },
  tag: { display: 'inline-block', fontSize: 10.5, fontWeight: 700, padding: '1px 8px', borderRadius: 20 },
  tdE: { padding: '4px 6px', borderBottom: '1px solid #f1f3f5', textAlign: 'center', whiteSpace: 'nowrap' },
  editInput: { width: 56, height: 26, textAlign: 'center', fontSize: 12, fontFamily: "'DM Sans','Noto Sans KR',sans-serif", border: '1px solid #d1d5db', borderRadius: 5, background: '#fff', boxSizing: 'border-box' },
  helpBtn: { fontSize: 11, fontWeight: 600, color: '#4b5563', background: '#f3f4f6', border: '1px solid #e5e7eb', borderRadius: 6, padding: '3px 9px', cursor: 'pointer', whiteSpace: 'nowrap' },
  printBtn: { fontSize: 11, fontWeight: 700, color: '#fff', background: '#059669', border: '1px solid #059669', borderRadius: 6, padding: '3px 11px', cursor: 'pointer', whiteSpace: 'nowrap' },
  helpPanel: { background: '#f9fafb', border: '1px solid #eef0f3', borderRadius: 8, padding: '11px 14px', marginBottom: 10, display: 'flex', flexDirection: 'column', gap: 5 },
  helpH: { fontSize: 12, fontWeight: 800, color: '#111827', fontFamily: "'DM Sans','Noto Sans KR',sans-serif" },
  helpRow: { display: 'flex', gap: 10, fontSize: 12, color: '#4b5563', alignItems: 'baseline' },
  note: { fontSize: 11.5, color: '#6b7280', lineHeight: 1.7, marginTop: 12, paddingTop: 12, borderTop: '1px solid #f1f3f5' },
};

export default BakeryPrepGuide;
