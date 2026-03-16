"""
dead_stock_router.py – 판매부진 상품(Dead Stock) 분석 리포트 API
- 조회 전용 화면
- DB 쿼리는 dead_stock_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from analysis.dead_stock_db import (
    fetch_dead_stock_top,
    fetch_unsold_top,
    fetch_unsold_distribution,
    fetch_category_c_grade,
    fetch_categories,
    fetch_all,
)

router = APIRouter(prefix="/api/dead-stock", tags=["판매부진상품분석"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/all")
def get_all(
    request: Request,
    h_id:            str = Query(..., description="본사 ID"),
    s_id:            str = Query("",  description="브랜드 ID"),
    b_id:            str = Query("",  description="지사 ID"),
    shop_id:         str = Query("ALL", description="매장 ID (ALL=전체)"),
    period_months:   int = Query(3,   description="조회 기간(개월)"),
    gdh_id:          str = Query("",  description="대분류 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """통합 조회 (top20 + unsold_top + unsold_dist + category_grade)"""
    _get_username(request)

    try:
        return fetch_all(conn, h_id, s_id, b_id, shop_id, period_months, gdh_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"판매부진 통합 조회 오류: {e}") from e


@router.get("/top20")
def get_dead_stock_top(
    request: Request,
    h_id:            str = Query(..., description="본사 ID"),
    s_id:            str = Query("",  description="브랜드 ID"),
    b_id:            str = Query("",  description="지사 ID"),
    shop_id:         str = Query("ALL", description="매장 ID (ALL=전체)"),
    period_months:   int = Query(3,   description="조회 기간(개월)"),
    gdh_id:          str = Query("",  description="대분류 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """C등급 리스트 Top 20"""
    _get_username(request)

    try:
        return fetch_dead_stock_top(conn, h_id, s_id, b_id, shop_id, period_months, gdh_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"C등급 Top20 조회 오류: {e}") from e


@router.get("/unsold-top")
def get_unsold_top(
    request: Request,
    h_id:            str = Query(..., description="본사 ID"),
    s_id:            str = Query("",  description="브랜드 ID"),
    b_id:            str = Query("",  description="지사 ID"),
    shop_id:         str = Query("ALL", description="매장 ID (ALL=전체)"),
    period_months:   int = Query(3,   description="조회 기간(개월)"),
    gdh_id:          str = Query("",  description="대분류 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """장기 미판매 순위 Top 20"""
    _get_username(request)

    try:
        return fetch_unsold_top(conn, h_id, s_id, b_id, shop_id, period_months, gdh_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"미판매 순위 조회 오류: {e}") from e


@router.get("/unsold-dist")
def get_unsold_distribution(
    request: Request,
    h_id:            str = Query(..., description="본사 ID"),
    s_id:            str = Query("",  description="브랜드 ID"),
    b_id:            str = Query("",  description="지사 ID"),
    shop_id:         str = Query("ALL", description="매장 ID (ALL=전체)"),
    period_months:   int = Query(3,   description="조회 기간(개월)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """미판매 기간 구간별 분포"""
    _get_username(request)

    try:
        return fetch_unsold_distribution(conn, h_id, s_id, b_id, shop_id, period_months)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"미판매 분포 조회 오류: {e}") from e


@router.get("/category-grade")
def get_category_grade(
    request: Request,
    h_id:            str = Query(..., description="본사 ID"),
    s_id:            str = Query("",  description="브랜드 ID"),
    b_id:            str = Query("",  description="지사 ID"),
    shop_id:         str = Query("ALL", description="매장 ID (ALL=전체)"),
    period_months:   int = Query(3,   description="조회 기간(개월)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """소분류별 C등급 비중"""
    _get_username(request)

    try:
        return fetch_category_c_grade(conn, h_id, s_id, b_id, shop_id, period_months)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 등급 조회 오류: {e}") from e


@router.get("/categories")
def get_categories(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query("",  description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """대분류 드롭다운 목록"""
    _get_username(request)

    try:
        return fetch_categories(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"카테고리 목록 조회 오류: {e}") from e
