"""직원 공통 - FastAPI 라우터 (직원 드롭다운 조회 등)"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from suser_work.suser_common_db import fetch_staff_list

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
    conn: pyodbc.Connection = Depends(get_db),
):
    """직원 드롭다운용 목록 조회"""
    _get_username(request)
    try:
        return fetch_staff_list(conn, h_id, s_id, shop_id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"직원 목록 조회 오류: {e}") from e
