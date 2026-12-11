"""
bsn_ccl_term_analysis_router.py  –  취소/반품 분석 API 라우터

PB 원본: w_bsn_ccl_term_analysis (6개 탭)
- 조회 전용 화면
- DB 쿼리는 bsn_ccl_term_analysis_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db, require_session_scope
from business.bsn_ccl_term_analysis_db import (
    fetch_ccl_analysis,
    fetch_ccl_analysis_dtl,
    fetch_ccl_goods,
    fetch_ccl_by_date,
    fetch_ccl_prt,
    fetch_rtn_rtv,
    fetch_rtn_gd_rtv,
)

router = APIRouter(prefix="/api", tags=["bsn_ccl_term_analysis"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다.")
    return session.get("username", "")


# ─── Tab 1: 취소 분석 (마스터) ───
@router.get("/bsn-ccl-term-analysis")
def get_ccl_analysis(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    fm_dt: str = Query(..., description="시작일"),
    to_dt: str = Query(..., description="종료일"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """취소 분석 마스터 조회"""
    _get_username(request)
    try:
        return fetch_ccl_analysis(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"취소 분석 조회 오류: {e}") from e


# ─── Tab 1: 취소 분석 (상세) ───
@router.get("/bsn-ccl-term-analysis-dtl")
def get_ccl_analysis_dtl(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    shop_st: str = Query("", description="상품 조회 매장 기준"),
    bsn_dt: str = Query(..., description="영업일"),
    bsn_no: int = Query(..., description="영업 번호"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """취소 분석 상세 (특정 거래 상품 목록) 조회"""
    _get_username(request)
    try:
        return fetch_ccl_analysis_dtl(conn, h_id, s_id, shop_id, shop_st, bsn_dt, bsn_no)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"취소 상세 조회 오류: {e}") from e


# ─── Tab 2: 상품별 취소 ───
@router.get("/bsn-ccl-term-analysis-goods")
def get_ccl_goods(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    shop_st: str = Query("", description="상품 조회 매장 기준"),
    fm_dt: str = Query(..., description="시작일"),
    to_dt: str = Query(..., description="종료일"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """상품별 취소 조회"""
    _get_username(request)
    try:
        return fetch_ccl_goods(conn, h_id, s_id, shop_id, shop_st, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품별 취소 조회 오류: {e}") from e


# ─── Tab 3: 일자별 취소 ───
@router.get("/bsn-ccl-term-analysis-by-date")
def get_ccl_by_date(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    fm_dt: str = Query(..., description="시작일"),
    to_dt: str = Query(..., description="종료일"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """일자별 취소 집계 조회"""
    _get_username(request)
    try:
        return fetch_ccl_by_date(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"일자별 취소 조회 오류: {e}") from e


# ─── Tab 4: 취소 영수증 ───
@router.get("/bsn-ccl-term-prt")
def get_ccl_prt(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    shop_st: str = Query("", description="상품 조회 매장 기준"),
    fm_dt: str = Query(..., description="시작일"),
    to_dt: str = Query(..., description="종료일"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """취소 영수증 조회"""
    _get_username(request)
    try:
        return fetch_ccl_prt(conn, h_id, s_id, shop_id, shop_st, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"취소 영수증 조회 오류: {e}") from e


# ─── Tab 5: 반품별 내역 ───
@router.get("/bsn-rtn-rtv")
def get_rtn_rtv(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt: str = Query(..., description="시작일"),
    to_dt: str = Query(..., description="종료일"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """반품별 내역 조회"""
    require_session_scope(request, h_id, s_id, shop_id)
    try:
        return fetch_rtn_rtv(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"반품별 내역 조회 오류: {e}") from e


# ─── Tab 6: 상품별 반품 내역 ───
@router.get("/bsn-rtn-gd-rtv")
def get_rtn_gd_rtv(
    request: Request,
    h_id: str = Query(..., description="본사 ID"),
    s_id: str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt: str = Query(..., description="시작일"),
    to_dt: str = Query(..., description="종료일"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """상품별 반품 내역 조회"""
    require_session_scope(request, h_id, s_id, shop_id)
    try:
        return fetch_rtn_gd_rtv(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품별 반품 내역 조회 오류: {e}") from e
