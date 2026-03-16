"""
rfm_analysis_router.py  –  RFM 고객 세분화 분석 API 라우터
- /all: 단일 배치로 bsn_mst 1회 스캔 → summary/matrix/customers 반환
- /customers: 세그먼트 클릭 시 고객 목록 단독 조회
- DB 쿼리는 rfm_analysis_db.py에 분리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from analysis.rfm_analysis_db import fetch_rfm_all, fetch_rfm_customers

router = APIRouter(prefix="/api/rfm-analysis", tags=["rfm-analysis"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/customers")
def get_rfm_customers(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID (필수)"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query(...,   description="매장 ID (필수)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    segment: str = Query(...,   description="세그먼트 (champion/loyal/potential/new/at_risk/sleeping)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """특정 세그먼트 고객 상세 목록"""
    _get_username(request)

    try:
        return fetch_rfm_customers(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt, segment)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"RFM 고객 목록 조회 오류: {e}") from e


@router.get("/all")
def get_rfm_all(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID (필수)"),
    b_id:    str = Query("",    description="지사 ID"),
    shop_id: str = Query(...,   description="매장 ID (필수)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    segment: str = Query("champion", description="초기 표시할 세그먼트"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """통합 조회 – bsn_mst 1회 스캔으로 summary + matrix + customers 반환"""
    _get_username(request)

    try:
        return fetch_rfm_all(conn, h_id, s_id, b_id, shop_id, fm_dt, to_dt, segment)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"RFM 통합 조회 오류: {e}") from e
