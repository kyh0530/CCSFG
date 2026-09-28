/* =============================================================
   경상비 기본 마스터 (ALL/ALL/ALL) 초기 데이터
   =============================================================
   대상 테이블 : EXPENSE_MINOR (분류)  PK (H_ID, S_ID, SHOP_ID, EPSMR_ID)
                 EXPENSE       (계정)  PK (H_ID, S_ID, SHOP_ID, EPS_ID)
   목적        : '경상비 계정 등록' 화면의 [기본마스터 불러오기] 버튼이
                 H_ID='ALL' AND S_ID='ALL' AND SHOP_ID='ALL' 의 행을 현재 범위(브랜드 공통 또는
                 매장 전용)의 신규 행으로 복사해 온다. 이 행이 없으면 "기본 마스터 데이터가 없습니다." 표시.
                 (매장근무 스케줄 suser_work_skd_master_init.sql 과 같은 방식)

   실행 위치   : 각 센터 DB(CUBECENTER)
   주의        : Claude Code 는 파일만 작성. 운영DB 는 본인이 직접 실행.
   재실행 안전 : 이미 있는 코드는 건너뜀 (NOT EXISTS).
   POS 영향    : 없음. POS 는 자기 브랜드(H_ID/S_ID) 행만 받아 가므로 ALL/ALL 행은 내려가지 않는다.

   ── 코드 규칙 ────────────────────────────────────────────────
   기본마스터 코드는 STD01~(분류), STD001~(계정).
   화면에서 새로 만드는 코드는 M0001~(분류), E0001~(계정) 이라 자리수가 달라 겹치지 않는다.
   EPS_DPS_YN : N=지출 / Y=입금 (PB 입출금 계정 코드표)
   ============================================================= */

SET NOCOUNT ON;

/* ── 분류 ──
   EPSMR_TTL_ST = 손익 구분 (매장 손익계산서 연동)
     C=매출원가 S=판매비와관리비 I=영업외수익 E=영업외비용 X=손익 제외(준비금 등)
   PB 에 코드표만 있고 쓰는 곳이 없는 컬럼이라 이 용도로 사용 (사용자 확인) */
INSERT INTO EXPENSE_MINOR
    (H_ID, S_ID, B_ID, SHOP_ID, EPSMR_ID, EPSMR_NM, LIVE_YN, SORT_NO, MEMO,
     CRET_USRID, CRET_DT, MOD_USRID, MOD_DT, EPSMR_TTL_ST)
SELECT 'ALL', 'ALL', NULL, 'ALL', v.id, v.nm, 'Y', v.sort_no, v.memo,
       'ADMIN', GETDATE(), 'ADMIN', GETDATE(), v.ttl
  FROM (VALUES
        ('STD01', '매입',          5, '식자재·부자재 현장 구매',              'C'),
        ('STD02', '인건비',       10, '급여, 4대보험',                        'S'),
        ('STD03', '임차·관리비',  20, '임대료, 건물관리비',                   'S'),
        ('STD04', '수도광열비',   30, '전기, 수도, 가스',                     'S'),
        ('STD05', '운영비',       40, '통신, 수선, 보험, 운반, 소모품, 용역', 'S'),
        ('STD06', '수수료·마케팅', 50, '카드수수료, 지급수수료, 광고',        'S'),
        ('STD07', '기타',         60, '감가상각, 기타 경비',                  'S'),
        ('STD08', '입금',         70, '매장으로 들어온 돈',                   'X')
       ) AS v(id, nm, sort_no, memo, ttl)
 WHERE NOT EXISTS (SELECT 1 FROM EXPENSE_MINOR m WITH(NOLOCK)
                    WHERE m.H_ID = 'ALL' AND m.S_ID = 'ALL' AND m.SHOP_ID = 'ALL'
                      AND m.EPSMR_ID = v.id);

/* 손익 구분이 생기기 전에 만든 분류에 손익 구분 채우기 (비어 있는 것만 — 화면에서 지정한 값은 건드리지 않음)
   대상 1) 이 스크립트의 이전 버전으로 넣은 기본마스터(ALL/ALL/ALL)
        2) 그 기본마스터를 [기본마스터 불러오기]로 복사해 둔 브랜드 공통·매장 전용 분류
   STD 코드는 webCC 기본마스터 복사로만 생기므로 PB 에서 만든 다른 분류는 해당되지 않는다.
   비워 두면 '자동'(지출=판관비)이라 '매입' 분류가 매출원가가 아닌 판관비로 잡힌다.
   EPSMR_ID 가 PK 첫 컬럼이 아니라 테이블을 훑지만 분류 테이블은 작아 1회 실행에 무리 없음. */
UPDATE EXPENSE_MINOR
   SET EPSMR_TTL_ST = CASE EPSMR_ID WHEN 'STD01' THEN 'C' WHEN 'STD08' THEN 'X' ELSE 'S' END,
       MOD_USRID = 'ADMIN', MOD_DT = GETDATE()
 WHERE EPSMR_ID IN ('STD01', 'STD02', 'STD03', 'STD04', 'STD05', 'STD06', 'STD07', 'STD08')
   AND EPSMR_TTL_ST IS NULL;

/* ── 계정 ── */
INSERT INTO EXPENSE
    (H_ID, S_ID, B_ID, SHOP_ID, EPS_ID, EPS_NM, EPSMR_ID, EPS_DPS_YN,
     EPS_CS_YN, EPS_SYS_YN, LIVE_YN, SORT_NO, MEMO,
     CRET_USRID, CRET_DT, MOD_USRID, MOD_DT,
     EPS_SUSER_YN, EPS_RPT_YN, EPS_REPAIR_IF_YN)
SELECT 'ALL', 'ALL', NULL, 'ALL', v.id, v.nm, v.mr, v.dps,
       'N', 'N', 'Y', v.sort_no, v.memo,
       'ADMIN', GETDATE(), 'ADMIN', GETDATE(),
       'N', 'Y', 'N'
  FROM (VALUES
        ('STD019', '식자재 구매',      'STD01', 'N',   5, '마트·시장 등에서 직접 산 식자재·부자재'),
        ('STD001', '인건비',           'STD02', 'N',  10, '정직원 급여, 아르바이트 실지급액'),
        ('STD002', '4대보험',          'STD02', 'N',  20, '국민연금·건강·고용·산재보험 사업주 부담분'),
        ('STD003', '임차료',           'STD03', 'N',  30, '월 임대료'),
        ('STD004', '건물관리비',       'STD03', 'N',  40, '관리사무소·임대인 관리비 고지서 금액'),
        ('STD005', '전력비',           'STD04', 'N',  50, '한전 전기요금'),
        ('STD006', '수도,가스비',      'STD04', 'N',  60, '상하수도, 도시가스 요금'),
        ('STD007', '통신비',           'STD05', 'N',  70, '인터넷, 전화, 포스 통신회선'),
        ('STD008', '수선비',           'STD05', 'N',  80, '시설·장비(커피머신, 냉난방기 등) 수리'),
        ('STD009', '보험료',           'STD05', 'N',  90, '영업배상책임·화재보험 등 월 납입액'),
        ('STD010', '운반비',           'STD05', 'N', 100, '물류 배송비, 퀵서비스, 화물'),
        ('STD011', '소모품비',         'STD05', 'N', 110, '일회용품(컵·빨대), 위생용품, 매장 소모품'),
        ('STD012', '외주용역비',       'STD05', 'N', 120, '정기청소, 조경 관리 등 용역'),
        ('STD013', '카드,PG 수수료',   'STD06', 'N', 130, '카드·간편결제 수수료'),
        ('STD014', '지급수수료',       'STD06', 'N', 140, '포스·키오스크 렌탈, 음원, 보안경비, 방역, 세무기장 등'),
        ('STD015', '광고선전비',       'STD06', 'N', 150, '지역 마케팅, SNS 광고, 인쇄물·홍보물'),
        ('STD016', '감가상각비',       'STD07', 'N', 160, '인테리어·집기 월 상각액'),
        ('STD017', '기타 경비',        'STD07', 'N', 170, '위 항목에 없는 비용'),
        ('STD018', '기타 입금',        'STD08', 'Y', 180, '준비금 등 매장으로 들어온 돈')
       ) AS v(id, nm, mr, dps, sort_no, memo)
 WHERE NOT EXISTS (SELECT 1 FROM EXPENSE e WITH(NOLOCK)
                    WHERE e.H_ID = 'ALL' AND e.S_ID = 'ALL' AND e.SHOP_ID = 'ALL'
                      AND e.EPS_ID = v.id);
GO

/* 확인용 1) 기본마스터: 분류 손익 구분 + 계정
SELECT m.SORT_NO, m.EPSMR_ID, m.EPSMR_NM, m.EPSMR_TTL_ST AS 손익구분,
       e.EPS_ID, e.EPS_NM, e.EPS_DPS_YN, e.MEMO
  FROM EXPENSE e WITH(NOLOCK)
  LEFT JOIN EXPENSE_MINOR m WITH(NOLOCK)
         ON m.H_ID = e.H_ID AND m.S_ID = e.S_ID AND m.SHOP_ID = e.SHOP_ID AND m.EPSMR_ID = e.EPSMR_ID
 WHERE e.H_ID = 'ALL' AND e.S_ID = 'ALL' AND e.SHOP_ID = 'ALL'
 ORDER BY e.SORT_NO;

   확인용 2) 손익 구분이 아직 비어 있는 분류 (브랜드·매장별) — '자동'으로 처리되는 분류
SELECT H_ID, S_ID, SHOP_ID, EPSMR_ID, EPSMR_NM
  FROM EXPENSE_MINOR WITH(NOLOCK)
 WHERE EPSMR_TTL_ST IS NULL
 ORDER BY H_ID, S_ID, SHOP_ID, SORT_NO;
*/
