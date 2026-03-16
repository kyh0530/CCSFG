-- =====================================================
-- 데이파트 표준 마스터 INSERT
-- 본사에 마스터가 없는 경우 이 SQL로 표준 데이터 생성
-- h_id = 'ALL', s_id = 'ALL', shop_id = 'ALL'
-- =====================================================

-- ─────────────────────────────────────────────────────
-- 1. SHOP_TM_MINOR (데이파트 소분류 - 5개)
-- ─────────────────────────────────────────────────────
-- 기존 ALL 데이터 삭제 (있으면)
DELETE FROM SHOP_TM_MINOR WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND SHOP_ID = 'ALL';

INSERT INTO SHOP_TM_MINOR (H_ID, S_ID, B_ID, SHOP_ID, TMMR_ID, TMMR_NM, LIVE_YN, IF_ID, MEMO, INFO, SORT_NO, CRET_USRID, CRET_DT)
VALUES
('ALL', 'ALL', NULL, 'ALL', '01', '조식',     'Y', NULL, NULL, NULL, 10, 'SYSTEM', GETDATE()),
('ALL', 'ALL', NULL, 'ALL', '02', '점심',     'Y', NULL, NULL, NULL, 20, 'SYSTEM', GETDATE()),
('ALL', 'ALL', NULL, 'ALL', '03', '오후간식', 'Y', NULL, NULL, NULL, 30, 'SYSTEM', GETDATE()),
('ALL', 'ALL', NULL, 'ALL', '04', '석식',     'Y', NULL, NULL, NULL, 40, 'SYSTEM', GETDATE()),
('ALL', 'ALL', NULL, 'ALL', '05', '심야',     'Y', NULL, NULL, NULL, 50, 'SYSTEM', GETDATE());


-- ─────────────────────────────────────────────────────
-- 2. SHOP_TM (시간대 마스터 - 24시간)
--    TM_ID  : 1~24 (1=00시, 2=01시, ... 24=23시)
--    TM_NM  : '00시', '01시', ... '23시'
--    TMMR_ID: 데이파트 소분류 연결
--      01(조식)   = 06~10시  → TM_ID 7~11
--      02(점심)   = 11~13시  → TM_ID 12~14
--      03(오후)   = 14~16시  → TM_ID 15~17
--      04(석식)   = 17~21시  → TM_ID 18~22
--      05(심야)   = 22~05시  → TM_ID 23,24,1~6
-- ─────────────────────────────────────────────────────
-- 기존 ALL 데이터 삭제 (있으면)
DELETE FROM SHOP_TM WHERE H_ID = 'ALL' AND S_ID = 'ALL' AND SHOP_ID = 'ALL';

INSERT INTO SHOP_TM (H_ID, S_ID, B_ID, SHOP_ID, TM_ID, TM_NM, TMMR_ID, TM_FM_TM, TM_TO_TM, LIVE_YN, IF_ID, MEMO, INFO, SORT_NO, CRET_USRID, CRET_DT)
VALUES
-- 심야 (00~05시)
('ALL','ALL',NULL,'ALL', '01',  '00시', '05', '000000', '005959', 'Y', NULL, NULL, NULL,  1, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '02',  '01시', '05', '010000', '015959', 'Y', NULL, NULL, NULL,  2, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '03',  '02시', '05', '020000', '025959', 'Y', NULL, NULL, NULL,  3, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '04',  '03시', '05', '030000', '035959', 'Y', NULL, NULL, NULL,  4, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '05',  '04시', '05', '040000', '045959', 'Y', NULL, NULL, NULL,  5, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '06',  '05시', '05', '050000', '055959', 'Y', NULL, NULL, NULL,  6, 'SYSTEM', GETDATE()),

-- 조식 (06~10시)
('ALL','ALL',NULL,'ALL', '07',  '06시', '01', '060000', '065959', 'Y', NULL, NULL, NULL,  7, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '08',  '07시', '01', '070000', '075959', 'Y', NULL, NULL, NULL,  8, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '09',  '08시', '01', '080000', '085959', 'Y', NULL, NULL, NULL,  9, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '10', '09시', '01', '090000', '095959', 'Y', NULL, NULL, NULL, 10, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '11', '10시', '01', '100000', '105959', 'Y', NULL, NULL, NULL, 11, 'SYSTEM', GETDATE()),

-- 점심 (11~13시)
('ALL','ALL',NULL,'ALL', '12', '11시', '02', '110000', '115959', 'Y', NULL, NULL, NULL, 12, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '13', '12시', '02', '120000', '125959', 'Y', NULL, NULL, NULL, 13, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '14', '13시', '02', '130000', '135959', 'Y', NULL, NULL, NULL, 14, 'SYSTEM', GETDATE()),

-- 오후간식 (14~16시)
('ALL','ALL',NULL,'ALL', '15', '14시', '03', '140000', '145959', 'Y', NULL, NULL, NULL, 15, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '16', '15시', '03', '150000', '155959', 'Y', NULL, NULL, NULL, 16, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '17', '16시', '03', '160000', '165959', 'Y', NULL, NULL, NULL, 17, 'SYSTEM', GETDATE()),

-- 석식 (17~21시)
('ALL','ALL',NULL,'ALL', '18', '17시', '04', '170000', '175959', 'Y', NULL, NULL, NULL, 18, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '19', '18시', '04', '180000', '185959', 'Y', NULL, NULL, NULL, 19, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '20', '19시', '04', '190000', '195959', 'Y', NULL, NULL, NULL, 20, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '21', '20시', '04', '200000', '205959', 'Y', NULL, NULL, NULL, 21, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '22', '21시', '04', '210000', '215959', 'Y', NULL, NULL, NULL, 22, 'SYSTEM', GETDATE()),

-- 심야 (22~23시)
('ALL','ALL',NULL,'ALL', '23', '22시', '05', '220000', '225959', 'Y', NULL, NULL, NULL, 23, 'SYSTEM', GETDATE()),
('ALL','ALL',NULL,'ALL', '24', '23시', '05', '230000', '235959', 'Y', NULL, NULL, NULL, 24, 'SYSTEM', GETDATE());


-- ─────────────────────────────────────────────────────
-- 확인 쿼리
-- ─────────────────────────────────────────────────────
SELECT 
    tm.TM_ID, tm.TM_NM, tm.TMMR_ID, tmm.TMMR_NM,
    tm.TM_FM_TM, tm.TM_TO_TM, tm.SORT_NO
FROM SHOP_TM tm WITH(NOLOCK)
JOIN SHOP_TM_MINOR tmm WITH(NOLOCK)
  ON tm.H_ID = tmm.H_ID AND tm.S_ID = tmm.S_ID 
 AND tm.SHOP_ID = tmm.SHOP_ID AND tm.TMMR_ID = tmm.TMMR_ID
WHERE tm.H_ID = 'ALL' AND tm.S_ID = 'ALL' AND tm.SHOP_ID = 'ALL'
ORDER BY tm.SORT_NO;

/*
결과 예시:
TM_ID  TM_NM  TMMR_ID  TMMR_NM   TM_FM_TM  TM_TO_TM  SORT_NO
-----  -----  -------  --------  --------  --------  -------
1      00시   05       심야       000000    005959    1
2      01시   05       심야       010000    015959    2
...
7      06시   01       조식       060000    065959    7
8      07시   01       조식       070000    075959    8
...
12     11시   02       점심       110000    115959    12
13     12시   02       점심       120000    125959    13
14     13시   02       점심       130000    135959    14
15     14시   03       오후간식   140000    145959    15
...
18     17시   04       석식       170000    175959    18
...
23     22시   05       심야       220000    225959    23
24     23시   05       심야       230000    235959    24
*/
