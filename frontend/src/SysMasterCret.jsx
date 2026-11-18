/**
 * SysMasterCret – 공용 기준표 등록 화면 틀 (본사 구분 없는 센터 공용 표, PB w_ihr_dw1 한 표 등록)  [CCSFG 2026-11-04]
 * 사용 화면: VanCret(VAN 등록 · PB w_van_cret) · CardInfoCret(카드사 등록 · PB w_card_info_cret)
 *          [2026-11-18] PrinterCret(프린터 장치 등록 · PB w_printer_cret) · CardreaderCret(MSR 장치 등록 · PB w_cardreader_cret) — cfg.hqScope
 * API: backend/master_data/sys_master_cret_router.py (/api/sys-master/{kind}/list · /save) · 양식 배치 /api/pbdw/specs
 *
 * cfg: { kind, dw, edit{칸: PbGrid edit 설정}, keys[], detail[] (세부내역 끄면 숨길 칸 — PB cbx_visible), detailOn, newRow, hint }
 *  - '전체조회'(처음 켜짐, 끄면 사용 중만) · '세부내역' (PB cbx_live · cbx_visible)
 *  - 키 칸도 입력 가능 — 서버가 원래 키로 찾아 고침(PB DataWindow Update)
 *  - [삭제]: 고른 줄, 확인 후 바로 저장(PB ue_delete → ue_save('D'))
 *  - 권한: 관리자 계정(A)만 (PB open '사용 권한이 없습니다.')
 *  - cfg.hqScope: 본사 공용 표(서버가 브랜드·매장 'ALL' 로 저장) — 매장 칸 숨김, 본사만 정함(CC 계정은 브랜드 칸으로 본사 고름), 권한 제한 없음
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { isCcUser } from './ccUser';

const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });

const SysMasterCret = ({ user, onClose, cfg }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const hqScope = !!cfg.hqScope;
  const allowed = hqScope || isCcUser(user) || user?.ccu_st === 'A';
  const [liveAll, setLiveAll] = useState(true);            // PB cbx_live (처음 켜짐)
  const [detail, setDetail] = useState(!!cfg.detailOn);   // PB cbx_visible
  const [spec, setSpec] = useState(null);
  const [data, setData] = useState(null);
  const [selRow, setSelRow] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);
  const base = `/api/sys-master/${cfg.kind}`;

  const hqOf = (f) => f.h_id || user?.h_id || '';
  const scopeOk = (f = filters, quiet = false) => {
    if (!hqScope) return true;
    if (!hqOf(f)) { if (!quiet) showMsg('본사를 선택하세요.', 'warning'); return false; }   // PB f_msg(403)
    return true;
  };
  const scopeArgs = (f = filters) => (hqScope ? { h_id: hqOf(f) } : {});
  const load = async (la = liveAll, f = filters, quiet = false) => {
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }   // PB open 문구
    if (!scopeOk(f, quiet)) { if (hqScope) setData(null); return; }
    setLoading(true);
    try {
      const d = await apiFetch(`${base}/list`, { live_all: la, ...scopeArgs(f) });
      if (d) {
        setData({ ...d, rows: (d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current, _orig: Object.fromEntries(cfg.keys.map((k) => [k, r[k]])) })) });
        setSelRow(null);
      }
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  useEffect(() => {   // PB open → ue_retrieve
    apiFetchRaw('/api/pbdw/specs', { dws: cfg.dw }).then((d) => d && setSpec(d[cfg.dw])).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
    load(liveAll, filters, true);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const firstRef = useRef(true);
  useEffect(() => {   // 본사가 바뀌면 다시 조회 (hqScope 만 — CC 계정이 브랜드 칸으로 다른 본사를 고른 경우)
    if (firstRef.current) { firstRef.current = false; return; }
    if (hqScope) load(liveAll, filters, true);
  }, [filters.h_id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = () => (data?.rows || []).filter((r) => r._new || r._dirty);
  const doSearch = (la = liveAll) => {
    if (dirty().length) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 줄이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?',
        onOk: () => { closeConfirm(); load(la); } });
      return;
    }
    load(la);
  };

  const onEdit = useCallback((row, key, v) => {
    setData((p) => (p ? { ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: v, _dirty: true } : r)) } : p));
  }, []);
  const editCols = useMemo(() => {   // 드롭다운 칸(options: 'dddw') 은 서버가 보낸 목록으로
    const out = {};
    Object.entries(cfg.edit).forEach(([k, v]) => {
      out[k] = v.options === 'dddw' ? { options: Object.entries(data?.dddw?.[k] || {}).map(([value, label]) => ({ value, label })) } : v;
    });
    return out;
  }, [cfg.edit, data]);
  const edit = useMemo(() => ({ onChange: onEdit, cols: editCols }), [onEdit, editCols]);

  const doNew = () => {   // PB ue_new
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    if (!scopeOk()) return;
    if (!data) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = { ...(cfg.newRow || {}), _new: true, _uid: ++uidRef.current };
    setData((p) => ({ ...p, rows: [...p.rows, n] })); setSelRow(n._uid);
  };

  const send = (deletes = []) => {
    const all = data.rows;
    const cols = Object.keys(cfg.edit);
    const rows = dirty().map((r) => ({ _line: all.indexOf(r) + 1, _new: !!r._new, _orig: r._orig || null, ...Object.fromEntries(cols.map((c) => [c, r[c] ?? null])) }));
    return post(`${base}/save`, { rows, deletes, ...scopeArgs() });
  };
  const doSave = () => {
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    if (!data) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = dirty().length;
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({ show: true, message: `${n}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        const d = await send();
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0} · 수정 ${d?.updated ?? 0}건)`, 'success');   // PB f_msg(205)
        await load();
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); setLoading(false); }
    } });
  };
  const doDelete = () => {   // PB ue_delete
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    const r = data?.rows.find((x) => x._uid === selRow);
    if (!r) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }   // PB 문구
    if (r._new) { setData((p) => ({ ...p, rows: p.rows.filter((x) => x._uid !== r._uid) })); setSelRow(null); return; }
    setConfirmDlg({ show: true, type: 'error', message: '삭제하시겠습니까?', onOk: async () => {   // PB f_msg(104)
      closeConfirm(); setLoading(true);
      try {
        setData((p) => ({ ...p, rows: p.rows.filter((x) => x._uid !== r._uid) }));
        const d = await send([r._orig]);
        showMsg(`삭제했습니다. (${d?.deleted ?? 0}건)`, 'success');
        await load();
      } catch (e) { showMsg('삭제 오류: ' + (e?.message || e), 'error'); setLoading(false); }
    } });
  };

  const empty = (t) => <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{t}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters} hideShop={hqScope}
          buttons={{ new: true, search: true, delete: true, save: true, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'new' ? doNew() : b === 'save' ? doSave() : b === 'delete' ? doDelete()
            : b === 'close' ? onClose?.() : null)}>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={liveAll} onChange={(e) => { setLiveAll(e.target.checked); doSearch(e.target.checked); }} />전체조회
          </label>
          {cfg.detail?.length > 0 && (
            <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} />세부내역
            </label>
          )}
        </PageToolbar>
      </div>
      <div style={{ padding: '5px 10px', fontSize: 12, color: '#6b7280', borderBottom: '1px solid #e5e7eb' }}>{cfg.hint}</div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {spec && data
          ? <PbGrid spec={spec} data={data} hide={detail ? [] : (cfg.detail || [])} edit={allowed ? edit : undefined}
              onRowClick={(r) => setSelRow(r._uid)} selected={(r) => r._uid === selRow} />
          : empty('조회 버튼을 눌러 주세요.')}
      </div>
      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default SysMasterCret;
