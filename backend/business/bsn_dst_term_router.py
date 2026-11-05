"""
bsn_dst_term_router.py  –  할인 분석 API 라우터
- PB: w_bsn_dst_term (할인 내역 분석)
- 탭1: 할인 분석 (매장별 / 전체합산)
- 탭2: 일간 할인 분석
- [CCSFG] 분류별 할인 분석 (PB tabpage_3 d_bsn_dst_term_dstmr) — /tab-dstmr
- 탭3: 직원할인
- 탭4: 할인 상품 분석
- 탭5: 할인 주문 분석
- 팝업: 할인 세부 내역
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from business.bsn_dst_term_db import (
    fetch_dst_term_shop,
    fetch_dst_term_total,
    fetch_dst_term_day,
    fetch_dst_term_dstmr,
    fetch_dst_term_employee,
    fetch_dst_goods_term,
    fetch_dst_bm_rtv,
    fetch_dst_term_detail,
)

router = APIRouter(prefix="/api/bsn-dst-term", tags=["할인분석"])


def _get_session(request: Request) -> dict:
    """세션에서 로그인 정보 추출"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다.")
    return session


# ─── 탭1-A: 할인 분석 (매장별) ───
@router.get("/tab1-shop")
def get_dst_term_shop(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    shop_id: str = Query("ALL"),
    sbd_st: str = Query("A"),
    fm_dt: str = Query(...),
    to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """PB: d_bsn_dst_term_shop — 매장별 할인 분석"""
    _get_session(request)
    try:
        return fetch_dst_term_shop(conn, h_id, s_id, shop_id, sbd_st, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장별 할인 분석 조회 오류: {e}") from e


# ─── 탭1-B: 할인 분석 (전체합산) ───
@router.get("/tab1-total")
def get_dst_term_total(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    shop_id: str = Query("ALL"),
    sbd_st: str = Query("A"),
    fm_dt: str = Query(...),
    to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """PB: d_bsn_dst_term — 전체합산 할인 분석"""
    _get_session(request)
    try:
        return fetch_dst_term_total(conn, h_id, s_id, shop_id, sbd_st, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"전체합산 할인 분석 조회 오류: {e}") from e


# ─── 탭2: 일간 할인 분석 ───
@router.get("/tab2-day")
def get_dst_term_day(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    shop_id: str = Query("ALL"),
    sbd_st: str = Query("A"),
    fm_dt: str = Query(...),
    to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """PB: d_bsn_dst_term_day — 일간 할인 분석"""
    _get_session(request)
    try:
        return fetch_dst_term_day(conn, h_id, s_id, shop_id, sbd_st, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"일간 할인 분석 조회 오류: {e}") from e


@router.get("/tab-dstmr")
def get_dst_term_dstmr(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    shop_id: str = Query("ALL"),
    sbd_st: str = Query("A"),
    fm_dt: str = Query(...),
    to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """[CCSFG] PB: d_bsn_dst_term_dstmr — 분류별 할인 분석"""
    _get_session(request)
    try:
        return fetch_dst_term_dstmr(conn, h_id, s_id, shop_id, sbd_st, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분류별 할인 분석 조회 오류: {e}") from e


# ─── 탭3: 직원할인 ───
@router.get("/tab3-emp")
def get_dst_term_employee(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    shop_id: str = Query("ALL"),
    fm_dt: str = Query(...),
    to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """PB: d_bsn_dst_term_day_emp — 직원할인 내역"""
    _get_session(request)
    try:
        return fetch_dst_term_employee(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"직원할인 조회 오류: {e}") from e


# ─── 탭4: 할인 상품 분석 ───
@router.get("/tab4-goods")
def get_dst_goods_term(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    shop_id: str = Query("ALL"),
    fm_dt: str = Query(...),
    to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """PB: d_bsn_dst_goods_term — 할인 상품 분석"""
    _get_session(request)
    try:
        return fetch_dst_goods_term(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"할인 상품 분석 조회 오류: {e}") from e


# ─── 탭5: 할인 주문 분석 ───
@router.get("/tab5-order")
def get_dst_bm_rtv(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    shop_id: str = Query("ALL"),
    fm_dt: str = Query(...),
    to_dt: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """PB: d_dst_bm_rtv — 할인 주문 분석"""
    _get_session(request)
    try:
        return fetch_dst_bm_rtv(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"할인 주문 분석 조회 오류: {e}") from e


# ─── 팝업: 할인 세부 내역 ───
@router.get("/popup-detail")
def get_dst_term_detail(
    request: Request,
    h_id: str = Query(...),
    s_id: str = Query(...),
    shop_id: str = Query(...),
    fm_dt: str = Query(...),
    to_dt: str = Query(...),
    dst_id: str = Query(...),
    conn: pyodbc.Connection = Depends(get_db),
):
    """PB: d_dst_term_pop — 매장+할인ID별 상품 세부 내역"""
    _get_session(request)
    try:
        return fetch_dst_term_detail(conn, h_id, s_id, shop_id, fm_dt, to_dt, dst_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"할인 세부 내역 조회 오류: {e}") from e
