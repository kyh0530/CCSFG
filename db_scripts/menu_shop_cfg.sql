/* =============================================================
   매장 POS 설정 메뉴 등록 (m_shop_cfg_cret)
   -------------------------------------------------------------
   매장관리 > POS 등록(1240) 바로 아래(1242)에 추가한다.
   menu_group 을 POS 등록과 같은 1 로 두어 구분선 없이 한 덩어리로 보이게 한다.

   ※ 화면 하나가 매장 옵션 / 태블릿 설정 / 키오스크 설정을 모두 다룬다.
     설정 종류는 화면 안 드롭다운으로 고르므로 메뉴를 종류별로 만들지 않는다.

   ※ 전체 메뉴 리프레시 스크립트(외부적용/db스키마/menu_cc.sql)에도
     같은 행이 들어 있다. 이 파일은 운영에서 메뉴 한 줄만 추가할 때 사용.
   ※ 이미 등록돼 있으면 아무 것도 하지 않는다 (재실행 안전).
   ※ 실행 대상은 각 센터 DB(CUBECENTER)다. 설정 데이터가 들어가는
     CUBE_ACCDT 와 혼동하지 말 것 — 메뉴 테이블은 센터 DB에 있다.
   ============================================================= */

IF NOT EXISTS (
    SELECT 1 FROM SYS_MENU WITH(NOLOCK)
     WHERE H_ID = 'ALL' AND S_ID = 'ALL'
       AND PLATFORM_ST = 'P' AND MENU_ID = 'm_shop_cfg_cret'
)
BEGIN
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES
        ('ALL', 'ALL', 'P', 'm_shop_cfg_cret', '매장 POS 설정', 'N', 'm_shop_mng',
         1242, 1, 'Y', 'ALL', 'N', 'N', 'N');
END
GO

/* 확인용
SELECT MENU_ID, MENU_NM, PARENT_ID, SORT_NO, menu_group
  FROM SYS_MENU WITH(NOLOCK)
 WHERE PARENT_ID = 'm_shop_mng' AND PLATFORM_ST = 'P'
 ORDER BY SORT_NO;
*/

/* 이미 등록돼 있으면 이름만 최신으로 맞춘다 (화면이 다루는 범위가 넓어졌다) */
UPDATE SYS_MENU
   SET MENU_NM = '매장 POS 설정'
 WHERE H_ID = 'ALL' AND S_ID = 'ALL'
   AND PLATFORM_ST = 'P' AND MENU_ID = 'm_shop_cfg_cret'
   AND MENU_NM <> '매장 POS 설정';
GO
