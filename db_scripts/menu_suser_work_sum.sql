/* =============================================================
   직원별 출퇴근 조회 메뉴 등록 (m_suser_work_sum)
   -------------------------------------------------------------
   근태관리 > 출퇴근 조회(801) 바로 아래(802)에 추가한다.

   ※ 전체 메뉴 리프레시 스크립트(외부적용/db스키마/menu_cc.sql)에도
     같은 행이 들어 있다. 이 파일은 운영에서 메뉴 한 줄만 추가할 때 사용.
   ※ 이미 등록돼 있으면 아무 것도 하지 않는다 (재실행 안전).
   ============================================================= */

IF NOT EXISTS (
    SELECT 1 FROM SYS_MENU WITH(NOLOCK)
     WHERE H_ID = 'ALL' AND S_ID = 'ALL'
       AND PLATFORM_ST = 'P' AND MENU_ID = 'm_suser_work_sum'
)
BEGIN
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES
        ('ALL', 'ALL', 'P', 'm_suser_work_sum', '직원별 출퇴근 조회', 'N', 'm_suser_work',
         802, 0, 'Y', 'ALL', 'N', 'N', 'N');
END
GO

/* 확인용
SELECT MENU_ID, MENU_NM, PARENT_ID, SORT_NO
  FROM SYS_MENU WITH(NOLOCK)
 WHERE PARENT_ID = 'm_suser_work'
 ORDER BY SORT_NO;
*/
