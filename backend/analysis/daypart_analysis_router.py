"""
daypart_analysis_router.py  –  데이파트(시간대별) 매출 심층분석 API 라우터
- 조회 전용 화면
- DB 쿼리는 daypart_analysis_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from analysis.daypart_analysis_db import (
    fetch_hourly_sales,
    fetch_daypart_summary,
    fetch_heatmap,
    fetch_daypart_config,
)

router = APIRouter(prefix="/api/daypart-analysis", tags=["daypart-analysis"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/hourly")
def get_hourly_sales(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """시간대별 매출·객수 조회 (바차트 + 라인)"""
    _get_username(request)

    try:
        return fetch_hourly_sales(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시간대별 매출 조회 오류: {e}") from e


@router.get("/daypart")
def get_daypart_summary(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """데이파트별 집계 (KPI + 도넛 + 상세카드)"""
    _get_username(request)

    try:
        return fetch_daypart_summary(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"데이파트 집계 조회 오류: {e}") from e


@router.get("/heatmap")
def get_heatmap(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """요일×시간대 매출 히트맵 (7요일 + 공휴일)"""
    _get_username(request)

    try:
        return fetch_heatmap(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"히트맵 조회 오류: {e}") from e


@router.get("/config")
def get_daypart_config(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """데이파트 구간 설정 조회"""
    _get_username(request)

    try:
        return fetch_daypart_config(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"데이파트 설정 조회 오류: {e}") from e
