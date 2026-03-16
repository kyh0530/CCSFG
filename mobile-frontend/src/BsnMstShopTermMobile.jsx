import React, { useState, useCallback, useMemo } from 'react';
import MobileToolbar from './MobileToolbar';
import { numFmt, BRAND, today, monthStart } from './mobileUtils';
import { useAbort } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * BsnMstShopTermMobile – 본사 기간매출 조회 (모바일)
 * PC: BsnMstShopTerm.jsx 탭1(매장별 매출 기간)만 구현
 * API: GET /api/bsn-mst-shop-term/shop-term
 * 메뉴 ID: m_bsn_mst_shop_term_rtv
 * 그리드 리포트 형식 + 좌우 스크롤
 */

const dateFmt = v => v ? String(v).slice(0, 10) : '';

/* ── 컬럼 정의 ── */
const cols = [
  { key: 'shop_nm',       label: '매장명',     width: 90 },
  { key: 'day_cnt',       label: '판매일',     width: 44,  align: 'right', num: true },
  { key: 'day_min',       label: '최초',       width: 68,  align: 'center', fmt: v => dateFmt(v).slice(5) },
  { key: 'day_max',       label: '최종',       width: 68,  align: 'center', fmt: v => dateFmt(v).slice(5) },
  { key: 'sb_amt',        label: '총금액',     width: 80,  align: 'right', num: true },
  { key: 'sb_dst_amt',    label: '주문할인',   width: 68,  align: 'right', num: true },
  { key: 'sb_gd_dst_amt', label: '상품할인',   width: 68,  align: 'right', num: true },
  { key: 'cal_real_amt',  label: '매출금액',   width: 86,  align: 'right', num: true, highlight: true },
  { key: 'sb_rcb_amt',    label: '결제금액',   width: 86,  align: 'right', num: true },
  { key: 'sb_cash_amt',   label: '현금',       width: 68,  align: 'right', num: true },
  { key: 'sb_crt_amt',    label: '카드',       width: 68,  align: 'right', num: true },
  { key: 'sb_ord_cnt',    label: '주문수',     width: 48,  align: 'right', num: true },
  { key: 'sb_vos_amt',    label: '공급가액',   width: 76,  align: 'right', num: true },
  { key: 'sb_tax_amt',    label: '부가세',     width: 68,  align: 'right', num: true },
  { key: 'sb_vcr_amt',    label: '상품권',     width: 64,  align: 'right', num: true },
  { key: 'sb_oln_amt',    label: '온라인',     width: 64,  align: 'right', num: true },
  { key: 'sb_pnt_amt',    label: '기타페이',   width: 64,  align: 'right', num: true },
];
const totalWidth = cols.reduce((s, c) => s + c.width, 0);

const BsnMstShopTermMobile = ({ user, onBack, onMenuOpen }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ fromDate: monthStart(), toDate: today() });
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    setLoading(true); setSearched(true);
    try {
      const rows = await apiFetch('/api/bsn-mst-shop-term/shop-term', {
        h_id, s_id: filters.s_id || '', b_id: filters.b_id || '',
        shop_id: filters.shop_id || 'ALL',
        fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!rows) { setData([]); return; } // aborted
      setData(rows.map(r => ({
        ...r,
        cal_real_amt: (Number(r.sb_real_amt) || 0) - (Number(r.sb_dst_amt) || 0),
      })));
    } catch (e) { showMsg('조회 오류: ' + e.message, 'error'); setData([]); }
    finally { setLoading(false); }
  }, [filters, dates, user]);

  /* ── 합계 ── */
  const totals = useMemo(() => data.reduce((acc, r) => {
    acc.cal_real_amt += r.cal_real_amt || 0;
    acc.sb_rcb_amt += Number(r.sb_rcb_amt) || 0;
    acc.sb_ord_cnt += Number(r.sb_ord_cnt) || 0;
    return acc;
  }, { cal_real_amt: 0, sb_rcb_amt: 0, sb_ord_cnt: 0 }), [data]);

  return (
    <div style={st.root}>
      <MobileToolbar
        user={user} title="본사 기간매출 조회" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="range" dates={dates} onDateChange={setDates}
        skipValidation
      />

      {/* 콘텐츠 영역 */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {loading && (
          <div style={st.emptyWrap}>
            <div style={st.spinner} />
            <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 중...</span>
            <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
          </div>
        )}

        {!loading && !searched && (
          <div style={st.emptyWrap}>
            <span style={{ color: '#9ca3af', fontSize: 13 }}>🔍 조회 버튼을 눌러 데이터를 조회하세요.</span>
          </div>
        )}

        {!loading && searched && data.length === 0 && (
          <div style={st.emptyWrap}>
            <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 결과가 없습니다.</span>
          </div>
        )}

        {!loading && data.length > 0 && (
          <>
            {/* 그리드 리포트 (좌우 스크롤) */}
            <div style={{ flex: 1, overflowY: 'auto', overflowX: 'auto',
                          WebkitOverflowScrolling: 'touch', padding: '4px 0 0' }}>
              <table style={{ minWidth: totalWidth, borderCollapse: 'separate', borderSpacing: 0, fontSize: 11, width: '100%' }}>
                <thead>
                  <tr>
                    {cols.map((c, ci) => (
                      <th key={c.key} style={{ ...st.th, width: c.width, ...(ci === 0 ? st.stickyTh : {}) }}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.map((row, idx) => (
                    <tr key={idx}>
                      {cols.map((c, ci) => {
                        const val = row[c.key];
                        const display = c.fmt ? c.fmt(val) : (c.num ? numFmt(val) : (val ?? ''));
                        return (
                          <td key={c.key} style={{
                            ...st.td,
                            textAlign: c.align || 'left',
                            ...(c.highlight ? { color: '#1976d2', fontWeight: 700 } : {}),
                            ...(ci === 0 ? st.stickyTd : {}),
                          }}>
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
                <span style={st.summaryLabel}>{data.length}매장</span>
                <span style={{ ...st.summaryValue, color: BRAND, fontWeight: 700 }}>{numFmt(totals.cal_real_amt)}</span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>결제</span>
                <span style={st.summaryValue}>{numFmt(totals.sb_rcb_amt)}</span>
              </div>
              <div style={st.summaryDivider} />
              <div style={st.summaryItem}>
                <span style={st.summaryLabel}>주문수</span>
                <span style={st.summaryValue}>{numFmt(totals.sb_ord_cnt)}</span>
              </div>
            </div>
          </>
        )}
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstShopTermMobile;

/* ── 스타일 ── */
const st = {
  root: { display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" },
  summaryBar: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-around',
    background: '#fff', padding: '10px 8px',
    borderTop: '1px solid #e5e7eb', flexShrink: 0,
    paddingBottom: 'calc(10px + env(safe-area-inset-bottom))',
  },
  summaryItem: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 },
  summaryLabel: { fontSize: 10, color: '#9ca3af', fontWeight: 500 },
  summaryValue: { fontSize: 14, fontWeight: 700, color: '#111827' },
  summaryDivider: { width: 1, height: 28, background: '#e5e7eb' },
  th: {
    padding: '6px 4px', fontWeight: 700, fontSize: 10,
    textAlign: 'center', whiteSpace: 'nowrap',
    background: '#f0f2f5', borderBottom: '2px solid #d1d5db',
    color: '#374151', position: 'sticky', top: 0, zIndex: 1,
  },
  td: {
    padding: '5px 4px', fontSize: 11, whiteSpace: 'nowrap',
    borderBottom: '1px solid #e5e7eb', color: '#111827',
    background: '#fff',
  },
  stickyTh: {
    position: 'sticky', left: 0, zIndex: 3,
    background: '#f0f2f5', borderRight: '2px solid #d1d5db',
  },
  stickyTd: {
    position: 'sticky', left: 0, zIndex: 1,
    background: '#fff', borderRight: '2px solid #e5e7eb',
  },
  emptyWrap: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 0', gap: 12 },
  spinner: { width: 28, height: 28, borderRadius: '50%', border: '3px solid #e5e7eb', borderTopColor: BRAND, animation: 'spin 0.8s linear infinite' },
};
