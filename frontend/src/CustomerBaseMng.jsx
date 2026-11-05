/**
 * CustomerBaseMng – 고객 기본 설정 (고객관리 > 고객 기본 설정)  [CCSFG 2026-10-26]
 * PB 원본: w_customer_base_mng (ccCustomer.pbl) / 메뉴 m_customer_base_mng
 * API: backend/business/customer_base_mng_router.py (/api/customer-base-mng/list · /save)
 *
 * 탭 '포인트 원인' (PB 탭2 '기본환경'은 PB 에서 숨김) — d_customer_use_style_cret
 *  - [조회] 본사의 포인트 원인 전체(정렬 순서). PB 처럼 위 본사를 바꾸면 다시 조회(dw_shop itemchanged)
 *  - [신규] 표 끝에 새 줄(유형 '이벤트적립', 사용 ✔) — ID 를 비우면 저장할 때 'S00001' 꼴로 자동
 *  - [저장] 새 줄 추가 + 고친 줄 수정, [삭제] 고른 줄 확인 후 바로 삭제(새 줄은 그냥 빠짐)
 *  - 칸 길이 = CUSTOMER_USE_STYLE varchar(sys.columns): ID 10 · 명칭 50 · Memo 200
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { apiFetchRaw, useAbort } from './fetchUtils';

const MENU_ID = 'm_customer_base_mng';
const ST_OPTS = [{ value: 'A', label: '이벤트적립' }, { value: 'U', label: '포인트사용' }];
const EDIT_KEYS = ['csus_st', 'csus_nm', 'csus_use_pnt', 'sort_no', 'live_yn', 'memo'];
const dt = (v) => (v ? String(v).replace('T', ' ').slice(0, 19) : '');
// PB d_customer_use_style_cret 보이는 칸 (x 순서)
const COLUMNS = [
  { key: 'csus_id', label: 'ID', width: 90, align: 'center', editable: (r) => !!r._new, maxBytes: 10 },
  { key: 'csus_st', label: '유형', width: 100, type: 'select', editable: true, options: ST_OPTS },
  { key: 'csus_nm', label: '명칭', width: 190, editable: true, maxBytes: 50 },
  { key: 'csus_use_pnt', label: '포인트', width: 90, type: 'num', editable: true, noSum: true },
  { key: 'sort_no', label: '순서', width: 60, type: 'num', editable: true, noSum: true },
  { key: 'live_yn', label: '사용', width: 50, type: 'checkbox', align: 'center' },
  { key: 'memo', label: 'Memo', width: 230, editable: true, maxBytes: 200 },
  { key: 'cret_usrid', label: '등록ID', width: 90, align: 'center' }, { key: 'cret_dt', label: '등록일', width: 140, align: 'center' },
  { key: 'mod_usrid', label: '수정ID', width: 90, align: 'center' }, { key: 'mod_dt', label: '수정일', width: 140, align: 'center' },
];
const numOrNull = (v) => { const s = String(v ?? '').replace(/,/g, '').trim(); if (s === '') return null; const n = Number(s); return Number.isNaN(n) ? v : n; };

const CustomerBaseMng = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [data, setData] = useState([]);
  const [searched, setSearched] = useState(false);
  const [sel, setSel] = useState(null);
  const [loading, setLoading] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null, type: 'confirm' });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const uidRef = useRef(0);
  const dataRef = useRef(data); dataRef.current = data;
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));

  const load = useCallback(async (hId) => {
    const d = await apiFetch('/api/customer-base-mng/list', { h_id: hId });
    if (!d) return null;
    return (d.rows || []).map((r) => ({ ...r, cret_dt: dt(r.cret_dt), mod_dt: dt(r.mod_dt), _orig: r, _uid: ++uidRef.current }));
  }, [apiFetch]);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    setLoading(true);
    try {
      const rows = await load(filters.h_id);
      if (rows) { setData(rows); setSearched(true); setSel(null); }
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  // PB dw_shop itemchanged → 다시 조회
  useEffect(() => { if (filters.h_id) doSearch(); }, [filters.h_id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* PB ue_new: s·shop 'ALL', live_yn 'Y', csus_st 'A' */
  const doNew = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    const row = { csus_id: '', csus_st: 'A', csus_nm: '', live_yn: 'Y', _new: true, _uid: ++uidRef.current };
    setData((p) => [...p, row]); setSearched(true); setSel(row._uid);
  };

  const onCellChange = useCallback((idx, key, value) => {
    const t = dataRef.current[idx];
    if (!t || t[key] === value) return;
    const v = ['csus_use_pnt', 'sort_no'].includes(key) ? numOrNull(value) : value;
    setData((p) => p.map((r) => (r._uid === t._uid ? { ...r, [key]: v, _dirty: true } : r)));
  }, []);

  const post = (body) => apiFetchRaw('/api/customer-base-mng/save', null, { method: 'POST', body: JSON.stringify({ h_id: filters.h_id, ...body }) });
  const reload = async () => { const rows = await load(filters.h_id); if (rows) { setData(rows); setSel(null); } };

  const doSave = () => {
    const list = data.map((r, i) => ({ r, line: i + 1 }))
      .filter(({ r }) => r._new || (r._dirty && EDIT_KEYS.some((k) => (r[k] ?? null) !== (r._orig?.[k] ?? null))));
    if (!list.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({
      show: true, type: 'confirm', message: `${list.length}건을 저장하시겠습니까?`,   // PB f_msg(206)
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const rows = list.map(({ r, line }) => ({ _new: !!r._new, _line: line, s_id: r.s_id, shop_id: r.shop_id, csus_id: r.csus_id,
            ...Object.fromEntries(EDIT_KEYS.map((k) => [k, r[k] ?? null])) }));
          const d = await post({ rows, deletes: [] });
          showMsg(`저장했습니다. (수정 ${d?.updated ?? 0}건 · 추가 ${d?.inserted ?? 0}건)`, 'success');   // PB f_msg(205)
          await reload();
        } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };

  /* PB ue_delete: 새 줄이면 그냥 빼고, 아니면 확인 후 바로 삭제 */
  const doDelete = () => {
    const r = data.find((x) => x._uid === sel);
    if (!r) { showMsg('삭제할 줄을 먼저 누르세요.', 'warning'); return; }
    if (r._new) { setData((p) => p.filter((x) => x._uid !== r._uid)); setSel(null); return; }
    setConfirmDlg({
      show: true, type: 'error', message: `${r.csus_nm || r.csus_id} 을(를) 삭제하시겠습니까?`,   // PB f_msg(104)
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          await post({ rows: [], deletes: [{ s_id: r.s_id, shop_id: r.shop_id, csus_id: r.csus_id }] });
          showMsg('삭제했습니다.', 'success');
          await reload();
        } catch (e) { showMsg('삭제 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }}
        onButton={(k) => (k === 'new' ? doNew() : k === 'search' ? doSearch() : k === 'save' ? doSave()
          : k === 'delete' ? doDelete() : k === 'close' ? onClose?.() : null)} />

      <div className="tab-header">
        <button type="button" className="tab-btn active">포인트 원인</button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid menuId={MENU_ID} gridId="dw_1" columns={COLUMNS} data={data} onCellChange={onCellChange} cancelField="_none"
          onRowClick={(r) => setSel(r._uid)}
          showFooter={false} /* 등록 코드표 — 더할 숫자 없음(CLAUDE.md §26) */
          emptyMessage={searched ? '등록된 포인트 원인이 없습니다. [신규]로 추가하세요.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>

      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default CustomerBaseMng;
