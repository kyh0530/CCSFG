/* =============================================================
   POS 공용 마스터 메뉴 등록 (m_pos_common_cret)
   -------------------------------------------------------------
   기본환경관리 > 카드사 등록(1340) 아래(1350)에 추가한다.
   프린터 기종과 기능 카탈로그는 전 매장이 같은 목록을 쓰므로
   매장별 설정(매장관리)이 아니라 전사 공통(기본환경관리)에 둔다.

   ※ 전 매장에 영향을 주는 화면이라 CC 마스터에게만 보인다
     (frontend/src/Mdi.jsx 의 CC_ONLY_MENUS).
   ※ 전체 메뉴 리프레시 스크립트(외부적용/db스키마/menu_cc.sql)에도
     같은 행이 들어 있다. 이 파일은 운영에서 메뉴 한 줄만 추가할 때 사용.
   ※ 이미 등록돼 있으면 아무 것도 하지 않는다 (재실행 안전).
   ※ 실행 대상은 각 센터 DB(CUBECENTER)다. 설정 데이터가 들어가는
     CUBE_ACCDT 와 혼동하지 말 것 — 메뉴 테이블은 센터 DB에 있다.
   ============================================================= */

IF NOT EXISTS (
    SELECT 1 FROM SYS_MENU WITH(NOLOCK)
     WHERE H_ID = 'ALL' AND S_ID = 'ALL'
       AND PLATFORM_ST = 'P' AND MENU_ID = 'm_pos_common_cret'
)
BEGIN
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES
        ('ALL', 'ALL', 'P', 'm_pos_common_cret', 'POS 공용 마스터', 'N', 'm_env_mng',
         1350, 2, 'N', 'ALL', 'N', 'N', 'N');
END
GO

/* 확인용
SELECT MENU_ID, MENU_NM, PARENT_ID, SORT_NO, menu_group
  FROM SYS_MENU WITH(NOLOCK)
 WHERE PARENT_ID = 'm_env_mng' AND PLATFORM_ST = 'P'
 ORDER BY SORT_NO;
*/
