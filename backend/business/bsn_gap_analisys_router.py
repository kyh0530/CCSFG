"""
bsn_gap_analisys_router.py  –  마감&실시간 차이 분석 API
PB 원본: w_bsn_gap_analisys / DB: bsn_gap_analisys_db.py
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db, require_session_scope
from business.bsn_gap_analisys_db import fetch_gap

router = APIRouter(prefix="/api/bsn-gap-analisys", tags=["마감&실시간 차이 분석"])


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/list")
def get_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID (빈값=본사 전체 브랜드)"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    require_session_scope(request, h_id, s_id, shop_id)
    try:
        return fetch_gap(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
