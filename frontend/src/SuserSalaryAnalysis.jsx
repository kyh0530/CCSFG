/**
 * SuserSalaryAnalysis – 인건비 관리 (근태관리 > 인건비 관리)  [CCSFG 2026-10-27]
 * PB 원본: w_suser_salary_analysis (ccsuser_work.pbl) / 메뉴 m_인건비관리
 * API: backend/suser_work/suser_salary_analysis_router.py (/api/suser-salary-analysis/tab · /except/save) · 양식 배치 /api/pbdw/specs
 *
 * 탭 (PB 순서) — 본사만 필수(PB f_msg 403), 브랜드·매장은 비우면 전체(PB)
 *  - 인건비 분석: 기간(dp_fm~dp_to, 처음 오늘) — 매장별 매출·목표·급여·추가 비용·파견·일용직 인건비
 *  - 일별 급여 내역: 월(dp_1) — 직원별 1일~말일 일급
 *  - 파견 내역: 월(dp_3) + 이동 매장 이름 거르기(PB sle_3, 이름이 같은 것만)
 *  - 인건비 제외 직원(1단계 저장): 본사 공통 — [신규] 줄 추가 · 사번·이름·사용·메모 입력 → [저장] · 줄 고르고 [삭제](확인 후 바로 지움, PB ue_save('D'))
 *    사용 칸 더블클릭 = 그 줄부터 끝까지 같은 값(PB doubleclicked, 확인 후)
 *  - 인건비 등록(2단계 2026-10-27): 월(dp_5) — 책정급여·비고 고치기(상태 'M'), 비고 더블클릭 = 그 줄부터 끝까지 같은 비고,
 *    [엑셀등록] = A 사번 · B 책정급여(2행부터) → 사번 확인(/salary/excel-check) → 다시 조회한 표에 채움(있으면 고침 'M', 없으면 새 줄 'N',
 *    비고 'excel 입력') → PB 처럼 바뀐 줄만 보임 → [저장]. 사번·이름 거르기(PB sle_1·sle_2, 같은 값만). 신규·삭제 없음(PB 603)
 *  - 추가 비용 내역(2026-12-17 신화푸드 회신): 월(dp_4) — 매장별 금액 4칸(이름 = COMMON 'EXTRA_SALARY') 고치기,
 *    [엑셀등록] A 매장ID · B~E 금액(2행부터) → 매장 ID 확인 → 다시 조회한 표에 채움 → [저장]. [삭제] = 화면에 보이는 자료 전부(PB)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import DateRangePicker from './DateRangePicker';
import MonthPicker from './MonthPicker';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { pbTermPresets, todayStr } from './pbTerm';
import * as XLSX from 'xlsx';

const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);
const TABS = [
  { k: 'main', label: '인건비 분석', dw: 'd_suser_salary_main' },
  { k: 'day', label: '일별 급여 내역', dw: 'd_suser_salary_day_rtv' },
  { k: 'move', label: '파견 내역', dw: 'd_suw_move_rtv' },
  { k: 'extra', label: '추가 비용 내역', dw: 'd_ifd_extra_salary_cret' },
  { k: 'salary', label: '인건비 등록', dw: 'd_suser_salary_cret' },
  { k: 'except', label: '인건비 제외 직원', dw: 'd_common_suser_except_cret' },
];
// 칸 한도 = COMMON 컬럼 varchar 바이트 (sys.columns: CMN_ID 20 · CMN_NM 50 · MEMO 200)
const EXCEPT_EDIT_COLS = { cmn_id: { maxBytes: 20 }, cmn_nm: { maxBytes: 50 }, live_yn: { check: true }, memo: { maxBytes: 200 } };
const SALARY_EDIT_COLS = { sus_stt_amt: { num: true }, info: { maxBytes: 200 } };   // SUSER_SALARY.INFO varchar(200)
const EXTRA_AMT = ['ifd_amt1', 'ifd_amt2', 'ifd_amt3', 'ifd_amt4'];
const EXTRA_EDIT_COLS = Object.fromEntries(EXTRA_AMT.map((k) => [k, { num: true }]));
const BTN = { width: 'auto', flex: 'none', padding: '0 12px', height: 26 };
const toNum = (v) => { const n = Number(String(v ?? '').replace(/,/g, '').trim()); return String(v ?? '').trim() === '' ? 0 : (Number.isFinite(n) ? n : v); };
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });
const SAL_HELP = '책정급여는 인건비 분석·일별 급여 내역·파견 내역 계산에 쓰입니다(ERP 수신 금액은 참고용).\n'
  + 'ERP 급여가 맞지 않으면 엑셀로 새 급여를 넣을 수 있습니다. 엑셀로 넣으면 비고에 \'excel 입력\'이 생기고, 비고에 글이 있으면 ERP 급여 수신 때 바뀌지 않습니다.\n'
  + '인건비 제외 직원에 등록된 직원은 ERP 급여를 받지 않습니다. 비고 칸을 두 번 누르면 그 줄부터 끝까지 같은 비고가 됩니다.';   // PB pb_5 도움말 요약

const SuserSalaryAnalysis = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [tab, setTab] = useState('main');
  const [dates, setDates] = useState(() => ({ fromDate: todayStr(), toDate: todayStr() }));   // dp_fm · dp_to
  const [ym, setYm] = useState(() => todayStr().slice(0, 7));                                   // dp_1 · dp_3
  const [moveShop, setMoveShop] = useState('');                                                 // sle_3 이동 매장 검색
  const [salId, setSalId] = useState('');                                                       // sle_1 사번 검색
  const [salNm, setSalNm] = useState('');                                                       // sle_2 이름 검색
  const [salChanged, setSalChanged] = useState(false);                                          // 엑셀 뒤 PB filter "flag in ('M','N','F')"
  const fileRef = useRef(null);
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [dels, setDels] = useState([]);
  const [selRow, setSelRow] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: TABS.map((t) => t.dw).join(',') })
      .then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const loadTab = async (t) => {
    const p = { tab: t, h_id: filters.h_id, s_id: filters.s_id || '', b_id: filters.b_id || 'ALL', shop_id: filters.shop_id || 'ALL' };
    if (t === 'main') Object.assign(p, { fm_dt: dates.fromDate, to_dt: dates.toDate });
    if (t === 'day' || t === 'move' || t === 'extra' || t === 'salary') p.ym = ym;
    const d = await apiFetch('/api/suser-salary-analysis/tab', p);
    if (!d) return null;
    return { ...d, rows: (d.rows || []).map((r) => ({ ...r, _orig_id: r.cmn_id, _uid: ++uidRef.current })) };
  };
  const dirty = (t = 'except') => (res[t]?.rows || []).filter((r) => r._dirty || r._new);

  const runSearch = async () => {
    setLoading(true);
    try {
      const d = await loadTab(tab);
      if (d) {
        setRes((r) => ({ ...r, [tab]: d })); setSelRow(null);
        if (tab === 'except') setDels([]);
        if (tab === 'salary') setSalChanged(false);
        if (!d.rows.length) showMsg('조회된 자료가 없습니다.', 'info');
      }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  const doSearch = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }      // PB f_msg(403)
    if (tab === 'main' && dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    if (['except', 'salary', 'extra'].includes(tab) && dirty(tab).length) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 줄이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?',
        onOk: () => { closeConfirm(); runSearch(); } });
      return;
    }
    runSearch();
  };

  /* ── 인건비 제외 직원 (PB tabpage_6) ── */
  const setExRows = (fn) => setRes((p) => (p.except ? { ...p, except: { ...p.except, rows: fn(p.except.rows) } } : p));
  const onExEdit = useCallback((row, key, v) => {
    setExRows((rows) => rows.map((r) => (r._uid === row._uid ? { ...r, [key]: v, _dirty: true } : r)));
  }, []);
  const onExDbl = useCallback((row, key) => {   // PB doubleclicked live_yn — 고른 줄부터 끝까지 같은 값
    if (key !== 'live_yn') return;
    setConfirmDlg({ show: true, message: '선택 라인 부터 체크를 바꾸시겠습니까?', onOk: () => {
      setConfirmDlg((p) => ({ ...p, show: false }));
      setExRows((rows) => { const i = rows.findIndex((r) => r._uid === row._uid); const v = rows[i]?.live_yn;
        return rows.map((r, j) => (j > i && r.live_yn !== v ? { ...r, live_yn: v, _dirty: true } : r)); });
    } });
  }, []);
  const exEdit = useMemo(() => ({ onChange: onExEdit, onDblClick: onExDbl, cols: EXCEPT_EDIT_COLS }), [onExEdit, onExDbl]);
  const doNew = () => {   // PB ue_new
    if (!res.except) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = { h_id: filters.h_id, s_id: 'ALL', shop_id: 'ALL', cmnm_id: 'SALARY_EXCEPT_SUSER', cmnp_id: '1', cmn_value1: 'Y',
      sys_yn: 'Y', live_yn: 'Y', cmn_id: '', cmn_nm: '', memo: '', _new: true, _uid: ++uidRef.current };
    setExRows((rows) => [...rows, n]); setSelRow(n._uid);
  };
  const postSave = async (rows, deletes) => {
    const d = await apiFetchRaw('/api/suser-salary-analysis/except/save', null,
      { method: 'POST', body: JSON.stringify({ h_id: res.except.args?.h_id || filters.h_id, rows, deletes }) });
    const again = await loadTab('except');
    if (again) { setRes((p) => ({ ...p, except: again })); setDels([]); setSelRow(null); }
    return d;
  };
  const doSave = () => {
    if (!res.except) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const rows = res.except.rows;
    const ch = dirty();
    if (!ch.length && !dels.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    const blank = ch.find((r) => !String(r.cmn_id || '').trim());
    if (blank) { showMsg(`${rows.indexOf(blank) + 1}Line 에 사번을 입력하세요.`, 'warning'); return; }
    setConfirmDlg({ show: true, message: `${ch.length + dels.length}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        const body = ch.map((r) => ({ _line: rows.indexOf(r) + 1, _new: !!r._new, cmn_id: r.cmn_id, orig_cmn_id: r._orig_id,
          cmn_nm: r.cmn_nm ?? null, live_yn: r.live_yn ?? 'Y', memo: r.memo ?? null }));
        const d = await postSave(body, dels);
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0}건 · 수정 ${d?.updated ?? 0}건 · 삭제 ${d?.deleted ?? 0}건)`, 'success');   // PB f_msg(205)
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };
  const doDelete = () => {   // PB ue_delete → f_msg(104) 확인 → ue_save('D')
    const row = (res.except?.rows || []).find((r) => r._uid === selRow);
    if (!row) { showMsg('삭제할 줄을 고르세요.', 'warning'); return; }
    setConfirmDlg({ show: true, type: 'error', message: `${row.cmn_nm || row.cmn_id || '선택한 줄'} 을(를) 삭제하시겠습니까?`, onOk: async () => {
      closeConfirm();
      if (row._new) { setExRows((rows) => rows.filter((r) => r._uid !== row._uid)); setSelRow(null); return; }
      if (dirty().length) {   // 고친 줄이 있으면 화면에서만 지우고 [저장] 때 함께
        setExRows((rows) => rows.filter((r) => r._uid !== row._uid)); setDels((p) => [...p, row._orig_id]); setSelRow(null);
        showMsg('줄을 지웠습니다. [저장]을 누르면 고친 내용과 함께 반영됩니다.', 'info');
        return;
      }
      setLoading(true);
      try { await postSave([], [row._orig_id]); showMsg('삭제했습니다.', 'success'); }
      catch (e) { showMsg('삭제 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };

  /* ── 인건비 등록 (PB tabpage_5) ── */
  const setSalRows = (fn) => setRes((p) => (p.salary ? { ...p, salary: { ...p.salary, rows: fn(p.salary.rows) } } : p));
  const onSalEdit = useCallback((row, key, v) => {   // PB editchanged — flag 'M'
    const nv = key === 'sus_stt_amt' ? toNum(v) : v;
    setSalRows((rows) => rows.map((r) => (r._uid === row._uid ? { ...r, [key]: nv, flag: r._new ? r.flag : 'M', _dirty: true } : r)));
  }, []);
  const onSalDbl = useCallback((row, key) => {   // PB doubleclicked info — 고른 줄부터 끝까지 같은 비고
    if (key !== 'info') return;
    setConfirmDlg({ show: true, message: `선택 라인 부터 마지막 라인까지의 비고 내용을 '${row.info ?? ''}' (으)로 바꾸시겠습니까?`, onOk: () => {
      setConfirmDlg((p) => ({ ...p, show: false }));
      setSalRows((rows) => { const i = rows.findIndex((r) => r._uid === row._uid); const v = rows[i]?.info ?? '';
        return rows.map((r, j) => (j > i && (r.info ?? '') !== v ? { ...r, info: v, flag: r._new ? r.flag : 'M', _dirty: true } : r)); });
    } });
  }, []);
  const salEdit = useMemo(() => ({ onChange: onSalEdit, onDblClick: onSalDbl, cols: SALARY_EDIT_COLS }), [onSalEdit, onSalDbl]);
  const salFilter = useMemo(() => {   // PB dw_5.ue_filter — 사번·이름이 같은 것만 + 엑셀 뒤 바뀐 줄만
    const id = salId.trim().toUpperCase(); const nm = salNm.trim().toUpperCase();
    if (!id && !nm && !salChanged) return undefined;
    return (r) => (!id || String(r.suser_id || '').trim().toUpperCase() === id) && (!nm || String(r.suser_nm || '').trim().toUpperCase() === nm)
      && (!salChanged || ['M', 'N', 'F'].includes(r.flag));
  }, [salId, salNm, salChanged]);

  const pickExcel = () => {   // PB pb_2 엑셀등록
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    setConfirmDlg({ show: true, message: `${ym} 월의 자료를 등록을 하시겠습니까?\n(엑셀 A열 사번 · B열 책정급여, 2행부터)`,
      onOk: () => { closeConfirm(); fileRef.current?.click(); } });
  };
  const onExcelFile = (e) => {   // PB dw_5_excel.ue_excel
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const rd = new FileReader();
    rd.onload = async (ev) => {
      let lines;
      try {
        const wb = XLSX.read(ev.target.result, { type: 'array' });
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true });
        lines = aoa.slice(1).map((a, i) => ({ line: i + 2, id: String(a[0] ?? '').trim(), amt: toNum(a[1]) }))
          .filter((x) => x.id || String(x.amt) !== '0');
      } catch (er) { showMsg('엑셀 파일을 읽지 못했습니다: ' + (er?.message || er), 'error'); return; }
      if (!lines.length) { showMsg('엑셀 자료가 없습니다.', 'warning'); return; }
      const blank = lines.find((x) => !x.id);
      if (blank) { showMsg(`파일의 ${blank.line} 라인의 사번을 입력하시기 바랍니다. 사번은 필수값 입니다.`, 'warning'); return; }   // PB 문구
      const bad = lines.find((x) => typeof x.amt !== 'number');
      if (bad) { showMsg(`파일의 ${bad.line} 라인의 책정급여가 숫자가 아닙니다.`, 'warning'); return; }
      setLoading(true);
      try {
        const ck = await post('/api/suser-salary-analysis/salary/excel-check', { h_id: filters.h_id, ids: lines.map((x) => x.id) });
        const names = ck?.names || {};
        const wrong = lines.find((x) => !(x.id in names));
        if (wrong) { showMsg(`파일의 ${wrong.line} 라인의 사번이 잘못 되었습니다.\n확인 하시기 바랍니다.(${wrong.id})`, 'warning'); return; }   // PB 문구
        const base = await loadTab('salary');   // PB: 다시 조회한 뒤 채움
        if (!base) return;
        const rows = [...base.rows];
        lines.forEach((x) => {
          const i = rows.findIndex((r) => String(r.suser_id || '').trim() === x.id);
          if (i >= 0) {
            rows[i] = { ...rows[i], sus_stt_amt: x.amt, info: 'excel 입력', flag: rows[i]._new ? 'N' : 'M', _dirty: true, _excel: true };
          } else {
            rows.push({ suser_id: x.id, suser_nm: names[x.id], sus_dt: base.args?.fm_dt, sus_no: 100, sus_stt_amt: x.amt, info: 'excel 입력',
              flag: 'N', live_yn: 'Y', _new: true, _excel: true, _uid: ++uidRef.current });
          }
        });
        setRes((p) => ({ ...p, salary: { ...base, rows } })); setSalChanged(true); setSelRow(null);
        showMsg(`엑셀 ${lines.length}줄을 표에 채웠습니다. 확인하고 [저장]을 누르세요.`, 'info');
      } catch (er) { showMsg('엑셀 확인 오류: ' + (er?.message || er), 'error'); } finally { setLoading(false); }
    };
    rd.readAsArrayBuffer(f);
  };
  const saveSalary = () => {
    if (!res.salary) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const all = res.salary.rows;
    const ch = dirty('salary');
    if (!ch.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    const ymSaved = String(res.salary.args?.fm_dt || '').slice(0, 7);
    setConfirmDlg({ show: true, message: `${ch.length}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        // 줄 번호 = 표에 보이는 순서 (PB sort: 이름 · 사번)
        const order = [...all].sort((a, b) => String(a.suser_nm ?? '').localeCompare(String(b.suser_nm ?? ''))
          || String(a.suser_id ?? '').localeCompare(String(b.suser_id ?? '')));
        const rows = ch.map((r) => ({ _line: order.indexOf(r) + 1, _new: !!r._new, excel: !!r._excel, suser_id: r.suser_id,
          sus_stt_amt: r.sus_stt_amt, info: r.info ?? null }));
        const d = await post('/api/suser-salary-analysis/salary/save', { h_id: res.salary.args?.h_id || filters.h_id, ym: ymSaved, rows });
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0}건 · 수정 ${d?.updated ?? 0}건)`, 'success');   // PB f_msg(205)
        const again = await loadTab('salary');
        if (again) { setRes((p) => ({ ...p, salary: again })); setSalChanged(false); }
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };

  /* ── 추가 비용 내역 (PB tabpage_4) ── */
  const extraFileRef = useRef(null);
  const setExtraRows = (fn) => setRes((p) => (p.extra ? { ...p, extra: { ...p.extra, rows: fn(p.extra.rows) } } : p));
  const onExtraEdit = useCallback((row, key, v) => {
    setExtraRows((rows) => rows.map((r) => (r._uid === row._uid ? { ...r, [key]: toNum(v), _dirty: true } : r)));
  }, []);
  const extraEdit = useMemo(() => ({ onChange: onExtraEdit, cols: EXTRA_EDIT_COLS }), [onExtraEdit]);
  const extraLabels = res.extra?.labels;
  const extraSpec = useMemo(() => {   // PB modify("ifd_amtN_t.text='…'")
    const s = specs.d_ifd_extra_salary_cret;
    if (!s || !extraLabels) return s;
    return { ...s, objects: s.objects.map((o) => { const m = /^ifd_amt([1-4])_t$/.exec(o.name || ''); const nm = m && extraLabels[m[1] - 1]; return nm ? { ...o, text: nm } : o; }) };
  }, [specs, extraLabels]);
  const saveSheet = (aoa, name) => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Sheet1');
    XLSX.writeFile(wb, name);
  };
  const extraForm = async () => {   // PB pb_3 엑셀형식 다운로드
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    let lb = extraLabels;
    try { if (!lb) lb = (await apiFetchRaw('/api/suser-salary-analysis/tab', { tab: 'extra', h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', ym }))?.labels; }
    catch (e) { showMsg('양식 오류: ' + (e?.message || e), 'error'); return; }
    saveSheet([['매장ID', ...EXTRA_AMT.map((k, i) => lb?.[i] || k)]], '추가비용내역_양식.xlsx');
  };
  const loadExtraShops = () => apiFetchRaw('/api/suser-salary-analysis/extra/shops', { h_id: filters.h_id });
  const extraShopList = async () => {   // PB pb_1 매장 ID 다운로드
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    try { const d = await loadExtraShops(); saveSheet([['ID', 'name'], ...(d || []).map((x) => [x.shop_id, x.shop_nm])], '매장ID.xlsx'); }
    catch (e) { showMsg('매장 목록 오류: ' + (e?.message || e), 'error'); }
  };
  const pickExtraExcel = () => {   // PB pb_4 엑셀등록
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setConfirmDlg({ show: true, message: `${ym} 월의 자료를 등록을 하시겠습니까?\n(엑셀 A열 매장ID · B~E열 금액, 2행부터)`,
      onOk: () => { closeConfirm(); extraFileRef.current?.click(); } });
  };
  const onExtraFile = (e) => {   // PB dw_4_excel.ue_excel
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const rd = new FileReader();
    rd.onload = async (ev) => {
      let lines;
      try {
        const wb = XLSX.read(ev.target.result, { type: 'array' });
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true });
        lines = aoa.slice(1).map((a, i) => ({ line: i + 2, id: String(a[0] ?? '').trim(), amts: [1, 2, 3, 4].map((n) => toNum(a[n])) }))
          .filter((x) => x.id || x.amts.some((v) => v !== 0));
      } catch (er) { showMsg('엑셀 파일을 읽지 못했습니다: ' + (er?.message || er), 'error'); return; }
      if (!lines.length) { showMsg('엑셀 자료가 없습니다.', 'warning'); return; }
      const blank = lines.find((x) => !x.id);
      if (blank) { showMsg(`${blank.line}라인의 매장 ID를 입력하시기 바랍니다. 매장 ID는 필수값 입니다.`, 'warning'); return; }   // PB 문구
      const bad = lines.find((x) => x.amts.some((v) => typeof v !== 'number'));
      if (bad) { showMsg(`${bad.line}라인의 금액이 숫자가 아닙니다.`, 'warning'); return; }
      setLoading(true);
      try {
        const shops = new Map(((await loadExtraShops()) || []).map((x) => [x.shop_id, x]));
        const wrong = lines.find((x) => !shops.has(x.id));
        if (wrong) { showMsg(`${wrong.line} 라인의 매장 ID가 잘못 되었습니다.\n확인 하시기 바랍니다.(${wrong.id})`, 'warning'); return; }   // PB 문구
        const base = await loadTab('extra');   // PB: 다시 조회한 뒤 채움
        if (!base) return;
        const rows = [...base.rows];
        lines.forEach((x) => {
          const amt = Object.fromEntries(EXTRA_AMT.map((k, n) => [k, x.amts[n]]));
          const i = rows.findIndex((r) => String(r.shop_id || '').trim() === x.id);
          if (i >= 0) rows[i] = { ...rows[i], ...amt, _dirty: true };
          else rows.push({ h_id: filters.h_id, s_id: shops.get(x.id).s_id, shop_id: x.id, shop_shop_nm: shops.get(x.id).shop_nm, ifd_dt: `${ym}-01T00:00:00`, ...amt, _new: true, _uid: ++uidRef.current });
        });
        setRes((p) => ({ ...p, extra: { ...base, rows } }));
        showMsg(`엑셀 ${lines.length}줄을 표에 채웠습니다. 확인하고 [저장]을 누르세요.`, 'info');
      } catch (er) { showMsg('엑셀 확인 오류: ' + (er?.message || er), 'error'); } finally { setLoading(false); }
    };
    rd.readAsArrayBuffer(f);
  };
  const postExtra = async (rows, deletes, okMsg) => {
    setLoading(true);
    try {
      const d = await post('/api/suser-salary-analysis/extra/save', { h_id: res.extra.args?.h_id || filters.h_id, ym: String(res.extra.args?.fm_dt || ym).slice(0, 7), rows, deletes });
      showMsg(okMsg(d), 'success');
      const again = await loadTab('extra');
      if (again) setRes((p) => ({ ...p, extra: again }));
    } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  const saveExtra = () => {
    if (!res.extra) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const all = res.extra.rows;
    const ch = dirty('extra');
    if (!ch.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({ show: true, message: `${ch.length}건을 저장하시겠습니까?`, onOk: () => {
      closeConfirm();
      postExtra(ch.map((r) => ({ _line: all.indexOf(r) + 1, s_id: r.s_id, shop_id: r.shop_id, ...Object.fromEntries(EXTRA_AMT.map((k) => [k, r[k] ?? 0])) })), [],
        (d) => `저장했습니다. (추가 ${d?.inserted ?? 0}건 · 수정 ${d?.updated ?? 0}건)`);
    } });
  };
  const deleteExtra = () => {   // PB ue_delete — 화면 자료 전부
    const rows = res.extra?.rows || [];
    if (!rows.length) { showMsg('삭제할 자료가 없습니다.', 'warning'); return; }   // PB 문구
    setConfirmDlg({ show: true, type: 'error', message: `화면에 표시된 자료 ${rows.length}건을 전부 삭제하시겠습니까?`, onOk: () => {
      closeConfirm();
      const saved = rows.filter((r) => !r._new);
      if (!saved.length) { setExtraRows(() => []); return; }
      postExtra([], saved.map((r) => ({ s_id: r.s_id, shop_id: r.shop_id })), (d) => `삭제했습니다. (${d?.deleted ?? 0}건)`);
    } });
  };

  const moveFilter = useMemo(() => {   // PB dw_3.ue_filter — 이동 매장 이름이 같은 것만
    const k = moveShop.trim().toUpperCase();
    return k ? (r) => String(r.move_shop_nm || '').trim().toUpperCase() === k : undefined;
  }, [moveShop]);

  const cur = TABS.find((t) => t.k === tab);
  const isEx = tab === 'except';
  const isSal = tab === 'salary';
  const isExtra = tab === 'extra';
  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid #e5e7eb' };
  const hint = { fontSize: 12, color: '#6b7280' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: isEx, search: true, delete: isEx || isExtra, save: isEx || isSal || isExtra, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'save' ? (isSal ? saveSalary() : isExtra ? saveExtra() : doSave()) : b === 'new' ? doNew()
            : b === 'delete' ? (isExtra ? deleteExtra() : doDelete()) : b === 'close' ? onClose?.() : null)}>
          {tab === 'main' && <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />}
          {(tab === 'day' || tab === 'move' || isSal || isExtra) && <MonthPicker value={ym} onChange={setYm} label="월" />}
        </PageToolbar>
      </div>

      <div className="tab-header">
        {TABS.map((t) => (
          <button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => { setTab(t.k); setSelRow(null); }}>{t.label}</button>
        ))}
      </div>

      <div style={box}>
        {tab === 'main' && <span style={hint}>매장별 매출과 인건비(급여·추가 비용·파견·일용직)를 봅니다. 급여는 그달 책정 급여를 일수로 나눠 근무일만큼 계산합니다.</span>}
        {tab === 'day' && <span style={hint}>직원별로 날짜마다 계산된 하루 급여입니다.</span>}
        {tab === 'move' && (
          <>
            <span className="filter-label">이동 매장</span>
            <ClearableInput value={moveShop} onChange={(e) => setMoveShop(e.target.value)} onClear={() => setMoveShop('')}
              placeholder="이동 매장 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 140 }} />
            <span style={hint}>매장 이름을 정확히 넣으면 그 매장으로 간 파견만 봅니다.</span>
          </>
        )}
        {isSal && (
          <>
            <ClearableInput value={salId} onChange={(e) => setSalId(e.target.value)} onClear={() => setSalId('')}
              placeholder="사번 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 110 }} />
            <ClearableInput value={salNm} onChange={(e) => setSalNm(e.target.value)} onClear={() => setSalNm('')}
              placeholder="이름 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 110 }} />
            {salChanged && (
              <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                <input type="checkbox" checked={salChanged} onChange={() => setSalChanged(false)} />바뀐 줄만
              </label>
            )}
            <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={pickExcel}>엑셀등록</button>
            <button type="button" className="shop-toggle-btn" style={BTN} onClick={() => showMsg(SAL_HELP, 'info')}>도움말</button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={onExcelFile} />
            <span style={hint}>엑셀 순서: A열 사번 · B열 책정급여 (2행부터). 책정급여·비고를 고치고 [저장]합니다.</span>
          </>
        )}
        {isExtra && (
          <>
            <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={pickExtraExcel}>엑셀등록</button>
            <button type="button" className="shop-toggle-btn" style={BTN} onClick={extraForm}>엑셀형식 다운로드</button>
            <button type="button" className="shop-toggle-btn" style={BTN} onClick={extraShopList}>매장 ID 다운로드</button>
            <input ref={extraFileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={onExtraFile} />
            <span style={hint}>매장마다 그 달에 더 든 비용입니다. 금액을 고치거나 엑셀로 넣고 [저장]합니다. [삭제]는 화면에 보이는 자료를 모두 지웁니다.</span>
          </>
        )}
        {isEx && <span style={hint}>인건비 분석에서 뺄 직원입니다(본사 공통). [신규]로 줄을 더하고 사번·이름을 넣은 뒤 [저장]합니다. 사용 칸을 두 번 누르면 그 줄부터 끝까지 같은 값이 됩니다.</span>}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {specs[cur.dw] && res[tab]
          ? <PbGrid spec={isExtra ? extraSpec : specs[cur.dw]} data={res[tab]} filter={tab === 'move' ? moveFilter : isSal ? salFilter : undefined}
              edit={isEx ? exEdit : isSal ? salEdit : isExtra ? extraEdit : undefined}
              onRowClick={isEx || isSal ? (r) => setSelRow(r._uid) : undefined} selected={isEx || isSal ? (r) => r._uid === selRow : undefined} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SuserSalaryAnalysis;
