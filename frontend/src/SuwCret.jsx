/**
 * SuwCret – 근태 일정 등록 (근태관리 > 근태 일정 등록)  [CCSFG 2026-10-26]
 * PB 원본: w_suw_cret (ccsuser_work.pbl) / 메뉴 m_suw_cret
 * API: backend/suser_work/suw_cret_router.py (/api/suw-cret/tab · /day/save · /month/save·memo·make·delete · /receive · /erp) · 양식 배치 /api/pbdw/specs
 *
 * 탭 (PB 순서): 일자별 근태 등록 · 월별 근태 등록 · 직원별 근태횟수 · 계정유형별 근태횟수 — 본사·브랜드 필수(PB)
 *  - 일자별(1단계 저장): 일자(dp_2, 처음 어제)·매장 필수. 양식은 본사 ERP 연동(erp_if_yn)이면 d_suw_day_cret, 아니면 d_suw_day_cret_new
 *    입력 칸 = 근태 코드·지각·이동 매장 (+ _new 양식이고 근태 관리자면 출근·퇴근 시각 — PB selectionchanged)
 *    [저장]은 PB 처럼 보이는 줄 전부(거른 뒤). 근태 코드가 비어 있던 줄은 조회 때 '미등록' 코드가 채워져 저장 대상이 된다(PB)
 *    거르기: 전체·근무자·비근무 + 계정 분류
 *  - 월별(dp_1 월, 2단계 2026-10-27): PB 표 그대로 + 이름 검색. PB rb_5/rb_4 처럼 '근태코드 등록'(코드를 고르고 날짜 칸을 누르면 찍힘,
 *    같은 코드를 다시 누르면 지움 → [저장], 근태 관리자만) · '메모 등록'(칸을 누르면 그날 메모 창 → 바로 저장, PB 그대로 권한 검사 없음)
 *    [신규] = 월간 근무표 생성(매장 필수) · [삭제] = 고른 직원의 그 달 근무표(출근 기록이 있으면 막음)
 *  - 직원별 근태횟수: 기간(처음 지난달) — PB 교차표를 펼친 표(DataGrid)
 *  - 계정유형별 근태횟수: 월(dp_4)
 *  - 일자별 [근태 자료 수신](관리자·대리점·본사) · [ERP 전송](+근태 관리자) — PB 처럼 ERP 연동 본사(erp_if_yn)일 때만 보임, 신화 본사 SP
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import DateRangePicker, { SingleDatePicker } from './DateRangePicker';
import MonthPicker from './MonthPicker';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import DataGrid from './DataGrid';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { pbTermPresets, todayStr, ymd, relDate } from './pbTerm';
import { isCcUser } from './ccUser';
import { limitBytes, ByteHint } from './inputLimit';

const MENU_ID = 'm_suw_cret';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);   // PB tabpage_3 ddlb_term
const TABS = [
  { k: 'day', label: '일자별 근태 등록' },
  { k: 'month', label: '월별 근태 등록', dw: 'd_suw_cret' },
  { k: 'cnt', label: '직원별 근태횟수' },
  { k: 'style', label: '계정유형별 근태횟수', dw: 'd_suw_style_rtv' },
];
const DAY_DWS = ['d_suw_day_cret', 'd_suw_day_cret_new'];
const BTN = { width: 'auto', flex: 'none', padding: '0 12px', height: 26 };
const LTE = [{ value: 'N', label: '' }, { value: 'Y', label: '지각' }];   // SRD values '\tN/지각\tY'
const dd2 = (k) => String(k).slice(-2);                   // 'suws_dt_05' → '05'
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });
const MEMO_MAX = 200;                                      // SUSER_WORK.MEMO varchar(200) (sys.columns)

const SuwCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const suwAdmin = isCcUser(user) || String(user?.suw_admin_yn || 'N').toUpperCase() === 'Y';
  const aph = isCcUser(user) || ['A', 'P', 'H'].includes(user?.ccu_st);   // PB: 관리자 A·대리점 P·본사 H
  const [monMode, setMonMode] = useState('C');      // rb_5 근태코드 등록 C · rb_4 메모 등록 M
  const [monCode, setMonCode] = useState('');       // dw_2_ts 근태 코드
  const [memoDlg, setMemoDlg] = useState(null);     // { row, dd, text }
  const [tab, setTab] = useState('day');
  const [day, setDay] = useState(() => ymd(relDate(new Date(), -1)));          // dp_2 (어제)
  const [ym, setYm] = useState(() => todayStr().slice(0, 7));                    // dp_1 · dp_4
  const [dates, setDates] = useState(() => PRESETS[4].calc());                    // em_fm3·em_to3 (지난달)
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  // 거르기
  const [dayWork, setDayWork] = useState('A');     // rb_1 전체 · rb_2 근무자 · rb_3 비근무
  const [dayMinor, setDayMinor] = useState('');    // dw_susermr_ts 계정 분류
  const [monNm, setMonNm] = useState('');          // sle_nm_2 이름 검색
  const [selRow, setSelRow] = useState(null);
  const uidRef = useRef(0);

  useEffect(() => {
    const dws = [...DAY_DWS, ...TABS.filter((t) => t.dw).map((t) => t.dw)].join(',');
    apiFetchRaw('/api/pbdw/specs', { dws }).then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  const base = () => ({ h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' });
  const loadTab = async (t) => {
    const p = { ...base(), tab: t };
    if (t === 'day') p.day = day;
    else if (t === 'cnt') Object.assign(p, { fm_dt: dates.fromDate, to_dt: dates.toDate });
    else p.fm_dt = ym;
    const d = await apiFetch('/api/suw-cret/tab', p);
    if (!d) return null;
    return d.rows ? { ...d, rows: d.rows.map((r) => ({ ...r, _orig: t === 'month' ? r : undefined, _uid: ++uidRef.current })) } : d;
  };
  const dirtyN = () => (tab === 'day' ? (res.day?.rows || []).filter((r) => r._dirty || r._auto).length
    : tab === 'month' ? (res.month?.rows || []).filter((r) => r._dirty).length : 0);

  const runSearch = async () => {
    setLoading(true);
    try {
      const d = await loadTab(tab);
      if (d) { setRes((r) => ({ ...r, [tab]: d })); setSelRow(null); if (!d.rows?.length) showMsg('조회된 자료가 없습니다.', 'info'); }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  const doSearch = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }      // PB f_msg(403)
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }    // PB f_msg(402)
    if (tab === 'day' && (!filters.shop_id || filters.shop_id === 'ALL')) { showMsg('매장을 선택하세요.', 'warning'); return; }   // PB f_msg(401)
    if (tab === 'cnt' && dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    if ((res[tab]?.rows || []).some((r) => r._dirty) && (tab === 'day' || tab === 'month')) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 줄이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?',
        onOk: () => { closeConfirm(); runSearch(); } });
      return;
    }
    runSearch();
  };

  /* ── 일자별: 입력 (PB itemchanged — 근태 코드를 바꾸면 색도 바꿈) ── */
  const codes = res.day?.codes || [];
  const onDayEdit = useCallback((row, key, v) => {
    setRes((p) => {
      const cur0 = p.day;
      if (!cur0) return p;
      return { ...p, day: { ...cur0, rows: cur0.rows.map((r) => {
        if (r._uid !== row._uid) return r;
        const n = { ...r, [key]: v, _dirty: true };
        if (key === 'suws_id') {
          const c = (cur0.codes || []).find((x) => x.suws_id === v);
          n.suws_dp_color = c?.suws_dp_color ?? -1; n.suws_dp_color_text = c?.suws_dp_color_text ?? 0;
        }
        if (key === 'suw_fm_tm' || key === 'suw_to_tm') n[key] = v ? `${day}T${v}:00` : null;
        return n;
      }) } };
    });
  }, [day]);
  const dayEdit = useMemo(() => {
    const d = res.day;
    if (!d) return undefined;
    const cols = {
      suws_id: { options: codes.map((c) => ({ value: c.suws_id, label: c.suws_nm })) },
      suw_lte_yn: { options: LTE },
      suw_shop_id: { options: d.shops || [] },
    };
    if (d.erp_if_yn !== 'Y' && suwAdmin) { cols.suw_fm_tm = { time: true }; cols.suw_to_tm = { time: true }; }   // PB: 근태 관리자만 시각 수정
    return { onChange: onDayEdit, cols };
  }, [res.day, codes, suwAdmin, onDayEdit]);
  const dayFilter = useMemo(() => {
    if (dayWork === 'A' && !dayMinor) return undefined;
    return (r) => (!dayMinor || r.susermr_emp_id === dayMinor)
      && (dayWork === 'A' || (dayWork === 'W' ? !!r.suw_fm_tm : !r.suw_fm_tm));
  }, [dayWork, dayMinor]);
  const monFilter = useMemo(() => (monNm.trim() ? (r) => String(r.su_suser_nm ?? '').toUpperCase() === monNm.trim().toUpperCase() : undefined), [monNm]);

  /* ── 월별: 칸 누르기 (PB dw_2.clicked) ── */
  const onMonthCell = useCallback((row, key) => {
    if (!/^suws_dt_\d\d$/.test(key)) return;
    const dd = dd2(key);
    if (Number(dd) > Number(row.max_day || 31)) return;
    if (monMode === 'M') { setMemoDlg({ row, dd, text: row[`memo${dd}`] || '' }); return; }
    if (!monCode) { showMsg('일정을 선택 하세요.', 'warning'); return; }       // PB 문구
    setRes((p) => {
      const m = p.month;
      if (!m) return p;
      const c = (m.codes || []).find((x) => x.suws_id === monCode);
      return { ...p, month: { ...m, rows: m.rows.map((r) => {
        if (r._uid !== row._uid) return r;
        const off = r[key] === monCode;                                          // 같은 코드면 지움(PB)
        return { ...r, [key]: off ? '' : monCode, _dirty: true,
          [`suws_dp_color${dd}`]: off ? -1 : (c?.suws_dp_color ?? -1), [`suws_dp_color_text${dd}`]: off ? -1 : (c?.suws_dp_color_text ?? 0) };
      }) } };
    });
  }, [monMode, monCode]);
  const saveMemo = async () => {
    const { row, dd, text } = memoDlg;
    setMemoDlg(null); setLoading(true);
    try {
      await post('/api/suw-cret/month/memo', { h_id: filters.h_id, s_id: row.s_id, shop_id: row.shop_id, suser_id: row.suser_id,
        suw_no: row.suw_no, suw_dt: `${ym}-${dd}`, memo: text });
      setRes((p) => ({ ...p, month: { ...p.month, rows: p.month.rows.map((r) => (r._uid === row._uid
        ? { ...r, [`memo${dd}`]: text, _orig: { ...r._orig, [`memo${dd}`]: text } } : r)) } }));
      showMsg('메모를 저장했습니다.', 'success');
    } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  const saveMonth = () => {
    if (!res.month) { showMsg('먼저 조회하세요.', 'warning'); return; }
    if (!suwAdmin) { showMsg('근태관리자만 내역 수정이 가능합니다.', 'warning'); return; }   // PB 문구
    const all = res.month.rows;
    const rows = all.filter((r) => r._dirty).map((r) => {
      const days = {};
      for (let i = 1; i <= 31; i += 1) {
        const dd = String(i).padStart(2, '0');
        const k = `suws_dt_${dd}`;
        const a = r[k] ?? ''; const b = r._orig?.[k] ?? '';
        if (a !== b) days[dd] = { suws_id: a, orig_suws_id: b, memo: r[`memo${dd}`] ?? null, orig_memo: r._orig?.[`memo${dd}`] ?? null };
      }
      return { _line: all.indexOf(r) + 1, s_id: r.s_id, shop_id: r.shop_id, suser_id: r.suser_id, suw_no: r.suw_no, max_day: r.max_day, days };
    }).filter((r) => Object.keys(r.days).length);
    if (!rows.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({
      show: true, message: `${rows.length}명의 근태를 저장하시겠습니까?`,
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const d = await post('/api/suw-cret/month/save', { ...base(), ym, rows });
          showMsg(`저장했습니다. (고친 날 ${d?.updated ?? 0}건 · 새 근무 줄 ${d?.inserted ?? 0}건)`, 'success');   // PB f_msg(205)
          const again = await loadTab('month'); if (again) setRes((p) => ({ ...p, month: again }));
        } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };
  const doNew = () => {
    if (tab !== 'month') return;
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }   // PB f_msg(401)
    setConfirmDlg({
      show: true, message: `${ym} 월간 근무표를 생성하시겠습니까?`,          // PB 문구
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const d = await post('/api/suw-cret/month/make', { ...base(), ym });
          showMsg(`근무표를 만들었습니다. (근무 줄 ${d?.work ?? 0}건${d?.schedule ? ` · 기본 스케줄 ${d.schedule}명` : ''})`, 'success');
          const again = await loadTab('month'); if (again) setRes((p) => ({ ...p, month: again }));
        } catch (e) { showMsg('생성 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };
  const doDelete = () => {
    if (tab !== 'month') return;
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }   // PB f_msg(401)
    const r = (res.month?.rows || []).find((x) => x._uid === selRow);
    if (!r) { showMsg('삭제할 직원 줄을 먼저 누르세요.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'error', message: `${ym}월 ${r.su_suser_nm}님의 근무 스케쥴 내역을 삭제하시겠습니까?`,   // PB 문구
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const d = await post('/api/suw-cret/month/delete', { ...base(), ym, suser_id: r.suser_id, suw_no: r.suw_no, suser_nm: r.su_suser_nm });
          showMsg(`삭제했습니다. (${d?.deleted ?? 0}건)`, 'success');           // PB f_msg(210)
          const again = await loadTab('month'); if (again) setRes((p) => ({ ...p, month: again }));
          setSelRow(null);
        } catch (e) { showMsg('삭제 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };

  /* ── 일자별: [근태 자료 수신] (PB pb_1) · [ERP 전송] (PB p_erp_if) ── */
  const doReceive = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }   // PB f_msg(402)
    const all = !filters.shop_id || filters.shop_id === 'ALL';
    setConfirmDlg({
      show: true,
      message: all ? `전체 매장 ${day}일자의 외부 근태 자료를 CubeCenter로 수신하시겠습니까?\n\n※사용환경에 따라 최장 10분정도 소요될 수 있습니다.`
        : `${day}일자의 외부 근태 자료를 CubeCenter로 수신하시겠습니까?\n\n※사용환경에 따라 최장 3분정도 소요될 수 있습니다.`,   // PB 문구
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          await post('/api/suw-cret/receive', { ...base(), day });
          showMsg('자료 수신이 완료 되었습니다.', 'success');                  // PB 문구
          if (!all) { const again = await loadTab('day'); if (again) setRes((p) => ({ ...p, day: again })); }
        } catch (e) { showMsg('전송을 실패하였습니다.\n' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };
  const doErp = () => {
    setConfirmDlg({
      show: true, type: 'warning', message: '근태 자료를 ERP로 전송하시겠습니까?\n\n※전송후에는 근태자료를 수정할수 없습니다.',   // PB 문구
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          await post('/api/suw-cret/erp', { ...base(), day });
          showMsg('전송을 완료 하였습니다.', 'success');                        // PB 문구
        } catch (e) { showMsg('전송을 실패하였습니다.\n' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };

  const doSave = () => {
    if (tab === 'month') { saveMonth(); return; }
    if (tab !== 'day') { showMsg('지금 탭에서는 저장할 수 없습니다.', 'warning'); return; }
    if (!res.day) { showMsg('먼저 조회하세요.', 'warning'); return; }
    if (res.day.args?.suw_dt !== day) { showMsg('일자를 바꾸었습니다. 먼저 조회하세요.', 'warning'); return; }
    if (day > todayStr()) { showMsg('미래 날짜의 근태는 등록할 수 없습니다.', 'warning'); return; }   // PB 문구
    const n = dirtyN();
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    const shown = res.day.rows.filter((r) => !dayFilter || dayFilter(r));   // PB: 거른 뒤 보이는 줄 전부
    setConfirmDlg({
      show: true, message: `${n}건을 저장하시겠습니까?`,   // PB f_msg(206)
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const rows = shown.map((r) => ({ _line: res.day.rows.indexOf(r) + 1, suser_suser_id: r.suser_suser_id, suws_id: r.suws_id ?? null,
            suw_lte_yn: r.suw_lte_yn ?? null, suw_shop_id: r.suw_shop_id ?? '', cret_usrid: r.cret_usrid ?? '',
            suw_fm_tm: r.suw_fm_tm ?? null, suw_to_tm: r.suw_to_tm ?? null, suw_real_fm_tm: r.suw_real_fm_tm ?? null, suw_real_to_tm: r.suw_real_to_tm ?? null }));
          const d = await apiFetchRaw('/api/suw-cret/day/save', null, { method: 'POST', body: JSON.stringify({ ...base(), day, rows }) });
          showMsg(`저장했습니다. (수정 ${d?.updated ?? 0}건 · 추가 ${d?.inserted ?? 0}건)`, 'success');   // PB f_msg(205)
          const again = await loadTab('day'); if (again) setRes((p) => ({ ...p, day: again }));
        } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };

  const cnt = res.cnt;
  const cntCols = useMemo(() => (cnt ? [
    { key: 'shop_nm', label: '매장명', width: 130 }, { key: 'suser_id', label: 'ID', width: 90, align: 'center' },
    { key: 'suser_nm', label: '이름', width: 90 },
    ...cnt.cats.map((c) => ({ key: c.key, label: c.nm, width: 70, type: 'num', sum: true })),
    { key: '_total', label: '합계', width: 70, type: 'num', sum: true },
  ] : []), [cnt]);

  const cur = TABS.find((t) => t.k === tab);
  const daySpec = res.day ? specs[res.day.dw] : null;
  const radio = (name, val, set, opts) => (
    <div className="toolbar-radio-group">
      {opts.map(([v, l]) => (<label key={v}><input type="radio" name={name} checked={val === v} onChange={() => set(v)} /><span>{l}</span></label>))}
    </div>
  );
  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid #e5e7eb' };
  const hint = { fontSize: 12, color: '#6b7280' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: tab === 'month', search: true, delete: tab === 'month', save: tab === 'day' || tab === 'month', close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'save' ? doSave() : b === 'new' ? doNew() : b === 'delete' ? doDelete()
            : b === 'close' ? onClose?.() : null)}>
          {tab === 'day' && (<><span className="filter-label">일자</span><SingleDatePicker value={day} onChange={setDay} /></>)}
          {(tab === 'month' || tab === 'style') && <MonthPicker value={ym} onChange={setYm} label="월" />}
          {tab === 'cnt' && <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={PRESETS} />}
        </PageToolbar>
      </div>

      <div className="tab-header">
        {TABS.map((t) => (
          <button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => setTab(t.k)}>{t.label}</button>
        ))}
      </div>

      <div style={box}>
        {tab === 'day' && (
          <>
            {radio('suw_work', dayWork, setDayWork, [['A', '전체'], ['W', '근무자'], ['N', '비근무']])}
            <span className="filter-label">계정 분류</span>
            <select value={dayMinor} onChange={(e) => setDayMinor(e.target.value)} style={{ ...INPUT_STYLE, width: 130 }}>
              <option value="">전체</option>
              {(res.day?.minors || []).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
            <span style={hint}>근태 코드·지각·이동 매장을 고르고 [저장]합니다. 매장 이동 코드는 이동 매장을 꼭 고릅니다.
              {res.day && res.day.erp_if_yn !== 'Y' && suwAdmin ? ' 출근·퇴근 시각도 고칠 수 있습니다(시간 수정이 허용된 근태 코드만).' : ''}</span>
            {res.day?.erp_if_yn === 'Y' && aph && <button type="button" className="shop-toggle-btn" style={BTN} onClick={doReceive}>근태 자료 수신</button>}
            {res.day?.erp_if_yn === 'Y' && (aph || suwAdmin) && <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={doErp}>ERP 전송</button>}
          </>
        )}
        {tab === 'month' && (
          <>
            <ClearableInput value={monNm} onChange={(e) => setMonNm(e.target.value)} onClear={() => setMonNm('')}
              placeholder="이름 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 120 }} />
            <div className="toolbar-radio-group">
              <label><input type="radio" name="suw_mon_mode" checked={monMode === 'C'} onChange={() => setMonMode('C')} /><span>근태코드 등록</span></label>
              <label><input type="radio" name="suw_mon_mode" checked={monMode === 'M'} onChange={() => setMonMode('M')} /><span>메모 등록</span></label>
            </div>
            {monMode === 'C' && (
              <>
                <span className="filter-label">근태 코드</span>
                <select value={monCode} onChange={(e) => setMonCode(e.target.value)} style={{ ...INPUT_STYLE, width: 130 }}>
                  <option value="">선택</option>
                  {(res.month?.codes || []).map((c) => <option key={c.suws_id} value={c.suws_id}>{c.suws_nm}</option>)}
                </select>
              </>
            )}
            <span style={hint}>{monMode === 'C'
              ? '근태 코드를 고른 뒤 날짜 칸을 누르면 찍히고, 같은 코드를 다시 누르면 지워집니다. 다 찍고 [저장]하세요(근태 관리자만).'
              : '날짜 칸을 누르면 그날 메모를 쓸 수 있습니다. 쓰면 바로 저장됩니다.'}</span>
          </>
        )}
        {tab === 'cnt' && <span style={hint}>근태 코드가 없고 출퇴근 시간만 있는 경우는 '@정상'으로 표기됩니다.</span>}
      </div>

      {tab === 'cnt' ? (
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid menuId={MENU_ID} gridId="dw_3" columns={cntCols} data={cnt?.rows || []} excelName="직원별_근태횟수"
            emptyMessage={cnt ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          {tab === 'day' && (daySpec && res.day
            ? <PbGrid spec={daySpec} data={res.day} filter={dayFilter} edit={dayEdit}
                onRowClick={(r) => setSelRow(r._uid)} selected={(r) => r._uid === selRow} />
            : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>매장과 일자를 고르고 조회 버튼을 눌러 주세요.</div>)}
          {tab !== 'day' && (specs[cur.dw] && res[tab]
            ? <PbGrid spec={specs[cur.dw]} data={res[tab]} filter={tab === 'month' ? monFilter : undefined}
                onCellClick={tab === 'month' ? onMonthCell : undefined}
                onRowClick={tab === 'month' ? (r) => setSelRow(r._uid) : undefined} selected={tab === 'month' ? (r) => r._uid === selRow : undefined} />
            : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>)}
        </div>
      )}

      {memoDlg && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.25)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#fff', borderRadius: 8, width: 380, padding: 14, boxShadow: '0 8px 24px rgba(0,0,0,.2)' }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>{memoDlg.row.su_suser_nm} {Number(memoDlg.dd)}일 메모</div>
            <textarea value={memoDlg.text} onChange={(e) => setMemoDlg((p) => ({ ...p, text: limitBytes(e.target.value, MEMO_MAX) }))}
              rows={4} style={{ width: '100%', boxSizing: 'border-box', fontSize: 13, border: '1px solid #ccc', borderRadius: 3, padding: 6 }} />
            <ByteHint value={memoDlg.text} max={MEMO_MAX} />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
              <button type="button" className="shop-toggle-btn" style={BTN} onClick={() => setMemoDlg(null)}>취소</button>
              <button type="button" className="shop-toggle-btn distribute" style={BTN} onClick={saveMemo}>저장</button>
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

export default SuwCret;
