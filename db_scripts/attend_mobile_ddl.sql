-- ============================================================
-- 모바일 출퇴근(지오펜싱) 기능 - 스키마 확장
-- 작성일: 2026-05-28
-- 적용: 사용자가 직접 운영 DB에 1회 실행 (Claude는 실행하지 않음)
-- ============================================================

-- ============================================================
-- 1. SHOP 테이블 - 매장 위경도 + 출퇴근 허용 반경
-- ============================================================
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('shop') AND name = 'shop_lat')
    ALTER TABLE shop ADD shop_lat DECIMAL(10,7) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('shop') AND name = 'shop_lng')
    ALTER TABLE shop ADD shop_lng DECIMAL(10,7) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('shop') AND name = 'shop_geo_radius')
    ALTER TABLE shop ADD shop_geo_radius INT NULL DEFAULT 100;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('shop') AND name = 'shop_attend_use_yn')
    ALTER TABLE shop ADD shop_attend_use_yn CHAR(1) NULL DEFAULT 'N';
GO


-- ============================================================
-- 2. SUSER_WORK 테이블 - 출근 위치/디바이스 컬럼
-- ============================================================
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_FM_LAT')
    ALTER TABLE SUSER_WORK ADD SUW_FM_LAT DECIMAL(10,7) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_FM_LNG')
    ALTER TABLE SUSER_WORK ADD SUW_FM_LNG DECIMAL(10,7) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_FM_ACC')
    ALTER TABLE SUSER_WORK ADD SUW_FM_ACC INT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_FM_DIST')
    ALTER TABLE SUSER_WORK ADD SUW_FM_DIST INT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_FM_DEV')
    ALTER TABLE SUSER_WORK ADD SUW_FM_DEV NVARCHAR(500) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_FM_IP')
    ALTER TABLE SUSER_WORK ADD SUW_FM_IP VARCHAR(45) NULL;
GO


-- ============================================================
-- 3. SUSER_WORK 테이블 - 퇴근 위치/디바이스 컬럼
-- ============================================================
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_TO_LAT')
    ALTER TABLE SUSER_WORK ADD SUW_TO_LAT DECIMAL(10,7) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_TO_LNG')
    ALTER TABLE SUSER_WORK ADD SUW_TO_LNG DECIMAL(10,7) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_TO_ACC')
    ALTER TABLE SUSER_WORK ADD SUW_TO_ACC INT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_TO_DIST')
    ALTER TABLE SUSER_WORK ADD SUW_TO_DIST INT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_TO_DEV')
    ALTER TABLE SUSER_WORK ADD SUW_TO_DEV NVARCHAR(500) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_TO_IP')
    ALTER TABLE SUSER_WORK ADD SUW_TO_IP VARCHAR(45) NULL;
GO


-- ============================================================
-- 4. SUSER_WORK 인덱스
--    ※ filtered index(WHERE 절 포함)는 SQL Server에서 INSERT/UPDATE 시
--      세션의 QUOTED_IDENTIFIER=ON 을 요구함.
--      파워빌더 등 레거시 클라이언트는 QUOTED_IDENTIFIER=OFF 로 연결되어
--      filtered index가 있으면 INSERT가 거부되므로 사용 불가.
--    → 기본 PK(H_ID, S_ID, SHOP_ID, SUSER_ID, SUW_DT, SUW_NO)로 충분히 빠르므로
--      추가 인덱스 생성하지 않음.
--
--    ★ 만약 이전 버전을 이미 적용한 환경이면 아래 DROP 실행:
--      IF EXISTS (SELECT 1 FROM sys.indexes
--                  WHERE name = 'IX_SUSER_WORK_OPEN'
--                    AND object_id = OBJECT_ID('SUSER_WORK'))
--          DROP INDEX IX_SUSER_WORK_OPEN ON SUSER_WORK;
-- ============================================================
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SUSER_WORK_OPEN' AND object_id = OBJECT_ID('SUSER_WORK'))
    DROP INDEX IX_SUSER_WORK_OPEN ON SUSER_WORK;
GO


-- ============================================================
-- 5. 컬럼 주석 (MS_Description 확장 속성)
--    중복 적용 방지 위해 존재하면 UPDATE, 없으면 ADD
-- ============================================================

-- shop.shop_lat
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('shop')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('shop'), 'shop_lat', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'매장 위도 (WGS84, 예: 37.5665000). 모바일 출퇴근 지오펜싱 기준점.',
         'SCHEMA', 'dbo', 'TABLE', 'shop', 'COLUMN', 'shop_lat';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'매장 위도 (WGS84, 예: 37.5665000). 모바일 출퇴근 지오펜싱 기준점.',
         'SCHEMA', 'dbo', 'TABLE', 'shop', 'COLUMN', 'shop_lat';
GO

-- shop.shop_lng
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('shop')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('shop'), 'shop_lng', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'매장 경도 (WGS84, 예: 126.9780000). 모바일 출퇴근 지오펜싱 기준점.',
         'SCHEMA', 'dbo', 'TABLE', 'shop', 'COLUMN', 'shop_lng';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'매장 경도 (WGS84, 예: 126.9780000). 모바일 출퇴근 지오펜싱 기준점.',
         'SCHEMA', 'dbo', 'TABLE', 'shop', 'COLUMN', 'shop_lng';
GO

-- shop.shop_geo_radius
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('shop')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('shop'), 'shop_geo_radius', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'출퇴근 허용 반경(m). 매장 좌표 중심 이 반경 안에서만 출퇴근 가능. 기본 100m, 매장별 조정 가능.',
         'SCHEMA', 'dbo', 'TABLE', 'shop', 'COLUMN', 'shop_geo_radius';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'출퇴근 허용 반경(m). 매장 좌표 중심 이 반경 안에서만 출퇴근 가능. 기본 100m, 매장별 조정 가능.',
         'SCHEMA', 'dbo', 'TABLE', 'shop', 'COLUMN', 'shop_geo_radius';
GO

-- shop.shop_attend_use_yn
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('shop')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('shop'), 'shop_attend_use_yn', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'모바일 출퇴근 사용 여부 (Y/N). N(기본)이면 로그인 화면에 출퇴근 진입 링크 자체가 노출되지 않음. 본 옵션 Y + shop_lat/lng 등록 필수.',
         'SCHEMA', 'dbo', 'TABLE', 'shop', 'COLUMN', 'shop_attend_use_yn';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'모바일 출퇴근 사용 여부 (Y/N). N(기본)이면 로그인 화면에 출퇴근 진입 링크 자체가 노출되지 않음. 본 옵션 Y + shop_lat/lng 등록 필수.',
         'SCHEMA', 'dbo', 'TABLE', 'shop', 'COLUMN', 'shop_attend_use_yn';
GO

-- SUSER_WORK.SUW_FM_LAT
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_FM_LAT', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'출근 시점 직원 위치 위도 (GPS).',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_LAT';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'출근 시점 직원 위치 위도 (GPS).',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_LAT';
GO

-- SUSER_WORK.SUW_FM_LNG
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_FM_LNG', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'출근 시점 직원 위치 경도 (GPS).',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_LNG';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'출근 시점 직원 위치 경도 (GPS).',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_LNG';
GO

-- SUSER_WORK.SUW_FM_ACC
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_FM_ACC', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'출근 시점 GPS 정확도(m). 값이 클수록 부정확 (실내·약전계).',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_ACC';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'출근 시점 GPS 정확도(m). 값이 클수록 부정확 (실내·약전계).',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_ACC';
GO

-- SUSER_WORK.SUW_FM_DIST
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_FM_DIST', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'출근 시점 매장 좌표와의 거리(m). Haversine 계산값.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_DIST';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'출근 시점 매장 좌표와의 거리(m). Haversine 계산값.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_DIST';
GO

-- SUSER_WORK.SUW_FM_DEV
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_FM_DEV', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'출근 디바이스 정보. 형식: <fingerprint_hash>|<User-Agent>. 대리 출석 사후 색출용.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_DEV';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'출근 디바이스 정보. 형식: <fingerprint_hash>|<User-Agent>. 대리 출석 사후 색출용.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_DEV';
GO

-- SUSER_WORK.SUW_FM_IP
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_FM_IP', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'출근 IP 주소. nginx x-forwarded-for 우선, IPv6 대비 45자.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_IP';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'출근 IP 주소. nginx x-forwarded-for 우선, IPv6 대비 45자.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_IP';
GO

-- SUSER_WORK.SUW_TO_LAT
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_TO_LAT', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'퇴근 시점 직원 위치 위도 (GPS).',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_LAT';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'퇴근 시점 직원 위치 위도 (GPS).',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_LAT';
GO

-- SUSER_WORK.SUW_TO_LNG
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_TO_LNG', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'퇴근 시점 직원 위치 경도 (GPS).',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_LNG';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'퇴근 시점 직원 위치 경도 (GPS).',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_LNG';
GO

-- SUSER_WORK.SUW_TO_ACC
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_TO_ACC', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'퇴근 시점 GPS 정확도(m).',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_ACC';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'퇴근 시점 GPS 정확도(m).',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_ACC';
GO

-- SUSER_WORK.SUW_TO_DIST
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_TO_DIST', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'퇴근 시점 매장 좌표와의 거리(m). Haversine 계산값.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_DIST';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'퇴근 시점 매장 좌표와의 거리(m). Haversine 계산값.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_DIST';
GO

-- SUSER_WORK.SUW_TO_DEV
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_TO_DEV', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'퇴근 디바이스 정보. 형식: <fingerprint_hash>|<User-Agent>. 출근 디바이스와 다르면 의심 케이스.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_DEV';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'퇴근 디바이스 정보. 형식: <fingerprint_hash>|<User-Agent>. 출근 디바이스와 다르면 의심 케이스.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_DEV';
GO

-- SUSER_WORK.SUW_TO_IP
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_TO_IP', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'퇴근 IP 주소.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_IP';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'퇴근 IP 주소.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_IP';
GO


-- ============================================================
-- 검증 쿼리 (적용 후 확인용 - SELECT만)
-- ============================================================
-- 컬럼 타입 확인
-- SELECT name, system_type_name = TYPE_NAME(user_type_id), max_length
--   FROM sys.columns WHERE object_id = OBJECT_ID('shop')
--    AND name IN ('shop_lat', 'shop_lng', 'shop_geo_radius');
--
-- SELECT name FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK')
--    AND (name LIKE 'SUW_FM_%' OR name LIKE 'SUW_TO_%');
--
-- 컬럼 주석(MS_Description) 확인
-- SELECT c.name AS column_name, CAST(ep.value AS NVARCHAR(MAX)) AS description
--   FROM sys.columns c
--   LEFT JOIN sys.extended_properties ep
--          ON ep.major_id = c.object_id
--         AND ep.minor_id = c.column_id
--         AND ep.name = 'MS_Description'
--  WHERE c.object_id = OBJECT_ID('SUSER_WORK')
--    AND (c.name LIKE 'SUW_FM_%' OR c.name LIKE 'SUW_TO_%')
--  ORDER BY c.column_id;
