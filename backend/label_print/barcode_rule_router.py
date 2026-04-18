"""
상품 바코드 자동생성 규칙 – FastAPI 라우터.
경로: /api/barcode-rule/*
기반 테이블: ID_ENV (IDE_NO = 1)
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import Optional

from common_db import get_db
from label_print.barcode_rule_db import (
    fetch_rule, save_rule, generate_barcode,
    DEFAULT_START_VALUE, DEFAULT_BARCODE_LENGTH, DEFAULT_RANDOM_LENGTH,
)

router = APIRouter(prefix="/api/barcode-rule", tags=["바코드규칙"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


class BarcodeRulePayload(BaseModel):
    h_id: str
    s_id: str
    b_id: Optional[str] = ""
    shop_id: str
    start_value:    int = DEFAULT_START_VALUE
    barcode_length: int = DEFAULT_BARCODE_LENGTH
    random_length:  int = DEFAULT_RANDOM_LENGTH
    year_format:    str = ""          # '' | 'YYYYMMDD' | 'YYMMDD' | 'YMMDD' | 'YDDMM' | ...
    memo: Optional[str] = None


@router.get("/get")
def get_rule(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (ALL=본사/브랜드 공통)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """규칙 1건 조회. 없으면 null 반환."""
    _get_username(request)
    try:
        return fetch_rule(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"규칙 조회 오류: {e}") from e


@router.get("/generate")
def get_generate_barcode(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (ALL=본사/브랜드 공통)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """규칙에 따라 자동 바코드 1건을 생성해 반환. 상품 등록 화면에서 호출."""
    _get_username(request)
    try:
        return generate_barcode(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"바코드 생성 오류: {e}") from e


@router.post("/save")
def post_save_rule(
    request: Request,
    payload: BarcodeRulePayload,
    conn: pyodbc.Connection = Depends(get_db),
):
    """규칙 UPSERT 후 저장된 최종 값 반환."""
    user = _get_username(request)
    try:
        return save_rule(
            conn,
            payload.h_id, payload.s_id, payload.b_id or "", payload.shop_id,
            payload.start_value, payload.barcode_length, payload.random_length,
            payload.year_format,
            payload.memo,
            user,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"규칙 저장 오류: {e}") from e
