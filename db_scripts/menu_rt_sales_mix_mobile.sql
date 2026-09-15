/* =============================================================
   실시간 판매 분석 — 모바일 메뉴 등록 (m_rt_sales_mix, PLATFORM_ST='M')
   -------------------------------------------------------------
   PC 메뉴(PLATFORM_ST='P')는 이미 등록돼 있다. 같은 MENU_ID 로 모바일 행만
   더한다. PAGE_MAP 의 키가 MENU_ID 이므로 이름을 PC와 똑같이 맞춰야 한다.

   위치: 매출조회(m_business) > 일 매출현황(110) 다음, 기간별 조회(140) 앞 → 135
        menu_group 0 으로 PC 행과 동일하게 둔다.

   ※ 전체 메뉴 리프레시 스크립트(외부적용/db스키마/menu_cc.sql)에도 같은 행이
     들어 있다. 이 파일은 운영에서 메뉴 한 줄만 추가할 때 사용한다.
   ※ 이미 등록돼 있으면 아무 것도 하지 않는다 (재실행 안전).
   ※ 실행 대상은 각 센터 DB(CUBECENTER)다.
   ============================================================= */

IF NOT EXISTS (
    SELECT 1 FROM SYS_MENU WITH(NOLOCK)
     WHERE H_ID = 'ALL' AND S_ID = 'ALL'
       AND PLATFORM_ST = 'M' AND MENU_ID = 'm_rt_sales_mix'
)
BEGIN
    INSERT INTO SYS_MENU
        (H_ID, S_ID, PLATFORM_ST, MENU_ID, MENU_NM, PARENT_YN, PARENT_ID,
         SORT_NO, menu_group, shop_rtv_yn, BSN_TYPES, QR_ORDER_YN, TABLET_YN, KIOSK_YN)
    VALUES
        ('ALL', 'ALL', 'M', 'm_rt_sales_mix', '실시간 판매 분석', 'N', 'm_business',
         135, 0, 'Y', 'ALL', 'N', 'N', 'N');
END
GO

/* 확인용
SELECT PLATFORM_ST, MENU_ID, MENU_NM, PARENT_ID, SORT_NO, menu_group, shop_rtv_yn
  FROM SYS_MENU WITH(NOLOCK)
 WHERE MENU_ID = 'm_rt_sales_mix'
 ORDER BY PLATFORM_ST;
*/
