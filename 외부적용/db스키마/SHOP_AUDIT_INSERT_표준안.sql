-- ============================================================
-- 외식업 매장점검 체크리스트 표준안 INSERT
-- H_ID='ALL', S_ID='ALL', SHOP_ID='ALL'
-- 실행 전 기존 ALL/ALL 데이터가 있다면 주의
-- ============================================================

USE [CUBECENTER]
GO

-- ************************************************************
-- 1. SHOP_AUDIT_MAJOR (대분류 7개)
-- ************************************************************
-- SAMJ_TIME_YN, SAMJ_DAY_YN, SAMJ_WEEK_YN, SAMJ_MONTH_YN
INSERT INTO SHOP_AUDIT_MAJOR (H_ID, S_ID, SHOP_ID, SAMJ_ID, SAMJ_NM, SAMJ_TIME_YN, SAMJ_DAY_YN, SAMJ_WEEK_YN, SAMJ_MONTH_YN, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','J00001','위생/식품안전', 'N','Y','Y','Y','Y', 1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00002','홀/객석 관리',  'N','Y','Y','Y','Y', 2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00003','주방/BAR 관리', 'N','Y','Y','Y','Y', 3,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00004','서비스/접객',   'N','Y','N','Y','Y', 4,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00005','직원/복장',     'N','Y','N','N','Y', 5,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00006','시설/안전',     'N','N','Y','Y','Y', 6,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00007','운영/행정',     'N','N','N','Y','Y', 7,'SYSTEM',GETDATE());
GO


-- ************************************************************
-- 2. SHOP_AUDIT_MINOR (소분류 18개)
-- ************************************************************
-- SAMR_TIME_YN, SAMR_DAY_YN, SAMR_WEEK_YN, SAMR_MONTH_YN
INSERT INTO SHOP_AUDIT_MINOR (H_ID, S_ID, SHOP_ID, SAMJ_ID, SAMR_ID, SAMR_NM, SAMR_TIME_YN, SAMR_DAY_YN, SAMR_WEEK_YN, SAMR_MONTH_YN, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
-- J00001 위생/식품안전
('ALL','ALL','ALL','J00001','R00001','식재료 관리',    'N','Y','Y','Y','Y', 1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00001','R00002','개인위생',       'N','Y','Y','Y','Y', 2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00001','R00003','교차오염 방지',  'N','Y','Y','N','Y', 3,'SYSTEM',GETDATE()),
-- J00002 홀/객석 관리
('ALL','ALL','ALL','J00002','R00004','출입구/외부',    'N','Y','Y','N','Y', 1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00002','R00005','홀/테이블',      'N','Y','Y','Y','Y', 2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00002','R00006','화장실',         'N','Y','Y','N','Y', 3,'SYSTEM',GETDATE()),
-- J00003 주방/BAR 관리
('ALL','ALL','ALL','J00003','R00007','조리 구역',      'N','Y','Y','Y','Y', 1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00003','R00008','장비/기기',      'N','Y','Y','Y','Y', 2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00003','R00009','식기/기물',      'N','Y','Y','N','Y', 3,'SYSTEM',GETDATE()),
-- J00004 서비스/접객
('ALL','ALL','ALL','J00004','R00010','고객 응대',      'N','Y','N','Y','Y', 1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00004','R00011','서비스 시간',    'N','Y','N','Y','Y', 2,'SYSTEM',GETDATE()),
-- J00005 직원/복장
('ALL','ALL','ALL','J00005','R00012','복장/위생',      'N','Y','N','N','Y', 1,'SYSTEM',GETDATE()),
-- J00006 시설/안전
('ALL','ALL','ALL','J00006','R00013','전기/가스/수도', 'N','N','Y','Y','Y', 1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00006','R00014','소방/안전',      'N','N','Y','Y','Y', 2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00006','R00015','외부 시설',      'N','N','Y','Y','Y', 3,'SYSTEM',GETDATE()),
-- J00007 운영/행정
('ALL','ALL','ALL','J00007','R00016','서류/인허가',    'N','N','N','Y','Y', 1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00007','R00017','재고/발주',      'N','N','N','Y','Y', 2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','J00007','R00018','POS/운영',       'N','N','N','Y','Y', 3,'SYSTEM',GETDATE());
GO


-- ************************************************************
-- 3. SHOP_AUDIT (점검항목)
--    SAMR_ID = 소분류 연결, SA_ST = 점검유형, SA_NO = 항목번호(전체 유니크)
-- ************************************************************

-- ────────────────────────────────────────
-- R00001 식재료 관리
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00001','D', 1,'냉장고 온도가 0~5℃ 범위 내에 유지되고 있는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00001','D', 2,'냉동고 온도가 -18℃ 이하로 유지되고 있는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00001','D', 3,'유통기한이 지난 식재료가 없는가?','Y',3,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00001','D', 4,'선입선출(FIFO) 원칙대로 식재료가 보관되어 있는가?','Y',4,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00001','D', 5,'해동된 식재료가 적정 온도에서 관리되고 있는가?','Y',5,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00001','W', 6,'식재료 보관 용기에 품명·일자 라벨이 부착되어 있는가?','Y',6,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00001','M', 7,'식재료 입고 시 검수 기록이 작성되고 있는가?','Y',7,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00002 개인위생
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00002','D', 8,'조리 직원이 위생모·위생장갑을 착용하고 있는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00002','D', 9,'손 소독제가 비치되어 있고 사용 가능한 상태인가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00002','D',10,'직원이 조리 전·화장실 사용 후 손 세정을 실시하고 있는가?','Y',3,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00002','W',11,'직원 건강 상태 확인(발열·소화기 증상)이 이루어지고 있는가?','Y',4,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00002','M',12,'직원 건강검진서(보건증)가 유효기간 내인가?','Y',5,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00003 교차오염 방지
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00003','D',13,'생고기·해산물과 조리된 음식이 분리 보관되어 있는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00003','D',14,'칼·도마가 용도별(육류·채소·생선)로 구분 사용되고 있는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00003','W',15,'행주·스펀지가 정기적으로 소독·교체되고 있는가?','Y',3,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00004 출입구/외부
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00004','D',16,'매장 입구·간판이 깨끗하고 조명이 정상 작동하는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00004','D',17,'출입문·유리창에 얼룩이나 오염이 없는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00004','D',18,'외부 테이블·의자가 정리되어 있고 깨끗한가?','Y',3,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00004','W',19,'매장 외부 인도·주차장에 쓰레기가 없는가?','Y',4,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00005 홀/테이블
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00005','D',20,'테이블·의자가 흔들림 없이 안정적이고 깨끗한가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00005','D',21,'테이블 위 양념통·냅킨 등 비품이 청결하게 세팅되어 있는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00005','D',22,'바닥에 음식물·쓰레기가 없고 깨끗한가?','Y',3,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00005','D',23,'메뉴판(또는 태블릿 메뉴)이 깨끗하고 최신 가격이 반영되어 있는가?','Y',4,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00005','W',24,'벽면·천장에 거미줄·얼룩·곰팡이가 없는가?','Y',5,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00005','M',25,'조명 기구가 전부 정상 작동하고 밝기가 적절한가?','Y',6,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00006 화장실
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00006','D',26,'화장실 변기·세면대가 청결한가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00006','D',27,'비누·핸드타올·화장지가 충분히 비치되어 있는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00006','D',28,'화장실에서 악취가 나지 않는가?','Y',3,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00006','D',29,'화장실 바닥에 물기가 없고 깨끗한가?','Y',4,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00006','W',30,'환기팬·배수구가 정상 작동하는가?','Y',5,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00007 조리 구역
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00007','D',31,'조리대·싱크대 표면이 세정되어 있고 물기가 없는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00007','D',32,'조리 후 즉시 정리·청소가 이루어지고 있는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00007','D',33,'쓰레기통이 넘치지 않고 뚜껑이 닫혀 있는가?','Y',3,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00007','W',34,'후드·환기 필터에 기름때가 과도하게 쌓여 있지 않은가?','Y',4,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00007','W',35,'배수구에 음식물 찌꺼기가 막혀 있지 않은가?','Y',5,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00007','M',36,'방충·방서 조치가 적절히 이루어지고 있는가? (해충 흔적 없음)','Y',6,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00008 장비/기기
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00008','D',37,'에스프레소 머신·그라인더 등 BAR 기기가 정상 작동하는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00008','D',38,'가스레인지·오븐 등 조리 기기가 정상 작동하는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00008','W',39,'냉장/냉동 장비 외부가 청결하고 패킹 상태가 양호한가?','Y',3,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00008','W',40,'제빙기 내부가 청결하고 얼음에 이물질이 없는가?','Y',4,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00008','M',41,'정수기 필터 교체 주기를 준수하고 있는가?','Y',5,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00008','M',42,'가스 배관·밸브 연결부에 누출이 없는가?','Y',6,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00009 식기/기물
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00009','D',43,'식기·컵·수저가 세척 후 물기 없이 건조되어 보관되어 있는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00009','D',44,'깨지거나 이가 빠진 식기가 사용되고 있지 않은가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00009','W',45,'식기세척기 내부 청소 및 세제 잔여물 점검이 되었는가?','Y',3,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00010 고객 응대
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00010','D',46,'직원이 고객 입장 시 인사(환영 멘트)를 하고 있는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00010','D',47,'주문 접수 시 정확하게 확인(복창)하고 있는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00010','D',48,'음식 서빙 시 메뉴명을 안내하고 있는가?','Y',3,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00010','M',49,'고객 불만/클레임 처리 절차를 직원이 숙지하고 있는가?','Y',4,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00011 서비스 시간
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00011','D',50,'주문 후 음식이 적정 시간 내에 제공되고 있는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00011','D',51,'빈 그릇·잔이 적시에 수거되고 있는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00011','M',52,'피크타임 대비 인력 배치가 적절한가?','Y',3,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00012 복장/위생
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00012','D',53,'유니폼이 깨끗하고 단정하게 착용되어 있는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00012','D',54,'명찰을 착용하고 있는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00012','D',55,'과도한 액세서리(반지·팔찌 등)를 착용하지 않았는가?','Y',3,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00012','D',56,'머리카락이 단정하게 정리되어 있는가? (조리 시 위생모 착용)','Y',4,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00012','D',57,'손톱이 짧게 정리되어 있고 매니큐어를 하지 않았는가?','Y',5,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00013 전기/가스/수도
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00013','W',58,'전기 배선·콘센트에 이상(과열·손상)이 없는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00013','W',59,'가스 차단 밸브 위치를 직원이 알고 있는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00013','M',60,'누수가 발생하는 곳이 없는가? (싱크·화장실·천장)','Y',3,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00014 소방/안전
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00014','W',61,'소화기가 지정 위치에 있고 사용 가능한 상태인가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00014','W',62,'비상구 표시등이 점등되어 있고 비상구 앞이 막혀 있지 않은가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00014','M',63,'소화기 점검 유효기간이 경과하지 않았는가?','Y',3,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00014','M',64,'비상 대피 동선을 직원이 숙지하고 있는가?','Y',4,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00015 외부 시설
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00015','W',65,'에어컨·난방기가 정상 작동하는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00015','M',66,'간판·외부 조명에 파손이나 불량이 없는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00015','M',67,'흡연 구역이 지정되어 있고 관리되고 있는가?','Y',3,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00016 서류/인허가
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00016','M',68,'영업신고증이 매장 내에 게시되어 있는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00016','M',69,'원산지 표시가 메뉴판·게시판에 정확히 표기되어 있는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00016','M',70,'영양성분 표시(해당 시) 의무를 준수하고 있는가?','Y',3,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00016','M',71,'CCTV 안내 표지판이 부착되어 있는가?','Y',4,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00017 재고/발주
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00017','M',72,'재고 실사가 이번 달에 실시되었는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00017','M',73,'폐기 처리 기록이 작성되고 있는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00017','M',74,'주요 식자재 안전재고 수준이 유지되고 있는가?','Y',3,'SYSTEM',GETDATE());
GO

-- ────────────────────────────────────────
-- R00018 POS/운영
-- ────────────────────────────────────────
INSERT INTO SHOP_AUDIT (H_ID, S_ID, SHOP_ID, SAMR_ID, SA_ST, SA_NO, SA_NM, LIVE_YN, SORT_NO, CRET_USRID, CRET_DT) VALUES
('ALL','ALL','ALL','R00018','M',75,'POS 메뉴·가격이 최신 상태로 등록되어 있는가?','Y',1,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00018','M',76,'카드 단말기·QR 결제가 정상 작동하는가?','Y',2,'SYSTEM',GETDATE()),
('ALL','ALL','ALL','R00018','M',77,'매장 영업시간 안내가 정확히 게시되어 있는가?','Y',3,'SYSTEM',GETDATE());
GO


-- ************************************************************
-- 검증 쿼리
-- ************************************************************
SELECT '대분류(MAJOR)' AS 구분, COUNT(*) AS 건수 FROM SHOP_AUDIT_MAJOR WITH(NOLOCK) WHERE H_ID='ALL' AND S_ID='ALL'
UNION ALL
SELECT '소분류(MINOR)', COUNT(*) FROM SHOP_AUDIT_MINOR WITH(NOLOCK) WHERE H_ID='ALL' AND S_ID='ALL'
UNION ALL
SELECT '점검항목(AUDIT) 전체', COUNT(*) FROM SHOP_AUDIT WITH(NOLOCK) WHERE H_ID='ALL' AND S_ID='ALL'
UNION ALL
SELECT '  - 일일(D)', COUNT(*) FROM SHOP_AUDIT WITH(NOLOCK) WHERE H_ID='ALL' AND S_ID='ALL' AND SA_ST='D'
UNION ALL
SELECT '  - 주간(W)', COUNT(*) FROM SHOP_AUDIT WITH(NOLOCK) WHERE H_ID='ALL' AND S_ID='ALL' AND SA_ST='W'
UNION ALL
SELECT '  - 월간(M)', COUNT(*) FROM SHOP_AUDIT WITH(NOLOCK) WHERE H_ID='ALL' AND S_ID='ALL' AND SA_ST='M';
GO
