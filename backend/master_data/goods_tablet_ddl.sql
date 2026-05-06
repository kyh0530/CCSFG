-- 태블릿 상품 관리 (m_good_tablet_cret) 전용 테이블
-- WebCC: H_ID/S_ID/SHOP_ID 멀티테넌트 + GD_ID 단위로 태블릿 표시 옵션 저장
-- 운영DB에 직접 적용 (Claude는 SELECT 외 DDL/DML 실행 금지)

CREATE TABLE goods_tablet (
    h_id          VARCHAR(10)   NOT NULL,
    s_id          VARCHAR(10)   NOT NULL,
    shop_id       VARCHAR(10)   NOT NULL,
    gd_id         VARCHAR(20)   NOT NULL,
    gd_nm         NVARCHAR(100) NULL,   -- 태블릿 표시명 (비우면 goods.gd_nm 사용)
    badge         NVARCHAR(20)  NULL,   -- 배지 (NEW, HOT 등)
    gd_status     VARCHAR(2)    NULL,   -- N=정상, S=품절, P=준비중, B=공백
    sort_no       INT           NULL,   -- 태블릿 전용 정렬순서 (NULL이면 goods.sort_no)
    live_yn       CHAR(1)       NULL,   -- 태블릿 노출 여부 (NULL이면 goods.live_yn)
    cret_usrid    VARCHAR(20)   NULL,
    cret_dt       DATETIME      NULL,
    mod_usrid     VARCHAR(20)   NULL,
    mod_dt        DATETIME      NULL,
    CONSTRAINT pk_goods_tablet PRIMARY KEY (h_id, s_id, shop_id, gd_id)
);
