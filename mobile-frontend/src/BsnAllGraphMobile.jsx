import { useState, useCallback, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { numFmt, shortAmt, BRAND, today, monthStart, COLORS } from './mobileUtils';
import { useAbort } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * BsnAllGraphMobile - 종합매출 분석 (모바일)
 * 탭: 월별 / 시간대별 / 분류별
 *
 * API:
 *   GET /api/bsn-all-graph/month   (월별 - year 파라미터)
 *   GET /api/bsn-all-graph/tm      (시간대별 - fm_dt, to_dt)
 *   GET /api/bsn-all-graph/gdmr    (분류별 - fm_dt, to_dt, gdmj_id, gdmr_id)
 */

const TABS = [
  { key: 'month', label: '월별' },
  { key: 'tm',    label: '시간대별' },
  { key: 'gdmr',  label: '분류별' },
];

const MONTH_NAMES = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];

/* 성장률 계산 */
const growthRate = (cur, pre) => {
  const c = Number(cur) || 0;
  const p = Number(pre) || 0;
  if (p === 0) return c > 0 ? '+100.0' : '0.0';
  return ((c - p) / Math.abs(p) * 100).toFixed(1);
};

/* 성장률 색상 */
const growthColor = (rate) => {
  const n = parseFloat(rate);
  if (n > 0) return '#ef4444';
  if (n < 0) return '#2563eb';
  return '#6b7280';
};

/* 성장률 표시 문자열 */
const growthLabel = (rate) => {
  const n = parseFloat(rate);
  if (n > 0) return `+${rate}%`;
  return `${rate}%`;
};


const BsnAllGraphMobile = ({ user, onBack, onMenuOpen }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  /* ── 공통 state ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ fromDate: monthStart(), toDate: today() });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [tab, setTab] = useState('month');

  /* ── 탭별 데이터 ── */
  const [monthData, setMonthData] = useState([]);
  const [tmData, setTmData] = useState([]);
  const [gdmrData, setGdmrData] = useState([]);

  /* ── 탭 전환 ── */
  const handleTabChange = useCallback((newTab) => {
    setTab(newTab);
    setMonthData([]);
    setTmData([]);
    setGdmrData([]);
    setSearched(false);
  }, []);

  /* ═══ 조회: 월별 ═══ */
  const doSearchMonth = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    setLoading(true); setSearched(true);
    try {
      const year = (dates.fromDate || today()).slice(0, 4);
      const data = await apiFetch('/api/bsn-all-graph/month', {
        h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL',
        year,
      });
      if (!data) return; // aborted
      setMonthData(data);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
      setMonthData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

  /* ═══ 조회: 시간대별 ═══ */
  const doSearchTm = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    setLoading(true); setSearched(true);
    try {
      const data = await apiFetch('/api/bsn-all-graph/tm', {
        h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!data) return; // aborted
      setTmData(data);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
      setTmData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

  /* ═══ 조회: 분류별 ═══ */
  const doSearchGdmr = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    setLoading(true); setSearched(true);
    try {
      const data = await apiFetch('/api/bsn-all-graph/gdmr', {
        h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate,
        gdmj_id: '', gdmr_id: '',
      });
      if (!data) return; // aborted
      setGdmrData(data);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
      setGdmrData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

  /* ═══ 통합 조회 ═══ */
  const doSearch = useCallback(() => {
    if (tab === 'month') return doSearchMonth();
    if (tab === 'tm')    return doSearchTm();
    if (tab === 'gdmr')  return doSearchGdmr();
  }, [tab, doSearchMonth, doSearchTm, doSearchGdmr]);


  /* ═══ 월별 합계 ═══ */
  const monthTotals = useMemo(() => {
    const cur = monthData.reduce((s, r) => s + (Number(r.sbm_real_amt) || 0), 0);
    const pre = monthData.reduce((s, r) => s + (Number(r.pre_amt) || 0), 0);
    const cnt = monthData.reduce((s, r) => s + (Number(r.sbm_cnt) || 0), 0);
    return { cur, pre, cnt, rate: growthRate(cur, pre) };
  }, [monthData]);

  /* ═══ 시간대별 합계 ═══ */
  const tmTotals = useMemo(() => {
    const realAmt = tmData.reduce((s, r) => s + (Number(r.cal_real_amt) || 0), 0);
    const realCnt = tmData.reduce((s, r) => s + (Number(r.real_cnt) || 0), 0);
    const vstCnt  = tmData.reduce((s, r) => s + (Number(r.sbt_vst_cnt) || 0), 0);
    return { realAmt, realCnt, vstCnt };
  }, [tmData]);

  /* ═══ 분류별 그룹핑 (gdh_nm 기준) ═══ */
  const gdmrGrouped = useMemo(() => {
    const map = new Map();
    gdmrData.forEach(row => {
      const key = row.gdh_nm || '미분류';
      if (!map.has(key)) map.set(key, { gdh_nm: key, items: [], totalAmt: 0 });
      const g = map.get(key);
      g.items.push(row);
      g.totalAmt += Number(row.cal_real_amt) || 0;
    });
    return [...map.values()].sort((a, b) => b.totalAmt - a.totalAmt);
  }, [gdmrData]);

  /* ═══ 분류별 전체 합계 ═══ */
  const gdmrTotals = useMemo(() => {
    const realAmt = gdmrData.reduce((s, r) => s + (Number(r.cal_real_amt) || 0), 0);
    const realQty = gdmrData.reduce((s, r) => s + (Number(r.sbg_real_qty) || 0), 0);
    const ordQty  = gdmrData.reduce((s, r) => s + (Number(r.sbg_odr_qty) || 0), 0);
    return { realAmt, realQty, ordQty };
  }, [gdmrData]);

  /* ═══ 시간대 최대값 (비율 바 기준) ═══ */
  const tmMaxAmt = useMemo(() => {
    return Math.max(...tmData.map(r => Number(r.cal_real_amt) || 0), 1);
  }, [tmData]);


  /* ═══ 렌더링 ═══ */
  return (
    <div style={st.root}>
      <MobileToolbar
        user={user} title="종합매출 분석" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="range" dates={dates} onDateChange={setDates}
      >
        {/* 탭 라디오 버튼 */}
        <div style={fs.row}>
          {TABS.map(t => (
            <div key={t.key}
              style={{ ...fs.radioBtn, flex: 1, textAlign: 'center',
                ...(tab === t.key ? fs.radioBtnActive : {}) }}
              onClick={() => handleTabChange(t.key)}>
              {t.label}
            </div>
          ))}
        </div>
      </MobileToolbar>

      {/* ═══ 탭별 본문 ═══ */}

      {/* ──── 월별 탭 ──── */}
      {tab === 'month' && (
        <>
          {/* 합계 바 */}
          {searched && monthData.length > 0 && (
            <div style={st.summaryBar}>
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>당기 합계</span>
                <span style={{ ...st.summaryValue, color: BRAND, fontWeight: 700 }}>
                  {shortAmt(monthTotals.cur)}
                </span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>전기 합계</span>
                <span style={st.summaryValue}>{shortAmt(monthTotals.pre)}</span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>성장률</span>
                <span style={{ ...st.summaryValue, color: growthColor(monthTotals.rate) }}>
                  {growthLabel(monthTotals.rate)}
                </span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>영업일수</span>
                <span style={st.summaryValue}>{numFmt(monthTotals.cnt)}</span>
              </div>
            </div>
          )}

          {/* 월별 카드 리스트 */}
          <div style={st.scrollArea}>
            {renderEmpty(searched, loading, monthData.length)}
            {searched && !loading && monthData.length > 0 && monthData.map((row, idx) => {
              const cur = Number(row.sbm_real_amt) || 0;
              const pre = Number(row.pre_amt) || 0;
              const rate = growthRate(cur, pre);
              const momId = Number(row.mom_id) || (idx + 1);
              const monthName = MONTH_NAMES[momId - 1] || `${momId}월`;
              const maxVal = Math.max(monthTotals.cur, monthTotals.pre, 1);
              const curPct = (cur / maxVal * 100).toFixed(1);
              const prePct = (pre / maxVal * 100).toFixed(1);

              return (
                <div key={idx} style={st.card}>
                  <div style={st.cardHeader}>
                    <span style={st.monthBadge}>{monthName}</span>
                    <span style={{ fontSize: 11, color: growthColor(rate), fontWeight: 600 }}>
                      {growthLabel(rate)}
                    </span>
                  </div>

                  {/* 당기 바 */}
                  <div style={st.barRow}>
                    <span style={st.barLabel}>당기</span>
                    <div style={st.barTrack}>
                      <div style={{ ...st.barFill, width: `${curPct}%`, background: BRAND }} />
                    </div>
                    <span style={{ ...st.barAmt, color: BRAND }}>{shortAmt(cur)}</span>
                  </div>

                  {/* 전기 바 */}
                  <div style={st.barRow}>
                    <span style={st.barLabel}>전기</span>
                    <div style={st.barTrack}>
                      <div style={{ ...st.barFill, width: `${prePct}%`, background: '#94a3b8' }} />
                    </div>
                    <span style={st.barAmt}>{shortAmt(pre)}</span>
                  </div>

                  {/* 영업일수 */}
                  <div style={{ textAlign: 'right', fontSize: 10, color: '#9ca3af', marginTop: 4 }}>
                    영업일수 {numFmt(row.sbm_cnt)}일
                  </div>
                </div>
              );
            })}
            <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
          </div>
        </>
      )}

      {/* ──── 시간대별 탭 ──── */}
      {tab === 'tm' && (
        <>
          {/* 합계 바 */}
          {searched && tmData.length > 0 && (
            <div style={st.summaryBar}>
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>매출합계</span>
                <span style={{ ...st.summaryValue, color: BRAND, fontWeight: 700 }}>
                  {shortAmt(tmTotals.realAmt)}
                </span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>주문건수</span>
                <span style={st.summaryValue}>{numFmt(tmTotals.realCnt)}</span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>방문객수</span>
                <span style={st.summaryValue}>{numFmt(tmTotals.vstCnt)}</span>
              </div>
            </div>
          )}

          {/* 시간대별 카드 리스트 */}
          <div style={st.scrollArea}>
            {renderEmpty(searched, loading, tmData.length)}
            {searched && !loading && tmData.length > 0 && tmData.map((row, idx) => {
              const realAmt = Number(row.cal_real_amt) || 0;
              const pct = (realAmt / tmMaxAmt * 100).toFixed(1);
              const tmId = row.tm_id != null ? String(row.tm_id).padStart(2, '0') : '--';
              const ordCnt = Number(row.real_cnt) || 0;
              const vstCnt = Number(row.sbt_vst_cnt) || 0;
              const cashAmt = Number(row.sbt_cash_amt) || 0;
              const crtAmt = Number(row.sbt_crt_amt) || 0;
              const dstAmt = Number(row.sbt_dst_amt) || 0;

              return (
                <div key={idx} style={st.card}>
                  <div style={st.cardHeader}>
                    <span style={st.tmBadge}>{tmId}시</span>
                    <span style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>
                      {numFmt(realAmt)}<span style={{ fontSize: 10, color: '#9ca3af', fontWeight: 400 }}>원</span>
                    </span>
                  </div>

                  {/* 비율 바 */}
                  <div style={{ marginBottom: 8 }}>
                    <div style={st.barTrack}>
                      <div style={{ ...st.barFill, width: `${pct}%`, background: BRAND, borderRadius: 3 }} />
                    </div>
                  </div>

                  {/* 상세 지표 그리드 */}
                  <div style={st.metricsGrid}>
                    <div style={st.metricCell}>
                      <span style={st.metricCellLabel}>주문</span>
                      <span style={st.metricCellValue}>{numFmt(ordCnt)}</span>
                    </div>
                    <div style={st.metricCell}>
                      <span style={st.metricCellLabel}>방문객</span>
                      <span style={st.metricCellValue}>{numFmt(vstCnt)}</span>
                    </div>
                    <div style={st.metricCell}>
                      <span style={st.metricCellLabel}>현금</span>
                      <span style={st.metricCellValue}>{shortAmt(cashAmt)}</span>
                    </div>
                    <div style={st.metricCell}>
                      <span style={st.metricCellLabel}>카드</span>
                      <span style={st.metricCellValue}>{shortAmt(crtAmt)}</span>
                    </div>
                    <div style={st.metricCell}>
                      <span style={st.metricCellLabel}>할인</span>
                      <span style={{ ...st.metricCellValue, color: dstAmt > 0 ? '#ef4444' : '#111827' }}>
                        {shortAmt(dstAmt)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
            <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
          </div>
        </>
      )}

      {/* ──── 분류별 탭 ──── */}
      {tab === 'gdmr' && (
        <>
          {/* 합계 바 */}
          {searched && gdmrData.length > 0 && (
            <div style={st.summaryBar}>
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>매출합계</span>
                <span style={{ ...st.summaryValue, color: BRAND, fontWeight: 700 }}>
                  {shortAmt(gdmrTotals.realAmt)}
                </span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>판매수량</span>
                <span style={st.summaryValue}>{numFmt(gdmrTotals.realQty)}</span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>주문수량</span>
                <span style={st.summaryValue}>{numFmt(gdmrTotals.ordQty)}</span>
              </div>
            </div>
          )}

          {/* 분류별 그룹 카드 리스트 */}
          <div style={st.scrollArea}>
            {renderEmpty(searched, loading, gdmrData.length)}
            {searched && !loading && gdmrGrouped.length > 0 && gdmrGrouped.map((group, gIdx) => {
              const colorIdx = gIdx % COLORS.length;
              const groupColor = COLORS[colorIdx];
              const groupPct = gdmrTotals.realAmt > 0
                ? ((group.totalAmt / gdmrTotals.realAmt) * 100).toFixed(1)
                : '0.0';

              return (
                <div key={group.gdh_nm} style={{ marginBottom: 12 }}>
                  {/* 그룹 헤더 */}
                  <div style={st.groupHeader}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div style={{ width: 10, height: 10, borderRadius: 3, background: groupColor, flexShrink: 0 }} />
                      <span style={{ fontSize: 13, fontWeight: 700, color: '#111827' }}>{group.gdh_nm}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 11, color: '#9ca3af' }}>{groupPct}%</span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: groupColor }}>{shortAmt(group.totalAmt)}</span>
                    </div>
                  </div>

                  {/* 그룹 내 아이템 카드 */}
                  {group.items.map((row, rIdx) => {
                    const rowAmt = Number(row.cal_real_amt) || 0;
                    const rowQty = Number(row.sbg_real_qty) || 0;
                    const rowDst = Number(row.sbg_dst_amt) || 0;
                    const rowPct = gdmrTotals.realAmt > 0
                      ? ((rowAmt / gdmrTotals.realAmt) * 100).toFixed(1)
                      : '0.0';

                    return (
                      <div key={rIdx} style={st.card}>
                        <div style={st.cardHeader}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            {row.gdmj_nm && (
                              <span style={{ ...st.classBadge, background: `${groupColor}18`, color: groupColor }}>
                                {row.gdmj_nm}
                              </span>
                            )}
                            <span style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>
                              {row.gdmr_nm || row.gdh_nm}
                            </span>
                          </div>
                          <span style={{ fontSize: 11, color: '#9ca3af' }}>{rowPct}%</span>
                        </div>

                        {/* 비율 바 */}
                        <div style={{ marginBottom: 6 }}>
                          <div style={{ ...st.barTrack, height: 4 }}>
                            <div style={{ ...st.barFill, width: `${rowPct}%`, background: groupColor, borderRadius: 2 }} />
                          </div>
                        </div>

                        {/* 지표 */}
                        <div style={st.metricsGrid}>
                          <div style={st.metricCell}>
                            <span style={st.metricCellLabel}>매출금액</span>
                            <span style={{ ...st.metricCellValue, color: groupColor, fontWeight: 700 }}>
                              {numFmt(rowAmt)}
                            </span>
                          </div>
                          <div style={st.metricCell}>
                            <span style={st.metricCellLabel}>판매수량</span>
                            <span style={st.metricCellValue}>{numFmt(rowQty)}</span>
                          </div>
                          <div style={st.metricCell}>
                            <span style={st.metricCellLabel}>할인</span>
                            <span style={{ ...st.metricCellValue, color: rowDst > 0 ? '#ef4444' : '#111827' }}>
                              {numFmt(rowDst)}
                            </span>
                          </div>
                          <div style={st.metricCell}>
                            <span style={st.metricCellLabel}>영업일</span>
                            <span style={st.metricCellValue}>{numFmt(row.bsn_cnt_dt)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
          </div>
        </>
      )}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

/* ── 빈 상태 렌더링 헬퍼 ── */
function renderEmpty(searched, loading, dataLen) {
  if (loading) {
    return (
      <div style={st.emptyWrap}>
        <div style={st.spinner} />
        <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 중...</span>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    );
  }
  if (!searched) {
    return (
      <div style={st.emptyWrap}>
        <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</span>
      </div>
    );
  }
  if (dataLen === 0) {
    return (
      <div style={st.emptyWrap}>
        <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 결과가 없습니다.</span>
      </div>
    );
  }
  return null;
}

export default BsnAllGraphMobile;


/* ═══════════════════════════════════════════════ */
/*  스타일 객체                                        */
/* ═══════════════════════════════════════════════ */
const st = {
  root: {
    display: 'flex', flexDirection: 'column', height: '100%',
    background: '#f4f6f9',
    fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif",
  },

  /* 합계 바 */
  summaryBar: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-around',
    background: '#fff', padding: '10px 12px',
    borderBottom: '1px solid #e5e7eb', flexShrink: 0,
  },
  summaryItem: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 },
  summaryLabel: { fontSize: 10, color: '#9ca3af', fontWeight: 500 },
  summaryValue: { fontSize: 14, fontWeight: 700, color: '#111827', fontVariantNumeric: 'tabular-nums' },
  summaryDivider: { width: 1, height: 28, background: '#e5e7eb' },

  /* 스크롤 영역 */
  scrollArea: {
    flex: 1, overflowY: 'auto', padding: '8px 12px 0',
    WebkitOverflowScrolling: 'touch',
  },

  /* 카드 */
  card: {
    background: '#fff', borderRadius: 12, padding: '12px 14px',
    marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  },
  cardHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 8,
  },

  /* 월별 뱃지 */
  monthBadge: {
    fontSize: 13, fontWeight: 700, color: '#111827',
    background: '#f3f4f6', padding: '2px 10px', borderRadius: 8,
  },

  /* 시간대 뱃지 */
  tmBadge: {
    fontSize: 12, fontWeight: 700, color: '#fff',
    background: BRAND, padding: '3px 10px', borderRadius: 8,
    minWidth: 36, textAlign: 'center',
  },

  /* 분류 뱃지 */
  classBadge: {
    fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 10,
    whiteSpace: 'nowrap',
  },

  /* 바 */
  barRow: {
    display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4,
  },
  barLabel: { fontSize: 10, color: '#9ca3af', width: 24, flexShrink: 0, textAlign: 'right' },
  barTrack: {
    flex: 1, height: 6, background: '#f0f0f0', borderRadius: 3, overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: 3, transition: 'width 0.3s ease' },
  barAmt: {
    fontSize: 11, fontWeight: 600, color: '#6b7280', width: 56,
    textAlign: 'right', flexShrink: 0, fontVariantNumeric: 'tabular-nums',
  },

  /* 지표 그리드 */
  metricsGrid: {
    display: 'flex', flexWrap: 'wrap', gap: 6,
  },
  metricCell: {
    flex: '1 0 22%', minWidth: 60, display: 'flex', flexDirection: 'column',
    alignItems: 'center', background: '#f9fafb', borderRadius: 6,
    padding: '5px 4px', gap: 1,
  },
  metricCellLabel: { fontSize: 10, color: '#9ca3af' },
  metricCellValue: { fontSize: 12, fontWeight: 600, color: '#111827', fontVariantNumeric: 'tabular-nums' },

  /* 그룹 헤더 (분류별) */
  groupHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '8px 4px 6px', marginBottom: 4,
  },

  /* 빈 상태 */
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
