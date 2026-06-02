/* =============================================================
   QR 주문(CubeQR) API 토큰 — SHOP 테이블 컬럼 추가
   =============================================================
   목적:
     CubeQR 가 webCC HTTP API (/api/shop-direct/qr/*) 를 호출할 때
     사용할 매장별 QR 전용 토큰을 보관.
     기존 SHOP_API_TOKEN (CubeStation/CubeKiosk 전용) 과 별도로 관리하여
     - 권한 범위 분리 (QR 라우터에만 접근 가능)
     - 단말별 독립 회수/재발급
     - 감사 로그 구분 (X-Shop-App 헤더 + username='cubeqr')
     를 가능하게 한다.

   적용 대상 DB:
     CC1, CC2, CC-AK, CCG, CCHM (운영 중인 모든 센터 DB) 각각 1회 실행.

   회수/재발급 절차:
     1. 운영자가 ShopCret 화면의 [QR 토큰 회수] 버튼 사용 (권장)
     2. 또는 직접 SQL:
        UPDATE SHOP SET SHOP_QR_API_TOKEN = NULL WHERE H_ID=? AND S_ID=? AND SHOP_ID=?
        → CubeQR 가 다음 호출 시 401 → 재발급 필요

   주의:
     - 컬럼 추가만 하며 기존 데이터는 영향 없음 (NULL 허용).
     - 마스터 수신(master_sync.py) 에는 SHOP 테이블이 포함되지 않으므로
       매장 측 로컬 MariaDB 로 SHOP_QR_API_TOKEN 이 유출되지 않음.
   ============================================================= */

-- 컬럼 추가 (이미 있으면 무시)
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('SHOP') AND name = 'SHOP_QR_API_TOKEN'
)
BEGIN
    ALTER TABLE SHOP ADD SHOP_QR_API_TOKEN VARCHAR(64) NULL;
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('SHOP') AND name = 'SHOP_QR_API_TOKEN_DT'
)
BEGIN
    ALTER TABLE SHOP ADD SHOP_QR_API_TOKEN_DT DATETIME NULL;
END
GO

-- 토큰 컬럼 인덱스 (verify_shop_token 의 SELECT 가 풀스캔 되지 않도록).
-- WHERE: H_ID, S_ID, SHOP_ID, SHOP_QR_API_TOKEN — PK 가 (H_ID,S_ID,SHOP_ID) 인
-- 환경에서는 PK 시킹 후 컬럼 비교라 추가 인덱스가 사실상 불필요하지만,
-- 토큰 단독 조회 가능성을 위해 토큰만 별도 비클러스터드 인덱스 1개 권장.
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('SHOP') AND name = 'IX_SHOP_QR_API_TOKEN'
)
BEGIN
    CREATE INDEX IX_SHOP_QR_API_TOKEN ON SHOP(SHOP_QR_API_TOKEN)
        WHERE SHOP_QR_API_TOKEN IS NOT NULL;
END
GO

/* =============================================================
   확인 쿼리
   =============================================================
   SELECT TOP 5 H_ID, S_ID, SHOP_ID,
                SHOP_API_TOKEN,    SHOP_API_TOKEN_DT,
                SHOP_QR_API_TOKEN, SHOP_QR_API_TOKEN_DT
     FROM SHOP WITH(NOLOCK);
   ============================================================= */
