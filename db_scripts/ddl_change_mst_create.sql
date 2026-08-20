-- ============================================================
-- DB 변경관리(DDL 등록) 테이블 신규 생성 DDL
-- (Claude는 운영 DB에 DDL을 실행하지 않습니다 - 직접 실행 필요)
--
-- ⚠ 센터 DB(CUBECENTER, CC1/CC2/CCG/CCHM 등)마다 만들지 않는다.
--   전 센터가 공용으로 쓰는 인증/라우팅 DB인 CUBE_ACCDT(WEBCC_AUTH_DB_CONN_STR,
--   서버 accdt.cube-tech.co.kr) 한 곳에만 실행할 것.
--
-- DDL_CHANGE_MST : DDL 변경 요청 등록/이력 (제목/DDL원문/승인상태)
-- DDL_CHANGE_DTL : 요청 1건을 어느 센터(CC1/CC2/...)에 적용했는지 서버별 실행 결과
-- ============================================================

CREATE TABLE [dbo].[DDL_CHANGE_MST] (
    [SEQ]           [int] IDENTITY(1,1) NOT NULL,
    [TITLE]         [nvarchar](200) NOT NULL,
    [TARGET_TABLE]  [varchar](100) NULL,
    [DDL_SQL]       [nvarchar](max) NOT NULL,
    [ROLLBACK_SQL]  [nvarchar](max) NULL,
    [REASON]        [nvarchar](1000) NULL,
    [STATUS]        [varchar](20) NOT NULL DEFAULT ('DRAFT'),  -- DRAFT/APPROVED/REJECTED
    [REQ_USRID]     [varchar](20) NOT NULL,
    [REQ_DT]        [datetime] NOT NULL DEFAULT (GETDATE()),
    [APPR_USRID]    [varchar](20) NULL,
    [APPR_DT]       [datetime] NULL,
    [LIVE_YN]       [char](1) NOT NULL DEFAULT ('Y'),
    [MOD_USRID]     [varchar](20) NULL,
    [MOD_DT]        [datetime] NULL,
    CONSTRAINT [PK_DDL_CHANGE_MST] PRIMARY KEY CLUSTERED ([SEQ] ASC)
);
GO

-- 센터(서버)별 적용 이력 — 등록 1건 : 대상 서버 N개
CREATE TABLE [dbo].[DDL_CHANGE_DTL] (
    [SEQ]         [int] NOT NULL,
    [CC_ID]       [varchar](20) NOT NULL,      -- 대상 센터 코드 (CC1/CC2/CCG/CCHM 등)
    [EXEC_STATUS] [varchar](20) NOT NULL DEFAULT ('PENDING'),  -- PENDING/SUCCESS/FAILED
    [EXEC_USRID]  [varchar](20) NULL,
    [EXEC_DT]     [datetime] NULL,
    [EXEC_MSG]    [nvarchar](2000) NULL,
    CONSTRAINT [PK_DDL_CHANGE_DTL] PRIMARY KEY CLUSTERED ([SEQ] ASC, [CC_ID] ASC),
    CONSTRAINT [FK_DDL_CHANGE_DTL_MST] FOREIGN KEY ([SEQ])
        REFERENCES [dbo].[DDL_CHANGE_MST] ([SEQ])
);
GO

-- ============================================================
-- 메뉴 등록 안 함 (의도적)
-- CC(개발자) 전용 도구라 SYS_MENU/menu_cc.sql에는 올리지 않는다.
-- 대신 CC 마스터 로그인(auth_type: master/date_pw/admin/bixdev) 시 보이는
-- 대시보드(DashboardHQ.jsx)의 "DDL 관리" 버튼을 눌러 바로 화면을 연다
-- (frontend/src/Mdi.jsx의 PAGE_MAP['m_ddl_change_mng']로 openSheet 직접 호출,
-- 사이드바 메뉴 트리는 거치지 않음).
-- ============================================================
