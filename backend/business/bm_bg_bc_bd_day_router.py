"""
business/bm_bg_bc_bd_day_router.py  –  일 매출 통합 현황 API
- GET /api/business/bm-bg-bc-bd-day
"""

import pyodbc
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from common_db import get_db
from business.bm_bg_bc_bd_day_db import fetch_bm_bg_bc_bd_day

router = APIRouter(prefix="/api/business", tags=["일매출통합"])


@router.get("/bm-bg-bc-bd-day")
def get_bm_bg_bc_bd_day(
    h_id:    str  = Query(..., description="본사 ID"),
    s_id:    str  = Query(..., description="브랜드 ID"),
    shop_id: str  = Query("ALL", description="매장 ID (ALL 가능)"),
    fm_dt:   date = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt:   date = Query(..., description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """일 매출 통합 현황 조회"""
    try:
        return fetch_bm_bg_bc_bd_day(
            conn=conn, h_id=h_id, s_id=s_id, shop_id=shop_id,
            fm_dt=fm_dt, to_dt=to_dt,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"일 매출 통합 현황 조회 오류: {e}") from e
