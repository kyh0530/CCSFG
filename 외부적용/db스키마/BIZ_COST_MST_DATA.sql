-- ============================================================
-- 매장 손익 시뮬레이터 DDL (통합 테이블)
-- PK: h_id + s_id + biz_cd
-- 표준 마스터: h_id='ALL', s_id='ALL'
-- 본사 설정:   h_id='실제값', s_id='실제값'
-- ============================================================

IF NOT EXISTS (SELECT 1 FROM sys.objects WHERE object_id = OBJECT_ID(N'BIZ_COST_MST') AND type = 'U')
BEGIN
    CREATE TABLE BIZ_COST_MST (
        h_id            VARCHAR(10)     NOT NULL,
        s_id            VARCHAR(10)     NOT NULL,
        biz_cd          VARCHAR(20)     NOT NULL,
        biz_nm          NVARCHAR(50)    NOT NULL,
        profit_rate     DECIMAL(5,1)    NOT NULL,
        material_rate   DECIMAL(5,1)    NOT NULL,
        labor_rate      DECIMAL(5,1)    NOT NULL,
        rent_rate       DECIMAL(5,1)    NOT NULL,
        utility_rate    DECIMAL(5,1)    NOT NULL,
        tax_rate        DECIMAL(5,1)    NOT NULL,
        etc_rate        DECIMAL(5,1)    NOT NULL,
        royalty_rate    DECIMAL(5,1)    NOT NULL DEFAULT 0,
        avg_monthly_sales     BIGINT          NOT NULL DEFAULT 0,
        avg_bill_amt          INT             NOT NULL DEFAULT 0,
        avg_bill_cnt          INT             NOT NULL DEFAULT 0,
        source_nm       NVARCHAR(100)   NULL,
        source_year     VARCHAR(4)      NULL,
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

-- ============================================================
-- 표준 마스터 데이터 (h_id='ALL', s_id='ALL')
-- 출처: 농림축산식품부 「2024 외식업체 경영실태조사」 원시자료
--       (한국농촌경제연구원, 2023년 기준, 2,402개 업체 가중평균)
-- 인건비 = 고용인건비 + 가족종사자인건비 + 대표자인건비
-- 수도광열비는 원시자료에 별도 항목 없음 (기타비용에 포함)
-- 카페/음료 객단가: 오픈서베이 카페트렌드리포트 2024 (7,300원) 기준 보정
-- 피자·분식·베이커리·주점 객단가: KOSIS 국가통계포털 (경영실태조사 공표치) 기준 보정
--   원시자료 자체분류 vs KOSIS 표준산업분류 간 카테고리 차이로 객단가 괴리 발생
-- ============================================================
DELETE FROM BIZ_COST_MST WHERE h_id = 'ALL' AND s_id = 'ALL';

INSERT INTO BIZ_COST_MST
    (h_id, s_id, biz_cd, biz_nm, profit_rate,
     material_rate, labor_rate, rent_rate, utility_rate, tax_rate, etc_rate, royalty_rate,
     avg_monthly_sales, avg_bill_amt, avg_bill_cnt,
     source_nm, source_year, sort_no)
VALUES
    --                                             이익률  식재료  인건비 임차료 광열  세금  기타 로열티  월매출       객단가   빌수
    ('ALL','ALL','FOOD_ALL', N'외식업 전체',  8.7, 41.5, 29.3,  8.2, 0, 5.3, 6.9, 0, 22517587, 15101, 1491, N'농림축산식품부 외식업체 경영실태조사 원시자료 (한국농촌경제연구원)', '2024', 1),
    ('ALL','ALL','KOREAN',   N'한식',         9.4, 42.5, 28.6,  7.8, 0, 5.0, 6.7, 0, 23560455, 16175, 1456, N'농림축산식품부 외식업체 경영실태조사 원시자료 (한국농촌경제연구원)', '2024', 2),
    ('ALL','ALL','JAPANESE', N'일식',        10.2, 39.6, 29.7,  8.9, 0, 5.2, 6.4, 0, 25064826, 21745, 1152, N'농림축산식품부 외식업체 경영실태조사 원시자료 (한국농촌경제연구원)', '2024', 3),
    ('ALL','ALL','CHINESE',  N'중식',         8.6, 43.6, 29.8,  7.1, 0, 4.9, 5.9, 0, 25286211, 10890, 2321, N'농림축산식품부 외식업체 경영실태조사 원시자료 (한국농촌경제연구원)', '2024', 4),
    ('ALL','ALL','WESTERN',  N'양식',         4.9, 39.9, 30.8, 10.1, 0, 6.4, 8.0, 0, 23787279, 17815, 1335, N'농림축산식품부 외식업체 경영실태조사 원시자료 (한국농촌경제연구원)', '2024', 5),
    ('ALL','ALL','CHICKEN',  N'치킨',         6.0, 39.9, 30.2,  8.8, 0, 7.0, 8.1, 0, 23890819, 18057, 1323, N'농림축산식품부 외식업체 경영실태조사 원시자료 (한국농촌경제연구원)', '2024', 6),
    ('ALL','ALL','PIZZA',    N'피자',         7.3, 41.5, 29.6,  8.3, 0, 5.1, 8.1, 0, 15530109, 12577, 1235, N'경영실태조사 원시자료, 객단가: KOSIS 국가통계포털', '2024', 7),
    ('ALL','ALL','BUNSIK',   N'분식',         8.9, 40.0, 28.5, 10.5, 0, 5.3, 6.8, 0, 25510189,  6641, 3841, N'경영실태조사 원시자료, 객단가: KOSIS 국가통계포털', '2024', 8),
    ('ALL','ALL','BAKERY',   N'베이커리',     9.1, 40.2, 27.2,  8.2, 0, 5.7, 9.5, 0, 17393216,  8588, 2025, N'경영실태조사 원시자료, 객단가: KOSIS 국가통계포털', '2024', 9),
    ('ALL','ALL','CAFE',     N'카페/음료',   12.5, 30.5, 30.3, 12.3, 0, 6.0, 8.3, 0, 16286160,  7300, 2231, N'농림축산식품부 외식업체 경영실태조사 원시자료 (한국농촌경제연구원), 객단가: 오픈서베이 카페트렌드리포트 2024', '2024', 10),
    ('ALL','ALL','PUB',      N'주점',         2.6, 34.6, 34.4, 12.5, 0, 8.0, 8.0, 0, 11980980, 24852,  482, N'경영실태조사 원시자료, 객단가: KOSIS 국가통계포털', '2024', 11),
    ('ALL','ALL','FASTFOOD', N'패스트푸드',   9.3, 37.8, 33.5,  8.4, 0, 5.3, 5.7, 0, 21691654,  8760, 2476, N'농림축산식품부 외식업체 경영실태조사 원시자료 (한국농촌경제연구원)', '2024', 12);
GO
