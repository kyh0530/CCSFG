"""
stt_bsn_gd_router.py  –  상품 분석 API 라우터
- 공통: 대/중/소 분류 드롭다운 캐스케이드
- 탭1~5 조회 API
- DB 쿼리는 stt_bsn_gd_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db, require_session_scope
from business.stt_bsn_gd_db import (
    fetch_goods_higher,
    fetch_goods_major,
    fetch_goods_minor,
    fetch_tab1_gd,
    fetch_tab2_gdmr,
    fetch_tab2_gdmj,
    fetch_tab2_gdh,
    fetch_tab2_gdmr_shop,
    fetch_tab3_tm,
    fetch_tab4_shop,
    fetch_tab4_shop_day,
    fetch_tab5_gds,
    fetch_tab_abc,
    fetch_tab_cross,
)

router = APIRouter(prefix="/api/stt_bsn_gd", tags=["stt_bsn_gd"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── 공통: 분류 드롭다운 캐스케이드 ──

@router.get("/goods-higher")
def get_goods_higher(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query("",  description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """대분류 목록 조회"""
    _get_username(request)
    try:
        return fetch_goods_higher(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"대분류 조회 오류: {e}") from e


@router.get("/goods-major")
def get_goods_major(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query("",  description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    gdh_id:  str = Query("",   description="대분류 ID (선택)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """중분류 목록 조회 (대분류 선택시 필터)"""
    _get_username(request)
    try:
        return fetch_goods_major(conn, h_id, s_id, shop_id, gdh_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"중분류 조회 오류: {e}") from e


@router.get("/goods-minor")
def get_goods_minor(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query("",  description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    gdmj_id: str = Query("",   description="중분류 ID (선택)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """소분류 목록 조회 (중분류 선택시 필터)"""
    _get_username(request)
    try:
        return fetch_goods_minor(conn, h_id, s_id, shop_id, gdmj_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"소분류 조회 오류: {e}") from e


# ── 탭1: 상품 분석 ──

@router.get("/tab1-gd")
def get_tab1_gd(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    gdh_id:  str = Query("",    description="대분류 ID"),
    gdmj_id: str = Query("",    description="중분류 ID"),
    gdmr_id: str = Query("",    description="소분류 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """상품 분석 목록 조회"""
    require_session_scope(request, h_id, s_id, shop_id)
    try:
        return fetch_tab1_gd(conn, h_id, s_id, shop_id, fm_dt, to_dt,
                             gdh_id, gdmj_id, gdmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"상품 분석 조회 오류: {e}") from e


# ── 탭2: 상품 분류 분석 ──

@router.get("/tab2-class")
def get_tab2_class(
    request: Request,
    view_type: str = Query(..., description="gdmr|gdmj|gdh|gdmr_shop"),
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    gdh_id:  str = Query("",    description="대분류 ID"),
    gdmj_id: str = Query("",    description="중분류 ID"),
    gdmr_id: str = Query("",    description="소분류 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """상품 분류 분석 조회 (view_type으로 분기)"""
    require_session_scope(request, h_id, s_id, shop_id)
    try:
        fn_map = {
            "gdmr": fetch_tab2_gdmr,
            "gdmj": fetch_tab2_gdmj,
            "gdh":  fetch_tab2_gdh,
            "gdmr_shop": fetch_tab2_gdmr_shop,
        }
        fn = fn_map.get(view_type)
        if not fn:
            raise HTTPException(status_code=400, detail=f"잘못된 view_type: {view_type}")
        return fn(conn, h_id, s_id, shop_id, fm_dt, to_dt,
                  gdh_id, gdmj_id, gdmr_id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"분류 분석 조회 오류: {e}") from e


# ── 탭3: 상품 시간대 분석 ──

@router.get("/tab3-tm")
def get_tab3_tm(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query("",  description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (필수, ALL 불허)"),
    fm_dt:   str = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(..., description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """상품 시간대 분석 조회 (매장 필수, 결제시간 기준)"""
    require_session_scope(request, h_id, s_id, shop_id)
    try:
        return fetch_tab3_tm(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"시간대 분석 조회 오류: {e}") from e


# ── 탭4: 매장별 전체 상품 ──

@router.get("/tab4-shop")
def get_tab4_shop(
    request: Request,
    view_type: str = Query("shop", description="shop|shop_day"),
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    gdh_id:  str = Query("",    description="대분류 ID"),
    gdmj_id: str = Query("",    description="중분류 ID"),
    gdmr_id: str = Query("",    description="소분류 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """매장별 전체 상품 조회"""
    require_session_scope(request, h_id, s_id, shop_id)
    try:
        if view_type == "shop_day":
            return fetch_tab4_shop_day(conn, h_id, s_id, shop_id, fm_dt, to_dt,
                                       gdh_id, gdmj_id, gdmr_id)
        return fetch_tab4_shop(conn, h_id, s_id, shop_id, fm_dt, to_dt,
                               gdh_id, gdmj_id, gdmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"매장별 상품 조회 오류: {e}") from e


# ── 탭5: 세트상품 분석 ──

@router.get("/tab5-gds")
def get_tab5_gds(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    gdh_id:  str = Query("",    description="대분류 ID"),
    gdmj_id: str = Query("",    description="중분류 ID"),
    gdmr_id: str = Query("",    description="소분류 ID"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """세트상품 분석 조회 (메인상품 기준)"""
    require_session_scope(request, h_id, s_id, shop_id)
    try:
        return fetch_tab5_gds(conn, h_id, s_id, shop_id, fm_dt, to_dt,
                              gdh_id, gdmj_id, gdmr_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"세트상품 분석 조회 오류: {e}") from e


# ── PB 탭 '상품 ABC 분석'·'일자별 분류 분석' (2026-10-26) ──

@router.get("/tab-abc")
def get_tab_abc(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(..., description="시작일"),
    to_dt:   str = Query(..., description="종료일"),
    gdh_id:  str = Query(""), gdmj_id: str = Query(""), gdmr_id: str = Query(""),
    a:       str = Query("70", description="A 그룹 기준 % (PB 기본 70)"),
    b:       str = Query("90", description="B 그룹 기준 % (PB 기본 90)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    require_session_scope(request, h_id, s_id, shop_id)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")   # PB f_msg(402)
    for v in (a, b):
        try:
            float(v)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="A·B 그룹 기준은 숫자로 입력하세요.") from None
    try:
        return fetch_tab_abc(conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id, a, b)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"ABC 분석 조회 오류: {e}") from e


@router.get("/tab-cross")
def get_tab_cross(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(..., description="시작일"),
    to_dt:   str = Query(..., description="종료일"),
    gdh_id:  str = Query(""), gdmj_id: str = Query(""), gdmr_id: str = Query(""),
    kind:    str = Query("day", pattern="^(day|sum)$", description="day 일자별 / sum 합계 (PB rb_7·rb_8)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    require_session_scope(request, h_id, s_id, shop_id)
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    try:
        return fetch_tab_cross(conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt, gdh_id, gdmj_id, gdmr_id, kind)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"일자별 분류 분석 조회 오류: {e}") from e
