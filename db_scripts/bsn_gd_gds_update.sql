-- 세트판매내역 bsn_gd_gds.gd_Id에 bsn_gd.gd_Id가 입력이 안되서 수정
/* 운영 백업 */
-- SELECT * INTO bsn_gd_gds_bak_20260814 FROM bsn_gd_gds WITH (NOLOCK) WHERE H_ID = 'INC';

/* 데이터 업데이트 */
UPDATE bgg
   SET bgg.GD_ID = bg.GD_ID
  FROM bsn_gd_gds AS bgg
  JOIN SHOP AS s WITH (NOLOCK)
    ON s.H_ID = bgg.H_ID AND s.S_ID = bgg.S_ID AND s.SHOP_ID = bgg.SHOP_ID
  JOIN bsn_gd AS bg WITH (NOLOCK)
    ON bg.H_ID    = bgg.H_ID
   AND bg.S_ID    = bgg.S_ID
   AND bg.SHOP_ID = bgg.SHOP_ID
   AND bg.BSN_DT  = bgg.BSN_DT
   AND bg.BSN_NO  = bgg.BSN_NO
   AND bg.BG_NO   = bgg.BG_NO
 WHERE s.H_ID = 'INC'
   AND bgg.GD_ID  = bgg.GDS_ID
   AND bg.GD_ID  <> bgg.GDS_ID;