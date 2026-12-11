"""
customer_style_rtv_router.py  –  방문객 유형 분석 API
PB 원본: w_customer_style_rtv / DB: customer_style_rtv_db.py
"""

import re

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db, require_session_scope
from business import customer_style_rtv_db as db

router = APIRouter(prefix="/api/customer-style", tags=["방문객 유형 분석"])
_DT = re.compile(r"\d{4}-\d{2}-\d{2}")


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


def _check(h_id: str, s_id: str, fm_dt: str = None, to_dt: str = None):
    if not h_id:
        raise HTTPException(status_code=400, detail="본사를 선택하세요.")
    if not s_id:
        raise HTTPException(status_code=400, detail="브랜드를 선택하세요.")
    for v in (fm_dt, to_dt):
        if v is not None and not _DT.fullmatch(v):
            raise HTTPException(status_code=400, detail="기간 형식 오류 (YYYY-MM-DD)")


@router.get("/list")
def get_list(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
             fm_dt: str = Query(...), to_dt: str = Query(...), conn: pyodbc.Connection = Depends(get_db)):
    """탭1 방문 유형 분석 (매장 전체 가능)"""
    require_session_scope(request, h_id, s_id, shop_id)
    _check(h_id, s_id, fm_dt, to_dt)
    try:
        return db.fetch_style(conn, h_id, s_id, shop_id or "ALL", fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/goods")
def get_goods(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
              fm_dt: str = Query(...), to_dt: str = Query(...), css_id: str = Query("", description="방문 유형 ID"),
              conn: pyodbc.Connection = Depends(get_db)):
    """탭2 구매 상품 분석 (매장 1곳 필수 — PB f_msg 401)"""
    require_session_scope(request, h_id, s_id, shop_id)
    _check(h_id, s_id, fm_dt, to_dt)
    if not shop_id or shop_id == "ALL" or "," in shop_id:
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    try:
        return db.fetch_goods(conn, h_id, s_id, shop_id, fm_dt, to_dt, css_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/styles")
def get_styles(request: Request, h_id: str = Query(...), s_id: str = Query(""), shop_id: str = Query("ALL"),
               conn: pyodbc.Connection = Depends(get_db)):
    _get_username(request)
    try:
        return db.fetch_style_list(conn, h_id, s_id, shop_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e
