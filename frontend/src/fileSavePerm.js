/**
 * fileSavePerm.js – 파일(엑셀) 저장 권한 공통  [CCSFG 2026-11-05]
 *
 * PB 는 오른쪽 버튼 [파일로 저장](m_dw_menu)에서 세 가지를 확인했다 — 같은 규칙:
 *  ① 계정: cc_user.file_save_yn='N' → '사용자 ID에 파일 저장 권한이 없습니다…'
 *  ② 화면: 보안그룹 화면 권한(SECURITY_DISPLAY.sctd_file_save_yn='N') → '○○ 화면에 파일 저장 권한이 없습니다…'
 *  ③ 메인 화면(대시보드): 보안그룹 '메인화면 파일저장'(security.sct_mdi_file_save_yn='N')
 *  - 권한 값: 서버 /api/menu/file-save (menu_db.fetch_file_save_perm) — Mdi.jsx 가 로그인 뒤 한 번 받아 setFileSavePerm
 *  - 지금 화면: Mdi.jsx 가 렌더 중에 setFileSaveScreen(메뉴 ID, 제목) — 메뉴 ID 가 없으면 메인 화면
 *  - 막히면 FILE_SAVE_DENIED_EVENT 로 안내 → Mdi 가 안내 창을 띄운다
 * 데이터를 파일로 내보내는 곳은 저장 직전에 `if (!canSaveFile()) return;` (빈 양식 내려받기는 대상 아님 — PB 도 화면 자료 저장만 막음)
 * 사용: Mdi.jsx, DataGrid.jsx, pbdw/pbPrint.js, BsnMstMonth.jsx, ExpenseEntryShopRtv.jsx, SuaCret.jsx, SuserWorkMon.jsx
 */
const ctx = { userOk: true, mainOk: true, blocked: new Set(), screen: '', title: '' };

export const FILE_SAVE_DENIED_EVENT = 'ccsfg:file-save-denied';

export const setFileSavePerm = (p) => {
  ctx.userOk = p?.user_ok !== false;
  ctx.mainOk = p?.main_ok !== false;
  ctx.blocked = new Set(Array.isArray(p?.blocked) ? p.blocked : []);
};

export const setFileSaveScreen = (screen, title) => { ctx.screen = screen || ''; ctx.title = title || ''; };

/** 지금 화면에서 파일로 저장해도 되면 true. 안 되면 안내를 띄우고 false */
export const canSaveFile = () => {
  let msg = '';
  if (!ctx.userOk) msg = '사용자 ID에 파일 저장 권한이 없습니다. 관리자에게 문의 하시기 바랍니다.';
  else if (ctx.screen ? ctx.blocked.has(ctx.screen) : !ctx.mainOk) {
    msg = `${ctx.title || '메인'} 화면에 파일 저장 권한이 없습니다. 관리자에게 문의 하시기 바랍니다.`;
  }
  if (!msg) return true;
  try { window.dispatchEvent(new CustomEvent(FILE_SAVE_DENIED_EVENT, { detail: msg })); } catch { /* 무시 */ }
  return false;
};
