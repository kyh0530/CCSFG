"""
bsn_mst_custom_bill_rtv_router.py  –  육류빌/식사빌 현황 API
PB 원본: w_bsn_mst_custom_bill_rtv / DB: bsn_mst_custom_bill_rtv_db.py
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db, require_session_scope
from business.bsn_mst_custom_bill_rtv_db import fetch_list

router = APIRouter(prefix="/api/bsn-custom-bill", tags=["육류빌/식사빌 현황"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _get_session(request: Request) -> dict:
    """세션 전체 (슈퍼바이저 담당 매장 제한에 ccu_st·username 필요)"""
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session


@router.get("/list")
def get_list(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
             fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    session = require_session_scope(request, h_id, s_id, shop_id)
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")     # PB f_msg(403)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    try:
        return fetch_list(conn, session, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
