"""
customer_bsn_goods_rtv_router.py  –  구매 내역 분석 API
PB 원본: w_customer_bsn_goods_rtv / DB: customer_bsn_goods_rtv_db.py
고객 목록·구매 상품 합계는 공통 API (customer_pick_router.py /api/customer-pick). 권한 확인은 customer_rtv_common.
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from business.customer_bsn_goods_rtv_db import fetch_entries
from business.customer_rtv_common import check_customer, session_of, want_unmask

router = APIRouter(prefix="/api/customer-bsn-goods", tags=["구매 내역 분석"])


@router.get("/entries")
def get_entries(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
                cs_id: str = Query(...), unmask: str = Query("N"), conn: pyodbc.Connection = Depends(get_db)):
    session = session_of(request)
    do_unmask = want_unmask(session, unmask)
    check_customer(conn, session, h_id, cs_id)
    try:
        return fetch_entries(conn, h_id, s_id or "", shop_id or "ALL", cs_id, do_unmask)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
