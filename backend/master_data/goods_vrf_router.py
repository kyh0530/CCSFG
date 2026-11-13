"""
매장별 등록상품 조회 - FastAPI 라우터
/api/goods-vrf 경로
PB w_goods_vrf 변환 (3탭: 상품현황, 소분류현황, 변경이력)
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from master_data.goods_vrf_db import (
    fetch_goods_vrf, fetch_goods_minor_vrf, fetch_goods_hist_vrf,
    fetch_goods_vrf_xtab, fetch_goods_minor_vrf_xtab, fetch_goods_hist_xtab,
)

router = APIRouter(prefix="/api/goods-vrf", tags=["매장별 등록상품 조회"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 탭1: 상품현황 조회 ──
@router.get("/goods")
def get_goods_vrf(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=본사만)"),
    live_yn: str = Query("A",   description="사용여부 (A=전체, Y=사용, N=미사용)"),
    gd_nm:   str = Query("",    description="상품명 검색어"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_vrf(conn, h_id, s_id, shop_id, live_yn, gd_nm)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품현황 조회 오류: {e}") from e


# ── 탭2: 소분류현황 조회 ──
@router.get("/minor")
def get_goods_minor_vrf(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=본사만)"),
    live_yn: str = Query("A",   description="사용여부 (A=전체, Y=사용, N=미사용)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_minor_vrf(conn, h_id, s_id, shop_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류현황 조회 오류: {e}") from e


# ── 탭1 크로스탭: 상품현황 (전매장 비교) ──
@router.get("/goods-xtab")
def get_goods_vrf_xtab(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    live_yn: str = Query("A", description="사용여부 (A=전체, Y=사용, N=미사용)"),
    gd_nm:   str = Query("",  description="상품명 검색어"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_vrf_xtab(conn, h_id, s_id, live_yn, gd_nm)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품현황 크로스탭 조회 오류: {e}") from e


# ── 탭2 크로스탭: 소분류현황 (전매장 비교) ──
@router.get("/minor-xtab")
def get_goods_minor_vrf_xtab(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    live_yn: str = Query("A", description="사용여부 (A=전체, Y=사용, N=미사용)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_minor_vrf_xtab(conn, h_id, s_id, live_yn)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류현황 크로스탭 조회 오류: {e}") from e


# ── 탭3: 변경이력 조회 ──
@router.get("/hist")
def get_goods_hist_vrf(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    live_yn: str = Query("A",   description="사용여부 (A=전체, Y=사용, N=미사용)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    gd_nm:   str = Query("",    description="상품명 검색어"),
    conn: pyodbc.Connection = Depends(get_db),
):
    _get_username(request)
    try:
        return fetch_goods_hist_vrf(conn, h_id, s_id, shop_id, live_yn, fm_dt, to_dt, gd_nm)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"변경이력 조회 오류: {e}") from e


@router.get("/hist-xtab")
def get_goods_hist_xtab(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    live_yn: str = Query("A",   description="사용여부 (A=전체, Y=사용, N=중지)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    gd_nm:   str = Query("",    description="상품명 검색어"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """[CCSFG 2026-11-13] 상품 히스토리 조회 '전체 비교형'(PB 기본) — d_vrf_goods_hist_rtv 교차표"""
    _get_username(request)
    try:
        return fetch_goods_hist_xtab(conn, h_id, s_id, shop_id, live_yn, fm_dt, to_dt, gd_nm)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"변경이력 조회 오류: {e}") from e
