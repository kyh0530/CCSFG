"""
bi_price_router.py  -  [CCSFG 2026-12-07] 가격 바꾼 효과 API / DB: bi_price_db.py / 화면: BiPriceEffect.jsx
  GET /api/bi/price-effect?h_id=&s_id=&shop_id=&fm_dt=&to_dt=   (가격을 바꾼 기간, 최대 366일) — 주인 계정만
"""

from datetime import date

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from bi_menu import require_owner
from bi_price_db import fetch_price_effect
from common_db import check_session_scope, get_db

router = APIRouter(prefix="/api/bi", tags=["비즈니스 인사이트"])


@router.get("/price-effect")
def get_price_effect(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt: str = Query(..., description="가격 바꾼 기간 시작 YYYY-MM-DD"),
    to_dt: str = Query(..., description="가격 바꾼 기간 끝 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = require_owner(request)
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    try:
        span = (date.fromisoformat(to_dt) - date.fromisoformat(fm_dt)).days
    except ValueError as e:
        raise HTTPException(status_code=400, detail="날짜를 다시 고르세요.") from e
    if span < 0 or span > 366:
        raise HTTPException(status_code=400, detail="기간은 1년 안으로 고르세요.")
    try:
        return fetch_price_effect(conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
