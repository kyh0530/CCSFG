/**
 * CustomerMergeCret – 고객통합 (환경관리 > 고객통합)  [CCSFG 2026-11-05]
 * PB 원본: w_customer_merge_cret (ccCustomer.pbl) / 메뉴 m_customer_merge_cret — 개발자용 정비 도구
 * API: /api/customer-merge/preview · /execute (backend/business/customer_merge_router.py)
 *
 *  - 아이디 CC·CCSFG 주인 계정만 (ccUser.isCcOwner — 서버도 403)
 *  - 묶는 기준: 전화번호(PB [통합신청한]) / 이름+전화번호(PB [이름 같고 전번 같은])
 *  - [조회] = 미리보기: 통합신청한 고객과 전화번호가 같은 고객 묶음, 기준 고객(통합신청 먼저)·나머지 고객과 통합 뒤 값
 *  - 묶음마다 체크 → [저장](통합 실행): 서버가 지금 DB 값으로 다시 계산해 한 번에 (기준 고객 합산 · 나머지 사용 중지 · 포인트 이동 내역)
 */
import React, { useEffect, useMemo, useState } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import { isCcOwner } from './ccUser';

const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });
const n = (v) => numFmt(v ?? 0);

const CustomerMergeCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const allowed = isCcOwner(user);
  const [byName, setByName] = useState(false);
  const [plan, setPlan] = useState(null);
  const [checked, setChecked] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = (msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); };
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));

  useEffect(() => { if (!allowed) showMsg('사용 권한이 없습니다.', 'warning'); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const doSearch = async (bn = byName) => {
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/customer-merge/preview', { h_id: filters.h_id, by_name: bn });
      if (d) { setPlan({ ...d, by_name: bn, h_id: filters.h_id }); setChecked(new Set()); }
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };

  // 표: 묶음마다 기준 고객 줄(파랑) + 나머지 고객 줄
  const rows = useMemo(() => (plan?.groups || []).flatMap((g) => [
    { _key: `${g.master.cs_id}-m`, _master: g.master.cs_id, sel: checked.has(g.master.cs_id) ? 'Y' : 'N', role: '기준', ...g.master,
      before: `유효 ${n(g.master.cs_avb_pnt)} · 방문 ${n(g.master.cs_vst_cnt)} · 매출 ${n(g.master.cs_bsn_amt)}`,
      afterTxt: `유효 ${n(g.master.after.cs_avb_pnt)} · 방문 ${n(g.master.after.cs_vst_cnt)} · 매출 ${n(g.master.after.cs_bsn_amt)}`, _isSubtotal: true },
    ...g.others.map((o) => ({ _key: `${o.cs_id}-o`, _master: g.master.cs_id, role: '합쳐짐', ...o,
      before: `유효 ${n(o.cs_avb_pnt)} · 방문 ${n(o.cs_vst_cnt)} · 매출 ${n(o.cs_bsn_amt)}`, afterTxt: `사용 안 함 · 통합ID ${g.master.cs_id}` })),
  ]), [plan, checked]);
  const cols = [
    { key: 'sel', label: '통합', width: 50, align: 'center', format: (v, r) => (r.role === '기준' ? (v === 'Y' ? '☑' : '☐') : '') },
    { key: 'role', label: '구분', width: 60, align: 'center' },
    { key: 'cs_id', label: '고객ID', width: 90 },
    { key: 'cs_nm', label: '고객명', width: 80 },
    { key: 'cs_mst_tel', label: '전화번호', width: 110 },
    { key: 'shop_id', label: '매장', width: 70, align: 'center' },
    { key: 'cs_merge_st', label: '통합신청', width: 70, align: 'center', format: (v) => (v === 'A' ? '신청' : '') },
    { key: 'before', label: '지금', width: 260 },
    { key: 'afterTxt', label: '통합 뒤', width: 280 },
  ];
  const toggle = (r) => {
    if (!r?._master) return;
    setChecked((p) => { const s = new Set(p); if (s.has(r._master)) s.delete(r._master); else s.add(r._master); return s; });
  };
  const toggleAll = () => setChecked((p) => (p.size === (plan?.groups || []).length ? new Set() : new Set((plan?.groups || []).map((g) => g.master.cs_id))));

  const doSave = () => {   // 통합 실행
    if (!allowed) { showMsg('사용 권한이 없습니다.', 'warning'); return; }
    if (!plan) { showMsg('먼저 조회하세요.', 'warning'); return; }
    if (!checked.size) { showMsg('통합할 묶음을 체크하세요. (기준 줄을 누르면 체크됩니다)', 'warning'); return; }
    const cnt = (plan.groups || []).filter((g) => checked.has(g.master.cs_id)).reduce((s, g) => s + g.others.length, 0);
    setConfirmDlg({ show: true, type: 'warning', message: `${checked.size}개 묶음, 고객 ${cnt}명을 기준 고객으로 합칩니다.\n합쳐진 고객은 사용 안 함이 되고 포인트가 옮겨집니다. 되돌릴 수 없습니다. 진행하시겠습니까?`,
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const d = await post('/api/customer-merge/execute', { h_id: plan.h_id, by_name: plan.by_name, masters: [...checked] });
          showMsg(`통합했습니다. (묶음 ${d?.groups ?? 0} · 합쳐진 고객 ${d?.merged ?? 0}명)`, 'success');
          await doSearch(plan.by_name);
        } catch (e) { showMsg('통합 오류: ' + (e?.message || e), 'error'); setLoading(false); }
      } });
  };

  const box = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '6px 10px', borderBottom: '1px solid #e5e7eb', fontSize: 12 };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ search: true, save: true, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'save' ? doSave() : b === 'close' ? onClose?.() : null)}>
          <span className="toolbar-radio-group">
            {[[false, '전화번호로 묶기'], [true, '이름+전화번호로 묶기']].map(([v, l]) => (
              <label key={l}><input type="radio" checked={byName === v} onChange={() => { setByName(v); setPlan(null); }} />{l}</label>
            ))}
          </span>
        </PageToolbar>
      </div>
      <div style={{ ...box, color: '#b45309', background: '#fffbeb' }}>
        개발·정비용 화면입니다. [조회]는 미리보기이고, 기준 줄(파란 줄)을 눌러 체크한 묶음만 [저장] 때 합칩니다. 되돌릴 수 없습니다. (아이디 CC·CCSFG 계정만)
        {plan && <button type="button" className="shop-toggle-btn" onClick={toggleAll}>전체 선택/해제</button>}
        {plan && <span style={{ color: '#374151' }}>묶음 {plan.groups.length} · 고객 {plan.count}명 · 체크 {checked.size}</span>}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid columns={cols} data={rows} onRowClick={toggle} showFooter={false} menuId="m_customer_merge_cret" gridId="dw_cs"
          rowClassName={(r) => (r._isSubtotal ? 'subtotal-row' : '')}
          emptyMessage={plan ? '통합할 고객이 없습니다.' : '조회 버튼을 눌러 통합신청 고객을 찾으세요.'} />
      </div>
      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default CustomerMergeCret;
