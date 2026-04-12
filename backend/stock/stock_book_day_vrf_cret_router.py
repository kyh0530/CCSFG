"""stock_book_day_vrf_cret_router.py - 일별 실사 등록"""

from fastapi import APIRouter, Depends, HTTPException, Request, Query
from pydantic import BaseModel
from typing import List, Optional
import pyodbc
from datetime import datetime

from common_db import get_db
from stock.stock_book_day_vrf_cret_db import (
    fetch_day_vrf_list, resolve_day_slot, save_day_vrf, cancel_day_vrf,
)

router = APIRouter(prefix="/api/stock-book-day-vrf-cret", tags=["일별실사등록"])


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
    shop_id: str = Query(...), stk_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """일별 실사 조회 — 상품+전일수량+실사입력값+충돌정보"""
    try:
        _get_username(request)
        if not shop_id or shop_id == 'ALL':
            raise HTTPException(status_code=400, detail="매장을 선택하세요.")
        dt_obj = datetime.strptime(stk_dt, "%Y-%m-%d").date()
        data = fetch_day_vrf_list(conn, h_id, s_id, shop_id, dt_obj)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/slot-status")
def get_slot_status(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), stk_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """현재 사용자의 슬롯 번호 반환"""
    try:
        username = _get_username(request)
        dt_obj = datetime.strptime(stk_dt, "%Y-%m-%d").date()
        slot_no, is_new = resolve_day_slot(conn, h_id, s_id, shop_id, dt_obj, username)
        if slot_no is None:
            return {"code": 1, "message": "실사 인원이 가득 찼습니다(최대 5명)", "slot_no": None}
        return {"code": 0, "slot_no": slot_no, "is_new": is_new, "username": username}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"슬롯 조회 오류: {e}") from e


class DayVrfItem(BaseModel):
    gd_id: str
    input_qty: float = 0
    bf_qty: float = 0

class DayVrfSavePayload(BaseModel):
    detail_list: List[DayVrfItem]


@router.post("/save")
def post_save(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), stk_dt: str = Query(...),
    payload: DayVrfSavePayload = None,
    conn: pyodbc.Connection = Depends(get_db),
):
    """일별 실사 저장 + 재고 즉시 반영"""
    try:
        username = _get_username(request)
        if not payload or not payload.detail_list:
            raise HTTPException(status_code=400, detail="저장 데이터 필수")
        if not shop_id or shop_id == 'ALL':
            raise HTTPException(status_code=400, detail="매장을 선택하세요.")

        dt_obj = datetime.strptime(stk_dt, "%Y-%m-%d").date()

        # 슬롯 할당
        slot_no, is_new = resolve_day_slot(conn, h_id, s_id, shop_id, dt_obj, username)
        if slot_no is None:
            raise HTTPException(status_code=400, detail="실사 인원이 가득 찼습니다(최대 5명)")

        result = save_day_vrf(
            conn, h_id, s_id, shop_id, dt_obj, slot_no, username,
            [item.dict() for item in payload.detail_list]
        )
        return {**result, "slot_no": slot_no}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


class DayVrfCancelPayload(BaseModel):
    gd_ids: Optional[List[str]] = None


@router.post("/cancel")
def post_cancel(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), stk_dt: str = Query(...),
    slot_no: int = Query(..., description="취소할 슬롯 번호 (1~5)"),
    payload: DayVrfCancelPayload = None,
    conn: pyodbc.Connection = Depends(get_db),
):
    """일별 실사 취소(원복) — 재고 역반영 포함
    gd_ids: 특정 상품만 원복. None/빈배열이면 슬롯 전체 원복.
    """
    try:
        username = _get_username(request)
        if slot_no < 1 or slot_no > 5:
            raise HTTPException(status_code=400, detail="슬롯 번호는 1~5 이어야 합니다.")
        if not shop_id or shop_id == 'ALL':
            raise HTTPException(status_code=400, detail="매장을 선택하세요.")

        dt_obj = datetime.strptime(stk_dt, "%Y-%m-%d").date()
        gd_ids = payload.gd_ids if payload and payload.gd_ids else None

        result = cancel_day_vrf(conn, h_id, s_id, shop_id, dt_obj, slot_no, username, gd_ids)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"취소 오류: {e}") from e
