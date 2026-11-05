/**
 * GoodsRstCret – 상품 예약 등록 (상품관리 > 상품 예약 등록)  [CCSFG 2026-10-28]
 * PB 원본: w_goods_rst_cret (ccgoods.pbl) / 메뉴 m_goods_add_fct_cret → 별칭 m_goods_rst_cret (ccsfgMenuMap — webCC 상품 추가기능 화면 키와 이름이 같음)
 * API: backend/master_data/goods_rst_cret_router.py (/api/goods-rst/list · /detail · /save · /cancel) · 양식 배치 /api/pbdw/specs
 *
 *  - 브랜드 필수(PB f_msg 402), 기간(예약일, 처음 오늘~오늘 PB em_fm·em_to) → 왼쪽 예약 목록, 조회 뒤 첫 예약 자동(PB retrieveend)
 *  - 예약을 누르면 오른쪽에 예약 상품(위쪽 매장으로 거름 — PB arg_shop_id) — 매장ID·상품ID·상품명·소분류·판매단가·유형·사용·순서 입력
 *    [신규] 줄 추가 · [저장] · [삭제](확인 후 바로, PB ue_save('D')) · 사용 칸 더블클릭 = 그 줄부터 끝까지 같은 값(PB doubleclicked)
 *    반영된 예약은 고칠 수 없음(PB 문구)
 *  - [예약 취소](PB pb_1): 고른 예약의 사용을 끔 — 반영된 예약은 불가
 *  - '복원데이터 보기'(PB cbx_rbk): 예약 반영 전 상품 백업을 보여 줌(보기만)
 *  - 2단계(2026-10-28): [+ 엑셀 예약 만들기](PB p_3 → w_goods_rst_excel_cret): 예약일시·상품등록 허용여부 + 엑셀 A~H(2행부터) → 미리 보기 → [저장]
 *    엑셀 형식 다운·매장ID 다운(상품명칭 등록과 같은 /api/goods-rename/shops)
 *    [복원](PB pb_restore — '복원데이터 보기' 때만): 예약 목록의 '복원' 체크 줄을 SP_GOODS_RBK_RESTORE 로 되돌림 (본사·브랜드 계정)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import DateRangePicker from './DateRangePicker';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { pbTermPresets, todayStr } from './pbTerm';

const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);   // PB ddlb_term
const DW_LIST = 'd_goods_rst_cret_mst_list';
const DW_DTL = 'd_goods_rst_cret_dtl';
const DW_RBK = 'd_goods_rbk_cret_dtl';
// 칸 한도 = GOODS_RST_CRET_DTL varchar 바이트 (sys.columns)
const DTL_EDIT = { shop_id: { maxBytes: 10 }, gd_id: { maxBytes: 10 }, gd_nm: { maxBytes: 100 }, gdmr_id: { maxBytes: 10 },
  gd_uc: { num: true }, gdspt_id: { maxBytes: 10 }, live_yn: { check: true }, sort_no: { num: true } };
const KEYS = ['rst_cret_dtl_no', ...Object.keys(DTL_EDIT)];
const BTN = { width: 'auto', flex: 'none', padding: '0 12px', height: 26 };
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });
const DW_XL = 'd_goods_rst_excel_cret_dtl';
// PB d_goods_rst_cret_dtl_excel_external 칸 순서 (A~H)
const XL = ['shop_id', 'gd_nm', 'gd_uc', 'gdmr_id', 'gd_id', 'sort_no', 'gdspt_id', 'live_yn'];
const XL_HEAD = ['매장ID(본사: ALL)', '상품명(필수)', '판매가(필수)', '상품분류ID(필수)', '상품ID(필수)', '화면순서', '상품유형', '사용(Y/N)'];
const saveXlsx = (aoa, name) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Sheet1'); XLSX.writeFile(wb, name); };
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const GoodsRstCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [dates, setDates] = useState(() => ({ fromDate: todayStr(), toDate: todayStr() }));
  const [showRbk, setShowRbk] = useState(false);   // cbx_rbk 복원데이터 보기
  const [specs, setSpecs] = useState({});
  const [list, setList] = useState(null);
  const [selNo, setSelNo] = useState(null);
  const [det, setDet] = useState(null);           // { mst, dtl, rbk }
  const [dels, setDels] = useState([]);
  const [selRow, setSelRow] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);
  const detCtrl = useRef(null);
  const fileRef = useRef(null);
  const [xl, setXl] = useState(null);             // 엑셀 예약 창 { date, time, st, rows }
  const [rbkPick, setRbkPick] = useState({});     // 복원 체크 { rst_cret_no: 'Y' }
  useEffect(() => () => detCtrl.current?.abort(), []);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: [DW_LIST, DW_DTL, DW_RBK, DW_XL].join(',') })
      .then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const cur = list?.rows?.find((r) => r.rst_cret_no === selNo) || null;
  const reflected = cur?.rst_yn === 'Y';
  const dirty = () => (det?.dtl?.rows || []).filter((r) => r._new || r._dirty);
  const pending = () => dirty().length + dels.length;

  const loadDetail = async (row, shopId) => {   // PB rowfocuschanged
    detCtrl.current?.abort();
    const ctrl = new AbortController(); detCtrl.current = ctrl;
    setLoading(true);
    try {
      const d = await apiFetchRaw('/api/goods-rst/detail', { h_id: row.h_id, s_id: row.s_id, rst_cret_no: row.rst_cret_no,
        shop_id: shopId || 'ALL', rbk_cret_no: row.rbk_cret_no || 0 }, { signal: ctrl.signal });
      if (d) {
        setDet({ ...d, dtl: { ...d.dtl, rows: (d.dtl?.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })) } });
        setDels([]); setSelRow(null);
      }
    } catch (e) { if (e?.name !== 'AbortError') showMsg('조회 오류: ' + (e?.message || e), 'error'); }
    finally { if (detCtrl.current === ctrl) setLoading(false); }
  };
  const runSearch = async (keepNo) => {
    setLoading(true);
    try {
      const d = await apiFetch('/api/goods-rst/list', { h_id: filters.h_id, s_id: filters.s_id, fm_dt: dates.fromDate, to_dt: dates.toDate });
      if (!d) return;
      setList(d); setDet(null);
      const first = d.rows?.find((r) => r.rst_cret_no === keepNo) || d.rows?.[0];
      setSelNo(first ? first.rst_cret_no : null);
      if (first) await loadDetail(first, filters.shop_id);   // PB retrieveend → 첫 예약
      else showMsg('조회된 예약이 없습니다.', 'info');
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  const guard = (fn) => {
    if (pending()) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 줄이 있습니다. 계속하면 사라집니다. 계속하시겠습니까?',
        onOk: () => { closeConfirm(); fn(); } });
      return;
    }
    fn();
  };
  const doSearch = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }  // PB f_msg(402)
    if (dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    guard(() => runSearch(selNo));
  };
  const pickList = (r) => { if (r.rst_cret_no !== selNo) guard(() => { setSelNo(r.rst_cret_no); loadDetail(r, filters.shop_id); }); };

  /* ── 예약 상품 줄 ── */
  const canEdit = !!cur && !reflected && !showRbk;
  const onEdit = useCallback((row, key, v) => {
    setDet((p) => (p ? { ...p, dtl: { ...p.dtl, rows: p.dtl.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: key === 'gd_id' || key === 'shop_id' ? String(v).toUpperCase() : v, _dirty: true } : r)) } } : p));
  }, []);
  const onDbl = useCallback((row, key) => {   // PB doubleclicked — 체크 칸: 그 줄부터 끝까지 같은 값
    setConfirmDlg({ show: true, message: '사용의 선택 라인 부터 마지막 라인까지 설정을 바꾸시겠습니까?', onOk: () => {
      setConfirmDlg((p) => ({ ...p, show: false }));
      setDet((p) => { const rows = p.dtl.rows; const i = rows.findIndex((r) => r._uid === row._uid); const v = rows[i]?.[key];
        return { ...p, dtl: { ...p.dtl, rows: rows.map((r, j) => (j > i && r[key] !== v ? { ...r, [key]: v, _dirty: true } : r)) } }; });
    } });
  }, []);
  const edit = useMemo(() => (canEdit ? { onChange: onEdit, onDblClick: onDbl, cols: DTL_EDIT } : undefined), [canEdit, onEdit, onDbl]);

  const noEdit = () => {
    if (!cur) { showMsg('예약을 먼저 고르세요.', 'warning'); return true; }
    if (showRbk) { showMsg('복원 데이터는 수정할 수 없습니다!\n\n상품예약 등록 또는 상품을 직접 수정해 주세요', 'warning'); return true; }   // PB 문구
    if (reflected) { showMsg('이미 반영된 데이터는 신규 및 수정이 불가 합니다.', 'warning'); return true; }   // PB 문구
    return false;
  };
  const doNew = () => {   // PB ue_new
    if (noEdit()) return;
    const n = { h_id: cur.h_id, s_id: cur.s_id, rst_cret_no: cur.rst_cret_no, shop_id: filters.shop_id && filters.shop_id !== 'ALL' ? filters.shop_id : '',
      rst_dtl_yn: 'N', live_yn: 'Y', _new: true, _uid: ++uidRef.current };
    setDet((p) => ({ ...p, dtl: { ...p.dtl, rows: [...p.dtl.rows, n] } })); setSelRow(n._uid);
  };
  const send = async (extraDel = []) => {
    const all = det.dtl.rows;
    const rows = dirty().map((r) => ({ _line: all.indexOf(r) + 1, _new: !!r._new, ...Object.fromEntries(KEYS.map((k) => [k, r[k] ?? null])) }));
    return post('/api/goods-rst/save', { h_id: cur.h_id, s_id: cur.s_id, rst_cret_no: cur.rst_cret_no, rows, deletes: [...dels, ...extraDel] });
  };
  const doSave = () => {
    if (noEdit()) return;
    const n = pending();
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        const d = await send();
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0} · 수정 ${d?.updated ?? 0} · 삭제 ${d?.deleted ?? 0}건)`, 'success');   // PB f_msg(205)
        await loadDetail(cur, filters.shop_id);
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };
  const doDelete = () => {   // PB ue_delete
    if (noEdit()) return;
    const r = det?.dtl?.rows.find((x) => x._uid === selRow);
    if (!r) { showMsg('삭제할 줄을 고르세요.', 'warning'); return; }
    if (r._new) { setDet((p) => ({ ...p, dtl: { ...p.dtl, rows: p.dtl.rows.filter((x) => x._uid !== r._uid) } })); setSelRow(null); return; }
    setConfirmDlg({ show: true, type: 'error', message: `${r.gd_nm || r.gd_id} 줄을 삭제하시겠습니까?${pending() ? '\n(고친 내용도 함께 저장됩니다)' : ''}`, onOk: async () => {
      closeConfirm(); setLoading(true);
      try {
        setDet((p) => ({ ...p, dtl: { ...p.dtl, rows: p.dtl.rows.filter((x) => x._uid !== r._uid) } }));
        const d = await send([r.rst_cret_dtl_no]);
        showMsg(`삭제했습니다. (삭제 ${d?.deleted ?? 0}건)`, 'success');
        await loadDetail(cur, filters.shop_id);
      } catch (e) { showMsg('삭제 오류: ' + (e?.message || e), 'error'); await loadDetail(cur, filters.shop_id); } finally { setLoading(false); }
    } });
  };
  const doCancel = () => {   // PB wf_goods_rst_cret_mst_delete
    if (!cur) { showMsg('예약을 먼저 고르세요.', 'warning'); return; }
    if (reflected) { showMsg('반영된 데이터는 수정할 수 없습니다!', 'warning'); return; }   // PB 문구
    setConfirmDlg({ show: true, type: 'warning', message: '선택한 예약 항목을 취소 하시겠습니까?', onOk: async () => {   // PB f_msg(222)
      closeConfirm(); setLoading(true);
      try {
        await post('/api/goods-rst/cancel', { h_id: cur.h_id, s_id: cur.s_id, rst_cret_no: cur.rst_cret_no });
        showMsg('예약을 취소했습니다.', 'success');
        await runSearch();
      } catch (e) { showMsg('취소 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };

  /* ── 2단계: 복원 (PB wf_goods_restore) ── */
  const listView = useMemo(() => (list ? { ...list, rows: list.rows.map((r) => ({ ...r, rbk: rbkPick[r.rst_cret_no] || 'N' })) } : null), [list, rbkPick]);
  const listEdit = useMemo(() => (showRbk ? { onChange: (row, key, v) => setRbkPick((p) => ({ ...p, [row.rst_cret_no]: v })), cols: { rbk: { check: true } } } : undefined), [showRbk]);
  const doRestore = () => {
    const picked = (list?.rows || []).filter((r) => rbkPick[r.rst_cret_no] === 'Y');
    if (!list?.rows?.length) { showMsg('복원할 데이터가 없습니다', 'warning'); return; }   // PB 문구
    if (!picked.length) { showMsg('복원할 데이터를 체크하세요.', 'warning'); return; }   // PB 문구
    const nos = picked.map((r) => r.rbk_cret_no).filter((n) => Number(n) > 0);
    if (!nos.length) { showMsg('체크한 예약에 백업 데이터가 없습니다(백업번호 0).', 'warning'); return; }
    setConfirmDlg({ show: true, type: 'warning', message: '선택된 항목으로 복원 하시겠습니까?\n(백업해 둔 상품명·분류·판매단가·유형·사용·순서로 상품이 되돌아갑니다)', onOk: async () => {   // PB f_msg(777)
      closeConfirm(); setLoading(true);
      try {
        await post('/api/goods-rst/restore', { h_id: filters.h_id, s_id: filters.s_id, rbk_cret_nos: nos });
        showMsg('복원을 완료 하였습니다.', 'success'); setRbkPick({});   // PB 문구
      } catch (e) { showMsg('복원 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };

  /* ── 2단계: 엑셀 예약 만들기 (PB w_goods_rst_excel_cret) ── */
  const openXl = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setXl({ date: tomorrow(), time: '00:00', st: 'I', rows: null });   // PB rst_st initial 'I'
  };
  const pickXl = () => setConfirmDlg({ show: true, message: '엑셀 등록을 하시겠습니까?\n(A 매장ID · B 상품명 · C 판매가 · D 상품분류ID · E 상품ID · F 화면순서 · G 상품유형 · H 사용, 2행부터)',
    onOk: () => { closeConfirm(); fileRef.current?.click(); } });
  const onXlFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const rd = new FileReader();
    rd.onload = (ev) => {
      try {
        const wb = XLSX.read(ev.target.result, { type: 'array' });
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false });
        const rows = aoa.slice(1).map((a, i) => ({ _line: i + 2, ...Object.fromEntries(XL.map((k, j) => [k, String(a[j] ?? '').trim()])) }))
          .filter((x) => XL.some((k) => x[k]));
        if (!rows.length) { showMsg('엑셀 자료가 없습니다.', 'warning'); return; }
        const miss = rows.find((x) => !x.shop_id || !x.gd_nm || !x.gdmr_id || !x.gd_id);   // PB wf_insert_excel
        if (miss) {
          const what = !miss.shop_id ? '매장코드를' : !miss.gd_nm ? '상품명을' : !miss.gdmr_id ? '상품분류ID를' : '상품ID를';
          showMsg(`엑셀파일의 ${miss._line}Line항목 중 ${what} 입력하세요.`, 'warning'); return;   // PB 문구
        }
        setXl((p) => ({ ...p, rows: { rows: rows.map((x) => ({ ...x, gd_id: x.gd_id.toUpperCase(), gd_uc: x.gd_uc.replace(/,/g, ''), live_yn: x.live_yn.toUpperCase() === 'N' ? 'N' : 'Y',
          flag: 'F', _uid: ++uidRef.current })), args: {} } }));
      } catch (er) { showMsg('엑셀 파일을 읽지 못했습니다: ' + (er?.message || er), 'error'); }
    };
    rd.readAsArrayBuffer(f);
  };
  const saveXl = () => {   // PB ue_save
    const rows = xl?.rows?.rows || [];
    if (!rows.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    if (!xl.date || !xl.time) { showMsg('예약일시를 입력하세요!', 'warning'); return; }   // PB 문구
    if (new Date(`${xl.date}T${xl.time}`) <= new Date()) { showMsg('예약일시는 현재 일자보다 커야 합니다!', 'warning'); return; }   // PB 문구
    setConfirmDlg({ show: true, message: `${rows.length}건을 ${xl.date} ${xl.time} 예약으로 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        const d = await post('/api/goods-rst/excel/create', { h_id: filters.h_id, s_id: filters.s_id, rst_dt: `${xl.date} ${xl.time}`, rst_st: xl.st,
          rows: rows.map((r) => ({ _line: r._line, ...Object.fromEntries(XL.map((k) => [k, r[k]])) })) });
        showMsg(`예약 ${d?.rst_cret_no} 번을 만들었습니다. (${d?.rows ?? 0}건)`, 'success');   // PB f_msg(205)
        setXl(null);
        if (dates.toDate < xl.date) setDates((p) => ({ ...p, toDate: xl.date }));
        await runSearch(d?.rst_cret_no);
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };
  const shopDown = async () => {   // PB cb_4 매장ID 다운 (공통 /api/goods-rename/shops)
    try {
      const d = await apiFetchRaw('/api/goods-rename/shops', { h_id: filters.h_id });
      saveXlsx([['ID', 'NAME'], ...(d || []).map((s) => [s.id, s.name])], '매장ID.xlsx');
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); }
  };

  const fmt = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '-');
  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid #e5e7eb' };
  const empty = (t) => <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{t}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'new' ? doNew() : b === 'save' ? doSave() : b === 'delete' ? doDelete()
            : b === 'close' ? onClose?.() : null)}>
          <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="예약일" presets={PRESETS} />
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={showRbk} onChange={(e) => setShowRbk(e.target.checked)} />복원데이터 보기
          </label>
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        <div style={{ flex: '0 0 32%', minWidth: 0, display: 'flex', flexDirection: 'column', borderRight: '1px solid #e5e7eb' }}>
          <div style={box}>
            <b style={{ fontSize: 12 }}>예약 목록</b>
            <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={openXl}>+ 엑셀 예약 만들기</button>
            <button type="button" className="shop-toggle-btn" style={BTN} onClick={doCancel}>예약 취소</button>
            {showRbk && <button type="button" className="shop-toggle-btn" style={{ ...BTN, color: '#b42318' }} onClick={doRestore}>복원</button>}
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            {specs[DW_LIST] && listView
              ? <PbGrid spec={specs[DW_LIST]} data={listView} edit={listEdit} onRowClick={pickList} selected={(r) => r.rst_cret_no === selNo} />
              : empty('브랜드와 예약일을 고르고 조회 버튼을 눌러 주세요.')}
          </div>
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ ...box, fontSize: 12, color: '#374151' }}>
            {cur ? (
              <>
                <b>예약 {cur.rst_cret_no}</b>
                <span>예약일 {fmt(cur.rst_dt)}</span>
                <span style={{ color: reflected ? '#b42318' : '#166534', fontWeight: 700 }}>{reflected ? '반영됨' : '미반영'}</span>
                <span>반영 일시 {fmt(cur.rst_run_dt)}</span>
                <span>{cur.rst_st === 'I' ? '신규상품만등록' : cur.rst_st === 'U' ? '신규,중복상품가능' : ''}</span>
                {reflected && <span style={{ color: '#6b7280' }}>반영된 예약은 고칠 수 없습니다.</span>}
              </>
            ) : <span style={{ color: '#9ca3af' }}>왼쪽에서 예약을 고르세요.</span>}
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            {showRbk
              ? (specs[DW_RBK] && det?.rbk ? <PbGrid spec={specs[DW_RBK]} data={det.rbk} /> : empty('이 예약에는 복원 데이터가 없습니다.'))
              : (specs[DW_DTL] && det
                ? <PbGrid spec={specs[DW_DTL]} data={det.dtl} edit={edit} onRowClick={(r) => setSelRow(r._uid)} selected={(r) => r._uid === selRow} />
                : empty(''))}
          </div>
        </div>
      </div>

      {xl && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.25)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#fff', borderRadius: 8, width: '86%', height: '80%', display: 'flex', flexDirection: 'column', boxShadow: '0 8px 24px rgba(0,0,0,.2)' }}>
            <div style={{ padding: '10px 14px', fontWeight: 700, borderBottom: '1px solid #e5e7eb' }}>엑셀로 상품 예약 만들기</div>
            <div style={box}>
              <span className="filter-label">예약일시</span>
              <input type="date" value={xl.date} onChange={(e) => setXl((p) => ({ ...p, date: e.target.value }))} style={{ height: 26, fontSize: 12 }} />
              <input type="time" value={xl.time} onChange={(e) => setXl((p) => ({ ...p, time: e.target.value }))} style={{ height: 26, fontSize: 12 }} />
              <div className="toolbar-radio-group">
                <label><input type="radio" name="rst_st" checked={xl.st === 'I'} onChange={() => setXl((p) => ({ ...p, st: 'I' }))} /><span>신규 상품만 등록</span></label>
                <label><input type="radio" name="rst_st" checked={xl.st === 'U'} onChange={() => setXl((p) => ({ ...p, st: 'U' }))} /><span>신규,중복 상품 가능</span></label>
              </div>
              <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={pickXl}>엑셀 올리기</button>
              <button type="button" className="shop-toggle-btn" style={BTN} onClick={() => saveXlsx([XL_HEAD], '상품예약_엑셀형식.xlsx')}>엑셀 형식 다운</button>
              <button type="button" className="shop-toggle-btn" style={BTN} onClick={shopDown}>매장ID 다운</button>
              <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={onXlFile} />
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
              {specs[DW_XL] && xl.rows
                ? <PbGrid spec={specs[DW_XL]} data={xl.rows} />
                : empty('예약일시와 허용여부를 고르고 [엑셀 올리기]로 파일을 고르세요. 미리 보고 [저장]하면 예약이 만들어집니다.')}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: 10, borderTop: '1px solid #e5e7eb' }}>
              <button type="button" className="shop-toggle-btn" style={BTN} onClick={() => setXl(null)}>닫기</button>
              <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={saveXl}>저장</button>
            </div>
          </div>
        </div>
      )}
      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default GoodsRstCret;
