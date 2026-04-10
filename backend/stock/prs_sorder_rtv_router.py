"""prs_sorder_rtv_router.py - 매장 입고 조회 (m_prs_sorder_rtv)"""

from fastapi import APIRouter, Depends, HTTPException, Request, Query
import pyodbc
from datetime import datetime

from common_db import get_db
from stock.prs_sorder_rtv_db import fetch_sorder_list, fetch_sorder_summary


router = APIRouter(prefix="/api/prs-sorder-rtv", tags=["매장입고조회"])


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
    from_dt: str = Query(..., description="시작 날짜 (YYYY-MM-DD)"),
    to_dt: str = Query(..., description="종료 날짜 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """일자별 세부 조회"""
    try:
        username = _get_username(request)
        try:
            from_date = datetime.strptime(from_dt, "%Y-%m-%d").date()
            to_date = datetime.strptime(to_dt, "%Y-%m-%d").date()
            if from_date > to_date:
                raise HTTPException(status_code=400, detail="시작 날짜가 종료 날짜보다 클 수 없습니다")
        except ValueError:
            raise HTTPException(status_code=400, detail="날짜 형식은 YYYY-MM-DD")

        data = fetch_sorder_list(conn, h_id, s_id, shop_id, from_date, to_date)
        return {"code": 0, "data": data, "count": len(data)}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/summary")
def get_summary(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    from_dt: str = Query(..., description="시작 날짜 (YYYY-MM-DD)"),
    to_dt: str = Query(..., description="종료 날짜 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """상품별 합산 조회"""
    try:
        username = _get_username(request)
        try:
            from_date = datetime.strptime(from_dt, "%Y-%m-%d").date()
            to_date = datetime.strptime(to_dt, "%Y-%m-%d").date()
            if from_date > to_date:
                raise HTTPException(status_code=400, detail="시작 날짜가 종료 날짜보다 클 수 없습니다")
        except ValueError:
            raise HTTPException(status_code=400, detail="날짜 형식은 YYYY-MM-DD")

        data = fetch_sorder_summary(conn, h_id, s_id, shop_id, from_date, to_date)
        return {"code": 0, "data": data, "count": len(data)}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
