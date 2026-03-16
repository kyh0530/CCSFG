"""매장마스터 수신관리 - FastAPI 라우터"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List
import pyodbc

from common_db import get_db
from master_data.shop_master_cret_db import fetch_shop_download_list, save_shop_download

router = APIRouter(prefix="/api/shop-master-cret", tags=["매장마스터 수신관리"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_shop_download_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    b_id:    str = Query("",  description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    live_yn: str = Query("N",  description="활성만 Y/N"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_shop_download_list(conn, h_id, s_id, b_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


class SavePayload(BaseModel):
    h_id: str
    s_id: str
    rows: List[dict]


@router.post("/save")
def post_save(
    request: Request,
    payload: SavePayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        cnt = save_shop_download(conn, payload.h_id, payload.s_id, payload.rows, username)
        return {"saved": cnt}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
