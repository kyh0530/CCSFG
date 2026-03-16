-- ============================================================
-- BIZ_COST_MST DDL (통합)
-- 매장 손익 시뮬레이터 + 동종업계 매출비교 분석
-- PK: h_id + s_id + biz_cd
-- 표준 마스터: h_id='ALL', s_id='ALL'
-- 본사 설정:   h_id='실제값', s_id='실제값'
-- ============================================================

-- 1) 테이블 생성 (신규 환경)
IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'BIZ_COST_MST') AND type = 'U')
BEGIN
    CREATE TABLE BIZ_COST_MST (
        h_id            VARCHAR(10)     NOT NULL,   -- 'ALL'=표준마스터, 실제값=본사설정
        s_id            VARCHAR(10)     NOT NULL,   -- 'ALL'=표준마스터, 실제값=브랜드설정
        biz_cd          VARCHAR(20)     NOT NULL,   -- 업종코드 (chicken, korean, cafe 등)
        biz_nm          NVARCHAR(50)    NOT NULL,   -- 업종명
        profit_rate     DECIMAL(5,1)    NOT NULL,   -- 평균 영업이익률 (%)
        material_rate   DECIMAL(5,1)    NOT NULL,   -- 원재료비 비율 (%)
        labor_rate      DECIMAL(5,1)    NOT NULL,   -- 인건비 비율 (%)
        rent_rate       DECIMAL(5,1)    NOT NULL,   -- 임차료 비율 (%)
        utility_rate    DECIMAL(5,1)    NOT NULL,   -- 수도광열비 비율 (%)
        tax_rate        DECIMAL(5,1)    NOT NULL,   -- 세금/공과금 비율 (%)
        etc_rate        DECIMAL(5,1)    NOT NULL,   -- 기타판관비 비율 (%)
        royalty_rate    DECIMAL(5,1)    NOT NULL DEFAULT 0,  -- 로열티 비율 (%)
        avg_monthly_sales DECIMAL(18,0) NULL,       -- 업종별 월평균 매출액
        avg_bill_amt    DECIMAL(18,0)   NULL,       -- 업종별 평균 빌단가
        avg_bill_cnt    INT             NULL,       -- 업종별 월평균 영수증 건수
        source_nm       NVARCHAR(100)   NULL,       -- 출처
        source_year     VARCHAR(4)      NULL,       -- 발표 년도
        sort_no         INT             NOT NULL DEFAULT 0,
        use_yn          CHAR(1)         NOT NULL DEFAULT 'Y',
        ins_id          VARCHAR(20)     NULL,
        ins_dt          DATETIME        NOT NULL DEFAULT GETDATE(),
        upd_id          VARCHAR(20)     NULL,
        upd_dt          DATETIME        NULL,
        CONSTRAINT PK_BIZ_COST_MST PRIMARY KEY (h_id, s_id, biz_cd)
    );
END;
GO

-- 2) 컬럼 추가 (기존 테이블에 매출 컬럼이 없는 경우)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('BIZ_COST_MST') AND name = 'avg_monthly_sales')
    ALTER TABLE BIZ_COST_MST ADD avg_monthly_sales DECIMAL(18,0) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('BIZ_COST_MST') AND name = 'avg_bill_amt')
    ALTER TABLE BIZ_COST_MST ADD avg_bill_amt DECIMAL(18,0) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('BIZ_COST_MST') AND name = 'avg_bill_cnt')
    ALTER TABLE BIZ_COST_MST ADD avg_bill_cnt INT NULL;
GO
