"""직원 근무표 관리 (월간 캘린더) - FastAPI 라우터"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from suser_work.suser_work_mon_db import (
    fetch_shift_master, fetch_staff_for_calendar, fetch_month_assignments,
    assign_shift, remove_shift, save_month_assignments,
)

router = APIRouter(prefix="/api/suser-work-mon", tags=["직원근무표관리"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/shifts")
def get_shift_master(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """시프트 마스터 조회 (배정 모달용)"""
    _get_username(request)
    try:
        return fetch_shift_master(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시프트 조회 오류: {e}") from e


@router.get("/staff")
def get_staff(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    susermr_emp_id: str = Query("", description="직원분류(근태분류) ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """직원 목록 조회 (캘린더 행)"""
    _get_username(request)
    try:
        return fetch_staff_for_calendar(conn, h_id, s_id, shop_id, susermr_emp_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"직원 조회 오류: {e}") from e


@router.get("/calendar")
def get_calendar(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    year:    int = Query(..., description="년도"),
    month:   int = Query(..., description="월"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """월간 배정 데이터 조회"""
    _get_username(request)
    try:
        return fetch_month_assignments(conn, h_id, s_id, shop_id, year, month)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"월간 조회 오류: {e}") from e


@router.post("/assign")
def post_assign(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """시프트 배정 (단건)"""
    username = _get_username(request)
    try:
        h_id = payload.get("h_id", "")
        s_id = payload.get("s_id", "")
        shop_id = payload.get("shop_id", "")
        suser_id = payload.get("suser_id", "")
        suw_dt = payload.get("suw_dt", "")
        suws_id = payload.get("suws_id", "")
        suws_fm_tm = payload.get("suws_fm_tm") or None
        suws_to_tm = payload.get("suws_to_tm") or None

        if not all([h_id, s_id, shop_id, suser_id, suw_dt, suws_id]):
            raise HTTPException(status_code=400, detail="필수 파라미터 누락")

        cnt = assign_shift(conn, h_id, s_id, shop_id,
                           suser_id, suw_dt, suws_id, suws_fm_tm, suws_to_tm,
                           username)
        return {"ok": True, "count": cnt}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"배정 오류: {e}") from e


@router.post("/remove")
def post_remove(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """시프트 배정 해제 (실제 출근 기록 없는 건만 삭제)"""
    _get_username(request)
    try:
        cnt = remove_shift(
            conn,
            payload.get("h_id", ""),
            payload.get("s_id", ""),
            payload.get("shop_id", ""),
            payload.get("suser_id", ""),
            payload.get("suw_dt", ""),
        )
        return {"ok": True, "deleted": cnt}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"배정 해제 오류: {e}") from e


@router.post("/bulk-assign")
def post_bulk_assign(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """근무표 일괄 저장 (드래그 배정 저장 + 엑셀 일괄등록 공용)

    payload: {h_id, s_id, shop_id, items: [{suser_id, suw_dt, suws_id}, ...]}
      - suws_id 있으면 배정, 비어 있으면 배정 해제
    한 번에 처리하므로 셀 수백 건을 저장해도 요청은 1회다.
    """
    username = _get_username(request)
    try:
        h_id = payload.get("h_id", "")
        s_id = payload.get("s_id", "")
        shop_id = payload.get("shop_id", "")
        items = payload.get("items") or []

        if not all([h_id, s_id, shop_id]):
            raise HTTPException(status_code=400, detail="필수 파라미터 누락")
        if shop_id.upper() == "ALL":
            raise HTTPException(status_code=400, detail="매장을 선택한 후 저장하세요.")
        if not items:
            raise HTTPException(status_code=400, detail="저장할 내용이 없습니다.")
        if len(items) > 5000:
            raise HTTPException(status_code=400, detail="한 번에 5,000건까지 저장할 수 있습니다.")

        return save_month_assignments(conn, h_id, s_id, shop_id, items, username)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"근무표 일괄 저장 오류: {e}") from e
