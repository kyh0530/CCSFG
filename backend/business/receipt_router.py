"""
business/receipt_router.py  –  영수증 API
- GET /api/business/receipt
  파라미터: h_id, s_id, shop_id, bsn_dt, bsn_no
  반환: 매장정보 + 매출마스터 + 상품목록 + 결제수단 + 할인내역 + 고객정보
  (PB: f_make_receipt.srf 로직 기반)
"""

import pyodbc
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from common_db import get_db
from business.receipt_db import fetch_receipt

router = APIRouter(prefix="/api/business", tags=["영수증"])


@router.get("/receipt")
def get_receipt(
    h_id:    str  = Query(..., description="본사 ID"),
    s_id:    str  = Query(..., description="브랜드 ID"),
    shop_id: str  = Query(..., description="매장 ID"),
    bsn_dt:  date = Query(..., description="영업일 (YYYY-MM-DD)"),
    bsn_no:  int  = Query(..., description="판매번호"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """영수증 데이터 조회 (f_make_receipt 로직 기반)"""
    try:
        return fetch_receipt(conn=conn, h_id=h_id, s_id=s_id, shop_id=shop_id,
                             bsn_dt=bsn_dt, bsn_no=bsn_no)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"영수증 조회 오류: {e}") from e
