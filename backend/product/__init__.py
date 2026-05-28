"""
product - 생산관리(m_product) 패키지
새 화면 추가 시 여기에만 import + routers 리스트에 추가한다.
"""

from product.product_cret_router import router as product_cret_router  # 생산품 마스터 등록
from product.product_entry_cret_router import router as product_entry_cret_router  # 생산내역 등록
from product.product_entry_rtv_router import router as product_entry_rtv_router  # 생산조회 리포트

routers = [
    product_cret_router,
    product_entry_cret_router,
    product_entry_rtv_router,
]
