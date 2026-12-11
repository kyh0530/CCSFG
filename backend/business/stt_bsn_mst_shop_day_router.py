"""
stt_bsn_mst_shop_day_router.py  –  매장별 일자분석 API
PB 원본: w_stt_bsn_mst_shop_day / DB: stt_bsn_mst_shop_day_db.py
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db, require_session_scope
from business.stt_bsn_mst_shop_day_db import fetch_shop_day

router = APIRouter(prefix="/api/stt-bsn-mst-shop-day", tags=["매장별 일자분석"])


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
    ym:      str = Query(...,   description="조회월 YYYY-MM"),
    conn: pyodbc.Connection = Depends(get_db),
):
    require_session_scope(request, h_id, s_id, shop_id)
    if not re.fullmatch(r"\d{4}-\d{2}", ym):
        raise HTTPException(status_code=400, detail="조회월 형식 오류 (YYYY-MM)")
    try:
        return fetch_shop_day(conn, h_id, s_id, shop_id, ym)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
