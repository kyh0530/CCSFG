/**
 * ExpensePbCret – 입출금 계정 등록 · 입출금 분류 등록 공통 화면   [2026-12-17 신화푸드 회신: PB 화면 그대로 다시 만듦]
 * 사용: ExpenseCret.jsx(계정, PB w_expense_cret · d_expense_cret) · ExpenseMinorCret.jsx(분류, PB w_expense_minor_cret · d_expense_minor_cret)
 * API: /api/expense-cret (backend/expense/expense_cret_router.py)
 *
 * 표 하나. 매장 '전체' = 브랜드 공통(SHOP_ID 'ALL'), 매장을 고르면 그 매장 것만 (PB 와 같음)
 * [전체조회] 처음 켜짐 = 사용 안 하는 줄까지 / [세부내역] 처음 꺼짐 = 연동 ID·Memo·Info·등록·수정 칸 숨김 (PB cbx_live · cbx_visible)
 * ID 는 새 줄에서만 넣을 수 있고 비우면 저장할 때 자동 번호(A + 5자리). 칸 더블클릭(체크·목록) = 그 줄부터 끝까지 같은 값
 *
 * cfg = { kind: 'eps'|'minor', menuId, excelName, idKey, nmKey, columns(minorOptions) → 칸 목록, newRow, minorFilter? }
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import PbListOptions, { hideDetail } from './PbListOptions';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { INPUT_STYLE } from './ClearableInput';
import { useAbort } from './fetchUtils';

const isLocked = (r) => r?.eps_sys_yn === 'Y';   // POS 가 자동으로 만든 계정 — 고치지 않음

const ExpensePbCret = ({ user, onClose, cfg }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [liveAll, setLiveAll] = useState(true);
  const [detail, setDetail] = useState(false);
  const [minorId, setMinorId] = useState('');          // PB dw_ts 분류 고르기 (계정 등록만)
  const [minors, setMinors] = useState([]);
  const [data, setData] = useState([]);
  const [selUid, setSelUid] = useState(null);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  const uidRef = useRef(0);
  const dataRef = useRef(data);
  dataRef.current = data;
  const hasDirty = () => dataRef.current.some((r) => r._dirty);

  const doSearch = async (opt = {}) => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/expense-cret/list', {
        kind: cfg.kind, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
        live_yn: (opt.liveAll ?? liveAll) ? 'Y' : 'N', epsmr_id: opt.minorId ?? minorId,
      });
      if (!d) return;
      setData((d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })));
      if (d.minors) setMinors(d.minors);
      setSelUid(null);
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  /* 저장 안 한 내용이 있으면 물어보고 다시 조회 */
  const guarded = (fn) => {
    if (!hasDirty()) { fn(); return; }
    setConfirmDlg({
      show: true, type: 'warning', message: '저장하지 않은 내용이 있습니다.\n저장하지 않고 다시 조회하시겠습니까?',
      onOk: () => { setConfirmDlg((p) => ({ ...p, show: false })); fn(); },
    });
  };

  /* 브랜드·매장이 바뀌면 다시 조회 (PB dw_shop itemchanged) — 분류 고르기는 처음으로 */
  useEffect(() => {
    if (!filters.s_id) return;
    setMinorId('');
    doSearch({ minorId: '' });
  }, [filters.s_id, filters.shop_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const doNew = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    const uid = ++uidRef.current;
    setData((p) => [...p, {
      ...cfg.newRow, ...(cfg.minorFilter && minorId ? { epsmr_id: minorId } : {}),
      _uid: uid, _isNew: true, _dirty: true, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL',
    }]);
    setSelUid(uid);
  };

  const doSave = () => {
    const dirty = data.filter((r) => r._dirty);
    if (!dirty.length) { showMsg('수정된 데이터가 없습니다.', 'warning'); return; }
    const lineNo = (r) => data.indexOf(r) + 1;
    const noNm = dirty.find((r) => !String(r[cfg.nmKey] || '').trim());
    if (noNm) { showMsg(`${lineNo(noNm)}번째 줄에 이름을 입력하세요.`, 'warning'); return; }
    const noMinor = cfg.kind === 'eps' && dirty.find((r) => !r.epsmr_id);
    if (noMinor) { showMsg(`${lineNo(noMinor)}번째 줄에 입출금분류를 고르세요.`, 'warning'); return; }
    setConfirmDlg({
      show: true, message: `${dirty.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg((p) => ({ ...p, show: false }));
        setLoading('저장 중입니다. 잠시만 기다려주세요...');
        try {
          const rows = dirty.map(({ _uid, _dirty, cret_dt, mod_dt, ...rest }) => rest);
          const res = await apiFetch('/api/expense-cret/save', null, {
            method: 'POST',
            body: JSON.stringify({ kind: cfg.kind, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', rows }),
          });
          if (!res) return;
          showMsg(`저장 완료: ${res.saved}건`, 'success');
          doSearch();
        } catch (e) {
          showMsg('저장 오류: ' + e.message, 'error');
        } finally {
          setLoading(false);
        }
      },
    });
  };

  const doDelete = () => {
    const t = data.find((r) => r._uid === selUid);
    if (!t) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }
    if (t._isNew) { setData((p) => p.filter((r) => r._uid !== t._uid)); setSelUid(null); return; }
    if (isLocked(t)) { showMsg('POS 가 자동으로 만든 계정이라 삭제할 수 없습니다.', 'warning'); return; }
    if (data.some((r) => r._dirty)) { showMsg('저장하지 않은 내용이 있습니다. 먼저 저장하거나 다시 조회한 뒤 삭제하세요.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'error', message: `[${t[cfg.idKey]}] ${t[cfg.nmKey] || ''}\n삭제하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg((p) => ({ ...p, show: false }));
        setLoading('삭제 중입니다. 잠시만 기다려주세요...');
        try {
          const res = await apiFetch('/api/expense-cret/delete', null, {
            method: 'POST',
            body: JSON.stringify({ kind: cfg.kind, h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', id: t[cfg.idKey] }),
          });
          if (!res) return;
          showMsg('삭제 완료', 'success');
          doSearch();
        } catch (e) {
          showMsg(e.message, 'warning');   // 쓰는 중이라 못 지우는 안내
        } finally {
          setLoading(false);
        }
      },
    });
  };

  const onButton = (a) => {
    if (a === 'new') doNew();
    if (a === 'search') guarded(() => doSearch());
    if (a === 'delete') doDelete();
    if (a === 'save') doSave();
    if (a === 'close') onClose?.();
  };

  const onCellChange = useCallback((rowIdx, key, value) => {
    const t = dataRef.current[rowIdx];
    if (!t || t[key] === value || isLocked(t)) return;
    setData((p) => p.map((r) => (r._uid === t._uid ? { ...r, [key]: value, _dirty: true } : r)));
  }, []);

  /* PB doubleclicked: 체크·목록 칸은 그 줄부터 끝까지 같은 값으로 */
  const onCellDblClick = useCallback((row, rowIdx, col) => {
    if (col.type !== 'checkbox' && col.type !== 'select') return;
    setConfirmDlg({
      show: true, message: `[${col.label}] 칸을\n${rowIdx + 1}번째 줄부터 마지막 줄까지\n같은 값으로 바꾸시겠습니까?`,
      onOk: () => {
        setConfirmDlg((p) => ({ ...p, show: false }));
        setData((p) => p.map((r, i) => (i < rowIdx || isLocked(r) || r[col.key] === row[col.key] ? r : { ...r, [col.key]: row[col.key], _dirty: true })));
      },
    });
  }, []);

  const columns = useMemo(() => {
    const opts = minors.map((m) => ({ value: m.epsmr_id, label: m.epsmr_nm + (m.live_yn === 'N' ? ' (미사용)' : '') }));
    return hideDetail(cfg.columns(opts), detail).map((c) => (
      c.key === cfg.idKey ? { ...c, editable: (r) => !!r._isNew, format: (v, r) => v || (r?._isNew ? '(자동)' : '') }
        : c.editable ? { ...c, editable: (r) => !isLocked(r) } : c));
  }, [minors, detail, cfg]);

  const isShop = filters.shop_id && filters.shop_id !== 'ALL';
  const emptyMessage = !searched ? '브랜드를 선택하고 조회하세요.'
    : isShop ? '이 매장만 따로 쓰는 항목이 없습니다. 매장을 [전체]로 두면 브랜드 공통 항목이 보입니다.' : '조회 결과가 없습니다.';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
        buttons={{ new: true, search: true, delete: true, save: true, close: true }} onButton={onButton}>
        {cfg.minorFilter && (
          <select value={minorId} style={{ ...INPUT_STYLE, width: 150 }}
            onChange={(e) => { const v = e.target.value; guarded(() => { setMinorId(v); doSearch({ minorId: v }); }); }}>
            <option value="">!분류 선택!</option>
            {minors.filter((m) => m.live_yn !== 'N').map((m) => <option key={m.epsmr_id} value={m.epsmr_id}>{m.epsmr_nm}</option>)}
          </select>
        )}
        <PbListOptions liveAll={liveAll} onLiveAll={(v) => guarded(() => { setLiveAll(v); if (searched) doSearch({ liveAll: v }); })}
          detail={detail} onDetail={setDetail} />
      </PageToolbar>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* 합계 끔: 코드표라 숫자 칸이 순서뿐 */}
        <DataGrid menuId={cfg.menuId} gridId="dw_1" columns={columns} data={data} showFooter={false} cancelField="live_yn"
          onCellChange={onCellChange} onCellDblClick={onCellDblClick} onRowClick={(row) => setSelUid(row?._uid ?? null)}
          excelName={cfg.excelName} emptyMessage={emptyMessage} />
      </div>

      <LoadingOverlay show={!!loading} message={typeof loading === 'string' ? loading : undefined} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type} onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg((p) => ({ ...p, show: false }))} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ExpensePbCret;

/* PB [shortdate] [time] */
export const pbDt = (v) => (v ? String(v).slice(0, 10) + ' ' + String(v).slice(11, 19) : '');
