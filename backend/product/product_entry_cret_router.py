"""
생산내역 등록 - FastAPI 라우터
/api/product-entry-cret 경로
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List, Optional

from common_db import get_db
from product.product_entry_cret_db import (
    fetch_producible_goods,
    save_product_entries,
    delete_day_entries,
)
from stock.stock_helper_db import apply_stock_pdt_entry

router = APIRouter(prefix="/api/product-entry-cret", tags=["생산내역등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    prd_dt:  str = Query(..., description="생산일자 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_producible_goods(conn, h_id, s_id, shop_id, prd_dt, include_lines=True)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


class ProductEntrySaveRequest(BaseModel):
    suser_id: Optional[str] = None  # 미지정 시 로그인 사용자
    prd_dt: str
    rows: List[dict]


@router.post("/save")
def save_list(
    request: Request,
    body: ProductEntrySaveRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    suser_id = (body.suser_id or username or '').strip()
    if not suser_id:
        raise HTTPException(status_code=400, detail="작성자 정보가 없습니다.")
    if not body.prd_dt:
        raise HTTPException(status_code=400, detail="생산일자가 필요합니다.")
    try:
        result = save_product_entries(
            conn, h_id, s_id, shop_id,
            suser_id, body.prd_dt,
            body.rows, username,
        )
        # STOCK_BOOK 반영 (goods.GD_PDT_YN='Y' 인 항목만)
        apply_stock_pdt_entry(conn, h_id, s_id, shop_id, body.prd_dt, username)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


class ProductEntryDeleteRequest(BaseModel):
    suser_id: Optional[str] = None
    prd_dt: str


@router.post("/delete-day")
def delete_day(
    request: Request,
    body: ProductEntryDeleteRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    suser_id = (body.suser_id or username or '').strip()
    if not suser_id:
        raise HTTPException(status_code=400, detail="작성자 정보가 없습니다.")
    try:
        result = delete_day_entries(conn, h_id, s_id, shop_id, suser_id, body.prd_dt, username)
        apply_stock_pdt_entry(conn, h_id, s_id, shop_id, body.prd_dt, username)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
