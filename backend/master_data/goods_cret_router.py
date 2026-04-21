"""
상품 등록 - FastAPI 라우터
/api/goods-cret 경로
분류 캐스케이딩: /gdh → /gdmj → /gdmr
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from master_data.goods_cret_db import (
    fetch_goods_list, fetch_shop_sel_list,
    fetch_gdh_list, fetch_gdmj_list, fetch_gdmr_list,
    fetch_gdspt_list, save_goods_to_shops,
    fetch_goods_by_barcode, delete_goods_with_bsn_check,
)

router = APIRouter(prefix="/api/goods-cret", tags=["상품등록"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 상품 목록 조회 ──
@router.get("/list")
def get_goods_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    bsn_yn:  str = Query("Y", description="판매만 Y/전체 N"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_list(conn, h_id, s_id, shop_id, bsn_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 조회 오류: {e}") from e


# ── 바코드로 기존 상품 조회 (모바일 스캔용) ──
@router.get("/by-barcode")
def get_goods_by_barcode(
    request: Request,
    h_id:       str = Query(..., description="본사 ID"),
    s_id:       str = Query(..., description="브랜드 ID"),
    shop_id:    str = Query(..., description="매장 ID"),
    gd_barcode: str = Query(..., description="바코드"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_by_barcode(conn, h_id, s_id, shop_id, gd_barcode)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"바코드 조회 오류: {e}") from e


# ── 매장 선택 패널 목록 ──
@router.get("/shop-sel")
def get_shop_sel_list(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_shop_sel_list(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 조회 오류: {e}") from e


# ── 대분류 드롭다운 (goods_higher) ──
@router.get("/gdh")
def get_gdh_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gdh_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"대분류 조회 오류: {e}") from e


# ── 중분류 드롭다운 (goods_major) ──
@router.get("/gdmj")
def get_gdmj_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gdh_id:  str = Query("",  description="대분류 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gdmj_list(conn, h_id, s_id, shop_id, gdh_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"중분류 조회 오류: {e}") from e


# ── 소분류 드롭다운 (goods_minor) ──
@router.get("/gdmr")
def get_gdmr_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gdmj_id: str = Query("",  description="중분류 ID (빈값=전체)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gdmr_list(conn, h_id, s_id, shop_id, gdmj_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 조회 오류: {e}") from e


# ── 상품 유형 드롭다운 ──
@router.get("/gdspt")
def get_gdspt_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_gdspt_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품유형 조회 오류: {e}") from e


# ── 상품 저장 ──
class GoodsSaveRequest(BaseModel):
    target_shop_ids: List[str]
    goods_rows: List[dict]

@router.post("/save")
def save_goods(
    request: Request,
    body: GoodsSaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    h_id = body.goods_rows[0].get('h_id', '') if body.goods_rows else ''
    s_id = body.goods_rows[0].get('s_id', '') if body.goods_rows else ''

    if not h_id or not s_id:
        raise HTTPException(status_code=400, detail="h_id, s_id가 필요합니다.")
    if not body.target_shop_ids:
        raise HTTPException(status_code=400, detail="대상 매장을 선택하세요.")
    if not body.goods_rows:
        raise HTTPException(status_code=400, detail="저장할 상품이 없습니다.")

    try:
        return save_goods_to_shops(conn, h_id, s_id, body.target_shop_ids, body.goods_rows, username)
    except ValueError as ve:
        # 바코드 중복 등 검증 실패는 400으로 사용자에게 그대로 전달
        raise HTTPException(status_code=400, detail=str(ve)) from ve
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 유통형 상품 삭제 (bsn_gd 최근 1년 판매 이력 확인 후 DELETE 또는 live_yn='N') ──
class GoodsDeleteRetailRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    gd_ids: List[str]

@router.post("/delete-retail")
def delete_goods_retail(
    request: Request,
    body: GoodsDeleteRetailRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.h_id or not body.s_id or not body.shop_id:
        raise HTTPException(status_code=400, detail="h_id, s_id, shop_id가 필요합니다.")
    if not body.gd_ids:
        raise HTTPException(status_code=400, detail="삭제할 상품이 없습니다.")
    try:
        return delete_goods_with_bsn_check(conn, body.h_id, body.s_id, body.shop_id,
                                           body.gd_ids, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
