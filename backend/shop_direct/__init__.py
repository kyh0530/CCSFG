"""
shop_direct — 매장(키오스크/태블릿 등) 직접 호출용 API 패키지

세션 로그인 없이 매장 토큰(shop_token_auth)으로 인증하는 라우터들을 모은다.
기존 stock/master_data 등의 _db 함수를 그대로 재사용 — 비즈니스 로직 단일 진실원 유지.
"""

from shop_direct.sorder_router import router as sd_sorder_router       # 입고 직접등록 (CubeStation)
from shop_direct.goods_router  import router as sd_goods_router        # 상품 직접등록 (CubeStation)
from shop_direct.coupon_router import router as sd_coupon_router       # 고객쿠폰 사용마킹 (CubeStation)
from shop_direct.qr_router     import router as sd_qr_router           # cubeQR 전용 (X-Shop-App: CUBEQR)
from shop_direct.product_entry_router import router as sd_product_entry_router  # 생산등록 (CubeStation/cdpos)

routers = [
    sd_sorder_router,
    sd_goods_router,
    sd_coupon_router,
    sd_qr_router,
    sd_product_entry_router,
]
