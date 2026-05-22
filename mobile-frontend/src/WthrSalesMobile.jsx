import React, { useState, useCallback, useRef } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { numFmt, shortAmt, shortDate, BRAND, today, monthStart, COLORS } from './mobileUtils';
import { apiFetchRaw } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * WthrSalesMobile - 날씨매출 분석 (모바일)
 * API: GET /api/wthr-sales/summary, /trend, /weather-stat, /temp-band
 * 메뉴 ID: m_wthr_sales_rtv
 */

/* ── 날씨 코드 매핑 ── */
const WEATHER_MAP = {
  SUNNY:   { emoji: '\u2600\uFE0F', name: '맑음',   color: '#f59e0b' },
  CLOUDY:  { emoji: '\u2601\uFE0F', name: '흐림',   color: '#9ca3af' },
  RAIN:    { emoji: '\uD83C\uDF27\uFE0F', name: '비',     color: '#3b82f6' },
  SNOW:    { emoji: '\u2744\uFE0F', name: '눈',     color: '#818cf8' },
  UNKNOWN: { emoji: '\u2753',       name: '미확인', color: '#d1d5db' },
};

const getWeather = (cd) => WEATHER_MAP[cd] || WEATHER_MAP.UNKNOWN;

/* ── 리치텍스트 파서 ── */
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
const InfoTip = ({ text }) => {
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
        background: '#e5e7eb',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 9, fontWeight: 700, color: '#6b7280',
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

/* ════════════════════════════════════════════
   메인 컴포넌트
════════════════════════════════════════════ */
const WthrSalesMobile = ({ user, onBack, onMenuOpen }) => {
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

  const [summary, setSummary] = useState(null);
  const [trend, setTrend] = useState([]);
  const [weatherStat, setWeatherStat] = useState([]);
  const [tempBand, setTempBand] = useState([]);
  const [stations, setStations] = useState([]);

  /* 언마운트 시 진행 중인 요청 취소 */
  React.useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  /* ── 4개 API 병렬 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    setLoading(true);
    setSearched(true);
    try {
      const p = {
        h_id,
        s_id: filters.s_id || '',
        b_id: filters.b_id || '',
        shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate,
        to_dt: dates.toDate,
      };
      const opts = { signal: ctrl.signal };
      const [sumData, trendData, statData, bandData, stnData] = await Promise.all([
        apiFetchRaw('/api/wthr-sales/summary', p, opts),
        apiFetchRaw('/api/wthr-sales/trend', p, opts),
        apiFetchRaw('/api/wthr-sales/weather-stat', p, opts),
        apiFetchRaw('/api/wthr-sales/temp-band', p, opts),
        apiFetchRaw('/api/wthr-sales/stations',
          { h_id, s_id: p.s_id, b_id: p.b_id, shop_id: p.shop_id }, opts),
      ]);

      setSummary(sumData || null);
      setTrend(trendData || []);
      setWeatherStat(statData || []);
      setTempBand(bandData || []);
      setStations(stnData || []);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
      setSummary(null); setTrend([]); setWeatherStat([]); setTempBand([]); setStations([]);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

  /* ── 날씨별 통계 최대 매출 (비율 바 기준) ── */
  const maxStatAmt = weatherStat.reduce((m, r) => Math.max(m, Number(r.total_sal_amt) || 0), 0);

  /* ── 기온대별 최대 매출 (비율 바 기준) ── */
  const maxBandAmt = tempBand.reduce((m, r) => Math.max(m, Number(r.total_sal_amt) || 0), 0);

  /* ── 강수감소율 색상 ── */
  const wetDiffColor = (v) => {
    const n = Number(v) || 0;
    if (n < 0) return '#ef4444';
    if (n > 0) return '#22c55e';
    return '#6b7280';
  };

  /* ── 전일 대비 색상 ── */
  const diffColor = (v) => {
    const n = Number(v) || 0;
    if (n > 0) return '#22c55e';
    if (n < 0) return '#ef4444';
    return '#6b7280';
  };
  const diffSign = (v) => {
    const n = Number(v) || 0;
    if (n > 0) return '+';
    return '';
  };

  const hasData = summary || trend.length > 0 || weatherStat.length > 0 || tempBand.length > 0;

  return (
    <div style={st.root}>
      <MobileToolbar
        user={user} title="날씨매출 분석" filters={filters}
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
            {/* ═══ 매칭 관측소 ═══ */}
            {stations.length > 0 && (() => {
              const grp = new Map();
              stations.forEach(s => {
                const key = `${s.stn_nm}(${s.stn_id})`;
                if (!grp.has(key)) grp.set(key, []);
                grp.get(key).push(s);
              });
              const entries = [...grp.entries()];
              return (
                <div style={st.stnBar}>
                  <span style={st.stnLabel}>📍 매칭 관측소</span>
                  <div style={st.stnChips}>
                    {entries.map(([k, arr]) => (
                      <span key={k} style={st.stnChip}>
                        {k}{arr.length > 1 ? ` × ${arr.length}` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* ═══ 1. KPI 카드 (2x2) ═══ */}
            {summary && (
              <div style={st.kpiGrid}>
                {/* 총매출 */}
                <div style={st.kpiCard}>
                  <div style={st.kpiLabel}>
                    총매출
                    <InfoTip text={"[총매출]\n조회 기간 내 **총 매출액**\n날씨 데이터가 매칭된 일자만 집계\n{#60a5fa}기상청 관측 데이터 기준{/}"} />
                  </div>
                  <div style={st.kpiValue}>{shortAmt(summary.total_sal_amt)}</div>
                </div>
                {/* 조회일수 */}
                <div style={st.kpiCard}>
                  <div style={st.kpiLabel}>
                    조회일수
                    <InfoTip text={"[조회일수]\n조회 기간 내 **영업일수**\n{#60a5fa}날씨 정보가 매칭된 날만 포함{/}\n휴무일·미관측일은 제외"} />
                  </div>
                  <div style={st.kpiValue}>
                    {numFmt(summary.total_days)}<span style={st.kpiUnit}>일</span>
                  </div>
                </div>
                {/* 강수감소율 */}
                <div style={st.kpiCard}>
                  <div style={st.kpiLabel}>
                    강수감소율
                    <InfoTip text={"[강수감소율]\n**산출식**: (강수평균 - 맑음평균) / 맑음평균 × 100\n{#f87171}음수(-)일수록 비/눈 시 매출 타격이 큼{/}\n{#4ade80}양수(+)면 강수 시 오히려 매출 증가{/}\n{#fbbf24}업종별 편차가 크므로 추이를 함께 확인{/}"} />
                  </div>
                  <div style={{ ...st.kpiValue, color: wetDiffColor(summary.wet_diff_pct) }}>
                    {diffSign(summary.wet_diff_pct)}{Number(summary.wet_diff_pct || 0).toFixed(1)}<span style={st.kpiUnit}>%</span>
                  </div>
                </div>
                {/* 기온상관계수 */}
                <div style={st.kpiCard}>
                  <div style={st.kpiLabel}>
                    기온상관계수
                    <InfoTip text={"[기온상관계수]\n기온과 매출의 **피어슨 상관계수** (-1 ~ +1)\n{#4ade80}+1에 가까움{/} → 기온↑ 매출↑ (양의 상관)\n{#f87171}-1에 가까움{/} → 기온↑ 매출↓ (음의 상관)\n{#60a5fa}0에 가까움{/} → 기온과 매출 무관\n{#fbbf24}|0.3| 미만이면 상관성이 약한 편{/}"} />
                  </div>
                  <div style={st.kpiValue}>
                    {Number(summary.corr_ta_sal || 0).toFixed(2)}
                  </div>
                </div>
              </div>
            )}

            {/* ═══ 2. 맑음 vs 강수 비교 ═══ */}
            {summary && (
              <div style={st.card}>
                <div style={st.sectionTitle}>
                  맑음 vs 강수 비교
                  <InfoTip text={"[맑음 vs 강수 비교]\n{#4ade80}맑음{/}: SUNNY 관측일\n{#f87171}강수{/}: RAIN + SNOW 관측일\n**일평균 매출** 기준으로 비교\n{#fbbf24}흐림(CLOUDY)은 제외됨{/}"} />
                </div>
                <div style={st.vsRow}>
                  {/* 맑음 */}
                  <div style={st.vsCol}>
                    <div style={{ fontSize: 22, marginBottom: 4 }}>{'\u2600\uFE0F'}</div>
                    <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 4 }}>맑음</div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#f59e0b' }}>
                      {shortAmt(summary.sunny_avg)}
                    </div>
                    <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 2 }}>
                      일평균 / {numFmt(summary.sunny_days)}일
                    </div>
                  </div>
                  {/* VS 구분선 */}
                  <div style={st.vsDivider}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#d1d5db' }}>VS</span>
                  </div>
                  {/* 강수 */}
                  <div style={st.vsCol}>
                    <div style={{ fontSize: 22, marginBottom: 4 }}>{'\uD83C\uDF27\uFE0F'}</div>
                    <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 4 }}>강수</div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#3b82f6' }}>
                      {shortAmt(summary.wet_avg)}
                    </div>
                    <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 2 }}>
                      일평균 / {numFmt(summary.wet_days)}일
                    </div>
                  </div>
                </div>
                {/* 차이 바 */}
                {(() => {
                  const sunnyN = Number(summary.sunny_avg) || 0;
                  const wetN = Number(summary.wet_avg) || 0;
                  const maxVal = Math.max(sunnyN, wetN, 1);
                  return (
                    <div style={{ marginTop: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <span style={{ fontSize: 10, color: '#f59e0b', width: 28, flexShrink: 0 }}>맑음</span>
                        <div style={st.barBg}>
                          <div style={{ ...st.barFill, width: `${(sunnyN / maxVal) * 100}%`, background: '#f59e0b' }} />
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 10, color: '#3b82f6', width: 28, flexShrink: 0 }}>강수</span>
                        <div style={st.barBg}>
                          <div style={{ ...st.barFill, width: `${(wetN / maxVal) * 100}%`, background: '#3b82f6' }} />
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* ═══ 3. 날씨별 통계 ═══ */}
            {weatherStat.length > 0 && (
              <div style={{ marginBottom: 8 }}>
                <div style={st.sectionHeader}>
                  날씨별 통계
                  <InfoTip text={"[날씨별 통계]\n날씨 유형별 **일수·평균·총매출·객수·객단가**\n{#4ade80}맑음{/} 대비 {#f87171}비/눈{/} 시 매출 변화를 확인\n막대 길이는 총매출 비율 기준\n{#60a5fa}객단가 = 총매출 / 총객수{/}"} />
                </div>
                {weatherStat.map((row, idx) => {
                  const w = getWeather(row.weather_cd);
                  const pct = maxStatAmt > 0 ? ((Number(row.total_sal_amt) || 0) / maxStatAmt * 100) : 0;
                  return (
                    <div key={idx} style={st.card}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 20 }}>{w.emoji}</span>
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>{w.name}</div>
                            <div style={{ fontSize: 10, color: '#9ca3af' }}>{numFmt(row.day_cnt)}일</div>
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>{shortAmt(row.total_sal_amt)}</div>
                          <div style={{ fontSize: 10, color: '#6b7280' }}>총매출</div>
                        </div>
                      </div>
                      {/* 비율 바 */}
                      <div style={st.barBg}>
                        <div style={{ ...st.barFill, width: `${pct}%`, background: w.color }} />
                      </div>
                      {/* 상세 수치 */}
                      <div style={st.statRow}>
                        <div style={st.statItem}>
                          <span style={st.statLabel}>일평균</span>
                          <span style={st.statValue}>{shortAmt(row.avg_sal_amt)}</span>
                        </div>
                        <div style={st.statDivider} />
                        <div style={st.statItem}>
                          <span style={st.statLabel}>평균객수</span>
                          <span style={st.statValue}>{numFmt(row.avg_cus_cnt)}</span>
                        </div>
                        <div style={st.statDivider} />
                        <div style={st.statItem}>
                          <span style={st.statLabel}>객단가</span>
                          <span style={st.statValue}>{numFmt(row.unit_price)}원</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ═══ 4. 기온대별 통계 ═══ */}
            {tempBand.length > 0 && (
              <div style={{ marginBottom: 8 }}>
                <div style={st.sectionHeader}>
                  기온대별 통계
                  <InfoTip text={"[기온대별 통계]\n기온 구간별 **일수·평균·총매출·객수** 비교\n{#fbbf24}고온{/}·{#60a5fa}저온{/} 구간에서 매출 변화 파악\n매출이 가장 높은 기온대 = 최적 영업 조건\n{#4ade80}일평균 매출이 높은 구간을 주목{/}"} />
                </div>
                {tempBand.map((row, idx) => {
                  const pct = maxBandAmt > 0 ? ((Number(row.total_sal_amt) || 0) / maxBandAmt * 100) : 0;
                  const colorIdx = idx % COLORS.length;
                  return (
                    <div key={idx} style={st.card}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{
                            width: 32, height: 32, borderRadius: 8,
                            background: COLORS[colorIdx] + '18',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 11, fontWeight: 700, color: COLORS[colorIdx],
                          }}>
                            {row.band_nm}
                          </div>
                          <div>
                            <div style={{ fontSize: 10, color: '#9ca3af' }}>{numFmt(row.day_cnt)}일</div>
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>{shortAmt(row.total_sal_amt)}</div>
                          <div style={{ fontSize: 10, color: '#6b7280' }}>총매출</div>
                        </div>
                      </div>
                      {/* 비율 바 */}
                      <div style={st.barBg}>
                        <div style={{ ...st.barFill, width: `${pct}%`, background: COLORS[colorIdx] }} />
                      </div>
                      {/* 상세 수치 */}
                      <div style={st.statRow}>
                        <div style={st.statItem}>
                          <span style={st.statLabel}>일평균</span>
                          <span style={st.statValue}>{shortAmt(row.avg_sal_amt)}</span>
                        </div>
                        <div style={st.statDivider} />
                        <div style={st.statItem}>
                          <span style={st.statLabel}>평균객수</span>
                          <span style={st.statValue}>{numFmt(row.avg_cus_cnt)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* ═══ 5. 일별 추이 ═══ */}
            {trend.length > 0 && (
              <div style={{ marginBottom: 8 }}>
                <div style={st.sectionHeader}>
                  일별 추이
                  <InfoTip text={"[일별 추이]\n일자별 **매출·객수·기온·강수량** 표시\n{#4ade80}전일대비 +{/} 매출 증가 / {#f87171}전일대비 -{/} 매출 감소\n{#60a5fa}강수량(mm){/}이 표시된 날은 비/눈 관측일\n{#fbbf24}날씨 변화와 매출 등락의 패턴을 확인{/}"} />
                </div>
                {trend.map((row, idx) => {
                  const w = getWeather(row.weather_cd);
                  const diff = Number(row.prev_diff_pct) || 0;
                  return (
                    <div key={idx} style={st.card}>
                      {/* 상단: 날짜 + 날씨 + 매출 */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 18 }}>{w.emoji}</span>
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>
                              {shortDate(row.sal_dt)}
                              <span style={{
                                fontSize: 10, fontWeight: 500, marginLeft: 4,
                                color: row.dow_num === 0 ? '#ef4444' : row.dow_num === 6 ? '#3b82f6' : '#6b7280',
                              }}>
                                {row.dow_nm}
                              </span>
                            </div>
                            <div style={{ fontSize: 10, color: '#9ca3af', marginTop: 1 }}>
                              {Number(row.avg_ta || 0).toFixed(1)}{'\u00B0C'}
                              {Number(row.sum_rn) > 0 && (
                                <span style={{ marginLeft: 6, color: '#3b82f6' }}>
                                  {Number(row.sum_rn).toFixed(1)}mm
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>
                            {shortAmt(row.sal_amt)}
                          </div>
                          <div style={{
                            fontSize: 11, fontWeight: 600,
                            color: diffColor(diff),
                          }}>
                            {diffSign(diff)}{diff.toFixed(1)}%
                          </div>
                        </div>
                      </div>
                      {/* 하단: 객수 + 객단가 + 기온범위 */}
                      <div style={st.statRow}>
                        <div style={st.statItem}>
                          <span style={st.statLabel}>객수</span>
                          <span style={st.statValue}>{numFmt(row.cus_cnt)}</span>
                        </div>
                        <div style={st.statDivider} />
                        <div style={st.statItem}>
                          <span style={st.statLabel}>객단가</span>
                          <span style={st.statValue}>{numFmt(row.unit_price)}원</span>
                        </div>
                        <div style={st.statDivider} />
                        <div style={st.statItem}>
                          <span style={st.statLabel}>기온</span>
                          <span style={st.statValue}>
                            {Number(row.min_ta || 0).toFixed(0)}~{Number(row.max_ta || 0).toFixed(0)}{'\u00B0C'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default WthrSalesMobile;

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

  /* 매칭 관측소 바 */
  stnBar: {
    display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8,
    padding: '8px 12px', background: '#fff', borderRadius: 10,
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  stnLabel: {
    fontSize: 11, fontWeight: 600, color: '#6b7280', flexShrink: 0,
  },
  stnChips: {
    display: 'flex', flexWrap: 'wrap', gap: 4, flex: 1,
  },
  stnChip: {
    fontSize: 11, fontWeight: 600, padding: '2px 8px',
    borderRadius: 10, background: '#eff6ff', color: '#1d4ed8',
  },

  /* KPI 2x2 그리드 */
  kpiGrid: {
    display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8,
  },
  kpiCard: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  kpiLabel: {
    fontSize: 11, fontWeight: 600, color: '#6b7280', marginBottom: 6,
    display: 'flex', alignItems: 'center',
  },
  kpiValue: {
    fontSize: 20, fontWeight: 700, color: '#111827',
  },
  kpiUnit: {
    fontSize: 12, fontWeight: 500, color: '#9ca3af', marginLeft: 2,
  },

  /* 카드 공통 */
  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },

  /* 섹션 제목 (카드 내부) */
  sectionTitle: {
    fontSize: 13, fontWeight: 700, color: '#111827', marginBottom: 10,
    display: 'flex', alignItems: 'center',
  },

  /* 섹션 헤더 (카드 외부) */
  sectionHeader: {
    fontSize: 13, fontWeight: 700, color: '#111827',
    padding: '6px 4px 6px', marginBottom: 4,
    display: 'flex', alignItems: 'center',
  },

  /* 맑음 vs 강수 */
  vsRow: {
    display: 'flex', alignItems: 'center',
  },
  vsCol: {
    flex: 1, textAlign: 'center', padding: '8px 0',
  },
  vsDivider: {
    width: 1, height: 50, background: '#e5e7eb', flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    position: 'relative',
  },

  /* 비율 바 */
  barBg: {
    height: 4, background: '#f3f4f6', borderRadius: 2, overflow: 'hidden',
    marginTop: 6,
  },
  barFill: {
    height: '100%', borderRadius: 2, transition: 'width 0.4s ease',
  },

  /* 통계 행 */
  statRow: {
    display: 'flex', alignItems: 'center', marginTop: 8,
    padding: '6px 0 0', borderTop: '1px solid #f3f4f6',
  },
  statItem: {
    flex: 1, textAlign: 'center',
  },
  statLabel: {
    display: 'block', fontSize: 10, color: '#9ca3af', marginBottom: 2,
  },
  statValue: {
    display: 'block', fontSize: 12, fontWeight: 600, color: '#374151',
  },
  statDivider: {
    width: 1, height: 24, background: '#f3f4f6', flexShrink: 0,
  },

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
