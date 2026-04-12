"""stock_book_user_cret_router.py - 월별 실사 등록"""

from fastapi import APIRouter, Depends, HTTPException, Request, Query
from pydantic import BaseModel
from typing import List
import pyodbc
from datetime import datetime

from common_db import get_db
from stock.stock_book_user_cret_db import (
    fetch_sbu_header, fetch_sbu_detail, create_sbu_new,
    resolve_sbu_slot, save_sbu_detail, close_sbu, cancel_sbu_slot,
)

router = APIRouter(prefix="/api/stock-book-user-cret", tags=["월별실사등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/header")
def get_header(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), sbu_yyyymm: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """월별 실사 헤더(sbu_no=0) — 마감여부, 실사자 목록"""
    try:
        _get_username(request)
        data = fetch_sbu_header(conn, h_id, s_id, shop_id, sbu_yyyymm)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/detail")
def get_detail(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), sbu_yyyymm: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """월별 실사 상세(sbu_no>0) — 상품별 실사 수량"""
    try:
        _get_username(request)
        data = fetch_sbu_detail(conn, h_id, s_id, shop_id, sbu_yyyymm)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/slot-status")
def get_slot_status(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), sbu_yyyymm: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """현재 사용자의 슬롯 번호 반환"""
    try:
        username = _get_username(request)
        slot_no, is_new = resolve_sbu_slot(conn, h_id, s_id, shop_id, sbu_yyyymm, username)
        if slot_no is None:
            return {"code": 1, "message": "실사 인원이 가득 찼습니다(최대 6명)", "slot_no": None}
        return {"code": 0, "slot_no": slot_no, "is_new": is_new}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"슬롯 조회 오류: {e}") from e


@router.post("/new")
def post_new(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), sbu_yyyymm: str = Query(...),
    bf_dt: str = Query(..., description="실사 기준일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """월별 실사 신규 생성 — goods+stock_book 조회 → stock_book_user INSERT"""
    try:
        username = _get_username(request)
        if not shop_id or shop_id == 'ALL':
            raise HTTPException(status_code=400, detail="매장을 선택하세요.")
        bf_dt_obj = datetime.strptime(bf_dt, "%Y-%m-%d").date()
        result = create_sbu_new(conn, h_id, s_id, shop_id, sbu_yyyymm, bf_dt_obj, username)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"생성 오류: {e}") from e


class SbuSaveItem(BaseModel):
    gd_id: str
    input_qty: float = 0

class SbuSavePayload(BaseModel):
    detail_list: List[SbuSaveItem]


@router.post("/save")
def post_save(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), sbu_yyyymm: str = Query(...),
    payload: SbuSavePayload = None,
    conn: pyodbc.Connection = Depends(get_db),
):
    """월별 실사 상세 저장 — 본인 슬롯만 갱신, 재고 미반영"""
    try:
        username = _get_username(request)
        if not payload or not payload.detail_list:
            raise HTTPException(status_code=400, detail="저장 데이터 필수")

        # 마감 여부 확인
        header = fetch_sbu_header(conn, h_id, s_id, shop_id, sbu_yyyymm)
        if header and header.get('sbu_stt_yn') == 'Y':
            raise HTTPException(status_code=400, detail="마감 완료된 자료입니다. 수정할 수 없습니다.")

        # 슬롯 할당
        slot_no, is_new = resolve_sbu_slot(conn, h_id, s_id, shop_id, sbu_yyyymm, username)
        if slot_no is None:
            raise HTTPException(status_code=400, detail="실사 인원이 가득 찼습니다(최대 6명)")

        result = save_sbu_detail(
            conn, h_id, s_id, shop_id, sbu_yyyymm, slot_no, username,
            [item.dict() for item in payload.detail_list]
        )
        return {**result, "slot_no": slot_no}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/close")
def post_close(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), sbu_yyyymm: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """월별 실사 마감"""
    try:
        username = _get_username(request)
        result = close_sbu(conn, h_id, s_id, shop_id, sbu_yyyymm, username)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"마감 오류: {e}") from e


@router.post("/cancel-slot")
def post_cancel_slot(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), sbu_yyyymm: str = Query(...),
    slot_no: int = Query(..., description="취소할 슬롯 번호 (1~6)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """월별 실사 슬롯 취소(원복) — 해당 슬롯의 입력값 전체 0으로 초기화"""
    try:
        username = _get_username(request)
        if slot_no < 1 or slot_no > 6:
            raise HTTPException(status_code=400, detail="슬롯 번호는 1~6 이어야 합니다.")

        header = fetch_sbu_header(conn, h_id, s_id, shop_id, sbu_yyyymm)
        if header and header.get('sbu_stt_yn') == 'Y':
            raise HTTPException(status_code=400, detail="마감 완료된 자료입니다. 수정할 수 없습니다.")

        result = cancel_sbu_slot(conn, h_id, s_id, shop_id, sbu_yyyymm, slot_no, username)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"취소 오류: {e}") from e
