"""
매장 손익계산서 - FastAPI 라우터
/api/expense-pnl-rtv  (stt_bsn_mst 매출 + expense_entry 경상비)
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from expense.expense_auth import get_session, check_scope
from expense.expense_pnl_rtv_db import fetch_pnl

router = APIRouter(prefix="/api/expense-pnl-rtv", tags=["매장손익계산서"])


@router.get("/pnl")
def get_pnl(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체 매장 합산)"),
    b_id:    str = Query("",    description="지사 ID (매장 ALL 일 때만 적용)"),
    ym:      str = Query(...,   description="기준월 YYYYMM"),
    conn: pyodbc.Connection = Depends(get_db),
):
    check_scope(get_session(request), h_id, s_id, shop_id)
    try:
        return fetch_pnl(conn, h_id, s_id, shop_id, b_id, ym)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"손익계산서 조회 오류: {e}") from e
