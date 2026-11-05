/**
 * BsnCloseCret – 마감 관리 공용 화면 틀 (탭 '매장별 마감 관리' · '월별 마감 현황' + 화면별 추가 탭)  [CCSFG 2026-11-05]
 * 사용 화면: BsnCloseSuw(근태 마감 관리 · PB w_bsn_close_suw) · BsnClose(등록 마감 관리 · PB w_bsn_close — 발주 미수 마감관리 탭 추가)
 * API: cfg.api + /day · /day/save · /month · /month/save (backend/business/bsn_close_db.py 공용) · 양식 배치 /api/pbdw/specs
 *
 * cfg = { api, dwDay, dwMonth, stCol(매장별 탭에서 바꾸는 칸), dayCols(shopOptions) → PbGrid edit.cols, rowOut(row) → 저장 값,
 *         newRow → 새 줄 기본값, dayNote, dblMsg, extra?: { k, label, Comp } (ref: search·save·del·pending·newRow) }
 *  - 매장별 마감 관리: 날짜 하나의 매장별 마감 줄, 상태 칸 더블클릭 = 이 줄~끝 같은 값(PB doubleclicked), [신규]는 브랜드 필수(PB 402)
 *  - 월별 마감 현황: 매장 × 날짜 칸을 누르면 해제 ↔ 마감(빈 칸은 해제, PB clicked)
 *      PB 날짜 머리 클릭(전 매장 마감/해제) → [마감/해제] 고르고 날짜 고른 뒤 [전 매장 적용]
 *  - 권한: 관리자·대리점·본사 계정만 (PB open '사용 권한이 없습니다.')
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { isCcUser } from './ccUser';

export const P = 'bs_bsn_close_';
const DAY_COLS = Array.from({ length: 31 }, (_, i) => `suws_dt_${String(i + 1).padStart(2, '0')}`);
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });

const BsnCloseCret = ({ user, onClose, cfg }) => {
  const { dwDay: DW_DAY, dwMonth: DW_MONTH, api: API, stCol } = cfg;
  const TABS = [{ k: 'day', label: '매장별 마감 관리' }, { k: 'month', label: '월별 마감 현황' }, ...(cfg.extra ? [cfg.extra] : [])];
  const extraRef = useRef(null);
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const allowed = isCcUser(user) || ['A', 'P', 'H'].includes(user?.ccu_st);
  const [tab, setTab] = useState('day');
  const [day, setDay] = useState(today());            // PB em_fm
  const [ym, setYm] = useState(today().slice(0, 7));  // PB em_month (이번 달)
  const [bulkVal, setBulkVal] = useState('마감');      // PB rb_1 마감(처음) / rb_2 해제
  const [bulkDay, setBulkDay] = useState(1);
  const [specs, setSpecs] = useState({});
  const [dayData, setDayData] = useState(null);
  const [monthData, setMonthData] = useState(null);
  const [selRow, setSelRow] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);

  const scope = () => ({ h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' });
  const load = async (t = tab) => {
    if (t === cfg.extra?.k) { extraRef.current?.search(); return; }
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }   // PB open 문구
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    setLoading(true);
    try {
      if (t === 'day') {
        const d = await apiFetch(`${API}/day`, { ...scope(), day });
        if (d) { setDayData({ ...d, rows: d.rows.map((r) => ({ ...r, _uid: ++uidRef.current })) }); setSelRow(null); }
      } else {
        const d = await apiFetch(`${API}/month`, { ...scope(), ym });
        if (d) {
          setMonthData({ ...d, rows: d.rows.map((r) => ({ ...r, _uid: ++uidRef.current, _orig: Object.fromEntries(DAY_COLS.map((c) => [c, r[c]])) })) });
          setBulkDay(1);
        }
      }
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: [DW_DAY, DW_MONTH].join(',') })
      .then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
    if (!allowed) showMsg('사용 권한이 없습니다.', 'warning');
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── 매장별 마감 관리 ──
  const dayDirty = () => (dayData?.rows || []).filter((r) => r._new || r._dirty);
  const monthChanges = () => (monthData?.rows || []).flatMap((r) => DAY_COLS.map((c, i) => ({ r, c, day: i + 1 }))
    .filter(({ r: x, c }) => (x[c] || '') !== (x._orig?.[c] || '') && i0(x, c)))
    .map(({ r, c, day: d }) => ({ s_id: r.s_id, shop_id: r.shop_id, day: d, value: r[c] }));
  const i0 = (r, c) => Number(c.slice(-2)) <= Number(r.max_day || 31);
  const pending = () => (tab === 'day' ? dayDirty().length : tab === 'month' ? monthChanges().length : (extraRef.current?.pending() || 0));

  const doSearch = () => {
    if (pending()) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 내용이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?',
        onOk: () => { closeConfirm(); load(); } });
      return;
    }
    load();
  };
  const changeTab = (k) => { if (k !== tab) { setTab(k); setSelRow(null); } };

  const onDayEdit = useCallback((row, key, v) => {
    setDayData((p) => (p ? { ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: v, _dirty: true } : r)) } : p));
  }, []);
  const dayRef = useRef(null);
  dayRef.current = dayData;
  const onDayDbl = useCallback((row, key) => {   // PB doubleclicked — 마감해제 칸: 이 줄~끝 같은 값
    if (!cfg.dblMsg || key !== stCol || !dayRef.current) return;
    const i = dayRef.current.rows.findIndex((r) => r._uid === row._uid);
    const n = dayRef.current.rows.length;
    setConfirmDlg({ show: true, message: `${i + 1}라인 ~~ ${n}라인의 ${cfg.dblMsg}를 바꾸시겠습니까?`, onOk: () => {   // PB 문구
      closeConfirm();
      setDayData((q) => ({ ...q, rows: q.rows.map((r, j) => (j >= i && r[key] !== row[key] ? { ...r, [key]: row[key], _dirty: true } : r)) }));
    } });
  }, []);
  const shopOptions = useMemo(() => Object.entries(dayData?.dddw?.[`${P}shop_id`] || {}).map(([value, label]) => ({ value, label })), [dayData]);
  const dayEdit = useMemo(() => ({ onChange: onDayEdit, onDblClick: onDayDbl, cols: cfg.dayCols(shopOptions) }), [onDayEdit, onDayDbl, shopOptions, cfg]);

  const doNew = () => {   // PB ue_new (매장별 탭만)
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    if (tab === cfg.extra?.k) { extraRef.current?.newRow(); return; }
    if (tab !== 'day') { showMsg('월별 마감 현황은 칸을 눌러 바꿉니다.', 'info'); return; }
    if (!dayData) { showMsg('먼저 조회하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }   // PB f_msg(402)
    const sh = filters.shop_id && filters.shop_id !== 'ALL' ? filters.shop_id : '';
    const n = { [`${P}h_id`]: filters.h_id, [`${P}s_id`]: filters.s_id, [`${P}shop_id`]: sh, [`${P}bsn_dt`]: dayData.args?.fm_dt,
      [`${P}bbc_ccu_id`]: user?.username || '', ...cfg.newRow, _new: true, _uid: ++uidRef.current };
    setDayData((p) => ({ ...p, rows: [...p.rows, n] })); setSelRow(n._uid);
  };

  // ── 월별 마감 현황 ──
  const onMonthCell = (row, col) => {   // PB dw_2.clicked — 해제 → 마감, 그 밖(마감·빈 칸) → 해제
    const c = String(col || '').toLowerCase();
    if (!DAY_COLS.includes(c) || !i0(row, c)) return;
    setMonthData((p) => ({ ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [c]: r[c] === '해제' ? '마감' : '해제' } : r)) }));
  };
  const doBulk = () => {   // PB 날짜 머리 클릭
    if (!monthData?.rows?.length) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const c = DAY_COLS[bulkDay - 1];
    setConfirmDlg({ show: true, message: `${ym.slice(5)}월 ${pad(bulkDay)}일의 데이터를 전부 ${bulkVal === '마감' ? '마감' : '마감 해제'} 하시겠습니까?`, onOk: () => {   // PB 문구
      closeConfirm();
      setMonthData((p) => ({ ...p, rows: p.rows.map((r) => (i0(r, c) ? { ...r, [c]: bulkVal } : r)) }));
    } });
  };
  const maxDay = Number(monthData?.rows?.[0]?.max_day || 31);

  const doSave = () => {
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    if (tab === cfg.extra?.k) { extraRef.current?.save(); return; }
    const n = pending();
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        let d;
        if (tab === 'day') {
          const all = dayData.rows;
          const rows = dayDirty().map((r) => ({ _line: all.indexOf(r) + 1, _new: !!r._new, s_id: r[`${P}s_id`], shop_id: r[`${P}shop_id`], ...cfg.rowOut(r) }));
          d = await post(`${API}/day/save`, { h_id: filters.h_id, day: dayData.args?.fm_dt || day, rows });
        } else {
          d = await post(`${API}/month/save`, { h_id: filters.h_id, ym: (monthData.args?.fm_dt || ym).slice(0, 7), changes: monthChanges() });
        }
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0} · 수정 ${d?.updated ?? 0}건)`, 'success');   // PB f_msg(205)
        await load();
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); setLoading(false); }
    } });
  };

  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '5px 10px', borderBottom: '1px solid #e5e7eb', fontSize: 12 };
  const note = { color: '#1d4ed8' };
  const btn = { height: 26, fontSize: 12, padding: '0 10px', border: '1px solid #cbd5e1', borderRadius: 3, background: '#fff', cursor: 'pointer' };
  const empty = (t) => <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{t}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: true, search: true, save: true, close: true, delete: !!cfg.extra && tab === cfg.extra.k }}
        onButton={(b) => (b === 'search' ? doSearch() : b === 'new' ? doNew() : b === 'save' ? doSave() : b === 'delete' ? extraRef.current?.del()
          : b === 'close' ? onClose?.() : null)} />
      <div className="tab-header">
        {TABS.map((t) => (<button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => changeTab(t.k)}>{t.label}</button>))}
      </div>

      {cfg.extra && <div style={{ display: tab === cfg.extra.k ? 'flex' : 'none', flex: 1, minHeight: 0, flexDirection: 'column' }}>
        <cfg.extra.Comp ref={extraRef} user={user} filters={filters} allowed={allowed} active={tab === cfg.extra.k}
          showMsg={showMsg} setConfirmDlg={setConfirmDlg} closeConfirm={closeConfirm} setLoading={setLoading} />
      </div>}
      {tab === cfg.extra?.k ? null : tab === 'day' ? (
        <>
          <div style={box}>
            <label>마감일자 <input type="date" value={day} onChange={(e) => setDay(e.target.value)} style={{ ...INPUT_STYLE, width: 140 }} /></label>
            <span style={note}>{cfg.dayNote}</span>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            {specs[DW_DAY] && dayData
              ? <PbGrid spec={specs[DW_DAY]} data={dayData} edit={allowed ? dayEdit : undefined} onRowClick={(r) => setSelRow(r._uid)} selected={(r) => r._uid === selRow} />
              : empty('날짜를 고르고 조회 버튼을 눌러 주세요.')}
          </div>
        </>
      ) : (
        <>
          <div style={box}>
            <label>월 <input type="month" value={ym} onChange={(e) => setYm(e.target.value)} style={{ ...INPUT_STYLE, width: 130 }} /></label>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 8 }}>
              {['마감', '해제'].map((v) => (
                <label key={v} style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <input type="radio" name="bulkVal" checked={bulkVal === v} onChange={() => setBulkVal(v)} />{v}
                </label>
              ))}
              <select value={bulkDay} onChange={(e) => setBulkDay(Number(e.target.value))} style={{ ...INPUT_STYLE, width: 70 }}>
                {Array.from({ length: maxDay }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}일</option>)}
              </select>
              <button type="button" style={btn} onClick={doBulk}>전 매장 적용</button>
            </span>
            <span style={note}>칸을 누르면 마감 ↔ 해제가 바뀝니다. 바꾼 뒤 [저장]하세요. {monthData ? `(바꾼 칸 ${monthChanges().length}개)` : ''}</span>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            {specs[DW_MONTH] && monthData
              ? (monthData.rows.length ? <PbGrid spec={specs[DW_MONTH]} data={monthData} onCellClick={onMonthCell} />
                : empty('조회 결과가 없습니다. (본사 마감 자료가 없으면 매장도 나오지 않습니다)'))
              : empty('월을 고르고 조회 버튼을 눌러 주세요.')}
          </div>
        </>
      )}

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default BsnCloseCret;
