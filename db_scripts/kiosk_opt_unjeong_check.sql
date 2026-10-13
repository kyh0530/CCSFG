/* ============================================================
   [진단 전용 · SELECT 만 있음] 운정점 키오스크 옵션 미기록 점검 (본사 DB)
   접수 : 2026-10-01 인케이코리아
          · 08-13~08-24 HOT 만 사라짐, 08-25 복구
          · 09-24~09-26 옵션 전체 사라짐, 09-27 복구
          · 옵션 정상인 날에도 하루 1~20잔 매핑 안 됨 (예: 09-16 20잔)

   코엑스점에서 확인된 원인 (kiosk_opt_hot_missing_check.sql, 2026-10-12)
     · HOT(021001)의 연동 ID = 020001 → 옵션을 올릴 때 HOT 이 에스프레소 코드로 바뀜.
     · 이 코드 변환은 CDPos(CubeStation 마감 전송)뿐 아니라 기존 POS 도 똑같이 한다
       (PB cubepos d_upload_bsn_gd_gds.srd 40~45행: gds_id·gd_id 를 goods.if_id 로 치환).
     · 운정점 HOT 의 본사 연동 ID 도 020001 (브랜드 전 매장 공통).
     ⇒ 운정점도 같은 원인일 수 있다. 단 08-25 이후 정상이었다면 매장 PC 의 연동 ID 가
       그 사이 달라졌거나, 다른 원인이다. 아래 A 로 가른다.

   ── 실행 결과 (2026-10-12) : 운정점 = INC06 ──
     · A: 08-11~12 HOT 정상·020001 0 → 08-13~24 HOT 0·020001 하루 2~33행 → 08-25부터 HOT 정상·020001 0.
       ⇒ 08-13~24 HOT 누락은 코엑스점과 같은 원인(연동 ID 로 HOT 이 020001 로 바뀜). 그 기간 020001 147행 = 전부 HOT.
     · B: 같은 08-13~23 에 파인 콜라다 판매도 C00004 로 올라옴(변환이 판매·옵션 모두에 걸린 기간).
       08-24 는 판매는 003271, 옵션은 아직 020001 → 그 무렵 매장 쪽 전송 방식이나 연동 ID 가 바뀐 것으로 보임.
     · 09-24~26: 판매 라인(791·1,089·1,000)과 마감 자료는 본사에 있는데 옵션행만 0 → 옵션만 안 올라옴.
     · 09-09부터 옵션 있는 라인 비율이 약 15% → 55% 로 뜀(그날 매장 쪽 변화 있음, 참고).
     · E(09-16): 옵션 없이 기록된 매핑 대상 라인 25라인·32잔(반품 3라인 제외), 대부분 POS02·POS03.
     · 보정: bsn_gd_gds_hot_ifid_fix.sql 을 INC06 / 08-13~08-24 / 147행으로 실행.
     · 보정 후 재실행(10-12): 08-13~24 HOT 2~33행 복원, 에스프레소코드 전 기간 0 → HOT 보정 완료.
       남은 것: 09-24~26 옵션행 0(매장 POS 마감 등록 화면에서 날짜별 재전송),
       D 의 연동 ID 5건 그대로(브랜드 일괄 정리 전), 파인 콜라다 판매 08-13~23 C00004 86라인(인크 판단).

   전체를 한 번에 실행한다 (DECLARE 변수가 같은 묶음 안에 있어야 함).
   ※ 조회만 한다. 데이터 변경 없음.
============================================================ */

DECLARE @h_id varchar(10) = 'INC',
        @s_id varchar(10) = 'INC01',
        @unj  varchar(10);

/* 0) 운정점 매장코드 — 2개 이상 나오면 맞는 코드를 아래 SET 에 직접 넣는다 -------- */
SELECT shop_id, shop_nm
  FROM shop WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id AND shop_nm LIKE '%운정%';

SELECT TOP 1 @unj = shop_id
  FROM shop WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id AND shop_nm LIKE '%운정%'
 ORDER BY shop_id;
-- SET @unj = 'INC0?';   -- 0번이 여러 개면 여기서 지정

/* A) 일자별 옵션코드 — 원인 판별의 핵심 -------------------------------------- */
--    08-13~24 HOT=0 이고 에스프레소코드가 평소보다 많으면 → 코엑스와 같은 연동 ID 원인
--                                                       (HOT 이 020001 로 바뀌어 올라감)
--    08-13~24 HOT=0 인데 에스프레소코드도 평소 수준이면   → HOT 자체가 기록 안 됨(다른 원인)
--    09-24~26 옵션행=0                                  → 그날 옵션 데이터가 본사에 안 올라옴
SELECT CONVERT(varchar(10), bsn_dt, 23)                       AS 영업일,
       COUNT(*)                                               AS 옵션행,
       SUM(CASE WHEN gds_id = '021001' THEN 1 ELSE 0 END)     AS HOT,
       SUM(CASE WHEN gds_id = '021000' THEN 1 ELSE 0 END)     AS ICED,
       SUM(CASE WHEN gds_id = '020001' THEN 1 ELSE 0 END)     AS 에스프레소코드
  FROM bsn_gd_gds WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id AND shop_id = @unj
   AND bsn_dt >= '2026-08-05' AND bsn_dt < '2026-10-12'
 GROUP BY CONVERT(varchar(10), bsn_dt, 23)
 ORDER BY 1;

/* B) 일자별 판매 라인 — 매출은 있는데 옵션만 없는지, 어느 POS 로 올라왔는지 ---------- */
--    옵션있는라인=0 인데 판매라인은 평소 수준 → 매출은 올라왔고 옵션만 빠짐(09-24~26 확인용)
--    파인콜라다가 C00004 로 올라온 날 → 그날은 CDPos(CubeStation)로 전송된 것
--    (CubeStation 실시간 전송은 판매 코드도 연동 ID 로 바꿈. 기존 POS 매장은 003271 그대로였음)
--    (SQL Server 는 SUM 안에 하위 쿼리를 못 쓰므로 옵션 있는 라인을 먼저 묶어 조인한다)
SELECT CONVERT(varchar(10), bg.bsn_dt, 23)                            AS 영업일,
       COUNT(*)                                                       AS 판매라인,
       SUM(CASE WHEN o.bg_no IS NOT NULL THEN 1 ELSE 0 END)           AS 옵션있는라인,
       SUM(CASE WHEN bg.gd_id = 'C00004' THEN 1 ELSE 0 END)           AS 파인콜라다_C00004,
       SUM(CASE WHEN bg.gd_id = '003271' THEN 1 ELSE 0 END)           AS 파인콜라다_003271
  FROM bsn_gd bg WITH(NOLOCK)
  LEFT OUTER JOIN (
        SELECT bsn_dt, bsn_no, bg_no
          FROM bsn_gd_gds WITH(NOLOCK)
         WHERE h_id = @h_id AND s_id = @s_id AND shop_id = @unj
           AND bsn_dt >= '2026-08-05' AND bsn_dt < '2026-10-12'
         GROUP BY bsn_dt, bsn_no, bg_no
       ) o
    ON o.bsn_dt = bg.bsn_dt AND o.bsn_no = bg.bsn_no AND o.bg_no = bg.bg_no
 WHERE bg.h_id = @h_id AND bg.s_id = @s_id AND bg.shop_id = @unj
   AND bg.bsn_dt >= '2026-08-05' AND bg.bsn_dt < '2026-10-12'
 GROUP BY CONVERT(varchar(10), bg.bsn_dt, 23)
 ORDER BY 1;

/* C) 09-20~09-30 마감 자료 — 옵션 데이터는 마감 업로드 때 함께 올라간다 ------------ */
--    마감=Y 인데 옵션행=0 → 마감 업로드 중 옵션 단계만 빠짐 / 행 자체가 없음 → 마감 업로드 안 함
SELECT CONVERT(varchar(10), s.bsn_dt, 23)  AS 영업일,
       s.sb_stt_yn                         AS 마감,
       s.sb_dt                             AS 마감시각,
       (SELECT COUNT(*) FROM bsn_gd_gds x WITH(NOLOCK)
         WHERE x.h_id = s.h_id AND x.s_id = s.s_id AND x.shop_id = s.shop_id
           AND x.bsn_dt = s.bsn_dt)        AS 옵션행
  FROM stt_bsn_mst s WITH(NOLOCK)
 WHERE s.h_id = @h_id AND s.s_id = @s_id AND s.shop_id = @unj
   AND s.bsn_dt >= '2026-09-20' AND s.bsn_dt < '2026-10-01'
 ORDER BY 1;

/* D) 운정점 연동 ID 가 자기 코드와 다른 상품 (본사) ------------------------------ */
SELECT gd_id, gd_nm, if_id AS 연동ID, mod_usrid, mod_dt
  FROM goods WITH(NOLOCK)
 WHERE h_id = @h_id AND s_id = @s_id AND shop_id = @unj
   AND if_id IS NOT NULL AND if_id <> '' AND if_id <> gd_id
 ORDER BY gd_id;

/* E) 소량 잔여 — 09-16 매핑 대상 음료의 옵션조합별 라인수 ------------------------ */
--    옵션조합이 비어 있는 라인이 POS 단말이면 계산대 직접 주문(키오스크 아님),
--    반품이면 원주문 옵션 승계 대상, 등록 안 된 조합이면 매핑 추가 대상.
SELECT t.gd_id                         AS 기본품목,
       ISNULL(g.gd_nm, '')             AS 기본품목명,
       ISNULL(t.opt_set, '(옵션없음)')  AS 옵션조합,
       t.주문단말,
       t.반품,
       COUNT(*)                        AS 라인수,
       SUM(t.bg_qty)                   AS 수량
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
