/**
 * excelImport.js – 엑셀 등록(파일 읽기) 공통  [CCSFG 2026-11-06]
 *
 * - readExcelRows(file): 첫 시트를 행 배열로 (1행 = 제목줄은 빼고, 빈 줄 뺌) → [{ r: [칸 값…], line: 엑셀 행 번호 }]
 * - excelDate(v): 엑셀 일자 칸 → 'YYYY-MM-DD' (날짜 일련번호·Date·'2026-10-01'·'20261001')
 * 사용: DepartmentEntryCret.jsx (기안 요청 엑셀등록)
 * 같은 날짜 변환이 BsnInfoReg·CustomerCret·GiftCouponCret·MainExpenseReg·PrepaidCardRtv·SttBsnMst 에 각각 있다 → 그 화면을 고칠 때 이것으로 합친다 (백로그)
 */
import * as XLSX from 'xlsx';

const pad = (n) => String(n).padStart(2, '0');

export const excelDate = (v) => {
  if (v instanceof Date) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  if (typeof v === 'number') { const d = XLSX.SSF.parse_date_code(v); return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : String(v); }
  const s = String(v ?? '').trim();
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`;
  return s.replace(/[./]/g, '-').slice(0, 10);
};

export const readExcelRows = async (file) => {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
  return aoa.map((r, i) => ({ r, line: i + 1 })).slice(1).filter(({ r }) => r.some((v) => String(v).trim() !== ''));
};

/** 제목줄만 있는 엑셀 양식 내려받기 (빈 양식 — 파일 저장 권한 대상 아님) */
export const downloadExcelForm = (headers, fileName) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers]), 'Sheet1');
  XLSX.writeFile(wb, `${fileName}.xlsx`);
};
