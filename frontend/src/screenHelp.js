/**
 * screenHelp.js – 도움말 칸(화면 설명·등록 순서 안내) 공용  [CCSFG 2026-12-03]
 *
 *  - openScreenHelp()          : 지금 화면의 매뉴얼 설명을 오른쪽 도움말 칸에 연다 (오른쪽 버튼 [❓ 이 화면 설명])
 *  - openWizardHelp(id?)       : 등록 순서 안내(위자드)를 연다 (id 없으면 목록)
 *  - useWizardTab(menuId, set) : 위자드 [화면 열기]가 화면 안의 탭(예: 대분류)까지 열게 — 화면이 탭 상태 setter 를 넘긴다
 *  - requestScreenTab(menuId, tab) : Mdi 가 화면을 연 뒤 부른다 (화면이 아직 안 떠 있으면 떠 있을 때 적용)
 * 받는 쪽: Mdi.jsx(HelpPanel.jsx) · 부르는 쪽: DataGrid.jsx·pbdw/PbReport.jsx·Mdi 공통 오른쪽 버튼 메뉴
 * 탭 열기를 받는 화면: GoodsKindCret(대·중·소분류) · HsbCret(본사·브랜드·지사, 관리 권한만) · ShopTmMinorCret(시간·시간 분류) · DelPpsCret(취소·분류)
 *   · CustomerCret(목록·일괄등록) · DepartmentEntryCret(고정비·기안 요청·확정) · SuserWorkSkdCret(일정·조견표·부가정보, 관리자만) · GoodsAddFctCret(상품등록·분류등록)
 * 위자드 내용: public/manual/wizards.json (매뉴얼 wizard.html 도 같은 파일)
 */
import { useEffect, useRef } from 'react';

export const HELP_EVENT = 'ccsfg:help';
export const openScreenHelp = () => { try { window.dispatchEvent(new CustomEvent(HELP_EVENT, { detail: { mode: 'screen' } })); } catch { /* 무시 */ } };
export const openWizardHelp = (id = '') => { try { window.dispatchEvent(new CustomEvent(HELP_EVENT, { detail: { mode: 'wizard', id } })); } catch { /* 무시 */ } };

/* 화면 안 탭 열기 — 화면이 lazy 로 늦게 뜨면 pending 에 두었다가 mount 때 적용 */
const TAB_EVENT = 'ccsfg:screen-tab';
const pending = {};
export const requestScreenTab = (menuId, tab) => {
  if (!menuId || !tab) return;
  pending[menuId] = tab;
  try { window.dispatchEvent(new CustomEvent(TAB_EVENT, { detail: { menuId, tab } })); } catch { /* 무시 */ }
};
export const useWizardTab = (menuId, setTab) => {   // setTab 은 매번 새 함수여도 됨(권한 거르기·저장 확인 감싸기) — ref 로 최신 것을 부른다
  const ref = useRef(setTab);
  ref.current = setTab;
  useEffect(() => {
    if (pending[menuId]) { ref.current(pending[menuId]); delete pending[menuId]; }
    const on = (e) => {
      if (e.detail?.menuId !== menuId) return;
      ref.current(e.detail.tab); delete pending[menuId];
    };
    window.addEventListener(TAB_EVENT, on);
    return () => window.removeEventListener(TAB_EVENT, on);
  }, [menuId]);
};

/* 매뉴얼(정적 페이지, 다른 브라우저 탭)에서 [화면 열기] → 프로그램 탭에 알림. 프로그램이 답하면 ok */
export const HELP_CHANNEL = 'ccsfg-help';
