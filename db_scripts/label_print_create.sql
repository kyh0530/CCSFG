/* =============================================================
   라벨 인쇄 기능 – DB 테이블 생성 스크립트
   =============================================================
   - LABEL_TEMPLATE       : 라벨 템플릿 마스터
   - LABEL_TEMPLATE_SHOP  : 단독(shared_yn='N') 템플릿의 매장 분배

   노출 규칙:
     shared_yn='Y' → 전체 공용. 모든 브랜드/매장이 바로 노출
     shared_yn='N' → 단독.     LABEL_TEMPLATE_SHOP에 등록된 매장만 노출
                               (shop_id='ALL'이면 (h_id,s_id) 전체 매장)

   프로젝트 컨벤션:
     live_yn = 'Y' 사용 여부 (다른 마스터 테이블과 컬럼명 통일)
     memo    = 관리자 메모 (필요 시 입력)

   실행 위치 : 운영/개발 대상 DB
   주의      : 운영DB는 본인이 직접 실행. Claude Code는 파일만 작성.
   ============================================================= */

/* ── 1. 라벨 템플릿 마스터 ─────────────────────────────── */
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'LABEL_TEMPLATE')
BEGIN
    CREATE TABLE LABEL_TEMPLATE (
        template_id       INT IDENTITY(1,1) PRIMARY KEY,
        template_name     NVARCHAR(100) NOT NULL,
        category          NVARCHAR(30)  NOT NULL,    -- 가격표/유통기한/원산지/멤버/행사/기타
        component_name    NVARCHAR(50)  NOT NULL,    -- React 컴포넌트 키 (ex. PriceTagSimple)
        width_mm          DECIMAL(5,1)  NOT NULL,
        height_mm         DECIMAL(5,1)  NOT NULL,
        preview_image     NVARCHAR(500) NULL,
        required_fields   NVARCHAR(2000) NULL,       -- JSON 배열. 문자열 or 객체 허용
        optional_fields   NVARCHAR(2000) NULL,       -- JSON 배열. 문자열 or 객체 허용
        /*  필드 배열 스키마 (A안: 스키마만 확장, PriceTagSimple은 미사용)
            - 문자열 형태 : "gd_nm"                              (필드명만)
            - 객체 형태   : { "field": "gd_nm",                  (필드명)
                              "x": 2, "y": 4, "w": 36, "h": 5,   (mm 좌표/크기)
                              "size": 9,                         (pt 폰트)
                              "bold": true, "align": "center",   (스타일)
                              "render": "text|barcode|qr|image", (표시 방식)
                              "format": "text|money|date",       (포맷)
                              "prefix": "원산지: ",              (앞 고정 텍스트)
                              "suffix": "" }                     (뒤 고정 텍스트)
            → 향후 DynamicLayout 컴포넌트 도입 시 이 메타데이터로 렌더  */
        tags              NVARCHAR(200) NULL,        -- 쉼표 구분
        shared_yn         CHAR(1)       NOT NULL DEFAULT 'Y',  -- Y=전체 공용, N=단독(분배 필요)
        memo              NVARCHAR(500) NULL,        -- 관리자 메모 (선택)
        live_yn           CHAR(1)       NOT NULL DEFAULT 'Y',
        sort_no           INT           NOT NULL DEFAULT 0,
        cret_usrid        NVARCHAR(50)  NULL,
        cret_dt           DATETIME      DEFAULT GETDATE(),
        mod_usrid         NVARCHAR(50)  NULL,
        mod_dt            DATETIME      NULL
    );

    -- 공용 템플릿 조회용 (live_yn, shared_yn 기준)
    CREATE INDEX IX_LABEL_TEMPLATE_LIVE
        ON LABEL_TEMPLATE (live_yn, shared_yn, sort_no);
END
GO

/* ── 2. 단독 템플릿 매장 분배 ─────────────────────────────── */
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'LABEL_TEMPLATE_SHOP')
BEGIN
    CREATE TABLE LABEL_TEMPLATE_SHOP (
        template_id  INT           NOT NULL,
        h_id         NVARCHAR(20)  NOT NULL,
        s_id         NVARCHAR(20)  NOT NULL,
        shop_id      NVARCHAR(20)  NOT NULL,   -- 'ALL' = (h_id,s_id) 전체 매장 공통
        live_yn      CHAR(1)       NOT NULL DEFAULT 'Y',
        sort_no      INT           NOT NULL DEFAULT 0,
        memo         NVARCHAR(500) NULL,       -- 분배 메모 (선택)
        cret_usrid   NVARCHAR(50)  NULL,
        cret_dt      DATETIME      DEFAULT GETDATE(),
        CONSTRAINT PK_LABEL_TEMPLATE_SHOP
            PRIMARY KEY (template_id, h_id, s_id, shop_id)
    );

    CREATE INDEX IX_LABEL_TEMPLATE_SHOP_SCOPE
        ON LABEL_TEMPLATE_SHOP (h_id, s_id, shop_id, live_yn);
END
GO

/* ── 3. 초기 데이터 : 가격표 심플 (40x30mm, 전체 공용) ──── */
IF NOT EXISTS (
    SELECT 1 FROM LABEL_TEMPLATE
     WHERE component_name = 'PriceTagSimple' AND width_mm = 40.0 AND height_mm = 30.0
)
BEGIN
    INSERT INTO LABEL_TEMPLATE
      (template_name, category, component_name, width_mm, height_mm,
       required_fields, optional_fields, tags, memo,
       shared_yn, live_yn, sort_no, cret_usrid, cret_dt)
    VALUES
      (N'가격표 심플 (40×30)', N'가격표', 'PriceTagSimple', 40.0, 30.0,
       -- required_fields : 객체 배열 스키마 예시 (현재는 PriceTagSimple 내부 하드코딩, 참조만)
       '[{"field":"gd_nm","x":2,"y":4,"w":36,"h":5,"size":9,"bold":true,"align":"center"},
         {"field":"gd_barcode","x":5,"y":10,"w":30,"h":8,"render":"barcode"},
         {"field":"gd_uc","x":2,"y":19,"w":36,"h":6,"size":13,"bold":true,"align":"center","format":"money"}]',
       -- optional_fields : 객체 배열 스키마 예시
       '[{"field":"gd_origin_nm","x":2,"y":26,"size":6,"prefix":"원산지: "},
         {"field":"shop_nm","x":22,"y":1,"w":16,"h":3,"size":6,"align":"right"},
         {"field":"mfr_date","x":2,"y":27,"size":6,"format":"date","prefix":"제조 "},
         {"field":"exp_date","x":22,"y":27,"size":6,"format":"date","prefix":"유통 "}]',
       N'심플,기본',
       N'초기 기본 템플릿',
       'Y', 'Y', 10, 'SYS', GETDATE());
END
GO

/* ── 3-2. 초기 데이터 : 가격표 와이드 (50x30mm, 전체 공용) ──── */
IF NOT EXISTS (
    SELECT 1 FROM LABEL_TEMPLATE
     WHERE component_name = 'PriceTagSimple' AND width_mm = 50.0 AND height_mm = 30.0
)
BEGIN
    INSERT INTO LABEL_TEMPLATE
      (template_name, category, component_name, width_mm, height_mm,
       required_fields, optional_fields, tags, memo,
       shared_yn, live_yn, sort_no, cret_usrid, cret_dt)
    VALUES
      (N'가격표 와이드 (50×30)', N'가격표', 'PriceTagSimple', 50.0, 30.0,
       -- required_fields : 50mm 폭 기준 좌표 예시
       '[{"field":"gd_nm","x":2,"y":4,"w":46,"h":5,"size":10,"bold":true,"align":"center"},
         {"field":"gd_barcode","x":7,"y":10,"w":36,"h":8,"render":"barcode"},
         {"field":"gd_uc","x":2,"y":19,"w":46,"h":6,"size":14,"bold":true,"align":"center","format":"money"}]',
       -- optional_fields : 50mm 폭 기준
       '[{"field":"gd_origin_nm","x":2,"y":26,"size":6,"prefix":"원산지: "},
         {"field":"shop_nm","x":30,"y":1,"w":18,"h":3,"size":6,"align":"right"},
         {"field":"mfr_date","x":2,"y":27,"size":6,"format":"date","prefix":"제조 "},
         {"field":"exp_date","x":28,"y":27,"size":6,"format":"date","prefix":"유통 "}]',
       N'와이드,기본',
       N'50×30mm 가격표 템플릿',
       'Y', 'Y', 20, 'SYS', GETDATE());
END
GO
