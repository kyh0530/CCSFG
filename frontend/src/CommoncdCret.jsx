/**
 * CommoncdCret – 공통코드 등록 (환경관리 > 공통코드 등록)  [CCSFG 2026-11-04]
 * PB 원본: w_commoncd_cret (ccenvmng.pbl) / 메뉴 m_commoncd_mng — 보이는 탭 2개 (분류 등록·객체 버튼 등록 탭은 PB 숨김)
 * API: backend/master_data/commoncd_cret_router.py (/api/commoncd/codes · /patterns · …/save) · 양식 배치 /api/pbdw/specs
 *
 *  - 공통코드등록(d_common_cret): 모든 칸 입력(키 포함 — 서버가 원래 키로 찾아 고침), Cmnm_id 거르기(PB sle_1, 포함·대문자)
 *    [순위 자동 생성]: PB sort_no 칸 복사(ue_copy) — 보이는 줄 위에서부터 10, 20, …
 *    [삭제]: sys_yn 'Y' 줄은 막음(PB), 지운 줄은 [저장] 때 반영(PB deleteRow → ue_save)
 *  - 공통코드 유형 등록(d_common_pattern_cret): 모든 칸 입력, 삭제 없음(PB)
 *  - 등록·수정 시각·사용자 칸은 서버가 넣으므로 입력 칸이 아님. 본사 칸은 고른 본사로 고정
 *  - 권한: 관리자 계정(A)만 (PB open '사용 권한이 없습니다.')
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { isCcUser } from './ccUser';

const DW_CODE = 'd_common_cret';
const DW_PATTERN = 'd_common_pattern_cret';
// 칸 한도 = COMMON / COMMON_PATTERN varchar 바이트 (sys.columns)
const CODE_EDIT = { s_id: { maxBytes: 10 }, b_id: { maxBytes: 10 }, shop_id: { maxBytes: 10 }, cmnm_id: { maxBytes: 20 }, cmn_id: { maxBytes: 20 },
  cmnp_id: { maxBytes: 20 }, cmn_nm: { maxBytes: 50 }, cmn_value1: { maxBytes: 20 }, cmn_value2: { maxBytes: 20 }, cmn_value3: { maxBytes: 20 },
  cmn_value4: { maxBytes: 20 }, cmn_value5: { maxBytes: 20 }, sys_yn: { check: true }, rlv_tb: { maxBytes: 20 }, rlv_tb_cl: { maxBytes: 20 },
  memo: { maxBytes: 200 }, info: { maxBytes: 200 }, sort_no: { num: true }, live_yn: { check: true } };
const PATTERN_EDIT = { s_id: { maxBytes: 10 }, b_id: { maxBytes: 10 }, shop_id: { maxBytes: 10 }, cmnp_id: { maxBytes: 20 }, cmnp_nm: { maxBytes: 50 },
  cmnm_id: { maxBytes: 20 }, live_yn: { check: true }, if_id: { maxBytes: 20 }, memo: { maxBytes: 200 }, info: { maxBytes: 200 }, sort_no: { num: true } };
const CODE_KEYS = ['s_id', 'shop_id', 'cmnm_id', 'cmn_id', 'cmnp_id'];
const PATTERN_KEYS = ['s_id', 'shop_id', 'cmnp_id'];
const TABS = [{ k: 'code', label: '공통코드등록' }, { k: 'pattern', label: '공통코드 유형 등록' }];
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });

const CommoncdCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const allowed = isCcUser(user) || user?.ccu_st === 'A';
  const [tab, setTab] = useState('code');
  const [kw, setKw] = useState('');   // PB sle_1 Cmnm_id
  const [specs, setSpecs] = useState({});
  const [codes, setCodes] = useState(null);
  const [patterns, setPatterns] = useState(null);
  const [dels, setDels] = useState([]);
  const [selRow, setSelRow] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);
  const keysOf = (t) => (t === 'code' ? CODE_KEYS : PATTERN_KEYS);
  const tagRows = (d, t) => (d ? { ...d, rows: (d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current,
    _orig: Object.fromEntries(keysOf(t).map((k) => [k, r[k]])) })) } : d);

  const load = async (t = tab) => {
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }   // PB open 문구
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      if (t === 'code') {
        const d = await apiFetch('/api/commoncd/codes', { h_id: filters.h_id, s_id: filters.s_id || '' });
        if (d) { setCodes(tagRows(d, 'code')); setDels([]); setSelRow(null); }
      } else {
        const d = await apiFetch('/api/commoncd/patterns', { h_id: filters.h_id });
        if (d) { setPatterns(tagRows(d, 'pattern')); setSelRow(null); }
      }
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: [DW_CODE, DW_PATTERN].join(',') })
      .then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
    if (!allowed) showMsg('사용 권한이 없습니다.', 'warning');
    else if (filters.h_id) load('code');
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const cur = tab === 'code' ? codes : patterns;
  const setCur = tab === 'code' ? setCodes : setPatterns;
  const dirty = () => (cur?.rows || []).filter((r) => r._new || r._dirty);
  const pending = () => dirty().length + (tab === 'code' ? dels.length : 0);
  const doSearch = () => {
    if (pending()) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 줄이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?',
        onOk: () => { closeConfirm(); load(); } });
      return;
    }
    load();
  };
  const changeTab = (k) => {
    if (k === tab) return;
    setTab(k); setSelRow(null);
    if (k === 'pattern' && !patterns && filters.h_id) load('pattern');
    if (k === 'code' && !codes && filters.h_id) load('code');
  };

  const onEdit = useCallback((row, key, v) => {
    setCur((p) => (p ? { ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: v, _dirty: true } : r)) } : p));
  }, [setCur]);
  const edit = useMemo(() => ({ onChange: onEdit, cols: tab === 'code' ? CODE_EDIT : PATTERN_EDIT }), [onEdit, tab]);
  const codeFilter = useMemo(() => {   // PB dw_1.ue_filter — cmnm_id LIKE '%값%' (대문자)
    const k = kw.trim().toUpperCase();
    return (r) => r._new || !k || String(r.cmnm_id || '').toUpperCase().includes(k);
  }, [kw]);

  const doNew = () => {   // PB ue_new
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    if (!cur) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = tab === 'code'
      ? { h_id: filters.h_id, s_id: filters.s_id || 'ALL', shop_id: 'ALL', cmnp_id: '', live_yn: 'Y', sys_yn: 'Y' }
      : { h_id: filters.h_id, s_id: 'ALL', shop_id: 'ALL', live_yn: 'Y' };   // PB: 브랜드별 분배가 없어 ALL
    const row = { ...n, _new: true, _uid: ++uidRef.current };
    setCur((p) => ({ ...p, rows: [...p.rows, row] })); setSelRow(row._uid);
  };

  const doSortNo = () => {   // PB ue_copy(sort_no)
    if (!codes) return;
    setConfirmDlg({ show: true, message: '순위를 첫 라인부터 자동 생성 하시겠습니까?', onOk: () => {   // PB 문구
      closeConfirm();
      const shown = codes.rows.filter(codeFilter);
      const no = new Map(shown.map((r, i) => [r._uid, (i + 1) * 10]));
      setCodes((p) => ({ ...p, rows: p.rows.map((r) => (no.has(r._uid) && r.sort_no !== no.get(r._uid) ? { ...r, sort_no: no.get(r._uid), _dirty: true } : r)) }));
    } });
  };

  const doDelete = () => {   // PB ue_delete — 공통코드 탭만
    if (tab !== 'code') { showMsg('공통코드 유형은 삭제할 수 없습니다.', 'warning'); return; }
    const r = codes?.rows.find((x) => x._uid === selRow);
    if (!r) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }
    if (String(r.sys_yn || '').toUpperCase() === 'Y') { showMsg('시스템으로 설정되어 있어 삭제 할수 없습니다.', 'warning'); return; }   // PB 문구
    setCodes((p) => ({ ...p, rows: p.rows.filter((x) => x._uid !== r._uid) })); setSelRow(null);
    if (!r._new) {
      setDels((p) => [...p, { ...r._orig }]);
      showMsg('목록에서 뺐습니다. [저장]을 눌러야 삭제됩니다.', 'info');
    }
  };

  const doSave = () => {
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    if (!cur) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = pending();
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
    const cols = Object.keys(tab === 'code' ? CODE_EDIT : PATTERN_EDIT);
    const all = cur.rows;
    const rows = dirty().map((r) => ({ _line: all.indexOf(r) + 1, _new: !!r._new, _orig: r._orig || null, ...Object.fromEntries(cols.map((c) => [c, r[c] ?? null])) }));
    setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`, onOk: async () => {
      closeConfirm(); setLoading(true);
      try {
        const d = tab === 'code'
          ? await post('/api/commoncd/codes/save', { h_id: filters.h_id, rows, deletes: dels })
          : await post('/api/commoncd/patterns/save', { h_id: filters.h_id, rows, deletes: [] });
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0} · 수정 ${d?.updated ?? 0} · 삭제 ${d?.deleted ?? 0}건)`, 'success');   // PB f_msg(205)
        await load();
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); setLoading(false); }
    } });
  };

  const empty = (t) => <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{t}</div>;
  const btn = { height: 24, fontSize: 12, padding: '0 8px', border: '1px solid #cbd5e1', borderRadius: 3, background: '#fff', cursor: 'pointer' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'new' ? doNew() : b === 'save' ? doSave() : b === 'delete' ? doDelete()
            : b === 'close' ? onClose?.() : null)}>
          {tab === 'code' && (
            <>
              <ClearableInput value={kw} onChange={(e) => setKw(e.target.value.toUpperCase())} onClear={() => setKw('')} placeholder="Cmnm_id"
                className="placeholder-faint" style={{ ...INPUT_STYLE, width: 160 }} />
              <button type="button" style={btn} onClick={doSortNo}>순위 자동 생성</button>
            </>
          )}
        </PageToolbar>
      </div>

      <div className="tab-header">
        {TABS.map((t) => (<button key={t.k} type="button" className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => changeTab(t.k)}>{t.label}</button>))}
      </div>
      <div style={{ padding: '5px 10px', fontSize: 12, color: '#6b7280', borderBottom: '1px solid #e5e7eb' }}>
        {tab === 'code' ? '브랜드를 비우면 본사의 모든 공통코드가 나옵니다. 시스템(Sys Yn) 코드는 지울 수 없습니다.' : '공통코드 유형은 지울 수 없습니다.'}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {tab === 'code'
          ? (specs[DW_CODE] && codes
            ? <PbGrid spec={specs[DW_CODE]} data={codes} filter={codeFilter} edit={edit} onRowClick={(r) => setSelRow(r._uid)} selected={(r) => r._uid === selRow} />
            : empty('조회 버튼을 눌러 주세요.'))
          : (specs[DW_PATTERN] && patterns
            ? <PbGrid spec={specs[DW_PATTERN]} data={patterns} edit={edit} onRowClick={(r) => setSelRow(r._uid)} selected={(r) => r._uid === selRow} />
            : empty('조회 버튼을 눌러 주세요.'))}
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default CommoncdCret;
