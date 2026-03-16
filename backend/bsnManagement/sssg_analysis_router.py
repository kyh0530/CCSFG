"""
sssg_analysis_router.py  –  SSSG 동일점포 매출 성장률 API 라우터
- 조회 전용 화면 (대시보드)
- DB 쿼리는 sssg_analysis_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
- 동일점포 분석 특성상 shop_id='ALL' 허용 (전체 매장 비교)
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from bsnManagement.sssg_analysis_db import (
    fetch_sssg_summary,
    fetch_sssg_monthly,
    fetch_sssg_shops,
)

router = APIRouter(prefix="/api/sssg_analysis", tags=["sssg_analysis"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


# ── KPI 요약 + SSSG 분해 ──────────────────────
@router.get("/summary")
def get_summary(
    request: Request,
    h_id:       str = Query(..., description="본사 ID"),
    s_id:       str = Query("",  description="브랜드 ID"),
    b_id:       str = Query("",  description="지사 ID"),
    shop_id:    str = Query("ALL", description="매장 ID (ALL=전체, 동일점포 분석이므로 ALL 허용)"),
    fm_dt:      str = Query(..., description="기준기간 시작일 (YYYY-MM-DD)"),
    to_dt:      str = Query(..., description="기준기간 종료일 (YYYY-MM-DD)"),
    cmp_fm_dt:  str = Query(..., description="비교기간 시작일 (YYYY-MM-DD)"),
    cmp_to_dt:  str = Query(..., description="비교기간 종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """SSSG KPI 요약 (성장률, Traffic/Ticket 분해, 성장/역성장 점포 비율)"""
    _get_username(request)

    try:
        return fetch_sssg_summary(conn, h_id, s_id, b_id, shop_id,
                                  fm_dt, to_dt, cmp_fm_dt, cmp_to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SSSG 요약 조회 오류: {e}") from e


# ── 월별 SSSG 추이 ─────────────────────────────
@router.get("/monthly")
def get_monthly(
    request: Request,
    h_id:       str = Query(..., description="본사 ID"),
    s_id:       str = Query("",  description="브랜드 ID"),
    b_id:       str = Query("",  description="지사 ID"),
    shop_id:    str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:      str = Query(..., description="기준기간 시작일 (YYYY-MM-DD)"),
    to_dt:      str = Query(..., description="기준기간 종료일 (YYYY-MM-DD)"),
    cmp_fm_dt:  str = Query(..., description="비교기간 시작일 (YYYY-MM-DD)"),
    cmp_to_dt:  str = Query(..., description="비교기간 종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """월별 SSSG 추이 (기준기간 각 월 vs 비교기간 동일 순번 월)"""
    _get_username(request)

    try:
        return fetch_sssg_monthly(conn, h_id, s_id, b_id, shop_id,
                                  fm_dt, to_dt, cmp_fm_dt, cmp_to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SSSG 월별추이 조회 오류: {e}") from e


# ── 점포별 상세 (랭킹·분포·매트릭스 공용) ──────
@router.get("/shops")
def get_shops(
    request: Request,
    h_id:       str = Query(..., description="본사 ID"),
    s_id:       str = Query("",  description="브랜드 ID"),
    b_id:       str = Query("",  description="지사 ID"),
    shop_id:    str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:      str = Query(..., description="기준기간 시작일 (YYYY-MM-DD)"),
    to_dt:      str = Query(..., description="기준기간 종료일 (YYYY-MM-DD)"),
    cmp_fm_dt:  str = Query(..., description="비교기간 시작일 (YYYY-MM-DD)"),
    cmp_to_dt:  str = Query(..., description="비교기간 종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """점포별 SSSG 상세 (프론트에서 랭킹/분포/산점도 매트릭스 활용)"""
    _get_username(request)

    try:
        return fetch_sssg_shops(conn, h_id, s_id, b_id, shop_id,
                                fm_dt, to_dt, cmp_fm_dt, cmp_to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SSSG 점포별 조회 오류: {e}") from e
