/**
 * CustomerProfile360.jsx – 고객 360 프로필 (PB 이관: 고객별 매출·방문·구매)
 *
 * 좌: 고객 검색/목록 (기존 /api/customer-cret/list 재사용, 드래그 폭조절)
 * 우: 선택 고객 360 — 프로필 + KPI + 탭(거래·포인트 이력 / 구매상품)
 *
 * API: GET /api/customer-profile/360  (프로필은 마스킹, 권한자 원본보기)
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import InfoTip from './InfoTip';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import DateRangePicker, { getRecent3Months } from './DateRangePicker';
import { numFmt, fmtMan, fmtW } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_customer_profile';
const dtFmt = (v) => (v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 16) : '');
const dateFmt = (v) => (v ? String(v).slice(0, 10) : '');
const INPUT_ST_LABEL = { O: '판매', M: '수동' };

const ENTRY_COLUMNS = [
  { key: 'cse_dt',      label: '일시',   width: 130, align: 'center', format: dtFmt },
  { key: 'cse_input_st', label: '구분',  width: 50,  align: 'center', format: v => INPUT_ST_LABEL[v] || v },
  { key: 'cse_amt',     label: '구매액', width: 100, type: 'num' },
  { key: 'cse_add_pnt', label: '적립P',  width: 80,  type: 'num' },
  { key: 'cse_use_pnt', label: '사용P',  width: 80,  type: 'num' },
  { key: 'cse_avb_pnt', label: '잔여P',  width: 80,  type: 'num', noSum: true },
  { key: 'memo',        label: '메모',   width: 180 },
  { key: 'cse_shop_nm', label: '매장',   width: 120, align: 'center' },
];
const GOODS_COLUMNS = [
  { key: 'gd_nm',  label: '상품명',   width: 200 },
  { key: 'cat_nm', label: '대분류',   width: 120 },
  { key: 'qty',    label: '수량',     width: 70,  type: 'num' },
  { key: 'amt',    label: '구매금액', width: 110, type: 'num' },
];

const CustomerProfile360 = ({ user, onClose }) => {
  const searchCtrl = useRef(null);
  const detailCtrl = useRef(null);
  useEffect(() => () => { searchCtrl.current?.abort(); detailCtrl.current?.abort(); }, []);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(getRecent3Months());
  const [loading, setLoading] = useState(false);

  // 좌측 검색
  const [kw, setKw] = useState({ kw_nm: '', kw_tel: '', kw_id: '' });
  const [custList, setCustList] = useState([]);
  const [selected, setSelected] = useState(null);

  // 우측 360
  const [detail, setDetail] = useState(null);
  const [tab, setTab] = useState('entries');
  const [unmask, setUnmask] = useState(false);

  // ── 좌측 폭 드래그 ──
  const [leftW, setLeftW] = useState(320);
  const dragRef = useRef(null);
  const onDragStart = (e) => {
    e.preventDefault();
    const startX = e.clientX, startW = leftW;
    const onMove = (ev) => setLeftW(Math.max(240, Math.min(560, startW + ev.clientX - startX)));
    const onUp = () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // ── 고객 검색 ──
  const doSearch = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (filters.shop_id === 'ALL' && !(kw.kw_nm || kw.kw_tel || kw.kw_id)) {
      showMsg('전체 매장 조회 시 고객명/전화/ID 중 하나 이상 입력하세요.', 'warning'); return;
    }
    searchCtrl.current?.abort();
    const ctrl = new AbortController();
    searchCtrl.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/customer-cret/list', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id,
        kw_nm: kw.kw_nm, kw_tel: kw.kw_tel, kw_id: kw.kw_id, status: 'A',
      }, { signal: ctrl.signal });
      setCustList(d?.rows || []);
      if (d?.truncated) showMsg(`결과가 많아 ${d.max_rows}건까지만 표시합니다. 조건을 좁혀주세요.`, 'info');
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, kw]);

  // ── 360 상세 조회 ──
  const loadDetail = useCallback(async (cust, useUnmask) => {
    detailCtrl.current?.abort();
    const ctrl = new AbortController();
    detailCtrl.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/customer-profile/360', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: cust.shop_id,
        cs_id: cust.cs_id, fm_dt: dates.fromDate, to_dt: dates.toDate,
        unmask: useUnmask ? 'Y' : 'N',
      }, { signal: ctrl.signal });
      setDetail(d || null);
    } catch (e) {
      if (e.name === 'AbortError') return;
      showMsg('360 조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, dates]);

  const onSelectCust = (cust) => {
    setSelected(cust);
    setUnmask(false);
    loadDetail(cust, false);
  };

  const onToggleUnmask = () => {
    if (!selected) return;
    const next = !unmask;
    setUnmask(next);
    loadDetail(selected, next);
  };

  const onButton = useCallback((action) => {
    if (action === 'search') doSearch();
    if (action === 'close') onClose?.();
  }, [doSearch, onClose]);

  const p = detail?.profile;
  const s = detail?.summary;

  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100vh', overflow:'hidden', position:'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar
          user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new:false, search:true, delete:false, save:false, close:true }}
          onButton={onButton}
        >
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" />
          <ClearableInput value={kw.kw_nm} onChange={e => setKw({ ...kw, kw_nm: e.target.value })}
            onClear={() => setKw({ ...kw, kw_nm: '' })} placeholder="고객명" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 100 }} onKeyDown={e => e.key === 'Enter' && doSearch()} />
          <ClearableInput value={kw.kw_tel} onChange={e => setKw({ ...kw, kw_tel: e.target.value })}
            onClear={() => setKw({ ...kw, kw_tel: '' })} placeholder="전화" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 110 }} onKeyDown={e => e.key === 'Enter' && doSearch()} />
          <ClearableInput value={kw.kw_id} onChange={e => setKw({ ...kw, kw_id: e.target.value })}
            onClear={() => setKw({ ...kw, kw_id: '' })} placeholder="고객ID" className="placeholder-faint"
            style={{ ...INPUT_STYLE, width: 90 }} onKeyDown={e => e.key === 'Enter' && doSearch()} />
        </PageToolbar>
      </div>

      <div style={{ flex:1, minHeight:0, display:'flex', overflow:'hidden', background:'#f3f4f6' }}>
        {/* ── 좌측: 고객 목록 ── */}
        <div style={{ width: leftW, flexShrink:0, background:'#fff', borderRight:'1px solid #e5e7eb',
                      display:'flex', flexDirection:'column', overflow:'hidden' }}>
          <div style={{ padding:'8px 12px', borderBottom:'1px solid #eef0f4', fontSize:12, fontWeight:700, color:'#374151' }}>
            고객 목록 <span style={{ color:'#9ca3af', fontWeight:400 }}>({numFmt(custList.length)})</span>
          </div>
          <div style={{ flex:1, minHeight:0, overflow:'auto' }}>
            {custList.length === 0 ? (
              <div style={{ padding:20, fontSize:12, color:'#9ca3af', textAlign:'center' }}>조회 버튼으로 고객을 검색하세요.</div>
            ) : custList.map((c) => (
              <div key={`${c.shop_id}_${c.cs_id}`} onClick={() => onSelectCust(c)}
                style={{ padding:'8px 12px', borderBottom:'1px solid #f5f6f8', cursor:'pointer',
                         background: selected?.cs_id === c.cs_id && selected?.shop_id === c.shop_id ? '#eff6ff' : '#fff' }}>
                <div style={{ fontSize:12, fontWeight:600, color:'#111827', display:'flex', justifyContent:'space-between' }}>
                  <span>{c.cs_nm || '(무명)'}</span>
                  <span style={{ fontSize:10, color:'#9ca3af' }}>{c.cs_id}</span>
                </div>
                <div style={{ fontSize:10.5, color:'#6b7280', marginTop:2 }}>
                  {c.cs_mst_tel || '-'} · 누적 {fmtMan(c.cs_bsn_amt)} · 방문 {numFmt(c.cs_vst_cnt)}
                </div>
                <div style={{ fontSize:10, color:'#9ca3af', marginTop:1 }}>
                  최근방문 {dateFmt(c.cs_vst_dt) || '-'}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── 드래그 핸들 ── */}
        <div ref={dragRef} onMouseDown={onDragStart}
          style={{ width:5, cursor:'col-resize', background:'transparent', flexShrink:0 }} />

        {/* ── 우측: 360 ── */}
        <div style={{ flex:1, minWidth:0, overflow:'auto', padding:'10px 16px' }}>
          {!selected ? (
            <div style={st.emptyMsg}>좌측에서 고객을 선택하세요.</div>
          ) : !p ? (
            <div style={st.emptyMsg}>고객 정보를 불러오는 중…</div>
          ) : (
            <>
              {/* 프로필 헤더 */}
              <div style={st.profileCard}>
                <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap' }}>
                  <div style={{ fontSize:20, fontWeight:800, color:'#111827' }}>{p.cs_nm || '(무명)'}</div>
                  <span style={st.badge}>{p.cs_id}</span>
                  {p.csmr_id && <span style={{ ...st.badge, background:'#eff6ff', color:'#2563eb' }}>{p.csmr_nm || p.csmr_id}</span>}
                  <span style={{ fontSize:12, color:'#6b7280' }}>{p.cs_mst_tel || '-'}</span>
                  <span style={{ fontSize:12, color:'#6b7280' }}>{p.cs_mail_id || ''}</span>
                  <div style={{ marginLeft:'auto', display:'flex', gap:8, alignItems:'center' }}>
                    {detail.can_unmask && (
                      <button type="button" onClick={onToggleUnmask} style={st.unmaskBtn}>
                        {unmask ? '🔒 마스킹' : '🔓 원본보기'}
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ fontSize:11, color:'#9ca3af', marginTop:4 }}>
                  가입 {dateFmt(p.cs_bsn_fm_dt) || '-'} · 최근방문 {dateFmt(p.cs_vst_dt) || '-'}
                  {p.cs_sms_rcv_yn === 'Y' && <span style={st.consent}>SMS동의</span>}
                  {p.cs_mail_rcv_yn === 'Y' && <span style={st.consent}>메일동의</span>}
                </div>
              </div>

              {/* KPI 칩 */}
              <div style={st.kpiRow}>
                <Kpi label="누적 매출" value={fmtW(p.cs_bsn_amt)} accent="#2563eb"
                  tip={'[누적 매출]\n가입 이후 이 고객이 결제한 **전체 매출 합계**입니다.\n방문한 모든 매장의 금액을 {#60a5fa}합산{/}해 보여줍니다.'} />
                <Kpi label="누적 방문" value={numFmt(p.cs_vst_cnt) + '회'} accent="#059669"
                  tip={'[누적 방문]\n가입 이후 이 고객이 매장을 방문한 **전체 횟수**입니다.'} />
                <Kpi label="가용 포인트" value={numFmt(p.cs_avb_pnt) + 'P'} accent="#f59e0b"
                  tip={'[가용 포인트]\n지금 바로 사용할 수 있는 **잔여 적립 포인트**입니다.\n{#4ade80}적립{/} 누계와 {#f87171}사용{/} 누계는 별도로 관리됩니다.'} />
                <Kpi label="선불/외상 잔액" value={fmtW(p.cs_shop_tick_amt)} accent="#ef4444"
                  tip={'[선불 · 외상 잔액]\n미리 충전해 둔 **선불 잔액** 또는 아직 결제하지 않은 **외상(미수) 잔액**입니다.'} />
                <Kpi label="기간 구매" value={fmtW(s?.period_amt)} accent="#7c3aed"
                  tip={`[기간 구매]\n조회 기간({#60a5fa}${dates.fromDate} ~ ${dates.toDate}{/}) 동안의 **구매 금액**입니다.\n이 기간 방문 {#4ade80}${s?.visit_days || 0}일{/}.`} />
              </div>

              {/* 탭 */}
              <div style={st.tabBar}>
                <TabBtn active={tab === 'entries'} onClick={() => setTab('entries')}>
                  거래·포인트 이력 ({numFmt(detail.entries?.length || 0)})
                </TabBtn>
                <TabBtn active={tab === 'goods'} onClick={() => setTab('goods')}>
                  구매 상품 ({numFmt(detail.goods_top?.length || 0)})
                </TabBtn>
                {tab === 'goods' && detail.category?.length > 0 && (
                  <span style={{ marginLeft:'auto', fontSize:11, color:'#6b7280', alignSelf:'center' }}>
                    대분류:&nbsp;
                    {detail.category.slice(0, 4).map((c, i) => (
                      <span key={i} style={{ marginRight:8 }}>{c.cat_nm} {fmtMan(c.amt)}</span>
                    ))}
                  </span>
                )}
              </div>

              <div style={{ height: 420 }}>
                {tab === 'entries' ? (
                  <DataGrid menuId={MENU_ID} gridId="dw_entries" columns={ENTRY_COLUMNS}
                    data={detail.entries || []} excelName={`고객이력_${p.cs_id}`}
                    emptyMessage="기간 내 거래 이력이 없습니다." />
                ) : (
                  <DataGrid menuId={MENU_ID} gridId="dw_goods" columns={GOODS_COLUMNS}
                    data={detail.goods_top || []} excelName={`구매상품_${p.cs_id}`}
                    emptyMessage="기간 내 구매 상품이 없습니다." />
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

const Kpi = ({ label, value, accent, tip }) => (
  <div style={st.kpiCard}>
    <div style={{ ...st.kpiAccent, background: accent }} />
    <div style={st.kpiLabel}>{label}{tip && <InfoTip text={tip} />}</div>
    <div style={st.kpiValue}>{value}</div>
  </div>
);

const TabBtn = ({ active, onClick, children }) => (
  <button type="button" onClick={onClick}
    style={{ border:'none', background:'none', cursor:'pointer', padding:'8px 4px', marginRight:18,
             fontSize:13, fontWeight: active ? 700 : 500, color: active ? '#2563eb' : '#6b7280',
             borderBottom: active ? '2px solid #2563eb' : '2px solid transparent' }}>
    {children}
  </button>
);

const st = {
  emptyMsg: { display:'flex', alignItems:'center', justifyContent:'center', height:'100%', fontSize:14, color:'#9ca3af' },
  profileCard: { background:'#fff', border:'1px solid rgba(0,0,0,.05)', borderRadius:12, padding:'14px 16px', boxShadow:'0 1px 3px rgba(0,0,0,.05)', marginBottom:8 },
  badge: { fontSize:11, fontWeight:600, color:'#6b7280', background:'#f1f5f9', padding:'2px 8px', borderRadius:10 },
  consent: { fontSize:10, fontWeight:600, color:'#059669', background:'#ecfdf5', padding:'1px 6px', borderRadius:8, marginLeft:6 },
  unmaskBtn: { fontSize:11, fontWeight:600, color:'#374151', background:'#fff', border:'1px solid #d1d5db', borderRadius:6, padding:'4px 10px', cursor:'pointer' },
  kpiRow: { display:'grid', gridTemplateColumns:'repeat(5, 1fr)', gap:10, marginBottom:8 },
  kpiCard: { background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:12, padding:'12px 12px 10px', boxShadow:'0 1px 3px rgba(0,0,0,.05)', position:'relative', overflow:'visible' },
  kpiAccent: { position:'absolute', top:0, left:0, right:0, height:3, borderRadius:'12px 12px 0 0' },
  kpiLabel: { fontSize:10, color:'#9ca3af', fontWeight:500, marginBottom:3, display:'flex', alignItems:'center' },
  kpiValue: { fontFamily:"'DM Sans','Noto Sans KR',sans-serif", fontSize:18, fontWeight:700, letterSpacing:-0.5, lineHeight:1 },
  tabBar: { display:'flex', alignItems:'center', borderBottom:'1px solid #e5e7eb', marginBottom:8, background:'#fff', borderRadius:'8px 8px 0 0', padding:'0 12px' },
};

export default CustomerProfile360;
