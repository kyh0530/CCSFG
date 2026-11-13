"""
expense_entry_pb_router.py  –  입출금 내역 등록 (PB 그대로) API  [CCSFG 2026-11-09]
/api/expense-entry-pb — PB w_expense_entry_cret / DB: expense_entry_pb_db.py
(webCC 방식 /api/expense-entry-cret 는 모바일이 쓰므로 그대로 둠)
"""
import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from expense.expense_auth import get_session
from expense.expense_entry_pb_db import fetch_day, save

router = APIRouter(prefix="/api/expense-entry-pb", tags=["입출금 내역 등록"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


@router.get("/day")
def get_day(request: Request, h_id: str = Query(..., description="본사 ID"), s_id: str = Query(..., description="브랜드 ID"),
            shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"), bsn_dt: str = Query(..., description="발생일자"),
            dps_yn: str = Query("", description="'' 전체 / Y 입금 / N 출금"), conn: pyodbc.Connection = Depends(get_db)):
    check_session_scope(get_session(request), h_id, s_id, shop_id or "ALL")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if not _DT.fullmatch(bsn_dt):
        raise HTTPException(status_code=400, detail="날짜 형식 오류 (YYYY-MM-DD)")
    if dps_yn not in ("", "Y", "N"):
        raise HTTPException(status_code=400, detail="입금·출금 값 오류")
    try:
        return fetch_day(conn, h_id, s_id, shop_id or "ALL", bsn_dt, dps_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/save")
def post_save(request: Request, body: dict = Body(...), conn: pyodbc.Connection = Depends(get_db)):
    """{h_id, s_id, shop_id, bsn_dt, rows: [새 줄(_new, _src C/E) · 고친 줄(eps_no, shop_id)]}"""
    session = get_session(request)
    h_id, s_id, shop_id = str(body.get("h_id") or ""), str(body.get("s_id") or ""), str(body.get("shop_id") or "ALL")
    bsn_dt = str(body.get("bsn_dt") or "")
    rows = list(body.get("rows") or [])
    check_session_scope(session, h_id, s_id, shop_id)
    for r in rows:   # 고친 줄의 매장도 계정 범위 안이어야
        if not r.get("_new"):
            check_session_scope(session, h_id, s_id, str(r.get("shop_id") or ""))
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if not _DT.fullmatch(bsn_dt[:10]):
        raise HTTPException(status_code=400, detail="날짜 형식 오류 (YYYY-MM-DD)")
    try:
        return save(conn, h_id, s_id, shop_id, bsn_dt, rows, session.get("username", ""))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
