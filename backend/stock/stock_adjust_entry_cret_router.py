"""stock_adjust_entry_cret_router.py - 재고조정/폐기 등록"""

from fastapi import APIRouter, Depends, HTTPException, Request, Query
from pydantic import BaseModel
from typing import List
import pyodbc
from datetime import datetime

from common_db import get_db
from stock.stock_adjust_entry_cret_db import (
    fetch_adjust_list, fetch_stka_list, fetch_goods_for_adjust,
    fetch_goods_for_adjust_by_barcode,
    save_adjust_entries, apply_stock_adjust_entry, delete_adjust_entry,
)
from stock.stock_helper_db import apply_stock_bsn

router = APIRouter(prefix="/api/stock-adjust-entry-cret", tags=["재고조정등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_list(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), stkae_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """조정일 기준 항목 목록"""
    try:
        _get_username(request)
        dt_obj = datetime.strptime(stkae_dt, "%Y-%m-%d").date()
        data = fetch_adjust_list(conn, h_id, s_id, shop_id, dt_obj)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/stka-list")
def get_stka_list(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """조정원인 목록"""
    try:
        _get_username(request)
        data = fetch_stka_list(conn, h_id, s_id, shop_id)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/goods-list")
def get_goods_list(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """조정용 상품 목록"""
    try:
        _get_username(request)
        data = fetch_goods_for_adjust(conn, h_id, s_id, shop_id)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/goods-by-barcode")
def get_goods_by_barcode(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...),
    gd_barcode: str = Query(..., description="바코드"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """바코드로 조정용 상품 1건 조회"""
    try:
        _get_username(request)
        data = fetch_goods_for_adjust_by_barcode(conn, h_id, s_id, shop_id, gd_barcode)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"바코드 조회 오류: {e}") from e


class AdjustDetailItem(BaseModel):
    gd_id: str
    stkae_qty: float = 0
    stkae_uc: float = 0
    stka_id: str = ''
    unit_id: str = 'EA'
    memo: str = ''

class AdjustSavePayload(BaseModel):
    stkae_dt: str
    detail_list: List[AdjustDetailItem]


@router.post("/save")
def post_save(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...),
    payload: AdjustSavePayload = None,
    conn: pyodbc.Connection = Depends(get_db),
):
    """재고조정 저장 + 재고 반영"""
    try:
        username = _get_username(request)
        if not payload:
            raise HTTPException(status_code=400, detail="저장 데이터 필수")
        if not shop_id or shop_id == 'ALL':
            raise HTTPException(status_code=400, detail="매장을 선택하세요.")

        dt_obj = datetime.strptime(payload.stkae_dt, "%Y-%m-%d").date()

        result = save_adjust_entries(
            conn, h_id, s_id, shop_id, dt_obj,
            [item.dict() for item in payload.detail_list], username
        )
        if result["code"] != 0:
            raise HTTPException(status_code=500, detail=result["message"])

        ret = apply_stock_adjust_entry(conn, h_id, s_id, shop_id, dt_obj, username)
        if ret != 0:
            raise HTTPException(status_code=500, detail="재고 반영 실패")

        # 판매(BSN_GD) 반영 + 재고 차감 (수동관리 상품 전용, 멱등)
        # -2(CC재고관리 미사용)는 정상 skip이므로 실패로 보지 않음
        apply_stock_bsn(conn, h_id, s_id, shop_id, dt_obj, username)

        return {"code": 0, "message": "저장 + 재고 반영 완료"}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/delete-entry")
def post_delete_entry(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), stkae_dt: str = Query(...),
    stkae_no: int = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """개별 항목 삭제 + 재고 반영"""
    try:
        username = _get_username(request)
        dt_obj = datetime.strptime(stkae_dt, "%Y-%m-%d").date()
        delete_adjust_entry(conn, h_id, s_id, shop_id, dt_obj, stkae_no, username)
        apply_stock_adjust_entry(conn, h_id, s_id, shop_id, dt_obj, username)
        return {"code": 0, "message": "삭제 + 재고 반영 완료"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
