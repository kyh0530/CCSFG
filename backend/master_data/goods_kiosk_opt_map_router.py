"""
키오스크 옵션조합 매핑관리 - FastAPI 라우터
/api/goods-kiosk-opt-map 경로
- 목록조회/저장/삭제 (엑셀 업로드는 프론트에서 xlsx로 파싱 후 /save 재사용)
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from common_db import get_db
from master_data.goods_kiosk_opt_map_db import (
    fetch_map_list, save_map, delete_map, fetch_goods_master_list, fetch_goods_special_list,
)

router = APIRouter(prefix="/api/goods-kiosk-opt-map", tags=["키오스크 옵션조합 매핑관리"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_map_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=본사 공통 매핑만, 리터럴 일치)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매핑 목록 조회"""
    _get_username(request)
    try:
        return fetch_map_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/goods-master")
def get_goods_master(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """기본품목/옵션/목표단품 선택용 상품 마스터 목록 (goods에서 직접 선택)"""
    _get_username(request)
    try:
        return fetch_goods_master_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 목록 조회 오류: {e}") from e


@router.get("/goods-special")
def get_goods_special(
    request: Request,
    h_id:       str = Query(..., description="본사 ID"),
    s_id:       str = Query(..., description="브랜드 ID"),
    shop_id:    str = Query(..., description="매장 ID"),
    base_gd_id: str = Query(..., description="기본품목(세트상품) 코드"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """세부옵션 후보 (기본품목=세트상품의 goods_special 구성상품만)"""
    _get_username(request)
    try:
        return fetch_goods_special_list(conn, h_id, s_id, shop_id, base_gd_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"세트 구성 조회 오류: {e}") from e


class SaveBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    rows: list[dict]


@router.post("/save")
def post_save_map(
    body: SaveBody,
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
):
    """매핑 저장 (그리드 직접입력 + 엑셀 업로드 파싱 결과 공용)"""
    username = _get_username(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    try:
        return save_map(conn, body.h_id, body.s_id, body.shop_id, body.rows, username)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.delete("/delete")
def delete_map_row(
    request: Request,
    h_id:       str = Query(...),
    s_id:       str = Query(...),
    shop_id:    str = Query(...),
    base_gd_id: str = Query(...),
    map_no:     int = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매핑 삭제"""
    _get_username(request)
    try:
        return delete_map(conn, h_id, s_id, shop_id, base_gd_id, map_no)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
