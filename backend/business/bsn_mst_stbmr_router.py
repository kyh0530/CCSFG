"""
bsn_mst_stbmr_router.py  –  테이블 매출분석 API (매출분석 > 테이블 매출분석)
PB 원본: w_bsn_mst_stbmr / DB: bsn_mst_stbmr_db.py
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from business.bsn_mst_stbmr_db import fetch_stbmr, fetch_stb, fetch_stbmr_day

router = APIRouter(prefix="/api/bsn-mst-stbmr", tags=["테이블 매출분석"])


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


def _run(request, fn, *args):
    _get_username(request)
    try:
        return fn(*args)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/minor")
def get_minor(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체, 쉼표=여러 매장)"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """탭1 테이블 분류"""
    return _run(request, fetch_stbmr, conn, h_id, s_id, shop_id, fm_dt, to_dt)


@router.get("/minor-day")
def get_minor_day(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일"),
    to_dt:   str = Query(...,   description="종료일"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """탭3 일자별 분류 합계"""
    return _run(request, fetch_stbmr_day, conn, h_id, s_id, shop_id, fm_dt, to_dt)


@router.get("/table")
def get_table(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (1곳)"),
    fm_dt:   str = Query(..., description="시작일"),
    to_dt:   str = Query(..., description="종료일"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """탭2 테이블 — PB 와 같이 매장 1곳 필수"""
    if not shop_id or shop_id == "ALL" or "," in shop_id:
        raise HTTPException(status_code=400, detail="매장을 하나 선택하세요.")
    return _run(request, fetch_stb, conn, h_id, s_id, shop_id, fm_dt, to_dt)
