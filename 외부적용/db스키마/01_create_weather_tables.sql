-- ============================================================
-- 날씨 기반 매출분석 - DB 테이블 생성 스크립트
-- 4개 서버 모두에서 실행
-- ============================================================

-- ──────────────────────────────────────────────────────
-- 1. SYS_WEATHER_STATION (관측소 마스터)
-- ──────────────────────────────────────────────────────
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'SYS_WEATHER_STATION')
BEGIN
    CREATE TABLE SYS_WEATHER_STATION (
        stn_id      VARCHAR(10)    NOT NULL,   -- 관측소 지점번호
        stn_nm      NVARCHAR(50)   NOT NULL,   -- 관측소명
        region_nm   NVARCHAR(50)   NULL,        -- 지역명
        lat         DECIMAL(10,6)  NULL,        -- 위도
        lon         DECIMAL(10,6)  NULL,        -- 경도
        use_yn      CHAR(1)        DEFAULT 'Y',
        reg_dt      DATETIME       DEFAULT GETDATE(),
        CONSTRAINT PK_SYS_WEATHER_STATION PRIMARY KEY (stn_id)
    );
    PRINT 'SYS_WEATHER_STATION 테이블 생성 완료';
END
ELSE
    PRINT 'SYS_WEATHER_STATION 테이블 이미 존재';
GO

-- ──────────────────────────────────────────────────────
-- 2. 관측소 기초 데이터 (주요 6곳)
-- ──────────────────────────────────────────────────────
MERGE SYS_WEATHER_STATION AS t
USING (VALUES
    ('108', N'서울',   N'서울특별시',   37.5714,  126.9658),
    ('112', N'인천',   N'인천광역시',   37.4775,  126.6249),
    ('133', N'대전',   N'대전광역시',   36.3690,  127.3743),
    ('143', N'대구',   N'대구광역시',   35.8850,  128.6189),
    ('156', N'광주',   N'광주광역시',   35.1728,  126.8915),
    ('159', N'부산',   N'부산광역시',   35.1046,  129.0319)
) AS s (stn_id, stn_nm, region_nm, lat, lon)
ON t.stn_id = s.stn_id
WHEN NOT MATCHED THEN
    INSERT (stn_id, stn_nm, region_nm, lat, lon)
    VALUES (s.stn_id, s.stn_nm, s.region_nm, s.lat, s.lon)
WHEN MATCHED THEN
    UPDATE SET stn_nm = s.stn_nm, region_nm = s.region_nm,
               lat = s.lat, lon = s.lon;
PRINT '관측소 기초 데이터 6건 MERGE 완료';
GO

-- ──────────────────────────────────────────────────────
-- 3. SYS_WEATHER_DAILY (일별 날씨 데이터)
-- ──────────────────────────────────────────────────────
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'SYS_WEATHER_DAILY')
BEGIN
    CREATE TABLE SYS_WEATHER_DAILY (
        obs_dt      VARCHAR(10)    NOT NULL,   -- 관측일 (yyyy-MM-dd)
        stn_id      VARCHAR(10)    NOT NULL,   -- 관측소 지점번호
        avg_ta      DECIMAL(5,1)   NULL,       -- 평균기온 (℃)
        max_ta      DECIMAL(5,1)   NULL,       -- 최고기온 (℃)
        min_ta      DECIMAL(5,1)   NULL,       -- 최저기온 (℃)
        sum_rn      DECIMAL(7,1)   NULL,       -- 일강수량 (mm)
        avg_rhm     DECIMAL(5,1)   NULL,       -- 평균상대습도 (%)
        avg_ws      DECIMAL(5,1)   NULL,       -- 평균풍속 (m/s)
        sum_ss_hr   DECIMAL(5,1)   NULL,       -- 합계일조시간 (hr)
        iscs        NVARCHAR(100)  NULL,       -- 일기현상 (원본)
        weather_cd  VARCHAR(10)    NULL,       -- 날씨분류 (SUNNY/CLOUDY/RAIN/SNOW/HEAVY_RAIN)
        reg_dt      DATETIME       DEFAULT GETDATE(),
        CONSTRAINT PK_SYS_WEATHER_DAILY PRIMARY KEY (obs_dt, stn_id)
    );

    -- 기간 조회 최적화 인덱스
    CREATE INDEX IX_WEATHER_DAILY_STN_DT
        ON SYS_WEATHER_DAILY (stn_id, obs_dt);

    PRINT 'SYS_WEATHER_DAILY 테이블 + 인덱스 생성 완료';
END
ELSE
    PRINT 'SYS_WEATHER_DAILY 테이블 이미 존재';
GO

-- ──────────────────────────────────────────────────────
-- 4. 매장 테이블에 stn_id 컬럼 추가
--    ★ 매장 테이블명을 확인 후 아래 주석을 풀고 실행
-- ──────────────────────────────────────────────────────
/*
-- TODO: 실제 매장 테이블명으로 변경 후 실행
ALTER TABLE 매장테이블명 ADD stn_id VARCHAR(10) NULL;

-- 매장 지역에 맞게 관측소 매핑 UPDATE
-- 예시: 서울 지역 매장
UPDATE 매장테이블명 SET stn_id = '108' WHERE 지역컬럼 LIKE '%서울%';
UPDATE 매장테이블명 SET stn_id = '112' WHERE 지역컬럼 LIKE '%인천%';
UPDATE 매장테이블명 SET stn_id = '133' WHERE 지역컬럼 LIKE '%대전%';
UPDATE 매장테이블명 SET stn_id = '143' WHERE 지역컬럼 LIKE '%대구%';
UPDATE 매장테이블명 SET stn_id = '156' WHERE 지역컬럼 LIKE '%광주%';
UPDATE 매장테이블명 SET stn_id = '159' WHERE 지역컬럼 LIKE '%부산%';
*/

-- ──────────────────────────────────────────────────────
-- 5. 확인 쿼리
-- ──────────────────────────────────────────────────────
SELECT '관측소' AS 구분, COUNT(*) AS 건수 FROM SYS_WEATHER_STATION
UNION ALL
SELECT '날씨데이터', COUNT(*) FROM SYS_WEATHER_DAILY;
GO
