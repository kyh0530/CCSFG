"""
경상비 계정 등록 - FastAPI 라우터
/api/expense-cret  (EXPENSE_MINOR 분류 / EXPENSE 계정)
"""
from typing import List

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from common_db import get_db
from expense.expense_auth import get_session, check_scope
from expense.expense_cret_db import (
    fetch_scope_list, fetch_master, save_master, delete_minor, delete_eps,
)

router = APIRouter(prefix="/api/expense-cret", tags=["경상비계정등록"])


def _get_username(request: Request) -> str:
    return get_session(request).get("username", "")


# ── 조회 (현재 범위 분류·계정) ──
@router.get("/list")
def get_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=브랜드 공통)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    check_scope(get_session(request), h_id, s_id, shop_id)
    try:
        return fetch_scope_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ── 기본마스터 (불러오기용) ──
@router.get("/master")
def get_master(
    request: Request,
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_master(conn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"기본마스터 조회 오류: {e}") from e


# ── 저장 (분류·계정 한 번에) ──
class SaveRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str = "ALL"
    minor_rows: List[dict] = []
    eps_rows: List[dict] = []


@router.post("/save")
def save(
    request: Request,
    body: SaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    check_scope(session, body.h_id, body.s_id, body.shop_id)
    if not body.minor_rows and not body.eps_rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    try:
        return save_master(conn, body.h_id, body.s_id, body.shop_id or "ALL",
                           body.minor_rows, body.eps_rows, session.get("username", ""))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 삭제 (분류 또는 계정 1건) ──
class DeleteRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str = "ALL"
    kind: str                       # 'minor' | 'eps'
    id: str


@router.post("/delete")
def delete(
    request: Request,
    body: DeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    check_scope(session, body.h_id, body.s_id, body.shop_id)
    if not body.id:
        raise HTTPException(status_code=400, detail="삭제할 코드가 없습니다.")
    try:
        if body.kind == "minor":
            return delete_minor(conn, body.h_id, body.s_id, body.shop_id or "ALL", body.id)
        if body.kind == "eps":
            return delete_eps(conn, body.h_id, body.s_id, body.shop_id or "ALL", body.id,
                              session.get("username", ""))
        raise HTTPException(status_code=400, detail="삭제 구분(kind)이 올바르지 않습니다.")
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
