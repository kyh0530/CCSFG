/* ============================================================
   [진단 전용 · SELECT 만 있음] 코엑스점 키오스크 옵션 기록 중단 - 2차
   접수 : 2026-09-09 "코엑스점 온도/원두 옵션이 8/26부터 하루도 안 남는다"

   ── 1차 진단 결과 (2026-09-09, bsn_gd_gds_option_check.sql) ──
     · 코엑스점(INC07) 옵션행: 8/25까지 정상(하루 800~1,100행), 8/26부터 0행
     · 같은 기간 매출 라인은 정상 발생 → 매출은 올라오는데 옵션만 안 들어옴
     · 부모코드 오기록(GD_ID=GDS_ID)은 전 기간 0건 → 과거 데이터 정정 건과 무관
     · 다른 매장(INC06)은 8/26 이후에도 옵션행 정상 → 브랜드 전체가 아니라 코엑스점만의 문제
     ⇒ "옵션행 자체가 안 들어온다"(A)로 확정. 이제 A의 원인을 좁힌다.

   ── 2차에서 갈라내려는 것 ──
     A-1. 키오스크 단말이 주문을 안 올린다(다른 단말로 전환·키오스크 미사용)   → 1, 3, 6번
     A-2. 키오스크는 도는데 옵션을 별도 판매라인으로 찍는다(프로그램 변경)      → 2, 3번
     A-3. 매장 상품의 세트구성(goods_special)이 비었다/세트상품 구분이 풀렸다   → 4, 5번
     A-4. 옵션행을 쓰는 주체(연동 ID·작성자)가 바뀌었다                        → 7번

   ── 원인 확정 (2026-09-09) : A-4 계열, 본사 전송 누락 ──
     코엑스점은 8/26 CubePOS → CDPos 전환. CDPos(CubeStation) 의 매출 전송이 본사로 올리는 테이블은
     BSN_MST / BSN_GD / BSN_CRG / BSN_DST 4개뿐이고 BSN_GD_GDS 가 빠져 있다.
       · `H:\CubeStation\backend\realtime_trans.py` `_transfer_one` — 삭제 목록·INSERT 모두 4개 테이블만
       · 매장 로컬에는 정상 기록됨 (`kiosk_db.py` → `common_bsn_insert.insert_bsn_gd_gds`)
     ⇒ 매장에는 있고 본사에만 없는 상태. 수정은 CubeStation 팀에서 진행(2026-09-09 인계).
     아래 1~3번은 전환 이후 본사에 무엇이 올라오고 있는지(옵션이 별도 판매라인으로 오는지 등)
     확인할 때 여전히 유용하다.

   ※ 조회만 한다. 데이터 변경 없음.
============================================================ */

DECLARE @h_id     varchar(10) = 'INC',
        @s_id     varchar(10) = '',        -- 1차 0번 결과의 s_id
        @shop_id  varchar(10) = 'INC07',   -- 코엑스점 (문제 매장)
        @cmp_shop varchar(10) = 'INC06',   -- 정상 동작 중인 비교 매장
        @fm       datetime    = '2026-08-18',
        @to       datetime    = '2026-09-10';   -- 미만(<) 비교

/* 1) 일자별 · 주문단말별 매출 라인 수와 옵션 유무 -------------------- */
--    8/26 전후로 주문 단말이 바뀌었는지, 키오스크 단말 라인에서만 옵션이 빠졌는지 확인
SELECT CONVERT(varchar(10), bg.bsn_dt, 23)                     AS 영업일,
       ISNULL(bg.bg_ord_pos_id, '(없음)')                      AS 주문단말,
       ISNULL(p.pos_nm, '')                                    AS 단말명,
       COUNT(*)                                                AS 매출라인수,
       SUM(CASE WHEN o.opt_cnt > 0 THEN 1 ELSE 0 END)          AS 옵션있는라인수
  FROM bsn_gd bg WITH(NOLOCK)
  LEFT OUTER JOIN (
        SELECT shop_id, bsn_dt, bsn_no, bg_no, COUNT(*) AS opt_cnt
          FROM bsn_gd_gds WITH(NOLOCK)
         WHERE h_id = @h_id AND s_id = @s_id AND shop_id = @shop_id
           AND bsn_dt >= @fm AND bsn_dt < @to
         GROUP BY shop_id, bsn_dt, bsn_no, bg_no
       ) o
    ON o.shop_id = bg.shop_id AND o.bsn_dt = bg.bsn_dt
   AND o.bsn_no  = bg.bsn_no  AND o.bg_no  = bg.bg_no
  LEFT OUTER JOIN pos p WITH(NOLOCK)
    ON p.h_id = bg.h_id AND p.s_id = bg.s_id AND p.shop_id = bg.shop_id
   AND p.pos_id = bg.bg_ord_pos_id
 WHERE bg.h_id = @h_id AND bg.s_id = @s_id AND bg.shop_id = @shop_id
   AND bg.bsn_dt >= @fm AND bg.bsn_dt < @to
 GROUP BY CONVERT(varchar(10), bg.bsn_dt, 23),
          ISNULL(bg.bg_ord_pos_id, '(없음)'), ISNULL(p.pos_nm, '')
 ORDER BY 1, 2;

/* 2) 옵션 상품코드가 "판매 라인"으로 직접 찍히는지 ------------------- */
--    8/26부터 값이 생기면 A-2(키오스크가 옵션을 별도 라인으로 기록)
SELECT CONVERT(varchar(10), bg.bsn_dt, 23) AS 영업일,
       COUNT(*)                            AS 옵션코드_직접판매라인수,
       COUNT(DISTINCT bg.gd_id)            AS 옵션코드수
  FROM bsn_gd bg WITH(NOLOCK)
 WHERE bg.h_id = @h_id AND bg.s_id = @s_id AND bg.shop_id = @shop_id
   AND bg.bsn_dt >= @fm AND bg.bsn_dt < @to
   AND bg.gd_id IN (SELECT gds_id FROM goods_special WITH(NOLOCK)
                     WHERE h_id = @h_id AND s_id = @s_id AND shop_id = @shop_id)
 GROUP BY CONVERT(varchar(10), bg.bsn_dt, 23)
 ORDER BY 1;

/* 3) 8/26~8/27 실제 영수증 (1차 3번은 TOP 60이 8/25에서 잘려 못 봤음) - */
SELECT TOP 60
       CONVERT(varchar(10), bg.bsn_dt, 23) AS 영업일,
       bg.bsn_no, bg.bg_no,
       bg.gd_id                            AS 판매상품코드,
       ISNULL(g.gd_nm, '')                 AS 판매상품명,
       bg.bg_qty                           AS 수량,
       ISNULL(bg.bg_ord_pos_id, '')        AS 주문단말,
       bgg.gds_id                          AS 옵션코드
  FROM bsn_gd bg WITH(NOLOCK)
  LEFT OUTER JOIN bsn_gd_gds bgg WITH(NOLOCK)
    ON bgg.h_id = bg.h_id AND bgg.s_id = bg.s_id AND bgg.shop_id = bg.shop_id
   AND bgg.bsn_dt = bg.bsn_dt AND bgg.bsn_no = bg.bsn_no AND bgg.bg_no = bg.bg_no
  LEFT OUTER JOIN goods g WITH(NOLOCK)
    ON g.h_id = bg.h_id AND g.s_id = bg.s_id AND g.shop_id = bg.shop_id AND g.gd_id = bg.gd_id
 WHERE bg.h_id = @h_id AND bg.s_id = @s_id AND bg.shop_id = @shop_id
   AND bg.bsn_dt >= '2026-08-26' AND bg.bsn_dt < '2026-08-28'
 ORDER BY bg.bsn_dt, bg.bsn_no, bg.bg_no;

/* 4) 세트구성(goods_special) 현황 - 문제 매장 vs 정상 매장 ----------- */
--    코엑스점 구성행이 비어 있거나 최근에야 만들어졌다면 A-3
SELECT shop_id,
       COUNT(*)                                        AS 구성행수,
       COUNT(DISTINCT gd_id)                           AS 기본품목수,
       SUM(CASE WHEN live_yn = 'Y' THEN 1 ELSE 0 END)  AS 사용중_구성행수,
       MIN(cret_dt)                                    AS 최초등록,
       MAX(cret_dt)                                    AS 최종등록,
       MAX(mod_dt)                                     AS 최종수정
  FROM goods_special WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id AND shop_id IN (@shop_id, @cmp_shop)
 GROUP BY shop_id;

/* 5) 주요 기본품목의 세트상품 구분·수정일 - 문제 매장 vs 정상 매장 --- */
--    gd_spl_st 가 'S'(세트)가 아니면 키오스크에서 옵션 선택 화면이 안 뜬다
SELECT g.shop_id, g.gd_id, g.gd_nm,
       ISNULL(g.gd_spl_st, '')                         AS 세트구분,
       g.live_yn                                       AS 사용,
       g.cret_dt, g.mod_dt,
       (SELECT COUNT(*) FROM goods_special gs WITH(NOLOCK)
         WHERE gs.h_id = g.h_id AND gs.s_id = g.s_id
           AND gs.shop_id = g.shop_id AND gs.gd_id = g.gd_id
           AND gs.live_yn = 'Y')                       AS 사용중_구성수
  FROM goods g WITH(NOLOCK)
 WHERE g.h_id = @h_id AND g.s_id = @s_id
   AND g.shop_id IN (@shop_id, @cmp_shop)
   AND g.gd_id IN ('020000', '020003', '020015', '020017', '020018')
 ORDER BY g.gd_id, g.shop_id;

/* 6) POS(단말) 구성 - 8/26 전후 단말이 추가·교체됐는지 --------------- */
SELECT shop_id, pos_id, pos_nm, pos_st, pos_open_yn, live_yn,
       ISNULL(pos_crt_ver, '') AS 버전, cret_dt, mod_dt
  FROM pos WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id AND shop_id IN (@shop_id, @cmp_shop)
 ORDER BY shop_id, pos_id;

/* 7) 옵션행을 쓴 주체(연동ID·작성자) 비교 ---------------------------- */
--    정상 매장(INC06)의 최근 옵션행과 코엑스점 8/25 옵션행의 IF_ID·CRET_USRID 를 대조
SELECT shop_id,
       CONVERT(varchar(10), bsn_dt, 23) AS 영업일,
       ISNULL(if_id, '(없음)')          AS 연동ID,
       ISNULL(cret_usrid, '(없음)')     AS 작성자,
       COUNT(*)                         AS 옵션행수
  FROM bsn_gd_gds WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id
   AND shop_id IN (@shop_id, @cmp_shop)
   AND bsn_dt >= '2026-08-24' AND bsn_dt < '2026-08-29'
 GROUP BY shop_id, CONVERT(varchar(10), bsn_dt, 23),
          ISNULL(if_id, '(없음)'), ISNULL(cret_usrid, '(없음)')
 ORDER BY 1, 2, 3;
