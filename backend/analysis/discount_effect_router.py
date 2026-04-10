"""
discount_effect_router.py  –  할인/프로모션 효과 분석 API 라우터
- 단일 엔드포인트 GET /data로 전체 분석 데이터 반환
- DB 쿼리는 discount_effect_db.py에 분리
- Depends(get_db) 패턴으로 DB 연결 관리
"""

import pyodbc
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from common_db import get_db
from analysis.discount_effect_db import fetch_discount_data

router = APIRouter(prefix="/api/discount-effect", tags=["할인효과분석"])


def _get_username(request: Request) -> str:
    """세션에서 사용자 ID 가져오기"""
    from main import _get_current_session
    session = _get_current_session(request)
    if not session:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return session.get("username", "")


@router.get("/data")
def get_discount_data(
    request: Request,
    h_id:       str = Query(...,   description="본사 ID"),
    s_id:       str = Query(...,   description="브랜드 ID"),
    shop_id:    str = Query("ALL", description="매장 ID (ALL=전체)"),
    fm_dt:      str = Query(...,   description="기준 시작일 (YYYY-MM-DD)"),
    to_dt:      str = Query(...,   description="기준 종료일 (YYYY-MM-DD)"),
    cmp_fm_dt:  str = Query(...,   description="대비 시작일 (YYYY-MM-DD)"),
    cmp_to_dt:  str = Query(...,   description="대비 종료일 (YYYY-MM-DD)"),
    conn: pyodbc.Connection = Depends(get_db),
):
    """할인/프로모션 효과 분석 전체 데이터 조회"""
    _get_username(request)

    try:
        return fetch_discount_data(
            conn, h_id, s_id, shop_id,
            fm_dt, to_dt, cmp_fm_dt, cmp_to_dt,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"할인효과 분석 조회 오류: {e}") from e
