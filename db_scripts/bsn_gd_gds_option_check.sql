/* ============================================================
   [진단 전용 · SELECT 만 있음] 키오스크 옵션(BSN_GD_GDS) 기록 점검
   접수 : 2026-09-09 "코엑스점 키오스크 온도/원두 옵션이 8/26부터 하루도 안 남는다"

   확인하려는 것 (증상이 같아 보여도 원인이 다름)
     A. 옵션행 자체가 안 들어온다            → 키오스크/POS 전송 또는 세트구성 문제
     B. 옵션행은 있는데 부모 상품코드가 틀렸다 → BSN_GD_GDS.GD_ID 에 옵션코드(GDS_ID)가 들어간 경우.
        리포트(본사 상품 합산·세트상품 분석)는 GD_ID = 기본품목 전제로 조인하므로 옵션이 없는 것처럼 보인다.
        같은 증상의 과거 데이터를 db_scripts/bsn_gd_gds_update.sql 로 정정한 이력이 있다
        (update_list [2026-08-20.07]). 그 정정 스크립트를 8/25~26 사이에 실행했다면,
        실행 이후 새로 쌓인 데이터만 다시 어긋나 있는 상태일 수 있다.

   ── 실행 결과 (2026-09-09) : A로 확정 ──
     · 코엑스점(INC07) 옵션행은 8/25까지 하루 800~1,100행, 8/26부터 0행. 같은 기간 매출 라인은 정상.
     · 부모코드 오기록(GD_ID=GDS_ID)은 전 기간 0건 → B(과거 데이터 정정 건)와 무관.
     · 다른 매장(INC06)은 8/26 이후에도 옵션행 정상 → 브랜드 전체가 아니라 코엑스점만의 문제.
     ⇒ 원인 좁히기는 bsn_gd_gds_option_check_step2.sql 로 이어짐.

   ※ 조회만 한다. 데이터 변경 없음.
============================================================ */

/* 0) 매장코드 확인 --------------------------------------------------- */
SELECT h_id, s_id, shop_id, shop_nm
  FROM shop WITH(NOLOCK)
 WHERE h_id = 'INC'
   AND shop_nm LIKE '%코엑스%';

/* 아래 값들을 0번 결과로 채운 뒤 1~5번을 실행 */
DECLARE @h_id    varchar(10) = 'INC',
        @s_id    varchar(10) = '',      -- 0번 결과의 s_id
        @shop_id varchar(10) = '',      -- 0번 결과의 shop_id
        @fm      datetime    = '2026-08-18',
        @to      datetime    = '2026-09-10';   -- 미만(<) 비교

/* 1) 일자별 옵션행 현황 (A/B 판별의 핵심) ---------------------------- */
--    옵션행수 = 0 이면 A(전송 안 됨), 옵션행은 있는데 부모코드_오기록이 대부분이면 B
SELECT CONVERT(varchar(10), bsn_dt, 23)                     AS 영업일,
       COUNT(*)                                             AS 옵션행수,
       SUM(CASE WHEN gd_id = gds_id THEN 1 ELSE 0 END)      AS 부모코드_오기록,
       COUNT(DISTINCT bsn_no)                               AS 옵션있는전표수
  FROM bsn_gd_gds WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id AND shop_id = @shop_id
   AND bsn_dt >= @fm AND bsn_dt < @to
 GROUP BY CONVERT(varchar(10), bsn_dt, 23)
 ORDER BY 1;

/* 2) 같은 기간 매출 라인 수 (1번과 나란히 보기 위한 분모) ------------ */
SELECT CONVERT(varchar(10), bsn_dt, 23) AS 영업일,
       COUNT(*)                         AS 매출라인수,
       COUNT(DISTINCT bsn_no)           AS 전표수
  FROM bsn_gd WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id AND shop_id = @shop_id
   AND bsn_dt >= @fm AND bsn_dt < @to
 GROUP BY CONVERT(varchar(10), bsn_dt, 23)
 ORDER BY 1;

/* 3) 8/25 와 8/26 실제 행 비교 (정상일/이상일 눈으로 대조) ----------- */
SELECT TOP 60
       CONVERT(varchar(10), bg.bsn_dt, 23) AS 영업일,
       bg.bsn_no, bg.bg_no,
       bg.gd_id                            AS 판매상품코드,
       ISNULL(g.gd_nm, '')                 AS 판매상품명,
       bg.bg_qty                           AS 수량,
       bgg.gds_id                          AS 옵션코드,
       bgg.gd_id                           AS 옵션행_부모코드   -- 판매상품코드와 같아야 정상
  FROM bsn_gd bg WITH(NOLOCK)
  LEFT OUTER JOIN bsn_gd_gds bgg WITH(NOLOCK)
    ON bgg.h_id = bg.h_id AND bgg.s_id = bg.s_id AND bgg.shop_id = bg.shop_id
   AND bgg.bsn_dt = bg.bsn_dt AND bgg.bsn_no = bg.bsn_no AND bgg.bg_no = bg.bg_no
  LEFT OUTER JOIN goods g WITH(NOLOCK)
    ON g.h_id = bg.h_id AND g.s_id = bg.s_id AND g.shop_id = bg.shop_id AND g.gd_id = bg.gd_id
 WHERE bg.h_id = @h_id AND bg.s_id = @s_id AND bg.shop_id = @shop_id
   AND bg.bsn_dt >= '2026-08-25' AND bg.bsn_dt < '2026-08-27'
 ORDER BY bg.bsn_dt, bg.bsn_no, bg.bg_no;

/* 4) 코엑스점만의 문제인지, 브랜드 전체인지 (8/24~8/28 전 매장) ------ */
SELECT shop_id,
       CONVERT(varchar(10), bsn_dt, 23)                AS 영업일,
       COUNT(*)                                        AS 옵션행수,
       SUM(CASE WHEN gd_id = gds_id THEN 1 ELSE 0 END) AS 부모코드_오기록
  FROM bsn_gd_gds WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id
   AND bsn_dt >= '2026-08-24' AND bsn_dt < '2026-08-29'
 GROUP BY shop_id, CONVERT(varchar(10), bsn_dt, 23)
 ORDER BY 1, 2;

/* 5) A(옵션행 자체가 없음)일 때 - 세트구성이 바뀌었는지 확인 --------- */
--    키오스크 옵션은 goods_special(세트 구성)에서 나온다. 구성이 지워지거나
--    사용중지되면 옵션 선택 자체가 사라져 옵션행도 안 생긴다.
SELECT gs.gd_id,
       ISNULL(g.gd_nm, '')                                AS 기본품목명,
       COUNT(*)                                           AS 구성수,
       SUM(CASE WHEN gs.live_yn = 'Y' THEN 1 ELSE 0 END)  AS 사용중_구성수,
       MAX(gs.mod_dt)                                     AS 최종수정,
       MAX(gs.cret_dt)                                    AS 최종등록
  FROM goods_special gs WITH(NOLOCK)
  LEFT OUTER JOIN goods g WITH(NOLOCK)
    ON g.h_id = gs.h_id AND g.s_id = gs.s_id AND g.shop_id = gs.shop_id AND g.gd_id = gs.gd_id
 WHERE gs.h_id = @h_id AND gs.s_id = @s_id AND gs.shop_id = @shop_id
 GROUP BY gs.gd_id, ISNULL(g.gd_nm, '')
HAVING MAX(gs.mod_dt) >= '2026-08-20' OR MAX(gs.cret_dt) >= '2026-08-20'
 ORDER BY 5 DESC;
