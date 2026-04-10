/**
 * 매장 매출 포지셔닝 (ShopPositioning)
 * 모듈: m_shop_mgmt  |  메뉴 ID: SHOP_POS
 *
 * 내 매장 POS 매출 vs 업종 평균(공정위) 비교
 * BIZ_COST_MST.avg_monthly_sales, avg_bill_amt 활용
 */
import { useState, useCallback, useMemo, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import MonthPicker from './MonthPicker';
import { useAbort } from './fetchUtils';
import { numFmt, shortAmt, fmtPct } from './formatUtils';
import './ShopPositioning.css';

const MENU_ID = 'SHOP_POS';

/* ── 헬퍼 ── */
function getYM(monthsBack = 1) {
  const d = new Date(); d.setMonth(d.getMonth() - monthsBack);
  return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0');
}
function ymToInput(ym) { return ym.slice(0, 4) + '-' + ym.slice(4, 6); }
function inputToYM(v) { return v.replace('-', ''); }
function ymLabel(ym) { return parseInt(ym.slice(4)) + '월'; }

/* 백분위 추정 (정규분포 가정, 표준편차=평균의 30%) */
function estimatePercentile(myVal, avgVal) {
  if (!avgVal || avgVal <= 0) return 50;
  const sd = avgVal * 0.3;
  const z = (myVal - avgVal) / sd;
  // 간이 정규분포 CDF 근사
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  const cdf = z > 0 ? 1 - p : p;
  return Math.round(cdf * 100);
}

export default function ShopPositioning({ user, onClose }) {
  const { apiFetch } = useAbort();

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', shop_id: user?.shop_id || '', ym: getYM(), prev_ym: getYM(2),
  });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* API 데이터 */
  const [bizAvgList, setBizAvgList] = useState([]);
  const [isHqSet, setIsHqSet] = useState(false);
  const [myCurrent, setMyCurrent] = useState(null);
  const [myPrev, setMyPrev] = useState(null);
  const [trend, setTrend] = useState([]);
  const [selectedBiz, setSelectedBiz] = useState('');

  /* 화면 진입 시 업종 목록 로드 */
  useEffect(() => {
    (async () => {
      const data = await apiFetch('/api/shop-mgmt/positioning/biz-list', {
        h_id: filters.h_id, s_id: filters.s_id || 'ALL',
      });
      if (!data) return;
      setIsHqSet(data.is_hq_set || false);
      setBizAvgList(data.list || []);
      if (data.list?.length > 0 && !selectedBiz) {
        setSelectedBiz(data.list[0].biz_cd);
      }
    })();
  }, [filters.h_id]);

  /* 조회 */
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (!selectedBiz) { showMsg('비교 업종을 선택하세요.', 'warning'); return; }
    setLoading(true);
    setSearched(true);
    try {
      const params = {
        h_id: filters.h_id, s_id: filters.s_id,
        shop_id: filters.shop_id, ym: filters.ym,
      };
      if (filters.prev_ym) params.prev_ym = filters.prev_ym;
      const data = await apiFetch('/api/shop-mgmt/positioning/data', params);
      if (!data) return;
      setMyCurrent(data.my_current || null);
      setMyPrev(data.my_prev || null);
      setTrend(data.trend || []);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, filters, selectedBiz]);

  /* 선택 업종의 평균 */
  const avgProfile = useMemo(() => {
    return bizAvgList.find(b => b.biz_cd === selectedBiz) || bizAvgList[0] || {};
  }, [bizAvgList, selectedBiz]);

  /* 계산 */
  const myAmt = myCurrent?.real_amt || 0;
  const myBill = myCurrent?.bill_amt || 0;
  const myDaily = myCurrent?.daily_avg || 0;
  const myBillCnt = myCurrent?.bill_cnt || 0;
  const prevAmt = myPrev?.real_amt || 0;
  const avgAmt = avgProfile.avg_monthly_sales || 0;
  const avgBill = avgProfile.avg_bill_amt || 0;
  const diffPct = avgAmt > 0 ? ((myAmt - avgAmt) / avgAmt * 100) : 0;
  const prevPct = prevAmt > 0 ? ((myAmt - prevAmt) / prevAmt * 100) : 0;
  const percentile = estimatePercentile(myAmt, avgAmt);
  const topPct = 100 - percentile;

  /* 포지션 게이지 위치 (0~100%) */
  const gaugeMyPos = avgAmt > 0 ? Math.min(Math.max((myAmt / avgAmt * 50), 5), 95) : 50;
  const gaugeAvgPos = 50; // 평균은 항상 중앙

  /* 비교 항목 */
  const cmpItems = [
    { label: '월 매출', my: myAmt, avg: avgAmt, unit: '원', bold: true },
    { label: '일평균 매출', my: myDaily, avg: avgAmt > 0 ? Math.round(avgAmt / 30) : 0, unit: '원' },
    { label: '빌건수', my: myBillCnt, avg: avgProfile.avg_bill_cnt || (avgAmt > 0 && avgBill > 0 ? Math.round(avgAmt / avgBill) : 0), unit: '건' },
    { label: '빌단가', my: myBill, avg: avgBill, unit: '원' },
  ];

  /* 추이 차트 최대값 */
  const trendMax = useMemo(() => {
    let max = avgAmt;
    trend.forEach(t => { if (t.real_amt > max) max = t.real_amt; });
    return max || 1;
  }, [trend, avgAmt]);

  /* 게이지 클래스 */
  const pctileClass = topPct <= 30 ? 'top' : topPct <= 70 ? 'mid' : 'low';

  const handleFilter = useCallback((nf) => { setFilters(prev => ({ ...prev, ...nf })); }, []);

  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} menuId={MENU_ID}
          filters={filters} onFilterChange={handleFilter}
          buttons={{ new: false, search: true, delete: false, save: false, close: true }}
          onButton={onButton}
        >
          <MonthPicker value={ymToInput(filters.ym)}
                       onChange={v => handleFilter({ ym: inputToYM(v) })}
                       label="기간" />
          <MonthPicker value={filters.prev_ym ? ymToInput(filters.prev_ym) : ''}
                       onChange={v => handleFilter({ prev_ym: v ? inputToYM(v) : '' })}
                       label="대비" placeholder="전월" />
          {bizAvgList.length > 0 && (
            <div className="toolbar-date">
              <span className="filter-label">비교 업종</span>
              <select value={selectedBiz} onChange={e => setSelectedBiz(e.target.value)}
                      style={{ height: 30, borderRadius: 4, border: '1px solid #d1d5db', padding: '0 8px', fontSize: 13 }}>
                {bizAvgList.map(b => (
                  <option key={b.biz_cd} value={b.biz_cd}>{b.biz_nm}</option>
                ))}
              </select>
              <span className={`spos-src-badge ${isHqSet ? 'hq' : 'std'}`} style={{ marginLeft: 4 }}>
                {isHqSet ? '본사 설정' : '공정위 통계'}
              </span>
            </div>
          )}
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 20px 20px', background: '#f3f4f6' }}>
        <div style={{ paddingBottom: 3, borderBottom: '1px solid #e5e7eb', marginBottom: 6 }}>
          <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: -0.5, color: '#111827', display: 'flex', alignItems: 'center', gap: 6 }}>
            동종업계 매출비교 분석
            <InfoTip text={
              "[동종업계 매출비교 분석]\n" +
              "내 매장 POS 매출을 **동일 업종 평균**과 비교하여\n" +
              "업종 내 매출 포지션을 파악하는 화면입니다.\n\n" +
              "[데이터 기준]\n" +
              "**내 매장**: POS 순매출(총매출-할인/취소) 자동 집계\n" +
              "**업종 평균**: 공정거래위원회 가맹사업 현황 (2025)\n\n" +
              "[주요 지표]\n" +
              "**월매출 비교**: 내 매장 vs 업종 평균 금액 비교\n" +
              "**백분위**: 업종 내 매출 순위 추정 (정규분포 가정)\n" +
              "**추이 비교**: 최근 6개월 매출 흐름 vs 업종 평균\n" +
              "**빌단가**: 건당 결제금액 비교로 객단가 경쟁력 파악"
            } />
            <span style={{ fontSize:12, fontWeight:400, color:'#9ca3af', marginLeft:8, letterSpacing:0 }}>Industry Sales Benchmarking</span>
          </div>
        </div>

        {/* KPI */}
        {searched && myCurrent && (
          <>
            <div className="spos-kpi-row">
              <div className="spos-kpi blue">
                <div className="spos-kpi-label">
                  내 매장 월매출
                  <InfoTip text={"[내 매장 월매출]\nPOS 순매출(총매출-할인/취소) 기준\n당월 자동 집계"} />
                </div>
                <div className="spos-kpi-value">{shortAmt(myAmt)}원</div>
                <div className="spos-kpi-sub">
                  {filters.prev_ym ? ymLabel(filters.prev_ym) : '전월'} 대비 <span className={prevPct >= 0 ? 'up' : 'down'}>
                    {prevPct >= 0 ? '+' : ''}{fmtPct(prevPct)}
                  </span>
                </div>
              </div>
              <div className="spos-kpi amber">
                <div className="spos-kpi-label">
                  업종 평균 월매출
                  <InfoTip text={"[업종 평균]\n공정거래위원회 가맹사업 현황 (2025) 기준\n" + (avgProfile.biz_nm || '') + " 업종 가맹점 평균"} />
                </div>
                <div className="spos-kpi-value">{shortAmt(avgAmt)}원</div>
                <div className="spos-kpi-sub">{avgProfile.biz_nm || ''} 가맹점 평균</div>
              </div>
              <div className="spos-kpi green">
                <div className="spos-kpi-label">
                  평균 대비
                  <InfoTip text={"[평균 대비]\n(내 매출 - 업종 평균) ÷ 업종 평균 × 100"} />
                </div>
                <div className="spos-kpi-value" style={{ color: diffPct >= 0 ? '#059669' : '#dc2626' }}>
                  {diffPct >= 0 ? '+' : ''}{fmtPct(diffPct)}
                </div>
                <div className="spos-kpi-sub">
                  업종 평균 <span className={diffPct >= 0 ? 'up' : 'down'}>{diffPct >= 0 ? '상회' : '하회'}</span>
                </div>
              </div>
              <div className="spos-kpi purple">
                <div className="spos-kpi-label">
                  업종 내 포지션
                  <InfoTip text={"[업종 내 포지션]\n매출 기준 추정 백분위 (정규분포 가정)\n상위 수치가 낮을수록 좋음"} />
                </div>
                <div className="spos-kpi-value">상위 {topPct}%</div>
                <div className="spos-kpi-sub">전체 {avgProfile.biz_nm || ''} 가맹점 중</div>
              </div>
            </div>

            {/* 메인 카드 */}
            <div className="spos-card spos-main-grid">
              {/* 좌: 포지셔닝 */}
              <div className="spos-section" style={{ borderRight: '1px solid #f1f5f9' }}>
                <div className="spos-section-title">
                  📍 업종 내 매출 포지션
                  <span className="spos-badge my">내 매장</span>
                  <span className="spos-badge avg">업종 평균</span>
                </div>

                {/* 게이지 */}
                <div className="spos-gauge-container">
                  <div className="spos-gauge-title">{avgProfile.biz_nm || ''} 업종 매출 분포에서 내 위치</div>
                  <div className="spos-gauge-track">
                    <div className="spos-gauge-marker avg" style={{ left: gaugeAvgPos + '%' }}>
                      <span className="spos-gauge-mlabel avg">평균 {shortAmt(avgAmt)}</span>
                    </div>
                    <div className="spos-gauge-marker my" style={{ left: gaugeMyPos + '%' }}>
                      <span className="spos-gauge-mlabel my">내 매장 {shortAmt(myAmt)}</span>
                    </div>
                  </div>
                  <div className="spos-gauge-zones">
                    <div className="spos-zone" style={{ flex: 3 }}><div className="spos-zone-bar" style={{ background: '#fca5a5' }} />하위 30%</div>
                    <div className="spos-zone" style={{ flex: 4 }}><div className="spos-zone-bar" style={{ background: '#fde68a' }} />중간 40%</div>
                    <div className="spos-zone" style={{ flex: 3 }}><div className="spos-zone-bar" style={{ background: '#6ee7b7' }} />상위 30%</div>
                  </div>
                </div>

                {/* 백분위 바 */}
                <div className="spos-pctile-wrap">
                  <div className="spos-pctile-title">매출 백분위</div>
                  <div className="spos-pctile-bar">
                    <div className={`spos-pctile-fill ${pctileClass}`} style={{ width: percentile + '%' }}>
                      상위 {topPct}%
                    </div>
                  </div>
                  <div className="spos-pctile-labels"><span>하위</span><span>상위 50%</span><span>상위</span></div>
                </div>

                {/* 비교 테이블 */}
                <table className="spos-cmp-table">
                  <thead>
                    <tr><th>비교 항목</th><th className="r">내 매장</th><th className="r">업종 평균</th><th className="r">차이</th></tr>
                  </thead>
                  <tbody>
                    {cmpItems.map(item => {
                      const d = item.avg > 0 ? ((item.my - item.avg) / item.avg * 100) : 0;
                      const cls = d > 0 ? 'up' : d < 0 ? 'down' : 'even';
                      return (
                        <tr key={item.label} className={item.bold ? 'highlight' : ''}>
                          <td><strong>{item.label}</strong></td>
                          <td className="r" style={{ color: '#2563eb', fontWeight: 700 }}>{numFmt(item.my)}{item.unit}</td>
                          <td className="r">{numFmt(item.avg)}{item.unit}</td>
                          <td className="r"><span className={`spos-diff ${cls}`}>{d > 0 ? '+' : ''}{fmtPct(d)}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* 우: 추이 + 업종 비교 */}
              <div className="spos-section">
                <div className="spos-section-title">📊 최근 6개월 매출 추이 비교</div>
                <div className="spos-trend-row">
                  {trend.map(t => {
                    const myH = (t.real_amt / trendMax * 100);
                    const avgH = (avgAmt / trendMax * 100);
                    return (
                      <div key={t.ym} className="spos-trend-item">
                        <div className="spos-trend-bars">
                          <div className="spos-trend-bar my" style={{ height: myH + '%' }} title={shortAmt(t.real_amt)} />
                          <div className="spos-trend-bar avg" style={{ height: avgH + '%' }} title={'평균 ' + shortAmt(avgAmt)} />
                        </div>
                        <div className="spos-trend-month">{ymLabel(t.ym)}</div>
                      </div>
                    );
                  })}
                </div>
                <div className="spos-trend-legend">
                  <span><i className="spos-li my" />내 매장</span>
                  <span><i className="spos-li avg" />업종 평균</span>
                </div>

                {/* 세부 업종 비교 */}
                <div style={{ marginTop: 24 }}>
                  <div className="spos-section-title">🏆 세부 업종별 평균 매출 비교</div>
                  <div className="spos-biz-bars">
                    {[...bizAvgList].sort((a, b) => (b.avg_monthly_sales || 0) - (a.avg_monthly_sales || 0)).map(b => {
                      const bAmt = b.avg_monthly_sales || 0;
                      const maxAmt = Math.max(...bizAvgList.map(x => x.avg_monthly_sales || 0), myAmt);
                      const w = maxAmt > 0 ? (bAmt / maxAmt * 100) : 0;
                      const myW = maxAmt > 0 ? (myAmt / maxAmt * 100) : 0;
                      const isMine = b.biz_cd === selectedBiz;
                      return (
                        <div key={b.biz_cd} className="spos-biz-bar-row">
                          <div className={`spos-biz-bar-label ${isMine ? 'mine' : ''}`}>
                            {b.biz_nm}{isMine ? ' ◀' : ''}
                          </div>
                          <div className="spos-biz-bar-track">
                            <div className={`spos-biz-bar-fill ${isMine ? 'mine' : ''}`} style={{ width: w + '%' }}>
                              {shortAmt(bAmt)}
                            </div>
                            {isMine && (
                              <div className="spos-biz-my-line" style={{ left: myW + '%' }}>
                                <span className="spos-biz-my-tip">내 매장</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* 출처 */}
              <div className="spos-source">
              <strong>데이터 출처:</strong>{' '}
              업종 평균 매출 — 공정거래위원회 가맹사업 현황 (2025), 통계청 프랜차이즈 가맹점 통계
              &nbsp;|&nbsp;내 매장 매출 — POS 순매출 자동 집계
              <br />
              <strong>백분위:</strong> 동일 업종 가맹점 매출 분포 기준 추정 (정규분포 가정)
            </div>
          </>
        )}

        {searched && !myCurrent && !loading && (
          <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>
            조회 결과가 없습니다.
          </div>
        )}
        {!searched && !loading && (
          <div style={{ textAlign: 'center', padding: 60, color: '#9ca3af' }}>
            브랜드·매장·기간을 선택 후 조회 버튼을 눌러주세요.
          </div>
        )}
      </div>
      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
}
