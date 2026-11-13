/**
 * ExpenseEntryCret – 입출금 내역 등록 (입출금관리 > 입출금 내역 등록)  [CCSFG 2026-11-09 PB 그대로 다시 만듦]
 * PB 원본: w_expense_entry_cret (ccexpense.pbl, d_expense_entry_cret · d_expense_rtv · d_expense_minor_dddw_list)
 * API: backend/expense/expense_entry_pb_router.py (/api/expense-entry-pb) · 첨부: IfFtpDialog (/api/if-ftp, 종류 EXPENSE_ENTRY)
 * (전에 쓰던 webCC 방식 화면·API /api/expense-entry-cret 는 모바일 ExpenseEntryCretMobile 이 그대로 쓴다)
 *
 * - 하루 단위: 날짜를 바꾸면 바로 다시 조회 (PB dp_1.valuechanged). 전체·입금·출금을 바꿔도 다시 조회
 * - 왼쪽 '지출/수입 명칭' 목록(분류로 거름)에서 계정을 **더블클릭하면 새 줄** (PB ue_add_epse) — [신규]는 안내만 (PB ue_new)
 * - [삭제]: 새 줄은 지움, 저장된 줄은 '취소' 체크 → 저장해야 반영 (PB ue_delete)
 * - '전체조회' 를 끄면 취소된 줄은 숨김 (PB dw_1.ue_filter)
 * - 엑셀 등록: A 계정명 · B 사업자번호 · C 거래처명 · D 메모(내역) · E 증빙유형 · F 결제유형 · G 금액 (2행부터, PB wf_tg_insert_excel)
 * - 저장: 마감된 날 막음, 금액 0 안 됨, 내역 필수 (서버). 새 줄 번호는 서버가 (화면 줄 음수 · 엑셀 줄 101~)
 * - [webCC 에서 남김 — 사용자 지시 2026-11-09] 금액을 넣으면 공급가 = 금액 ÷ 1.1, 부가세 = 나머지. 공급가·부가세를 고치면 금액은 그대로 두고 서로 맞춤
 *   (엑셀 줄은 PB 처럼 공급가 = 금액, 부가세 0)
 * - '첨부파일' 칸: 누르면 첨부 파일관리 창 (PB cal_iff_no → w_if_ftp_cret)
 */
import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import PageToolbar from './PageToolbar';
import DataGrid from './DataGrid';
import LoadingOverlay from './LoadingOverlay';
import ConfirmDialog from './ConfirmDialog';
import AlertDialog from './AlertDialog';
import { INPUT_STYLE } from './ClearableInput';
import { useAbort, apiFetchRaw } from './fetchUtils';
import { numFmt } from './formatUtils';
import { todayStr } from './pbTerm';
import { readExcelRows } from './excelImport';
import IfFtpDialog from './IfFtpDialog';

const MENU_ID = 'm_expense_entry_cret';

/* ── 코드표 (PB d_expense_entry_cret 칸 values) ── */
const ST_OPTIONS = [['G', '일반'], ['P', '구매'], ['T', '세무'], ['R', '외상'], ['S', '급여'], ['X', '기타']].map(([value, label]) => ({ value, label }));
const BIZ_OPTIONS = [['B', '영수증'], ['T', '세금계산서'], ['F', '계산서'], ['A', '지출증빙']].map(([value, label]) => ({ value, label }));
const CRG_OPTIONS = [['C', '현금'], ['D', '신용카드'], ['O', '온라인'], ['P', '상품권'], ['R', '외상'], ['M', '적립금결제'], ['H', '체크카드'], ['X', '기타']]
  .map(([value, label]) => ({ value, label }));
// 엑셀 이름 → 코드 (PB wf_tg_insert_excel)
const XL_BIZ = { 영수증: 'B', 세금계산서: 'T', 계산서: 'F', 지출증빙: 'A' };
const XL_CRG = { 현금: 'C', 신용카드: 'D', 온라인: 'O', 체크카드: 'H', 외상: 'R', 기타: 'X' };
// 글자 한도 = EXPENSE_ENTRY varchar 바이트 (sys.columns 2026-11-09, 서버 expense_entry_pb_db.BYTES 와 같게)
const dtFmt = (v) => (v ? `${String(v).slice(0, 10)} ${String(v).slice(11, 16)}` : '');
const splitVat = (total) => { const t = Number(total) || 0; const sup = Math.round(t / 1.1); return { sup, tax: t - sup }; };
const post = (url, body) => apiFetchRaw(url, null, { method: 'POST', body: JSON.stringify(body) });

const ExpenseEntryCret = ({ user, onClose }) => {
  const { apiFetch } = useAbort();
  const [filters, setFilters] = useState({
    h_id: user?.h_id || '', s_id: user?.s_id || '', b_id: user?.b_id || '', shop_id: user?.shop_id || 'ALL',
  });
  const [bsnDt, setBsnDt] = useState(todayStr());
  const [dps, setDps] = useState('');          // '' 전체 · Y 입금 · N 출금 (PB rb_1·rb_2·rb_3)
  const [showAll, setShowAll] = useState(false);   // 전체조회 (취소 줄도)
  const [minor, setMinor] = useState('');      // 분류
  const [data, setData] = useState([]);
  const [info, setInfo] = useState({ accounts: [], eps_names: {}, minors: [], shop_nm: '' });
  const [searched, setSearched] = useState(false);
  const [selUid, setSelUid] = useState(null);
  const [selAcc, setSelAcc] = useState('');
  const [ftpRow, setFtpRow] = useState(null);
  const [loading, setLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [alertType, setAlertType] = useState('info');
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null });
  const showMsg = useCallback((msg, type = 'info') => { setAlertMsg(msg); setAlertType(type); }, []);
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));
  const uidRef = useRef(0);
  const fileRef = useRef(null);
  const isShopSelected = !!filters.shop_id && filters.shop_id !== 'ALL';

  const doSearch = useCallback(async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const d = await apiFetch('/api/expense-entry-pb/day', {
        h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', bsn_dt: bsnDt, dps_yn: dps,
      });
      if (!d) return;
      setData((d.rows || []).map((r) => ({ ...r, _uid: ++uidRef.current })));
      setInfo({ accounts: d.accounts || [], eps_names: d.eps_names || {}, minors: d.minors || [], shop_nm: d.shop_nm || '' });
      setSelUid(null);
      setSearched(true);
    } catch (e) {
      showMsg('조회 오류: ' + (e?.message || e), 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, bsnDt, dps, apiFetch, showMsg]);

  // 날짜·입금/출금·브랜드·매장을 바꾸면 다시 조회 (PB dp_1.valuechanged · 라디오는 다음 조회 인자)
  useEffect(() => { if (filters.h_id && filters.s_id) doSearch(); }, [bsnDt, dps, filters.s_id, filters.shop_id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => (showAll ? data : data.filter((r) => r.live_yn !== 'N' || r._isNew)), [data, showAll]);
  const visRef = useRef(visible);
  visRef.current = visible;
  const accounts = useMemo(() => info.accounts.filter((a) => !minor || a.epsmr_id === minor), [info.accounts, minor]);
  const epsOptions = useMemo(() => Object.entries(info.eps_names).map(([value, label]) => ({ value, label })), [info.eps_names]);

  /* PB ue_add_epse — 계정 더블클릭 → 새 줄 */
  const addRow = (acc) => {
    if (!isShopSelected) { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (!searched) { showMsg('먼저 조회하세요.', 'warning'); return; }
    const row = {
      _uid: ++uidRef.current, _new: true, _src: 'C', _dirty: true,
      shop_id: filters.shop_id, shop_shop_nm: info.shop_nm, bsn_dt: bsnDt, eps_id: acc.eps_id, live_yn: 'Y', epse_st: 'G', memo: '',
      epse_dps_yn: acc.eps_dps_yn || 'N', epse_biz_st: '', epse_crg_st: '', epse_real_amt: 0, epse_amt: 0, epse_tax_amt: 0, iff_no: 0,
    };
    setData((p) => [...p, row]);
    setSelUid(row._uid);
  };

  const handleCellChange = useCallback((rowIdx, key, value) => {
    const target = visRef.current?.[rowIdx];
    if (!target || target[key] === value) return;
    setData((prev) => prev.map((r) => {
      if (r._uid !== target._uid) return r;
      const upd = { ...r, [key]: value, _dirty: true };
      const total = Number(upd.epse_real_amt) || 0;
      if (key === 'epse_real_amt') {   // [webCC] 금액 → 공급가·부가세 (÷1.1)
        const { sup, tax } = splitVat(total);
        upd.epse_real_amt = total; upd.epse_amt = sup; upd.epse_tax_amt = tax;
      }
      if (key === 'epse_amt') upd.epse_tax_amt = total - (Number(value) || 0);   // 금액은 그대로, 나머지만 맞춤
      if (key === 'epse_tax_amt') upd.epse_amt = total - (Number(value) || 0);
      return upd;
    }));
  }, []);

  const doNew = () => showMsg('좌측의 계정을 더블클릭하면 내역이 자동 생성됩니다!', 'info');   // PB ue_new 문구

  const doDelete = () => {
    const row = data.find((r) => r._uid === selUid);
    if (!row) { showMsg('지울 줄을 고르세요.', 'warning'); return; }
    if (row._new) { setData((p) => p.filter((r) => r._uid !== row._uid)); setSelUid(null); return; }
    setData((p) => p.map((r) => (r._uid === row._uid ? { ...r, live_yn: 'N', _dirty: true } : r)));
    showMsg('취소 체크되었습니다.\n작업 완료 후 저장하면 완료됩니다.', 'info');   // PB 문구
  };

  const doSave = () => {
    const dirty = data.filter((r) => r._dirty);
    if (!dirty.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
    setConfirmDlg({ show: true, message: `${dirty.length}건을 저장하시겠습니까?`, onOk: async () => {
      closeConfirm();
      const all = visRef.current;
      setLoading('저장 중…');
      try {
        const d = await post('/api/expense-entry-pb/save', {
          h_id: filters.h_id, s_id: filters.s_id, shop_id: filters.shop_id || 'ALL', bsn_dt: bsnDt,
          rows: dirty.map((r) => ({ ...r, _line: all.findIndex((x) => x._uid === r._uid) + 1 || '' })),
        });
        if (!d) return;
        showMsg(`저장했습니다. (새 줄 ${d.inserted}건 · 고친 줄 ${d.updated}건)`, 'success');
        await doSearch();
      } catch (e) {
        showMsg('저장 오류: ' + (e?.message || e), 'error');
      } finally {
        setLoading(false);
      }
    } });
  };

  /* PB p_excel → wf_tg_insert_excel */
  const startExcel = () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (!isShopSelected) { showMsg('매장을 선택하세요.', 'warning'); return; }
    if (!searched) { showMsg('먼저 조회하세요.', 'warning'); return; }
    fileRef.current?.click();
  };
  const importExcel = async (file) => {
    try {
      const lines = await readExcelRows(file);
      if (!lines.length) { showMsg('엑셀 2행부터 자료가 없습니다.', 'warning'); return; }
      const byName = {};
      info.accounts.forEach((a) => { if (!(a.eps_nm in byName)) byName[a.eps_nm] = a; });
      const add = [];
      for (let i = 0; i < lines.length; i += 1) {
        const r = lines[i].r;
        const nm = String(r[0] ?? '').trim();
        const acc = byName[nm];
        if (!acc) { showMsg(`${i + 1} 라인의 계정명이 잘못 되었습니다.\n확인 하시기 바랍니다.(${nm})`, 'warning'); return; }   // PB 문구
        const biz = XL_BIZ[String(r[4] ?? '').trim()];
        if (!biz) { showMsg(`${i + 1}라인의 증빙유형이 잘못 되었습니다.\n엑셀 문서를 다시 확인하시기 바랍니다.`, 'warning'); return; }
        const crg = XL_CRG[String(r[5] ?? '').trim()];
        if (!crg) { showMsg(`${i + 1}라인의 결제유형이 잘못 되었습니다.\n엑셀 문서를 다시 확인하시기 바랍니다.`, 'warning'); return; }
        const amt = Number(String(r[6] ?? '').replace(/,/g, '')) || 0;
        add.push({
          _uid: ++uidRef.current, _new: true, _src: 'E', _dirty: true,
          shop_id: filters.shop_id, shop_shop_nm: info.shop_nm, bsn_dt: bsnDt, eps_id: acc.eps_id, live_yn: 'Y', epse_st: 'G', epse_dps_yn: 'N',
          epse_trd_biz_no: String(r[1] ?? '').trim(), epse_trd_nm: String(r[2] ?? '').trim(), memo: String(r[3] ?? '').trim(),
          epse_biz_st: biz, epse_crg_st: crg, epse_real_amt: amt, epse_amt: amt, epse_tax_amt: 0, iff_no: 0,   // PB: 공급가 = 금액, 부가세 0
        });
      }
      setData((p) => [...p, ...add]);
      showMsg(`엑셀 ${add.length}줄을 넣었습니다. 확인 후 저장하세요.`, 'success');
    } catch (e) {
      showMsg('엑셀 읽기 오류: ' + (e?.message || e), 'error');
    }
  };

  const ed = (row) => row.live_yn !== 'N' || row._new;   // 취소된 줄은 '취소' 칸만
  const columns = useMemo(() => [
    { key: 'shop_shop_nm', label: '매장명', width: 110 },   // 새 줄은 고른 매장 이름 (PB 엑셀 등록과 같게)
    { key: 'bsn_dt', label: '발생일자', width: 90, align: 'center', format: (v) => String(v || '').slice(0, 10) },
    { key: 'eps_id', label: '계정', width: 130, type: 'select', selectArrow: true, options: epsOptions, editable: ed },
    { key: 'live_yn', label: '취소', width: 45, type: 'checkbox', checkedValue: 'N', uncheckedValue: 'Y', align: 'center', editable: true },
    { key: 'epse_st', label: '거래 구분', width: 70, type: 'select', options: ST_OPTIONS, align: 'center', editable: ed },
    { key: 'memo', label: '내역', width: 200, editable: ed, maxBytes: 200 },
    { key: 'epse_dps_yn', label: '입금', width: 45, align: 'center', format: (v) => (v === 'Y' ? '☑' : '☐') },
    { key: 'iff_no', label: '첨부파일', width: 65, align: 'center', format: (v) => (Number(v) ? 'O' : '-'),
      cellStyle: () => ({ color: '#2563eb', fontWeight: 700, cursor: 'pointer' }) },
    { key: 'epse_biz_st', label: '증빙유형', width: 90, type: 'select', selectArrow: true, options: BIZ_OPTIONS, align: 'center', editable: ed },
    { key: 'epse_crg_st', label: '결제 유형', width: 90, type: 'select', selectArrow: true, options: CRG_OPTIONS, align: 'center', editable: ed },
    { key: 'epse_real_amt', label: '금액', width: 95, type: 'num', editable: ed, cellStyle: () => ({ fontWeight: 700 }),
      headerTip: '[금액]\n금액을 넣으면 **공급가 = 금액 ÷ 1.1**, **부가세 = 금액 − 공급가**로 채워집니다.\n{#fbbf24}부가세가 없는 것(인건비·보험료 등)은 부가세를 0으로 지우세요.{/}' },
    { key: 'epse_amt', label: '공급가', width: 85, type: 'num', editable: ed },
    { key: 'epse_tax_amt', label: '부가세', width: 75, type: 'num', editable: ed },
    { key: 'epse_trd_nm', label: '업체명', width: 110, editable: ed, maxBytes: 50 },
    { key: 'epse_trd_biz_no', label: '사업자번호', width: 100, align: 'center', editable: ed, maxBytes: 15 },
    { key: 'epse_draft_amt', label: '일급여', width: 80, type: 'num', editable: ed },
    { key: 'suser_nm', label: '직원명', width: 80, editable: ed, maxBytes: 50 },
    { key: 'suser_tel_nb', label: '직원 전화번호', width: 100, editable: ed, maxBytes: 20 },
    { key: 'suser_rgst_nb', label: '전자문서번호', width: 100, editable: ed, maxBytes: 20 },
    { key: 'epse_bank_nm', label: '은행명', width: 80, editable: ed, maxBytes: 50 },
    { key: 'epse_anum', label: '계좌번호', width: 120, editable: ed, maxBytes: 50 },
    { key: 'epse_bank_onr_nm', label: '예금주', width: 80, editable: ed, maxBytes: 50 },
    { key: 'cret_usrid', label: '등록ID', width: 75 },
    { key: 'cret_dt', label: '등록일', width: 115, align: 'center', format: dtFmt },
    { key: 'mod_usrid', label: '수정ID', width: 75 },
    { key: 'mod_dt', label: '수정일', width: 115, align: 'center', format: dtFmt },
  ], [epsOptions]);   // eslint-disable-line react-hooks/exhaustive-deps

  const selectedIdx = useMemo(() => visible.findIndex((r) => r._uid === selUid), [visible, selUid]);
  const onButton = (k) => ({ search: doSearch, new: doNew, delete: doDelete, save: doSave, close: () => onClose?.() }[k]?.());
  const radio = (v, l) => (
    <label key={v}><input type="radio" name="eps_dps" checked={dps === v} onChange={() => setDps(v)} /><span>{l}</span></label>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', position: 'relative' }}>
      <div className="toolbar-dates-below">
        <PageToolbar user={user} filters={filters} onFilterChange={setFilters}
          buttons={{ new: true, search: true, delete: isShopSelected, save: true, close: true }} onButton={onButton}>
          <span className="filter-label">날짜</span>
          <input type="date" value={bsnDt} onChange={(e) => e.target.value && setBsnDt(e.target.value)} style={{ ...INPUT_STYLE, width: 125 }} />
          <select value={minor} onChange={(e) => setMinor(e.target.value)} style={{ ...INPUT_STYLE, width: 120 }} title="분류">
            <option value="">!분류 선택!</option>
            {info.minors.map((m) => <option key={m.epsmr_id} value={m.epsmr_id}>{m.epsmr_nm}</option>)}
          </select>
          <div className="toolbar-radio-group">{radio('', '전체')}{radio('Y', '입금')}{radio('N', '출금')}</div>
          <label style={{ fontSize: 12 }}><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />전체조회</label>
          <button type="button" className="tbtn" style={{ padding: '4px 10px', height: 26 }} onClick={startExcel}>엑셀 등록</button>
          <span style={{ fontSize: 11, color: '#6b7280' }} title={'증빙유형: 영수증, 세금계산서, 계산서, 지출증빙\n결제유형: 현금, 신용카드, 온라인, 체크카드, 외상, 기타'}>
            엑셀 순서 A 계정명 · B 사업자번호 · C 거래처명 · D 메모(내역) · E 증빙유형 · F 결제유형 · G 금액
          </span>
          <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importExcel(f); }} />
        </PageToolbar>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 6, padding: 6, overflow: 'hidden' }}>
        {/* 왼쪽: 지출/수입 명칭 (PB dw_eps_ts) — 더블클릭하면 새 줄 */}
        <div style={{ width: 210, flex: 'none', display: 'flex', flexDirection: 'column', border: '1px solid #d0d7e2', borderRadius: 4, overflow: 'hidden' }}>
          <div style={{ padding: '6px 8px', background: '#eef2f7', fontSize: 12, fontWeight: 700, borderBottom: '1px solid #d0d7e2' }}>지출/수입 명칭</div>
          <div style={{ flex: 1, overflow: 'auto' }}>
            {accounts.map((a, i) => (
              <div key={a.eps_id} onClick={() => setSelAcc(a.eps_id)} onDoubleClick={() => addRow(a)}
                title="더블클릭하면 내역이 생깁니다"
                style={{ display: 'flex', gap: 6, padding: '5px 8px', fontSize: 12, cursor: 'pointer', borderBottom: '1px solid #f1f5f9',
                  background: selAcc === a.eps_id ? '#dbeafe' : (i % 2 ? '#fafbfc' : '#fff') }}>
                <span style={{ width: 22, color: '#9ca3af', textAlign: 'right' }}>{i + 1}</span>
                <span style={{ flex: 1, color: a.eps_dps_yn === 'Y' ? '#2563eb' : '#111827' }}>{a.eps_nm}</span>
                {a.eps_dps_yn === 'Y' && <span style={{ fontSize: 10, color: '#2563eb' }}>입금</span>}
              </div>
            ))}
            {!accounts.length && <div style={{ padding: 12, fontSize: 12, color: '#9ca3af' }}>{searched ? '계정이 없습니다.' : '조회하면 계정이 나옵니다.'}</div>}
          </div>
          <div style={{ padding: '4px 8px', fontSize: 11, color: '#6b7280', borderTop: '1px solid #e5e7eb' }}>{accounts.length} Lines · 더블클릭 = 새 줄</div>
        </div>

        <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
          <DataGrid
            menuId={MENU_ID} gridId="dw_1" columns={columns} data={visible} showFooter
            onCellChange={handleCellChange}
            onRowClick={(row) => setSelUid(row?._uid ?? null)}
            onCellSingleClick={(row, _i, col) => {
              if (col?.key !== 'iff_no' || !row) return;
              if (row._new) { showMsg('내역 저장 후 파일 등록이 가능합니다.\n파일 등록을 하려면 내역을 먼저 저장하세요.', 'warning'); return; }   // PB 문구
              setFtpRow(row);
            }}
            selectedRowIndex={selectedIdx >= 0 ? selectedIdx : null}
            excelName="입출금내역"
            emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'}
          />
        </div>
      </div>

      <IfFtpDialog show={!!ftpRow} kind="EXPENSE_ENTRY"
        target={ftpRow ? { h_id: filters.h_id, s_id: filters.s_id, shop_id: ftpRow.shop_id, dt: String(ftpRow.bsn_dt || '').slice(0, 10), no: ftpRow.eps_no } : null}
        title={ftpRow ? `${String(ftpRow.bsn_dt || '').slice(0, 10)} ${info.eps_names[ftpRow.eps_id] || ''} ${ftpRow.memo || ''}`.trim() : ''}
        onClose={(changed, inf) => {
          if (changed && ftpRow) setData((prev) => prev.map((r) => (r._uid === ftpRow._uid ? { ...r, iff_no: inf?.iff_no || 0 } : r)));
          setFtpRow(null);
        }} />
      <LoadingOverlay show={!!loading} message={typeof loading === 'string' ? loading : undefined} />
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
      <AlertDialog show={!!alertMsg} message={alertMsg} type={alertType} onClose={() => setAlertMsg('')} />
    </div>
  );
};

export default ExpenseEntryCret;
