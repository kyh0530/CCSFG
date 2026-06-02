/* =============================================================
   근태 기초정보 기본 마스터 (ALL/ALL/ALL) 초기 데이터
   =============================================================
   대상 테이블 : SUSER_WORK_SKD
   PK          : (H_ID, S_ID, SHOP_ID, SUWS_ID)
   목적        : '근태 기초정보 등록' 화면의 [기본마스터 불러오기] 버튼이
                 H_ID='ALL' AND S_ID='ALL' AND SHOP_ID='ALL'의 row를 복사해 옴.
                 이 row가 없으면 alert "기본 마스터 데이터가 없습니다." 표시.

   실행 위치   : 운영/개발 대상 DB 서버 각각
   주의        : Claude Code는 파일만 작성. 운영DB는 본인이 직접 실행.
   재실행 안전 : IF NOT EXISTS로 이미 등록된 SUWS_ID는 건너뜀(idempotent).

   ── 컬럼 의미 ───────────────────────────────────────────────
   SUWS_ST       T=시간제 / A=전일 / I=입사 / O=퇴사 / D=이동 / X=시스템 / B=기타
   SUWS_FM_TM    배정 시작시간 datetime ('1900-01-01 HH:MM:00') – NULL=시간 없는 시프트
   SUWS_TO_TM    배정 종료시간 datetime
   SUWS_WORK_DAY 근무일 환산 (1.0=전일, 0.5=반차, 0.0=미근무)
   SUWS_PAY_YN   급여 계산 포함 여부
   SUWS_DP_YN    캘린더 표시 여부 (N이면 SuserWorkMon 팔레트에 안 뜸)
   SUWS_TIME_MOD_YN 일별 배정 시 시간 수동 수정 허용 여부
   SUWS_DP_COLOR / SUWS_DP_COLOR_TEXT
       PB BGR int 포맷 (= Blue*65536 + Green*256 + Red). 흰색=16777215, 검정=0.

   ── 색상값 산출 참고 (이미 계산되어 아래 VALUES에 박혀 있음) ──
   노란 bg #FEF3C7=13104126   / 글자 #92400E=934034
   보라 bg #F3E8FF=16771315   / 글자 #6B21A8=11018603
   빨강 bg #FEE2E2=14869246   / 글자 #991B1B=1776537
   초록 bg #D1FAE5=15071953   / 글자 #065F46=4611846
   회색 bg #F3F4F6=16184563   / 글자 #374151=5325111
   진적 bg #FECACA=13290238   / 글자 #7F1D1D=1908095
   파랑 bg #DBEAFE=16706267   / 글자 #1E40AF=11485214
   흰   bg          16777215  / 글자          0

   ============================================================= */

SET NOCOUNT ON;

DECLARE @h_id    VARCHAR(20) = 'ALL';
DECLARE @s_id    VARCHAR(20) = 'ALL';
DECLARE @shop_id VARCHAR(20) = 'ALL';
DECLARE @user    VARCHAR(20) = 'ADMIN';

/* ── 공통 INSERT 매크로 패턴 ──
   IF NOT EXISTS (...) INSERT 로 각 시프트 등록.
   PK 충돌 없이 재실행 가능. ────────────────────────────────── */

/* 1. 오픈 (07:00-12:00, 시간제, 노란) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00001')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00001',
        '오픈', '오픈', 'T',
        '1900-01-01 07:00:00', '1900-01-01 12:00:00',
        1.0, 'Y', 'Y', 'Y',
        13104126, 934034,
        'Y', '', 10, @user, GETDATE());

/* 2. 미들 (11:00-16:00, 시간제, 보라) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00002')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00002',
        '미들', '미들', 'T',
        '1900-01-01 11:00:00', '1900-01-01 16:00:00',
        1.0, 'Y', 'Y', 'Y',
        16771315, 11018603,
        'Y', '', 20, @user, GETDATE());

/* 3. 마감 (16:00-22:00, 시간제, 빨강) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00003')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00003',
        '마감', '마감', 'T',
        '1900-01-01 16:00:00', '1900-01-01 22:00:00',
        1.0, 'Y', 'Y', 'Y',
        14869246, 1776537,
        'Y', '', 30, @user, GETDATE());

/* 4. 전일 (09:00-18:00, 전일제, 초록) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00004')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00004',
        '전일', '전일', 'A',
        '1900-01-01 09:00:00', '1900-01-01 18:00:00',
        1.0, 'Y', 'N', 'Y',
        15071953, 4611846,
        'Y', '', 40, @user, GETDATE());

/* 5. 주휴 (시간 없음, 기타, 회색) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00005')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00005',
        '주휴', '주휴', 'B',
        NULL, NULL,
        1.0, 'Y', 'N', 'Y',
        16184563, 5325111,
        'Y', '', 50, @user, GETDATE());

/* 6. 연차 (시간 없음, 기타, 회색) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00006')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00006',
        '연차', '연차', 'B',
        NULL, NULL,
        1.0, 'Y', 'N', 'Y',
        16184563, 5325111,
        'Y', '', 60, @user, GETDATE());

/* 7. 반차오전 (09:00-13:00, 기타, 회색) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00007')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00007',
        '반차오전', '오반', 'B',
        '1900-01-01 09:00:00', '1900-01-01 13:00:00',
        0.5, 'Y', 'N', 'Y',
        16184563, 5325111,
        'Y', '', 70, @user, GETDATE());

/* 8. 반차오후 (13:00-18:00, 기타, 회색) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00008')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00008',
        '반차오후', '후반', 'B',
        '1900-01-01 13:00:00', '1900-01-01 18:00:00',
        0.5, 'Y', 'N', 'Y',
        16184563, 5325111,
        'Y', '', 80, @user, GETDATE());

/* 9. 병가 (시간 없음, 기타, 진적) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00009')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00009',
        '병가', '병가', 'B',
        NULL, NULL,
        0.0, 'N', 'N', 'Y',
        13290238, 1908095,
        'Y', '', 90, @user, GETDATE());

/* 10. 공가 (시간 없음, 기타, 파랑) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00010')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00010',
        '공가', '공가', 'B',
        NULL, NULL,
        1.0, 'Y', 'N', 'Y',
        16706267, 11485214,
        'Y', '', 100, @user, GETDATE());

/* 11. 결근 (시간 없음, 기타, 진적) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00011')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00011',
        '결근', '결근', 'B',
        NULL, NULL,
        0.0, 'N', 'N', 'Y',
        13290238, 1908095,
        'Y', '', 110, @user, GETDATE());

/* 12. 입사 (입사, 흰) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00012')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00012',
        '입사', '입사', 'I',
        NULL, NULL,
        0.0, 'N', 'N', 'N',
        16777215, 0,
        'Y', '', 120, @user, GETDATE());

/* 13. 퇴사 (퇴사, 흰) */
IF NOT EXISTS (SELECT 1 FROM SUSER_WORK_SKD WITH(NOLOCK)
                WHERE H_ID=@h_id AND S_ID=@s_id AND SHOP_ID=@shop_id AND SUWS_ID='S00013')
INSERT INTO SUSER_WORK_SKD
    (H_ID, S_ID, SHOP_ID, SUWS_ID,
     SUWS_NM, SUWS_PRT_NM, SUWS_ST,
     SUWS_FM_TM, SUWS_TO_TM,
     SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_TIME_MOD_YN, SUWS_DP_YN,
     SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT,
     LIVE_YN, MEMO, SORT_NO, CRET_USRID, CRET_DT)
VALUES (@h_id, @s_id, @shop_id, 'S00013',
        '퇴사', '퇴사', 'O',
        NULL, NULL,
        0.0, 'N', 'N', 'N',
        16777215, 0,
        'Y', '', 130, @user, GETDATE());

/* ── 확인 ───────────────────────────────────────────────── */
SELECT SUWS_ID, SUWS_NM, SUWS_ST,
       CONVERT(VARCHAR(5), SUWS_FM_TM, 108) AS FM,
       CONVERT(VARCHAR(5), SUWS_TO_TM, 108) AS TO_,
       SUWS_WORK_DAY, SUWS_PAY_YN, SUWS_DP_YN,
       SUWS_DP_COLOR, SUWS_DP_COLOR_TEXT, SORT_NO
  FROM SUSER_WORK_SKD WITH(NOLOCK)
 WHERE H_ID = @h_id AND S_ID = @s_id AND SHOP_ID = @shop_id
 ORDER BY SORT_NO;
