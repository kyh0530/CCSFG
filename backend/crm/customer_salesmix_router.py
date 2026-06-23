"""
customer_salesmix_router.py  –  고객 매출믹스 대시보드 API 라우터 (신규 CRM)

- /data: bsn_mst/bsn_gd 기반 매출믹스 통합 조회 (매장 필수)
- DB 쿼리는 customer_salesmix_db.py 에 분리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from crm.customer_salesmix_db import fetch_salesmix_all

router = APIRouter(prefix="/api/customer-salesmix", tags=["고객매출믹스"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기 (순환 참조 방지 위해 함수 내 import)"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/data")
def get_salesmix_data(
    request: Request,
    h_id:    str = Query(...,   description="본사 ID"),
    s_id:    str = Query(...,   description="브랜드 ID"),
    shop_id: str = Query(...,   description="매장 ID (필수)"),
    fm_dt:   str = Query(...,   description="시작일 (YYYY-MM-DD)"),
    to_dt:   str = Query(...,   description="종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """고객 매출믹스 통합 조회 – 회원/등급/성별연령/신규기존/집중도/등급×분류"""
    _get_username(request)

    if not shop_id or shop_id == 'ALL':
        raise HTTPException(status_code=400, detail="매장을 선택하세요.")

    try:
        return fetch_salesmix_all(conn, h_id, s_id, shop_id, fm_dt, to_dt)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"고객 매출믹스 조회 오류: {e}") from e
