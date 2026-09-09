-- ============================================================
-- 모바일 출퇴근 - 기기 고유번호(UUID) 컬럼 추가
-- 작성일: 2026-09-07
-- 적용: 사용자가 직접 운영 DB에 1회 실행 (Claude는 실행하지 않음)
--
-- 배경
--   기존 SUW_FM_DEV / SUW_TO_DEV 는 "<지문해시>|<User-Agent>" 형식으로,
--   UA + 언어 + 화면크기 + 타임존을 해시한 값이다. 그래서
--     - 같은 폰이라도 브라우저나 OS가 업데이트되면 값이 바뀌고
--     - 다른 폰이라도 기종과 버전이 같으면 값이 같아진다.
--   기기를 정확히 식별하려면 폰마다 한 번만 발급해 저장해두는 고유번호가 필요하다.
--
--   모바일 근태 화면이 최초 접속 때 UUID를 만들어 폰 저장소에 보관하고,
--   출퇴근을 찍을 때마다 함께 보낸다. 그 값을 여기에 저장한다.
--   (브라우저 저장소를 지우면 새 번호가 발급되는 한계는 있다)
-- ============================================================

-- 출근 시 기기 고유번호
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_FM_DEVID')
    ALTER TABLE SUSER_WORK ADD SUW_FM_DEVID VARCHAR(40) NULL;
GO

-- 퇴근 시 기기 고유번호
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SUSER_WORK') AND name = 'SUW_TO_DEVID')
    ALTER TABLE SUSER_WORK ADD SUW_TO_DEVID VARCHAR(40) NULL;
GO


-- ============================================================
-- 컬럼 설명 (SSMS 에서 바로 보이도록)
-- ============================================================
IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_FM_DEVID', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'출근을 찍은 기기의 고유번호(UUID). 근태 화면 최초 접속 때 폰에서 발급해 저장소에 보관하는 값. 브라우저나 OS를 업데이트해도 바뀌지 않아 SUW_FM_DEV(지문해시)보다 정확하다. 폰 저장소를 지우면 새 값이 발급된다.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_DEVID';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'출근을 찍은 기기의 고유번호(UUID). 근태 화면 최초 접속 때 폰에서 발급해 저장소에 보관하는 값. 브라우저나 OS를 업데이트해도 바뀌지 않아 SUW_FM_DEV(지문해시)보다 정확하다. 폰 저장소를 지우면 새 값이 발급된다.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_FM_DEVID';
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.extended_properties
     WHERE major_id = OBJECT_ID('SUSER_WORK')
       AND minor_id = COLUMNPROPERTY(OBJECT_ID('SUSER_WORK'), 'SUW_TO_DEVID', 'ColumnId')
       AND name = 'MS_Description'
)
    EXEC sp_addextendedproperty 'MS_Description', N'퇴근을 찍은 기기의 고유번호(UUID). 의미는 SUW_FM_DEVID 와 동일.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_DEVID';
ELSE
    EXEC sp_updateextendedproperty 'MS_Description', N'퇴근을 찍은 기기의 고유번호(UUID). 의미는 SUW_FM_DEVID 와 동일.',
         'SCHEMA', 'dbo', 'TABLE', 'SUSER_WORK', 'COLUMN', 'SUW_TO_DEVID';
GO

/* 확인용
SELECT TOP 20 SUW_DT, SUSER_ID, SUW_FM_TM, SUW_FM_DEVID, SUW_FM_DEV
  FROM SUSER_WORK WITH(NOLOCK)
 WHERE SUW_FM_DEVID IS NOT NULL
 ORDER BY SUW_DT DESC;
*/
