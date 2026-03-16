USE [CUBECENTER]
GO

/****** Object:  Table [dbo].[SHOP_AUDIT_ENTRY]    Script Date: 2026-03-12 오전 10:46:11 ******/
SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO

CREATE TABLE [dbo].[SHOP_AUDIT_ENTRY](
	[H_ID] [varchar](10) NOT NULL,
	[S_ID] [varchar](10) NOT NULL,
	[SHOP_ID] [varchar](10) NOT NULL,
	[SA_ST] [char](1) NOT NULL,
	[SA_NO] [smallint] NOT NULL,
	[SAE_DT] [date] NOT NULL,
	[SAE_NO] [smallint] NOT NULL,
	[CCU_ID] [varchar](20) NULL,
	[LIVE_YN] [char](1) NOT NULL,
	[IF_ID] [varchar](20) NULL,
	[MEMO] [varchar](200) NULL,
	[INFO] [varchar](200) NULL,
	[SORT_NO] [smallint] NULL,
	[CRET_USRID] [varchar](20) NOT NULL,
	[CRET_DT] [datetime] NOT NULL,
	[MOD_USRID] [varchar](20) NULL,
	[MOD_DT] [datetime] NULL,
 CONSTRAINT [PK_SHOP_AUDIT_ENTRY] PRIMARY KEY CLUSTERED 
(
	[H_ID] ASC,
	[S_ID] ASC,
	[SHOP_ID] ASC,
	[SA_ST] ASC,
	[SA_NO] ASC,
	[SAE_DT] ASC,
	[SAE_NO] ASC
)WITH (PAD_INDEX = OFF, STATISTICS_NORECOMPUTE = OFF, IGNORE_DUP_KEY = OFF, ALLOW_ROW_LOCKS = ON, ALLOW_PAGE_LOCKS = ON) ON [PRIMARY]
) ON [PRIMARY]
GO

