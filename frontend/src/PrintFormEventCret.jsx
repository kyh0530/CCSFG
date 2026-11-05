/**
 * PrintFormEventCret – 영수증 이벤트 관리 (환경관리 > 영수증 이벤트 관리)  [CCSFG 2026-11-05]
 * PB 원본: w_print_form_cret (ccprintform.pbl) / 메뉴 m_63
 * API: backend/master_data/print_form_event_router.py (/api/print-form-event/list · /save) · 양식 배치 /api/pbdw/specs
 *
 *  - 위쪽: 영수증 이벤트 사용 · 기간 (PB dw_2 d_print_form_event — PRINT_FORM B2/-433 한 줄)
 *  - 아래: 영수증에 찍는 이벤트 문구(d_print_form_mng, 'BE') — 내역·사용·순서·난수발생(새 줄만)·줄바꿈·확대/가로/세로(셋 중 하나만, PB ue_change)
 *  - 브랜드 필수(PB 402), '전체조회'(처음 꺼짐 = 사용 중만), [삭제] 고른 줄 확인 후 바로(PB)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import DateRangePicker from './DateRangePicker';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';

const DW = 'd_print_form_mng';
const SIZE = ['prtf_dbl_yn', 'prtf_wdt_yn', 'prtf_hgt_yn'];
const ROW_KEYS = ['prtf_no', 'prtf_nm', 'live_yn', 'sort_no', 'prtf_nl_yn', ...SIZE];
const pad = (n) => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });

const PrintFormEventCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [liveAll, setLiveAll] = useState(false);   // PB cbx_live (처음 꺼짐)
  const [spec, setSpec] = useState(null);
  const [data, setData] = useState(null);
  const [hdr, setHdr] = useState({ live_yn: 'N', fromDate: todayStr(), toDate: todayStr() });
  const [hdrInfo, setHdrInfo] = useState(null);
  const [hdrDirty, setHdrDirty] = useState(false);
  const [selRow, setSelRow] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);

  const load = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }  // PB f_msg(402)
    setLoading(true);
    try {
      const d = await apiFetch('/api/print-form-event/list', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', live_all: liveAll });
      if (!d) return;
      setData({ ...d, rows: d.rows.map((r) => ({ ...r, _uid: ++uidRef.current })) });
      const h = d.header;   // PB ue_confirm — 없으면 사용 안 함 · 오늘~오늘
      setHdr(h ? { live_yn: h.live_yn || 'N', fromDate: (h.prtf_fm_dt || todayStr()).slice(0, 10), toDate: (h.prtf_to_dt || todayStr()).slice(0, 10) }
        : { live_yn: 'N', fromDate: todayStr(), toDate: todayStr() });
      setHdrInfo(h); setHdrDirty(false); setSelRow(null);
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  useEffect(() => {   // PB ue_postopen — 브랜드가 있으면 바로 조회
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpec(d[DW])).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
    if (filters.h_id && filters.s_id) load();
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = () => (data?.rows || []).filter((r) => r._new || r._dirty);
  const doSearch = () => {
    if (dirty().length || hdrDirty) {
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
    prtf_no: { check: { on: '-101', off: '0' }, when: (r) => !!r._new },   // 난수발생 (키 — 새 줄만)
    prtf_nl_yn: { check: true }, prtf_dbl_yn: { check: true }, prtf_wdt_yn: { check: true }, prtf_hgt_yn: { check: true },
  } }), [onEdit]);

  const doNew = () => {   // PB ue_new
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!data) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = { h_id: filters.h_id, s_id: filters.s_id, shop_id: data.args?.shop_id || 'ALL', prtf_id: 'BE', prtf_no: '0', prtf_nm: '', live_yn: 'Y',
      prtf_nl_yn: 'N', prtf_dbl_yn: 'N', prtf_wdt_yn: 'N', prtf_hgt_yn: 'N', _new: true, _uid: ++uidRef.current };
    setData((p) => ({ ...p, rows: [...p.rows, n] })); setSelRow(n._uid);
  };
  const header = () => ({ live_yn: hdr.live_yn, prtf_fm_dt: hdr.fromDate, prtf_to_dt: hdr.toDate });
  const send = (deletes = []) => {
    const all = data.rows;
    const rows = dirty().map((r) => ({ _line: all.indexOf(r) + 1, _new: !!r._new, ...Object.fromEntries(ROW_KEYS.map((k) => [k, r[k] ?? null])) }));
    return post('/api/print-form-event/save', { h_id: data.args?.h_id, s_id: data.args?.s_id, shop_id: data.args?.shop_id, rows, deletes, header: header() });
  };
  const doSave = () => {
    if (!data) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = dirty().length + (hdrDirty ? 1 : 0);
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        const d = await send();
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0} · 수정 ${d?.updated ?? 0}건)`, 'success');   // PB f_msg(205)
        await load();
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); setLoading(false); }
    } });
  };
  const doDelete = () => {   // PB ue_delete
    const r = data?.rows.find((x) => x._uid === selRow);
    if (!r) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }
    if (r._new) { setData((p) => ({ ...p, rows: p.rows.filter((x) => x._uid !== r._uid) })); setSelRow(null); return; }
    setConfirmDlg({ show: true, type: 'error', message: `'${r.prtf_nm || r.prtf_no}' 을(를) 삭제하시겠습니까?`, onOk: async () => {   // PB f_msg(104)
      closeConfirm(); setLoading(true);
      try {
        setData((p) => ({ ...p, rows: p.rows.filter((x) => x._uid !== r._uid) }));
        const d = await send([r.prtf_no]);
        showMsg(`삭제했습니다. (${d?.deleted ?? 0}건)`, 'success');
        await load();
      } catch (e) { showMsg('삭제 오류: ' + (e?.message || e), 'error'); setLoading(false); }
    } });
  };

  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '8px 12px', borderBottom: '1px solid #e5e7eb', fontSize: 12, background: '#f8fafc' };
  const fmt = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'new' ? doNew() : b === 'save' ? doSave() : b === 'delete' ? doDelete()
            : b === 'close' ? onClose?.() : null)}>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={liveAll} onChange={(e) => setLiveAll(e.target.checked)} />전체조회
          </label>
        </PageToolbar>
      </div>
      <div style={box}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
          <input type="checkbox" checked={hdr.live_yn === 'Y'} onChange={(e) => { setHdr((p) => ({ ...p, live_yn: e.target.checked ? 'Y' : 'N' })); setHdrDirty(true); }} />
          영수증 이벤트 사용
        </label>
        <DateRangePicker fromDate={hdr.fromDate} toDate={hdr.toDate} label="영수증 이벤트 기간"
          onChange={(d) => { setHdr((p) => ({ ...p, fromDate: d.fromDate, toDate: d.toDate })); setHdrDirty(true); }} />
        {hdrInfo && <span style={{ color: '#6b7280' }}>등록 {fmt(hdrInfo.cret_dt)} {hdrInfo.cret_id || ''} · 수정 {fmt(hdrInfo.mod_dt)} {hdrInfo.mod_id || ''}</span>}
      </div>
      <div style={{ padding: '5px 12px', fontSize: 12, color: '#6b7280', borderBottom: '1px solid #e5e7eb' }}>
        영수증에 찍을 문구를 줄마다 넣습니다. 확대·가로 확대·세로 확대는 하나만 고를 수 있습니다. 난수발생은 새 줄을 넣을 때만 고를 수 있습니다.
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {spec && data
          ? <PbGrid spec={spec} data={data} edit={edit} onRowClick={(r) => setSelRow(r._uid)} selected={(r) => r._uid === selRow} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>브랜드를 고르고 조회 버튼을 눌러 주세요.</div>}
      </div>
      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default PrintFormEventCret;
