"""매장 등록 - FastAPI 라우터"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List
import pyodbc

from common_db import get_db
from master_data.shop_cret_db import (
    fetch_shop_list, fetch_shoppt_list, fetch_brand_list,
    save_shop_rows, delete_shop,
)

router = APIRouter(prefix="/api/shop-cret", tags=["매장 등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 조회 ──────────────────────────────────────────────
@router.get("/list")
def get_shop_list(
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
        return fetch_shop_list(conn, h_id, s_id, b_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 목록 조회 오류: {e}") from e


# ── 드롭다운: 매장포인트 유형 ─────────────────────────
@router.get("/shoppt")
def get_shoppt_list(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_shoppt_list(conn, h_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장포인트 유형 조회 오류: {e}") from e


# ── 드롭다운: 지사(브랜드) 목록 ───────────────────────
@router.get("/brand")
def get_brand_list(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_brand_list(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"지사 목록 조회 오류: {e}") from e


# ── 저장 ──────────────────────────────────────────────
class ShopSaveRequest(BaseModel):
    rows: List[dict]

@router.post("/save")
def post_save_shops(
    request: Request,
    body: ShopSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        saved = save_shop_rows(conn, body.rows, username)
        return {"saved": saved}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 저장 오류: {e}") from e


# ── 삭제 ──────────────────────────────────────────────
class ShopDeleteRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str

@router.post("/delete")
def post_delete_shop(
    request: Request,
    body: ShopDeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        deleted = delete_shop(conn, body.h_id, body.s_id, body.shop_id)
        return {"deleted": deleted}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 삭제 오류: {e}") from e
