"""
점간이동 등록 - FastAPI 라우터
/api/stock-move-cret 경로 (F+Y 즉시완료 모드)
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List, Optional

from common_db import get_db
from stock.stock_move_cret_db import (
    fetch_to_shop_list,
    fetch_goods_for_move,
    fetch_move_list,
    save_move_entries,
    delete_move,
)
from stock.stock_helper_db import apply_stock_move

router = APIRouter(prefix="/api/stock-move-cret", tags=["점간이동등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/to-shop-list")
def get_to_shop_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="출고매장 ID (제외)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_to_shop_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"입고매장 조회 오류: {e}") from e


@router.get("/goods-list")
def get_goods_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="출고매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_for_move(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 조회 오류: {e}") from e


@router.get("/list")
def get_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="출고매장 ID"),
    stkm_dt: str = Query(..., description="이동일자"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_move_list(conn, h_id, s_id, shop_id, stkm_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"점간이동 조회 오류: {e}") from e


class MoveSaveRequest(BaseModel):
    stkm_dt: str
    to_shop_id: str
    b_id: Optional[str] = None
    detail_list: List[dict]


@router.post("/save")
def save_list(
    request: Request,
    body: MoveSaveRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="출고매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.stkm_dt:
        raise HTTPException(status_code=400, detail="이동일자가 필요합니다.")
    if not body.to_shop_id:
        raise HTTPException(status_code=400, detail="입고매장을 선택하세요.")
    if body.to_shop_id == shop_id:
        raise HTTPException(status_code=400, detail="출고매장과 입고매장이 같습니다.")
    if not body.detail_list:
        raise HTTPException(status_code=400, detail="이동 상품이 없습니다.")
    try:
        result = save_move_entries(
            conn, h_id, s_id, shop_id, body.stkm_dt,
            body.to_shop_id, body.b_id or None,
            body.detail_list, username,
        )
        apply_stock_move(conn, h_id, s_id, shop_id, body.to_shop_id, body.stkm_dt, username)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


class MoveDeleteRequest(BaseModel):
    stkm_dt: str
    stkm_no: int


@router.post("/delete")
def delete_row(
    request: Request,
    body: MoveDeleteRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="출고매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        # 행 삭제 전 to_shop_id 확보 (cascade 재계산용)
        cur = conn.cursor()
        cur.execute("""
            SELECT stkm_to_shop_id FROM stock_move WITH(NOLOCK)
            WHERE h_id = ? AND s_id = ? AND shop_id = ?
              AND stkm_dt = ? AND stkm_no = ?
        """, (h_id, s_id, shop_id, body.stkm_dt, body.stkm_no))
        row = cur.fetchone()
        to_shop_id = row[0] if row else None

        result = delete_move(conn, h_id, s_id, shop_id, body.stkm_dt, body.stkm_no, username)
        if to_shop_id:
            apply_stock_move(conn, h_id, s_id, shop_id, to_shop_id, body.stkm_dt, username)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
