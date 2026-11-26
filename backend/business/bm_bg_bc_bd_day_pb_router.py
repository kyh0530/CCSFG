"""
bm_bg_bc_bd_day_pb_router.py  -  일 매출 통합 현황 API (PB 양식)  [CCSFG 2026-11-26]
PB 원본: w_bm_bg_bc_bd_day / DB: bm_bg_bc_bd_day_pb_db.py
  GET /api/bm-bg-bc-bd-day-pb/list : 매장 전체 가능 · 기간 (주문 상세는 /api/bsn-mst-day/detail)
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import check_session_scope, get_db
from business import bm_bg_bc_bd_day_pb_db as db

router = APIRouter(prefix="/api/bm-bg-bc-bd-day-pb", tags=["일 매출 통합 현황"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


@router.get("/list")
def get_list(request: Request, h_id: str = Query(...), s_id: str = Query(...), shop_id: str = Query("ALL"),
             fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    if not (_DT.fullmatch(fm_dt or "") and _DT.fullmatch(to_dt or "")):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    check_session_scope(session, h_id, s_id, shop_id or "ALL")
    try:
        return db.fetch_list(conn, session, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
