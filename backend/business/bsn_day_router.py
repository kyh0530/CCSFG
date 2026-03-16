"""
business/bsn_day_router.py  –  일매출 관련 API 라우터
- GET /api/business/day-bsn      : 일 매출현황      (m_day_bsn_rtv)
- GET /api/business/dtl-goods    : 일 매출상세 상품  (m_bsn_dtl_day Tab1)
- GET /api/business/dtl-discount : 일 매출상세 할인  (m_bsn_dtl_day Tab2)
- GET /api/business/dtl-charge   : 일 매출상세 결제  (m_bsn_dtl_day Tab3)
"""

import pyodbc
from datetime import date
from fastapi import APIRouter, Depends, HTTPException, Query
from common_db import get_db
from business.bsn_day_db import (
    fetch_day_bsn,
    fetch_dtl_goods,
    fetch_dtl_discount,
    fetch_dtl_charge,
    fetch_bsn_detail,
)

router = APIRouter(prefix="/api/business", tags=["일매출"])


@router.get("/day-bsn")
def get_day_bsn(
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL 가능)"),
    bsn_dt:  str = Query(..., description="매출일자 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """일 매출현황 조회"""
    try:
        return fetch_day_bsn(conn=conn, h_id=h_id, s_id=s_id, shop_id=shop_id, bsn_dt=bsn_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"일 매출현황 조회 오류: {e}") from e


@router.get("/dtl-goods")
def get_dtl_goods(
    h_id:    str  = Query(..., description="본사 ID"),
    s_id:    str  = Query(..., description="브랜드 ID"),
    shop_id: str  = Query(..., description="매장 ID (ALL 가능)"),
    shop_st: str  = Query("",  description="매장 상태"),
    fm_dt:   date = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt:   date = Query(..., description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """일 매출상세 – 상품 조회"""
    try:
        return fetch_dtl_goods(
            conn=conn, h_id=h_id, s_id=s_id, shop_id=shop_id,
            fm_dt=fm_dt, to_dt=to_dt, shop_st=shop_st,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 상세 조회 오류: {e}") from e


@router.get("/dtl-discount")
def get_dtl_discount(
    h_id:    str  = Query(..., description="본사 ID"),
    s_id:    str  = Query(..., description="브랜드 ID"),
    shop_id: str  = Query(..., description="매장 ID (단일 매장만)"),
    fm_dt:   date = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt:   date = Query(..., description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """일 매출상세 – 할인 조회 (단일 매장 필수)"""
    if not shop_id or shop_id == "ALL":
        raise HTTPException(status_code=400, detail="할인 상세는 단일 매장을 선택하세요.")
    try:
        return fetch_dtl_discount(
            conn=conn, h_id=h_id, s_id=s_id, shop_id=shop_id,
            fm_dt=fm_dt, to_dt=to_dt,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"할인 상세 조회 오류: {e}") from e


@router.get("/dtl-charge")
def get_dtl_charge(
    h_id:    str  = Query(..., description="본사 ID"),
    s_id:    str  = Query(..., description="브랜드 ID"),
    shop_id: str  = Query(..., description="매장 ID (ALL 가능)"),
    fm_dt:   date = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt:   date = Query(..., description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """일 매출상세 – 결제 조회"""
    try:
        return fetch_dtl_charge(
            conn=conn, h_id=h_id, s_id=s_id, shop_id=shop_id,
            fm_dt=fm_dt, to_dt=to_dt,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"결제 상세 조회 오류: {e}") from e


@router.get("/bsn-detail")
def get_bsn_detail(
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    bsn_dt:  str = Query(..., description="매출일자 (YYYY-MM-DD)"),
    bsn_no:  str = Query(..., description="매출번호"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """단건 매출 상세 조회 (상품 + 할인 + 결제) – 모바일용"""
    try:
        return fetch_bsn_detail(
            conn=conn, h_id=h_id, s_id=s_id,
            shop_id=shop_id, bsn_dt=bsn_dt, bsn_no=bsn_no,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매출 상세 조회 오류: {e}") from e
