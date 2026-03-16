USE [CUBECENTER]
GO

/****** Object:  Table [dbo].[VOUCHER_SERIAL]    Script Date: 2026-03-15 오후 5:11:53 ******/
SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO

CREATE TABLE [dbo].[VOUCHER_SERIAL](
	[H_ID] [varchar](10) NOT NULL,
	[S_ID] [varchar](10) NOT NULL,
	[SHOP_ID] [varchar](10) NOT NULL,
	[VCR_ID] [varchar](10) NOT NULL,
	[VCRS_NO] [varchar](20) NOT NULL,
	[VCRS_FM_DT] [datetime] NULL,
	[VCRS_TO_DT] [datetime] NULL,
	[BSN_USE_YN] [char](1) NULL,
	[BSN_USE_DT] [datetime] NULL,
	[BSN_SHOP_ID] [varchar](10) NULL,
	[BSN_DT] [datetime] NULL,
	[BSN_NO] [smallint] NULL,
	[LIVE_YN] [char](1) NOT NULL,
	[IF_ID] [varchar](20) NULL,
	[MEMO] [varchar](200) NULL,
	[INFO] [varchar](200) NULL,
	[SORT_NO] [smallint] NULL,
	[CRET_USRID] [varchar](20) NOT NULL,
	[CRET_DT] [datetime] NOT NULL,
	[MOD_USRID] [varchar](20) NULL,
	[MOD_DT] [datetime] NULL,
	[VCR_FM_SHOP_ID] [varchar](10) NULL,
 CONSTRAINT [PK_VOUCHER_SERIAL] PRIMARY KEY CLUSTERED 
(
	[H_ID] ASC,
	[S_ID] ASC,
	[SHOP_ID] ASC,
	[VCR_ID] ASC,
	[VCRS_NO] ASC
)WITH (PAD_INDEX = OFF, STATISTICS_NORECOMPUTE = OFF, IGNORE_DUP_KEY = OFF, ALLOW_ROW_LOCKS = ON, ALLOW_PAGE_LOCKS = ON) ON [PRIMARY]
) ON [PRIMARY]
GO

