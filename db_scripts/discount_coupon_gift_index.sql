/* =============================================================
   할인쿠폰(무기명 금액쿠폰) — DISCOUNT_COUPON 번호 조회 인덱스
   =============================================================
   목적:
     할인쿠폰 등록 화면(m_gift_coupon_cret)이 업로드된 쿠폰 번호의
     중복 여부를 확인할 때 쓰는 조회를 seek 로 만든다.

         SELECT dstc_no, dst_id
           FROM discount_coupon WITH(NOLOCK)
          WHERE h_id = ? AND s_id = ? AND dstc_no IN (...)   -- 1,000개씩 배치

     DISCOUNT_COUPON 에는 현재 PK 클러스터드 인덱스 하나뿐이고 그 키는
         (H_ID, S_ID, SHOP_ID, DST_ID, CS_ID, DSTC_NO)
     이다. 번호만 아는 상태에서는 (H_ID, S_ID) 까지만 seek 되고 그 뒤는
     해당 브랜드의 쿠폰 전체 범위 스캔 + residual 필터가 된다.
     배치 수만큼 반복되므로 발행량이 늘수록 급격히 느려진다.

     향후 POS 가 "번호만 스캔해서 권종을 찾는" 조회를 붙일 때도 같은 인덱스를 탄다.

   적용 대상 DB:
     CC1, CC2, CC-AK, CCG, CCHM (운영 중인 모든 센터 DB) 각각 1회 실행.
     → DB 변경관리(DDL 등록) 화면에 등록해 센터별로 실행하면 누락이 없다.

   실행 시점:
     인덱스 생성 중에는 테이블에 잠금이 걸린다(ONLINE 옵션은 Enterprise 전용).
     영업 종료 후 점검 시간대에 실행할 것.

   주의:
     - 필터드 인덱스(WHERE CS_ID='_GIFT')를 쓰면 안 된다.
       운영 연결이 레거시 ODBC 드라이버({SQL Server})라 QUOTED_IDENTIFIER /
       ARITHABORT 가 OFF 이고, 그 상태에서는 필터드 인덱스가 걸린 테이블에
       INSERT/UPDATE 자체가 실패한다(Msg 1934). 일반 비클러스터드 인덱스만 쓴다.
     - INCLUDE 에 SHOP_ID / DST_ID / CS_ID 는 넣지 않는다.
       클러스터링 키 컬럼이라 모든 비클러스터드 인덱스 리프에 자동 포함된다.
   ============================================================= */

USE [CUBECENTER]
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
     WHERE name = 'IX_DISCOUNT_COUPON_DSTC_NO'
       AND object_id = OBJECT_ID('dbo.DISCOUNT_COUPON')
)
BEGIN
    CREATE NONCLUSTERED INDEX IX_DISCOUNT_COUPON_DSTC_NO
        ON dbo.DISCOUNT_COUPON (H_ID, S_ID, DSTC_NO)
        INCLUDE (BSN_USE_YN, LIVE_YN)
        WITH (SORT_IN_TEMPDB = ON, FILLFACTOR = 90);

    PRINT 'IX_DISCOUNT_COUPON_DSTC_NO 생성 완료';
END
ELSE
BEGIN
    PRINT 'IX_DISCOUNT_COUPON_DSTC_NO 이미 존재 — 건너뜀';
END
GO


/* -------------------------------------------------------------
   [참고] 권종 ID 접두어

   할인쿠폰 권종은 DISCOUNT 에 'G' + 숫자 4자리(G0001~G9999)로 채번한다.
   (고객쿠폰 'R'+4자리, 일반 할인 'S'+5자리와 충돌하지 않는다.)

   채번 쿼리가 'G[0-9][0-9][0-9][0-9]' 패턴만 세므로, PB 레거시가 만든 다른
   'G' 접두 ID(G001, GA001, GIFT1 …)가 있어도 MAX+1 이 안전하게 동작하고
   새 ID 와 겹치지도 않는다. 사전 조치는 필요 없다.
   ------------------------------------------------------------- */


/* -------------------------------------------------------------
   [참고] 등록 결과 확인용 조회 (읽기 전용)
   ------------------------------------------------------------- */
-- 권종 목록
-- SELECT dst_id, dst_nm, dst_amt, if_id, live_yn, dst_fm_dt, dst_to_dt
--   FROM discount WITH(NOLOCK)
--  WHERE h_id = ? AND s_id = ? AND shop_id = 'ALL' AND dstmr_id = '_GIFT'
--  ORDER BY dst_amt;

-- 권종별 발행/사용 수량
-- SELECT dc.dst_id, COUNT(*) AS issued_cnt,
--        SUM(CASE WHEN dc.bsn_use_yn = 'Y' THEN 1 ELSE 0 END) AS used_cnt
--   FROM discount_coupon dc WITH(NOLOCK)
--  WHERE dc.h_id = ? AND dc.s_id = ? AND dc.shop_id = 'ALL'
--    AND dc.cs_id = '_GIFT' AND dc.live_yn = 'Y'
--  GROUP BY dc.dst_id;
