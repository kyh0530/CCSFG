/**
 * DepartmentEntryCret – 기안 관리 (경영관리 > 기안 관리)  [CCSFG #42]
 * PB 원본: w_department_entry_cret (ccBussiness_Etc.pbl) / 메뉴 m_department_entry_cret
 * API: backend/business/department_entry_router.py (/api/department-entry) · 표 배치 /api/pbdw/specs
 *
 * 1단계(2026-11-05): 조회 · 기안 분석 / 2단계(2026-11-06): 기안 요청 / 3단계: 기안 확정 / 4단계(2026-11-10): 고정비 등록
 *   / 5단계(2026-11-10): 조회 탭 나머지 — 보기 4가지(기안·계산서·증빙·송금리스트), 인쇄(법인별·업체별), 증빙 일괄 다운로드(zip),
 *     기안 조회 줄의 첨부파일 칸(첨부 파일관리, 종류 DEPARTMENT_ENTRY)·계산서번호 칸(계산서 세부내역 창)
 *     위쪽 거르기는 그 보기 양식에 있는 칸 조건만 건다 (PB 는 없는 칸 조건이 끼면 거르기가 실패해 전부 보임 — 개발 이력)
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
 *  - 고정비 등록(PB tabpage_4, API /fixed·/fixed/verify·/fixed/save · 기안요청 저장은 /req/save):
 *      고정비등록(d_department_fixed_cret) — [신규]는 위쪽 업체를 골라야 함, 칸을 고치면 검증 'N' → [고정비 등록검증] → 저장.
 *        확정 칸은 기안 관리자만. 엑셀 업로드 = 양식 칸 순서 2행부터. 첨부파일 칸 = 첨부 파일관리 창(종류 DEPARTMENT_FIXED)
 *      기안요청(d_department_entry_cret, 모든 칸 잠금) — [기안요청] → 고르기 창(DepartmentFixedPickDialog)에서 고른 고정비로
 *        기안 줄을 만든다(PB ue_fix_cret: 오늘 기안, 결제요청일·계산서 발행일 = 이번 달 그 날, 종료일이 지난 고정비는 건너뜀,
 *        같은 고정비 줄(dptf_no_dec)이 이미 있으면 그 줄을 고침) → [검증] → 저장 (등록 방법 F)
 */
import { useWizardTab } from './screenHelp';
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
import { printReport } from './pbdw/pbPrint';
import { isCcUser } from './ccUser';
import IfFtpDialog from './IfFtpDialog';
import DepartmentFixedPickDialog from './DepartmentFixedPickDialog';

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
const DW_FIXED = 'd_department_fixed_cret';
const DW_PICK = 'd_department_entry_fixed_cret';
// 조회 탭 보기 (PB rb_8 기안 조회 · rb_9 계산서 조회 · rb_10 증빙 조회 · rb_14 송금리스트) — 서버 department_entry_db.VIEWS 와 같게
const VIEW_DW = { list: DW_LIST, etax: 'd_department_etax_rtv', ftp: 'd_ftp_department_entry', bank: 'd_department_entry_bank_rtv' };
const VIEW_LABEL = [['list', '기안 조회'], ['etax', '계산서 조회'], ['ftp', '증빙 조회'], ['bank', '송금리스트']];
// 인쇄 양식 (PB pb_prt) — 서버 PRINTS 와 같게
const PRT_DW = { list: 'd_department_entry_prt', corp: 'd_department_entry_prt_grp', trd: 'd_department_entry_prt_grp_trd',
  all: 'd_department_entry_prt_grp_all', etax: 'd_department_etax_prt' };
const DW_ETAX_POP = 'd_etax_excel_cret';
// 고정비 엑셀 — PB importfile 은 DataWindow 칸 순서대로 2행부터 (양식 = pb_8 머리글)
const FIX_EXCEL_COLS = [['department_dpt_nm', '주관부서'], ['dptf_nm', '계정과목'], ['dptf_sub_nm', '세부계정'], ['trd_biz_no', '거래처코드'],
  ['trader_trd_nm', '거래처명'], ['shop_id', '사업장코드'], ['shop_shop_nm', '사업장명'], ['dptf_amt', 'VAT포함금액'], ['dptf_cfm_day', '정기결제'],
  ['dptf_etax_day', '발행일자'], ['dptf_content', '품명'], ['dptf_fm_dt', '시작일'], ['dptf_to_dt', '만기일'], ['memo', '특이사항']];
// 고정비 입력 칸 — 글자 한도 = DEPARTMENT_FIXED varchar 바이트 (서버 department_fixed_db.BYTES 와 같게)
const fixEditCols = (admin) => ({
  department_dpt_nm: { maxBytes: 50 }, shop_id: { maxBytes: 10 }, dptf_nm: { maxBytes: 50 }, dptf_sub_nm: { maxBytes: 100 },
  dptf_content: { maxBytes: 200 }, trd_biz_no: { maxBytes: 20 }, dptf_amt: { num: true }, dptf_cfm_day: { num: true },
  dptf_etax_day: { num: true }, dptf_fm_dt: { date: true }, dptf_to_dt: { date: true }, sort_no: { num: true }, live_yn: { check: true },
  ...(admin ? { dptf_usable_yn: { check: true } } : {}),
});
// PB sort: sort_no · dptf_no · department_dpt_nm · dptf_nm
const fixSort = (rows) => [...rows].sort((a, b) => (Number(a.sort_no || 0) - Number(b.sort_no || 0)) || (Number(a.dptf_no || 0) - Number(b.dptf_no || 0))
  || String(a.department_dpt_nm ?? '').localeCompare(String(b.department_dpt_nm ?? '')) || String(a.dptf_nm ?? '').localeCompare(String(b.dptf_nm ?? '')));
/** 이번 달 n 일 (PB datetime(yyyy-mm + '-' + n)) — 그 달에 없는 날(31·32 말일)은 그 달 말일 */
const dayOfMonth = (today, n) => {
  const last = Number(lastDay(today).slice(8));
  const d = Math.min(Math.max(Number(n) || 1, 1), last);
  return `${today.slice(0, 7)}-${String(d).padStart(2, '0')}`;
};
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
  useWizardTab('m_department_entry_cret', setTab);   // [2026-12-03] 도움말 '기안·전자계산서' → 고정비·기안 요청·확정 탭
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
  // 조회 탭 보기 · 보기별 자료 (PB 는 보기를 바꾸면 표를 비움 — 웹은 보기마다 따로 둠)
  const [listView, setListView] = useState('list');
  const [vw, setVw] = useState({ etax: null, ftp: null, bank: null });
  const [prtCorp, setPrtCorp] = useState(false);   // PB cbx_7 법인별 출력
  const [prtTrd, setPrtTrd] = useState(false);     // PB cbx_8 업체별 출력
  const [bankKw, setBankKw] = useState({ to: '', from: '' });   // PB sle_8 송금처적요 · sle_9 지급처적요
  const [prt, setPrt] = useState(null);            // 인쇄할 양식 { spec, data, title }
  const prtRef = useRef(null);
  const [etaxPop, setEtaxPop] = useState(null);    // 계산서 세부내역 창 자료
  const [entFtp, setEntFtp] = useState(null);      // 기안 첨부 { dt, no, title }
  const [reqKind, setReqKind] = useState('normal');
  // 기안 확정 — 기안 관리자(PB sct.dpte_admin_yn)만 탭, 회계 체크는 입출금 관리자(sct.epse_admin_yn)만. CC 계정은 모두
  const cc = isCcUser(user);
  const canCfmTab = cc || isY(user?.dpte_admin_yn);
  const canCfmAcc = cc || isY(user?.epse_admin_yn);
  const [cfm, setCfm] = useState(null);
  const cfmRef = useRef(null);
  cfmRef.current = cfm;
  const [req, setReq] = useState(null);   // { dw, rows(_uid·_new·_dirty), dddw }
  // 고정비 등록 탭 — fixMode 'fixed' 고정비등록(PB rb_4) / 'req' 기안요청(rb_5)
  const [fixMode, setFixMode] = useState('fixed');
  const [fix, setFix] = useState(null);
  const [freq, setFreq] = useState(null);
  const [fixAll, setFixAll] = useState(false);   // PB cbx_9 — 사용 안 하는 고정비도 보기
  const [fixSel, setFixSel] = useState(null);
  const [pickShow, setPickShow] = useState(false);
  const [ftpRow, setFtpRow] = useState(null);
  const fixRef = useRef(null);
  fixRef.current = fix;
  const freqRef = useRef(null);
  freqRef.current = freq;
  const fixFileRef = useRef(null);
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
    apiFetchRaw('/api/pbdw/specs', { dws: `${DW_LIST},${DW_MONTH},${DW_REQ.normal},${DW_REQ.expense},${DW_CFM},${DW_FIXED},${DW_PICK},${Object.values(VIEW_DW).slice(1).join(',')},${Object.values(PRT_DW).join(',')},${DW_ETAX_POP}` }, { signal: ctrl.signal })
      .then((d) => d && setSpecs(d))
      .catch((e) => { if (e?.name !== 'AbortError') showMsg('화면 구성 오류: ' + (e?.message || e), 'error'); });
    return () => ctrl.abort();
  }, []);
  useEffect(() => {
    if (!filters.h_id) return undefined;
    const ctrl = new AbortController();
    apiFetchRaw('/api/department-entry/codes', { h_id: filters.h_id }, { signal: ctrl.signal })
      .then((d) => d && setCodes({ depts: d.depts || [], traders: d.traders || [], users: d.users || [] }))   // 모양이 다르게 와도 화면이 멈추지 않게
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
  const loadFix = async () => {
    const d = await apiFetch('/api/department-entry/fixed', { h_id: filters.h_id });
    if (d) setFix({ ...d, rows: fixSort(d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })) });
    setFixSel(null);
  };
  const loadFreq = async () => {
    const [fm, to] = loadTerm();
    const d = await apiFetch('/api/department-entry/req', { h_id: filters.h_id, fm_dt: fm, to_dt: to, kind: 'normal' });
    if (d) setFreq({ ...d, rows: pbSort(d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })) });
    setFixSel(null);
  };
  // 조회 탭 — 기안 조회는 결제요청일 체크 기간(PB ue_retrieve rb_8), 계산서·증빙은 위 기간 그대로, 송금리스트는 결제요청일 하루(rb_14)
  const loadList = async () => {
    if (listView === 'list') {
      const [fm, to] = loadTerm();
      const d = await apiFetch('/api/department-entry/list', { h_id: filters.h_id, fm_dt: fm, to_dt: to });
      if (d) setRes((p) => ({ ...p, list: d }));
      return;
    }
    const [fm, to] = listView === 'bank' ? [cfmDt, cfmDt] : [dates.fromDate, dates.toDate];
    const d = await apiFetch('/api/department-entry/view', { h_id: filters.h_id, view: listView, fm_dt: fm, to_dt: to });
    if (d) setVw((p) => ({ ...p, [listView]: { ...d, rows: (d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })) } }));
  };
  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      if (tab === 'fixed') {
        await (fixMode === 'fixed' ? loadFix() : loadFreq());
      } else if (tab === 'list') {
        await loadList();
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

  // PB ue_filter_all (조회 탭) — [엄격, 느슨]. 느슨 = 줄에 그 칸이 있을 때만 그 조건 (계산서·증빙 보기·인쇄 양식은 칸이 다름)
  const [listFilter, viewFilter] = useMemo(() => {
    const t = codes.traders.find((x) => x.trd_id === trd);
    const fmLast = lastDay(dates.fromDate).slice(8); const toLast = lastDay(dates.toDate).slice(8);
    const mk = (loose) => (r) => {
      const h = (...cs) => !loose || cs.every((c) => Object.prototype.hasOwnProperty.call(r, c));
      if (t && h('trd_id', 'dpte_mst_trd_nm') && !(r.trd_id === t.trd_id || r.dpte_mst_trd_nm === t.trd_nm)) return false;
      if (dpt && h('dpt_id') && r.dpt_id !== dpt) return false;
      if (filters.shop_id && filters.shop_id !== 'ALL' && h('shop_id') && r.shop_id !== filters.shop_id) return false;
      if (usr && h('dpte_cret_usrid') && r.dpte_cret_usrid !== usr) return false;
      if (cfmUse && h('dpte_cfm_dt') && day10(r.dpte_cfm_dt) !== cfmDt) return false;
      if (etaxUse && h('department_entry_etax_dt') && day10(r.department_entry_etax_dt) !== etaxDt) return false;
      if (!SEARCHES.every(([k, , col]) => !h(col) || textTest(kw[k], r[col]))) return false;
      if (crgDay !== '정기결제' && h('trd_crg_dt')) {
        const cd = String(r.trd_crg_dt ?? '');
        if (crgDay === '10일' && cd !== '10') return false;
        if (crgDay === '25일' && cd !== '25') return false;
        if (crgDay === '말일' && ![fmLast, toLast].includes(cd)) return false;
        if (crgDay === '비정기' && ['10', '25', fmLast].includes(cd)) return false;
      }
      if (cfmSt !== 'A' && h('dpte_cfm_yn') && r.dpte_cfm_yn !== cfmSt) return false;
      if (h('etax_no')) {
        const etax = Number(r.etax_no || 0);
        if (!tax.off && etax === 0) return false;
        if (!tax.on && etax !== 0) return false;
      }
      if (h('dpte_cret_st') && !kinds.has(String(r.dpte_cret_st ?? ''))) return false;
      if (crgSt !== 'A' && h('dpte_crg_yn') && r.dpte_crg_yn !== crgSt) return false;
      return true;
    };
    return [mk(false), mk(true)];
  }, [codes.traders, trd, dpt, filters.shop_id, usr, cfmUse, cfmDt, etaxUse, etaxDt, kw, crgDay, dates, cfmSt, tax, kinds, crgSt]);
  // 송금리스트 (PB dw_1.ue_filter rb_14) — 지급처적요 = 예금주 같음 · 법인정보 검색 · 송금처적요 = 법인정보 같음 · 결제방식 검색
  const bankFilter = useMemo(() => (r) => {
    if (bankKw.from.trim() && r.trader_trd_bank_onr_nm !== bankKw.from.trim()) return false;
    if (!textTest(kw.corp, r.shop_memo)) return false;
    if (bankKw.to.trim() && r.shop_memo !== bankKw.to.trim()) return false;
    if (!textTest(kw.crg, r.dpte_crg_st)) return false;
    return true;
  }, [bankKw, kw]);

  /* ── 조회 탭: 인쇄 · 일괄 다운로드 · 첨부 · 계산서 팝업 ── */
  const curViewFilter = listView === 'list' ? listFilter : listView === 'bank' ? bankFilter : viewFilter;
  const viewRows = (d) => (d ? d.rows.filter(curViewFilter) : []);
  // PB pb_prt — 기안 조회: 법인별·업체별 체크로 양식 4가지, 위쪽 거르기 그대로(ue_filter_all) / 계산서 조회: 계산서 양식(거르기 없음)
  const doPrint = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    const form = listView === 'etax' ? 'etax' : prtCorp && prtTrd ? 'all' : prtCorp ? 'corp' : prtTrd ? 'trd' : 'list';
    setLoading(true);
    try {
      const d = await apiFetch('/api/department-entry/print', { h_id: filters.h_id, form, fm_dt: dates.fromDate, to_dt: dates.toDate });
      if (!d) return;
      const rows = form === 'etax' ? (d.rows || []) : (d.rows || []).filter(viewFilter);
      if (!rows.length) { showMsg('출력할 내역이 없습니다.', 'warning'); return; }   // PB 문구
      if (!specs[PRT_DW[form]]) { showMsg('인쇄 양식을 불러오지 못했습니다. 화면을 다시 여세요.', 'error'); return; }
      setPrt({ spec: specs[PRT_DW[form]], data: { ...d, rows }, title: `기안 ${form === 'etax' ? '계산서' : '조회'} ${dates.fromDate}~${dates.toDate}` });
    } catch (e) {
      showMsg('인쇄 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {   // 인쇄 양식을 그린 뒤 새 창으로 (pbPrint.printReport) — 복사가 끝나면 지움
    if (!prt) return undefined;
    const id = setTimeout(() => {
      if (!printReport(prtRef.current, prt.title)) showMsg('인쇄 창을 열 수 없습니다. 브라우저의 팝업 차단을 풀어 주세요.', 'warning');
      setPrt(null);
    }, 50);
    return () => clearTimeout(id);
  }, [prt]);
  // PB pb_dn 일괄 다운로드 — 증빙 조회에서 '선택'(prt_flag) 체크한 줄의 첨부를 zip 하나로 (파일 이름 = 기안번호_파일)
  const doZip = async () => {
    const rows = viewRows(vw.ftp);
    if (!rows.length) { showMsg('조회된 자료가 없습니다.', 'warning'); return; }   // PB 문구
    const pick = rows.filter((r) => isY(r.prt_flag));
    if (!pick.length) { showMsg('다운로드 할 자료가 없습니다. 받을 줄을 체크하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const blob = await apiFetchRaw('/api/if-ftp/zip', null, { method: 'POST', responseType: 'blob', body: JSON.stringify({
        kind: 'DEPARTMENT_ENTRY', h_id: filters.h_id,
        items: pick.map((r) => ({ dt: r.department_entry_dpte_dt, no: r.department_entry_dpte_no, prefix: r.bill_no || '' })) }) });
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `기안증빙_${dates.fromDate}_${dates.toDate}.zip`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      showMsg('다운로드가 완료되었습니다. (FTP 에 없는 파일은 zip 안 \'_못받은파일.txt\' 에 적힙니다)', 'success');
    } catch (e) {
      showMsg('다운로드 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  // 증빙 조회 '선택' 칸 (PB doubleclicked prt_flag — 그 줄부터 끝까지 같은 값)
  const ftpEdit = useMemo(() => ({
    cols: { prt_flag: { check: true } },
    onChange: (row, key, val) => setVw((p) => ({ ...p, ftp: { ...p.ftp, rows: p.ftp.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: val } : r)) } })),
    onDblClick: (row, key) => {
      if (key !== 'prt_flag') return;
      const label = specs[VIEW_DW.ftp]?.objects?.find((o) => o.name === 'prt_flag_t')?.text || '선택';
      setConfirmDlg({ show: true, message: `${label}의 선택 라인 부터 마지막 라인까지 설정을 바꾸시겠습니까?`, onOk: () => {   // PB 문구
        closeConfirm();
        setVw((p) => {
          const vis = p.ftp.rows.filter(viewFilter); const i = vis.findIndex((r) => r._uid === row._uid);
          const ids = new Set(vis.slice(i).map((r) => r._uid));
          return { ...p, ftp: { ...p.ftp, rows: p.ftp.rows.map((r) => (ids.has(r._uid) ? { ...r, prt_flag: row.prt_flag } : r)) } };
        });
      } });
    },
  }), [specs, viewFilter]);
  // 표 칸 누르기 — 기안 조회: 첨부파일(cal_iff_no)·계산서번호(etax_no) / 증빙 조회: 파일 이름 칸 → 첨부 파일관리
  //   기안 요청·기안 확정 탭도 같은 칸 (PB tabpage_2·3 dw clicked) — 새 줄은 '먼저 저장', 창을 닫으면 그 줄 첨부 표시만 바꿈(다시 조회하면 고치던 내용이 사라져서)
  const onListCell = async (row, key, where = 'list') => {
    const isEntry = where !== 'list' || listView === 'list';
    if (isEntry && key === 'cal_iff_no') {
      if (row._new) { showMsg('내역 저장 후 파일 등록이 가능합니다. \n파일 등록을 하려면 내역을 먼저 저장하세요.', 'warning'); return; }   // PB 문구
      setEntFtp({ dt: row.dpte_dt, no: row.dpte_no, title: `기안 ${row.bill_no || ''} ${row.dpte_nm || ''}`, where, uid: row._uid });
    } else if (where === 'list' && listView === 'ftp' && /^iff_file_0[1-5]$/.test(key)) {
      setEntFtp({ dt: row.department_entry_dpte_dt, no: row.department_entry_dpte_no, title: `기안 ${row.bill_no || ''} ${row.department_entry_dpte_nm || ''}`, where });
    } else if (isEntry && key === 'etax_no' && Number(row.etax_no || 0)) {
      setLoading(true);
      try {
        const d = await apiFetch('/api/department-entry/etax', { h_id: filters.h_id, etax_no: row.etax_no });
        if (d) setEtaxPop(d);
      } catch (e) {
        showMsg(e?.message || String(e), 'warning');
      } finally {
        setLoading(false);
      }
    }
  };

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
  /* ── 고정비 등록 (PB tabpage_4) ── */
  const canFixAdmin = cc || isY(user?.dpte_admin_yn);   // 확정(dptf_usable_yn) — 기안 관리자만 (PB selectionchanged)
  // PB dw_4.ue_filter (고정비등록) — 업체·부서·매장·기안요청자·검색 칸·정기 결제일, 전체조회(cbx_9) 아니면 사용 줄만
  const fixFilter = useMemo(() => {
    const fx = { corp: 'shop_memo', crg: 'dptf_crg_st', doc: 'memo', content: 'dptf_content', nm: 'dptf_nm' };
    return (r) => {
      if (trd && String(r.trd_id || '').toUpperCase() !== trd.toUpperCase()) return false;
      if (dpt && r.dpt_id !== dpt) return false;
      if (filters.shop_id && filters.shop_id !== 'ALL' && r.shop_id !== filters.shop_id) return false;
      if (usr && r.dptf_cret_usrid !== usr) return false;
      if (!Object.entries(fx).every(([k, col]) => textTest(kw[k], r[col]))) return false;
      const d = String(r.dptf_cfm_day ?? '');
      if (crgDay === '10일' && d !== '10') return false;
      if (crgDay === '25일' && d !== '25') return false;
      if (crgDay === '말일' && !['30', '31', '32'].includes(d)) return false;
      if (crgDay === '비정기' && ['10', '25', '30', '31', '32'].includes(d)) return false;
      if (!fixAll && r.live_yn !== 'Y') return false;
      return true;
    };
  }, [trd, dpt, filters.shop_id, usr, kw, crgDay, fixAll]);
  const fixVisible = useMemo(() => (fix ? fix.rows.filter(fixFilter) : []), [fix, fixFilter]);
  const freqVisible = useMemo(() => (freq ? freq.rows.filter(listFilter) : []), [freq, listFilter]);
  const fixVisRef = useRef(fixVisible);
  fixVisRef.current = fixMode === 'fixed' ? fixVisible : freqVisible;
  const fixLine = (uid) => fixVisRef.current.findIndex((r) => r._uid === uid) + 1 || '';
  const fixSpec = useMemo(() => (specs[DW_FIXED] ? { ...specs[DW_FIXED], sort: '' } : null), [specs]);
  const freqSpec = useMemo(() => (specs[DW_REQ.normal] ? { ...specs[DW_REQ.normal], sort: '' } : null), [specs]);
  const fixEdit = useMemo(() => ({
    cols: fixEditCols(canFixAdmin),
    // PB itemchanged: 고치면 검증 'N', 주관부서명을 고치면 부서ID 지움
    onChange: (row, key, val) => setFix((p) => ({ ...p, rows: p.rows.map((r) => (r._uid !== row._uid ? r
      : { ...r, [key]: val, flag: 'N', _dirty: true, ...(key === 'department_dpt_nm' ? { dpt_id: '' } : {}) })) })),
  }), [canFixAdmin]);
  const fixDirty = () => (fixMode === 'fixed' ? fixRef.current : freqRef.current)?.rows?.some((r) => r._dirty);
  const switchFixMode = (mode) => {
    if (mode === fixMode) return;
    const go = () => {
      closeConfirm(); setFixMode(mode); setFixSel(null);
      if (mode === 'req') {   // PB rb_5.clicked → ue_retrieve
        setFix(null);
        if (filters.h_id) { setLoading(true); loadFreq().catch((e) => showMsg('조회 오류: ' + (e?.message || e), 'error')).finally(() => setLoading(false)); }
      } else setFreq(null);   // PB rb_4.clicked → dw_4.reset()
    };
    if (fixDirty()) {
      setConfirmDlg({ show: true, message: mode === 'req' ? '고정비등록 수정는 초기화 됩니다. 기안요청 하시겠습니까?'
        : '변경된 자료는 초기화 됩니다. 그래도 고정비등록 하시겠습니까?', onOk: go });   // PB 문구
    } else go();
  };
  const fixNew = () => {
    if (fixMode !== 'fixed') return;   // PB: 기안요청에서는 신규 버튼 클릭이 의미가 없음
    const t = codes.traders.find((x) => x.trd_id === trd);
    if (!t) { showMsg('고정비를 추가하려면 상단의 업체를 선택하세요.', 'warning'); return; }   // PB 문구
    const row = { _uid: ++uidRef.current, _new: true, _dirty: true, flag: 'N', h_id: filters.h_id, live_yn: 'Y', dptf_usable_yn: 'N',
      trd_id: t.trd_id, trd_biz_no: t.trd_id, trader_trd_nm: t.trd_nm, iff_no: 0 };
    setFix((p) => ({ ...(p || { dw: DW_FIXED, dddw: {} }), rows: [...(p?.rows || []), row] }));
    setFixSel(row._uid);
  };
  const fixDelete = () => {
    const cur = fixMode === 'fixed' ? fixRef.current : freqRef.current;
    const set = fixMode === 'fixed' ? setFix : setFreq;
    if (!cur?.rows?.length) { showMsg('자료가 없습니다.', 'warning'); return; }
    const row = cur.rows.find((r) => r._uid === fixSel);
    if (!row) { showMsg('지울 줄을 고르세요.', 'warning'); return; }
    if (!row._new) { showMsg('저장된 자료는 삭제할 수 없습니다. 사용 체크를 해제 하시기 바랍니다.', 'warning'); return; }   // PB 문구
    set((p) => ({ ...p, rows: p.rows.filter((r) => r._uid !== row._uid) }));
    setFixSel(null);
  };
  const fixSave = async () => {
    const vis = fixVisRef.current;
    const bad = vis.findIndex((r) => r.flag !== 'Y');
    if (bad >= 0) { showMsg(`${bad + 1}Line에 검증 작업을 먼저 하세요.`, 'warning'); setFixSel(vis[bad]._uid); return; }   // PB 문구
    const isFix = fixMode === 'fixed';
    const rows = ((isFix ? fixRef.current : freqRef.current)?.rows || []).filter((r) => r._dirty).map((r) => ({ ...r, _line: fixLine(r._uid) }));
    setLoading(true);
    try {
      const d = await post(isFix ? '/api/department-entry/fixed/save' : '/api/department-entry/req/save',
        isFix ? { h_id: filters.h_id, rows } : { h_id: filters.h_id, kind: 'normal', rows });
      if (!d) return;
      showMsg(`저장했습니다. (새 줄 ${d.inserted}건 · 고친 줄 ${d.updated}건)`, 'success');
      await (isFix ? loadFix() : loadFreq());
    } catch (e) {
      showMsg('저장 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  const fixVerify = () => {
    const isFix = fixMode === 'fixed';
    if (!fixVisRef.current.length) { showMsg('조회된 자료가 없습니다.', 'warning'); return; }   // PB 문구
    setConfirmDlg({ show: true, message: isFix ? '고정비 등록 검증을 시작하시겠습니까?' : '자료 검증을 시작 하시겠습니까?', onOk: async () => {   // PB 문구
      closeConfirm();
      const rows = fixVisRef.current.filter((r) => r.flag !== 'Y').map((r) => ({ ...r, _line: fixLine(r._uid) }));
      if (!rows.length) { showMsg('검증할 줄이 없습니다. 모두 검증된 줄입니다.', 'info'); return; }
      setLoading(true);
      try {
        const d = await post(isFix ? '/api/department-entry/fixed/verify' : '/api/department-entry/req/verify',
          isFix ? { h_id: filters.h_id, rows } : { h_id: filters.h_id, kind: 'normal', rows });
        if (!d) return;
        const got = new Map((d.rows || []).map((r) => [r._uid, r]));
        (isFix ? setFix : setFreq)((p) => ({ ...p, rows: p.rows.map((r) => (got.has(r._uid) ? { ...r, ...got.get(r._uid), _line: undefined, _dirty: true } : r)) }));
        setConfirmDlg({ show: true, message: '정상적으로 검증이 완료 되었습니다.\n자료를 저장 하시겠습니까?', onOk: () => { closeConfirm(); setTimeout(fixSave, 0); } });   // PB 문구
      } catch (e) {
        showMsg('검증 오류: ' + (e?.message || e), 'error');
      } finally {
        setLoading(false);
      }
    } });
  };
  const fixImport = async (file) => {
    try {
      const lines = await readExcelRows(file);
      if (!lines.length) { showMsg('엑셀 2행부터 자료가 없습니다.', 'warning'); return; }
      const add = lines.map(({ r }) => {
        // 사용 'Y' (PB 는 비어 있어 기안요청 고르기 창에 안 나옴 — 개발 이력)
        const row = { _uid: ++uidRef.current, _new: true, _dirty: true, flag: 'N', h_id: filters.h_id, live_yn: 'Y', dptf_usable_yn: 'N', iff_no: 0 };
        FIX_EXCEL_COLS.forEach(([k], i) => {
          const v = r[i];
          if (k === 'dptf_fm_dt' || k === 'dptf_to_dt') row[k] = String(v ?? '').trim() ? excelDate(v) : null;
          else if (['dptf_amt', 'dptf_cfm_day', 'dptf_etax_day'].includes(k)) row[k] = String(v ?? '').trim() === '' ? null : String(v).replace(/,/g, '');
          else row[k] = String(v ?? '').trim();
        });
        return row;
      });
      setFix((p) => ({ ...(p || { dw: DW_FIXED, dddw: {} }), rows: [...(p?.rows || []), ...add] }));
      showMsg(`엑셀 ${add.length}줄을 넣었습니다. [고정비 등록검증] 후 저장하세요.`, 'success');
    } catch (e) {
      showMsg('엑셀 읽기 오류: ' + (e?.message || e), 'error');
    }
  };
  // PB ue_fix_cret — 고른 고정비로 기안 줄 (오늘 기안 · 등록 방법 F). 같은 고정비 줄(dptf_no_dec)이 이미 있으면 그 줄을 고친다
  const fixCret = (picked) => {
    const today = todayStr();
    const base = freqRef.current || { dw: DW_REQ.normal, dddw: {} };
    const rows = [...(base.rows || [])];
    let n = 0;
    picked.forEach((p) => {
      const cfmDtV = dayOfMonth(today, p.dptf_cfm_day);
      if (p.dptf_to_dt && day10(p.dptf_to_dt) < cfmDtV) return;   // 종료일이 이번 달 결제요청일보다 앞이면 건너뜀
      const vals = { dpte_dt: today, dpte_st: 'D', dpte_cret_st: 'F', dpt_id: p.dpt_id, department_dpt_nm: p.department_dpt_nm, shop_id: p.shop_id,
        dpte_nm: p.dptf_nm, dpte_sub_nm: p.dptf_sub_nm, dpte_content: p.dptf_content, dpte_notice_amt: p.dptf_amt, dpte_crg_st: p.dptf_crg_st,
        dpte_mst_trd_biz_no: p.trd_id, trd_id: p.trd_id, dpte_cret_usrid: user?.username || '', dpte_cfm_dt: cfmDtV,
        department_entry_etax_dt: dayOfMonth(today, p.dptf_etax_day), memo: p.memo, trd_crg_dt: String(p.dptf_cfm_day ?? ''),
        dptf_no: p.dptf_no, dptf_no_dec: p.dptf_no_dec, flag: 'N', _dirty: true };
      const i = rows.findIndex((r) => Number(r.dptf_no_dec) === Number(p.dptf_no_dec) && r.dptf_no_dec != null && r.dptf_no_dec !== '');
      if (i >= 0) rows[i] = { ...rows[i], ...vals };
      else rows.push({ _uid: ++uidRef.current, _new: true, h_id: filters.h_id, live_yn: 'Y', dpte_cfm_yn: 'N', dpte_crg_yn: 'N', etax_no: 0, iff_no: 0, ...vals });
      n += 1;
    });
    setFreq({ ...base, rows });
    showMsg(n ? `${n}줄을 만들었습니다. [검증] 후 저장하세요.` : '기안할 고정비가 없습니다. (고정비 종료일이 지났습니다)', n ? 'success' : 'warning');
  };
  const onFixCell = (row, key) => {
    if (key !== 'cpt_iff_no') return;
    if (row._new) { showMsg('내역 저장 후 파일 등록이 가능합니다. \n파일 등록을 하려면 내역을 먼저 저장하세요.', 'warning'); return; }   // PB 문구
    setFtpRow(row);
  };
  const doSave = () => {
    if (tab === 'fixed') {
      const n = ((fixMode === 'fixed' ? fixRef.current : freqRef.current)?.rows || []).filter((r) => r._dirty).length;
      if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
      setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`, onOk: () => { closeConfirm(); fixSave(); } });
      return;
    }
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

  const cur = tab === 'list' ? (listView === 'list' ? res.list : vw[listView]) : tab === 'req' ? req : tab === 'cfm' ? cfm : tab === 'fixed' ? (fixMode === 'fixed' ? fix : freq) : res.month;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: tab === 'req' || (tab === 'fixed' && fixMode === 'fixed'), search: true, delete: tab === 'req' || tab === 'fixed',
            save: tab === 'req' || tab === 'cfm' || tab === 'fixed', close: true }}
          onButton={(k) => ({ search: doSearch, close: () => onClose?.(), save: doSave,
            new: tab === 'fixed' ? fixNew : doNew, delete: tab === 'fixed' ? fixDelete : doDelete }[k]?.())}>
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
              {tab === 'fixed' && fixMode === 'fixed' && (
                <label style={{ fontSize: 12 }}><input type="checkbox" checked={fixAll} onChange={(e) => setFixAll(e.target.checked)} />전체조회</label>
              )}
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
        <button type="button" className={`tab-btn ${tab === 'fixed' ? 'active' : ''}`} onClick={() => setTab('fixed')}>고정비 등록</button>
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

      {tab === 'list' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px 0', fontSize: 12, flexWrap: 'wrap' }}>
          <div className="toolbar-radio-group">
            {VIEW_LABEL.map(([v, l]) => (
              <label key={v}><input type="radio" name="list_view" checked={listView === v} onChange={() => setListView(v)} /><span>{l}</span></label>
            ))}
          </div>
          {(listView === 'list' || listView === 'etax') && (
            <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }} onClick={doPrint}>인쇄</button>
          )}
          {listView === 'list' && (
            <>
              <label><input type="checkbox" checked={prtCorp} onChange={(e) => setPrtCorp(e.target.checked)} />법인별 출력</label>
              <label><input type="checkbox" checked={prtTrd} onChange={(e) => setPrtTrd(e.target.checked)} />업체별 출력</label>
              <span style={{ color: '#6b7280' }}>첨부파일 칸(O/-)·계산서번호를 누르면 창이 열립니다</span>
            </>
          )}
          {listView === 'ftp' && (
            <>
              <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }} onClick={doZip}>일괄 다운로드</button>
              <span style={{ color: '#6b7280' }}>'선택' 체크한 줄의 파일을 zip 하나로 받습니다 · 파일 이름 칸을 누르면 첨부 파일관리 창</span>
            </>
          )}
          {listView === 'bank' && (
            <>
              <ClearableInput value={bankKw.to} placeholder="송금처적요 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 120 }}
                onChange={(e) => setBankKw((p) => ({ ...p, to: e.target.value }))} onClear={() => setBankKw((p) => ({ ...p, to: '' }))} />
              <ClearableInput value={bankKw.from} placeholder="지급처적요 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 120 }}
                onChange={(e) => setBankKw((p) => ({ ...p, from: e.target.value }))} onClear={() => setBankKw((p) => ({ ...p, from: '' }))} />
              <span style={{ color: '#6b7280' }}>※결제요청일 기준 — 위쪽 결제요청일 날짜 하루를 불러옵니다</span>
            </>
          )}
        </div>
      )}

      {tab === 'fixed' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px 0', fontSize: 12, flexWrap: 'wrap' }}>
          <div className="toolbar-radio-group">
            {[['fixed', '고정비등록'], ['req', '기안요청']].map(([v, l]) => (
              <label key={v}><input type="radio" name="fix_mode" checked={fixMode === v} onChange={() => switchFixMode(v)} /><span>{l}</span></label>
            ))}
          </div>
          {fixMode === 'fixed' ? (
            <>
              <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }} onClick={fixVerify}>고정비 등록검증</button>
              <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }}
                onClick={() => { if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; } fixFileRef.current?.click(); }}>엑셀 업로드</button>
              <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }}
                onClick={() => downloadExcelForm(FIX_EXCEL_COLS.map(([, h]) => h), '고정비_엑셀양식')}>엑셀형식 다운로드</button>
              <input ref={fixFileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }}
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) fixImport(f); }} />
              <span style={{ color: '#6b7280' }}>칸을 고치면 검증이 풀립니다 · [고정비 등록검증] 후 저장 · 확정 체크는 기안 관리자만</span>
            </>
          ) : (
            <>
              <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }}
                onClick={() => {
                  if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
                  setConfirmDlg({ show: true, message: '고정비 내역을 기안 요청 하시겠습니까?', onOk: () => { closeConfirm(); setPickShow(true); } });   // PB 문구
                }}>기안요청</button>
              <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }} onClick={fixVerify}>검증</button>
              <span style={{ color: '#6b7280' }}>[기안요청]으로 고정비를 골라 기안 줄을 만든 뒤 [검증] → 저장</span>
            </>
          )}
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {tab === 'fixed' && fixMode === 'fixed' && fixSpec && fix && (
          <PbGrid spec={fixSpec} data={{ ...fix, rows: fixVisible }} edit={fixEdit} onCellClick={onFixCell}
            onRowClick={(r) => setFixSel(r._uid)} selected={(r) => r._uid === fixSel} />
        )}
        {tab === 'fixed' && fixMode === 'req' && freqSpec && freq && (
          <PbGrid spec={freqSpec} data={{ ...freq, rows: freqVisible }}
            onRowClick={(r) => setFixSel(r._uid)} selected={(r) => r._uid === fixSel} />
        )}
        {tab === 'cfm' && cfmSpec && cfm && <PbGrid spec={cfmSpec} data={{ ...cfm, rows: cfmVisible }} edit={cfmEdit} onCellClick={(r, k) => onListCell(r, k, 'cfm')} />}
        {tab === 'req' && reqSpec && req && (
          <PbGrid spec={reqSpec} data={{ ...req, rows: reqVisible }} edit={reqEdit} onCellClick={(r, k) => onListCell(r, k, 'req')}
            onRowClick={(r) => setSel(r._uid)} selected={(r) => r._uid === selUid} />
        )}
        {tab === 'list' && specs[VIEW_DW[listView]] && cur && (
          <PbGrid spec={specs[VIEW_DW[listView]]} data={cur} filter={curViewFilter} onCellClick={onListCell}
            edit={listView === 'ftp' ? ftpEdit : undefined} />
        )}
        {tab === 'month' && monthSpec && cur && <PbGrid spec={monthSpec} data={cur} />}
        {!cur && <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <DepartmentFixedPickDialog show={pickShow} h_id={filters.h_id} spec={specs[DW_PICK]} codes={codes} dpt={dpt}
        onClose={(list) => { setPickShow(false); if (list?.length) fixCret(list); }} />
      <IfFtpDialog show={!!ftpRow} kind="DEPARTMENT_FIXED" title={ftpRow ? `고정비 ${ftpRow.dptf_nm || ''} ${ftpRow.dptf_sub_nm || ''}` : ''}
        target={ftpRow ? { h_id: ftpRow.h_id || filters.h_id, no: ftpRow.dptf_no } : null}
        onClose={(changed, inf) => {
          if (changed && ftpRow) setFix((p) => ({ ...p, rows: p.rows.map((r) => (r._uid === ftpRow._uid ? { ...r, iff_no: inf?.iff_no || 0 } : r)) }));
          setFtpRow(null);
        }} />
      {prt && (   // 인쇄용 — 화면 밖에 그려 새 창으로 복사
        <div ref={prtRef} style={{ position: 'absolute', left: -20000, top: 0, background: '#fff' }}>
          <PbGrid spec={prt.spec} data={prt.data} />
        </div>
      )}
      {etaxPop && (   // PB w_etax_rtv_pop '세부내역' — 그 계산서 한 건
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.35)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 'min(1200px, 96vw)', maxHeight: '80vh', background: '#fff', borderRadius: 10, display: 'flex', flexDirection: 'column', overflow: 'hidden',
            boxShadow: '0 12px 40px rgba(0,0,0,.25)', fontFamily: "'Malgun Gothic','맑은 고딕',sans-serif" }}>
            <div style={{ display: 'flex', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid #e5e7eb', background: '#f8fafc', fontSize: 14, fontWeight: 700 }}>
              세부내역 (계산서)<span style={{ flex: 1 }} />
              <button type="button" className="tbtn" style={{ height: 28, padding: '0 14px' }} onClick={() => setEtaxPop(null)}>닫기</button>
            </div>
            <div style={{ overflow: 'auto', padding: 8 }}>
              {specs[DW_ETAX_POP] ? <PbGrid spec={specs[DW_ETAX_POP]} data={etaxPop} /> : null}
            </div>
          </div>
        </div>
      )}
      <IfFtpDialog show={!!entFtp} kind="DEPARTMENT_ENTRY" title={entFtp?.title || ''}
        target={entFtp ? { h_id: filters.h_id, dt: entFtp.dt, no: entFtp.no } : null}
        onClose={(changed, inf) => {   // PB: 창을 닫으면 다시 조회 (ue_retrieve) — 기안 요청·확정 탭은 그 줄 첨부 번호만
          const e0 = entFtp;
          setEntFtp(null);
          if (!changed || !e0) return;
          if (e0.where === 'list') { setLoading(true); loadList().catch((e) => showMsg('조회 오류: ' + (e?.message || e), 'error')).finally(() => setLoading(false)); return; }
          const fix1 = (p) => (p ? { ...p, rows: p.rows.map((r) => (r._uid === e0.uid ? { ...r, iff_no: inf?.iff_no || 0 } : r)) } : p);
          if (e0.where === 'req') setReq(fix1); else setCfm(fix1);
        }} />
      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default DepartmentEntryCret;
