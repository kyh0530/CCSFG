import React, { useState, useCallback, useMemo } from 'react';
import MobileToolbar from './MobileToolbar';
import MobileDataGrid from './MobileDataGrid';
import { numFmt, BRAND, today } from './mobileUtils';
import { useAbort } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * BsnMstHqRtvMobile – 전매장 실시간 조회 (모바일)
 * PC: BsnMstHqRtv.jsx 탭1(매장별 매출)만 구현
 * API: GET /api/bsn-mst-hq-rtv/shop-list
 * 메뉴 ID: m_bsn_mst_hq_rtv
 * MobileDataGrid 사용 – 헤더 클릭 정렬 지원
 */

const dateFmt = v => {
  if (!v) return '';
  const s = String(v);
  if (s.length >= 16) return s.slice(5, 10) + ' ' + s.slice(11, 16);
  return s.slice(5, 10);
};

/* ── 컬럼 정의 ── */
const cols = [
  { key: 'shop_shop_nm',  label: '매장명',     width: 90 },
  { key: 'day_min',       label: '첫매출',     width: 74,  align: 'center', fmt: dateFmt },
  { key: 'day_max',       label: '최종',       width: 74,  align: 'center', fmt: dateFmt },
  { key: 'sb_amt',        label: '총금액',     width: 80,  align: 'right', num: true },
  { key: 'cal_dst_amt',   label: '할인',       width: 68,  align: 'right', num: true },
  { key: 'sb_ord_cnt',    label: '빌수',       width: 44,  align: 'right', num: true },
  { key: 'cal_avg_amt',   label: '빌단가',     width: 68,  align: 'right', num: true },
  { key: 'cal_real_amt',  label: '매출금액',   width: 86,  align: 'right', num: true, highlight: true },
  { key: 'sb_rcb_amt',    label: '결제금액',   width: 86,  align: 'right', num: true },
  { key: 'sb_cash_amt',   label: '현금',       width: 68,  align: 'right', num: true },
  { key: 'sb_crt_amt',    label: '카드',       width: 68,  align: 'right', num: true },
  { key: 'sb_vos_amt',    label: '공급가액',   width: 76,  align: 'right', num: true },
  { key: 'sb_tax_amt',    label: '부가세',     width: 68,  align: 'right', num: true },
  { key: 'sb_vcr_amt',    label: '상품권',     width: 64,  align: 'right', num: true },
  { key: 'sb_oln_amt',    label: '온라인',     width: 64,  align: 'right', num: true },
  { key: 'sb_pnt_amt',    label: '간편결제',   width: 64,  align: 'right', num: true },
];

const BsnMstHqRtvMobile = ({ user, onBack, onMenuOpen }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ date: today() });
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    setLoading(true); setSearched(true);
    try {
      const rows = await apiFetch('/api/bsn-mst-hq-rtv/shop-list', {
        h_id, s_id: filters.s_id || '', b_id: filters.b_id || '',
        shop_id: filters.shop_id || 'ALL', bsn_dt: dates.date,
      });
      if (!rows) { setData([]); return; } // aborted
      setData(rows.map(r => {
        const calRealAmt = (Number(r.sb_real_amt) || 0) - (Number(r.sb_dst_amt) || 0);
        const calDstAmt = (Number(r.sb_gd_dst_amt) || 0) + (Number(r.sb_dst_amt) || 0);
        const ordCnt = Number(r.sb_ord_cnt) || 0;
        return {
          ...r,
          cal_real_amt: calRealAmt,
          cal_dst_amt: calDstAmt,
          cal_avg_amt: ordCnt > 0 ? Math.round(calRealAmt / ordCnt) : 0,
        };
      }));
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
        user={user} title="전매장 실시간 현황" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="single" dates={dates} onDateChange={setDates}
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

        {!loading && searched && (
          <MobileDataGrid
            columns={cols}
            data={data}
            emptyMessage="조회 결과가 없습니다."
            stickyFirstCol
          />
        )}

        {/* 합계 바 - 하단 고정 */}
        {!loading && data.length > 0 && (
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
              <span style={st.summaryLabel}>빌수</span>
              <span style={st.summaryValue}>{numFmt(totals.sb_ord_cnt)}</span>
            </div>
          </div>
        )}
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnMstHqRtvMobile;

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
  emptyWrap: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 0', gap: 12 },
  spinner: { width: 28, height: 28, borderRadius: '50%', border: '3px solid #e5e7eb', borderTopColor: BRAND, animation: 'spin 0.8s linear infinite' },
};
