/**
 * ShopTmMinorCret – 시간대 등록 (기본환경관리 > 시간대 등록)  [CCSFG 2026-11-12 PB 그대로 다시 만듦]
 * PB 원본: w_shop_tm_minor_cret (ccenvmng.pbl, 창 제목 '마감 시간관리') / 메뉴 m_shop_tm_minor_cret
 * API: backend/master_data/shop_tm_minor_cret_router.py (/api/shop-tm-minor-cret/tab · /save · /delete) · 양식 배치 /api/pbdw/specs
 *   (예전 webCC 화면은 '시간 분류' 한 표 + 왼쪽 매장 선택·분배 — PB 에 없는 분배는 없앰, PB 는 브랜드 공통 'ALL' 만)
 *
 * 관리자 A·본사 H 계정만 (PB open: 아니면 '사용 권한이 없습니다.' 후 닫음)
 * 탭 (PB 순서)
 *  1 시간 관리 d_shop_tm_cret — ID·시간 명칭·시간 분류(목록)·시작·종료 시간(char(6), PB 마스크 ##:##:##)·사용·순서. 이름·분류 필수
 *  2 시간 분류 관리 d_shop_tm_minor_cret — 이름 필수, 새 줄 ID 는 저장 때 자동 번호
 *  위쪽 세부내역(PB cbx_visible, 기본 해제) = IF ID·Memo·Info·등록·수정 칸 보이기 · 전체조회(PB cbx_live, 기본 체크) = 사용 안 하는 줄도
 *  삭제: 저장된 줄은 확인 뒤 바로 지움 (PB ue_delete → ue_save('D'))
 */
import { useWizardTab } from './screenHelp';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { isCcUser } from './ccUser';

const DW = { tm: 'd_shop_tm_cret', mr: 'd_shop_tm_minor_cret' };
const TABS = [['tm', '시간 관리'], ['mr', '시간 분류 관리']];
const DETAIL = ['if_id', 'memo', 'info', 'cret_usrid', 'cret_dt', 'mod_usrid', 'mod_dt'];   // PB cbx_visible 이 켜고 끄는 칸
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });
/** char(6) 'HHMMSS' → 'HH:MM:SS' (시각 입력 칸용 — 서버가 다시 'HHMMSS' 로) */
const hms = (v) => { const s = String(v ?? '').trim(); return /^\d{6}$/.test(s) ? `${s.slice(0, 2)}:${s.slice(2, 4)}:${s.slice(4)}` : s; };
// 입력 칸 — 글자 한도 = varchar 바이트 (SRD 칸 길이 · writecheck sys.columns, 서버 shop_tm_minor_cret_db 와 같게)
const COMMON_EDIT = { live_yn: { check: true }, sort_no: { num: true }, if_id: { maxBytes: 20 }, memo: { maxBytes: 200 }, info: { maxBytes: 200 } };

const ShopTmMinorCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const allowed = isCcUser(user) || ['A', 'H'].includes(user?.ccu_st);   // PB open
  const [tab, setTab] = useState('tm');
  const [live, setLive] = useState(true);       // PB cbx_live (기본 체크)
  const [detail, setDetail] = useState(false);  // PB cbx_visible
  const [specs, setSpecs] = useState({});
  const [res, setRes] = useState({});
  const [sel, setSel] = useState(null);
  const uidRef = useRef(0);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState(allowed ? '' : '사용 권한이 없습니다.');
  const [alertType, setAlertType] = useState(allowed ? 'info' : 'warning');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };

  const cur = res[tab] || null;
  const curRef = useRef(null);
  curRef.current = cur;

  useEffect(() => {
    if (!allowed) return undefined;
    const ctrl = new AbortController();
    apiFetchRaw('/api/pbdw/specs', { dws: Object.values(DW).join(',') }, { signal: ctrl.signal })
      .then((d) => d && setSpecs(d))
      .catch((e) => { if (e?.name !== 'AbortError') showMsg('화면 구성 오류: ' + (e?.message || e), 'error'); });
    return () => ctrl.abort();
  }, [allowed]);

  const load = async (k = tab) => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/shop-tm-minor-cret/tab', { tab: k, h_id: filters.h_id, s_id: filters.s_id, live: live ? 'Y' : 'N' });
      if (!d) return;
      // 원래 키 보관 (PB updatekeyinplace — ID 를 고쳐도 원래 ID 로 찾아 고침)
      const rows = (d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current, _o_tm_id: r.tm_id, _o_tmmr_id: r.tmmr_id,
        tm_fm_tm: hms(r.tm_fm_tm), tm_to_tm: hms(r.tm_to_tm) }))
        // PB sort 'live_yn D sort_no A' (화면 정렬은 끔 — 새 줄이 맨 아래에 남게)
        .sort((a, b) => String(b.live_yn || '').localeCompare(String(a.live_yn || '')) || (a.sort_no ?? -1e9) - (b.sort_no ?? -1e9));
      setRes((p) => ({ ...p, [k]: { ...d, rows, _s_id: filters.s_id } }));
      setSel(null);
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const setRows = (fn) => setRes((p) => ({ ...p, [tab]: { ...p[tab], rows: fn(p[tab]?.rows || []) } }));
  const onChange = (row, k, v) => setRows((rows) => rows.map((r) => (r._uid === row._uid ? { ...r, [k]: v, _dirty: true } : r)));

  // 세부내역: PB 가 숨겨 둔 Info 칸도 같이 보임 (Modify INFO.Visible)
  const spec = useMemo(() => {
    const s = specs[DW[tab]];
    if (!s) return null;
    return { ...s, sort: '', objects: s.objects.map((o) => (detail && ['info', 'info_t'].includes(o.name) ? { ...o, visible: '1' } : o)) };
  }, [specs, tab, detail]);
  const hide = detail ? [] : DETAIL;
  const minorOpts = useMemo(() => (res.tm?.minors || []).map((m) => ({ value: m.tmmr_id, label: m.tmmr_nm })), [res.tm]);
  const edit = useMemo(() => {
    const cols = tab === 'tm'
      ? { tm_id: { maxBytes: 10 }, tm_nm: { maxBytes: 50 }, tmmr_id: { options: minorOpts }, tm_fm_tm: { time: true }, tm_to_tm: { time: true }, ...COMMON_EDIT }
      : { tmmr_id: { maxBytes: 10, when: (r) => !r._new }, tmmr_nm: { maxBytes: 50 }, ...COMMON_EDIT };
    return { cols, onChange };
  }, [tab, minorOpts]);   // eslint-disable-line react-hooks/exhaustive-deps

  const lineOf = (uid) => (curRef.current?.rows || []).findIndex((r) => r._uid === uid) + 1 || '';

  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!cur) { showMsg('먼저 조회하세요.', 'warning'); return; }
    // PB ue_new: h·s = 위쪽 값, 매장 'ALL' · 사용 'Y'(initial)
    const row = { _uid: ++uidRef.current, _new: true, _dirty: true, h_id: filters.h_id, s_id: cur._s_id, shop_id: 'ALL', live_yn: 'Y' };
    setRows((rows) => [...rows, row]);
    setSel(row._uid);
  };

  const doDelete = () => {
    const row = (curRef.current?.rows || []).find((r) => r._uid === sel);
    if (!row) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }
    if (row._new) { setRows((rows) => rows.filter((r) => r._uid !== row._uid)); setSel(null); return; }   // PB: 새 줄은 그냥 지움
    setConfirmDlg({ show: true, type: 'error', message: '삭제하시겠습니까?', onOk: async () => {   // PB f_msg(104)
      closeConfirm();
      setLoading(true);
      try {
        const d = await post('/api/shop-tm-minor-cret/delete', { tab, h_id: filters.h_id, s_id: cur._s_id, row });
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
        const d = await post('/api/shop-tm-minor-cret/save', { tab, h_id: filters.h_id, s_id: cur._s_id, rows });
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

  const switchTab = (k) => {
    const go = () => { setTab(k); setSel(null); };
    if ((curRef.current?.rows || []).some((r) => r._dirty)) {
      setConfirmDlg({ show: true, message: '저장하지 않은 내용이 있습니다. 그래도 바꾸시겠습니까?', onOk: () => { closeConfirm(); go(); } });
    } else go();
  };
  useWizardTab('m_shop_tm_minor_cret', (k) => { if (k !== tab) switchTab(k); });   // [2026-12-03] 도움말 '시간대·취소원인' → 시간·시간 분류 탭

  if (!allowed) {
    return (
      <div style={{ height: '100vh', position: 'relative' }}>
        <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => { setAlertMsg(''); onClose?.(); }} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={(k) => ({ search: () => load(), new: doNew, delete: doDelete, save: doSave, close: () => onClose?.() }[k]?.())}>
        <label className="filter-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} />세부내역
        </label>
        <label className="filter-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />전체조회
        </label>
      </PageToolbar>

      <div className="tab-header">
        {TABS.map(([k, l]) => (
          <button key={k} type="button" className={`tab-btn ${tab === k ? 'active' : ''}`} onClick={() => switchTab(k)}>{l}</button>
        ))}
      </div>

      <div style={{ padding: '6px 8px 0', fontSize: 12, color: '#6b7280' }}>
        {tab === 'tm' ? '시간 분류는 [시간 분류 관리] 탭에서 먼저 등록합니다 · 브랜드 전체 매장이 같이 씁니다'
          : '새 줄의 ID 는 저장할 때 자동으로 매깁니다 · 브랜드 전체 매장이 같이 씁니다'}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 8 }}>
        {spec && cur
          ? <PbGrid spec={spec} data={cur} hide={hide} edit={edit}
              onRowClick={(r) => setSel(r._uid)} selected={(r) => r._uid === sel} noSum={['sort_no']} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>브랜드를 고르고 조회 버튼을 누르세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ShopTmMinorCret;
