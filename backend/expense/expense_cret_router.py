"""
입출금 계정 등록 · 입출금 분류 등록 - FastAPI 라우터   /api/expense-cret
PB 원본: w_expense_cret · w_expense_minor_cret / DB: expense_cret_db.py / 화면: ExpenseCret.jsx · ExpenseMinorCret.jsx
kind: eps = 계정(EXPENSE) / minor = 분류(EXPENSE_MINOR)
"""
from typing import List, Literal

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from common_db import get_db
from expense.expense_auth import get_session, check_scope
from expense.expense_cret_db import delete_row, fetch_accounts, fetch_minor_options, fetch_minors, save_rows

router = APIRouter(prefix="/api/expense-cret", tags=["입출금 계정·분류 등록"])


@router.get("/list")
def get_list(
    request: Request,
    kind:     Literal["eps", "minor"] = Query(..., description="eps 계정 / minor 분류"),
    h_id:     str = Query(...,   description="본사 ID"),
    s_id:     str = Query(...,   description="브랜드 ID"),
    shop_id:  str = Query("ALL", description="매장 ID (ALL=브랜드 공통)"),
    live_yn:  str = Query("Y",   description="Y 전체 / N 사용중만"),
    epsmr_id: str = Query("",    description="분류 (계정 조회)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    check_scope(get_session(request), h_id, s_id, shop_id)
    try:
        shop = shop_id or "ALL"
        if kind == "minor":
            return {"rows": fetch_minors(conn, h_id, s_id, shop, live_yn)}
        return {"rows": fetch_accounts(conn, h_id, s_id, shop, live_yn, epsmr_id),
                "minors": fetch_minor_options(conn, h_id, s_id, shop)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


class SaveRequest(BaseModel):
    kind: Literal["eps", "minor"]
    h_id: str
    s_id: str
    shop_id: str = "ALL"
    rows: List[dict] = []


@router.post("/save")
def save(request: Request, body: SaveRequest, conn: pyodbc.Connection = Depends(get_db)):
    session = get_session(request)
    check_scope(session, body.h_id, body.s_id, body.shop_id)
    if not body.rows:
        raise HTTPException(status_code=400, detail="저장할 데이터가 없습니다.")
    try:
        return save_rows(conn, body.kind, body.h_id, body.s_id, body.shop_id or "ALL", body.rows, session.get("username", ""))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e


class DeleteRequest(BaseModel):
    kind: Literal["eps", "minor"]
    h_id: str
    s_id: str
    shop_id: str = "ALL"
    id: str


@router.post("/delete")
def delete(request: Request, body: DeleteRequest, conn: pyodbc.Connection = Depends(get_db)):
    session = get_session(request)
    check_scope(session, body.h_id, body.s_id, body.shop_id)
    if not body.id:
        raise HTTPException(status_code=400, detail="삭제할 ID 가 없습니다.")
    try:
        return delete_row(conn, body.kind, body.h_id, body.s_id, body.shop_id or "ALL", body.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"삭제 오류: {e}") from e
