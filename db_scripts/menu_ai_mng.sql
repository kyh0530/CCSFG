/* =============================================================
   AI 관리 메뉴 등록 (m_ai_mng)
   -------------------------------------------------------------
   기본환경관리 > POS 공용 마스터(1350) 아래(1360)에 추가한다.
   webCC AI 기능 전체(상품 다국어 번역 등)의 사용량·프롬프트·엔진·예외를 관리하는
   전사 공통 화면이다 (데이터는 웹서버 MariaDB 공통 DB).

   ※ 전 매장의 AI 비용·품질을 바꾸는 화면이라 CC 마스터에게만 보인다
     (frontend/src/Mdi.jsx 의 CC_ONLY_MENUS, 백엔드 /api/ai-mng 도 403 으로 막음).
   ※ 전체 메뉴 리프레시 스크립트(외부적용/db스키마/menu_cc.sql)에도 같은 행이 들어 있다.
     이 파일은 운영에서 메뉴 한 줄만 추가할 때 사용.
   ※ 이미 등록돼 있으면 아무 것도 하지 않는다 (재실행 안전).
   ※ 실행 대상은 각 센터 DB(CUBECENTER, CC1/CC2/CCG/CCHM)다.
   ============================================================= */

IF NOT EXISTS (
    SELECT 1 FROM SYS_MENU WITH(NOLOCK)
     WHERE H_ID = 'ALL' AND S_ID = 'ALL'
       AND PLATFORM_ST = 'P' AND MENU_ID = 'm_ai_mng'
)
BEGIN
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES
        ('ALL', 'ALL', 'P', 'm_ai_mng', N'AI 관리', 'N', 'm_env_mng',
         1360, 2, 'N', 'ALL', 'N', 'N', 'N');
END
GO

/* 확인용
SELECT MENU_ID, MENU_NM, PARENT_ID, SORT_NO, menu_group
  FROM SYS_MENU WITH(NOLOCK)
 WHERE PARENT_ID = 'm_env_mng' AND PLATFORM_ST = 'P'
 ORDER BY SORT_NO;
*/
