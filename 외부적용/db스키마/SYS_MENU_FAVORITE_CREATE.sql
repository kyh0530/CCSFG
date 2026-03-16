-- ============================================================
-- SYS_MENU_FAVORITE  –  사용자별 즐겨찾기 메뉴
-- ============================================================
-- 사용자(USERNAME)별로 즐겨찾기 메뉴를 저장한다.
-- SORT_NO로 드래그 순서를 관리한다.
-- H_ID를 포함하여 본사별 분리 가능 (향후 확장).
-- ============================================================

CREATE TABLE SYS_MENU_FAVORITE (
    H_ID        NVARCHAR(20)   NOT NULL DEFAULT 'ALL',   -- 본사 ID
    USERNAME    NVARCHAR(50)   NOT NULL,                  -- 사용자 ID (CC_USER.CCU_ID)
    MENU_ID     NVARCHAR(50)   NOT NULL,                  -- 메뉴 ID (SYS_MENU.MENU_ID, 소분류만)
    SORT_NO     INT            NOT NULL DEFAULT 0,        -- 정렬 순번 (드래그 순서)
    REG_DT      DATETIME       NOT NULL DEFAULT GETDATE(),-- 등록일시

    CONSTRAINT PK_SYS_MENU_FAVORITE
        PRIMARY KEY (H_ID, USERNAME, MENU_ID)
);

-- 사용자별 즐겨찾기 목록 조회 시 정렬용 인덱스
CREATE INDEX IX_SYS_MENU_FAVORITE_SORT
    ON SYS_MENU_FAVORITE (H_ID, USERNAME, SORT_NO);
