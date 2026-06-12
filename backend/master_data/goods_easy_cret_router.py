"""
상품 PLU 관리 - FastAPI 라우터
/api/goods-easy-cret 경로
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List, Optional

from common_db import get_db
from master_data.goods_easy_cret_db import (
    fetch_minor_list, save_minor_settings, save_minor_sort,
    fetch_goods_plu_list, save_goods_plu, deactivate_goods_plu,
    fetch_transform_plu_list, save_transform_plu, delete_transform_plu,
    fetch_goods_master_list, add_transform_minor, delete_transform_minor,
    fetch_spacer_goods,
)

router = APIRouter(prefix="/api/goods-easy-cret", tags=["상품PLU관리"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 소분류 목록 조회 ──
@router.get("/minor-list")
def get_minor_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_minor_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 조회 오류: {e}") from e


# ── 소분류 설정 저장 (가로/세로/색상 등) ──
class MinorSettingsBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    flag: str
    gdmr_id: str
    settings: dict

@router.post("/minor-settings")
def post_minor_settings(
    request: Request,
    body: MinorSettingsBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_minor_settings(
            conn, body.h_id, body.s_id, body.shop_id,
            body.flag, body.gdmr_id, body.settings, username,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 설정 저장 오류: {e}") from e


# ── 소분류 순서(sort_no) 일괄 저장 ──
class MinorSortItem(BaseModel):
    flag: str
    gdmr_id: str
    sort_no: int

class MinorSortBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    items: List[MinorSortItem]

@router.post("/minor-sort")
def post_minor_sort(
    request: Request,
    body: MinorSortBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_minor_sort(
            conn, body.h_id, body.s_id, body.shop_id,
            [i.dict() for i in body.items], username,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 순서 저장 오류: {e}") from e


# ── 상품 PLU 목록 (일반 소분류) ──
@router.get("/goods-plu")
def get_goods_plu(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gdmr_id: str = Query(..., description="소분류 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_plu_list(conn, h_id, s_id, shop_id, gdmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 PLU 조회 오류: {e}") from e


# ── 상품 PLU 저장 (순서/속성) ──
class GoodsPluSaveBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    items: list

@router.post("/goods-plu")
def post_goods_plu(
    request: Request,
    body: GoodsPluSaveBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_goods_plu(conn, body.h_id, body.s_id, body.shop_id, body.items, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 PLU 저장 오류: {e}") from e


# ── 상품 PLU 비활성화 ──
@router.delete("/goods-plu")
def del_goods_plu(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gd_id:   str = Query(..., description="상품 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return deactivate_goods_plu(conn, h_id, s_id, shop_id, gd_id, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 PLU 삭제 오류: {e}") from e


# ── 공백상품 조회 ──
@router.get("/spacer-goods")
def get_spacer_goods(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        result = fetch_spacer_goods(conn, h_id, s_id, shop_id)
        if not result:
            raise HTTPException(status_code=404, detail="상품에 최소 1개 이상의 공백상품을 생성하세요.")
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"공백상품 조회 오류: {e}") from e


# ── 변환상품 PLU 목록 ──
@router.get("/transform-plu")
def get_transform_plu(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gdmr_id: str = Query(..., description="변환소분류 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_transform_plu_list(conn, h_id, s_id, shop_id, gdmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"변환PLU 조회 오류: {e}") from e


# ── 변환상품 PLU 저장 ──
class TransformPluSaveBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    gdmr_id: str
    items: list

@router.post("/transform-plu")
def post_transform_plu(
    request: Request,
    body: TransformPluSaveBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_transform_plu(
            conn, body.h_id, body.s_id, body.shop_id,
            body.gdmr_id, body.items, username,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"변환PLU 저장 오류: {e}") from e


# ── 변환상품 PLU 삭제 (실제 DELETE) ──
@router.delete("/transform-plu")
def del_transform_plu(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    gdmr_id: str = Query(..., description="변환소분류 ID"),
    gdt_no:  int = Query(..., description="변환상품 번호"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return delete_transform_plu(conn, h_id, s_id, shop_id, gdmr_id, gdt_no)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"변환PLU 삭제 오류: {e}") from e


# ── 상품 마스터 목록 (변환소분류에서 드래그 소스) ──
@router.get("/goods-master")
def get_goods_master(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_master_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 마스터 조회 오류: {e}") from e


# ── 변환소분류 신규 추가 ──
class AddTransformMinorBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    gdtmr_nm: str

@router.post("/transform-minor")
def post_transform_minor(
    request: Request,
    body: AddTransformMinorBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return add_transform_minor(
            conn, body.h_id, body.s_id, body.shop_id, body.gdtmr_nm, username,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"변환소분류 추가 오류: {e}") from e


# ── 변환소분류 삭제 (분류 + 하위 변환PLU 함께 삭제) ──
@router.delete("/transform-minor")
def del_transform_minor(
    request: Request,
    h_id:     str = Query(..., description="본사 ID"),
    s_id:     str = Query(..., description="브랜드 ID"),
    shop_id:  str = Query(..., description="매장 ID"),
    gdtmr_id: str = Query(..., description="변환소분류 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return delete_transform_minor(conn, h_id, s_id, shop_id, gdtmr_id, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"변환소분류 삭제 오류: {e}") from e
