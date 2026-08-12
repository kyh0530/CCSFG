# crm/__init__.py  –  CRM 모듈 라우터 묶음
# main.py 에서 `from crm import routers as crm_routers` 후 일괄 include
from crm.customer_salesmix_router import router as customer_salesmix_router  # 고객 매출믹스 대시보드
from crm.customer_profile_router import router as customer_profile_router    # 고객 360 프로필
from crm.customer_points_router import router as customer_points_router      # 포인트 관리
from crm.customer_credit_router import router as customer_credit_router      # 외상·선불 관리
from crm.market_basket_router import router as market_basket_router          # 장바구니/교차구매 분석
from crm.customer_coupon_router import router as customer_coupon_router       # 고객 쿠폰
from crm.customer_visit_router import router as customer_visit_router         # 고객 방문분석
from crm.sms_send_router import router as sms_send_router                     # SMS 발송
# 마케팅 캠페인 화면은 제거됨. marketing_campaign_db.fetch_segment 는 고객 쿠폰이 재사용(유지).

routers = [
    customer_salesmix_router,
    customer_profile_router,
    customer_points_router,
    customer_credit_router,
    market_basket_router,
    customer_coupon_router,
    customer_visit_router,
    sms_send_router,
]
