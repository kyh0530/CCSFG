"""
경상비 내역 등록 - FastAPI 라우터 (PC·모바일 공용)
/api/expense-entry-cret  (EXPENSE_ENTRY)
"""
from typing import List

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from common_db import get_db
from expense.expense_auth import get_session, check_scope
from expense.expense_cret_db import fetch_eps_options
from expense.expense_entry_cret_db import fetch_entry_list, save_entries, delete_entries

router = APIRouter(prefix="/api/expense-entry-cret", tags=["경상비내역등록"])


# ── 입력용 계정 목록 (매장 전용 1건이라도 있으면 매장 것, 없으면 브랜드 공통) ──
@router.get("/eps-options")
def get_eps_options(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    check_scope(get_session(request), h_id, s_id, shop_id)
    try:
        return fetch_eps_options(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"계정 조회 오류: {e}") from e


# ── 내역 조회 ──
@router.get("/list")
def get_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체 매장)"),
    b_id:    str = Query("",    description="지사 ID (매장 ALL 일 때만 적용)"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    check_scope(get_session(request), h_id, s_id, shop_id)
    try:
        return fetch_entry_list(conn, h_id, s_id, shop_id, b_id, fm_dt, to_dt)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


# ── 저장 ──
class SaveRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    source: str = "WEBCC"       # WEBCC(PC) | MOBILE
    rows: List[dict]


@router.post("/save")
def save(
    request: Request,
    body: SaveRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    session = get_session(request)
    check_scope(session, body.h_id, body.s_id, body.shop_id)
    try:
        return save_entries(conn, body.h_id, body.s_id, body.shop_id, body.rows,
                            body.source, session.get("username", ""))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


# ── 삭제 ──
class DeleteRequest(BaseModel):
    h_id: str
    s_id: str
    shop_id: str
    keys: List[dict]            # [{bsn_dt, eps_no}]


@router.post("/delete")
def delete(
    request: Request,
    body: DeleteRequest,
    conn: pyodbc.Connection = Depends(get_db),
):
    check_scope(get_session(request), body.h_id, body.s_id, body.shop_id)
    try:
        return delete_entries(conn, body.h_id, body.s_id, body.shop_id, body.keys)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
