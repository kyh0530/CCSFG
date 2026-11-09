/**
 * pbPrint.js – PB 양식(PbReport) 인쇄·엑셀 도우미  [CCSFG 공통]
 *  - printReport(el, title): 화면에 그린 양식 요소만 새 창에 복사해 브라우저 인쇄 (PB dw.print 대응)
 *  - reportToExcel(data, specs, fileName): 양식과 하위 양식의 조회 자료를 시트별로 저장 (PB f_excels 대응)
 *  - htmlTableToExcel(html, fileName): 그린 표(HTML table) 모양 그대로 엑셀 — PbGrid 오른쪽 버튼 [엑셀 전환] (2026-10-23)
 * 사용: BsnFreeform.jsx (영업일보), PbReport.jsx(PbGrid·PbReport 오른쪽 버튼 메뉴)
 */
import * as XLSX from 'xlsx';
import { canSaveFile } from '../fileSavePerm';

export const printReport = (el, title = '') => {
  if (!el) return false;
  const w = window.open('', '_blank', 'width=1100,height=800');
  if (!w) return false;
  const doc = w.document;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${String(title).replace(/</g, '&lt;')}</title>
<style>
  @page { margin: 8mm; }
  body { margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-family: 'Malgun Gothic', sans-serif; }
</style></head><body>${el.outerHTML}</body></html>`);
  doc.close();
  w.focus();
  setTimeout(() => { w.print(); }, 300);
  return true;
};

/** 표시 컬럼 제목: 같은 이름_t 글자 객체가 있으면 그 글자 */
const headerOf = (spec, col) => {
  const t = (spec?.objects || []).find((o) => o.type === 'text' && o.name === `${col}_t`);
  return t?.text ? String(t.text).replace(/\s+/g, ' ').trim() : col;
};

export const reportToExcel = (data, specs, fileName = '영업일보') => {
  if (!data) return false;
  const wb = XLSX.utils.book_new();
  const used = new Set();
  const add = (d, name) => {
    const spec = specs?.[String(d?.dw || '').toLowerCase()];
    if (!spec || !d?.rows?.length) return;
    const visibleCols = (spec.objects || []).filter((o) => o.type === 'column' && String(o.visible) !== '0').map((o) => o.column || o.name);
    const cols = [...new Set(visibleCols)];
    const aoa = [cols.map((c) => headerOf(spec, c)), ...d.rows.map((r) => cols.map((c) => r[c] ?? ''))];
    let sheet = String(name).slice(0, 28) || 'Sheet';
    let k = 1;
    while (used.has(sheet)) { k += 1; sheet = `${String(name).slice(0, 25)}_${k}`; }
    used.add(sheet);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), sheet);
  };
  add(data, fileName);
  Object.entries(data.nested || {}).forEach(([obj, sub]) => add(sub, obj));
  if (!wb.SheetNames.length) return false;
  if (!canSaveFile()) return 'denied';   // 파일 저장 권한 없음 — 안내는 이미 떴다 (자료 없음 안내와 구분해 참 값)
  XLSX.writeFile(wb, `${fileName}.xlsx`);
  return true;
};

/** 표 HTML → 엑셀 (보이는 글자 그대로, 숫자 모양 글자는 숫자로 · 칸 너비는 글자 수로) */
export const htmlTableToExcel = (html, fileName = 'export') => {
  const div = document.createElement('div');
  div.innerHTML = html;
  const table = div.querySelector('table');
  if (!table) return false;
  if (!canSaveFile()) return 'denied';
  const ws = XLSX.utils.table_to_sheet(table, { raw: false });
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  const widths = [];
  for (let c = range.s.c; c <= range.e.c; c += 1) {
    let w = 6;
    for (let r = range.s.r; r <= range.e.r; r += 1) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell) {
        const s = String(cell.w ?? cell.v ?? '');
        w = Math.max(w, [...s].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 2 : 1), 0));
        if (cell.t === 'n' && !cell.z) cell.z = Number.isInteger(cell.v) ? '#,##0' : '#,##0.0#';
      }
    }
    widths.push({ wch: Math.min(w + 2, 60) });
  }
  ws['!cols'] = widths;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  XLSX.writeFile(wb, `${fileName}.xlsx`);
  return true;
};
