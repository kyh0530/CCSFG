"""급여 조회 - FastAPI 라우터"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from suser_work.suser_salary_rtv_db import fetch_salary_list, fetch_salary_detail

router = APIRouter(prefix="/api/suser-salary-rtv", tags=["급여조회"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_salary_list(
    request: Request,
    h_id:     str = Query(..., description="본사 ID"),
    s_id:     str = Query(..., description="브랜드 ID"),
    shop_id:  str = Query(..., description="매장 ID"),
    from_dt:  str = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt:    str = Query(..., description="종료일 (YYYY-MM-DD)"),
    suser_id: str = Query("",  description="직원 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """급여 목록 조회"""
    _get_username(request)
    try:
        return fetch_salary_list(conn, h_id, s_id, shop_id, from_dt, to_dt, suser_id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"급여 목록 조회 오류: {e}") from e


@router.get("/detail")
def get_salary_detail(
    request: Request,
    h_id:     str = Query(..., description="본사 ID"),
    s_id:     str = Query(..., description="브랜드 ID"),
    shop_id:  str = Query(..., description="매장 ID"),
    sus_dt:   str = Query(..., description="정산일 (YYYY-MM-DD)"),
    suser_id: str = Query(..., description="직원 ID"),
    sus_no:   int = Query(..., description="정산 순번"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """급여 상세 조회 (1건)"""
    _get_username(request)
    try:
        return fetch_salary_detail(conn, h_id, s_id, shop_id, sus_dt, suser_id, sus_no)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"급여 상세 조회 오류: {e}") from e
