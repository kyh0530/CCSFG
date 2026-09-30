-- ============================================================
-- 매장별 "AI 기능 사용" 체크 컬럼 추가 (SHOP_AI_YN)
-- (Claude는 운영 DB에 DDL을 실행하지 않습니다 - 직접 실행 필요)
--
-- ⚠ 실행 대상: CUBE_ACCDT 한 곳 (WEBCC_AUTH_DB_CONN_STR)
-- ⚠ 실행 순서: 이 스크립트를 먼저 실행한 뒤 webCC 백엔드를 배포한다.
--   webCC 매장 POS 설정 목록(cfg_accdt_db.fetch_shop_list)이 이 컬럼을 읽으므로
--   먼저 배포하면 목록 조회가 "열 이름이 잘못되었습니다" 로 실패한다.
--
-- 의미
--   'Y' = 이 매장은 webCC AI 기능(상품 다국어 번역 등, 앞으로 추가될 AI 기능 전부)을 쓸 수 있다.
--   'N' 또는 NULL = 사용 안 함.
--   키오스크 라이선스(SHOP_KIOSK_YN)와 별개로 켠다. 초기에는 모두 꺼 둔다(일괄 UPDATE 없음).
--
-- 켜고 끄는 곳
--   1) 인증 사이트 매장 상세 (accdt/auth_detail.php) — "AI 기능 사용" 체크박스
--   2) webCC 매장 POS 설정 > 도구 > "AI 기능 사용" 탭 (CC 마스터 전용)
--
-- 기존 코드 영향 (확인 완료)
--   - SHOP INSERT 는 accdt/auth_list.php 한 곳뿐이고 컬럼 목록을 명시한다 → DEFAULT 'N' 적용.
--   - CubeStation(kiosk_auth_db.py 등)은 컬럼을 지정해 SELECT 한다 → 영향 없음.
--   - NULL 허용 컬럼 + 기존 행 값 채우기 없음 → 메타데이터 변경만이라 빠르고 잠금이 짧다.
-- ============================================================
USE [CUBE_ACCDT]
GO
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO

IF COL_LENGTH(N'[dbo].[SHOP]', N'SHOP_AI_YN') IS NULL
    ALTER TABLE [dbo].[SHOP] ADD [SHOP_AI_YN] [varchar](1) NULL
        CONSTRAINT [DF_SHOP_SHOP_AI_YN] DEFAULT ('N')
GO

/* 확인용
-- 1) 컬럼 생성 확인 (1 이 나오면 정상)
SELECT COL_LENGTH('SHOP', 'SHOP_AI_YN');

-- 2) AI 기능 사용 매장 수
SELECT COUNT(*) AS AI사용매장
  FROM SHOP WITH(NOLOCK)
 WHERE SHOP_AI_YN = 'Y';

-- 3) 사업자번호(SHOP_ID)에 숫자 아닌 문자가 섞인 행 수 (0 이어야 판정 SQL 이 인덱스를 탄다)
SELECT COUNT(*) FROM SHOP WITH(NOLOCK) WHERE SHOP_ID LIKE '%[^0-9]%';
*/
