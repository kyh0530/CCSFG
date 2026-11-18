/**
 * sqlView.js – [SQL 보기] 상태 공통  [CCSFG 2026-10-16]
 *
 * 아이디가 정확히 CC·CCSFG 인 계정으로 로그인하면 화면 오른쪽 버튼 메뉴에 [SQL 보기]가 생기고, 지금 화면이 실행한 조회 SQL 을 보여준다.
 *  - Mdi.jsx 가 로그인 계정·지금 열린 메뉴를 알려준다: setSqlViewContext({ cc, screen })
 *  - fetchUtils.apiFetchRaw 가 CC 계정일 때만 X-Screen-Id 헤더(지금 메뉴 ID)를 붙인다 → 서버(backend/sql_view.py)가 화면별로 기록
 *  - 메뉴 열기: openSqlView() → Mdi 가 받아 SqlViewDialog 를 띄움 (DataGrid 메뉴·Mdi 공통 오른쪽 버튼 메뉴에서 호출)
 * 사용: fetchUtils.js, Mdi.jsx, DataGrid.jsx, SqlViewDialog.jsx
 */
const ctx = { cc: false, screen: '' };

export const setSqlViewContext = (v) => { Object.assign(ctx, v); };
export const sqlViewOn = () => ctx.cc;
export const sqlViewScreen = () => ctx.screen;

/** CC 계정 요청에만 붙이는 헤더 (일반 계정은 빈 객체 → 요청 그대로)
 *  [2026-10-28] 헤더에는 한글을 못 넣어(브라우저 TypeError → 요청 실패) 메뉴 ID 를 인코딩한다 — m_인건비관리·m_직원현황 등. 서버 sql_view.py 가 되돌림 */
export const sqlViewHeaders = () => (ctx.cc && ctx.screen ? { 'X-Screen-Id': encodeURIComponent(ctx.screen) } : {});

export const SQL_VIEW_EVENT = 'ccsfg:sql-view';
export const openSqlView = () => { try { window.dispatchEvent(new CustomEvent(SQL_VIEW_EVENT)); } catch { /* 무시 */ } };

/** [2026-11-18] 화면 안내서 그림 저장 — 메뉴(DataGrid·PbReport·Mdi 공통)에서 부르면 Mdi 가 지금 화면을 '<메뉴ID>.png' 로 저장 (screenCapture.captureManualShot) */
export const MANUAL_SHOT_EVENT = 'ccsfg:manual-shot';
export const openManualShot = () => { try { window.dispatchEvent(new CustomEvent(MANUAL_SHOT_EVENT)); } catch { /* 무시 */ } };
