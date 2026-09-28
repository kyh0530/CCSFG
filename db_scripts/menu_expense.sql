/* =============================================================
   입출금관리(경상비) 메뉴 등록 (PC 4화면 + 모바일 1화면)
   -------------------------------------------------------------
   대분류 m_eps_mng '입출금관리' (SORT 700 — 전체 리프레시 스크립트에서 주석으로 비워 두었던 자리)
     PC     m_expense_entry_cret  입출금 내역 등록   710  menu_group 0
            m_expense_pnl_rtv     매장 손익계산서    720  menu_group 1
            m_expense_pnl_trend   손익 추이 리포트   725  menu_group 1  (워터폴·1만원의 행방·6개월 추세)
            m_expense_cret        입출금 계정 등록   750  menu_group 2  (묶음이 바뀌는 곳마다 구분선)
     모바일 m_expense_entry_cret  입출금 등록        710
   메뉴명은 PB 명칭(입출금관리)을 따른다 — 외부적용/db스키마/menu_cc.sql 과 동일.

   shop_rtv_yn = 'Y' : 매장 사용자에게도 보인다 (매장 전용 계정 등록·경비 입력·매장 손익)
   BSN_TYPES = 'ALL', 옵션 3개 'N' : 모든 브랜드 노출

   ※ 전체 메뉴 리프레시 스크립트(외부적용/db스키마/menu_cc.sql)에도 같은 행이 들어 있다.
     이 파일은 운영에서 메뉴만 추가할 때 사용.
   ※ 이미 등록돼 있으면 추가하지 않고 이름·묶음만 맞춘다 (재실행 안전).
   ※ 실행 대상은 각 센터 DB(CUBECENTER).
   ============================================================= */

/* ── PC 대분류 ── */
IF NOT EXISTS (SELECT 1 FROM SYS_MENU WITH(NOLOCK)
                WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND PLATFORM_ST = 'P' AND MENU_ID = 'm_eps_mng')
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES ('ALL', 'ALL', 'P', 'm_eps_mng', '입출금관리', 'Y', NULL,
            700, 0, 'Y', 'ALL', 'N', 'N', 'N');

/* ── PC 소분류 ── */
IF NOT EXISTS (SELECT 1 FROM SYS_MENU WITH(NOLOCK)
                WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND PLATFORM_ST = 'P' AND MENU_ID = 'm_expense_entry_cret')
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES ('ALL', 'ALL', 'P', 'm_expense_entry_cret', '입출금 내역 등록', 'N', 'm_eps_mng',
            710, 0, 'Y', 'ALL', 'N', 'N', 'N');

IF NOT EXISTS (SELECT 1 FROM SYS_MENU WITH(NOLOCK)
                WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND PLATFORM_ST = 'P' AND MENU_ID = 'm_expense_pnl_rtv')
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES ('ALL', 'ALL', 'P', 'm_expense_pnl_rtv', '매장 손익계산서', 'N', 'm_eps_mng',
            720, 1, 'Y', 'ALL', 'N', 'N', 'N');

IF NOT EXISTS (SELECT 1 FROM SYS_MENU WITH(NOLOCK)
                WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND PLATFORM_ST = 'P' AND MENU_ID = 'm_expense_pnl_trend')
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES ('ALL', 'ALL', 'P', 'm_expense_pnl_trend', '손익 추이 리포트', 'N', 'm_eps_mng',
            725, 1, 'Y', 'ALL', 'N', 'N', 'N');

IF NOT EXISTS (SELECT 1 FROM SYS_MENU WITH(NOLOCK)
                WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND PLATFORM_ST = 'P' AND MENU_ID = 'm_expense_cret')
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES ('ALL', 'ALL', 'P', 'm_expense_cret', '입출금 계정 등록', 'N', 'm_eps_mng',
            750, 2, 'Y', 'ALL', 'N', 'N', 'N');

/* ── 모바일 대분류 + 소분류 ── */
IF NOT EXISTS (SELECT 1 FROM SYS_MENU WITH(NOLOCK)
                WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND PLATFORM_ST = 'M' AND MENU_ID = 'm_eps_mng')
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES ('ALL', 'ALL', 'M', 'm_eps_mng', '입출금관리', 'Y', NULL,
            700, 0, 'Y', 'ALL', 'N', 'N', 'N');

IF NOT EXISTS (SELECT 1 FROM SYS_MENU WITH(NOLOCK)
                WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND PLATFORM_ST = 'M' AND MENU_ID = 'm_expense_entry_cret')
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES ('ALL', 'ALL', 'M', 'm_expense_entry_cret', '입출금 등록', 'N', 'm_eps_mng',
            710, 0, 'Y', 'ALL', 'N', 'N', 'N');

/* ── 이전 버전(경상비…)으로 먼저 실행했으면 이름만 PB 명칭으로 맞춘다 ── */
UPDATE SYS_MENU SET MENU_NM = '입출금관리'
 WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND MENU_ID = 'm_eps_mng' AND MENU_NM <> '입출금관리';
UPDATE SYS_MENU SET MENU_NM = '입출금 내역 등록'
 WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND PLATFORM_ST = 'P' AND MENU_ID = 'm_expense_entry_cret' AND MENU_NM <> '입출금 내역 등록';
UPDATE SYS_MENU SET MENU_NM = '입출금 계정 등록'
 WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND PLATFORM_ST = 'P' AND MENU_ID = 'm_expense_cret' AND MENU_NM <> '입출금 계정 등록';
UPDATE SYS_MENU SET MENU_NM = '입출금 등록'
 WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND PLATFORM_ST = 'M' AND MENU_ID = 'm_expense_entry_cret' AND MENU_NM <> '입출금 등록';

/* ── 이전 버전으로 먼저 실행했으면 묶음(구분선)도 맞춘다: 내역 등록 0 / 손익 리포트 2종 1 / 계정 등록 2 ── */
UPDATE SYS_MENU SET menu_group = 1
 WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND PLATFORM_ST = 'P'
   AND MENU_ID IN ('m_expense_pnl_rtv', 'm_expense_pnl_trend') AND menu_group <> 1;
UPDATE SYS_MENU SET menu_group = 2
 WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND PLATFORM_ST = 'P'
   AND MENU_ID = 'm_expense_cret' AND menu_group <> 2;
GO

/* 확인용
SELECT PLATFORM_ST, MENU_ID, MENU_NM, PARENT_ID, SORT_NO, menu_group
  FROM SYS_MENU WITH(NOLOCK)
 WHERE H_ID = 'ALL' AND S_ID = 'ALL'
   AND (MENU_ID = 'm_eps_mng' OR PARENT_ID = 'm_eps_mng')
 ORDER BY PLATFORM_ST, SORT_NO;
*/
