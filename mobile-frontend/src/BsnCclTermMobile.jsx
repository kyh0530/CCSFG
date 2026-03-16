import { useState, useCallback, useMemo } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { numFmt, shortDate, BRAND, today, monthStart } from './mobileUtils';
import { useAbort } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * BsnCclTermMobile – 취소 조회 (모바일)
 * API: GET /api/bsn-ccl-term-prt
 * 메뉴 ID: m_bsn_ccl_term
 *
 * PC Tab4(취소 양식)만 사용, 확인란 제거, 인쇄 기능 제거
 * 그리드 리포트 형식 + 좌우 스크롤
 */

/** 시간 포맷: datetime → 'HH:MM' 또는 'DD일 HH:MM' */
const timeFmt = (v) => {
  if (!v) return '';
  const s = String(v);
  const dm = s.match(/(\d{2}).*?(\d{2}):(\d{2})/);
  if (dm) return `${parseInt(dm[1], 10)}일 ${dm[2]}:${dm[3]}`;
  const tm = s.match(/(\d{2}):(\d{2})/);
  return tm ? `${tm[1]}:${tm[2]}` : s;
};

const BsnCclTermMobile = ({ user, onBack, onMenuOpen }) => {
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
  const [timeFilter, setTimeFilter] = useState('00:00');

  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true); setSearched(true);
    try {
      const data = await apiFetch('/api/bsn-ccl-term-prt', {
        h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL',
        shop_st: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!data) return; // aborted
      setData(data);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [filters, dates, user]);

  /* 시간 필터 적용 */
  const filteredData = useMemo(() => {
    if (!timeFilter || timeFilter === '00:00') return data;
    return data.filter((row) => {
      if (row.cal_date && row.cal_date !== '1900-01-01' && !row.cal_date.startsWith('1900-01-01')) return true;
      if (row.cal_time && row.cal_time > timeFilter) return true;
      return false;
    });
  }, [data, timeFilter]);

  /* 합계 */
  const totals = useMemo(() => filteredData.reduce((acc, r) => ({
    bg_qty:     acc.bg_qty     + (Number(r.bg_qty) || 0),
    bg_amt:     acc.bg_amt     + (Number(r.bg_amt) || 0),
    b_rcb_amt:  acc.b_rcb_amt  + (Number(r.b_rcb_amt) || 0),
    b_cash_amt: acc.b_cash_amt + (Number(r.b_cash_amt) || 0),
    b_crt_amt:  acc.b_crt_amt  + (Number(r.b_crt_amt) || 0),
  }), { bg_qty: 0, bg_amt: 0, b_rcb_amt: 0, b_cash_amt: 0, b_crt_amt: 0 }), [filteredData]);

  /* 컬럼 정의 */
  const cols = [
    { key: 'bsn_dt',     label: '일자',     width: 58,  align: 'center', fmt: (v) => shortDate(v) },
    { key: 'bsn_no',     label: '번호',     width: 40,  align: 'center' },
    { key: 'del_nm',     label: '취소사유', width: 90 },
    { key: 'gd_nm',      label: '상품명',   width: 110 },
    { key: 'bg_odr_dt',  label: '주문시간', width: 64,  align: 'center', fmt: timeFmt },
    { key: 'bg_stt_dt',  label: '취소시간', width: 64,  align: 'center', fmt: timeFmt },
    { key: 'bg_qty',     label: '수량',     width: 42,  align: 'right',  num: true },
    { key: 'bg_amt',     label: '취소금액', width: 72,  align: 'right',  num: true },
    { key: 'b_rcb_amt',  label: '결제금액', width: 72,  align: 'right',  num: true },
    { key: 'b_cash_amt', label: '현금',     width: 64,  align: 'right',  num: true },
    { key: 'b_crt_amt',  label: '카드',     width: 64,  align: 'right',  num: true },
  ];
  const totalWidth = cols.reduce((s, c) => s + c.width, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%',
                  background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <MobileToolbar
        user={user} title="취소 조회" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="range" dates={dates} onDateChange={setDates}
      >
        {/* 시간 필터 */}
        <div style={fs.row}>
          <span style={{ fontSize: 12, fontWeight: 600, color: '#374151', whiteSpace: 'nowrap' }}>
            주문~취소 시간범위
          </span>
          <input
            type="time"
            value={timeFilter}
            onChange={(e) => setTimeFilter(e.target.value)}
            style={{
              flex: 1, padding: '5px 8px', fontSize: 13,
              border: '1px solid #d1d5db', borderRadius: 8,
              background: '#fff', color: '#111827',
            }}
          />
        </div>
      </MobileToolbar>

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

        {!loading && searched && filteredData.length === 0 && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af', fontSize: 14 }}>
            조회 결과가 없습니다.
          </div>
        )}

        {!loading && filteredData.length > 0 && (
          <>
            {/* 그리드 리포트 (좌우 스크롤) - 상단 영역 차지 */}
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
                  {filteredData.map((row, idx) => (
                    <tr key={idx}>
                      {cols.map((c) => {
                        const val = row[c.key];
                        const display = c.fmt ? c.fmt(val) : (c.num ? numFmt(val) : (val ?? ''));
                        return (
                          <td key={c.key} style={{ ...st.td, textAlign: c.align || 'left' }}>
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
                <span style={st.summaryValue}>{numFmt(filteredData.length)}</span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>취소금액</span>
                <span style={st.summaryValue}>{numFmt(totals.bg_amt)}</span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>결제금액</span>
                <span style={st.summaryValue}>{numFmt(totals.b_rcb_amt)}</span>
              </div>
            </div>
          </>
        )}
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnCclTermMobile;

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
