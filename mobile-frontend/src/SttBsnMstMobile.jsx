import React, { useState, useCallback } from 'react';
import MobileToolbar from './MobileToolbar';
import { numFmt, BRAND, today, monthStart } from './mobileUtils';
import { useAbort } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * SttBsnMstMobile – 기간매출 분석 (모바일)
 * PC: SttBsnMst.jsx / API: GET /api/stt-bsn-mst
 * 메뉴 ID: m_stt_bsn_mst
 */

const dateFmt = v => v ? String(v).slice(5, 10) : '';
const timeFmt = v => {
  if (!v) return '';
  const m = String(v).match(/(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : '';
};

const SttBsnMstMobile = ({ user, onBack, onMenuOpen }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ fromDate: monthStart(), toDate: today() });
  const [data, setData]       = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [expandIdx, setExpandIdx] = useState(null);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    setLoading(true); setSearched(true); setExpandIdx(null);
    try {
      const rows = await apiFetch('/api/stt-bsn-mst', {
        h_id, s_id: filters.s_id || '', b_id: filters.b_id || '',
        shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
      });
      if (!rows) return; // aborted
      setData((rows || []).map(row => {
        const calRealAmt = (Number(row.sb_real_amt)||0) - (Number(row.sb_dst_amt)||0) + (Number(row.sb_trd_amt)||0);
        const ordCnt = Number(row.sb_ord_cnt) || 0;
        return { ...row, cal_real_amt: calRealAmt, cal_bill_avg: ordCnt > 0 ? Math.round(calRealAmt / ordCnt) : 0 };
      }));
    } catch (e) { showMsg('조회 오류: ' + e.message, 'error'); setData([]); }
    finally { setLoading(false); }
  }, [filters, dates, user]);

  const totals = data.reduce((acc, r) => {
    acc.cal_real_amt += r.cal_real_amt || 0;
    acc.sb_ord_cnt   += Number(r.sb_ord_cnt) || 0;
    acc.sb_vst_cnt   += Number(r.sb_vst_cnt) || 0;
    acc.cnt += 1; return acc;
  }, { cal_real_amt:0, sb_ord_cnt:0, sb_vst_cnt:0, cnt:0 });

  return (
    <div style={st.root}>
      <MobileToolbar
        user={user} title="기간매출 분석" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="range" dates={dates} onDateChange={setDates}
      />

      {/* 합계 바 */}
      {searched && data.length > 0 && (
        <div style={st.summaryBar}>
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>{data.length}일</span>
            <span style={{ ...st.summaryValue, color:BRAND, fontWeight:700 }}>{numFmt(totals.cal_real_amt)}</span>
          </div>
          <div style={st.summaryDivider} />
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>객수</span>
            <span style={st.summaryValue}>{numFmt(totals.sb_vst_cnt)}</span>
          </div>
          <div style={st.summaryDivider} />
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>빌수</span>
            <span style={st.summaryValue}>{numFmt(totals.sb_ord_cnt)}</span>
          </div>
          <div style={st.summaryDivider} />
          <div style={st.summaryItem}>
            <span style={st.summaryLabel}>빌단가</span>
            <span style={st.summaryValue}>{totals.sb_ord_cnt > 0 ? numFmt(Math.round(totals.cal_real_amt / totals.sb_ord_cnt)) : '0'}</span>
          </div>
        </div>
      )}

      {/* 리스트 */}
      <div style={st.scrollArea}>
        {loading ? (
          <div style={st.emptyWrap}>
            <div style={st.spinner} />
            <span style={{ color:'#9ca3af', fontSize:13 }}>조회 중...</span>
            <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
          </div>
        ) : !searched ? (
          <div style={st.emptyWrap}><span style={{ color:'#9ca3af', fontSize:13 }}>🔍 조회 버튼을 눌러 데이터를 조회하세요.</span></div>
        ) : data.length === 0 ? (
          <div style={st.emptyWrap}><span style={{ color:'#9ca3af', fontSize:13 }}>조회 결과가 없습니다.</span></div>
        ) : (
          data.map((row, idx) => {
            const isOpen = expandIdx === idx;
            return (
              <div key={idx} style={st.card} onClick={() => setExpandIdx(isOpen ? null : idx)}>
                <div style={st.cardTop}>
                  <div style={st.cardLeft}>
                    <span style={st.cardDate}>{dateFmt(row.bsn_dt)}</span>
                    {row.shop_nm && <span style={st.cardShop}>{row.shop_nm}</span>}
                  </div>
                  <span style={st.cardAmt}>{numFmt(row.cal_real_amt)}원</span>
                </div>
                <div style={st.cardMetrics}>
                  <span style={st.metric}>객수 {Number(row.sb_vst_cnt)||0}</span>
                  <span style={st.metricDot}>·</span>
                  <span style={st.metric}>빌수 {Number(row.sb_ord_cnt)||0}</span>
                  <span style={st.metricDot}>·</span>
                  <span style={st.metric}>빌단가 {numFmt(row.cal_bill_avg)}</span>
                </div>

                {isOpen && (
                  <div style={st.expandArea}>
                    <div style={st.expandSection}>
                      <div style={st.expandTitle}>💰 매출 내역</div>
                      {[
                        ['총 금액', numFmt(row.sb_amt)],
                        ['단품 할인', '-'+numFmt(row.sb_gd_dst_amt), '#ef4444'],
                        ['주문 할인', '-'+numFmt(row.sb_dst_amt), '#ef4444'],
                        ['취소 금액', '-'+numFmt(row.sb_ccl_amt), '#ef4444'],
                        ['반품 금액', '-'+numFmt(row.sb_rtn_amt), '#ef4444'],
                      ].map(([l,v,c],i) => (
                        <div key={i} style={st.expandRow}>
                          <span style={st.expandLabel}>{l}</span>
                          <span style={{ ...st.expandValue, ...(c ? {color:c} : {}) }}>{v}</span>
                        </div>
                      ))}
                    </div>
                    <div style={st.expandSection}>
                      <div style={st.expandTitle}>💳 결제 수단</div>
                      {[
                        ['현금',   row.sb_cash_amt],
                        ['카드',   row.sb_crt_amt],
                        ['상품권', row.sb_vcr_amt],
                        ['후불',   row.sb_tick_amt],
                        ['간편결제', row.sb_pnt_amt],
                        ['온라인', row.sb_oln_amt],
                        ['선불카드', row.sb_etc_amt],
                      ].filter(([, v]) => Number(v) > 0).map(([l, v], i) => (
                        <div key={i} style={st.expandRow}>
                          <span style={st.expandLabel}>{l}</span>
                          <span style={st.expandValue}>{numFmt(v)}</span>
                        </div>
                      ))}
                    </div>
                    <div style={st.expandSection}>
                      <div style={st.expandTitle}>🕐 운영</div>
                      {[
                        ['개점', timeFmt(row.cret_dt)],
                        ['마감', timeFmt(row.sb_dt)],
                        ['회전율', row.sb_tb_trv_per || '-'],
                        ['봉사료', numFmt(row.sb_svc_crg_amt)],
                      ].map(([l,v],i) => (
                        <div key={i} style={st.expandRow}>
                          <span style={st.expandLabel}>{l}</span>
                          <span style={st.expandValue}>{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div style={st.expandIndicator}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                    stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                    style={{ transition:'transform 0.2s', transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </div>
              </div>
            );
          })
        )}
        <div style={{ height:'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SttBsnMstMobile;

const st = {
  root: { display:'flex', flexDirection:'column', height:'100%', background:'#f4f6f9', fontFamily:"'Pretendard','Apple SD Gothic Neo',sans-serif" },
  summaryBar: { display:'flex', alignItems:'center', justifyContent:'space-around', background:'#fff', padding:'10px 12px', borderBottom:'1px solid #e5e7eb', flexShrink:0 },
  summaryItem: { display:'flex', flexDirection:'column', alignItems:'center', gap:2 },
  summaryLabel: { fontSize:10, color:'#9ca3af', fontWeight:500 },
  summaryValue: { fontSize:14, fontWeight:700, color:'#111827' },
  summaryDivider: { width:1, height:28, background:'#e5e7eb' },
  scrollArea: { flex:1, overflowY:'auto', padding:'8px 12px 0', WebkitOverflowScrolling:'touch' },
  card: { background:'#fff', borderRadius:12, padding:'12px 14px 8px', marginBottom:8, boxShadow:'0 1px 3px rgba(0,0,0,0.06)', cursor:'pointer' },
  cardTop: { display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:6 },
  cardLeft: { display:'flex', alignItems:'center', gap:8 },
  cardDate: { fontSize:14, fontWeight:700, color:'#111827' },
  cardShop: { fontSize:11, color:'#6b7280', fontWeight:500 },
  cardAmt: { fontSize:16, fontWeight:700, color:'#111827' },
  cardMetrics: { display:'flex', alignItems:'center', gap:4, marginBottom:4 },
  metric: { fontSize:11, color:'#6b7280' },
  metricDot: { fontSize:11, color:'#d1d5db' },
  expandIndicator: { textAlign:'center', paddingTop:2 },
  expandArea: { marginTop:8, paddingTop:8, borderTop:'1px solid #f3f4f6' },
  expandSection: { marginBottom:12 },
  expandTitle: { fontSize:12, fontWeight:700, color:'#374151', marginBottom:6 },
  expandRow: { display:'flex', alignItems:'center', justifyContent:'space-between', padding:'2px 0' },
  expandLabel: { fontSize:12, color:'#6b7280' },
  expandValue: { fontSize:12, fontWeight:600, color:'#111827' },
  emptyWrap: { display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:'60px 0', gap:12 },
  spinner: { width:28, height:28, borderRadius:'50%', border:'3px solid #e5e7eb', borderTopColor:BRAND, animation:'spin 0.8s linear infinite' },
};
