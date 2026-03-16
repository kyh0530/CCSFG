import { useState, useCallback, useMemo } from 'react';
import MobileToolbar from './MobileToolbar';
import { numFmt, BRAND, today, monthStart, COLORS } from './mobileUtils';
import { useAbort } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * SttBsnCrgMobile – 결제 조회 (모바일)
 * API: GET /api/stt_bsn_crg/tab1-term
 * 메뉴 ID: m_stt_bsn_crg
 */

/* 결제수단별 아이콘/색상 매핑 */
const CRG_META = {
  '현금':       { icon: '💵', color: '#16a34a' },
  '신용카드':   { icon: '💳', color: '#2563eb' },
  '수표':       { icon: '📄', color: '#6b7280' },
  '상품권':     { icon: '🎫', color: '#f59e0b' },
  '식권':       { icon: '🍽️', color: '#ea580c' },
  '포인트':     { icon: '🅿️', color: '#8b5cf6' },
  '한국선불카드': { icon: '💳', color: '#0891b2' },
  '미수':       { icon: '📋', color: '#ef4444' },
  '적립금':     { icon: '🏷️', color: '#ec4899' },
  '선불카드':   { icon: '💳', color: '#06b6d4' },
  '온라인':     { icon: '🌐', color: '#6366f1' },
  '고객포인트': { icon: '⭐', color: '#d97706' },
  '카카오페이': { icon: '💛', color: '#fee500' },
  'T-Money':    { icon: '🚌', color: '#0ea5e9' },
};
const defaultMeta = { icon: '💰', color: '#9ca3af' };

const SttBsnCrgMobile = ({ user, onBack, onMenuOpen }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates]       = useState({ fromDate: monthStart(), toDate: today() });
  const [data, setData]         = useState([]);
  const [loading, setLoading]   = useState(false);
  const [searched, setSearched] = useState(false);
  const [expandIdx, setExpandIdx] = useState(null);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    setLoading(true); setSearched(true); setExpandIdx(null);
    try {
      const data = await apiFetch('/api/stt_bsn_crg/tab1-term', {
        h_id, s_id: filters.s_id || '', b_id: filters.b_id || '',
        shop_id: filters.shop_id || 'ALL',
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

  /* ── 매장별 그룹핑 ── */
  const grouped = useMemo(() => {
    const map = new Map();
    data.forEach(row => {
      const key = row.shop_id || '';
      if (!map.has(key)) {
        map.set(key, { shop_id: key, shop_nm: row.shop_shop_nm || key, items: [] });
      }
      map.get(key).items.push(row);
    });
    return [...map.values()];
  }, [data]);

  /* ── 전체 합계 ── */
  const totals = useMemo(() => data.reduce((acc, r) => {
    acc.sbc_real_amt += Number(r.sbc_real_amt) || 0;
    acc.sbc_cnt     += Number(r.sbc_cnt) || 0;
    acc.sbc_odr_cnt += Number(r.sbc_odr_cnt) || 0;
    return acc;
  }, { sbc_real_amt: 0, sbc_cnt: 0, sbc_odr_cnt: 0 }), [data]);

  return (
    <div style={st.root}>
      <MobileToolbar
        user={user} title="결제 조회" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="range" dates={dates} onDateChange={setDates}
      />

      {/* 합계 바 */}
      {searched && data.length > 0 && (
        <div style={st.summaryBar}>
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>실결제</span>
            <span style={{ ...st.summaryValue, color: BRAND, fontWeight: 700 }}>{numFmt(totals.sbc_real_amt)}</span>
          </div>
          <div style={st.summaryDivider} />
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>건수</span>
            <span style={st.summaryValue}>{numFmt(totals.sbc_cnt)}</span>
          </div>
          <div style={st.summaryDivider} />
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>주문수</span>
            <span style={st.summaryValue}>{numFmt(totals.sbc_odr_cnt)}</span>
          </div>
          <div style={st.summaryDivider} />
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>매장수</span>
            <span style={st.summaryValue}>{grouped.length}</span>
          </div>
        </div>
      )}

      {/* 리스트 */}
      <div style={st.scrollArea}>
        {loading ? (
          <div style={st.emptyWrap}>
            <div style={st.spinner} />
            <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 중...</span>
            <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
          </div>
        ) : !searched ? (
          <div style={st.emptyWrap}>
            <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</span>
          </div>
        ) : data.length === 0 ? (
          <div style={st.emptyWrap}>
            <span style={{ color: '#9ca3af', fontSize: 13 }}>조회 결과가 없습니다.</span>
          </div>
        ) : (
          grouped.map((shop, idx) => {
            const isOpen = expandIdx === idx;
            const shopTotal = shop.items.reduce((a, r) => {
              a.real += Number(r.sbc_real_amt) || 0;
              a.cnt  += Number(r.sbc_cnt) || 0;
              return a;
            }, { real: 0, cnt: 0 });

            return (
              <div key={shop.shop_id} style={st.card} onClick={() => setExpandIdx(isOpen ? null : idx)}>
                {/* 카드 상단: 매장명 + 합계 */}
                <div style={st.cardTop}>
                  <div style={st.cardLeft}>
                    <span style={st.cardShopNm}>{shop.shop_nm}</span>
                    <span style={st.cardShopId}>{shop.shop_id}</span>
                  </div>
                  <span style={st.cardAmt}>{numFmt(shopTotal.real)}원</span>
                </div>

                {/* 결제수단 요약 바 (비율 차트) */}
                <div style={st.barWrap}>
                  {shopTotal.real > 0 && shop.items.filter(r => (Number(r.sbc_real_amt) || 0) > 0).map((r, i) => {
                    const amt = Number(r.sbc_real_amt) || 0;
                    const pct = (amt / shopTotal.real) * 100;
                    if (pct < 1) return null;
                    const meta = CRG_META[r.sbc_kd_st] || defaultMeta;
                    return (
                      <div key={i} style={{
                        height: 6, borderRadius: 3,
                        background: meta.color,
                        width: `${pct}%`,
                        minWidth: pct > 0 ? 4 : 0,
                      }} />
                    );
                  })}
                </div>

                {/* 결제수단 태그 요약 */}
                <div style={st.tagRow}>
                  {shop.items.filter(r => (Number(r.sbc_real_amt) || 0) !== 0).map((r, i) => {
                    const meta = CRG_META[r.sbc_kd_st] || defaultMeta;
                    return (
                      <span key={i} style={{ ...st.tag, background: `${meta.color}14`, color: meta.color }}>
                        {r.sbc_kd_st} {numFmt(r.sbc_real_amt)}
                      </span>
                    );
                  })}
                </div>

                {/* 확장 상세 */}
                {isOpen && (
                  <div style={st.expandArea}>
                    {shop.items.map((r, i) => {
                      const meta = CRG_META[r.sbc_kd_st] || defaultMeta;
                      const realAmt = Number(r.sbc_real_amt) || 0;
                      const pct = shopTotal.real > 0 ? ((realAmt / shopTotal.real) * 100).toFixed(1) : '0.0';
                      return (
                        <div key={i} style={st.detailCard}>
                          <div style={st.detailHeader}>
                            <div style={st.detailLeft}>
                              <span style={{ fontSize: 16 }}>{meta.icon}</span>
                              <span style={{ ...st.detailName, color: meta.color }}>{r.sbc_kd_st}</span>
                              <span style={st.detailPct}>{pct}%</span>
                            </div>
                            <span style={{ ...st.detailAmt, color: realAmt < 0 ? '#ef4444' : '#111827' }}>
                              {numFmt(realAmt)}
                            </span>
                          </div>
                          <div style={st.detailGrid}>
                            <div style={st.detailCell}>
                              <span style={st.detailCellLabel}>발생금액</span>
                              <span style={st.detailCellValue}>{numFmt(r.sbc_gnr_amt)}</span>
                            </div>
                            <div style={st.detailCell}>
                              <span style={st.detailCellLabel}>취소금액</span>
                              <span style={{ ...st.detailCellValue, color: Number(r.sbc_ccl_amt) ? '#ef4444' : '#111827' }}>
                                {numFmt(r.sbc_ccl_amt)}
                              </span>
                            </div>
                            <div style={st.detailCell}>
                              <span style={st.detailCellLabel}>영업일수</span>
                              <span style={st.detailCellValue}>{numFmt(r.bsn_dt)}</span>
                            </div>
                            <div style={st.detailCell}>
                              <span style={st.detailCellLabel}>건수</span>
                              <span style={st.detailCellValue}>{numFmt(r.sbc_cnt)}</span>
                            </div>
                            <div style={st.detailCell}>
                              <span style={st.detailCellLabel}>주문수</span>
                              <span style={st.detailCellValue}>{numFmt(r.sbc_odr_cnt)}</span>
                            </div>
                            <div style={st.detailCell}>
                              <span style={st.detailCellLabel}>승인</span>
                              <span style={st.detailCellValue}>{numFmt(r.sbc_apv_cnt)}</span>
                            </div>
                            <div style={st.detailCell}>
                              <span style={st.detailCellLabel}>미승인</span>
                              <span style={{ ...st.detailCellValue, color: Number(r.sbc_apv_mkr_cnt) ? '#f59e0b' : '#111827' }}>
                                {numFmt(r.sbc_apv_mkr_cnt)}
                              </span>
                            </div>
                            <div style={st.detailCell}>
                              <span style={st.detailCellLabel}>취소건</span>
                              <span style={{ ...st.detailCellValue, color: Number(r.sbc_ccl_cnt) ? '#ef4444' : '#111827' }}>
                                {numFmt(r.sbc_ccl_cnt)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div style={st.expandIndicator}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                    stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                    style={{ transition: 'transform 0.2s', transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </div>
              </div>
            );
          })
        )}
        <div style={{ height: 'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnCrgMobile;

const st = {
  root: { display: 'flex', flexDirection: 'column', height: '100%', background: '#f4f6f9', fontFamily: "'Pretendard','Apple SD Gothic Neo',sans-serif" },
  summaryBar: { display: 'flex', alignItems: 'center', justifyContent: 'space-around', background: '#fff', padding: '10px 12px', borderBottom: '1px solid #e5e7eb', flexShrink: 0 },
  summaryItem: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 },
  summaryLabel: { fontSize: 10, color: '#9ca3af', fontWeight: 500 },
  summaryValue: { fontSize: 14, fontWeight: 700, color: '#111827' },
  summaryDivider: { width: 1, height: 28, background: '#e5e7eb' },
  scrollArea: { flex: 1, overflowY: 'auto', padding: '8px 12px 0', WebkitOverflowScrolling: 'touch' },
  card: { background: '#fff', borderRadius: 12, padding: '12px 14px 8px', marginBottom: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.06)', cursor: 'pointer' },
  cardTop: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  cardLeft: { display: 'flex', alignItems: 'center', gap: 6 },
  cardShopNm: { fontSize: 14, fontWeight: 700, color: '#111827' },
  cardShopId: { fontSize: 11, color: '#9ca3af', fontWeight: 500 },
  cardAmt: { fontSize: 16, fontWeight: 700, color: '#111827' },
  barWrap: { display: 'flex', gap: 2, marginBottom: 8, borderRadius: 3, overflow: 'hidden' },
  tagRow: { display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 4 },
  tag: { fontSize: 10, fontWeight: 600, padding: '2px 6px', borderRadius: 6, whiteSpace: 'nowrap' },
  expandIndicator: { textAlign: 'center', paddingTop: 2 },
  expandArea: { marginTop: 8, paddingTop: 8, borderTop: '1px solid #f3f4f6', display: 'flex', flexDirection: 'column', gap: 8 },
  detailCard: { background: '#f9fafb', borderRadius: 8, padding: '10px 12px' },
  detailHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  detailLeft: { display: 'flex', alignItems: 'center', gap: 6 },
  detailName: { fontSize: 13, fontWeight: 700 },
  detailPct: { fontSize: 11, color: '#9ca3af', fontWeight: 500 },
  detailAmt: { fontSize: 14, fontWeight: 700 },
  detailGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '6px 8px' },
  detailCell: { display: 'flex', flexDirection: 'column', gap: 1 },
  detailCellLabel: { fontSize: 10, color: '#9ca3af' },
  detailCellValue: { fontSize: 12, fontWeight: 600, color: '#111827' },
  emptyWrap: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 0', gap: 12 },
  spinner: { width: 28, height: 28, borderRadius: '50%', border: '3px solid #e5e7eb', borderTopColor: BRAND, animation: 'spin 0.8s linear infinite' },
};
