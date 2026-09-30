-- ============================================================
-- 배달영수증 파싱 샘플 (CUBE_ACCDT)
--  - 매장 CubeStation 배달영수증 템플릿 화면 [테스트] 탭의 [webCC 전송] 버튼으로
--    bm_if 영수증 원문 1건씩 올라온다 (매장 → CUBE_ACCDT 직접 INSERT, accdt 계정).
--  - webCC 배달영수증 템플릿 화면 [테스트] 탭이 이 원문으로 파싱 테스트한다.
--  - 원문에 고객 주소·전화번호가 포함되므로 필요 없어진 샘플은 webCC [삭제]로 지운다 (물리 삭제).
-- 실행: 운영자가 SSMS 에서 1회 실행
-- ============================================================
USE [CUBE_ACCDT]
GO

CREATE TABLE dbo.BM_TEMPLATE_SAMPLE (
    SAMPLE_NO       INT IDENTITY(1,1) NOT NULL,          -- 순번
    SHOP_ACCDT_ID   VARCHAR(30)   NULL,                  -- 매장 인증ID (매장 cube_accdt.ACCDT_ID)
    SHOP_BIZ_NO     VARCHAR(30)   NULL,                  -- 사업자번호 (매장 cube_accdt.BIZ_NO)
    SHOP_NM         NVARCHAR(50)  NULL,                  -- 매장명 (전송 시점, 매장 shop.SHOP_NM)
    BM_PK           INT           NULL,                  -- 매장 bm_if.BM_PK (중복 전송 판별)
    BSN_DT          DATETIME      NULL,                  -- 매장 bm_if.BSN_DT
    BM_CONTENTS     NVARCHAR(MAX) NOT NULL,              -- 영수증 원문 (bm_if.BM_CONTENTS 그대로, ESC/POS 제어문자 포함)
    BM_FAIL_REASON  NVARCHAR(200) NULL,                  -- 매장 파싱 실패사유
    CRET_USRID      VARCHAR(20)   NULL,                  -- 전송한 CubeStation 로그인 ID
    CRET_DT         DATETIME      NOT NULL DEFAULT GETDATE(),
    CONSTRAINT PK_BM_TEMPLATE_SAMPLE PRIMARY KEY (SAMPLE_NO)
);
GO

CREATE INDEX IX_BM_TEMPLATE_SAMPLE_SHOP ON dbo.BM_TEMPLATE_SAMPLE (SHOP_ACCDT_ID, BM_PK);
GO

-- accdt 계정이 db_owner 가 아니면 아래도 실행 (매장 CubeStation 이 accdt 계정으로 INSERT)
-- 확인: SELECT IS_ROLEMEMBER('db_owner', 'accdt');   -- 1 이면 불필요
-- GRANT SELECT, INSERT ON dbo.BM_TEMPLATE_SAMPLE TO accdt;
-- GO
