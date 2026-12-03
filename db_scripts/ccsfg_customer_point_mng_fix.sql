/* ============================================================================
   [CCSFG 2026-12-03] 고객 포인트 월 소멸 SP_CC_CUSTOMER_POINT_MANAGEMENT - 잠금 줄이기 + 본사별 잔액 반영
   (SQL Agent 작업 'CUSTOMER_POINT_MANAGEMENT', 매월 1일 04:00 - CC1·신규 서버 둘 다 같은 SP·작업)

   왜 고치나 (2026-12-03 조사, docs 없이 DMV·정의만 확인)
     1) 전체를 트랜잭션 하나로 묶고, 소멸 줄 INSERT…SELECT 와 고객 잔액 UPDATE…FROM 을 한 문장씩 실행
        → CUSTOMER_ENTRY·CUSTOMER 가 '표 전체 잠금'으로 확대된 채 최대 15분(908초). 그동안 포스 적립·사용이 기다림
        (CC1 서버 시작 뒤 누적: 두 표 표잠금 확대 각 5회 = 이 작업 실행 5회)
     2) 잔액을 줄이는 UPDATE CUSTOMER 가 본사 반복문 밖 → 소멸 본사가 둘(CC18005·SHINHWA)이면 마지막 본사만 잔액이 줄었다
     3) 다시 돌리면 같은 날 번호(CSE_NO)가 겹쳐 전체가 실패
   무엇이 바뀌나
     - 소멸 대상·포인트 계산 SELECT 는 원본 그대로 (잠금 없이 NOLOCK 으로 먼저 계산해 임시 표 #CS_PNT_MINUS 에 담음)
     - 고객 500명씩: 소멸 줄 INSERT + 잔액 UPDATE → 바로 COMMIT (한 묶음 잠금 약 1,500개 < 표 잠금 확대 기준 5,000, 묶음당 1초 안쪽)
     - 본사마다 잔액 반영 (2번 버그 고침) - ★ CC1 에 적용하면 CC18005 고객 잔액도 이달부터 실제로 줄기 시작한다
     - 그날 이미 소멸 줄이 있는 고객은 건너뛰고, 번호는 그날 있는 번호 뒤로 이어 붙임 → 중간에 멈춰도 다시 돌리면 남은 고객만 처리
     - 한 본사에서 오류가 나면 그 묶음만 되돌리고 기록(SP_CC_TRACKING_SP_INSERT) 후 다음 본사로 넘어감
       (원본은 오류 시 전 본사 전부 되돌림)
     - 멈췄다면(TRACKING_SP 에 '○명 처리 후 멈춤') 원인을 고친 뒤 **같은 날(1일) 안에만** 다시 실행 - 남은 고객만 처리된다.
       다른 날 실행하면 그날 기준으로 소멸이 계산되므로 절대 다른 날 손으로 실행하지 않는다
     - 2026-12-03 다시 검토: 계산식·조인·조건은 원본과 글자 비교로 같음 확인(공백만 다름), 날짜 계산 결과 같음,
       병렬 계산 유지(#임시 표), SET XACT_ABORT ON 유지, 한 묶음 500명
   그대로인 것: 소멸 기준일(어제)·1년 전 같은 달 범위·소멸 포인트 계산식·줄 칸 값(CSE_INPUT_ST 'A', CSE_ST 'D', CSUS_ID '$MINUS_PNT', CRET_USRID 'SP')

   ★★ 적용 전에 먼저 (2026-12-03 사용자 확인: 포인트 소멸은 한 본사만 쓰는 것이 맞음)
     지금 HEADQUARTERS.CS_PNT_MNG_YN = 'Y' 가 CC18005·SHINHWA 두 곳. 원본은 버그로 마지막(SHINHWA) 잔액만 줄여
     CC18005 는 소멸 줄만 쌓이고 잔액은 그대로였다. 이 수정본은 'Y' 인 본사 모두 잔액을 줄이므로
     쓰지 않는 본사를 'N' 으로 바꾼 뒤 적용해야 한다 (바꾸지 않으면 CC18005 잔액이 줄기 시작함).
       확인: SELECT H_ID, CS_PNT_MNG_YN FROM HEADQUARTERS WITH(NOLOCK) WHERE CS_PNT_MNG_YN = 'Y'
       → 쓰지 않는 본사 'N' 으로 (사용자가 직접, 본사 ID 확인 후)
     신규 서버도 같은 확인을 한다 (HEADQUARTERS 가 CC1 과 같이 옮겨졌으면 CC18005 도 'Y' 일 수 있음)

   실행 (사용자가 직접 - Claude 는 운영 DB 에 DDL 을 실행하지 않음)
     SSMS → 적용할 서버의 CUBECENTER → 새 쿼리 창 → 이 파일 전체 (F5)
     정상 결과: '명령이 완료되었습니다.' (프로시저만 바뀌고 데이터는 그대로. 다음 매월 1일 04:00 에 새 방식으로 돈다)
     권장 순서: 신규 서버(SHINHWA 만) 먼저 → CC1 은 CC18005 잔액이 줄기 시작해도 되는지 정한 뒤
   되돌리기: db_scripts/ccsfg_customer_point_mng_orig.sql 전체 실행
   ============================================================================ */
ALTER PROC [dbo].[SP_CC_CUSTOMER_POINT_MANAGEMENT]
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;                      -- 원본과 같이: 오류가 나면 그 트랜잭션은 반드시 되돌린다

    DECLARE @H_ID           VARCHAR(10)
    DECLARE @BSN_DT         DATETIME
    DECLARE @FM_DT          DATETIME
    DECLARE @TO_DT          DATETIME
    DECLARE @YEAR_AGO_FM_DT DATETIME
    DECLARE @YEAR_AGO_TO_DT DATETIME
    DECLARE @RET_MSG        VARCHAR(1000)
    DECLARE @RET_CODE       INT
    DECLARE @BATCH          INT
    DECLARE @CNT            INT
    SET @BATCH = 500                        -- 한 번에 커밋할 고객 수 (줄 500개 x 색인 3개 = 잠금 약 1,500개 < 표 잠금 확대 기준 5,000)

    /* 날짜 - 원본 그대로 */
    SET @BSN_DT = CONVERT(DATE, GETDATE())
    SET @TO_DT  = CONVERT(DATE, @BSN_DT - 1)
    SET @FM_DT  = CONVERT(DATE, DATEADD(MONTH, -1, @BSN_DT))
    SET @YEAR_AGO_FM_DT = CONVERT(DATE, DATEADD(MONTH, -1, DATEADD(YEAR, -1, @BSN_DT)))
    SET @YEAR_AGO_TO_DT = CONVERT(DATE, DATEADD(YEAR, -1, @BSN_DT) - 1)
    /* 20250701 ENTRY에 기록이 필요하므로 다시 -1일을 한다. CCSFG 리포트는 $MINUS_PNT 가 있으면 +1일을 해서 보여준다. (원본 주석) */
    SET @BSN_DT = @BSN_DT - 1

    /* 소멸 대상 (본사마다 다시 채움) - DONE: N 아직 / W 이번 묶음 / Y 끝
       #임시 표: 표 변수(@표)에 넣는 INSERT…SELECT 는 SQL Server 2008 에서 병렬 계산을 못 해 무거운 집계가 몇 배 느려질 수 있다.
       #CS_PNT_MINUS 는 이 실행(세션)에만 보이고 끝나면 저절로 지워진다 */
    IF OBJECT_ID('tempdb..#CS_PNT_MINUS') IS NOT NULL DROP TABLE #CS_PNT_MINUS
    CREATE TABLE #CS_PNT_MINUS (
        CS_ID     VARCHAR(10)    NOT NULL PRIMARY KEY,
        S_ID      VARCHAR(10)    NOT NULL,
        CSE_NO    SMALLINT       NOT NULL,
        MINUS_PNT DECIMAL(12, 2) NULL,
        AVB_PNT   DECIMAL(12, 2) NULL,
        DONE      CHAR(1)        NOT NULL DEFAULT 'N')

    DECLARE HQ_CURSOR CURSOR LOCAL FAST_FORWARD FOR
        SELECT H_ID FROM HEADQUARTERS WITH(NOLOCK)
         WHERE ISNULL(CS_PNT_MNG_YN, '') = 'Y'
         ORDER BY H_ID
    OPEN HQ_CURSOR
    FETCH NEXT FROM HQ_CURSOR INTO @H_ID
    WHILE @@FETCH_STATUS = 0
    BEGIN
        TRUNCATE TABLE #CS_PNT_MINUS

        /* 1) 계산 - 트랜잭션 밖, NOLOCK (원본 SELECT 그대로 + 그날 이미 처리된 고객 제외 + 번호 이어 붙이기) - 잠금 없음 */
        BEGIN TRY
            INSERT INTO #CS_PNT_MINUS (CS_ID, S_ID, CSE_NO, MINUS_PNT, AVB_PNT)
            SELECT A.CS_ID
                  ,CUSTOMER.S_ID
                  ,CASE WHEN ISNULL(O.MX, 0) + ROW_NUMBER() OVER (PARTITION BY CUSTOMER.S_ID ORDER BY A.CS_ID) > 32767
                        THEN (ISNULL(O.MX, 0) + ROW_NUMBER() OVER (PARTITION BY CUSTOMER.S_ID ORDER BY A.CS_ID)) * -1 + 32767
                        ELSE ISNULL(O.MX, 0) + ROW_NUMBER() OVER (PARTITION BY CUSTOMER.S_ID ORDER BY A.CS_ID) END
                  ,CASE WHEN ADD_PNT + (CASE WHEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0)) < 0
                                             THEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0))
                                             ELSE 0 END) < 0
                        THEN 0
                        ELSE ADD_PNT + (CASE WHEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0)) < 0
                                             THEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0))
                                             ELSE 0 END) END
                  ,CS_AVB_PNT - (CASE WHEN ADD_PNT + (CASE WHEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0)) < 0
                                                           THEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0))
                                                           ELSE 0 END) < 0
                                      THEN 0
                                      ELSE ADD_PNT + (CASE WHEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0)) < 0
                                                           THEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0))
                                                           ELSE 0 END) END)
              FROM CUSTOMER WITH(NOLOCK)
                   JOIN /*소멸 대상 포인트*/
                   (SELECT CUSTOMER_ENTRY.H_ID AS H_ID, CS_ID, SUM(ISNULL(CSE_ADD_PNT, 0)) AS ADD_PNT
                      FROM CUSTOMER_ENTRY WITH(NOLOCK)
                     WHERE CUSTOMER_ENTRY.H_ID = @H_ID
                       AND BSN_DT BETWEEN @YEAR_AGO_FM_DT AND @YEAR_AGO_TO_DT
                       AND CUSTOMER_ENTRY.LIVE_YN = 'Y'
                     GROUP BY CUSTOMER_ENTRY.H_ID, CS_ID) AS A
                     ON CUSTOMER.H_ID = A.H_ID
                    AND CUSTOMER.CS_ID = A.CS_ID
                   LEFT OUTER JOIN /*소멸 전 적립 합계*/
                   (SELECT CUSTOMER_ENTRY.H_ID AS H_ID, CS_ID, SUM(ISNULL(CSE_ADD_PNT, 0)) AS ADD_SUM_PNT
                      FROM CUSTOMER_ENTRY WITH(NOLOCK), SHOP WITH(NOLOCK)
                     WHERE CUSTOMER_ENTRY.H_ID = SHOP.H_ID
                       AND CUSTOMER_ENTRY.S_ID = SHOP.S_ID
                       AND CUSTOMER_ENTRY.SHOP_ID = SHOP.SHOP_ID
                       AND CUSTOMER_ENTRY.H_ID = @H_ID
                       AND BSN_DT < @YEAR_AGO_FM_DT
                       AND CUSTOMER_ENTRY.LIVE_YN = 'Y'
                     GROUP BY CUSTOMER_ENTRY.H_ID, CS_ID) AS B
                     ON CUSTOMER.H_ID = B.H_ID
                    AND CUSTOMER.CS_ID = B.CS_ID
                   LEFT OUTER JOIN /*사용 총 포인트*/
                   (SELECT CUSTOMER_ENTRY.H_ID AS H_ID, CS_ID, SUM(ISNULL(CSE_USE_PNT, 0)) AS USE_PNT
                      FROM CUSTOMER_ENTRY WITH(NOLOCK), SHOP WITH(NOLOCK)
                     WHERE CUSTOMER_ENTRY.H_ID = SHOP.H_ID
                       AND CUSTOMER_ENTRY.S_ID = SHOP.S_ID
                       AND CUSTOMER_ENTRY.SHOP_ID = SHOP.SHOP_ID
                       AND CUSTOMER_ENTRY.H_ID = @H_ID
                       AND BSN_DT <= @TO_DT
                       AND CUSTOMER_ENTRY.LIVE_YN = 'Y'
                       AND CUSTOMER_ENTRY.CSUS_ID <> '$MINUS_PNT'
                     GROUP BY CUSTOMER_ENTRY.H_ID, CS_ID
                    HAVING SUM(CSE_USE_PNT) > 0) AS C
                     ON CUSTOMER.H_ID = C.H_ID
                    AND CUSTOMER.CS_ID = C.CS_ID
                   LEFT OUTER JOIN /*소멸 총 포인트*/
                   (SELECT CUSTOMER_ENTRY.H_ID AS H_ID, CS_ID, SUM(ISNULL(CSE_USE_PNT, 0)) AS MINUS_PNT
                      FROM CUSTOMER_ENTRY WITH(NOLOCK)
                     WHERE CUSTOMER_ENTRY.H_ID = @H_ID
                       AND BSN_DT <= @TO_DT
                       AND CUSTOMER_ENTRY.LIVE_YN = 'Y'
                       AND CUSTOMER_ENTRY.CSUS_ID = '$MINUS_PNT'
                     GROUP BY CUSTOMER_ENTRY.H_ID, CS_ID
                    HAVING SUM(CSE_USE_PNT) > 0) AS D
                     ON CUSTOMER.H_ID = D.H_ID
                    AND CUSTOMER.CS_ID = D.CS_ID
                   LEFT OUTER JOIN /*소멸 포인트*/
                   (SELECT CUSTOMER_ENTRY.H_ID AS H_ID, CS_ID, SUM(ISNULL(CSE_USE_PNT, 0)) AS REAL_MINUS_PNT
                      FROM CUSTOMER_ENTRY WITH(NOLOCK)
                     WHERE CUSTOMER_ENTRY.H_ID = @H_ID
                       AND BSN_DT BETWEEN @FM_DT AND @TO_DT
                       AND CUSTOMER_ENTRY.LIVE_YN = 'Y'
                       AND CUSTOMER_ENTRY.CSUS_ID = '$MINUS_PNT'
                     GROUP BY CUSTOMER_ENTRY.H_ID, CS_ID
                    HAVING SUM(CSE_USE_PNT) > 0) AS E
                     ON CUSTOMER.H_ID = E.H_ID
                    AND CUSTOMER.CS_ID = E.CS_ID
                   LEFT OUTER JOIN /*[2026-12-03] 그날 이미 쓴 번호 - 그 뒤로 이어 붙임*/
                   (SELECT S_ID, MAX(CSE_NO) AS MX
                      FROM CUSTOMER_ENTRY WITH(NOLOCK)
                     WHERE H_ID = @H_ID AND SHOP_ID = 'ALL' AND BSN_DT = @BSN_DT AND CSE_NO > 0
                     GROUP BY S_ID) AS O
                     ON O.S_ID = CUSTOMER.S_ID
             WHERE CUSTOMER.H_ID = @H_ID
               AND (E.REAL_MINUS_PNT > 0
                    OR A.ADD_PNT + (ISNULL(B.ADD_SUM_PNT, 0) - ISNULL(C.USE_PNT, 0) - ISNULL(D.MINUS_PNT, 0)) > 0)
               AND NOT EXISTS (SELECT 1 FROM CUSTOMER_ENTRY X WITH(NOLOCK)   /*[2026-12-03] 그날 이미 소멸 처리된 고객은 건너뜀 (다시 돌려도 안전)*/
                                WHERE X.H_ID = @H_ID AND X.CS_ID = A.CS_ID AND X.BSN_DT = @BSN_DT
                                  AND X.SHOP_ID = 'ALL' AND X.CSUS_ID = '$MINUS_PNT')
        END TRY
        BEGIN CATCH
            SELECT @RET_CODE = ERROR_NUMBER(), @RET_MSG = ERROR_MESSAGE();
            EXEC dbo.SP_CC_TRACKING_SP_INSERT @H_ID, '', '', @BSN_DT, @BSN_DT, '[SEL SP_CC_CUSTOMER_POINT_MANAGEMENT]', 'SP', @RET_MSG, @RET_CODE;
            GOTO NEXT_HQ
        END CATCH

        /* 2) 반영 - 고객 @BATCH 명씩 짧은 트랜잭션 (소멸 줄 + 잔액, 같이 커밋) */
        SET @CNT = 0
        WHILE EXISTS (SELECT 1 FROM #CS_PNT_MINUS WHERE DONE = 'N')
        BEGIN
            UPDATE TOP (@BATCH) #CS_PNT_MINUS SET DONE = 'W' WHERE DONE = 'N'
            BEGIN TRY
                BEGIN TRANSACTION
                    INSERT INTO CUSTOMER_ENTRY
                           (H_ID, S_ID, SHOP_ID, BSN_DT, CSE_NO, CS_ID, CSE_INPUT_ST, CSE_ST, CSE_DT, CSUS_ID, CSE_AMT,
                            CSE_USE_PNT, CSE_AVB_PNT, CSE_CASH_AMT, CSE_CASH_RCT_AMT, CSE_CARD_AMT, CSE_ETC_AMT, CSE_DAY_STT_AMT,
                            CSE_DAY_STT_IVT_AMT, CSE_IVT_AMT, LIVE_YN, CRET_USRID, CRET_DT)
                    SELECT @H_ID, T.S_ID, 'ALL', @BSN_DT, T.CSE_NO, T.CS_ID, 'A', 'D', GETDATE(), '$MINUS_PNT', 0,
                           T.MINUS_PNT, T.AVB_PNT, 0, 0, 0, 0, 0,
                           0, 0, 'Y', 'SP', GETDATE()
                      FROM #CS_PNT_MINUS T
                     WHERE T.DONE = 'W'

                    UPDATE CUSTOMER
                       SET CS_USE_PNT = ISNULL(CUSTOMER.CS_USE_PNT, 0) + T.MINUS_PNT
                          ,CS_AVB_PNT = ISNULL(CUSTOMER.CS_AVB_PNT, 0) - T.MINUS_PNT
                      FROM CUSTOMER
                      JOIN #CS_PNT_MINUS T ON CUSTOMER.CS_ID = T.CS_ID
                     WHERE CUSTOMER.H_ID = @H_ID
                       AND T.DONE = 'W'
                COMMIT TRANSACTION
                SET @CNT = @CNT + (SELECT COUNT(*) FROM #CS_PNT_MINUS WHERE DONE = 'W')
                UPDATE #CS_PNT_MINUS SET DONE = 'Y' WHERE DONE = 'W'
            END TRY
            BEGIN CATCH
                IF XACT_STATE() <> 0 ROLLBACK TRANSACTION
                SELECT @RET_CODE = ERROR_NUMBER(), @RET_MSG = ERROR_MESSAGE();
                SET @RET_MSG = LEFT('처리 ' + CONVERT(VARCHAR(10), @CNT) + '명 후 멈춤: ' + ISNULL(@RET_MSG, ''), 1000)
                EXEC dbo.SP_CC_TRACKING_SP_INSERT @H_ID, '', '', @BSN_DT, @BSN_DT, '[UPD SP_CC_CUSTOMER_POINT_MANAGEMENT]', 'SP', @RET_MSG, @RET_CODE;
                GOTO NEXT_HQ
            END CATCH
        END

        SET @RET_MSG = '업데이트 완료 ' + CONVERT(VARCHAR(10), @CNT) + '명'
        SET @RET_CODE = 0
        EXEC dbo.SP_CC_TRACKING_SP_INSERT @H_ID, '', '', @BSN_DT, @BSN_DT, '[SP_CC_CUSTOMER_POINT_MANAGEMENT]', 'SP', @RET_MSG, @RET_CODE;

NEXT_HQ:
        FETCH NEXT FROM HQ_CURSOR INTO @H_ID
    END
    CLOSE HQ_CURSOR
    DEALLOCATE HQ_CURSOR
    DROP TABLE #CS_PNT_MINUS
END
GO
