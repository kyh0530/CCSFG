# expense/routers.py — 경상비관리 (EXPENSE_MINOR / EXPENSE / EXPENSE_ENTRY)
from expense.expense_cret_router import router as expense_cret_router  # 경상비 계정 등록 (분류·계정 마스터)
from expense.expense_entry_cret_router import router as expense_entry_cret_router  # 경상비 내역 등록 (PC·모바일 공용)
from expense.expense_pnl_rtv_router import router as expense_pnl_rtv_router  # 매장 손익계산서
from expense.expense_entry_rtv_router import router as expense_entry_rtv_router  # [CCSFG] 일자별 분석·계정/일자별 분석
from expense.expense_entry_pb_router import router as expense_entry_pb_router  # [CCSFG] 입출금 내역 등록 (PB 그대로, PC)

routers = [
    expense_cret_router,
    expense_entry_cret_router,
    expense_pnl_rtv_router,
    expense_entry_rtv_router,
    expense_entry_pb_router,
]
