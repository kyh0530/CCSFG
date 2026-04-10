"""근무일지 - FastAPI 라우터"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from suser_work.suser_work_rtv_db import fetch_work_list, save_work, delete_work

router = APIRouter(prefix="/api/suser-work", tags=["근무일지"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_work_list(
    request: Request,
    h_id:     str = Query(..., description="본사 ID"),
    s_id:     str = Query(..., description="브랜드 ID"),
    shop_id:  str = Query(..., description="매장 ID"),
    from_dt:  str = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt:    str = Query(..., description="종료일 (YYYY-MM-DD)"),
    suser_id: str = Query("",  description="직원 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """근무일지 목록 조회"""
    _get_username(request)
    try:
        return fetch_work_list(conn, h_id, s_id, shop_id, from_dt, to_dt, suser_id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"근무일지 조회 오류: {e}") from e


@router.post("/save")
def post_work_save(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """근무일지 저장 (MERGE)
    payload: {h_id, s_id, shop_id, rows: [...]}
    """
    username = _get_username(request)
    try:
        h_id = payload.get("h_id", "")
        s_id = payload.get("s_id", "")
        shop_id = payload.get("shop_id", "")
        rows = payload.get("rows", [])
        if not h_id or not s_id or not shop_id:
            raise HTTPException(status_code=400, detail="h_id, s_id, shop_id 필수")
        if not rows:
            raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
        cnt = save_work(conn, h_id, s_id, shop_id, rows, username)
        return {"saved": cnt}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"근무일지 저장 오류: {e}") from e


@router.post("/delete")
def post_work_delete(
    request: Request,
    payload: dict,
    conn: pyodbc.Connection = Depends(get_db),
):
    """근무일지 삭제 (단건)
    payload: {h_id, s_id, shop_id, suser_id, suw_dt, suw_no}
    """
    _get_username(request)
    try:
        h_id = payload.get("h_id", "")
        s_id = payload.get("s_id", "")
        shop_id = payload.get("shop_id", "")
        suser_id = payload.get("suser_id", "")
        suw_dt = payload.get("suw_dt", "")
        suw_no = int(payload.get("suw_no", 0) or 0)
        if not h_id or not s_id or not shop_id or not suser_id or not suw_dt or not suw_no:
            raise HTTPException(status_code=400, detail="필수 파라미터 누락")
        cnt = delete_work(conn, h_id, s_id, shop_id, suser_id, suw_dt, suw_no)
        return {"deleted": cnt}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"근무일지 삭제 오류: {e}") from e
