/**
 * BsnTargetReg – 영업 목표 분석 > '목표 등록' 탭  [CCSFG 2026-10-23]
 * PB: w_bsn_target_cret tabpage_3 (d_bsn_target_excel_cret · 엑셀 양식 d_bsn_target_excel) — 입출금 관리자만
 * API: /api/bsn-target/reg (조회) · /reg/save (저장·삭제) · /reg/shops ([매장ID 다운])
 *
 *  - [조회] (h, s, shop, 연도) 01~12월 목표. 표에서 고친 줄만 저장(_dirty). 매장ID·년월은 고칠 수 없음(PB tabsequence 32766)
 *  - [삭제] 고른 줄을 바로 지움(PB ue_delete → ue_save('D')). 아직 저장 안 한 새 줄은 표에서만 뺌
 *  - [엑셀 등록] PB wf_excel_insert_all: 본사 전체(브랜드·매장 무관)를 불러와 같은 (매장, 년월) 줄에 값이 있는(0 아닌) 칸만 덮고, 없으면 새 줄
 *               PB 처럼 정책금액·사전품의는 옮기지 않음. 엑셀 칸 순서 = [엑셀형식 다운] 양식(PB d_bsn_target_excel 칸 순서)
 *  - Memo 는 varchar(200) → 한글 100자 (sys.columns), 금액 decimal(12,2)·비율 decimal(5,2) 은 서버가 막음
 * 사용: BsnTargetCret.jsx (부모 툴바 [조회]·[저장]·[삭제]가 ref 로 부름)
 */
import React, { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import DataGrid from './DataGrid';
import ConfirmDialog from './ConfirmDialog';
import { apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_bsn_target_cret';
// PB d_bsn_target_excel 칸 순서 (엑셀 등록·양식 다운) — [키, 머리글]
const EXCEL_COLS = [
  ['shop_id', '매장ID'], ['bt_no', '년월(YYYYMM)'], ['bt_bsn_amt', '목표매출'], ['bt_res_per', '목표자재율'],
  ['bt_emp_per', '목표인건비율'], ['bt_repair_amt', '목표수선비용'], ['bt_bsn_real_amt', '실매출'], ['bt_res_real_per', '실재자율'],
  ['bt_emp_real_per', '실인건비율'], ['bt_arbeit_real_per', '실일용비율'], ['bt_repair_real_amt', '실소모품비'],
  ['bt_2nd_bsn_amt', '2차목표 매출'], ['bt_2nd_res_per', '2차 목표 자재'], ['bt_2nd_emp_per', '2차 목표 인건비'],
  ['bt_2nd_repair_amt', '2차 목표 소모품비'], ['bt_etc_amt1', '정책금액'], ['bt_etc_amt2', '사전품의'],
];
// PB wf_excel_insert_all 이 옮기는 칸 (정책금액·사전품의 제외)
const IMPORT_KEYS = ['bt_bsn_amt', 'bt_res_per', 'bt_emp_per', 'bt_repair_amt', 'bt_bsn_real_amt', 'bt_res_real_per',
  'bt_emp_real_per', 'bt_repair_real_amt', 'bt_2nd_bsn_amt', 'bt_2nd_res_per', 'bt_2nd_emp_per', 'bt_2nd_repair_amt', 'bt_arbeit_real_per'];
const SAVE_KEYS = [...IMPORT_KEYS, 'bt_etc_amt1', 'bt_etc_amt2', 'memo'];

const N = (key, label, width) => ({ key, label, width, align: 'right', type: 'num', editable: true, noSum: /_per$/.test(key) });
const COLUMNS = [
  { key: 'shop_id', label: '매장ID', width: 80, align: 'center' },
  { key: 'bt_no', label: '년월', width: 75, align: 'center' },
  N('bt_bsn_amt', '목표매출', 110), N('bt_res_per', '목표 자재율', 85), N('bt_emp_per', '목표 인건비율', 95),
  N('bt_repair_amt', '목표 소모품비', 100), N('bt_bsn_real_amt', '실매출액', 110), N('bt_res_real_per', '실자재율', 80),
  N('bt_emp_real_per', '실인건비율', 85), N('bt_arbeit_real_per', '실일용비율', 85), N('bt_repair_real_amt', '실소모품비', 100),
  N('bt_etc_amt1', '정책금액', 95), N('bt_etc_amt2', '사전품의', 95), N('bt_2nd_bsn_amt', '2차목표 매출', 110),
  N('bt_2nd_res_per', '2차목표 자재', 95), N('bt_2nd_emp_per', '2차목표 인건비', 105),
  { key: 'memo', label: 'Memo', width: 200, editable: true, maxBytes: 200 },   // BSN_TARGET.MEMO varchar(200)
  { key: 'cret_dt', label: '등록일', width: 140, align: 'center' }, { key: 'cret_usrid', label: '등록ID', width: 90, align: 'center' },
  { key: 'mod_usrid', label: '수정ID', width: 90, align: 'center' }, { key: 'mod_dt', label: '수정일', width: 140, align: 'center' },
];
const dt = (v) => (v ? String(v).replace('T', ' ').slice(0, 19) : '');
const numOrNull = (v) => { if (v === null || v === undefined || String(v).trim() === '') return null; const n = Number(String(v).replace(/,/g, '')); return Number.isNaN(n) ? v : n; };

const BsnTargetReg = forwardRef(({ filters, year, showMsg, setLoading }, ref) => {
  const [data, setData] = useState([]);
  const [searched, setSearched] = useState(false);
  const [sel, setSel] = useState(-1);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null, type: 'confirm' });
  const uidRef = useRef(0);
  const dataRef = useRef(data); dataRef.current = data;
  const fileRef = useRef(null);
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));

  const load = useCallback(async (s_id = filters.s_id || '', shop_id = filters.shop_id || 'ALL') => {
    const d = await apiFetchRaw('/api/bsn-target/reg', { h_id: filters.h_id, s_id, shop_id, year });
    return (d?.rows || []).map((r) => ({ ...r, cret_dt: dt(r.cret_dt), mod_dt: dt(r.mod_dt), _uid: ++uidRef.current }));
  }, [filters, year]);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    setLoading(true);
    try {
      const rows = await load();
      setData(rows); setSearched(true); setSel(-1);
      if (!rows.length) showMsg('조회된 자료가 없습니다. 목표는 [엑셀 등록]으로 넣습니다.', 'info');
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };

  const post = async (body) => {
    const d = await apiFetchRaw('/api/bsn-target/reg/save', null, { method: 'POST', body: JSON.stringify({ h_id: filters.h_id, ...body }) });
    return d;
  };

  const doSave = () => {
    const dirty = data.filter((r) => r._dirty || r._new);
    if (!dirty.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'confirm', message: `${dirty.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const rows = dirty.map((r) => ({ s_id: r.s_id || '', shop_id: r.shop_id, bt_no: r.bt_no, _new: !!r._new,
            ...Object.fromEntries(SAVE_KEYS.filter((k) => k in r).map((k) => [k, k === 'memo' ? (r[k] ?? '') : numOrNull(r[k])])) }));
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
    if (r._new) { setData((p) => p.filter((x) => x._uid !== r._uid)); setSel(-1); return; }   // PB: 새 줄은 표에서만
    setConfirmDlg({
      show: true, type: 'error', message: `${r.shop_id} ${r.bt_no} 목표를 삭제하시겠습니까?`,
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          await post({ rows: [], deletes: [{ s_id: r.s_id, shop_id: r.shop_id, bt_no: r.bt_no }] });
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
    setData((p) => p.map((r) => (r._uid === target._uid ? { ...r, [key]: value, _dirty: true } : r)));
  }, []);

  /* [엑셀형식 다운] PB cf_saveasexcel(dw_3_excel) — 머리글 한 줄 + 빈 줄 */
  const downTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([EXCEL_COLS.map((c) => c[1]), EXCEL_COLS.map(() => '')]);
    ws['!cols'] = EXCEL_COLS.map(() => ({ wch: 14 }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '목표등록');
    XLSX.writeFile(wb, `영업목표_엑셀양식_${year}.xlsx`);
  };
  /* [매장ID 다운] PB: SELECT shop_id ID, shop_nm name FROM shop WHERE h_id */
  const downShops = async () => {
    try {
      const rows = await apiFetchRaw('/api/bsn-target/reg/shops', { h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL' });
      const ws = XLSX.utils.aoa_to_sheet([['ID', 'name'], ...(rows || []).map((r) => [r.ID, r.name])]);
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '매장ID');
      XLSX.writeFile(wb, '매장ID.xlsx');
    } catch (e) { showMsg('매장 목록 오류: ' + (e?.message || e), 'error'); }
  };

  /* [엑셀 등록] PB wf_excel_insert_all */
  const importExcel = async (file) => {
    setLoading(true);
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
      const lines = aoa.slice(1).filter((r) => r.some((v) => String(v).trim() !== ''));   // 1행 = 머리글
      if (!lines.length) { showMsg('엑셀에 자료가 없습니다.', 'warning'); return; }
      const xs = [];
      for (let i = 0; i < lines.length; i += 1) {
        const o = Object.fromEntries(EXCEL_COLS.map(([k], j) => [k, lines[i][j]]));
        o.shop_id = String(o.shop_id ?? '').trim();
        o.bt_no = String(o.bt_no ?? '').trim();
        if (!o.shop_id) { showMsg(`${i + 2}행의 매장 ID를 입력하시기 바랍니다. 매장 ID는 필수값 입니다.`, 'warning'); return; }
        xs.push(o);
      }
      const base = await load('', 'ALL');   // PB: ldw.retrieve(h, '', 'ALL', 연도)
      let added = 0; let changed = 0;
      for (const o of xs) {
        const hit = base.find((r) => r.shop_id === o.shop_id && r.bt_no === o.bt_no);
        if (hit) {
          IMPORT_KEYS.forEach((k) => { const v = numOrNull(o[k]); if (v !== null && v !== 0) { hit[k] = v; hit._dirty = true; } });
          if (hit._dirty) changed += 1;
        } else {
          base.push({ shop_id: o.shop_id, bt_no: o.bt_no, _new: true, _uid: ++uidRef.current,
            ...Object.fromEntries(IMPORT_KEYS.map((k) => [k, numOrNull(o[k])])) });
          added += 1;
        }
      }
      setData(base); setSearched(true); setSel(-1);
      showMsg(`엑셀 ${xs.length}줄을 불러왔습니다. (고침 ${changed}줄 · 새 줄 ${added}줄)\n[저장]을 눌러야 반영됩니다.`, 'info');
    } catch (e) { showMsg('엑셀 읽기 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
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
        <span style={{ fontSize: 12, color: '#6b7280' }}>표에서 고친 뒤 [저장]. 엑셀 등록은 값이 있는 칸만 덮어씁니다.</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid menuId={MENU_ID} gridId="dw_3" columns={COLUMNS} data={data} onCellChange={onCellChange}
          onRowClick={(r, i) => setSel(data.findIndex((x) => x._uid === r._uid) >= 0 ? data.findIndex((x) => x._uid === r._uid) : i)}
          rowClassName={(r) => (r._new ? 'row-new' : r._dirty ? 'row-dirty' : '')} cancelField="_none"
          excelName={`영업목표_${year}`}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
    </div>
  );
});

export default BsnTargetReg;
