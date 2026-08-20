import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell,
} from 'recharts';
import { numFmt, shortAmt } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';
import './page-common.css';
import { SingleDatePicker } from './DateRangePicker';

/**
 * DashboardHQ – 본사/브랜드/지사 권한 대시보드
 *
 * [최적화] 2단계 프로그레시브 로딩
 *   Phase 1: /hq/summary → 요약 카드 4개 즉시 렌더링 (~0.2초)
 *   Phase 2: /hq/charts  → 차트 4개 로딩 완료 시 렌더링 (~1초)
 *   두 API를 동시에 호출하되, summary가 먼저 도착하면 즉시 화면에 표시
 */

const COLORS = ['#00c896','#2563eb','#f59e0b','#ef4444','#8b5cf6','#ec4899',
                '#06b6d4','#84cc16','#f97316','#6366f1'];

/** 오늘 날짜 YYYY-MM-DD */
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** ISO datetime → HH:MM */
const hhmm = (v) => (v ? String(v).slice(11, 16) : '');

/** 개점 현황 요약 칩 = 매장 목록 필터 */
const OPEN_FILTERS = [
  { key: 'all',  field: 'shop_cnt',     label: '운영 매장', cls: '' },
  { key: 'open', field: 'open_cnt',     label: '개점',      cls: 'open' },
  { key: 'run',  field: 'run_cnt',      label: '영업중',    cls: 'run' },
  { key: 'miss', field: 'not_open_cnt', label: '미개점',    cls: 'miss' },
];
// 결제수단 비중 파이 색상 (매장 대시보드 PAY_COLORS와 동일)
const PAY_COLOR = { '현금':'#00c896', '카드':'#2563eb', '상품권':'#f59e0b', '간편결제':'#8b5cf6', '온라인':'#06b6d4' };



const DeltaBadge = ({ curr, prev, suffix = '' }) => {
  const c = Number(curr) || 0;
  const p = Number(prev) || 0;
  if (p === 0) return <span className="dash-delta neutral">-</span>;
  const pct = ((c - p) / p * 100).toFixed(1);
  const up = c >= p;
  return (
    <span className={`dash-delta ${up ? 'up' : 'down'}`}>
      {up ? '▲' : '▼'} {Math.abs(pct)}%{suffix}
    </span>
  );
};

const CTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="dash-tooltip">
      <div className="dash-tooltip-label">{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color }}>
          {p.name}: {numFmt(Math.round(p.value))}
        </div>
      ))}
    </div>
  );
};

/** 차트 영역 로딩 스켈레톤 */
const ChartSkeleton = ({ title, height = 300, full = false }) => (
  <div className="dash-chart-card wide" style={full ? { gridColumn: '1 / -1' } : undefined}>
    <div className="dash-chart-title">{title}</div>
    <div style={{
      height, display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: '#9ca3af', fontSize: 13, gap: 8,
    }}>
      <div className="spinner" />
      <span>차트 로딩 중...</span>
    </div>
  </div>
);


/* CC 마스터(개발자) 로그인 계정 — 규칙 기반 로그인(CC/CC2/CCAK 등). main.py의 _auth_rule_based와 동일 기준 */
const CC_MASTER_AUTH_TYPES = ['master', 'date_pw', 'admin', 'bixdev'];

const DashboardHQ = ({ user, onOpenDdlMng }) => {
  const searchCtrlRef = useRef(null);
  const openCtrlRef = useRef(null);
  const isCcMaster = CC_MASTER_AUTH_TYPES.includes(user?.auth_type);

  // ── Phase 1: 요약 데이터 (빠르게 도착) ──
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);

  // ── Phase 2: 차트 데이터 (병렬 쿼리 후 도착) ──
  const [charts, setCharts] = useState(null);
  const [chartsLoading, setChartsLoading] = useState(true);

  // ── 개점 현황 (조회일자와 무관하게 항상 당일) ──
  const [openData, setOpenData] = useState(null);
  const [openLoading, setOpenLoading] = useState(true);
  const [openFilter, setOpenFilter] = useState('all');

  // 어제 날짜가 기본값
  const [bsnDt, setBsnDt] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });

  useEffect(() => {
    return () => { searchCtrlRef.current?.abort(); openCtrlRef.current?.abort(); };
  }, []);

  /* 개점 현황은 날짜 파라미터가 없다(서버가 항상 당일로 조회) → 날짜 변경 시 재조회하지 않는다 */
  const fetchOpenStatus = useCallback(async () => {
    openCtrlRef.current?.abort();
    const ctrl = new AbortController();
    openCtrlRef.current = ctrl;

    setOpenLoading(true);
    try {
      const d = await apiFetchRaw('/api/dashboard/hq/open-status', null, { signal: ctrl.signal });
      if (d) setOpenData(d);
    } catch { /* 네트워크 오류 */ }
    finally {
      if (!ctrl.signal.aborted) setOpenLoading(false);
    }
  }, []);

  useEffect(() => { fetchOpenStatus(); }, [fetchOpenStatus]);

  const fetchDashboard = useCallback(async () => {
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    setSummaryLoading(true);
    setChartsLoading(true);
    setSummary(null);
    setCharts(null);

    const opts = { signal: ctrl.signal };
    const sumP = apiFetchRaw('/api/dashboard/hq/summary', { bsn_dt: bsnDt }, opts).catch(e => { if (e.name !== 'AbortError') throw e; return null; });
    const chtP = apiFetchRaw('/api/dashboard/hq/charts', { bsn_dt: bsnDt }, opts).catch(e => { if (e.name !== 'AbortError') throw e; return null; });

    // Phase 1: summary 먼저 처리
    try {
      const summaryData = await sumP;
      if (summaryData) setSummary(summaryData);
    } catch { /* 네트워크 오류 */ }
    finally {
      setSummaryLoading(false);
    }

    // Phase 2: charts 처리
    try {
      const chartsData = await chtP;
      if (chartsData) setCharts(chartsData);
    } catch { /* 네트워크 오류 */ }
    finally {
      setChartsLoading(false);
    }
  }, [bsnDt]);

  useEffect(() => { fetchDashboard(); }, [fetchDashboard]);

  // ── 초기 로딩 (summary도 아직 없을 때) ──
  if (summaryLoading && !summary) {
    return (
      <div className="dash-wrap">
        <div className="grid-loading"><div className="spinner" /><span>대시보드 로딩 중...</span></div>
      </div>
    );
  }

  // ── summary 로딩 실패 ──
  if (!summary || !summary.summary) {
    return (
      <div className="dash-wrap">
        <div className="grid-empty">매출 데이터가 없습니다.</div>
      </div>
    );
  }

  const s = summary.summary;
  const todayAmt   = Number(s.today_amt) || 0;
  const yestAmt    = Number(s.yest_amt) || 0;
  const monthAmt   = Number(s.month_amt) || 0;
  const prevYrAmt  = Number(s.prev_yr_amt) || 0;
  const activeShops = Number(s.active_shops) || 0;
  const prevMonAmt = Number(s.prev_mon_amt) || 0;

  /* 차트 데이터 가공 (charts가 도착한 경우에만) */
  const shopRank = (charts?.shop_rank || []).map(r => ({
    name: r.shop_nm || r.shop_id,
    amt: Number(r.amt) || 0,
    cnt: Number(r.cnt) || 0,
  }));

  const monthly = (charts?.monthly || []).map(r => ({
    ym: r.ym || '',
    amt: Number(r.amt) || 0,
  }));

  /* 비교 파이 패널 – 백엔드가 mode(brand/branch/payment)와 rows를 함께 반환.
     지사 미사용 브랜드는 mode='payment'로 결제수단 비중을 대신 표시. */
  const cmpRaw = charts?.branch;
  const cmpMode = Array.isArray(cmpRaw)
    ? (user?.s_id ? 'branch' : 'brand')            // 하위호환: 과거 배열 응답
    : (cmpRaw?.mode || (user?.s_id ? 'branch' : 'brand'));
  const cmpRows = Array.isArray(cmpRaw) ? cmpRaw : (cmpRaw?.rows || []);
  const cmpTitle = cmpMode === 'payment' ? '결제수단 비중'
                 : cmpMode === 'brand'   ? '브랜드별 매출 비교'
                 :                         '지사별 매출 비교';
  const branch = cmpRows.map((r, i) => (
    cmpMode === 'payment'
      ? { name: r.name, amt: Number(r.amt) || 0, color: PAY_COLOR[r.name] || COLORS[i % COLORS.length] }
      : { name: r.b_nm || r.b_id || '미지정', amt: Number(r.amt) || 0, color: COLORS[i % COLORS.length],
          shop_cnt: Number(r.shop_cnt) || 0 }
  ));
  const branchTotal = branch.reduce((a, b) => a + b.amt, 0);

  const topUp = (charts?.delta?.top_up || []).filter(r =>
    (Number(r.today_amt) || 0) > 0 && (Number(r.yest_amt) || 0) > 0
    && (Number(r.delta_pct) || 0) > 0
  );
  const topDown = (charts?.delta?.top_down || []).filter(r =>
    (Number(r.yest_amt) || 0) > 0 && (Number(r.delta_pct) || 0) < 0
  );

  /* 개점 현황 (항상 당일 기준 – 상단 조회일자와 무관) */
  const openS = openData?.summary || {};
  const openBsnDt = openData?.bsn_dt || todayStr();
  const openShops = openData?.shops || [];
  const openShopsFiltered = openShops.filter(r =>
    openFilter === 'open' ? r.open_yn
      : openFilter === 'run' ? r.run_yn
        : openFilter === 'miss' ? !r.open_yn
          : true
  );

  return (
    <div className="dash-wrap">
      {/* 헤더 */}
      <div className="dash-header">
        <div className="dash-header-left">
          <h2 className="dash-title">{user?.s_nm || user?.ccu_nm || '본사'} 대시보드</h2>
          <span className="dash-subtitle">{bsnDt}</span>
        </div>
        <div className="dash-header-right">
          {isCcMaster && onOpenDdlMng && (
            <button type="button" className="dash-refresh-btn" onClick={onOpenDdlMng}
              title="DB 변경관리(DDL) 등록/승인/적용 — CC 전용">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <ellipse cx="12" cy="5" rx="8" ry="3" />
                <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
                <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
              </svg>
              DDL 관리
            </button>
          )}
          <SingleDatePicker value={bsnDt} onChange={setBsnDt} />
          <button type="button" className="dash-refresh-btn"
            onClick={() => { fetchDashboard(); fetchOpenStatus(); }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="1 4 1 10 7 10" />
              <path d="M3.51 15a9 9 0 105.16-10.49L1 10" />
            </svg>
            새로고침
          </button>
        </div>
      </div>

      {/* ── 요약 카드 4개 (Phase 1: 즉시 표시) ── */}
      <div className="dash-cards">
        <div className="dash-card">
          <div className="dash-card-label">금일 전체 매출</div>
          <div className="dash-card-value">{shortAmt(todayAmt)}</div>
          <DeltaBadge curr={todayAmt} prev={yestAmt} suffix=" 전일대비" />
        </div>
        <div className="dash-card">
          <div className="dash-card-label">금월 누적 매출</div>
          <div className="dash-card-value">{shortAmt(monthAmt)}</div>
          <DeltaBadge curr={monthAmt} prev={prevMonAmt} suffix=" 전월대비" />
        </div>
        <div className="dash-card">
          <div className="dash-card-label">전년 동월 매출</div>
          <div className="dash-card-value">{shortAmt(prevYrAmt)}</div>
          <DeltaBadge curr={monthAmt} prev={prevYrAmt} suffix=" 전년대비" />
        </div>
        <div className="dash-card">
          <div className="dash-card-label">운영 매장</div>
          <div className="dash-card-value">{numFmt(activeShops)}<small>개</small></div>
          <span className="dash-delta neutral">금월 매출 발생 기준</span>
        </div>
      </div>

      {/* ── 차트 영역 (Phase 2: 차트 로딩 완료 시 표시) ── */}
      <div className="dash-grid">

        {/* 매장 개점 현황 – 상단 날짜와 무관하게 항상 당일 기준 */}
        {openLoading && !openData ? (
          <ChartSkeleton title="매장 개점 현황" height={200} />
        ) : (
          <div className="dash-chart-card">
            <div className="dash-chart-title">
              <span className="dash-open-date">{openBsnDt}</span> 매장 개점 현황
            </div>

            {/* 요약 칩 (클릭 시 아래 목록 필터) */}
            <div className="dash-open-chips">
              {OPEN_FILTERS.map(f => (
                <button key={f.key} type="button"
                  className={`dash-open-chip ${f.cls} ${openFilter === f.key ? 'active' : ''}`}
                  onClick={() => setOpenFilter(f.key)}>
                  <b>{numFmt(openS[f.field])}</b> {f.label}
                </button>
              ))}
              <span className="dash-open-chip">
                <b>{numFmt(openS.prev_open_cnt)}</b> 전일 개점
              </span>
            </div>

            {/* 매장 목록 */}
            <div className="dash-open-box" style={{ maxHeight: 360 }}>
              <table className="dash-open-table">
                <thead>
                  <tr>
                    <th>브랜드</th>
                    <th>매장</th>
                    <th className="num" style={{ width: 62 }}>개점</th>
                    <th className="num" style={{ width: 62 }}>마감</th>
                    <th style={{ width: 64 }}>상태</th>
                  </tr>
                </thead>
                <tbody>
                  {openShopsFiltered.map((r, i) => (
                    <tr key={`${r.shop_id}-${i}`}>
                      <td className="ellip" style={{ color: '#9ca3af' }} title={r.s_nm}>{r.s_nm}</td>
                      <td className="ellip" title={r.shop_nm}>{r.shop_nm}</td>
                      <td className="num">{hhmm(r.open_dt)}</td>
                      <td className="num">{hhmm(r.close_dt)}</td>
                      <td>
                        {r.run_yn
                          ? <span className="dash-open-tag run">영업중</span>
                          : r.open_yn
                            ? <span className="dash-open-tag done">마감완료</span>
                            : <span className="dash-open-tag warn">미개점</span>}
                      </td>
                    </tr>
                  ))}
                  {openShopsFiltered.length === 0 && (
                    <tr><td colSpan="5" className="dash-dt-empty">해당 매장이 없습니다.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="dash-open-note">
              ※ 개점 = 오늘 POS 개점(마감 데이터 생성) 기록이 있는 매장. 영업중 = 개점 후 아직 마감하지 않은 매장.
              상단 조회일자와 무관하게 항상 당일 기준입니다.
            </div>
          </div>
        )}

        {/* 매장별 매출 순위 */}
        {chartsLoading ? (
          <ChartSkeleton title="매장별 매출 순위 TOP 10" />
        ) : (
          <div className="dash-chart-card wide">
            <div className="dash-chart-title">매장별 매출 순위 TOP 10</div>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={shopRank} layout="vertical"
                margin={{ top: 5, right: 20, left: 5, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={shortAmt} />
                <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                <Tooltip content={<CTooltip />} />
                <Bar dataKey="amt" name="매출" radius={[0, 4, 4, 0]}>
                  {shopRank.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* 최근 6개월 추이 */}
        {chartsLoading ? (
          <ChartSkeleton title="최근 6개월 매출 추이" />
        ) : (
          <div className="dash-chart-card wide">
            <div className="dash-chart-title">최근 6개월 매출 추이</div>
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={monthly} margin={{ top: 5, right: 15, left: 5, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="ym" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 10 }} tickFormatter={shortAmt} />
                <Tooltip content={<CTooltip />} />
                <Line type="monotone" dataKey="amt" name="매출" stroke="#00c896"
                  strokeWidth={2.5} dot={{ r: 5, fill: '#00c896' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* 지사별/브랜드별 비교 (지사 미사용 브랜드는 결제수단 비중) */}
        {chartsLoading ? (
          <ChartSkeleton title={user?.s_id ? (user?.branch_yn === 'Y' ? '지사별 매출 비교' : '결제수단 비중') : '브랜드별 매출 비교'} height={260} />
        ) : (
          <div className="dash-chart-card">
            <div className="dash-chart-title">{cmpTitle}</div>
            {branch.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie data={branch} dataKey="amt" nameKey="name"
                    cx="50%" cy="50%" outerRadius={90}
                    label={({ name, percent }) =>
                      percent > 0.03 ? `${name} ${(percent * 100).toFixed(0)}%` : ''}
                    labelLine={{ stroke: '#999', strokeWidth: 0.5 }}
                    style={{ fontSize: 11 }}>
                    {branch.map((d, i) => (
                      <Cell key={i} fill={d.color || COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => numFmt(v)} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="grid-empty" style={{ height: 260 }}>데이터 없음</div>
            )}
            {/* 금액 범례 (0원 항목 제외) */}
            {branch.some(d => d.amt > 0) && (
              <div className="dash-pay-legend">
                {branch.filter(d => d.amt > 0).map((d, i) => (
                  <div key={i} className="dash-pay-item">
                    <span className="dash-pay-dot" style={{ background: d.color || COLORS[i % COLORS.length] }} />
                    <span className="dash-pay-name">{d.name}</span>
                    <span className="dash-pay-amt">{numFmt(d.amt)}</span>
                    <span className="dash-pay-pct">
                      {branchTotal > 0 ? (d.amt / branchTotal * 100).toFixed(1) + '%' : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 전일대비 상승/하락 */}
        {chartsLoading ? (
          <ChartSkeleton title="전일대비 매출 변동" height={260} />
        ) : (
          <div className="dash-chart-card">
            <div className="dash-chart-title">전일대비 매출 변동</div>
            <div className="dash-delta-tables">
              {/* 상승 */}
              <div className="dash-delta-section">
                <div className="dash-delta-section-title up">▲ 상승 매장</div>
                <table className="dash-delta-table">
                  <tbody>
                    {topUp.slice(0, 5).map((r, i) => {
                      const pct = Number(r.delta_pct) || 0;
                      return (
                        <tr key={i}>
                          <td className="dash-dt-name">{r.shop_nm}</td>
                          <td className="dash-dt-amt">{numFmt(r.today_amt)}<small>원</small></td>
                          <td className="dash-dt-pct up">+{pct.toFixed(1)}%</td>
                        </tr>
                      );
                    })}
                    {topUp.length === 0 && (
                      <tr><td colSpan="3" className="dash-dt-empty">데이터 없음</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              {/* 하락 */}
              <div className="dash-delta-section">
                <div className="dash-delta-section-title down">▼ 하락 매장</div>
                <table className="dash-delta-table">
                  <tbody>
                    {topDown.slice(0, 5).map((r, i) => {
                      const pct = Number(r.delta_pct) || 0;
                      return (
                        <tr key={i}>
                          <td className="dash-dt-name">{r.shop_nm}</td>
                          <td className="dash-dt-amt">{numFmt(r.today_amt)}<small>원</small></td>
                          <td className="dash-dt-pct down">{pct.toFixed(1)}%</td>
                        </tr>
                      );
                    })}
                    {topDown.length === 0 && (
                      <tr><td colSpan="3" className="dash-dt-empty">데이터 없음</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DashboardHQ;