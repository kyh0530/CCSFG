"""POS 등록 - FastAPI 라우터"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List
import pyodbc

from common_db import get_db
from master_data.pos_cret_db import fetch_pos_list, save_pos_list, delete_pos

router = APIRouter(prefix="/api/pos-cret", tags=["POS 등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_pos_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query(...,   description="매장 ID"),
    live_yn: str = Query("Y",   description="'Y'=전체, 'N'=사용만"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_pos_list(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


class SavePayload(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    b_id: str = ""
    rows: List[dict]


@router.post("/save")
def post_save(
    request: Request,
    payload: SavePayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        cnt, assigned_ids = save_pos_list(
            conn, payload.h_id, payload.s_id, payload.shop_id,
            payload.b_id, payload.rows, username
        )
        return {"saved": cnt, "assigned_ids": assigned_ids}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


class DeletePayload(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    pos_id: str


@router.post("/delete")
def post_delete(
    request: Request,
    payload: DeletePayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        cnt = delete_pos(conn, payload.h_id, payload.s_id, payload.shop_id, payload.pos_id)
        return {"deleted": cnt}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
