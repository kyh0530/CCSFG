/**
 * ccUser.js – CC 계정(센터 운영 로그인) 판별 공통  [CCSFG 2026-10-16 공통화]
 *
 * CC ID = 규칙 기반 로그인(main.py _auth_rule_based)의 auth_type master·date_pw·admin·bixdev.
 * 백엔드 공통: backend/common_db.py CC_AUTH_TYPES / is_cc_user() — 목록을 바꾸면 양쪽을 같이 고친다.
 * 사용: Mdi.jsx(CC 전용 메뉴·대시보드·SQL 보기), PageToolbar.jsx, HsbCret.jsx, GiftCouponCret.jsx, PrepaidCardRtv.jsx,
 *       ShopCfgCret.jsx, SttBsnMst.jsx, CustomerCret.jsx, DataGrid.jsx(SQL 보기 메뉴, sqlView.js 경유)
 */
export const CC_AUTH_TYPES = ['master', 'date_pw', 'admin', 'bixdev'];

export const isCcUser = (user) => CC_AUTH_TYPES.includes(user?.auth_type);

/** 주인(master) 계정 아이디 — CC = 기존 DB 서버, CCSFG = 신규 DB 서버용 (권한 같음). 백엔드: common_db.CC_OWNER_IDS — 같이 고친다 */
export const CC_OWNER_IDS = ['CC', 'CCSFG', 'CUBE'];

/** [2026-11-18 사용자 지시] CC 계정 종류가 아니어도(일반 CC 사용자 로그인) 주인 기능을 여는 아이디 — 백엔드: common_db.CC_OWNER_USER_IDS */
export const CC_OWNER_USER_IDS = ['CUBE'];

/** CC 계정 중 아이디가 정확히 CC_OWNER_IDS (대소문자 무시) — DDL 관리·QR 발행 버튼, [개발 이력], [SQL 보기]. 백엔드 공통: common_db.is_cc_owner() */
export const isCcOwner = (user) => {
  const u = String(user?.username || '').trim().toUpperCase();
  return CC_OWNER_IDS.includes(u) && (isCcUser(user) || CC_OWNER_USER_IDS.includes(u));
};
