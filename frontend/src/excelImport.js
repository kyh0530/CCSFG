/**
 * excelImport.js – 엑셀 등록(파일 읽기) 공통  [CCSFG 2026-11-06]
 *
 * - readExcelRows(file): 첫 시트를 행 배열로 (1행 = 제목줄은 빼고, 빈 줄 뺌) → [{ r: [칸 값…], line: 엑셀 행 번호 }]
 * - excelDate(v): 엑셀 일자 칸 → 'YYYY-MM-DD' (날짜 일련번호·Date·'2026-10-01'·'20261001'). 못 읽으면 들어온 글자 그대로(서버가 거절)
 *     사용: DepartmentEntryCret.jsx · BsnInfoReg.jsx · MainExpenseReg.jsx
 * - excelDateStrict(v): 같은 변환 + 실제 있는 날짜만(2026-13-45 → ''), 못 읽으면 '' — 비워 두면 화면·서버가 '날짜 없음'으로 다룸
 *     사용: CustomerCret.jsx · GiftCouponCret.jsx · PrepaidCardRtv.jsx · sttBsnMst.jsx
 * [2026-11-13] 위 화면들에 각각 복사돼 있던 날짜 변환을 여기 두 개로 합침(백로그 '엑셀 날짜 변환 공용화')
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

/** 실제 있는 날짜만 'YYYY-MM-DD' (없는 날짜·못 읽는 값은 '') — 예전 CustomerCret normalizeDate */
const ymdValid = (y, m, d) => {
  const Y = Number(y), M = Number(m), D = Number(d);
  const dt = new Date(Y, M - 1, D);
  return (Y >= 1900 && dt.getFullYear() === Y && dt.getMonth() === M - 1 && dt.getDate() === D) ? `${Y}-${pad(M)}-${pad(D)}` : '';
};
export const excelDateStrict = (v) => {
  if (v === '' || v === null || v === undefined) return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : ymdValid(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === 'number' && Number.isFinite(v)) {
    const o = XLSX.SSF?.parse_date_code?.(v);
    return o && o.y ? ymdValid(o.y, o.m, o.d) : '';
  }
  const s = String(v).trim();
  if (!s) return '';
  const d = s.replace(/[^0-9]/g, '');
  if (d.length === 8) return ymdValid(d.slice(0, 4), d.slice(4, 6), d.slice(6, 8));
  const m = s.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? ymdValid(m[1], m[2], m[3]) : '';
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
