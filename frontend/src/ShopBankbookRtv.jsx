/**
 * ShopBankbookRtv – 통장거래 현황 (경영관리 > 통장거래 현황)  [CCSFG 2026-10-22]
 * PB 원본: w_shop_bankbook_rtv (ccBussiness_Etc.pbl) / 메뉴 m_shop_bankbook_rtv
 * API: backend/business/shop_bankbook_rtv_router.py (/api/shop-bankbook/list · /sum · /book · 저장 …/save) · 양식 배치 /api/pbdw/specs
 *
 * 탭 '통장 거래 내역'   기간(기본 이번 달 1일 ~ 오늘) → 표 + PB ue_filter 거르기(계좌번호·은행명·매칭여부·구분·거래내역·
 *                       거래유형·계좌명·매장정보·입금액·출금액·그룹명) + '최종 반영 시간' + [거래내역 계정분류] 창(BankbookMinorPop)
 *                       2026-10-23: PbGrid → DataGrid. 입출금 관리자는 계좌명·거래 내역·매칭유형·매칭·입출금 강제 제외를 고쳐 [저장]
 *                       (PB d_bank_entry_cret 수정 칸. 그룹명은 PB 에서 입력돼도 저장되지 않는 칸이라 읽기 전용)
 * 탭 '계좌별 잔액 내역' 입출금 관리자만 (PB ue_security: sct.epse_admin_yn) — 거르기(계좌번호·은행명·계좌명·매장정보·그룹명)
 * 탭 '매장별 통장 등록' 입출금 관리자만 (2026-10-23) — d_shop_bankbook_cret. 계좌번호·계좌명·체크 칸·예금명·그룹명·Memo 고쳐 [저장].
 *                       체크 칸 더블클릭 = 그 줄부터 끝까지 같은 값(PB doubleclicked). 거르기: 계좌번호·은행명·계좌명·그룹명·사용 중지 조회
 * PB 의 [신규]·[삭제]는 비어 있어 두 탭 모두 있는 줄 고치기만.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PageToolbar from './PageToolbar';
import LoadingOverlay from './LoadingOverlay';
import AlertDialog from './AlertDialog';
import ConfirmDialog from './ConfirmDialog';
import DateRangePicker from './DateRangePicker';
import ClearableInput, { INPUT_STYLE } from './ClearableInput';
import DataGrid from './DataGrid';
import BankbookMinorPop from './BankbookMinorPop';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { PbGrid } from './pbdw/PbReport';
import { pbTermPresets, firstOfMonth, todayStr } from './pbTerm';
import { isCcUser } from './ccUser';

const MENU_ID = 'm_shop_bankbook_rtv';
const DW_SUM = 'd_bank_entry_sum_rtv';
const PRESETS = pbTermPresets(['user', 'today', 'yesterday', 'monthB', 'lastMonthB']);   // PB ddlb_term (이번달 = 말일까지)

// PB ue_filter 의 글자 칸: [칸 이름, 거를 컬럼]
const LIST_TEXT = [['계좌번호', 'be_anum_replace'], ['은행명', 'bank_nm'], ['거래내역', 'be_tr_nm'], ['거래유형', 'be_tr_st'],
  ['계좌명', 'be_nm'], ['매장정보', 'shop_memo'], ['그룹명', 'sb_group_nm']];
const SUM_TEXT = [['계좌번호', 'be_anum_replace'], ['은행명', 'sb_bank_nm'], ['계좌명', 'sb_sb_nm'], ['매장정보', 'shop_shop_memo'], ['그룹명', 'sb_group_nm']];
const BOOK_TEXT = [['계좌번호', 'sb_anum_replace'], ['은행명', 'bank_nm'], ['계좌명', 'sb_nm'], ['그룹명', 'sb_group_nm']];   // PB dw_5 ue_filter
const KIND_ID = { '일용직 급여': 'SUSER_WORK_ARBEIT', 입출금: 'EXPENSE_ENTRY' };   // PB ddlb_1 → be_finish_id
const FINISH_OPTS = [{ value: '', label: '' }, { value: 'SUSER_WORK_ARBEIT', label: '일용직 급여' }, { value: 'EXPENSE_ENTRY', label: '입출금' }];

// 탭1 칸 — PB d_bank_entry_cret 보이는 칸(x 순서). 바이트 한도 = BANK_ENTRY varchar (sys.columns)
const LIST_COLUMNS = [
  { key: '_no', label: 'No', width: 50, align: 'center', noSum: true },
  { key: 'shop_nm', label: '매장명', width: 140 },
  { key: 'bank_nm', label: '은행명', width: 90 },
  { key: 'be_anum', label: '계좌번호', width: 130 },
  { key: 'be_nm', label: '계좌명', width: 125, edit: true, maxBytes: 50 },
  { key: '_dt', label: '거래 일시', width: 150, align: 'center' },
  { key: 'be_tr_nm', label: '거래 내역', width: 175, edit: true, maxBytes: 50 },
  { key: 'be_in_amt', label: '입금액', width: 90, type: 'num' },
  { key: 'be_out_amt', label: '출금액', width: 90, type: 'num' },
  { key: 'be_blc_amt', label: '잔액', width: 100, type: 'num', noSum: true },   // PB 합계 없음(잔액은 더하면 의미 없음)
  { key: 'sbmr_nm', label: '계정 분류 유형', width: 110 },
  { key: 'be_no', label: '거래 일련 번호', width: 105, align: 'center', noSum: true },
  { key: 'be_tr_st', label: '거래 유형', width: 90 },
  { key: 'be_finish_id', label: '매칭유형', width: 110, type: 'select', edit: true, options: FINISH_OPTS },
  { key: 'be_finish_yn', label: '매칭', width: 55, type: 'checkbox', align: 'center', edit: true },
  { key: 'be_epse_incl_yn', label: '입출금 강제 제외', width: 105, type: 'checkbox', align: 'center', edit: true },
  { key: 'sb_group_nm', label: '그룹명', width: 100 },
  { key: 'shop_memo', label: '매장정보', width: 180 },
];
const LIST_EDIT = ['be_nm', 'be_tr_nm', 'be_finish_id', 'be_finish_yn', 'be_epse_incl_yn'];

// 탭5 칸 — PB d_shop_bankbook_cret 보이는 칸(x 순서). 바이트 한도 = SHOP_BANKBOOK varchar (sys.columns)
const BOOK_COLUMNS = [
  { key: '_no', label: 'No', width: 50, align: 'center', noSum: true },
  { key: 'shop_shop_nm', label: '매장명', width: 140 },
  { key: 'sb_anum', label: '계좌번호', width: 165, edit: true, maxBytes: 20 },
  { key: 'sb_nm', label: '계좌명', width: 120, edit: true, maxBytes: 50 },
  { key: 'bank_nm', label: '은행명', width: 95 },
  { key: 'sb_epse_yn', label: '입출금 관리', width: 75, type: 'checkbox', align: 'center', edit: true },
  { key: 'sb_open_dt', label: '개설일', width: 95, align: 'center' },
  { key: 'sb_in_view_yn', label: '입금 조회', width: 70, type: 'checkbox', align: 'center', edit: true },
  { key: 'sb_out_view_yn', label: '출금 조회', width: 70, type: 'checkbox', align: 'center', edit: true },
  { key: 'live_yn', label: '사용', width: 45, type: 'checkbox', align: 'center', edit: true },
  { key: 'info', label: '예금명', width: 95, edit: true, maxBytes: 200 },
  { key: 'sb_group_nm', label: '그룹명', width: 100, edit: true, maxBytes: 100 },
  { key: 'memo', label: 'Memo', width: 250, edit: true, maxBytes: 200 },
  { key: 'bank_id', label: '은행ID', width: 70, align: 'center' },
  { key: 'shop_memo', label: '매장정보', width: 240 },
  { key: 'cret_usrid', label: '등록ID', width: 90, align: 'center' }, { key: 'cret_dt', label: '등록일', width: 140, align: 'center' },
  { key: 'mod_usrid', label: '수정ID', width: 90, align: 'center' }, { key: 'mod_dt', label: '수정일', width: 140, align: 'center' },
];
const BOOK_EDIT = ['sb_anum', 'sb_nm', 'sb_epse_yn', 'sb_in_view_yn', 'sb_out_view_yn', 'live_yn', 'info', 'sb_group_nm', 'memo'];

const has = (v, kw) => String(v ?? '').toUpperCase().includes(kw);
const amt = (s) => String(s || '').replace(/,/g, '').trim();
const dts = (v) => (v ? String(v).replace('T', ' ').slice(0, 19) : '');
const asCols = (cols, can) => cols.map(({ edit, ...c }) => ({ ...c, editable: !!(edit && can) }));
const isChanged = (r, keys) => keys.some((k) => (r[k] ?? null) !== (r._orig?.[k] ?? null));

const ShopBankbookRtv = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  // 입출금 관리자(PB sct.epse_admin_yn) — 잔액 탭·통장 등록 탭·저장 (서버도 같은 검사)
  const isAdmin = isCcUser(user) || String(user?.epse_admin_yn || '').toUpperCase() === 'Y';
  const [tab, setTab] = useState('list');
  const [dates, setDates] = useState({ list: { fromDate: firstOfMonth(), toDate: todayStr() }, sum: { fromDate: firstOfMonth(), toDate: todayStr() } });
  const [kw, setKw] = useState({ list: {}, sum: {}, book: {} });
  const [match, setMatch] = useState('A');   // A 전체 · Y 매칭 · N 미매칭 (PB rb_4·rb_5·rb_9)
  const [kind, setKind] = useState('');      // PB ddlb_1
  const [showStopped, setShowStopped] = useState(true);   // PB cbx_5 '사용 중지 조회'(기본 체크)
  const [specs, setSpecs] = useState({});
  const [sumRes, setSumRes] = useState(null);
  const [data, setData] = useState({ list: [], book: [] });
  const [searched, setSearched] = useState({ list: false, book: false });
  const [lastDt, setLastDt] = useState('');
  const [popOpen, setPopOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  const uidRef = useRef(0);
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));

  useEffect(() => {
    apiFetchRaw('/api/pbdw/specs', { dws: DW_SUM }).then((d) => d && setSpecs(d))
      .catch((e) => showMsg('화면 구성 오류: ' + (e?.message || e), 'error'));
  }, [showMsg]);

  const base = () => ({ h_id: filters.h_id, s_id: filters.s_id || '', b_id: filters.b_id || '', shop_id: filters.shop_id || 'ALL' });

  const prepList = (rows) => [...(rows || [])]
    .sort((a, b) => String(b.be_datetime || '').localeCompare(String(a.be_datetime || '')) || (Number(a.be_no) || 0) - (Number(b.be_no) || 0))   // PB sort be_dt D be_tm D be_no A
    .map((r) => ({ ...r, _dt: dts(r.be_datetime), be_finish_id: r.be_finish_id || '', _orig: { ...r, be_finish_id: r.be_finish_id || '' }, _uid: ++uidRef.current }));
  const prepBook = (rows) => [...(rows || [])]
    .sort((a, b) => (Number(a.shop_sort_no) || 0) - (Number(b.shop_sort_no) || 0) || String(a.sb_anum || '').localeCompare(String(b.sb_anum || '')))   // PB sort
    .map((r) => ({ ...r, sb_open_dt: String(r.sb_open_dt || '').slice(0, 10), cret_dt: dts(r.cret_dt), mod_dt: dts(r.mod_dt),
      _orig: r, _uid: ++uidRef.current }));

  const fetchTab = async (t) => {
    if (t === 'list') {
      const d0 = dates.list;
      const d = await apiFetch('/api/shop-bankbook/list', { ...base(), fm_dt: d0.fromDate, to_dt: d0.toDate });
      if (!d) return null;
      setLastDt(d.last_dt ? d.last_dt.replace('T', ' ').slice(0, 16) : '');
      setData((p) => ({ ...p, list: prepList(d.rows) }));
      return d.rows || [];
    }
    if (t === 'book') {
      const d = await apiFetch('/api/shop-bankbook/book', base());
      if (!d) return null;
      setData((p) => ({ ...p, book: prepBook(d.rows) }));
      return d.rows || [];
    }
    const d0 = dates.sum;
    const d = await apiFetch('/api/shop-bankbook/sum', { ...base(), fm_dt: d0.fromDate, to_dt: d0.toDate });
    if (!d) return null;
    setSumRes(d);
    return d.rows || [];
  };

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (tab !== 'book' && dates[tab].fromDate > dates[tab].toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    setLoading(true);
    try {
      const rows = await fetchTab(tab);
      if (rows) {
        setSearched((p) => ({ ...p, [tab]: true }));
        if (!rows.length) showMsg('조회된 자료가 없습니다.', 'info');   // PB f_msg(204)
      }
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  };

  const k = kw[tab];
  const setK = (col, v) => setKw((p) => ({ ...p, [tab]: { ...p[tab], [col]: v } }));
  const inAmt = amt(kw.list.be_in_amt); const outAmt = amt(kw.list.be_out_amt);
  const badAmt = (inAmt && isNaN(Number(inAmt))) || (outAmt && isNaN(Number(outAmt)));

  // PB ue_filter 그대로 (글자는 대소문자 구분 없이 포함, 금액은 같은 값)
  const textsOf = (defs, kk) => defs
    .map(([, col]) => [col, String(kk[col] || '').trim().toUpperCase().replace(/anum_replace$/.test(col) ? /-/g : /$^/, '')])
    .filter(([, v]) => v);
  const listFilter = useMemo(() => {
    const texts = textsOf(LIST_TEXT, kw.list);
    if (badAmt) return null;
    const fin = match === 'A' ? null : match;
    const kindId = match !== 'N' && kind ? KIND_ID[kind] : null;
    return (r) => texts.every(([c, v]) => has(r[c], v))
      && (!fin || r.be_finish_yn === fin)
      && (!kindId || r.be_finish_id === kindId)
      && (!inAmt || Number(r.be_in_amt) === Number(inAmt))
      && (!outAmt || Number(r.be_out_amt) === Number(outAmt));
  }, [kw.list, match, kind, inAmt, outAmt, badAmt]); // eslint-disable-line react-hooks/exhaustive-deps
  const sumFilter = useMemo(() => {
    const texts = textsOf(SUM_TEXT, kw.sum);
    return texts.length ? (r) => texts.every(([c, v]) => has(r[c], v)) : undefined;
  }, [kw.sum]); // eslint-disable-line react-hooks/exhaustive-deps
  const bookFilter = useMemo(() => {
    const texts = textsOf(BOOK_TEXT, kw.book);
    return (r) => texts.every(([c, v]) => has(r[c], v)) && (showStopped || r.live_yn === 'Y');
  }, [kw.book, showStopped]); // eslint-disable-line react-hooks/exhaustive-deps

  // 표에 보이는 줄 (거르기 적용) + 줄 번호. 고친 줄은 No 앞에 '*' (PB 행 표시 계산식)
  const shown = useMemo(() => {
    const out = {};
    [['list', listFilter], ['book', bookFilter]].forEach(([t, f]) => {
      const rows = f ? data[t].filter(f) : data[t];
      out[t] = rows.map((r, i) => ({ ...r, _no: `${r._dirty ? '*' : ''}${i + 1}` }));
    });
    return out;
  }, [data, listFilter, bookFilter]);
  const shownRef = useRef(shown); shownRef.current = shown;

  const onCellChange = useCallback((t, idx, key, value) => {
    const target = shownRef.current[t]?.[idx];
    if (!target || target[key] === value) return;
    setData((p) => ({ ...p, [t]: p[t].map((r) => (r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r)) }));
  }, []);
  const onListChange = useCallback((i, key, v) => onCellChange('list', i, key, v), [onCellChange]);
  const onBookChange = useCallback((i, key, v) => onCellChange('book', i, key, v), [onCellChange]);

  // PB dw_5 doubleclicked: 체크 칸 → 그 줄부터 마지막 줄까지 같은 값 (보이는 줄 기준)
  const onBookDbl = useCallback((row, idx, col) => {
    if (!isAdmin || col?.type !== 'checkbox') return;
    const list = shownRef.current.book;
    const value = list[idx]?.[col.key];
    setConfirmDlg({
      show: true, type: 'warning', message: `${col.label}의 선택 라인 부터 마지막 라인까지 설정을 바꾸시겠습니까?`,
      onOk: () => {
        closeConfirm();
        const uids = new Set(list.slice(idx).map((r) => r._uid));
        setData((p) => ({ ...p, book: p.book.map((r) => (uids.has(r._uid) && r[col.key] !== value ? { ...r, [col.key]: value, _dirty: true } : r)) }));
      },
    });
  }, [isAdmin]);

  const doSave = () => {
    if (tab === 'sum') return;
    const keys = tab === 'list' ? LIST_EDIT : BOOK_EDIT;
    const dirty = data[tab].filter((r) => r._dirty && isChanged(r, keys));
    if (!dirty.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }   // PB f_msg(207)
    setConfirmDlg({
      show: true, type: 'confirm', message: `${dirty.length}건을 저장하시겠습니까?`,   // PB f_msg(206)
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const rows = tab === 'list'
            ? dirty.map((r) => ({ biz_id: r.biz_id, be_no: r.be_no, shop_s_id: r.shop_s_id, shop_shop_id: r.shop_shop_id,
              ...Object.fromEntries(LIST_EDIT.map((x) => [x, r[x] ?? null])) }))
            : dirty.map((r) => ({ s_id: r.s_id, shop_id: r.shop_id, shop_shop_nm: r.shop_shop_nm, old_sb_anum: r._orig?.sb_anum,
              ...Object.fromEntries(BOOK_EDIT.map((x) => [x, r[x] ?? null])) }));
          const d = await apiFetchRaw(`/api/shop-bankbook/${tab}/save`, null, { method: 'POST', body: JSON.stringify({ h_id: filters.h_id, rows }) });
          showMsg(`저장했습니다. (${d?.updated ?? 0}건)`, 'success');   // PB f_msg(205)
          await fetchTab(tab);   // PB POST ue_retrieve
        } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };

  const openPop = () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }   // PB f_msg(403)
    setPopOpen(true);
  };

  const textInputs = (tab === 'list' ? LIST_TEXT : tab === 'sum' ? SUM_TEXT : BOOK_TEXT).map(([label, col]) => (
    <ClearableInput key={col} value={k[col] || ''} onChange={(e) => setK(col, e.target.value)} onClear={() => setK(col, '')}
      placeholder={`${label} 검색`} className="placeholder-faint" style={{ ...INPUT_STYLE, width: 110 }} />
  ));
  const canSaveTab = isAdmin && tab !== 'sum';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: false, search: true, delete: false, save: canSaveTab, close: true }}
          onButton={(b) => (b === 'search' ? doSearch() : b === 'save' ? doSave() : b === 'close' ? onClose?.() : null)}>
          {tab !== 'book' && (
            <DateRangePicker fromDate={dates[tab].fromDate} toDate={dates[tab].toDate}
              onChange={(v) => setDates((p) => ({ ...p, [tab]: v }))} label="기간" presets={PRESETS} />
          )}
          {tab === 'list' && lastDt && <span style={{ fontSize: 12, color: '#6b7280' }}>최종 반영 시간 {lastDt}</span>}
          {tab === 'list' && (
            <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={openPop}>거래내역 계정분류</button>
          )}
        </PageToolbar>
      </div>

      <div className="tab-header">
        <button type="button" className={`tab-btn ${tab === 'list' ? 'active' : ''}`} onClick={() => setTab('list')}>통장 거래 내역</button>
        {isAdmin && <button type="button" className={`tab-btn ${tab === 'sum' ? 'active' : ''}`} onClick={() => setTab('sum')}>계좌별 잔액 내역</button>}
        {isAdmin && <button type="button" className={`tab-btn ${tab === 'book' ? 'active' : ''}`} onClick={() => setTab('book')}>매장별 통장 등록</button>}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '6px 10px', borderBottom: '1px solid #e5e7eb' }}>
        {textInputs}
        {tab === 'list' && (
          <>
            <ClearableInput value={k.be_in_amt || ''} onChange={(e) => setK('be_in_amt', e.target.value)} onClear={() => setK('be_in_amt', '')}
              placeholder="입금액 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 100 }} />
            <ClearableInput value={k.be_out_amt || ''} onChange={(e) => setK('be_out_amt', e.target.value)} onClear={() => setK('be_out_amt', '')}
              placeholder="출금액 검색" className="placeholder-faint" style={{ ...INPUT_STYLE, width: 100 }} />
            <span className="filter-label">매칭여부</span>
            <div className="toolbar-radio-group">
              {[['A', '전체'], ['Y', '매칭'], ['N', '미매칭']].map(([v, l]) => (
                <label key={v}><input type="radio" name="be_match" checked={match === v} onChange={() => setMatch(v)} /><span>{l}</span></label>
              ))}
            </div>
            <select value={kind} onChange={(e) => setKind(e.target.value)} style={{ ...INPUT_STYLE, width: 100 }} disabled={match === 'N'}>
              <option value="">(구분 전체)</option>
              {Object.keys(KIND_ID).map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            {badAmt && <span style={{ fontSize: 12, color: '#dc2626' }}>입금액·출금액은 숫자만 입력할 수 있습니다.</span>}
          </>
        )}
        {tab === 'book' && (
          <label style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={showStopped} onChange={(e) => setShowStopped(e.target.checked)} />사용 중지 조회
          </label>
        )}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: tab === 'sum' ? 'auto' : 'hidden' }}>
        {tab === 'list' && (
          <DataGrid menuId={MENU_ID} gridId="dw_1" columns={asCols(LIST_COLUMNS, isAdmin)} data={shown.list}
            onCellChange={isAdmin ? onListChange : undefined} cancelField="_none" excelName="export"
            emptyMessage={searched.list ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
        )}
        {tab === 'sum' && (specs[DW_SUM] ? <PbGrid spec={specs[DW_SUM]} data={sumRes} filter={sumFilter} /> : null)}
        {tab === 'book' && (
          <DataGrid menuId={MENU_ID} gridId="dw_5" columns={asCols(BOOK_COLUMNS, isAdmin)} data={shown.book}
            onCellChange={isAdmin ? onBookChange : undefined} onCellDblClick={onBookDbl} cancelField="_none" excelName="export"
            showFooter={false} /* 통장 등록 코드표 — 더할 숫자 없음(CLAUDE.md §26) */
            emptyMessage={searched.book ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
        )}
      </div>

      {popOpen && <BankbookMinorPop hId={filters.h_id} canSave={isAdmin} showMsg={showMsg} onClose={() => setPopOpen(false)} />}
      <LoadingOverlay show={loading} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ShopBankbookRtv;
