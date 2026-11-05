/**
 * BsnInfoReg – 매장별 실적분석 > '인건비, 구매비 등록' 탭  [CCSFG 2026-10-23]
 * PB: w_bsn_mst_term_avg_rpt tabpage_2 (d_bs_bsn_info_cret — BS_BSN_INFO)
 * API: /api/bsn-term-avg-rpt/info (조회) · /info/save (저장·삭제)
 *
 *  - [조회] (h, s, shop, 기간). 표에서 고칠 수 있는 칸 = 구매비·인건비·근무인원 (나머지는 PB 처럼 읽기 전용)
 *  - [엑셀 등록] PB 화면 안내 'A:브랜드ID B:매장ID C:일자 D:구매비 E:인건비 F:근무인원', '※엑셀 입력 시 2라인부터 DATA 적용'
 *               → 읽은 줄을 표 끝에 새 줄로 붙인다(PB 표 부품의 엑셀 가져오기). [저장]을 눌러야 반영
 *  - [저장] 고친 줄 UPDATE(mod_*) · 새 줄 INSERT(cret_*, live_yn 'Y'), [삭제] 고른 줄 바로 DELETE (PB ue_delete → ue_save('D'))
 *  - 이미 있는 (매장, 일자)를 새 줄로 넣으면 서버가 안내로 막음(PB 는 DB 키 중복 오류)
 * 사용: BsnMstTermAvgRpt.jsx (부모 툴바 [조회]·[저장]·[삭제]가 ref 로 부름)
 */
import React, { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import DataGrid from './DataGrid';
import ConfirmDialog from './ConfirmDialog';
import { apiFetchRaw } from './fetchUtils';

const MENU_ID = 'm_bsn_mst_term_avg_rpt';
const NUM_KEYS = ['bbi_so_amt', 'bbi_suw_amt', 'bbi_suw_cnt'];
const COLUMNS = [
  { key: 's_id', label: '브랜드ID', width: 80, align: 'center' },
  { key: 'shop_shop_nm', label: '매장명', width: 140 },
  { key: 'shop_id', label: '매장 ID', width: 80, align: 'center' },
  { key: 'bsn_dt', label: '일자', width: 95, align: 'center' },
  { key: 'bbi_so_amt', label: '구매비', width: 110, align: 'right', type: 'num', editable: true },
  { key: 'bbi_suw_amt', label: '인건비', width: 110, align: 'right', type: 'num', editable: true },
  { key: 'bbi_suw_cnt', label: '근무인원', width: 80, align: 'right', type: 'num', editable: true },
  { key: 'cret_dt', label: '등록일', width: 140, align: 'center' }, { key: 'cret_usrid', label: '등록자', width: 90, align: 'center' },
  { key: 'mod_dt', label: '수정일', width: 140, align: 'center' }, { key: 'mod_usrid', label: '수정자', width: 90, align: 'center' },
];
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
const numOrNull = (v) => { if (v === null || v === undefined || String(v).trim() === '') return null; const n = Number(String(v).replace(/,/g, '')); return Number.isNaN(n) ? v : n; };

const BsnInfoReg = forwardRef(({ filters, dates, showMsg, setLoading }, ref) => {
  const [data, setData] = useState([]);
  const [searched, setSearched] = useState(false);
  const [sel, setSel] = useState(-1);
  const [confirmDlg, setConfirmDlg] = useState({ show: false, message: '', onOk: null, type: 'confirm' });
  const uidRef = useRef(0);
  const dataRef = useRef(data); dataRef.current = data;
  const fileRef = useRef(null);
  const closeConfirm = () => setConfirmDlg((p) => ({ ...p, show: false }));

  const load = useCallback(async () => {
    const d = await apiFetchRaw('/api/bsn-term-avg-rpt/info', {
      h_id: filters.h_id, s_id: filters.s_id || '', shop_id: filters.shop_id || 'ALL', fm_dt: dates.fromDate, to_dt: dates.toDate,
    });
    return (d?.rows || []).map((r) => ({ ...r, bsn_dt: String(r.bsn_dt || '').slice(0, 10), cret_dt: dt(r.cret_dt), mod_dt: dt(r.mod_dt), _uid: ++uidRef.current }));
  }, [filters, dates]);

  const doSearch = async () => {
    if (!filters.h_id) { showMsg('본사를 선택하세요.', 'warning'); return; }
    if (dates.fromDate > dates.toDate) { showMsg('시작일이 종료일보다 늦습니다.', 'warning'); return; }
    setLoading(true);
    try {
      const rows = await load();
      setData(rows); setSearched(true); setSel(-1);
      if (!rows.length) showMsg('조회된 자료가 없습니다.', 'info');   // PB f_msg(204)
    } catch (e) { showMsg('조회 오류: ' + (e?.message || e), 'error'); } finally { setLoading(false); }
  };

  const post = (body) => apiFetchRaw('/api/bsn-term-avg-rpt/info/save', null, { method: 'POST', body: JSON.stringify({ h_id: filters.h_id, ...body }) });

  const doSave = () => {
    const dirty = data.filter((r) => r._dirty || r._new);
    if (!dirty.length) { showMsg('저장할 자료가 없습니다.', 'warning'); return; }
    setConfirmDlg({
      show: true, type: 'confirm', message: `${dirty.length}건을 저장하시겠습니까?`,
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          const rows = dirty.map((r) => ({ s_id: r.s_id, shop_id: r.shop_id, bsn_dt: r.bsn_dt, _new: !!r._new,
            ...Object.fromEntries(NUM_KEYS.map((k) => [k, numOrNull(r[k])])) }));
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
      show: true, type: 'error', message: `${r.shop_shop_nm || r.shop_id} ${r.bsn_dt} 자료를 삭제하시겠습니까?`,
      onOk: async () => {
        closeConfirm(); setLoading(true);
        try {
          await post({ rows: [], deletes: [{ s_id: r.s_id, shop_id: r.shop_id, bsn_dt: r.bsn_dt }] });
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

  /* [엑셀 등록] A 브랜드ID · B 매장ID · C 일자 · D 구매비 · E 인건비 · F 근무인원, 2행부터 */
  const importExcel = async (file) => {
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
      const lines = aoa.slice(1).filter((r) => r.some((v) => String(v).trim() !== ''));
      if (!lines.length) { showMsg('엑셀 2행부터 자료가 없습니다.', 'warning'); return; }
      const add = lines.map((r) => ({
        s_id: String(r[0] ?? '').trim(), shop_id: String(r[1] ?? '').trim(), bsn_dt: excelDate(r[2]),
        bbi_so_amt: numOrNull(r[3]), bbi_suw_amt: numOrNull(r[4]), bbi_suw_cnt: numOrNull(r[5]), _new: true, _uid: ++uidRef.current,
      }));
      setData((p) => [...p, ...add]); setSearched(true);
      showMsg(`엑셀 ${add.length}줄을 표 끝에 붙였습니다. [저장]을 눌러야 반영됩니다.`, 'info');
    } catch (e) { showMsg('엑셀 읽기 오류: ' + (e?.message || e), 'error'); }
  };
  const downTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([['브랜드ID', '매장ID', '일자', '구매비', '인건비', '근무인원'], ['', '', '', '', '', '']]);
    ws['!cols'] = Array.from({ length: 6 }, () => ({ wch: 13 }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '인건비구매비');
    XLSX.writeFile(wb, '인건비_구매비_엑셀양식.xlsx');
  };

  const btn = { padding: '4px 10px', height: 26 };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '6px 10px', borderBottom: '1px solid #e5e7eb', flexWrap: 'wrap' }}>
        <button type="button" className="tbtn" style={btn} onClick={() => fileRef.current?.click()}>엑셀 등록</button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importExcel(f); }} />
        <button type="button" className="tbtn" style={btn} onClick={downTemplate}>엑셀형식 다운</button>
        <span style={{ fontSize: 12, color: '#2563eb' }}>A:브랜드ID B:매장ID C:일자 D:구매비 E:인건비 F:근무인원 · ※엑셀 입력 시 2라인부터 DATA 적용</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DataGrid menuId={MENU_ID} gridId="dw_2" columns={COLUMNS} data={data} onCellChange={onCellChange} cancelField="_none"
          onRowClick={(r) => setSel(data.findIndex((x) => x._uid === r._uid))}
          emptyMessage={searched ? '조회 결과가 없습니다.' : '조회 버튼을 눌러 데이터를 조회하세요.'} />
      </div>
      <ConfirmDialog show={confirmDlg.show} message={confirmDlg.message} type={confirmDlg.type}
        onConfirm={confirmDlg.onOk} onCancel={closeConfirm} />
    </div>
  );
});

export default BsnInfoReg;
