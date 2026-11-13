/**
 * SuaCret – 일용직 관리 (근태관리 > 일용직 관리)  [CCSFG 2026-10-26]
 * PB 원본: w_sua_cret (ccsuser_work.pbl) / 메뉴 m_sua_cret
 * API: backend/suser_work/sua_cret_router.py (/api/sua-cret/tab · /minor · /reg·dps·anum·arbeit·excel 저장 · /anum/settle · /receive) · 양식 배치 /api/pbdw/specs
 *
 * 탭 (PB 순서): 일용직 등록 · 일자별 일용직 명단 · 근태 확인 · 출금 확인 · 이체 확인 · 기간별 내역 · 근무 내역 등록
 *  - 기간: PB ddlb_term, 처음 어제 ~ 오늘. 본사만 필수(PB)
 *  - 일용직 등록: DataGrid — [신규](매장 필수)·[저장]·[삭제](새 줄만, 저장된 줄은 PB 처럼 삭제 불가), 퇴사·근무중·전체 거르기
 *    입력 칸 한도 = SUSER_ARBEIT varchar(sys.columns). 엑셀은 주민번호·전화·주소를 가림(excelMask)
 *  - 나머지 탭: PB 표 그대로(PbGrid) + PB 거르기, 입력 칸 = PB tabsequence 칸(PbGrid edit). 출금 확인·이체 확인은 관리자·대리점·본사 계정만(PB open)
 *  - 일자별 명단(PB tabpage_6): [신규] = 추가할 날짜(dp_1) 자료를 다시 불러온 뒤 일용직 고르기 창(PB w_suser_arbeit_list_pop) → 새 줄(suw_no 999)
 *    근태 관리자(suw_admin_yn)가 아니면 오늘만. [삭제]는 새 줄만
 *  - 근태 확인 [근태 자료 수신](관리자): 보이는 일자로 SP 실행 — PB 는 기간 끝 날짜(em_to)였으나 이 탭은 일자 하나만 보여 그 날짜로
 *  - 출금 확인 저장: 출금 형태 '전체'일 때만(PB) / 이체 확인 저장·[입금 정산](출금일 체크 필수)·[엑셀 다운로드](보이는 줄)
 *  - 근무 내역 등록 [엑셀 업로드]: A~M 칸, 2번째 줄부터, 근무일자(J) = 기간 시작일만
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import DateRangePicker, { SingleDatePicker } from './DateRangePicker';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import DataGrid from './DataGrid';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import IfFtpDialog from './IfFtpDialog';
import { pbTermPresets, todayStr, ymd, relDate } from './pbTerm';
import { isCcUser } from './ccUser';
import * as XLSX from 'xlsx';
import { canSaveFile } from './fileSavePerm';

const MENU_ID = 'm_sua_cret';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthA', 'lastMonthA']);
const TABS = [
  { k: 'reg', label: '일용직 등록' },
  { k: 'arbeit', label: '일자별 일용직 명단', dw: 'd_sua_work_arbeit_cret' },
  { k: 'work', label: '근태 확인', dw: 'd_sua_work_cret' },
  { k: 'dps', label: '출금 확인', dw: 'd_sua_work_dps_cret', admin: true },
  { k: 'anum', label: '이체 확인', dw: 'd_sua_work_anum_rtv', admin: true },
  { k: 'sum', label: '기간별 내역', dw: 'd_sua_work_shop_sum_rtv' },
  { k: 'excel', label: '근무 내역 등록', dw: 'd_sua_work_anum_rtv' },
];
const REG_EDIT = ['sua_nm', 'suser_otd_id', 'suamr_id', 'live_yn', 'sua_rgst_nb', 'sua_tel_nb', 'sua_bank_nm', 'sua_anum',
  'sua_bank_onr_nm', 'sua_bs_amt', 'sua_bs_work_tm', 'sua_ads', 'memo', 'info', 'sua_tel_sub_nb'];
const REG_EXCEL_MASK = { extra: { sua_rgst_nb: 'text', sua_tel_nb: 'tel', sua_tel_sub_nb: 'tel', sua_ads: 'addr' } };
const dt = (v) => (v ? String(v).replace('T', ' ').slice(0, 19) : '');
const numOrNull = (v) => { const s = String(v ?? '').replace(/,/g, '').trim(); if (s === '') return null; const n = Number(s); return Number.isNaN(n) ? v : n; };
const d10 = (v) => String(v ?? '').slice(0, 10);
const BTN = { width: 'auto', flex: 'none', padding: '0 12px', height: 26 };
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });

/* PB 입력 칸 (tabsequence) — SRD 코드 목록 그대로 */
const WK_ST = [{ value: 'A', label: '오전근무' }, { value: 'P', label: '오후근무' }, { value: 'F', label: '전체근무' }];
const CRG_ST = [{ value: 'C', label: '현금' }, { value: 'O', label: '온라인' }];
const DPS_ST = [{ value: 'Y', label: '확인' }, { value: 'H', label: '보류' }, { value: 'N', label: '미정' }];
const ARB_EDIT = ['suw_fm_tm', 'suw_to_tm', 'sud_wk_st', 'suw_bs_amt', 'suw_crg_st', 'memo', 'live_yn'];
const DPS_EDIT = ['suw_dps_st', 'suw_dps_dt', 'memo'];
const ANUM_EDIT = ['suser_work_info', 'suw_arbeit_req_yn', 'suw_arbeit_proc_yn', 'suw_arbeit_finish_yn', 'be_no'];
// 저장 키 (이체 확인·근무 내역 표는 suser_work_ 이름)
const wkKey = (r) => (r.suser_work_suser_id !== undefined
  ? { s_id: r.suser_work_s_id, shop_id: r.suser_work_shop_id, suser_id: r.suser_work_suser_id, suw_dt: d10(r.suser_work_suw_dt), suw_no: r.suser_work_suw_no }
  : { s_id: r.s_id, shop_id: r.shop_id, suser_id: r.suser_id, suw_dt: d10(r.suw_dt), suw_no: r.suw_no });
// 엑셀 업로드 칸 (PB d_sua_work_excel_cret, A~M)
const XL_COLS = ['no', 'shop_memo', 'shop_nm', 'sua_nm', 'dummy', 'sua_amt', 'bank_nm', 'bank_anum', 'sua_owner_nm', 'sua_work_desc', 'sua_pay_dt', 'memo', 'sua_pay_st'];
const xlDate = (v) => {
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  const s = String(v ?? '').trim().replace(/[./]/g, '-');
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s) || /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : s;
};

const SuaCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const isAdmin = isCcUser(user) || ['A', 'P', 'H'].includes(user?.ccu_st);   // PB open: 출금·이체 확인 탭
  const tabs = TABS.filter((t) => !t.admin || isAdmin);
  const [tab, setTab] = useState('reg');
  const [dates, setDates] = useState(() => ({ fromDate: ymd(relDate(new Date(), -1)), toDate: todayStr() }));
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  // 거르기 (PB ue_filter)
  const [regLive, setRegLive] = useState('A');          // rb_1 전체 · rb_2 근무중 Y · rb_3 퇴사 N
  const [arbCrg, setArbCrg] = useState('A');            // rb_13 전체 · rb_12 온라인 O · rb_11 현금 C
  const [workNm, setWorkNm] = useState('');             // sle_gd_nm 이름 검색(같은 이름)
  const [dpsSt, setDpsSt] = useState('A');              // rb_7 전체 · rb_8 확인 Y · rb_9 보류 H · rb_10 미정 N
  const [dpsDtUse, setDpsDtUse] = useState(false);      // cbx_1 출금일
  const [dpsDt, setDpsDt] = useState(todayStr());       // dp_2
  const [anumDtUse, setAnumDtUse] = useState(false);    // cbx_2 출금일 (조회 인자)
  const [anumDt, setAnumDt] = useState(todayStr());     // dp_3
  const [anumCrg, setAnumCrg] = useState('O');          // rb_4 전체 · rb_5 온라인(기본) · rb_6 현금
  const [anumAll, setAnumAll] = useState(true);         // cbx_all 상태 전체
  const [anumSt, setAnumSt] = useState({ req: true, proc: true, fin: true });   // cbx_3 요청 · cbx_4 진행 · cbx_5 완료
  // 일용직 등록
  const [reg, setReg] = useState([]);
  // 첨부파일 (PB w_if_ftp_cret) — 일용직 등록 줄 SUSER_ARBEIT / 이체 확인 줄 SUSER_WORK [2026-11-10]
  const [ftp, setFtp] = useState(null);   // { kind, target, title, uid, tab }
  const [regSearched, setRegSearched] = useState(false);
  const [minors, setMinors] = useState([]);
  const [sel, setSel] = useState(null);
  const uidRef = useRef(0);
  const regRef = useRef(reg); regRef.current = reg;
  // 2단계
  const suwAdmin = isCcUser(user) || String(user?.suw_admin_yn || 'N').toUpperCase() === 'Y';   // PB sct.suw_admin_yn
  const [arbDt, setArbDt] = useState(todayStr());       // tabpage_6 dp_1 (명단 추가 날짜)
  const [selRow, setSelRow] = useState(null);           // PbGrid 고른 줄 _uid
  const [pick, setPick] = useState(null);               // 일용직 고르기 창 { list, kw, chk:Set }
  const fileRef = useRef(null);

  useEffect(() => {
    const dws = [...new Set(TABS.filter((t) => t.dw).map((t) => t.dw))].join(',');
    apiFetchRaw('/api/pbdw/specs', { dws }).then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const base = () => ({ h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' });
  const loadReg = useCallback(async () => {
    const [d, m] = await Promise.all([
      apiFetch('/api/sua-cret/tab', { ...base(), tab: 'reg' }),
      filters.s_id ? apiFetchRaw('/api/sua-cret/minor', base()).catch(() => []) : Promise.resolve([]),
    ]);
    if (!d) return null;
    setMinors(m || []);
    return (d.rows || []).map((r) => ({ ...r, sua_fm_dt: String(r.sua_fm_dt || '').slice(0, 10), cret_dt: dt(r.cret_dt), mod_dt: dt(r.mod_dt),
      _orig: r, _uid: ++uidRef.current }));
  }, [filters, apiFetch]); // eslint-disable-line react-hooks/exhaustive-deps

  // 탭 자료 불러오기 — 줄마다 _uid, 원래 출금일(_o_dps: 과거 출금일 검사용)
  const loadTab = async (t, extra = {}) => {
    const p = { ...base(), tab: t, fm_dt: dates.fromDate, to_dt: dates.toDate, ...extra };
    if (t === 'anum') Object.assign(p, { dps_yn: anumDtUse ? 'Y' : 'N', dps_dt: anumDt });
    const d = await apiFetch('/api/sua-cret/tab', p);
    if (!d) return null;
    return { ...d, rows: (d.rows || []).map((r) => ({ ...r, _o_dps: d10(r.suw_dps_dt), _uid: ++uidRef.current })) };
  };
  const dirtyRows = (t) => (res[t]?.rows || []).filter((r) => r._new || r._dirty);

  const runSearch = async () => {
    setLoading(true);
    try {
      if (tab === 'reg') {
        const rows = await loadReg();
        if (rows) { setReg(rows); setRegSearched(true); setSel(null); if (!rows.length) showMsg('조회된 자료가 없습니다.', 'info'); }
        return;
      }
      const d = await loadTab(tab);
      if (d) { setRes((r) => ({ ...r, [tab]: d })); setSelRow(null); if (!d.rows.length) showMsg('조회된 자료가 없습니다.', 'info'); }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  const doSearch = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    if (tab !== 'reg' && dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    const n = tab === 'reg' ? reg.filter((r) => r._new || r._dirty).length : dirtyRows(tab).length;
    if (n) {   // PB closequery 처럼 — 저장하지 않은 줄이 있으면 확인
      setConfirmDlg({ show: true, type: 'warning', message: `저장하지 않은 ${n}건이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?`,
        onOk: () => { closeConfirm(); runSearch(); } });
      return;
    }
    runSearch();
  };

  /* ── PbGrid 입력 (출금 확인·이체 확인·일자별 명단) ── */
  const onGridEdit = useCallback((row, key, v) => {
    let nv = v;
    if (['suw_bs_amt', 'be_no'].includes(key)) nv = numOrNull(v);
    if (['suw_fm_tm', 'suw_to_tm'].includes(key)) nv = v ? `${d10(row.suw_dt)}T${v}:00` : null;
    setRes((p) => {
      const cur0 = p[tab];
      if (!cur0) return p;
      return { ...p, [tab]: { ...cur0, rows: cur0.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: nv, _dirty: true } : r)) } };
    });
  }, [tab]);
  const gridEdit = useMemo(() => {
    if (tab === 'arbeit') {
      return { onChange: onGridEdit, cols: {
        suw_fm_tm: { time: true }, suw_to_tm: { time: true }, sud_wk_st: { options: WK_ST }, suw_bs_amt: { num: true },
        suw_crg_st: { options: CRG_ST }, memo: { maxBytes: 200 }, live_yn: { check: true } } };
    }
    if (tab === 'dps') return { onChange: onGridEdit, cols: { suw_dps_st: { options: DPS_ST }, suw_dps_dt: { date: true }, memo: { maxBytes: 200 } } };
    if (tab === 'anum') {
      return { onChange: onGridEdit, cols: {
        suser_work_info: { maxBytes: 200 }, suw_arbeit_req_yn: { check: true }, suw_arbeit_proc_yn: { check: true },
        suw_arbeit_finish_yn: { check: true }, be_no: { num: true } } };
    }
    return undefined;
  }, [tab, onGridEdit]);

  const saveGrid = () => {
    const list = dirtyRows(tab);
    if (!list.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    if (tab === 'dps' && dpsSt !== 'A') { showMsg("출금 형태를 '전체'로 고른 뒤 저장하세요.", 'warning'); return; }
    const all = res[tab].rows;
    const line = (r) => all.indexOf(r) + 1;
    let url; let rows;
    if (tab === 'dps') {
      url = '/api/sua-cret/dps/save';
      rows = list.map((r) => ({ ...wkKey(r), _line: line(r), suw_dps_st: r.suw_dps_st, suw_dps_dt: d10(r.suw_dps_dt) || null, orig_dps_dt: r._o_dps, memo: r.memo ?? null }));
    } else if (tab === 'anum') {
      url = '/api/sua-cret/anum/save';
      rows = list.map((r) => ({ ...wkKey(r), _line: line(r), ...Object.fromEntries(ANUM_EDIT.map((k) => [k, r[k] ?? null])) }));
    } else {
      url = '/api/sua-cret/arbeit/save';
      rows = list.map((r) => ({ ...wkKey(r), _new: !!r._new, _line: line(r), sua_anum: r.sua_anum, sua_bank_nm: r.sua_bank_nm,
        sua_bank_onr_nm: r.sua_bank_onr_nm, ...Object.fromEntries(ARB_EDIT.map((k) => [k, r[k] ?? null])) }));
    }
    setConfirmDlg({
      show: true, message: `${list.length}건을 저장하시겠습니까?`,   // PB f_msg(206)
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const d = await post(url, { h_id: filters.h_id, rows });
          showMsg(`저장했습니다. (수정 ${d?.updated ?? 0}건${d?.inserted != null ? ` · 추가 ${d.inserted}건` : ''})`, 'success');   // PB f_msg(205)
          const again = await loadTab(tab); if (again) { setRes((p) => ({ ...p, [tab]: again })); setSelRow(null); }
        } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };

  /* ── 일자별 명단: [신규] = 명단 추가 (PB ue_new tabpage_6) ── */
  const newArbeit = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }        // PB f_msg(403)
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }      // PB f_msg(402)
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }   // PB f_msg(401)
    if (!suwAdmin && arbDt !== todayStr()) {   // PB: 관리자만 이전 자료 수정
      showMsg(`${todayStr()}일자 자료만 수정할 수 있습니다.\n본사 담당자에게 문의 바랍니다.`, 'warning'); return;
    }
    setConfirmDlg({
      show: true, message: "자료 조회 후 등록합니다. 조회 하시겠습니까?\n※저장 하지 않은 자료는 소멸되오니 원치 않는 경우 '아니오'를 선택하세요",   // PB 문구
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const [d, rg] = await Promise.all([
            loadTab('arbeit', { fm_dt: arbDt, to_dt: arbDt }),
            apiFetchRaw('/api/sua-cret/tab', { ...base(), tab: 'reg' }),
          ]);
          if (!d) return;
          setRes((p) => ({ ...p, arbeit: d })); setSelRow(null);
          setDates({ fromDate: arbDt, toDate: arbDt });
          const list = (rg?.rows || []).filter((r) => r.live_yn === 'Y');
          setPick({ list, kw: '', chk: new Set() });
        } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };
  const addPicked = () => {
    const chosen = pick.list.filter((r) => pick.chk.has(r.sua_id));
    setPick(null);
    if (!chosen.length) return;
    const rows = res.arbeit?.rows || [];
    for (const s of chosen) {
      const i = rows.findIndex((r) => r.suser_id === s.sua_id);
      if (i >= 0) { showMsg(`${i + 1}Line에 이미 등록 되었습니다. (${s.sua_nm})`, 'warning'); return; }   // PB 문구
    }
    const add = chosen.map((s) => ({
      _new: true, _uid: ++uidRef.current, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, shop_shop_nm: s.shop_shop_nm,
      suw_dt: `${arbDt}T00:00:00`, suw_no: 999, suser_id: s.sua_id, suser_nm: s.sua_nm, suser_otd_id: s.suser_otd_id,
      sua_anum: s.sua_anum, sua_bank_nm: s.sua_bank_nm, sua_bank_onr_nm: s.sua_bank_onr_nm, live_yn: 'Y',
      suw_dps_st: s.sua_anum && s.sua_bank_nm && s.sua_bank_onr_nm ? 'Y' : 'H',   // PB: 계좌·은행·예금주가 다 있으면 Y, 아니면 보류
    }));
    setRes((p) => ({ ...p, arbeit: { ...(p.arbeit || { rows: [] }), rows: [...(p.arbeit?.rows || []), ...add] } }));
  };
  const deleteArbeit = () => {
    const r = (res.arbeit?.rows || []).find((x) => x._uid === selRow);
    if (!r) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }   // PB 문구
    if (!r._new) { showMsg('삭제할 수 없습니다. 근무하지 않은 줄은 근무 체크를 끄고 저장하세요.', 'warning'); return; }   // PB f_msg(603)
    setRes((p) => ({ ...p, arbeit: { ...p.arbeit, rows: p.arbeit.rows.filter((x) => x._uid !== r._uid) } })); setSelRow(null);
  };

  /* ── 근태 확인 [근태 자료 수신] (PB pb_1) ── */
  const doReceive = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    const day = dates.fromDate;
    setConfirmDlg({
      show: true, message: `전체 매장의 ${day}일자 근태 자료를 CubeCenter로 수신하시겠습니까?\n\n※사용환경에 따라 최장 10분정도 소요될 수 있습니다.`,   // PB 문구
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          await post('/api/sua-cret/receive', { ...base(), work_dt: day });
          showMsg('근태 자료를 수신했습니다.', 'success');
          const d = await loadTab('work'); if (d) setRes((p) => ({ ...p, work: d }));
        } catch (e) { showMsg('전송을 실패하였습니다.\n' + (e?.message || e), 'error'); } finally { setLoading(false); }   // PB 문구
      },
    });
  };

  /* ── 이체 확인 [입금 정산] (PB pb_6) · [엑셀 다운로드] (PB pb_2) ── */
  const shownAnum = () => (res.anum?.rows || []).filter((r) => !gridFilter || gridFilter(r));
  const doSettle = async () => {
    if (!anumDtUse) { showMsg('입금 정산을 하려면 출금일을 선택하세요.', 'warning'); return; }
    if (res.anum?.args?.suw_dps_yn !== 'Y' || d10(res.anum?.args?.suw_dps_dt) !== anumDt) { showMsg('출금일을 고른 뒤 먼저 조회하세요.', 'warning'); return; }
    if (dirtyRows('anum').length) { showMsg('고친 줄을 먼저 저장하세요.', 'warning'); return; }
    const keys = shownAnum().map(wkKey);
    if (!keys.length) { showMsg('정산할 줄이 없습니다. 먼저 조회하세요.', 'warning'); return; }
    const body = { ...base(), fm_dt: dates.fromDate, to_dt: dates.toDate, dps_dt: anumDt, keys };
    setLoading(true);
    let chk;
    try { chk = await post('/api/sua-cret/anum/settle', { ...body, apply: false }); } catch (e) { showMsg('정산 오류: ' + (e?.message || e), 'error'); return; } finally { setLoading(false); }
    if (!chk?.matched) { showMsg(`${anumDt} 통장 거래(${chk?.bank_rows ?? 0}건) 중 맞는 자료가 없습니다.`, 'info'); return; }
    setConfirmDlg({
      show: true, message: `${chk.matched}건이 통장 거래와 맞습니다. 저장 하시겠습니까?`,
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const d = await post('/api/sua-cret/anum/settle', { ...body, apply: true });
          showMsg(`입금 정산을 저장했습니다. (${d?.matched ?? 0}건)`, 'success');
          const again = await loadTab('anum'); if (again) setRes((p) => ({ ...p, anum: again }));
        } catch (e) { showMsg('정산 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };
  const doAnumExcel = () => {
    const rows = shownAnum();
    if (!rows.length) { showMsg('조회된 자료가 없습니다.', 'warning'); return; }
    if (!canSaveFile()) return;   // [CCSFG] 파일 저장 권한 (fileSavePerm.js)
    setConfirmDlg({
      show: true, message: '화면에 조회된 자료를 엑셀파일로 다운로드 하시겠습니까?',   // PB 문구
      onOk: () => {
        closeConfirm();
        // PB 그대로: 은행명·계좌번호(앞에 빈칸 — 글자로 저장)·금액·예금주·내용(빈칸)·매장정보
        const aoa = [['은행명', '계좌번호', '금액', '예금주', '내용', '매장정보'],
          ...rows.map((r) => [r.sua_bank_nm ?? '', ' ' + (r.sua_anum ?? ''), Number(r.suser_work_suw_bs_amt ?? 0), r.sua_bank_onr_nm ?? '', '', r.shop_memo ?? ''])];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), '이체');
        XLSX.writeFile(wb, `일용직_이체_${anumDtUse ? anumDt : dates.toDate}.xlsx`);
      },
    });
  };

  /* ── 근무 내역 등록 [엑셀 업로드] (PB pb_3 · dw_7_excel.ue_excel) ── */
  const pickExcel = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setConfirmDlg({ show: true, message: '엑셀 파일을 CC로 업로드 하시겠습니까?', onOk: () => { closeConfirm(); fileRef.current?.click(); } });   // PB 문구
  };
  const onExcelFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const rd = new FileReader();
    rd.onload = (ev) => {
      let rows;
      try {
        const wb = XLSX.read(ev.target.result, { type: 'array', cellDates: true });
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true });
        rows = aoa.slice(1).map((a, i) => ({ _line: i + 2, ...Object.fromEntries(XL_COLS.map((k, j) => [k, a[j] ?? ''])) }))
          .filter((r) => String(r.shop_nm).trim() || String(r.sua_nm).trim())
          .map((r) => ({ ...r, sua_work_desc: xlDate(r.sua_work_desc), sua_amt: numOrNull(r.sua_amt) }));
      } catch (er) { showMsg('엑셀 파일을 읽지 못했습니다: ' + (er?.message || er), 'error'); return; }
      if (!rows.length) { showMsg('엑셀 자료가 없습니다.', 'warning'); return; }   // PB 문구
      setConfirmDlg({
        show: true, message: `엑셀 ${rows.length}줄을 ${dates.fromDate} 근무 내역으로 등록하시겠습니까?\n(같은 사람의 같은 날 근무 자료가 있으면 고칩니다)`,
        onOk: async () => {
          closeConfirm(); setLoading(true);
          try {
            const d = await post('/api/sua-cret/excel/save', { h_id: filters.h_id, work_dt: dates.fromDate, rows });
            showMsg(`등록했습니다. (추가 ${d?.inserted ?? 0}건 · 수정 ${d?.updated ?? 0}건 · 새 일용직 ${d?.new_arbeit ?? 0}명)`, 'success');
            const again = await loadTab('excel'); if (again) setRes((p) => ({ ...p, excel: again }));
          } catch (er) { showMsg('저장 오류: ' + (er?.message || er), 'error'); } finally { setLoading(false); }
        },
      });
    };
    rd.readAsArrayBuffer(f);
  };

  /* ── 일용직 등록: 신규·저장·삭제 (PB ue_new·ue_save·ue_delete) ── */
  const doNew = () => {
    if (tab === 'arbeit') { newArbeit(); return; }
    if (tab !== 'reg') { showMsg('지금 탭에서는 신규 등록을 할 수 없습니다.', 'warning'); return; }   // PB f_msg(601)
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }   // PB f_msg(401)
    const row = { s_id: filters.s_id, shop_id: filters.shop_id, live_yn: 'Y', sua_nm: '', _new: true, _uid: ++uidRef.current };
    setReg((p) => [...p, row]); setRegSearched(true); setSel(row._uid);
  };
  const onRegChange = useCallback((idx, key, value) => {
    const t = shownReg[idx];
    if (!t || t[key] === value) return;
    const v = ['sua_bs_amt', 'sua_bs_work_tm'].includes(key) ? numOrNull(value) : value;
    setReg((p) => p.map((r) => (r._uid === t._uid ? { ...r, [key]: v, _dirty: true } : r)));
  }, [reg, regLive]); // eslint-disable-line react-hooks/exhaustive-deps
  const doSave = () => {
    if (['arbeit', 'dps', 'anum'].includes(tab)) { saveGrid(); return; }
    if (tab !== 'reg') { showMsg('지금 탭에서는 저장할 수 없습니다.', 'warning'); return; }   // PB f_msg(604)
    const list = reg.map((r, i) => ({ r, line: i + 1 }))
      .filter(({ r }) => r._new || (r._dirty && REG_EDIT.some((k) => (r[k] ?? null) !== (r._orig?.[k] ?? null))));
    if (!list.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({
      show: true, message: `${list.length}건을 저장하시겠습니까?`,   // PB f_msg(206)
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const rows = list.map(({ r, line }) => ({ _new: !!r._new, _line: line, s_id: r.s_id, shop_id: r.shop_id, sua_id: r.sua_id,
            ...Object.fromEntries(REG_EDIT.map((k) => [k, r[k] ?? null])) }));
          const d = await apiFetchRaw('/api/sua-cret/reg/save', null, { method: 'POST', body: JSON.stringify({ h_id: filters.h_id, rows }) });
          showMsg(`저장했습니다. (수정 ${d?.updated ?? 0}건 · 추가 ${d?.inserted ?? 0}건)`, 'success');   // PB f_msg(205)
          const again = await loadReg(); if (again) { setReg(again); setSel(null); }
        } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };
  const doDelete = () => {
    if (tab === 'arbeit') { deleteArbeit(); return; }
    if (tab !== 'reg') { showMsg('삭제할 수 없습니다.', 'warning'); return; }   // PB f_msg(603)
    const r = reg.find((x) => x._uid === sel);
    if (!r) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }   // PB 문구
    if (!r._new) { showMsg('저장된 일용직은 삭제할 수 없습니다. 퇴사로 바꾸려면 근무 체크를 끄세요.', 'warning'); return; }   // PB f_msg(603)
    setReg((p) => p.filter((x) => x._uid !== r._uid)); setSel(null);
  };

  const regCols = useMemo(() => [
    { key: 'shop_shop_nm', label: '매장명', width: 120 },
    { key: 'sua_nm', label: '이름', width: 90, editable: true, maxBytes: 50 },
    { key: 'suser_otd_id', label: '연동ID', width: 90, editable: true, maxBytes: 20 },
    { key: 'suamr_id', label: '근무구분', width: 100, type: 'select', editable: true, options: minors },
    { key: 'live_yn', label: '근무', width: 50, type: 'checkbox', align: 'center' },
    { key: 'iff_no', label: '첨부파일', width: 65, align: 'center', format: (v) => (Number(v) ? 'O' : '-') },   // PB cal_iff_no — 누르면 첨부 창
    { key: 'sua_rgst_nb', label: '주민번호', width: 120, editable: true, maxBytes: 20 },
    { key: 'sua_tel_nb', label: '대표번호', width: 115, editable: true, maxBytes: 20 },
    { key: 'sua_bank_nm', label: '은행명', width: 90, editable: true, maxBytes: 50 },
    { key: 'sua_anum', label: '계좌번호', width: 140, editable: true, maxBytes: 50 },
    { key: 'sua_bank_onr_nm', label: '예금주', width: 80, editable: true, maxBytes: 50 },
    { key: 'sua_bs_amt', label: '기본금액', width: 90, type: 'num', editable: true, noSum: true },
    { key: 'sua_bs_work_tm', label: '기본근무시간', width: 90, type: 'num', editable: true, noSum: true },
    { key: 'sua_ads', label: '주소', width: 200, editable: true, maxBytes: 100 },
    { key: 'memo', label: 'Memo', width: 160, editable: true, maxBytes: 200 },
    { key: 'info', label: 'Info', width: 120, editable: true, maxBytes: 200 },
    { key: 'sua_tel_sub_nb', label: '전화1', width: 115, editable: true, maxBytes: 20 },
    { key: 'sua_fm_dt', label: '최초등록일', width: 95, align: 'center' },
    { key: 'sua_id', label: 'ID', width: 80, align: 'center', editable: (r) => !!r._new, maxBytes: 10 },
    { key: 'cret_usrid', label: '등록ID', width: 90, align: 'center' }, { key: 'cret_dt', label: '등록일', width: 140, align: 'center' },
    { key: 'mod_usrid', label: '수정ID', width: 90, align: 'center' }, { key: 'mod_dt', label: '수정일', width: 140, align: 'center' },
  ], [minors]);
  const shownReg = useMemo(() => (regLive === 'A' ? reg : reg.filter((r) => r._new || r.live_yn === regLive)), [reg, regLive]);

  /* PB ue_filter (PbGrid 탭) */
  const gridFilter = useMemo(() => {
    if (tab === 'arbeit' && arbCrg !== 'A') return (r) => r.suw_crg_st === arbCrg;
    if (tab === 'work' && workNm.trim()) return (r) => String(r.suser_nm ?? '').toUpperCase() === workNm.trim().toUpperCase();
    if (tab === 'dps') return (r) => (dpsSt === 'A' || r.suw_dps_st === dpsSt) && (!dpsDtUse || String(r.suw_dps_dt ?? '').slice(0, 10) === dpsDt);
    if (tab === 'anum') {
      return (r) => (anumCrg === 'A' || r.suw_crg_st === anumCrg)
        && (anumAll || ((!anumSt.req || r.suw_arbeit_req_yn === 'Y') && (!anumSt.proc || r.suw_arbeit_proc_yn === 'Y') && (!anumSt.fin || r.suw_arbeit_finish_yn === 'Y')));
    }
    return undefined;
  }, [tab, arbCrg, workNm, dpsSt, dpsDtUse, dpsDt, anumCrg, anumAll, anumSt]);

  const cur = TABS.find((t) => t.k === tab);
  const radio = (name, val, set, opts) => (
    <div className="toolbar-radio-group">
      {opts.map(([v, l]) => (<label key={v}><input type="radio" name={name} checked={val === v} onChange={() => set(v)} /><span>{l}</span></label>))}
    </div>
  );
  const chk = (label, checked, onChange) => (
    <label key={label} style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />{label}
    </label>
  );
  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid #e5e7eb' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: ['reg', 'arbeit'].includes(tab), search: true, delete: ['reg', 'arbeit'].includes(tab),
            save: ['reg', 'arbeit', 'dps', 'anum'].includes(tab), close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'new' ? doNew() : b === 'save' ? doSave()
            : b === 'delete' ? doDelete() : b === 'close' ? onClose?.() : null)}>
          {tab !== 'reg' && (tab === 'work'
            ? (<><span className="filter-label">일자</span><SingleDatePicker value={dates.fromDate} onChange={(v) => setDates((p) => ({ ...p, fromDate: v }))} /></>)
            : <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />)}
        </PageToolbar>
      </div>

      <div className="tab-header">
        {tabs.map((t) => (
          <button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>{t.label}</button>
        ))}
      </div>

      <div style={box}>
        {tab === 'reg' && radio('sua_live', regLive, setRegLive, [['A', '전체'], ['Y', '근무중'], ['N', '퇴사']])}
        {tab === 'arbeit' && (
          <>
            {radio('sua_arb', arbCrg, setArbCrg, [['A', '전체'], ['O', '온라인'], ['C', '현금']])}
            <span className="filter-label">추가할 날짜</span>
            <SingleDatePicker value={arbDt} onChange={setArbDt} />
            <span style={{ fontSize: 12, color: '#6b7280' }}>[신규]로 일용직을 골라 명단에 넣고 시간·근무 형태·금액·결제 구분을 채워 [저장]합니다.{suwAdmin ? '' : ' 오늘 자료만 저장할 수 있습니다.'}</span>
          </>
        )}
        {tab === 'work' && (
          <>
            <ClearableInput value={workNm} onChange={(e) => setWorkNm(e.target.value)} onClear={() => setWorkNm('')}
              placeholder="이름 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 120 }} />
            {isAdmin && <button type="button" className="shop-toggle-btn" style={BTN} onClick={doReceive}>근태 자료 수신</button>}
          </>
        )}
        {tab === 'dps' && (
          <>
            {chk('출금일', dpsDtUse, setDpsDtUse)}
            <SingleDatePicker value={dpsDt} onChange={setDpsDt} />
            <span className="filter-label">출금 형태</span>
            {radio('sua_dps', dpsSt, setDpsSt, [['A', '전체'], ['Y', '확인'], ['H', '보류'], ['N', '미정']])}
            <span style={{ fontSize: 12, color: '#6b7280' }}>저장은 출금 형태 '전체'에서 합니다.</span>
          </>
        )}
        {tab === 'anum' && (
          <>
            {chk('출금일', anumDtUse, setAnumDtUse)}
            <SingleDatePicker value={anumDt} onChange={setAnumDt} />
            <span className="filter-label">구분</span>
            {radio('sua_anum', anumCrg, setAnumCrg, [['A', '전체'], ['O', '온라인'], ['C', '현금']])}
            <span className="filter-label">상태</span>
            {chk('전체', anumAll, setAnumAll)}
            {chk('요청', anumSt.req, (on) => setAnumSt((p) => ({ ...p, req: on })))}
            {chk('진행', anumSt.proc, (on) => setAnumSt((p) => ({ ...p, proc: on })))}
            {chk('완료', anumSt.fin, (on) => setAnumSt((p) => ({ ...p, fin: on })))}
            <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={doSettle}>입금 정산</button>
            <button type="button" className="shop-toggle-btn" style={BTN} onClick={doAnumExcel}>엑셀 다운로드</button>
            <span style={{ fontSize: 12, color: '#6b7280' }}>출금일을 바꾸면 다시 조회하세요.</span>
          </>
        )}
        {tab === 'excel' && (
          <>
            <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={pickExcel}>엑셀 업로드</button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={onExcelFile} />
            <span style={{ fontSize: 12, color: '#6b7280' }}>
              칸 순서 A 번호 · B 매장정보 · C 매장명 · D 이름 · E (빈칸) · F 금액 · G 은행명 · H 계좌번호 · I 예금주 · J 근무일자 · K 지급일 · L 메모 · M 지급형태(온라인/현금) — 2번째 줄부터. 근무일자는 기간 시작일({dates.fromDate})만 됩니다.
            </span>
          </>
        )}
        {tab === 'reg' && <span style={{ fontSize: 12, color: '#6b7280' }}>[신규]는 매장을 고른 뒤 누릅니다. 저장한 일용직은 삭제하지 않고 근무 체크를 끕니다.</span>}
      </div>

      {tab === 'reg' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid menuId={MENU_ID} gridId="dw_1" columns={regCols} data={shownReg} onCellChange={onRegChange} cancelField="_none"
            onRowClick={(r) => setSel(r._uid)} excelName="export" excelMask={REG_EXCEL_MASK}
            onCellSingleClick={(r, _i, col) => {   // PB dw_1 clicked cal_iff_no
              if (col?.key !== 'iff_no' || !r) return;
              if (r._new) { showMsg('내역 저장 후 파일 등록이 가능합니다. \n파일 등록을 하려면 내역을 먼저 저장하세요.', 'warning'); return; }   // PB 문구
              setFtp({ kind: 'SUSER_ARBEIT', tab: 'reg', uid: r._uid, title: `일용직 ${r.sua_nm || r.sua_id}`,
                target: { h_id: r.h_id || filters.h_id, s_id: r.s_id, shop_id: r.shop_id, id: r.sua_id } });
            }}
            showFooter={false} /* 등록 명부 — 더할 숫자 없음(CLAUDE.md §26) */
            emptyMessage={regSearched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          {specs[cur.dw] && res[tab]
            ? <PbGrid spec={specs[cur.dw]} data={res[tab]} filter={gridFilter} edit={gridEdit}
                onRowClick={gridEdit ? (r) => setSelRow(r._uid) : undefined} selected={gridEdit ? (r) => r._uid === selRow : undefined}
                onCellClick={tab === 'anum' ? (r, k) => {   // PB dw_4 clicked cal_iff_no (이체 확인 — 근태 줄 첨부)
                  if (k !== 'cal_iff_no') return;
                  setFtp({ kind: 'SUSER_WORK', tab: 'anum', uid: r._uid, title: `근태 ${r.suser_work_info || ''}`,
                    target: { h_id: r.suser_work_h_id || filters.h_id, s_id: r.suser_work_s_id, shop_id: r.suser_work_shop_id,
                      dt: r.suser_work_suw_dt, id: r.suser_work_suser_id, no: r.suser_work_suw_no } });
                } : undefined} />
            : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
        </div>
      )}

      <LoadingOverlay show={loading} />
      {pick && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.25)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#fff', borderRadius: 8, width: 420, maxHeight: '80%', display: 'flex', flexDirection: 'column', boxShadow: '0 8px 24px rgba(0,0,0,.2)' }}>
            <div style={{ padding: '10px 14px', fontWeight: 700, borderBottom: '1px solid #e5e7eb' }}>일용직 고르기 · {arbDt}</div>
            <div style={{ padding: '8px 14px' }}>
              <ClearableInput value={pick.kw} onChange={(e) => setPick((p) => ({ ...p, kw: e.target.value }))} onClear={() => setPick((p) => ({ ...p, kw: '' }))}
                placeholder="이름 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 200 }} />
            </div>
            <div style={{ flex: 1, minHeight: 120, overflow: 'auto', padding: '0 14px' }}>
              {pick.list.filter((r) => !pick.kw.trim() || String(r.sua_nm || '').includes(pick.kw.trim())).map((r) => (
                <label key={r.sua_id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, padding: '4px 0', borderBottom: '1px solid #f3f4f6' }}>
                  <input type="checkbox" checked={pick.chk.has(r.sua_id)} onChange={(e) => setPick((p) => {
                    const chk = new Set(p.chk); if (e.target.checked) chk.add(r.sua_id); else chk.delete(r.sua_id); return { ...p, chk };
                  })} />
                  <span style={{ width: 90 }}>{r.sua_nm}</span><span style={{ color: '#6b7280' }}>{r.sua_id}</span>
                  <span style={{ color: '#9ca3af', marginLeft: 'auto' }}>{r.sua_bank_nm || ''}</span>
                </label>
              ))}
              {!pick.list.length && <div style={{ padding: 16, color: '#9ca3af', fontSize: 13 }}>근무중인 일용직이 없습니다. [일용직 등록] 탭에서 먼저 등록하세요.</div>}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: '10px 14px', borderTop: '1px solid #e5e7eb' }}>
              <button type="button" className="shop-toggle-btn" style={BTN} onClick={() => setPick(null)}>취소</button>
              <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={addPicked}>추가 ({pick.chk.size}명)</button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <IfFtpDialog show={!!ftp} kind={ftp?.kind} title={ftp?.title || ''} target={ftp?.target || null}
        onClose={(changed, inf) => {   // PB: 다시 조회 → 웹은 그 줄 첨부 표시만 (고치던 내용 보존)
          const f0 = ftp;
          setFtp(null);
          if (!changed || !f0) return;
          const iff = inf?.iff_no || 0;
          if (f0.tab === 'reg') {
            // PB w_if_ftp_cret: 일용직은 파일이 2개 이상이면 근무 'Y', 아니면 'N' (서버가 같이 저장)
            const live = (inf?.files || []).filter(Boolean).length >= 2 ? 'Y' : 'N';
            setReg((p) => p.map((r) => (r._uid === f0.uid ? { ...r, iff_no: iff, live_yn: live, ...(r._orig ? { _orig: { ...r._orig, iff_no: iff, live_yn: live } } : {}) } : r)));
          } else {
            setRes((p) => (p.anum ? { ...p, anum: { ...p.anum, rows: p.anum.rows.map((r) => (r._uid === f0.uid ? { ...r, iff_no: iff } : r)) } } : p));
          }
        }} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SuaCret;
