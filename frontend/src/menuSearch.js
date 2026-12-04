/**
 * menuSearch.js – 왼쪽 메뉴 찾기 · 즐겨찾기  [CCSFG 2026-12-03 사용자 요청]
 *
 *  matchMenu(name, query) : 이름에 글자가 들어 있거나(띄어쓰기 무시) 초성이 맞으면 true — 예: '취소', 'ㅊㅅ' → 취소 분석
 *  loadFav(user) / saveFav(user, ids) : 즐겨찾기 메뉴 ID 목록 — 이 PC 브라우저에 계정별로 (localStorage, 못 쓰면 기억만 안 됨)
 * 사용: Mdi.jsx (메뉴 위 찾기 칸 · ☆ 즐겨찾기 · 맨 위 '즐겨찾기' 묶음)
 */
const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const isCho = (s) => /^[ㄱ-ㅎ]+$/.test(s);

export const choseong = (s) => [...String(s || '')].map((ch) => {
  const c = ch.charCodeAt(0) - 0xAC00;
  return c >= 0 && c <= 11171 ? CHO[Math.floor(c / 588)] : ch;
}).join('');

const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();

export const matchMenu = (name, query) => {
  const q = norm(query);
  if (!q) return false;
  const n = norm(name);
  if (n.includes(q)) return true;
  return isCho(q) && choseong(n).includes(q);
};

const favKey = (user) => `ccsfg_menu_fav:${user || ''}`;
export const loadFav = (user) => {
  try { const v = JSON.parse(localStorage.getItem(favKey(user)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
};
export const saveFav = (user, ids) => {
  try { localStorage.setItem(favKey(user), JSON.stringify(ids)); } catch { /* 이 브라우저에서는 기억 안 함 */ }
};
