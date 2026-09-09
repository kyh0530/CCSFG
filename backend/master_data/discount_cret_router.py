"""할인 등록 - FastAPI 라우터 (w_discount_cret)"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List
import pyodbc

from common_db import get_db
from master_data.discount_cret_db import (
    fetch_minor_list,
    fetch_discount_list,
    save_discount_rows,
    delete_discount,
    fetch_goods_all_for_discount,
    fetch_discount_goods,
    save_discount_goods_rows,
    delete_discount_goods,
)

router = APIRouter(prefix="/api/discount-cret", tags=["할인 등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 할인 소분류 드롭다운 ─────────────────────────────────────

@router.get("/minor-list")
def get_minor_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_minor_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"할인 소분류 조회 오류: {e}") from e


# ── 할인 마스터 목록 조회 ────────────────────────────────────

@router.get("/list")
def get_discount_list(
    request: Request,
    h_id:     str = Query(...,   description="본사 ID"),
    s_id:     str = Query(...,   description="브랜드 ID"),
    shop_id:  str = Query("ALL", description="매장 ID (ALL=전체)"),
    live_yn:  str = Query("N",   description="Y=사용만, N=전체"),
    dstmr_id: str = Query("",    description="할인 소분류 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_discount_list(conn, h_id, s_id, shop_id, live_yn, dstmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"할인 목록 조회 오류: {e}") from e


# ── 할인 마스터 저장 ─────────────────────────────────────────

class DiscountSaveRequest(BaseModel):
    rows:    List[dict]
    h_id:    str
    s_id:    str
    shop_id: str


@router.post("/save")
def post_save_discount(
    request: Request,
    body: DiscountSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        saved = save_discount_rows(conn, body.rows, username, body.h_id, body.s_id, body.shop_id)
        return {"saved": saved}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"할인 저장 오류: {e}") from e


# ── 할인 마스터 삭제 ─────────────────────────────────────────

class DiscountDeleteRequest(BaseModel):
    h_id:    str
    s_id:    str
    shop_id: str
    dst_id:  str


@router.post("/delete")
def post_delete_discount(
    request: Request,
    body: DiscountDeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        deleted = delete_discount(conn, body.h_id, body.s_id, body.shop_id, body.dst_id)
        return {"deleted": deleted}
    except ValueError as e:
        # 발행된 쿠폰이 달려 삭제를 막은 경우 — 사용자에게 그대로 보여준다
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"할인 삭제 오류: {e}") from e


# ── 상품 전체 목록 (좌측 패널) ───────────────────────────────

@router.get("/goods-all")
def get_goods_all(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_all_for_discount(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 목록 조회 오류: {e}") from e


# ── 할인 상품 목록 조회 ──────────────────────────────────────

@router.get("/goods")
def get_discount_goods(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    dst_id:  str = Query(...,   description="할인 ID"),
    live_yn: str = Query("N",   description="Y=사용만, N=전체"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_discount_goods(conn, h_id, s_id, shop_id, dst_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"할인 상품 조회 오류: {e}") from e


# ── 할인 상품 저장 ───────────────────────────────────────────

class GoodsSaveRequest(BaseModel):
    rows:    List[dict]
    h_id:    str
    s_id:    str
    shop_id: str


@router.post("/goods/save")
def post_save_discount_goods(
    request: Request,
    body: GoodsSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        saved = save_discount_goods_rows(conn, body.rows, username, body.h_id, body.s_id, body.shop_id)
        return {"saved": saved}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"할인 상품 저장 오류: {e}") from e


# ── 할인 상품 삭제 ───────────────────────────────────────────

class GoodsDeleteRequest(BaseModel):
    h_id:    str
    s_id:    str
    shop_id: str
    dst_id:  str
    gd_id:   str


@router.post("/goods/delete")
def post_delete_discount_goods(
    request: Request,
    body: GoodsDeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        deleted = delete_discount_goods(
            conn, body.h_id, body.s_id, body.shop_id, body.dst_id, body.gd_id,
        )
        return {"deleted": deleted}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"할인 상품 삭제 오류: {e}") from e
