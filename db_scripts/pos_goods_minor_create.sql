-- ============================================================
-- POS별 상품분류 노출 (POS_GOODS_MINOR) 테이블 생성 DDL — 본사 센터 DB
-- (Claude는 운영 DB에 DDL을 실행하지 않습니다 - 직접 실행 필요)
--
-- ⚠ 실행 대상: 센터 DB(CUBECENTER) — webCC get_db 가 접속하는 DB 각각
--
-- 용도
--   매장 기기(키오스크·직원태블릿 등)는 매장 DB pos_goods_minor 를 화이트리스트로 써서
--   POS 마다 화면에 보일 상품분류를 제한한다(행이 없으면 전체 노출).
--   이 표는 그 매장 테이블의 본사판. webCC 상품PLU관리 > [POS별 분류 설정] 에서 등록하고
--   매장 마스터 업데이트(CubeStation master_sync)로 내려간다.
--
-- 근거
--   H:\CubeStation\참조\posdb\전체table.sql 의 pos_goods_minor 에 본사 접두 키(H_ID,S_ID,B_ID,SHOP_ID) 추가.
--   GDMR_ID 에는 일반 소분류(GOODS_MINOR.GDMR_ID)와 가상분류(GOODS_TRANSFORM_MINOR.GDTMR_ID)가
--   섞여 들어가므로 FK 를 두지 않는다(매장과 동일).
--   LIVE_YN='N' = 노출 해제. 삭제하지 않는다 — 매장 수신이 CRET_DT/MOD_DT 증분 upsert 라 DELETE 는 전파되지 않음.
--   Filtered index 금지(PB 클라이언트 QUOTED_IDENTIFIER OFF → INSERT 차단).
-- ============================================================
USE [CUBECENTER]
GO
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO

IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[POS_GOODS_MINOR]') AND type = N'U')
BEGIN
CREATE TABLE [dbo].[POS_GOODS_MINOR](
    [H_ID]       [varchar](10)  NOT NULL,
    [S_ID]       [varchar](10)  NOT NULL,
    [B_ID]       [varchar](10)  NULL,
    [SHOP_ID]    [varchar](10)  NOT NULL,   -- 본사 매장코드 (= 매장 shop.shop_cc_id)
    [POS_ID]     [varchar](10)  NOT NULL,   -- POS01, POS02 ... (본사 pos 테이블과 동일 체계)
    [GDMR_ID]    [varchar](10)  NOT NULL,   -- GOODS_MINOR.GDMR_ID 또는 GOODS_TRANSFORM_MINOR.GDTMR_ID (혼용, FK 없음)
    [LIVE_YN]    [char](1)      NOT NULL CONSTRAINT [DF_POS_GOODS_MINOR_LIVE_YN] DEFAULT ('Y'),   -- 'N' = 노출 해제 (삭제하지 않음)
    [IF_ID]      [varchar](20)  NULL,
    [MEMO]       [varchar](200) NULL,
    [INFO]       [varchar](200) NULL,
    [SORT_NO]    [smallint]     NULL,
    [CRET_USRID] [varchar](20)  NOT NULL,
    [CRET_DT]    [datetime]     NOT NULL,
    [MOD_USRID]  [varchar](20)  NULL,
    [MOD_DT]     [datetime]     NULL,
    CONSTRAINT [PK_POS_GOODS_MINOR] PRIMARY KEY CLUSTERED
    (
        [H_ID] ASC, [S_ID] ASC, [SHOP_ID] ASC, [POS_ID] ASC, [GDMR_ID] ASC
    )
)
END
GO

-- ------------------------------------------------------------
-- 확인
-- ------------------------------------------------------------
-- SELECT TOP 1 * FROM POS_GOODS_MINOR WITH(NOLOCK);
-- SELECT POS_ID, GDMR_ID, LIVE_YN, SORT_NO, MOD_DT
--   FROM POS_GOODS_MINOR WITH(NOLOCK)
--  WHERE H_ID = ? AND S_ID = ? AND SHOP_ID = ?
--  ORDER BY POS_ID, SORT_NO, GDMR_ID;
