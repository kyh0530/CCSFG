/**
 * CustomerCoupon.jsx – 고객 쿠폰 (PB w_discount_coupon_cret 포팅)
 *
 *   탭1 쿠폰 마스터 : discount(_DCPN) 그리드 직접편집 (상단 공통버튼)
 *   탭2 고객 발행   : 마스터 선택 → 대상(세그먼트/수동/CSV) → 발행 → 알림톡
 *   탭3 사용현황    : discount_coupon 발급/사용 추적
 *
 * 탭페이지(tab-header/tab-btn) 구조. 세그먼트는 전 매장(ALL) 대상.
 */

import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import DateRangePicker, { getDefaultDates } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import CustomerSelectDialog from './CustomerSelectDialog';
import { numFmt, fmtPct } from './formatUtils';
import { apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_customer_coupon';
const dateFmt = (v) => (v ? String(v).slice(0, 10) : '');
const OPT_DST_ST = [{ value: 'C', label: '금액' }, { value: 'R', label: '율(%)' }];

const MASTER_COLS = [
  { key: 'dst_id', label: 'ID', width: 70 },
  { key: 'dst_nm', label: '쿠폰명', width: 200, editable: true },
  { key: 'dst_st', label: '유형', width: 80, type: 'select', editable: true, options: OPT_DST_ST },
  { key: 'dst_per', label: '할인율(%)', width: 80, type: 'num', editable: (r) => r.dst_st === 'R', noSum: true },
  { key: 'dst_amt', label: '할인액', width: 90, type: 'num', editable: (r) => r.dst_st === 'C', noSum: true },
  { key: 'dst_min_amt', label: '최소구매', width: 90, type: 'num', editable: true, noSum: true },
  { key: 'dst_max_amt', label: '최대할인', width: 90, type: 'num', editable: true, noSum: true },
  { key: 'dst_fm_dt', label: '시작일', width: 110, type: 'date', editable: true },
  { key: 'dst_to_dt', label: '종료일', width: 110, type: 'date', editable: true },
  { key: 'live_yn', label: '사용', width: 50, type: 'checkbox', align: 'center' },
  { key: 'issued_cnt', label: '발급', width: 70, type: 'num', noSum: true },
  { key: 'used_cnt', label: '사용', width: 70, type: 'num', noSum: true },
];
const STATUS_COLS = [
  { key: 'dst_nm', label: '쿠폰', width: 150 },
  { key: 'cs_id', label: '고객ID', width: 80 },
  { key: 'cs_nm', label: '고객명', width: 90 },
  { key: 'cs_mst_tel', label: '전화', width: 120 },
  { key: 'dstc_no', label: '쿠폰번호', width: 120 },
  { key: 'bsn_use_yn', label: '사용', width: 60, align: 'center', format: v => v === 'Y' ? '사용' : '미사용' },
  { key: 'dstc_kakao_yn', label: '알림톡', width: 60, align: 'center' },
  { key: 'dstc_avb_to_dt', label: '만료일', width: 100, align: 'center', format: dateFmt },
  { key: 'bsn_use_dt', label: '사용일', width: 130, align: 'center', format: v => v ? String(v).slice(0, 16).replace('T', ' ') : '' },
  { key: 'bsn_shop_nm', label: '사용매장', width: 110 },
];
const CART_COLS = [
  { key: 'cs_id', label: '고객ID', width: 100 },
  { key: 'cs_nm', label: '고객명', width: 120 },
  { key: 'csmr_id', label: '등급', width: 100 },
  { key: 'cs_sms_rcv_yn', label: 'SMS동의', width: 80, align: 'center', format: v => v === 'Y' ? '✓' : '' },
];

const benefitOf = (m) => m.dst_st === 'R' ? `${numFmt(m.dst_per)}%` : `${numFmt(m.dst_amt)}원`;

const CustomerCoupon = ({ user, onClose }) => {
  const ctrlRef = useRef(null);
  useEffect(() => () => { ctrlRef.current?.abort(); }, []);
  const uidRef = useRef(0);

  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (m, t = 'info') => { setAlertMsg(m); setAlertType(t); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', type: undefined, onOk: null });

  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '',
    b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState('master');

  // 마스터 검색조건
  const [useFilter, setUseFilter] = useState('Y');           // 기본 '사용'
  const [usePeriod, setUsePeriod] = useState(false);
  const [mDates, setMDates] = useState(getDefaultDates());

  // 마스터 데이터(편집)
  const [masters, setMasters] = useState([]);
  const [selRow, setSelRow] = useState(null);
  const filteredRef = useRef([]);
  filteredRef.current = masters;

  // 발행
  const [issueCoupon, setIssueCoupon] = useState('');
  const [cart, setCart] = useState([]);          // 선택된 발행 대상 고객
  const [custDlg, setCustDlg] = useState(false);  // 고객 조회 팝업
  const [sendAfter, setSendAfter] = useState(false);

  // 사용현황
  const [statFilter, setStatFilter] = useState({ dst_id: '', use_filter: 'ALL' });
  const [statPeriod, setStatPeriod] = useState(false);
  const [sDates, setSDates] = useState(getDefaultDates());
  const [status, setStatus] = useState(null);

  const liveMasters = useMemo(() => masters.filter(m => m.live_yn === 'Y' && !m._is_new), [masters]);

  const loadMasters = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const params = { h_id: filters.h_id, s_id: filters.s_id, use_yn: useFilter };
      if (usePeriod) { params.fm_dt = mDates.fromDate; params.to_dt = mDates.toDate; }
      const d = await apiFetchRaw('/api/customer-coupon/master-list', params);
      setMasters((d?.rows || []).map(m => ({ ...m, _uid: ++uidRef.current })));
      setSelRow(null);
    } catch (e) { showMsg('조회 오류: ' + e.message, 'error'); }
    finally { setLoading(false); }
  }, [filters, useFilter, usePeriod, mDates]);

  useEffect(() => { if (filters.s_id && masters.length === 0) loadMasters(); /* eslint-disable-next-line */ }, [filters.s_id]);

  // ── 마스터 그리드 편집 ──
  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = filteredRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    const patch = { [key]: value, _dirty: true };
    if (key === 'dst_st') { if (value === 'R') patch.dst_amt = 0; if (value === 'C') patch.dst_per = 0; }
    setMasters(prev => prev.map(r => r._uid === target._uid ? { ...r, ...patch } : r));
  }, []);
  const handleCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    const value = row[col.key];
    setConfirmDlg({
      show: true, message: `[${col.label}] 컬럼을 ${rowIdx + 1}행부터 끝까지 동일 값으로 설정할까요?`,
      onOk: () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        const uids = new Set(filteredRef.current.slice(rowIdx).map(r => r._uid));
        setMasters(prev => prev.map(r => uids.has(r._uid) ? { ...r, [col.key]: value, _dirty: true } : r));
      },
    });
  }, []);
  const doNew = useCallback(() => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const dd = getDefaultDates();
    setMasters(prev => [{
      _uid: ++uidRef.current, _is_new: true, dst_id: '(신규)', dst_nm: '', dst_st: 'C',
      dst_amt: 0, dst_per: 0, dst_min_amt: 0, dst_max_amt: 0,
      dst_fm_dt: dd.fromDate, dst_to_dt: dd.toDate, live_yn: 'Y', issued_cnt: 0, used_cnt: 0,
    }, ...prev]);
  }, [filters.s_id]);
  const doDelete = useCallback(() => {
    if (!selRow) { showMsg('대상 행을 선택하세요.', 'warning'); return; }
    if (selRow._is_new) { setMasters(prev => prev.filter(r => r._uid !== selRow._uid)); setSelRow(null); return; }
    setMasters(prev => prev.map(r => r._uid === selRow._uid ? { ...r, live_yn: 'N', _dirty: true } : r));
    showMsg('사용중지(N)로 표시했습니다. [저장] 시 반영됩니다.', 'info');
  }, [selRow]);
  const doSave = useCallback(() => {
    const dirty = masters.filter(r => r._is_new || r._dirty);
    if (!dirty.length) { showMsg('저장할 변경 사항이 없습니다.', 'warning'); return; }
    for (const r of dirty) if (!r.dst_nm?.trim()) { showMsg('쿠폰명을 입력하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true, message: `${dirty.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg(p => ({ ...p, show: false }));
        setLoading(true);
        try {
          const rows = dirty.map(({ _uid, _dirty, issued_cnt, used_cnt, ...rest }) => rest);
          await apiFetchRaw('/api/customer-coupon/master-save',
            { h_id: filters.h_id, s_id: filters.s_id }, { method: 'POST', body: JSON.stringify({ rows }) });
          showMsg(`${dirty.length}건 저장 완료`, 'success');
          loadMasters();
        } catch (e) { showMsg('저장 오류: ' + e.message, 'error'); }
        finally { setLoading(false); }
      },
    });
  }, [masters, filters, loadMasters]);

  // ── 발행 대상(cart): 고객 조회 팝업에서 추가 ──
  const addCustomers = useCallback((rows) => {
    setCart(prev => {
      const seen = new Set(prev.map(c => c.cs_id));
      const add = [];
      for (const r of (rows || [])) {
        if (!r?.cs_id || seen.has(r.cs_id)) continue;
        seen.add(r.cs_id);
        add.push({ cs_id: r.cs_id, cs_nm: r.cs_nm || '', csmr_id: r.csmr_id || '', cs_sms_rcv_yn: r.cs_sms_rcv_yn || '' });
      }
      return add.length ? [...prev, ...add] : prev;
    });
  }, []);
  const removeCust = (id) => setCart(prev => prev.filter(c => c.cs_id !== id));

  const askIssue = () => {
    if (!issueCoupon) { showMsg('발행할 쿠폰을 선택하세요.', 'warning'); return; }
    if (cart.length === 0) { showMsg('발행 대상 고객을 추가하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true,
      message: `쿠폰을 ${numFmt(cart.length)}명에게 발행합니다.${sendAfter ? '\n발행 후 알림톡 발송(동의자만). SureM 미설정 시 미발송(DRY-RUN).' : ''}\n계속하시겠습니까?`,
      onOk: async () => { setConfirmDlg(p => ({ ...p, show: false })); await doIssue(); },
    });
  };
  const doIssue = async () => {
    setLoading(true);
    try {
      const body = {
        dst_id: issueCoupon, source: 'manual', send: sendAfter, kind: 'T',
        cs_ids: cart.map(c => c.cs_id),
      };
      const d = await apiFetchRaw('/api/customer-coupon/issue',
        { h_id: filters.h_id, s_id: filters.s_id }, { method: 'POST', body: JSON.stringify(body) });
      let msg = `발행 완료: ${numFmt(d.issued)}건 (중복/제외 ${numFmt(d.skipped)})`;
      if (d.send) msg += d.send.dry_run
        ? `\n알림톡 미발송(DRY-RUN): ${d.send.reason || 'SureM 미설정'}`
        : `\n알림톡: 성공 ${numFmt(d.send.sent)} / 실패 ${numFmt(d.send.failed)}`;
      showMsg(msg, 'success');
      setCart([]);
    } catch (e) { showMsg('발행 오류: ' + e.message, 'error'); }
    finally { setLoading(false); }
  };

  const loadStatus = useCallback(async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const params = { h_id: filters.h_id, s_id: filters.s_id, dst_id: statFilter.dst_id, use_filter: statFilter.use_filter };
      if (statPeriod) { params.fm_dt = sDates.fromDate; params.to_dt = sDates.toDate; }
      const d = await apiFetchRaw('/api/customer-coupon/issued', params);
      setStatus(d || null);
    } catch (e) { showMsg('조회 오류: ' + e.message, 'error'); }
    finally { setLoading(false); }
  }, [filters, statFilter, statPeriod, sDates]);

  const onButton = useCallback((action) => {
    if (action === 'new' && tab === 'master') doNew();
    if (action === 'delete' && tab === 'master') doDelete();
    if (action === 'save' && tab === 'master') doSave();
    if (action === 'search') { if (tab === 'master') loadMasters(); else if (tab === 'status') loadStatus(); }
    if (action === 'close') onClose?.();
  }, [tab, doNew, doDelete, doSave, loadMasters, loadStatus, onClose]);

  const buttons = tab === 'master'
    ? { new: true, search: true, delete: true, save: true, close: true }
    : tab === 'status'
      ? { new: false, search: true, delete: false, save: false, close: true }
      : { new: false, search: false, delete: false, save: false, close: true };


  return (
    <div style={{ display:'flex', flexDirection:'column', height:'100vh', overflow:'hidden', position:'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters} buttons={buttons} onButton={onButton}>
        {tab === 'master' && (
          <>
            <div className="toolbar-radio-group">
              <label><input type="radio" name="useF" checked={useFilter === 'ALL'} onChange={() => setUseFilter('ALL')} /><span>전체</span></label>
              <label><input type="radio" name="useF" checked={useFilter === 'Y'} onChange={() => setUseFilter('Y')} /><span>사용</span></label>
              <label><input type="radio" name="useF" checked={useFilter === 'N'} onChange={() => setUseFilter('N')} /><span>미사용</span></label>
            </div>
            <label className="filter-label" style={{ display:'flex', alignItems:'center', gap:3, cursor:'pointer' }}>
              <input type="checkbox" checked={usePeriod} onChange={e => setUsePeriod(e.target.checked)} />쿠폰기간
            </label>
            {usePeriod && <DateRangePicker fromDate={mDates.fromDate} toDate={mDates.toDate} onChange={setMDates} />}
          </>
        )}
        {tab === 'status' && (
          <>
            <select value={statFilter.dst_id} onChange={e => setStatFilter(p => ({ ...p, dst_id: e.target.value }))} style={{ ...st.sel, maxWidth:200 }}>
              <option value="">전체 쿠폰</option>
              {masters.map(m => <option key={m._uid} value={m.dst_id}>{m.dst_nm}</option>)}
            </select>
            <select value={statFilter.use_filter} onChange={e => setStatFilter(p => ({ ...p, use_filter: e.target.value }))} style={st.sel}>
              <option value="ALL">전체</option><option value="N">미사용</option><option value="Y">사용</option>
            </select>
            <label className="filter-label" style={{ display:'flex', alignItems:'center', gap:3, cursor:'pointer' }}>
              <input type="checkbox" checked={statPeriod} onChange={e => setStatPeriod(e.target.checked)} />발행기간
            </label>
            {statPeriod && <DateRangePicker fromDate={sDates.fromDate} toDate={sDates.toDate} onChange={setSDates} />}
          </>
        )}
      </PageToolbar>

      {/* 탭 헤더 */}
      <div className="tab-header">
        {[['master','쿠폰 마스터'],['issue','고객 발행'],['status','사용현황']].map(([k, lb]) => (
          <button key={k} type="button" className={`tab-btn ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{lb}</button>
        ))}
      </div>

      {/* 탭 본문 */}
      <div style={{ flex:1, minHeight:0, overflow:'hidden' }}>
        {tab === 'master' && (
          <DataGrid menuId={MENU_ID} gridId="dw_master" columns={MASTER_COLS} data={masters}
            onRowClick={setSelRow} onCellChange={handleCellChange} onCellDblClick={handleCellDblClick}
            cancelField="live_yn" excelName="쿠폰마스터" emptyMessage="[조회]하거나 [신규]로 쿠폰을 추가하세요." />
        )}

        {tab === 'issue' && (
          <div style={{ display:'flex', flexDirection:'column', height:'100%', overflow:'hidden', padding:'10px 16px' }}>
            {/* 상단: 쿠폰 선택 + 고객 추가 + 발행 */}
            <div style={{ display:'flex', alignItems:'flex-end', gap:12, flexWrap:'wrap', flexShrink:0, marginBottom:8 }}>
              <div>
                <div style={st.sect}>쿠폰</div>
                <select value={issueCoupon} onChange={e => setIssueCoupon(e.target.value)} style={{ ...st.sel, minWidth:240 }}>
                  <option value="">쿠폰 선택…</option>
                  {liveMasters.map(m => <option key={m._uid} value={m.dst_id}>{m.dst_nm} ({benefitOf(m)})</option>)}
                </select>
              </div>
              <button type="button" onClick={() => setCustDlg(true)} style={st.primaryBtn}>＋ 고객 추가</button>
              {cart.length > 0 && <button type="button" onClick={() => setCart([])} style={st.ghostBtn}>전체 삭제</button>}
              <label style={{ display:'flex', gap:6, alignItems:'center', fontSize:12, marginLeft:'auto' }}>
                <input type="checkbox" checked={sendAfter} onChange={e => setSendAfter(e.target.checked)} />
                발행 후 알림톡 발송(동의자만)
              </label>
              <button type="button" onClick={askIssue} style={{ ...st.issueBtn, width:'auto', padding:'0 22px' }}>
                🎟️ 쿠폰 발행 ({numFmt(cart.length)}명)
              </button>
            </div>

            {/* 선택된 발행 대상 목록 */}
            <div style={{ fontSize:12, fontWeight:700, color:'#374151', marginBottom:4 }}>
              발행 대상 <span style={{ color:'#2563eb' }}>{numFmt(cart.length)}</span>명
              <span style={{ fontWeight:400, fontSize:11, color:'#9ca3af', marginLeft:8 }}>[＋ 고객 추가]로 조건검색·수동검색·CSV에서 가져오기 · 행 더블클릭 시 제외</span>
            </div>
            <div style={{ flex:1, minHeight:0, overflow:'hidden' }}>
              <DataGrid menuId={MENU_ID} gridId="dw_cart" columns={CART_COLS} data={cart}
                onRowDblClick={(row) => row && removeCust(row.cs_id)} excelName="발행대상"
                emptyMessage="발행 대상이 없습니다. [＋ 고객 추가]를 누르세요." />
            </div>
          </div>
        )}

        {tab === 'status' && (
          <div style={{ display:'flex', flexDirection:'column', height:'100%', overflow:'hidden', padding:'8px 14px' }}>
            {status?.kpi && (
              <div style={st.statRow}>
                <Stat label="발급" value={numFmt(status.kpi.issued)} color="#2563eb" />
                <Stat label="사용" value={numFmt(status.kpi.used)} color="#059669" />
                <Stat label="미사용" value={numFmt(status.kpi.unused)} color="#6b7280" />
                <Stat label="사용률" value={fmtPct(status.kpi.use_rate)} color="#7c3aed" />
                <Stat label="만료(미사용)" value={numFmt(status.kpi.expired)} color="#ef4444" />
                <Stat label="알림톡발송" value={numFmt(status.kpi.kakao_sent)} color="#f59e0b" />
              </div>
            )}
            <div style={{ flex:1, minHeight:0, overflow:'hidden' }}>
              <DataGrid menuId={MENU_ID} gridId="dw_status" columns={STATUS_COLS} data={status?.rows || []}
                excelName="쿠폰사용현황" showFooter emptyMessage="[조회] 버튼을 누르세요." />
            </div>
          </div>
        )}
      </div>

      <CustomerSelectDialog
        show={custDlg} h_id={filters.h_id} s_id={filters.s_id}
        onAddMany={(rows) => { addCustomers(rows); }}
        onClose={() => setCustDlg(false)} />

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg(p => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

const Stat = ({ label, value, color }) => (
  <div style={st.statCard}>
    <div style={{ fontSize:10, color:'#9ca3af', fontWeight:500 }}>{label}</div>
    <div style={{ fontSize:18, fontWeight:700, color, letterSpacing:-0.5 }}>{value}</div>
  </div>
);

const st = {
  sel: { height:26, fontSize:12, border:'1px solid #ccc', borderRadius:3, padding:'0 6px' },
  sect: { fontSize:12, fontWeight:700, color:'#374151', margin:'10px 0 6px' },
  srcBtn: { flex:1, border:'1px solid #d1d5db', background:'#fff', borderRadius:6, padding:'5px 0', fontSize:11.5, fontWeight:600, color:'#6b7280', cursor:'pointer' },
  srcBtnActive: { background:'#eff6ff', color:'#2563eb', borderColor:'#2563eb' },
  primaryBtn: { height:28, border:'none', background:'#2563eb', color:'#fff', borderRadius:6, padding:'0 14px', fontSize:12, fontWeight:600, cursor:'pointer' },
  ghostBtn: { height:28, border:'1px solid #d1d5db', background:'#fff', color:'#374151', borderRadius:6, padding:'0 12px', fontSize:12, cursor:'pointer' },
  chk: { display:'flex', alignItems:'center', gap:6, fontSize:12, color:'#374151', margin:'6px 0' },
  issueBtn: { width:'100%', height:36, border:'none', background:'#059669', color:'#fff', borderRadius:6, fontSize:13, fontWeight:700, cursor:'pointer' },
  empty: { display:'flex', alignItems:'center', justifyContent:'center', height:'100%', color:'#9ca3af', fontSize:14 },
  statRow: { display:'flex', gap:10, marginBottom:8, flexWrap:'wrap', flexShrink:0 },
  statCard: { background:'#fff', border:'1px solid rgba(0,0,0,.04)', borderRadius:10, padding:'8px 14px', boxShadow:'0 1px 3px rgba(0,0,0,.05)', minWidth:90 },
};

export default CustomerCoupon;
