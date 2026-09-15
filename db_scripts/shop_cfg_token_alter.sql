-- ============================================================
-- 매장 설정 다운로드용 토큰 컬럼 추가
-- (Claude는 운영 DB에 DDL을 실행하지 않습니다 - 직접 실행 필요)
--
-- ⚠ 실행 대상: CUBE_ACCDT 한 곳 (WEBCC_AUTH_DB_CONN_STR)
--
-- 왜 기존 shop_token_auth.py 를 못 쓰나
--   그쪽은 센터 업무 DB(CUBECENTER)의 SHOP.SHOP_API_TOKEN 을 조회한다
--   (shop_token_auth.py:111-160). ASP(중앙 매출연동)를 쓰지 않는 매장은 센터 SHOP 행이
--   아예 없어서 항상 401 이 된다. 그래서 인증 DB 쪽에 토큰을 따로 둔다.
--
-- 발급
--   webCC 는 발급 API 를 열지 않는다 (deterministic 위조 방지 — 기존 토큰 설계 원칙).
--   CubeStation 이 매장 인증을 적용할 때 이미 이 DB 를 직접 UPDATE 하므로
--   (shop_base_accdt_db.py:287-300) 그 문장에 아래 한 줄을 얹으면 자동 발급된다.
--
--     SHOP_CFG_TOKEN    = ISNULL(SHOP_CFG_TOKEN, LOWER(REPLACE(CONVERT(varchar(36), NEWID()), '-', ''))),
--     SHOP_CFG_TOKEN_DT = ISNULL(SHOP_CFG_TOKEN_DT, GETDATE())
--
--   webCC 화면에는 재발급·회수 버튼만 둔다.
-- ============================================================
USE [CUBE_ACCDT]
GO
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO

IF COL_LENGTH(N'[dbo].[SHOP]', N'SHOP_CFG_TOKEN') IS NULL
    ALTER TABLE [dbo].[SHOP] ADD [SHOP_CFG_TOKEN] [varchar](64) NULL
GO

IF COL_LENGTH(N'[dbo].[SHOP]', N'SHOP_CFG_TOKEN_DT') IS NULL
    ALTER TABLE [dbo].[SHOP] ADD [SHOP_CFG_TOKEN_DT] [datetime] NULL
GO

-- ------------------------------------------------------------
-- 인증 조회 경로 인덱스 (필수)
--   다운로드 인증은 WHERE SHOP_ACCDT_ID = ? AND SHOP_ID = ? 로 들어간다.
--   PK 는 (SHOP_ID, SHOP_ID_SPLIT_NO) 라 앞부분만 시크하고 나머지를 훑는다.
--   전 매장이 5분마다 폴링하므로 인덱스가 없으면 그대로 부하가 된다.
-- ------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.indexes
                WHERE name = N'IX_SHOP_ACCDT_ID' AND object_id = OBJECT_ID(N'[dbo].[SHOP]'))
    CREATE INDEX [IX_SHOP_ACCDT_ID]
       ON [dbo].[SHOP] ([SHOP_ACCDT_ID] ASC, [SHOP_ID] ASC)
    INCLUDE ([SHOP_ID_SPLIT_NO], [SHOP_NM], [P_ID], [H_ID], [S_ID],
             [LIVE_YN], [SHOP_STOP_YN], [SHOP_CFG_TOKEN])
GO

/* 확인용
-- 1) 인증 아이디가 매장마다 유일한지 (0건이어야 정상)
SELECT SHOP_ACCDT_ID, COUNT(*) AS CNT
  FROM SHOP WITH(NOLOCK)
 WHERE ISNULL(SHOP_ACCDT_ID, '') <> ''
 GROUP BY SHOP_ACCDT_ID
HAVING COUNT(*) > 1;

-- 2) 토큰 발급 현황
SELECT COUNT(*) AS 전체,
       SUM(CASE WHEN ISNULL(SHOP_CFG_TOKEN, '') <> '' THEN 1 ELSE 0 END) AS 발급됨
  FROM SHOP WITH(NOLOCK)
 WHERE ISNULL(LIVE_YN, 'N') = 'Y';
*/
