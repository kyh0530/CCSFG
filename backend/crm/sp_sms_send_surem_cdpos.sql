/* ============================================================================
   SP_SMS_SEND_SUREM_CDPOS  —  WebCC(cdpos) / CubeStation 공용 SMS·알림톡 발송 SP
   ----------------------------------------------------------------------------
   ⚠ 이 파일은 SMS 서버(DB [SMS])에서 관리자가 직접 실행하는 참고용 스크립트입니다.
      (WebCC/CubeStation/AI는 운영 DB DDL을 실행하지 않습니다 — CLAUDE.md §0)

   목적: 원본 [SP_SMS_SEND_SUREM_CC] 의 아래 문제를 개선.
     1) 원본은 성공 COMMIT 주석 / 에러 'COMMIT;ROLLBACK;' / INSERT가 TRY밖 / BEGIN TRAN 없음
        → 차감(UPDATE SMS_SHOP)과 큐INSERT(SUREData)가 비원자적 → 실패 시 잔액만 빠짐.
     2) PB는 SP OUTPUT을 못 받아 TRACKING_SP로 결과를 읽었지만, WebCC(pyodbc)/
        CubeStation(pymssql)은 OUTPUT 정상.

   본 SP: SureM DB_EXE 규격(Configure.xml DATA_TABLE=SUREData, RESULT '0'대기)에 맞춰
     - SUREData INSERT(RESULT='0' 대기 → daemon 픽업) + SMS_SHOP 차감을 **단일 트랜잭션**으로,
     - 실패 시 ROLLBACK(부분차감 없음), 결과는 @RET_NO/@RET_MSG OUTPUT 으로 반환.
     - 결과 조회는 OUTPUT 으로 충분(PB식 TRACKING_SP 조회 불요)하되,
       **에러(계정없음/잔액부족/SQL오류)는 TRACKING_SP 에도 기록**하여 추후 발송에러 확인 가능
       (SP_SMS_TRACKING_SP_INSERT 재사용). 성공건은 SUREData 에 남으므로 별도 기록 안 함.

   ────────────────────────────────────────────────────────────────────────────
   [v2 변경 — 2026-07-27]  SUREData 요청측 컬럼 전량 파라미터화
   ────────────────────────────────────────────────────────────────────────────
   기존 21개 파라미터는 SUREData 의 일부 컬럼만 채웠다. 특히 **TEMPLATE_TITLE**
   (카카오 알림톡 '강조표기 타이틀' — PB [SP_SMS_SEND_SUREM_KAKAO] 가 실제로 적재)이
   빠져 있어 주문번호를 크게 노출하는 알림톡을 보낼 수 없었다.
   앞으로의 발송(버튼형 알림톡, 국제문자, 참조키 추적 등)까지 대비해
   **요청측 컬럼을 전부 파라미터로 추가**한다.

   ★ 하위호환 원칙 — 신규 파라미터는 전부 **OUTPUT 파라미터 뒤**에 두고 `= NULL` 기본값을 준다.
     · SQL Server 의 positional EXEC 는 선언 순서에 매핑되므로, 신규를 중간에 끼우면
       기존 positional 호출부(WebCC surem_send_db._exec_sp — ? 21개 + OUTPUT 2개)가 즉시 깨진다.
     · 뒤쪽 DEFAULT 파라미터는 생략 가능 → **WebCC 는 한 줄도 고치지 않고 그대로 동작**한다.
     · 신규 파라미터를 쓰려면 named 호출을 해야 한다(CubeStation 은 처음부터 전 파라미터 named).
       SQL Server 는 한 EXEC 안에서 named/positional 혼용을 허용하지 않는다.
     · 안 넘기면 NULL 이 들어가고 해당 컬럼은 전부 NULL 허용이라 **현행과 동일한 결과**가 된다.

   ※ 결과측 컬럼(SENTTIME/RECVTIME/ERRCODE/KAKAOERRCODE/RESENTFLAG/SENTMEDIA/
     SMS_STT_ST/BATCHFLAG/RETRY)은 SureM daemon 이 채우므로 파라미터화 대상이 아니다.

   RET_NO:  0=성공, -1=잔액부족, -2=매장계정없음, 그외=SQL 오류번호
   에러 이력 확인:  SELECT * FROM TRACKING_SP WITH(NOLOCK)
                    WHERE TSP_SP_NM='[SP_SMS_SEND_SUREM_CDPOS]' ORDER BY TSP_INPUT_DT DESC;
   ============================================================================ */
USE [SMS]
GO
SET ANSI_NULLS ON
GO
SET QUOTED_IDENTIFIER ON
GO

IF OBJECT_ID('[dbo].[SP_SMS_SEND_SUREM_CDPOS]', 'P') IS NOT NULL
    DROP PROCEDURE [dbo].[SP_SMS_SEND_SUREM_CDPOS];
GO

CREATE PROC [dbo].[SP_SMS_SEND_SUREM_CDPOS]
    -- ── 기존 21개 (순서 변경 금지 — WebCC positional 호출 호환) ──────────────
      @P_ID          varchar(10)    -- 파트너 ID
    , @SHOP_ID       varchar(10)    -- 매장 ID
    , @REQNAME       varchar(33)    -- 회신자명(발송 매장명)
    , @REQPHONE      varchar(20)    -- 회신자 번호(발신번호)
    , @CALLNAME      varchar(32)    -- 수신자명
    , @CALLPHONE     varchar(20)    -- 수신자 번호
    , @SUBJECT       varchar(120)   -- MMS/LMS 제목(SMS는 '')
    , @MSG           varchar(4000)  -- 문자 내용
    , @REQTIME       varchar(14)    -- 예약 'YYYYmmddHHMMss', 즉시 '00000000000000'
    , @RESULT        char(1)        -- 0=즉시, R=예약
    , @KIND          char(1)        -- S=SMS, M=MMS(LMS), T=알림톡
    , @BIZTYPE       varchar(2)     -- at(알림톡)/ft(친구톡)/ai(이미지형), 일반문자는 ''
    , @YELLOWID_KEY  varchar(40)    -- 40자리 발신 프로필 키
    , @TEMPLATECODE  char(40)       -- 알림톡 템플릿 코드
    , @RESEND        varchar(1)     -- 재처리 여부
    , @BUTTON_NAME   varchar(1000)
    , @BUTTON_URL    varchar(1000)
    , @RETEXT        varchar(2000)  -- 대체메시지
    , @IMAGE_URL     varchar(1000)
    , @SUSER_ID      varchar(10)    -- 사용자 ID(로그용)
    , @INPUT_DT      DATETIME       -- 입력 일시(로그용)
    , @RET_NO        int            OUTPUT
    , @RET_MSG       varchar(2000)  OUTPUT
    -- ── v2 신규 (전부 DEFAULT NULL — named 호출로만 사용) ────────────────────
    , @TEMPLATE_TITLE varchar(1000) = NULL   -- ★ 카카오 강조표기 타이틀(주문번호 등)
    , @DEPTCODE      char(30)       = NULL   -- SureM 부서코드
    , @COUNTRY       varchar(10)    = NULL   -- 국가코드(국제문자 KIND='I'/'L')
    , @FKCONTENT     int            = NULL
    , @MEDIATYPE     char(1)        = NULL
    , @AGENT_FLAG    char(1)        = NULL
    , @BTN_TYPE_01   varchar(2)     = NULL   -- 알림톡 버튼 1~5 (타입/이름/URL 2종)
    , @BTN_NM_01     varchar(56)    = NULL
    , @BTN_01_URL_01 varchar(1000)  = NULL
    , @BTN_01_URL_02 varchar(1000)  = NULL
    , @BTN_TYPE_02   varchar(2)     = NULL
    , @BTN_NM_02     varchar(56)    = NULL
    , @BTN_02_URL_01 varchar(1000)  = NULL
    , @BTN_02_URL_02 varchar(1000)  = NULL
    , @BTN_TYPE_03   varchar(2)     = NULL
    , @BTN_NM_03     varchar(56)    = NULL
    , @BTN_03_URL_01 varchar(1000)  = NULL
    , @BTN_03_URL_02 varchar(1000)  = NULL
    , @BTN_TYPE_04   varchar(2)     = NULL
    , @BTN_NM_04     varchar(56)    = NULL
    , @BTN_04_URL_01 varchar(1000)  = NULL
    , @BTN_04_URL_02 varchar(1000)  = NULL
    , @BTN_TYPE_05   varchar(2)     = NULL
    , @BTN_NM_05     varchar(56)    = NULL
    , @BTN_05_URL_01 varchar(1000)  = NULL
    , @BTN_05_URL_02 varchar(1000)  = NULL
    , @ETC1          char(10)       = NULL   -- 참조키(예: 영업일 YYYYMMDD)
    , @ETC2          char(10)       = NULL   -- 참조키(예: 주문번호)
    , @ETC3          char(10)       = NULL
    , @ETC4          char(10)       = NULL
    , @ETC5          char(10)       = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @USERCODE char(30) = 'cubetech2014',
            @AVB_AMT  numeric(12,2),
            @USE_AMT  numeric(12,2),
            @SMS_UC   numeric(12,2),
            @LMS_UC   numeric(12,2),
            @KAKAO_UC numeric(12,2),
            @SMS_DT   datetime = CONVERT(datetime, CONVERT(varchar(10), getdate(), 23)),
            @FOUND    int = 0;

    SET @RET_NO = 0;
    SET @RET_MSG = '';
    IF @REQTIME IS NULL OR LTRIM(RTRIM(@REQTIME)) = '' SET @REQTIME = '00000000000000';
    IF @RESULT  IS NULL OR @RESULT = '' SET @RESULT = '0';

    -- 매장 SMS 계정(단가/잔액) 조회
    SELECT @FOUND = 1,
           @AVB_AMT  = S_SMS_AVB_AMT,
           @SMS_UC   = S_SMS_UC,
           @LMS_UC   = S_LMS_UC,
           @KAKAO_UC = S_KAKAO_UC
      FROM SMS_SHOP WITH(NOLOCK)
     WHERE P_ID = @P_ID AND SHOP_ID = @SHOP_ID;

    IF @FOUND = 0 BEGIN
        SET @RET_NO = -2;
        SET @RET_MSG = '매장 SMS 계정을 찾을 수 없습니다.';
        EXEC [dbo].[SP_SMS_TRACKING_SP_INSERT] @P_ID, @SHOP_ID, @SMS_DT, @INPUT_DT,
             '[SP_SMS_SEND_SUREM_CDPOS]', @SUSER_ID, @RET_MSG, @RET_NO;
        RETURN;
    END

    -- 발송 단가(kind별). 원본 SP와 동일: M(LMS)→S_LMS_UC
    SET @USE_AMT = ISNULL(CASE @KIND WHEN 'S' THEN @SMS_UC
                                     WHEN 'M' THEN @LMS_UC
                                     WHEN 'L' THEN @LMS_UC
                                     WHEN 'T' THEN @KAKAO_UC
                                     ELSE @SMS_UC END, 0);

    -- 잔액 사전 체크(부족하면 side-effect 없이 반환)
    IF @USE_AMT > ISNULL(@AVB_AMT, 0) BEGIN
        SET @RET_NO = -1;
        SET @RET_MSG = '발송 금액이 부족합니다.';
        EXEC [dbo].[SP_SMS_TRACKING_SP_INSERT] @P_ID, @SHOP_ID, @SMS_DT, @INPUT_DT,
             '[SP_SMS_SEND_SUREM_CDPOS]', @SUSER_ID, @RET_MSG, @RET_NO;
        RETURN;
    END

    BEGIN TRY
        BEGIN TRAN;

        -- 발송 큐(SUREData) INSERT — RESULT='0'(대기) → SureM daemon 픽업
        -- INTIME/BATCHFLAG/RETRY 는 컬럼 DEFAULT 사용(원본·SureM 규격 동일)
        INSERT INTO SUREData
        (USERCODE, REQNAME, REQPHONE, CALLNAME, CALLPHONE, SUBJECT, MSG, REQTIME, RESULT, KIND,
         BIZTYPE, YELLOWID_KEY, TEMPLATECODE, RESEND, BUTTON_NAME, BUTTON_URL, RETEXT, IMAGE_URL,
         P_ID, SHOP_ID, SMS_DT, UNITCOST,
         -- v2 신규 컬럼 (미전달 시 NULL → 현행과 동일)
         TEMPLATE_TITLE, DEPTCODE, COUNTRY, FKCONTENT, MEDIATYPE, AGENT_FLAG,
         BTN_TYPE_01, BTN_NM_01, BTN_01_URL_01, BTN_01_URL_02,
         BTN_TYPE_02, BTN_NM_02, BTN_02_URL_01, BTN_02_URL_02,
         BTN_TYPE_03, BTN_NM_03, BTN_03_URL_01, BTN_03_URL_02,
         BTN_TYPE_04, BTN_NM_04, BTN_04_URL_01, BTN_04_URL_02,
         BTN_TYPE_05, BTN_NM_05, BTN_05_URL_01, BTN_05_URL_02,
         ETC1, ETC2, ETC3, ETC4, ETC5)
        VALUES
        (@USERCODE, @REQNAME, @REQPHONE, @CALLNAME, @CALLPHONE, @SUBJECT, @MSG, @REQTIME, @RESULT, @KIND,
         @BIZTYPE, @YELLOWID_KEY, @TEMPLATECODE, @RESEND, @BUTTON_NAME, @BUTTON_URL, @RETEXT, @IMAGE_URL,
         @P_ID, @SHOP_ID, @SMS_DT, @USE_AMT,
         @TEMPLATE_TITLE, @DEPTCODE, @COUNTRY, @FKCONTENT, @MEDIATYPE, @AGENT_FLAG,
         @BTN_TYPE_01, @BTN_NM_01, @BTN_01_URL_01, @BTN_01_URL_02,
         @BTN_TYPE_02, @BTN_NM_02, @BTN_02_URL_01, @BTN_02_URL_02,
         @BTN_TYPE_03, @BTN_NM_03, @BTN_03_URL_01, @BTN_03_URL_02,
         @BTN_TYPE_04, @BTN_NM_04, @BTN_04_URL_01, @BTN_04_URL_02,
         @BTN_TYPE_05, @BTN_NM_05, @BTN_05_URL_01, @BTN_05_URL_02,
         @ETC1, @ETC2, @ETC3, @ETC4, @ETC5);

        -- 매장 잔액 차감
        UPDATE SMS_SHOP
           SET S_SMS_USE_AMT = ISNULL(S_SMS_USE_AMT, 0) + @USE_AMT,
               S_SMS_AVB_AMT = ISNULL(S_SMS_AVB_AMT, 0) - @USE_AMT
         WHERE P_ID = @P_ID AND SHOP_ID = @SHOP_ID;

        COMMIT;
        SET @RET_NO = 0;
        SET @RET_MSG = '발송 완료';
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;   -- 부분차감/유령큐 없이 원복
        SET @RET_NO  = ISNULL(ERROR_NUMBER(), -99);
        SET @RET_MSG = ERROR_MESSAGE();
        -- 롤백 후 별도 문장으로 에러 이력 기록(기록 실패는 원 에러를 가리지 않도록 무시)
        BEGIN TRY
            EXEC [dbo].[SP_SMS_TRACKING_SP_INSERT] @P_ID, @SHOP_ID, @SMS_DT, @INPUT_DT,
                 '[SP_SMS_SEND_SUREM_CDPOS]', @SUSER_ID, @RET_MSG, @RET_NO;
        END TRY BEGIN CATCH END CATCH
    END CATCH
END
GO


/* ============================================================================
   SP_SMS_SEND_SUREM_CDPOS_BULK  —  대량 발송용(동일 문구 다수 수신)
   ----------------------------------------------------------------------------
   소량은 SP_SMS_SEND_SUREM_CDPOS(건별)를 쓰고, 대량일 때만 이 SP를 사용한다.
   수신번호 목록(@CALLPHONES, 콤마구분)을 받아 SUREData 에 한 번에 INSERT + SMS_SHOP
   1회 차감(건수×단가) → 왕복 1회로 처리(백엔드는 1,000건씩 청크로 호출해 락 시간 최소화).
   ※ 대량 모드는 수신자명(CALLNAME)은 넣지 않는다(동일 캠페인 · 성능 우선).
   반환: @RET_NO(0성공/-1잔액부족/-2계정없음/-3번호없음/그외 SQL오류), @RET_MSG, @SENT_CNT(큐 건수)

   [v2] 건별 SP와 동일하게 요청측 컬럼을 파라미터화. 신규는 **@SENT_CNT OUTPUT 뒤**에 배치해
        기존 positional 호출부(WebCC _exec_sp_bulk — ? 17개 + OUTPUT 3개) 호환을 유지한다.
   ============================================================================ */
IF OBJECT_ID('[dbo].[SP_SMS_SEND_SUREM_CDPOS_BULK]', 'P') IS NOT NULL
    DROP PROCEDURE [dbo].[SP_SMS_SEND_SUREM_CDPOS_BULK];
GO

CREATE PROC [dbo].[SP_SMS_SEND_SUREM_CDPOS_BULK]
    -- ── 기존 17개 + OUTPUT 3개 (순서 변경 금지) ─────────────────────────────
      @P_ID          varchar(10)
    , @SHOP_ID       varchar(10)
    , @REQNAME       varchar(33)    -- 발송 매장명
    , @REQPHONE      varchar(20)    -- 발신번호
    , @SUBJECT       varchar(120)
    , @MSG           varchar(4000)
    , @REQTIME       varchar(14)
    , @RESULT        char(1)
    , @KIND          char(1)        -- S=SMS, M=LMS
    , @BIZTYPE       varchar(2)
    , @YELLOWID_KEY  varchar(40)
    , @TEMPLATECODE  char(40)
    , @RESEND        varchar(1)
    , @IMAGE_URL     varchar(1000)
    , @CALLPHONES    varchar(max)   -- 콤마(,) 구분 수신번호 목록
    , @SUSER_ID      varchar(10)
    , @INPUT_DT      DATETIME
    , @RET_NO        int            OUTPUT
    , @RET_MSG       varchar(2000)  OUTPUT
    , @SENT_CNT      int            OUTPUT
    -- ── v2 신규 (전부 DEFAULT NULL — named 호출로만 사용) ────────────────────
    , @TEMPLATE_TITLE varchar(1000) = NULL
    , @DEPTCODE      char(30)       = NULL
    , @COUNTRY       varchar(10)    = NULL
    , @FKCONTENT     int            = NULL
    , @MEDIATYPE     char(1)        = NULL
    , @AGENT_FLAG    char(1)        = NULL
    , @BUTTON_NAME   varchar(1000)  = NULL
    , @BUTTON_URL    varchar(1000)  = NULL
    , @RETEXT        varchar(2000)  = NULL
    , @BTN_TYPE_01   varchar(2)     = NULL
    , @BTN_NM_01     varchar(56)    = NULL
    , @BTN_01_URL_01 varchar(1000)  = NULL
    , @BTN_01_URL_02 varchar(1000)  = NULL
    , @BTN_TYPE_02   varchar(2)     = NULL
    , @BTN_NM_02     varchar(56)    = NULL
    , @BTN_02_URL_01 varchar(1000)  = NULL
    , @BTN_02_URL_02 varchar(1000)  = NULL
    , @BTN_TYPE_03   varchar(2)     = NULL
    , @BTN_NM_03     varchar(56)    = NULL
    , @BTN_03_URL_01 varchar(1000)  = NULL
    , @BTN_03_URL_02 varchar(1000)  = NULL
    , @BTN_TYPE_04   varchar(2)     = NULL
    , @BTN_NM_04     varchar(56)    = NULL
    , @BTN_04_URL_01 varchar(1000)  = NULL
    , @BTN_04_URL_02 varchar(1000)  = NULL
    , @BTN_TYPE_05   varchar(2)     = NULL
    , @BTN_NM_05     varchar(56)    = NULL
    , @BTN_05_URL_01 varchar(1000)  = NULL
    , @BTN_05_URL_02 varchar(1000)  = NULL
    , @ETC1          char(10)       = NULL
    , @ETC2          char(10)       = NULL
    , @ETC3          char(10)       = NULL
    , @ETC4          char(10)       = NULL
    , @ETC5          char(10)       = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @USERCODE char(30) = 'cubetech2014',
            @AVB_AMT  numeric(12,2),
            @UNIT     numeric(12,2),
            @SMS_UC   numeric(12,2),
            @LMS_UC   numeric(12,2),
            @KAKAO_UC numeric(12,2),
            @SMS_DT   datetime = CONVERT(datetime, CONVERT(varchar(10), getdate(), 23)),
            @FOUND    int = 0,
            @CNT      int = 0,
            @COST     numeric(16,2);

    SET @RET_NO = 0;  SET @RET_MSG = '';  SET @SENT_CNT = 0;
    IF @REQTIME IS NULL OR LTRIM(RTRIM(@REQTIME)) = '' SET @REQTIME = '00000000000000';
    IF @RESULT  IS NULL OR @RESULT = '' SET @RESULT = '0';

    SELECT @FOUND = 1,
           @AVB_AMT  = S_SMS_AVB_AMT,
           @SMS_UC   = S_SMS_UC,
           @LMS_UC   = S_LMS_UC,
           @KAKAO_UC = S_KAKAO_UC
      FROM SMS_SHOP WITH(NOLOCK)
     WHERE P_ID = @P_ID AND SHOP_ID = @SHOP_ID;

    IF @FOUND = 0 BEGIN
        SET @RET_NO = -2;  SET @RET_MSG = '매장 SMS 계정을 찾을 수 없습니다.';
        EXEC [dbo].[SP_SMS_TRACKING_SP_INSERT] @P_ID, @SHOP_ID, @SMS_DT, @INPUT_DT,
             '[SP_SMS_SEND_SUREM_CDPOS_BULK]', @SUSER_ID, @RET_MSG, @RET_NO;
        RETURN;
    END

    SET @UNIT = ISNULL(CASE @KIND WHEN 'S' THEN @SMS_UC
                                  WHEN 'M' THEN @LMS_UC
                                  WHEN 'L' THEN @LMS_UC
                                  WHEN 'T' THEN @KAKAO_UC
                                  ELSE @SMS_UC END, 0);

    -- 수신번호 파싱(콤마 구분). 숫자 목록이라 XML 이스케이프 불요 → 모든 SQL Server 버전 호환
    DECLARE @phones TABLE (callphone varchar(20));
    INSERT INTO @phones(callphone)
    SELECT DISTINCT LTRIM(RTRIM(x.i.value('.', 'varchar(20)')))
    FROM (SELECT CAST('<i>' + REPLACE(@CALLPHONES, ',', '</i><i>') + '</i>' AS xml) AS d) t
    CROSS APPLY t.d.nodes('/i') AS x(i)
    WHERE LTRIM(RTRIM(x.i.value('.', 'varchar(20)'))) <> '';

    SELECT @CNT = COUNT(*) FROM @phones;
    IF @CNT = 0 BEGIN
        SET @RET_NO = -3;  SET @RET_MSG = '수신번호가 없습니다.';
        RETURN;
    END

    SET @COST = @UNIT * @CNT;
    IF @COST > ISNULL(@AVB_AMT, 0) BEGIN
        SET @RET_NO = -1;  SET @RET_MSG = '발송 금액이 부족합니다.';
        EXEC [dbo].[SP_SMS_TRACKING_SP_INSERT] @P_ID, @SHOP_ID, @SMS_DT, @INPUT_DT,
             '[SP_SMS_SEND_SUREM_CDPOS_BULK]', @SUSER_ID, @RET_MSG, @RET_NO;
        RETURN;
    END

    BEGIN TRY
        BEGIN TRAN;

        INSERT INTO SUREData
        (USERCODE, REQNAME, REQPHONE, CALLNAME, CALLPHONE, SUBJECT, MSG, REQTIME, RESULT, KIND,
         BIZTYPE, YELLOWID_KEY, TEMPLATECODE, RESEND, IMAGE_URL, P_ID, SHOP_ID, SMS_DT, UNITCOST,
         TEMPLATE_TITLE, DEPTCODE, COUNTRY, FKCONTENT, MEDIATYPE, AGENT_FLAG,
         BUTTON_NAME, BUTTON_URL, RETEXT,
         BTN_TYPE_01, BTN_NM_01, BTN_01_URL_01, BTN_01_URL_02,
         BTN_TYPE_02, BTN_NM_02, BTN_02_URL_01, BTN_02_URL_02,
         BTN_TYPE_03, BTN_NM_03, BTN_03_URL_01, BTN_03_URL_02,
         BTN_TYPE_04, BTN_NM_04, BTN_04_URL_01, BTN_04_URL_02,
         BTN_TYPE_05, BTN_NM_05, BTN_05_URL_01, BTN_05_URL_02,
         ETC1, ETC2, ETC3, ETC4, ETC5)
        SELECT @USERCODE, @REQNAME, @REQPHONE, '', p.callphone, @SUBJECT, @MSG, @REQTIME, @RESULT, @KIND,
               @BIZTYPE, @YELLOWID_KEY, @TEMPLATECODE, @RESEND, @IMAGE_URL, @P_ID, @SHOP_ID, @SMS_DT, @UNIT,
               @TEMPLATE_TITLE, @DEPTCODE, @COUNTRY, @FKCONTENT, @MEDIATYPE, @AGENT_FLAG,
               @BUTTON_NAME, @BUTTON_URL, @RETEXT,
               @BTN_TYPE_01, @BTN_NM_01, @BTN_01_URL_01, @BTN_01_URL_02,
               @BTN_TYPE_02, @BTN_NM_02, @BTN_02_URL_01, @BTN_02_URL_02,
               @BTN_TYPE_03, @BTN_NM_03, @BTN_03_URL_01, @BTN_03_URL_02,
               @BTN_TYPE_04, @BTN_NM_04, @BTN_04_URL_01, @BTN_04_URL_02,
               @BTN_TYPE_05, @BTN_NM_05, @BTN_05_URL_01, @BTN_05_URL_02,
               @ETC1, @ETC2, @ETC3, @ETC4, @ETC5
          FROM @phones p;

        UPDATE SMS_SHOP
           SET S_SMS_USE_AMT = ISNULL(S_SMS_USE_AMT, 0) + @COST,
               S_SMS_AVB_AMT = ISNULL(S_SMS_AVB_AMT, 0) - @COST
         WHERE P_ID = @P_ID AND SHOP_ID = @SHOP_ID;

        COMMIT;
        SET @RET_NO = 0;  SET @RET_MSG = '발송 완료';  SET @SENT_CNT = @CNT;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;
        SET @RET_NO  = ISNULL(ERROR_NUMBER(), -99);
        SET @RET_MSG = ERROR_MESSAGE();
        SET @SENT_CNT = 0;
        BEGIN TRY
            EXEC [dbo].[SP_SMS_TRACKING_SP_INSERT] @P_ID, @SHOP_ID, @SMS_DT, @INPUT_DT,
                 '[SP_SMS_SEND_SUREM_CDPOS_BULK]', @SUSER_ID, @RET_MSG, @RET_NO;
        END TRY BEGIN CATCH END CATCH
    END CATCH
END
GO


/* ============================================================================
   [호출 예시]
   ----------------------------------------------------------------------------
   -- ① 기존 positional 호출 (WebCC surem_send_db._exec_sp — 무수정 동작)
   DECLARE @ret_no INT = 0, @ret_msg VARCHAR(2000) = '';
   EXEC dbo.SP_SMS_SEND_SUREM_CDPOS
        'CUBET','SHOP1','○○점','0212345678','홍길동','01012345678','',
        '테스트','00000000000000','0','S','','','','','','','','','ADMIN',GETDATE(),
        @ret_no OUTPUT, @ret_msg OUTPUT;
   SELECT @ret_no, @ret_msg;

   -- ② v2 named 호출 (CubeStation — 알림톡 + 강조표기 타이틀)
   DECLARE @r INT = 0, @m VARCHAR(2000) = '';
   EXEC dbo.SP_SMS_SEND_SUREM_CDPOS
        @P_ID='CUBET', @SHOP_ID='SHOP1', @REQNAME='○○점', @REQPHONE='0212345678',
        @CALLNAME='', @CALLPHONE='01012345678', @SUBJECT='', @MSG='주문이 접수되었습니다.',
        @REQTIME='00000000000000', @RESULT='0', @KIND='T', @BIZTYPE='at',
        @YELLOWID_KEY='<40자리 발신프로필키>', @TEMPLATECODE='bsn_odr', @RESEND='',
        @BUTTON_NAME='', @BUTTON_URL='', @RETEXT='', @IMAGE_URL='',
        @SUSER_ID='CDPOS', @INPUT_DT=GETDATE(),
        @RET_NO=@r OUTPUT, @RET_MSG=@m OUTPUT,
        @TEMPLATE_TITLE='42', @ETC1='20260727', @ETC2='42';
   SELECT @r, @m;
   ============================================================================ */
