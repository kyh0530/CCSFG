/* =============================================================
   세트상품 구성 — 추가금액이 있는데 '추가금 적용'이 꺼져 있는 행 복구
   -------------------------------------------------------------
   원인 : webCC 세트상품 등록(GoodsAddFctCret)의 즐겨찾기 그리드에 PB ue_autodata 규칙
          (gds_uc <> 0 → gds_uc_reapl_yn = 'Y')이 빠져 있어, 즐겨찾기 [적용]으로 만든 구성이
          추가금액이 있어도 gds_uc_reapl_yn = 'N' 으로 저장됐다. (2026-09-18.07 에서 코드 수정)
          CubeStation 포스는 이 값이 'Y' 일 때만 구성품 추가금을 받으므로 추가금 없이 팔린다.
   판단 : 이 컬럼은 PB 두 DataWindow 모두 visible=0 이라 사용자가 정하는 값이 아니다.
          PB 로 저장한 행은 항상 금액과 일치하므로, 금액 ≠ 0 인데 'N' 인 행은 이 결함으로 생긴 것이다.
   반영 : 매장은 수정일시(mod_dt) 기준으로 변경분을 받는다. 저장 코드와 같이
          goods_special 과 세트 본상품 goods 의 mod_dt 를 함께 갱신해야 매장 포스에 내려간다.

   실행 : 각 센터 DB(CUBECENTER). 운영 시간 외 권장 (goods_special 은 금액 컬럼 인덱스가 없어 훑는다).
          1) 확인 조회 → 2) BEGIN TRAN 블록 실행 → 건수 확인 후 COMMIT (이상하면 ROLLBACK)
          특정 본사만 하려면 각 문장의 주석 처리된 h_id 조건을 풀고 본사 ID 를 넣는다.
   ※ Claude Code 는 파일만 작성. 운영 DB 는 사용자가 직접 실행.
   ============================================================= */

/* ── 1) 확인 조회 : 고칠 대상 ── */
SELECT gs.h_id, gs.s_id, gs.shop_id, gs.gd_id, g.gd_nm AS 세트상품명,
       gs.gds_id, gs.gds_nm AS 구성품명, gs.gds_uc AS 추가금액,
       gs.gds_uc_reapl_yn AS 추가금적용, gs.live_yn, gs.mod_dt
  FROM goods_special gs WITH(NOLOCK)
  LEFT JOIN goods g WITH(NOLOCK)
    ON g.h_id = gs.h_id AND g.s_id = gs.s_id AND g.shop_id = gs.shop_id AND g.gd_id = gs.gd_id
 WHERE gs.gds_uc <> 0
   AND (gs.gds_uc_reapl_yn IS NULL OR gs.gds_uc_reapl_yn <> 'Y')
   -- AND gs.h_id = '본사ID'
 ORDER BY gs.h_id, gs.s_id, gs.shop_id, gs.gd_id, gs.gds_id;

/* 즐겨찾기(goods_special_bookmark) 쪽 대상 — [적용] 은 이제 금액으로 다시 정하므로 참고용 */
SELECT h_id, s_id, shop_id, gdsb_no, gds_id, gds_nm, gds_uc, gds_uc_reapl_yn
  FROM goods_special_bookmark WITH(NOLOCK)
 WHERE gds_uc <> 0
   AND (gds_uc_reapl_yn IS NULL OR gds_uc_reapl_yn <> 'Y')
   -- AND h_id = '본사ID'
 ORDER BY h_id, s_id, shop_id, gdsb_no;


/* ── 2) 복구 : 한 트랜잭션. 건수 확인 후 COMMIT ── */
BEGIN TRAN;

-- ① 세트 본상품 수정일시 갱신 (구성 행을 고치기 전에 — 고친 뒤엔 대상 조건에 안 걸린다)
UPDATE g
   SET g.mod_usrid = 'DATAFIX', g.mod_dt = GETDATE()
  FROM goods g
  JOIN (SELECT DISTINCT h_id, s_id, shop_id, gd_id
          FROM goods_special WITH(NOLOCK)
         WHERE gds_uc <> 0
           AND (gds_uc_reapl_yn IS NULL OR gds_uc_reapl_yn <> 'Y')
           -- AND h_id = '본사ID'
       ) t
    ON g.h_id = t.h_id AND g.s_id = t.s_id AND g.shop_id = t.shop_id AND g.gd_id = t.gd_id;
SELECT @@ROWCOUNT AS 세트상품_갱신건수;

-- ② 구성 행 추가금 적용 켜기
UPDATE goods_special
   SET gds_uc_reapl_yn = 'Y', mod_usrid = 'DATAFIX', mod_dt = GETDATE()
 WHERE gds_uc <> 0
   AND (gds_uc_reapl_yn IS NULL OR gds_uc_reapl_yn <> 'Y');
   -- AND h_id = '본사ID'
SELECT @@ROWCOUNT AS 구성행_갱신건수;

-- ③ 즐겨찾기도 같은 규칙으로 맞춘다 (매장으로 내려가는 표는 아님)
UPDATE goods_special_bookmark
   SET gds_uc_reapl_yn = 'Y'
 WHERE gds_uc <> 0
   AND (gds_uc_reapl_yn IS NULL OR gds_uc_reapl_yn <> 'Y');
   -- AND h_id = '본사ID'
SELECT @@ROWCOUNT AS 즐겨찾기_갱신건수;

-- 건수가 1) 확인 조회와 맞으면 COMMIT, 아니면 ROLLBACK
-- COMMIT;
-- ROLLBACK;
