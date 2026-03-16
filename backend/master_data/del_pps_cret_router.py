"""
취소/반품 등록 - FastAPI 라우터
/api/del-pps-cret 경로
del_pps / del_pps_minor 테이블 CRUD + 다매장 분배
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from master_data.del_pps_cret_db import (
    fetch_pps_list, fetch_minor_list, fetch_minor_dddw,
    fetch_shop_sel_list,
    save_pps, save_minor,
    delete_pps, delete_minor,
    distribute_pps, distribute_minor,
)

router = APIRouter(prefix="/api/del-pps-cret", tags=["취소반품등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 취소원인(del_pps) 목록 ──
@router.get("/pps-list")
def get_pps_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    live_yn: str = Query("N",   description="전체조회 Y=전체/N=사용만"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_pps_list(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ── 세부분류(del_pps_minor) 목록 ──
@router.get("/minor-list")
def get_minor_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    live_yn: str = Query("N",   description="전체조회 Y=전체/N=사용만"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_minor_list(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ── 세부분류 드롭다운 ──
@router.get("/minor-dddw")
def get_minor_dddw(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_minor_dddw(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"드롭다운 조회 오류: {e}") from e


# ── 매장 선택 목록 ──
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


# ── 공통 모델 ──
class SaveRequest(BaseModel):
    rows: List[dict]


class DistributeRequest(BaseModel):
    target_shop_ids: List[str]
    rows: List[dict]


class DeletePpsRequest(BaseModel):
    del_id: str


class DeleteMinorRequest(BaseModel):
    delmr_id: str


# ── del_pps 저장 ──
@router.post("/pps-save")
def save_pps_route(
    request: Request,
    body: SaveRequest,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    try:
        return save_pps(conn, h_id, s_id, shop_id, body.rows, username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── del_pps_minor 저장 ──
@router.post("/minor-save")
def save_minor_route(
    request: Request,
    body: SaveRequest,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    try:
        return save_minor(conn, h_id, s_id, shop_id, body.rows, username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── del_pps 분배 ──
@router.post("/pps-distribute")
def distribute_pps_route(
    request: Request,
    body: DistributeRequest,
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
        return distribute_pps(conn, h_id, s_id, body.target_shop_ids, body.rows, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분배 오류: {e}") from e


# ── del_pps_minor 분배 ──
@router.post("/minor-distribute")
def distribute_minor_route(
    request: Request,
    body: DistributeRequest,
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
        return distribute_minor(conn, h_id, s_id, body.target_shop_ids, body.rows, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분배 오류: {e}") from e


# ── del_pps 삭제 ──
@router.post("/pps-delete")
def delete_pps_route(
    request: Request,
    body: DeletePpsRequest,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    if not body.del_id:
        raise HTTPException(status_code=400, detail="삭제할 ID가 없습니다.")
    try:
        return delete_pps(conn, h_id, s_id, shop_id, body.del_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e


# ── del_pps_minor 삭제 ──
@router.post("/minor-delete")
def delete_minor_route(
    request: Request,
    body: DeleteMinorRequest,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    if not body.delmr_id:
        raise HTTPException(status_code=400, detail="삭제할 ID가 없습니다.")
    try:
        return delete_minor(conn, h_id, s_id, shop_id, body.delmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
