"""
재고조정 원인 등록 - FastAPI 라우터
/api/stock-adjust-id-cret 경로
원인(adjust) / 분류(adjust_minor) CRUD
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from stock.stock_adjust_id_cret_db import (
    fetch_adjust_list, fetch_adjust_minor_list,
    fetch_stkamr_options,
    save_adjust, save_adjust_minor,
    delete_adjust,
)

router = APIRouter(prefix="/api/stock-adjust-id-cret", tags=["재고조정원인관리"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 원인 목록 (Tab1) ──
@router.get("/adjust")
def get_adjust_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_adjust_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"원인 조회 오류: {e}") from e


# ── 분류 목록 (Tab2) ──
@router.get("/minor")
def get_adjust_minor_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_adjust_minor_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분류 조회 오류: {e}") from e


# ── 분류 드롭다운 (Tab1의 stkamr_id DDDW) ──
@router.get("/stkamr-options")
def get_stkamr_options(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_stkamr_options(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분류 옵션 조회 오류: {e}") from e


# ── 저장 ──
class AdjustSaveRequest(BaseModel):
    tab_type: str          # 'adjust' | 'adjust_minor'
    rows: List[dict]

@router.post("/save")
def save_kind(
    request: Request,
    body: AdjustSaveRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    try:
        if body.tab_type == 'adjust':
            return save_adjust(conn, h_id, s_id, shop_id, body.rows, username)
        elif body.tab_type == 'adjust_minor':
            return save_adjust_minor(conn, h_id, s_id, shop_id, body.rows, username)
        else:
            raise HTTPException(status_code=400, detail=f"잘못된 tab_type: {body.tab_type}")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 삭제 ──
class AdjustDeleteRequest(BaseModel):
    tab_type: str   # 'adjust' | 'adjust_minor'
    id_value: str

@router.post("/delete")
def delete_adjust_row(
    request: Request,
    body: AdjustDeleteRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.id_value:
        raise HTTPException(status_code=400, detail="삭제할 ID가 없습니다.")
    try:
        return delete_adjust(conn, h_id, s_id, shop_id, body.tab_type, body.id_value)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
