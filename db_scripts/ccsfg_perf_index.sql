/* ============================================================================
   [CCSFG 2026-10-22] 조회 성능 — 인덱스 추가 (사용자 직접 실행, 재실행 안전)
   근거: docs/perf-audit.md (docs/tools/perfaudit.py — 실행 계획 전수 조사)

   실행: SSMS → 센터 DB(CUBECENTER, 지금은 CC1) 새 쿼리 창 → 이 파일 전체 실행 (F5)
   시간: 인덱스마다 수 분 걸릴 수 있음. ONLINE = ON 이라 만드는 동안에도 조회·저장은 막히지 않는다
         (SQL Server 2008 Enterprise 기능 — Standard 면 'ONLINE = ON' 을 지우고 영업 시간 밖에 실행)
   정상 결과: 'IX_… 만들었습니다' 또는 'IX_… 이미 있음' 메시지만 나오고 오류 없음
   되돌리기: DROP INDEX IX_CUSTOMER_SHOP ON dbo.CUSTOMER  (각 인덱스 이름·테이블로)
   ============================================================================ */

SET NOCOUNT ON;

/* 1) 고객 — 브랜드·매장으로 고르는 고객 화면(가입 고객 분석·고객 관리·선/미수·포인트·CRM 등)
      지금 인덱스는 (본사, 고객번호)·(본사, 사용여부, 전화) 뿐이라 본사의 고객을 다 훑는다 */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.CUSTOMER') AND name = 'IX_CUSTOMER_SHOP')
BEGIN
    CREATE NONCLUSTERED INDEX IX_CUSTOMER_SHOP ON dbo.CUSTOMER (H_ID, S_ID, SHOP_ID)
        WITH (ONLINE = ON, SORT_IN_TEMPDB = ON);
    PRINT 'IX_CUSTOMER_SHOP 만들었습니다';
END
ELSE PRINT 'IX_CUSTOMER_SHOP 이미 있음';

/* 2) 고객 — 가입일 기간으로 고르는 화면(가입 고객 분석·매장별 가입 현황) */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.CUSTOMER') AND name = 'IX_CUSTOMER_FM_DT')
BEGIN
    CREATE NONCLUSTERED INDEX IX_CUSTOMER_FM_DT ON dbo.CUSTOMER (H_ID, CS_BSN_FM_DT)
        WITH (ONLINE = ON, SORT_IN_TEMPDB = ON);
    PRINT 'IX_CUSTOMER_FM_DT 만들었습니다';
END
ELSE PRINT 'IX_CUSTOMER_FM_DT 이미 있음';

/* 3) 봉사료 지급 — 기본 키(AUTO_PK)만 있어 조회 때 전체를 훑는다 (docs/ccsfg-dev-backlog.md 공통 과제) */
IF OBJECT_ID('dbo.STT_SVC_CRG') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.STT_SVC_CRG') AND name = 'IX_STT_SVC_CRG_SHOP_MM')
BEGIN
    CREATE NONCLUSTERED INDEX IX_STT_SVC_CRG_SHOP_MM ON dbo.STT_SVC_CRG (H_ID, S_ID, SHOP_ID, SSC_MM)
        WITH (ONLINE = ON, SORT_IN_TEMPDB = ON);
    PRINT 'IX_STT_SVC_CRG_SHOP_MM 만들었습니다';
END
ELSE PRINT 'IX_STT_SVC_CRG_SHOP_MM 이미 있음(또는 테이블 없음)';

/* 4) 직원 — 사번(IF_ID)으로 직원 이름을 찾는 하위 쿼리(할인 분석 직원할인·할인 주문, 근태·인건비 등)
      기본 키가 (본사, 브랜드, 매장, 직원ID) 라 사번으로는 그 본사 직원을 줄마다 다 훑는다 */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.SUSER') AND name = 'IX_SUSER_IF_ID')
BEGIN
    CREATE NONCLUSTERED INDEX IX_SUSER_IF_ID ON dbo.SUSER (H_ID, IF_ID) INCLUDE (SUSER_NM)
        WITH (ONLINE = ON, SORT_IN_TEMPDB = ON);
    PRINT 'IX_SUSER_IF_ID 만들었습니다';
END
ELSE PRINT 'IX_SUSER_IF_ID 이미 있음';

/* 5) [2026-10-22 추가] 통장 거래 — 통장거래 현황(통장 거래 내역·계좌별 잔액 내역)
      기본 키가 (본사, 사업자, 번호) 라 계좌·날짜로 찾지 못하고 본사의 통장 거래를 다 훑는다 */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.BANK_ENTRY') AND name = 'IX_BANK_ENTRY_ANUM_DT')
BEGIN
    CREATE NONCLUSTERED INDEX IX_BANK_ENTRY_ANUM_DT ON dbo.BANK_ENTRY (H_ID, BE_ANUM, BE_DT)
        INCLUDE (BIZ_ID, BE_NO, BE_BLC_AMT, BE_IN_AMT, BE_OUT_AMT, LIVE_YN, S_ID, SHOP_ID)
        WITH (ONLINE = ON, SORT_IN_TEMPDB = ON);
    PRINT 'IX_BANK_ENTRY_ANUM_DT 만들었습니다';
END
ELSE PRINT 'IX_BANK_ENTRY_ANUM_DT 이미 있음';

/* 6) [2026-10-26 추가] 고객 선/미수 — 고객 한 명의 선수·미수 거래(고객 선/미수 현황 [내역보기]·고객 찾기 화면)
      기본 키가 (본사, 브랜드, 매장, 일자, 번호) 라 고객번호로 찾지 못하고 본사의 선/미수 거래를 다 훑는다 */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.BSN_CS_TICK') AND name = 'IX_BSN_CS_TICK_CS')
BEGIN
    CREATE NONCLUSTERED INDEX IX_BSN_CS_TICK_CS ON dbo.BSN_CS_TICK (H_ID, CS_ID, BSN_DT)
        WITH (ONLINE = ON, SORT_IN_TEMPDB = ON);
    PRINT 'IX_BSN_CS_TICK_CS 만들었습니다';
END
ELSE PRINT 'IX_BSN_CS_TICK_CS 이미 있음';

/* 7) [2026-10-26 추가] 급여 — 매장별 실적분석(인건비)이 사번·월로 급여를 찾는다
      기본 키가 (본사, 브랜드, 매장, 월, 사번, 번호) 인데 PB 원본 SQL 이 본사·사번·월로만 찾아 본사 급여를 다 훑는다 */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.SUSER_SALARY') AND name = 'IX_SUSER_SALARY_DT')
BEGIN
    CREATE NONCLUSTERED INDEX IX_SUSER_SALARY_DT ON dbo.SUSER_SALARY (H_ID, SUS_DT, SUS_NO, SUSER_ID)
        INCLUDE (SUS_STT_AMT)
        WITH (ONLINE = ON, SORT_IN_TEMPDB = ON);
    PRINT 'IX_SUSER_SALARY_DT 만들었습니다';
END
ELSE PRINT 'IX_SUSER_SALARY_DT 이미 있음';

/* 확인 (읽기만) */
SELECT t.name AS 테이블, i.name AS 인덱스, i.type_desc
  FROM sys.indexes i JOIN sys.tables t ON t.object_id = i.object_id
 WHERE i.name IN ('IX_CUSTOMER_SHOP', 'IX_CUSTOMER_FM_DT', 'IX_STT_SVC_CRG_SHOP_MM', 'IX_SUSER_IF_ID', 'IX_BANK_ENTRY_ANUM_DT',
                  'IX_BSN_CS_TICK_CS', 'IX_SUSER_SALARY_DT');
