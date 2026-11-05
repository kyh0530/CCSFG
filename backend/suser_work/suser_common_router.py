"""직원 공통 - FastAPI 라우터 (직원 드롭다운 조회 등)"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from suser_work.suser_common_db import (
    fetch_staff_list, fetch_suser_minor_list, fetch_shift_list,
)

router = APIRouter(prefix="/api/suser", tags=["직원공통"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/staff-list")
def get_staff_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    include_retired: str = Query("N", description="Y=퇴사자 포함 (봉사료 지급 등록 직원 불러오기)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """직원 드롭다운용 목록 조회"""
    _get_username(request)
    try:
        return fetch_staff_list(conn, h_id, s_id, shop_id, include_retired == "Y")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"직원 목록 조회 오류: {e}") from e


@router.get("/minor-list")
def get_suser_minor_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    st:      str = Query("E",   description="분류 구분 E=근태 / B=판매"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """직원분류 드롭다운용 목록 조회 (근태분류/판매분류)"""
    _get_username(request)
    try:
        if st not in ('E', 'B'):
            raise HTTPException(status_code=400, detail="st는 E 또는 B만 가능합니다.")
        return fetch_suser_minor_list(conn, h_id, s_id, shop_id, st)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"직원분류 목록 조회 오류: {e}") from e


@router.get("/shift-list")
def get_shift_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """시프트 드롭다운용 목록 조회 (출퇴근 조회 조건)"""
    _get_username(request)
    try:
        return fetch_shift_list(conn, h_id, s_id, shop_id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시프트 목록 조회 오류: {e}") from e
