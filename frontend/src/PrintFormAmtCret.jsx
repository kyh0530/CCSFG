/**
 * PrintFormAmtCret – 영수증 금액 이벤트(매장) (환경관리 > 영수증 금액 이벤트(매장))  [CCSFG 2026-11-05]
 * PB 원본: w_print_form_amt_cret (ccprintform.pbl) / 메뉴 m_print_event_amt
 * API: backend/master_data/print_form_amt_router.py (/api/print-form-amt/list · /save) · 양식 배치 /api/pbdw/specs
 *
 *  - 위쪽: 영수증 금액 이벤트 사용 · 기간 · 결제 금액 (PB dw_2 d_print_form_event_amt — PRINT_FORM B2/-435)
 *  - 왼쪽: 매장 목록 + '등록' 체크(d_shop_pf_rtv) — 매장 '전체'로 조회하면(본사 등록) 저장 때 체크한 매장에 나눠 넣음(PB ue_share_shop)
 *  - 오른쪽: 금액 이벤트 문구(d_print_form_mng, 'BF') — 입력은 영수증 이벤트 관리와 같음
 *  - [삭제]: 고른 줄을 목록에서 빼고 [저장] 때 반영(PB ue_delete — 확인 없이 줄만 지움)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import DateRangePicker from './DateRangePicker';
import { INPUT_STYLE } from './ClearableInput';
import { numFmt } from './formatUtils';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';

const DW = 'd_print_form_mng';
const DW_SHOP = 'd_shop_pf_rtv';
const SHOP_W = 1202;   // PB dw_shop_sel 너비 — 이 안의 칸만
const SIZE = ['prtf_dbl_yn', 'prtf_wdt_yn', 'prtf_hgt_yn'];
const ROW_KEYS = ['prtf_no', 'prtf_nm', 'live_yn', 'sort_no', 'prtf_nl_yn', ...SIZE];
const pad = (n) => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });

const PrintFormAmtCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [specs, setSpecs] = useState({});
  const [data, setData] = useState(null);
  const [shops, setShops] = useState(null);
  const [scope, setScope] = useState(null);   // 조회한 범위 (저장 때 그대로)
  const [hdr, setHdr] = useState({ live_yn: 'N', fromDate: todayStr(), toDate: todayStr(), info: '' });
  const [hdrInfo, setHdrInfo] = useState(null);
  const [dels, setDels] = useState([]);
  const [changed, setChanged] = useState(false);   // 위쪽·매장 체크를 바꿨는지
  const [selRow, setSelRow] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);
  const hq = data?.mode === 'hq';

  const load = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    const sc = { h_id: filters.h_id, s_id: filters.s_id || '', b_id: filters.b_id || '', shop_id: filters.shop_id || 'ALL' };
    setLoading(true);
    try {
      const d = await apiFetch('/api/print-form-amt/list', sc);
      if (!d) return;
      setData({ ...d, rows: d.rows.map((r) => ({ ...r, _uid: ++uidRef.current })) });
      setShops({ rows: (d.shops || []).map((r) => ({ ...r, _uid: ++uidRef.current })), args: {} });
      const h = d.header;   // PB ue_confirm — 없으면 사용 안 함 · 오늘~오늘
      setHdr(h ? { live_yn: h.live_yn || 'N', fromDate: (h.prtf_fm_dt || todayStr()).slice(0, 10), toDate: (h.prtf_to_dt || todayStr()).slice(0, 10), info: h.info ?? '' }
        : { live_yn: 'N', fromDate: todayStr(), toDate: todayStr(), info: '' });
      setHdrInfo(h); setScope(sc); setDels([]); setChanged(false); setSelRow(null);
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  useEffect(() => {   // PB ue_postopen — 본사가 있으면 바로 조회
    apiFetchRaw('/api/pbdw/specs', { dws: [DW, DW_SHOP].join(',') })
      .then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
    if (filters.h_id) load();
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = () => (data?.rows || []).filter((r) => r._new || r._dirty);
  const pending = () => dirty().length + dels.length + (changed ? 1 : 0);
  const doSearch = () => {
    if (pending()) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 내용이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?',
        onOk: () => { closeConfirm(); load(); } });
      return;
    }
    load();
  };

  const onEdit = useCallback((row, key, v) => {
    setData((p) => (p ? { ...p, rows: p.rows.map((r) => {
      if (r._uid !== row._uid) return r;
      const n = { ...r, [key]: v, _dirty: true };
      if (SIZE.includes(key) && v === 'Y') SIZE.filter((k) => k !== key).forEach((k) => { n[k] = 'N'; });   // PB ue_change
      return n;
    }) } : p));
  }, []);
  const edit = useMemo(() => ({ onChange: onEdit, cols: {
    prtf_nm: { maxBytes: 100 },   // PRINT_FORM.PRTF_NM varchar(100)
    live_yn: { check: true }, sort_no: { num: true },
    prtf_no: { check: { on: '-101', off: '0' }, when: (r) => !!r._new },
    prtf_nl_yn: { check: true }, prtf_dbl_yn: { check: true }, prtf_wdt_yn: { check: true }, prtf_hgt_yn: { check: true },
  } }), [onEdit]);
  const onShopEdit = useCallback((row, key, v) => {
    setShops((p) => ({ ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: v } : r)) })); setChanged(true);
  }, []);
  const shopEdit = useMemo(() => ({ onChange: onShopEdit, cols: { use_yn: { check: true } } }), [onShopEdit]);
  const shopHide = useMemo(() => (specs[DW_SHOP]?.objects || []).filter((o) => o.band === 'detail' && Number(o.x) >= SHOP_W).map((o) => o.name), [specs]);
  const toggleAll = () => {
    const on = !(shops?.rows || []).every((r) => r.use_yn === 'Y');
    setShops((p) => ({ ...p, rows: p.rows.map((r) => ({ ...r, use_yn: on ? 'Y' : 'N' })) })); setChanged(true);
  };

  const doNew = () => {   // PB ue_new
    if (!data) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = { prtf_id: 'BF', prtf_no: '0', prtf_nm: '', live_yn: 'Y', prtf_nl_yn: 'N', prtf_dbl_yn: 'N', prtf_wdt_yn: 'N', prtf_hgt_yn: 'N',
      _new: true, _uid: ++uidRef.current };
    setData((p) => ({ ...p, rows: [...p.rows, n] })); setSelRow(n._uid);
  };
  const doDelete = () => {   // PB ue_delete — 줄만 지우고 [저장] 때 반영
    const r = data?.rows.find((x) => x._uid === selRow);
    if (!r) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }
    setData((p) => ({ ...p, rows: p.rows.filter((x) => x._uid !== r._uid) })); setSelRow(null);
    if (!r._new) { setDels((p) => [...p, r.prtf_no]); showMsg('목록에서 뺐습니다. [저장]을 눌러야 삭제됩니다.', 'info'); }
  };
  const doSave = () => {
    if (!data) { showMsg('먼저 조회하세요.', 'warning'); return; }
    if (!data.rows.length) { showMsg('이벤트 내역을 입력하세요', 'warning'); return; }   // PB 문구
    const n = pending();
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    const used = (shops?.rows || []).filter((r) => r.use_yn === 'Y').length;
    const msg = hq ? `${n}건을 저장하시겠습니까?\n매장 '전체'로 저장하면 ${hdr.live_yn === 'Y' ? `등록 체크한 매장 ${used}곳에 똑같이 나눠 넣습니다.` : '이벤트를 끄므로 목록 매장의 금액 이벤트를 모두 지웁니다.'}`
      : `${n}건을 저장하시겠습니까?`;
    setConfirmDlg({ show: true, type: hq ? 'warning' : undefined, message: msg, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        const all = data.rows;
        const rows = dirty().map((r) => ({ _line: all.indexOf(r) + 1, _new: !!r._new, ...Object.fromEntries(ROW_KEYS.map((k) => [k, r[k] ?? null])) }));
        const d = await post('/api/print-form-amt/save', { h_id: scope.h_id, s_id: scope.s_id, shop_id: scope.shop_id, rows, deletes: dels,
          header: { live_yn: hdr.live_yn, prtf_fm_dt: hdr.fromDate, prtf_to_dt: hdr.toDate, info: hdr.info },
          shops: hq ? shops.rows.map((r) => ({ s_id: r.s_id, shop_id: r.shop_id, use_yn: r.use_yn })) : [] });
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0} · 수정 ${d?.updated ?? 0} · 삭제 ${d?.deleted ?? 0}건${hq ? ` · 매장 분배 ${d?.shared ?? 0}줄` : ''})`, 'success');
        await load();
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); setLoading(false); }
    } });
  };

  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '8px 12px', borderBottom: '1px solid #e5e7eb', fontSize: 12, background: '#f8fafc' };
  const fmt = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '');
  const setH = (p) => { setHdr((x) => ({ ...x, ...p })); setChanged(true); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={(b) => (b === 'search' ? doSearch() : b === 'new' ? doNew() : b === 'save' ? doSave() : b === 'delete' ? doDelete()
          : b === 'close' ? onClose?.() : null)} />
      <div style={box}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
          <input type="checkbox" checked={hdr.live_yn === 'Y'} onChange={(e) => setH({ live_yn: e.target.checked ? 'Y' : 'N' })} />영수증 금액 이벤트 사용
        </label>
        <DateRangePicker fromDate={hdr.fromDate} toDate={hdr.toDate} label="영수증 금액 이벤트 기간" onChange={(d) => setH({ fromDate: d.fromDate, toDate: d.toDate })} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>결제 금액
          <input value={hdr.info === '' || hdr.info == null ? '' : numFmt(String(hdr.info).replace(/,/g, ''))}
            onChange={(e) => setH({ info: e.target.value.replace(/[^0-9]/g, '').slice(0, 9) })}
            style={{ ...INPUT_STYLE, width: 110, textAlign: 'right' }} />원
        </label>
        {hdrInfo && <span style={{ color: '#6b7280' }}>등록 {fmt(hdrInfo.cret_dt)} {hdrInfo.cret_id || ''} · 수정 {fmt(hdrInfo.mod_dt)} {hdrInfo.mod_id || ''}</span>}
      </div>
      <div style={{ padding: '5px 12px', fontSize: 12, color: hq ? '#b45309' : '#6b7280', borderBottom: '1px solid #e5e7eb' }}>
        {hq ? "매장 '전체'로 조회했습니다 — 본사 문구를 고치고, 저장하면 왼쪽에서 '등록' 체크한 매장에 똑같이 나눠 넣습니다."
          : '고른 매장의 금액 이벤트만 고칩니다.'} 확대·가로 확대·세로 확대는 하나만 고를 수 있습니다.
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        <div style={{ flex: '0 0 300px', minWidth: 0, display: 'flex', flexDirection: 'column', borderRight: '1px solid #e5e7eb' }}>
          {hq && <div style={{ padding: 6, borderBottom: '1px solid #e5e7eb' }}><button type="button" className="shop-toggle-btn" onClick={toggleAll}>전체 선택/해제</button></div>}
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            {specs[DW_SHOP] && shops
              ? <PbGrid spec={specs[DW_SHOP]} data={shops} hide={shopHide} edit={hq ? shopEdit : undefined} />
              : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 주세요.</div>}
          </div>
        </div>
        <div style={{ flex: 1, minWidth: 0, overflow: 'auto' }}>
          {specs[DW] && data
            ? <PbGrid spec={specs[DW]} data={data} edit={edit} onRowClick={(r) => setSelRow(r._uid)} selected={(r) => r._uid === selRow} />
            : null}
        </div>
      </div>
      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default PrintFormAmtCret;
