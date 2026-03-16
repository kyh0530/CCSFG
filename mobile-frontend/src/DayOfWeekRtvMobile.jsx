import React, { useState, useCallback, useMemo, useRef } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { numFmt, shortAmt, BRAND, today, monthStart, COLORS } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * DayOfWeekRtvMobile - 요일·공휴일 분석 (모바일)
 * API:
 *   GET /api/day_of_week_rtv/summary   (KPI + 요일별 매출)
 *   GET /api/day_of_week_rtv/heatmap   (주차×요일 히트맵)
 *   GET /api/day_of_week_rtv/customer  (객수·객단가)
 * 메뉴 ID: m_day_of_week_rtv
 */

/* ── 리치 텍스트 파서 ── */
const parseInline = (text) => {
  const parts = [];
  const regex = /\*\*(.+?)\*\*|\{(#[0-9a-fA-F]{3,8})\}(.+?)\{\/\}/g;
  let lastIdx = 0, match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) parts.push(text.slice(lastIdx, match.index));
    if (match[1]) parts.push(<b key={match.index} style={{ color:'#fff', fontWeight:700 }}>{match[1]}</b>);
    else if (match[2] && match[3]) parts.push(<span key={match.index} style={{ color:match[2], fontWeight:600 }}>{match[3]}</span>);
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) parts.push(text.slice(lastIdx));
  return parts.length ? parts : text;
};

const parseRichText = (text) => {
  if (!text) return null;
  return text.split('\n').map((line, li) => {
    const hdr = line.match(/^\[(.+?)\](.*)$/);
    if (hdr) return (
      <div key={li} style={{ marginTop: li > 0 ? 6 : 0, marginBottom: 2 }}>
        <span style={{ color:'#fbbf24', fontWeight:700, fontSize:11.5 }}>{hdr[1]}</span>
        {hdr[2] && <span>{parseInline(hdr[2])}</span>}
      </div>
    );
    return <div key={li}>{parseInline(line)}</div>;
  });
};

/* ── InfoTip (모바일 터치 지원 + 위치 자동 조정) ── */
const InfoTip = ({ text }) => {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, below: false });
  const ref = useRef(null);
  const open = () => {
    if (ref.current) {
      const r = ref.current.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const above = r.top > 96;
      setPos({ top: above ? r.top - 8 : r.bottom + 8, left: Math.min(Math.max(cx, 130), window.innerWidth - 130), below: !above });
    }
    setShow(true);
  };
  const close = () => setShow(false);
  return (
    <span ref={ref} style={{ display:'inline-flex', alignItems:'center', marginLeft:4 }}
      onMouseEnter={open} onMouseLeave={close}
      onTouchStart={e => { e.stopPropagation(); show ? close() : open(); }}>
      <span style={{
        width:14, height:14, borderRadius:'50%', background:'#e5e7eb',
        display:'inline-flex', alignItems:'center', justifyContent:'center',
        fontSize:9, fontWeight:700, color:'#6b7280', cursor:'help', lineHeight:1,
      }}>?</span>
      {show && (
        <div style={{
          position:'fixed', top:pos.top, left:pos.left,
          transform: pos.below ? 'translate(-50%,0)' : 'translate(-50%,-100%)',
          background:'#1f2937', color:'#f9fafb', fontSize:11, lineHeight:'1.5',
          padding:'8px 12px', borderRadius:8, whiteSpace:'pre-line', width:240,
          boxShadow:'0 4px 16px rgba(0,0,0,.3)', zIndex:9999, fontWeight:400,
          pointerEvents:'none',
        }}>
          {parseRichText(text)}
          <div style={{
            position:'absolute',
            ...(pos.below
              ? { bottom:'100%', borderBottom:'5px solid #1f2937', borderTop:'none' }
              : { top:'100%', borderTop:'5px solid #1f2937', borderBottom:'none' }),
            left:'50%', transform:'translateX(-50%)',
            width:0, height:0, borderLeft:'5px solid transparent', borderRight:'5px solid transparent',
          }} />
        </div>
      )}
    </span>
  );
};

const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
const DOW_COLORS = ['#ef4444', '#111827', '#111827', '#111827', '#111827', '#111827', '#2563eb'];

const DayOfWeekRtvMobile = ({ user, onBack, onMenuOpen }) => {
  const searchCtrlRef = useRef(null);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ fromDate: monthStart(), toDate: today() });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* 데이터 */
  const [kpi, setKpi] = useState(null);
  const [dowList, setDowList] = useState([]);
  const [holidayRow, setHolidayRow] = useState(null);
  const [heatmap, setHeatmap] = useState([]);
  const [customer, setCustomer] = useState([]);

  /* 언마운트 시 진행 중인 요청 취소 */
  React.useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    setLoading(true); setSearched(true);
    try {
      const p = {
        h_id, s_id: filters.s_id || '', b_id: filters.b_id || '',
        shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      };
      const opts = { signal: ctrl.signal };
      const [summary, heatmapRes, customerRes] = await Promise.all([
        apiFetchRaw('/api/day_of_week_rtv/summary', p, opts),
        apiFetchRaw('/api/day_of_week_rtv/heatmap', p, opts),
        apiFetchRaw('/api/day_of_week_rtv/customer', p, opts),
      ]);
      setKpi(summary?.kpi || null);
      setDowList(summary?.dow || []);
      setHolidayRow(summary?.holiday_row || null);

      setHeatmap(heatmapRes || []);
      setCustomer(customerRes || []);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
      setKpi(null); setDowList([]); setHolidayRow(null); setHeatmap([]); setCustomer([]);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

  /* ── 히트맵 계산 ── */
  const heatmapData = useMemo(() => {
    if (!heatmap.length) return { weeks: [], maxAmt: 0 };
    const weekMap = {};
    let maxAmt = 0;
    heatmap.forEach(r => {
      const wk = r.week_no;
      if (!weekMap[wk]) weekMap[wk] = {};
      weekMap[wk][r.dow] = r;
      if ((Number(r.day_amt) || 0) > maxAmt) maxAmt = Number(r.day_amt) || 0;
    });
    const weeks = Object.keys(weekMap).sort((a, b) => Number(a) - Number(b)).map(wk => ({
      week_no: wk,
      days: weekMap[wk],
    }));
    return { weeks, maxAmt };
  }, [heatmap]);

  /* 요일별 최대 ratio (바 비율 계산용) */
  const maxRatio = useMemo(() => {
    if (!dowList.length) return 1;
    return Math.max(...dowList.map(d => Number(d.ratio) || 0), 1);
  }, [dowList]);

  const hasData = kpi && dowList.length > 0;

  return (
    <div style={st.root}>
      <MobileToolbar
        user={user} title="요일·공휴일 분석" filters={filters}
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
            <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</span>
          </div>
        ) : !hasData ? (
          <div style={st.emptyWrap}>
            <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 결과가 없습니다.</span>
          </div>
        ) : (
          <>
            {/* ═══ 1. KPI 카드 (2x2) ═══ */}
            <div style={st.kpiGrid}>
              <div style={st.kpiCard}>
                <span style={st.kpiLabel}>총매출<InfoTip text={"[총매출]\n조회 기간 내 **총 매출액** 합계\n{#60a5fa}영업일수{/}는 하단에 표시"} /></span>
                <span style={st.kpiValue}>{shortAmt(kpi.total_amt)}</span>
                <span style={st.kpiSub}>{numFmt(kpi.total_days)}일간</span>
              </div>
              <div style={st.kpiCard}>
                <span style={st.kpiLabel}>일평균<InfoTip text={"[일평균]\n**총매출** ÷ **영업일수**\n요일별 편차를 제거한 {#4ade80}기준 지표{/}"} /></span>
                <span style={st.kpiValue}>{shortAmt(kpi.avg_daily_amt)}</span>
              </div>
              <div style={st.kpiCard}>
                <span style={st.kpiLabel}>최고 요일<InfoTip text={"[최고 요일]\n**일평균 매출**이 {#4ade80}가장 높은{/} 요일\n하단 평균은 해당 요일의 일평균 매출"} /></span>
                <span style={{ ...st.kpiValue, color: BRAND }}>{kpi.best_dow}</span>
                <span style={st.kpiSub}>평균 {shortAmt(kpi.best_dow_avg)}</span>
              </div>
              <div style={st.kpiCard}>
                <span style={st.kpiLabel}>주말 비중<InfoTip text={"[주말 비중]\n**(토+일 매출)** ÷ **전체 매출** × 100\n{#2563eb}50% 이상{/} = 주말 매출 의존도 높음\n{#fbbf24}업종별 편차가 크므로 추이를 함께 확인{/}"} /></span>
                <span style={{ ...st.kpiValue, color: '#2563eb' }}>{(Number(kpi.weekend_ratio) || 0).toFixed(1)}%</span>
              </div>
            </div>

            {/* ═══ 2. 요일별 매출 ═══ */}
            <div style={st.sectionTitle}>요일별 매출<InfoTip text={"[요일별 매출]\n요일별 **평균·합계·객수·객단가** 비교\n막대 길이는 매출 비중(ratio) 기준\n{#4ade80}BEST{/} 표시 = 일평균 매출 최고 요일\n{#60a5fa}%{/} = 전체 일평균 대비 차이"} /></div>
            {dowList.map((d, idx) => {
              const isBest = d.dow_nm === kpi.best_dow;
              const diffPct = Number(d.avg_diff_pct) || 0;
              const barWidth = maxRatio > 0 ? Math.max(((Number(d.ratio) || 0) / maxRatio) * 100, 2) : 2;
              return (
                <div key={idx} style={{ ...st.card, ...(isBest ? st.cardBest : {}) }}>
                  <div style={st.dowHeader}>
                    <div style={st.dowLeft}>
                      <span style={{
                        ...st.dowName,
                        color: d.is_holiday ? '#ef4444' : (Number(d.dow) === 7 ? '#2563eb' : '#111827'),
                      }}>
                        {d.dow_nm}
                      </span>
                      {isBest && <span style={st.bestBadge}>BEST</span>}
                      <span style={st.dowDayCnt}>{d.day_cnt}일</span>
                    </div>
                    <div style={st.dowRight}>
                      <span style={{
                        fontSize: 11, fontWeight: 600,
                        color: diffPct > 0 ? '#059669' : diffPct < 0 ? '#ef4444' : '#6b7280',
                      }}>
                        {diffPct > 0 ? '+' : ''}{diffPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  {/* 바 차트 */}
                  <div style={st.barBg}>
                    <div style={{
                      ...st.barFill,
                      width: `${barWidth}%`,
                      background: isBest ? BRAND : (d.is_holiday ? '#fca5a5' : '#93c5fd'),
                    }} />
                  </div>
                  <div style={st.dowMetrics}>
                    <div style={st.dowMetric}>
                      <span style={st.dowMetricLabel}>평균</span>
                      <span style={st.dowMetricValue}>{shortAmt(d.avg_amt)}</span>
                    </div>
                    <div style={st.dowMetric}>
                      <span style={st.dowMetricLabel}>합계</span>
                      <span style={st.dowMetricValue}>{shortAmt(d.sum_amt)}</span>
                    </div>
                    <div style={st.dowMetric}>
                      <span style={st.dowMetricLabel}>객수</span>
                      <span style={st.dowMetricValue}>{numFmt(d.avg_cnt)}</span>
                    </div>
                    <div style={st.dowMetric}>
                      <span style={st.dowMetricLabel}>객단가</span>
                      <span style={st.dowMetricValue}>{numFmt(d.avg_price)}</span>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* ═══ 3. 공휴일 카드 ═══ */}
            {holidayRow && (
              <>
                <div style={st.sectionTitle}>공휴일 매출<InfoTip text={"[공휴일 매출]\n법정 공휴일의 **평균·합계·객수·객단가**\n{#60a5fa}%{/} = 전체 일평균 대비 차이\n{#f87171}음수{/}면 공휴일 매출이 평균보다 낮음\n{#4ade80}양수{/}면 공휴일 매출이 평균보다 높음"} /></div>
                <div style={{ ...st.card, borderLeft: '3px solid #ef4444' }}>
                  <div style={st.dowHeader}>
                    <div style={st.dowLeft}>
                      <span style={{ ...st.dowName, color: '#ef4444' }}>공휴일</span>
                      <span style={st.dowDayCnt}>{holidayRow.day_cnt}일</span>
                    </div>
                    <div style={st.dowRight}>
                      <span style={{
                        fontSize: 11, fontWeight: 600,
                        color: (Number(holidayRow.avg_diff_pct) || 0) > 0 ? '#059669' : (Number(holidayRow.avg_diff_pct) || 0) < 0 ? '#ef4444' : '#6b7280',
                      }}>
                        {(Number(holidayRow.avg_diff_pct) || 0) > 0 ? '+' : ''}{(Number(holidayRow.avg_diff_pct) || 0).toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div style={st.dowMetrics}>
                    <div style={st.dowMetric}>
                      <span style={st.dowMetricLabel}>평균</span>
                      <span style={st.dowMetricValue}>{shortAmt(holidayRow.avg_amt)}</span>
                    </div>
                    <div style={st.dowMetric}>
                      <span style={st.dowMetricLabel}>합계</span>
                      <span style={st.dowMetricValue}>{shortAmt(holidayRow.sum_amt)}</span>
                    </div>
                    <div style={st.dowMetric}>
                      <span style={st.dowMetricLabel}>객수</span>
                      <span style={st.dowMetricValue}>{numFmt(holidayRow.avg_cnt)}</span>
                    </div>
                    <div style={st.dowMetric}>
                      <span style={st.dowMetricLabel}>객단가</span>
                      <span style={st.dowMetricValue}>{numFmt(holidayRow.avg_price)}</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* ═══ 4. 히트맵 ═══ */}
            {heatmapData.weeks.length > 0 && (
              <>
                <div style={st.sectionTitle}>주차별 히트맵<InfoTip text={"[주차별 히트맵]\n색이 {#4ade80}진할수록{/} 매출이 높음\n{#4ade80}초록{/} = 평일·토요일\n{#f87171}빨강{/} = 공휴일\n빈 셀 = 해당일 매출 없음\n{#fbbf24}특정 주차·요일의 매출 패턴을 한눈에 파악{/}"} /></div>
                <div style={st.card}>
                  {/* 헤더 */}
                  <div style={st.hmRow}>
                    <div style={st.hmWeekLabel} />
                    {DOW_LABELS.map((lb, i) => (
                      <div key={i} style={{ ...st.hmColHeader, color: DOW_COLORS[i] }}>{lb}</div>
                    ))}
                  </div>
                  {/* 데이터 행 */}
                  {heatmapData.weeks.map(wk => (
                    <div key={wk.week_no} style={st.hmRow}>
                      <div style={st.hmWeekLabel}>{wk.week_no}주</div>
                      {[1, 2, 3, 4, 5, 6, 7].map(dowIdx => {
                        const cell = wk.days[dowIdx] || wk.days[String(dowIdx)];
                        const amt = cell ? (Number(cell.day_amt) || 0) : 0;
                        const intensity = heatmapData.maxAmt > 0 ? amt / heatmapData.maxAmt : 0;
                        const isHoliday = cell?.is_holiday;
                        const bg = amt === 0
                          ? '#f3f4f6'
                          : isHoliday
                            ? `rgba(239,68,68,${0.15 + intensity * 0.7})`
                            : `rgba(0,200,150,${0.1 + intensity * 0.75})`;
                        return (
                          <div key={dowIdx} style={{
                            ...st.hmCell,
                            background: bg,
                            color: intensity > 0.6 ? '#fff' : '#374151',
                          }} title={cell?.holiday_nm || ''}>
                            {amt > 0 ? shortAmt(amt) : ''}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* ═══ 5. 객수·객단가 ═══ */}
            {customer.length > 0 && (
              <>
                <div style={st.sectionTitle}>객수 / 객단가<InfoTip text={"[객수 / 객단가]\n요일별 **일평균 객수**와 **객단가** 비교\n{#60a5fa}객단가{/} = 일평균 매출 ÷ 일평균 객수\n{#4ade80}객수 많은 요일{/} → 인력·재고 집중\n{#fbbf24}객단가 높은 요일{/} → 프리미엄 메뉴 강화"} /></div>
                <div style={st.custGrid}>
                  {customer.map((c, idx) => (
                    <div key={idx} style={{
                      ...st.custCard,
                      borderTop: `3px solid ${c.is_holiday ? '#ef4444' : COLORS[idx % COLORS.length]}`,
                    }}>
                      <span style={{
                        ...st.custDow,
                        color: c.is_holiday ? '#ef4444' : '#111827',
                      }}>{c.dow_nm}</span>
                      <div style={st.custRow}>
                        <span style={st.custLabel}>객수</span>
                        <span style={st.custValue}>{numFmt(c.avg_cnt)}</span>
                      </div>
                      <div style={st.custRow}>
                        <span style={st.custLabel}>객단가</span>
                        <span style={st.custValue}>{numFmt(c.avg_price)}원</span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
          </>
        )}
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default DayOfWeekRtvMobile;

/* ════════════════════════════════════════════
   스타일
════════════════════════════════════════════ */
const st = {
  root: {
    display: 'flex', flexDirection: 'column', height: '100%',
    background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
  },
  scrollArea: {
    flex: 1, overflowY: 'auto', padding: '8px 12px 0',
    WebkitOverflowScrolling: 'touch',
  },
  emptyWrap: {
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', padding: '60px 0', gap: 12,
  },
  spinner: {
    width: 28, height: 28, borderRadius: '50%',
    border: '3px solid #e5e7eb', borderTopColor: BRAND,
    animation: 'spin 0.8s linear infinite',
  },

  /* ── KPI 카드 2x2 ── */
  kpiGrid: {
    display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12,
  },
  kpiCard: {
    background: '#fff', borderRadius: 12, padding: '14px 14px 12px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
    display: 'flex', flexDirection: 'column', gap: 2,
  },
  kpiLabel: { fontSize: 11, fontWeight: 500, color: '#6b7280' },
  kpiValue: { fontSize: 20, fontWeight: 700, color: '#111827' },
  kpiSub: { fontSize: 10, color: '#9ca3af' },

  /* ── 섹션 타이틀 ── */
  sectionTitle: {
    fontSize: 13, fontWeight: 700, color: '#374151',
    margin: '16px 0 8px', paddingLeft: 2,
  },

  /* ── 요일별 카드 ── */
  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  cardBest: {
    border: `1.5px solid ${BRAND}`, background: '#f0fdf9',
  },
  dowHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 8,
  },
  dowLeft: { display: 'flex', alignItems: 'center', gap: 6 },
  dowRight: { display: 'flex', alignItems: 'center', gap: 4 },
  dowName: { fontSize: 15, fontWeight: 700 },
  bestBadge: {
    fontSize: 9, fontWeight: 700, color: '#fff', background: BRAND,
    padding: '1px 6px', borderRadius: 4,
  },
  dowDayCnt: { fontSize: 10, color: '#9ca3af', fontWeight: 500 },

  /* 바 차트 */
  barBg: {
    width: '100%', height: 8, borderRadius: 4,
    background: '#f3f4f6', marginBottom: 8, overflow: 'hidden',
  },
  barFill: {
    height: '100%', borderRadius: 4,
    transition: 'width 0.3s ease',
  },

  /* 하단 지표 */
  dowMetrics: { display: 'flex', justifyContent: 'space-between' },
  dowMetric: { display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1 },
  dowMetricLabel: { fontSize: 10, color: '#9ca3af', fontWeight: 500 },
  dowMetricValue: { fontSize: 12, fontWeight: 600, color: '#111827' },

  /* ── 히트맵 ── */
  hmRow: {
    display: 'flex', alignItems: 'center', marginBottom: 3,
  },
  hmWeekLabel: {
    width: 32, fontSize: 9, fontWeight: 600, color: '#6b7280',
    textAlign: 'center', flexShrink: 0,
  },
  hmColHeader: {
    flex: 1, fontSize: 10, fontWeight: 600, textAlign: 'center',
    padding: '2px 0',
  },
  hmCell: {
    flex: 1, textAlign: 'center', fontSize: 8, fontWeight: 600,
    padding: '6px 1px', borderRadius: 4, margin: '0 1px',
    minHeight: 28, display: 'flex', alignItems: 'center', justifyContent: 'center',
  },

  /* ── 객수·객단가 ── */
  custGrid: {
    display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(90px, 1fr))',
    gap: 8, marginBottom: 8,
  },
  custCard: {
    background: '#fff', borderRadius: 10, padding: '10px 10px 8px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
    display: 'flex', flexDirection: 'column', gap: 4,
  },
  custDow: { fontSize: 13, fontWeight: 700, textAlign: 'center', marginBottom: 2 },
  custRow: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
  },
  custLabel: { fontSize: 10, color: '#6b7280' },
  custValue: { fontSize: 11, fontWeight: 600, color: '#111827' },
};
