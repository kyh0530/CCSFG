/**
 * DepartmentEntryCret – 기안 관리 (경영관리 > 기안 관리)  [CCSFG #42]
 * PB 원본: w_department_entry_cret (ccBussiness_Etc.pbl) / 메뉴 m_department_entry_cret
 * API: backend/business/department_entry_router.py (/api/department-entry) · 표 배치 /api/pbdw/specs
 *
 * 1단계(2026-11-05): 조회 · 기안 분석 / 2단계(2026-11-06): 기안 요청 / 3단계: 기안 확정 — 고정비 등록과 조회 탭의 계산서·증빙·송금리스트·인쇄·일괄 다운로드는 다음 단계
 *  - 조회(기안 조회, d_department_entry_rtv): 기안일 기간으로 불러오고 위쪽 고르는 칸은 화면에서 거름 (PB ue_filter_all 그대로)
 *      결제요청일을 체크하면 기간 = 그 날짜 2달 전 1일 ~ 그 달 말일로 불러오고 그 날짜만 보임 (PB ue_retrieve)
 *      검색 칸 맨 앞 '!' = 그 글자가 없는 줄만
 *  - 기안 분석(d_department_month_rtv): 기준 월 + 12개월 결제요청 금액, 회계팀검토·등록방법·기안요청자로 조회
 *  - 기안 요청(d_department_entry_cret / 입출금(미검증) d_department_entry_cret_expense): 위쪽 칸 거르기는 조회 탭과 같음
 *      칸을 고치면 그 줄 검증 'N' → [검증](서버가 업체·부서·매장·계정과목을 찾아 채움) → 저장. 검증 안 된 줄이 있으면 저장 막음
 *      [신규]=일반에서 새 줄(등록 유형 화면등록) · [삭제]=저장 안 된 새 줄만 · 엑셀등록=엑셀 2행부터 새 줄(등록 유형 엑셀)
 *      줄 번호(맨 앞 칸)는 화면에 보이는 순서 — 정렬은 화면이 한 번 하고(PB sort) 새 줄은 맨 아래
 *      더블클릭: 사용·결제방식·기안문서번호·정기결제 → 그 줄부터 끝까지 같은 값 (PB doubleclicked)
 *  - 기안 확정(d_department_entry_cfm_cret): 기안 관리자만 탭이 보임(PB open). 회계 체크 = 입출금 관리자, 자금 체크 = 기안 관리자,
 *      계산서 발행일 — 이 세 칸만 저장(PB 갱신 칸). 회계·자금을 바꾸면 그 등록자·시각을 서버가 채움. 더블클릭 = 그 줄부터 끝까지 같은 값
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { readExcelRows, excelDate, downloadExcelForm } from './excelImport';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { pbTermPresets, todayStr, ymd, relMonth } from './pbTerm';
import { isCcUser } from './ccUser';

const DW_LIST = 'd_department_entry_rtv';
const DW_MONTH = 'd_department_month_rtv';
const DW_REQ = { normal: 'd_department_entry_cret', expense: 'd_department_entry_cret_expense' };
// 기안 요청 입력 칸 — 글자 한도 = DEPARTMENT_ENTRY varchar 바이트 (sys.columns 2026-11-05, 서버 department_entry_req_db.BYTES 와 같게)
const CRG_DAY_OPTS = [{ value: '1', label: '1 비정기' }, { value: '10', label: '10일' }, { value: '25', label: '25일' }, { value: '32', label: '32 말일' }];
const EPSE_EDIT = { epse_bank_nm: { maxBytes: 50 }, epse_anum: { maxBytes: 50 }, epse_bank_onr_nm: { maxBytes: 50 },
  epse_trd_biz_no: { maxBytes: 15 }, epse_trd_nm: { maxBytes: 50 } };
// 회계·자금 확정된 줄은 입력 칸을 열지 않는다 (PB 는 고친 뒤 [검증]에서 '확정된 내역은 수정할 수 없습니다' 로 막음)
const canEditRow = (r) => r.dpte_cfm_yn !== 'Y' && r.dpte_crg_yn !== 'Y';
const withOpen = (cols) => Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, { ...v, when: canEditRow }]));
const reqEditCols = (kind, shopOpts) => withOpen(kind === 'expense'
  ? { trd_crg_dt: { options: CRG_DAY_OPTS }, dpte_crg_st: { maxBytes: 50, dbl: true }, dpte_mst_trd_biz_no: { maxBytes: 15 },
    trader_trd_biz_no: { maxBytes: 15 }, live_yn: { check: true }, ...EPSE_EDIT }
  : { department_dpt_nm: { maxBytes: 50 }, shop_id: { options: shopOpts }, dpte_nm: { maxBytes: 100 }, dpte_sub_nm: { maxBytes: 100 },
    dpte_content: { maxBytes: 1000 }, memo: { maxBytes: 200, dbl: true }, dpte_notice_amt: { num: true }, trd_crg_dt: { options: CRG_DAY_OPTS },
    dpte_cfm_dt: { date: true }, department_entry_etax_dt: { date: true }, dpte_crg_st: { maxBytes: 50, dbl: true },
    dpte_mst_trd_biz_no: { maxBytes: 15 }, trader_trd_biz_no: { maxBytes: 15 }, live_yn: { check: true }, ...EPSE_EDIT });
const DBL_MSG = { live_yn: '사용 체크를', dpte_crg_st: '결제방식을', memo: '기안문서번호를', trd_crg_dt: '정기결제를' };
// 엑셀 양식 (PB d_department_entry_excel_form) — 칸 순서대로 새 줄에 넣는다 (PB importfile)
const EXCEL_COLS = [['dpte_cfm_dt', '결제요청일(2018-01-01)'], ['department_dpt_nm', '주관부서명'], ['shop_id', '귀속부서(매장ID)'],
  ['dpte_nm', '계정과목'], ['dpte_sub_nm', '세부계정'], ['dpte_mst_trd_biz_no', '거래처ID'], ['trader_trd_biz_no', '송금처ID'],
  ['dpte_crg_st', '결제방식'], ['dpte_notice_amt', '금액'], ['dpte_content', '내용'], ['memo', '전자문서번호'], ['info', '정보'],
  ['department_entry_etax_dt', '계산서 발행일'], ['trd_crg_dt', '정기결제']];
// PB sort: bill_no · dpte_dt · department_dpt_nm · shop_id · dpte_nm · dpte_sub_nm · trader_trd_biz_no · dpte_notice_amt
const SORT_KEYS = ['bill_no', 'dpte_dt', 'department_dpt_nm', 'shop_id', 'dpte_nm', 'dpte_sub_nm', 'trader_trd_biz_no'];
const pbSort = (rows) => [...rows].sort((a, b) => {
  for (const k of SORT_KEYS) { const c = String(a[k] ?? '').localeCompare(String(b[k] ?? '')); if (c) return c; }
  return Number(a.dpte_notice_amt || 0) - Number(b.dpte_notice_amt || 0);
});
const DW_CFM = 'd_department_entry_cfm_cret';
const isY = (v) => String(v || '').toUpperCase() === 'Y';
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
// 등록 방법 (PB cbx_2~5·10·11, dpte_cret_st) — 처음엔 모두 체크
const KINDS = [['F', '고정비'], ['', '엑셀'], ['S', '화면등록'], ['E', '입출금'], ['O', '수발주'], ['L', '임대차']];
const CRG_DAYS = ['정기결제', '10일', '25일', '말일', '비정기'];   // PB ddplb_1 — '정기결제' = 거르지 않음
// 검색 칸 (PB sle_1~4·6·7): [키, 안내 글자, 거를 칸]
const SEARCHES = [['corp', '법인정보 검색', 'shop_memo'], ['crg', '결제방식 검색', 'dpte_crg_st'], ['doc', '전자문서번호', 'memo'],
  ['content', '내용 검색', 'dpte_content'], ['nm', '계정명 검색', 'dpte_nm'], ['sub', '세부계정 검색', 'dpte_sub_nm']];

const lastDay = (s) => { const d = new Date(`${s.slice(0, 7)}-01T00:00:00`); return ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
const day10 = (v) => String(v || '').slice(0, 10);
/** PB 검색 칸: 맨 앞 '!' 면 그 글자가 없는 줄, 아니면 있는 줄 (대소문자 무시) */
const textTest = (q, v) => {
  const s = String(q || '').trim();
  if (!s) return true;
  const not = s.startsWith('!');
  const k = (not ? s.slice(1) : s).toUpperCase();
  const has = String(v ?? '').toUpperCase().includes(k);
  return not ? !has : has;
};

const DepartmentEntryCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [tab, setTab] = useState('list');
  const [specs, setSpecs] = useState({});
  const [codes, setCodes] = useState({ depts: [], traders: [], users: [] });
  const [dates, setDates] = useState(() => ({ fromDate: todayStr(), toDate: todayStr() }));
  const [cfmUse, setCfmUse] = useState(false);
  const [cfmDt, setCfmDt] = useState(todayStr());
  const [etaxUse, setEtaxUse] = useState(false);
  const [etaxDt, setEtaxDt] = useState(todayStr());
  const [dpt, setDpt] = useState('');
  const [trd, setTrd] = useState('');
  const [usr, setUsr] = useState('');
  const [cfmSt, setCfmSt] = useState('A');   // 회계팀검토 A 전체 / Y 확인 / N 대기
  const [crgSt, setCrgSt] = useState('A');   // 자금팀확정
  const [tax, setTax] = useState({ on: true, off: true });   // 세금계산서 매칭·미매칭
  const [kinds, setKinds] = useState(() => new Set(KINDS.map(([k]) => k)));
  const [crgDay, setCrgDay] = useState('정기결제');
  const [kw, setKw] = useState({});
  const [month, setMonth] = useState(() => todayStr().slice(0, 7));
  const [res, setRes] = useState({ list: null, month: null });
  const [reqKind, setReqKind] = useState('normal');
  // 기안 확정 — 기안 관리자(PB sct.dpte_admin_yn)만 탭, 회계 체크는 입출금 관리자(sct.epse_admin_yn)만. CC 계정은 모두
  const cc = isCcUser(user);
  const canCfmTab = cc || isY(user?.dpte_admin_yn);
  const canCfmAcc = cc || isY(user?.epse_admin_yn);
  const [cfm, setCfm] = useState(null);
  const cfmRef = useRef(null);
  cfmRef.current = cfm;
  const [req, setReq] = useState(null);   // { dw, rows(_uid·_new·_dirty), dddw }
  const [selUid, setSel] = useState(null);   // 고른 줄 _uid
  const reqRef = useRef(null);
  reqRef.current = req;
  const uidRef = useRef(0);
  const fileRef = useRef(null);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  useEffect(() => {
    const ctrl = new AbortController();
    apiFetchRaw('/api/pbdw/specs', { dws: `${DW_LIST},${DW_MONTH},${DW_REQ.normal},${DW_REQ.expense},${DW_CFM}` }, { signal: ctrl.signal })
      .then((d) => d && setSpecs(d))
      .catch((e) => { if (e?.name !== 'AbortError') showMsg('화면 구성 오류: ' + (e?.message || e), 'error'); });
    return () => ctrl.abort();
  }, []);
  useEffect(() => {
    if (!filters.h_id) return undefined;
    const ctrl = new AbortController();
    apiFetchRaw('/api/department-entry/codes', { h_id: filters.h_id }, { signal: ctrl.signal })
      .then((d) => d && setCodes(d))
      .catch((e) => { if (e?.name !== 'AbortError') showMsg('목록 조회 오류: ' + (e?.message || e), 'error'); });
    return () => ctrl.abort();
  }, [filters.h_id]);

  // 불러오는 기간 — 결제요청일 체크면 그 날짜 2달 전 1일 ~ 그 달 말일 (PB ue_retrieve)
  const loadTerm = () => (cfmUse
    ? [`${ymd(relMonth(new Date(`${cfmDt}T00:00:00`), -2)).slice(0, 7)}-01`, lastDay(cfmDt)]
    : [dates.fromDate, dates.toDate]);
  const loadCfm = async () => {
    const [fm, to] = loadTerm();
    const d = await apiFetch('/api/department-entry/cfm', { h_id: filters.h_id, fm_dt: fm, to_dt: to });
    if (d) setCfm({ ...d, rows: pbSort(d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })) });
  };
  const loadReq = async (kind) => {
    const [fm, to] = loadTerm();
    const d = await apiFetch('/api/department-entry/req', { h_id: filters.h_id, fm_dt: fm, to_dt: to, kind });
    if (!d) return;
    setReq({ ...d, rows: pbSort(d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })) });
    setSel(null);
  };
  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      if (tab === 'list') {
        const [fm, to] = loadTerm();
        const d = await apiFetch('/api/department-entry/list', { h_id: filters.h_id, fm_dt: fm, to_dt: to });
        if (d) setRes((p) => ({ ...p, list: d }));
      } else if (tab === 'cfm') {
        await loadCfm();
      } else if (tab === 'req') {
        await loadReq(reqKind);
      } else {
        const to = lastDay(`${month}-01`);
        const fm = ymd(relMonth(new Date(`${month}-01T00:00:00`), -12));   // PB: 기준 월 1일 - 12개월
        const d = await apiFetch('/api/department-entry/month', {
          h_id: filters.h_id, fm_dt: fm, to_dt: to, cfm_st: cfmSt, kinds: [...kinds].join(','), usrid: usr,
        });
        if (d) setRes((p) => ({ ...p, month: d }));
      }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  // PB ue_filter_all (조회 탭)
  const listFilter = useMemo(() => {
    const t = codes.traders.find((x) => x.trd_id === trd);
    const fmLast = lastDay(dates.fromDate).slice(8); const toLast = lastDay(dates.toDate).slice(8);
    return (r) => {
      if (t && !(r.trd_id === t.trd_id || r.dpte_mst_trd_nm === t.trd_nm)) return false;
      if (dpt && r.dpt_id !== dpt) return false;
      if (filters.shop_id && filters.shop_id !== 'ALL' && r.shop_id !== filters.shop_id) return false;
      if (usr && r.dpte_cret_usrid !== usr) return false;
      if (cfmUse && day10(r.dpte_cfm_dt) !== cfmDt) return false;
      if (etaxUse && day10(r.department_entry_etax_dt) !== etaxDt) return false;
      if (!SEARCHES.every(([k, , col]) => textTest(kw[k], r[col]))) return false;
      const cd = String(r.trd_crg_dt ?? '');
      if (crgDay === '10일' && cd !== '10') return false;
      if (crgDay === '25일' && cd !== '25') return false;
      if (crgDay === '말일' && ![fmLast, toLast].includes(cd)) return false;
      if (crgDay === '비정기' && ['10', '25', fmLast].includes(cd)) return false;
      if (cfmSt !== 'A' && r.dpte_cfm_yn !== cfmSt) return false;
      const etax = Number(r.etax_no || 0);
      if (!tax.off && etax === 0) return false;
      if (!tax.on && etax !== 0) return false;
      if (!kinds.has(String(r.dpte_cret_st ?? ''))) return false;
      if (crgSt !== 'A' && r.dpte_crg_yn !== crgSt) return false;
      return true;
    };
  }, [codes.traders, trd, dpt, filters.shop_id, usr, cfmUse, cfmDt, etaxUse, etaxDt, kw, crgDay, dates, cfmSt, tax, kinds, crgSt]);

  // 기안 분석 월 제목 (PB amt1_t~amt12_t = 기준 월 1~12개월 전)
  const monthSpec = useMemo(() => {
    const s = specs[DW_MONTH];
    if (!s) return null;
    const base = new Date(`${month}-01T00:00:00`);
    return { ...s, objects: s.objects.map((o) => {
      const m = /^amt(\d+)_t$/.exec(o.name || '');
      return m ? { ...o, text: ymd(relMonth(base, -Number(m[1]))).slice(0, 7) } : o;
    }) };
  }, [specs, month]);

  /* ── 기안 요청 ── */
  const reqVisible = useMemo(() => (req ? req.rows.filter(listFilter) : []), [req, listFilter]);
  const visRef = useRef(reqVisible);
  visRef.current = reqVisible;
  const lineOf = (uid) => visRef.current.findIndex((r) => r._uid === uid) + 1;
  const reqSpec = useMemo(() => (specs[DW_REQ[reqKind]] ? { ...specs[DW_REQ[reqKind]], sort: '' } : null), [specs, reqKind]);
  const shopOpts = useMemo(() => Object.entries(req?.dddw?.shop_id || {}).map(([v, l]) => ({ value: v, label: `${v} ${l}` })), [req]);
  const reqEdit = useMemo(() => ({
    cols: reqEditCols(reqKind, shopOpts),
    onChange: (row, key, val) => setReq((p) => ({ ...p, rows: p.rows.map((r) => (r._uid !== row._uid ? r
      // PB itemchanged: 고치면 검증 'N', 주관부서명을 고치면 부서ID 지움
      : { ...r, [key]: val, flag: 'N', _dirty: true, ...(key === 'department_dpt_nm' ? { dpt_id: '' } : {}) })) })),
    onDblClick: (row, key) => {
      if (!DBL_MSG[key]) return;
      setConfirmDlg({ show: true, message: `선택 라인 부터 ${DBL_MSG[key]} 바꾸시겠습니까?`, onOk: () => {
        closeConfirm();
        const vis = visRef.current; const i = vis.findIndex((r) => r._uid === row._uid);
        const ids = new Set(vis.slice(i + 1).map((r) => r._uid));
        setReq((p) => ({ ...p, rows: p.rows.map((r) => (ids.has(r._uid) && r[key] !== row[key] ? { ...r, [key]: row[key], flag: 'N', _dirty: true } : r)) }));
      } });
    },
  }), [reqKind, shopOpts]);

  const switchKind = (kind) => {
    if (kind === reqKind) return;
    const go = () => { closeConfirm(); setReqKind(kind); setReq(null); setSel(null); if (filters.h_id && kind === 'expense') { setLoading(true); loadReq(kind).catch((e) => showMsg('조회 오류: ' + (e?.message || e), 'error')).finally(() => setLoading(false)); } };
    if (reqRef.current?.rows?.length) {
      setConfirmDlg({ show: true, message: '내역을 다시 조회하시겠습니까?\n※저장되지 않은 자료는 소멸되오니 주의하시기 바랍니다.', onOk: go });   // PB 문구
    } else go();
  };
  const doNew = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (reqKind === 'expense') { showMsg('입출금(미검증) 상태에서 요청작업을 할 수 없습니다. 일반 상태로 바꾸고 작업하세요.', 'warning'); return; }   // PB 문구
    const row = { _uid: ++uidRef.current, _new: true, _dirty: true, flag: 'N', live_yn: 'Y', dpte_cret_st: 'S', dpte_cfm_yn: 'N', dpte_crg_yn: 'N', etax_no: 0, iff_no: 0 };
    setReq((p) => ({ ...(p || { dw: DW_REQ.normal, dddw: {} }), rows: [...(p?.rows || []), row] }));
    setSel(row._uid);
  };
  const doDelete = () => {
    const rows = reqRef.current?.rows || [];
    if (!rows.length) { showMsg('자료가 없습니다.', 'warning'); return; }
    const row = rows.find((r) => r._uid === selUid);
    if (!row) { showMsg('지울 줄을 고르세요.', 'warning'); return; }
    if (!row._new) { showMsg('저장된 자료는 삭제할 수 없습니다. 사용 체크를 해제 하시기 바랍니다.', 'warning'); return; }   // PB 문구
    setReq((p) => ({ ...p, rows: p.rows.filter((r) => r._uid !== row._uid) }));
    setSel(null);
  };
  const withLine = (rows) => rows.map((r) => ({ ...r, _line: lineOf(r._uid) || '' }));
  const saveReq = async () => {
    const vis = visRef.current;
    const bad = vis.findIndex((r) => r.flag !== 'Y');
    if (bad >= 0) { showMsg(`${bad + 1}Line에 검증 작업을 먼저 하세요.`, 'warning'); setSel(vis[bad]._uid); return; }   // PB 문구
    const rows = (reqRef.current?.rows || []).filter((r) => r._dirty);
    setLoading(true);
    try {
      const d = await post('/api/department-entry/req/save', { h_id: filters.h_id, kind: reqKind, rows: withLine(rows) });
      if (!d) return;
      showMsg(`저장했습니다. (새 줄 ${d.inserted}건 · 고친 줄 ${d.updated}건)`, 'success');
      await loadReq(reqKind);
    } catch (e) {
      showMsg('저장 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  /* ── 기안 확정 ── */
  const cfmVisible = useMemo(() => (cfm ? cfm.rows.filter(listFilter) : []), [cfm, listFilter]);
  const cfmVisRef = useRef(cfmVisible);
  cfmVisRef.current = cfmVisible;
  const cfmSpec = useMemo(() => (specs[DW_CFM] ? { ...specs[DW_CFM], sort: '' } : null), [specs]);
  const cfmEdit = useMemo(() => ({
    cols: { ...(canCfmAcc ? { dpte_cfm_yn: { check: true } } : {}), dpte_crg_yn: { check: true }, department_entry_etax_dt: { date: true } },
    onChange: (row, key, val) => setCfm((p) => ({ ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: val, _dirty: true } : r)) })),
    onDblClick: (row, key) => {   // PB doubleclicked — 회계(입출금 관리자)·자금: 그 줄부터 끝까지 같은 값
      if (key !== 'dpte_crg_yn' && !(key === 'dpte_cfm_yn' && canCfmAcc)) return;
      setConfirmDlg({ show: true, message: key === 'dpte_crg_yn' ? '선택 라인 자금 체크를 바꾸시겠습니까?' : '선택 라인 부터 사용 체크를 바꾸시겠습니까?', onOk: () => {   // PB 문구
        closeConfirm();
        const vis = cfmVisRef.current; const i = vis.findIndex((r) => r._uid === row._uid);
        const ids = new Set(vis.slice(i + 1).map((r) => r._uid));
        setCfm((p) => ({ ...p, rows: p.rows.map((r) => (ids.has(r._uid) && r[key] !== row[key] ? { ...r, [key]: row[key], _dirty: true } : r)) }));
      } });
    },
  }), [canCfmAcc]);
  const saveCfm = async () => {
    const vis = cfmVisRef.current;
    const rows = (cfmRef.current?.rows || []).filter((r) => r._dirty).map((r) => ({
      dpte_dt: r.dpte_dt, dpte_no: r.dpte_no, dpte_cfm_yn: r.dpte_cfm_yn, dpte_crg_yn: r.dpte_crg_yn,
      department_entry_etax_dt: r.department_entry_etax_dt, _line: vis.findIndex((x) => x._uid === r._uid) + 1 || '' }));
    setLoading(true);
    try {
      const d = await post('/api/department-entry/cfm/save', { h_id: filters.h_id, rows });
      if (!d) return;
      showMsg(`저장했습니다. (${d.updated}건)`, 'success');
      await loadCfm();
    } catch (e) {
      showMsg('저장 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  const doSave = () => {
    if (tab === 'cfm') {
      const n = (cfmRef.current?.rows || []).filter((r) => r._dirty).length;
      if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
      setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`, onOk: () => { closeConfirm(); saveCfm(); } });
      return;
    }
    const n = (reqRef.current?.rows || []).filter((r) => r._dirty).length;
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
    setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`, onOk: () => { closeConfirm(); saveReq(); } });
  };
  const doVerify = () => {
    if (!visRef.current.length) { showMsg('조회된 자료가 없습니다.', 'warning'); return; }   // PB 문구
    setConfirmDlg({ show: true, message: '자료 검증을 시작 하시겠습니까?', onOk: async () => {   // PB 문구
      closeConfirm();
      const rows = visRef.current.filter((r) => r.flag !== 'Y');
      if (!rows.length) { showMsg('검증할 줄이 없습니다. 모두 검증된 줄입니다.', 'info'); return; }
      setLoading(true);
      try {
        const d = await post('/api/department-entry/req/verify', { h_id: filters.h_id, kind: reqKind, rows: withLine(rows) });
        if (!d) return;
        const got = new Map((d.rows || []).map((r) => [r._uid, r]));
        setReq((p) => ({ ...p, rows: p.rows.map((r) => (got.has(r._uid) ? { ...r, ...got.get(r._uid), _line: undefined, _dirty: true } : r)) }));
        setConfirmDlg({ show: true, message: '정상적으로 검증이 완료 되었습니다.\n자료를 저장 하시겠습니까?', onOk: () => { closeConfirm(); setTimeout(saveReq, 0); } });   // PB 문구
      } catch (e) {
        showMsg('검증 오류: ' + (e?.message || e), 'error');
      } finally {
        setLoading(false);
      }
    } });
  };
  const importExcel = async (file) => {
    if (reqKind === 'expense') { showMsg('일반 상태에서 엑셀등록을 하세요.', 'warning'); return; }
    try {
      const lines = await readExcelRows(file);
      if (!lines.length) { showMsg('엑셀 2행부터 자료가 없습니다.', 'warning'); return; }
      const add = lines.map(({ r }) => {
        const row = { _uid: ++uidRef.current, _new: true, _dirty: true, flag: 'N', live_yn: 'Y', dpte_cret_st: '', dpte_cfm_yn: 'N', dpte_crg_yn: 'N', etax_no: 0, iff_no: 0 };
        EXCEL_COLS.forEach(([k], i) => {
          const v = r[i];
          if (k === 'dpte_cfm_dt' || k === 'department_entry_etax_dt') row[k] = String(v ?? '').trim() ? excelDate(v) : null;
          else if (k === 'dpte_notice_amt') row[k] = String(v ?? '').trim() === '' ? null : String(v).replace(/,/g, '');
          else row[k] = String(v ?? '').trim();
        });
        return row;
      });
      setReq((p) => ({ ...(p || { dw: DW_REQ.normal, dddw: {} }), rows: [...(p?.rows || []), ...add] }));
      showMsg(`엑셀 ${add.length}줄을 넣었습니다. [검증] 후 저장하세요.`, 'success');
    } catch (e) {
      showMsg('엑셀 읽기 오류: ' + (e?.message || e), 'error');
    }
  };

  const radio = (name, val, set) => (
    <div className="toolbar-radio-group">
      {[['A', '전체'], ['Y', '확인'], ['N', '대기']].map(([v, l]) => (
        <label key={v}><input type="radio" name={name} checked={val === v} onChange={() => set(v)} /><span>{l}</span></label>
      ))}
    </div>
  );
  const sel = { ...INPUT_STYLE, height: 26 };
  const kindBox = (
    <>
      <span className="filter-label">등록방법</span>
      {KINDS.map(([k, l]) => (
        <label key={l} style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          <input type="checkbox" checked={kinds.has(k)}
            onChange={() => setKinds((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; })} />{l}
        </label>
      ))}
    </>
  );
  const userSel = (
    <select value={usr} onChange={(e) => setUsr(e.target.value)} style={{ ...sel, width: 120 }} title="기안요청자">
      <option value="">기안요청자 전체</option>
      {codes.users.map((u) => <option key={u.ccu_id} value={u.ccu_id}>{u.ccu_nm}</option>)}
    </select>
  );

  const cur = tab === 'list' ? res.list : tab === 'req' ? req : tab === 'cfm' ? cfm : res.month;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: tab === 'req', search: true, delete: tab === 'req', save: tab === 'req' || tab === 'cfm', close: true }}
          onButton={(k) => ({ search: doSearch, close: () => onClose?.(), new: doNew, delete: doDelete, save: doSave }[k]?.())}>
          {tab !== 'month' ? (
            <>
              <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />
              <label style={{ fontSize: 12 }}><input type="checkbox" checked={cfmUse} onChange={(e) => setCfmUse(e.target.checked)} />결제요청일</label>
              <input type="date" value={cfmDt} onChange={(e) => setCfmDt(e.target.value)} style={{ ...sel, width: 120 }} disabled={!cfmUse} />
              <label style={{ fontSize: 12 }}><input type="checkbox" checked={etaxUse} onChange={(e) => setEtaxUse(e.target.checked)} />계산서발행</label>
              <input type="date" value={etaxDt} onChange={(e) => setEtaxDt(e.target.value)} style={{ ...sel, width: 120 }} disabled={!etaxUse} />
              <select value={dpt} onChange={(e) => setDpt(e.target.value)} style={{ ...sel, width: 110 }} title="주관부서">
                <option value="">부서 전체</option>
                {codes.depts.map((d) => <option key={d.dpt_id} value={d.dpt_id}>{d.dpt_nm}</option>)}
              </select>
              <select value={trd} onChange={(e) => setTrd(e.target.value)} style={{ ...sel, width: 140 }} title="업체">
                <option value="">업체 전체</option>
                {codes.traders.map((t) => <option key={t.trd_id} value={t.trd_id}>{t.trd_nm}</option>)}
              </select>
              {userSel}
              <span className="filter-label">회계팀검토</span>{radio('cfm', cfmSt, setCfmSt)}
              <span className="filter-label">자금팀확정</span>{radio('crg', crgSt, setCrgSt)}
              <span className="filter-label">세금계산서</span>
              <label style={{ fontSize: 12 }}><input type="checkbox" checked={tax.on} onChange={(e) => setTax((p) => ({ ...p, on: e.target.checked }))} />매칭</label>
              <label style={{ fontSize: 12 }}><input type="checkbox" checked={tax.off} onChange={(e) => setTax((p) => ({ ...p, off: e.target.checked }))} />미매칭</label>
              {kindBox}
              <select value={crgDay} onChange={(e) => setCrgDay(e.target.value)} style={{ ...sel, width: 90 }} title="정기결제">
                {CRG_DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              {SEARCHES.map(([k, ph]) => (
                <ClearableInput key={k} value={kw[k] || ''} placeholder={ph} className="placeholder-faint"
                  onChange={(e) => setKw((p) => ({ ...p, [k]: e.target.value }))} onClear={() => setKw((p) => ({ ...p, [k]: '' }))}
                  style={{ ...INPUT_STYLE, width: 110 }} title="맨 앞에 ! 를 넣으면 그 글자가 없는 줄만 보입니다" />
              ))}
            </>
          ) : (
            <>
              <span className="filter-label">기준 월</span>
              <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} style={{ ...sel, width: 120 }} />
              <span className="filter-label">회계팀검토</span>{radio('cfm', cfmSt, setCfmSt)}
              {kindBox}
              {userSel}
              <span style={{ fontSize: 11, color: '#6b7280' }}>※ 결제요청일 기준입니다.</span>
            </>
          )}
        </PageToolbar>
      </div>

      <div className="tab-header">
        <button type="button" className={`tab-btn ${tab === 'list' ? 'active' : ''}`} onClick={() => setTab('list')}>조회</button>
        <button type="button" className={`tab-btn ${tab === 'req' ? 'active' : ''}`} onClick={() => setTab('req')}>기안 요청</button>
        {canCfmTab && <button type="button" className={`tab-btn ${tab === 'cfm' ? 'active' : ''}`} onClick={() => setTab('cfm')}>기안 확정</button>}
        <button type="button" className={`tab-btn ${tab === 'month' ? 'active' : ''}`} onClick={() => setTab('month')}>기안 분석</button>
      </div>

      {tab === 'req' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px 0', fontSize: 12, flexWrap: 'wrap' }}>
          <div className="toolbar-radio-group">
            {[['normal', '일반'], ['expense', '입출금(미검증)']].map(([v, l]) => (
              <label key={v}><input type="radio" name="req_kind" checked={reqKind === v} onChange={() => switchKind(v)} /><span>{l}</span></label>
            ))}
          </div>
          <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }} onClick={doVerify}>검증</button>
          <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }} onClick={() => fileRef.current?.click()} disabled={reqKind === 'expense'}>엑셀등록</button>
          <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }}
            onClick={() => downloadExcelForm(EXCEL_COLS.map(([, h]) => h), '기안요청_엑셀양식')}>엑셀형식 다운로드</button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importExcel(f); }} />
          <span style={{ color: '#6b7280' }}>칸을 고치면 검증이 풀립니다 · [검증] 후 저장 · 정기결제 1 비정기 / 10 / 25 / 32 말일</span>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {tab === 'cfm' && cfmSpec && cfm && <PbGrid spec={cfmSpec} data={{ ...cfm, rows: cfmVisible }} edit={cfmEdit} />}
        {tab === 'req' && reqSpec && req && (
          <PbGrid spec={reqSpec} data={{ ...req, rows: reqVisible }} edit={reqEdit}
            onRowClick={(r) => setSel(r._uid)} selected={(r) => r._uid === selUid} />
        )}
        {tab === 'list' && specs[DW_LIST] && cur && <PbGrid spec={specs[DW_LIST]} data={cur} filter={listFilter} />}
        {tab === 'month' && monthSpec && cur && <PbGrid spec={monthSpec} data={cur} />}
        {!cur && <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default DepartmentEntryCret;
