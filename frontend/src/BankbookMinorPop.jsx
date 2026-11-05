/**
 * BankbookMinorPop – 통장거래 현황 > [거래내역 계정분류] 창  [CCSFG 2026-10-23]
 * PB: w_shop_bankbook_minor_cret_pop — 탭 '계정 매칭 등록'(d_shopbook_entry_cret_pop) · '계정 분류 등록'(d_shopbook_minor_cret_pop)
 * API: /api/shop-bankbook/match · /minor · /minor/list (조회) · /match/save · /minor/save (저장)
 *
 *  - 본사 단위 표(브랜드·매장 'ALL'). [신규] = 표 끝에 새 줄(사용 'Y'), [저장] = 새 줄 추가 + 고친 줄 수정. [삭제]는 PB 에 동작이 없어 없음(사용 칸을 끈다).
 *  - 저장 전 확인(PB ue_dw_validation 문구): 'N Line에 매칭 유형을 선택하세요.' 등 — 서버가 같은 문구로 막는다.
 *  - 저장은 입출금 관리자만(서버 검사) → 그 외 계정은 [신규]·[저장]이 없고 표를 고칠 수 없다.
 *  - 계정 분류를 저장하면 '계정 매칭 등록'의 계정 분류 목록을 다시 읽는다(PB idwc_sbmr_id.retrieve).
 * 사용: ShopBankbookRtv.jsx
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DataGrid from './DataGrid';
import ConfirmDialog from './ConfirmDialog';
import LoadingOverlay from './LoadingOverlay';
import { apiFetchRaw } from './fetchUtils';

const FIND_ST = [['E', '내역문구'], ['B', '계좌별칭'], ['K', '키워드']].map(([value, label]) => ({ value, label }));
const MINOR_ST = [['J', '자금'], ['S', '손익']].map(([value, label]) => ({ value, label }));
const dt = (v) => (v ? String(v).replace('T', ' ').slice(0, 19) : '');
const AUDIT = [
  { key: 'cret_usrid', label: '등록ID', width: 90, align: 'center' }, { key: 'cret_dt', label: '등록일', width: 140, align: 'center' },
  { key: 'mod_usrid', label: '수정ID', width: 90, align: 'center' }, { key: 'mod_dt', label: '수정일', width: 140, align: 'center' },
];
// 바이트 한도 = SHOP_BANKBOOK_ENTRY.SBE_NM · SHOP_BANKBOOK_MINOR.SBMR_NM varchar(100) (sys.columns)
const EDIT_KEYS = { match: ['sbe_nm', 'sbe_find_st', 'sbmr_no', 'live_yn', 'sort_no'], minor: ['sbmr_nm', 'sbmr_st', 'sort_no', 'live_yn'] };

const BankbookMinorPop = ({ hId, canSave, showMsg, onClose }) => {
  const [tab, setTab] = useState('match');
  const [rows, setRows] = useState({ match: [], minor: [] });
  const [minorList, setMinorList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const uidRef = useRef(0);
  const rowsRef = useRef(rows); rowsRef.current = rows;
  const ctrlRef = useRef(null);
  useEffect(() => () => ctrlRef.current?.abort(), []);

  const load = useCallback(async (which) => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController(); ctrlRef.current = ctrl;
    setLoading(true);
    try {
      const [d, list] = await Promise.all([
        apiFetchRaw(`/api/shop-bankbook/${which}`, { h_id: hId }, { signal: ctrl.signal }),
        which === 'match' ? apiFetchRaw('/api/shop-bankbook/minor/list', { h_id: hId }, { signal: ctrl.signal }) : Promise.resolve(null),
      ]);
      if (list) setMinorList(list);
      setRows((p) => ({ ...p, [which]: (d?.rows || []).map((r) => ({ ...r, cret_dt: dt(r.cret_dt), mod_dt: dt(r.mod_dt), _orig: r, _uid: ++uidRef.current })) }));
    } catch (e) {
      if (e?.name !== 'AbortError') showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally { setLoading(false); }
  }, [hId, showMsg]);

  useEffect(() => { load(tab); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const columns = useMemo(() => (tab === 'match' ? [
    { key: 'sbe_nm', label: '매칭명', width: 170, editable: canSave, maxBytes: 100 },
    { key: 'sbe_find_st', label: '매칭 유형', width: 110, type: 'select', editable: canSave, options: FIND_ST },
    { key: 'sbmr_no', label: '계정 분류', width: 150, type: 'select', editable: canSave,
      options: minorList.map((m) => ({ value: m.sbmr_no === '' || m.sbmr_no === null ? '' : m.sbmr_no, label: m.sbmr_nm || '' })) },
    { key: 'live_yn', label: '사용', width: 50, type: 'checkbox', align: 'center' },
    { key: 'sort_no', label: '순서', width: 60, type: 'num', editable: canSave, noSum: true },
    ...AUDIT,
  ] : [
    { key: 'sbmr_nm', label: '계정분류명', width: 180, editable: canSave, maxBytes: 100 },
    { key: 'sbmr_st', label: '계정 유형', width: 100, type: 'select', editable: canSave, options: MINOR_ST },
    { key: 'sort_no', label: '순서', width: 60, type: 'num', editable: canSave, noSum: true },
    { key: 'live_yn', label: '사용', width: 50, type: 'checkbox', align: 'center' },
    { key: 'sbmr_no', label: 'No', width: 55, align: 'center', noSum: true },
    ...AUDIT,
  ]), [tab, canSave, minorList]);

  const onCellChange = useCallback((idx, key, value) => {
    const t = rowsRef.current[tab][idx];
    if (!t || t[key] === value) return;
    let v = value;
    if (key === 'sbmr_no' && value !== '' && value !== null) v = Number(value);
    setRows((p) => ({ ...p, [tab]: p[tab].map((r) => (r._uid === t._uid ? { ...r, [key]: v, _dirty: true } : r)) }));
  }, [tab]);

  // PB ue_new: h_id = 본사, s_id·shop_id 'ALL', live_yn 'Y'
  const doNew = () => setRows((p) => ({ ...p, [tab]: [...p[tab], { live_yn: 'Y', _new: true, _uid: ++uidRef.current }] }));

  const doSave = () => {
    const list = rows[tab];
    const dirty = list.map((r, i) => ({ r, line: i + 1 })).filter(({ r }) => r._new || r._dirty);
    if (!dirty.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({
      show: true, message: `${dirty.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        setConfirmDlg((p) => ({ ...p, show: false })); setLoading(true);
        try {
          const body = dirty.map(({ r, line }) => {
            const out = { _line: line, _new: !!r._new, [tab === 'match' ? 'sbe_no' : 'sbmr_no']: r[tab === 'match' ? 'sbe_no' : 'sbmr_no'] };
            EDIT_KEYS[tab].forEach((k) => { out[k] = r[k] ?? null; });
            return out;
          });
          const d = await apiFetchRaw(`/api/shop-bankbook/${tab}/save`, null, { method: 'POST', body: JSON.stringify({ h_id: hId, rows: body }) });
          showMsg(`저장했습니다. (수정 ${d?.updated ?? 0}건 · 추가 ${d?.inserted ?? 0}건)`, 'success');
          await load(tab);
        } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); setLoading(false); }
      },
    });
  };

  const btn = { padding: '4px 12px', height: 28 };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', width: 'min(980px, 96vw)', height: 'min(620px, 90vh)', display: 'flex', flexDirection: 'column',
        borderRadius: 4, boxShadow: '0 10px 30px rgba(0,0,0,.2)', position: 'relative' }}>
        <div style={{ padding: '10px 16px', borderBottom: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', gap: 6 }}>
          <b style={{ flex: 1 }}>거래내역 계정분류</b>
          {canSave && <button type="button" className="tbtn" style={btn} onClick={doNew}>신규</button>}
          <button type="button" className="tbtn" style={btn} onClick={() => load(tab)}>조회</button>
          {canSave && <button type="button" className="tbtn" style={btn} onClick={doSave}>저장</button>}
          <button type="button" className="tbtn" style={btn} onClick={onClose}>닫기</button>
        </div>
        <div className="tab-header">
          <button type="button" className={`tab-btn ${tab === 'match' ? 'active' : ''}`} onClick={() => setTab('match')}>계정 매칭 등록</button>
          <button type="button" className={`tab-btn ${tab === 'minor' ? 'active' : ''}`} onClick={() => setTab('minor')}>계정 분류 등록</button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <DataGrid menuId="m_shop_bankbook_rtv" gridId={tab === 'match' ? 'pop_dw_1' : 'pop_dw_2'} columns={columns} data={rows[tab]}
            onCellChange={canSave ? onCellChange : undefined} cancelField="_none"
            showFooter={false} /* 등록·설정 코드표 — 더할 숫자 없음(CLAUDE.md §26) */
            emptyMessage="등록된 자료가 없습니다." />
        </div>
        <LoadingOverlay show={loading} noCancel />
      </div>
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} onConfirm={confirmDlg.onOk}
        onCancel={() => setConfirmDlg((p) => ({ ...p, show: false }))} />
    </div>
  );
};

export default BankbookMinorPop;
