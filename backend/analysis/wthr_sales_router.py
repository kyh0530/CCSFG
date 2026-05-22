"""
wthr_sales_router.py  –  날씨 × 매출 분석 API 라우터
- 조회 전용 화면
- DB 쿼리는 wthr_sales_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from analysis.wthr_sales_db import (
    fetch_wthr_summary,
    fetch_wthr_trend,
    fetch_wthr_stat,
    fetch_wthr_temp_band,
    fetch_wthr_stations,
)

router = APIRouter(prefix="/api/wthr-sales", tags=["wthr-sales"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ─── 공통 파라미터 정의 ───────────────────────────

def _common_params(
    request: Request,
    h_id:    str = Query(...,    description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query(...,   description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    return dict(h_id=h_id, s_id=s_id, b_id=b_id, shop_id=shop_id,
                fm_dt=fm_dt, to_dt=to_dt, conn=conn)


# ─── 엔드포인트 ──────────────────────────────────

@router.get("/summary")
def get_summary(
    request: Request,
    h_id:    str = Query(...),
    s_id:    str = Query(""),
    b_id:    str = Query(""),
    shop_id: str = Query(...),
    fm_dt:   str = Query(...),
    to_dt:   str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """KPI 요약 (기간 총매출·날씨별 일평균·상관계수·강수 감소율)"""
    _get_username(request)
    try:
        return fetch_wthr_summary(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"KPI 요약 조회 오류: {e}") from e


@router.get("/trend")
def get_trend(
    request: Request,
    h_id:    str = Query(...),
    s_id:    str = Query(""),
    b_id:    str = Query(""),
    shop_id: str = Query(...),
    fm_dt:   str = Query(...),
    to_dt:   str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """일별 추이 (차트 + 일별 상세 그리드 공용)"""
    _get_username(request)
    try:
        return fetch_wthr_trend(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"일별 추이 조회 오류: {e}") from e


@router.get("/weather-stat")
def get_weather_stat(
    request: Request,
    h_id:    str = Query(...),
    s_id:    str = Query(""),
    b_id:    str = Query(""),
    shop_id: str = Query(...),
    fm_dt:   str = Query(...),
    to_dt:   str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """날씨 유형별 통계 (일수·일평균·객수·객단가)"""
    _get_username(request)
    try:
        return fetch_wthr_stat(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"날씨별 통계 조회 오류: {e}") from e


@router.get("/stations")
def get_stations(
    request: Request,
    h_id:    str = Query(...),
    s_id:    str = Query(""),
    b_id:    str = Query(""),
    shop_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매장-관측소 매칭 목록 (shop_id/shop_nm/stn_id/stn_nm)"""
    _get_username(request)
    try:
        return fetch_wthr_stations(conn, h_id, s_id, b_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매칭 관측소 조회 오류: {e}") from e


@router.get("/temp-band")
def get_temp_band(
    request: Request,
    h_id:    str = Query(...),
    s_id:    str = Query(""),
    b_id:    str = Query(""),
    shop_id: str = Query(...),
    fm_dt:   str = Query(...),
    to_dt:   str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """기온 구간별 통계 (~5℃ / 5~15℃ / 15~25℃ / 25℃~)"""
    _get_username(request)
    try:
        return fetch_wthr_temp_band(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"기온 구간별 통계 조회 오류: {e}") from e
