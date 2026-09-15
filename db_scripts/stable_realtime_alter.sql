/* =============================================================
   실시간 테이블 현황 — 컬럼 추가
   -------------------------------------------------------------
   실행 대상: 각 센터 DB(CUBECENTER) — CC1, CC2, CC-AK, CCG, CCHM
             (설정 DB인 CUBE_ACCDT 아님)

   [무엇을 위한 것인가]
   매장 POS(CubeStation)가 테이블(좌석) 사용 현황을 5분마다 본사로 올려
   보내고, webCC 의 [매출조회 > 실시간 판매 분석 > 테이블] 탭이 그것을 그린다.

   1) SHOP.SHOP_STB_TRN_YN
      매장별 on/off 스위치. 'Y' 인 매장만 POS 가 현황을 보내고,
      'Y' 인 매장에만 [테이블] 탭이 보인다. NULL/'N' = 사용 안 함.
      webCC 매장 등록 > 연동 설정에서 토글로 켜고 끈다.

   2) STABLE 좌표 컬럼 7개
      테이블 배치도를 그리기 위한 것. 매장 로컬 DB(MariaDB)에는 이미 있으나
      센터에는 없어서 그동안 올라오지 못했다. 논리 캔버스 1000x630 기준 정수 px,
      STB_SHAPE 는 'R'=사각 / 'C'=원 (CubeStation table_layout_db.py 규약).

      ※ 이 컬럼들이 비어 있어도 화면은 동작한다. 좌표가 없으면 테이블분류의
        가로 칸수(STABLE_MINOR.STBMR_WDT_ROW)에 따라 격자로 그린다.

   [주의]
   · 재실행해도 안전하다 (컬럼이 있으면 건너뛴다).
   · 인덱스는 만들지 않는다. STABLE 조회는 PK(H_ID,S_ID,SHOP_ID,STB_ID)
     앞 3개로 Seek 하므로 충분하다.
   · 운영 중 실행 가능한 ALTER 다 (NULL 허용 컬럼 추가는 메타데이터만 변경).
   ============================================================= */

/* ── 1) 매장별 사용 여부 ──────────────────────────────────── */
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
     WHERE object_id = OBJECT_ID('dbo.SHOP') AND name = 'SHOP_STB_TRN_YN'
)
BEGIN
    ALTER TABLE dbo.SHOP ADD SHOP_STB_TRN_YN varchar(1) NULL;
END
GO


/* ── 2) 테이블 배치 좌표 ──────────────────────────────────── */
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
     WHERE object_id = OBJECT_ID('dbo.STABLE') AND name = 'STB_X'
)
BEGIN
    ALTER TABLE dbo.STABLE ADD
        STB_X       int         NULL,   -- 배치 X (논리 캔버스 1000 기준)
        STB_Y       int         NULL,   -- 배치 Y (논리 캔버스  630 기준)
        STB_W       int         NULL,   -- 칸 너비
        STB_H       int         NULL,   -- 칸 높이
        STB_SHAPE   varchar(10) NULL,   -- 모양 'R'=사각(기본) / 'C'=원
        STB_ROOM_YN varchar(1)  NULL,   -- 룸 여부 'Y'/'N'
        STB_CS_CNT  smallint    NULL;   -- 좌석 인원수
END
GO


/* ── 확인용 ────────────────────────────────────────────────
SELECT name, TYPE_NAME(user_type_id) AS type_nm, max_length, is_nullable
  FROM sys.columns
 WHERE object_id = OBJECT_ID('dbo.STABLE')
   AND name IN ('STB_X','STB_Y','STB_W','STB_H','STB_SHAPE','STB_ROOM_YN','STB_CS_CNT')
 ORDER BY column_id;

SELECT name FROM sys.columns
 WHERE object_id = OBJECT_ID('dbo.SHOP') AND name = 'SHOP_STB_TRN_YN';

-- 현황을 켠 매장 목록
SELECT H_ID, S_ID, SHOP_ID, SHOP_NM
  FROM SHOP WITH(NOLOCK)
 WHERE ISNULL(SHOP_STB_TRN_YN, 'N') = 'Y';
   ──────────────────────────────────────────────────────── */
