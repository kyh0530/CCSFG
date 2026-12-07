"""
bi_goal_router.py  -  [CCSFG 2026-12-07] 이달 목표 달성 예상 API / DB: bi_goal_db.py / 화면: BiGoalForecast.jsx
  GET /api/bi/goal?h_id=&s_id=&shop_id=&ym=YYYY-MM   — 주인 계정만(bi_menu.require_owner), 브랜드 필수
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from bi_goal_db import fetch_goal
from bi_menu import require_owner
from common_db import check_session_scope, get_db

router = APIRouter(prefix="/api/bi", tags=["비즈니스 인사이트"])


@router.get("/goal")
def get_goal(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    ym: str = Query(..., description="연월 YYYY-MM"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = require_owner(request)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", ym or ""):
        raise HTTPException(status_code=400, detail="연월은 2026-12 처럼 고르세요.")
    try:
        return fetch_goal(conn, h_id, s_id, shop_id or "ALL", ym)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
