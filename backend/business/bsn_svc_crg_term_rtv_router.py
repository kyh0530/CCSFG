"""
bsn_svc_crg_term_rtv_router.py  –  봉사료 분석 API (매출분석 > 봉사료 분석)
PB 원본: w_bsn_svc_crg_term_rtv / DB: bsn_svc_crg_term_rtv_db.py
"""

import re

import pyodbc
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from common_db import get_db
from business.bsn_svc_crg_term_rtv_db import (
    fetch_svc_list, fetch_svc_prt_term, fetch_svc_prt_month,
    fetch_svc_month_total, fetch_svc_pay, save_svc_pay,
)

router = APIRouter(prefix="/api/bsn-svc-crg", tags=["봉사료 분석"])

_MM = re.compile(r"^\d{4}-\d{2}$")


def _get_username(request: Request) -> str:
    from main import _get_current_session   # 순환 참조 방지
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


def _check_mm(ssc_mm: str):
    if not _MM.match(ssc_mm or ""):
        raise HTTPException(status_code=400, detail="월은 YYYY-MM 형식이어야 합니다.")


@router.get("/list")
def get_list(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체, 쉼표=여러 매장)"),
    fm_dt:   str = Query(...,   description="시작일 YYYY-MM-DD"),
    to_dt:   str = Query(...,   description="종료일 YYYY-MM-DD"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """탭1 봉사료 분석"""
    _get_username(request)
    try:
        return fetch_svc_list(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/prt-term")
def get_prt_term(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID"),
    fm_dt:   str = Query(...,   description="시작일"),
    to_dt:   str = Query(...,   description="종료일"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """탭2 봉사료 양식 — 매장별"""
    _get_username(request)
    try:
        return fetch_svc_prt_term(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/prt-month")
def get_prt_month(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID (1곳)"),
    ssc_mm:  str = Query(..., description="지급월 YYYY-MM"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """탭2 봉사료 양식 — 직원 월별 '봉사료 지급대장'"""
    _get_username(request)
    _check_mm(ssc_mm)
    if not shop_id or shop_id == "ALL" or "," in shop_id:
        raise HTTPException(status_code=400, detail="매장을 하나 선택하세요.")
    try:
        return fetch_svc_prt_month(conn, h_id, s_id, shop_id, ssc_mm)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.get("/pay")
def get_pay(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query("",    description="브랜드 ID (빈값=전체)"),
    shop_id: str = Query("ALL", description="매장 ID"),
    ssc_mm:  str = Query(...,   description="지급월 YYYY-MM"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """탭3 봉사료 지급 등록 — 목록 + 해당 월 봉사료 합계"""
    _get_username(request)
    _check_mm(ssc_mm)
    try:
        return {
            "rows": fetch_svc_pay(conn, h_id, s_id, shop_id, ssc_mm),
            "svc_total": fetch_svc_month_total(conn, h_id, s_id, shop_id, ssc_mm),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"조회 오류: {e}") from e


@router.post("/pay/save")
def post_pay_save(
    request: Request,
    body: dict = Body(..., description="{h_id, s_id, shop_id, ssc_mm, rows:[...], deleted:[auto_pk...]}"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """탭3 봉사료 지급 등록 — 저장(추가·수정·삭제)"""
    username = _get_username(request)
    ssc_mm = body.get("ssc_mm") or ""
    _check_mm(ssc_mm)
    if not body.get("h_id") or not body.get("s_id"):
        raise HTTPException(status_code=400, detail="본사·브랜드를 선택하세요.")
    try:
        return save_svc_pay(conn, body["h_id"], body["s_id"], body.get("shop_id") or "", ssc_mm,
                            body.get("rows") or [], body.get("deleted") or [], username)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"저장 오류: {e}") from e
