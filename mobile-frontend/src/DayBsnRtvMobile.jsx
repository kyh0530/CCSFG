import React, { useState, useCallback, useEffect } from 'react';
import MobileToolbar, { filterStyles as fs } from './MobileToolbar';
import { numFmt, BRAND, today } from './mobileUtils';
import { useAbort } from './fetchUtils';
import AlertDialog from './AlertDialog';

/**
 * DayBsnRtvMobile – 일 매출현황 (모바일)
 * PC: DayBsnRtv.jsx / API: GET /api/business/day-bsn
 * 상세: GET /api/business/bsn-detail
 * 메뉴 ID: m_day_bsn_rtv
 */

const ODR_ST = { H: '매장', D: '배달', P: '포장' };
const BSN_ST = { N: '정상', R: '반품', H: '이동', D: '할인' };
const CRG_ST = { C:'현금', D:'카드', G:'상품권', E:'식권', P:'포인트', R:'미수', O:'온라인', A:'간편결제' };

/* 실매출 = b_real_amt - b_dst_amt (b_real_amt에는 일반 할인이 차감 안 돼 있음) */
const realNet = (r) => (Number(r?.b_real_amt) || 0) - (Number(r?.b_dst_amt) || 0);

/* 결제수단 정의 (key는 b_{key}_amt 컬럼명에 매핑) — PB d_bm_day.srd 기준 */
const PAY_METHODS = [
  { key: 'cash', label: '현금',   icon: '💵' },
  { key: 'crt',  label: '카드',   icon: '💳' },
  { key: 'vcr',  label: '상품권', icon: '🎟️' },
  { key: 'tick', label: '후불',   icon: '🧾' },
  { key: 'pnt',  label: '포인트', icon: '🅿️' },
  { key: 'oln',  label: '온라인', icon: '📱' },
  { key: 'etc',  label: '선불카드', icon: '🎁' },
];

const DayBsnRtvMobile = ({ user, onBack, onMenuOpen }) => {
  const { apiFetch } = useAbort();
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState({ date: today() });
  const [cancelFilter, setCancelFilter] = useState('Y');
  const [payFilter, setPayFilter] = useState('ALL'); // ALL | cash | crt | vcr | pnt | oln | etc
  const [data, setData]       = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  /* 상세 바텀시트 */
  const [detailRow, setDetailRow]         = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [goods, setGoods]       = useState([]);
  const [discounts, setDiscounts] = useState([]);
  const [charges, setCharges]   = useState([]);

  /* ── 조회 ── */
  const doSearch = useCallback(async () => {
    const h_id = filters.h_id || user?.h_id || '';
    if (!h_id) { showMsg('본사 정보가 없습니다.', 'warning'); return; }
    if (!dates.date) { showMsg('날짜를 선택하세요.', 'warning'); return; }
    setLoading(true); setSearched(true);
    try {
      const data = await apiFetch('/api/business/day-bsn', {
        h_id, s_id: filters.s_id,
        shop_id: filters.shop_id || 'ALL', bsn_dt: dates.date,
      });
      if (!data) return; // aborted
      setData(data);
    } catch (e) { showMsg('조회 오류: ' + e.message, 'error'); setData([]); }
    finally { setLoading(false); }
  }, [filters, dates, user]);

  /* ── 상세 조회 ── */
  const openDetail = useCallback(async (row) => {
    setDetailRow(row); setDetailLoading(true);
    setGoods([]); setDiscounts([]); setCharges([]);
    try {
      const d = await apiFetch('/api/business/bsn-detail', {
        h_id: filters.h_id || user?.h_id || '', s_id: filters.s_id,
        shop_id: row.shop_id || filters.shop_id,
        bsn_dt: row.bsn_dt || dates.date, bsn_no: row.bsn_no,
      });
      if (d) {
        setGoods(d.goods || []); setDiscounts(d.discounts || []); setCharges(d.charges || []);
      }
    } catch { /* */ }
    finally { setDetailLoading(false); }
  }, [filters, dates, user]);

  /* 취소필터 적용 (결제수단 합계·라디오의 기준) */
  const cancelFilteredData = cancelFilter === 'N' ? data.filter(r => r.live_yn !== 'N') : data;

  /* 결제수단별 합계 (취소필터만 적용 — 결제수단 필터 영향 없음) */
  const payTotals = cancelFilteredData.reduce((acc, r) => {
    PAY_METHODS.forEach(p => { acc[p.key] += Number(r[`b_${p.key}_amt`]) || 0; });
    return acc;
  }, Object.fromEntries(PAY_METHODS.map(p => [p.key, 0])));

  /* 실제 사용된 결제수단만 라디오로 노출 */
  const activePayMethods = PAY_METHODS.filter(p => payTotals[p.key] > 0);

  /* 선택한 결제수단이 더 이상 결과에 없으면 ALL로 리셋 */
  useEffect(() => {
    if (payFilter !== 'ALL' && !activePayMethods.some(p => p.key === payFilter)) {
      setPayFilter('ALL');
    }
  }, [activePayMethods, payFilter]);

  /* 결제수단 필터 적용 */
  const displayData = payFilter === 'ALL'
    ? cancelFilteredData
    : cancelFilteredData.filter(r => Number(r[`b_${payFilter}_amt`]) > 0);

  const totals = displayData.reduce((acc, r) => {
    acc.b_amt += Number(r.b_amt) || 0;
    acc.b_dst += (Number(r.b_dst_amt) || 0) + (Number(r.b_gd_dst_amt) || 0);
    acc.b_real_amt += realNet(r);
    acc.cnt += 1; return acc;
  }, { b_amt:0, b_dst:0, b_real_amt:0, cnt:0 });

  return (
    <div style={st.root}>
      <MobileToolbar
        user={user} title="일 매출현황" filters={filters}
        onFilterChange={setFilters} onSearch={doSearch}
        onBack={onBack} onMenuOpen={onMenuOpen}
        dateMode="single" dates={dates} onDateChange={setDates}
      >
        {/* 화면 고유: 취소필터 라디오 */}
        <div style={fs.row}>
          <div style={{ ...fs.radioBtn, ...(cancelFilter === 'Y' ? fs.radioBtnActive : {}) }}
            onClick={() => setCancelFilter('Y')}>취소포함</div>
          <div style={{ ...fs.radioBtn, ...(cancelFilter === 'N' ? fs.radioBtnActive : {}) }}
            onClick={() => setCancelFilter('N')}>취소제외</div>
        </div>

        {/* 화면 고유: 결제수단 필터 (실제 결제 발생한 수단만 노출) */}
        {activePayMethods.length > 0 && (
          <div style={{ ...fs.row, overflowX:'auto', WebkitOverflowScrolling:'touch' }}>
            <div style={{ ...fs.radioBtn, ...(payFilter === 'ALL' ? fs.radioBtnActive : {}) }}
              onClick={() => setPayFilter('ALL')}>전체</div>
            {activePayMethods.map(p => (
              <div key={p.key}
                style={{ ...fs.radioBtn, ...(payFilter === p.key ? fs.radioBtnActive : {}) }}
                onClick={() => setPayFilter(p.key)}>
                {p.icon} {p.label}
              </div>
            ))}
          </div>
        )}
      </MobileToolbar>

      {/* 합계 바 */}
      {searched && cancelFilteredData.length > 0 && (
        <div style={st.summaryWrap}>
          <div style={st.summaryBar}>
            <div style={st.summaryItem}>
              <span style={st.summaryLabel}>건수</span>
              <span style={st.summaryValue}>{totals.cnt}</span>
            </div>
            <div style={st.summaryDivider} />
            <div style={st.summaryItem}>
              <span style={st.summaryLabel}>총금액</span>
              <span style={st.summaryValue}>{numFmt(totals.b_amt)}</span>
            </div>
            <div style={st.summaryDivider} />
            <div style={st.summaryItem}>
              <span style={st.summaryLabel}>할인</span>
              <span style={{ ...st.summaryValue, color: totals.b_dst > 0 ? '#ef4444' : '#111827' }}>
                {totals.b_dst > 0 ? `-${numFmt(totals.b_dst)}` : '0'}
              </span>
            </div>
            <div style={st.summaryDivider} />
            <div style={st.summaryItem}>
              <span style={st.summaryLabel}>실매출</span>
              <span style={{ ...st.summaryValue, color: BRAND, fontWeight: 700 }}>{numFmt(totals.b_real_amt)}</span>
            </div>
          </div>
          {activePayMethods.length > 0 && (
            <div style={st.paySumBar}>
              {activePayMethods.map(p => (
                <div key={p.key}
                  style={{ ...st.paySumChip, ...(payFilter === p.key ? st.paySumChipActive : {}) }}>
                  <span style={st.paySumIcon}>{p.icon}</span>
                  <span style={st.paySumLabel}>{p.label}</span>
                  <span style={st.paySumValue}>{numFmt(payTotals[p.key])}</span>
                </div>
              ))}
            </div>
          )}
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
        ) : displayData.length === 0 ? (
          <div style={st.emptyWrap}><span style={{ color:'#9ca3af', fontSize:13 }}>조회 결과가 없습니다.</span></div>
        ) : (
          displayData.map((row, idx) => {
            const cancelled = row.live_yn === 'N';
            return (
              <div key={idx} style={{ ...st.card, ...(cancelled ? st.cardCancelled : {}) }}
                onClick={() => openDetail(row)}>
                <div style={st.cardTop}>
                  <div style={st.cardNo}>
                    <span style={st.cardNoText}>#{row.bsn_no}</span>
                    {row.stb_id && <span style={st.cardTable}>🪑 {row.stb_id}</span>}
                    <span style={st.cardTime}>{(row.b_odr_dt || '').slice(11, 16)}</span>
                  </div>
                  <div style={st.cardBadges}>
                    {row.b_odr_st && <span style={st.badge}>{ODR_ST[row.b_odr_st] || row.b_odr_st}</span>}
                    {row.b_st && row.b_st !== 'N' && <span style={{ ...st.badge, background:'#fef2f2', color:'#ef4444' }}>{BSN_ST[row.b_st] || row.b_st}</span>}
                    {cancelled && <span style={{ ...st.badge, background:'#fee2e2', color:'#dc2626' }}>취소</span>}
                  </div>
                </div>
                <div style={st.cardAmounts}>
                  <span style={{ ...st.amtValue, color: cancelled ? '#9ca3af' : '#111827', textDecoration: cancelled ? 'line-through' : 'none' }}>{numFmt(realNet(row))}원</span>
                  {Number(row.b_gd_dst_amt) > 0 && <span style={st.amtSubValue}>-{numFmt(row.b_gd_dst_amt)} 상품할인</span>}
                  {Number(row.b_dst_amt) > 0 && <span style={st.amtSubValue}>-{numFmt(row.b_dst_amt)} 할인</span>}
                </div>
                <div style={st.cardPayments}>
                  {Number(row.b_cash_amt) > 0 && <span style={st.payChip}>💵 {numFmt(row.b_cash_amt)}</span>}
                  {Number(row.b_crt_amt) > 0 && <span style={st.payChip}>💳 {numFmt(row.b_crt_amt)}</span>}
                  {Number(row.b_vcr_amt) > 0 && <span style={st.payChip}>🎟️ {numFmt(row.b_vcr_amt)}</span>}
                  {Number(row.b_tick_amt) > 0 && <span style={st.payChip}>🧾 {numFmt(row.b_tick_amt)}</span>}
                  {Number(row.b_pnt_amt) > 0 && <span style={st.payChip}>🅿️ {numFmt(row.b_pnt_amt)}</span>}
                  {Number(row.b_oln_amt) > 0 && <span style={st.payChip}>📱 {numFmt(row.b_oln_amt)}</span>}
                  {Number(row.b_etc_amt) > 0 && <span style={st.payChip}>🎁 {numFmt(row.b_etc_amt)}</span>}
                  {Number(row.b_pbs_tax_amt) > 0 && (
                    <span style={{ ...st.payChip, background:'#fef2f2', color:'#dc2626', fontWeight:600 }}>
                      ⚠️ 미방출 {numFmt(row.b_pbs_tax_amt)}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div style={{ height:'calc(16px + env(safe-area-inset-bottom))' }} />
      </div>

      {/* 상세 바텀시트 */}
      {detailRow && (
        <>
          <div style={st.sheetOverlay} onClick={() => setDetailRow(null)} />
          <div style={st.sheet}>
            <div style={st.sheetHeader}>
              <div style={st.sheetHandle} />
              <div style={st.sheetTitleRow}>
                <span style={st.sheetTitle}>#{detailRow.bsn_no} 상세</span>
                <button style={st.sheetCloseBtn} onClick={() => setDetailRow(null)}>✕</button>
              </div>
              <div style={st.sheetMeta}>
                <span>{(detailRow.b_odr_dt || '').slice(0, 16)}</span>
                {detailRow.stb_id && <span>🪑 {detailRow.stb_id}</span>}
                <span style={{ fontWeight:700, color:BRAND }}>{numFmt(realNet(detailRow))}원</span>
              </div>
            </div>
            <div style={st.sheetBody}>
              {detailLoading ? (
                <div style={st.sheetLoading}><div style={st.spinner} /><style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style></div>
              ) : (<>
                <div style={st.sectionLabel}>🛒 상품</div>
                {goods.length === 0 ? <div style={st.sectionEmpty}>상품 내역 없음</div> :
                  goods.map((g, i) => (
                    <div key={i} style={{ ...st.detailRow, ...(g.live_yn === 'N' || g.bg_odr_st === 'D' ? { opacity:0.45 } : {}) }}>
                      <div style={st.detailLeft}>
                        <span style={st.detailName}>{g.gd_nm || g.gd_id}</span>
                        <span style={st.detailSub}>
                          {numFmt(g.bg_uc)}원 × {g.bg_qty}
                          {Number(g.bg_gd_dst_amt) > 0 && (
                            <span style={{ color:'#ef4444', marginLeft:6 }}>-{numFmt(g.bg_gd_dst_amt)} 상품할인</span>
                          )}
                        </span>
                      </div>
                      <span style={st.detailAmt}>{numFmt(g.bg_real_amt)}원</span>
                    </div>
                  ))
                }
                {discounts.length > 0 && (<>
                  <div style={st.sectionLabel}>🏷️ 할인</div>
                  {discounts.map((d, i) => (
                    <div key={i} style={st.detailRow}>
                      <span style={st.detailName}>{d.dst_nm || '할인'}</span>
                      <span style={{ ...st.detailAmt, color:'#ef4444' }}>-{numFmt(d.bd_amt)}원</span>
                    </div>
                  ))}
                </>)}
                <div style={st.sectionLabel}>💳 결제</div>
                {charges.length === 0 ? <div style={st.sectionEmpty}>결제 내역 없음</div> :
                  charges.map((c, i) => (
                    <div key={i} style={st.detailRow}>
                      <div style={st.detailLeft}>
                        <span style={st.detailName}>{CRG_ST[c.bc_st] || c.bc_st}</span>
                        {c.acq_nm && <span style={st.detailSub}>{c.acq_nm}</span>}
                        {c.bc_card_nb && <span style={st.detailSub}>{c.bc_card_nb}</span>}
                      </div>
                      <span style={st.detailAmt}>{numFmt(c.bc_amt)}원</span>
                    </div>
                  ))
                }
                {(Number(detailRow?.b_rcv_amt) > 0 || Number(detailRow?.b_smh_amt) > 0) && (
                  <div style={{ marginTop:6, padding:'8px 10px', background:'#f9fafb', borderRadius:8 }}>
                    {Number(detailRow?.b_rcv_amt) > 0 && (
                      <div style={{ ...st.detailRow, borderBottom:'none', padding:'2px 0' }}>
                        <span style={{ ...st.detailSub, fontSize:11 }}>현금 받은금액</span>
                        <span style={{ ...st.detailSub, fontSize:11 }}>{numFmt(detailRow.b_rcv_amt)}원</span>
                      </div>
                    )}
                    {Number(detailRow?.b_smh_amt) > 0 && (
                      <div style={{ ...st.detailRow, borderBottom:'none', padding:'2px 0' }}>
                        <span style={{ ...st.detailSub, fontSize:11 }}>거스름돈</span>
                        <span style={{ ...st.detailSub, fontSize:11 }}>{numFmt(detailRow.b_smh_amt)}원</span>
                      </div>
                    )}
                  </div>
                )}
              </>)}
              <div style={{ height:'calc(16px + env(safe-area-inset-bottom))' }} />
            </div>
          </div>
        </>
      )}
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default DayBsnRtvMobile;

const st = {
  root: { display:'flex', flexDirection:'column', height:'100%', background:'#f4f6f9', position:'relative', fontFamily:"'Pretendard','Apple SD Gothic Neo',sans-serif" },
  summaryWrap: { background:'#fff', borderBottom:'1px solid #e5e7eb', flexShrink:0 },
  summaryBar: { display:'flex', alignItems:'center', justifyContent:'space-around', padding:'10px 12px' },
  summaryItem: { display:'flex', flexDirection:'column', alignItems:'center', gap:2 },
  summaryLabel: { fontSize:10, color:'#9ca3af', fontWeight:500 },
  summaryValue: { fontSize:14, fontWeight:700, color:'#111827' },
  summaryDivider: { width:1, height:28, background:'#e5e7eb' },
  paySumBar: { display:'flex', flexWrap:'wrap', gap:6, padding:'0 12px 10px' },
  paySumChip: { display:'flex', alignItems:'center', gap:4, padding:'5px 9px', borderRadius:8, background:'#f0fdf9', border:'1px solid #d1fae5' },
  paySumChipActive: { background:'#ecfeff', borderColor:BRAND, boxShadow:`0 0 0 1px ${BRAND}` },
  paySumIcon: { fontSize:11 },
  paySumLabel: { fontSize:10, color:'#6b7280', fontWeight:500 },
  paySumValue: { fontSize:11, color:'#111827', fontWeight:700 },
  scrollArea: { flex:1, overflowY:'auto', padding:'8px 12px 0', WebkitOverflowScrolling:'touch' },
  card: { background:'#fff', borderRadius:12, padding:'12px 14px', marginBottom:8, boxShadow:'0 1px 3px rgba(0,0,0,0.06)', cursor:'pointer' },
  cardCancelled: { opacity:0.55, background:'#fafafa' },
  cardTop: { display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:8 },
  cardNo: { display:'flex', alignItems:'center', gap:8 },
  cardNoText: { fontSize:14, fontWeight:700, color:'#111827' },
  cardTable: { fontSize:11, color:'#6b7280', fontWeight:500 },
  cardTime: { fontSize:11, color:'#9ca3af' },
  cardBadges: { display:'flex', gap:4 },
  badge: { fontSize:10, fontWeight:600, padding:'2px 7px', borderRadius:6, background:'#f0fdf4', color:'#059669' },
  cardAmounts: { display:'flex', alignItems:'baseline', gap:8, marginBottom:8 },
  amtValue: { fontSize:16, fontWeight:700 },
  amtSubValue: { fontSize:11, color:'#ef4444', fontWeight:600 },
  cardPayments: { display:'flex', flexWrap:'wrap', gap:6 },
  payChip: { fontSize:10, fontWeight:500, color:'#4b5563', background:'#f0fdf9', padding:'3px 8px', borderRadius:6 },
  emptyWrap: { display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:'60px 0', gap:12 },
  spinner: { width:28, height:28, borderRadius:'50%', border:'3px solid #e5e7eb', borderTopColor:BRAND, animation:'spin 0.8s linear infinite' },
  sheetOverlay: { position:'fixed', top:0, left:0, right:0, bottom:0, background:'rgba(0,0,0,0.4)', zIndex:8000 },
  sheet: { position:'fixed', left:0, right:0, bottom:0, maxHeight:'75dvh', background:'#fff', borderRadius:'20px 20px 0 0', zIndex:8001, display:'flex', flexDirection:'column', boxShadow:'0 -4px 24px rgba(0,0,0,0.15)' },
  sheetHeader: { padding:'12px 16px 10px', flexShrink:0, borderBottom:'1px solid #e5e7eb' },
  sheetHandle: { width:36, height:4, borderRadius:2, background:'#d1d5db', margin:'0 auto 10px' },
  sheetTitleRow: { display:'flex', alignItems:'center', justifyContent:'space-between' },
  sheetTitle: { fontSize:16, fontWeight:700, color:'#111827' },
  sheetCloseBtn: { width:28, height:28, borderRadius:8, background:'#f3f4f6', border:'none', fontSize:14, color:'#6b7280', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' },
  sheetMeta: { display:'flex', alignItems:'center', gap:10, marginTop:6, fontSize:12, color:'#6b7280' },
  sheetBody: { flex:1, overflowY:'auto', padding:'8px 16px', WebkitOverflowScrolling:'touch' },
  sheetLoading: { display:'flex', alignItems:'center', justifyContent:'center', padding:'40px 0' },
  sectionLabel: { fontSize:12, fontWeight:700, color:'#374151', margin:'12px 0 6px', paddingBottom:4, borderBottom:'1px solid #f3f4f6' },
  sectionEmpty: { fontSize:12, color:'#9ca3af', padding:'8px 0' },
  detailRow: { display:'flex', alignItems:'center', justifyContent:'space-between', padding:'8px 0', borderBottom:'1px solid #f9fafb' },
  detailLeft: { display:'flex', flexDirection:'column', gap:1, flex:1, minWidth:0 },
  detailName: { fontSize:13, fontWeight:500, color:'#111827', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' },
  detailSub: { fontSize:10, color:'#9ca3af' },
  detailAmt: { fontSize:13, fontWeight:600, color:'#111827', flexShrink:0, marginLeft:8 },
};
