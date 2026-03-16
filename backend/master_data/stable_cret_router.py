"""
테이블 등록 - FastAPI 라우터
/api/stable-cret 경로
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from master_data.stable_cret_db import (
    fetch_list, fetch_stbmr_options, fetch_shop_sel_list,
    save_list, delete_stable, distribute_to_shops,
)

router = APIRouter(prefix="/api/stable-cret", tags=["테이블등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 목록 조회 ──
@router.get("/list")
def get_list(
    request: Request,
    h_id:     str = Query(..., description="본사 ID"),
    s_id:     str = Query(..., description="브랜드 ID"),
    shop_id:  str = Query(..., description="매장 ID"),
    live_yn:  str = Query("N",  description="전체조회 N / 활성만 Y"),
    stbmr_id: str = Query("",   description="분류 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_list(conn, h_id, s_id, shop_id, live_yn, stbmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ── 분류 드롭다운 ──
@router.get("/stbmr-options")
def get_stbmr_options(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_stbmr_options(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분류 옵션 조회 오류: {e}") from e


# ── 매장 선택 패널 ──
@router.get("/shop-sel")
def get_shop_sel(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    b_id: str = Query("",  description="지사 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_shop_sel_list(conn, h_id, s_id, b_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 목록 조회 오류: {e}") from e


# ── 저장 ──
class StableSaveRequest(BaseModel):
    rows: List[dict]


@router.post("/save")
def save(
    request: Request,
    body: StableSaveRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    try:
        return save_list(conn, h_id, s_id, shop_id, body.rows, username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 삭제 ──
class StableDeleteRequest(BaseModel):
    stb_id: str


@router.post("/delete")
def delete(
    request: Request,
    body: StableDeleteRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    if not body.stb_id:
        raise HTTPException(status_code=400, detail="삭제할 ID가 없습니다.")
    try:
        return delete_stable(conn, h_id, s_id, shop_id, body.stb_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e


# ── 분배 ──
class StableDistributeRequest(BaseModel):
    target_shop_ids: List[str]
    rows: List[dict]


@router.post("/distribute")
def distribute(
    request: Request,
    body: StableDistributeRequest,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.target_shop_ids:
        raise HTTPException(status_code=400, detail="대상 매장을 선택하세요.")
    if not body.rows:
        raise HTTPException(status_code=400, detail="분배할 데이터가 없습니다.")
    try:
        return distribute_to_shops(conn, h_id, s_id, body.target_shop_ids, body.rows, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분배 오류: {e}") from e
