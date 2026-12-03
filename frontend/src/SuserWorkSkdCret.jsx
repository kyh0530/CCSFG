/**
 * SuserWorkSkdCret – 근태 기초정보 등록 (근태관리 > 근태 기초정보 등록)  [CCSFG 2026-11-12 PB 그대로 다시 만듦]
 * PB 원본: w_suws_cret (ccsuser_work.pbl) / 메뉴 m_suws_cret → 화면 m_suser_work_skd_cret (ccsfgMenuMap)
 * API: backend/suser_work/suws_pb_router.py (/api/suws-pb/tab · /store/missing · /save · /delete) · 양식 배치 /api/pbdw/specs
 *   (예전 webCC 화면은 일정 등록 한 표뿐이었음 — 그 API /api/suser-work-skd-cret 는 쓰지 않음)
 *
 * 탭 (PB 순서) — 2~4 탭은 관리자·대리점·근태 관리자만 (PB open)
 *  1 일정 등록: d_suws_cret — 브랜드 필수, [신규] 줄 = 위쪽 브랜드·매장, ID 비우면 저장 때 'S00001' 꼴로 매김. 저장된 줄은 삭제 불가
 *     바탕색·글씨색 칸 더블클릭 = 색 고르기 (PB f_focus_Color)
 *  2 휴무 조견표 등록: 조견표 등록(위쪽 '유형'으로 거름, [신규]는 유형 필수) / 매장 등록([신규] = 휴무 유형이 없는 매장을 가져옴)
 *  3 근태 부가정보 등록: 계정유형·고용형태·직종·직책·재직 — ERP ID·명칭 필수
 *  4 인건비 부가정보 등록: 기타 인건비 — 저장된 줄 삭제 불가 (PB)
 *  전체조회 = 사용 안 하는 줄도 보기 (일정·부가정보 탭)
 */
import { useWizardTab } from './screenHelp';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { pbColorToCss, cssToPbColor } from './formatUtils';
import { isCcUser } from './ccUser';

const DW = { skd: 'd_suws_cret', env: 'd_common_suser_env_cret', store: 'd_suser_env_cret', attb: 'd_common_suser_style_cret', extra: 'd_common_suser_style_cret' };
const TABS = [['skd', '일정 등록'], ['env', '휴무 조견표 등록'], ['attb', '근태 부가정보 등록'], ['extra', '인건비 부가정보 등록']];
const ATTBS = [['SUSER_STYLE', '계정유형'], ['SUSER_ATTB1', '고용형태'], ['SUSER_ATTB2', '직종'], ['SUSER_ATTB3', '직책'], ['SUSER_ATTB4', '재직']];
const isY = (v) => String(v || '').toUpperCase() === 'Y';
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });
/** PB 코드표 values "표시\t값/…" → 목록 칸 선택지 */
const optsOf = (spec, col) => {
  const c = (spec?.columns || []).find((x) => x.name === col);
  return String(c?.values || '').split('/').filter(Boolean).map((p) => { const [l, v] = p.split('\t'); return { value: v ?? l, label: l }; });
};
// 입력 칸 — 글자 한도 = varchar 바이트 (writecheck sys.columns, 서버 suws_pb_db 와 같게)
const CMN_EDIT = { sort_no: { num: true }, live_yn: { check: true }, memo: { maxBytes: 200 } };

const SuserWorkSkdCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const canAdmin = isCcUser(user) || ['A', 'P'].includes(user?.ccu_st) || isY(user?.suw_admin_yn);   // PB open
  const [tab, setTab] = useState('skd');
  const [envMode, setEnvMode] = useState('env');   // PB rb_1 조견표 등록 / rb_2 매장 등록(store)
  const [attb, setAttb] = useState('SUSER_STYLE');
  const [live, setLive] = useState(false);   // PB cbx_live 전체조회
  const [pattern, setPattern] = useState('');   // PB dw_cmnp_ts 유형
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});   // { [key]: data }
  const [sel, setSel] = useState(null);
  const uidRef = useRef(0);
  const colorRef = useRef(null);
  const colorTarget = useRef(null);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const key = tab === 'env' ? envMode : tab;   // 'skd' | 'env' | 'store' | 'attb' | 'extra'
  const cur = res[key] || null;
  const curRef = useRef(null);
  curRef.current = cur;

  useEffect(() => {
    const ctrl = new AbortController();
    apiFetchRaw('/api/pbdw/specs', { dws: [...new Set(Object.values(DW))].join(',') }, { signal: ctrl.signal })
      .then((d) => d && setSpecs(d))
      .catch((e) => { if (e?.name !== 'AbortError') showMsg('화면 구성 오류: ' + (e?.message || e), 'error'); });
    return () => ctrl.abort();
  }, []);

  const load = async (k = key, a = attb) => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (k === 'skd' && !filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/suws-pb/tab', { tab: k, h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL',
        live: live ? 'Y' : 'N', attb: a });
      if (!d) return;
      // 원래 키·시각 보관 (PB updatekeyinplace — 키를 고쳐도 원래 키로 찾아 고침)
      const rows = (d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current, _o_suws_id: r.suws_id, _o_cmn_id: r.cmn_id, _o_cmnp_id: r.cmnp_id,
        _o_suws_fm_tm: r.suws_fm_tm, _o_suws_to_tm: r.suws_to_tm }));
      setRes((p) => ({ ...p, [k]: { ...d, rows, _attb: a } }));
      setSel(null);
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };
  // PB selectionchanged — 탭을 처음 열 때 불러옴 (일정 등록은 [조회]로)
  useEffect(() => {
    if (key !== 'skd' && filters.h_id && !res[key]) load(key);
  }, [key]);   // eslint-disable-line react-hooks/exhaustive-deps

  const setRows = (fn) => setRes((p) => ({ ...p, [key]: { ...p[key], rows: fn(p[key]?.rows || []) } }));
  const onChange = (row, k, v) => setRows((rows) => rows.map((r) => (r._uid === row._uid ? { ...r, [k]: v, _dirty: true } : r)));

  const spec = specs[DW[key]] ? { ...specs[DW[key]], sort: '' } : null;
  const patOpts = useMemo(() => (cur?.patterns || res.env?.patterns || res.store?.patterns || []).map((p) => ({ value: p.cmnp_id, label: p.cmnp_nm })),
    [cur, res.env, res.store]);
  const edit = useMemo(() => {
    let cols;
    if (key === 'skd') {
      cols = { suws_id: { maxBytes: 10 }, suws_nm: { maxBytes: 50 }, suws_prt_nm: { maxBytes: 50 }, live_yn: { check: true }, sort_no: { num: true },
        suws_st: { options: optsOf(spec, 'suws_st') }, suws_time_mod_yn: { check: true }, suws_dp_yn: { check: true },
        suws_pay_yn: { check: { on: 'N', off: 'Y' } }, suws_work_day: { options: optsOf(spec, 'suws_work_day') },
        suws_fm_tm: { time: true }, suws_to_tm: { time: true }, if_id: { maxBytes: 20 }, memo: { maxBytes: 200 } };
    } else if (key === 'env') {
      cols = { cmn_id: { maxBytes: 20 }, cmn_value1: { maxBytes: 20 }, cmn_value2: { maxBytes: 20 }, ...CMN_EDIT };
    } else if (key === 'store') {
      cols = { sue_rest_st: { options: patOpts }, memo: { maxBytes: 200 } };
    } else {
      cols = { cmn_id: { maxBytes: 20 }, cmn_nm: { maxBytes: 50 }, cmn_value1: { check: true }, ...CMN_EDIT };
    }
    return { cols, onChange };
  }, [key, spec, patOpts]);   // eslint-disable-line react-hooks/exhaustive-deps

  // PB dw_2.ue_filter — 조견표는 위쪽 유형으로
  const filter = useMemo(() => (key === 'env' && pattern ? (r) => r.cmnp_id === pattern || r._new : undefined), [key, pattern]);
  const visible = () => (curRef.current?.rows || []).filter((r) => !filter || filter(r));
  const lineOf = (uid) => visible().findIndex((r) => r._uid === uid) + 1 || '';

  // PB doubleclicked suws_dp_color·_text → 색 고르기
  const onCellDblClick = (row, k) => {
    if (key !== 'skd' || !['suws_dp_color', 'suws_dp_color_text'].includes(k)) return;
    colorTarget.current = { uid: row._uid, k };
    const el = colorRef.current;
    if (!el) return;
    el.value = pbColorToCss(row[k]) || (k === 'suws_dp_color' ? '#ffffff' : '#000000');
    el.click();
  };

  const doNew = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    const base = { _uid: ++uidRef.current, _new: true, _dirty: true, h_id: filters.h_id };
    if (key === 'skd') {
      if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }   // PB f_msg(402)
      const row = { ...base, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', suws_id: '', suws_st: 'A', suws_dp_color: 16777215,
        suws_dp_color_text: 0, live_yn: 'Y', suws_dp_yn: 'N', suws_time_mod_yn: 'N', suws_pay_yn: 'Y' };   // PB initial
      setRes((p) => ({ ...p, skd: { ...(p.skd || { dw: DW.skd, dddw: {} }), rows: [...(p.skd?.rows || []), row] } }));
      setSel(row._uid);
    } else if (key === 'env') {
      if (!pattern) { showMsg('조견표 유형을 선택하세요.', 'warning'); return; }   // PB 문구
      const row = { ...base, s_id: 'ALL', shop_id: 'ALL', cmnm_id: 'SUSER_ENV', cmnp_id: pattern, live_yn: 'Y', sys_yn: 'Y' };
      setRows((rows) => [...rows, row]); setSel(row._uid);
    } else if (key === 'store') {
      setLoading(true);
      try {
        const d = await apiFetch('/api/suws-pb/store/missing', { h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' });
        if (!d) return;
        const have = new Set((curRef.current?.rows || []).map((r) => `${r.s_id}|${r.shop_id}`));
        const add = (d.rows || []).filter((r) => !have.has(`${r.s_id}|${r.shop_id}`)).map((r) => ({ ...r, _uid: ++uidRef.current, _new: true, _dirty: true }));
        if (!add.length) { showMsg('신규 매장이 없습니다.', 'info'); return; }   // PB 문구
        setRes((p) => ({ ...p, store: { ...(p.store || { dw: DW.store, dddw: {} }), rows: [...add, ...(p.store?.rows || [])] } }));
      } catch (e) {
        showMsg('조회 오류: ' + (e?.message || e), 'error');
      } finally {
        setLoading(false);
      }
    } else {
      const row = { ...base, s_id: 'ALL', shop_id: 'ALL', cmnm_id: key === 'extra' ? 'EXTRA_SALARY' : attb, cmnp_id: '1', live_yn: 'Y', sys_yn: 'Y', cmn_value1: 'Y' };
      setRes((p) => ({ ...p, [key]: { ...(p[key] || { dw: DW[key], dddw: {} }), rows: [...(p[key]?.rows || []), row] } }));
      setSel(row._uid);
    }
  };

  const doDelete = () => {
    const row = (curRef.current?.rows || []).find((r) => r._uid === sel);
    if (!row) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }   // PB 문구
    if (row._new) { setRows((rows) => rows.filter((r) => r._uid !== row._uid)); setSel(null); return; }
    if (key === 'skd' || key === 'extra') { showMsg('삭제할 수 없습니다.', 'warning'); return; }   // PB f_msg(603)
    setConfirmDlg({ show: true, type: 'error', message: '삭제하시겠습니까?', onOk: async () => {
      closeConfirm();
      setLoading(true);
      try {
        const d = await post('/api/suws-pb/delete', { tab: key, h_id: filters.h_id, attb, row });
        if (!d) return;
        showMsg('삭제했습니다.', 'success');
        await load();
      } catch (e) {
        showMsg('삭제 오류: ' + (e?.message || e), 'error');
      } finally {
        setLoading(false);
      }
    } });
  };

  const doSave = () => {
    const rows = (curRef.current?.rows || []).filter((r) => r._dirty).map((r) => ({ ...r, _line: lineOf(r._uid) }));
    if (!rows.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({ show: true, message: `${rows.length}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm();
      setLoading(true);
      try {
        const d = await post('/api/suws-pb/save', { tab: key, h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', attb, rows });
        if (!d) return;
        showMsg(`저장했습니다. (새 줄 ${d.inserted}건 · 고친 줄 ${d.updated}건)`, 'success');
        await load();
      } catch (e) {
        showMsg('저장 오류: ' + (e?.message || e), 'error');
      } finally {
        setLoading(false);
      }
    } });
  };

  const switchKey = (fn) => {
    if ((curRef.current?.rows || []).some((r) => r._dirty)) {
      setConfirmDlg({ show: true, message: '저장하지 않은 내용이 있습니다. 그래도 바꾸시겠습니까?', onOk: () => { closeConfirm(); fn(); } });
    } else fn();
  };
  useWizardTab('m_suws_cret', (k) => { if (k !== tab && (k === 'skd' || canAdmin)) switchKey(() => { setTab(k); setSel(null); }); });   // [2026-12-03] 도움말 → 탭(2~4 탭은 관리자만, PB open)

  const radio = (name, val, set, list) => (
    <div className="toolbar-radio-group">
      {list.map(([v, l]) => (
        <label key={v}><input type="radio" name={name} checked={val === v} onChange={() => set(v)} /><span>{l}</span></label>
      ))}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={(k) => ({ search: () => load(), new: doNew, delete: doDelete, save: doSave, close: () => onClose?.() }[k]?.())}>
        <label className="filter-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />전체조회
        </label>
      </PageToolbar>

      <div className="tab-header">
        {TABS.map(([k, l]) => {
          const dis = k !== 'skd' && !canAdmin;
          return (
            <button key={k} type="button" className={`tab-btn ${tab === k ? 'active' : ''}`} disabled={dis}
              title={dis ? '관리자·대리점·근태 관리자 계정만 쓸 수 있습니다.' : undefined}
              onClick={() => switchKey(() => { setTab(k); setSel(null); })}>{l}</button>
          );
        })}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px 0', fontSize: 12, flexWrap: 'wrap' }}>
        {tab === 'skd' && <span style={{ color: '#6b7280' }}>바탕색·글씨색 칸을 두 번 누르면 색을 고릅니다 · ID 를 비우면 저장할 때 자동으로 매깁니다</span>}
        {tab === 'env' && (
          <>
            {radio('env_mode', envMode, (v) => switchKey(() => { setEnvMode(v); setSel(null); }), [['env', '조견표 등록'], ['store', '매장 등록']])}
            {envMode === 'env' && (
              <>
                <span>유형:</span>
                <select value={pattern} onChange={(e) => setPattern(e.target.value)} style={{ ...INPUT_STYLE, width: 160 }}>
                  <option value="">전체</option>
                  {patOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </>
            )}
            {envMode === 'store' && <span style={{ color: '#6b7280' }}>[신규] = 휴무 유형이 없는 매장을 가져옵니다</span>}
          </>
        )}
        {tab === 'attb' && (
          <>
            {radio('attb', attb, (v) => switchKey(() => { setAttb(v); load('attb', v); }), ATTBS)}
            <span style={{ color: '#6b7280' }}>※모든 데이터는 본사 통합입니다.</span>
          </>
        )}
        {tab === 'extra' && (
          <>
            {radio('extra', 'EXTRA_SALARY', () => {}, [['EXTRA_SALARY', '기타 인건비']])}
            <span style={{ color: '#6b7280' }}>※모든 데이터는 본사 통합입니다.</span>
          </>
        )}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && cur
          ? <PbGrid spec={spec} data={cur} filter={filter} edit={edit} onCellDblClick={onCellDblClick}
              onRowClick={(r) => setSel(r._uid)} selected={(r) => r._uid === sel} noSum={['sort_no', 'suws_dp_color', 'suws_dp_color_text', 'suws_work_day']} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{tab === 'skd' ? '브랜드를 고르고 조회 버튼을 누르세요.' : '불러오는 중이거나 조회 버튼을 누르세요.'}</div>}
      </div>
      <input ref={colorRef} type="color" style={{ position: 'absolute', left: -9999, width: 1, height: 1 }}
        onChange={(e) => {
          const t = colorTarget.current; const n = cssToPbColor(e.target.value);
          if (t && n !== null) setRes((p) => ({ ...p, skd: { ...p.skd, rows: p.skd.rows.map((r) => (r._uid === t.uid ? { ...r, [t.k]: n, _dirty: true } : r)) } }));
        }} />

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SuserWorkSkdCret;
