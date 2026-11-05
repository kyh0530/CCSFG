/**
 * ShopSvCret – 슈퍼바이저 관리 (환경관리 > 슈퍼바이저 관리)  [CCSFG 2026-10-29]
 * PB 원본: w_shop_sv_cret (ccshop.pbl) / 메뉴 m_shop_sv_cret — 보이는 탭 '관리 매장 등록' 1개 (부서·지사 등록 탭은 PB 숨김)
 * API: backend/master_data/shop_sv_cret_router.py (/api/shop-sv/users · /shops · /list · /save) · 양식 배치 /api/pbdw/specs
 *
 *  - 왼쪽 슈퍼바이저 계정(d_cc_user_cret_list 의 보이는 칸만)을 누르면 → 오른쪽 그 사람의 관리 매장(d_shop_sv_cret, PB ue_filter),
 *    가운데 본사 사용 중 매장(d_shop_select_rtv)에서 이미 관리하는 매장은 뺌(PB ue_drag_end)
 *  - PB 끌어 놓기(dragdrop·ue_setdata) → 가운데 매장을 눌러 고르고(여러 개) [관리 매장에 넣기 ▶] → [저장]
 *  - [삭제]·[◀ 빼기]: 오른쪽에서 고른 줄 — 저장된 줄은 확인 후 바로 지움(PB ue_delete → ue_save('D'))
 *  - 권한: 관리자·대리점·본사 계정만 (PB open '사용 권한이 없습니다.')
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { isCcUser } from './ccUser';

const DW_USER = 'd_cc_user_cret_list';
const DW_SHOP = 'd_shop_select_rtv';
const DW_SV = 'd_shop_sv_cret';
const USER_KEEP = new Set(['compute_1', 'h_id', 'ccu_id', 'ccu_nm', 'live_yn']);   // PB dw_sv 너비 안에 보이는 칸
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });

const ShopSvCret = ({ user, onClose }) => {
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const allowed = isCcUser(user) || ['A', 'P', 'H'].includes(user?.ccu_st);
  const [specs, setSpecs] = useState({});
  const [users, setUsers] = useState(null);
  const [shops, setShops] = useState(null);
  const [list, setList] = useState(null);
  const [adds, setAdds] = useState([]);           // 넣었지만 저장 안 한 줄
  const [selSv, setSelSv] = useState(null);
  const [midSel, setMidSel] = useState(new Set());
  const [rightSel, setRightSel] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);
  const tag = (rows) => (rows || []).map((r) => ({ ...r, _uid: ++uidRef.current }));
  const searchCtrlRef = useRef(null);
  useEffect(() => () => { searchCtrlRef.current?.abort(); }, []);

  const loadList = async (h, opts) => {
    const d = await apiFetchRaw('/api/shop-sv/list', { h_id: h }, opts);
    setList(d ? { ...d, rows: tag(d.rows) } : null);
  };
  const runSearch = async () => {
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }   // PB open 문구
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    searchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    searchCtrlRef.current = ctrl;
    const opts = { signal: ctrl.signal };
    setLoading(true);
    try {
      const [u, s] = await Promise.all([
        apiFetchRaw('/api/shop-sv/users', { h_id: filters.h_id }, opts),
        apiFetchRaw('/api/shop-sv/shops', { h_id: filters.h_id }, opts),
        loadList(filters.h_id, opts),
      ]);
      const ur = tag(u);
      setUsers({ rows: ur, args: {} }); setShops({ rows: tag(s), args: {} });
      setAdds([]); setMidSel(new Set()); setRightSel(new Set());
      setSelSv((p) => ur.find((r) => r.ccu_id === p?.ccu_id) || ur[0] || null);
    } catch (e) {
      if (e?.name !== 'AbortError') showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally { setLoading(false); }
  };
  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: [DW_USER, DW_SHOP, DW_SV].join(',') })
      .then((d) => d && setSpecs(d)).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
    if (filters.h_id && allowed) runSearch();
    else if (!allowed) showMsg('사용 권한이 없습니다.', 'warning');
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const doSearch = () => {
    if (adds.length) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 매장이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?',
        onOk: () => { closeConfirm(); runSearch(); } });
      return;
    }
    runSearch();
  };

  const userHide = useMemo(() => (specs[DW_USER]?.objects || []).filter((o) => o.band === 'detail' && !USER_KEEP.has(o.name)).map((o) => o.name), [specs]);
  const right = useMemo(() => (list ? { ...list, rows: [...list.rows, ...adds] } : null), [list, adds]);
  const rightFilter = useMemo(() => (r) => !!selSv && r.ccu_id === selSv.ccu_id, [selSv]);
  const midFilter = useMemo(() => {   // PB ue_drag_end — 고른 슈퍼바이저가 이미 관리하는 매장은 뺌
    const have = new Set((right?.rows || []).filter((r) => r.ccu_id === selSv?.ccu_id).map((r) => `${r.s_id}|${r.shop_id}`));
    return (r) => !have.has(`${r.s_id}|${r.shop_id}`);
  }, [right, selSv]);
  const toggle = (set, setter, uid) => { const n = new Set(set); if (n.has(uid)) n.delete(uid); else n.add(uid); setter(n); };
  const pickSv = (r) => { setSelSv(r); setRightSel(new Set()); setMidSel(new Set()); };

  const doAdd = () => {   // PB dragdrop → ue_setdata
    if (!selSv) { showMsg('사용자ID를 선택하세요.', 'warning'); return; }   // PB 문구
    const picked = (shops?.rows || []).filter((r) => midSel.has(r._uid) && midFilter(r));
    if (!picked.length) { showMsg('가운데 전체 매장에서 넣을 매장을 누르세요.', 'warning'); return; }
    setAdds((p) => [...p, ...picked.map((s) => ({ h_id: filters.h_id, s_id: s.s_id, shop_id: s.shop_id, shop_shop_nm: s.shop_nm, sort_no: s.sort_no,
      ccu_id: selSv.ccu_id, live_yn: 'Y', _new: true, _uid: ++uidRef.current }))]);
    setMidSel(new Set());
  };

  const doSave = () => {
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    if (!adds.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({ show: true, message: `${adds.length}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        const d = await post('/api/shop-sv/save', { h_id: filters.h_id,
          adds: adds.map((r) => ({ ccu_id: r.ccu_id, s_id: r.s_id, shop_id: r.shop_id, sort_no: r.sort_no })), deletes: [] });
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0}건)`, 'success');   // PB f_msg(205)
        setAdds([]); await loadList(filters.h_id);
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };

  const doDelete = () => {   // PB ue_delete — 고른 줄 지우고 바로 저장
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    const picked = (right?.rows || []).filter((r) => rightSel.has(r._uid) && rightFilter(r));
    if (!picked.length) { showMsg('오른쪽 관리 매장에서 뺄 매장을 누르세요.', 'warning'); return; }
    const saved = picked.filter((r) => !r._new);
    const dropNew = () => setAdds((p) => p.filter((x) => !rightSel.has(x._uid)));
    if (!saved.length) { dropNew(); setRightSel(new Set()); return; }
    setConfirmDlg({ show: true, type: 'error', message: `관리 매장 ${saved.length}건을 삭제하시겠습니까?`, onOk: async () => {   // PB f_msg(104)
      closeConfirm(); setLoading(true);
      try {
        const d = await post('/api/shop-sv/save', { h_id: filters.h_id, adds: [],
          deletes: saved.map((r) => ({ ccu_id: r.ccu_id, s_id: r.s_id, shop_id: r.shop_id })) });
        dropNew(); setRightSel(new Set());
        showMsg(`삭제했습니다. (${d?.deleted ?? 0}건)`, 'success');
        await loadList(filters.h_id);
      } catch (e) { showMsg('삭제 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };

  const head = { padding: '5px 8px', fontSize: 12, fontWeight: 600, color: '#1d4ed8', borderBottom: '1px solid #e5e7eb', background: '#f8fafc',
    display: 'flex', alignItems: 'center', gap: 6, minHeight: 30, boxSizing: 'border-box' };
  const pane = { minWidth: 0, display: 'flex', flexDirection: 'column', borderRight: '1px solid #e5e7eb' };
  const body = { flex: 1, minHeight: 0, overflow: 'auto' };
  const btn = { height: 24, fontSize: 12, padding: '0 8px', border: '1px solid #cbd5e1', borderRadius: 3, background: '#fff', cursor: 'pointer' };
  const empty = (t) => <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{t}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={(b) => (b === 'search' ? doSearch() : b === 'new' ? showMsg('가운데 전체 매장에서 매장을 누르고 [관리 매장에 넣기 ▶]를 누르세요.', 'info')
          : b === 'save' ? doSave() : b === 'delete' ? doDelete() : b === 'close' ? onClose?.() : null)} />

      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        <div style={{ ...pane, flex: '0 0 380px' }}>
          <div style={head}>슈퍼바이저 계정</div>
          <div style={body}>
            {specs[DW_USER] && users
              ? (users.rows.length ? <PbGrid spec={specs[DW_USER]} data={users} hide={userHide} onRowClick={pickSv} selected={(r) => r._uid === selSv?._uid} />
                : empty('이 본사에 슈퍼바이저 계정이 없습니다. 사용자 등록에서 권한을 슈퍼바이저로 만드세요.'))
              : empty('조회 버튼을 눌러 주세요.')}
          </div>
        </div>
        <div style={{ ...pane, flex: '0 0 300px' }}>
          <div style={head}>※전체 매장 리스트
            <button type="button" style={{ ...btn, marginLeft: 'auto' }} onClick={doAdd}>관리 매장에 넣기 ▶</button>
          </div>
          <div style={body}>
            {specs[DW_SHOP] && shops
              ? <PbGrid spec={specs[DW_SHOP]} data={shops} filter={midFilter} onRowClick={(r) => toggle(midSel, setMidSel, r._uid)} selected={(r) => midSel.has(r._uid)} />
              : empty('')}
          </div>
        </div>
        <div style={{ ...pane, flex: 1, borderRight: 0 }}>
          <div style={head}>※관리 매장 리스트{selSv ? <span style={{ color: '#374151' }}>— {selSv.ccu_nm || selSv.ccu_id}</span> : ''}
            <button type="button" style={{ ...btn, marginLeft: 'auto' }} onClick={doDelete}>◀ 빼기</button>
          </div>
          <div style={body}>
            {specs[DW_SV] && right
              ? <PbGrid spec={specs[DW_SV]} data={right} filter={rightFilter} onRowClick={(r) => toggle(rightSel, setRightSel, r._uid)} selected={(r) => rightSel.has(r._uid)} />
              : empty('')}
          </div>
        </div>
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ShopSvCret;
