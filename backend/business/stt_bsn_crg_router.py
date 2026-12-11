"""
stt_bsn_crg_router.py  –  결제분석 API 라우터
- 조회 전용 화면 (5개 탭)
- DB 쿼리는 stt_bsn_crg_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db, require_session_scope
from business.stt_bsn_crg_db import (
    fetch_crg_term,
    fetch_crg_day,
    fetch_crg_online,
    fetch_crg_vat,
    fetch_crg_odr_st,
    fetch_cash_rct,
    fetch_pb,
    DW_PB,
)

router = APIRouter(prefix="/api/stt_bsn_crg", tags=["stt_bsn_crg"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 탭1: 결제별 합산 분석 ──
@router.get("/tab1-term")
def get_crg_term(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """결제별 합산 분석 조회"""
    _get_username(request)
    try:
        return fetch_crg_term(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"결제별 합산 분석 조회 오류: {e}") from e


# ── 탭2: 결제별 일자 분석 ──
@router.get("/tab2-day")
def get_crg_day(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID (필수)"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """결제별 일자 분석 조회"""
    _get_username(request)
    try:
        return fetch_crg_day(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"결제별 일자 분석 조회 오류: {e}") from e


# ── 탭3: 온라인 결제 분석 ──
@router.get("/tab3-online")
def get_crg_online(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID (필수)"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """온라인 결제 분석 조회"""
    _get_username(request)
    try:
        return fetch_crg_online(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"온라인 결제 분석 조회 오류: {e}") from e


# ── 탭4: 결제별 면과세 분석 ──
@router.get("/tab4-vat")
def get_crg_vat(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """결제별 면과세 분석 조회"""
    require_session_scope(request, h_id, s_id, shop_id)
    try:
        return fetch_crg_vat(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"결제별 면과세 분석 조회 오류: {e}") from e


# ── 탭5: 판매유형별 결제내역 ──
@router.get("/tab5-odr-st")
def get_crg_odr_st(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID (필수)"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query(...,   description="매장 ID (필수, ALL 불허)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """판매유형별 결제내역 조회"""
    _get_username(request)
    try:
        return fetch_crg_odr_st(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"판매유형별 결제내역 조회 오류: {e}") from e


# ── PB 탭 기간 분석·일별 분석·온라인 결제 분석 (2026-12-10, PB 양식) ──
@router.get("/pb")
def get_pb(
    request: Request,
    kind:    str = Query(...,   description="term·day·online"),
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID (기간 분석만 없어도 됨)"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    from main import _get_current_session   # 순환 참조 방지
    from common_db import check_session_scope
    _get_username(request)
    if kind not in DW_PB:
        raise HTTPException(status_code=400, detail="kind 값 오류")
    if not s_id and kind != "term":
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    check_session_scope(_get_current_session(request), h_id, s_id or "", shop_id or "ALL")
    try:
        return fetch_pb(conn, kind, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"결제 분석 조회 오류: {e}") from e


# ── PB 탭 '현금영수증 조회' (2026-10-26) ──
@router.get("/cash-rct")
def get_cash_rct(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID (필수, PB f_msg(402))"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """현금영수증 조회 — 식별번호는 가림, 계정 범위(매장 계정은 자기 매장만) 검사"""
    from main import _get_current_session   # 순환 참조 방지
    from common_db import check_session_scope
    _get_username(request)
    check_session_scope(_get_current_session(request), h_id, s_id or "", shop_id or "ALL")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    try:
        return fetch_cash_rct(conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"현금영수증 조회 오류: {e}") from e
