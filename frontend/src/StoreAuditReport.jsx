import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell,
} from 'recharts';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import InfoTip from './InfoTip';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { numFmt, fmtPct } from './formatUtils';
import './page-common.css';

/**
 * StoreAuditReport – 매장 점검(Store Audit) 분석 리포트
 * 메뉴 ID: m_store_audit_report
 *
 * 구성: KPI 4종 + 매장별 합격률 차트 + 카테고리별 히트맵 + 매장 상세 그리드 + 불합격 TOP 그리드
 * API: /api/audit/report/summary, by-shop, by-category, fail-ranking (병렬 호출)
 */

const MENU_ID = 'm_store_audit_report';

/* ── 점검유형 라디오 ── */
const SA_ST_OPTIONS = [
  { value: 'D', label: '일일점검' },
  { value: 'W', label: '주간점검' },
  { value: 'M', label: '월간점검' },
];

/* ── 매장별 그리드 컬럼 ── */
const SHOP_COLUMNS = [
  { key: 'SHOP_NM',       label: '매장명',       width: 140 },
  { key: 'total_cnt',     label: '총 항목',      width: 80,  type: 'num' },
  { key: 'pass_cnt',      label: '합격',         width: 70,  type: 'num' },
  { key: 'fail_cnt',      label: '불합격',       width: 70,  type: 'num' },
  { key: 'no_resp_cnt',   label: '미응답',       width: 70,  type: 'num' },
  { key: 'pass_rate',     label: '합격률(%)',    width: 100, type: 'num', noSum: true,
    format: v => v != null ? fmtPct(v) : '-' },
  { key: 'last_audit_dt', label: '최근 점검일',  width: 110,
    format: v => v ? String(v).substring(0, 10) : '-' },
  { key: 'last_auditor',  label: '점검자',       width: 100 },
];

/* ── 불합격 TOP 그리드 컬럼 ── */
const FAIL_COLUMNS = [
  { key: 'category',      label: '대분류',       width: 120 },
  { key: 'sub_category',  label: '소분류',       width: 120 },
  { key: 'item_nm',       label: '점검항목',     width: 280 },
  { key: 'total_cnt',     label: '점검수',       width: 80,  type: 'num' },
  { key: 'pass_cnt',      label: '합격',         width: 70,  type: 'num' },
  { key: 'fail_cnt',      label: '불합격',       width: 70,  type: 'num' },
  { key: 'no_resp_cnt',   label: '미응답',       width: 70,  type: 'num' },
  { key: 'fail_rate',     label: '불합격률(%)',  width: 110, type: 'num', noSum: true,
    format: v => v != null ? fmtPct(v) : '-' },
];

/* ── 매장 상세 모달 그리드 컬럼 ── */
const DETAIL_COLUMNS = [
  { key: 'category',      label: '대분류',       width: 120 },
  { key: 'sub_category',  label: '소분류',       width: 120 },
  { key: 'item_nm',       label: '점검항목',     width: 260 },
  { key: 'total_cnt',     label: '점검수',       width: 70,  type: 'num' },
  { key: 'pass_cnt',      label: '합격',         width: 60,  type: 'num' },
  { key: 'fail_cnt',      label: '불합격',       width: 70,  type: 'num' },
  { key: 'no_resp_cnt',   label: '미응답',       width: 70,  type: 'num' },
  { key: 'fail_rate',     label: '불합격률(%)',  width: 100, type: 'num', noSum: true,
    format: v => v != null ? fmtPct(v) : '-' },
];

/* ── 차트 색상 ── */
const getBarColor = (rate) => {
  if (rate >= 90) return '#10b981';
  if (rate >= 75) return '#2563eb';
  if (rate >= 60) return '#f59e0b';
  return '#ef4444';
};
const HEAT_COLORS = {
  high:   { bg: '#dcfce7', color: '#166534' },
  mid:    { bg: '#fef9c3', color: '#854d0e' },
  low:    { bg: '#fee2e2', color: '#991b1b' },
  none:   { bg: '#f3f4f6', color: '#9ca3af' },
};
const getHeatStyle = (rate) => {
  if (rate == null) return HEAT_COLORS.none;
  if (rate >= 85) return HEAT_COLORS.high;
  if (rate >= 70) return HEAT_COLORS.mid;
  return HEAT_COLORS.low;
};

/* ── 색상 상수 ── */
const C = {
  pos: '#059669', neg: '#dc2626', warn: '#d97706',
  accent: '#1d4ed8', purple: '#8b5cf6',
  t1: '#111827', t2: '#4b5563', t3: '#9ca3af',
};

/* ── KPI 카드 컴포넌트 ── */
const KpiCard = ({ label, value, sub, color, barColor, tip }) => (
  <div style={{
    background: '#fff', borderRadius: 12, padding: '14px 12px 12px',
    boxShadow: '0 1px 3px rgba(0,0,0,.05)', position: 'relative', overflow: 'visible',
    border: '1px solid rgba(0,0,0,.04)',
  }}>
    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, background: barColor }} />
    <div style={{ fontSize: 10, color: C.t3, fontWeight: 500, marginBottom: 3, display: 'flex', alignItems: 'center' }}>
      {label}{tip && <InfoTip text={tip} />}
    </div>
    <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-.5px', lineHeight: 1, color: color || C.t1 }}>
      {value}
    </div>
    {sub && <div style={{ fontSize: 10, marginTop: 3, fontWeight: 500, color: C.t2 }}>{sub}</div>}
  </div>
);

/* ── 히트맵 테이블 컴포넌트 ── */
const HeatmapTable = ({ data }) => {
  if (!data || data.length === 0) return <div style={styles.emptyChart}>데이터가 없습니다.</div>;

  // 카테고리, 주차 목록 추출
  const categories = [...new Set(data.map(d => d.SAMJ_NM))];
  const weeks = [...new Set(data.map(d => d.week_label))].sort();

  // 빠른 조회용 맵
  const rateMap = {};
  data.forEach(d => { rateMap[`${d.SAMJ_NM}||${d.week_label}`] = d.pass_rate; });

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={styles.heatTable}>
        <thead>
          <tr>
            <th style={styles.heatTh}>카테고리</th>
            {weeks.map(w => <th key={w} style={{ ...styles.heatTh, textAlign: 'center' }}>{w}</th>)}
          </tr>
        </thead>
        <tbody>
          {categories.map(cat => (
            <tr key={cat}>
              <td style={{ ...styles.heatTd, fontWeight: 600 }}>{cat}</td>
              {weeks.map(w => {
                const rate = rateMap[`${cat}||${w}`];
                const hs = getHeatStyle(rate);
                return (
                  <td key={w} style={{ ...styles.heatTd, textAlign: 'center' }}>
                    <span style={{
                      display: 'inline-block', padding: '3px 10px', borderRadius: 6,
                      background: hs.bg, color: hs.color, fontWeight: 700, fontSize: 12,
                    }}>
                      {rate != null ? `${rate}%` : '-'}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/* ══════════════════════════════════════════════════════
   메인 컴포넌트
══════════════════════════════════════════════════════ */
const StoreAuditReport = ({ user, onClose }) => {
  /* ── 필터 상태 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getDefaultDates());
  const [saSt, setSaSt] = useState('D');

  /* ── 데이터 상태 ── */
  const [summary, setSummary] = useState(null);
  const [shopData, setShopData] = useState([]);
  const [categoryData, setCategoryData] = useState([]);
  const [failData, setFailData] = useState([]);
  const [noRespShopData, setNoRespShopData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* ── 매장 상세 모달 ── */
  const [detailModal, setDetailModal] = useState({ show: false, shopNm: '', data: [], loading: false });

  /* ── 병렬 호출 AbortController ── */
  const searchCtrlRef = useRef(null);
  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id;
    if (!h_id) { alert('본사 정보가 없습니다.'); return; }
    if (!filters.s_id) { alert('브랜드를 선택하세요.'); return; }

    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };

    const params = {
      h_id, s_id: filters.s_id,
      shop_id: filters.shop_id || 'ALL',
      sa_st: saSt,
      fm_dt: dates.fromDate, to_dt: dates.toDate,
    };

    setLoading(true);
    try {
      const [sumRes, shopRes, catRes, failRes, noRespRes] = await Promise.all([
        apiFetchRaw('/api/audit/report/summary', params, opts),
        apiFetchRaw('/api/audit/report/by-shop', params, opts),
        apiFetchRaw('/api/audit/report/by-category', params, opts),
        apiFetchRaw('/api/audit/report/fail-ranking', { ...params, top_n: 10 }, opts),
        apiFetchRaw('/api/audit/report/no-resp-shops', params, opts),
      ]);
      setSummary(sumRes || {});

      // 매장별: 미응답 계산 + 합격률 = pass / total
      const shops = (Array.isArray(shopRes) ? shopRes : []).map(r => ({
        ...r,
        no_resp_cnt: (r.total_cnt || 0) - (r.pass_cnt || 0) - (r.fail_cnt || 0),
        pass_rate: r.total_cnt > 0 ? Math.round((r.pass_cnt || 0) / r.total_cnt * 1000) / 10 : 0,
      }));
      setShopData(shops);

      setCategoryData(Array.isArray(catRes) ? catRes : []);

      // 불합격 TOP: 미응답 계산 + 불합격률 = fail / total
      const fails = (Array.isArray(failRes) ? failRes : []).map(r => ({
        ...r,
        no_resp_cnt: (r.total_cnt || 0) - (r.pass_cnt || 0) - (r.fail_cnt || 0),
        fail_rate: r.total_cnt > 0 ? Math.round((r.fail_cnt || 0) / r.total_cnt * 1000) / 10 : 0,
      }));
      setFailData(fails);

      // 미점검/미응답 매장: no_resp_cnt + no_resp_rate 계산
      const nrShops = (Array.isArray(noRespRes) ? noRespRes : []).map(r => {
        const noResp = (r.total_cnt || 0) - (r.pass_cnt || 0) - (r.fail_cnt || 0);
        return {
          ...r,
          no_resp_cnt: r.total_cnt === 0 ? 0 : noResp,
          no_check: r.total_cnt === 0,  // 점검 기록 자체가 없는 매장
        };
      });
      setNoRespShopData(nrShops);

      setSearched(true);
    } catch (e) {
      if (e.name !== 'AbortError') alert('조회 오류: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, saSt, user]);

  const onButton = (action) => {
    if (action === 'search') doSearch();
    else if (action === 'close') onClose?.();
  };

  /* ── 매장 행 클릭 → 항목별 상세 모달 ── */
  const detailCtrlRef = useRef(null);
  const handleShopClick = useCallback(async (row) => {
    if (!row?.SHOP_ID) return;
    detailCtrlRef.current?.abort();
    const ctrl = new AbortController();
    detailCtrlRef.current = ctrl;

    setDetailModal({ show: true, shopNm: row.SHOP_NM || row.SHOP_ID, data: [], loading: true });
    try {
      const h_id = filters.h_id || user?.h_id;
      const res = await apiFetchRaw('/api/audit/report/fail-ranking', {
        h_id, s_id: filters.s_id, shop_id: row.SHOP_ID,
        sa_st: saSt, fm_dt: dates.fromDate, to_dt: dates.toDate,
        top_n: 999, include_all: true,
      }, { signal: ctrl.signal });
      const items = (Array.isArray(res) ? res : []).map(r => ({
        ...r,
        no_resp_cnt: (r.total_cnt || 0) - (r.pass_cnt || 0) - (r.fail_cnt || 0),
        fail_rate: r.total_cnt > 0 ? Math.round((r.fail_cnt || 0) / r.total_cnt * 1000) / 10 : 0,
      }));
      setDetailModal(prev => ({ ...prev, data: items, loading: false }));
    } catch (e) {
      if (e.name !== 'AbortError') {
        setDetailModal(prev => ({ ...prev, loading: false }));
      }
    }
  }, [filters, saSt, dates, user]);

  /* ── 차트 데이터 (상위 10개 매장) ── */
  const chartData = shopData.slice(0, 10).map(d => ({
    name: d.SHOP_NM || d.SHOP_ID,
    pass_rate: d.pass_rate || 0,
  }));

  /* ── KPI 델타 ── */
  const rateDelta = summary
    ? (summary.pass_rate - summary.prev_pass_rate).toFixed(1)
    : 0;
  const rateUp = Number(rateDelta) >= 0;

  /* ── 합격률 조건부 행 스타일 ── */
  const shopRowClassName = (row) => {
    if (row.pass_rate != null && row.pass_rate < 60) return 'row-danger';
    return '';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 툴바 ── */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      >
        <DateRangePicker
          fromDate={dates.fromDate} toDate={dates.toDate}
          onChange={setDates} label="기간"
        />
        <div className="toolbar-radio-group">
          <span className="filter-label" style={{ fontWeight: 700, color: '#111827' }}>점검유형</span>
          {SA_ST_OPTIONS.map(o => (
            <label key={o.value} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
              <input type="radio" name="sa_st" value={o.value}
                checked={saSt === o.value}
                onChange={() => setSaSt(o.value)}
              />
              <span style={{ fontSize: 13 }}>{o.label}</span>
            </label>
          ))}
        </div>
      </PageToolbar>

      {/* ── 본문 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '16px 20px 20px' }}>
        {/* 리포트 타이틀 */}
        <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: -0.5, color: '#111827', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
          매장 점검 분석 리포트
          <InfoTip text={`[매장 점검 분석 리포트]\n선택한 기간·점검유형에 따른 **매장 점검(Store Audit) 종합 분석**\n\n[구성]\n**KPI 4종** — 전체 합격률, 점검 완료율, 불합격 건수, 취약 항목\n**매장별 합격률 차트** — 상위 10개 매장 순위\n**카테고리별 히트맵** — 주차별 합격률 추이\n**상세 그리드** — 매장별 현황 + 불합격 TOP 10\n\n[점검유형]\n**일일점검(D)** 매일 수행하는 기본 위생·안전 점검\n**주간점검(W)** 주 1회 심화 점검\n**월간점검(M)** 월 1회 종합 점검\n\n[색상 기준]\n{#4ade80}85% 이상{/} 우수 · {#fbbf24}70~84%{/} 양호 · {#f87171}70% 미만{/} 주의`} />
        </div>

        {/* ── KPI 카드 4종 ── */}
        <div style={styles.kpiRow}>
          <KpiCard
            label="전체 합격률"
            value={summary ? `${summary.pass_rate}%` : '-'}
            sub={summary ? `${rateUp ? '▲' : '▼'} ${Math.abs(rateDelta)}%p 전월대비` : ''}
            color={summary ? (summary.pass_rate >= 85 ? C.pos : summary.pass_rate >= 60 ? C.warn : C.neg) : C.t1}
            barColor={C.accent}
            tip={`[전체 합격률]\n**합격 건수 ÷ 전체 점검 건수 × 100**\n전월 동기간 대비 증감을 함께 표시합니다.\n{#4ade80}85% 이상{/} 양호 / {#f87171}60% 미만{/} 주의 필요`}
          />
          <KpiCard
            label="점검 완료 매장"
            value={summary ? `${summary.done_shops} / ${summary.total_shops}` : '-'}
            sub={summary && summary.total_shops - summary.done_shops > 0
              ? `미완료 ${summary.total_shops - summary.done_shops}개 매장` : '전 매장 완료'}
            barColor={C.pos}
            tip={`[점검 완료 매장]\n조회 기간 내 **1건 이상 점검 기록이 있는 매장 수**\n전체 운영 매장 대비 완료율을 확인합니다.`}
          />
          <KpiCard
            label="점검 응답 현황"
            value={summary ? `${numFmt(summary.pass_cnt)} / ${numFmt(summary.fail_cnt)} / ${numFmt(summary.total_checked - summary.pass_cnt - summary.fail_cnt)}` : '-'}
            sub={summary ? `합격 / 불합격 / 미응답 (총 ${numFmt(summary.total_checked)}건)` : ''}
            color={summary && summary.fail_cnt > 0 ? C.neg : C.t1}
            barColor={C.neg}
            tip={`[점검 응답 현황]\n**합격(Y) / 불합격(N) / 미응답** 건수\n미응답은 점검항목 중 체크하지 않은 항목입니다.\n총 건수 = 전체 질문수 × 점검 횟수`}
          />
          <KpiCard
            label="가장 취약 항목"
            value={summary ? summary.worst_item : '-'}
            sub={summary && summary.worst_fail_rate ? `불합격률 ${summary.worst_fail_rate}%` : ''}
            color={C.neg}
            barColor={C.warn}
            tip={`[가장 취약 항목]\n조회 기간 내 **불합격률이 가장 높은 점검항목**\n해당 항목에 대한 집중 관리가 필요합니다.`}
          />
        </div>

        {/* ── 차트 영역 (2열) ── */}
        <div style={styles.chartRow}>
          {/* 매장별 합격률 바 차트 */}
          <div style={styles.chartBox}>
            <div style={styles.chartTitle}>
              매장별 합격률 순위 (TOP 10)
              <InfoTip text={`[매장별 합격률]\n매장별 **합격 건수 ÷ 전체 점검 건수 × 100**\n{#10b981}90% 이상{/} 우수 / {#2563eb}75~89%{/} 양호\n{#f59e0b}60~74%{/} 주의 / {#ef4444}60% 미만{/} 경고`} />
            </div>
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => [`${v}%`, '합격률']} />
                  <Bar dataKey="pass_rate" radius={[4, 4, 0, 0]} maxBarSize={40}>
                    {chartData.map((d, i) => (
                      <Cell key={i} fill={getBarColor(d.pass_rate)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div style={styles.emptyChart}>
                {searched ? '데이터가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
              </div>
            )}
          </div>

          {/* 카테고리별 히트맵 */}
          <div style={styles.chartBox}>
            <div style={styles.chartTitle}>
              카테고리별 합격률 추이 (주간)
              <InfoTip text={`[카테고리별 추이]\n대분류(MAJOR) 기준 **주차별 합격률**을 히트맵으로 표시\n{#4ade80}85% 이상{/} 녹색 / {#fbbf24}70~84%{/} 노란색 / {#f87171}70% 미만{/} 빨간색`} />
            </div>
            {categoryData.length > 0 ? (
              <HeatmapTable data={categoryData} />
            ) : (
              <div style={styles.emptyChart}>
                {searched ? '데이터가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
              </div>
            )}
          </div>
        </div>

        {/* ── 매장별 상세 + 미응답 매장 (2열) ── */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 8, alignItems: 'start' }}>
          <div>
            <div style={styles.gridTitle}>
              매장별 점검 상세 현황
              <InfoTip text={`[매장별 상세]\n각 매장의 **합격/불합격 건수, 합격률, 최근 점검일, 점검자** 표시\n행 클릭 시 해당 매장의 상세 점검 내역을 확인할 수 있습니다.`} />
            </div>
            <div style={{ height: 268, overflow: 'hidden' }}>
              <DataGrid
                menuId={MENU_ID}
                gridId="dw_shop"
                columns={SHOP_COLUMNS}
                data={shopData}
                excelName="매장별점검현황"
                showFooter
                rowClassName={shopRowClassName}
                onRowClick={handleShopClick}
                emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
              />
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={styles.gridTitle}>
              미응답 매장 리스트
              <InfoTip text={`[미응답 매장]\n**미점검** — 조회 기간 내 점검 기록이 없는 매장\n**미응답** — 점검은 했지만 응답하지 않은 항목이 있는 매장`} />
              <span style={{ marginLeft: 'auto', fontSize: 12, color: C.t3, fontWeight: 400 }}>
                {noRespShopData.length > 0 ? `${noRespShopData.length}건` : ''}
              </span>
            </div>
            <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden', flex: 1, display: 'flex', flexDirection: 'column' }}>
              {noRespShopData.length > 0 ? (<>
                <div style={{ maxHeight: 235, overflow: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th style={styles.nrTh}>매장명</th>
                        <th style={{ ...styles.nrTh, textAlign: 'center', width: 55 }}>상태</th>
                        <th style={{ ...styles.nrTh, textAlign: 'right', width: 65 }}>미점검일</th>
                        <th style={{ ...styles.nrTh, textAlign: 'right', width: 60 }}>미응답</th>
                        <th style={{ ...styles.nrTh, textAlign: 'right', width: 60 }}>총항목</th>
                      </tr>
                    </thead>
                    <tbody>
                      {noRespShopData.map((s, i) => (
                        <tr key={i}>
                          <td style={styles.nrTd}>{s.SHOP_NM}</td>
                          <td style={{ ...styles.nrTd, textAlign: 'center' }}>
                            {s.no_check
                              ? <span style={{ color: C.neg, fontWeight: 700, fontSize: 11 }}>미점검</span>
                              : <span style={{ color: C.warn, fontWeight: 600, fontSize: 11 }}>미응답</span>
                            }
                          </td>
                          <td style={{ ...styles.nrTd, textAlign: 'right', fontWeight: 700,
                            color: s.no_check ? C.neg : C.warn }}>
                            {s.no_resp_days}일
                          </td>
                          <td style={{ ...styles.nrTd, textAlign: 'right', fontWeight: 600,
                            color: s.no_check ? C.neg : C.warn }}>
                            {s.no_check ? '-' : numFmt(s.no_resp_cnt)}
                          </td>
                          <td style={{ ...styles.nrTd, textAlign: 'right' }}>
                            {s.no_check ? '-' : numFmt(s.total_cnt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* footer */}
                <div style={styles.nrFooter}>
                  <span>미점검 <b style={{ color: C.neg }}>{noRespShopData.filter(s => s.no_check).length}</b></span>
                  <span style={{ color: '#d1d5db' }}>|</span>
                  <span>미응답 <b style={{ color: C.warn }}>{noRespShopData.filter(s => !s.no_check).length}</b></span>
                  <span style={{ marginLeft: 'auto', fontWeight: 700 }}>합계 {noRespShopData.length}건</span>
                </div>
              </>) : (
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: 13 }}>
                  {searched ? '미응답 매장이 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── 불합격 TOP 그리드 ── */}
        <div style={{ ...styles.gridSection, marginTop: 20 }}>
          <div style={styles.gridTitle}>
            불합격률 높은 항목 TOP 10
            <InfoTip text={`[불합격 TOP]\n**불합격률이 가장 높은 점검항목** 상위 10개\n대분류 > 소분류 > 항목명과 함께 불합격 건수/비율을 표시합니다.\n집중 개선이 필요한 항목을 빠르게 파악할 수 있습니다.`} />
          </div>
          <DataGrid
            menuId={MENU_ID}
            gridId="dw_fail"
            columns={FAIL_COLUMNS}
            data={failData}
            excelName="불합격항목TOP"
            emptyMessage={searched ? '불합격 항목이 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          />
        </div>
      </div>

      {/* ── 매장 상세 모달 ── */}
      {detailModal.show && (
        <div style={styles.modalOverlay} onClick={() => setDetailModal({ show: false, shopNm: '', data: [], loading: false })}>
          <div style={styles.modalBox} onClick={e => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <span style={{ fontSize: 15, fontWeight: 700 }}>{detailModal.shopNm} — 항목별 점검 상세</span>
              <button type="button" onClick={() => setDetailModal({ show: false, shopNm: '', data: [], loading: false })}
                style={styles.modalClose}>✕</button>
            </div>
            <div style={styles.modalBody}>
              {detailModal.loading ? (
                <div style={{ textAlign: 'center', padding: 40, color: '#9ca3af' }}>조회 중...</div>
              ) : detailModal.data.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 40, color: '#9ca3af' }}>점검 데이터가 없습니다.</div>
              ) : (
                <DataGrid
                  columns={DETAIL_COLUMNS}
                  data={detailModal.data}
                  excelName={`${detailModal.shopNm}_점검상세`}
                  showFooter
                />
              )}
            </div>
          </div>
        </div>
      )}

      <LoadingOverlay show={loading} />
    </div>
  );
};

/* ── 스타일 ── */
const styles = {
  kpiRow: {
    display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12,
    marginBottom: 20,
  },
  chartRow: {
    display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20,
  },
  chartBox: {
    border: '1px solid #e5e7eb', borderRadius: 10, padding: 16, background: '#fff',
  },
  chartTitle: {
    fontSize: 14, fontWeight: 700, marginBottom: 12, color: '#111827',
    display: 'flex', alignItems: 'center', gap: 6,
  },
  emptyChart: {
    height: 180, display: 'flex', alignItems: 'center', justifyContent: 'center',
    color: '#9ca3af', fontSize: 13, background: '#f9fafb', borderRadius: 8,
  },
  gridSection: { marginBottom: 8 },
  gridTitle: {
    fontSize: 14, fontWeight: 700, marginBottom: 10, color: '#111827',
    display: 'flex', alignItems: 'center', gap: 6,
  },
  modalOverlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,.45)', zIndex: 9000,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  modalBox: {
    background: '#fff', borderRadius: 12, width: '90%', maxWidth: 960,
    maxHeight: '80vh', display: 'flex', flexDirection: 'column',
    boxShadow: '0 8px 30px rgba(0,0,0,.18)',
  },
  modalHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '14px 20px', borderBottom: '1px solid #e5e7eb', flexShrink: 0,
  },
  modalClose: {
    background: 'none', border: 'none', fontSize: 18, cursor: 'pointer',
    color: '#6b7280', padding: '4px 8px',
  },
  modalBody: {
    flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 16px',
  },
  nrTh: {
    textAlign: 'left', padding: '6px 8px', background: '#f9fafb',
    fontWeight: 700, fontSize: 11, color: '#6b7280',
    borderBottom: '1px solid #e5e7eb', position: 'sticky', top: 0,
    height: 32, boxSizing: 'border-box',
  },
  nrTd: {
    padding: '4px 8px', borderBottom: '1px solid #f3f4f6', fontSize: 12,
    height: 29, boxSizing: 'border-box',
  },
  nrFooter: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '6px 10px', fontSize: 12, color: '#4b5563',
    borderTop: '1px solid #e5e7eb', background: '#f9fafb', flexShrink: 0,
  },
  heatTable: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
  heatTh: {
    textAlign: 'left', padding: '8px 10px', background: '#f9fafb',
    fontWeight: 700, fontSize: 11, color: '#6b7280', borderBottom: '1px solid #e5e7eb',
  },
  heatTd: {
    padding: '6px 10px', borderBottom: '1px solid #f3f4f6',
  },
};

export default StoreAuditReport;
