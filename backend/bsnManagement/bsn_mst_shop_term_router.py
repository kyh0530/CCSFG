"""
bsn_mst_shop_term_router.py  –  본사 기간매출 조회 API 라우터
- 조회 전용 화면 (4개 탭)
- DB 쿼리는 bsn_mst_shop_term_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db, require_session_scope
from bsnManagement.bsn_mst_shop_term_db import (
    fetch_shop_tm,
    fetch_shop_term,
    fetch_brand_term,
    fetch_shop_daily,
    fetch_daily_sum,
)

router = APIRouter(prefix="/api/bsn-mst-shop-term", tags=["bsn-mst-shop-term"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 탭1: 매장별 매출(기간) ──────────────────────
@router.get("/shop-term")
def get_shop_term(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매장별 기간매출 조회"""
    require_session_scope(request, h_id, s_id, shop_id)
    try:
        return fetch_shop_term(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장별 기간매출 조회 오류: {e}") from e


# ── 탭2: 본사 매출[브랜드] ──────────────────────
@router.get("/brand-term")
def get_brand_term(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """브랜드별 기간매출 조회"""
    _get_username(request)
    try:
        return fetch_brand_term(conn, h_id, s_id, b_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"브랜드별 기간매출 조회 오류: {e}") from e


# ── 탭3: 매장별 매출(일) ──────────────────────
@router.get("/shop-daily")
def get_shop_daily(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    fm_dt:   str = Query(...,   description="조회일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """특정 일자 매장별 매출 조회"""
    _get_username(request)
    try:
        return fetch_shop_daily(conn, h_id, s_id, fm_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장별 일매출 조회 오류: {e}") from e


# ── 탭4: 일별 합산 매출[브랜드] ──────────────────
@router.get("/daily-sum")
def get_daily_sum(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    memo:    str = Query("%%",  description="매장메모 검색어 (%like%)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """일별 합산 매출 조회"""
    _get_username(request)
    try:
        return fetch_daily_sum(conn, h_id, s_id, memo, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"일별 합산매출 조회 오류: {e}") from e


# ── PB 탭 '매장별 시간대 매출' (2026-10-26 복원) ──
@router.get("/shop-tm")
def get_shop_tm(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query("", description="브랜드 ID (비면 본사 전체 — PB 그대로)"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    sbt_st:  str = Query("STS", pattern="^(STS|STO)$", description="STS 결제시간(PB 기본) / STO 주문시간"),
    fm_dt:   str = Query(..., description="시작일"),
    to_dt:   str = Query(..., description="종료일"),
    kind:    str = Query("sum", pattern="^(sum|day)$", description="sum 기간합계(PB 기본) / day 일자별"),
    conn: pyodbc.Connection = Depends(get_db),
):
    from main import _get_current_session   # 순환 참조 방지
    from common_db import check_session_scope
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    check_session_scope(session, h_id, s_id or "", shop_id or "ALL")
    try:
        return fetch_shop_tm(conn, h_id, s_id or "", shop_id or "ALL", sbt_st, fm_dt, to_dt, kind)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시간대 매출 조회 오류: {e}") from e
