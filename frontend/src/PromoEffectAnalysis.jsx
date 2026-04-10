/**
 * PromoEffectAnalysis.jsx – 할인/프로모션 효과 분석 리포트
 *
 * 구성:
 *   1) KPI 카드 6개: 총 할인금액, 평균 할인율, 매출 리프트, 할인 적용 빌 비율, 할인 시 객단가, 할인의존도 최고 매장
 *   2) 월별 할인금액 & 할인율 추이 (ComposedChart)
 *   3) 할인유형별 비중 (PieChart donut) + 유형별 객단가 영향 (BarChart)
 *   4) 기준 vs 대비 기간 매출 비교 (BarChart grouped)
 *   5) 매장별 할인의존도 vs 매출성장률 (ScatterChart)
 *
 * API:
 *   GET /api/discount-effect/data → 전체 분석 데이터
 */

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import { numFmt, shortAmt, fmtPct, fmtMan } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell,
  BarChart, ScatterChart, Scatter, ReferenceLine,
} from 'recharts';

const MENU_ID = 'm_promo_effect';

/* ── 기준기간 기본값: 전월 1일~말일 ────────── */
const getLastMonthDates = () => {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const last = new Date(now.getFullYear(), now.getMonth(), 0);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    fromDate: `${first.getFullYear()}-${pad(first.getMonth() + 1)}-01`,
    toDate: `${last.getFullYear()}-${pad(last.getMonth() + 1)}-${pad(last.getDate())}`,
  };
};

/* ── 대비기간 기본값: 전년 동월 1일~말일 ────── */
const getCompareDefaults = () => {
  const base = getLastMonthDates();
  const shiftYear = (ds) => {
    const [y, m, d] = ds.split('-');
    return `${Number(y) - 1}-${m}-${d}`;
  };
  return { fromDate: shiftYear(base.fromDate), toDate: shiftYear(base.toDate) };
};

/* ── 색상 팔레트 ───────────────────────────── */
const C = {
  red:    '#ef4444', purple: '#8b5cf6', green: '#059669',
  blue:   '#2563eb', yellow: '#d97706', pink:  '#ec4899',
  accent: '#1d4ed8',
  t1: '#111827', t2: '#4b5563', t3: '#9ca3af',
  border: '#e5e7eb',
};

const PIE_COLORS = ['#ef4444', '#2563eb', '#8b5cf6', '#059669', '#d97706', '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#64748b'];

/* ── KPI 카드 컴포넌트 ─────────────────────── */
const KpiCard = ({ label, value, sub, barColor, tooltip }) => (
  <div style={{
    background: '#fff', borderRadius: 12, padding: '13px 12px 11px',
    boxShadow: '0 1px 3px rgba(0,0,0,.05)', position: 'relative', overflow: 'visible',
    border: '1px solid rgba(0,0,0,.04)',
  }}>
    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, borderRadius: '12px 12px 0 0', background: barColor }} />
    <div style={{ fontSize: 10, color: '#9ca3af', fontWeight: 500, marginBottom: 3, display: 'flex', alignItems: 'center' }}>
      {label}{tooltip && <InfoTip text={tooltip} />}
    </div>
    <div style={{ fontFamily: "'DM Sans','Noto Sans KR',sans-serif", fontSize: 20, fontWeight: 700, letterSpacing: -0.5, lineHeight: 1 }}>
      {value}
    </div>
    <div style={{ fontSize: 10, marginTop: 3, fontWeight: 500, color: '#4b5563' }}>{sub}</div>
  </div>
);

/* ── 차트 카드 스타일 ──────────────────────── */
const cardStyle = {
  background: '#fff', borderRadius: 12, padding: '14px 16px',
  boxShadow: '0 1px 3px rgba(0,0,0,.05)', display: 'flex', flexDirection: 'column',
  border: '1px solid rgba(0,0,0,.04)',
};
const cardTitleStyle = { fontSize: 13, fontWeight: 700 };
const cardDescStyle  = { fontSize: 10.5, color: C.t3, marginTop: 1 };

/* ── 커스텀 툴팁 ───────────────────────────── */
const ChartTooltip = ({ active, payload, label, formatter }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: 'rgba(255,255,255,.96)', border: `1px solid ${C.border}`,
      borderRadius: 8, padding: '8px 12px', fontSize: 11, boxShadow: '0 4px 12px rgba(0,0,0,.08)',
    }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
          <span style={{ width: 8, height: 8, borderRadius: 2, background: p.color, flexShrink: 0 }} />
          <span style={{ color: C.t2 }}>{p.name}:</span>
          <span style={{ fontWeight: 600 }}>{formatter ? formatter(p.value, p.name) : p.value}</span>
        </div>
      ))}
    </div>
  );
};


/* ════════════════════════════════════════════
   메인 컴포넌트
   ════════════════════════════════════════════ */
const PromoEffectAnalysis = ({ user, onClose }) => {
  const searchCtrlRef = useRef(null);

  // 언마운트 시 진행 중인 요청 취소
  useEffect(() => {
    return () => { searchCtrlRef.current?.abort(); };
  }, []);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  // ── 필터 ──
  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getLastMonthDates());
  const [compareDates, setCompareDates] = useState(getCompareDefaults());
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  // ── 데이터 ──
  const [data, setData] = useState(null);

  // ── 조회 ──
  const doSearch = useCallback(async () => {
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    setLoading(true);
    try {
      setSearched(true);
      const params = {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: filters.shop_id,
        fm_dt: dates.fromDate, to_dt: dates.toDate,
        cmp_fm_dt: compareDates.fromDate, cmp_to_dt: compareDates.toDate,
      };

      const result = await apiFetchRaw('/api/discount-effect/data', params, { signal: ctrl.signal });
      setData(result);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates, compareDates]);

  // ── 버튼 ──
  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  }, [filters, doSearch, onClose]);


  /* ── 파생 데이터 ──────────────────────────── */

  // KPI 계산
  const kpi = useMemo(() => {
    if (!data?.kpi_base) return null;
    const b = data.kpi_base;
    const c = data.kpi_cmp || {};

    const totalDisc = b.total_discount || 0;
    const totalSales = b.total_sales || 0;
    const totalOrders = b.total_orders || 0;
    const cmpSales = c.total_sales || 0;

    // 할인율
    const discRate = totalSales > 0 ? Math.round(totalDisc / totalSales * 1000) / 10 : 0;

    // 매출 리프트 (기준 vs 대비 매출 변화율)
    const salesLift = cmpSales > 0
      ? Math.round((totalSales - cmpSales) / cmpSales * 1000) / 10
      : 0;

    // 객단가 (할인 포함 전체)
    const atv = totalOrders > 0 ? Math.round(totalSales / totalOrders) : 0;

    // 건당 평균 할인액
    const avgDiscPerOrder = totalOrders > 0 ? Math.round(totalDisc / totalOrders) : 0;

    // 할인의존도 최고 매장
    const shopBase = data.shop_base || [];
    let topShop = { shop_nm: '-', rate: 0 };
    shopBase.forEach(sh => {
      const sAmt = sh.sales_amt || 0;
      const dAmt = sh.disc_amt || 0;
      const rate = sAmt > 0 ? dAmt / sAmt * 100 : 0;
      if (rate > topShop.rate) {
        topShop = { shop_nm: sh.shop_nm, shop_id: sh.shop_id, rate };
      }
    });

    return { totalDisc, discRate, salesLift, atv, avgDiscPerOrder, topShop, totalSales, cmpSales, totalOrders };
  }, [data]);

  // 월별 추이 차트 데이터
  const trendData = useMemo(() => {
    if (!data?.monthly) return [];
    return data.monthly.map(m => {
      const sAmt = m.sales_amt || 0;
      const dAmt = m.disc_amt || 0;
      const rate = sAmt > 0 ? Math.round(dAmt / sAmt * 1000) / 10 : 0;
      const label = m.ym ? m.ym.slice(5) + '월' : '';
      return { ...m, label, disc_rate: rate };
    });
  }, [data]);

  // 할인유형별 도넛 데이터
  const pieData = useMemo(() => {
    if (!data?.discount_types?.length) return [];
    const totalAmt = data.discount_types.reduce((s, r) => s + (r.disc_amt || 0), 0);
    return data.discount_types.map((r, i) => ({
      name: `${r.dst_nm} (${r.sbd_kd_st === 'G' ? '상품' : '주문'})`,
      value: r.disc_amt || 0,
      pct: totalAmt > 0 ? Math.round((r.disc_amt || 0) / totalAmt * 1000) / 10 : 0,
      cnt: r.disc_cnt || 0,
      color: PIE_COLORS[i % PIE_COLORS.length],
    }));
  }, [data]);

  // 할인유형별 객단가 영향 바 데이터 (할인금액/건수 = 건당 할인액)
  const typeBarData = useMemo(() => {
    if (!data?.discount_types?.length) return [];
    return data.discount_types.slice(0, 8).map((r, i) => ({
      name: r.dst_nm || '기타',
      type: r.sbd_kd_st === 'G' ? '상품할인' : '주문할인',
      avg_disc: r.disc_cnt > 0 ? Math.round((r.disc_amt || 0) / r.disc_cnt) : 0,
      disc_amt: r.disc_amt || 0,
      color: PIE_COLORS[i % PIE_COLORS.length],
    }));
  }, [data]);

  // 기준 vs 대비 기간 주차별 비교 데이터
  const periodData = useMemo(() => {
    if (!data?.period_cmp?.length) return [];
    // 주차별 그룹화
    const weeks = {};
    data.period_cmp.forEach(r => {
      const wk = r.week_no;
      if (!weeks[wk]) weeks[wk] = { week: `${wk}주차` };
      if (r.period === 'base') {
        weeks[wk].base_sales = r.sales_amt || 0;
        weeks[wk].base_disc = r.disc_amt || 0;
      } else {
        weeks[wk].cmp_sales = r.sales_amt || 0;
        weeks[wk].cmp_disc = r.disc_amt || 0;
      }
    });
    return Object.values(weeks).sort((a, b) => {
      const wA = parseInt(a.week);
      const wB = parseInt(b.week);
      return wA - wB;
    });
  }, [data]);

  // 매장별 할인의존도 vs 매출성장률 산점도 데이터
  const scatterData = useMemo(() => {
    if (!data?.shop_base?.length) return [];
    // 대비기간 매장 데이터를 맵으로 변환
    const cmpMap = {};
    (data.shop_cmp || []).forEach(s => { cmpMap[s.shop_id] = s; });

    return data.shop_base.map(s => {
      const sAmt = s.sales_amt || 0;
      const dAmt = s.disc_amt || 0;
      const discDep = sAmt > 0 ? Math.round(dAmt / sAmt * 1000) / 10 : 0;
      const cmp = cmpMap[s.shop_id];
      const cmpSales = cmp?.sales_amt || 0;
      const growth = cmpSales > 0
        ? Math.round((sAmt - cmpSales) / cmpSales * 1000) / 10
        : 0;
      return {
        shop_id: s.shop_id,
        shop_nm: s.shop_nm,
        disc_dep: discDep,    // X축: 할인의존도(%)
        growth: growth,        // Y축: 매출성장률(%)
        sales: sAmt,           // 버블 크기용
      };
    });
  }, [data]);

  // 산점도 중앙값 기준선
  const scatterMedian = useMemo(() => {
    if (!scatterData.length) return { x: 0, y: 0 };
    const xs = [...scatterData].sort((a, b) => a.disc_dep - b.disc_dep);
    const ys = [...scatterData].sort((a, b) => a.growth - b.growth);
    return {
      x: xs[Math.floor(xs.length / 2)]?.disc_dep || 0,
      y: ys[Math.floor(ys.length / 2)]?.growth || 0,
    };
  }, [scatterData]);

  // 기간 표시 텍스트
  const periodText = (d) => d.fromDate && d.toDate
    ? `${d.fromDate.replace(/-/g, '.')} ~ ${d.toDate.replace(/-/g, '.')}`
    : '';


  /* ── 렌더링 ─────────────────────────────── */
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100vh',
      overflow: 'hidden', position: 'relative', background: '#fff',
    }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user}
          filters={filters}
          onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={onButton}
        >
          <DateRangePicker
            fromDate={dates.fromDate} toDate={dates.toDate}
            onChange={setDates} label="기준"
          />
          <DateRangePicker
            fromDate={compareDates.fromDate} toDate={compareDates.toDate}
            onChange={setCompareDates} label="대비"
          />
        </PageToolbar>
      </div>

      {/* ── 본문 스크롤 영역 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 16px', background: '#f3f4f6' }}>

        {/* ── 타이틀 헤더 (조건 밖, 항상 표시) ── */}
        <div style={{
          display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between',
          paddingBottom: 3, borderBottom: '1px solid #e5e7eb', marginBottom: 6,
        }}>
          <div style={{
            fontSize: 20, fontWeight: 800, letterSpacing: -0.5, color: '#111827',
            display: 'flex', alignItems: 'center', gap: 6,
          }}>
            🏷️ 할인 / 프로모션 효과 분석
            <InfoTip text={
              "[분석 목적]\n할인·프로모션이 **매출 성장에 기여하는지** 정량적으로 측정\n할인 남용에 의한 {#f87171}수익성 악화{/}를 조기에 감지\n\n[핵심 지표]\n**할인율** = 총 할인금액 ÷ 총 매출 × 100\n**매출 리프트** = (기준매출 - 대비매출) / 대비매출 × 100\n**할인의존도** = 매장별 할인금액 ÷ 매출의 비율\n\n[데이터 소스]\n{#60a5fa}stt_bsn_mst{/}: 일별 매출요약 (매출·할인·주문건)\n{#60a5fa}stt_bsn_dst{/}: 일별 할인상세 (할인유형·금액·건수)\n\n[활용]\n· 할인율 {#fbbf24}적정 수준{/} 관리 (업종 평균 대비)\n· 유형별 할인 효과 비교 → {#4ade80}ROI 높은 프로모션{/} 식별\n· 매장별 할인의존도 모니터링 → {#f87171}과다 할인 매장{/} 관리"
            } />
            <span style={{ fontSize: 12, fontWeight: 400, color: '#9ca3af', marginLeft: 8, letterSpacing: 0 }}>
              Promotion & Discount Effectiveness
            </span>
          </div>
          {kpi && (
            <div style={{ display: 'flex', gap: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 500, color: C.t2, background: '#eef0f4', padding: '4px 10px', borderRadius: 16 }}>
                기준: {periodText(dates)}
              </span>
              <span style={{ fontSize: 11, fontWeight: 500, color: C.t2, background: '#eef0f4', padding: '4px 10px', borderRadius: 16 }}>
                대비: {periodText(compareDates)}
              </span>
            </div>
          )}
        </div>

        {!searched ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: C.t3, fontSize: 14 }}>
            브랜드를 선택하고 조회 버튼을 클릭하세요.
          </div>
        ) : !kpi ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: C.t3, fontSize: 14 }}>
            조회 결과가 없습니다.
          </div>
        ) : (
          <>
            {/* ── KPI 카드 6개 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 10, marginBottom: 8 }}>
              <KpiCard
                label="총 할인금액"
                tooltip={"[총 할인금액]\n기준기간 내 발생한 **전체 할인금액** 합계\n상품할인 + 주문할인 포함\n\n[산출식]\nSUM(sb_gd_dst_amt + sb_dst_amt)\n\n[해석] 할인 규모가 클수록 {#f87171}수익 압박{/} 가능\n대비기간과 비교하여 할인 증감 추이 확인"}
                value={fmtMan(kpi.totalDisc)}
                sub={`대비기간: ${fmtMan(data.kpi_cmp?.total_discount || 0)}`}
                barColor={C.red}
              />
              <KpiCard
                label="평균 할인율"
                tooltip={"[평균 할인율]\n총 할인금액 ÷ 총 매출 × 100\n\n[해석]\n{#4ade80}5% 이하{/} = 보수적 할인 운영\n{#fbbf24}5~15%{/} = 적정 수준\n{#f87171}15% 이상{/} = 과다 할인 경고\n\n[활용] 업종 평균과 비교하여 **할인 적정성** 판단"}
                value={`${kpi.discRate}%`}
                sub="총 할인 / 총 매출"
                barColor={C.purple}
              />
              <KpiCard
                label="매출 리프트"
                tooltip={"[매출 리프트]\n기준기간과 대비기간의 **매출 변화율**\n\n[산출식]\n(기준매출 - 대비매출) / 대비매출 × 100\n\n[해석]\n{#4ade80}(+){/} = 기준기간 매출이 대비기간보다 성장\n{#f87171}(-){/} = 기준기간 매출이 대비기간보다 하락\n\n[활용] 할인·프로모션 시행 전후 매출 효과 측정"}
                value={`${kpi.salesLift >= 0 ? '+' : ''}${kpi.salesLift}%`}
                sub={`기준 ${shortAmt(kpi.totalSales)} vs 대비 ${shortAmt(kpi.cmpSales)}`}
                barColor={C.green}
              />
              <KpiCard
                label="건당 평균 할인액"
                tooltip={"[건당 평균 할인액]\n주문 1건당 적용된 **평균 할인금액**\n\n[산출식]\n총 할인금액 / 총 주문건수\n\n[해석]\n{#f87171}높을수록{/} 건당 할인 부담이 큰 구조\n{#4ade80}낮을수록{/} 적정 할인 운영"}
                value={numFmt(kpi.avgDiscPerOrder) + '원'}
                sub={`총 ${numFmt(kpi.totalOrders)}건 주문`}
                barColor={C.blue}
              />
              <KpiCard
                label="할인 시 객단가"
                tooltip={"[할인 시 객단가]\n총 매출 ÷ 총 주문건수\n(할인 포함 전체 평균 객단가)\n\n[산출식]\ntotal_sales / total_orders\n\n[활용]\n대비기간 객단가와 비교하여\n할인이 **객단가에 미치는 영향** 파악"}
                value={fmtMan(kpi.atv)}
                sub={`대비: ${fmtMan(data.kpi_cmp?.total_orders > 0 ? Math.round((data.kpi_cmp?.total_sales || 0) / data.kpi_cmp.total_orders) : 0)}`}
                barColor={C.yellow}
              />
              <KpiCard
                label="할인의존도 최고 매장"
                tooltip={"[할인의존도 최고 매장]\n매장별 할인금액/매출 비율이 **가장 높은** 매장\n\n[해석]\n할인의존도가 {#f87171}높은 매장{/}은 할인 없이 매출 유지가 어려움\n가격 정책 검토 또는 프로모션 전략 조정 필요\n\n[활용] 매장별 할인의존도 산점도에서 상세 확인"}
                value={kpi.topShop.shop_nm}
                sub={`할인의존도 ${Math.round(kpi.topShop.rate * 10) / 10}%`}
                barColor={C.red}
              />
            </div>

            {/* ── 상단 차트 2컬럼 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>

              {/* 월별 할인금액 & 할인율 추이 */}
              <div style={{ ...cardStyle, height: 280 }}>
                <div style={{ marginBottom: 8, flexShrink: 0 }}>
                  <div style={cardTitleStyle}>
                    📊 월별 할인금액 & 할인율 추이
                    <InfoTip text={"[차트 구성]\n{#60a5fa}■ 막대(파란색){/} = 월별 **할인금액** (만원)\n{#ef4444}━ 실선(빨간색){/} = 월별 **할인율** (%)\n\n[보는 법]\n할인금액이 증가하면서 할인율도 같이 오르면\n→ {#f87171}매출 대비 할인 비중 확대{/}\n할인금액은 증가하지만 할인율은 유지/감소\n→ {#4ade80}매출이 더 빠르게 성장{/} (건전)"} />
                  </div>
                  <div style={cardDescStyle}>막대=할인금액(만원) / 선=할인율(%)</div>
                </div>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={trendData} margin={{ top: 5, right: 10, bottom: 0, left: -10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 9 }} tickFormatter={v => fmtMan(v)} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 9 }} tickFormatter={v => `${v}%`} />
                      <Tooltip content={<ChartTooltip formatter={(v, name) =>
                        name === '할인율(%)' ? `${v}%` : fmtMan(v)
                      } />} />
                      <Legend wrapperStyle={{ fontSize: 10 }} iconSize={8} />
                      <Bar yAxisId="left" dataKey="disc_amt" name="할인금액" fill={C.blue + 'bb'} stroke={C.blue}
                           radius={[4, 4, 0, 0]} barSize={24} />
                      <Line yAxisId="right" dataKey="disc_rate" name="할인율(%)" stroke={C.red}
                            strokeWidth={2} dot={{ r: 3, fill: '#fff', strokeWidth: 2 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* 할인유형별 비중 (도넛 + 바) */}
              <div style={{ ...cardStyle, height: 280 }}>
                <div style={{ marginBottom: 8, flexShrink: 0 }}>
                  <div style={cardTitleStyle}>
                    🍩 할인유형별 비중 & 건당 할인액
                    <InfoTip text={"[차트 구성]\n**좌측 도넛**: 할인유형별 **금액 비중** (%)\n**우측 막대**: 유형별 **건당 평균 할인액**\n\n[할인유형 구분]\n{#4ade80}상품할인(G){/}: 개별 상품에 적용되는 할인\n{#60a5fa}주문할인(A){/}: 주문 단위로 적용되는 할인\n\n[활용]\n건당 할인액이 큰 유형이 **매출 영향력이 높은** 프로모션\n비중이 높으나 효과가 낮은 유형은 **조정 검토** 대상"} />
                  </div>
                  <div style={cardDescStyle}>도넛=금액비중 / 막대=건당 할인액</div>
                </div>
                <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 8 }}>
                  {/* 도넛 차트 */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData} dataKey="value" nameKey="name"
                          cx="50%" cy="50%" innerRadius="45%" outerRadius="78%"
                          paddingAngle={2} strokeWidth={0}
                          label={({ name, pct }) => pct >= 5 ? `${pct}%` : ''}
                          labelLine={false}
                        >
                          {pieData.map((d, i) => (
                            <Cell key={i} fill={d.color} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v) => shortAmt(v)} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  {/* 건당 할인액 바 */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={typeBarData} layout="vertical" margin={{ top: 5, right: 10, bottom: 0, left: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                        <XAxis type="number" tick={{ fontSize: 9 }} tickFormatter={v => numFmt(v)} />
                        <YAxis type="category" dataKey="name" tick={{ fontSize: 9 }} width={70} />
                        <Tooltip formatter={(v) => `${numFmt(v)}원`} />
                        <Bar dataKey="avg_disc" name="건당 할인액" radius={[0, 4, 4, 0]} barSize={16}>
                          {typeBarData.map((d, i) => (
                            <Cell key={i} fill={d.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                {/* 범례 */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6, flexShrink: 0 }}>
                  {pieData.slice(0, 6).map((d, i) => (
                    <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: C.t2 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: d.color, flexShrink: 0 }} />
                      {d.name} ({d.pct}%)
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* ── 하단 차트 2컬럼 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>

              {/* 기준 vs 대비 기간 매출 비교 */}
              <div style={{ ...cardStyle, height: 280 }}>
                <div style={{ marginBottom: 8, flexShrink: 0 }}>
                  <div style={cardTitleStyle}>
                    📈 기준 vs 대비 기간 매출 비교
                    <InfoTip text={"[차트 구성]\n기준기간과 대비기간의 **주차별 매출**을 나란히 비교\n\n[보는 법]\n{#2563eb}■ 파란 막대{/} = **기준기간** 주차별 매출\n{#9ca3af}■ 회색 막대{/} = **대비기간** 주차별 매출\n\n[해석]\n기준기간 막대가 높으면 → {#4ade80}매출 성장{/}\n대비기간 막대가 높으면 → {#f87171}매출 하락{/}\n\n[활용]\n프로모션 실행 주차와 비교하여\n**어느 시점에 효과가 집중**되었는지 확인"} />
                  </div>
                  <div style={cardDescStyle}>주차별 기준·대비 매출 비교</div>
                </div>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={periodData} margin={{ top: 5, right: 10, bottom: 0, left: -10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                      <XAxis dataKey="week" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 9 }} tickFormatter={v => fmtMan(v)} />
                      <Tooltip content={<ChartTooltip formatter={(v) => shortAmt(v)} />} />
                      <Legend wrapperStyle={{ fontSize: 10 }} iconSize={8} />
                      <Bar dataKey="base_sales" name="기준기간" fill={C.blue} radius={[4, 4, 0, 0]} barSize={20} />
                      <Bar dataKey="cmp_sales" name="대비기간" fill="#d1d5db" radius={[4, 4, 0, 0]} barSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* 매장별 할인의존도 vs 매출성장률 */}
              <div style={{ ...cardStyle, height: 280 }}>
                <div style={{ marginBottom: 8, flexShrink: 0 }}>
                  <div style={cardTitleStyle}>
                    🎯 매장별 할인의존도 vs 매출성장률
                    <InfoTip text={"[차트 구성]\nX축 = **할인의존도** (할인금액/매출 %)\nY축 = **매출성장률** (기준 vs 대비 %)\n\n[4사분면 해석]\n{#f87171}우상: 할인↑ 성장↑{/} → 할인 의존 성장 (효과 있으나 지속성 검토)\n{#4ade80}좌상: 할인↓ 성장↑{/} → 건전 성장 (이상적)\n{#9ca3af}좌하: 할인↓ 성장↓{/} → 전반적 부진\n{#fbbf24}우하: 할인↑ 성장↓{/} → 할인 효과 없음 ({#f87171}가장 위험{/})\n\n[활용]\n우하 사분면 매장은 할인 전략 전면 재검토 필요"} />
                  </div>
                  <div style={cardDescStyle}>할인 효율성 매장 포지셔닝</div>
                </div>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 5, right: 10, bottom: 15, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f1f3" />
                      <XAxis type="number" dataKey="disc_dep" name="할인의존도"
                             tick={{ fontSize: 9 }} tickFormatter={v => `${v}%`}
                             label={{ value: '할인의존도(%)', position: 'insideBottom', offset: -8, style: { fontSize: 9, fill: C.t3 } }} />
                      <YAxis type="number" dataKey="growth" name="매출성장률"
                             tick={{ fontSize: 9 }} tickFormatter={v => `${v}%`}
                             label={{ value: '매출성장률(%)', angle: -90, position: 'insideLeft', offset: 10, style: { fontSize: 9, fill: C.t3 } }} />
                      <Tooltip cursor={{ strokeDasharray: '3 3' }}
                               content={({ active, payload }) => {
                                 if (!active || !payload?.length) return null;
                                 const d = payload[0]?.payload;
                                 if (!d) return null;
                                 return (
                                   <div style={{
                                     background: 'rgba(255,255,255,.96)', border: `1px solid ${C.border}`,
                                     borderRadius: 8, padding: '8px 12px', fontSize: 11,
                                     boxShadow: '0 4px 12px rgba(0,0,0,.08)',
                                   }}>
                                     <div style={{ fontWeight: 700, marginBottom: 4 }}>{d.shop_nm}</div>
                                     <div style={{ color: C.t2 }}>할인의존도: <b>{d.disc_dep}%</b></div>
                                     <div style={{ color: d.growth >= 0 ? C.green : C.red }}>매출성장률: <b>{d.growth >= 0 ? '+' : ''}{d.growth}%</b></div>
                                     <div style={{ color: C.t2, fontSize: 10, marginTop: 2 }}>매출: {shortAmt(d.sales)}</div>
                                   </div>
                                 );
                               }} />
                      <ReferenceLine x={scatterMedian.x} stroke={C.border} strokeDasharray="4 3" />
                      <ReferenceLine y={0} stroke={C.border} strokeDasharray="4 3" />
                      <Scatter data={scatterData} fill={C.blue}>
                        {scatterData.map((s, i) => {
                          // 색상: 사분면별 구분
                          let col = C.t3;
                          if (s.disc_dep >= scatterMedian.x && s.growth >= 0) col = C.red;       // 할인↑성장↑
                          else if (s.disc_dep < scatterMedian.x && s.growth >= 0) col = C.green;  // 할인↓성장↑ (건전)
                          else if (s.disc_dep >= scatterMedian.x && s.growth < 0) col = C.yellow; // 할인↑성장↓ (위험)
                          return <Cell key={i} fill={col} />;
                        })}
                      </Scatter>
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
                {/* 사분면 범례 */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 6, flexShrink: 0, fontSize: 9.5 }}>
                  <div style={{ background: '#dcfce7', borderRadius: 4, padding: '4px 8px', textAlign: 'center' }}>
                    <b>건전 성장</b> 할인↓ 성장↑
                  </div>
                  <div style={{ background: '#fee2e2', borderRadius: 4, padding: '4px 8px', textAlign: 'center' }}>
                    <b>할인 의존</b> 할인↑ 성장↑
                  </div>
                  <div style={{ background: '#e5e7eb', borderRadius: 4, padding: '4px 8px', textAlign: 'center' }}>
                    <b>전반 부진</b> 할인↓ 성장↓
                  </div>
                  <div style={{ background: '#fef3c7', borderRadius: 4, padding: '4px 8px', textAlign: 'center' }}>
                    <b>효과 없음</b> 할인↑ 성장↓
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default PromoEffectAnalysis;
