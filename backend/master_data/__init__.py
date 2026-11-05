from master_data.goods_cret_router import router as goods_cret_router #상품 등록
from master_data.goods_kind_cret_router import router as goods_kind_cret_router #상품분류 등록
from master_data.goods_easy_cret_router import router as goods_easy_cret_router #상품PLU 관리
from master_data.goods_vrf_router import router as goods_vrf_router #매장별 등록상품 조회
from master_data.goods_soldout_mng_router import router as goods_soldout_mng_router #품절상품 관리
from master_data.printer_gd_cret_router import router as printer_gd_cret_router #프린터상품 등록
from master_data.goods_add_fct_cret_router import router as goods_add_fct_cret_router #상품 부가기능 등록
from master_data.shop_cret_router import router as shop_cret_router #매장 등록
from master_data.shop_master_cret_router import router as shop_master_cret_router #매장마스터 수신관리
from master_data.hsb_cret_router import router as hsb_cret_router #본사/브랜드/지사 등록
from master_data.pos_cret_router import router as pos_cret_router #POS 등록
from master_data.suser_cret_router import router as suser_cret_router #직원 등록
from master_data.suser_minor_cret_router import router as suser_minor_cret_router #직원분류 등록
from master_data.discount_minor_cret_router import router as discount_minor_cret_router #할인분류 등록
from master_data.discount_cret_router import router as discount_cret_router #할인 등록
from master_data.del_pps_cret_router import router as del_pps_cret_router #취소/반품 등록
from master_data.stable_cret_router import router as stable_cret_router #테이블 등록
from master_data.stable_minor_cret_router import router as stable_minor_cret_router #테이블분류 등록
from master_data.voucher_cret_router import router as voucher_cret_router #상품권 등록
from master_data.shop_tm_minor_cret_router import router as shop_tm_minor_cret_router #시간대 소분류 등록
from master_data.goods_image_cret_router import router as goods_image_cret_router #상품 이미지 등록
from master_data.promotion_cret_router import router as promotion_cret_router #프로모션 등록
from master_data.goods_excel_cret_router import router as goods_excel_cret_router #상품엑셀 등록
from master_data.goods_tablet_cret_router import router as goods_tablet_cret_router #태블릿 상품 관리
from master_data.prepaid_card_rate_cret_router import router as prepaid_card_rate_cret_router #선불카드 충전유형 등록
from master_data.shop_audit_cret_router import router as shop_audit_cret_router #매장 체크리스트 등록
from master_data.customer_cret_router import router as customer_cret_router #고객 관리 등록
from master_data.customer_minor_cret_router import router as customer_minor_cret_router #고객 분류 등록
from master_data.goods_kiosk_opt_map_router import router as goods_kiosk_opt_map_router #키오스크 옵션조합 매핑관리
from master_data.online_crg_code_cret_router import router as online_crg_code_cret_router #온라인결제 세부항목 관리
from master_data.gift_coupon_cret_router import router as gift_coupon_cret_router #상품교환권(무기명 금액쿠폰) 등록
from master_data.goods_rename_cret_router import router as goods_rename_cret_router  # [CCSFG] 상품명칭 등록
from master_data.unit_cret_router import router as unit_cret_router  # [CCSFG] 단위 등록
from master_data.goods_pattern_cret_router import router as goods_pattern_cret_router  # [CCSFG] 상품 유형 등록
from master_data.goods_rst_cret_router import router as goods_rst_cret_router  # [CCSFG] 상품 예약 등록
from master_data.shoppt_cret_router import router as shoppt_cret_router  # [CCSFG] 매장 유형 등록
from master_data.shop_asset_cret_router import router as shop_asset_cret_router  # [CCSFG] 매장 자산 등록
from master_data.shop_sv_cret_router import router as shop_sv_cret_router  # [CCSFG] 슈퍼바이저 관리
from master_data.shop_info_rtv_router import router as shop_info_rtv_router  # [CCSFG] 매장 정보 조회
from master_data.commoncd_cret_router import router as commoncd_cret_router  # [CCSFG] 공통코드 등록
from master_data.sys_master_cret_router import router as sys_master_cret_router  # [CCSFG] VAN 등록 · 카드사 등록
from master_data.customer_style_cret_router import router as customer_style_cret_router  # [CCSFG] 방문객 유형 등록
from master_data.pos_printer_cret_router import router as pos_printer_cret_router  # [CCSFG] 포스 프린터 관리
from master_data.print_form_event_router import router as print_form_event_router  # [CCSFG] 영수증 이벤트 관리
from master_data.print_form_amt_router import router as print_form_amt_router  # [CCSFG] 영수증 금액 이벤트(매장)

routers = [goods_cret_router, goods_kind_cret_router, goods_easy_cret_router, goods_vrf_router, goods_soldout_mng_router, printer_gd_cret_router, goods_add_fct_cret_router, shop_cret_router, shop_master_cret_router, hsb_cret_router, pos_cret_router, suser_cret_router, suser_minor_cret_router, discount_minor_cret_router, discount_cret_router, del_pps_cret_router, stable_cret_router, stable_minor_cret_router, voucher_cret_router, shop_tm_minor_cret_router, goods_image_cret_router, promotion_cret_router, goods_excel_cret_router, goods_tablet_cret_router, prepaid_card_rate_cret_router, shop_audit_cret_router, customer_cret_router, customer_minor_cret_router, goods_kiosk_opt_map_router, online_crg_code_cret_router, gift_coupon_cret_router, goods_rename_cret_router, unit_cret_router, goods_pattern_cret_router, goods_rst_cret_router, shoppt_cret_router, shop_asset_cret_router, shop_sv_cret_router, shop_info_rtv_router, commoncd_cret_router, sys_master_cret_router, customer_style_cret_router, pos_printer_cret_router, print_form_event_router, print_form_amt_router]
