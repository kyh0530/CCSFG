"""
customer_pnt_rtv_router.py  –  고객 포인트 현황 API
PB 원본: w_customer_pnt_rtv / DB: customer_pnt_rtv_db.py
고객 목록·구매 상품 합계는 공통 API (customer_pick_router.py /api/customer-pick). 권한 확인은 customer_rtv_common.
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from business.customer_pnt_rtv_db import fetch_entries
from business.customer_rtv_common import check_customer, session_of, want_unmask

router = APIRouter(prefix="/api/customer-pnt", tags=["고객 포인트 현황"])


@router.get("/entries")
def get_entries(request: Request, h_id: str = Query(...), cs_id: str = Query(...), unmask: str = Query("N"),
                conn: pyodbc.Connection = Depends(get_db)):
    session = session_of(request)
    do_unmask = want_unmask(session, unmask)
    check_customer(conn, session, h_id, cs_id)
    try:
        return fetch_entries(conn, h_id, cs_id, do_unmask)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
