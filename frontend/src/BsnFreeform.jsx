/**
 * BsnFreeform – 영업일보 (매출분석 > 영업일보)
 * PB 원본: w_bsn_freeform (ccBsn_stt.pbl) / 메뉴 m_bsn_freeform
 *          세부 내역 w_bsn_freeform_sh_popup · 메모 입력 w_memo_cret · 도레 정보 입력 w_bsn_freeform_info_cret
 * API: backend/business/bsn_freeform_router.py (/api/bsn-freeform) · 양식 배치 /api/pbdw/specs
 *
 * 탭 1 '영업일보'          : 양식(CC 기본·SH·MPK·DR·ART·ART_DETAIL) · 일자 1일 — SHINHWA 기본 SH 일보
 * 탭 2 '영업일보[기간별]'  : 양식(AK·BJ·HIS2·DSB·KIHA, H17001 은 PTM) · 기간 — 기본 BJ 영업일보
 * 양식은 PB DataWindow 배치 그대로 그린다(pbdw/PbReport). 창 스크립트 동작:
 *   - SH: 노란 칸 클릭 → 세부 내역, '현금실잔액'·'기타 보고사항' 클릭 → 입력, [저장](마감된 날 거절), [마감]
 *   - ART: 제목·머릿말·꼬릿말 클릭 → 입력 · 제목이 없으면 이전 날짜 제목을 이어 받음(저장해야 남음)
 *   - CC 기본: 할인내역·상품분류·상품·근태·시재 체크한 것만 아래로 차례로 붙여 보여 줌(조회할 때 반영)
 *   - DR: [영업일보 정보 입력] 날씨·기온·미세먼지·특이사항·월 목표금액
 *   - 기간별: HIS2 는 일자별/기간별 선택, PTM 은 분류 연동 ID 1·2 의 분류명을 제목 앞에 붙임, [엑셀]
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import DateRangePicker, { SingleDatePicker } from './DateRangePicker';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import PbReport, { PbGrid } from './pbdw/PbReport';
import { printReport, reportToExcel } from './pbdw/pbPrint';
import { INPUT_STYLE } from './ClearableInput';
import { ByteHint, limitBytes } from './inputLimit';
import { pbTermPresets } from './pbTerm';

const MENU_ID = 'm_bsn_freeform';
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };

/* PB ddlb_term (기간별 탭·세부 내역 창): 사용자 선택·오늘·어제·이번달·지난달 — 계산식은 pbTerm.js */
const TERM_PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);

/* SH 계열 클릭 → 세부 내역 제목 (backend SH_POPUP 과 같음) */
const SH_POPUP = {
  r_sb_svc_crg_amt: '봉사료', sb_svc_crg_amt: '봉사료', r_cash_in: '현금 수입계', compute_7: '현금 수입계',
  r_curr_mm_sun: '당월 매출', curr_mm_sum_amt: '당월 매출', r_dst_amt: '할인 내역', dst_amt: '할인 내역', t_18: '할인 내역',
  r_sb_mlt_amt: '시식', sb_mlt_amt: '시식', r_ppc_out_amt: '선불카드 사용', ppc_out_amt: '선불카드 사용',
  r_ppc_in_amt: '선불카드 적립', ppc_in_amt: '선불카드 적립',
  r_sb_cs_pnt_amt: '포인트 사용', stt_bsn_mst_sb_cs_pnt_amt: '포인트 사용', cal_add_pnt_sum: '포인트 사용',
  r_bct_out_pre_amt: '선수금 내역', bct_out_pre_amt: '선수금 내역', bct_in_pre_amt: '선수금 내역',
  r_bct_in_def_amt: '외상금 내역', bct_in_def_amt: '외상금 내역', bct_out_def_amt: '외상금 내역',
  r_bec_out_amt: '상품권 내역', bec_out_amt: '상품권 내역', dw_6: '입출금 현황',
  r_sog_real_amt: '사입 당일', r_curr_mon_amt: '사입 당월 미수', r_bf_mon_amt: '사입 전월 미수', dw_7: '근태 현황', t_55: '근태 현황',
};
/* 클릭 → 메모 입력 제목 (PB w_memo_cret) */
const MEMO_SH = { sb_to_cash_amt: '금일마감시재', stt_bsn_mst_memo: '기타 특이사항', sb_user_memo_1: '본사결제입금액', sb_user_memo_2: '주류통장잔액', sb_user_memo_3: '시재송금', sb_user_memo_4: '현금시재전달', sb_user_memo_5: '빌사용 No.' };
const MEMO_ART = { sb_user_memo_1: '제목 입력', sb_user_memo_2: '머릿말', sb_user_memo_3: '꼬릿말', sb_user_memo_4: '제목1', sb_user_memo_5: '제목2' };
/* CC 기본 일보 체크 → 하위 양식 (PB ue_display 순서) */
const CUBE_PARTS = [['dst', 'dw_dst', '할인내역'], ['gdmr', 'dw_gdmr', '상품분류'], ['gd', 'dw_gd', '상품'], ['suser', 'dw_suser', '근태'], ['cash', 'dw_cash', '시재']];
const ART = ['FORM_BUSAN_ART1', 'FORM_BUSAN_ART2'];

/** PB ue_display: 체크한 하위 양식만 y=292 부터 차례로 */
const cubeSpec = (spec, flags) => {
  if (!spec) return spec;
  const objects = spec.objects.map((o) => ({ ...o }));
  const byName = Object.fromEntries(objects.map((o) => [o.name, o]));
  let h = 292;
  CUBE_PARTS.forEach(([, nm]) => { if (byName[nm]) { byName[nm].visible = '0'; byName[nm].y = String(h); } });
  CUBE_PARTS.forEach(([k, nm]) => {
    const o = byName[nm];
    if (!o || !flags[k]) return;
    o.visible = '1'; o.y = String(h); h += Number(o.height || 0);
  });
  return { ...spec, objects };
};

const BsnFreeform = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [tab, setTab] = useState(1);
  const [forms, setForms] = useState(null);
  const [form1, setForm1] = useState('');
  const [form2, setForm2] = useState('');
  const [day, setDay] = useState(addDays(-1));          // PB em_fm: 어제
  const [dayTo, setDayTo] = useState(addDays(0));       // PB em_to: 오늘 (CC 기본 일보만)
  const [cube, setCube] = useState({ dst: false, gdmr: false, gd: false, suser: false, cash: false });
  const [term, setTerm] = useState({ fromDate: addDays(-1), toDate: addDays(0) });
  const [hisTerm, setHisTerm] = useState(false);        // HIS2: false 일자별(rb_1 기본) / true 기간별
  const [specs, setSpecs] = useState({});
  const [res1, setRes1] = useState(null);
  const [res2, setRes2] = useState(null);
  const [cubeApplied, setCubeApplied] = useState(cube);
  const [edits, setEdits] = useState({});
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [memo, setMemo] = useState(null);       // { field, title, value }
  const [popup, setPopup] = useState(null);     // { title }
  const [dore, setDore] = useState(false);
  const reportRef1 = useRef(null);
  const reportRef2 = useRef(null);
  const specCtrl = useRef(null);
  useEffect(() => () => specCtrl.current?.abort(), []);
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  /* 양식 목록·본사별 기본 양식 */
  useEffect(() => {
    (async () => {
      const d = await apiFetchRaw('/api/bsn-freeform/forms', { h_id: user?.h_id || '' });
      if (!d) return;
      setForms(d);
      setForm1(d.defaultDay);
      setForm2(d.defaultTerm);
    })().catch((e) => showMsg('양식 목록 오류: ' + (e?.message || e), 'error'));
  }, [user?.h_id]);

  /** 필요한 DataWindow 배치 사양을 받아 둔다 */
  const ensureSpecs = useCallback(async (dws) => {
    const need = dws.filter((d) => d && !specs[d.toLowerCase()]);
    if (!need.length) return specs;
    specCtrl.current?.abort();
    const ctrl = new AbortController();
    specCtrl.current = ctrl;
    const d = await apiFetchRaw('/api/pbdw/specs', { dws: need.join(',') }, { signal: ctrl.signal });
    if (!d) return null;
    const next = { ...specs, ...d };
    setSpecs(next);
    return next;
  }, [specs]);

  const formInfo = (t, id) => (t === 1 ? forms?.day : forms?.termAll)?.find((f) => f.id === id);
  const isSH = form1 === 'FORM_SH_NEW';

  /* ── 조회 ── */
  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      if (tab === 1) {
        if (!ART.includes(form1) && (!filters.shop_id || filters.shop_id === 'ALL')) { showMsg('매장을 선택하세요.', 'warning'); return; }
        const f = formInfo(1, form1);
        if (!f) { showMsg('영업일보를 선택하세요.', 'warning'); return; }
        if (!(await ensureSpecs([f.dw]))) return;
        const d = await apiFetch('/api/bsn-freeform/day', {
          form: form1, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', fm_dt: day, to_dt: dayTo,
        });
        if (!d) return;
        setCubeApplied(cube);
        const carried = {};
        const r0 = d.report?.rows?.[0];
        if (r0?._carried) ['sb_user_memo_1', 'sb_user_memo_2', 'sb_user_memo_3', 'sb_user_memo_4', 'sb_user_memo_5'].forEach((k) => { if (k in r0) carried[k] = r0[k]; });
        setEdits(carried);
        setRes1(d);
        if (d.empty) showMsg('조회된 자료가 없습니다.', 'info');   // PB f_msg(204)
      } else {
        if (!['FORM_PTM', 'FORM_BJG', 'FORM_HIS', 'FORM_HIS2'].includes(form2) && (!filters.shop_id || filters.shop_id === 'ALL')) { showMsg('매장을 선택하세요.', 'warning'); return; }
        if (['FORM_HIS', 'FORM_HIS2'].includes(form2) && filters.h_id !== 'H18005') { showMsg('영업일보 유형이 다릅니다. 다른 일보를 선택해 주세요.', 'warning'); return; }
        const f = formInfo(2, form2);
        if (!f) { showMsg('영업일보를 선택하세요.', 'warning'); return; }
        const dw = form2 === 'FORM_HIS2' ? (hisTerm ? 'd_form_his3' : 'd_form_his2') : f.dw;
        if (!(await ensureSpecs([dw]))) return;
        const d = await apiFetch('/api/bsn-freeform/term', {
          form: form2, his_term: hisTerm, h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id || '',
          shop_id: filters.shop_id || 'ALL', fm_dt: term.fromDate, to_dt: term.toDate,
        });
        if (!d) return;
        setRes2(d);
        if (d.empty) showMsg('조회된 자료가 없습니다.', 'info');
      }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  /* 화면용 자료: 입력한 값을 1행에 반영 */
  const view1 = useMemo(() => {
    if (!res1?.report || res1.empty) return null;
    const rows = res1.report.rows.slice();
    if (rows.length && Object.keys(edits).length) rows[0] = { ...rows[0], ...edits, _dirty: true };
    return { ...res1.report, rows };
  }, [res1, edits]);

  /* 화면용 사양: CC 기본(체크 반영) · PTM(분류명 접두) */
  const specs1 = useMemo(() => {
    if (form1 !== 'FORM_CUBE' || !specs.d_form_cube_main) return specs;
    return { ...specs, d_form_cube_main: cubeSpec(specs.d_form_cube_main, cubeApplied) };
  }, [specs, form1, cubeApplied]);
  const specs2 = useMemo(() => {
    const pre = res2?.textPrefix?.dw_2;
    if (!pre || !specs.d_form_ptm_crg) return specs;
    const s = specs.d_form_ptm_crg;
    return { ...specs, d_form_ptm_crg: { ...s, objects: s.objects.map((o) => (o.type === 'text' && pre[o.name] !== undefined ? { ...o, text: `${pre[o.name]}${o.text ?? ''}` } : o)) } };
  }, [specs, res2]);

  /* 클릭: 세부 내역 · 메모 입력 (PB dw_1.clicked) */
  const clickable1 = useMemo(() => {
    if (isSH) return new Set([...Object.keys(SH_POPUP), ...Object.keys(MEMO_SH)]);
    if (ART.includes(form1)) return new Set(Object.keys(MEMO_ART));
    return null;
  }, [isSH, form1]);

  const onObjectClick = (name) => {
    if (!view1?.rows?.length) return;
    if (isSH && SH_POPUP[name]) { setPopup({ title: SH_POPUP[name] }); return; }
    const titles = isSH ? MEMO_SH : (ART.includes(form1) ? MEMO_ART : null);
    if (titles?.[name]) {
      const cur = view1.rows[0][name];
      const value = name === 'sb_to_cash_amt' ? (cur == null ? '' : Number(cur).toLocaleString('en-US', { maximumFractionDigits: 0 })) : (cur ?? '');
      setMemo({ field: name, title: titles[name], value: String(value) });
    }
  };
  const applyMemo = (text) => {
    const { field } = memo;
    if (text === '') { setMemo(null); return; }   // PB: 빈 값이면 바꾸지 않음
    if (field === 'sb_to_cash_amt') {
      const n = Number(String(text).replace(/,/g, ''));
      if (String(text).trim() === '' || isNaN(n)) { showMsg('숫자만 입력 가능합니다.', 'warning'); return; }   // PB IsNumber
      setEdits((p) => ({ ...p, [field]: n }));
    } else {
      setEdits((p) => ({ ...p, [field]: text }));
    }
    setMemo(null);
  };

  /* ── 저장 (PB ue_save) ── */
  const doSave = () => {
    if (tab !== 1) { showMsg('저장할 수 없는 탭입니다.', 'warning'); return; }   // PB f_msg(604)
    const n = Object.keys(edits).length ? 1 : 0;
    if (!n) { showMsg('변경된 내용이 없습니다.', 'info'); return; }
    setConfirmDlg({
      show: true, message: `${n}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg((p) => ({ ...p, show: false }));
        setLoading(true);
        try {
          await apiFetchRaw('/api/bsn-freeform/save', null, {
            method: 'POST',
            body: JSON.stringify({ form: form1, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, bsn_dt: day, values: edits }),
          });
          showMsg('저장되었습니다.', 'success');
          await doSearch();
        } catch (e) {
          showMsg(String(e?.message || e), 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  /* ── 마감 (PB p_1, SH 일보) ── */
  const doClose = () => {
    if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'warning', message: `${day}일 영업일보를 마감 하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg((p) => ({ ...p, show: false }));
        setLoading(true);
        try {
          await apiFetchRaw('/api/bsn-freeform/close', null, {
            method: 'POST', body: JSON.stringify({ h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, bsn_dt: day }),
          });
          showMsg('마감 처리했습니다.', 'success');
        } catch (e) {
          showMsg(String(e?.message || e), 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  const doPrint = (t) => {
    const ok = t === 1 ? (view1 && printReport(reportRef1.current, '영업일보')) : (res2?.report && !res2.empty && printReport(reportRef2.current, '영업일보[기간별]'));
    if (!ok) showMsg('영업일보 조회를 먼저하시기 바랍니다.', 'warning');
  };
  const doExcel = () => {
    if (!res2?.report || res2.empty) { showMsg('변환할 자료가 없습니다.', 'warning'); return; }
    setConfirmDlg({
      show: true, message: '[영업일보[기간별]] 내역을 엑셀 화일로 전환 하시겠습니까?',
      onOk: () => { setConfirmDlg((p) => ({ ...p, show: false })); reportToExcel(res2.report, specs2, `영업일보_기간별_${term.fromDate}_${term.toDate}`); },
    });
  };

  const sel = { ...INPUT_STYLE, width: 150 };
  const btn = { padding: '4px 10px', height: 26 };
  const dayForms = forms?.day || [];
  const termForms = forms?.term || [];
  const termHasPtm = form2 === 'FORM_PTM';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: tab === 1, close: true }}
          onButton={(k) => (k === 'search' ? doSearch() : k === 'save' ? doSave() : k === 'close' ? onClose?.() : null)}>
          {tab === 1 ? (
            <>
              <span className="filter-label">영업일보</span>
              <select value={form1} onChange={(e) => { setForm1(e.target.value); setRes1(null); setEdits({}); }} style={sel}>
                {dayForms.map((f) => <option key={f.id} value={f.id}>{f.nm}</option>)}
              </select>
              <span className="filter-label">일자</span>
              <SingleDatePicker value={day} onChange={setDay} />
              {form1 === 'FORM_CUBE' && (
                <>
                  <span>~</span>
                  <SingleDatePicker value={dayTo} onChange={setDayTo} />
                  <span className="toolbar-radio-group">
                    {CUBE_PARTS.map(([k, , label]) => (
                      <label key={k} style={{ marginRight: 8 }}>
                        <input type="checkbox" checked={cube[k]} onChange={(e) => setCube((p) => ({ ...p, [k]: e.target.checked }))} /> {label}
                      </label>
                    ))}
                  </span>
                </>
              )}
              <button type="button" className="tbtn" style={btn} onClick={() => doPrint(1)}>🖨 인쇄</button>
              {isSH && <button type="button" className="tbtn" style={btn} onClick={doClose}>마감</button>}
              {form1 === 'FORM_DORE' && (
                <button type="button" className="tbtn" style={btn} onClick={() => {
                  if (!filters.shop_id || filters.shop_id === 'ALL') { showMsg('매장을 선택하세요.', 'warning'); return; }
                  if (!view1) { showMsg('영업일보 조회를 먼저하시기 바랍니다.', 'warning'); return; }
                  setDore(true);
                }}>영업일보 정보 입력</button>
              )}
            </>
          ) : (
            <>
              <span className="filter-label">영업일보</span>
              <select value={form2} onChange={(e) => { setForm2(e.target.value); setRes2(null); }} style={sel}>
                {termHasPtm && <option value="FORM_PTM">PTM 영업일보</option>}
                {termForms.map((f, i) => <option key={`${f.id}_${i}`} value={f.id}>{f.nm}</option>)}
              </select>
              {form2 === 'FORM_HIS2' && (
                <span className="toolbar-radio-group">
                  <label><input type="radio" checked={!hisTerm} onChange={() => setHisTerm(false)} /> 일자별</label>
                  <label style={{ marginLeft: 8 }}><input type="radio" checked={hisTerm} onChange={() => setHisTerm(true)} /> 기간별</label>
                </span>
              )}
              {form2 === 'FORM_HIS2' && !hisTerm
                ? (<><span className="filter-label">일자</span><SingleDatePicker value={term.fromDate} onChange={(v) => setTerm((p) => ({ ...p, fromDate: v }))} /></>)
                : <DateRangePicker fromDate={term.fromDate} toDate={term.toDate} onChange={setTerm} label="기간" presets={TERM_PRESETS} />}
              <button type="button" className="tbtn" style={btn} onClick={doExcel}>엑셀</button>
              <button type="button" className="tbtn" style={btn} onClick={() => doPrint(2)}>🖨 인쇄</button>
            </>
          )}
        </PageToolbar>
      </div>

      <div className="tab-header">
        <button type="button" className={`tab-btn ${tab === 1 ? 'active' : ''}`} onClick={() => setTab(1)}>영업일보</button>
        <button type="button" className={`tab-btn ${tab === 2 ? 'active' : ''}`} onClick={() => setTab(2)}>영업일보[기간별]</button>
        {tab === 1 && Object.keys(edits).length > 0 && <span style={{ alignSelf: 'center', marginLeft: 12, fontSize: 12, color: '#b45309' }}>● 저장하지 않은 입력이 있습니다</span>}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#e5e7eb', padding: 12 }}>
        <div style={{ display: tab === 1 ? 'inline-block' : 'none', background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,.12)' }} ref={reportRef1}>
          <PbReport specs={specs1} data={view1} onObjectClick={onObjectClick} clickable={clickable1}
            emptyText={res1?.empty ? '조회된 자료가 없습니다.' : '양식과 일자를 고르고 조회 버튼을 누르세요.'} />
        </div>
        <div style={{ display: tab === 2 ? 'inline-block' : 'none', background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,.12)' }} ref={reportRef2}>
          <PbReport specs={specs2} data={res2 && !res2.empty ? res2.report : null}
            emptyText={res2?.empty ? '조회된 자료가 없습니다.' : '양식과 기간을 고르고 조회 버튼을 누르세요.'} />
        </div>
      </div>

      {memo && <MemoDialog memo={memo} onOk={applyMemo} onCancel={() => setMemo(null)} />}
      {dore && <DoreDialog user={user} keys={{ h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, bsn_dt: day }}
        onClose={(saved) => { setDore(false); if (saved) doSearch(); }} showMsg={showMsg} />}
      {popup && <DetailPopup title={popup.title} keys={{ h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id, bsn_dt: day }}
        ensureSpecs={ensureSpecs} specs={specs} onClose={() => setPopup(null)} showMsg={showMsg} />}

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={() => setConfirmDlg((p) => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

/* ───────── 공통 대화상자 틀 ───────── */
const Dlg = ({ title, width = 460, children, footer }) => (
  <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <div style={{ background: '#fff', width, maxWidth: '96vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column', borderRadius: 4, boxShadow: '0 10px 30px rgba(0,0,0,.2)' }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid #e5e7eb', fontWeight: 700 }}>{title}</div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>{children}</div>
      <div style={{ padding: '10px 16px', borderTop: '1px solid #e5e7eb', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>{footer}</div>
    </div>
  </div>
);
const okBtn = { padding: '6px 14px', background: 'var(--sfg-primary, #184221)', color: '#fff', border: 'none' };

/** PB w_memo_cret — 제목 · 내역 입력 */
/* 입력 칸 바이트 한도 (STT_BSN_MST: MEMO varchar(2000), SB_USER_MEMO_1~5 varchar(100), WT_ID varchar(10)) */
const MEMO_MAX = { stt_bsn_mst_memo: 2000, sb_user_memo_1: 100, sb_user_memo_2: 100, sb_user_memo_3: 100, sb_user_memo_4: 100, sb_user_memo_5: 100 };
const DORE_MAX = { wt_id: 10, sbm_sb_user_memo_1: 100, sbm_sb_user_memo_2: 100, memo: 2000 };

const MemoDialog = ({ memo, onOk, onCancel }) => {
  const max = MEMO_MAX[memo.field];
  const [text, setText] = useState(max ? limitBytes(memo.value, max) : memo.value);
  const ref = useRef(null);
  useEffect(() => { ref.current?.select(); }, []);
  return (
    <Dlg title={memo.title} footer={<>
      <button type="button" className="tbtn" style={{ padding: '6px 14px' }} onClick={onCancel}>닫기</button>
      <button type="button" className="tbtn go" style={okBtn} onClick={() => onOk(text)}>확인</button>
    </>}>
      <div style={{ padding: 16 }}>
        <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 6 }}>내역{memo.title === '금일마감시재' ? ' ※숫자만 입력하세요' : ''}</div>
        <textarea ref={ref} value={text} onChange={(e) => setText(max ? limitBytes(e.target.value, max) : e.target.value)} rows={memo.field === 'stt_bsn_mst_memo' ? 8 : 3}
          style={{ width: '100%', boxSizing: 'border-box', fontSize: 13, padding: 8, border: '1px solid #ccc', borderRadius: 3 }} />
        {max && <ByteHint value={text} max={max} />}
        <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 6 }}>확인 후 [저장]을 눌러야 저장됩니다.</div>
      </div>
    </Dlg>
  );
};

/** PB w_bsn_freeform_info_cret — 도레 영업일보 정보 입력 */
const DoreDialog = ({ keys, onClose, showMsg }) => {
  const [v, setV] = useState(null);
  const [label, setLabel] = useState('목표금액');
  useEffect(() => {
    (async () => {
      const d = await apiFetchRaw('/api/bsn-freeform/dore-info', keys);
      if (d) { setV(d); setLabel(d.target_label || '목표금액'); }
    })().catch((e) => { showMsg('조회 오류: ' + (e?.message || e), 'error'); onClose(false); });
  }, []);
  const save = async () => {
    try {
      await apiFetchRaw('/api/bsn-freeform/dore-info', null, { method: 'POST', body: JSON.stringify({ ...keys, values: v }) });
      onClose(true);
    } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); }
  };
  const set = (k) => (e) => { const max = DORE_MAX[k]; const val = max ? limitBytes(e.target.value, max) : e.target.value; setV((p) => ({ ...p, [k]: val })); };
  const row = (k, lab, multi) => (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 8 }}>
      <div style={{ width: 120, fontSize: 12, textAlign: 'right', color: '#374151', paddingTop: 5 }}>{lab}</div>
      <div style={{ flex: 1 }}>
        {multi
          ? <textarea value={v?.[k] ?? ''} onChange={set(k)} rows={4} style={{ width: '100%', boxSizing: 'border-box', fontSize: 13, padding: 6, border: '1px solid #ccc', borderRadius: 3 }} />
          : <input value={v?.[k] ?? ''} onChange={set(k)} inputMode={k === 'bsn_target_amt' ? 'numeric' : undefined} style={{ ...INPUT_STYLE, width: '100%', boxSizing: 'border-box' }} />}
        {DORE_MAX[k] ? <ByteHint value={v?.[k] ?? ''} max={DORE_MAX[k]} /> : (k === 'bsn_target_amt' && <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 3 }}>숫자만 입력합니다 (원)</div>)}
      </div>
    </div>
  );
  return (
    <Dlg title="영업일보 정보 입력" width={520} footer={<>
      <button type="button" className="tbtn" style={{ padding: '6px 14px' }} onClick={() => onClose(false)}>닫기</button>
      <button type="button" className="tbtn go" style={okBtn} disabled={!v} onClick={save}>저장</button>
    </>}>
      <div style={{ padding: 16 }}>
        {!v ? '불러오는 중…' : (<>
          {row('wt_id', '날씨: ')}{row('sbm_sb_user_memo_1', '기온: ')}{row('sbm_sb_user_memo_2', '미세먼지: ')}
          {row('memo', '특이사항: ', true)}{row('bsn_target_amt', label)}
        </>)}
      </div>
    </Dlg>
  );
};

/** PB w_bsn_freeform_sh_popup — 세부 내역 */
const POPUP_DW = {
  '봉사료': 'd_bsn_svc_crg_term_rtv', '현금 수입계': 'd_shop_money_rtv_type1', '당월 매출': 'd_stt_bsn_mst', '시식': 'd_bsn_mlt_gd_term',
  '선불카드 사용': 'd_bsn_mst_etc_rtv', '선불카드 적립': 'd_prepaid_card_entry_save_rtv', '포인트 사용': 'd_bsn_cs_pnt_shop_sum_rtv',
  '선수금 내역': 'd_bsn_cs_tick_shop_term_sum_rtv', '외상금 내역': 'd_bsn_cs_tick_shop_term_sum_rtv', '입출금 현황': 'd_expense_entry_shop_dtl_rtv',
  '사입 당일': 'd_hq_so_goods_term_rtv', '할인 내역': 'd_dst_bm_rtv', '상품권 내역': 'd_kakao_bsn_crg',
  '사입 당월 미수': 'd_sog_trd_sum_sode_compare', '사입 전월 미수': 'd_sog_trd_sum_sode_compare', '근태 현황': 'd_suw_cret',
};
const DetailPopup = ({ title, keys, ensureSpecs, specs, onClose, showMsg }) => {
  const [res, setRes] = useState(null);
  const [dates, setDates] = useState(null);
  const [loading, setLoading] = useState(false);
  const [flt, setFlt] = useState({ gdmj_id: '', gdmr_id: '', trd_nm: '' });
  const [minors, setMinors] = useState([]);
  const [spc, setSpc] = useState(specs);
  const ctrl = useRef(null);
  useEffect(() => () => ctrl.current?.abort(), []);

  const load = async (d) => {
    setLoading(true);
    try {
      const sp = await ensureSpecs([POPUP_DW[title]]);
      if (sp) setSpc(sp);
      ctrl.current?.abort();
      const c = new AbortController(); ctrl.current = c;
      const params = { title, ...keys, ...(d ? { fm_dt: d.fromDate, to_dt: d.toDate } : {}) };
      const r = await apiFetchRaw('/api/bsn-freeform/popup', params, { signal: c.signal });
      if (!r) return;
      setRes(r);
      setDates({ fromDate: r.fm_dt, toDate: r.to_dt });
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(null); }, []);

  const onMajor = async (v) => {
    setFlt((p) => ({ ...p, gdmj_id: v, gdmr_id: '' }));
    const r = v ? await apiFetchRaw('/api/bsn-freeform/so-minor', { h_id: keys.h_id, s_id: keys.s_id, gdmj_id: v }) : [];
    setMinors(r || []);
  };
  // PB ue_filter: 대분류·소분류·거래처명 (live_yn = 'Y' 는 서버에서 거름)
  const filter = useMemo(() => {
    if (title !== '사입 당일' || (!flt.gdmj_id && !flt.gdmr_id && !flt.trd_nm)) return undefined;
    return (r) => (!flt.gdmj_id || r.goods_minor_gdmj_id === flt.gdmj_id)
      && (!flt.gdmr_id || r.goods_minor_gdmr_id === flt.gdmr_id) && (!flt.trd_nm || r.trd_nm === flt.trd_nm);
  }, [title, flt]);

  const spec = spc?.[POPUP_DW[title]];
  const sel = { ...INPUT_STYLE, width: 140 };
  return (
    <Dlg title={`세부내역 — ${title}`} width={1200} footer={<button type="button" className="tbtn" style={{ padding: '6px 14px' }} onClick={onClose}>닫기</button>}>
      <div style={{ padding: '10px 16px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', borderBottom: '1px solid #eef0f4' }}>
        {dates && (res?.dateLocked
          ? <span style={{ fontSize: 12, color: '#374151' }}>기간 {dates.fromDate} ~ {dates.toDate}</span>
          : <DateRangePicker fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} label="기간" presets={TERM_PRESETS} />)}
        {!res?.dateLocked && <button type="button" className="tbtn go" style={{ ...okBtn, padding: '4px 12px' }} onClick={() => load(dates)}>조회</button>}
        {title === '사입 당일' && res?.filters && (
          <>
            <select value={flt.gdmj_id} onChange={(e) => onMajor(e.target.value)} style={sel}>
              <option value="">대분류 전체</option>
              {res.filters.major.map((m) => <option key={m.gdmj_id} value={m.gdmj_id}>{m.gdmj_nm}</option>)}
            </select>
            <select value={flt.gdmr_id} onChange={(e) => setFlt((p) => ({ ...p, gdmr_id: e.target.value }))} style={sel}>
              <option value="">소분류 전체</option>
              {minors.map((m) => <option key={m.gdmr_id} value={m.gdmr_id}>{m.gdmr_nm}</option>)}
            </select>
            <select value={flt.trd_nm} onChange={(e) => setFlt((p) => ({ ...p, trd_nm: e.target.value }))} style={{ ...sel, width: 180 }}>
              <option value="">거래처 전체</option>
              {res.filters.trader.map((t) => <option key={t.trd_id} value={t.trd_nm}>{t.trd_nm}</option>)}
            </select>
          </>
        )}
      </div>
      <div style={{ overflow: 'auto', maxHeight: '64vh', padding: 8, position: 'relative' }}>
        {loading && <div style={{ padding: 20, color: '#6b7280' }}>조회 중…</div>}
        {!loading && spec && res?.report && <PbGrid spec={spec} data={{ ...res.report, dddw: res.dddw }} hide={res.hide} filter={filter} />}
      </div>
    </Dlg>
  );
};

export default BsnFreeform;
