/**
 * MainExpenseReg – 수도광열비 분석 > '수도광열비 등록' 탭  [CCSFG 2026-10-23]
 * PB: w_main_expense_rtv tabpage_2 (d_main_expense_entry_cret — EXPENSE_ENTRY, 계정 목록 d_main_expense_dddw_list)
 * API: /api/main-expense/reg (조회) · /reg/accounts (계정 목록) · /reg/save (저장·삭제) · /api/business/shops ([매장ID 다운])
 *
 *  - [조회] (h, s, shop, 기간) 브랜드 필수. 고칠 수 있는 칸 = 계정·메모·결제 유형·금액·업체명·사업자번호·은행명·계좌번호·예금주 (PB tabsequence)
 *  - [엑셀 등록] PB wf_excel_insert: A 매장ID · B 일자 · C 계정명 · D 업체명 · E 금액 · F 은행명 · G 계좌번호 · H 예금주 · I 메모(내역), 2행부터
 *               → 표 끝에 새 줄. 은행명·계좌번호·예금주는 PB 처럼 옮기지 않는다(새 줄은 [저장] 뒤 표에서 고침). 매장·계정 확인은 서버(PB 문구)
 *  - [저장] 고친 칸만 UPDATE · 새 줄 INSERT, [삭제] 고른 줄 바로 DELETE (PB ue_delete → ue_save('D'))
 * 사용: MainExpenseRtv.jsx (부모 툴바 [조회]·[저장]·[삭제]가 ref 로 부름)
 */
import React, { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import DataGrid from './DataGrid';
import ConfirmDialog from './ConfirmDialog';
import { apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_main_expense_rtv';
const CRG_ST = [['C', '현금'], ['D', '신용카드'], ['O', '온라인'], ['P', '상품권'], ['R', '외상'], ['M', '적립금결제'], ['H', '체크카드'], ['X', '기타']]
  .map(([value, label]) => ({ value, label }));
// 고칠 수 있는 칸 — 바이트 한도는 EXPENSE_ENTRY sys.columns varchar 길이 (backend _TEXT 와 같음)
const EDIT_KEYS = ['eps_id', 'memo', 'epse_crg_st', 'epse_real_amt', 'epse_trd_nm', 'epse_trd_biz_no', 'epse_bank_nm', 'epse_anum', 'epse_bank_onr_nm'];
const EXCEL_HEAD = ['매장ID', '일자', '계정명', '업체명', '금액', '은행명', '계좌번호', '예금주', '메모(내역)'];

const dt = (v) => (v ? String(v).replace('T', ' ').slice(0, 19) : '');
const pad = (n) => String(n).padStart(2, '0');
/** 엑셀 일자 칸: 날짜 일련번호·Date·'2026-10-01'·'20261001' 모두 'YYYY-MM-DD' 로 */
const excelDate = (v) => {
  if (v instanceof Date) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  if (typeof v === 'number') { const d = XLSX.SSF.parse_date_code(v); return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : String(v); }
  const s = String(v ?? '').trim();
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`;
  return s.replace(/[./]/g, '-').slice(0, 10);
};
const str = (v) => { const s = String(v ?? '').trim(); return s === '' ? null : s; };

const MainExpenseReg = forwardRef(({ filters, dates, showMsg, setLoading }, ref) => {
  const [data, setData] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [searched, setSearched] = useState(false);
  const [sel, setSel] = useState(-1);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null, type: 'confirm' });
  const uidRef = useRef(0);
  const dataRef = useRef(data); dataRef.current = data;
  const accRef = useRef(accounts); accRef.current = accounts;
  const fileRef = useRef(null);
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));

  const columns = useMemo(() => [
    { key: '_no', label: 'No', width: 40, align: 'center', noSum: true },
    { key: 'shop_nm', label: '매장명', width: 115 },
    { key: 'bsn_dt', label: '발생일자', width: 95, align: 'center' },
    { key: 'eps_id', label: '계정', width: 150, type: 'select', editable: true,
      options: accounts.map((a) => ({ value: a.eps_id, label: a.eps_nm || a.eps_id })) },
    { key: 'memo', label: '메모(내역)', width: 260, editable: true, maxBytes: 200 },
    { key: 'epse_crg_st', label: '결제 유형', width: 85, type: 'select', editable: true, options: CRG_ST },
    { key: 'epse_real_amt', label: '금액', width: 95, align: 'right', type: 'num', editable: true },
    { key: 'epse_trd_nm', label: '업체명', width: 110, editable: true, maxBytes: 50 },
    { key: 'epse_trd_biz_no', label: '사업자번호', width: 100, editable: true, maxBytes: 15 },
    { key: 'epse_bank_nm', label: '은행명', width: 95, editable: true, maxBytes: 50 },
    { key: 'epse_anum', label: '계좌번호', width: 135, editable: true, maxBytes: 50 },
    { key: 'epse_bank_onr_nm', label: '예금주', width: 90, editable: true, maxBytes: 50 },
    { key: 'cret_usrid', label: '등록ID', width: 90, align: 'center' }, { key: 'cret_dt', label: '등록일자', width: 140, align: 'center' },
    { key: 'mod_usrid', label: '수정ID', width: 90, align: 'center' }, { key: 'mod_dt', label: '수정일자', width: 140, align: 'center' },
  ], [accounts]);

  const base = () => ({ h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' });
  const load = useCallback(async () => {
    const d = await apiFetchRaw('/api/main-expense/reg', { ...base(), fm_dt: dates.fromDate, to_dt: dates.toDate });
    return (d?.rows || []).map((r, i) => ({ ...r, _no: i + 1, bsn_dt: String(r.bsn_dt || '').slice(0, 10),
      cret_dt: dt(r.cret_dt), mod_dt: dt(r.mod_dt), _orig: r, _uid: ++uidRef.current }));
  }, [filters, dates]); // eslint-disable-line react-hooks/exhaustive-deps

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    if (dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    setLoading(true);
    try {
      const [rows, acc] = await Promise.all([load(), apiFetchRaw('/api/main-expense/reg/accounts', base())]);
      setAccounts(acc || []);
      setData(rows); setSearched(true); setSel(-1);
      if (!rows.length) showMsg('조회된 자료가 없습니다.', 'info');   // PB f_msg(204)
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };

  const post = (body) => apiFetchRaw('/api/main-expense/reg/save', null,
    { method: 'POST', body: JSON.stringify({ h_id: filters.h_id, s_id: filters.s_id, ...body }) });

  const doSave = () => {
    const dirty = data.filter((r) => r._dirty || r._new);
    if (!dirty.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'confirm', message: `${dirty.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const rows = dirty.map((r) => {
            if (r._new) {
              return { _new: true, _line: r._line, shop_id: r.shop_id, bsn_dt: r.bsn_dt, eps_nm: r.eps_nm,
                epse_trd_nm: r.epse_trd_nm, epse_amt: r.epse_real_amt, memo: r.memo };
            }
            // 바뀐 칸만 보낸다 (서버는 보낸 칸만 UPDATE)
            const out = { shop_id: r.shop_id, bsn_dt: r.bsn_dt, eps_no: r.eps_no };
            EDIT_KEYS.forEach((k) => { if ((r[k] ?? null) !== (r._orig?.[k] ?? null)) out[k] = r[k]; });
            return out;
          });
          const d = await post({ rows, deletes: [] });
          showMsg(`저장했습니다. (수정 ${d?.updated ?? 0}건 · 추가 ${d?.inserted ?? 0}건)`, 'success');
          setData(await load()); setSel(-1);
        } catch (e) { showMsg('저장 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };

  const doDelete = () => {
    const r = data[sel];
    if (!r) { showMsg('선택된 항목이 없습니다.', 'warning'); return; }
    if (r._new) { setData((p) => p.filter((x) => x._uid !== r._uid)); setSel(-1); return; }
    setConfirmDlg({
      show: true, type: 'error', message: `${r.shop_nm || r.shop_id} ${r.bsn_dt} 자료를 삭제하시겠습니까?`,
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          await post({ rows: [], deletes: [{ shop_id: r.shop_id, bsn_dt: r.bsn_dt, eps_no: r.eps_no }] });
          showMsg('삭제했습니다.', 'success');
          setData(await load()); setSel(-1);
        } catch (e) { showMsg('삭제 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
      },
    });
  };

  useImperativeHandle(ref, () => ({ doSearch, doSave, doDelete }));

  const onCellChange = useCallback((idx, key, value) => {
    const target = dataRef.current[idx];
    if (!target || target[key] === value) return;
    let v = value;
    if (key === 'epse_real_amt') { const n = Number(String(value ?? '').replace(/,/g, '')); v = String(value ?? '').trim() === '' ? null : Number.isNaN(n) ? value : n; }
    // 새 줄(엑셀)은 계정명으로 저장하므로 계정을 고르면 계정명도 바꾼다
    const extra = key === 'eps_id' && target._new ? { eps_nm: accRef.current.find((a) => a.eps_id === v)?.eps_nm ?? v } : {};
    setData((p) => p.map((r) => (r._uid === target._uid ? { ...r, [key]: v, ...extra, _dirty: true } : r)));
  }, []);

  /* [엑셀 등록] PB wf_excel_insert — 2행부터 */
  const importExcel = async (file) => {
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
      const lines = aoa.map((r, i) => ({ r, line: i + 1 })).slice(1).filter(({ r }) => r.some((v) => String(v).trim() !== ''));
      if (!lines.length) { showMsg('엑셀 2행부터 자료가 없습니다.', 'warning'); return; }
      const start = dataRef.current.length;
      const add = lines.map(({ r, line }, i) => {
        const eps = str(r[2]);
        const amt = String(r[4] ?? '').trim() === '' ? null : Number(String(r[4]).replace(/,/g, ''));
        return {
          _new: true, _line: line, _uid: ++uidRef.current, _no: start + i + 1, shop_id: str(r[0]), shop_nm: str(r[0]), bsn_dt: excelDate(r[1]),
          eps_nm: eps, eps_id: accounts.find((a) => a.eps_nm === eps)?.eps_id ?? eps, epse_trd_nm: str(r[3]),
          epse_real_amt: Number.isNaN(amt) ? r[4] : amt, memo: str(r[8]), epse_crg_st: 'X',
        };
      });
      setData((p) => [...p, ...add]); setSearched(true);
      showMsg(`엑셀 ${add.length}줄을 표 끝에 붙였습니다. [저장]을 눌러야 반영됩니다.`, 'info');
    } catch (e) { showMsg('엑셀 읽기 오류: ' + (e?.message || e), 'error'); }
  };
  const downTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([EXCEL_HEAD, EXCEL_HEAD.map(() => '')]);
    ws['!cols'] = EXCEL_HEAD.map(() => ({ wch: 13 }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '수도광열비');
    XLSX.writeFile(wb, '수도광열비_엑셀양식.xlsx');
  };
  /* [매장ID 다운] 고른 브랜드의 매장 목록 */
  const downShops = async () => {
    if (!filters.s_id) { showMsg('브랜드를 선택하세요.', 'warning'); return; }
    try {
      const rows = await apiFetchRaw('/api/business/shops', { h_id: filters.h_id, s_id: filters.s_id, b_id: filters.b_id || '' });
      const ws = XLSX.utils.aoa_to_sheet([['ID', 'name'], ...(rows || []).map((r) => [r.shop_id, r.shop_nm])]);
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '매장ID');
      XLSX.writeFile(wb, '매장ID.xlsx');
    } catch (e) { showMsg('매장 목록 오류: ' + (e?.message || e), 'error'); }
  };

  const btn = { padding: '4px 10px', height: 26 };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '6px 10px', borderBottom: '1px solid #e5e7eb', flexWrap: 'wrap' }}>
        <button type="button" className="tbtn" style={btn} onClick={() => fileRef.current?.click()}>엑셀 등록</button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importExcel(f); }} />
        <button type="button" className="tbtn" style={btn} onClick={downTemplate}>엑셀형식 다운</button>
        <button type="button" className="tbtn" style={btn} onClick={downShops}>매장ID 다운</button>
        <span style={{ fontSize: 12, color: '#2563eb' }}>A:매장ID B:일자 C:계정명 D:업체명 E:금액 F:은행명 G:계좌번호 H:예금주 I:메모 · ※엑셀 입력 시 2라인부터 DATA 적용</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid menuId={MENU_ID} gridId="dw_2" columns={columns} data={data} onCellChange={onCellChange} cancelField="_none"
          onRowClick={(r) => setSel(data.findIndex((x) => x._uid === r._uid))}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
    </div>
  );
});

export default MainExpenseReg;
