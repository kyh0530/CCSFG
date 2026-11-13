import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, ReferenceLine, LabelList,
  PieChart, Pie, Legend,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import MonthPicker from './MonthPicker';
import { apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import './page-common.css';

/**
 * BsnAllGraphRtv – 통합영업분석
 * PB: w_bsn_all_graph_rtv
 *
 * Tab 1: 월별 매출 분석  (d_bsn_all_graph_month)
 * Tab 2: 시간대별 매출    (d_bsn_all_graph_tm)
 * Tab 3: 상품분류별 매출  (d_bsn_all_graph_gdmr)
 *
 * 상품 분류 3단계:
 *   goods_higher (대분류: gdh_nm)
 *   → goods_major (중분류: gdmj_nm)
 *     → goods_minor (소분류: gdmr_nm)
 */

const MENU_ID = 'm_bsn_all_graph_rtv';
const MONTHS = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];

const COLORS = [
  '#00c896','#2563eb','#f59e0b','#ef4444','#8b5cf6','#ec4899',
  '#06b6d4','#84cc16','#f97316','#6366f1','#14b8a6','#e11d48',
  '#0ea5e9','#a855f7','#d946ef','#10b981','#f43f5e','#3b82f6',
  '#facc15','#22d3ee','#fb923c','#c084fc','#34d399','#fbbf24',
];

/* 차트 공통 툴팁 */
const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: '#fff', border: '1px solid #e5e7eb', borderRadius: 6,
      padding: '8px 12px', fontSize: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
    }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color }}>
          {p.name}: {typeof p.value === 'number' ? numFmt(Math.round(p.value)) : p.value}
        </div>
      ))}
    </div>
  );
};

/* 파이 차트 라벨 – 비중 3% 이상만 표시 */
const renderPieLabel = ({ name, percent }) =>
  percent > 0.03 ? `${name} ${(percent * 100).toFixed(1)}%` : '';

/* 도넛 차트 라벨 – 비중 5% 이상만 표시 */
const renderDonutLabel = ({ name, percent }) =>
  percent > 0.05 ? `${name} ${(percent * 100).toFixed(0)}%` : '';


const BsnAllGraphRtv = ({ user, onClose }) => {
  const ctrlRef = useRef(null);
  useEffect(() => { return () => { ctrlRef.current?.abort(); }; }, []);

  const [filters, setFilters] = useState({
    h_id:    user?.h_id    || '',
    s_id:    user?.s_id    || '',
    b_id:    user?.b_id    || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [yearMonth, setYearMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [activeTab, setActiveTab] = useState(0);

  const [monthData, setMonthData] = useState([]);
  const [tmData, setTmData] = useState([]);
  const [gdmrData, setGdmrData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      showMsg('매장을 선택하세요.'); return;
    }
    const [yearStr, monStr] = yearMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monStr, 10);
    if (!year || !month) { showMsg('연월을 선택하세요.'); return; }

    const fm_dt = `${yearStr}-${monStr}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const to_dt = `${yearStr}-${monStr}-${String(lastDay).padStart(2, '0')}`;

    setLoading(true);
    setSearched(true);

    // 이전 요청 취소 후 새 AbortController 생성
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;

    try {
      const base = { h_id, s_id: filters.s_id, shop_id: filters.shop_id };
      const opts = { signal: ctrl.signal };

      const [r1, r2, r3] = await Promise.allSettled([
        apiFetchRaw('/api/bsn-all-graph/month', { ...base, year: String(year) }, opts).catch(() => []),
        apiFetchRaw('/api/bsn-all-graph/tm', { ...base, fm_dt, to_dt }, opts).catch(() => []),
        apiFetchRaw('/api/bsn-all-graph/gdmr', { ...base, fm_dt, to_dt }, opts).catch(() => []),
      ]);

      // AbortError 시 상태 업데이트 생략
      if (ctrl.signal.aborted) return;

      setMonthData(r1.status === 'fulfilled' && Array.isArray(r1.value) ? r1.value : []);
      setTmData(   r2.status === 'fulfilled' && Array.isArray(r2.value) ? r2.value : []);
      setGdmrData( r3.status === 'fulfilled' && Array.isArray(r3.value) ? r3.value : []);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 중 오류: ' + e.message);
      setMonthData([]); setTmData([]); setGdmrData([]);
    } finally { setLoading(false); }
  }, [filters, yearMonth, user]);

  const onButton = (action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  };

  const year = parseInt(yearMonth.split('-')[0], 10) || new Date().getFullYear();


  /* ═══════════════════════════════════════════
     Tab 1: 월별 매출 분석
     ═══════════════════════════════════════════ */
  const renderTab1 = () => {
    if (monthData.length === 0) {
      return <div className="grid-empty">월별 매출 데이터가 없습니다.</div>;
    }

    const md = MONTHS.map((label, i) => {
      const row = monthData.find(d => Number(d.mom_id) === i + 1) || {};
      return {
        month: label,
        sbm_real_amt: Number(row.sbm_real_amt) || 0,
        pre_amt: Number(row.pre_amt) || 0,
        sbm_cnt: Number(row.sbm_cnt) || 0,
      };
    });
    const totalAmt = md.reduce((s, r) => s + r.sbm_real_amt, 0);
    const totalPre = md.reduce((s, r) => s + r.pre_amt, 0);
    const activeMon = md.filter(r => r.sbm_real_amt > 0).length || 1;
    const avgAmt = totalAmt / activeMon;
    const avgPre = totalPre / activeMon;

    const chartSales = md.map(r => ({ ...r, salesMan: r.sbm_real_amt / 10000 }));
    const chartYoy = md.map(r => {
      const yoy = r.pre_amt > 0 ? (r.sbm_real_amt / r.pre_amt * 100 - 100) : 0;
      return { month: r.month, yoy: r.sbm_real_amt > 0 ? Math.round(yoy * 10) / 10 : 0 };
    });

    return (
      <div className="analysis-tab-content">
        <div style={{ textAlign: 'right', fontSize: 11, color: '#6b7280', marginBottom: 2 }}>금액단위: 만원</div>
        <div className="cross-tab-wrap">
          <table className="cross-tab">
            <thead>
              <tr>
                <th className="row-label">{year}년</th>
                {MONTHS.map(m => <th key={m}>{m}</th>)}
                <th className="summary-col">평균</th>
                <th className="summary-col">총계</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="row-label">판매액</td>
                {md.map((r, i) => <td key={i} className="num">{numFmt(Math.round(r.sbm_real_amt / 10000))}</td>)}
                <td className="num summary-col">{numFmt(Math.round(avgAmt / 10000))}</td>
                <td className="num summary-col">{numFmt(Math.round(totalAmt / 10000))}</td>
              </tr>
              <tr>
                <td className="row-label">점유율</td>
                {md.map((r, i) => (
                  <td key={i} className="num">
                    {totalAmt > 0 ? (r.sbm_real_amt / totalAmt * 100).toFixed(2) + '%' : ''}
                  </td>
                ))}
                <td className="num summary-col"></td>
                <td className="num summary-col">100%</td>
              </tr>
              <tr>
                <td className="row-label">전월대비</td>
                {md.map((r, i) => {
                  if (i === 0) return <td key={i} className="num">-</td>;
                  const prev = md[i - 1].sbm_real_amt;
                  const pct = prev > 0 ? (r.sbm_real_amt / prev * 100 - 100) : 0;
                  const color = pct > 0 ? '#dc2626' : pct < 0 ? '#2563eb' : '';
                  return (
                    <td key={i} className="num" style={{ color }}>
                      {r.sbm_real_amt > 0 ? pct.toFixed(2) + '%' : ''}
                    </td>
                  );
                })}
                <td className="num summary-col"></td>
                <td className="num summary-col"></td>
              </tr>
              <tr>
                <td className="row-label">전년판매</td>
                {md.map((r, i) => <td key={i} className="num">{numFmt(Math.round(r.pre_amt / 10000))}</td>)}
                <td className="num summary-col">{numFmt(Math.round(avgPre / 10000))}</td>
                <td className="num summary-col">{numFmt(Math.round(totalPre / 10000))}</td>
              </tr>
              <tr>
                <td className="row-label">전년대비</td>
                {md.map((r, i) => {
                  const pct = r.pre_amt > 0 ? (r.sbm_real_amt / r.pre_amt * 100 - 100) : 0;
                  const color = pct > 0 ? '#dc2626' : pct < 0 ? '#2563eb' : '';
                  return (
                    <td key={i} className="num" style={{ color }}>
                      {r.sbm_real_amt > 0 && r.pre_amt > 0 ? pct.toFixed(2) + '%' : ''}
                    </td>
                  );
                })}
                <td className="num summary-col"></td>
                <td className="num summary-col">
                  {totalPre > 0 ? (totalAmt / totalPre * 100 - 100).toFixed(2) + '%' : ''}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="chart-row">
          <div className="chart-box">
            <div className="chart-title">월별 매출 (만원)</div>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartSales} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="salesMan" name="매출(만원)" radius={[4, 4, 0, 0]}>
                  {chartSales.map((r, i) => (
                    <Cell key={i} fill={r.sbm_real_amt > 0 ? '#00c896' : '#e5e7eb'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-box">
            <div className="chart-title">전년 대비 증감율 (%)</div>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartYoy} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip content={<ChartTooltip />} />
                <ReferenceLine y={0} stroke="#999" />
                <Bar dataKey="yoy" name="전년대비(%)" radius={[4, 4, 0, 0]}>
                  {chartYoy.map((e, i) => (
                    <Cell key={i} fill={e.yoy >= 0 ? '#dc2626' : '#2563eb'} />
                  ))}
                  <LabelList dataKey="yoy" position="top"
                    formatter={(v) => v !== 0 ? v.toFixed(1) : ''} style={{ fontSize: 10 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    );
  };


  /* ═══════════════════════════════════════════
     Tab 2: 시간대별 매출
     ═══════════════════════════════════════════ */
  const TM_COLUMNS = [
    { key: 'tm_id',        label: '시간대',   width: 65,  align: 'center',
      format: (v) => v !== null && v !== undefined ? `${String(v).padStart(2,'0')}시` : '' },
    { key: 'real_cnt',     label: '건수',     width: 70,  type: 'num' },
    { key: 'cal_real_amt', label: '실매출',   width: 110, type: 'num' },
    { key: 'sbt_rcb_amt',  label: '결제금액',   width: 110, type: 'num' },
    { key: 'sbt_cash_amt', label: '현금',     width: 100, type: 'num' },
    { key: 'sbt_crt_amt',  label: '카드',     width: 100, type: 'num' },
    { key: 'sbt_vcr_amt',  label: '상품권',   width: 90,  type: 'num' },
    { key: 'sbt_pnt_amt',  label: '간편결제', width: 90,  type: 'num' },
    { key: 'sbt_oln_amt',  label: '온라인',   width: 90,  type: 'num' },
    { key: 'sbt_vst_cnt',  label: '방문수',   width: 70,  type: 'num' },
  ];

  const renderTab2 = () => {
    if (tmData.length === 0) {
      return <div className="grid-empty">시간대별 매출 데이터가 없습니다.</div>;
    }

    const chartTm = tmData
      .filter(r => (Number(r.cal_real_amt) || 0) > 0)
      .map(r => ({
        tm: `${String(r.tm_id).padStart(2, '0')}시`,
        amt: (Number(r.cal_real_amt) || 0) / 10000,
      }));

    return (
      <div className="analysis-tab-content">
        <div className="chart-row">
          <div className="chart-box" style={{ flex: '0 0 45%' }}>
            <div className="chart-title">시간대별 매출 (만원)</div>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={chartTm} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="tm" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="amt" name="매출(만원)" radius={[4, 4, 0, 0]}>
                  {chartTm.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <DataGrid
              menuId={MENU_ID}
              gridId="dw_2"
              columns={TM_COLUMNS}
              data={tmData}
              excelName={`시간대별매출_${yearMonth}`}
              showFooter
            />
          </div>
        </div>
      </div>
    );
  };


  /* ═══════════════════════════════════════════
     Tab 3: 상품분류별 매출
     분류 계층: goods_higher(대) → goods_major(중) → goods_minor(소)
     상단: 파이 그래프 3개 (대분류 / 중분류 / 소분류)
     하단: DataGrid
     ═══════════════════════════════════════════ */
  const GDMR_COLUMNS = [
    { key: 'gdh_nm',       label: '대분류',   width: 100 },
    { key: 'gdmj_nm',      label: '중분류',   width: 100 },
    { key: 'gdmr_nm',      label: '분류 명칭',   width: 100 },
    { key: 'sbg_odr_num',  label: '주문건수', width: 80,  type: 'num' },
    { key: 'cal_real_uc',  label: '실 단가',  width: 90,  type: 'num' },
    { key: 'sbg_real_qty', label: '판매수량', width: 80,  type: 'num' },
    { key: 'cal_real_amt', label: '매출금액', width: 120, type: 'num', highlight: true },
  ];

  const renderTab3 = () => {
    if (gdmrData.length === 0) {
      return <div className="grid-empty">상품분류별 매출 데이터가 없습니다.</div>;
    }

    /* PB compute: cal_real_uc = round(sbg_real_uc - sbg_dst_amt / sbg_real_qty, 0) */
    const gridData = gdmrData.map(r => {
      const realQty = Number(r.sbg_real_qty) || 0;
      const realUc = Number(r.sbg_real_uc) || 0;
      const dstAmt = Number(r.sbg_dst_amt) || 0;
      const calRealUc = realQty > 0 ? Math.round(realUc - dstAmt / realQty) : 0;
      return { ...r, cal_real_uc: calRealUc };
    });

    /* ── 파이 데이터 집계 ── */
    const aggregate = (keyFn) => {
      const map = {};
      gdmrData.forEach(r => {
        const nm = keyFn(r) || '(미분류)';
        map[nm] = (map[nm] || 0) + (Number(r.cal_real_amt) || 0);
      });
      return Object.entries(map)
        .map(([name, value]) => ({ name, value }))
        .filter(d => d.value > 0)
        .sort((a, b) => b.value - a.value);
    };

    const pieHigher = aggregate(r => r.gdh_nm);    // 대분류별
    const pieMajor  = aggregate(r => r.gdmj_nm);   // 중분류별
    const pieMinor  = aggregate(r => r.gdmr_nm);   // 소분류별

    const radarHigher = pieHigher.map(d => ({ ...d, amt: d.value / 10000 }));

    return (
      <div className="analysis-tab-content">
        {/* ── 상단: 대분류(Radar) + 중분류(도넛) + 소분류(가로바) ── */}
        <div className="chart-row" style={{ alignItems: 'stretch' }}>

          {/* 대분류: Radar */}
          <div className="chart-box" style={{ flex: '0 0 30%', minWidth: 0 }}>
            <div className="chart-title">대분류별 매출 균형</div>
            <ResponsiveContainer width="100%" height={380}>
              <RadarChart data={radarHigher} cx="50%" cy="50%" outerRadius="70%">
                <PolarGrid stroke="#e2e8f0" />
                <PolarAngleAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                <PolarRadiusAxis tick={{ fontSize: 9 }} tickFormatter={v => `${v}만`} />
                <Radar dataKey="amt" name="매출(만원)" stroke="#2563eb" fill="#2563eb"
                  fillOpacity={0.25} strokeWidth={2} dot={{ r: 4, fill: '#2563eb' }} />
                <Tooltip formatter={v => numFmt(Math.round(v)) + '만원'} />
              </RadarChart>
            </ResponsiveContainer>
          </div>

          {/* 중분류: 도넛 */}
          <div className="chart-box" style={{ flex: '0 0 30%', minWidth: 0 }}>
            <div className="chart-title">중분류별 매출 비중</div>
            <ResponsiveContainer width="100%" height={380}>
              <PieChart>
                <Pie data={pieMajor} dataKey="value" nameKey="name" cx="50%" cy="50%"
                  innerRadius={50} outerRadius={90} paddingAngle={2}
                  label={renderDonutLabel} labelLine={false} fontSize={10}>
                  {pieMajor.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={v => numFmt(v) + '원'} />
                <Legend wrapperStyle={{ fontSize: 10 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* 소분류: 가로 바 */}
          <div className="chart-box" style={{ flex: '0 0 40%', minWidth: 0 }}>
            <div className="chart-title">소분류별 매출 순위</div>
            <ResponsiveContainer width="100%" height={380}>
              <BarChart
                data={pieMinor.slice(0, 12)}
                layout="vertical"
                margin={{ left: 10, right: 20, top: 5, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 9 }}
                  tickFormatter={v => `${(v / 10000).toFixed(0)}만`} />
                <YAxis type="category" dataKey="name" width={75}
                  tick={{ fontSize: 10 }} interval={0} />
                <Tooltip formatter={v => numFmt(v) + '원'} />
                <Bar dataKey="value" name="매출" radius={[0, 4, 4, 0]}>
                  {pieMinor.slice(0, 12).map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* ── 하단: DataGrid ── */}
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_3"
            columns={GDMR_COLUMNS}
            data={gridData}
            excelName={`상품분류별매출_${yearMonth}`}
            showFooter
          />
        </div>
      </div>
    );
  };


  /* ── 탭 정의 ── */
  const tabs = [
    { label: '월별 판매 내역',      render: renderTab1 },   // PB 탭 이름 (2026-11-13)
    { label: '시간대 분석',   render: renderTab2 },
    { label: '상품 분류 분석', render: renderTab3 },
  ];

  const getTabContent = () => {
    if (!searched) {
      return <div className="grid-empty">조회 버튼을 눌러 데이터를 조회하세요.</div>;
    }
    return tabs[activeTab].render();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      >
        <MonthPicker value={yearMonth} onChange={setYearMonth} label="조회월" />
      </PageToolbar>

      <div className="tab-header">
        {tabs.map((tab, i) => (
          <button key={i}
            type="button" className={`tab-btn ${activeTab === i ? 'active' : ''}`}
            onClick={() => setActiveTab(i)}>
            {tab.label}
          </button>
        ))}
      </div>

      <div className="tab-body" style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {getTabContent()}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnAllGraphRtv;
