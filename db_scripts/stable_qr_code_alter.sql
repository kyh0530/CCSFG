/* =============================================================
   사전제작 QR 카드 → 테이블 바인딩 (STABLE.STB_QR_CODE)
   =============================================================
   목적:
     cubeQR 의 역방향 QR 운영을 위한 컬럼.

     기존(정방향): 매장 사장이 테이블별로 QR 을 발행해 직접 인쇄.
                   URL 에 shop_id/table_id + HMAC 토큰이 박혀 있어
                   인쇄 시점에 테이블이 확정돼야 한다.

     신규(역방향): QR 주문기(에폭시 스티커 카드)를 매장·테이블을 모르는 채
                   인쇄소에 100장 단위로 선발주. 카드에는 불투명 코드 하나만
                   담은 URL 이 들어간다 →  https://qr.cube-tech.co.kr/q/{code}
                   매장 설치 시점에 webCC 모바일 앱
                   [매장관리 → 테이블 QR카드 등록] 에서 카드 QR 을 카메라로 스캔해
                   이 컬럼에 바인딩한다.

     이후 흐름:
       webCC  GET /api/stable-cret/list  응답에 stb_qr_code 포함
         → cubeQR  POST /api/admin/sync/tables  가 qr_table.qr_card_code 로 미러
         → 고객이 카드 스캔 → cubeQR  GET /api/qr/resolve?code=  역조회 → 주문 세션

   컬럼:
     STB_QR_CODE VARCHAR(32) NULL
       - 카드 코드만 저장한다 (URL 전체 저장 금지).
       - 코드 형식: Crockford Base32 12자 = 발행일 3자 + 난수 8자 + 검증문자 1자
                    예) 07SA7K3M9P2X  (표기 07S-A7K3M9P2-X)
       - NULL / 빈 문자열 = 미바인딩.
       - 한 카드 = 한 테이블. 다른 테이블에 이미 바인딩된 코드를 등록하면
         백엔드(stable_cret_db.bind_qr_code)가 이전 바인딩을 먼저 해제한다
         ("최신 바인딩 우선"). cubeQR 쪽도 qr_table 에 UNIQUE 제약이 있다.

   인덱스:
     IX_STABLE_QR_CODE — 필수.
       바인딩 시 "같은 코드를 쓰던 다른 테이블 해제" UPDATE 가
       STB_QR_CODE 로 조회하는데, 인덱스가 없으면 STABLE 풀스캔이 된다.
       필터드 인덱스라 미바인딩(NULL) 행은 인덱스에 들어가지 않는다.

   적용 대상 DB:
     CC1, CC2, CC-AK, CCG, CCHM (운영 중인 모든 센터 DB) 각각 1회 실행.

   주의:
     - 컬럼 추가만 하며 기존 데이터는 영향 없음 (NULL 허용).
     - PC 테이블등록(StableCret) 화면의 저장(save_list)은 이 컬럼을 건드리지 않는다.
       테이블명만 고쳐 저장해도 카드 바인딩이 지워지지 않도록 의도한 설계다.
       바인딩/해제는 전용 엔드포인트(qr-bind / qr-unbind)로만 수행한다.
   ============================================================= */

-- 컬럼 추가 (이미 있으면 무시)
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('STABLE') AND name = 'STB_QR_CODE'
)
BEGIN
    ALTER TABLE STABLE ADD STB_QR_CODE VARCHAR(32) NULL;
END
GO

-- 코드 역조회용 필터드 인덱스 (바인딩 시 중복 해제 UPDATE 가 사용)
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('STABLE') AND name = 'IX_STABLE_QR_CODE'
)
BEGIN
    CREATE INDEX IX_STABLE_QR_CODE ON STABLE(STB_QR_CODE)
        WHERE STB_QR_CODE IS NOT NULL;
END
GO

/* =============================================================
   확인 쿼리
   =============================================================
   -- 컬럼 생성 확인
   SELECT name, system_type_id, max_length, is_nullable
     FROM sys.columns
    WHERE object_id = OBJECT_ID('STABLE') AND name = 'STB_QR_CODE';

   -- 바인딩 현황 (매장별)
   SELECT H_ID, S_ID, SHOP_ID,
          COUNT(*)                                                  AS 전체테이블,
          SUM(CASE WHEN STB_QR_CODE IS NOT NULL
                    AND STB_QR_CODE <> '' THEN 1 ELSE 0 END)        AS 카드연결
     FROM STABLE WITH(NOLOCK)
    WHERE LIVE_YN = 'Y'
    GROUP BY H_ID, S_ID, SHOP_ID
    ORDER BY H_ID, S_ID, SHOP_ID;

   -- 중복 바인딩 점검 (정상이면 0건)
   SELECT STB_QR_CODE, COUNT(*) AS 건수
     FROM STABLE WITH(NOLOCK)
    WHERE STB_QR_CODE IS NOT NULL AND STB_QR_CODE <> ''
    GROUP BY STB_QR_CODE
   HAVING COUNT(*) > 1;

   -- 특정 카드가 어느 테이블에 붙어 있는지
   -- SELECT H_ID, S_ID, SHOP_ID, STB_ID, STB_NM, STB_QR_CODE
   --   FROM STABLE WITH(NOLOCK) WHERE STB_QR_CODE = '07SA7K3M9P2X';
   ============================================================= */
