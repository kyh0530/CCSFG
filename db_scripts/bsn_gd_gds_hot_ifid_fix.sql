/* ============================================================
   [데이터 보정 · 사용자 검토 후 직접 실행] 코엑스점 HOT 옵션 코드 되돌리기
   Claude 는 실행하지 않음 (CLAUDE.md 0번). 작성 2026-10-12.

   원인 (db_scripts/kiosk_opt_hot_missing_check.sql 결과)
     · 코엑스점 상품 HOT(021001)의 연동 ID(goods.if_id) = '020001'(에스프레소).
     · CubeStation 마감 전송이 옵션코드를 연동 ID 로 바꿔 올려서,
       08-26(CDPos 전환일)부터 본사 bsn_gd_gds 에 HOT 이 020001 로 들어감.
     · 매장 PC 확인(L5, 08-26~09-30): 021001 = 2,766행 / 020001 = 0행
       본사 같은 기간 020001 = 2,765행 → 본사 020001 행은 전부 HOT 이 바뀐 것.
       (1행 차이는 결제완료가 아닌 전표 등 전송 대상에서 빠진 행으로 추정, 보정과 무관)

   ⚠ 실행 순서
     1. webCC 상품등록에서 코엑스점 HOT 의 '연동 ID' 를 비운다.
     2. 매장이 마스터를 받은 뒤 매장 PC 에서 HOT 연동 ID 가 비었는지 확인한다
        (kiosk_opt_hot_missing_check.sql L6).
        → 이걸 먼저 안 하면 그 뒤 마감 때마다 020001 이 다시 쌓인다.
     3. 아래 (1) 사전 확인 → (2) 되돌림용 기록 → (3) 보정 순서로 실행한다.
        (3) 은 다시 실행해도 안전하다(이미 고친 행은 조건에 안 걸림).

   보정 후 같은 날짜를 매장에서 다시 전송해도 같은 행(PK 동일)에 덮어써지므로 중복되지 않는다.
   대상은 한 매장 약 3천 행이라 잠금 영향은 작지만, 영업 마감 이후 실행을 권장.

   매장별 값 (아래 DECLARE 와 @expected 를 바꿔 매장마다 한 번씩 실행)
     · 코엑스점 INC07 : @fm 2026-08-26 / @to 2026-10-13 / 3,557행  → 10-12 실행
     · 운정점   INC06 : @fm 2026-08-13 / @to 2026-08-25 / 147행(1-b 로 확인)
       근거(kiosk_opt_unjeong_check.sql A): 운정점 020001 옵션행은 08-13~08-24 에만 하루 2~33행,
       그 밖의 날은 0 → 진짜 에스프레소 옵션은 없고 이 기간 020001 은 전부 HOT.
       같은 기간 판매 라인의 파인 콜라다도 C00004 로 올라옴(연동 ID 변환이 돌던 기간).
       운정점은 지금 HOT 이 정상으로 올라오므로 1-a 가 020001 이어도 진행해도 된다.
============================================================ */

DECLARE @h_id  varchar(10) = 'INC',
        @s_id  varchar(10) = 'INC01',     -- 인크 브랜드 s_id
        @shop  varchar(10) = 'INC06',     -- 운정점 (코엑스점 INC07 은 10-12 완료)
        @fm    datetime    = '2026-08-13',
        @to    datetime    = '2026-08-25';   -- 미만(<)

/* (1) 사전 확인 ------------------------------------------------------ */
-- 1-a. 본사 HOT 연동 ID 가 020001 이 아닌지 (webCC 저장·UPDATE 로 고치면 자기 코드 021001 이 정상)
SELECT gd_id, gd_nm, ISNULL(if_id, '') AS 연동ID, mod_usrid, mod_dt
  FROM goods WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id AND shop_id = @shop AND gd_id = '021001';

-- 1-b. 보정 대상 행수 (코엑스점: 09-30까지 2,765 + 10월분 / 운정점: 147 예상)
SELECT COUNT(*) AS 대상행수,
       SUM(CASE WHEN bsn_dt < '2026-10-01' THEN 1 ELSE 0 END) AS 대상_0930까지
  FROM bsn_gd_gds WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id AND shop_id = @shop
   AND bsn_dt >= @fm AND bsn_dt < @to
   AND gds_id = '020001';

-- 1-c. 키 충돌 — 같은 라인에 021001 행이 이미 있으면 보정 시 PK 중복. 0 이어야 함
SELECT COUNT(*) AS 충돌행수
  FROM bsn_gd_gds a WITH(NOLOCK)
 WHERE a.h_id = @h_id AND a.s_id = @s_id AND a.shop_id = @shop
   AND a.bsn_dt >= @fm AND a.bsn_dt < @to
   AND a.gds_id = '020001'
   AND EXISTS (SELECT 1 FROM bsn_gd_gds b WITH(NOLOCK)
                WHERE b.h_id = a.h_id AND b.s_id = a.s_id AND b.shop_id = a.shop_id
                  AND b.bsn_dt = a.bsn_dt AND b.bsn_no = a.bsn_no AND b.bg_no = a.bg_no
                  AND b.gd_id = a.gd_id AND b.gds_id = '021001');

/* (2) 되돌림용 기록 — 바뀌는 행의 키만 남긴다 (값은 gds_id 하나만 바뀜) ------ */
--     되돌릴 때: 이 표의 키 + gds_id='021001' 인 행을 다시 '020001' 로 UPDATE
--     표가 없으면 만들고, 있으면(다른 매장을 먼저 고친 경우) 아직 안 담긴 행만 추가한다.
--     다시 실행해도 같은 행이 두 번 담기지 않는다.
IF OBJECT_ID('bak_bsn_gd_gds_hot_20261012') IS NULL
BEGIN
    SELECT h_id, s_id, shop_id, bsn_dt, bsn_no, bg_no, gd_id, gds_id, mod_usrid, mod_dt
      INTO bak_bsn_gd_gds_hot_20261012
      FROM bsn_gd_gds WITH(NOLOCK)
     WHERE h_id = @h_id AND s_id = @s_id AND shop_id = @shop
       AND bsn_dt >= @fm AND bsn_dt < @to
       AND gds_id = '020001';
END
ELSE
BEGIN
    INSERT INTO bak_bsn_gd_gds_hot_20261012
           (h_id, s_id, shop_id, bsn_dt, bsn_no, bg_no, gd_id, gds_id, mod_usrid, mod_dt)
    SELECT a.h_id, a.s_id, a.shop_id, a.bsn_dt, a.bsn_no, a.bg_no, a.gd_id, a.gds_id, a.mod_usrid, a.mod_dt
      FROM bsn_gd_gds a WITH(NOLOCK)
     WHERE a.h_id = @h_id AND a.s_id = @s_id AND a.shop_id = @shop
       AND a.bsn_dt >= @fm AND a.bsn_dt < @to
       AND a.gds_id = '020001'
       AND NOT EXISTS (SELECT 1 FROM bak_bsn_gd_gds_hot_20261012 b
                        WHERE b.h_id = a.h_id AND b.s_id = a.s_id AND b.shop_id = a.shop_id
                          AND b.bsn_dt = a.bsn_dt AND b.bsn_no = a.bsn_no
                          AND b.bg_no = a.bg_no AND b.gd_id = a.gd_id);
    PRINT '되돌림용 표에 추가: ' + CONVERT(varchar(10), @@ROWCOUNT) + '행';
END;

/* (3) 보정 — 1-b 의 대상행수를 @expected 에 넣고 실행 ---------------------- */
DECLARE @expected int = 147,    -- ← 1-b 대상행수 (운정점 147 예상. 코엑스점은 3,557 로 완료)
        @cnt      int;

BEGIN TRAN;

UPDATE bsn_gd_gds
   SET gds_id    = '021001',
       mod_usrid = 'FIX_IFID',
       mod_dt    = GETDATE()
 WHERE h_id = @h_id AND s_id = @s_id AND shop_id = @shop
   AND bsn_dt >= @fm AND bsn_dt < @to
   AND gds_id = '020001';

SET @cnt = @@ROWCOUNT;

IF @cnt = @expected AND @cnt > 0
BEGIN
    COMMIT;
    PRINT '보정 완료: ' + CONVERT(varchar(10), @cnt) + '행';
END
ELSE
BEGIN
    ROLLBACK;
    PRINT '취소(ROLLBACK): 예상 ' + CONVERT(varchar(10), @expected)
        + '행 / 실제 ' + CONVERT(varchar(10), ISNULL(@cnt, 0)) + '행';
END;

/* (4) 확인 — kiosk_opt_hot_missing_check.sql 1·2번을 다시 실행해
       08-26 이후 HOT행이 돌아오고 020001 이 0 이 됐는지 본다.
       webCC [본사 상품 합산 리포트 → 상품 합산 조회]에서 '키오스크 옵션조합 매핑 적용'을 켜고
       코엑스점 08-26 이후 미분류(기본품목에 남은 잔)가 줄었는지 확인한다. */
