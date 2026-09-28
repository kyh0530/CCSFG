"""
프린터상품 등록 - FastAPI 라우터
/api/printer-gd-cret 경로
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from master_data.printer_gd_cret_db import (
    fetch_printer_list, fetch_printer_gd_list,
    fetch_goods_for_printer, save_printer_gd, delete_printer_gd,
    fetch_shop_printer_preview, import_shop_printer,
)

router = APIRouter(prefix="/api/printer-gd-cret", tags=["프린터상품등록"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 프린터 드롭다운 목록 ──
@router.get("/printers")
def get_printers(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_printer_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"프린터 조회 오류: {e}") from e


# ── 프린터상품 목록 조회 ──
@router.get("/list")
def get_printer_gd_list(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    live_yn: str = Query("Y", description="사용 안 함 포함 여부 (Y=사용 안 함까지 전체, N=사용 중만)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_printer_gd_list(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"프린터상품 조회 오류: {e}") from e


# ── 상품 마스터 목록 (좌측 패널) ──
@router.get("/goods")
def get_goods(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_for_printer(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 조회 오류: {e}") from e


# ── 프린터상품 저장 ──
class SaveRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    pprt_id: str
    rows: List[dict]


@router.post("/save")
def post_save(
    request: Request,
    body: SaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return save_printer_gd(
            conn, body.h_id, body.s_id, body.shop_id,
            body.pprt_id, body.rows, username,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 프린터상품 삭제 ──
class DeleteRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    rows: List[dict]


@router.post("/delete")
def post_delete(
    request: Request,
    body: DeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return delete_printer_gd(conn, body.h_id, body.s_id, body.shop_id, body.rows)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e


# ══════════════════════════════════════════════════════════════════════
# 매장 프린터 가져오기 (매장이 올린 프린터 목록 -> 본사 pos_printer)
# ══════════════════════════════════════════════════════════════════════

@router.get("/shop-printer-preview")
def get_shop_printer_preview(
    request: Request,
    h_id:     str = Query(..., description="본사 ID"),
    s_id:     str = Query(..., description="브랜드 ID"),
    shop_id:  str = Query(..., description="매장 ID"),
    accdt_id: str = Query("",  description="인증 아이디 (후보가 여럿일 때 지정)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_shop_printer_preview(conn, h_id, s_id, shop_id, accdt_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 프린터 조회 오류: {e}") from e


class ShopPrinterImportBody(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    accdt_id: str
    pprt_ids: List[str]
    force: bool = False   # 매장코드가 다른 매장을 그래도 가져올 때


@router.post("/shop-printer-import")
def post_shop_printer_import(
    request: Request,
    body: ShopPrinterImportBody,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        return import_shop_printer(conn, body.h_id, body.s_id, body.shop_id,
                                   body.accdt_id, body.pprt_ids, username, body.force)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장 프린터 가져오기 오류: {e}") from e
