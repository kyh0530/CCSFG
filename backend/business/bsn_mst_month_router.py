"""
bsn_mst_month_router.py  –  월별 매출 분석 API 라우터
- GET /api/bsn-mst-month/monthly : 탭1 월별 달력형 매출
- GET /api/bsn-mst-month/weekly  : 탭2 주간 매출 분석
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db, require_session_scope
from business.bsn_mst_month_db import fetch_monthly_sales, fetch_weekly_sales

router = APIRouter(prefix="/api/bsn-mst-month", tags=["bsn_mst_month"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/monthly")
def get_monthly(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="지사 ID"),
    shop_id: str = Query("", description="매장 ID (빈값=전체)"),
    fm_date: str = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_date: str = Query(..., description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """
    탭1 – 월별 달력형 매출 조회
    월의 첫날~말일 사이 일별 매출·건수를 반환한다.
    """
    require_session_scope(request, h_id, s_id, shop_id)  # 인증 확인
    try:
        data = fetch_monthly_sales(conn, h_id, s_id, shop_id, fm_date, to_date)
        return {"data": data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"월별 매출 조회 오류: {e}") from e


@router.get("/weekly")
def get_weekly(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="지사 ID"),
    shop_id: str = Query("", description="매장 ID (빈값=전체)"),
    fm_date: str = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_date: str = Query(..., description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """
    탭2 – 주간 매출 분석 조회
    기간 내 일별 실매출(할인 차감)을 반환한다.
    """
    require_session_scope(request, h_id, s_id, shop_id)  # 인증 확인
    try:
        data = fetch_weekly_sales(conn, h_id, s_id, shop_id, fm_date, to_date)
        return {"data": data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"주간 매출 조회 오류: {e}") from e
