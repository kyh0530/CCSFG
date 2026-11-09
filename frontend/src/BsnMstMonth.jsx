import React, { useState, useCallback, useMemo } from 'react';
import * as XLSX from 'xlsx';
import PageToolbar from './PageToolbar';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import MonthPicker from './MonthPicker';
import { numFmt } from './formatUtils';
import { useAbort } from './fetchUtils';
import './page-common.css';
import './bsn-mst-month.css';
import { canSaveFile } from './fileSavePerm';

/**
 * BsnMstMonth – 월별 매출 분석
 *
 * PB 원본: w_bsn_mst_month (탭1: d_bsn_mst_month, 탭2: d_stt_bsn_mst_week)
 *
 * 탭1 – 월별 달력형 매출:
 *   - 달력 그리드 (일~토) × 주차, 각 셀: 일자·건수·수금액·현금·카드
 *   - Total/Avg 컬럼, 월 합계 카드
 *
 * 탭2 – 주간 매출 분석:
 *   - 기간 내 주간 달력 그리드, 각 셀: 날짜·실매출금액
 *   - 요일별 합계
 */

/* ── 날짜 유틸 ── */
const getMonthStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const getMonthLastDay = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(y, m, 0);
  return last.toISOString().slice(0, 10);
};

const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
const DAY_NAMES_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const dayClass = (i) => i === 0 ? 'sun' : i === 6 ? 'sat' : '';

/* ═══════════════════════════════════════════
   탭1: 월별 달력형 매출
   ═══════════════════════════════════════════ */
const MonthlyCalendar = ({ data, month, showMsg }) => {
  const [contextMenu, setContextMenu] = useState(null);

  /* 데이터를 day 기준으로 매핑 */
  const dayMap = useMemo(() => {
    const map = {};
    (data || []).forEach(r => { map[r.sales_dt] = r; });
    return map;
  }, [data]);

  /* 달력 주 배열 생성 */
  const weeks = useMemo(() => {
    if (!month) return [];
    const [y, m] = month.split('-').map(Number);
    const firstDay = new Date(y, m - 1, 1).getDay();
    const lastDate = new Date(y, m, 0).getDate();

    const rows = [];
    let week = new Array(7).fill(null);
    let dow = firstDay;

    for (let d = 1; d <= lastDate; d++) {
      week[dow] = { day: d, ...(dayMap[d] || {}) };
      dow++;
      if (dow === 7 || d === lastDate) {
        rows.push(week);
        week = new Array(7).fill(null);
        dow = 0;
      }
    }
    return rows;
  }, [month, dayMap]);

  /* 주간 집계 헬퍼 */
  const weekSum = (week, field) => week.reduce((s, c) => s + (c?.[field] || 0), 0);
  const weekAvg = (week, field) => {
    const days = week.filter(c => c && (c.sb_rcb_amt || 0) > 0).length;
    return days ? Math.round(weekSum(week, field) / days) : 0;
  };
  const weekOrdTotal = (week) => weekSum(week, 'sb_ord_cnt');
  const weekOrdAvg = (week) => {
    const days = week.filter(c => c && (c.sb_rcb_amt || 0) > 0).length;
    return days ? Math.round(weekOrdTotal(week) / days) : 0;
  };

  /* 월 합계 */
  const summary = useMemo(() => {
    const all = data || [];
    const active = all.filter(r => r.sb_rcb_amt > 0);
    const cnt = active.length || 1;
    return {
      days: active.length,
      ord:   all.reduce((s, r) => s + (r.sb_ord_cnt  || 0), 0),
      rcb:   all.reduce((s, r) => s + (r.sb_rcb_amt  || 0), 0),
      cash:  all.reduce((s, r) => s + (r.sb_cash_amt || 0), 0),
      card:  all.reduce((s, r) => s + (r.sb_crt_amt  || 0), 0),
      avgOrd:  Math.round(all.reduce((s, r) => s + (r.sb_ord_cnt  || 0), 0) / cnt),
      avgRcb:  Math.round(all.reduce((s, r) => s + (r.sb_rcb_amt  || 0), 0) / cnt),
      avgCash: Math.round(all.reduce((s, r) => s + (r.sb_cash_amt || 0), 0) / cnt),
      avgCard: Math.round(all.reduce((s, r) => s + (r.sb_crt_amt  || 0), 0) / cnt),
    };
  }, [data]);

  /* 엑셀 내보내기 */
  const exportExcel = () => {
    setContextMenu(null);
    if (!data?.length) { showMsg('데이터가 없습니다.'); return; }
    const header = ['일', '월', '화', '수', '목', '금', '토', 'Total', 'Avg'];
    const rows = [];
    weeks.forEach(week => {
      rows.push(week.map(c => c?.sb_ord_cnt || '').concat(weekOrdTotal(week) || '', weekOrdAvg(week) || ''));
      rows.push(week.map(c => c?.sb_rcb_amt || '').concat(weekSum(week, 'sb_rcb_amt') || '', weekAvg(week, 'sb_rcb_amt') || ''));
      rows.push(week.map(c => c?.sb_cash_amt || '').concat(weekSum(week, 'sb_cash_amt') || '', weekAvg(week, 'sb_cash_amt') || ''));
      rows.push(week.map(c => c?.sb_crt_amt || '').concat(weekSum(week, 'sb_crt_amt') || '', weekAvg(week, 'sb_crt_amt') || ''));
    });
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '월별매출');
    if (!canSaveFile()) return;   // [CCSFG] 파일 저장 권한 (fileSavePerm.js)
    XLSX.writeFile(wb, `월별매출_${month}.xlsx`);
  };

  const onContext = (e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY }); };

  if (!data || data.length === 0) {
    return <div className="cal-empty">조회 버튼을 눌러 데이터를 조회하세요.</div>;
  }

  return (
    <>
      <div className="cal-wrap" onContextMenu={onContext}>
        {/* ── 달력 그리드 ── */}
        <div className="cal-grid">
          {/* 헤더 */}
          {DAY_NAMES.map((name, i) => (
            <div key={i} className={`cal-hdr ${dayClass(i)}`}>{name}</div>
          ))}
          <div className="cal-hdr total">Total</div>
          <div className="cal-hdr avg">Avg</div>

          {/* 주별 행 */}
          {weeks.map((week, wi) => (
            <React.Fragment key={wi}>
              {/* 7일 셀 */}
              {week.map((cell, di) => (
                <div key={di} className={`cal-cell ${dayClass(di)} ${!cell ? 'empty' : ''}`}>
                  {cell && (
                    <>
                      <div className="cal-day-hdr">
                        <span className="cal-day-num">{cell.day}</span>
                        {cell.sb_ord_cnt > 0 && (
                          <span className="cal-ord-badge">{cell.sb_ord_cnt}건</span>
                        )}
                      </div>
                      {(cell.sb_rcb_amt > 0 || cell.sb_cash_amt > 0 || cell.sb_crt_amt > 0) && (
                        <>
                          <div className="cal-amt-row main">
                            <span className="cal-amt-label">결제</span>
                            <span className="cal-amt-val">{numFmt(cell.sb_rcb_amt)}</span>
                          </div>
                          <div className="cal-amt-row cash">
                            <span className="cal-amt-label">현금</span>
                            <span className="cal-amt-val">{numFmt(cell.sb_cash_amt)}</span>
                          </div>
                          <div className="cal-amt-row card">
                            <span className="cal-amt-label">카드</span>
                            <span className="cal-amt-val">{numFmt(cell.sb_crt_amt)}</span>
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
              ))}
              {/* Total 셀 */}
              <div className="cal-summary-cell total-col">
                <div className="cal-summary-row ord">
                  <span className="cal-amt-label">건수</span>
                  <span className="cal-amt-val">{numFmt(weekOrdTotal(week))}건</span>
                </div>
                <div className="cal-summary-row main">
                  <span className="cal-amt-label">결제</span>
                  <span className="cal-amt-val">{numFmt(weekSum(week, 'sb_rcb_amt'))}</span>
                </div>
                <div className="cal-summary-row cash">
                  <span className="cal-amt-label">현금</span>
                  <span className="cal-amt-val">{numFmt(weekSum(week, 'sb_cash_amt'))}</span>
                </div>
                <div className="cal-summary-row card">
                  <span className="cal-amt-label">카드</span>
                  <span className="cal-amt-val">{numFmt(weekSum(week, 'sb_crt_amt'))}</span>
                </div>
              </div>
              {/* Avg 셀 */}
              <div className="cal-summary-cell avg-col">
                <div className="cal-summary-row ord">
                  <span className="cal-amt-label">건수</span>
                  <span className="cal-amt-val">{numFmt(weekOrdAvg(week))}</span>
                </div>
                <div className="cal-summary-row main">
                  <span className="cal-amt-label">결제</span>
                  <span className="cal-amt-val">{numFmt(weekAvg(week, 'sb_rcb_amt'))}</span>
                </div>
                <div className="cal-summary-row cash">
                  <span className="cal-amt-label">현금</span>
                  <span className="cal-amt-val">{numFmt(weekAvg(week, 'sb_cash_amt'))}</span>
                </div>
                <div className="cal-summary-row card">
                  <span className="cal-amt-label">카드</span>
                  <span className="cal-amt-val">{numFmt(weekAvg(week, 'sb_crt_amt'))}</span>
                </div>
              </div>
            </React.Fragment>
          ))}
        </div>

        {/* ── 월 합계 카드 ── */}
        <div className="cal-footer">
          <div className="cal-footer-card ord">
            <span className="cal-footer-label">주문건수 ({summary.days}일 영업)</span>
            <div className="cal-footer-values">
              <span className="cal-footer-total">{numFmt(summary.ord)}건</span>
              <span className="cal-footer-avg">일평균 {numFmt(summary.avgOrd)}건</span>
            </div>
          </div>
          <div className="cal-footer-card">
            <span className="cal-footer-label">결제금액</span>
            <div className="cal-footer-values">
              <span className="cal-footer-total">{numFmt(summary.rcb)}</span>
              <span className="cal-footer-avg">일평균 {numFmt(summary.avgRcb)}</span>
            </div>
          </div>
          <div className="cal-footer-card cash">
            <span className="cal-footer-label">현금</span>
            <div className="cal-footer-values">
              <span className="cal-footer-total">{numFmt(summary.cash)}</span>
              <span className="cal-footer-avg">일평균 {numFmt(summary.avgCash)}</span>
            </div>
          </div>
          <div className="cal-footer-card card">
            <span className="cal-footer-label">카드</span>
            <div className="cal-footer-values">
              <span className="cal-footer-total">{numFmt(summary.card)}</span>
              <span className="cal-footer-avg">일평균 {numFmt(summary.avgCard)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 우클릭 메뉴 */}
      {contextMenu && (
        <>
          <div className="context-menu-overlay" onClick={() => setContextMenu(null)} />
          <div className="context-menu" style={{ left: contextMenu.x, top: contextMenu.y }}>
            <div className="context-menu-item" onClick={exportExcel}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
              </svg>
              엑셀 전환
            </div>
          </div>
        </>
      )}
    </>
  );
};


/* ═══════════════════════════════════════════
   탭2: 주간 매출 분석
   ═══════════════════════════════════════════ */
const WeeklyCalendar = ({ data, fmDate, toDate, showMsg }) => {
  const [contextMenu, setContextMenu] = useState(null);

  const { weeks, dayTotals, grandTotal } = useMemo(() => {
    if (!data?.length) return { weeks: [], dayTotals: new Array(7).fill(0), grandTotal: 0 };

    const startDate = new Date(fmDate + 'T00:00:00');
    const endDate = new Date(toDate + 'T00:00:00');
    const startDow = startDate.getDay();

    const amtMap = {};
    data.forEach(r => {
      const dateStr = typeof r.bsn_dt === 'string' ? r.bsn_dt.slice(0, 10) : '';
      amtMap[dateStr] = r.day_amt || 0;
    });

    const rows = [];
    let currentDate = new Date(startDate);
    let week = new Array(7).fill(null);
    let dow = startDow;
    let weekNum = 1;

    while (currentDate <= endDate) {
      const dateStr = currentDate.toISOString().slice(0, 10);
      const mmdd = `${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(currentDate.getDate()).padStart(2, '0')}`;
      week[dow] = { date: dateStr, mmdd, amt: amtMap[dateStr] || 0 };
      dow++;
      if (dow === 7) {
        rows.push({ weekNum, cells: week });
        week = new Array(7).fill(null);
        dow = 0;
        weekNum++;
      }
      currentDate.setDate(currentDate.getDate() + 1);
    }
    if (dow > 0) rows.push({ weekNum, cells: week });

    const totals = new Array(7).fill(0);
    let total = 0;
    rows.forEach(row => {
      row.cells.forEach((cell, i) => {
        if (cell) { totals[i] += cell.amt; total += cell.amt; }
      });
    });

    return { weeks: rows, dayTotals: totals, grandTotal: total };
  }, [data, fmDate, toDate]);

  /* 엑셀 내보내기 */
  const exportExcel = () => {
    setContextMenu(null);
    if (!data?.length) { showMsg('데이터가 없습니다.'); return; }
    const header = ['주차', ...DAY_NAMES_EN, 'Total'];
    const rows = [];
    weeks.forEach(w => {
      rows.push([`${w.weekNum}주차`, ...w.cells.map(c => c?.mmdd || '')]);
      const amtRow = ['금액', ...w.cells.map(c => c?.amt || 0)];
      amtRow.push(w.cells.reduce((s, c) => s + (c?.amt || 0), 0));
      rows.push(amtRow);
    });
    rows.push(['총 금액', ...dayTotals, grandTotal]);
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '주간매출');
    if (!canSaveFile()) return;   // [CCSFG] 파일 저장 권한 (fileSavePerm.js)
    XLSX.writeFile(wb, `주간매출_${fmDate}_${toDate}.xlsx`);
  };

  const onContext = (e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY }); };

  if (!data || data.length === 0) {
    return <div className="cal-empty">조회 버튼을 눌러 데이터를 조회하세요.</div>;
  }

  return (
    <>
      <div className="cal-wrap" onContextMenu={onContext}>
        <div className="week-grid">
          {/* 헤더 */}
          <div className="week-hdr label-col"></div>
          {DAY_NAMES_EN.map((name, i) => (
            <div key={i} className={`week-hdr ${dayClass(i)}`}>{name}</div>
          ))}
          <div className="week-hdr total-col">Total</div>

          {/* 주차별 행 */}
          {weeks.map((w, wi) => {
            const weekTotal = w.cells.reduce((s, c) => s + (c?.amt || 0), 0);
            return (
              <React.Fragment key={wi}>
                {/* 주차 라벨 */}
                <div className="week-label">{w.weekNum}주차</div>
                {/* 날짜 행 */}
                {w.cells.map((cell, di) => (
                  <div key={`d${di}`} className={`week-date-cell ${dayClass(di)} ${!cell ? 'empty' : ''}`}>
                    {cell?.mmdd || ''}
                  </div>
                ))}
                {/* Total */}
                <div className="week-total-cell">{numFmt(weekTotal)}</div>
                {/* 금액 행 */}
                {w.cells.map((cell, di) => (
                  <div key={`a${di}`} className={`week-amt-cell ${!cell ? 'empty' : ''}`}>
                    {cell ? numFmt(cell.amt) : ''}
                  </div>
                ))}
              </React.Fragment>
            );
          })}

          {/* 합계 푸터 */}
          <div className="week-footer-label">합계</div>
          {dayTotals.map((t, i) => (
            <div key={i} className="week-footer-amt">{numFmt(t)}</div>
          ))}
          <div className="week-footer-grand">{numFmt(grandTotal)}</div>
        </div>
      </div>

      {/* 우클릭 메뉴 */}
      {contextMenu && (
        <>
          <div className="context-menu-overlay" onClick={() => setContextMenu(null)} />
          <div className="context-menu" style={{ left: contextMenu.x, top: contextMenu.y }}>
            <div className="context-menu-item" onClick={exportExcel}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
              </svg>
              엑셀 전환
            </div>
          </div>
        </>
      )}
    </>
  );
};


/* ═══════════════════════════════════════════
   메인 화면 컴포넌트
   ═══════════════════════════════════════════ */
const BsnMstMonth = ({ user, onClose }) => {
  const { apiFetch } = useAbort();

  const [alertMsg, setAlertMsg] = useState('');
  const showMsg = (msg) => setAlertMsg(msg);

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '',
    s_id: user?.s_id || '',
    b_id: user?.b_id || '',
    shop_id: user?.shop_id || 'ALL',
  });

  const [activeTab, setActiveTab] = useState(1);
  const [month, setMonth] = useState(getMonthStr());
  const [dates, setDates] = useState(getDefaultDates());

  const [monthlyData, setMonthlyData] = useState([]);
  const [weeklyData, setWeeklyData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }

    setLoading(true);
    try {
      if (activeTab === 1) {
        const fm = month + '-01';
        const to = getMonthLastDay(month);
        const json = await apiFetch('/api/bsn-mst-month/monthly', {
          h_id: filters.h_id, s_id: filters.s_id,
          shop_id: filters.shop_id === 'ALL' ? '' : filters.shop_id,
          fm_date: fm, to_date: to,
        });
        if (!json) return;
        setMonthlyData(json.data || []);
      } else {
        const json = await apiFetch('/api/bsn-mst-month/weekly', {
          h_id: filters.h_id, s_id: filters.s_id,
          shop_id: filters.shop_id === 'ALL' ? '' : filters.shop_id,
          fm_date: dates.fromDate, to_date: dates.toDate,
        });
        if (!json) return;
        setWeeklyData(json.data || []);
      }
      setSearched(true);
    } catch (err) {
      showMsg('매출 조회 중 오류가 발생했습니다.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [activeTab, filters, month, dates]);

  const onButton = useCallback((action) => {
    if (action === 'search') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.'); return; }
      doSearch();
    }
    else if (action === 'close') onClose?.();
  }, [doSearch, onClose, filters.s_id]);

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
        {activeTab === 1 ? (
          <MonthPicker value={month} onChange={setMonth} label="기준월" />
        ) : (
          <DateRangePicker
            fromDate={dates.fromDate}
            toDate={dates.toDate}
            onChange={setDates}
            label="기간"
          />
        )}
      </PageToolbar>

      {/* ── 탭 ── */}
      <div className="cal-tabs">
        <button className={`cal-tab ${activeTab === 1 ? 'active' : ''}`} onClick={() => setActiveTab(1)}>
          월별 매출 분석
        </button>
        <button className={`cal-tab ${activeTab === 2 ? 'active' : ''}`} onClick={() => setActiveTab(2)}>
          주간(기간별) 매출 분석
        </button>
      </div>

      {/* ── 탭 본문 ── */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {activeTab === 1 ? (
          <MonthlyCalendar data={monthlyData} month={month} showMsg={showMsg} />
        ) : (
          <WeeklyCalendar data={weeklyData} fmDate={dates.fromDate} toDate={dates.toDate} showMsg={showMsg} />
        )}
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstMonth;
