"""
rt_sales_mix_router.py  –  실시간 판매 분석 API
- 조회 전용. 매장 1개 이상(콤마 구분 멀티선택, ALL 불가) + 단일 영업일 필수
- DB 함수는 rt_sales_mix_db.py
"""

import pyodbc
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from business.rt_sales_mix_db import (
    fetch_goods_mix, fetch_payment_mix, fetch_hourly_compare,
    fetch_table_enabled_shops, fetch_table_status,
)

router = APIRouter(prefix="/api/rt-sales-mix", tags=["rt-sales-mix"])


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


def _check(shop_id: str, bsn_dt: str):
    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    try:
        datetime.strptime(bsn_dt, '%Y-%m-%d')
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail="영업일 형식 오류 (YYYY-MM-DD)")


@router.get("/goods")
def get_goods_mix(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (1개 이상, 콤마 구분 'S001,S002'. ALL 불가)"),
    bsn_dt:  str = Query(..., description="영업일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """실시간 상품 세일즈믹스 (영수증 상품 원장 기준)"""
    _get_username(request)
    _check(shop_id, bsn_dt)
    try:
        return fetch_goods_mix(conn, h_id, s_id, shop_id, bsn_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 판매 조회 오류: {e}") from e


@router.get("/payment")
def get_payment_mix(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (1개 이상, 콤마 구분 'S001,S002'. ALL 불가)"),
    bsn_dt:  str = Query(..., description="영업일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """실시간 결제수단 믹스 (결제 원장 기준)"""
    _get_username(request)
    _check(shop_id, bsn_dt)
    try:
        return fetch_payment_mix(conn, h_id, s_id, shop_id, bsn_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"결제수단 조회 오류: {e}") from e


@router.get("/hourly")
def get_hourly_compare(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (1개 이상, 콤마 구분 'S001,S002'. ALL 불가)"),
    bsn_dt:  str = Query(..., description="영업일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """시간대별 실매출 — 선택일 vs 전일 (오늘이면 전일 동시간대 누적 포함)"""
    _get_username(request)
    _check(shop_id, bsn_dt)
    try:
        return fetch_hourly_compare(conn, h_id, s_id, shop_id, bsn_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시간대 조회 오류: {e}") from e


# ──────────────────────────────────────────────
# 탭4: 테이블 현황 (실시간 좌석 점유)
# ──────────────────────────────────────────────
# STABLE 은 매장 POS 가 5분마다 덮어쓰는 현재 상태다. 영업일과 무관하므로
# 매출 3개 탭과 달리 _check(bsn_dt) 를 쓰지 않는다.

@router.get("/table-shops")
def get_table_shops(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (1개 이상, 콤마 구분 'S001,S002'. ALL 불가)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """선택 매장 중 실시간 테이블 현황을 켠 곳 — [테이블] 탭 노출 판단용"""
    _get_username(request)
    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    try:
        return fetch_table_enabled_shops(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"테이블 현황 매장 조회 오류: {e}") from e


@router.get("/tables")
def get_table_status(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (1곳만 — 배치도는 매장별로 그린다)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매장 1곳의 테이블 현재 점유 현황 (영업일 무관)"""
    _get_username(request)
    if not shop_id or shop_id == 'ALL' or ',' in shop_id:
        raise HTTPException(status_code=400, detail="테이블 현황은 매장 1곳만 조회할 수 있습니다.")
    try:
        return fetch_table_status(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"테이블 현황 조회 오류: {e}") from e
