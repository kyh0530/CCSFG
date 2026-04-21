/* =============================================================
   라벨 템플릿 – gd_uc(판매가)를 required_fields → optional_fields 이동
   =============================================================
   대상   : 기본 PriceTagSimple 템플릿 2종 (40×30, 50×30)
            - shared_yn='Y' (전체 공용)이며 template_name이 초기값 그대로인 row만
   목적   : 판매가를 "필수 항목(항상 출력)"에서 "선택 항목(체크 시 출력)"으로 변경
   실행   : 본인이 직접 운영 DB에서 1회 실행 (Claude Code는 DB 직접 조작 금지)
   안전   : JSON 문자열을 통째 대체. 이미 이동된 row는 WHERE로 걸러짐.
   ============================================================= */

/* ── 1. 가격표 심플 (40×30) ──────────────────────────────────── */
UPDATE LABEL_TEMPLATE
   SET required_fields =
         '[{"field":"gd_nm","x":2,"y":4,"w":36,"h":5,"size":9,"bold":true,"align":"center"},'
       + '{"field":"gd_barcode","x":5,"y":10,"w":30,"h":8,"render":"barcode"}]',
       optional_fields =
         '[{"field":"gd_uc","x":2,"y":19,"w":36,"h":6,"size":13,"bold":true,"align":"center","format":"money"},'
       + '{"field":"gd_origin_nm","x":2,"y":26,"size":6,"prefix":"원산지: "},'
       + '{"field":"shop_nm","x":22,"y":1,"w":16,"h":3,"size":6,"align":"right"},'
       + '{"field":"mfr_date","x":2,"y":27,"size":6,"format":"date","prefix":"제조 "},'
       + '{"field":"exp_date","x":22,"y":27,"size":6,"format":"date","prefix":"유통 "}]',
       mod_usrid = 'SYS',
       mod_dt    = GETDATE()
 WHERE component_name = 'PriceTagSimple'
   AND width_mm  = 40.0
   AND height_mm = 30.0
   AND shared_yn = 'Y'
   AND required_fields LIKE '%"gd_uc"%';   -- 이미 이동된 row 스킵
GO

/* ── 2. 가격표 와이드 (50×30) ────────────────────────────────── */
UPDATE LABEL_TEMPLATE
   SET required_fields =
         '[{"field":"gd_nm","x":2,"y":4,"w":46,"h":5,"size":10,"bold":true,"align":"center"},'
       + '{"field":"gd_barcode","x":7,"y":10,"w":36,"h":8,"render":"barcode"}]',
       optional_fields =
         '[{"field":"gd_uc","x":2,"y":19,"w":46,"h":6,"size":14,"bold":true,"align":"center","format":"money"},'
       + '{"field":"gd_origin_nm","x":2,"y":26,"size":6,"prefix":"원산지: "},'
       + '{"field":"shop_nm","x":30,"y":1,"w":18,"h":3,"size":6,"align":"right"},'
       + '{"field":"mfr_date","x":2,"y":27,"size":6,"format":"date","prefix":"제조 "},'
       + '{"field":"exp_date","x":28,"y":27,"size":6,"format":"date","prefix":"유통 "}]',
       mod_usrid = 'SYS',
       mod_dt    = GETDATE()
 WHERE component_name = 'PriceTagSimple'
   AND width_mm  = 50.0
   AND height_mm = 30.0
   AND shared_yn = 'Y'
   AND required_fields LIKE '%"gd_uc"%';
GO

/* ── 3. 결과 확인 ────────────────────────────────────────────── */
SELECT template_id, template_name, width_mm, height_mm,
       required_fields, optional_fields, mod_dt
  FROM LABEL_TEMPLATE WITH(NOLOCK)
 WHERE component_name = 'PriceTagSimple'
 ORDER BY width_mm;
GO
