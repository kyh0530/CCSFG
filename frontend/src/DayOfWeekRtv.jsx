import React, { useState, useCallback, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { apiFetchRaw } from './fetchUtils';
import InfoTip from './InfoTip';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, Cell, ReferenceLine,
  PieChart, Pie,
  ComposedChart, Line,
} from 'recharts';

const MENU_ID = 'DayOfWeekRtv';

/* ── 색상 ── */
const DOW_COLORS = {
  '월': '#868e96', '화': '#868e96', '수': '#868e96',
  '목': '#868e96', '금': '#868e96',
  '토': '#4dabf7', '일': '#ff6b6b', '공휴일': '#ffc9c9',
};
const HEAT_SCALE = [
  '#f1f3f5', '#e7f5ff', '#d0ebff', '#a5d8ff',
  '#74c0fc', '#4dabf7', '#339af0', '#228be6',
];

/* ── 숫자 포맷 ── */
const fmtNum = (v) => v == null ? '' : Number(v).toLocaleString('ko-KR');
const fmtPct = (v) => v == null ? '' : (v >= 0 ? '+' : '') + Number(v).toFixed(1) + '%';

/* ── 히트맵 색상 선택 ── */
const getHeatColor = (val, min, max) => {
  if (val == null || val === 0) return '#f8f9fa';
  const ratio = max === min ? 0.5 : (val - min) / (max - min);
  const idx = Math.min(Math.floor(ratio * HEAT_SCALE.length), HEAT_SCALE.length - 1);
  return HEAT_SCALE[idx];
};




const DayOfWeekRtv = ({ user, onClose }) => {
  const searchCtrlRef = useRef(null);

  // 언마운트 시 진행 중인 요청 취소
  useEffect(() => {
    return () => { searchCtrlRef.current?.abort(); };
  }, []);

  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── State ── */
  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  // 데이터
  const [kpi, setKpi]               = useState(null);
  const [dowData, setDowData]       = useState([]);
  const [holidayRow, setHolidayRow] = useState(null);
  const [heatmap, setHeatmap]       = useState([]);
  const [customer, setCustomer]     = useState([]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    // 이전 조회 취소
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    setLoading(true);
    try {
      setSearched(true);
      const params = {
        h_id:    filters.h_id,
        s_id:    filters.s_id,
        b_id:    filters.b_id,
        shop_id: filters.shop_id,
        fm_dt:   dates.fromDate,
        to_dt:   dates.toDate,
      };

      const opts = { signal: ctrl.signal };

      const [summary, heatmapData, customerData] = await Promise.all([
        apiFetchRaw('/api/day_of_week_rtv/summary', params, opts),
        apiFetchRaw('/api/day_of_week_rtv/heatmap', params, opts),
        apiFetchRaw('/api/day_of_week_rtv/customer', params, opts),
      ]);

      setKpi(summary.kpi);
      setDowData(summary.dow || []);
      setHolidayRow(summary.holiday_row);

      setHeatmap(heatmapData);
      setCustomer(customerData);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  /* ── 툴바 버튼 ── */
  const onButton = (action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  };

  /* ── 바차트 데이터 (요일 7 + 공휴일) ── */
  const barData = [...dowData.map(r => ({
    name: r.dow_nm,
    avg_amt: Math.round(r.avg_amt || 0),
    sum_amt: r.sum_amt || 0,
    ratio: r.ratio || 0,
    avg_diff_pct: r.avg_diff_pct || 0,
  }))];
  if (holidayRow) {
    barData.push({
      name: '공휴일',
      avg_amt: Math.round(holidayRow.avg_amt || 0),
      sum_amt: holidayRow.sum_amt || 0,
      ratio: 0,
      avg_diff_pct: holidayRow.avg_diff_pct || 0,
    });
  }

  /* ── 도넛 데이터 ── */
  const pieData = dowData.map(r => ({
    name: r.dow_nm,
    value: r.ratio || 0,
    fill: DOW_COLORS[r.dow_nm] || '#868e96',
  }));

  /* ── 히트맵 매트릭스 구성 ── */
  const heatMatrix = buildHeatMatrix(heatmap);

  /* ── 콤보 차트 데이터 ── */
  const comboData = customer.map(r => ({
    name: r.dow_nm,
    avg_cnt: Math.round(r.avg_cnt || 0),
    avg_price: Math.round(r.avg_price || 0),
    is_holiday: r.is_holiday,
  }));

  /* ── 전체 평균 (기준선) ── */
  const avgDaily = kpi?.avg_daily_amt || 0;

  /* ── 렌더링 ── */
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100vh',
      overflow: 'hidden', position: 'relative',
    }}>
      {/* ── 툴바 ── */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      >
        <DateRangePicker
          fromDate={dates.fromDate}
          toDate={dates.toDate}
          onChange={setDates}
          label="기간"
        />
      </PageToolbar>

      {/* ── 리포트 본문 (스크롤) ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 16px 16px', background: '#f3f4f6' }}>

        {/* ── 리포트 헤더 ── */}
        <div style={styles.reportHeader}>
          <div>
            <div style={styles.reportTitle}>
              📅 요일 · 공휴일 매출 분석
              <InfoTip text={"요일별·공휴일 매출 패턴을 분석합니다.\n\n[핵심 지표]\n· 요일별 **평균 매출** 비교 ({#60a5fa}월~일{/} + {#f87171}공휴일{/})\n· {#4ade80}최고{/} / {#f87171}최저{/} 매출 요일 파악\n· **공휴일 vs 평일** 매출 차이\n· 주차별 x 요일 **히트맵**으로 특이일 탐지\n\n[활용]\n· 요일별 {#60a5fa}인력 배치{/} 최적화\n· 공휴일 {#fbbf24}프로모션{/} 기획\n· {#f87171}비수요일{/} 매출 부스팅 전략"} />
              <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>Day-of-Week &amp; Holiday Sales Report</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <span style={styles.chip}>{dates.fromDate} ~ {dates.toDate}</span>
          </div>
        </div>

        {!searched && !kpi && (
          <div style={{ textAlign: 'center', padding: 80, color: '#98a1b3', fontSize: 14 }}>
            조회 버튼을 눌러 데이터를 조회하세요.
          </div>
        )}

        {searched && !kpi && (
          <div style={{ textAlign: 'center', padding: 80, color: '#98a1b3', fontSize: 14 }}>
            조회 결과가 없습니다.
          </div>
        )}

        {kpi && (
          <>
            {/* ── KPI 스트립 ── */}
            <div style={styles.kpiStrip}>
              <KpiCard
                label="총 매출"
                tooltip={"[산출 방식]\n조회 기간 내 **전체 매출 합계**\n단위: {#60a5fa}만원{/}"}
                value={fmtNum(Math.round((kpi.total_amt || 0) / 10000))}
                unit="만원"
                color="#3b5bdb"
              />
              <KpiCard
                label="일평균 매출"
                tooltip={"[산출 방식]\n**총 매출** / **영업일수**\n\n[활용]\n요일별 바차트의 {#f87171}빨간 기준선{/}으로 표시\n기준선 {#4ade80}위{/} = 강세 요일, {#f87171}아래{/} = 약세 요일"}
                value={fmtNum(Math.round((kpi.avg_daily_amt || 0) / 10000))}
                unit="만원"
                color="#f59f00"
              />
              <KpiCard
                label="최고 요일"
                tooltip={"[산출 방식]\n일평균 매출이 {#4ade80}가장 높은{/} 요일\n\n[활용]\n해당 요일 **집중 프로모션** 검토\n{#fbbf24}인력·재고{/}를 이 요일에 집중 배치"}
                value={kpi.best_dow}
                sub={`일평균 ${fmtNum(Math.round((kpi.best_dow_avg || 0) / 10000))}만원`}
                color="#0ea371"
                valueColor="#3b5bdb"
              />
              <KpiCard
                label="공휴일 매출"
                tooltip={"[산출 방식]\n조회 기간 내 {#f87171}공휴일{/} 매출 합계\n**일평균** = 공휴일 매출 / 공휴일 수\n\n[해석]\n평일 대비 {#4ade80}높으면{/} 공휴일 매출 효과 양호\n{#f87171}낮으면{/} 공휴일 프로모션 강화 필요"}
                value={fmtNum(Math.round((kpi.holiday_amt || 0) / 10000))}
                unit="만원"
                sub={`${kpi.holiday_days || 0}일 · 일평균 ${fmtNum(Math.round((kpi.holiday_avg || 0) / 10000))}만원`}
                color="#ff6b6b"
              />
              <KpiCard
                label="주말 매출비중"
                tooltip={"[산출 방식]\n(**토** + **일** 매출) / 전체 매출 x **100**\n\n[해석]\n{#fbbf24}50%{/} 이상이면 주말 의존도 높음\n{#4ade80}40% 이하{/}면 평일 매출 안정적\n{#f87171}60% 초과{/}면 평일 매출 부진 점검"}
                value={kpi.weekend_ratio}
                unit="%"
                color="#4dabf7"
              />
            </div>

            {/* ── ROW 1: 바차트 + 도넛 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 16, marginBottom: 16 }}>
              {/* 요일별 일평균 매출 바 */}
              <div style={styles.card}>
                <div style={styles.cardHeader}>
                  <div>
                    <div style={styles.cardTitle}>📊 요일별 일평균 매출 <InfoTip text={"요일별 **일평균 매출액** 비교\n{#f87171}빨간 점선{/} = 전체 일평균 기준선\n\n[해석]\n기준선 {#4ade80}위{/} 요일 = 매출 **강세** 요일\n기준선 {#f87171}아래{/} 요일 = 매출 **약세** 요일\n{#60a5fa}토요일{/} · {#f87171}일요일{/} 색상 구분"} /></div>
                    <div style={styles.cardDesc}>전체 일평균({fmtNum(Math.round(avgDaily / 10000))}만원) 기준선 대비</div>
                  </div>
                </div>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={barData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={v => fmtNum(Math.round(v / 10000))} />
                    <Tooltip
                      formatter={(v) => fmtNum(Math.round(v / 10000)) + '만원'}
                      labelStyle={{ fontWeight: 700 }}
                    />
                    <ReferenceLine
                      y={avgDaily}
                      stroke="#e03131"
                      strokeDasharray="6 4"
                      strokeWidth={1.5}
                      label={{ value: `평균 ${fmtNum(Math.round(avgDaily / 10000))}만`, position: 'right', fontSize: 11, fill: '#e03131' }}
                    />
                    <Bar dataKey="avg_amt" radius={[4, 4, 0, 0]} barSize={36}>
                      {barData.map((entry, i) => (
                        <Cell key={i} fill={DOW_COLORS[entry.name] || '#868e96'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* 요일별 매출 비중 도넛 */}
              <div style={styles.card}>
                <div style={styles.cardHeader}>
                  <div>
                    <div style={styles.cardTitle}>🍩 요일별 매출 비중 <InfoTip text={"기간 내 요일별 **매출 구성 비율**\n\n[해석]\n{#60a5fa}토{/} · {#f87171}일{/} 합산 비중이 높으면 **주말 의존형**\n평일 비중이 고르면 {#4ade80}안정적 매출 구조{/}\n특정 요일 {#fbbf24}15% 이상{/}이면 집중 요일"} /></div>
                    <div style={styles.cardDesc}>기간 내 매출 구성 비율 (%)</div>
                  </div>
                </div>
                <ResponsiveContainer width="100%" height={260}>
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%" cy="45%"
                      innerRadius={55} outerRadius={90}
                      paddingAngle={2}
                      dataKey="value"
                      label={({ name, value }) => `${name} ${value}%`}
                      labelLine={{ stroke: '#ccc' }}
                    >
                      {pieData.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => `${v}%`} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* ── ROW 2: 히트맵 + 공휴일 비교 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
              {/* 히트맵 */}
              <div style={styles.card}>
                <div style={styles.cardHeader}>
                  <div>
                    <div style={styles.cardTitle}>🗓 주차별 × 요일 매출 히트맵 <InfoTip text={"주차별 · 요일별 **매출 분포** (만원)\n\n[색상 기준]\n{#60a5fa}파란색 진할수록{/} 매출이 높음\n{#f87171}빨강 셀{/} = 공휴일 매출\n흰색 = 데이터 없음 또는 휴무\n\n[활용]\n특정 주차 {#f87171}급감{/} 시 원인 분석\n{#4ade80}매출 피크{/} 주차 패턴 파악"} /></div>
                    <div style={styles.cardDesc}>진할수록 매출 높음 (만원) · 공휴일 빨강 표시</div>
                  </div>
                </div>
                <div style={{ overflow: 'auto' }}>
                  <HeatmapTable matrix={heatMatrix} />
                </div>
              </div>

              {/* 공휴일 vs 평일 */}
              <div style={styles.card}>
                <div style={styles.cardHeader}>
                  <div>
                    <div style={styles.cardTitle}>🏷 공휴일 vs 평일 비교 <InfoTip text={"**공휴일**과 **평일**(월~금)의 일평균 비교\n\n[비교 항목]\n· **매출** · **객수** · **객단가** 3항목\n\n[하단 증감률]\n{#4ade80}+{/} = 공휴일이 평일보다 높음\n{#f87171}-{/} = 공휴일이 평일보다 낮음\n객수{#4ade80}↑{/} 객단가{#f87171}↓{/} 이면 저단가 유입 증가"} /></div>
                    <div style={styles.cardDesc}>일평균 매출 · 객수 · 객단가</div>
                  </div>
                </div>
                <HolidayCompare dowData={dowData} holidayRow={holidayRow} />
              </div>
            </div>

            {/* ── ROW 3: 객수·객단가 콤보 (풀 와이드) ── */}
            <div style={styles.card}>
              <div style={styles.cardHeader}>
                <div>
                  <div style={styles.cardTitle}>👥 요일별 객수 · 객단가 <InfoTip text={"[차트 구성]\n**막대** = 요일별 일평균 객수(명)\n**선** = 요일별 평균 객단가(원)\n\n[해석]\n객수{#4ade80}↑{/} 객단가{#4ade80}↑{/} = {#4ade80}이상적 성장{/}\n객수{#4ade80}↑{/} 객단가{#f87171}↓{/} = {#fbbf24}저단가 유입 많음{/}\n객수{#f87171}↓{/} 객단가{#4ade80}↑{/} = 고단가 집중형\n객수{#f87171}↓{/} 객단가{#f87171}↓{/} = {#f87171}매출 부진 요일{/}"} /></div>
                  <div style={styles.cardDesc}>막대 = 일평균 객수 · 선 = 객단가</div>
                </div>
              </div>
              <ResponsiveContainer width="100%" height={220}>
                <ComposedChart data={comboData} margin={{ top: 10, right: 40, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} label={{ value: '객수(명)', angle: -90, position: 'insideLeft', fontSize: 10 }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }}
                    tickFormatter={v => (v / 1000).toFixed(0) + 'k'}
                    label={{ value: '객단가(원)', angle: 90, position: 'insideRight', fontSize: 10 }}
                  />
                  <Tooltip formatter={(v, name) => name === '객단가' ? fmtNum(v) + '원' : fmtNum(v) + '명'} />
                  <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
                  <Bar yAxisId="left" dataKey="avg_cnt" name="객수" radius={[4, 4, 0, 0]} barSize={32}>
                    {comboData.map((entry, i) => (
                      <Cell key={i} fill={(DOW_COLORS[entry.name] || '#868e96') + '99'} />
                    ))}
                  </Bar>
                  <Line yAxisId="right" type="monotone" dataKey="avg_price" name="객단가"
                    stroke="#e8590c" strokeWidth={2.5} dot={{ r: 4, fill: '#fff', strokeWidth: 2.5 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};


/* ════════════════════════════════════════════
   서브 컴포넌트
   ════════════════════════════════════════════ */

/* ── KPI 카드 ── */
const KpiCard = ({ label, value, unit, sub, color, valueColor, tooltip }) => (
  <div style={styles.kpiCard}>
    <div style={{ ...styles.kpiBar, background: color }} />
    <div style={{ fontSize: 10, color: '#9ca3af', fontWeight: 500, marginBottom: 3, display: 'flex', alignItems: 'center' }}>
      {label}{tooltip && <InfoTip text={tooltip} />}
    </div>
    <div style={{ fontFamily:"'DM Sans','Noto Sans KR',sans-serif", fontSize: 20, fontWeight: 700, color: valueColor || '#161b26', letterSpacing: -0.5, lineHeight: 1 }}>
      {value}
      {unit && <span style={{ fontSize: 11, fontWeight: 500, color: '#9ca3af', marginLeft: 2 }}>{unit}</span>}
    </div>
    {sub && <div style={{ fontSize: 10, color: '#4b5563', marginTop: 3, fontWeight: 500 }}>{sub}</div>}
  </div>
);

/* ── 히트맵 테이블 ── */
const HeatmapTable = ({ matrix }) => {
  if (!matrix || matrix.weeks.length === 0) {
    return <div style={{ textAlign: 'center', padding: 40, color: '#aaa', fontSize: 13 }}>데이터 없음</div>;
  }
  const allVals = [];
  matrix.weeks.forEach(w => w.cells.forEach(c => { if (c.amt) allVals.push(c.amt); }));
  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);

  const thStyle = { fontSize: 11, fontWeight: 600, color: '#98a1b3', padding: '6px 4px', textAlign: 'center' };
  const dowHeaders = ['월', '화', '수', '목', '금', '토', '일'];

  return (
    <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 5, fontSize: 12 }}>
      <thead>
        <tr>
          <th style={thStyle}></th>
          {dowHeaders.map((d, i) => (
            <th key={i} style={{ ...thStyle, color: d === '토' ? '#4dabf7' : d === '일' ? '#ff6b6b' : '#98a1b3' }}>{d}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {matrix.weeks.map((week, wi) => (
          <tr key={wi}>
            <td style={{ fontSize: 12, fontWeight: 700, color: '#5a6478', padding: '8px 4px', textAlign: 'center' }}>
              {week.label}
            </td>
            {week.cells.map((cell, ci) => {
              const bg = cell.is_holiday
                ? '#ffe3e3'
                : cell.amt ? getHeatColor(cell.amt, minVal, maxVal) : '#f8f9fa';
              const fg = cell.is_holiday
                ? '#e03131'
                : cell.amt && (cell.amt - minVal) / (maxVal - minVal || 1) > 0.5 ? '#fff' : cell.amt ? '#1864ab' : '#ced4da';
              return (
                <td key={ci} style={{
                  textAlign: 'center', padding: '12px 6px', borderRadius: 8,
                  fontWeight: 600, fontSize: 13, background: bg, color: fg,
                  cursor: 'default', transition: 'transform 0.15s',
                }} title={cell.holiday_nm || ''}>
                  {cell.amt ? fmtNum(Math.round(cell.amt / 10000)) : '—'}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
};

/* ── 공휴일 vs 평일 비교 ── */
const HolidayCompare = ({ dowData, holidayRow }) => {
  // 평일 평균 계산
  const weekdayRows = dowData.filter(r => ![1, 7].includes(r.dow)); // 월~금만
  const wkdAvgAmt = weekdayRows.length > 0
    ? weekdayRows.reduce((s, r) => s + (r.avg_amt || 0), 0) / weekdayRows.length : 0;
  const wkdAvgCnt = weekdayRows.length > 0
    ? weekdayRows.reduce((s, r) => s + (r.avg_cnt || 0), 0) / weekdayRows.length : 0;
  const wkdAvgPrice = weekdayRows.length > 0
    ? weekdayRows.reduce((s, r) => s + (r.avg_price || 0), 0) / weekdayRows.length : 0;

  const holAvgAmt   = holidayRow?.avg_amt   || 0;
  const holAvgCnt   = holidayRow?.avg_cnt   || 0;
  const holAvgPrice = holidayRow?.avg_price || 0;

  const diffAmt   = wkdAvgAmt ? ((holAvgAmt - wkdAvgAmt) / wkdAvgAmt * 100) : 0;
  const diffCnt   = wkdAvgCnt ? ((holAvgCnt - wkdAvgCnt) / wkdAvgCnt * 100) : 0;
  const diffPrice = wkdAvgPrice ? ((holAvgPrice - wkdAvgPrice) / wkdAvgPrice * 100) : 0;

  const rows = [
    { label: '일평균 매출', hol: fmtNum(Math.round(holAvgAmt / 10000)) + '만원', wkd: fmtNum(Math.round(wkdAvgAmt / 10000)) + '만원' },
    { label: '일평균 객수', hol: fmtNum(Math.round(holAvgCnt)) + '명', wkd: fmtNum(Math.round(wkdAvgCnt)) + '명' },
    { label: '평균 객단가', hol: fmtNum(Math.round(holAvgPrice)) + '원', wkd: fmtNum(Math.round(wkdAvgPrice)) + '원' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, justifyContent: 'center', height: '100%', padding: '4px 0' }}>
      {rows.map((row, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 40px 1fr', alignItems: 'center' }}>
          <div style={styles.compareCell('#fff5f5', '#ffe3e3', '#ffc9c9')}>
            <div style={{ fontSize: 10.5, fontWeight: 600, color: '#c92a2a', marginBottom: 4 }}>공휴일 {row.label}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#161b26' }}>{row.hol}</div>
          </div>
          <div style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#98a1b3' }}>vs</div>
          <div style={styles.compareCell('#f8f9fa', '#e9ecef', '#dee2e6')}>
            <div style={{ fontSize: 10.5, fontWeight: 600, color: '#98a1b3', marginBottom: 4 }}>평일 {row.label}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#161b26' }}>{row.wkd}</div>
          </div>
        </div>
      ))}
      {/* 종합 */}
      <div style={{ textAlign: 'center', padding: '8px 0' }}>
        <div style={{ fontSize: 11, color: '#98a1b3', marginBottom: 4 }}>공휴일 매출 증감</div>
        <div style={{ fontSize: 26, fontWeight: 700, color: diffAmt >= 0 ? '#0ea371' : '#e03131' }}>
          {fmtPct(diffAmt)}
        </div>
        <div style={{ fontSize: 11, color: '#5a6478', marginTop: 3 }}>
          객수 {fmtPct(diffCnt)} · 객단가 {fmtPct(diffPrice)}
        </div>
      </div>
    </div>
  );
};


/* ════════════════════════════════════════════
   히트맵 매트릭스 빌드 유틸
   ════════════════════════════════════════════ */
function buildHeatMatrix(rawData) {
  if (!rawData || rawData.length === 0) return { weeks: [] };

  // 주차 그룹핑
  const weekMap = {};
  rawData.forEach(r => {
    const wk = r.week_no;
    if (!weekMap[wk]) weekMap[wk] = {};
    // dow: 1=일 2=월 ... 7=토 → 인덱스: 월=0 화=1 ... 일=6
    const dowIdx = r.dow === 1 ? 6 : r.dow - 2;
    weekMap[wk][dowIdx] = {
      amt: r.day_amt,
      is_holiday: r.is_holiday === 1,
      holiday_nm: r.holiday_nm || '',
    };
  });

  const weeks = Object.keys(weekMap)
    .map(Number)
    .sort((a, b) => a - b)
    .map(wk => ({
      label: `${wk}주차`,
      cells: Array.from({ length: 7 }, (_, i) => weekMap[wk][i] || { amt: null, is_holiday: false, holiday_nm: '' }),
    }));

  return { weeks };
}


/* ════════════════════════════════════════════
   스타일
   ════════════════════════════════════════════ */
const styles = {
  reportHeader: {
    display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between',
    marginBottom: 6, paddingBottom: 3, borderBottom: '1px solid #e5e7eb',
  },
  reportTitle: { fontSize: 20, fontWeight: 800, color: '#111827', letterSpacing: -0.5 },
  chip: {
    fontSize: 12, fontWeight: 500, color: '#5a6478',
    background: '#f0f1f5', padding: '5px 12px', borderRadius: 20,
  },
  kpiStrip: {
    display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)',
    gap: 10, marginBottom: 8,
  },
  kpiCard: {
    background: '#fff', border: '1px solid rgba(0,0,0,.04)',
    borderRadius: 12, padding: '13px 12px 11px',
    boxShadow: '0 1px 3px rgba(0,0,0,.05)',
    position: 'relative', overflow: 'visible',
  },
  kpiBar: {
    position: 'absolute', top: 0, left: 0, right: 0, height: 3,
    borderRadius: '12px 12px 0 0',
  },
  card: {
    background: '#fff', border: '1px solid rgba(0,0,0,0.04)',
    borderRadius: 14, padding: 20,
    boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
  },
  cardHeader: {
    display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
    marginBottom: 16,
  },
  cardTitle: { fontSize: 14, fontWeight: 700, color: '#161b26' },
  cardDesc: { fontSize: 11.5, color: '#98a1b3', marginTop: 2 },
  compareCell: (bg1, bg2, border) => ({
    borderRadius: 10, padding: '14px 16px', textAlign: 'center',
    background: `linear-gradient(135deg, ${bg1}, ${bg2})`,
    border: `1px solid ${border}`,
  }),
};


export default DayOfWeekRtv;
