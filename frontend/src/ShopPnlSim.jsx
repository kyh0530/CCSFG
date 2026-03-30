/**
 * 매장 손익 시뮬레이터 (ShopPnlSim)
 * 모듈: m_shop_mgmt  |  메뉴 ID: SHOP_PNL_SIM
 *
 * 목표 영업이익 + 이익률 → 필요매출 역산 → 실제 POS 매출과 비교
 * 비용 기준: BIZ_COST_MST (본사설정 우선, 없으면 ALL/ALL 표준마스터)
 */
import { useState, useCallback, useMemo, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import InfoTip from './InfoTip';
import MonthPicker from './MonthPicker';
import AlertDialog from './AlertDialog';
import { useAbort } from './fetchUtils';
import { numFmt, fmtPct } from './formatUtils';
import './ShopPnlSim.css';

const MENU_ID = 'SHOP_PNL_SIM';

/* ── 비용 항목 메타 ── */
const COST_CATS = [
  { id: 'material', key: 'material_rate', name: '원재료비',     desc: '본사공급+현지구매', icon: '🥩', color: '#f59e0b' },
  { id: 'labor',    key: 'labor_rate',    name: '인건비',       desc: '정직원+알바',      icon: '👥', color: '#3b82f6' },
  { id: 'rent',     key: 'rent_rate',     name: '임차료',       desc: '월 임대료',        icon: '🏠', color: '#6366f1' },
  { id: 'utility',  key: 'utility_rate',  name: '수도광열비',   desc: '전기/수도/가스',   icon: '💡', color: '#10b981' },
  { id: 'tax',      key: 'tax_rate',      name: '세금/공과금',  desc: '부가세,4대보험 등',icon: '📋', color: '#ec4899' },
  { id: 'etc',      key: 'etc_rate',      name: '기타 판관비',  desc: '관리비,소모품,배달수수료,수도광열비', icon: '📦', color: '#8b5cf6' },
  { id: 'royalty',  key: 'royalty_rate',   name: '로열티/분담금',desc: '매출×요율',        icon: '🏷️', color: '#f472b6' },
];

/* ── 헬퍼 ── */
function fmtMan(n) {
  const m = Math.abs(n) / 10000;
  const sign = n < 0 ? '-' : '';
  if (m >= 10000) return sign + (m / 10000).toFixed(1) + '억';
  return sign + numFmt(Math.round(m)) + '만';
}

function getYM() {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0');
}
function ymToInput(ym) { return ym.slice(0, 4) + '-' + ym.slice(4, 6); }
function inputToYM(v) { return v.replace('-', ''); }

/* ── 메인 컴포넌트 ── */
export default function ShopPnlSim({ user, onClose }) {
  const { apiFetch } = useAbort();

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', shop_id: user?.shop_id || '', ym: getYM(),
  });

  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* API 데이터 */
  const [bizList, setBizList] = useState([]);
  const [isHqSet, setIsHqSet] = useState(false);
  const [revenue, setRevenue] = useState(null);
  const [prevRevenue, setPrevRevenue] = useState(null);
  const [actualCosts, setActualCosts] = useState({ material: 0, royalty: 0 });

  /* 시뮬레이터 입력 */
  const [targetProfit, setTargetProfit] = useState(2900000);
  const [targetRate, setTargetRate] = useState(15);
  const [selectedBiz, setSelectedBiz] = useState('');

  /* ── 초기 로딩: 표준 마스터 ── */
  useEffect(() => {
    (async () => {
      const data = await apiFetch('/api/shop-mgmt/pnl-sim/biz-list', {
        h_id: 'ALL', s_id: 'ALL',
      });
      if (data?.list?.length > 0) {
        const first = data.list[0];
        setBizList(data.list);
        setSelectedBiz(first.biz_cd);
        setTargetRate(first.profit_rate || 15);
        if (first.avg_monthly_sales > 0 && first.profit_rate > 0) {
          setTargetProfit(Math.round(first.avg_monthly_sales * first.profit_rate / 100));
        }
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id) { showMsg('매장을 선택하세요.', 'warning'); return; }
    setLoading(true);
    setSearched(true);
    try {
      const data = await apiFetch('/api/shop-mgmt/pnl-sim/data', {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: filters.shop_id, ym: filters.ym,
      });
      if (!data) return;

      setIsHqSet(data.is_hq_set || false);
      if (data.biz_list?.length > 0) {
        setBizList(data.biz_list);
        setSelectedBiz(data.biz_list[0].biz_cd);
        setTargetRate(data.biz_list[0].profit_rate || 15);
      }
      setRevenue(data.revenue || { total_amt: 0, real_amt: 0, dst_amt: 0 });
      setPrevRevenue(data.prev_revenue || { real_amt: 0 });
      setActualCosts(data.actual_costs || { material: 0, royalty: 0 });
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, filters]);

  /* ── 선택된 업종의 비율 프로필 ── */
  const currentProfile = useMemo(() => {
    const found = bizList.find(b => b.biz_cd === selectedBiz);
    if (found) return found;
    if (bizList.length > 0) return bizList[0];
    return {
      biz_nm: '외식업 전체', profit_rate: 8.7,
      material_rate: 41.5, labor_rate: 29.3, rent_rate: 8.2, utility_rate: 0,
      tax_rate: 5.3, etc_rate: 6.9, royalty_rate: 0,
    };
  }, [bizList, selectedBiz]);

  /* ── 업종 변경 → 이익률·추천 목표이익 자동 세팅 ── */
  const handleBizChange = useCallback((e) => {
    const biz = e.target.value;
    setSelectedBiz(biz);
    const found = bizList.find(b => b.biz_cd === biz);
    if (found) {
      if (found.profit_rate) setTargetRate(found.profit_rate);
      if (found.avg_monthly_sales > 0 && found.profit_rate > 0) {
        setTargetProfit(Math.round(found.avg_monthly_sales * found.profit_rate / 100));
      }
    }
  }, [bizList]);

  /* ── 계산 ── */
  const needRevenue = targetRate > 0 ? targetProfit / (targetRate / 100) : 0;
  const actualRev = revenue?.real_amt || 0;
  const prevRev = prevRevenue?.real_amt || 0;
  const gap = actualRev - needRevenue;
  const achieveRate = needRevenue > 0 ? (actualRev / needRevenue * 100) : 0;
  const prevChangeRate = prevRev > 0 ? ((actualRev - prevRev) / prevRev * 100) : 0;

  const costItems = useMemo(() => {
    const origProfitRate = currentProfile.profit_rate || 8.7;
    const origCostTotal = 100 - origProfitRate;
    const newCostTotal = 100 - targetRate;
    const scale = origCostTotal > 0 ? newCostTotal / origCostTotal : 1;

    return COST_CATS
      .map(cat => {
        const origRate = currentProfile[cat.key] || 0;
        if (origRate <= 0) return null;
        const rate = Math.round(origRate * scale * 10) / 10;
        const needAmt = needRevenue * rate / 100;
        const actualAmt = actualRev * rate / 100;
        return { ...cat, rate, needAmt, actualAmt };
      })
      .filter(Boolean);
  }, [currentProfile, targetRate, needRevenue, actualRev]);

  const totalCostRate = Math.round(costItems.reduce((s, c) => s + c.rate, 0) * 10) / 10;
  const totalNeedAmt = costItems.reduce((s, c) => s + c.needAmt, 0);
  const totalActualAmt = costItems.reduce((s, c) => s + c.actualAmt, 0);

  /* ── 버튼 핸들러 ── */
  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  /* ── 입력 핸들러 ── */
  const handleProfitInput = useCallback((e) => {
    const raw = e.target.value.replace(/[^0-9]/g, '');
    setTargetProfit(parseInt(raw) || 0);
  }, []);
  const handleSlider = useCallback((e) => {
    setTargetRate(parseFloat(e.target.value));
  }, []);
  const handleFilter = useCallback((nf) => {
    setFilters(prev => ({ ...prev, ...nf }));
  }, []);

  const gaugeClass = achieveRate >= 100 ? 'good' : achieveRate >= 80 ? 'warn' : 'bad';
  const avgBizRate = currentProfile.profit_rate || 11.6;
  const avgMarkerLeft = (avgBizRate / 40 * 100) + '%';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar
        title="매장 손익 시뮬레이터"
        user={user} onClose={onClose} menuId={MENU_ID}
        filters={filters} onFilterChange={handleFilter} onButton={onButton}
        buttons={{ new: false, delete: false, save: false }}
      >
        <MonthPicker value={ymToInput(filters.ym)}
                     onChange={v => handleFilter({ ym: inputToYM(v) })}
                     label="기간" />
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 20px 20px', background: '#f3f4f6' }}>
        {/* 리포트 타이틀 */}
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', paddingBottom: 3, borderBottom: '1px solid #e5e7eb', marginBottom: 6 }}>
        <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: -0.5, color: '#111827', display: 'flex', alignItems: 'center', gap: 6 }}>
          매장 손익 시뮬레이터
          <InfoTip width={400} text={"[매장 손익 시뮬레이터]\n목표 영업이익을 설정하면 **필요매출을 역산**하고,\n실제 POS 매출과 비교하여 달성률을 보여줍니다.\n\n[활용 방법]\n**1.** 목표 영업이익 금액 입력 (월 기준)\n**2.** 업종별 이익률 슬라이더 조정\n**3.** 조회 → 실제 매출과 비교 확인\n**4.** 비용 항목별 적정 금액 가이드 참고\n\n[데이터 출처]\n• **비용 비율**: 농림축산식품부 외식업체 경영실태조사 (한국농촌경제연구원)\n• **실제 매출**: POS 매출 자동 집계 (순매출 기준)\n• **원재료비**: 본사 공급 식자재 발주 데이터\n• **로열티**: 매출 × 계약 요율 자동 계산\n\n[비용 기준 우선순위]\n{#4ade80}① 본사 브랜드별 설정{/} → {#60a5fa}② 업종별 표준 마스터{/}\n본사가 직접 설정한 비율이 있으면 우선 적용됩니다.\n\n[참고]\n비용 가이드는 업종 평균 기반 **참고 수치**이며,\n매장별 실제 비용과 차이가 있을 수 있습니다."} />
          <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>Store P&amp;L Simulator</span>
        </div>
        </div>

        {/* ══ ① 목표 설정 ══ */}
        <div className="pnl-card" style={{ marginBottom: 16 }}>
          <div className="pnl-card-title"><span className="pnl-icon">🎯</span> 목표 설정</div>
          <div className="pnl-target-grid">
            {/* 목표 금액 */}
            <div className="pnl-target-box">
              <div className="pnl-target-label">
                목표 영업이익 (월)
                <InfoTip text={"[목표 영업이익]\n매월 남기고 싶은 **영업이익 금액**을 입력하세요.\n\n[계산 방식]\n필요매출 = 목표이익 ÷ 이익률\n\n예) {#4ade80}500만원{/} ÷ 15% = **3,333만원** 필요"} />
              </div>
              <div className="pnl-big-input-row">
                <input type="text" className="pnl-big-input" value={numFmt(targetProfit)} onChange={handleProfitInput} />
                <span className="pnl-big-unit">원</span>
              </div>
              <div className="pnl-target-hint">
                {currentProfile.avg_monthly_sales
                  ? `${currentProfile.biz_nm} 평균: 월매출 ${fmtMan(currentProfile.avg_monthly_sales)} × ${currentProfile.profit_rate}% = ${fmtMan(Math.round(currentProfile.avg_monthly_sales * currentProfile.profit_rate / 100))}`
                  : '매월 남기고 싶은 영업이익'}
              </div>
            </div>

            {/* 이익률 슬라이더 */}
            <div className="pnl-target-box">
              <div className="pnl-target-label">
                목표 영업이익률
                <InfoTip text={"[영업이익률]\n매출 대비 영업이익 비율\n\n[업종별 평균] (경영실태조사)\n• 카페/음료: {#4ade80}12.5%{/}\n• 일식: {#4ade80}10.2%{/}\n• 한식: {#fbbf24}9.4%{/}\n• 패스트푸드: {#fbbf24}9.3%{/}\n• 치킨: {#f87171}6.0%{/}\n• 양식: {#f87171}4.9%{/}\n• 주점: {#f87171}2.6%{/}\n\n전체 평균: **8.7%**"} />
              </div>
              <div className="pnl-slider-header">
                <span className="pnl-slider-label">이익률</span>
                <span className="pnl-slider-val">{targetRate}%</span>
              </div>
              <div className="pnl-slider-wrap">
                <div className="pnl-slider-track">
                  <div className="pnl-slider-fill" style={{ width: (targetRate / 40 * 100) + '%' }} />
                </div>
                <input type="range" min="1" max="40" step="0.5" value={targetRate} onChange={handleSlider} />
              </div>
              <div className="pnl-slider-ticks">
                <span>1%</span><span>5%</span><span className="opt">10~15%</span><span>20%</span><span>30%</span><span>40%</span>
              </div>
              <div className="pnl-avg-marker">
                <span className="pnl-avg-line" style={{ left: avgMarkerLeft }} />
                <span className="pnl-avg-label" style={{ left: avgMarkerLeft }}>
                  {currentProfile.biz_nm || '외식업'} 평균 {avgBizRate}%
                </span>
              </div>
            </div>

            {/* 업종 카테고리 */}
            <div className="pnl-target-box">
              <div className="pnl-target-label">
                업종 카테고리 (비용 기준)
                <InfoTip text={"[업종 카테고리]\n비용 비율의 기준이 되는 업종을 선택합니다.\n\n[적용 우선순위]\n{#4ade80}① 본사 설정{/} → {#60a5fa}② 업종별 표준{/}\n\n본사 설정이 없으면 표준 마스터(ALL) 적용\n\n[출처]\n농림축산식품부 외식업체 경영실태조사\n(한국농촌경제연구원)"} />
              </div>
              <select className="pnl-biz-select" value={selectedBiz} onChange={handleBizChange}>
                {bizList.map(b => (
                  <option key={b.biz_cd} value={b.biz_cd}>{b.biz_nm}</option>
                ))}
              </select>
              {currentProfile.avg_bill_amt > 0 && (
                <div className="pnl-biz-stats">
                  <span>객단가 <strong>{numFmt(currentProfile.avg_bill_amt)}원</strong></span>
                  <span className="pnl-biz-stats-sep">·</span>
                  <span>일 평균 <strong>{numFmt(currentProfile.avg_bill_cnt)}건</strong></span>
                </div>
              )}
              <div className="pnl-biz-source">
                📊 출처: 농림축산식품부 외식업체 경영실태조사
              </div>
              {isHqSet && <div className="pnl-hq-override">✅ 본사 설정 비율이 적용 중입니다</div>}
            </div>
          </div>
        </div>

        {/* ══ ② 필요매출 vs 실제매출 ══ */}
        {searched && revenue && (
          <div className="pnl-compare-row" style={{ marginBottom: 16 }}>
            <div className="pnl-compare-card need">
              <div className="pnl-compare-label">
                필요 순매출
                <InfoTip text={"[필요 순매출]\n목표이익 ÷ 이익률로 역산한 금액\n이 매출이 나와야 목표 영업이익 달성"} />
              </div>
              <div className="pnl-compare-sub">목표이익 {numFmt(targetProfit)}원 ÷ 이익률 {targetRate}%</div>
              <div className="pnl-compare-value need">{fmtMan(needRevenue)}원</div>
              <div className="pnl-compare-desc">이 매출이 나와야 목표 달성</div>
            </div>
            <div className="pnl-compare-vs">
              <div className={`pnl-vs-circle ${gap >= 0 ? 'surplus' : 'deficit'}`}>{gap >= 0 ? '▲' : '▼'}</div>
              <div className={`pnl-vs-diff ${gap >= 0 ? 'surplus' : 'deficit'}`}>{gap >= 0 ? '+' : ''}{fmtMan(gap)}원</div>
            </div>
            <div className="pnl-compare-card actual">
              <div className="pnl-compare-label">
                실제 순매출 ({filters.ym.slice(0,4)}년 {parseInt(filters.ym.slice(4))}월)
                <InfoTip text={"[실제 순매출]\nPOS 매출 자동 집계\n총매출 - 할인/취소 = 순매출"} />
              </div>
              <div className="pnl-compare-sub">POS 자동 집계</div>
              <div className="pnl-compare-value actual">{fmtMan(actualRev)}원</div>
              {prevRev > 0 && (
                <div className="pnl-compare-desc">
                  전월 대비 <span className={prevChangeRate >= 0 ? 'up' : 'down'}>
                    {prevChangeRate >= 0 ? '+' : ''}{fmtPct(prevChangeRate)}
                  </span>
                </div>
              )}
              <div className="pnl-gauge-wrap">
                <div className="pnl-gauge-bar">
                  <div className={`pnl-gauge-fill ${gaugeClass}`} style={{ width: Math.min(achieveRate, 100) + '%' }} />
                </div>
                <div className="pnl-gauge-labels"><span>0%</span><span>목표 달성률</span><span>100%</span></div>
                <div className={`pnl-gauge-pct ${gaugeClass}`}>{achieveRate.toFixed(1)}%</div>
              </div>
            </div>
          </div>
        )}

        {/* ══ ③ 비용 가이드 테이블 ══ */}
        <div className="pnl-card" style={{ marginBottom: 16 }}>
          <div className="pnl-cost-header">
            <div className="pnl-cost-title">
              📊 비용 항목별 적정 가이드
              <InfoTip text={"[비용 가이드]\n업종별 평균 비율 × 매출로 **적정 금액**을 산출합니다.\n\n[필요매출 대비]\n목표이익 달성을 위한 필요매출 기준 금액\n\n[실매출 대비]\n실제 POS 매출 기준 금액\n\n이익률 슬라이더 조정 시 비율이 자동 연동됩니다."} />
            </div>
            <div className="pnl-cost-badges">
              <span className={`pnl-src-badge ${isHqSet ? 'hq' : 'std'}`}>
                {isHqSet ? '본사 설정 적용' : '표준 마스터 적용'}
              </span>
            </div>
          </div>
          <table className="pnl-table">
            <thead>
              <tr>
                <th style={{ width: 180 }}>비용 항목</th>
                <th className="r" style={{ width: 70 }}>기준 비율</th>
                <th style={{ width: 110 }}>매출 대비</th>
                <th className="r" style={{ width: 130 }}>필요매출 대비</th>
                <th className="r" style={{ width: 130 }}>실매출 대비</th>
              </tr>
            </thead>
            <tbody>
              {costItems.map(cat => {
                const barPct = Math.min(cat.rate / 45 * 100, 100);
                return (
                  <tr key={cat.id}>
                    <td>
                      <div className="pnl-cat-name">
                        <div className={`pnl-cat-ic ${cat.id}`}>{cat.icon}</div>
                        <div className="pnl-cat-detail">
                          <span className="nm">{cat.name}</span>
                          <span className="ds">{cat.desc}</span>
                        </div>
                      </div>
                    </td>
                    <td className="r">{cat.rate}%</td>
                    <td>
                      <div className="pnl-bar-cell">
                        <div className="pnl-mini-bar">
                          <div className="pnl-mini-fill" style={{ width: barPct + '%', background: cat.color }} />
                        </div>
                        <span className="pnl-rate-num" style={{ color: cat.color }}>{cat.rate}%</span>
                      </div>
                    </td>
                    <td className="r" style={{ fontSize: 13 }}>{numFmt(Math.round(cat.needAmt))}원</td>
                    <td className="r" style={{ fontSize: 13, fontWeight: 700 }}>{numFmt(Math.round(cat.actualAmt))}원</td>
                  </tr>
                );
              })}
              <tr className="pnl-total-row">
                <td><strong>비용 합계</strong></td>
                <td className="r"><strong>{totalCostRate}%</strong></td>
                <td />
                <td className="r" style={{ fontSize: 13 }}><strong>{numFmt(Math.round(totalNeedAmt))}원</strong></td>
                <td className="r" style={{ fontSize: 13 }}><strong>{numFmt(Math.round(totalActualAmt))}원</strong></td>
              </tr>
              <tr className="pnl-profit-row">
                <td><strong style={{ color: '#059669' }}>→ 영업이익</strong></td>
                <td className="r"><strong style={{ color: '#059669' }}>{targetRate}%</strong></td>
                <td />
                <td className="r" style={{ fontSize: 13 }}>
                  <strong style={{ color: '#059669' }}>{numFmt(Math.round(needRevenue * targetRate / 100))}원</strong>
                </td>
                <td className="r" style={{ fontSize: 13 }}>
                  <strong style={{ color: '#059669' }}>{numFmt(Math.round(actualRev * targetRate / 100))}원</strong>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* ══ ④ 비용 구조 바 ══ */}
        <div className="pnl-card" style={{ marginBottom: 16 }}>
          <div className="pnl-struct-label">매출 100% 비용 구조 (필요매출 기준)</div>
          <div className="pnl-struct-row">
            {costItems.map(c => {
              const w = c.rate / (totalCostRate + targetRate) * 100;
              return (
                <div key={c.id} className={`pnl-struct-seg ${c.id}`}
                     style={{ width: w + '%' }} title={`${c.name} ${c.rate}%`}>
                  {c.rate >= 5 ? c.name : ''}
                </div>
              );
            })}
            <div className="pnl-struct-seg profit"
                 style={{ width: (targetRate / (totalCostRate + targetRate) * 100) + '%' }}>
              {targetRate >= 4 ? '영업이익' : ''}
            </div>
          </div>
          <div className="pnl-struct-legend">
            {costItems.map(c => (
              <span key={c.id}><i className="pnl-ldot" style={{ background: c.color }} />{c.name} {c.rate}%</span>
            ))}
            <span><i className="pnl-ldot" style={{ background: '#059669' }} />영업이익 {targetRate}%</span>
          </div>
          <div className="pnl-struct-footer">
            <div className="pnl-sf-item">
              <div className="pnl-sf-label">비용 합계</div>
              <div className="pnl-sf-value amber">{fmtMan(totalActualAmt)}</div>
            </div>
            <div className="pnl-sf-sep" />
            <div className="pnl-sf-item">
              <div className="pnl-sf-label">영업이익</div>
              <div className="pnl-sf-value green">{fmtMan(actualRev * targetRate / 100)}</div>
            </div>
          </div>
        </div>

        {/* 출처 */}
        <div className="pnl-source-bar">
          <strong>비용 기준:</strong>{' '}
          본사 브랜드별 설정 → 없으면 업종별 표준 마스터
          <br />
          <strong>데이터 출처:</strong>{' '}
          농림축산식품부 「외식업체 경영실태조사」 2024 · 한국농촌경제연구원 · KOSIS 국가통계포털 · 오픈서베이 카페트렌드리포트 2024
          <br />
          <strong>실매출:</strong>{' '}
          POS 순매출 자동 집계 · 원재료비: 본사 공급 식자재 발주 데이터 · 로열티: 매출×계약요율
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
