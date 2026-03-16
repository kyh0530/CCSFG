"""
bsn_all_graph_router.py  –  통합영업분석 API 라우터
- analysis/ 패키지 (m_analisis 대메뉴)
- 조회 전용 화면
- DB 쿼리는 bsn_all_graph_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from analysis.bsn_all_graph_db import (
    fetch_bsn_all_month,
    fetch_bsn_all_tm,
    fetch_bsn_all_gdmr,
)

router = APIRouter(prefix="/api/bsn-all-graph", tags=["bsn-all-graph"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/month")
def get_bsn_all_month(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    year:    int = Query(..., description="조회 연도"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """통합영업분석 – 월별 매출"""
    _get_username(request)
    try:
        return fetch_bsn_all_month(conn, h_id, s_id, shop_id, year)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"월별 매출 조회 오류: {e}") from e


@router.get("/tm")
def get_bsn_all_tm(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    fm_dt:   str = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(..., description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """통합영업분석 – 시간대별 매출"""
    _get_username(request)
    try:
        return fetch_bsn_all_tm(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시간대별 매출 조회 오류: {e}") from e


@router.get("/gdmr")
def get_bsn_all_gdmr(
    request: Request,
    h_id:    str = Query(...,  description="본사 ID"),
    s_id:    str = Query(...,  description="브랜드 ID"),
    shop_id: str = Query(...,  description="매장 ID"),
    fm_dt:   str = Query(...,  description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,  description="종료일 (YYYY-MM-DD)"),
    gdmj_id: str = Query("",  description="중분류 ID (빈값=전체)"),
    gdmr_id: str = Query("",  description="소분류 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """통합영업분석 – 상품분류별 매출"""
    _get_username(request)
    try:
        return fetch_bsn_all_gdmr(conn, h_id, s_id, shop_id, fm_dt, to_dt,
                                   gdmj_id, gdmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품분류별 매출 조회 오류: {e}") from e
