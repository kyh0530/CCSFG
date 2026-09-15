-- ============================================================
-- 매장 POS 설정 배포 (webCC 등록 → CubeStation 다운로드) 테이블 생성 DDL
-- (Claude는 운영 DB에 DDL을 실행하지 않습니다 - 직접 실행 필요)
--
-- ⚠ 실행 대상: CUBE_ACCDT 한 곳 (WEBCC_AUTH_DB_CONN_STR, accdt.cube-tech.co.kr)
--   센터 DB(CUBECENTER, CC1/CC2/CCG/CCHM)에는 만들지 않는다.
--   ASP(중앙 매출연동)를 쓰지 않는 매장도 인증 DB에는 반드시 등록돼 있으므로
--   전 매장을 한 곳에서 다룰 수 있는 자리는 여기뿐이다.
--
-- 매장 키 : SHOP_ACCDT_ID (인증 아이디, 매장마다 유일)
--   ※ CUBE_ACCDT.dbo.SHOP 의 SHOP_ID 컬럼은 매장코드가 아니라 사업자번호다.
--     (auto_update.py:171  WHERE SHOP_ACCDT_ID=%s AND SHOP_ID=%s → (accdt_id, biz_no))
--     사업자번호/순번은 조회 편의를 위한 참조 컬럼으로만 함께 둔다.
--
-- 테이블
--   SHOP_CFG_SNAPSHOT : 설정 본문. 매장본(SHOP)과 배포본(WEBCC)이 별도 행
--   SHOP_CFG_STATE    : 폴링 요약. 매장당 1행
--   SHOP_CFG_COMMON   : 전 매장 공용 배포본 (프린터 기종 / 기능 카탈로그)
--   SHOP_CFG_TPL      : 업종별 표준 템플릿
--   SHOP_CFG_LOG      : 다운로드/적용 이력
-- ============================================================
USE [CUBE_ACCDT]
GO
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO

-- ------------------------------------------------------------
-- 0. 사전 확인 : 인증 아이디가 실제로 매장마다 유일한지 (0건이어야 정상)
--    결과가 나오면 매장 키 설계를 다시 잡아야 하므로 반드시 먼저 확인할 것.
-- ------------------------------------------------------------
-- SELECT SHOP_ACCDT_ID, COUNT(*) AS CNT
--   FROM SHOP WITH(NOLOCK)
--  WHERE ISNULL(SHOP_ACCDT_ID, '') <> ''
--  GROUP BY SHOP_ACCDT_ID
-- HAVING COUNT(*) > 1;

-- ------------------------------------------------------------
-- 1. SHOP_CFG_SNAPSHOT : 설정 본문
--    이름과 기존 컬럼은 CUBECENTER 판(외부적용/db스키마/SHOP_CFG_SNAPSHOT.sql)을
--    그대로 이어받는다. CubeStation 올리기 코드가 접속 대상과 키만 바뀌면 되게 하기 위함.
-- ------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[SHOP_CFG_SNAPSHOT]') AND type = N'U')
BEGIN
    CREATE TABLE [dbo].[SHOP_CFG_SNAPSHOT](
        [SHOP_ACCDT_ID]    [varchar](30)   NOT NULL,  -- 인증 아이디 (매장 키)
        [BACKUP_KIND]      [varchar](20)   NOT NULL,  -- SHOP/POS/REGISTRY/POS_GOODS_MINOR/POS_PRINTER/KIOSK_CFG/TABLET_CFG/COMPONENT/PRINT_FORM
        [SRC_ST]           [varchar](10)   NOT NULL,  -- SHOP=매장본(매장이 올림) / WEBCC=배포본(본사가 만듦)

        -- 참조용 (조회 편의. 키가 아니다)
        [SHOP_ID]          [varchar](10)   NULL,      -- = 사업자번호
        [SHOP_ID_SPLIT_NO] [int]           NULL,
        [SHOP_BIZ_NO]      [varchar](30)   NULL,
        [H_ID]             [varchar](10)   NULL,
        [S_ID]             [varchar](6)    NULL,

        -- 본문
        [DATA_FMT]         [varchar](20)   NOT NULL,  -- json | json.gzip.b64
        [DATA_TEXT]        [nvarchar](max) NOT NULL,
        [ROW_CNT]          [int]           NULL,
        [RAW_BYTES]        [int]           NULL,

        -- 버전/변경감지
        [CFG_VER]          [int]           NOT NULL CONSTRAINT [DF_SHOP_CFG_SNAPSHOT_VER]   DEFAULT (1),
        [CFG_ETAG]         [varchar](64)   NOT NULL CONSTRAINT [DF_SHOP_CFG_SNAPSHOT_ETAG]  DEFAULT (''),
        [SCH_VER]          [int]           NOT NULL CONSTRAINT [DF_SHOP_CFG_SNAPSHOT_SCH]   DEFAULT (1),

        -- 배포 제어 (SRC_ST=WEBCC 에만 의미 있음)
        [APPLY_ST]         [varchar](10)   NOT NULL CONSTRAINT [DF_SHOP_CFG_SNAPSHOT_APPLY] DEFAULT ('DRAFT'),  -- DRAFT/READY/HOLD
        [DN_VER]           [int]           NULL,     -- 매장이 받아간 버전
        [DN_DT]            [datetime]      NULL,
        [APL_VER]          [int]           NULL,     -- 매장이 적용 완료한 버전
        [APL_DT]           [datetime]      NULL,
        [APL_MSG]          [nvarchar](500) NULL,

        -- 출처 추적 (가져오기)
        [SRC_ACCDT_ID]     [varchar](30)   NULL,
        [SRC_TPL_ID]       [varchar](20)   NULL,

        -- 매장본이 함께 올리는 값 (기존 SHOP_CFG_SNAPSHOT 계보)
        [BSN_DT]           [varchar](8)    NULL,
        [POS_ID]           [varchar](10)   NULL,
        [TRIGGER_KIND]     [varchar](20)   NULL,     -- open / close / manual
        [SRC_MAX_DT]       [varchar](19)   NULL,

        [LIVE_YN]          [char](1)       NOT NULL CONSTRAINT [DF_SHOP_CFG_SNAPSHOT_LIVE] DEFAULT ('Y'),
        [CRET_USRID]       [varchar](20)   NULL,
        [CRET_DT]          [datetime]      NOT NULL CONSTRAINT [DF_SHOP_CFG_SNAPSHOT_CRET] DEFAULT (GETDATE()),
        [MOD_USRID]        [varchar](20)   NULL,
        [MOD_DT]           [datetime]      NULL,
     CONSTRAINT [PK_SHOP_CFG_SNAPSHOT] PRIMARY KEY CLUSTERED
       ([SHOP_ACCDT_ID] ASC, [BACKUP_KIND] ASC, [SRC_ST] ASC)
    ) ON [PRIMARY] TEXTIMAGE_ON [PRIMARY]
END
GO

-- 사업자번호로 찾는 경로 (재해복구 / 가져오기 검색)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_SHOP_CFG_SNAPSHOT_BIZNO' AND object_id = OBJECT_ID(N'[dbo].[SHOP_CFG_SNAPSHOT]'))
    CREATE INDEX [IX_SHOP_CFG_SNAPSHOT_BIZNO]
       ON [dbo].[SHOP_CFG_SNAPSHOT] ([SHOP_ID], [SHOP_ID_SPLIT_NO]) INCLUDE ([BACKUP_KIND], [SRC_ST])
GO

-- ------------------------------------------------------------
-- 2. SHOP_CFG_STATE : 폴링 요약 (매장당 1행)
--    CubeStation 이 새 설정 유무를 PK 1행 시크로 끝내기 위한 자리.
--    이게 없으면 폴링마다 종류별 행을 훑게 된다.
-- ------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[SHOP_CFG_STATE]') AND type = N'U')
BEGIN
    CREATE TABLE [dbo].[SHOP_CFG_STATE](
        [SHOP_ACCDT_ID]    [varchar](30)  NOT NULL,
        [SHOP_ID]          [varchar](10)  NULL,
        [SHOP_ID_SPLIT_NO] [int]          NULL,
        [CFG_SEQ]          [bigint]       NOT NULL CONSTRAINT [DF_SHOP_CFG_STATE_SEQ]  DEFAULT (0),   -- 배포본이 바뀔 때마다 +1
        [CFG_ETAG]         [varchar](64)  NOT NULL CONSTRAINT [DF_SHOP_CFG_STATE_ETAG] DEFAULT (''),  -- sha1("KIND:VER;...")
        [READY_KIND_CNT]   [int]          NULL,
        [LAST_MOD_DT]      [datetime]     NULL,
        [DN_SEQ]           [bigint]       NULL,
        [DN_DT]            [datetime]     NULL,
        [DN_POS_ID]        [varchar](10)  NULL,
        [DN_TOOL_VER]      [varchar](15)  NULL,
        [APL_SEQ]          [bigint]       NULL,
        [APL_DT]           [datetime]     NULL,
        [CRET_DT]          [datetime]     NOT NULL CONSTRAINT [DF_SHOP_CFG_STATE_CRET] DEFAULT (GETDATE()),
        [MOD_DT]           [datetime]     NULL,
     CONSTRAINT [PK_SHOP_CFG_STATE] PRIMARY KEY CLUSTERED ([SHOP_ACCDT_ID] ASC)
    ) ON [PRIMARY]
END
GO

-- ------------------------------------------------------------
-- 3. SHOP_CFG_COMMON : 전 매장 공용 배포본
--    매장에 속하지 않고 한 벌만 존재하는 값. 지금은 둘.
--      PRINTER         - 프린터 기종별 제어코드
--      COMPONENT_ENTRY - POS 기능 카탈로그
--    매장 수만큼 복제하지 않기 위해 자리를 따로 둔다.
-- ------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[SHOP_CFG_COMMON]') AND type = N'U')
BEGIN
    CREATE TABLE [dbo].[SHOP_CFG_COMMON](
        [BACKUP_KIND] [varchar](20)   NOT NULL,   -- PRINTER / COMPONENT_ENTRY
        [DATA_FMT]    [varchar](20)   NOT NULL,
        [DATA_TEXT]   [nvarchar](max) NOT NULL,
        [ROW_CNT]     [int]           NULL,
        [RAW_BYTES]   [int]           NULL,
        [CFG_VER]     [int]           NOT NULL CONSTRAINT [DF_SHOP_CFG_COMMON_VER]   DEFAULT (1),
        [CFG_ETAG]    [varchar](64)   NOT NULL CONSTRAINT [DF_SHOP_CFG_COMMON_ETAG]  DEFAULT (''),
        [APPLY_ST]    [varchar](10)   NOT NULL CONSTRAINT [DF_SHOP_CFG_COMMON_APPLY] DEFAULT ('DRAFT'),
        [MEMO]        [nvarchar](500) NULL,
        [LIVE_YN]     [char](1)       NOT NULL CONSTRAINT [DF_SHOP_CFG_COMMON_LIVE]  DEFAULT ('Y'),
        [CRET_USRID]  [varchar](20)   NULL,
        [CRET_DT]     [datetime]      NOT NULL CONSTRAINT [DF_SHOP_CFG_COMMON_CRET]  DEFAULT (GETDATE()),
        [MOD_USRID]   [varchar](20)   NULL,
        [MOD_DT]      [datetime]      NULL,
     CONSTRAINT [PK_SHOP_CFG_COMMON] PRIMARY KEY CLUSTERED ([BACKUP_KIND] ASC)
    ) ON [PRIMARY] TEXTIMAGE_ON [PRIMARY]
END
GO

-- ------------------------------------------------------------
-- 4. SHOP_CFG_TPL : 업종별 표준 템플릿
--    값은 손으로 넣지 않는다. 잘 돌아가는 실매장을 골라 화면의
--    [표준 템플릿으로 저장] 으로 채운다 (운영 DB 직접 INSERT 금지 원칙).
--    아래 3건은 이름만 있는 빈 껍데기이고 LIVE_YN='N' 이라 목록에 뜨지 않는다.
-- ------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[SHOP_CFG_TPL]') AND type = N'U')
BEGIN
    CREATE TABLE [dbo].[SHOP_CFG_TPL](
        [TPL_ID]      [varchar](20)   NOT NULL,
        [BACKUP_KIND] [varchar](20)   NOT NULL,   -- _ROOT = 템플릿 자체(이름/업종). 나머지는 종류별 본문
        [TPL_NM]      [nvarchar](60)  NOT NULL,
        [BSN_TYPE]    [varchar](10)   NULL,       -- FOOD / RETAIL / KIOSK
        [DATA_FMT]    [varchar](20)   NOT NULL,
        [DATA_TEXT]   [nvarchar](max) NOT NULL,
        [ROW_CNT]     [int]           NULL,
        [TPL_VER]     [int]           NOT NULL CONSTRAINT [DF_SHOP_CFG_TPL_VER]  DEFAULT (1),
        [SORT_NO]     [smallint]      NULL,
        [MEMO]        [nvarchar](500) NULL,
        [LIVE_YN]     [char](1)       NOT NULL CONSTRAINT [DF_SHOP_CFG_TPL_LIVE] DEFAULT ('Y'),
        [CRET_USRID]  [varchar](20)   NULL,
        [CRET_DT]     [datetime]      NOT NULL CONSTRAINT [DF_SHOP_CFG_TPL_CRET] DEFAULT (GETDATE()),
        [MOD_USRID]   [varchar](20)   NULL,
        [MOD_DT]      [datetime]      NULL,
     CONSTRAINT [PK_SHOP_CFG_TPL] PRIMARY KEY CLUSTERED ([TPL_ID] ASC, [BACKUP_KIND] ASC)
    ) ON [PRIMARY] TEXTIMAGE_ON [PRIMARY]
END
GO

IF NOT EXISTS (SELECT 1 FROM [dbo].[SHOP_CFG_TPL] WHERE TPL_ID = 'STD_FOOD' AND BACKUP_KIND = '_ROOT')
    INSERT INTO [dbo].[SHOP_CFG_TPL] (TPL_ID, BACKUP_KIND, TPL_NM, BSN_TYPE, DATA_FMT, DATA_TEXT, ROW_CNT, SORT_NO, LIVE_YN, CRET_USRID)
    VALUES ('STD_FOOD',   '_ROOT', N'외식형 표준',   'FOOD',   'json', '{}', 0, 10, 'N', 'SYSTEM')
GO
IF NOT EXISTS (SELECT 1 FROM [dbo].[SHOP_CFG_TPL] WHERE TPL_ID = 'STD_RETAIL' AND BACKUP_KIND = '_ROOT')
    INSERT INTO [dbo].[SHOP_CFG_TPL] (TPL_ID, BACKUP_KIND, TPL_NM, BSN_TYPE, DATA_FMT, DATA_TEXT, ROW_CNT, SORT_NO, LIVE_YN, CRET_USRID)
    VALUES ('STD_RETAIL', '_ROOT', N'유통형 표준',   'RETAIL', 'json', '{}', 0, 20, 'N', 'SYSTEM')
GO
IF NOT EXISTS (SELECT 1 FROM [dbo].[SHOP_CFG_TPL] WHERE TPL_ID = 'STD_KIOSK' AND BACKUP_KIND = '_ROOT')
    INSERT INTO [dbo].[SHOP_CFG_TPL] (TPL_ID, BACKUP_KIND, TPL_NM, BSN_TYPE, DATA_FMT, DATA_TEXT, ROW_CNT, SORT_NO, LIVE_YN, CRET_USRID)
    VALUES ('STD_KIOSK',  '_ROOT', N'키오스크형 표준', 'KIOSK', 'json', '{}', 0, 30, 'N', 'SYSTEM')
GO

-- ------------------------------------------------------------
-- 5. SHOP_CFG_LOG : 다운로드/적용 이력 (보관 90일)
-- ------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[SHOP_CFG_LOG]') AND type = N'U')
BEGIN
    CREATE TABLE [dbo].[SHOP_CFG_LOG](
        [LOG_SEQ]       [bigint] IDENTITY(1,1) NOT NULL,
        [SHOP_ACCDT_ID] [varchar](30)   NULL,
        [BACKUP_KIND]   [varchar](20)   NULL,
        [ACT_ST]        [varchar](10)   NOT NULL,   -- PUB=배포 / DN=다운로드 / APL=적용 / FAIL=실패 / UP=매장본 수신
        [CFG_VER]       [int]           NULL,
        [POS_ID]        [varchar](10)   NULL,
        [TOOL_VER]      [varchar](15)   NULL,
        [CLIENT_IP]     [varchar](45)   NULL,
        [USRID]         [varchar](20)   NULL,
        [MSG]           [nvarchar](500) NULL,
        [REG_DT]        [datetime]      NOT NULL CONSTRAINT [DF_SHOP_CFG_LOG_REG] DEFAULT (GETDATE()),
     CONSTRAINT [PK_SHOP_CFG_LOG] PRIMARY KEY CLUSTERED ([LOG_SEQ] ASC)
    ) ON [PRIMARY]
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_SHOP_CFG_LOG_SHOP' AND object_id = OBJECT_ID(N'[dbo].[SHOP_CFG_LOG]'))
    CREATE INDEX [IX_SHOP_CFG_LOG_SHOP]
       ON [dbo].[SHOP_CFG_LOG] ([SHOP_ACCDT_ID] ASC, [LOG_SEQ] DESC)
GO
