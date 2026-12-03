/* ============================================================================
   [CCSFG 2026-12-03] 되돌리기용 - SP_CC_CUSTOMER_POINT_MANAGEMENT 원래 정의 (CC1·신규 서버 같음, 2025-07-01 수정본)
   고친 것(ccsfg_customer_point_mng_fix.sql)을 적용한 뒤 되돌리려면: CUBECENTER 에서 이 파일 전체 실행(F5)
   ============================================================================ */
GO
ALTER PROC [dbo].[SP_CC_CUSTOMER_POINT_MANAGEMENT]
AS
BEGIN
	DECLARE @H_ID				VARCHAR(10)    
	DECLARE @BSN_DT				DATETIME  	
	DECLARE @FM_DT				DATETIME  	
	DECLARE @TO_DT				DATETIME  	
	DECLARE @YEAR_AGO_FM_DT		DATETIME; 
	DECLARE @YEAR_AGO_TO_DT		DATETIME; 
	DECLARE @RET_MSG			VARCHAR(1000)  --리턴 메시지	  
	DECLARE @RET_CODE			int            --리턴 코드  
	
    -- SELECT CONVERT(DATE, DATEADD(DAY, -DATEPART(DAY, GETDATE()) , GETDATE() ))
-- 전년에 월 시작일 종료일
-- SELECT DATEADD(YEAR, -1, DATEADD(DAY, -DATEPART(DAY, GETDATE()) + 1, GETDATE())) , DATEADD(YEAR, -1, DATEADD(DAY,-1,DATEADD(MONTH,1,DATEADD(DAY,-DATEPART(DAY, GETDATE())+1, GETDATE())))  )
-- SET @BSN_DT = CONVERT(DATE, GETDATE()-1) 
SET @BSN_DT = GETDATE()
SET @BSN_DT = CONVERT(DATE, GETDATE())
--set @BSN_DT = '2025-05-31'

SET @TO_DT = CONVERT(DATE, @BSN_DT -1)
SET @FM_DT = CONVERT(DATE , DATEADD(MONTH, -1, @BSN_DT))
--SET @YEAR_AGO_FM_DT = DATEADD(YEAR, -1, DATEADD(DAY, -DATEPART(DAY, @BSN_DT) + 1, @BSN_DT))
--SET @YEAR_AGO_TO_DT = DATEADD(YEAR, -1, DATEADD(DAY,-1,DATEADD(MONTH,1,DATEADD(DAY,-DATEPART(DAY, @BSN_DT)+1, @BSN_DT)))  )

SET @YEAR_AGO_FM_DT = DATEADD(MONTH, -1, DATEADD(YEAR, -1, @BSN_DT))
SET @YEAR_AGO_TO_DT = DATEADD(YEAR, -1, @BSN_DT) -1

SET @YEAR_AGO_FM_DT = CONVERT(DATE, @YEAR_AGO_FM_DT)
SET @YEAR_AGO_TO_DT = CONVERT(DATE, @YEAR_AGO_TO_DT)

/*
20250701
ENTRY에 기록이 필요하므로 다시 -1일을 한다. SET @BSN_DT = @BSN_DT -1
CCSFG에서 리포트는 $MINUS_PNT가 있으면 +1일을 해서 보여준다.
윤달이 있어 로직이 바뀜
*/
SET @BSN_DT = @BSN_DT -1
 --print @bsn_dt; print @FM_dt; print @TO_dt; print @YEAR_AGO_FM_DT; print @YEAR_AGO_TO_DT; return

-- SELECT CONVERT(DATE, GETDATE()-1) --bsn_dt or to_dt
-- SELECT CONVERT(DATE , CONVERT(CHAR(8), CONVERT(DATE, GETDATE()-1) , 121) + '01')  --fm_dt
-- SELECT DATEADD(YEAR, -1, DATEADD(DAY, -DATEPART(DAY, CONVERT(DATE, GETDATE()-1) ) + 1, CONVERT(DATE, GETDATE()-1) )) -- @YEAR_AGO_FM_DT
-- SELECT DATEADD(YEAR, -1, DATEADD(DAY,-1,DATEADD(MONTH,1,DATEADD(DAY,-DATEPART(DAY, CONVERT(DATE, GETDATE()-1) )+1, CONVERT(DATE, GETDATE()-1) )))  ) --@YEAR_AGO_TO_DT

SET XACT_ABORT ON;
BEGIN TRANSACTION;


--포인트 소멸 대상 본사 체크
	DECLARE HQ_CURSOR CURSOR 
	FOR
		SELECT H_ID
		  FROM HEADQUARTERS WITH(NOLOCK)
		 WHERE ISNULL(CS_PNT_MNG_YN, '') = 'Y';

	OPEN HQ_CURSOR
	
		FETCH NEXT FROM HQ_CURSOR 
		           INTO @H_ID

		WHILE (@@FETCH_STATUS <> -1)
		BEGIN
			IF (@@FETCH_STATUS <> -2)
			BEGIN
			BEGIN TRY
				INSERT INTO CUSTOMER_ENTRY
							(H_ID, S_ID, SHOP_ID, BSN_DT, CSE_NO, CS_ID, CSE_INPUT_ST, CSE_ST, CSE_DT, CSUS_ID, CSE_AMT,
							 CSE_USE_PNT, CSE_AVB_PNT, CSE_CASH_AMT, CSE_CASH_RCT_AMT, CSE_CARD_AMT, CSE_ETC_AMT, CSE_DAY_STT_AMT,
							 CSE_DAY_STT_IVT_AMT, CSE_IVT_AMT, LIVE_YN, CRET_USRID, CRET_DT)
					SELECT   CUSTOMER.H_ID
							,CUSTOMER.S_ID
							,'ALL' AS SHOP_ID
							,@BSN_DT AS BSN_DT
							,CASE WHEN ROW_NUMBER() OVER (PARTITION BY CUSTOMER.S_ID ORDER BY A.CS_ID) > 32767 
							      THEN ROW_NUMBER() OVER (PARTITION BY CUSTOMER.S_ID ORDER BY A.CS_ID) * -1 + 32767
								  ELSE ROW_NUMBER() OVER (PARTITION BY CUSTOMER.S_ID ORDER BY A.CS_ID) END
							,A.CS_ID AS CS_ID
							,'A' AS CSE_INPUT_ST
							,'D' AS CSE_ST 
							,GETDATE() AS CSE_DT
							,'$MINUS_PNT' AS CSUS_ID
							,0 AS CSE_AMT
					 		,CASE WHEN ADD_PNT + (CASE WHEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0)) < 0 
		                                               THEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0))
		                                               ELSE 0 END) < 0 
		                          THEN 0 
		                          ELSE ADD_PNT + (CASE WHEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0)) < 0 
		                                               THEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0))
		                                               ELSE 0 END) END AS CURR_MINUS_PNT
							,CS_AVB_PNT - (CASE WHEN ADD_PNT + (CASE WHEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0)) < 0 
		                                                                  THEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0))
		                                                                  ELSE 0 END) < 0 
		                                                  THEN 0 
		                                                  ELSE ADD_PNT + (CASE WHEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0)) < 0 
		                                                  THEN (ISNULL(ADD_SUM_PNT, 0) - ISNULL(USE_PNT, 0) - ISNULL(MINUS_PNT, 0))
		                                                  ELSE 0 END) END)
							,0 AS CSE_CASH_AMT
							,0 AS CSE_CASH_RCT_AMT
							,0 AS CSE_CARD_AMT
							,0 AS CSE_ETC_AMT
							,0 AS CSE_DAY_STT_AMT
							,0 AS CSE_DAY_STT_IVT_AMT
							,0 AS CSE_IVT_AMT
							,'Y' AS LIVE_YN
							,'SP' AS CRET_USRID
							,GETDATE() AS CRET_DT						
							/*,CS_BSN_FM_DT AS 가입일자, CS_NM AS 고객명, CS_MST_TEL AS 전화번호, 
							   SUM_AMT AS 총매출, SUM_ADD AS 총적립, ADD_PNT AS '적립', ISNULL(USE_PNT, 0) AS 총사용, ADD_PNT - ISNULL(USE_PNT, 0) AS 소멸,
							   CUSTOMER.CS_AVB_PNT AS 유효P, 
							   CUSTOMER.SHOP_ID AS 매장ID,
							   CS_VST_CNT*/
						FROM CUSTOMER WITH(NOLOCK)  
							     JOIN /*소멸 대상 포인트*/
							     (SELECT CUSTOMER_ENTRY.H_ID AS H_ID, CS_ID, SUM(ISNULL(CSE_ADD_PNT,0)) AS ADD_PNT 
							        FROM CUSTOMER_ENTRY WITH(NOLOCK)
							       WHERE CUSTOMER_ENTRY.H_ID = @H_ID
							         AND BSN_DT BETWEEN @YEAR_AGO_FM_DT AND @YEAR_AGO_TO_DT
							         AND CUSTOMER_ENTRY.LIVE_YN = 'Y'
                                   GROUP BY CUSTOMER_ENTRY.H_ID, CS_ID ) AS A 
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
                                   GROUP BY CUSTOMER_ENTRY.H_ID, CS_ID ) AS B 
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
                                  HAVING SUM(CSE_USE_PNT) > 0 ) AS C 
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
                     WHERE CUSTOMER.H_ID = @H_ID
                       AND (E.REAL_MINUS_PNT > 0
                            OR A.ADD_PNT + (ISNULL(B.ADD_SUM_PNT, 0) - ISNULL(C.USE_PNT, 0) - ISNULL(D.MINUS_PNT, 0)) > 0 )
				END TRY
				BEGIN CATCH
					SELECT @RET_CODE = ERROR_NUMBER(),
						   @RET_MSG = ERROR_MESSAGE();
						   ROLLBACK;
						   BEGIN TRANSACTION;
						   EXEC dbo.SP_CC_TRACKING_SP_INSERT @H_ID, '', '', @BSN_DT, @BSN_DT, '[INS SP_CC_CUSTOMER_POINT_MANAGEMENT]', 'SP', @RET_MSG, @RET_CODE;
						   COMMIT;
						   CLOSE HQ_CURSOR
						   DEALLOCATE HQ_CURSOR
						   return			   
				END CATCH;
			
				FETCH NEXT FROM HQ_CURSOR
		                   INTO @H_ID
			END
		END
	CLOSE HQ_CURSOR
	DEALLOCATE HQ_CURSOR

BEGIN TRY
	UPDATE CUSTOMER
	   SET CS_USE_PNT = ISNULL(CS_USE_PNT, 0) + A.REAL_MINUS_PNT
	      ,CS_AVB_PNT = ISNULL(CS_AVB_PNT, 0) - A.REAL_MINUS_PNT
	  FROM 
	  	 (SELECT CUSTOMER_ENTRY.H_ID AS H_ID, CS_ID, ISNULL(CSE_USE_PNT, 0) AS REAL_MINUS_PNT 
	  	    FROM CUSTOMER_ENTRY WITH(NOLOCK)
	  	   WHERE CUSTOMER_ENTRY.SHOP_ID = 'ALL'
	  	     AND CUSTOMER_ENTRY.H_ID = @H_ID
	  	     AND BSN_DT = @BSN_DT
	  	     AND CUSTOMER_ENTRY.LIVE_YN = 'Y'
	  	     AND CUSTOMER_ENTRY.CSUS_ID = '$MINUS_PNT') AS A
	 WHERE CUSTOMER.H_ID = A.H_ID
	   AND CUSTOMER.CS_ID = A.CS_ID
END TRY
BEGIN CATCH
	SELECT @RET_CODE = ERROR_NUMBER(),
		   @RET_MSG = ERROR_MESSAGE();
		   ROLLBACK;
		   BEGIN TRANSACTION;
		   EXEC dbo.SP_CC_TRACKING_SP_INSERT @H_ID, '', '', @BSN_DT,@BSN_DT, '[UPD SP_CC_CUSTOMER_POINT_MANAGEMENT]', 'SP', @RET_MSG, @RET_CODE;
		   COMMIT;return			   
END CATCH;
	   
SET @RET_MSG = '업데이트 완료'
SET @RET_CODE = 0
EXEC dbo.SP_CC_TRACKING_SP_INSERT @H_ID, '', '', @BSN_DT, @BSN_DT, '[SP_CC_CUSTOMER_POINT_MANAGEMENT]', 'SP', @RET_MSG, @RET_CODE;
COMMIT;
END
GO
