/**
 * EtaxCret – 전자계산서 관리 (경영관리 > 전자계산서 관리, 1차 #43)  [CCSFG 2026-11-16]
 * PB 원본: w_etax_cret (ccBussiness_Etc.pbl) — 표 d_etax_excel_cret (PbGrid, PB 칸·순서 그대로)
 * API: backend/business/etax_cret_router.py (/api/etax-cret/*) · DB etax_cret_db.py
 *
 * 탭 (PB 보이는 탭 둘)
 *   매칭 등록  — [매칭정산](보이는 계산서 ↔ 그달 계산서 발행 기안) → 결과를 보고 [저장]. 매칭정산을 먼저 해야 저장된다(PB ib_settle)
 *   계산서 등록 — 입출금 관리자만(PB open: epse_admin_yn). [엑셀등록](홈택스 자료) → [저장], [삭제] = 사용 해제 / 사용 해제 줄은 완전히 지움
 * 위쪽 거르기(PB ue_filter_all): No · 승인번호 · 사업장명(국세청) · 품목 · 합계금액 · 공급자명 · 분개 유형 · 사업자번호(맨 앞 ! = 그 글자가 없는 줄),
 *   매칭검색(전체·매칭·미매칭) · 사용여부(전체·사용·미사용, 처음 '사용'). 거르기는 고르는 칸을 바꿀 때만 다시 한다(표에서 고쳐도 줄이 사라지지 않게 — PB 와 같음)
 * 본사만 고름 — 계산서는 매장 'ALL' 로 저장되어 매장 고르기는 쓰지 않는다
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { readExcelRows, excelDateStrict, downloadExcelForm } from './excelImport';
import { isCcUser } from './ccUser';
import { todayStr } from './pbTerm';
import { numFmt } from './formatUtils';

const DW = 'd_etax_excel_cret';
// 엑셀 칸 순서 (PB d_etax_excel — importfile 은 칸 순서대로 읽음)
const XCOLS = ['etax_shop_nm', 'etax_cc_shop_nm', 'etax_dt', 'etax_isu_dt', 'etax_trn_dt', 'etax_evc_st', 'etax_minor_nm', 'etax_tax_st',
  'etax_vos_amt', 'etax_tax_amt', 'etax_amt', 'etax_code', 'etax_trd_nm', 'etax_trd_id', 'etax_jnz_st', 'etax_contents', 'etax_trans_st',
  'etax_cfm_dt', 'etax_cfm_no', 'etax_cfm_st', 'etax_cret_nm', 'etax_crg_nm', 'etax_apv_no', 'memo', 'etax_mail', 'etax_input_st'];
const XHEAD = ['사업장명', '등록 매장명', '작성일자', '발급일자', '전송일자', '증빙종류', '분류', '결제유형(면세, 과세)', '공급가액', '부가세', '합계',
  '코드', '거래처명', '사업자번호', '분개유형', '품목', '전송상태', '전표처리일자', '전표번호', '전표상태', '작성자', '영수/청구', '승인번호', '비고',
  '공급자 이메일', '입력경로'];
const XDATES = new Set(['etax_dt', 'etax_isu_dt', 'etax_trn_dt', 'etax_cfm_dt']);
// 거르기 입력 칸 (PB sle_8 · sle_1 · sle_2 · sle_3 · sle_4 · sle_5 · sle_6 · sle_7)
const KW = [['no', 'No'], ['apv', '승인번호'], ['shop', '사업장명(국세청)'], ['cont', '품목'], ['amt', '합계금액'], ['trd', '공급자명'],
  ['jnz', '분개 유형'], ['biz', '사업자번호']];
const KW_COL = { apv: 'etax_apv_no', shop: 'etax_shop_nm', cont: 'etax_contents', trd: 'etax_trd_nm', jnz: 'etax_jnz_st', biz: 'etax_trd_id' };
const HELP = '※ 일반 기안 매칭 조건\n1. 전자계산서.작성일자 = 기안관리.계산서 발행일\n2. 전자계산서.등록 매장명 = 매장등록.전자계산서 매장명\n'
  + '3. 전자계산서.코드 = 본사 추가 정보.전자계산서 코드\n4. 전자계산서.합계 = 기안관리.결제금액\n위의 조건을 만족하는 경우 매칭 대상\n\n'
  + '※ 합산 매칭 생성 조건\n기안자료 중 매장정보(귀속부서), 업체, 전자 발급일이 같은 경우\n'
  + '※본사 거래처 등록에서 계산서 사용 체크 해지 업체인 경우 기 등록된 계산서도 중지상태로 변경됩니다.';   // PB pb_2 도움말 그대로

const s = (v) => (v === null || v === undefined ? '' : String(v));
const isNum = (v) => v.trim() !== '' && !Number.isNaN(Number(v));
const has = (col, kw) => s(col).toUpperCase().includes(kw.toUpperCase());
const nowStr = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${todayStr()}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };

const EtaxCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [month, setMonth] = useState(() => todayStr().slice(0, 7));   // PB dp_1 = 이번 달
  const [tab, setTab] = useState('match');
  const [spec, setSpec] = useState(null);
  const [res, setRes] = useState({ match: null, reg: null });
  const [kw, setKw] = useState({});
  const [mt, setMt] = useState('all');       // 매칭검색 rb_1~3
  const [use, setUse] = useState('Y');       // 사용여부 rb_6~8 (처음 '사용')
  const [visible, setVisible] = useState({ match: null, reg: null });   // 거르기 결과 (_uid 모음, null = 전부)
  const [settled, setSettled] = useState(false);   // PB ib_settle
  const [dept, setDept] = useState([]);            // 매칭정산이 바꾼 기안 계산서 번호
  const [sel, setSel] = useState(null);            // 계산서 등록 탭에서 고른 줄 (_uid)
  const [xcnt, setXcnt] = useState(null);          // 처리건수 (PB st_3)
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const fileRef = useRef(null);
  const uidRef = useRef(0);
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const epseAdmin = isCcUser(user) || user?.epse_admin_yn === 'Y';   // PB sct.epse_admin_yn — 계산서 등록 탭
  const withUid = (rows) => (rows || []).map((r) => ({ ...r, _uid: ++uidRef.current, _bill0: s(r.dpte_bill_no) }));

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpec(d[DW]))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);

  /* 거르기 (PB ue_filter_all) — 고르는 칸이 바뀔 때·조회할 때만 */
  const makeFilter = () => {
    const no = s(kw.no).trim();
    if (no && no[0] !== '!' && !isNum(no)) { showMsg('No는 숫자만 입력 가능합니다.', 'warning'); return null; }
    return (r) => {
      if (no && no[0] !== '!' && Number(r.etax_no) !== Number(no)) return false;
      for (const [k, col] of Object.entries(KW_COL)) {
        const v = s(kw[k]).trim();
        if (!v) continue;
        if (v[0] === '!') { if (v.length > 1 && has(r[col], v.slice(1))) return false; } else if (!has(r[col], v)) return false;
      }
      const amt = s(kw.amt).trim();
      if (isNum(amt) && Number(r.etax_amt) !== Number(amt)) return false;   // PB: 숫자일 때만 (! 는 숫자가 아니라 안 먹음)
      if (mt === 'on' && s(r.dpte_bill_no) === '') return false;
      if (mt === 'off' && s(r.dpte_bill_no) !== '') return false;
      if (use === 'Y' && r.live_yn !== 'Y') return false;
      if (use === 'N' && r.live_yn === 'Y') return false;
      return true;
    };
  };
  const refilter = (t, rows) => {
    const f = makeFilter();
    if (!f) return;
    setVisible((p) => ({ ...p, [t]: new Set((rows || []).filter(f).map((r) => r._uid)) }));
  };
  useEffect(() => {   // 고르는 칸이 바뀌면 두 탭 모두 다시 거름 (안내는 한 번만)
    const f = makeFilter();
    if (!f) return;
    const pick = (rows) => new Set((rows || []).filter(f).map((r) => r._uid));
    setVisible({ match: pick(res.match?.rows), reg: pick(res.reg?.rows) });
  }, [kw, mt, use]);   // eslint-disable-line react-hooks/exhaustive-deps
  const rowsOf = (t) => res[t]?.rows || [];
  const visRows = (t) => (visible[t] ? rowsOf(t).filter((r) => visible[t].has(r._uid)) : rowsOf(t));
  const gridFilter = useMemo(() => (visible[tab] ? (r) => visible[tab].has(r._uid) : undefined), [visible, tab]);

  const load = async (t = tab) => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/etax-cret/list', { h_id: filters.h_id, month });
      if (!d) return;
      const rows = withUid(d.rows);
      setRes((p) => ({ ...p, [t]: { ...d, rows } }));
      refilter(t, rows);
      if (t === 'match') { setSettled(false); setDept([]); }
      if (t === 'reg') { setSel(null); setXcnt(null); }
      if (!rows.length) showMsg('조회된 자료가 없습니다.');
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const setRows = (t, fn) => setRes((p) => ({ ...p, [t]: { ...p[t], rows: fn(p[t]?.rows || []) } }));
  const onEdit = (row, col, val) => setRows(tab, (rows) => rows.map((r) => (r._uid === row._uid ? { ...r, [col]: val, _dirty: true } : r)));
  const onDbl = (row, col) => {
    if (tab !== 'reg' || col !== 'live_yn') return;   // PB dw_3 doubleclicked — 사용 칸만
    const vis = visRows('reg');
    const from = vis.findIndex((r) => r._uid === row._uid);
    if (from < 0) return;
    setConfirmDlg({
      show: true, message: '선택 라인 부터 체크를 바꾸시겠습니까?',
      onOk: () => {
        closeConfirm();
        const ids = new Set(vis.slice(from).map((r) => r._uid));
        setRows('reg', (rows) => rows.map((r) => (ids.has(r._uid) ? { ...r, live_yn: row.live_yn, _dirty: true } : r)));
      },
    });
  };
  const edit = useMemo(() => ({
    cols: {
      ...(tab === 'match' ? { dpte_bill_no: { maxBytes: 15 } } : {}),
      etax_cc_shop_nm: { maxBytes: 100 }, etax_trd_id: { maxBytes: 10 }, etax_apv_no: { maxBytes: 50 }, etax_contents: { maxBytes: 100 },
      live_yn: { check: true, dbl: tab === 'reg' },
    },   // PB tabsequence 칸 · 바이트 한도는 ETAX_ENTRY sys.columns
    onChange: onEdit,
    onDblClick: onDbl,
  }), [tab, res, visible]);   // eslint-disable-line react-hooks/exhaustive-deps

  /* 매칭 등록 — 매칭정산 (PB pb_1 · ue_settle) */
  const doSettle = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    const vis = visRows('match');
    if (!vis.length) { showMsg('전자 계산서 자료가 없습니다'); return; }
    setConfirmDlg({
      show: true, message: `${month} 월의 전자계산서 매칭 정산을 시작하시겠습니까?\n\n※자료량에 따라 최대 5분정도 소요될수 있습니다.`,
      onOk: async () => {
        closeConfirm();
        setLoading(true);
        try {
          const d = await apiFetchRaw('/api/etax-cret/settle', null, {
            method: 'POST',
            body: JSON.stringify({
              h_id: filters.h_id, month,
              rows: vis.map((r) => ({ etax_no: r.etax_no, etax_amt: r.etax_amt, etax_cc_shop_nm: r.etax_cc_shop_nm, etax_trd_id: r.etax_trd_id,
                etax_dt: r.etax_dt, live_yn: r.live_yn, dpte_bill_no: r.dpte_bill_no, etax_dpte_cnt: r.etax_dpte_cnt, _dirty: !!r._dirty })),
            }),
          });
          const ch = d?.changes || {};
          const mod = { mod_usrid: user?.username || '', mod_dt: nowStr() };
          setRows('match', (rows) => rows.map((r) => (ch[String(r.etax_no)] ? { ...r, ...ch[String(r.etax_no)], ...mod, _dirty: true } : r)));
          setDept((p) => {   // 다시 정산하면 같은 기안은 새 값으로
            const m = new Map(p.map((x) => [`${x.dpte_dt}|${x.dpte_no}`, x]));
            (d?.dept || []).forEach((x) => m.set(`${x.dpte_dt}|${x.dpte_no}`, x));
            return [...m.values()];
          });
          setSettled(true);
        } catch (e) {
          showMsg('매칭정산 오류: ' + (e?.message || e), 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };
  const status = useMemo(() => {   // PB ue_rtv — st_7
    const vis = visRows('match');
    if (!vis.length) return '매칭 정산';
    const n = vis.filter((r) => s(r.dpte_bill_no) > '').length;
    return `총 ${numFmt(vis.length)}건 중 ${numFmt(n)}건 매칭(${(n / vis.length * 100).toFixed(1)}%)`;
  }, [res.match, visible.match]);   // eslint-disable-line react-hooks/exhaustive-deps

  /* 계산서 등록 — 엑셀등록 (PB pb_4 · wf_excel_insert_all) */
  const doExcelPick = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true, message: `${month} 월의 자료를 등록을 하시겠습니까?\n\n계속 하시겠습니까?`,
      onOk: () => { closeConfirm(); fileRef.current?.click(); },
    });
  };
  const onExcelFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLoading(true);
    try {
      const lines = await readExcelRows(file);
      const rows = lines.map(({ r, line }) => {
        const o = { _line: line };
        XCOLS.forEach((k, i) => { o[k] = XDATES.has(k) ? excelDateStrict(r[i]) : (r[i] instanceof Date ? excelDateStrict(r[i]) : s(r[i]).trim()); });
        return o;
      });
      if (!rows.length) { showMsg('엑셀에 등록할 줄이 없습니다.', 'warning'); return; }
      const d = await apiFetchRaw('/api/etax-cret/excel', null, { method: 'POST', body: JSON.stringify({ h_id: filters.h_id, month, rows }) });
      const out = withUid(d.rows);
      setRes((p) => ({ ...p, reg: { ...d, rows: out } }));
      setVisible((p) => ({ ...p, reg: null }));   // PB: 엑셀등록은 거르기를 풀고 전부 보여 줌
      setSel(null);
      setXcnt(d.count);
    } catch (err) {
      showMsg('엑셀등록 오류: ' + (err?.message || err), 'error');
    } finally {
      setLoading(false);
    }
  };

  /* 저장 (PB ue_save) */
  const doSave = () => {
    if (tab === 'match') {
      if (!settled) { showMsg('매칭정산을 먼저 진행하세요.', 'warning'); return; }
      const dirty = rowsOf('match').filter((r) => r._dirty);
      if (!dirty.length && !dept.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
      return confirmSave(dirty.length || dept.length, '/api/etax-cret/match-save', {
        rows: dirty.map((r) => ({ etax_no: r.etax_no, dpte_bill_no: s(r.dpte_bill_no), etax_dpte_cnt: r.etax_dpte_cnt, live_yn: r.live_yn,
          etax_cc_shop_nm: s(r.etax_cc_shop_nm), etax_trd_id: s(r.etax_trd_id), etax_apv_no: s(r.etax_apv_no), etax_contents: s(r.etax_contents),
          _line: `No ${r.etax_no} ` })),
        dept,
      });
    }
    const dirty = rowsOf('reg').filter((r) => r._dirty || r._new);
    if (!dirty.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
    return confirmSave(dirty.length, '/api/etax-cret/reg-save', {
      rows: dirty.map((r) => {
        const o = { _new: !!r._new, _excel: !!r._excel, etax_no: r.etax_no, live_yn: r.live_yn, _line: r._new ? `새 줄(승인번호 ${s(r.etax_apv_no)}) ` : `No ${r.etax_no} ` };
        ['etax_dt', 'etax_isu_dt', 'etax_trn_dt', 'etax_cfm_dt'].forEach((k) => { o[k] = s(r[k]).slice(0, 10); });
        ['etax_shop_nm', 'etax_cc_shop_nm', 'etax_evc_st', 'etax_minor_nm', 'etax_tax_st', 'etax_crg_nm', 'etax_apv_no', 'etax_contents', 'etax_mail',
          'etax_input_st', 'etax_code', 'etax_trd_nm', 'etax_jnz_st', 'etax_cfm_no', 'etax_cfm_st', 'etax_cret_nm', 'etax_trd_id',
          'etax_vos_amt', 'etax_tax_amt', 'etax_amt'].forEach((k) => { o[k] = r[k]; });
        return o;
      }),
    });
  };
  const confirmSave = (n, url, body) => setConfirmDlg({
    show: true, message: `${n}건을 저장하시겠습니까?`,
    onOk: async () => {
      closeConfirm();
      setLoading(true);
      try {
        await apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify({ h_id: filters.h_id, month, ...body }) });
        showMsg('저장되었습니다.', 'success');
        load(tab);
      } catch (e) {
        showMsg('저장 오류: ' + (e?.message || e), 'error');
        setLoading(false);
      }
    },
  });

  /* 삭제 (PB ue_delete) — 계산서 등록 탭만 */
  const doDelete = () => {
    if (tab !== 'reg') { showMsg('이 탭에서는 삭제할 수 없습니다.', 'warning'); return; }
    const row = rowsOf('reg').find((r) => r._uid === sel);
    if (!row) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }
    if (row._new) { setRows('reg', (rows) => rows.filter((r) => r._uid !== sel)); setSel(null); return; }
    if (rowsOf('reg').some((r) => (r._dirty || r._new) && r._uid !== sel)) {
      showMsg('저장하지 않은 고침이 있습니다. 먼저 저장하거나 다시 조회하세요.', 'warning'); return;
    }
    if (row.live_yn === 'N' && row._bill0) {
      showMsg('기안 전표번호가 존재하면 계산서 삭제가 불가합니다.\n(기안 미 매칭 자료만 삭제 가능)', 'warning'); return;
    }
    setConfirmDlg({
      show: true, type: 'error', message: '삭제하시겠습니까?',
      onOk: async () => {
        closeConfirm();
        setLoading(true);
        try {
          await apiFetchRaw('/api/etax-cret/reg-delete', null, { method: 'POST', body: JSON.stringify({ h_id: filters.h_id, etax_no: row.etax_no, live_yn: row.live_yn }) });
          showMsg(row.live_yn === 'N' ? '삭제되었습니다.' : '사용 해제로 저장되었습니다.', 'success');
          load('reg');
        } catch (e) {
          showMsg('삭제 오류: ' + (e?.message || e), 'error');
          setLoading(false);
        }
      },
    });
  };

  const radio = (name, val, set, opts) => (
    <div className="toolbar-radio-group">
      {opts.map(([v, l]) => (
        <label key={v}><input type="radio" name={name} checked={val === v} onChange={() => set(v)} /><span>{l}</span></label>
      ))}
    </div>
  );
  const cur = res[tab];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: tab === 'reg', save: true, close: true }}
          onButton={(k) => ({ search: () => load(), save: doSave, delete: doDelete, close: () => onClose?.() }[k]?.())}>
          <span className="filter-label">작성일자(월)</span>
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} style={{ ...INPUT_STYLE, width: 120 }} />
          {KW.map(([k, ph]) => (
            <ClearableInput key={k} value={kw[k] || ''} placeholder={ph} className="placeholder-faint"
              onChange={(e) => setKw((p) => ({ ...p, [k]: e.target.value }))} onClear={() => setKw((p) => ({ ...p, [k]: '' }))}
              style={{ ...INPUT_STYLE, width: k === 'no' ? 70 : 110 }} title="맨 앞에 ! 를 넣으면 그 글자가 없는 줄만 보입니다" />
          ))}
          <span className="filter-label">매칭검색</span>{radio('etax_mt', mt, setMt, [['all', '전체'], ['on', '매칭'], ['off', '미매칭']])}
          <span className="filter-label">사용여부</span>{radio('etax_use', use, setUse, [['all', '전체'], ['Y', '사용'], ['N', '미사용']])}
          <span style={{ fontSize: 11, color: '#6b7280' }}>※첫번째 문자에 ! 입력하면 검색 조건 제외 내용만 표시됨.</span>
        </PageToolbar>
      </div>

      <div className="tab-header">
        <button type="button" className={`tab-btn ${tab === 'match' ? 'active' : ''}`} onClick={() => setTab('match')}>매칭 등록</button>
        <button type="button" className={`tab-btn ${tab === 'reg' ? 'active' : ''}`} disabled={!epseAdmin}
          title={epseAdmin ? undefined : '입출금 관리자만 사용할 수 있습니다.'} onClick={() => epseAdmin && setTab('reg')}>계산서 등록</button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px 0', fontSize: 12, flexWrap: 'wrap' }}>
        {tab === 'match' ? (
          <>
            <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }} onClick={doSettle}>매칭정산</button>
            <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }} onClick={() => showMsg(HELP)}>도움말</button>
            <span style={{ color: '#1d4ed8' }}>{status}</span>
            {settled && <span style={{ color: '#b45309' }}>· 매칭정산 결과를 확인하고 [저장]을 누르세요.</span>}
          </>
        ) : (
          <>
            <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }} onClick={doExcelPick}>엑셀등록</button>
            <button type="button" className="tbtn" style={{ padding: '4px 12px', height: 26 }} onClick={() => downloadExcelForm(XHEAD, '전자계산서 엑셀형식')}>엑셀형식 다운로드</button>
            {xcnt !== null && <span>처리건수 <b style={{ background: '#fef08a', padding: '0 8px' }}>{xcnt}</b></span>}
            <span style={{ color: '#1d4ed8' }}>※계산서 삭제를 원하는 경우 사용 체크 해제 후 삭제 버튼을 클릭하면 됩니다.</span>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={onExcelFile} />
          </>
        )}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && cur
          ? <PbGrid spec={spec} data={cur} filter={gridFilter} edit={edit}
              hide={tab === 'reg' ? ['dpte_bill_no', 'etax_dpte_cnt'] : []}
              onRowClick={tab === 'reg' ? (r) => setSel(r._uid) : undefined} selected={tab === 'reg' ? (r) => r._uid === sel : undefined} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>조회 버튼을 눌러 데이터를 조회하세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default EtaxCret;
