"""
빵집 일괄 폐기 등록 (모바일 신규) - FastAPI 라우터
/api/stock-adjust-entry-list 경로

기존 stock-adjust-entry-cret 와는 별개 패턴:
  - 재고관리 대상 상품 전체를 일자 기준으로 불러서
  - 폐기수량만 일괄 입력
  - 남은수량 자동계산, 로스(stk_calc_qty) 저장
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from stock.stock_adjust_entry_list_db import (
    fetch_loss_list, save_loss_entries,
)
from stock.stock_adjust_entry_cret_db import fetch_stka_list
from stock.stock_helper_db import apply_stock_adjust_entry, apply_stock_loss, apply_stock_bsn

router = APIRouter(prefix="/api/stock-adjust-entry-list", tags=["일괄폐기등록"])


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
    stkae_dt: str = Query(..., description="조정일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_loss_list(conn, h_id, s_id, shop_id, stkae_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/stka-list")
def get_stka_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_stka_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조정원인 조회 오류: {e}") from e


class LossSaveRequest(BaseModel):
    stkae_dt: str
    detail_list: List[dict]


@router.post("/save")
def save_list(
    request: Request,
    body: LossSaveRequest,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.stkae_dt:
        raise HTTPException(status_code=400, detail="조정일자가 필요합니다.")
    try:
        result = save_loss_entries(
            conn, h_id, s_id, shop_id,
            body.stkae_dt, body.detail_list, username,
        )
        # STOCK_BOOK.stk_stkae_qty 자동 반영
        apply_stock_adjust_entry(conn, h_id, s_id, shop_id, body.stkae_dt, username)
        # 판매(BSN_GD) 반영 + 재고 차감 (수동관리 상품 전용, 멱등)
        apply_stock_bsn(conn, h_id, s_id, shop_id, body.stkae_dt, username)
        # 로스(stk_calc_qty) 갱신
        loss_map = result.pop('loss_map', {})
        apply_stock_loss(conn, h_id, s_id, shop_id, body.stkae_dt, loss_map, username)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
