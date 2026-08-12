# analysis/routers.py
from analysis.bsn_all_graph_router import router as bsn_all_graph_router #통합 영업 분석
from analysis.abc_menu_router import router as abc_menu_router #ABC 상품 분석
from analysis.dead_stock_router import router as dead_stock_router #판매 부진 상품 분석
from analysis.day_of_week_rtv_router import router as day_of_week_rtv_router #요일 · 공휴일 매출 분석
from analysis.wthr_sales_router import router as wthr_sales_router #날씨 매출 분석
from analysis.rfm_analysis_router import router as rfm_analysis_router #RFM 분석
from analysis.daypart_analysis_router import router as daypart_analysis_router #시간대별 매출 분석
from analysis.shop_pnl_sim_router import router as shop_pnl_sim_router #매장 손익 시뮬레이터
from analysis.shop_positioning_router import router as shop_positioning_router #동종업계 매출비교 분석
from analysis.cust_retention_router import router as cust_retention_router #고객 재방문 분석
from analysis.atv_trend_router import router as atv_trend_router #객단가 트렌드 분석
from analysis.discount_effect_router import router as discount_effect_router #할인/프로모션 효과 분석
from analysis.bakery_report_router import router as bakery_report_router #빵집 생산·폐기 관리 리포트

routers = [
    bsn_all_graph_router,
    abc_menu_router,
    dead_stock_router,
    day_of_week_rtv_router,
    wthr_sales_router,
    rfm_analysis_router,
    daypart_analysis_router,
    shop_pnl_sim_router,
    shop_positioning_router,
    cust_retention_router,
    atv_trend_router,
    discount_effect_router,
    bakery_report_router,
    ]