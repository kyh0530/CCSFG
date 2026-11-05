"""직원별 출퇴근 조회 (기간 합산) - FastAPI 라우터"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db  # [CCSFG] 범위 검증 공통
from suser_work.suser_work_sum_db import fetch_work_summary

router = APIRouter(prefix="/api/suser-work-sum", tags=["직원별 출퇴근"])


def _session(request: Request) -> dict:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/list")
def get_work_summary(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=브랜드 전체)"),
    from_dt: str = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(..., description="종료일 (YYYY-MM-DD)"),
    suser_id:       str = Query("", description="직원 ID (빈값=전체)"),
    suser_shop_id:  str = Query("", description="선택 직원의 소속 매장 (빈값=제한 없음)"),
    susermr_emp_id: str = Query("", description="직원분류(근태분류) ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """직원별 출퇴근 합산 목록 조회"""
    check_session_scope(_session(request), h_id, s_id, shop_id)   # [CCSFG] 매장 계정은 자기 매장만
    try:
        return fetch_work_summary(conn, h_id, s_id, shop_id, from_dt, to_dt,
                                  suser_id, suser_shop_id, susermr_emp_id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"직원별 출퇴근 조회 오류: {e}") from e
