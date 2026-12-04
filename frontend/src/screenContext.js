/**
 * screenContext.js – 지금 그리는 화면(탭)이 누구인지 공용으로 알려 준다  [CCSFG 2026-12-03]
 *
 *  Mdi.jsx 가 업무 탭마다 <ScreenContext.Provider value={{ screen: 메뉴ID, screenNm: 탭 이름, user: 아이디 }}> 로 감싼다.
 *  useScreen() → { screen, screenNm, user } (Mdi 밖이면 빈 값)
 * 사용: errorReport.js(오류가 난 화면) · AlertDialog.jsx(오류 창 기록) · DateRangePicker.jsx(조회 기간 기억, 화면마다 따로)
 */
import { createContext, useContext } from 'react';

export const ScreenContext = createContext({ screen: '', screenNm: '', user: '' });
export const useScreen = () => useContext(ScreenContext);

/* PageToolbar 안인지 — 조회 기간 기억은 위쪽 툴바의 기간 칸만 (등록 창·팝업 안의 날짜 칸은 기억하지 않음) */
export const ToolbarContext = createContext(false);
export const useInToolbar = () => useContext(ToolbarContext);
