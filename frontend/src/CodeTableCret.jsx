/**
 * CodeTableCret – PB '코드표 등록' 창 공통 화면  [CCSFG 2026-10-28]
 *
 * (h, s, shop, ID) 키 코드표를 표 하나(PbGrid)로 등록하는 PB 창의 공통 동작:
 *  - 브랜드 필수(PB f_msg 402), 매장은 위쪽 매장 그대로, 창을 열면 바로 조회(PB open), '전체조회' = 사용 안 함 포함(PB cbx_live)
 *  - [신규] 줄 추가(ID 비우면 저장 때 서버가 접두어+5자리 채번) → [저장] (이름 필수 PB 문구)
 *  - cfg.exclusive: 한 줄만 Y 인 체크 칸 (PB itemchanged — 예: 단위 '기본')
 *  - cfg.canDelete: [삭제] 확인 후 바로 삭제(PB ue_delete), 새 줄은 화면에서만
 * 서버 공통 저장: backend/master_data/code_cret_common.py
 *  - cfg.hqOnly: 본사 단위 코드표(브랜드 안 고름, s_id·shop_id 'ALL' — 예: 매장 유형)
 * 사용: UnitCret.jsx(단위 등록), GoodsPatternCret.jsx(상품 유형 등록), ShopptCret.jsx(매장 유형 등록), CustomerStyleCret.jsx(방문객 유형 등록)
 *
 * cfg = { dw, api, idCol, nameCol, editCols(PbGrid edit.cols, idCol 은 when 새 줄), newRow(기본값), exclusive?, canDelete?, hqOnly?, liveAllInit?, hint }
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';

const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });

const CodeTableCret = ({ user, onClose, cfg }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [liveAll, setLiveAll] = useState(!!cfg.liveAllInit);   // cbx_live 전체조회 (PB 처음 값 — cfg.liveAllInit, 방문객 유형은 켜짐)
  const [spec, setSpec] = useState(null);
  const [res, setRes] = useState(null);
  const [sel, setSel] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);
  const { idCol, nameCol } = cfg;

  const need = (quiet) => {
    if (!filters.h_id) { if (!quiet) showMsg('본사를 선택하세요.', 'warning'); return false; }   // PB f_msg(403)
    if (!cfg.hqOnly && !filters.s_id) { if (!quiet) showMsg('브랜드를 선택하세요.', 'warning'); return false; }  // PB f_msg(402)
    return true;
  };
  const runSearch = async () => {
    setLoading(true);
    try {
      const d = await apiFetch(`${cfg.api}/list`, cfg.hqOnly ? { h_id: filters.h_id, live_all: liveAll }
        : { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', live_all: liveAll });
      if (!d) return;
      setRes({ ...d, rows: (d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })) }); setSel(null);
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  useEffect(() => {   // PB open → ue_retrieve
    apiFetchRaw('/api/pbdw/specs', { dws: cfg.dw }).then((d) => d && setSpec(d[cfg.dw])).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
    if (need(true)) runSearch();
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = () => (res?.rows || []).filter((r) => r._new || r._dirty);
  const doSearch = () => {
    if (!need()) return;
    if (dirty().length) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 줄이 있습니다. 다시 조회하면 사라집니다. 조회하시겠습니까?',
        onOk: () => { closeConfirm(); runSearch(); } });
      return;
    }
    runSearch();
  };

  const onEdit = useCallback((row, key, v) => {
    setRes((p) => {
      if (!p) return p;
      const nv = key === idCol ? String(v).toUpperCase() : v;
      return { ...p, rows: p.rows.map((r) => {
        if (r._uid === row._uid) return { ...r, [key]: nv, _dirty: true };
        if (key === cfg.exclusive && v === 'Y' && r[key] === 'Y') return { ...r, [key]: 'N', _dirty: true };   // PB itemchanged
        return r;
      }) };
    });
  }, [idCol, cfg.exclusive]);
  const edit = useMemo(() => ({ onChange: onEdit, cols: { ...cfg.editCols, [idCol]: { maxBytes: 10, when: (r) => !!r._new } } }), [onEdit, cfg.editCols, idCol]);

  const doNew = () => {   // PB ue_new
    if (!need()) return;
    if (!res) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const n = { h_id: filters.h_id, s_id: cfg.hqOnly ? 'ALL' : filters.s_id, shop_id: res.args?.shop_id || 'ALL', [idCol]: '', [nameCol]: '', ...cfg.newRow,
      _new: true, _uid: ++uidRef.current };
    setRes((p) => ({ ...p, rows: [...p.rows, n] })); setSel(n._uid);
  };
  const scope = () => ({ h_id: res.args?.h_id, s_id: res.args?.s_id, shop_id: res.args?.shop_id });
  const doSave = () => {
    if (!res) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const ch = dirty();
    if (!ch.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    const blank = ch.find((r) => !String(r[nameCol] || '').trim());
    if (blank) { showMsg(`${res.rows.indexOf(blank) + 1}Line에 이름을 입력하세요!`, 'warning'); setSel(blank._uid); return; }   // PB 문구
    setConfirmDlg({ show: true, message: `${ch.length}건을 저장하시겠습니까?`, onOk: async () => {   // PB f_msg(206)
      closeConfirm(); setLoading(true);
      try {
        const keys = [idCol, ...Object.keys(cfg.editCols)];
        const rows = ch.map((r) => ({ _line: res.rows.indexOf(r) + 1, _new: !!r._new, ...Object.fromEntries(keys.map((k) => [k, r[k] ?? null])) }));
        const d = await post(`${cfg.api}/save`, { ...scope(), rows });
        showMsg(`저장했습니다. (추가 ${d?.inserted ?? 0}건 · 수정 ${d?.updated ?? 0}건)`, 'success');   // PB f_msg(205)
        await runSearch();
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };
  const doDelete = () => {   // PB ue_delete
    const r = res?.rows.find((x) => x._uid === sel);
    if (!r) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }   // PB 문구
    if (r._new) { setRes((p) => ({ ...p, rows: p.rows.filter((x) => x._uid !== r._uid) })); setSel(null); return; }
    setConfirmDlg({ show: true, type: 'error', message: `${r[nameCol] || r[idCol]} 을(를) 삭제하시겠습니까?`, onOk: async () => {   // PB f_msg(104)
      closeConfirm(); setLoading(true);
      try {
        await post(`${cfg.api}/delete`, { ...scope(), [idCol]: r[idCol] });
        showMsg('삭제했습니다.', 'success');
        setRes((p) => ({ ...p, rows: p.rows.filter((x) => x._uid !== r._uid) })); setSel(null);
      } catch (e) { showMsg('삭제 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
    } });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: !!cfg.canDelete, save: true, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'new' ? doNew() : b === 'save' ? doSave() : b === 'delete' ? doDelete()
            : b === 'close' ? onClose?.() : null)}>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={liveAll} onChange={(e) => setLiveAll(e.target.checked)} />전체조회
          </label>
          <span style={{ fontSize: 12, color: '#6b7280' }}>{cfg.hint}</span>
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {spec && res
          ? <PbGrid spec={spec} data={res} edit={edit} onRowClick={(r) => setSel(r._uid)} selected={(r) => r._uid === sel} />
          : <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>브랜드를 고르고 조회 버튼을 눌러 주세요.</div>}
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default CodeTableCret;
