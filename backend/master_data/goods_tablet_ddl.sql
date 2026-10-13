-- 태블릿(QR) 상품 관리 goods_tablet. 운영 센터 DB 전부(CC1, CC2, CCG, CCHM)에 사용자가 적용
-- 사장이 고친 값만 담는다. NULL 이면 goods 값(또는 적힌 기본값)을 쓴다.
-- CubeStation goods_tablet 대응: GD_NM->gdt_nm, GD_PRINT_NM->gdt_prt_nm, GD_*_NM->gdt_*_nm, GD_DESC*->gdt_desc*
-- DDL 변경관리에 붙여 넣으므로 4000자 이하, cp949 문자만 쓴다.

CREATE TABLE goods_tablet (
    h_id            VARCHAR(10)    NOT NULL,
    s_id            VARCHAR(10)    NOT NULL,
    shop_id         VARCHAR(10)    NOT NULL,
    gd_id           VARCHAR(20)    NOT NULL,

    gdmr_id         VARCHAR(20)    NULL,   -- 태블릿 소분류
    sort_no         INT            NULL,   -- 정렬순서
    gdt_nm          NVARCHAR(100)  NULL,   -- 태블릿 표시명
    gdt_eng_nm      NVARCHAR(200)  NULL,   -- 표시명 영어
    gdt_chn_nm      NVARCHAR(200)  NULL,   -- 표시명 중국어
    gdt_jpn_nm      NVARCHAR(200)  NULL,   -- 표시명 일본어
    gdt_prt_nm      NVARCHAR(100)  NULL,   -- 주문서 출력명
    badge           NVARCHAR(20)   NULL,   -- 배지 "텍스트|#색상"
    gd_status       VARCHAR(2)     NULL,   -- N정상 S품절 P준비중 B공백 (NULL=N)
    live_yn         CHAR(1)        NULL,   -- 태블릿 노출

    gd_desc_yn      CHAR(1)        NULL,   -- 설명 팝업 사용 (NULL=N)
    gdt_desc        NVARCHAR(4000) NULL,   -- 상품설명 HTML (NULL=goods.memo)
    gdt_desc_eng    NVARCHAR(4000) NULL,
    gdt_desc_chn    NVARCHAR(4000) NULL,
    gdt_desc_jpn    NVARCHAR(4000) NULL,

    use_sun         CHAR(1)        NULL,   -- 판매 요일 (NULL=Y)
    use_mon         CHAR(1)        NULL,
    use_tue         CHAR(1)        NULL,
    use_wed         CHAR(1)        NULL,
    use_thu         CHAR(1)        NULL,
    use_fri         CHAR(1)        NULL,
    use_sat         CHAR(1)        NULL,
    use_hol         CHAR(1)        NULL,   -- 공휴일
    use_time_from   VARCHAR(5)     NULL,   -- 판매 시작 HH:MM
    use_time_to     VARCHAR(5)     NULL,   -- 판매 종료 HH:MM

    min_qty         INT            NULL,   -- 최소 주문수량
    max_qty         INT            NULL,   -- 최대 주문수량
    click_qty       INT            NULL,   -- 한 번 누를 때 수량
    first_qty       INT            NULL,   -- 후불 첫주문 수량

    first_order_yn  CHAR(1)        NULL,   -- 첫주문 가능 (NULL=Y)
    add_order_yn    CHAR(1)        NULL,   -- 추가주문 가능 (NULL=Y)
    order_msg       NVARCHAR(200)  NULL,   -- 주문 완료 문구

    cret_usrid      VARCHAR(20)    NULL,
    cret_dt         DATETIME       NULL,
    mod_usrid       VARCHAR(20)    NULL,
    mod_dt          DATETIME       NULL,
    CONSTRAINT pk_goods_tablet PRIMARY KEY (h_id, s_id, shop_id, gd_id)
);
