"""
생산조회 리포트 - FastAPI 라우터
/api/product-entry-rtv 경로
  - /period   : Tab1 기간별 합산
  - /day      : Tab2 일자별 내역
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from product.product_entry_rtv_db import (
    fetch_period_sum, fetch_day_detail,
)

router = APIRouter(prefix="/api/product-entry-rtv", tags=["생산조회"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/period")
def get_period(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    from_dt: str = Query(..., description="조회 시작일 YYYY-MM-DD"),
    to_dt:   str = Query(..., description="조회 종료일 YYYY-MM-DD"),
    src:     str = Query("ALL", description="구분 ALL/G(상품)/P(제품)"),
    gd_nm:   str = Query("", description="상품명 LIKE"),
    gd_id:   str = Query("", description="상품ID LIKE"),
    gd_barcode: str = Query("", description="바코드 LIKE"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_period_sum(conn, h_id, s_id, shop_id,
                                from_dt, to_dt, src,
                                gd_nm, gd_id, gd_barcode)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"기간 합산 조회 오류: {e}") from e


@router.get("/day")
def get_day(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    from_dt: str = Query(..., description="조회 시작일"),
    to_dt:   str = Query(..., description="조회 종료일"),
    src:     str = Query("ALL", description="구분 ALL/G/P"),
    gd_nm:   str = Query("", description="상품명 LIKE"),
    gd_id:   str = Query("", description="상품ID LIKE"),
    gd_barcode: str = Query("", description="바코드 LIKE"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_day_detail(conn, h_id, s_id, shop_id,
                                from_dt, to_dt, src,
                                gd_nm, gd_id, gd_barcode)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"일자 내역 조회 오류: {e}") from e
