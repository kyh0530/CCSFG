"""선불카드 충전유형 등록 - FastAPI 라우터 (w_prepaid_card_rate_cret)"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from typing import List
import pyodbc

from common_db import get_db
from master_data.prepaid_card_rate_cret_db import (
    fetch_list,
    save_rows,
    delete_row,
)

router = APIRouter(prefix="/api/prepaid-card-rate-cret", tags=["선불카드 충전유형 등록"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 목록 조회 ────────────────────────────────────────────────

@router.get("/list")
def get_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    live_yn: str = Query("A",   description="A=전체, Y=사용, N=미사용"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_list(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"선불카드 충전유형 조회 오류: {e}") from e


# ── 저장 ─────────────────────────────────────────────────────

class SaveRequest(BaseModel):
    rows:    List[dict]
    h_id:    str
    s_id:    str
    shop_id: str


@router.post("/save")
def post_save(
    request: Request,
    body: SaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    username = _get_username(request)
    try:
        saved = save_rows(conn, body.rows, username, body.h_id, body.s_id, body.shop_id)
        return {"saved": saved}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"선불카드 충전유형 저장 오류: {e}") from e


# ── 삭제 ─────────────────────────────────────────────────────

class DeleteRequest(BaseModel):
    h_id:    str
    s_id:    str
    shop_id: str
    ppcr_no: int


@router.post("/delete")
def post_delete(
    request: Request,
    body: DeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        deleted = delete_row(conn, body.h_id, body.s_id, body.shop_id, body.ppcr_no)
        return {"deleted": deleted}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"선불카드 충전유형 삭제 오류: {e}") from e
