-- ============================================================
-- 키오스크 옵션조합 매핑 테이블 신규 생성 DDL
-- (Claude는 운영 DB에 DDL을 실행하지 않습니다 - 직접 실행 필요)
--
-- GOODS_KIOSK_OPT_MAP     : 매핑 마스터 (기본품목 + 조합번호 -> 목표 완결형 단품)
-- GOODS_KIOSK_OPT_MAP_DTL : 매핑 상세 (조합을 구성하는 옵션 상품코드들)
--
-- 컬럼 타입은 GOODS 테이블(H_ID/S_ID/SHOP_ID/GD_ID = varchar(10))과 동일하게 맞춤
-- (H:\webCC\외부적용\db스키마\goods.sql 기준 확인)
-- ============================================================

CREATE TABLE [dbo].[GOODS_KIOSK_OPT_MAP] (
    [H_ID]         [varchar](10) NOT NULL,
    [S_ID]         [varchar](10) NOT NULL,
    [SHOP_ID]      [varchar](10) NOT NULL,
    [BASE_GD_ID]   [varchar](10) NOT NULL,   -- 키오스크 기본품목 코드 (예: 아메리카노)
    [MAP_NO]       [smallint]    NOT NULL,   -- 기본품목 내 조합 일련번호 (1,2,3...)
    [TARGET_GD_ID] [varchar](10) NOT NULL,   -- 매핑 결과: POS 완결형 단품 코드 (예: A103)
    [OPT_CNT]      [smallint]    NOT NULL DEFAULT (0),  -- 조합을 구성하는 옵션 개수
    [LIVE_YN]      [char](1)     NOT NULL DEFAULT ('Y'),
    [MEMO]         [varchar](200) NULL,
    [SORT_NO]      [smallint]    NULL,
    [CRET_USRID]   [varchar](20) NOT NULL,
    [CRET_DT]      [datetime]    NOT NULL,
    [MOD_USRID]    [varchar](20) NULL,
    [MOD_DT]       [datetime]    NULL,
    CONSTRAINT [PK_GOODS_KIOSK_OPT_MAP] PRIMARY KEY CLUSTERED (
        [H_ID] ASC, [S_ID] ASC, [SHOP_ID] ASC, [BASE_GD_ID] ASC, [MAP_NO] ASC
    )
);
GO

CREATE TABLE [dbo].[GOODS_KIOSK_OPT_MAP_DTL] (
    [H_ID]       [varchar](10) NOT NULL,
    [S_ID]       [varchar](10) NOT NULL,
    [SHOP_ID]    [varchar](10) NOT NULL,
    [BASE_GD_ID] [varchar](10) NOT NULL,
    [MAP_NO]     [smallint]    NOT NULL,
    [OPT_GDS_ID] [varchar](10) NOT NULL,   -- 조합을 구성하는 옵션 상품코드 (예: 아이스, 디카페인)
    [SORT_NO]    [smallint]    NULL,       -- 콤보 내 옵션 표시 순서
    [CRET_USRID] [varchar](20) NOT NULL,
    [CRET_DT]    [datetime]    NOT NULL,
    [MOD_USRID]  [varchar](20) NULL,
    [MOD_DT]     [datetime]    NULL,
    CONSTRAINT [PK_GOODS_KIOSK_OPT_MAP_DTL] PRIMARY KEY CLUSTERED (
        [H_ID] ASC, [S_ID] ASC, [SHOP_ID] ASC, [BASE_GD_ID] ASC, [MAP_NO] ASC, [OPT_GDS_ID] ASC
    ),
    CONSTRAINT [FK_GOODS_KIOSK_OPT_MAP_DTL_MST] FOREIGN KEY (
        [H_ID], [S_ID], [SHOP_ID], [BASE_GD_ID], [MAP_NO]
    ) REFERENCES [dbo].[GOODS_KIOSK_OPT_MAP] (
        [H_ID], [S_ID], [SHOP_ID], [BASE_GD_ID], [MAP_NO]
    )
);
GO

-- ============================================================
-- SYS_MENU 등록 완료 (참고용 기록)
-- 이 프로젝트는 SYS_MENU를 개별 INSERT가 아니라
-- H:\webCC\외부적용\db스키마\menu_cc.sql 하나의 전체 리프레시 스크립트로 관리한다
-- (DELETE FROM SYS_MENU 후 전체 재INSERT, H_ID/S_ID는 브랜드코드 아닌 'ALL' 리터럴).
-- 아래 행이 menu_cc.sql에 이미 추가되어 있음(사용자 등록 완료):
--
-- ('ALL', 'ALL', 'P', 'm_goods_kiosk_opt_map', '세트상품 옵션 매핑설정',
--  'N', 'm_gd_mng', 1190, 5, 'Y', 'ALL', 'N', 'N', 'N'),
--
-- (menu_cc.sql은 CP949 인코딩 - 그냥 열면 한글 깨짐)
-- ============================================================
