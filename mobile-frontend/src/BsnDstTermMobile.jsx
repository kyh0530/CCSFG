import { useState, useCallback, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { numFmt, shortDate, BRAND, today, monthStart } from './mobileUtils';
import { useAbort } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * BsnDstTermMobile – 할인 조회 (모바일)
 * API: GET /api/bsn-dst-term/tab2-day
 * 메뉴 ID: m_bsn_dst_term
 *
 * PC Tab2(일간 할인 분석)만 사용, 그리드 리포트 형식
 */

const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
const weekdayFmt = (v) => {
  if (!v) return '';
  const d = new Date(v);
  return isNaN(d.getTime()) ? '' : DAY_NAMES[d.getDay()];
};

const BsnDstTermMobile = ({ user, onBack, onMenuOpen }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ fromDate: monthStart(), toDate: today() });
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [data, setData] = useState([]);

  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true); setSearched(true);
    try {
      const rows = await apiFetch('/api/bsn-dst-term/tab2-day', {
        h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL',
        sbd_st: 'A',
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!rows) return; // aborted
      rows.forEach(r => { r.cal_weekday = weekdayFmt(r.bsn_dt); });
      setData(rows);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

  /* 합계 */
  const totals = useMemo(() => data.reduce((acc, r) => ({
    sdd_ea_cnt:     acc.sdd_ea_cnt     + (Number(r.sdd_ea_cnt) || 0),
    sdd_ea_amt_ttl: acc.sdd_ea_amt_ttl + (Number(r.sdd_ea_amt_ttl) || 0),
    sdd_tt_cnt:     acc.sdd_tt_cnt     + (Number(r.sdd_tt_cnt) || 0),
    sdd_tt_amt_ttl: acc.sdd_tt_amt_ttl + (Number(r.sdd_tt_amt_ttl) || 0),
    sbd_cnt:        acc.sbd_cnt        + (Number(r.sbd_cnt) || 0),
    sbd_real_amt:   acc.sbd_real_amt   + (Number(r.sbd_real_amt) || 0),
  }), { sdd_ea_cnt: 0, sdd_ea_amt_ttl: 0, sdd_tt_cnt: 0, sdd_tt_amt_ttl: 0, sbd_cnt: 0, sbd_real_amt: 0 }), [data]);

  /* 컬럼 정의 */
  const cols = [
    { key: 'bsn_dt',         label: '일자',       width: 58,  align: 'center', fmt: (v) => shortDate(v) },
    { key: 'cal_weekday',    label: '요일',       width: 34,  align: 'center',
      style: (row) => {
        const d = new Date(row.bsn_dt);
        if (isNaN(d.getTime())) return {};
        if (d.getDay() === 0) return { color: '#ef4444' };
        if (d.getDay() === 6) return { color: '#3b82f6' };
        return {};
      }},
    { key: 'sdd_ea_cnt',     label: '상품횟수', width: 56,  align: 'right',  num: true },
    { key: 'sdd_ea_amt_ttl', label: '상품할인', width: 76,  align: 'right',  num: true },
    { key: 'sdd_tt_cnt',     label: '주문횟수', width: 56,  align: 'right',  num: true },
    { key: 'sdd_tt_amt_ttl', label: '주문할인', width: 76,  align: 'right',  num: true },
    { key: 'sbd_cnt',        label: '합계횟수', width: 56,  align: 'right',  num: true },
    { key: 'sbd_real_amt',   label: '할인합계', width: 76,  align: 'right',  num: true },
  ];
  const totalWidth = cols.reduce((s, c) => s + c.width, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%',
                  background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar
        user={user} title="할인 조회" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="range" dates={dates} onDateChange={setDates}
      />

      {/* 콘텐츠 영역 */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {loading && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: 14 }}>
            조회 중...
          </div>
        )}

        {!loading && !searched && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: 14 }}>
            조회 버튼을 눌러 데이터를 조회하세요.
          </div>
        )}

        {!loading && searched && data.length === 0 && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: 14 }}>
            조회 결과가 없습니다.
          </div>
        )}

        {!loading && data.length > 0 && (
          <>
            {/* 그리드 리포트 (좌우 스크롤) */}
            <div style={{ flex: 1, overflowY: 'auto', overflowX: 'auto',
                          WebkitOverflowScrolling: 'touch', padding: '4px 8px 0' }}>
              <table style={{ minWidth: totalWidth, borderCollapse: 'collapse', fontSize: 11, width: '100%' }}>
                <thead>
                  <tr>
                    {cols.map((c) => (
                      <th key={c.key} style={{ ...st.th, width: c.width }}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.map((row, idx) => (
                    <tr key={idx}>
                      {cols.map((c) => {
                        const val = row[c.key];
                        const display = c.fmt ? c.fmt(val) : (c.num ? numFmt(val) : (val ?? ''));
                        const extraStyle = c.style ? c.style(row) : {};
                        return (
                          <td key={c.key} style={{ ...st.td, textAlign: c.align || 'left', ...extraStyle }}>
                            {display}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 합계 바 - 하단 고정 */}
            <div style={st.summaryBar}>
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>건수</span>
                <span style={st.summaryValue}>{numFmt(data.length)}</span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>상품할인</span>
                <span style={st.summaryValue}>{numFmt(totals.sdd_ea_amt_ttl)}</span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>주문할인</span>
                <span style={st.summaryValue}>{numFmt(totals.sdd_tt_amt_ttl)}</span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>합계</span>
                <span style={st.summaryValue}>{numFmt(totals.sbd_real_amt)}</span>
              </div>
            </div>
          </>
        )}
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnDstTermMobile;

/* ── 스타일 ── */
const st = {
  summaryBar: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-around',
    background: '#fff', padding: '10px 8px',
    borderTop: '1px solid #e5e7eb', flexShrink: 0,
    paddingBottom: 'calc(10px + env(safe-area-inset-bottom))',
  },
  summaryItem: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
  },
  summaryLabel: { fontSize: 10, color: '#9ca3af', fontWeight: 500 },
  summaryValue: { fontSize: 14, fontWeight: 700, color: '#111827' },
  summaryDivider: { width: 1, height: 28, background: '#e5e7eb' },

  th: {
    padding: '6px 4px', fontWeight: 700, fontSize: 10,
    textAlign: 'center', whiteSpace: 'nowrap',
    background: '#f0f2f5', borderBottom: '2px solid #d1d5db',
    color: '#374151', position: 'sticky', top: 0,
  },
  td: {
    padding: '5px 4px', fontSize: 11, whiteSpace: 'nowrap',
    borderBottom: '1px solid #e5e7eb', color: '#111827',
    background: '#fff',
  },
};
