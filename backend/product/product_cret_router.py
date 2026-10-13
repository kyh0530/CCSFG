"""
생산품 마스터 등록 - FastAPI 라우터
/api/product-cret 경로
PRODUCT 테이블 CRUD (반제품 마스터)
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from product.product_cret_db import (
    fetch_product_list,
    save_products,
    delete_product,
    set_goods_pdt_yn,
)

router = APIRouter(prefix="/api/product-cret", tags=["생산품마스터"])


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
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_product_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"생산품 조회 오류: {e}") from e


class ProductSaveRequest(BaseModel):
    rows: List[dict]


@router.post("/save")
def save_list(
    request: Request,
    body: ProductSaveRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    try:
        return save_products(conn, h_id, s_id, shop_id, body.rows, username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


class GoodsPdtRequest(BaseModel):
    gd_ids: List[str]
    pdt_yn: str          # 'Y' 생산 체크 / 'N' 해제


@router.post("/goods-pdt")
def set_goods_pdt(
    request: Request,
    body: GoodsPdtRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """[매장상품 가져오기] 팝업 — 판매상품 생산 체크 켜기/끄기 (goods.MOD_DT 미변경)"""
    _get_username(request)
    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    if body.pdt_yn not in ('Y', 'N'):
        raise HTTPException(status_code=400, detail="pdt_yn 은 Y 또는 N 이어야 합니다.")
    if not body.gd_ids:
        raise HTTPException(status_code=400, detail="상품을 선택하세요.")
    try:
        return set_goods_pdt_yn(conn, h_id, s_id, shop_id, body.gd_ids, body.pdt_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"생산 체크 저장 오류: {e}") from e


class ProductDeleteRequest(BaseModel):
    prd_id: str


@router.post("/delete")
def delete_row(
    request: Request,
    body: ProductDeleteRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    if not body.prd_id:
        raise HTTPException(status_code=400, detail="삭제할 생산품 ID가 없습니다.")
    try:
        return delete_product(conn, h_id, s_id, shop_id, body.prd_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
