"""
bakery_report_router.py - 빵집 생산·폐기 관리 리포트 API 라우터
/api/bakery-report 경로. 조회 전용.

엔드포인트:
  GET /waste  → 폐기율 분석 (KPI + 파레토 + 상품 소진내역)
  (로스 감사·Prep Guide 엔드포인트는 순차 추가)
"""
import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from common_db import get_db
from analysis.bakery_report_db import fetch_waste_report, fetch_loss_audit, fetch_prep_guide

router = APIRouter(prefix="/api/bakery-report", tags=["bakery-report"])


def _get_username(request: Request) -> str:
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/waste")
def get_waste(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    fm_dt:   str = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(..., description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """폐기율 분석 (KPI + 파레토 + 상품 소진내역)"""
    _get_username(request)
    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    try:
        return fetch_waste_report(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"폐기율 분석 조회 오류: {e}") from e


@router.get("/loss")
def get_loss(
    request: Request,
    h_id:    str = Query(..., description="본사 ID"),
    s_id:    str = Query(..., description="브랜드 ID"),
    shop_id: str = Query(..., description="매장 ID"),
    fm_dt:   str = Query(..., description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(..., description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """재고 로스(누수) 감사 (KPI + 상품별 로스 + 이동 내역)"""
    _get_username(request)
    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    try:
        return fetch_loss_audit(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"로스 감사 조회 오류: {e}") from e


@router.get("/prep")
def get_prep(
    request: Request,
    h_id:      str = Query(..., description="본사 ID"),
    s_id:      str = Query(..., description="브랜드 ID"),
    shop_id:   str = Query(..., description="매장 ID"),
    target_dt: str = Query(..., description="생산 계획일 (YYYY-MM-DD)"),
    weeks:     int = Query(12,  description="참조 주수"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """생산 준비 가이드 (요일 기준 권장 생산량)"""
    _get_username(request)
    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")
    try:
        return fetch_prep_guide(conn, h_id, s_id, shop_id, target_dt, weeks)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"생산 준비 가이드 조회 오류: {e}") from e
