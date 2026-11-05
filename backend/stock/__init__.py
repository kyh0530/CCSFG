"""
stock – 재고관리(m_stock) 패키지
새 화면 추가 시 여기에만 import + routers 리스트에 추가한다.
"""

from stock.stock_rtv_router import router as stock_rtv_router  # 재고현황 조회
from stock.stock_term_rtv_router import router as stock_term_rtv_router  # 기간별 재고 조회
from stock.prs_sorder_rtv_router import router as prs_sorder_rtv_router  # 매장 입고 조회
from stock.stock_adjust_rtv_router import router as stock_adjust_rtv_router  # 재고조정/폐기 조회
from stock.stock_adjust_id_cret_router import router as stock_adjust_id_cret_router  # 재고조정 원인 등록
from stock.prs_sorder_cret_router import router as prs_sorder_cret_router  # 매장 입고 등록
from stock.stock_adjust_entry_cret_router import router as stock_adjust_entry_cret_router  # 재고조정/폐기 등록
from stock.stock_book_day_vrf_cret_router import router as stock_book_day_vrf_cret_router  # 일별 실사 등록
from stock.stock_book_user_cret_router import router as stock_book_user_cret_router  # 월별 실사 등록
from stock.stock_adjust_entry_list_router import router as stock_adjust_entry_list_router  # 일괄 폐기 등록(빵집)
from stock.stock_move_cret_router import router as stock_move_cret_router  # 점간이동 등록
from stock.giftset_stock_rtv_router import router as giftset_stock_rtv_router  # [CCSFG] 선물세트 재고분석
from stock.giftset_stock_cret_router import router as giftset_stock_cret_router  # [CCSFG] 선물세트 재고관리

routers = [
    stock_rtv_router,
    stock_term_rtv_router,
    prs_sorder_rtv_router,
    stock_adjust_rtv_router,
    stock_adjust_id_cret_router,
    prs_sorder_cret_router,
    stock_adjust_entry_cret_router,
    stock_adjust_entry_list_router,
    stock_book_day_vrf_cret_router,
    stock_book_user_cret_router,
    stock_move_cret_router,
    giftset_stock_rtv_router,
    giftset_stock_cret_router,
]
