"""
customer_tick_rtv_router.py  –  고객 선/미수 현황 API
PB 원본: w_customer_tick_rtv / DB: customer_tick_rtv_db.py
고객 목록·구매 상품 합계는 공통 API (customer_pick_router.py /api/customer-pick). 권한 확인은 customer_rtv_common.
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from business.customer_rtv_common import check_customer, session_of, want_unmask
from business.customer_tick_rtv_db import fetch_entries

router = APIRouter(prefix="/api/customer-tick", tags=["고객 선/미수 현황"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


@router.get("/entries")
def get_entries(request: Request, h_id: str = Query(...), shop_id: str = Query("ALL"), cs_id: str = Query(...),
                fm_dt: str = Query(...), to_dt: str = Query(...), unmask: str = Query("N"),
                conn: pyodbc.Connection = Depends(get_db)):
    session = session_of(request)
    do_unmask = want_unmask(session, unmask)
    check_customer(conn, session, h_id, cs_id)
    if not (_DT.fullmatch(fm_dt) and _DT.fullmatch(to_dt)):
        raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")
    try:
        return fetch_entries(conn, h_id, shop_id or "ALL", cs_id, fm_dt, to_dt, do_unmask)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
