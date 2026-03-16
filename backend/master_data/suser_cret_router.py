"""직원 등록 - FastAPI 라우터"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List, Any

from common_db import get_db
from master_data.suser_cret_db import (
    fetch_suser_list, fetch_suser_options, save_suser, delete_suser,
)

router = APIRouter(prefix="/api/suser-cret", tags=["직원 등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_suser_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query(...,   description="매장 ID"),
    live_yn: str = Query("Y",   description="재직여부 Y=재직중 N=퇴직 ALL=전체"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_suser_list(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/options")
def get_suser_options(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_suser_options(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"옵션 조회 오류: {e}") from e


class SavePayload(BaseModel):
    h_id:    str
    s_id:    str
    shop_id: str
    rows:    List[Any]


@router.post("/save")
def post_save(
    request: Request,
    payload: SavePayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        cnt = save_suser(conn, payload.h_id, payload.s_id, payload.shop_id,
                         payload.rows, username)
        return {"saved": cnt}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


class DeletePayload(BaseModel):
    h_id:     str
    s_id:     str
    shop_id:  str
    suser_id: str


@router.post("/delete")
def post_delete(
    request: Request,
    payload: DeletePayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        cnt = delete_suser(conn, payload.h_id, payload.s_id,
                           payload.shop_id, payload.suser_id)
        return {"deleted": cnt}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
