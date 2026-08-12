import React, { useState, useEffect, useCallback, useRef } from 'react';
import { numFmt } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';
import './page-common.css';
import { SingleDatePicker } from './DateRangePicker';
import OpenBar from './OpenBar';

/**
 * DashboardPartner – 파트너(ccu_st='P') 전용 대시보드
 *
 * 본사 대시보드는 세션 h_id 1개 기준 매출을 보여주지만,
 * 파트너는 headquarters.p_id 로 묶인 담당 본사가 여러 개다.
 * → 담당 본사 전체의 "매장 개점 현황"을 보여준다.
 *
 * 개점 판정: STT_BSN_MST 에 해당 영업일 행 + CRET_DT(개점 시간) 존재
 *            SB_DT(마감 시간) 가 NULL 이면 아직 영업중
 */

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const DashboardPartner = ({ user }) => {
  const searchCtrlRef = useRef(null);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // 개점 현황은 "현재" 기준이 기본 → 오늘 날짜
  const [bsnDt, setBsnDt] = useState(todayStr);

  useEffect(() => {
    return () => { searchCtrlRef.current?.abort(); };
  }, []);

  const fetchDashboard = useCallback(async () => {
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;

    setLoading(true);
    setError('');
    try {
      const d = await apiFetchRaw('/api/dashboard/partner/open-status',
        { bsn_dt: bsnDt }, { signal: ctrl.signal });
      if (d) setData(d);
    } catch (e) {
      if (e?.name !== 'AbortError') setError(e?.message || '조회 오류');
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, [bsnDt]);

  useEffect(() => { fetchDashboard(); }, [fetchDashboard]);

  const isToday = bsnDt === todayStr();
  const dayLabel = isToday ? '금일' : '당일';

  const s = data?.summary || {};
  const rows = data?.rows || [];

  const shopCnt     = Number(s.shop_cnt) || 0;
  const openCnt     = Number(s.open_cnt) || 0;
  const runCnt      = Number(s.run_cnt) || 0;
  const closedCnt   = Number(s.closed_cnt) || 0;
  const notOpenCnt  = Number(s.not_open_cnt) || 0;
  const prevOpenCnt = Number(s.prev_open_cnt) || 0;
  const openPct     = Number(s.open_pct) || 0;
  const openDiff    = openCnt - prevOpenCnt;

  return (
    <div className="dash-wrap dash-wrap-fit">
      {/* 헤더 */}
      <div className="dash-header">
        <div className="dash-header-left">
          <h2 className="dash-title">{user?.ccu_nm || user?.username} 파트너 대시보드</h2>
          <span className="dash-subtitle">
            {bsnDt} 기준{data?.p_id ? ` · 파트너 ${data.p_id}` : ''}
          </span>
        </div>
        <div className="dash-header-right">
          <SingleDatePicker value={bsnDt} onChange={setBsnDt} />
          <button type="button" className="dash-refresh-btn" onClick={fetchDashboard}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="1 4 1 10 7 10" />
              <path d="M3.51 15a9 9 0 105.16-10.49L1 10" />
            </svg>
            새로고침
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="grid-loading"><div className="spinner" /><span>대시보드 로딩 중...</span></div>
      ) : error ? (
        <div className="grid-empty">{error}</div>
      ) : (
        <>
          {/* ── 개점 현황 카드 ── */}
          <div className="dash-cards" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
            <div className="dash-card">
              <div className="dash-card-label">담당 매장</div>
              <div className="dash-card-value">{numFmt(shopCnt)}<small>개</small></div>
              <span className="dash-delta neutral">
                본사 {numFmt(s.hq_cnt || 0)} · 브랜드 {numFmt(s.brand_cnt || 0)}
              </span>
            </div>

            <div className="dash-card">
              <div className="dash-card-label">{dayLabel} 개점</div>
              <div className="dash-card-value" style={{ color: '#00a37a' }}>
                {numFmt(openCnt)}<small>개</small>
              </div>
              <span className="dash-delta neutral">개점률 {openPct.toFixed(1)}%</span>
            </div>

            <div className="dash-card">
              <div className="dash-card-label">영업중 (미마감)</div>
              <div className="dash-card-value" style={{ color: '#2563eb' }}>
                {numFmt(runCnt)}<small>개</small>
              </div>
              <span className="dash-delta neutral">마감완료 {numFmt(closedCnt)}개</span>
            </div>

            <div className="dash-card">
              <div className="dash-card-label">미개점</div>
              <div className="dash-card-value" style={{ color: notOpenCnt > 0 ? '#dc2626' : '#111827' }}>
                {numFmt(notOpenCnt)}<small>개</small>
              </div>
              <span className="dash-delta neutral">{dayLabel} 개점 기록 없음</span>
            </div>

            <div className="dash-card">
              <div className="dash-card-label">전일 개점</div>
              <div className="dash-card-value">{numFmt(prevOpenCnt)}<small>개</small></div>
              <span className={`dash-delta ${openDiff > 0 ? 'up' : openDiff < 0 ? 'down' : 'neutral'}`}>
                {openDiff > 0 ? `▲ ${openDiff}개` : openDiff < 0 ? `▼ ${Math.abs(openDiff)}개` : '전일과 동일'}
                {data?.prev_dt ? ` (${data.prev_dt})` : ''}
              </span>
            </div>
          </div>

          {/* ── 본사/브랜드별 개점률 ── */}
          <div className="dash-chart-card dash-open-card">
            <div className="dash-chart-title">본사 · 브랜드별 개점 현황</div>
            <div className="dash-open-scroll">
              <table className="dash-open-table">
                <thead>
                  <tr>
                    <th>본사</th>
                    <th>브랜드</th>
                    <th className="num">매장수</th>
                    <th className="num">{dayLabel} 개점</th>
                    <th className="num">영업중</th>
                    <th className="num">미개점</th>
                    <th className="num">전일 개점</th>
                    <th style={{ width: 150 }}>개점률</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const cnt = Number(r.shop_cnt) || 0;
                    const op = Number(r.open_cnt) || 0;
                    const notOp = cnt - op;
                    const pct = cnt > 0 ? (op * 100 / cnt) : 0;
                    return (
                      <tr key={`${r.h_id}-${r.s_id}-${i}`}>
                        <td>{r.h_nm || r.h_id}</td>
                        <td>{r.s_nm || r.s_id}</td>
                        <td className="num">{numFmt(cnt)}</td>
                        <td className="num" style={{ color: '#00a37a', fontWeight: 600 }}>{numFmt(op)}</td>
                        <td className="num">{numFmt(r.run_cnt || 0)}</td>
                        <td className="num" style={{ color: notOp > 0 ? '#dc2626' : '#9ca3af' }}>
                          {numFmt(notOp)}
                        </td>
                        <td className="num" style={{ color: '#6b7280' }}>{numFmt(r.prev_open_cnt || 0)}</td>
                        <td><OpenBar pct={pct} /></td>
                      </tr>
                    );
                  })}
                  {rows.length === 0 && (
                    <tr><td colSpan="8" className="dash-dt-empty">담당 매장이 없습니다.</td></tr>
                  )}
                </tbody>
                {rows.length > 0 && (
                  <tfoot>
                    <tr>
                      <td colSpan="2">합계</td>
                      <td className="num">{numFmt(shopCnt)}</td>
                      <td className="num">{numFmt(openCnt)}</td>
                      <td className="num">{numFmt(runCnt)}</td>
                      <td className="num">{numFmt(notOpenCnt)}</td>
                      <td className="num">{numFmt(prevOpenCnt)}</td>
                      <td><OpenBar pct={openPct} /></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <div className="dash-open-note">
              ※ 개점 = 해당 영업일에 POS 개점(마감 데이터 생성) 기록이 있는 매장.
              영업중 = 개점 후 아직 마감하지 않은 매장.
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default DashboardPartner;
