"""
day_of_week_rtv_router.py  –  요일/공휴일 매출 분석 API 라우터
- 조회 전용 화면
- DB 쿼리는 day_of_week_rtv_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from analysis.day_of_week_rtv_db import (
    fetch_dow_summary,
    fetch_dow_heatmap,
    fetch_dow_customer,
)

router = APIRouter(prefix="/api/day_of_week_rtv", tags=["day_of_week_rtv"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/summary")
def get_dow_summary(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """요일별 요약 + KPI (7행 + 공휴일 1행)"""
    _get_username(request)
    try:
        return fetch_dow_summary(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"요일별 요약 조회 오류: {e}") from e


@router.get("/heatmap")
def get_dow_heatmap(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """주차별 × 요일 히트맵 데이터"""
    _get_username(request)
    try:
        return fetch_dow_heatmap(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"히트맵 조회 오류: {e}") from e


@router.get("/customer")
def get_dow_customer(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """요일별 객수·객단가 (콤보 차트용)"""
    _get_username(request)
    try:
        return fetch_dow_customer(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"객수·객단가 조회 오류: {e}") from e
