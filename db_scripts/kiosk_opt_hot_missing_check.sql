/* ============================================================
   [진단 전용 · SELECT 만 있음] 키오스크 HOT 옵션 미기록 / 옵션 전체 미기록 점검
   접수 : 2026-10-01 인케이코리아 사업기획팀
          · 코엑스점 08-26~ HOT(021001) 행만 사라짐 (ICED·원두는 정상)
          · 운정점   08-13~08-24 HOT 만 사라짐, 08-25 복구
          · 운정점   09-24~09-26 옵션 전체 사라짐, 09-27 복구
          · 운정점   옵션 정상인 날에도 하루 1~20잔 매핑 안 됨 (예: 09-16 20잔)

   지금까지 코드로 확인한 사실 (가설의 근거)
     ① 옵션행(bsn_gd_gds)은 CDPos 실시간 전송에 없고, **마감 전송 때만** 본사로 올라간다
        (CubeStation kiosk_settle_trans._trans_bsn_gd_gds, 2026-09-15 빌드부터).
        마감 전송은 매장옵션 '마감 전송 방법'(shop.SHOP_STT_TRS_ST)='F' 일 때만 자동이고,
        그 외 값은 [전송] 버튼을 눌러야 한다. 마감 전송을 안 한 날은 옵션행이 통째로 없다.
        → 운정점 09-24~26 "옵션 전체 미기록"의 1순위 가설. 매장 로컬에 남아 있으면 재전송으로 복원 가능.
     ② 키오스크(CubeKiosk) 08-11 세트 선택창 재작성 이후, 기본 구성품 자동선택은
        "필수 그룹(goods_special_minor.IF_ID='M') 안의 GDS_BS_YN='Y' 구성품"만 한다.
          · 구버전(git b579169) SetSelectModal.jsx : 그룹 필수 여부와 무관하게 GDS_BS_YN='Y' 자동 선택
          · 현재 SetSelectModal.jsx:119-121       : if (!isReq(g)) continue;  ← 비필수 그룹은 건너뜀
        비필수 그룹은 아무것도 안 골라도 담기가 통과한다(옵션 단가 0원이면 금액도 같아 티가 안 남).
        온도 그룹이 필수가 아니면 손님이 HOT 을 안 눌러도 담기므로 HOT 이 기록되지 않는다.
        ICED 는 손님이 직접 눌러야 하므로 기록된다 → "HOT 만 사라짐"과 맞는 1순위 가설.
        (운정점 08-25 복구 = 그 무렵 운정점 온도 그룹 설정이 바뀌었는지 4번으로 확인)
        키오스크는 주문 내용을 로그로 남기지 않아, HOT 미기록분은 원천에서 복원할 수 없다.

   매장코드는 0번 결과로 채운다. 9/9 진단 기준 코엑스점 = INC07.
   ※ 조회만 한다. 데이터 변경 없음.
============================================================ */

/* 0) 매장코드 확인 --------------------------------------------------- */
SELECT h_id, s_id, shop_id, shop_nm
  FROM shop WITH(NOLOCK)
 WHERE h_id = 'INC'
   AND (shop_nm LIKE '%코엑스%' OR shop_nm LIKE '%운정%');

DECLARE @h_id  varchar(10) = 'INC',
        @s_id  varchar(10) = '',        -- 0번 결과의 s_id
        @coex  varchar(10) = 'INC07',   -- 코엑스점
        @unj   varchar(10) = '',        -- 운정점 (0번 결과)
        @hot   varchar(10) = '021001',  -- HOT 옵션 상품코드
        @fm    datetime    = '2026-08-10',
        @to    datetime    = '2026-10-01';   -- 미만(<) 비교

/* 1) 일자별 옵션행 — HOT 만 빠진 날 / 전부 빠진 날 구분 ------------- */
--    HOT행=0 이고 기타옵션행>0  → HOT 만 미기록 (가설 ②)
--    옵션행 전체=0              → 그날 옵션행이 본사에 안 올라옴 (가설 ①)
--    빈코드행>0                 → 마감 전송 때 상품코드 변환(goods.IF_ID)이 실패한 행
SELECT shop_id,
       CONVERT(varchar(10), bsn_dt, 23)                              AS 영업일,
       COUNT(*)                                                      AS 옵션행,
       SUM(CASE WHEN gds_id = @hot THEN 1 ELSE 0 END)                AS HOT행,
       SUM(CASE WHEN gds_id <> @hot AND gds_id <> '' THEN 1 ELSE 0 END) AS 기타옵션행,
       SUM(CASE WHEN gds_id IS NULL OR gds_id = '' THEN 1 ELSE 0 END) AS 빈코드행
  FROM bsn_gd_gds WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id AND shop_id IN (@coex, @unj)
   AND bsn_dt >= @fm AND bsn_dt < @to
 GROUP BY shop_id, CONVERT(varchar(10), bsn_dt, 23)
 ORDER BY 1, 2;

/* 2) 코엑스점 전·후 옵션코드 분포 — HOT 이 다른 코드로 바뀌어 올라오는지 -- */
--    08-26 이후에만 나타나는 코드(또는 '본사 상품 없음')가 있으면 HOT 코드 변환 문제
SELECT CASE WHEN bgg.bsn_dt < '2026-08-26' THEN '1.전(08-14~08-25)' ELSE '2.후(08-26~)' END AS 구간,
       bgg.gds_id                                AS 옵션코드,
       ISNULL(g.gd_nm, '(본사 상품 없음)')        AS 옵션명,
       COUNT(*)                                  AS 행수
  FROM bsn_gd_gds bgg WITH(NOLOCK)
  LEFT OUTER JOIN goods g WITH(NOLOCK)
    ON g.h_id = bgg.h_id AND g.s_id = bgg.s_id AND g.shop_id = bgg.shop_id AND g.gd_id = bgg.gds_id
 WHERE bgg.h_id = @h_id AND bgg.s_id = @s_id AND bgg.shop_id = @coex
   AND bgg.bsn_dt >= '2026-08-14' AND bgg.bsn_dt < @to
 GROUP BY CASE WHEN bgg.bsn_dt < '2026-08-26' THEN '1.전(08-14~08-25)' ELSE '2.후(08-26~)' END,
          bgg.gds_id, ISNULL(g.gd_nm, '(본사 상품 없음)')
 ORDER BY 1, 4 DESC;

/* 3) 매핑 대상 음료 라인 — 주문단말별 옵션 없는 라인 / HOT 라인 ------- */
--    옵션없는라인이 키오스크 단말에만 몰리면 키오스크 쪽(가설 ②),
--    POS 단말 라인까지 같은 날 전부 비면 전송 쪽(가설 ①)
SELECT bg.shop_id,
       CONVERT(varchar(10), bg.bsn_dt, 23)                  AS 영업일,
       ISNULL(bg.bg_ord_pos_id, '(없음)')                   AS 주문단말,
       ISNULL(p.pos_nm, '')                                 AS 단말명,
       COUNT(*)                                             AS 라인수,
       SUM(CASE WHEN o.opt_cnt IS NULL THEN 1 ELSE 0 END)   AS 옵션없는라인,
       SUM(CASE WHEN o.hot_cnt > 0 THEN 1 ELSE 0 END)       AS HOT라인
  FROM bsn_gd bg WITH(NOLOCK)
  LEFT OUTER JOIN (
        SELECT shop_id, bsn_dt, bsn_no, bg_no,
               COUNT(*)                                       AS opt_cnt,
               SUM(CASE WHEN gds_id = @hot THEN 1 ELSE 0 END) AS hot_cnt
          FROM bsn_gd_gds WITH(NOLOCK)
         WHERE h_id = @h_id AND s_id = @s_id AND shop_id IN (@coex, @unj)
           AND bsn_dt >= @fm AND bsn_dt < @to
         GROUP BY shop_id, bsn_dt, bsn_no, bg_no
       ) o
    ON o.shop_id = bg.shop_id AND o.bsn_dt = bg.bsn_dt
   AND o.bsn_no  = bg.bsn_no  AND o.bg_no  = bg.bg_no
  LEFT OUTER JOIN pos p WITH(NOLOCK)
    ON p.h_id = bg.h_id AND p.s_id = bg.s_id AND p.shop_id = bg.shop_id
   AND p.pos_id = bg.bg_ord_pos_id
 WHERE bg.h_id = @h_id AND bg.s_id = @s_id AND bg.shop_id IN (@coex, @unj)
   AND bg.bsn_dt >= @fm AND bg.bsn_dt < @to
   AND bg.gd_id IN (SELECT DISTINCT base_gd_id FROM goods_kiosk_opt_map WITH(NOLOCK)
                     WHERE h_id = @h_id AND s_id = @s_id AND live_yn = 'Y')
 GROUP BY bg.shop_id, CONVERT(varchar(10), bg.bsn_dt, 23),
          ISNULL(bg.bg_ord_pos_id, '(없음)'), ISNULL(p.pos_nm, '')
 ORDER BY 1, 2, 3;

/* 4) 온도 그룹 설정 비교 (가설 ②의 핵심) ----------------------------- */
--    그룹필수 = goods_special_minor.IF_ID. 'M' 이 아니면 키오스크에서 선택 안 해도 담긴다.
--    기본구성 = goods_special.GDS_BS_YN. 'Y' 라도 필수 그룹이 아니면 자동 선택되지 않는다.
--    운정점 수정일이 08-24~08-25 이면 그날의 설정 변경이 운정점 복구 원인
SELECT gs.shop_id,
       gs.gdsmr_id,
       ISNULL(gsm.gdsmr_nm, '')                         AS 그룹명,
       ISNULL(gsm.if_id, '')                            AS 그룹필수_M,
       gsm.live_yn                                      AS 그룹사용,
       gsm.mod_dt                                       AS 그룹수정일,
       gs.gds_id                                        AS 구성품코드,
       gs.gds_nm                                        AS 구성품명,
       ISNULL(gs.gds_bs_yn, 'N')                        AS 기본구성,
       gs.live_yn                                       AS 구성사용,
       COUNT(*)                                         AS 기본품목수,
       MAX(gs.mod_dt)                                   AS 구성최종수정
  FROM goods_special gs WITH(NOLOCK)
  LEFT OUTER JOIN goods_special_minor gsm WITH(NOLOCK)
    ON gsm.h_id = gs.h_id AND gsm.s_id = gs.s_id
   AND gsm.shop_id = gs.shop_id AND gsm.gdsmr_id = gs.gdsmr_id
 WHERE gs.h_id = @h_id AND gs.s_id = @s_id AND gs.shop_id IN (@coex, @unj)
   AND gs.gdsmr_id IN (SELECT gdsmr_id FROM goods_special WITH(NOLOCK)
                        WHERE h_id = @h_id AND s_id = @s_id
                          AND shop_id IN (@coex, @unj) AND gds_id = @hot)
 GROUP BY gs.shop_id, gs.gdsmr_id, ISNULL(gsm.gdsmr_nm, ''), ISNULL(gsm.if_id, ''),
          gsm.live_yn, gsm.mod_dt, gs.gds_id, gs.gds_nm, ISNULL(gs.gds_bs_yn, 'N'), gs.live_yn
 ORDER BY 1, 2, 7;

/* 5) HOT 상품 자체 상태 비교 ----------------------------------------- */
--    표시상태(gd_dp_spc_yn) P=품절 W=준비중 이면 키오스크에서 HOT 을 고를 수 없다.
--    if_id 가 채워져 있으면 마감 전송 때 그 코드로 바뀌어 올라간다(2번에서 확인).
SELECT shop_id, gd_id, gd_nm, live_yn,
       ISNULL(gd_dp_spc_yn, 'N') AS 표시상태,
       ISNULL(if_id, '')         AS 연동코드,
       cret_dt, mod_dt
  FROM goods WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id AND shop_id IN (@coex, @unj)
   AND gd_id = @hot;

/* 6) 운정점 09-22~09-28 마감자료 도착 여부 (가설 ①) ------------------ */
--    마감 전송이 돈 날은 stt_bsn_mst 와 옵션행이 같이 올라온다.
--    stt_bsn_mst 는 있는데 옵션행만 0 → 마감 전송 중 옵션 단계만 실패(매장 cubeStation.log 확인)
--    둘 다 없음                      → 그날 마감 전송 자체를 안 함
SELECT s.shop_id,
       CONVERT(varchar(10), s.bsn_dt, 23)  AS 영업일,
       s.sb_stt_yn                         AS 마감,
       s.sb_dt                             AS 마감시각,
       (SELECT COUNT(*) FROM bsn_gd_gds x WITH(NOLOCK)
         WHERE x.h_id = s.h_id AND x.s_id = s.s_id AND x.shop_id = s.shop_id
           AND x.bsn_dt = s.bsn_dt)        AS 옵션행
  FROM stt_bsn_mst s WITH(NOLOCK)
 WHERE s.h_id = @h_id AND s.s_id = @s_id AND s.shop_id IN (@coex, @unj)
   AND s.bsn_dt >= '2026-09-22' AND s.bsn_dt < '2026-09-29'
 ORDER BY 1, 2;

/* 7) 운정점 소량 잔여 — 09-16 매핑 대상 음료의 옵션조합별 라인수 -------- */
--    여기 나온 조합을 [키오스크 옵션조합 매핑] 등록 조합과 대조한다.
--    옵션조합이 비어 있는 라인이 POS 단말이면 계산대 직접 주문(키오스크 아님),
--    반품이면 원주문 옵션 승계 대상, 등록 안 된 조합이면 매핑 추가 대상.
SELECT t.gd_id                       AS 기본품목,
       ISNULL(g.gd_nm, '')           AS 기본품목명,
       ISNULL(t.opt_set, '(옵션없음)') AS 옵션조합,
       t.주문단말,
       t.반품,
       COUNT(*)                      AS 라인수,
       SUM(t.bg_qty)                 AS 수량
  FROM (
        SELECT bg.gd_id, bg.bg_qty,
               ISNULL(bg.bg_ord_pos_id, '(없음)')                 AS 주문단말,
               CASE WHEN bm.b_rtn_st = 'C' THEN 'Y' ELSE '' END   AS 반품,
               STUFF((SELECT ',' + x.gds_id
                        FROM bsn_gd_gds x WITH(NOLOCK)
                       WHERE x.h_id = bg.h_id AND x.s_id = bg.s_id AND x.shop_id = bg.shop_id
                         AND x.bsn_dt = bg.bsn_dt AND x.bsn_no = bg.bsn_no AND x.bg_no = bg.bg_no
                       ORDER BY x.gds_id
                         FOR XML PATH('')), 1, 1, '')           AS opt_set
          FROM bsn_gd bg WITH(NOLOCK)
          JOIN bsn_mst bm WITH(NOLOCK)
            ON bm.h_id = bg.h_id AND bm.s_id = bg.s_id AND bm.shop_id = bg.shop_id
           AND bm.bsn_dt = bg.bsn_dt AND bm.bsn_no = bg.bsn_no
         WHERE bg.h_id = @h_id AND bg.s_id = @s_id AND bg.shop_id = @unj
           AND bg.bsn_dt >= '2026-09-16' AND bg.bsn_dt < '2026-09-17'
           AND bg.gd_id IN (SELECT DISTINCT base_gd_id FROM goods_kiosk_opt_map WITH(NOLOCK)
                             WHERE h_id = @h_id AND s_id = @s_id AND live_yn = 'Y')
       ) t
  LEFT OUTER JOIN goods g WITH(NOLOCK)
    ON g.h_id = @h_id AND g.s_id = @s_id AND g.shop_id = @unj AND g.gd_id = t.gd_id
 GROUP BY t.gd_id, ISNULL(g.gd_nm, ''), ISNULL(t.opt_set, '(옵션없음)'), t.주문단말, t.반품
 ORDER BY 1, 6 DESC;


/* ============================================================
   [매장 로컬 DB(MariaDB) 용] 매장 PC 원격 접속 후 실행 — SELECT 만
   로컬 DB 는 매장 하나라 h_id/s_id/shop_id 조건이 없다.
============================================================ */

/* L1) 온도 그룹 설정 — 본사 4번과 같은 값이 매장에 내려와 있는지 ----- */
--     GDS_BS_YN='Y' 이고 IF_ID<>'M' 이면 가설 ② 확정
SELECT gs.GD_ID, gs.GDSMR_ID, gsm.GDSMR_NM, IFNULL(gsm.IF_ID, '') AS IF_ID,
       gs.GDS_ID, gs.GDS_NM, IFNULL(gs.GDS_BS_YN, 'N') AS GDS_BS_YN, gs.GDS_UC, gs.LIVE_YN,
       g.LIVE_YN AS GOODS_LIVE_YN, IFNULL(g.GD_DP_SPC_YN, 'N') AS GD_DP_SPC_YN
  FROM goods_special gs
  JOIN goods_special_minor gsm ON gsm.GDSMR_ID = gs.GDSMR_ID
  LEFT JOIN goods g ON g.GD_ID = gs.GDS_ID
 WHERE gs.GDSMR_ID IN (SELECT GDSMR_ID FROM goods_special WHERE GDS_ID = '021001')
 ORDER BY gs.GD_ID, gs.GDSMR_ID, gs.SORT_NO;

/* L2) HOT 이 일일 품절로 잡혀 있는지 --------------------------------- */
SELECT * FROM sold_out WHERE GD_ID = '021001';

/* L3) 키오스크 주문 중 온도 옵션이 없는 라인 — 일자별 (코엑스·운정) --- */
--     온도없는라인 비율이 HOT 판매 비중(10~20%)과 비슷하면 가설 ② 확정
SELECT DATE_FORMAT(bg.BSN_DT, '%Y-%m-%d') AS `영업일`,
       COUNT(*) AS `키오스크_온도대상라인`,
       SUM(CASE WHEN EXISTS (
                SELECT 1 FROM bsn_gd_gds x
                 WHERE x.SHOP_ID = bg.SHOP_ID AND x.BSN_DT = bg.BSN_DT
                   AND x.BSN_NO = bg.BSN_NO AND x.BG_NO = bg.BG_NO
                   AND x.GDS_ID IN (SELECT GDS_ID FROM goods_special
                                     WHERE GDSMR_ID IN (SELECT GDSMR_ID FROM goods_special
                                                         WHERE GDS_ID = '021001')))
                THEN 0 ELSE 1 END) AS `온도없는라인`
  FROM bsn_gd bg
 WHERE bg.STB_ID = 'KIOSK'
   AND bg.BSN_DT >= '2026-08-10'
   AND bg.GD_ID IN (SELECT DISTINCT GD_ID FROM goods_special WHERE GDS_ID = '021001')
 GROUP BY DATE_FORMAT(bg.BSN_DT, '%Y-%m-%d')
 ORDER BY 1;

/* L4) 운정점 09-22~09-28 — 로컬에는 옵션행이 있는지, 마감 전송 표시는 어떤지 */
--     로컬 옵션행이 있으면 CubeStation 마감 [전송] 버튼으로 그날을 다시 보내 복원 가능
--     (옵션행 전송은 MERGE 라 여러 번 보내도 중복 안 됨)
SELECT DATE_FORMAT(s.BSN_DT, '%Y-%m-%d') AS `영업일`,
       s.SB_STT_YN AS `마감`, IFNULL(s.SB_TRN_YN, 'N') AS `전송`, s.SB_DT AS `마감시각`,
       (SELECT COUNT(*) FROM bsn_gd_gds x WHERE x.BSN_DT = s.BSN_DT) AS `로컬옵션행`
  FROM stt_bsn_mst s
 WHERE s.BSN_DT >= '2026-09-22' AND s.BSN_DT < '2026-09-29'
 ORDER BY 1;
--     매장 SHOP_STT_TRS_ST(마감 전송 방법): F 일 때만 마감 시 자동 전송
SELECT SHOP_ID, IFNULL(SHOP_STT_TRS_ST, 'N') AS SHOP_STT_TRS_ST FROM shop;
--     그날 마감 전송 결과는 매장 PC cubeStation.log 의 "세트 구성품 전송" / "마감 CC 전송" 줄로 확인
