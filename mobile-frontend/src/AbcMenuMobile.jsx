import React, { useState, useCallback, useRef } from 'react';
import {
  ComposedChart, Bar, Line,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ReferenceLine, ResponsiveContainer, Cell,
} from 'recharts';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { numFmt, shortAmt, BRAND, today, monthStart } from './mobileUtils';
import { useAbort } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * AbcMenuMobile – ABC 상품 분석 (모바일)
 * PC: AbcMenuReport.jsx
 * API: GET /api/abc-menu/list, /api/abc-menu/summary
 * 메뉴 ID: m_abc_menu_rtv
 */

const GRADE = {
  A: { color: '#2563eb', bg: '#eff6ff', label: '핵심메뉴' },
  B: { color: '#059669', bg: '#f0fdf4', label: '일반메뉴' },
  C: { color: '#dc2626', bg: '#fef2f2', label: '부진메뉴' },
};

/* ── 리치 텍스트 파서 ── */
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

/* ── InfoTip (모바일 터치 지원 + 위치 자동 조정) ── */
const InfoTip = ({ text, light = false }) => {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, below: false });
  const ref = useRef(null);
  const open = () => {
    if (ref.current) {
      const r = ref.current.getBoundingClientRect();
      const centerX = r.left + r.width / 2;
      const fitsAbove = r.top > 96;
      setPos({
        top: fitsAbove ? r.top - 8 : r.bottom + 8,
        left: Math.min(Math.max(centerX, 130), window.innerWidth - 130),
        below: !fitsAbove,
      });
    }
    setShow(true);
  };
  const close = () => setShow(false);
  return (
    <span ref={ref} style={{ display: 'inline-flex', alignItems: 'center', marginLeft: 4 }}
      onMouseEnter={open} onMouseLeave={close}
      onTouchStart={e => { e.stopPropagation(); show ? close() : open(); }}>
      <span style={{
        width: 14, height: 14, borderRadius: '50%',
        background: light ? 'rgba(255,255,255,0.3)' : '#e5e7eb',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 9, fontWeight: 700, color: light ? '#fff' : '#6b7280',
        cursor: 'help', lineHeight: 1,
      }}>?</span>
      {show && (
        <div style={{
          position: 'fixed', top: pos.top, left: pos.left,
          transform: pos.below ? 'translate(-50%,0)' : 'translate(-50%,-100%)',
          background: '#1f2937', color: '#f9fafb', fontSize: 11, lineHeight: '1.5',
          padding: '8px 12px', borderRadius: 8, whiteSpace: 'pre-line', width: 240,
          boxShadow: '0 4px 16px rgba(0,0,0,.3)', zIndex: 9999, fontWeight: 400,
          pointerEvents: 'none',
        }}>
          {parseRichText(text)}
          <div style={{
            position: 'absolute',
            ...(pos.below
              ? { bottom: '100%', borderBottom: '5px solid #1f2937', borderTop: 'none' }
              : { top: '100%', borderTop: '5px solid #1f2937', borderBottom: 'none' }),
            left: '50%', transform: 'translateX(-50%)',
            width: 0, height: 0, borderLeft: '5px solid transparent', borderRight: '5px solid transparent',
          }} />
        </div>
      )}
    </span>
  );
};

/* ── 커스텀 차트 툴팁 ── */
const ChartTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  const gr = GRADE[d.grade] || GRADE.C;
  return (
    <div style={{
      background: '#fff', border: `1px solid ${gr.color}44`, borderRadius: 10,
      padding: '8px 12px', boxShadow: '0 4px 16px rgba(0,0,0,0.12)', minWidth: 140,
    }}>
      <div style={{ fontWeight: 700, color: '#111827', fontSize: 12, marginBottom: 4 }}>{d.fullName || d.menu_nm}</div>
      <div style={{ fontSize: 11, color: '#6b7280' }}>판매 {numFmt(d.sal_qty)}건</div>
      <div style={{ fontSize: 11, color: '#111827', fontWeight: 600 }}>매출 {numFmt(d.sal_amt)}원</div>
      <div style={{ fontSize: 11, color: gr.color, fontWeight: 600 }}>누적 {d.cum_pct}%</div>
      <span style={{
        display: 'inline-block', background: gr.color, color: '#fff',
        fontSize: 9, fontWeight: 800, padding: '1px 6px', borderRadius: 10, marginTop: 4,
      }}>{d.grade}등급</span>
    </div>
  );
};

/* ════════════════════════════════════════════
   메인 컴포넌트
════════════════════════════════════════════ */
const AbcMenuMobile = ({ user, onBack, onMenuOpen }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ fromDate: monthStart(), toDate: today() });
  const [data, setData] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [viewMode, setViewMode] = useState('all');

  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    setLoading(true); setSearched(true);
    try {
      const params = {
        h_id, s_id: filters.s_id || '', b_id: filters.b_id || '',
        shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      };
      const listData = await apiFetch('/api/abc-menu/list', params);
      if (!listData) return; // aborted
      setData(listData);
      const sumData = await apiFetch('/api/abc-menu/summary', params);
      if (!sumData) return; // aborted
      setSummary(sumData);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error'); setData([]); setSummary(null);
    } finally { setLoading(false); }
  }, [filters, dates, user]);

  /* 파생 데이터 */
  const totalAmt = data.reduce((s, r) => s + (Number(r.sal_amt) || 0), 0);
  const gradeData = {
    A: data.filter(r => r.grade === 'A'),
    B: data.filter(r => r.grade === 'B'),
    C: data.filter(r => r.grade === 'C'),
  };
  const aCount = gradeData.A.length;
  const aPct = totalAmt ? Math.round(gradeData.A.reduce((s, r) => s + r.sal_amt, 0) / totalAmt * 100) : 80;
  const aMenuPct = data.length ? Math.round(aCount / data.length * 100) : 20;

  /* 파레토 차트용 — 등급별 TOP 5 */
  const chartData = [
    ...gradeData.A.slice(0, 5),
    ...gradeData.B.slice(0, 5),
    ...gradeData.C.slice(0, 5),
  ].map(r => ({
    ...r,
    fullName: r.menu_nm,
    menu_nm: r.menu_nm?.length > 5 ? r.menu_nm.slice(0, 5) + '..' : r.menu_nm,
  }));

  /* 등급 필터 */
  const displayData = viewMode === 'all' ? data : data.filter(r => r.grade === viewMode);

  return (
    <div style={st.root}>
      <MobileToolbar
        user={user} title="ABC 상품 분석" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="range" dates={dates} onDateChange={setDates}
      />

      <div style={st.scrollArea}>
        {loading ? (
          <div style={st.emptyWrap}>
            <div style={st.spinner} />
            <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 중...</span>
            <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
          </div>
        ) : !searched ? (
          <div style={st.emptyWrap}>
            <span style={{ color: '#9ca3af', fontSize: 13 }}>🔍 조회 버튼을 눌러 데이터를 조회하세요.</span>
          </div>
        ) : data.length === 0 ? (
          <div style={st.emptyWrap}>
            <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 결과가 없습니다.</span>
          </div>
        ) : (
          <>
            {/* ── 파레토 인사이트 헤더 ── */}
            <div style={st.insightCard}>
              <div style={st.insightLabel}>
                파레토 법칙 · ABC 분석
                <InfoTip text={"[파레토 법칙 (80/20 Rule)]\n전체 매출의 **80%**는 상위 **20%** 메뉴에서 발생한다는 경제학 법칙입니다.\n\n[ABC 등급 기준]\n{#4ade80}A등급{/} — 누적매출 상위 **70%** 이내 (핵심 메뉴)\n{#fbbf24}B등급{/} — 누적매출 70~**90%** 구간 (일반 메뉴)\n{#f87171}C등급{/} — 누적매출 90~**100%** 구간 (부진 메뉴)\n\n[활용 방법]\n{#4ade80}A등급{/}: 품절 방지, 프로모션 우선 배치\n{#fbbf24}B등급{/}: A등급 육성 가능성 검토\n{#f87171}C등급{/}: 메뉴 정리 또는 개선 검토\n{#60a5fa}기간별 추이를 비교하면 등급 변동을 파악할 수 있습니다.{/}"} />
              </div>
              <div style={st.insightTitle}>
                매출 상위 <span style={{ color: '#2563eb' }}>{aMenuPct}%</span> 메뉴가 전체 매출의 <span style={{ color: '#2563eb' }}>{aPct}%</span>를 차지합니다.
              </div>
              <div style={st.insightDesc}>
                <div style={st.insightRow}>
                  <span style={{ ...st.insightDot, background: '#2563eb' }} />
                  <span><b style={{ color: '#2563eb' }}>A등급 (0~80%)</b> — 핵심 메뉴. 최우선 관리</span>
                </div>
                <div style={st.insightRow}>
                  <span style={{ ...st.insightDot, background: '#059669' }} />
                  <span><b style={{ color: '#059669' }}>B등급 (80~95%)</b> — 안정 메뉴. A등급 육성 가능</span>
                </div>
                <div style={st.insightRow}>
                  <span style={{ ...st.insightDot, background: '#dc2626' }} />
                  <span><b style={{ color: '#dc2626' }}>C등급 (95~100%)</b> — 부진 메뉴. 정리·개선 검토</span>
                </div>
              </div>
            </div>

            {/* ── 등급별 KPI 카드 ── */}
            <div style={st.gradeBar}>
              {['A', 'B', 'C'].map(g => {
                const d = summary?.[g] || {};
                const gr = GRADE[g];
                const active = viewMode === g;
                const items = gradeData[g];
                const gQty = items.reduce((s, r) => s + (Number(r.sal_qty) || 0), 0);
                const avgPrice = gQty ? Math.round(items.reduce((s, r) => s + (Number(r.sal_amt) || 0), 0) / gQty) : 0;
                return (
                  <div key={g} style={{
                    ...st.gradeCard,
                    borderColor: active ? gr.color : '#e5e7eb',
                    background: active ? gr.bg : '#fff',
                  }} onClick={() => setViewMode(viewMode === g ? 'all' : g)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                      <span style={{ ...st.gradeBadge, background: gr.color }}>{g}</span>
                      <span style={{ fontSize: 9, color: '#6b7280' }}>{gr.label}</span>
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#111827' }}>
                      {d.count || 0}<small style={{ fontSize: 9, color: '#9ca3af', marginLeft: 1 }}>개</small>
                      <span style={{ fontSize: 11, color: gr.color, fontWeight: 700, marginLeft: 4 }}>
                        {d.share_pct || 0}%
                      </span>
                    </div>
                    <div style={{ fontSize: 9, color: '#6b7280', marginTop: 2 }}>
                      평균 {numFmt(avgPrice)}원
                    </div>
                  </div>
                );
              })}
            </div>

            {/* ── 파레토 차트 (등급별 TOP 5) ── */}
            {viewMode === 'all' && (
              <div style={st.chartCard}>
                <div style={st.chartTitle}>
                  ABC 매출 분석 (등급별 TOP 5)
                  <InfoTip text={"[차트 구성]\n{#60a5fa}막대{/} — 등급별 상위 5개 메뉴의 매출액\n{#fbbf24}꺾은선{/} — 누적 매출 비중(%)\n\n[기준선 해석]\n{#4ade80}80% 기준선{/} = A등급 / B등급 경계\n{#f87171}95% 기준선{/} = B등급 / C등급 경계\n\n{#60a5fa}막대가 높을수록 매출 기여도가 큰 핵심 메뉴입니다.{/}"} />
                </div>
                <ResponsiveContainer width="100%" height={220}>
                  <ComposedChart data={chartData} margin={{ top: 8, right: 30, left: -5, bottom: 35 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                    <ReferenceLine yAxisId="right" y={80} stroke="rgba(37,99,235,0.4)" strokeDasharray="5 4"
                      label={{ value: '80%', position: 'insideTopRight', fill: '#2563eb', fontSize: 9, fontWeight: 600 }} />
                    <ReferenceLine yAxisId="right" y={95} stroke="rgba(5,150,105,0.4)" strokeDasharray="5 4"
                      label={{ value: '95%', position: 'insideTopRight', fill: '#059669', fontSize: 9, fontWeight: 600 }} />
                    <XAxis dataKey="menu_nm" tick={{ fontSize: 8 }} interval={0}
                      angle={-25} textAnchor="end" height={45} tickLine={false} />
                    <YAxis yAxisId="left" tick={{ fontSize: 9 }} tickLine={false} axisLine={false}
                      tickFormatter={shortAmt} width={35} />
                    <YAxis yAxisId="right" orientation="right" domain={[0, 100]}
                      ticks={[0, 25, 50, 75, 100]} tick={{ fontSize: 9 }}
                      tickLine={false} axisLine={false} tickFormatter={v => v + '%'} width={30} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar yAxisId="left" dataKey="sal_amt" name="매출" radius={[3, 3, 0, 0]} barSize={16}>
                      {chartData.map((d, i) => (
                        <Cell key={i} fill={GRADE[d.grade]?.color || '#9ca3af'} opacity={0.8} />
                      ))}
                    </Bar>
                    <Line yAxisId="right" dataKey="cum_pct" name="누적비중"
                      stroke="#f59e0b" strokeWidth={2} dot={{ r: 3, fill: '#f59e0b' }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* ── 등급별 TOP 5 리스트 ── */}
            {(viewMode === 'all' ? ['A', 'B', 'C'] : [viewMode]).map(grade => {
              const gr = GRADE[grade];
              const items = gradeData[grade]?.slice(0, 5) || [];
              if (items.length === 0) return null;
              return (
                <div key={grade} style={{ marginBottom: 10 }}>
                  <div style={st.gradeHeader}>
                    <span style={{ ...st.gradeBadge, background: gr.color }}>{grade}</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: gr.color }}>{gr.label} TOP 5</span>
                    <span style={{ fontSize: 10, color: '#9ca3af', marginLeft: 'auto' }}>{gradeData[grade].length}개 중 상위 5개</span>
                  </div>
                  {items.map((row, idx) => {
                    const rank = data.indexOf(row) + 1;
                    return (
                      <div key={idx} style={st.card}>
                        <div style={st.cardTop}>
                          <div style={st.cardLeft}>
                            <span style={{
                              ...st.rankBadge,
                              background: rank <= 3 ? '#fef3c7' : '#f3f4f6',
                              color: rank <= 3 ? '#d97706' : '#9ca3af',
                            }}>{rank}</span>
                            <div>
                              <div style={st.cardName}>{row.menu_nm}</div>
                              <div style={st.cardSub}>{numFmt(row.sal_qty)}건 판매</div>
                            </div>
                          </div>
                          <div style={st.cardRight}>
                            <span style={st.cardAmt}>{numFmt(row.sal_amt)}원</span>
                            <span style={{ ...st.gradeBadgeSmall, background: gr.color }}>{grade}</span>
                          </div>
                        </div>
                        <div style={st.barRow}>
                          <div style={st.barBg}>
                            <div style={{
                              ...st.barFill,
                              width: `${Math.min(row.cum_pct || 0, 100)}%`,
                              background: gr.color,
                            }} />
                          </div>
                          <span style={st.barPct}>{row.share_pct}%</span>
                          <span style={{ ...st.barCum, color: gr.color }}>누적 {row.cum_pct}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </>
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default AbcMenuMobile;

/* ════════════════════════════════════════════
   스타일
════════════════════════════════════════════ */
const st = {
  root: {
    display: 'flex', flexDirection: 'column', height: '100%',
    background: '#f4f6f9', position: 'relative',
    fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
  },
  scrollArea: {
    flex: 1, overflowY: 'auto', padding: '8px 12px 0',
    WebkitOverflowScrolling: 'touch',
  },

  /* 인사이트 헤더 */
  insightCard: {
    background: '#fff', borderRadius: 12, padding: '14px 14px 12px',
    marginBottom: 10, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
    borderLeft: '3px solid #2563eb',
  },
  insightLabel: {
    fontSize: 10, fontWeight: 700, color: '#9ca3af',
    letterSpacing: 0.5, marginBottom: 6,
    display: 'flex', alignItems: 'center',
  },
  insightTitle: {
    fontSize: 14, fontWeight: 700, color: '#111827', lineHeight: 1.4, marginBottom: 8,
  },
  insightDesc: { display: 'flex', flexDirection: 'column', gap: 3 },
  insightRow: { display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 11, color: '#6b7280', lineHeight: 1.5 },
  insightDot: { width: 8, height: 8, borderRadius: 2, flexShrink: 0, marginTop: 3 },

  /* 등급 KPI */
  gradeBar: {
    display: 'flex', gap: 8, marginBottom: 10,
  },
  gradeHeader: {
    display: 'flex', alignItems: 'center', gap: 6,
    padding: '8px 4px 6px', marginBottom: 4,
    borderBottom: '1px solid #e5e7eb',
  },
  gradeCard: {
    flex: 1, padding: '10px 8px', borderRadius: 10,
    border: '1.5px solid #e5e7eb', cursor: 'pointer',
    overflow: 'visible',
  },
  gradeBadge: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    width: 16, height: 16, borderRadius: '50%',
    color: '#fff', fontSize: 9, fontWeight: 800,
  },
  gradeBadgeSmall: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    width: 16, height: 16, borderRadius: '50%',
    color: '#fff', fontSize: 9, fontWeight: 800,
  },

  /* 차트 */
  chartCard: {
    background: '#fff', borderRadius: 12, padding: '14px 8px 8px',
    marginBottom: 10, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  chartTitle: {
    fontSize: 12, fontWeight: 700, color: '#111827', marginBottom: 8,
    paddingLeft: 6, display: 'flex', alignItems: 'center',
  },

  /* 카드 */
  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  cardTop: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 8,
  },
  cardLeft: { display: 'flex', alignItems: 'center', gap: 10 },
  rankBadge: {
    width: 24, height: 24, borderRadius: 6,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 11, fontWeight: 800, flexShrink: 0,
  },
  cardName: { fontSize: 13, fontWeight: 600, color: '#111827' },
  cardSub: { fontSize: 10, color: '#9ca3af', marginTop: 1 },
  cardRight: { display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 },
  cardAmt: { fontSize: 14, fontWeight: 700, color: '#111827' },

  /* 비중 바 */
  barRow: { display: 'flex', alignItems: 'center', gap: 8 },
  barBg: { flex: 1, height: 4, background: '#f3f4f6', borderRadius: 2, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 2 },
  barPct: { fontSize: 10, fontWeight: 600, color: '#6b7280', width: 30, textAlign: 'right' },
  barCum: { fontSize: 10, fontWeight: 600, width: 58, textAlign: 'right' },

  /* 빈/로딩 */
  emptyWrap: {
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', padding: '60px 0', gap: 12,
  },
  spinner: {
    width: 28, height: 28, borderRadius: '50%',
    border: '3px solid #e5e7eb', borderTopColor: BRAND,
    animation: 'spin 0.8s linear infinite',
  },
};
