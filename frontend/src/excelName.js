/**
 * excelName.js – [엑셀 전환] 기본 파일 이름  [CCSFG 2026-10-23 사용자 지시]
 *
 * 화면이 엑셀 이름을 따로 주지 않았으면: '메뉴 이름-서브 탭 이름 YYYY-MM-DD' (서브 탭이 없으면 '메뉴 이름 YYYY-MM-DD')
 *   예) 통장거래 현황-계좌별 잔액 내역 2026-10-23.xlsx
 * 메뉴 이름 = 그 화면의 머리 제목(Mdi .page-header h2), 서브 탭 = 같은 화면 안의 선택된 탭(.tab-btn.active)
 * 화면이 여러 개 열려 있어도 메뉴를 연 요소(el)가 속한 화면만 본다.
 * 사용: DataGrid.jsx(excelName 미지정) · pbdw/PbReport.jsx(PbGrid·PbReport)
 */
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const clean = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();

export const autoExcelName = (el) => {
  const page = el?.closest?.('.page-content');
  const title = clean(page?.previousElementSibling?.querySelector?.('h2')?.textContent) || '엑셀';
  const sub = clean(page?.querySelector?.('.tab-header .tab-btn.active')?.textContent);   // 그 화면의 선택된 서브 탭
  return `${title}${sub && sub !== title ? `-${sub}` : ''} ${today()}`;
};
