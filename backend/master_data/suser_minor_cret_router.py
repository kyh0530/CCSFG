"""직원분류 등록 - FastAPI 라우터"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List
import pyodbc

from common_db import get_db
from master_data.suser_minor_cret_db import fetch_suser_minor_list, save_suser_minor

router = APIRouter(prefix="/api/suser-minor-cret", tags=["직원분류 등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_suser_minor_list(
    request:    Request,
    h_id:       str = Query(...,  description="본사 ID"),
    s_id:       str = Query(...,  description="브랜드 ID"),
    shop_id:    str = Query(...,  description="매장 ID"),
    live_yn:    str = Query("Y",  description="비활성 포함: Y=전체, N=활성만"),
    susermr_st: str = Query("A",  description="분류구분: A=전체, B=판매, E=근태"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_suser_minor_list(conn, h_id, s_id, shop_id, live_yn, susermr_st)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


class SavePayload(BaseModel):
    h_id:    str
    s_id:    str
    shop_id: str
    rows:    List[dict]


@router.post("/save")
def post_save(
    request: Request,
    payload: SavePayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        cnt = save_suser_minor(
            conn, payload.h_id, payload.s_id,
            payload.shop_id, payload.rows, username,
        )
        return {"saved": cnt}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
