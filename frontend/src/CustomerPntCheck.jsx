/**
 * CustomerPntCheck – 고객포인트 검증 (환경관리 > 고객포인트 검증)  [CCSFG 2026-11-05]
 * PB 원본: w_customer_pnt_check (ccCustomer.pbl) / 메뉴 m_cs_pnt_check — 개발자용 포인트 정비 도구
 * API: 고객 찾기 공용 /api/customer-pick/customers · /api/customer-pnt-check/detail · /recompute · /save (backend/business/customer_pnt_check_router.py)
 *
 *  - 아이디 CC·CCSFG 주인 계정만 (ccUser.isCcOwner — 서버도 403)
 *  - 왼쪽: 고객 찾기(고객명·전화번호·고객ID — 서버 검색, 가린 값). 줄을 누르면 오른쪽에 그 고객
 *  - 오른쪽 위: 고객 적립·사용·유효 포인트(고칠 수 있음) / 아래: 포인트 내역(d_customer_entry_pnt_check_detail — 적립·사용·누적·유효·사용·Memo)
 *  - [포인트 검수](PB cb_3): 고른 고객의 내역을 다시 계산해 바뀐 칸을 채움 → 확인 후 [저장] (바뀐 칸만 저장)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { numFmt } from './formatUtils';
import { isCcOwner } from './ccUser';

const DW = 'd_customer_entry_pnt_check_detail';
const SHOW_W = 4722;   // 내역 표에서 이 앞의 칸만 (뒤쪽은 PB 원본 편집용 칸)
const E_EDIT = ['cse_add_pnt', 'cse_use_pnt', 'cse_acc_pnt', 'cse_avb_pnt', 'live_yn', 'memo'];
const C_EDIT = [['cs_add_pnt', '적립 포인트'], ['cs_use_pnt', '사용 포인트'], ['cs_avb_pnt', '유효 포인트']];
const CS_COLS = [
  { key: 'cs_id', label: 'ID', width: 80 },
  { key: 'cs_nm', label: '고객명', width: 80 },
  { key: 'cs_mst_tel', label: '전화번호', width: 110 },
  { key: 'cs_avb_pnt', label: '유효 포인트', width: 80, type: 'num', noSum: true },
];
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });
const same = (a, b) => String(a ?? '') === String(b ?? '') || (a !== '' && b !== '' && a != null && b != null && !isNaN(a) && !isNaN(b) && Number(a) === Number(b));

const CustomerPntCheck = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const allowed = isCcOwner(user);
  const [kw, setKw] = useState({ nm: '', tel: '', id: '' });
  const [list, setList] = useState([]);
  const [searched, setSearched] = useState(false);
  const [spec, setSpec] = useState(null);
  const [cs, setCs] = useState(null);          // { ...고객, _orig }
  const [data, setData] = useState(null);      // 내역
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);

  useEffect(() => {
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    apiFetchRaw('/api/pbdw/specs', { dws: DW }).then((d) => d && setSpec(d[DW])).catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const changedEntries = () => (data?.rows || []).map((r) => {
    const ch = E_EDIT.filter((k) => !same(r[k], r._orig?.[k]));
    return ch.length ? { r, ch } : null;
  }).filter(Boolean);
  const changedCs = () => (cs ? C_EDIT.map(([k]) => k).filter((k) => !same(cs[k], cs._orig?.[k])) : []);
  const pending = () => changedEntries().length + (changedCs().length ? 1 : 0);

  const doSearch = async () => {
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!kw.nm.trim() && !kw.tel.trim() && !kw.id.trim()) { showMsg('고객명·전화번호·고객ID 중 하나를 넣으세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/customer-pick/customers', { h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        kw_nm: kw.nm.trim(), kw_tel: kw.tel.trim(), kw_id: kw.id.trim(), live: 'A' });
      if (d) { setList(d.rows || []); setSearched(true); if (d.rows?.length === 1) pick(d.rows[0]); }
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  const loadDetail = async (csId) => {
    setLoading(true);
    try {
      const d = await apiFetch('/api/customer-pnt-check/detail', { h_id: filters.h_id, cs_id: csId });
      if (!d) return;
      setCs({ ...d.customer, _orig: { ...d.customer } });
      setData({ args: d.args, rows: d.rows.map((r) => ({ ...r, _uid: ++uidRef.current, _orig: Object.fromEntries(E_EDIT.map((k) => [k, r[k]])) })) });
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  const pick = (row) => {
    if (cs && row.cs_id === cs.cs_id) return;
    if (pending()) {
      setConfirmDlg({ show: true, type: 'warning', message: '저장하지 않은 내용이 있습니다. 다른 고객을 보시겠습니까?', onOk: () => { closeConfirm(); loadDetail(row.cs_id); } });
      return;
    }
    loadDetail(row.cs_id);
  };

  const onEdit = useCallback((row, key, v) => {
    setData((p) => (p ? { ...p, rows: p.rows.map((r) => (r._uid === row._uid ? { ...r, [key]: v } : r)) } : p));
  }, []);
  const edit = useMemo(() => ({ onChange: onEdit, cols: {
    cse_add_pnt: { num: true }, cse_use_pnt: { num: true }, cse_acc_pnt: { num: true }, cse_avb_pnt: { num: true },
    live_yn: { check: true }, memo: { maxBytes: 200 },   // CUSTOMER_ENTRY.MEMO varchar(200)
  } }), [onEdit]);
  const hide = useMemo(() => (spec?.objects || []).filter((o) => o.band === 'detail' && (Number(o.x) >= SHOW_W || ['cs_nm', 'cs_mst_tel'].includes(o.name)))
    .map((o) => o.name), [spec]);

  const doCheck = async () => {   // PB cb_3 포인트 검수 — 고른 고객만
    if (!data) { showMsg('왼쪽에서 고객을 고르세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await post('/api/customer-pnt-check/recompute', { rows: data.rows.map(({ _orig, _uid, ...r }) => r) });
      setData((p) => ({ ...p, rows: p.rows.map((r, i) => ({ ...r, cse_acc_pnt: d.rows[i].cse_acc_pnt, cse_avb_pnt: d.rows[i].cse_avb_pnt })) }));
      setCs((p) => ({ ...p, cs_add_pnt: d.cs_add_pnt, cs_avb_pnt: d.cs_avb_pnt }));
      showMsg('다시 계산했습니다. 바뀐 칸을 확인하고 [저장]하세요.', 'info');
    } catch (e) { showMsg('계산 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };
  const doSave = () => {
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    const n = pending();
    if (!n) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
    setConfirmDlg({ show: true, type: 'warning', message: `고객 ${cs.cs_id} 의 포인트 ${n}건을 고칩니다. 운영 자료가 바로 바뀝니다. 저장하시겠습니까?`, onOk: async () => {
      closeConfirm(); setLoading(true);
      try {
        const all = data.rows;
        const entries = changedEntries().map(({ r, ch }) => ({ _line: all.indexOf(r) + 1, s_id: r.s_id, shop_id: r.shop_id, bsn_dt: r.bsn_dt, cse_no: r.cse_no,
          ...Object.fromEntries(ch.map((k) => [k, r[k] ?? null])) }));
        const customer = Object.fromEntries(changedCs().map((k) => [k, cs[k]]));
        const d = await post('/api/customer-pnt-check/save', { h_id: filters.h_id, cs_id: cs.cs_id, customer, entries });
        showMsg(`저장했습니다. (${d?.updated ?? 0}줄)`, 'success');
        await loadDetail(cs.cs_id);
      } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); setLoading(false); }
    } });
  };

  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '6px 10px', borderBottom: '1px solid #e5e7eb', fontSize: 12 };
  const btn = { height: 26, fontSize: 12, padding: '0 12px', border: '1px solid #f59e0b', borderRadius: 3, background: '#fffbeb', cursor: 'pointer', fontWeight: 600 };
  const empty = (t) => <div style={{ padding: 24, color: '#9ca3af', fontSize: 13 }}>{t}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ search: true, save: true, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'save' ? doSave() : b === 'close' ? onClose?.() : null)}>
          <ClearableInput value={kw.nm} onChange={(e) => setKw((p) => ({ ...p, nm: e.target.value }))} onClear={() => setKw((p) => ({ ...p, nm: '' }))}
            placeholder="고객명 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 110 }} />
          <ClearableInput value={kw.tel} onChange={(e) => setKw((p) => ({ ...p, tel: e.target.value }))} onClear={() => setKw((p) => ({ ...p, tel: '' }))}
            placeholder="전화번호 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 120 }} />
          <ClearableInput value={kw.id} onChange={(e) => setKw((p) => ({ ...p, id: e.target.value.toUpperCase() }))} onClear={() => setKw((p) => ({ ...p, id: '' }))}
            placeholder="고객ID 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 110 }} />
        </PageToolbar>
      </div>
      <div style={{ ...box, color: '#b45309', background: '#fffbeb' }}>
        개발·정비용 화면입니다. 고객 포인트 합계와 내역을 직접 고치므로 저장 전에 꼭 확인하세요. (아이디 CC·CCSFG 계정만)
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        <div style={{ flex: '0 0 380px', minWidth: 0, borderRight: '1px solid #e5e7eb' }}>
          <DataGrid columns={CS_COLS} data={list} onRowClick={pick} showFooter={false}
            emptyMessage={searched ? '조회 결과가 없습니다.' : '고객명·전화번호·고객ID 로 찾으세요.'} menuId="m_cs_pnt_check" gridId="dw_cs" />
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          {cs ? (
            <div style={box}>
              <b style={{ fontSize: 13 }}>{cs.cs_nm} ({cs.cs_id})</b><span>{cs.cs_mst_tel}</span><span>{cs.shop_id}</span>
              {C_EDIT.map(([k, label]) => (
                <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>{label}
                  <input value={cs[k] ?? ''} onChange={(e) => setCs((p) => ({ ...p, [k]: e.target.value.replace(/[^0-9.-]/g, '') }))}
                    style={{ ...INPUT_STYLE, width: 100, textAlign: 'right', background: same(cs[k], cs._orig?.[k]) ? '#fff' : '#fff7d6' }} />
                </label>
              ))}
              <span style={{ color: '#6b7280' }}>저장 전 {numFmt(cs._orig?.cs_avb_pnt)}</span>
              <button type="button" style={btn} onClick={doCheck}>포인트 검수</button>
            </div>
          ) : null}
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            {spec && data ? <PbGrid spec={spec} data={data} hide={hide} edit={edit} /> : empty('왼쪽에서 고객을 고르세요.')}
          </div>
        </div>
      </div>
      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default CustomerPntCheck;
