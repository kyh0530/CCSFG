"""
고객 분류 등록 - FastAPI 라우터
/api/customer-minor-cret 경로
PB w_customer_minor_cret 변환 / customer_minor 테이블 CRUD
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List

from common_db import get_db
from master_data.customer_minor_cret_db import (
    fetch_list, fetch_bs_options,
    save_customer_minor, delete_customer_minor,
)

router = APIRouter(prefix="/api/customer-minor-cret", tags=["고객분류등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 목록 조회 ──
@router.get("/list")
def get_list(
    request: Request,
    h_id:    str = Query(...,  description="본사 ID"),
    s_id:    str = Query(...,  description="브랜드 ID"),
    live_yn: str = Query("N",  description="전체조회 Y/N (N=사용중만)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    try:
        return fetch_list(conn, h_id, s_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ── 기본회원분류 드롭다운 ──
@router.get("/bs-options")
def get_bs_options(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_bs_options(conn, h_id, s_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분류 목록 조회 오류: {e}") from e


# ── 저장 ──
class SaveRequest(BaseModel):
    rows: List[dict]


@router.post("/save")
def save(
    request: Request,
    body: SaveRequest,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    try:
        return save_customer_minor(conn, h_id, s_id, body.rows, username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 삭제 ──
class DeleteRequest(BaseModel):
    csmr_id: str


@router.post("/delete")
def delete(
    request: Request,
    body: DeleteRequest,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    if not body.csmr_id:
        raise HTTPException(status_code=400, detail="삭제할 ID가 없습니다.")
    try:
        return delete_customer_minor(conn, h_id, s_id, body.csmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
