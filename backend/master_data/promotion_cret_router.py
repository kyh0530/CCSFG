"""
프로모션 등록 - FastAPI 라우터
/api/promotion-cret 경로
promotion / promotion_shop 테이블 CRUD
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import Dict, List

from common_db import get_db
from master_data.promotion_cret_db import (
    fetch_promotions, fetch_shop_sel_list, fetch_pmt_shops,
    save_promotions, delete_promotion,
    fetch_promotion_goods, fetch_goods_for_popup, save_promotion_goods,
)

router = APIRouter(prefix="/api/promotion-cret", tags=["프로모션등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 프로모션 목록 조회 ──
@router.get("/list")
def get_list(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체, 특정매장=해당 매장 배정 프로모션만)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_promotions(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ── 매장 선택 목록 ──
@router.get("/shop-sel")
def get_shop_sel(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    b_id: str = Query("", description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_shop_sel_list(conn, h_id, s_id, b_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 목록 조회 오류: {e}") from e


# ── 프로모션-매장 매핑 조회 ──
@router.get("/pmt-shops")
def get_pmt_shops(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_pmt_shops(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 매핑 조회 오류: {e}") from e


# ── 저장 ──
class SavePayload(BaseModel):
    rows: List[dict]
    pmt_shops: Dict[str, List[str]] = {}


@router.post("/save")
def post_save(
    request: Request,
    payload: SavePayload,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_promotions(
            conn, h_id, s_id, payload.rows, payload.pmt_shops, username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 삭제 ──
class DeletePayload(BaseModel):
    pmt_id: str


@router.post("/delete")
def post_delete(
    request: Request,
    payload: DeletePayload,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    if not payload.pmt_id:
        raise HTTPException(status_code=400, detail="삭제할 프로모션 ID가 없습니다.")
    try:
        return delete_promotion(conn, h_id, s_id, payload.pmt_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e


# ── 프로모션 상품 조회 ──
@router.get("/goods")
def get_goods(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    pmt_id: str = Query(..., description="프로모션 ID"),
    direction: str = Query(..., description="방향 (L=행사대상, R=증정)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_promotion_goods(conn, h_id, s_id, pmt_id, direction)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 조회 오류: {e}") from e


# ── 상품 목록 (팝업용) ──
@router.get("/goods-pop")
def get_goods_pop(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_for_popup(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 목록 조회 오류: {e}") from e


# ── 프로모션 상품 저장 ──
class GoodsSavePayload(BaseModel):
    pmt_id: str
    direction: str
    rows: List[dict]


@router.post("/goods-save")
def post_goods_save(
    request: Request,
    payload: GoodsSavePayload,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not payload.pmt_id or not payload.direction:
        raise HTTPException(status_code=400, detail="프로모션 ID와 방향이 필요합니다.")
    try:
        return save_promotion_goods(
            conn, h_id, s_id, payload.pmt_id, payload.direction,
            payload.rows, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 저장 오류: {e}") from e
