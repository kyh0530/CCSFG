"""직원 출퇴근 보정 등록 - FastAPI 라우터"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from suser_work.suser_work_cret_db import (
    fetch_work_day_list, save_work_corrections, delete_work_row,
)

router = APIRouter(prefix="/api/suser-work-cret", tags=["출퇴근보정등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    work_dt: str = Query(..., description="근무일 YYYY-MM-DD"),
    susermr_emp_id: str = Query("", description="직원분류(근태분류) ID (빈값=전체)"),
    suws_id: str = Query("", description="시프트 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """일별 SUSER_WORK 조회 (직원명·시프트 마스터 JOIN)."""
    _get_username(request)
    try:
        return fetch_work_day_list(conn, h_id, s_id, shop_id, work_dt[:10],
                                   susermr_emp_id, suws_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """보정 출퇴근/메모 일괄 저장.
    Payload: { h_id, s_id, shop_id, rows: [...] }
    """
    username = _get_username(request)
    try:
        h_id = payload.get("h_id", "")
        s_id = payload.get("s_id", "")
        shop_id = payload.get("shop_id", "ALL")
        rows = payload.get("rows", [])
        if not h_id or not s_id:
            raise HTTPException(status_code=400, detail="h_id, s_id 필수")
        if not rows:
            raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
        cnt = save_work_corrections(conn, h_id, s_id, shop_id, rows, username)
        return {"ok": True, "saved": cnt}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/delete")
def post_delete(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """근무 기록 1건 논리 삭제 (LIVE_YN='N')."""
    _get_username(request)
    try:
        cnt = delete_work_row(
            conn,
            payload.get("h_id", ""),
            payload.get("s_id", ""),
            payload.get("shop_id", "ALL"),
            payload.get("suser_id", ""),
            payload.get("suw_dt", ""),
            payload.get("suw_no", 1),
        )
        return {"ok": True, "deleted": cnt}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
