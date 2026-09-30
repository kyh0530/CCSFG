-- ============================================================
-- AI 다국어 번역 — 사전 확인용 SELECT (데이터 변경 없음)
-- (Claude는 운영 DB 조회도 자제합니다 - 직접 실행 후 결과를 알려주세요)
-- 비피크 시간에 실행할 것.
-- ============================================================

-- ------------------------------------------------------------
-- A. 센터 DB (CUBECENTER, CC1/CC2/CCG/CCHM 각각)
-- ------------------------------------------------------------
-- A-1) 번역 대상 컬럼의 타입·길이
--      max_length 는 바이트 (nvarchar 는 2바이트가 1글자, -1 = max)
--      GD_DESC_* 가 안 나오는 센터는 상품설명 번역이 자동으로 꺼진다.
SELECT OBJECT_NAME(c.object_id) AS tbl, c.name, t.name AS type_nm, c.max_length
  FROM sys.columns c
  JOIN sys.types t ON c.user_type_id = t.user_type_id
 WHERE (c.object_id = OBJECT_ID('GOODS')
        AND c.name IN ('GD_NM','GD_ENG_NM','GD_CHN_NM','GD_JPN_NM',
                       'GD_DESC_ENG','GD_DESC_CHN','GD_DESC_JPN','MEMO'))
    OR (c.object_id = OBJECT_ID('GOODS_MINOR')
        AND c.name IN ('GDMR_NM','GDMR_ENG_NM','GDMR_CHN_NM','GDMR_JPN_NM'))
 ORDER BY 1, 2;

-- A-2) DB 기본 정렬 규칙 (SQL_ 로 시작하면 알려주세요 — nvarchar 바인딩 시 인덱스 사용 여부 점검)
SELECT DATABASEPROPERTYEX(DB_NAME(), 'Collation') AS db_collation;

-- A-3) 캐시 적중률 사전 측정 (본사 1곳만, '본사코드' 를 바꿔서 실행)
--      정규화키 ÷ 전체 가 작을수록 같은 메뉴명이 많다 = 캐시로 AI 호출을 많이 줄일 수 있다.
SELECT COUNT(*)                                        AS 전체상품,
       COUNT(DISTINCT REPLACE(UPPER(gd_nm), ' ', ''))  AS 정규화키,
       SUM(CASE WHEN gd_eng_nm IS NULL OR gd_eng_nm = '' THEN 1 ELSE 0 END) AS 영문명없음,
       SUM(CASE WHEN gd_chn_nm IS NULL OR gd_chn_nm = '' THEN 1 ELSE 0 END) AS 중문명없음
  FROM goods WITH(NOLOCK)
 WHERE h_id = '본사코드'
   AND live_yn = 'Y';

-- A-4) 매장 사업자번호 미등록 매장 수 (본사 1곳) — 이 매장들은 AI 사용 허용 판정이 안 되어
--      AI 관리 화면 > 예외·한도 탭에서 개별 허용해야 한다.
SELECT COUNT(*) AS 사업자번호없음
  FROM shop WITH(NOLOCK)
 WHERE h_id = '본사코드'
   AND (shop_biz_no IS NULL OR shop_biz_no = '');

-- ------------------------------------------------------------
-- B. 인증 DB (CUBE_ACCDT) — cube_accdt_shop_ai_yn_alter.sql 실행 후
--    센터 DB 에도 SHOP 테이블이 있어서, 이름만 쓰면 센터 DB 를 보게 된다 → CUBE_ACCDT 를 명시.
--    인증 DB 가 센터와 다른 서버라서 아래가 오류 나면 CUBE_ACCDT 에 직접 접속해 'CUBE_ACCDT.dbo.' 를 빼고 실행.
-- ------------------------------------------------------------
-- B-1) 컬럼 생성 확인 (1 이면 정상)
SELECT COL_LENGTH('CUBE_ACCDT.dbo.SHOP', 'SHOP_AI_YN') AS shop_ai_yn_len;

-- B-2) 사업자번호에 숫자 아닌 문자가 섞인 행 수 (0 이어야 판정이 인덱스를 탄다)
SELECT COUNT(*) AS 숫자아닌사업자번호
  FROM CUBE_ACCDT.dbo.SHOP WITH(NOLOCK)
 WHERE SHOP_ID LIKE '%[^0-9]%';

-- B-3) (B-2 가 0 이 아닐 때) 어떤 모양인지 몇 건만
SELECT TOP 20 SHOP_ID, SHOP_ID_SPLIT_NO, SHOP_NM, LIVE_YN
  FROM CUBE_ACCDT.dbo.SHOP WITH(NOLOCK)
 WHERE SHOP_ID LIKE '%[^0-9]%';
