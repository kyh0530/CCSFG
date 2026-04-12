"""prs_sorder_cret_router.py - 매장 입고 등록"""

from fastapi import APIRouter, Depends, HTTPException, Request, Query
from pydantic import BaseModel
from typing import List, Optional
import pyodbc
from datetime import datetime

from common_db import get_db
from stock.prs_sorder_cret_db import (
    fetch_sorder_header_list, fetch_sorder_detail_list,
    fetch_goods_for_sorder, create_sorder_header, check_existing_sorder,
    save_sorder_detail, apply_stock_sorder, delete_sorder,
    cancel_sorder_detail, fetch_goods_for_sorder_by_barcode,
)

router = APIRouter(prefix="/api/prs-sorder-cret", tags=["매장입고등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/header-list")
def get_header_list(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), so_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """입고일 기준 헤더 목록"""
    try:
        _get_username(request)
        so_dt_obj = datetime.strptime(so_dt, "%Y-%m-%d").date()
        data = fetch_sorder_header_list(conn, h_id, s_id, shop_id, so_dt_obj)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/detail-list")
def get_detail_list(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), so_dt: str = Query(...),
    so_no: int = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """입고 상세 목록"""
    try:
        _get_username(request)
        so_dt_obj = datetime.strptime(so_dt, "%Y-%m-%d").date()
        data = fetch_sorder_detail_list(conn, h_id, s_id, shop_id, so_dt_obj, so_no)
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
    """입고용 상품 목록"""
    try:
        _get_username(request)
        data = fetch_goods_for_sorder(conn, h_id, s_id, shop_id)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/goods-by-barcode")
def get_goods_by_barcode(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    shop_id: str = Query(...),
    gd_barcode: str = Query(..., description="바코드"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """바코드로 입고용 상품 1건 조회 (없으면 data=null).
    입고등록 모바일의 스캔 기능 전용 — goods-list 전체 로드 없이 1건만 가져옴."""
    try:
        _get_username(request)
        data = fetch_goods_for_sorder_by_barcode(conn, h_id, s_id, shop_id, gd_barcode)
        return {"code": 0, "data": data}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"바코드 조회 오류: {e}") from e


@router.get("/check-existing")
def get_check_existing(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), so_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """동일 날짜 기존 입고 확인"""
    try:
        _get_username(request)
        so_dt_obj = datetime.strptime(so_dt, "%Y-%m-%d").date()
        nos = check_existing_sorder(conn, h_id, s_id, shop_id, so_dt_obj)
        return {"code": 0, "exists": len(nos) > 0, "so_nos": nos}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


class SoDetailItem(BaseModel):
    gd_id: str
    sog_qty: float = 0
    sog_si_qty: float = 0
    sog_uc: float = 0
    gd_tax_st: str = 'V'
    memo: str = ''
    live_yn: str = 'Y'

class SoSavePayload(BaseModel):
    so_dt: str
    so_no: int
    memo: str = ''
    detail_list: List[SoDetailItem]


@router.post("/create-header")
def post_create_header(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), so_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """입고 헤더 신규 생성"""
    try:
        username = _get_username(request)
        if not shop_id or shop_id == 'ALL':
            raise HTTPException(status_code=400, detail="매장을 선택하세요.")
        so_dt_obj = datetime.strptime(so_dt, "%Y-%m-%d").date()
        result = create_sorder_header(conn, h_id, s_id, shop_id, so_dt_obj, username)
        return result
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"생성 오류: {e}") from e


@router.post("/save")
def post_save(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...),
    payload: SoSavePayload = None,
    conn: pyodbc.Connection = Depends(get_db),
):
    """입고 상세 저장 + 재고 반영"""
    try:
        username = _get_username(request)
        if not payload:
            raise HTTPException(status_code=400, detail="저장 데이터 필수")
        if not shop_id or shop_id == 'ALL':
            raise HTTPException(status_code=400, detail="매장을 선택하세요.")

        so_dt_obj = datetime.strptime(payload.so_dt, "%Y-%m-%d").date()

        # 1. so_goods 저장
        result = save_sorder_detail(
            conn, h_id, s_id, shop_id, so_dt_obj, payload.so_no,
            [item.dict() for item in payload.detail_list], username, payload.memo or ''
        )
        if result["code"] != 0:
            raise HTTPException(status_code=500, detail=result["message"])

        # 2. 재고 반영
        ret = apply_stock_sorder(conn, h_id, s_id, shop_id, so_dt_obj, username)
        if ret != 0:
            raise HTTPException(status_code=500, detail="재고 반영 실패")

        return {"code": 0, "message": "저장 완료"}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


@router.post("/cancel-detail")
def post_cancel_detail(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), so_dt: str = Query(...),
    so_no: int = Query(...), sog_no: int = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """입고 상세 1건 취소 (live_yn='N') + 재고 역반영"""
    try:
        username = _get_username(request)
        if not shop_id or shop_id == 'ALL':
            raise HTTPException(status_code=400, detail="매장을 선택하세요.")
        so_dt_obj = datetime.strptime(so_dt, "%Y-%m-%d").date()

        result = cancel_sorder_detail(conn, h_id, s_id, shop_id, so_dt_obj, so_no, sog_no, username)
        if result["code"] != 0:
            raise HTTPException(status_code=500, detail=result["message"])

        # 재고 역반영 (live_yn='N' 행은 0으로 집계되어 차감 처리됨)
        ret = apply_stock_sorder(conn, h_id, s_id, shop_id, so_dt_obj, username)
        if ret != 0:
            raise HTTPException(status_code=500, detail="재고 역반영 실패")

        return {"code": 0, "message": "취소 완료"}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"취소 오류: {e}") from e


@router.post("/delete")
def post_delete(
    request: Request,
    h_id: str = Query(...), s_id: str = Query(...),
    shop_id: str = Query(...), so_dt: str = Query(...),
    so_no: int = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """입고 삭제 + 재고 역반영"""
    try:
        username = _get_username(request)
        so_dt_obj = datetime.strptime(so_dt, "%Y-%m-%d").date()

        result = delete_sorder(conn, h_id, s_id, shop_id, so_dt_obj, so_no, username)
        if result["code"] != 0:
            raise HTTPException(status_code=500, detail=result["message"])

        # 재고 역반영 (삭제된 항목은 stk_vrf_yn 로직에서 처리됨)
        apply_stock_sorder(conn, h_id, s_id, shop_id, so_dt_obj, username)

        return {"code": 0, "message": "삭제 완료"}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
