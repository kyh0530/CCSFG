/* =============================================================
   상품 다국어 자동전환 메뉴 등록 (m_goods_ai_trans)
   -------------------------------------------------------------
   상품관리 > 상품PLU 관리(1140) 바로 아래(1145)에 추가한다.
   키오스크·태블릿에 보이는 상품명·상품설명·분류명을 AI 로 영·중·일 번역하는 화면.

   ※ 모든 업종·모든 매장에 보이게 등록한다 (BSN_TYPES='ALL', 옵션 N/N/N — CLAUDE.md §17).
     AI 기능을 쓰지 않는 매장도 준비율을 보고 20개 무료 체험을 할 수 있다 (관심 유도).
   ※ 전체 메뉴 리프레시 스크립트(외부적용/db스키마/menu_cc.sql)에도 같은 행이 들어 있다.
     이 파일은 운영에서 메뉴 한 줄만 추가할 때 사용.
   ※ 이미 등록돼 있으면 아무 것도 하지 않는다 (재실행 안전).
   ※ 실행 대상은 각 센터 DB(CUBECENTER, CC1/CC2/CCG/CCHM)다.
   ============================================================= */

IF NOT EXISTS (
    SELECT 1 FROM SYS_MENU WITH(NOLOCK)
     WHERE H_ID = 'ALL' AND S_ID = 'ALL'
       AND PLATFORM_ST = 'P' AND MENU_ID = 'm_goods_ai_trans'
)
BEGIN
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES
        ('ALL', 'ALL', 'P', 'm_goods_ai_trans', N'상품 다국어 자동전환', 'N', 'm_gd_mng',
         1145, 2, 'Y', 'ALL', 'N', 'N', 'N');
END
GO

/* 확인용
SELECT MENU_ID, MENU_NM, SORT_NO, menu_group
  FROM SYS_MENU WITH(NOLOCK)
 WHERE PARENT_ID = 'm_gd_mng' AND PLATFORM_ST = 'P'
 ORDER BY SORT_NO;
*/
