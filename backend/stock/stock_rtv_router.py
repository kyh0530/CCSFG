"""
stock_rtv_router.py - 재고현황 조회 (m_stock_rtv)
"""

from fastapi import APIRouter, Depends, HTTPException, Request, Query
import pyodbc

from common_db import get_db
from stock.stock_rtv_db import fetch_stock_list, fetch_stock_history


router = APIRouter(prefix="/api/stock-rtv", tags=["재고현황조회"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_list(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """현재 재고현황 조회 (GOODS.STK_QTY 기준)"""
    try:
        username = _get_username(request)

        # 매장 필수 체크
        if not shop_id or shop_id == 'ALL':
            raise HTTPException(status_code=400, detail="매장을 선택해주세요 (ALL 불가)")

        data = fetch_stock_list(conn, h_id, s_id, shop_id)
        return {"code": 0, "data": data}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/history")
def get_history(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gd_id: str = Query(..., description="상품 ID"),
    from_dt: str = Query(..., description="시작 날짜 (YYYY-MM-DD)"),
    to_dt: str = Query(..., description="종료 날짜 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """특정 상품의 기간별 재고 히스토리 (STOCK_BOOK 일자별)"""
    try:
        username = _get_username(request)

        if not shop_id or shop_id == 'ALL':
            raise HTTPException(status_code=400, detail="매장을 선택해주세요 (ALL 불가)")

        data = fetch_stock_history(conn, h_id, s_id, shop_id, gd_id, from_dt, to_dt)
        return {"code": 0, "data": data, "count": len(data)}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e

