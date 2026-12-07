"""
bi_staff_router.py  -  [CCSFG 2026-12-07] 시간대 인력 점검 API / DB: bi_staff_db.py / 화면: BiStaffHour.jsx
  GET /api/bi/staff-hour?h_id=&s_id=&shop_id=&fm_dt=&to_dt=   (매장 필수, 최대 62일) — 주인 계정만
"""

from datetime import date

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from bi_menu import require_owner
from bi_staff_db import fetch_staff_hour
from common_db import check_session_scope, get_db

router = APIRouter(prefix="/api/bi", tags=["비즈니스 인사이트"])


@router.get("/staff-hour")
def get_staff_hour(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (한 매장)"),
    fm_dt: str = Query(..., description="시작 YYYY-MM-DD"),
    to_dt: str = Query(..., description="끝 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    session = require_owner(request)
    check_session_scope(session, h_id, s_id, shop_id)
    if not s_id or not shop_id or shop_id == "ALL":
        raise HTTPException(status_code=400, detail="매장을 하나 고르세요.")
    try:
        span = (date.fromisoformat(to_dt) - date.fromisoformat(fm_dt)).days
    except ValueError as e:
        raise HTTPException(status_code=400, detail="날짜를 다시 고르세요.") from e
    if span < 0 or span > 62:
        raise HTTPException(status_code=400, detail="기간은 두 달(62일) 안으로 고르세요.")
    try:
        return fetch_staff_hour(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
