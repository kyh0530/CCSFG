"""
cust_retention_router.py  –  고객 재방문율 / 리텐션 분석 API 라우터

- /data: 단일 배치로 bsn_mst 1회 스캔 → KPI/월별추이/방문빈도/신규기존/코호트 반환
- DB 쿼리는 cust_retention_db.py에 분리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from analysis.cust_retention_db import fetch_retention_data

router = APIRouter(prefix="/api/cust-retention", tags=["고객재방문분석"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/data")
def get_retention_data(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """통합 조회 – bsn_mst 1회 스캔으로 리텐션 전체 데이터 반환"""
    _get_username(request)

    try:
        return fetch_retention_data(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"고객 재방문 분석 조회 오류: {e}") from e
