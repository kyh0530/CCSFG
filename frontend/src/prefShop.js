/**
 * prefShop.js – 대시보드 "기본 매장" 저장/조회 (대리점·admin 계정 전용)
 *
 * - 대시보드 상단 PrefShopBar 에서 고른 { h_id, s_id, b_id, shop_id } 를 기억한다.
 * - Mdi.jsx 가 이 값으로 user 를 덮어써(pageUser) 새로 여는 화면에 넘긴다
 *   → 화면들은 filters 초기값을 user 에서 가져오므로 자동 선택된다.
 * - 기억 범위: 이번 로그인 동안만 → sessionStorage (F5 새로고침은 유지, 로그아웃 시 clearPrefShop)
 * - 다른 계정/서버로 다시 로그인한 경우를 막기 위해 username·cc_id 를 함께 저장하고 불일치 시 무시한다.
 */

export const PREF_SHOP_KEY = 'ccsfg_prefShop';

/** 현재 로그인 사용자의 기본 매장을 읽는다. 없거나 다른 계정 값이면 null */
export const loadPrefShop = (user) => {
  try {
    const raw = sessionStorage.getItem(PREF_SHOP_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (!v || v.username !== (user?.username || '') || v.cc_id !== (user?.cc_id || '')) return null;
    return { h_id: v.h_id || '', s_id: v.s_id || '', b_id: v.b_id || '', shop_id: v.shop_id || 'ALL' };
  } catch {
    return null;
  }
};

/** 기본 매장 저장 (pref 가 null 이면 삭제) */
export const savePrefShop = (user, pref) => {
  try {
    if (!pref) { sessionStorage.removeItem(PREF_SHOP_KEY); return; }
    sessionStorage.setItem(PREF_SHOP_KEY, JSON.stringify({
      ...pref, username: user?.username || '', cc_id: user?.cc_id || '',
    }));
  } catch {}
};

/** 로그아웃 시 삭제 */
export const clearPrefShop = () => {
  try { sessionStorage.removeItem(PREF_SHOP_KEY); } catch {}
};
