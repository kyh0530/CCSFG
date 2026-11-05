import React, { useState, useCallback, useEffect, useRef } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import { apiFetchRaw } from './fetchUtils';
import InfoTip from './InfoTip';

/**
 * DeadStock – 판매부진 상품(Dead Stock) 분석 리포트
 *
 * 구성:
 *   좌측 - C등급 리스트 Top 20 (DataGrid)
 *   우측 상단 - 장기 미판매 순위 Top 20
 *   우측 하단 - 판매 추이 하락 상세 / 소분류별 C등급 비중
 */

const MENU_ID = 'dead_stock';

/* ── C등급 그리드 컬럼 정의 ── */
const COLUMNS = [
  { key: 'rank_no',        label: '순위',            width: 50,  align: 'center' },
  { key: 'menu_nm',        label: '상품명',           width: 160 },
  { key: 'cate_nm',        label: '카테고리',         width: 90,  align: 'center' },
  { key: 'last_sal_dt',    label: '마지막\n판매일',   width: 100, align: 'center' },
  { key: 'no_sale_days',   label: '미판매\n기간(일)', width: 80,  type: 'num' },
  { key: 'abc_grade',      label: 'ABC\n등급',        width: 70,  align: 'center',
    cellStyle: () => ({ color: '#d97706', fontWeight: 600 }) },
  { key: 'no_sale_status', label: '미판매\n경과',     width: 80,  align: 'center',
    cellStyle: (row) => ({
      color: row.no_sale_status === '1년 이상' || row.no_sale_status?.includes('>60') ? '#dc2626' : '#d97706',
      fontWeight: 600,
    }) },
];

/* ── 조회 기간 프리셋 ── */
const PERIOD_OPTIONS = [
  { label: '최근 1개월', value: 1 },
  { label: '최근 3개월 (분기)', value: 3 },
  { label: '최근 6개월', value: 6 },
  { label: '최근 12개월', value: 12 },
];

/* ── 숫자 포맷 ── */
const numFmt = (v) => {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  return isNaN(n) ? v : n.toLocaleString();
};

/* ══════════════════════════════════════
   가로 바 + 경고선 (소분류별 C등급 개수)
   - 임계선: 전체 분류 평균 C등급 개수 (데이터 기반 자동 계산)
   - 색상: 평균 이상=빨강(위험), 평균 70%이상=주황(주의), 미만=초록(양호)
   - 미판매 BarChart와 동일한 HTML div 방식
   ══════════════════════════════════════ */
const CgradeBarChart = ({ data }) => {
  if (!data || data.length === 0)
    return <div style={{ color: '#94a3b8', fontSize: 12, textAlign: 'center', padding: 20 }}>데이터 없음</div>;

  const sorted = [...data].sort((a, b) => (b.cnt || 0) - (a.cnt || 0));
  const maxCnt = Math.max(...sorted.map(d => d.cnt || 0), 1);

  const avg = sorted.reduce((s, d) => s + (d.cnt || 0), 0) / sorted.length;
  const threshold = Math.round(avg);

  const getColor = (cnt) => {
    if (cnt >= threshold) return '#dc2626';
    if (cnt >= Math.round(threshold * 0.7)) return '#f97316';
    return '#22c55e';
  };

  const thresholdPct = (threshold / maxCnt) * 100;

  return (
    <div style={{ padding: '4px 0', position: 'relative' }}>
      {sorted.map((d, i) => {
        const cnt = d.cnt || 0;
        const color = getColor(cnt);
        return (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 11, color: '#64748b', width: 70, textAlign: 'right', flexShrink: 0,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              title={d.cate_nm}>
              {d.cate_nm}
            </span>
            <div style={{ flex: 1, height: 22, background: '#f1f5f9', borderRadius: 4, position: 'relative', overflow: 'hidden' }}>
              <div style={{
                height: '100%',
                width: `${Math.max((cnt / maxCnt) * 100, cnt > 0 ? 3 : 0)}%`,
                background: color,
                borderRadius: 4,
                transition: 'width 0.3s ease',
              }} />
              {/* 평균선 */}
              <div style={{
                position: 'absolute', top: 0, bottom: 0,
                left: `${thresholdPct}%`,
                width: 1, borderLeft: '2px dashed #1e40af',
              }} />
            </div>
            <span style={{
              fontSize: 12, fontWeight: 600, width: 36, textAlign: 'right', flexShrink: 0,
              color: color,
            }}>
              {cnt}개
            </span>
          </div>
        );
      })}

      {/* 범례 */}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 4, flexWrap: 'wrap' }}>
        {[
          { c: '#dc2626', l: `위험(${threshold}+)` },
          { c: '#f97316', l: '주의' },
          { c: '#22c55e', l: '양호' },
        ].map((x, i) => (
          <span key={i} style={{ fontSize: 10, display: 'flex', alignItems: 'center', gap: 3 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: x.c }} />{x.l}
          </span>
        ))}
        <span style={{ fontSize: 10, display: 'flex', alignItems: 'center', gap: 3 }}>
          <span style={{ width: 10, height: 0, borderTop: '2px dashed #1e40af', display: 'inline-block' }} />평균 {threshold}개
        </span>
      </div>
    </div>
  );
};

/* ══════════════════════════════════════
   가로 바 차트 (미판매 기간 구간별 분포)
   ══════════════════════════════════════ */
const BarChart = ({ data, width = 380, height = 190 }) => {
  if (!data || data.length === 0) return <div style={{ color: '#94a3b8', fontSize: 12, textAlign: 'center', padding: 20 }}>데이터 없음</div>;

  const maxCnt = Math.max(...data.map(d => d.cnt), 1);
  const barColors = ['#a5b4fc', '#818cf8', '#6366f1', '#4f46e5', '#4338ca', '#dc2626'];

  return (
    <div style={{ padding: '4px 0' }}>
      {data.map((d, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 11, color: '#64748b', width: 70, textAlign: 'right', flexShrink: 0 }}>
            {d.label}
          </span>
          <div style={{ flex: 1, height: 22, background: '#f1f5f9', borderRadius: 4, position: 'relative', overflow: 'hidden' }}>
            <div style={{
              height: '100%',
              width: `${Math.max((d.cnt / maxCnt) * 100, d.cnt > 0 ? 3 : 0)}%`,
              background: barColors[i] || '#6366f1',
              borderRadius: 4,
              transition: 'width 0.3s ease',
            }} />
          </div>
          <span style={{
            fontSize: 12, fontWeight: 600, width: 36, textAlign: 'right', flexShrink: 0,
            color: i === data.length - 1 && d.cnt > 0 ? '#dc2626' : '#1e293b',
          }}>
            {d.cnt}개
          </span>
        </div>
      ))}
    </div>
  );
};

/* ══════════════════════════════════════
   카드 래퍼
   ══════════════════════════════════════ */
const Card = ({ title, children, style }) => (
  <div style={{
    background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8,
    padding: '14px 16px', ...style,
  }}>
    {title && (
      <div style={{
        fontSize: 13, fontWeight: 700, color: '#1e293b', marginBottom: 10,
        borderBottom: '1px solid #f1f5f9', paddingBottom: 8,
      }}>
        {title}
      </div>
    )}
    {children}
  </div>
);

/* ══════════════════════════════════════
   미판매 순위 테이블
   ══════════════════════════════════════ */
const UnsoldTable = ({ data }) => {
  if (!data || data.length === 0)
    return <div style={{ color: '#94a3b8', fontSize: 12, textAlign: 'center', padding: 20 }}>데이터 없음</div>;

  const ellipsis = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

  return (
    <div style={{ maxHeight: 340, overflow: 'auto' }}>
      <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse', tableLayout: 'fixed' }}>
        <thead>
          <tr style={{ borderBottom: '1px solid #e5e7eb', position: 'sticky', top: 0, background: '#fff' }}>
            <th style={{ padding: '4px 6px', width: '15%', textAlign: 'center', fontWeight: 600 }}>순위</th>
            <th style={{ padding: '4px 6px', width: '55%', textAlign: 'left', fontWeight: 600 }}>상품명</th>
            <th style={{ padding: '4px 6px', width: '30%', textAlign: 'right', fontWeight: 600 }}>미판매 기간</th>
          </tr>
        </thead>
        <tbody>
          {data.map((r, i) => (
            <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
              <td style={{ padding: '5px 6px', textAlign: 'center' }}>
                <span style={{ color: '#6366f1', fontWeight: 600 }}>{r.rank_no}</span>
              </td>
              <td style={{ padding: '5px 6px', ...ellipsis, maxWidth: 0 }} title={r.menu_nm}>
                {r.menu_nm}
              </td>
              <td style={{
                padding: '5px 6px', textAlign: 'right', fontWeight: 600,
                color: r.no_sale_display === '1년 이상' ? '#dc2626' : '#d97706',
              }}>
                {r.no_sale_display}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/* ══════════════════════════════════════
   메인 화면 컴포넌트
   ══════════════════════════════════════ */
const DeadStock = ({ user, onClose }) => {
  const searchCtrlRef = useRef(null);

  // 언마운트 시 진행 중인 요청 취소
  useEffect(() => {
    return () => { searchCtrlRef.current?.abort(); };
  }, []);

  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  /* ── 공통 필터 ── */
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });

  /* ── 화면별 필터 ── */
  const [periodMonths, setPeriodMonths] = useState(3);
  const [gdhId, setGdhId] = useState('');
  const [categories, setCategories] = useState([]);

  /* ── 데이터 state ── */
  const [loading, setLoading] = useState(false);
  const [topData, setTopData] = useState([]);
  const [unsoldData, setUnsoldData] = useState([]);
  const [distData, setDistData] = useState([]);
  const [categoryGrade, setCategoryGrade] = useState([]);

  /* ── 대분류 목록 로드 (매장 선택 시에만) ── */
  useEffect(() => {
    if (!filters.shop_id || filters.shop_id === 'ALL') {
      setCategories([]);
      return;
    }
    const ctrl = new AbortController();
    apiFetchRaw('/api/dead-stock/categories', {
      h_id: filters.h_id,
      s_id: filters.s_id,
      shop_id: filters.shop_id,
    }, { signal: ctrl.signal })
      .then(data => { if (data) setCategories(data); })
      .catch((e) => { if (e.name !== 'AbortError') { /* ignore */ } });
    return () => { ctrl.abort(); };
  }, [filters.h_id, filters.s_id, filters.shop_id]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    // 이전 조회 취소
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    const params = {
      h_id: filters.h_id,
      s_id: filters.s_id,
      b_id: filters.b_id,
      shop_id: filters.shop_id,
      period_months: periodMonths,
      gdh_id: gdhId,
    };
    setLoading(true);

    try {
      const opts = { signal: ctrl.signal };

      const result = await apiFetchRaw('/api/dead-stock/all', params, opts);
      setTopData(result.top20 || []);
      setUnsoldData(result.unsold_top || []);
      setDistData(result.unsold_dist || []);
      setCategoryGrade(result.category_grade || []);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [filters, periodMonths, gdhId]);

  /* ── 버튼 핸들러 ── */
  const onButton = (action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.'); return; }
      doSearch();
    }
    if (action === 'close') onClose?.();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      {/* ── 상단 툴바 ── */}
      <PageToolbar
        user={user}
        filters={filters}
        onFilterChange={setFilters}
        buttons={{ new: false, search: true, delete: false, save: false, close: true }}
        onButton={onButton}
      >
        <div className="toolbar-date">
          <span>조회 기간</span>
          <select
            value={periodMonths}
            onChange={(e) => setPeriodMonths(Number(e.target.value))}
            style={{ height: 28, border: '1px solid #d1d5db', borderRadius: 4, padding: '0 8px', fontSize: 12 }}
          >
            {PERIOD_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        <div className="toolbar-date">
          <span>메뉴</span>
          <select
            value={gdhId}
            onChange={(e) => setGdhId(e.target.value)}
            style={{ height: 28, border: '1px solid #d1d5db', borderRadius: 4, padding: '0 8px', fontSize: 12 }}
          >
            <option value="">전체 메뉴</option>
            {categories.map(c => (
              <option key={c.GDH_ID} value={c.GDH_ID}>{c.GDH_NM}</option>
            ))}
          </select>
        </div>
      </PageToolbar>

      {/* ── 대시보드 본문 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 16px', background: '#f3f4f6' }}>
        {/* 리포트 타이틀 */}
        <div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:3, borderBottom:'1px solid #e5e7eb', marginBottom:6 }}>
          <div>
            <div style={{ fontSize:20, fontWeight:800, letterSpacing:-0.5, color:'#111827' }}>
              📦 판매부진 상품 분석
              <InfoTip text={"**매출 기여도가 낮은 상품**을 식별하여 메뉴 최적화에 활용합니다.\n\n[분석 방법]\n· ABC 분석: 상위 {#4ade80}70%=A{/}, {#fbbf24}20%=B{/}, 나머지 {#f87171}C등급{/}\n· {#f87171}C등급{/} 상품 중 매출 하위 **Top 20** 추출\n· 장기 미판매 상품 별도 표시\n\n[활용]\n· {#f87171}C등급 상품{/} → 메뉴 폐기 또는 가격 조정 검토\n· {#fbbf24}장기 미판매{/} → 재고 처분, 메뉴판 제거\n· 소분류별 C등급 비중 → {#60a5fa}카테고리 리밸런싱{/}"} />
              <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>Dead Stock Analysis</span>
            </div>
          </div>
        </div>

        {/* ── KPI 카드 ── */}
        {(topData.length > 0 || unsoldData.length > 0) && (() => {
          const cCount = topData.length;
          const unsoldCount = unsoldData.length;
          const maxNoDays = unsoldData.length > 0 ? Math.max(...unsoldData.map(r => r.no_sale_days || 0)) : 0;
          const avgNoDays = unsoldData.length > 0 ? Math.round(unsoldData.reduce((s, r) => s + (r.no_sale_days || 0), 0) / unsoldData.length) : 0;
          const cCatCount = categoryGrade.filter(c => c.c_count > 0).length;
          const totalCatCount = categoryGrade.length;
          return (
            <div style={{ display:'grid', gridTemplateColumns:'repeat(5, 1fr)', gap:10, marginBottom:8 }}>
              {[
                { label:'C등급 상품 수', value:`${cCount}개`, color:'#dc2626',
                  sub:'매출 하위 부진 상품',
                  tooltip:'[C등급 상품]\nABC 분석 기준 누적 매출 비중 {#f87171}95~100%{/} 구간의 부진 상품 수\n상위 **20개**만 표시됩니다.' },
                { label:'장기 미판매 상품', value:`${unsoldCount}개`, color:'#f59e0b',
                  sub:'조회 기간 내 판매 없음',
                  tooltip:'[장기 미판매]\n조회 기간 동안 **판매 실적이 전혀 없는** 상품 수\n재고 처분 또는 메뉴판 제거를 검토하세요.' },
                { label:'최장 미판매 기간', value:`${maxNoDays}일`, color:'#ef4444',
                  sub: unsoldData.length > 0 ? unsoldData[0].menu_nm || '' : '',
                  tooltip:'[최장 미판매]\n가장 오랫동안 판매되지 않은 상품의 **미판매 일수**\n해당 상품명을 함께 표시합니다.' },
                { label:'평균 미판매 기간', value:`${avgNoDays}일`, color:'#8b5cf6',
                  sub:`미판매 ${unsoldCount}개 상품 평균`,
                  tooltip:'[평균 미판매 기간]\n미판매 상품들의 **평균 미판매 일수**\n전반적인 재고 정체 수준을 파악합니다.' },
                { label:'C등급 카테고리', value:`${cCatCount}/${totalCatCount}`, color:'#0ea5e9',
                  sub:'C등급 포함 카테고리 수',
                  tooltip:'[C등급 카테고리]\n전체 카테고리 중 **C등급 상품이 1개 이상** 포함된 카테고리 수\n{#f87171}비율이 높을수록{/} 전반적 메뉴 리밸런싱 필요' },
              ].map((k, i) => (
                <div key={i} style={{ background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12, padding:'13px 12px 11px', boxShadow:'0 1px 3px rgba(0,0,0,.05)', position:'relative', overflow:'visible' }}>
                  <div style={{ position:'absolute', top:0, left:0, right:0, height:3, borderRadius:'12px 12px 0 0', background:k.color }} />
                  <div style={{ fontSize:10, color:'#9ca3af', fontWeight:500, marginBottom:3, display:'flex', alignItems:'center' }}>
                    {k.label}
                    <InfoTip text={k.tooltip} />
                  </div>
                  <div style={{ fontFamily:"'DM Sans','Noto Sans KR',sans-serif", fontSize:20, fontWeight:700, letterSpacing:-0.5, lineHeight:1 }}>{k.value}</div>
                  <div style={{ fontSize:10, marginTop:3, fontWeight:500, color:'#4b5563' }}>{k.sub}</div>
                </div>
              ))}
            </div>
          );
        })()}

        <div style={{ display: 'grid', gridTemplateColumns: '60fr 40fr', gridTemplateRows: 'auto auto', gap: 12 }}>

          {/* ═══ 좌측: C등급 + 미판매 순위 (2행 차지) ═══ */}
          <div style={{ gridRow: '1 / 3', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* C등급 리스트 Top 20 */}
            <Card
              title={<>[C등급 리스트] 매출 하위 상품 Top 20 <InfoTip text={"**ABC 분석** 기반 {#f87171}C등급{/}(매출 기여 하위 **10%**) 상품 중\n매출금액이 가장 낮은 **20개** 상품입니다.\n\n[조건]\n· 상품단가 **1원 이상**만 대상\n· 매출수량·매출금액·구성비 확인 가능\n· 우클릭 → {#60a5fa}엑셀 다운로드{/}"} /></>}
              style={{ display: 'flex', flexDirection: 'column' }}
            >
              <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 8 }}>
                ※ 상품단가 1원 이상 · 최근 {periodMonths}개월 기준 ABC 분석 · C등급만 표시
              </div>
              <div style={{ height: 310, overflow: 'hidden' }}>
                <DataGrid
                  menuId={MENU_ID}
                  gridId="dw_c_grade"
                  columns={COLUMNS}
                  data={topData}
                  emptyMessage="조회 버튼을 눌러 데이터를 조회하세요."
                  excelName="C등급상품_Top20"
                />
              </div>
            </Card>

            {/* 장기 미판매 순위 Top 20 */}
            <Card title={<>[장기 미판매 순위] Top 20 <InfoTip text={"조회기간 내 판매 실적이 {#f87171}0건{/}인 상품 중\n미판매 일수가 긴 순서대로 **20개** 표시합니다.\n\n[조치 기준]\n· {#fbbf24}장기 미판매 상품{/} → 재고 처분 또는 메뉴판 제거 검토\n· 미판매 기간이 길수록 {#f87171}보관 비용 증가{/}"} /></>}>
              <UnsoldTable data={unsoldData} />
            </Card>
          </div>

          {/* ═══ 우측 상단: 소분류별 C등급 비중 (가로바+경고선) ═══ */}
          <Card title={<>[소분류별 C등급 분포] <InfoTip text={"소분류(카테고리)별 {#f87171}C등급{/} 상품 개수를 가로바 차트로 표시합니다.\n\n[차트 해석]\n· {#60a5fa}파란 점선{/} = 전체 평균 C등급 개수\n· {#f87171}빨강{/} = 평균 이상 (위험) → 메뉴 구성 재검토\n· {#fbbf24}주황{/} = 평균 70% 이상 (주의)\n· {#4ade80}초록{/} = 평균 미만 (양호)\n\n[활용]\n· 평균 이상 소분류 → {#60a5fa}카테고리 리밸런싱{/} 검토"} /></>}>
            <CgradeBarChart data={categoryGrade} />
          </Card>

          {/* ═══ 우측 하단: 미판매 기간 구간별 분포 ═══ */}
          <Card title={<>[미판매 기간 구간별 분포] <InfoTip text={"미판매 상품을 기간 구간별로 분류한 분포입니다.\n\n[구간별 조치 기준]\n· **30일 이내** → {#4ade80}일시적 미판매{/} (관찰)\n· **30~60일** → {#fbbf24}주의 대상{/}\n· **60~90일** → {#f87171}메뉴 폐기 검토{/}\n· **90일 이상** → {#f87171}즉시 조치 권장{/}"} /></>}>
            <BarChart data={distData} />
          </Card>

        </div>
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default DeadStock;
